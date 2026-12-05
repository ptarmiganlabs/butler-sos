import path from 'node:path';
import { jest, describe, expect, test, beforeEach, afterEach } from '@jest/globals';

/**
 * Where initLogging puts log files.
 *
 * An absolute Butler-SOS.logDirectory used to be appended to the executable's directory, so
 * /var/log/butler-sos became <execPath>/var/log/butler-sos, and on Windows D:\logs became the
 * invalid C:\Program Files\Butler SOS\D:\logs. These tests exist to make the following mutations
 * fail. If they are ever rewritten, check them the same way: make each change in logging.js and
 * confirm this file goes red.
 *
 * - building the rotating file transport's dirname with upath.join(execPath, logDirectory)
 * - doing the same in the "Log file directory" startup line
 * - joining rather than resolving relative paths, which mangles a drive-relative C:logs
 * - reading Butler-SOS.logDirectory when nothing uses it, or more than once
 * - letting a log directory that cannot be created fail without naming the setting
 */

// logging.js and the directory resolver it uses import Node's own 'path', so they follow the
// rules of the OS running them, and CI runs on Linux only. This stand-in forwards every property
// to platformPath, which each describe block sets to POSIX or Windows rules, so both are
// exercised on every OS whichever path functions the code calls.
let platformPath = path.posix;
const pathDelegate = new Proxy({}, { get: (_target, name) => platformPath[name] });
jest.unstable_mockModule('path', () => ({ default: pathDelegate }));

const mockDailyRotateFile = jest.fn();
jest.unstable_mockModule('winston', () => ({
    default: {
        createLogger: jest.fn(() => ({ debug: jest.fn(), info: jest.fn() })),
        format: {
            combine: jest.fn(),
            errors: jest.fn(),
            timestamp: jest.fn(),
            colorize: jest.fn(),
            simple: jest.fn(),
            printf: jest.fn(),
        },
        transports: {
            Console: jest.fn(),
            DailyRotateFile: mockDailyRotateFile,
        },
    },
}));
jest.unstable_mockModule('winston-daily-rotate-file', () => ({ default: {} }));

const { applyLoggingSettings, initFallbackLogging, initLogging } = await import('../logging.js');
const winston = (await import('winston')).default;

const LOG_DIRECTORY_LINE = 'Log file directory: ';

/**
 * Builds the settings object initLogging reads. Its config.get() throws for a missing key, the
 * way node-config does.
 *
 * @param {object} options - Values for the settings under test.
 * @param {string} options.execPath - Directory Butler SOS resolves relative paths against.
 * @param {string} [options.logDirectory] - Butler-SOS.logDirectory. Omit it to leave the setting
 *   out of the config entirely.
 * @param {string} [options.logLevel] - Butler-SOS.logLevel. Debug prints the startup lines.
 * @param {boolean} [options.fileLogging] - Butler-SOS.fileLogging.
 * @returns {object} Settings stand-in.
 */
function makeSettings({ execPath, logDirectory, logLevel = 'debug', fileLogging = true }) {
    const values = {
        'Butler-SOS.logLevel': logLevel,
        'Butler-SOS.fileLogging': fileLogging,
        'Butler-SOS.logDirectory': logDirectory,
    };

    return {
        execPath,
        isSea: false,
        configFile: 'production.yaml',
        config: {
            'Butler-SOS': { logLevel },
            get: jest.fn((key) => {
                if (values[key] === undefined) {
                    throw new Error(`Configuration property "${key}" is not defined`);
                }
                return values[key];
            }),
        },
    };
}

/**
 * Runs initLogging and reports the log directory each of its two outputs used.
 *
 * @param {object} settings - Settings from makeSettings.
 * @returns {object} `printed`: the directory in the "Log file directory" startup line.
 *   `dirname`: the directory handed to the rotating file transport.
 */
