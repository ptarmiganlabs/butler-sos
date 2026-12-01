/**
 * `--install-service` and `--uninstall-service`: Butler SOS as a Windows service.
 *
 * A Node program cannot answer the Windows service control manager, so the service runs WinSW
 * (see `winsw.js`), which starts Butler SOS, restarts it when it fails, and stops it with Ctrl+C.
 * The install writes the wrapper and its XML to a folder beside the config file, `service` for
 * the service named butler-sos and `service-<name>` for any other, then registers and starts the
 * service. The removal finds that folder again from the service's registry entry, whichever
 * folder it is run from.
 *
 * A server can run several Butler SOS services, each with its own name, set with
 * `--service-name`.
 *
 * Everything that touches the machine goes through a `system` object, so that the steps can be
 * tested without Windows. {@link realSystem} is the real one.
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sea from '../sea-wrapper.js';
import {
    WRAPPER_BASE_NAME,
    buildRemovalXml,
    buildServiceXml,
    joinWindowsArguments,
    quoteWindowsArgument,
    serviceFolderName,
    isDefaultServiceName,
    serviceIdFromXml,
    serviceIdentityFrom,
    valuesWinswWouldChange,
} from './service-definition.js';
import {
    imagePathCommand,
    installedServiceFrom,
    isElevatedFromWhoamiGroups,
} from './windows-checks.js';
import {
    WINSW_ASSET_KEY,
    WINSW_BUILD_PATH,
    WINSW_FILE,
    WINSW_VERSION,
    isPinnedWinsw,
} from './winsw.js';

/** The exit codes of a Butler SOS that was interrupted before it had started. */
const INTERRUPTED_EXIT_CODES = new Set([130, 143]);

/**
 * @typedef {object} CommandResult
 * @property {number|null} status - The exit code, or null when the command did not run.
 * @property {string} [stdout] - What it printed, when that was captured.
 * @property {Error} [error] - Why it did not run.
 */

/**
 * @typedef {object} ServiceSystem
 * @property {string} platform - As process.platform.
 * @property {object} env - Environment variables.
 * @property {string} executable - The program that runs Butler SOS: butler-sos.exe, or node.exe.
 * @property {string[]} prefixArgs - Arguments before Butler SOS's own: none for butler-sos.exe,
 *     and the full path of butler-sos.js for node.exe.
 * @property {string} [sourceRoot] - The repository, when Butler SOS runs from source. The service
 *     then runs there rather than in the config folder: node-config finds its YAML parser from
 *     the working folder, and the config folder has none.
 * @property {(command: string, args: string[]) => CommandResult} capture - Runs a command and
 *     returns what it printed.
 * @property {(command: string, args: string[], options?: { cwd?: string }) => CommandResult} show -
 *     Runs a command with its output shown.
 * @property {() => Buffer} winswBytes - The WinSW binary, checked against its pinned digest.
 *     Throws, with a message for the user, when this build does not have it or it is not the
 *     pinned release.
 * @property {object} fs - existsSync, mkdirSync, readFileSync, writeFileSync, rmSync and
 *     rmdirSync, as node:fs has them.
 * @property {(line: string) => void} out - Prints a line.
 * @property {(line: string) => void} err - Prints a line about a problem.
 */

/**
 * Says that an option is for Windows only, and what to use elsewhere.
 *
 * @param {string} flag - The option.
 * @returns {string} The message.
 */
export function notWindowsMessage(flag) {
    return `${flag} is for Windows only. On Linux, run Butler SOS as a systemd service, and on macOS as a launchd service. The Butler SOS docs show how: https://butler-sos.ptarmiganlabs.com`;
}

/**
 * Whether the prompt can install or remove a service, with a message when it cannot.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string} flag - The option, for the message.
 * @returns {string|null} The message, or null when the prompt is elevated.
 */
function elevationProblem(system, flag) {
    const result = system.capture('whoami', ['/groups']);
    if (result.error || result.status !== 0) {
        const why = result.error
            ? 'could not be run: ' + result.error.message
            : 'exited with code ' + result.status;
        return `${flag} could not check whether the prompt is elevated: whoami ${why}.`;
    }
    if (isElevatedFromWhoamiGroups(result.stdout)) {
        return null;
    }
    return `${flag} needs an elevated prompt: open PowerShell or the Command Prompt with "Run as administrator", and run it again.`;
}

