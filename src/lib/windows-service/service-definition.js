/**
 * What the Butler SOS Windows service runs, and the WinSW configuration that describes it.
 *
 * Everything here is pure: it takes the parsed command line and paths, and returns text. The
 * install itself, which runs commands and writes files, is in `windows-service.js`.
 */

import path from 'node:path';
import { SECRET_KEY_NAME_REGEX } from '../secret-patterns.js';

/**
 * The service's name when none is given: WinSW's id, and the name of the registry key under
 * Services.
 */
export const SERVICE_ID = 'butler-sos';

/** The one-line description the service has in services.msc when none is given. */
export const SERVICE_DESCRIPTION =
    'Butler SOS: real-time operational metrics and events from Qlik Sense Enterprise on Windows.';

/** The longest display name Windows takes, in characters. */
const MAX_DISPLAY_NAME_LENGTH = 256;

/**
 * The longest service name Butler SOS takes, in characters. Windows takes 256, but the name is
 * also part of the service's folder, `service-<name>`, and the wrapper (WinSW for .NET Framework
 * 4.6.1) cannot use a path longer than 260 characters. 80 leaves room for the config folder.
 */
const MAX_SERVICE_NAME_LENGTH = 80;

/**
 * What a service name may be: letters, digits, `-`, `_` and `.`, starting with a letter or digit
 * and not ending with `.`. That keeps it valid for Windows, and safe in a registry path, a
 * PowerShell string and a folder name: Windows drops a trailing dot from a folder name, so
 * `prod.` and `prod` would share a folder.
 */
const SERVICE_NAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9_-])?$/;

/**
 * Control characters, such as a line break, which have no place in a name or description: the C0
 * and C1 controls, and the Unicode line and paragraph separators.
 */
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/**
 * Whether a name is the default service, `butler-sos`. Windows names are not case sensitive, so
 * `Butler-SOS` is that service too.
 *
 * @param {string} serviceName - The service's name.
 * @returns {boolean} True for the default service.
 */
export function isDefaultServiceName(serviceName) {
    return serviceName.toLowerCase() === SERVICE_ID;
}

/**
 * The wrapper's base name. WinSW finds its configuration by its own name, so
 * butler-sos-service.exe reads butler-sos-service.xml beside it.
 */
export const WRAPPER_BASE_NAME = 'butler-sos-service';

/**
 * The command-line options that ask for a service install or removal, or say which service, by
 * attribute name. None of them is on the service's own command line.
 */
const SERVICE_OPTION_KEYS = new Set([
    'installService',
    'uninstallService',
    'serviceName',
    'serviceDisplayName',
    'serviceDescription',
]);

/**
 * An option whose value is a file or folder, recognised by the name of its value in the option's
 * flags: `-c, --configfile <file>`. Such a value becomes a full path, as the service's working
 * folder is not the prompt's. An option a variant build adds is recognised the same way.
 */
const PATH_VALUE_WORD = /file|path|dir|folder/i;

/**
 * Whether an option's value is a file or folder, by the name of its value in the option's flags.
 *
 * @param {string} flags - The option's flags, such as `-c, --configfile <file>`.
 * @returns {boolean} True when the value's name says it is a file or folder.
 */
function takesPath(flags) {
    const start = flags.indexOf('<');
    const end = flags.indexOf('>', start + 1);
    return start !== -1 && end !== -1 && PATH_VALUE_WORD.test(flags.slice(start + 1, end));
}

/**
 * Quotes one argument for a Windows command line, so that a program reading it the usual way
 * (the Microsoft C runtime's rules, as Node does) gets it back unchanged.
 *
 * An argument with no space, tab or double quote is left as it is. Any other is put in double
 * quotes, a double quote inside it is escaped with a backslash, and backslashes are doubled only
 * where they come right before a double quote, the closing one included. Elsewhere a backslash
 * is literal, so `C:\ButlerSOS\config` needs no escaping.
 *
 * @param {string} argument - The argument.
 * @returns {string} The argument as it is written on a command line.
 */
