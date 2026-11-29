import { describe, expect, test } from '@jest/globals';
import {
    assertPinnedWinsw,
    installService,
    notWindowsMessage,
    uninstallService,
} from '../windows-service.js';

const CONFIG = String.raw`C:\ButlerSOS\config\production.yaml`;
const SERVICE_DIR = String.raw`C:\ButlerSOS\config\service`;
const WRAPPER = String.raw`C:\ButlerSOS\config\service\butler-sos-service.exe`;
const XML = String.raw`C:\ButlerSOS\config\service\butler-sos-service.xml`;
const EXE = String.raw`C:\ButlerSOS\butler-sos.exe`;

/** Stands in for WinSW. The real system checks the digest, see assertPinnedWinsw. */
const WINSW = Buffer.from('winsw');

/**
 * A Windows machine, in memory.
 *
 * @param {object} [options] - How the machine answers.
 * @param {boolean} [options.elevated] - Whether the prompt is elevated.
 * @param {string|null} [options.imagePath] - The installed service's ImagePath, or null for none.
 * @param {object} [options.status] - Exit code per command, keyed by the WinSW command or
 *     `check` for the config check.
 * @param {string[]} [options.files] - Files that exist at the start.
 * @param {Buffer|Error} [options.winsw] - What the build has as WinSW, or why it has none.
 * @returns {object} The system, with `files`, `calls` and `lines` to look at.
 */
function fakeWindows({
    elevated = true,
    imagePath = null,
    status = {},
    files = [],
    winsw = WINSW,
} = {}) {
    const existing = new Map(files.map((file) => [file, Buffer.from('')]));
    const calls = [];
    const lines = [];
    let installed = imagePath;

    return {
        platform: 'win32',
        env: {},
        executable: EXE,
        prefixArgs: [],
        files: existing,
        calls,
        lines,
        capture(command, args) {
            calls.push({ command, args });
            if (command === 'whoami') {
                return { status: 0, stdout: elevated ? 'Label S-1-16-12288' : 'Label S-1-16-8192' };
            }
            if (command === 'reg') {
                return installed === null
                    ? { status: 1, stdout: '' }
                    : { status: 0, stdout: `    ImagePath    REG_EXPAND_SZ    "${installed}"\r\n` };
            }
            throw new Error(`unexpected command ${command}`);
        },
        show(command, args, options) {
            calls.push({ command, args, options });
            const step = command === EXE ? 'check' : args[0];
            const code = status[step] ?? 0;
            if (step === 'install' && code === 0) installed = command;
            if (step === 'uninstall' && code === 0) installed = null;
            return { status: code };
        },
        winswBytes: () => {
            if (winsw instanceof Error) throw winsw;
            return winsw;
        },
        fs: {
            existsSync: (file) => existing.has(file),
            mkdirSync: (dir) => existing.set(dir, 'dir'),
            writeFileSync: (file, data) => existing.set(file, Buffer.from(data)),
            rmSync: (file) => existing.delete(file),
        },
        out: (line) => lines.push(line),
        err: (line) => lines.push(`ERR ${line}`),
    };
}

const request = {
    configFile: CONFIG,
    args: ['--configfile', CONFIG, '--on-invalid-config', 'wait', '--skip-config-verification'],
};

