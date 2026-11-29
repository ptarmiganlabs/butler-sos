/**
 * `--install-service` and `--uninstall-service`: Butler SOS as a Windows service.
 *
 * A Node program cannot answer the Windows service control manager, so the service runs WinSW
 * (see `winsw.js`), which starts Butler SOS, restarts it when it fails, and stops it with Ctrl+C.
 * The install writes the wrapper and its XML to a `service` folder beside the config file, then
 * registers and starts the service. The removal finds that folder again from the service's
 * registry entry, whichever folder it is run from.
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
    SERVICE_ID,
    WRAPPER_BASE_NAME,
    buildRemovalXml,
    buildServiceXml,
    joinWindowsArguments,
    quoteWindowsArgument,
    valuesWinswWouldChange,
} from './service-definition.js';
import { imagePathFromRegQuery, isElevatedFromWhoamiGroups } from './windows-checks.js';
import {
    WINSW_ASSET_KEY,
    WINSW_BUILD_PATH,
    WINSW_FILE,
    WINSW_VERSION,
    isPinnedWinsw,
} from './winsw.js';

/** The service's registry key, which has the wrapper's path as its ImagePath. */
export const SERVICE_REGISTRY_KEY = `HKLM\\SYSTEM\\CurrentControlSet\\Services\\${SERVICE_ID}`;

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
 * @property {(command: string, args: string[]) => CommandResult} capture - Runs a command and
 *     returns what it printed.
 * @property {(command: string, args: string[], options?: { cwd?: string }) => CommandResult} show -
 *     Runs a command with its output shown.
 * @property {() => Buffer} winswBytes - The WinSW binary, checked against its pinned digest.
 *     Throws, with a message for the user, when this build does not have it or it is not the
 *     pinned release.
 * @property {object} fs - existsSync, mkdirSync, writeFileSync and rmSync, as node:fs has them.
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
    if (result.status === 0 && isElevatedFromWhoamiGroups(result.stdout)) {
        return null;
    }
    return `${flag} needs an elevated prompt: open PowerShell or the Command Prompt with "Run as administrator", and run it again.`;
}

/**
 * The program the installed butler-sos service runs, from its registry entry.
 *
 * @param {ServiceSystem} system - The system.
 * @returns {string|null} The program's full path, or null when no service of that name exists.
 */
