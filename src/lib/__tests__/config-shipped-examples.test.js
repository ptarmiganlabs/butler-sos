import { describe, test, expect, jest, beforeAll, afterAll } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

// The config files Butler SOS ships, run through the same schema check as a start: the real
// file system, the real YAML parser and the real schema, with nothing mocked. Without this the
// shipped files and the schema drift apart unnoticed, and an admin who copies one gets a config
// Butler SOS refuses (#1450, #1569).

const { verifyConfigFileSchema } = await import('../config-file-verify.js');
const { renderConfigReport } = await import('../config-error-format.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const templatePath = path.join(repoRoot, 'src/config/production_template.yaml');
const composeConfigDir = path.join(repoRoot, 'docs/docker-compose/config');

// The template's placeholders the schema checks. Each is a value an admin must replace, and the
// schema rightly refuses it as it stands.
const TEMPLATE_PLACEHOLDERS = [
    'Butler-SOS.userEvents.udpServerConfig.serverHost',
    'Butler-SOS.logEvents.udpServerConfig.serverHost',
    'Butler-SOS.appNames.hostIP',
];

/**
 * Runs the schema check on a file, and gives the report a start would print when it fails.
 *
 * @param {string} file - The config file.
 * @returns {Promise<{valid: boolean, errors: object[], report: string}>} The result.
 */
async function check(file) {
    const result = await verifyConfigFileSchema(file);
    return {
        ...result,
        report: result.valid ? '' : renderConfigReport(file, result.errors),
    };
}

describe('shipped config files pass the schema check', () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    let dir;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-shipped-config-'));
    });

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
        infoSpy.mockRestore();
    });

    test('the template fails only on its "<IP or FQDN>" placeholders', async () => {
        const { valid, errors, report } = await check(templatePath);

        // Anything else the schema refuses in the template is a real mismatch: the report says what.
        const unexpected = errors.filter((err) => !TEMPLATE_PLACEHOLDERS.includes(err.path));
        expect(unexpected).toEqual([]);
        if (!valid) expect(report).toContain('<IP or FQDN>');
    });

    test('the template passes once its placeholders are filled in', async () => {
        const text = fs.readFileSync(templatePath, 'utf8').replaceAll('<IP or FQDN>', '192.0.2.10');
        const file = path.join(dir, 'production.yaml');
        fs.writeFileSync(file, text);

        const { valid, report } = await check(file);
        expect(report).toBe('');
        expect(valid).toBe(true);
    });

    const composeConfigs = fs
        .readdirSync(composeConfigDir)
        .filter((name) => name.endsWith('.yaml'))
        .sort();

    test('there are docker-compose example configs to check', () => {
        expect(composeConfigs.length).toBeGreaterThan(0);
    });

    test.each(composeConfigs)('the docker-compose example %s passes as shipped', async (name) => {
        const { valid, report } = await check(path.join(composeConfigDir, name));
        expect(report).toBe('');
        expect(valid).toBe(true);
    });
});
