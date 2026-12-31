import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { jest, describe, expect, test, beforeEach, afterEach, afterAll } from '@jest/globals';
import winston from 'winston';

import { applyLoggingSettings, initFallbackLogging, initLogging } from '../logging.js';

/**
 * Credentials in log lines.
 *
 * Only the fatal errors used to have their credentials masked. Any other line, such as a destination's
 * error with the address it could not reach, was written as it was. Every line is masked now, by every
 * logger and in every place a line goes.
 *
 * These tests use the real winston, and read the line each transport would write.
 */

const MESSAGE = Symbol.for('message');
const SECRET = 'Vinter-2026';

const logDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-logging-masking-'));

/** Lines handed to the console transport, as it would write them. */
let consoleLines;
/** Lines handed to the log file transport, as it would write them. */
let fileLines;
/** The settings of the test that is running. */
let settings;

beforeEach(() => {
    consoleLines = [];
    fileLines = [];
    // The folder and working directory lines, written with console.log at debug level.
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(winston.transports.Console.prototype, 'log').mockImplementation((info, done) => {
        consoleLines.push(info[MESSAGE]);
        done?.();
    });
    jest.spyOn(winston.transports.DailyRotateFile.prototype, 'log').mockImplementation(
        (info, done) => {
            fileLines.push(info[MESSAGE]);
            done?.();
        }
    );
});

afterEach(async () => {
    // A log file opens in the background; let it close before its folder is removed.
    for (const transport of settings.logTransports) {
        if (!(transport instanceof winston.transports.DailyRotateFile)) continue;
        await new Promise((resolve) => {
            transport.once('finish', resolve);
            transport.close();
        });
    }
    jest.restoreAllMocks();
});

afterAll(() => {
    fs.rmSync(logDirectory, { recursive: true, force: true });
});

/**
 * Settings the loggers read.
 *
 * @param {object} options - The settings under test.
 * @param {string} [options.logLevel] - Butler-SOS.logLevel.
 * @param {boolean} [options.fileLogging] - Butler-SOS.fileLogging.
 * @returns {object} Settings stand-in.
 */
function makeSettings({ logLevel = 'info', fileLogging = false } = {}) {
    const values = {
        'Butler-SOS.logLevel': logLevel,
        'Butler-SOS.fileLogging': fileLogging,
        'Butler-SOS.logDirectory': logDirectory,
    };
    return {
        execPath: logDirectory,
        isSea: false,
        configFile: 'production.yaml',
        config: { 'Butler-SOS': { logLevel }, get: (key) => values[key] },
        values,
    };
}

/**
 * The last line without its time.
 *
 * @param {string[]} lines - Lines a transport was given.
 * @returns {string} The line's level and message.
 */
function lastOf(lines) {
    return lines.at(-1).replace(/^\S+ /, '');
}

const LINE = `Could not write to http://admin:${SECRET}@influxdb:8086, token=${SECRET}`;
const MASKED = 'Could not write to http://[REDACTED]@influxdb:8086, token=[REDACTED]';

describe('credentials in log lines', () => {
    test.each(['error', 'warn', 'info', 'verbose', 'debug', 'silly'])(
        'are masked at %s level, on the console and in the log file',
        (level) => {
            settings = makeSettings({ logLevel: 'silly', fileLogging: true });
            initLogging(settings, { stdout: new PassThrough() });

            settings.logger[level](LINE);

            expect(lastOf(consoleLines)).toBe(`${level}: ${MASKED}`);
            expect(lastOf(fileLines)).toBe(`${level}: ${MASKED}`);
        }
    );

    test('are masked in a log file turned on by a config reload', () => {
        settings = makeSettings();
        initLogging(settings, { stdout: new PassThrough() });
        settings.values['Butler-SOS.fileLogging'] = true;

        applyLoggingSettings(settings);
        settings.logger.warn(LINE);

        expect(lastOf(fileLines)).toBe(`warn: ${MASKED}`);
    });

    test('are masked while Butler SOS waits for a valid config', () => {
        settings = { options: {} };
        initFallbackLogging(settings, { stdout: new PassThrough() });

        settings.logger.error(LINE);

        expect(lastOf(consoleLines)).toBe(`error: ${MASKED}`);
    });

    test.each([
        ['an Error', new Error(LINE), MASKED],
        ['an address', new URL(`https://admin:${SECRET}@host/x`), 'https://[REDACTED]@host/x'],
        ['an object', { password: SECRET, port: 8086 }, '{"password":"[REDACTED]","port":8086}'],
    ])('are masked in %s logged as it is', (_what, message, expected) => {
        settings = makeSettings();
        initLogging(settings, { stdout: new PassThrough() });

        settings.logger.log({ level: 'error', message });

        expect(lastOf(consoleLines)).toBe(`error: ${expected}`);
    });

    test('are masked in an error logged after a text', () => {
        settings = makeSettings({ fileLogging: true });
        initLogging(settings, { stdout: new PassThrough() });

        settings.logger.error('MQTT:', new Error(LINE));

        expect([...consoleLines, ...fileLines].join('\n')).not.toContain(SECRET);
        expect(lastOf(consoleLines)).toContain('MQTT:');
    });

    test('leave the rest of a line as it was', () => {
        settings = makeSettings();
        initLogging(settings, { stdout: new PassThrough() });
        const plain =
            'USER EVENT: LAB\\goran opened a session in http://sense/sales?x=1, tokens: 12, ok=true';

        settings.logger.info(plain);
        settings.logger.info('');
        settings.logger.info(undefined);

        expect(consoleLines.slice(-3).map((line) => line.replace(/^\S+ /, ''))).toEqual([
            `info: ${plain}`,
            'info: ',
            'info: undefined',
        ]);
    });
});
