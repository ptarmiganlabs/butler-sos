import { describe, test, expect, jest, beforeAll, afterAll } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseDocument } from 'yaml';

// Timer settings are bounded (#1556). Node runs a timer whose delay is below 1 or above
// 2^31 - 1 ms after 1 ms instead, so a poll interval of 0, a negative one, or one with a few
// zeros too many polled Qlik Sense or wrote to InfluxDB every millisecond. The config check now
// refuses those values, with the setting's line and the allowed range.

const { verifyConfigFileSchema } = await import('../config-file-verify.js');
const { MAX_TIMER_DELAY_MS, MIN_INTERVAL_MS } = await import('../config-schemas/timer-settings.js');
const { auditEventsSchema } = await import('../config-schemas/audit-events.js');

const templatePath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../config/production_template.yaml'
);

// The timer settings in the template, as dotted paths below Butler-SOS
const TEMPLATE_TIMERS = [
    'serversToMonitor.pollingInterval',
    'userSessions.pollingInterval',
    'appNames.extractInterval',
    'qlikSenseEvents.influxdb.writeFrequency',
    'userEvents.udpServerConfig.queueMetrics.influxdb.writeFrequency',
    'logEvents.udpServerConfig.queueMetrics.influxdb.writeFrequency',
];

describe('timer settings are bounded', () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    let dir;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-interval-bounds-'));
    });

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
        infoSpy.mockRestore();
    });

    /**
     * Checks the template, its placeholders filled in, with one setting changed.
     *
     * @param {string} setting - Dotted path below Butler-SOS
     * @param {number} value - The value to give it
     * @returns {Promise<{valid: boolean, errors: object[]}>} The check's result
     */
    async function checkWith(setting, value) {
        const doc = parseDocument(
            fs.readFileSync(templatePath, 'utf8').replaceAll('<IP or FQDN>', '192.0.2.10')
        );
        // A disabled section is only lightly checked, so the setting's section is turned on
        const section = setting.split('.')[0];
        if (doc.hasIn(['Butler-SOS', section, 'enable'])) {
            doc.setIn(['Butler-SOS', section, 'enable'], true);
        }
        doc.setIn(['Butler-SOS', ...setting.split('.')], value);
        const file = path.join(dir, `${setting}-${value}.yaml`);
        fs.writeFileSync(file, doc.toString());
        return verifyConfigFileSchema(file);
    }

    describe.each(TEMPLATE_TIMERS)('Butler-SOS.%s', (setting) => {
        test.each([0, -5000, 999, MAX_TIMER_DELAY_MS + 1, 1e12])('refuses %d', async (value) => {
            const { valid, errors } = await checkWith(setting, value);
            expect(valid).toBe(false);
            const problem = errors.find((err) => err.path === `Butler-SOS.${setting}`);
            expect(problem?.message).toMatch(
                value < MIN_INTERVAL_MS ? /at least 1000/ : /at most 2147483647/
            );
            expect(problem?.line).toEqual(expect.any(Number));
        });

        test.each([MIN_INTERVAL_MS, 30000, MAX_TIMER_DELAY_MS])('accepts %d', async (value) => {
            const { valid, errors } = await checkWith(setting, value);
            expect(errors).toEqual([]);
            expect(valid).toBe(true);
        });
    });
});

describe('audit destination write frequencies', () => {
    /**
     * Every writeFrequency schema in a schema tree, with its path.
     *
     * @param {object} node - A schema node
     * @param {string} at - Its path
     * @returns {Array<[string, object]>} The writeFrequency schemas
     */
    function writeFrequencies(node, at = '') {
        if (!node || typeof node !== 'object') return [];
        return Object.entries(node).flatMap(([key, value]) =>
            key === 'writeFrequency'
                ? [[`${at}.${key}`, value]]
                : writeFrequencies(value, `${at}.${key}`)
        );
    }

    const found = writeFrequencies(auditEventsSchema);

    test('there are audit write frequencies to check', () => {
        expect(found.length).toBeGreaterThanOrEqual(5);
    });

    test.each(found)('%s has an upper bound', (_, schema) => {
        expect(schema.maximum).toBe(MAX_TIMER_DELAY_MS);
    });

    test('a destination flush may still be 0, which turns its timer off', () => {
        const flushes = found.filter(([at]) => !at.includes('queueMetrics'));
        expect(flushes.length).toBeGreaterThan(0);
        for (const [, schema] of flushes) {
            expect(schema.minimum).toBe(0);
        }
    });
});