/**
 * Whether a service of a name is installed, and the program it runs, from its registry entry.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string} serviceName - The service's name, checked with serviceIdentityFrom: it is put
 *     into a PowerShell command.
 * @returns {{ state: 'absent'|'present'|'error', program?: string, problem?: string }} What was
 *     found. An error is never taken for "not installed".
 */
function installedService(system, serviceName) {
    const { command, args } = imagePathCommand(serviceName);
    return installedServiceFrom(system.capture(command, args), system.env);
}

/**
 * The service options to repeat in a command for the same service: `--service-name <name>`, for
 * any but the default name.
 *
 * @param {string} serviceName - The service's name.
 * @returns {string[]} The arguments.
 */
function serviceNameArgs(serviceName) {
    return isDefaultServiceName(serviceName) ? [] : ['--service-name', serviceName];
}

/**
 * Checks the service's name, display name and description, and prints why they cannot be used.
 *
 * @param {ServiceSystem} system - The system.
 * @param {object} [given] - The service options, as given on the command line.
 * @param {string} nothingDone - The line that says nothing was changed.
 * @returns {import('./service-definition.js').ServiceIdentity|null} The service, or null when it
 *     cannot be used.
 */
function checkedService(system, given, nothingDone) {
    const { service, problems } = serviceIdentityFrom(given);
    if (problems.length === 0) {
        return service;
    }
    problems.forEach((line) => system.err(line));
    system.err(nothingDone);
    return null;
}

/**
 * The files of the service in a `service` folder.
 *
 * @param {string} serviceDir - The folder.
 * @returns {{ serviceDir: string, wrapper: string, xml: string, logs: string }} Their paths.
 */
function serviceFiles(serviceDir) {
    return {
        serviceDir,
        wrapper: path.win32.join(serviceDir, `${WRAPPER_BASE_NAME}.exe`),
        xml: path.win32.join(serviceDir, `${WRAPPER_BASE_NAME}.xml`),
        logs: path.win32.join(serviceDir, 'logs'),
    };
}

/**
 * Gets the WinSW binary.
 *
 * @param {ServiceSystem} system - The system.
 * @returns {{ bytes?: Buffer, problem?: string }} The binary, or why there is none.
 */
function checkedWinsw(system) {
    try {
        return { bytes: system.winswBytes() };
    } catch (err) {
        return { problem: err.message };
    }
}

/**
 * Checks that bytes are the pinned WinSW release, before they are written to disk and run.
 *
 * @param {Buffer} bytes - The bytes.
 * @returns {Buffer} The same bytes.
 * @throws {Error} With a message for the user, when they are not.
 */
export function assertPinnedWinsw(bytes) {
    if (!isPinnedWinsw(bytes)) {
        throw new Error(
            `The service wrapper this Butler SOS has is not WinSW ${WINSW_VERSION} as released (its SHA-256 differs), so it was not used.`
        );
    }
    return bytes;
}

/**
 * Removes files, ignoring any that are not there. A file that cannot be removed, such as a
 * wrapper that is still running and so locked, is reported rather than thrown.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string[]} files - The files.
 * @returns {{ removed: string[], failed: string[] }} The files that were removed, and one line
 *     per file that could not be, with why.
 */
function removeFiles(system, files) {
    const removed = [];
    const failed = [];
    for (const file of files) {
        if (!system.fs.existsSync(file)) continue;
        try {
            system.fs.rmSync(file, { force: true });
            removed.push(file);
        } catch (err) {
            failed.push(`${file}: ${err.message}`);
        }
    }
    return { removed, failed };
}

/**
 * Removes what a failed install wrote: the wrapper and the XML, and the folders it made, when
 * they are empty. A folder the wrapper wrote a log to is kept.
 *
 * @param {ServiceSystem} system - The system.
 * @param {{ wrapper: string, xml: string, logs: string, serviceDir: string }} files - The files.
 * @param {string[]} createdDirs - The folders this install made.
 * @returns {string[]} One line per file that could not be removed, with why.
 */
