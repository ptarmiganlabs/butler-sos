import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { jest, describe, expect, test, beforeEach, afterEach, afterAll } from '@jest/globals';
import winston from 'winston';

import { initFallbackLogging, initLogging } from '../logging.js';

/**
 * Whether console log lines are coloured.
 *
 * Console lines used to be coloured whatever the console was. Run as a Windows service, Butler SOS's
 * console output goes to the service log, and there every line read like
 * `2026-11-30T17:36:24.454Z [32minfo[39m: ...`; the same went for `docker logs` and for output
 * redirected to a file. Colour now depends on whether standard output is a colour terminal.
 *
 * These tests use the real winston, and stand-in streams for standard output, so their results do
 * not depend on the terminal or colour settings of whoever runs them. They read the line each
 * transport would write rather than its output.
 */

const ESC = '\u001b[';
const MESSAGE = Symbol.for('message');

const logDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-logging-colour-'));

/** Lines handed to the console transport, as it would write them. */
let consoleLines;
/** Lines handed to the log file transport, as it would write them. */
let fileLines;

beforeEach(() => {
    consoleLines = [];
    fileLines = [];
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

afterEach(() => {
    jest.restoreAllMocks();
});

afterAll(() => {
    fs.rmSync(logDirectory, { recursive: true, force: true });
});

/**
 * A colour terminal, a terminal without colour, or a file or pipe, as standard output.
 *
 * @param {'colour'|'no colour'|'redirected'} kind - Which.
 * @returns {PassThrough} The stand-in stream.
 */
function stdoutThatIs(kind) {
    const stream = new PassThrough();
    if (kind !== 'redirected') {
        stream.isTTY = true;
        stream.hasColors = () => kind === 'colour';
    }
    return stream;
}

/**
 * Settings initLogging reads, for a config that logs at info level.
 *
 * @param {boolean} fileLogging - Butler-SOS.fileLogging.
 * @returns {object} Settings stand-in.
 */
function makeSettings(fileLogging) {
    const values = {
        'Butler-SOS.logLevel': 'info',
        'Butler-SOS.fileLogging': fileLogging,
        'Butler-SOS.logDirectory': logDirectory,
    };
    return {
        execPath: logDirectory,
        isSea: false,
        configFile: 'production.yaml',
        config: { 'Butler-SOS': { logLevel: 'info' }, get: (key) => values[key] },
    };
}

/**
 * Sets the given properties on process.stdout while fn runs, and puts back what was there.
 *
 * @param {object} props - Properties to set.
 * @param {() => void} fn - What to run.
 */
function withStdout(props, fn) {
    const saved = Object.keys(props).map((key) => [
        key,
        Object.getOwnPropertyDescriptor(process.stdout, key),
    ]);
    try {
        for (const [key, value] of Object.entries(props)) {
            Object.defineProperty(process.stdout, key, { value, configurable: true });
        }
        fn();
    } finally {
        for (const [key, descriptor] of saved) {
            if (descriptor) Object.defineProperty(process.stdout, key, descriptor);
            else delete process.stdout[key];
        }
    }
}

describe('initLogging console colour', () => {
    test('colours the level on a colour terminal', () => {
        initLogging(makeSettings(false), { stdout: stdoutThatIs('colour') });

        expect(consoleLines).toEqual([
            expect.stringMatching(
                /^\S+ \u001b\[32minfo\u001b\[39m: Using config file: production\.yaml$/
            ),
        ]);
    });

    test.each(['redirected', 'no colour'])('writes plain lines when the console is %s', (kind) => {
        // Redirected: a file or pipe, such as a Windows service's log or docker logs.
        // No colour: a terminal with NO_COLOR or TERM=dumb set, or without colour support.
        initLogging(makeSettings(false), { stdout: stdoutThatIs(kind) });

        expect(consoleLines).toEqual([
            expect.stringMatching(/^\S+ info: Using config file: production\.yaml$/),
        ]);
    });

    test('keeps log file lines plain on a colour terminal', async () => {
        // The file transport never had colour; colouring the console must not reach it.
        const settings = makeSettings(true);
        initLogging(settings, { stdout: stdoutThatIs('colour') });

        // The log file opens in the background; let it close before its folder is removed.
        const fileTransport = settings.logTransports[1];
        await new Promise((resolve) => {
            fileTransport.once('finish', resolve);
            fileTransport.close();
        });

        expect(consoleLines[0]).toContain(ESC);
        expect(fileLines).toEqual([
            expect.stringMatching(/^\S+ info: Using config file: production\.yaml$/),
        ]);
    });

    test.each([
        [true, true],
        [false, false],
    ])('decides by standard output when not told otherwise (terminal: %s)', (isTTY, coloured) => {
        withStdout({ isTTY, hasColors: () => true }, () => initLogging(makeSettings(false)));

        expect(consoleLines[0].includes(ESC)).toBe(coloured);
    });
});

describe('initFallbackLogging console colour', () => {
    test('colours the level on a colour terminal', () => {
        const settings = { options: {} };
        initFallbackLogging(settings, { stdout: stdoutThatIs('colour') });

        settings.logger.info('Config is not valid.');

        expect(consoleLines).toEqual([
            expect.stringMatching(/^\S+ \u001b\[32minfo\u001b\[39m: Config is not valid\.$/),
        ]);
    });

    test.each(['redirected', 'no colour'])('writes plain lines when the console is %s', (kind) => {
        const settings = { options: {} };
        initFallbackLogging(settings, { stdout: stdoutThatIs(kind) });

        settings.logger.info('Config is not valid.');

        expect(consoleLines).toEqual([expect.stringMatching(/^\S+ info: Config is not valid\.$/)]);
    });

    test.each([
        [true, true],
        [false, false],
    ])('decides by standard output when not told otherwise (terminal: %s)', (isTTY, coloured) => {
        const settings = { options: {} };
        withStdout({ isTTY, hasColors: () => true }, () => initFallbackLogging(settings));

        settings.logger.info('Config is not valid.');

        expect(consoleLines[0].includes(ESC)).toBe(coloured);
    });
});
