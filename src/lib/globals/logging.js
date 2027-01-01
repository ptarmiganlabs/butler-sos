import winston from 'winston';
import 'winston-daily-rotate-file';
import upath from 'path';
import { resolveConfiguredDir } from '../resolve-configured-dir.js';
import { redactSensitivePatterns } from '../secret-patterns.js';
import { supportsColour } from '../util/terminal-colour.js';

/**
 * Writes one log entry as a line: its time, level and message, with the credentials in the message
 * masked.
 *
 * Every logger Butler SOS sets up writes its lines this way, so this is where a credential is
 * caught whatever part of Butler SOS, or an extension to it, logged it. Code that logs a value it
 * knows to be secret should still leave it out: the masking goes by how the text looks.
 *
 * @param {{timestamp?: unknown, level: string, message?: unknown}} info - The entry, as winston
 *     hands it over.
 * @returns {string} The line.
 */
function logLine(info) {
    return `${asText(info.timestamp)} ${info.level}: ${redactSensitivePatterns(asText(info.message))}`;
}

/**
 * A log entry's field as text: a string as it is, an Error, Buffer or URL as its own `toString`
 * gives it (for an Error, the message without the stack), and anything else as JSON.
 *
 * @param {unknown} value - The field.
 * @returns {string} The text.
 */
function asText(value) {
    if (typeof value === 'string') return value;
    if (value instanceof Error || value instanceof URL || Buffer.isBuffer(value)) {
        return value.toString();
    }
    return String(JSON.stringify(value));
}

/**
 * The format that colours each console line's level, or none when the console is not a colour
 * terminal.
 *
 * The console transport writes to standard output. When that is a file or a pipe, as for a
 * Windows service's log, `docker logs` or output redirected to a file, colour codes would show up
 * there as clutter such as `[32minfo[39m`, so those lines stay plain. The log file transport never
 * had colour and is not affected.
 *
 * @param {object} stdout - The stream console lines go to
 * @returns {object[]} The winston format to add, or none
 */
function consoleColour(stdout) {
    return supportsColour(stdout) ? [winston.format.colorize()] : [];
}

/**
 * What to say after a log folder Butler SOS cannot use, for the cause it failed with.
 *
 * - An absolute path: absolute paths used to be nested under the app folder, so a value such as
 *   /log that once meant a subfolder now points at the disk root.
 * - No permission: the folder exists, or its parent does, but the user Butler SOS runs as cannot
 *   write there. In the Docker image that is the image's own user, which a folder mounted from a
 *   Linux host must allow.
 *
 * @param {string} configured - Butler-SOS.logDirectory as the config gives it
 * @param {Error} err - The error the log file transport failed with
 *
 * @returns {string} The hints, each starting with a space, or an empty string
 */
function logDirectoryHints(configured, err) {
    let hints = '';
    if (upath.isAbsolute(String(configured ?? ''))) {
        hints +=
            ' Absolute paths are used as given; for a folder inside the Butler SOS folder, use a ' +
            'relative path such as "log".';
    }
    const code = err?.code ?? /^(EACCES|EPERM)\b/.exec(err?.message ?? '')?.[1];
    if (code === 'EACCES' || code === 'EPERM') {
        hints +=
            ' The user Butler SOS runs as needs permission to create and write that folder. In ' +
            'the Docker image that user is "node", uid 1000, so a folder mounted there from a ' +
            'Linux host must be writable by uid 1000.';
    }
    return hints;
}

/**
 * Creates the transport that writes the log to a file a day, in a folder.
 *
 * @param {object} settings - The settings object, with the config.
 * @param {string} dirname - The folder, resolved.
 * @returns {object} The transport.
 * @throws {Error} When Butler SOS cannot write log files to the folder.
 */
function createFileTransport(settings, dirname) {
    try {
        return new winston.transports.DailyRotateFile({
            dirname,
            filename: 'butler-sos.%DATE%.log',
            level: settings.config.get('Butler-SOS.logLevel'),
            datePattern: 'YYYY-MM-DD',
            maxFiles: '30d',
        });
    } catch (err) {
        throw new Error(
            `Cannot write log files to "${dirname}", set by Butler-SOS.logDirectory: ` +
                `${err.message.replace(/\.?$/, '.')}` +
                logDirectoryHints(settings.config.get('Butler-SOS.logDirectory'), err),
            { cause: err }
        );
    }
}

/**
 * Brings the running logger in line with the config, after it has been reloaded: the log level,
 * and whether, and to which folder, the log is written to files.
 *
 * The logger stays the same object, so every part holding it logs the new way. A log folder
 * Butler SOS cannot write to is logged as an error, and the log goes to the console only until
 * the config is fixed: unlike at startup, Butler SOS keeps running.
 *
 * @param {object} settings - The settings object, with the logger `initLogging` set up.
 * @returns {void}
 */