export function quoteWindowsArgument(argument) {
    if (argument !== '' && !/[\s"]/.test(argument)) {
        return argument;
    }

    let quoted = '"';
    let backslashes = 0;
    for (const character of argument) {
        if (character === '\\') {
            backslashes += 1;
            continue;
        }
        if (character === '"') {
            quoted += `${'\\'.repeat(backslashes * 2 + 1)}"`;
        } else {
            quoted += `${'\\'.repeat(backslashes)}${character}`;
        }
        backslashes = 0;
    }
    return `${quoted}${'\\'.repeat(backslashes * 2)}"`;
}

/**
 * Joins arguments into a Windows command line.
 *
 * @param {string[]} args - The arguments.
 * @returns {string} The command line.
 */
export function joinWindowsArguments(args) {
    return args.map(quoteWindowsArgument).join(' ');
}

/**
 * Rebuilds the arguments the service is to run Butler SOS with, from the command line given with
 * `--install-service`.
 *
 * The options are taken from what Commander parsed, not from the raw text, so that every way of
 * writing an option (`-c file`, `--configfile=file`, `-cfile`) comes out the same. Only options
 * given on the command line are kept, defaults are left to Butler SOS, and so are the two
 * service options. A value that is a file or folder becomes a full path.
 *
 * Secrets are refused rather than kept: the arguments are written into the service's XML file in
 * plain text, where anyone who can read the folder can read them. The New Relic options are
 * refused together, since they only work as a set, and their place is the config file.
 *
 * @param {import('commander').Command} program - The parsed command line.
 * @param {object} [options] - Options.
 * @param {(value: string) => string} [options.resolvePath] - Makes a path a full path.
 * @returns {{ args: string[], refused: { flag: string, reason: string }[] }} The arguments, and
 *     the options that were refused, with why.
 */
export function serviceArgumentsFrom(
    program,
    { resolvePath = (value) => path.resolve(value) } = {}
) {
    const args = [];
    const refused = [];
    const withValue = new Set();

    for (const option of program.options) {
        const key = option.attributeName();
        if (SERVICE_OPTION_KEYS.has(key) || program.getOptionValueSource(key) !== 'cli') {
            continue;
        }

        const flag = option.long ?? option.short;
        const reason = refusalReason(flag);
        if (reason) {
            refused.push({ flag, reason });
            continue;
        }

        const value = program.getOptionValue(key);
        const takesValue = option.required || option.optional;
        if (!takesValue || value === true) {
            // A flag, or an optional value left out: --skip-config-verification, --no-color. Of a
            // pair such as --color and --no-color, which share one value, only the one that gives
            // the final value is kept.
            if (option.negate ? value === false : value !== false) {
                args.push(flag);
            }
        } else if (!withValue.has(key)) {
            // Two options that set one value: the value is written once.
            withValue.add(key);
            args.push(flag, ...optionValues(option, value, resolvePath));
        }
    }

    return { args, refused };
}

/**
 * Why an option must not be on a service's command line, if it must not.
 *
 * @param {string} flag - The option, such as `--new-relic-api-key`.
 * @returns {string|null} The reason, or null when the option may be there.
 */
function refusalReason(flag) {
    if (flag.startsWith('--new-relic-')) {
        return 'put the New Relic accounts in the config file instead, under Butler-SOS.thirdPartyToolsCredentials.newRelic';
    }
    if (SECRET_KEY_NAME_REGEX.test(flag)) {
        return 'put the secret in the config file instead';
    }
    return null;
}

/**
 * The value or values of an option, as arguments. A file or folder becomes a full path.
 *
 * @param {import('commander').Option} option - The option.
 * @param {string|number|string[]} value - Its value, or values for a variadic option.
 * @param {(value: string) => string} resolvePath - Makes a path a full path.
 * @returns {string[]} The arguments.
 */
function optionValues(option, value, resolvePath) {
    const isPath = takesPath(option.flags);
    const values = Array.isArray(value) ? value : [value];
    return values.map((v) => (isPath ? resolvePath(String(v)) : String(v)));
}

/**
 * @typedef {object} ServiceIdentity
 * @property {string} name - The service's name: WinSW's id, the registry key under Services, and
 *     what `sc.exe` and `Get-Service` use.
 * @property {string} displayName - The name services.msc shows.
 * @property {string} description - The description services.msc shows.
 */

/**
 * Works out which service to install or remove, from the service options given, and checks it.
 *
 * A name that is left out is `butler-sos`, a display name left out is the name, and a description
 * left out is the usual one. The name must be a valid Windows service name, see
 * {@link SERVICE_NAME_PATTERN}. A display name or description given must not be empty, have a
 * line break, or have a `%`, which WinSW would read as an environment variable.
 *
 * @param {object} [options] - The service options, as given on the command line.
 * @param {string} [options.name] - `--service-name`.
 * @param {string} [options.displayName] - `--service-display-name`.
 * @param {string} [options.description] - `--service-description`.
 * @returns {{ service: ServiceIdentity, problems: string[] }} The service, and one line per value
 *     that cannot be used. Empty when all can.
 */
export function serviceIdentityFrom({ name, displayName, description } = {}) {
    const service = {
        name: name ?? SERVICE_ID,
        displayName: displayName ?? (name || SERVICE_ID),
        description: description ?? SERVICE_DESCRIPTION,
    };

    const problems = [];
    if (service.name.length > MAX_SERVICE_NAME_LENGTH || !SERVICE_NAME_PATTERN.test(service.name)) {
        problems.push(
            `The service name "${service.name}" cannot be used. A service name is 1 to ${MAX_SERVICE_NAME_LENGTH} letters, digits, "-", "_" and ".", with no spaces, starts with a letter or digit, and does not end with ".". For example: butler-sos-prod`
        );
    }

    // A display name left out is the name, which the check above covers.
    const freeText = [
        ['The display name', displayName, MAX_DISPLAY_NAME_LENGTH],
        ['The description', description, undefined],
    ].filter(([, value]) => value !== undefined);

    for (const [label, value, max] of freeText) {
        if (value.trim() === '') {
            problems.push(`${label} is empty. Leave the option out to use the default.`);
        } else if (CONTROL_CHARACTERS.test(value)) {
            problems.push(`${label} contains a line break or another control character.`);
        } else if (max !== undefined && value.length > max) {
            problems.push(`${label} is longer than ${max} characters.`);
        }
    }

    problems.push(...valuesWinswWouldChange(freeText.map(([label, value]) => ({ label, value }))));

    return { service, problems };
}

/**
 * The folder, beside the config file, that holds a service's wrapper, XML and logs.
 *
 * The service named `butler-sos` keeps `service`, as before there could be several. Any other
 * gets `service-<name>`, so that services installed from config files in one folder do not
 * overwrite each other's files. See {@link isDefaultServiceName}.
 *
 * @param {string} serviceName - The service's name.
 * @returns {string} The folder's name.
 */
export function serviceFolderName(serviceName) {
    return isDefaultServiceName(serviceName) ? 'service' : `service-${serviceName}`;
}

/**
 * Escapes text for an XML element's content or an attribute value.
 *
 * @param {string} text - The text.
 * @returns {string} The escaped text.
 */
export function escapeXml(text) {
    return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
}

/**
 * Finds the values WinSW cannot be given as they are.
 *
 * WinSW expands environment variables, written `%NAME%`, in the executable, its arguments and the
 * working folder, and there is no way to escape a `%`. A value with one in it could be changed on
 * its way to Butler SOS, so it is refused instead.
 *
 * @param {{ label: string, value: string }[]} values - The values, named for the message.
 * @returns {string[]} One line per value that cannot be used. Empty when all can.
 */
export function valuesWinswWouldChange(values) {
    return values
        .filter(({ value }) => value.includes('%'))
        .map(
            ({ label, value }) =>
                `${label} contains "%", which the service wrapper would read as an environment variable: ${value}`
        );
}

/**
 * Writes the WinSW configuration for the Butler SOS service.
 *
 * Its comment must not name the command-line options: XML does not allow `--` in a comment, and
 * WinSW refuses the file.
 *
 * - It starts automatically, delayed, so that it does not hold up the boot.
 * - On failure it is restarted after 30 seconds, then 60 seconds, then every 5 minutes, and the
 *   count is reset after an hour without one.
 * - On stop, WinSW sends Ctrl+C and gives Butler SOS 15 seconds before it ends the process.
 * - Its output goes to `logs` beside the wrapper, in files rolled at 10 MB, 8 of them kept.
 *
 * It runs as LocalSystem, as no account is set.
 *
 * @param {object} definition - The service.
 * @param {ServiceIdentity} [definition.service] - Its name, display name and description. The
 *     defaults when left out.
 * @param {string} definition.executable - The full path of the program to run.
 * @param {string[]} definition.args - Its arguments.
 * @param {string} definition.workingDirectory - The folder to run it in.
 * @returns {string} The XML.
 */
export function buildServiceXml({
    service = serviceIdentityFrom().service,
    executable,
    args,
    workingDirectory,
}) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!--
  The Windows service for Butler SOS, run by WinSW. Butler SOS wrote this file when it installed
  the service. Remove the service with Butler SOS, using its uninstall-service option, rather
  than by hand.
-->
<service>
  <id>${escapeXml(service.name)}</id>
  <name>${escapeXml(service.displayName)}</name>
  <description>${escapeXml(service.description)}</description>
  <executable>${escapeXml(executable)}</executable>
  <arguments>${escapeXml(joinWindowsArguments(args))}</arguments>
  <workingdirectory>${escapeXml(workingDirectory)}</workingdirectory>
  <startmode>Automatic</startmode>
  <delayedAutoStart>true</delayedAutoStart>
  <onfailure action="restart" delay="30 sec"/>
  <onfailure action="restart" delay="60 sec"/>
  <onfailure action="restart" delay="5 min"/>
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>15 sec</stoptimeout>
  <logpath>${String.raw`%BASE%\logs`}</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>8</keepFiles>
  </log>
</service>
`;
}

/**
 * Writes the least WinSW configuration that lets it stop and remove the service, for when the
 * original was deleted. WinSW reads the service id from it; the executable is never run.
 *
 * @param {string} executable - The full path of Butler SOS.
 * @param {string} [serviceName] - The service's name.
 * @returns {string} The XML.
 */
export function buildRemovalXml(executable, serviceName = SERVICE_ID) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Written again by Butler SOS, to remove the service. -->
<service>
  <id>${escapeXml(serviceName)}</id>
  <name>${escapeXml(serviceName)}</name>
  <executable>${escapeXml(executable)}</executable>
</service>
`;
}

/**
 * Reads the service id from a WinSW configuration: the service the wrapper beside it acts on.
 *
 * WinSW stops, starts and removes the service its XML names, whatever service the wrapper was
 * reached through, so this is what a removal checks before it runs the wrapper.
 *
 * @param {string} xml - The XML.
 * @returns {string|null} The id, or null when the XML has none.
 */
export function serviceIdFromXml(xml) {
    // Trimmed here rather than in the pattern: `\s*` on both sides of a lazy group backtracks
    // quadratically on a long run of spaces.
    const id = /<id>([^<]*)<\/id>/.exec(String(xml))?.[1].trim();
    if (!id) {
        return null;
    }
    return id
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&apos;', "'")
        .replaceAll('&amp;', '&');
}