function undoInstallFiles(system, files, createdDirs) {
    const { failed } = removeFiles(system, [files.wrapper, files.xml]);
    for (const dir of [files.logs, files.serviceDir]) {
        if (!createdDirs.includes(dir)) continue;
        try {
            system.fs.rmdirSync(dir);
        } catch {
            // Not empty, or already gone: keep it.
        }
    }
    return failed;
}

/**
 * Says which files could not be removed, and that they are to be deleted by hand.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string[]} failed - One line per file, with why.
 */
function reportUnremoved(system, failed) {
    if (failed.length === 0) return;
    system.err('These files could not be removed. Delete them by hand:');
    failed.forEach((line) => system.err(`  ${line}`));
}

/**
 * Why the install must not go ahead, before anything is checked on disk: a secret on the command
 * line, a prompt that is not elevated, or a service of that name that exists or cannot be looked
 * for.
 *
 * @param {ServiceSystem} system - The system.
 * @param {{ flag: string, reason: string }[]} refused - Options that must not be on a service's
 *     command line.
 * @param {string} flag - The option, for the messages.
 * @param {string} serviceName - The service's name.
 * @returns {string[]|null} The lines to print, or null when the install can go ahead.
 */
function installRefusal(system, refused, flag, serviceName) {
    if (refused.length > 0) {
        return [
            `The service's command line is written to its XML file in plain text, so ${flag} does not take these options:`,
            ...refused.map(({ flag: option, reason }) => `  ${option}: ${reason}.`),
            'No service was installed.',
        ];
    }

    const elevation = elevationProblem(system, flag);
    if (elevation) {
        return [elevation];
    }

    const existing = installedService(system, serviceName);
    if (existing.state === 'error') {
        return [
            `Could not check whether a ${serviceName} service exists: ${existing.problem}. No service was installed.`,
        ];
    }
    if (existing.state === 'present') {
        const remove = joinWindowsArguments([
            '--uninstall-service',
            ...serviceNameArgs(serviceName),
        ]);
        return [
            `A service named ${serviceName} exists already, and runs ${existing.program}. Remove it first, with ${remove} if Butler SOS installed it, or install this one with another --service-name.`,
        ];
    }
    return null;
}

/**
 * Runs the same config check as at startup, the way the service will run: from its working
 * folder. A folder that does not exist is left out, so that the check itself says the config file
 * is not there, rather than the check failing to start.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string[]} serviceArgs - The arguments the service runs Butler SOS with.
 * @param {string} workingDirectory - The folder the service runs in.
 * @returns {string|null} Why the config did not pass, or null when it did.
 */
function configCheckProblem(system, serviceArgs, workingDirectory) {
    const checkArgs = [
        ...serviceArgs.filter((arg) => arg !== '--skip-config-verification'),
        '--check-config',
    ];
    const check = system.show(system.executable, checkArgs, {
        cwd: system.fs.existsSync(workingDirectory) ? workingDirectory : undefined,
    });
    if (check.status === 0) {
        return null;
    }
    if (check.error) {
        return `The config check could not be run: ${check.error.message}`;
    }
    if (check.signal || INTERRUPTED_EXIT_CODES.has(check.status)) {
        return 'The config check was interrupted, so no service was installed.';
    }
    return 'The config file did not pass the check, so no service was installed. Fix it and run --install-service again.';
}

/**
 * `--install-service`: checks, writes the wrapper and its XML, and registers and starts the
 * service.
 *
 * It stops before it changes anything when it is not on Windows, the service's name, display
 * name or description cannot be used, the prompt is not elevated, a secret is on the command line,
 * a service of that name exists, or the config does not pass the same check as at startup, so a
 * service that could not start is never installed.
 *
 * @param {object} request - What to install.
 * @param {string} request.configFile - The config file's full path.
 * @param {string[]} request.args - Butler SOS's arguments for the service, service options left
 *     out and paths made full.
 * @param {{ flag: string, reason: string }[]} [request.refused] - Options that must not be on a
 *     service's command line.
 * @param {{ name?: string, displayName?: string, description?: string }} [request.service] - The
 *     service options given. The defaults for those left out.
 * @param {ServiceSystem} system - The system.
 * @returns {number} The exit code: 0 when the service is installed and started.
 */
