import { describe, expect, jest, test } from '@jest/globals';
import { Writable } from 'stream';

import { dropWritesToLostConsole } from '../lost-console.js';

/**
 * A console stream whose other end has gone away: every write fails, as writing to a closed
 * terminal does.
 *
 * @returns {Writable} The stream.
 */
const lostConsole = () =>
    new Writable({
        write(_chunk, _encoding, callback) {
            callback(Object.assign(new Error('write EIO'), { code: 'EIO' }));
        },
    });

/**
 * Waits for the stream's error, if there is one, to have been emitted.
 *
 * @returns {Promise<void>}
 */
const nextTicks = () => new Promise((resolve) => setImmediate(resolve));

/**
 * The globals, as far as a lost console needs them.
 *
 * @param {boolean} fileLogging - Butler-SOS.fileLogging.
 * @returns {object} The globals.
 */
const settingsWith = (fileLogging) => ({
    logger: { warn: jest.fn() },
    config: { get: (key) => (key === 'Butler-SOS.fileLogging' ? fileLogging : undefined) },
});

describe('dropWritesToLostConsole', () => {
    test('with file logging on, a write to a lost console throws nothing, and the log files say so once', async () => {
        const stdout = lostConsole();
        const stderr = lostConsole();
        const settings = settingsWith(true);
        const crash = jest.fn();
        dropWritesToLostConsole({
            streams: [stdout, stderr],
            loadSettings: async () => settings,
            crash,
        });

        expect(() => stdout.write('a log line\n')).not.toThrow();
        expect(() => stderr.write('an error\n')).not.toThrow();
        expect(() => stdout.write('another log line\n')).not.toThrow();
        // An error that nothing listened for would end the test run here.
        await nextTicks();

        expect(stdout.destroyed).toBe(true);
        expect(stderr.destroyed).toBe(true);
        expect(settings.logger.warn).toHaveBeenCalledTimes(1);
        expect(settings.logger.warn).toHaveBeenCalledWith(
            'MAIN: The console Butler SOS writes to has gone away (EIO). Butler SOS carries on, and logs to its log files only.'
        );
        expect(crash).not.toHaveBeenCalled();
    });

    test('with file logging off, in a terminal, Butler SOS carries on, for the stop that closing it starts', async () => {
        const stdout = Object.assign(lostConsole(), { isTTY: true });
        const crash = jest.fn();
        dropWritesToLostConsole({
            streams: [stdout],
            loadSettings: async () => settingsWith(false),
            crash,
        });

        stdout.write('a log line\n');
        await nextTicks();

        expect(crash).not.toHaveBeenCalled();
    });

    test('with file logging off, outside a terminal, Butler SOS exits, as nothing else records its log', async () => {
        const stdout = lostConsole();
        const stderr = lostConsole();
        const settings = settingsWith(false);
        const crash = jest.fn();
        dropWritesToLostConsole({
            streams: [stdout, stderr],
            loadSettings: async () => settings,
            crash,
        });

        stdout.write('a log line\n');
        stderr.write('an error\n');
        await nextTicks();

        expect(crash).toHaveBeenCalledTimes(1);
        expect(crash).toHaveBeenCalledWith(expect.objectContaining({ code: 'EIO' }));
        expect(settings.logger.warn).not.toHaveBeenCalled();
    });

    test('before the globals can be had, it acts as with file logging off', async () => {
        const stdout = lostConsole();
        const crash = jest.fn();
        dropWritesToLostConsole({
            streams: [stdout],
            loadSettings: async () => {
                throw new Error('not loaded');
            },
            crash,
        });

        stdout.write('a log line\n');
        await nextTicks();

        expect(crash).toHaveBeenCalledTimes(1);
    });

    test('without it, a write to a lost console is an error nobody handles', async () => {
        const stdout = lostConsole();
        const unhandled = new Promise((resolve) => stdout.once('error', resolve));

        stdout.write('a log line\n');

        await expect(unhandled).resolves.toMatchObject({ code: 'EIO' });
    });
});