function logDirectoriesUsed(settings) {
    initLogging(settings);

    const line = console.log.mock.calls
        .map(([message]) => String(message))
        .find((message) => message.startsWith(LOG_DIRECTORY_LINE));

    return {
        printed: line?.slice(LOG_DIRECTORY_LINE.length),
        dirname: mockDailyRotateFile.mock.calls[0]?.[0].dirname,
    };
}

describe('initLogging log file directory', () => {
    beforeEach(() => {
        jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        console.log.mockRestore();
    });

    describe('with POSIX path rules (Linux, macOS)', () => {
        const execPath = '/opt/butler-sos';

        beforeEach(() => {
            platformPath = path.posix;
        });

        test.each(['log', './log'])(
            'resolves relative "%s" against the executable directory',
            (logDirectory) => {
                expect(logDirectoriesUsed(makeSettings({ execPath, logDirectory }))).toEqual({
                    printed: '/opt/butler-sos/log',
                    dirname: '/opt/butler-sos/log',
                });
            }
        );

        test('uses an absolute path as given', () => {
            const logDirectory = '/var/log/butler-sos';

            expect(logDirectoriesUsed(makeSettings({ execPath, logDirectory }))).toEqual({
                printed: logDirectory,
                dirname: logDirectory,
            });
        });
    });

    describe('with Windows path rules', () => {
        const execPath = 'C:\\Program Files\\Butler SOS';

        beforeEach(() => {
            platformPath = path.win32;
        });

        test('resolves relative "log" against the executable directory', () => {
            expect(logDirectoriesUsed(makeSettings({ execPath, logDirectory: 'log' }))).toEqual({
                printed: 'C:\\Program Files\\Butler SOS\\log',
                dirname: 'C:\\Program Files\\Butler SOS\\log',
            });
        });

        test('resolves drive-relative "C:logs" against the executable directory', () => {
            // Joining would give C:\Program Files\Butler SOS\C:logs, which is not a valid path.
            expect(logDirectoriesUsed(makeSettings({ execPath, logDirectory: 'C:logs' }))).toEqual({
                printed: 'C:\\Program Files\\Butler SOS\\logs',
                dirname: 'C:\\Program Files\\Butler SOS\\logs',
            });
        });

        test.each([
            'D:\\Butler SOS\\log',
            'D:/Butler SOS/log',
            // No drive letter: the root of the current drive. These were joined onto the
            // executable directory before, so they are the values whose meaning changed.
            '\\logs',
            '/logs',
            '\\\\fileserver\\share\\butler-sos',
        ])('uses absolute "%s" as given', (logDirectory) => {
            expect(logDirectoriesUsed(makeSettings({ execPath, logDirectory }))).toEqual({
                printed: logDirectory,
                dirname: logDirectory,
            });
        });
    });

    test('does not read logDirectory when neither file logging nor startup output uses it', () => {
        // --skip-config-verification skips the schema check too, so a config without this
        // setting can reach initLogging, and node-config's get() throws for it. Such a config
        // starts today because the setting is only read when something uses it. Reading it up
        // front would stop it starting.
        platformPath = path.posix;
        const settings = makeSettings({
            execPath: '/opt/butler-sos',
            logLevel: 'info',
            fileLogging: false,
        });

        expect(() => initLogging(settings)).not.toThrow();
        expect(mockDailyRotateFile).not.toHaveBeenCalled();
    });

    test('reads logDirectory once when both the startup line and the log file use it', () => {
        platformPath = path.posix;
        const settings = makeSettings({ execPath: '/opt/butler-sos', logDirectory: 'log' });

        initLogging(settings);

        const reads = settings.config.get.mock.calls.filter(
            ([key]) => key === 'Butler-SOS.logDirectory'
        );
        expect(reads).toHaveLength(1);
    });

    // A value such as /log that once meant a subfolder now points at the disk root, and an
    // unexplained EACCES from mkdir would leave an admin guessing why startup fails. Each hint is
    // given only for its own cause: the absolute-path hint for an absolute path, and the
    // permission hint for EACCES or EPERM (#1600, where the relative "log" got the absolute-path
    // hint in a Docker image whose folder was not writable). The second cause, from the rotating
    // file transport, already ends in a full stop.
    const ABSOLUTE =
        ' Absolute paths are used as given; for a folder inside the Butler SOS folder, use a ' +
        'relative path such as "log".';
    const PERMISSION =
        ' The user Butler SOS runs as needs permission to create and write that folder. In the ' +
        'Docker image that user is "node", uid 1000, so a folder mounted there from a Linux host ' +
        'must be writable by uid 1000.';
    test.each([
        [
            '/log',
            '/log',
            "EACCES: permission denied, mkdir '/log/'",
            undefined,
            `EACCES: permission denied, mkdir '/log/'.${ABSOLUTE}${PERMISSION}`,
        ],
        [
            '/log',
            '/log',
            'Your path or filename contain an invalid character.',
            undefined,
            `Your path or filename contain an invalid character.${ABSOLUTE}`,
        ],
        [
            'log',
            '/opt/butler-sos/log',
            "permission denied, mkdir '/opt/butler-sos/log/'",
            'EACCES',
            `permission denied, mkdir '/opt/butler-sos/log/'.${PERMISSION}`,
        ],
        [
            'log',
            '/opt/butler-sos/log',
            "EPERM: operation not permitted, mkdir '/opt/butler-sos/log/'",
            undefined,
            `EPERM: operation not permitted, mkdir '/opt/butler-sos/log/'.${PERMISSION}`,
        ],
        [
            'log',
            '/opt/butler-sos/log',
            'Your path or filename contain an invalid character.',
            undefined,
            'Your path or filename contain an invalid character.',
        ],
    ])(
        'names the setting when the log directory %s cannot be used: %s, %s',
        (logDirectory, dirname, causeMessage, code, shown) => {
            platformPath = path.posix;
            const cause = Object.assign(new Error(causeMessage), code ? { code } : {});
            mockDailyRotateFile.mockImplementationOnce(() => {
                throw cause;
            });
            const settings = makeSettings({ execPath: '/opt/butler-sos', logDirectory });

            expect(() => initLogging(settings)).toThrow(
                expect.objectContaining({
                    message: `Cannot write log files to "${dirname}", set by Butler-SOS.logDirectory: ${shown}`,
                    cause,
                })
            );
        }
    );
});