export function installService({ configFile, args, refused = [], service: given }, system) {
    const flag = '--install-service';
    if (system.platform !== 'win32') {
        system.err(notWindowsMessage(flag));
        return 1;
    }

    const service = checkedService(system, given, 'No service was installed.');
    if (!service) {
        return 1;
    }

    const refusal = installRefusal(system, refused, flag, service.name);
    if (refusal) {
        refusal.forEach((line) => system.err(line));
        return 1;
    }

    const configDir = path.win32.dirname(configFile);
    const workingDirectory = system.sourceRoot ?? configDir;
    const serviceArgs = [...system.prefixArgs, ...args];
    const files = serviceFiles(path.win32.join(configDir, serviceFolderName(service.name)));

    const unusable = valuesWinswWouldChange([
        { label: 'The path of Butler SOS', value: system.executable },
        { label: 'The config folder', value: configDir },
        { label: 'The working folder', value: workingDirectory },
        ...serviceArgs.map((value) => ({ label: 'An argument', value })),
    ]);
    if (unusable.length > 0) {
        unusable.forEach((line) => system.err(line));
        system.err('No service was installed.');
        return 1;
    }

    system.out(`Checking ${configFile} the way Butler SOS does when it starts...`);
    const checkProblem = configCheckProblem(system, serviceArgs, workingDirectory);
    if (checkProblem) {
        system.err(checkProblem);
        return 1;
    }

    const winsw = checkedWinsw(system);
    if (winsw.problem) {
        system.err(winsw.problem);
        system.err('No service was installed.');
        return 1;
    }

    const createdDirs = [files.serviceDir, files.logs].filter((dir) => !system.fs.existsSync(dir));
    try {
        system.fs.mkdirSync(files.logs, { recursive: true });
        system.fs.writeFileSync(files.wrapper, winsw.bytes);
        system.fs.writeFileSync(
            files.xml,
            buildServiceXml({
                service,
                executable: system.executable,
                args: serviceArgs,
                workingDirectory,
            })
        );
    } catch (err) {
        const failed = undoInstallFiles(system, files, createdDirs);
        system.err(
            `The service's files could not be written to ${files.serviceDir}: ${err.message}`
        );
        system.err('No service was installed.');
        reportUnremoved(system, failed);
        return 1;
    }

    const install = system.show(files.wrapper, ['install']);
    if (install.status !== 0) {
        const failed = undoInstallFiles(system, files, createdDirs);
        system.err(
            `The service could not be registered${errorSuffix(install)}. The wrapper's output above says why. The files it was given were removed again.`
        );
        reportUnremoved(system, failed);
        return 1;
    }

    const started = system.show(files.wrapper, ['start']).status === 0;
    printInstallSummary(system, {
        service,
        started,
        serviceArgs,
        args,
        workingDirectory,
        logs: files.logs,
    });
    return started ? 0 : 1;
}

/**
 * Says what the install did: whether the service started, what it runs, where its output goes,
 * and how to remove it.
 *
 * @param {ServiceSystem} system - The system.
 * @param {object} summary - What was installed.
 * @param {import('./service-definition.js').ServiceIdentity} summary.service - The service.
 * @param {boolean} summary.started - Whether the service started.
 * @param {string[]} summary.serviceArgs - The arguments the service runs Butler SOS with.
 * @param {string[]} summary.args - Butler SOS's own options among them.
 * @param {string} summary.workingDirectory - The folder the service runs in.
 * @param {string} summary.logs - The folder its output goes to.
 */