describe('installService', () => {
    test('says it is for Windows only, and points to systemd and launchd', () => {
        const system = { ...fakeWindows(), platform: 'linux' };

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(notWindowsMessage('--install-service'));
        expect(notWindowsMessage('--install-service')).toMatch(/systemd.*launchd/);
        expect(system.calls).toEqual([]);
    });

    test('refuses secrets before it checks anything else', () => {
        const system = fakeWindows();

        const code = installService(
            {
                ...request,
                refused: [{ flag: '--new-relic-api-key', reason: 'put it in the config file' }],
            },
            system
        );

        expect(code).toBe(1);
        expect(system.lines.join('\n')).toContain(
            '--new-relic-api-key: put it in the config file.'
        );
        expect(system.files.size).toBe(0);
    });

    test('needs an elevated prompt', () => {
        const system = fakeWindows({ elevated: false });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('Run as administrator');
        expect(system.files.size).toBe(0);
    });

    test('stops when a service of that name exists', () => {
        const system = fakeWindows({ imagePath: 'C:\\other\\nssm.exe' });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('exists already, and runs C:\\other\\nssm.exe');
        expect(system.files.size).toBe(0);
    });

    test('installs nothing when the config does not pass the check', () => {
        const system = fakeWindows({ status: { check: 1 } });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(
            'did not pass the check, so no service was installed'
        );
        expect(system.files.size).toBe(0);
    });

    test('runs the same config check as at startup, from the config folder', () => {
        const system = fakeWindows({ status: { check: 1 } });

        installService(request, system);

        const check = system.calls.find((call) => call.command === EXE);
        // --check-config cannot be combined with --skip-config-verification, which a check
        // would make pointless anyway
        expect(check.args).toEqual([
            '--configfile',
            CONFIG,
            '--on-invalid-config',
            'wait',
            '--check-config',
        ]);
        expect(check.options).toEqual({ cwd: 'C:\\ButlerSOS\\config' });
    });

    test('installs nothing when this build has no WinSW, or not the pinned one', () => {
        let problem;
        try {
            assertPinnedWinsw(Buffer.from('not winsw'));
        } catch (err) {
            problem = err;
        }
        const system = fakeWindows({ winsw: problem });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('its SHA-256 differs');
        expect(system.files.has(WRAPPER)).toBe(false);
    });

    test('writes the wrapper and its XML beside the config, then installs and starts it', () => {
        const system = fakeWindows();

        expect(installService(request, system)).toBe(0);

        expect(system.files.get(WRAPPER)).toEqual(WINSW);
        const xml = system.files.get(XML).toString();
        expect(xml).toContain(`<executable>${EXE}</executable>`);
        expect(xml).toContain(
            `<arguments>--configfile ${CONFIG} --on-invalid-config wait --skip-config-verification</arguments>`
        );
        expect(xml).toContain('<workingdirectory>C:\\ButlerSOS\\config</workingdirectory>');
        expect(system.files.get(`${SERVICE_DIR}\\logs`)).toBe('dir');

        const wrapperCalls = system.calls
            .filter((call) => call.command === WRAPPER)
            .map((c) => c.args[0]);
        expect(wrapperCalls).toEqual(['install', 'start']);

        const output = system.lines.join('\n');
        expect(output).toContain('Installed the Windows service butler-sos, and started it.');
        expect(output).toContain(`It runs:         ${EXE} --configfile ${CONFIG}`);
        expect(output).toContain(`Its output goes: ${SERVICE_DIR}\\logs`);
        expect(output).toContain('LocalSystem');
        expect(output).toContain(
            `To remove it, from an elevated prompt: ${EXE} --uninstall-service`
        );
        expect(output).not.toContain('Tip:');
    });

    test('suggests --on-invalid-config wait when it was not given', () => {
        const system = fakeWindows();

        installService({ configFile: CONFIG, args: ['--configfile', CONFIG] }, system);

        expect(system.lines.join('\n')).toContain('Tip: install it with --on-invalid-config wait');
    });

    test('removes the two files again when the service cannot be registered', () => {
        const system = fakeWindows({ status: { install: 1 } });

        expect(installService(request, system)).toBe(1);
        expect(system.files.has(WRAPPER)).toBe(false);
        expect(system.files.has(XML)).toBe(false);
        expect(system.calls.some((call) => call.args?.[0] === 'start')).toBe(false);
    });

    test('says so, and exits 1, when the service is installed but does not start', () => {
        const system = fakeWindows({ status: { start: 1 } });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('but it did not start');
        expect(system.files.has(WRAPPER)).toBe(true);
    });

    test('runs Butler SOS from source through node, with butler-sos.js as the first argument', () => {
        const system = {
            ...fakeWindows({ status: { check: 1 } }),
            executable: 'C:\\Program Files\\nodejs\\node.exe',
            prefixArgs: ['C:\\src\\butler-sos\\src\\butler-sos.js'],
        };
        system.show = (command, args, options) => {
            system.calls.push({ command, args, options });
            return { status: 1 };
        };

        installService(request, system);

        expect(system.calls.at(-1).command).toBe('C:\\Program Files\\nodejs\\node.exe');
        expect(system.calls.at(-1).args[0]).toBe('C:\\src\\butler-sos\\src\\butler-sos.js');
    });

    test('refuses a path with a %, which WinSW would expand', () => {
        const system = fakeWindows();

        const code = installService(
            { configFile: 'C:\\100%\\p.yaml', args: ['--configfile', 'C:\\100%\\p.yaml'] },
            system
        );

        expect(code).toBe(1);
        expect(system.lines.join('\n')).toContain('contains "%"');
    });
});