describe('initFallbackLogging', () => {
    test('logs to the console only, without reading the config', () => {
        // The config is not valid when this runs, so its log level and log folder cannot be
        // trusted, and node-config may hold nothing at all.
        winston.transports.Console.mockClear();
        mockDailyRotateFile.mockClear();
        const settings = {
            options: {},
            config: {
                get: () => {
                    throw new Error('read the config');
                },
            },
        };

        initFallbackLogging(settings);

        expect(winston.transports.Console).toHaveBeenCalledTimes(1);
        expect(winston.transports.Console).toHaveBeenCalledWith(
            expect.objectContaining({ level: 'info' })
        );
        expect(mockDailyRotateFile).not.toHaveBeenCalled();
        expect(settings.logger).toBeDefined();
    });

    test('uses the --loglevel given on the command line', () => {
        winston.transports.Console.mockClear();
        const settings = { options: { loglevel: 'debug' } };

        initFallbackLogging(settings);

        expect(winston.transports.Console).toHaveBeenCalledWith(
            expect.objectContaining({ level: 'debug' })
        );
    });
});

describe('applyLoggingSettings', () => {
    const execPath = '/opt/butler-sos';

    beforeEach(() => {
        platformPath = path.posix;
        mockDailyRotateFile.mockReset();
    });

    /**
     * Settings as they are once a reloaded config is in place: the logger and its transports as
     * they were set up, and the new logging settings in the config.
     *
     * @param {object} options - The settings.
     * @param {string} options.logLevel - Butler-SOS.logLevel now.
     * @param {boolean} options.fileLogging - Butler-SOS.fileLogging now.
     * @param {string} [options.logDirectory] - Butler-SOS.logDirectory now.
     * @param {string} [options.logFileDirectory] - The folder log files went to so far; none
     *     when they went to no file.
     * @returns {{settings: object, consoleTransport: object, fileTransport?: object}} The
     *     settings, and the transports that were in place.
     */
    function reloadedSettings({ logLevel, fileLogging, logDirectory = 'log', logFileDirectory }) {
        const settings = makeSettings({ execPath, logDirectory, logLevel, fileLogging });
        const consoleTransport = { name: 'console', level: 'info' };
        settings.logTransports = [consoleTransport];
        let fileTransport;
        if (logFileDirectory) {
            fileTransport = new mockDailyRotateFile();
            fileTransport.level = 'info';
            settings.logTransports.push(fileTransport);
            settings.logFileDirectory = logFileDirectory;
        }
        settings.logger = { add: jest.fn(), remove: jest.fn(), error: jest.fn() };
        return { settings, consoleTransport, fileTransport };
    }

    test('sets the new log level on every transport, and keeps the log file', () => {
        const { settings, consoleTransport, fileTransport } = reloadedSettings({
            logLevel: 'debug',
            fileLogging: true,
            logFileDirectory: '/opt/butler-sos/log',
        });

        applyLoggingSettings(settings);

        expect(consoleTransport.level).toBe('debug');
        expect(fileTransport.level).toBe('debug');
        expect(settings.logger.remove).not.toHaveBeenCalled();
        expect(settings.logger.add).not.toHaveBeenCalled();
    });

    test('starts writing log files when file logging is turned on', () => {
        const { settings } = reloadedSettings({ logLevel: 'info', fileLogging: true });

        applyLoggingSettings(settings);

        expect(mockDailyRotateFile).toHaveBeenCalledWith(
            expect.objectContaining({ dirname: '/opt/butler-sos/log', level: 'info' })
        );
        expect(settings.logger.add).toHaveBeenCalledTimes(1);
        expect(settings.logTransports).toHaveLength(2);
        expect(settings.logFileDirectory).toBe('/opt/butler-sos/log');
    });

    test('stops writing log files when file logging is turned off', () => {
        const { settings, fileTransport } = reloadedSettings({
            logLevel: 'info',
            fileLogging: false,
            logFileDirectory: '/opt/butler-sos/log',
        });

        applyLoggingSettings(settings);

        expect(settings.logger.remove).toHaveBeenCalledWith(fileTransport);
        expect(settings.logTransports).not.toContain(fileTransport);
        expect(settings.logFileDirectory).toBeUndefined();
        expect(settings.logger.add).not.toHaveBeenCalled();
    });

    test('moves the log files to a new log folder', () => {
        const { settings, fileTransport } = reloadedSettings({
            logLevel: 'info',
            fileLogging: true,
            logDirectory: '/var/log/butler-sos',
            logFileDirectory: '/opt/butler-sos/log',
        });

        applyLoggingSettings(settings);

        expect(settings.logger.remove).toHaveBeenCalledWith(fileTransport);
        expect(mockDailyRotateFile).toHaveBeenLastCalledWith(
            expect.objectContaining({ dirname: '/var/log/butler-sos' })
        );
        expect(settings.logFileDirectory).toBe('/var/log/butler-sos');
    });

    test('logs to the console only, and keeps running, when the new log folder cannot be used', () => {
        const { settings } = reloadedSettings({
            logLevel: 'info',
            fileLogging: true,
            logDirectory: '/log',
        });
        mockDailyRotateFile.mockImplementationOnce(() => {
            throw Object.assign(new Error("EACCES: permission denied, mkdir '/log/'"), {
                code: 'EACCES',
            });
        });

        expect(() => applyLoggingSettings(settings)).not.toThrow();

        expect(settings.logger.error).toHaveBeenCalledWith(
            expect.stringMatching(
                /^LOGGING: Cannot write log files to "\/log", set by Butler-SOS\.logDirectory: .* Logging to the console only\.$/
            )
        );
        expect(settings.logTransports).toHaveLength(1);
        expect(settings.logFileDirectory).toBeUndefined();
    });
});