function printInstallSummary(
    system,
    { service, started, serviceArgs, args, workingDirectory, logs }
) {
    const commandLine = `${quoteWindowsArgument(system.executable)} ${joinWindowsArguments(serviceArgs)}`;
    const removeCommand = `${quoteWindowsArgument(system.executable)} ${joinWindowsArguments([
        ...system.prefixArgs,
        '--uninstall-service',
        ...serviceNameArgs(service.name),
    ])}`;

    system.out('');
    system.out(
        started
            ? `Installed the Windows service ${service.name}, and started it.`
            : `Installed the Windows service ${service.name}, but it did not start. Its output, in the folder below, says why.`
    );
    if (service.displayName !== service.name) {
        system.out(`  services.msc shows it as: ${service.displayName}`);
    }
    system.out(`  It runs:         ${commandLine}`);
    system.out(`  In the folder:   ${workingDirectory}`);
    system.out(`  Its output goes: ${logs}`);
    system.out('  It starts by itself when Windows starts, and is restarted when it fails.');
    system.out(
        '  It runs as LocalSystem. To use another account, change it in services.msc. That account needs to read the config file, the certificates and the log folder.'
    );
    if (!args.includes('--on-invalid-config')) {
        system.out('');
        system.out(
            'Tip: install it with --on-invalid-config wait, so that a config error leaves the service up and reporting the problem, rather than restarting it again and again.'
        );
    }
    system.out('');
    system.out(`To remove it, from an elevated prompt: ${removeCommand}`);
}

/**
 * The end of a message about a command that failed: why it did not run, if it did not.
 *
 * @param {CommandResult} result - How the command ended.
 * @returns {string} `: <reason>`, or nothing when the command ran.
 */
function errorSuffix(result) {
    return result.error ? `: ${result.error.message}` : '';
}

/**
 * With no service installed: removes what a failed install left beside the config file, if one is
 * given, and says what it did.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string} [configFile] - The config file's full path, if one was given.
 * @param {string} flag - The option, for the message.
 * @param {string} serviceName - The service's name.
 * @returns {number} The exit code: 1 when a file could not be removed.
 */
function removeLeftovers(system, configFile, flag, serviceName) {
    if (!configFile) {
        system.out(
            `No ${serviceName} service is installed. To remove files a failed install left, run ${joinWindowsArguments([flag, ...serviceNameArgs(serviceName)])} again with -c and the config file it was installed with.`
        );
        return 0;
    }
    const leftover = serviceFiles(
        path.win32.join(path.win32.dirname(configFile), serviceFolderName(serviceName))
    );
    const { removed, failed } = removeFiles(system, [leftover.wrapper, leftover.xml]);
    const found = removed.length > 0 || failed.length > 0;
    system.out(
        found
            ? `No ${serviceName} service is installed. Removed what an earlier install left: ${removed.join(', ') || 'nothing'}.`
            : `No ${serviceName} service is installed, and nothing was left in ${leftover.serviceDir}.`
    );
    reportUnremoved(system, failed);
    return failed.length > 0 ? 1 : 0;
}

/**
 * Writes the wrapper and the XML again where either was deleted, as WinSW needs both to stop and
 * remove the service.
 *
 * @param {ServiceSystem} system - The system.
 * @param {{ wrapper: string, xml: string, serviceDir: string }} files - The service's files.
 * @param {string} serviceName - The service's name.
 * @returns {string|null} Why they could not be written, or null when both are there.
 */
function restoreRemovalFiles(system, files, serviceName) {
    try {
        if (!system.fs.existsSync(files.wrapper)) {
            const winsw = checkedWinsw(system);
            if (winsw.problem) {
                return `The service's wrapper, ${files.wrapper}, is gone. ${winsw.problem}`;
            }
            system.fs.mkdirSync(files.serviceDir, { recursive: true });
            system.fs.writeFileSync(files.wrapper, winsw.bytes);
            system.out(`Wrote the service's wrapper again, as it was gone: ${files.wrapper}`);
        }
        if (!system.fs.existsSync(files.xml)) {
            system.fs.writeFileSync(files.xml, buildRemovalXml(system.executable, serviceName));
            system.out(`Wrote the service's XML file again, as it was gone: ${files.xml}`);
        }
    } catch (err) {
        return `The service's wrapper or XML file, needed to remove it, could not be written to ${files.serviceDir}: ${err.message}. Nothing was changed.`;
    }
    return null;
}