describe('uninstallService', () => {
    test('says it is for Windows only', () => {
        const system = { ...fakeWindows(), platform: 'darwin' };

        expect(uninstallService({}, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('--uninstall-service is for Windows only');
    });

    test('needs an elevated prompt', () => {
        const system = fakeWindows({ elevated: false, imagePath: WRAPPER });

        expect(uninstallService({}, system)).toBe(1);
        expect(system.calls.some((call) => call.command === WRAPPER)).toBe(false);
    });

    test('finds the wrapper from the registry, stops and removes the service, and keeps the logs', () => {
        const logs = `${SERVICE_DIR}\\logs`;
        const system = fakeWindows({ imagePath: WRAPPER, files: [WRAPPER, XML, logs] });

        expect(uninstallService({}, system)).toBe(0);

        const wrapperCalls = system.calls
            .filter((call) => call.command === WRAPPER)
            .map((c) => c.args[0]);
        expect(wrapperCalls).toEqual(['stopwait', 'uninstall']);
        expect(system.files.has(WRAPPER)).toBe(false);
        expect(system.files.has(XML)).toBe(false);
        expect(system.files.has(logs)).toBe(true);
        expect(system.lines.join('\n')).toContain(`Its logs are kept, in ${logs}.`);
    });

    test('writes the XML again when it was removed, as WinSW needs it', () => {
        const system = fakeWindows({ imagePath: WRAPPER, files: [WRAPPER] });
        const written = [];
        const write = system.fs.writeFileSync;
        system.fs.writeFileSync = (file, data) => {
            written.push([file, String(data)]);
            write(file, data);
        };

        expect(uninstallService({}, system)).toBe(0);
        expect(written[0][0]).toBe(XML);
        expect(written[0][1]).toContain('<id>butler-sos</id>');
        expect(system.lines.join('\n')).toContain("Wrote the service's XML file again");
    });

    test('writes the wrapper again when it was removed', () => {
        const system = fakeWindows({ imagePath: WRAPPER, files: [XML] });

        expect(uninstallService({}, system)).toBe(0);
        expect(system.lines.join('\n')).toContain("Wrote the service's wrapper again");
    });

    test('keeps the files when the service cannot be removed', () => {
        const system = fakeWindows({
            imagePath: WRAPPER,
            files: [WRAPPER, XML],
            status: { uninstall: 1 },
        });

        expect(uninstallService({}, system)).toBe(1);
        expect(system.files.has(WRAPPER)).toBe(true);
        expect(system.files.has(XML)).toBe(true);
    });

    test('leaves alone a butler-sos service that Butler SOS did not install', () => {
        const system = fakeWindows({ imagePath: 'C:\\tools\\nssm.exe' });

        expect(uninstallService({}, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(
            'was not installed by Butler SOS: it runs C:\\tools\\nssm.exe'
        );
        expect(system.calls.some((call) => call.command === 'C:\\tools\\nssm.exe')).toBe(false);
    });

    test('with no service installed, removes what a failed install left beside the config', () => {
        const system = fakeWindows({ files: [WRAPPER, XML] });

        expect(uninstallService({ configFile: CONFIG }, system)).toBe(0);
        expect(system.files.size).toBe(0);
        expect(system.lines.join('\n')).toContain(
            `No butler-sos service is installed. Removed what an earlier install left: ${WRAPPER}, ${XML}.`
        );
    });

    test('with no service installed and nothing left, says so', () => {
        const system = fakeWindows();

        expect(uninstallService({ configFile: CONFIG }, system)).toBe(0);
        expect(system.lines.join('\n')).toContain(`nothing was left in ${SERVICE_DIR}`);
    });

    test('with no service installed and no config file, says how to clean up after a failed install', () => {
        const system = fakeWindows();

        expect(uninstallService({}, system)).toBe(0);
        expect(system.lines.join('\n')).toContain('run --uninstall-service again with -c');
    });
});