function installedImagePath(system) {
    const result = system.capture('reg', ['query', SERVICE_REGISTRY_KEY, '/v', 'ImagePath']);
    if (result.status !== 0) {
        return null;
    }
    return imagePathFromRegQuery(result.stdout, system.env) ?? '(an unknown program)';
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
 * Removes files, ignoring any that are not there.
 *
 * @param {ServiceSystem} system - The system.
 * @param {string[]} files - The files.
 * @returns {string[]} The files that were there and were removed.
 */
function removeFiles(system, files) {
    const removed = [];
    for (const file of files) {
        if (system.fs.existsSync(file)) {
            system.fs.rmSync(file, { force: true });
            removed.push(file);
        }
    }
    return removed;
}

/**
 * `--install-service`: checks, writes the wrapper and its XML, and registers and starts the
 * service.
 *
 * It stops before it changes anything when it is not on Windows, the prompt is not elevated, a
 * secret is on the command line, a service of that name exists, or the config does not pass the
 * same check as at startup, so a service that could not start is never installed.
 *
 * @param {object} request - What to install.
 * @param {string} request.configFile - The config file's full path.
 * @param {string[]} request.args - Butler SOS's arguments for the service, service options left
 *     out and paths made full.
 * @param {{ flag: string, reason: string }[]} [request.refused] - Options that must not be on a
 *     service's command line.
 * @param {ServiceSystem} system - The system.
 * @returns {number} The exit code: 0 when the service is installed and started.
 */
export function installService({ configFile, args, refused = [] }, system) {
    const flag = '--install-service';
    if (system.platform !== 'win32') {
        system.err(notWindowsMessage(flag));
        return 1;
    }

    if (refused.length > 0) {
        system.err(
            `The service's command line is written to its XML file in plain text, so ${flag} does not take these options:`
        );
        for (const { flag: option, reason } of refused) {
            system.err(`  ${option}: ${reason}.`);
        }
        system.err('No service was installed.');
        return 1;
    }

    const elevation = elevationProblem(system, flag);
    if (elevation) {
        system.err(elevation);
        return 1;
    }

    const existing = installedImagePath(system);
    if (existing !== null) {
        system.err(
            `A service named ${SERVICE_ID} exists already, and runs ${existing}. Remove it first, with --uninstall-service if Butler SOS installed it, then install again.`
        );
        return 1;
    }

    const configDir = path.win32.dirname(configFile);
    const serviceArgs = [...system.prefixArgs, ...args];
    const files = serviceFiles(path.win32.join(configDir, 'service'));

    const unusable = valuesWinswWouldChange([
        { label: 'The path of Butler SOS', value: system.executable },
        { label: 'The config folder', value: configDir },
        ...serviceArgs.map((value) => ({ label: 'An argument', value })),
    ]);
    if (unusable.length > 0) {
        unusable.forEach((line) => system.err(line));
        system.err('No service was installed.');
        return 1;
    }

    // The same check as at startup, run the way the service will run: from the config folder.
    system.out(`Checking ${configFile} the way Butler SOS does when it starts...`);
    const checkArgs = [
        ...serviceArgs.filter((arg) => arg !== '--skip-config-verification'),
        '--check-config',
    ];
    const check = system.show(system.executable, checkArgs, { cwd: configDir });
    if (check.status !== 0) {
        system.err(
            check.error
                ? `The config check could not be run: ${check.error.message}`
                : 'The config file did not pass the check, so no service was installed. Fix it and run --install-service again.'
        );
        return 1;
    }

    const winsw = checkedWinsw(system);
    if (winsw.problem) {
        system.err(winsw.problem);
        system.err('No service was installed.');
        return 1;
    }

    system.fs.mkdirSync(files.logs, { recursive: true });
    system.fs.writeFileSync(files.wrapper, winsw.bytes);
    system.fs.writeFileSync(
        files.xml,
        buildServiceXml({
            executable: system.executable,
            args: serviceArgs,
            workingDirectory: configDir,
        })
    );

    const install = system.show(files.wrapper, ['install']);
    if (install.status !== 0) {
        removeFiles(system, [files.wrapper, files.xml]);
        system.err(
            `The service could not be registered${errorSuffix(install)}. The wrapper's output above says why. Its two files were removed again.`
        );
        return 1;
    }

    const started = system.show(files.wrapper, ['start']).status === 0;
    printInstallSummary(system, { started, serviceArgs, args, configDir, logs: files.logs });
    return started ? 0 : 1;
}

/**
 * Says what the install did: whether the service started, what it runs, where its output goes,
 * and how to remove it.
 *
 * @param {ServiceSystem} system - The system.
 * @param {object} summary - What was installed.
 * @param {boolean} summary.started - Whether the service started.
 * @param {string[]} summary.serviceArgs - The arguments the service runs Butler SOS with.
 * @param {string[]} summary.args - Butler SOS's own options among them.
 * @param {string} summary.configDir - The folder the service runs in.
 * @param {string} summary.logs - The folder its output goes to.
 */
function printInstallSummary(system, { started, serviceArgs, args, configDir, logs }) {
    const commandLine = `${quoteWindowsArgument(system.executable)} ${joinWindowsArguments(serviceArgs)}`;
    const removeCommand = `${quoteWindowsArgument(system.executable)} ${joinWindowsArguments([
        ...system.prefixArgs,
        '--uninstall-service',
    ])}`;

    system.out('');
    system.out(
        started
            ? `Installed the Windows service ${SERVICE_ID}, and started it.`
            : `Installed the Windows service ${SERVICE_ID}, but it did not start. Its output, in the folder below, says why.`
    );
    system.out(`  It runs:         ${commandLine}`);
    system.out(`  In the folder:   ${configDir}`);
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
 * @param {ServiceSystem} system - The system.
 * @returns {number} The exit code: 0 when no service is left.
 */
export function uninstallService({ configFile }, system) {
    const flag = '--uninstall-service';
    if (system.platform !== 'win32') {
        system.err(notWindowsMessage(flag));
        return 1;
    }

    const elevation = elevationProblem(system, flag);
    if (elevation) {
        system.err(elevation);
        return 1;
    }

    const imagePath = installedImagePath(system);
    if (imagePath === null) {
        if (!configFile) {
            system.out(
                `No ${SERVICE_ID} service is installed. To remove files a failed install left, run ${flag} again with -c and the config file it was installed with.`
            );
            return 0;
        }
        const leftover = serviceFiles(path.win32.join(path.win32.dirname(configFile), 'service'));
        const removed = removeFiles(system, [leftover.wrapper, leftover.xml]);
        system.out(
            removed.length > 0
                ? `No ${SERVICE_ID} service is installed. Removed what an earlier install left: ${removed.join(', ')}.`
                : `No ${SERVICE_ID} service is installed, and nothing was left in ${leftover.serviceDir}.`
        );
        return 0;
    }

    // Only a service Butler SOS installed is removed here. One set up by hand with another
    // wrapper is left alone: running that wrapper with WinSW's commands could do anything.
    if (path.win32.basename(imagePath).toLowerCase() !== `${WRAPPER_BASE_NAME}.exe`) {
        system.err(
            `The ${SERVICE_ID} service was not installed by Butler SOS: it runs ${imagePath}. Remove it the way it was set up, for example with: sc.exe delete ${SERVICE_ID}`
        );
        return 1;
    }

    const files = serviceFiles(path.win32.dirname(imagePath));

    if (!system.fs.existsSync(files.wrapper)) {
        const winsw = checkedWinsw(system);
        if (winsw.problem) {
            system.err(`The service's wrapper, ${files.wrapper}, is gone. ${winsw.problem}`);
            return 1;
        }
        system.fs.mkdirSync(files.serviceDir, { recursive: true });
        system.fs.writeFileSync(files.wrapper, winsw.bytes);
        system.out(`Wrote the service's wrapper again, as it was gone: ${files.wrapper}`);
    }
    if (!system.fs.existsSync(files.xml)) {
        system.fs.writeFileSync(files.xml, buildRemovalXml(system.executable));
        system.out(`Wrote the service's XML file again, as it was gone: ${files.xml}`);
    }

    // A stop that fails is not the end: the removal below may still work, and says so if not.
    system.show(files.wrapper, ['stopwait']);

    const uninstall = system.show(files.wrapper, ['uninstall']);
    if (uninstall.status !== 0) {
        system.err(
            `The service could not be removed${errorSuffix(uninstall)}. The wrapper's output above says why. Its files in ${files.serviceDir} were kept.`
        );
        return 1;
    }

    removeFiles(system, [files.wrapper, files.xml]);
    system.out('');
    system.out(`Removed the Windows service ${SERVICE_ID}.`);
    system.out(`Its logs are kept, in ${files.logs}.`);
    system.out('If services.msc is open, Windows may list the service until it is closed.');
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

    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
    const file = path.join(repoRoot, WINSW_BUILD_PATH);
    try {
        return fs.readFileSync(file);
    } catch {
        throw new Error(
            `The service wrapper, ${WINSW_FILE}, is not at ${file}. From source, get it once with: node scripts/fetch-winsw.mjs`
        );
    }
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