/**
 * Checks that the wrapper found for a service acts on that service.
 *
 * WinSW stops and removes the service its XML names, not the one whose registry entry led to the
 * wrapper. A folder copied from another instance, or an XML edited by hand, could name another
 * service, and running the wrapper would then stop and remove that one instead.
 *
 * @param {ServiceSystem} system - The system.
 * @param {{ xml: string }} files - The service's files.
 * @param {string} serviceName - The service to remove.
 * @returns {string|null} Why the wrapper must not be run, or null when it acts on that service.
 */
function wrapperServiceMismatch(system, files, serviceName) {
    let id;
    try {
        id = serviceIdFromXml(system.fs.readFileSync(files.xml, 'utf8'));
    } catch (err) {
        return `The service's XML file, ${files.xml}, could not be read: ${err.message}. Nothing was changed.`;
    }
    if (id === null) {
        return `The service's XML file, ${files.xml}, names no service, so its wrapper was not run. Nothing was changed.`;
    }
    if (id.toLowerCase() !== serviceName.toLowerCase()) {
        return `The ${serviceName} service runs the wrapper in ${path.win32.dirname(files.xml)}, but that wrapper's XML file is for the service ${id}. Running it would stop and remove ${id} instead, so nothing was changed. Put back the XML file the ${serviceName} service was installed with, or remove that service with: sc.exe delete ${serviceName}`;
    }
    return null;
}

/**
 * `--uninstall-service`: stops and removes the service, and removes its wrapper and XML. The logs
 * are kept.
 *
 * The wrapper is found from the service's registry entry, so this works from any folder. A wrapper
 * or XML that was deleted is written again first, as WinSW needs both to remove the service. When
 * no service is installed, it removes what a failed install left beside the config file, if one
 * is given.
 *
 * @param {object} request - What to remove.
 * @param {string} [request.configFile] - The config file's full path, if one was given.
 * @param {{ name?: string }} [request.service] - The service options given: the name of the
 *     service to remove. butler-sos when it is left out.
 * @param {ServiceSystem} system - The system.
 * @returns {number} The exit code: 0 when no service is left.
 */
export function uninstallService({ configFile, service: given }, system) {
    const flag = '--uninstall-service';
    if (system.platform !== 'win32') {
        system.err(notWindowsMessage(flag));
        return 1;
    }

    const service = checkedService(system, { name: given?.name }, 'Nothing was changed.');
    if (!service) {
        return 1;
    }
    const serviceName = service.name;

    const elevation = elevationProblem(system, flag);
    if (elevation) {
        system.err(elevation);
        return 1;
    }

    const installed = installedService(system, serviceName);
    if (installed.state === 'error') {
        system.err(
            `Could not check whether a ${serviceName} service is installed: ${installed.problem}. Nothing was changed.`
        );
        return 1;
    }
    if (installed.state === 'absent') {
        return removeLeftovers(system, configFile, flag, serviceName);
    }
    const imagePath = installed.program;

    // Only a service Butler SOS installed is removed here. One set up by hand with another
    // wrapper is left alone: running that wrapper with WinSW's commands could do anything.
    if (path.win32.basename(imagePath).toLowerCase() !== `${WRAPPER_BASE_NAME}.exe`) {
        system.err(
            `The ${serviceName} service was not installed by Butler SOS: it runs ${imagePath}. Remove it the way it was set up, for example with: sc.exe delete ${serviceName}`
        );
        return 1;
    }

    const files = serviceFiles(path.win32.dirname(imagePath));

    const missing = restoreRemovalFiles(system, files, serviceName);
    if (missing) {
        system.err(missing);
        return 1;
    }

    const mismatch = wrapperServiceMismatch(system, files, serviceName);
    if (mismatch) {
        system.err(mismatch);
        return 1;
    }

    // Only a stopped service is removed. Windows would mark a running one for deletion and leave
    // Butler SOS running, with no service to stop it by.
    const stop = system.show(files.wrapper, ['stopwait']);
    if (stop.status !== 0) {
        system.err(
            `The service did not stop${errorSuffix(stop)}, so it was not removed. If it will not stop from services.msc either, end the ${WRAPPER_BASE_NAME}.exe that runs from ${files.serviceDir} in Task Manager and run ${joinWindowsArguments([flag, ...serviceNameArgs(serviceName)])} again straight away: Windows starts the service again after 30 seconds.`
        );
        return 1;
    }

    const uninstall = system.show(files.wrapper, ['uninstall']);
    if (uninstall.status !== 0) {
        system.err(
            `The service could not be removed${errorSuffix(uninstall)}. The wrapper's output above says why. Its files in ${files.serviceDir} were kept.`
        );
        return 1;
    }

    const { failed } = removeFiles(system, [files.wrapper, files.xml]);
    system.out('');
    system.out(`Removed the Windows service ${serviceName}.`);
    system.out(`Its logs are kept, in ${files.logs}.`);
    system.out('If services.msc is open, Windows may list the service until it is closed.');
    reportUnremoved(system, failed);
    return 0;
}

