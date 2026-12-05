import { describe, expect, test } from '@jest/globals';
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

describe('dropWritesToLostConsole', () => {
    test('a write to a lost console throws nothing, then or later', async () => {
        const stdout = lostConsole();
        const stderr = lostConsole();
        dropWritesToLostConsole({ streams: [stdout, stderr] });

        expect(() => stdout.write('a log line\n')).not.toThrow();
        expect(() => stderr.write('an error\n')).not.toThrow();
        expect(() => stdout.write('another log line\n')).not.toThrow();
        // An error that nothing listened for would end the test run here.
        await nextTicks();

        expect(stdout.destroyed).toBe(true);
        expect(stderr.destroyed).toBe(true);
    });

    test('without it, a write to a lost console is an error nobody handles', async () => {
        const stdout = lostConsole();
        const unhandled = new Promise((resolve) => stdout.once('error', resolve));

        stdout.write('a log line\n');

        await expect(unhandled).resolves.toMatchObject({ code: 'EIO' });
    });
});