export function applyLoggingSettings(settings) {
    const level = settings.config.get('Butler-SOS.logLevel');
    const directory = settings.config.get('Butler-SOS.fileLogging')
        ? resolveConfiguredDir(settings.config.get('Butler-SOS.logDirectory'), settings.execPath)
        : undefined;

    const fileTransport = settings.logTransports.find(
        (transport) => transport instanceof winston.transports.DailyRotateFile
    );
    if (fileTransport && settings.logFileDirectory !== directory) {
        // Removing it makes winston close the file.
        settings.logger.remove(fileTransport);
        settings.logTransports.splice(settings.logTransports.indexOf(fileTransport), 1);
        settings.logFileDirectory = undefined;
    }

    for (const transport of settings.logTransports) {
        transport.level = level;
    }

    if (directory && settings.logFileDirectory !== directory) {
        try {
            const transport = createFileTransport(settings, directory);
            settings.logTransports.push(transport);
            settings.logger.add(transport);
            settings.logFileDirectory = directory;
        } catch (err) {
            settings.logger.error(`LOGGING: ${err.message} Logging to the console only.`);
        }
    }
}

/**
 * Initializes the logger and its transports.
 *
 * @param {object} settings - The settings object to populate
 * @param {object} [options] - Options, for tests.
 * @param {object} [options.stdout] - The stream console lines go to, which decides whether they
 *     are coloured.
 */
export function initLogging(settings, { stdout = process.stdout } = {}) {
    // Set up logger with timestamps, colour on a colour terminal, and optional logging to disk file
    settings.logTransports = [];

    settings.logTransports.push(
        new winston.transports.Console({
            name: 'console',
            level: settings.config.get('Butler-SOS.logLevel'),
            format: winston.format.combine(
                winston.format.errors({ stack: true }),
                winston.format.timestamp(),
                ...consoleColour(stdout),
                winston.format.simple(),
                winston.format.printf(logLine)
            ),
        })
    );

    let logDirectory;
    /**
     * Resolves the log file directory once, on first use. An absolute Butler-SOS.logDirectory is
     * used as given; a relative one starts from the executable's directory (the working directory
     * when not packaged). It is read only when something uses it: under
     * --skip-config-verification a config may lack it, and node-config's get() throws for a
     * missing key.
     *
     * @returns {string} The log file directory
     */
    const getLogDirectory = () =>
        (logDirectory ??= resolveConfiguredDir(
            settings.config.get('Butler-SOS.logDirectory'),
            settings.execPath
        ));

    if (
        settings.config['Butler-SOS'].logLevel === 'verbose' ||
        settings.config['Butler-SOS'].logLevel === 'debug' ||
        settings.config['Butler-SOS'].logLevel === 'silly'
    ) {
        // Are we in a packaged app?
        if (settings.isSea) {
            console.log(`Running in packaged app. Executable path: ${settings.execPath}`);
        } else {
            console.log(
                `Running in non-packaged environment. Executable path: ${settings.execPath}`
            );
        }

        console.log(`Log file directory: ${getLogDirectory()}`);

        console.log(`upath.dirname(process.execPath): ${upath.dirname(process.execPath)}`);
        console.log(`process.cwd(): ${process.cwd()}`);
    }

    if (settings.config.get('Butler-SOS.fileLogging')) {
        const dirname = getLogDirectory();
        settings.logTransports.push(createFileTransport(settings, dirname));
        settings.logFileDirectory = dirname;
    }

    settings.logger = winston.createLogger({
        transports: settings.logTransports,
        format: winston.format.combine(winston.format.timestamp(), winston.format.printf(logLine)),
    });

    // Show contents of environment variables controlling config file location and name
    settings.logger.debug(`NODE_CONFIG_DIR: ${process.env.NODE_CONFIG_DIR}`);
    settings.logger.debug(`NODE_ENV: ${process.env.NODE_ENV}`);

    // Output config file name and path to log
    settings.logger.info(`Using config file: ${settings.configFile}`);

    /**
     * Returns the current logging level.
     *
     * @returns {string} The current logging level.
     */
    settings.getLoggingLevel = () =>
        settings.logTransports.find((transport) => transport.name === 'console').level;
}

/**
 * Sets up a console-only logger, for when the config is not valid.
 *
 * Under `--on-invalid-config wait` Butler SOS stays up on a config it cannot use, so the config's
 * own logging settings cannot be trusted either: a log level or log folder may be among what is
 * wrong. This logger writes to the console only, which is where a service manager or Docker
 * collects output from, at the level `--loglevel` gives, or `info`. Its lines are coloured only on a
 * colour terminal, like the console lines of the normal logger.
 *
 * @param {object} settings - The settings object to populate
 * @param {object} [options] - Options, for tests.
 * @param {object} [options.stdout] - The stream console lines go to, which decides whether they
 *     are coloured.
 */
export function initFallbackLogging(settings, { stdout = process.stdout } = {}) {
    settings.logTransports = [
        new winston.transports.Console({
            name: 'console',
            level: settings.options?.loglevel || 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                ...consoleColour(stdout),
                winston.format.printf(logLine)
            ),
        }),
    ];

    settings.logger = winston.createLogger({ transports: settings.logTransports });

    /**
     * Returns the current logging level.
     *
     * @returns {string} The current logging level.
     */
    settings.getLoggingLevel = () => settings.logTransports[0].level;
}