/**
 * Reads the WinSW binary: the asset a Windows build carries, or the file
 * `scripts/fetch-winsw.mjs` puts in the repository when Butler SOS runs from source.
 *
 * @returns {Buffer} The binary.
 * @throws {Error} With a message for the user, when this build does not have it.
 */
function readWinsw() {
    if (sea.isSea()) {
        try {
            return Buffer.from(sea.getAsset(WINSW_ASSET_KEY));
        } catch {
            throw new Error(
                `This build of Butler SOS does not include the service wrapper, WinSW. Use a Windows release of Butler SOS, which does.`
            );
        }
    }

    const file = path.join(sourceRoot(), WINSW_BUILD_PATH);
    try {
        return fs.readFileSync(file);
    } catch {
        throw new Error(
            `The service wrapper, ${WINSW_FILE}, is not at ${file}. From source, get it once with: node scripts/fetch-winsw.mjs`
        );
    }
}

/**
 * The repository Butler SOS runs from, when it runs from source.
 *
 * @returns {string} Its full path.
 */
function sourceRoot() {
    return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
}

/**
 * The real system, for the running process.
 *
 * @returns {ServiceSystem} The system.
 */
export function realSystem() {
    const isSea = sea.isSea();
    return {
        platform: process.platform,
        env: process.env,
        executable: process.execPath,
        prefixArgs: isSea ? [] : [path.resolve(process.argv[1])],
        sourceRoot: isSea ? undefined : sourceRoot(),
        /**
         * Runs a command and returns what it printed.
         *
         * @param {string} command - The command.
         * @param {string[]} args - Its arguments.
         * @returns {CommandResult} How it ended.
         */
        capture(command, args) {
            return spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
        },
        /**
         * Runs a command with its output shown.
         *
         * @param {string} command - The command.
         * @param {string[]} args - Its arguments.
         * @param {{ cwd?: string }} [options] - The folder to run it in.
         * @returns {CommandResult} How it ended.
         */
        show(command, args, { cwd } = {}) {
            return spawnSync(command, args, { cwd, stdio: 'inherit', windowsHide: true });
        },
        /**
         * The WinSW binary, checked against its pinned digest.
         *
         * @returns {Buffer} The binary.
         */
        winswBytes() {
            return assertPinnedWinsw(readWinsw());
        },
        fs,
        /**
         * Prints a line.
         *
         * @param {string} line - The line.
         */
        out(line) {
            console.log(line);
        },
        /**
         * Prints a line about a problem.
         *
         * @param {string} line - The line.
         */
        err(line) {
            console.error(line);
        },
    };
}

/**
 * Runs `--install-service` or `--uninstall-service`.
 *
 * @param {'install'|'uninstall'} command - Which.
 * @param {object} request - As {@link installService} or {@link uninstallService} take it.
 * @param {ServiceSystem} [system] - The system.
 * @returns {number} The exit code.
 */
export function runServiceCommand(command, request, system = realSystem()) {
    return command === 'install'
        ? installService(request, system)
        : uninstallService(request, system);
}
