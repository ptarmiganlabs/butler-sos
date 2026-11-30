import { describe, expect, test } from '@jest/globals';
import path from 'node:path';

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
 * @param {string|null} [options.imagePath] - The installed butler-sos service's ImagePath, or null
 *     for none.
 * @param {object} [options.services] - The ImagePath of other installed services, by name.
 * @param {object} [options.status] - Exit code per command, keyed by the WinSW command or
 *     `check` for the config check.
 * @param {string[]} [options.files] - Files that exist at the start.
 * @param {Buffer|Error} [options.winsw] - What the build has as WinSW, or why it has none.
 * @param {object} [options.lookup] - What the registry lookup returns instead, such as a failure.
 * @param {object} [options.whoami] - What whoami returns instead, such as a failure.
 * @param {string[]} [options.locked] - Files that cannot be removed, as a running program.
 * @param {string[]} [options.unwritable] - Files that cannot be written.
 * @param {object} [options.xmlIds] - The service id in an XML file that exists at the start, by
 *     path. Otherwise it is the one its folder is for: butler-sos in `service`, and <name> in
 *     `service-<name>`.
 * @returns {object} The system, with `files`, `calls` and `lines` to look at.
 */
function fakeWindows({
    elevated = true,
    imagePath = null,
    services = {},
    status = {},
    files = [],
    winsw = WINSW,
    lookup,
    whoami,
    locked = [],
    unwritable = [],
    xmlIds = {},
} = {}) {
    /**
     * What a file that exists at the start holds: an XML file names its service, as Butler SOS
     * writes it.
     *
     * @param {string} file - The file.
     * @returns {Buffer} Its content.
     */
    const initialContent = (file) => {
        if (!file.endsWith('.xml')) return Buffer.from('');
        const folder = path.win32.basename(path.win32.dirname(file));
        const id = xmlIds[file] ?? (folder === 'service' ? 'butler-sos' : folder.slice(8));
        return Buffer.from(`<service>\n  <id>${id}</id>\n</service>\n`);
    };
    const existing = new Map(files.map((file) => [file, initialContent(file)]));
    const calls = [];
    const lines = [];
    // Service names are not case sensitive on Windows.
    const registry = new Map(
        Object.entries({ ...services, 'butler-sos': imagePath })
            .filter(([, value]) => value !== null)
            .map(([name, value]) => [name.toLowerCase(), value])
    );
    /**
     * The service name in the registry lookup's PowerShell script.
     *
     * @param {string[]} args - powershell.exe's arguments.
     * @returns {string} The name, in lower case.
     */
    const lookedUp = (args) => {
        const script = Buffer.from(args.at(-1), 'base64').toString('utf16le');
        return /Services\\([^']+)'/.exec(script)[1].toLowerCase();
    };
    /**
     * The service name in a wrapper's XML.
     *
     * @param {string} wrapper - The wrapper's path.
     * @returns {string} The name, in lower case.
     */
    const servedBy = (wrapper) => {
        const xml = String(existing.get(wrapper.replace(/\.exe$/, '.xml')) ?? '');
        return (/<id>([^<]+)<\/id>/.exec(xml)?.[1] ?? 'butler-sos').toLowerCase();
    };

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
                return (
                    whoami ?? {
                        status: 0,
                        stdout: elevated ? 'Label S-1-16-12288' : 'Label S-1-16-8192',
                    }
                );
            }
            if (command === 'powershell.exe') {
                if (lookup) return lookup;
                const installed = registry.get(lookedUp(args));
                return installed === undefined
                    ? { status: 3, stdout: '' }
                    : { status: 0, stdout: Buffer.from(`"${installed}"`).toString('base64') };
            }
            throw new Error(`unexpected command ${command}`);
        },
        show(command, args, options) {
            calls.push({ command, args, options });
            const step = command === EXE ? 'check' : args[0];
            const code = status[step] ?? 0;
            if (step === 'install' && code === 0) registry.set(servedBy(command), command);
            if (step === 'uninstall' && code === 0) registry.delete(servedBy(command));
            return typeof code === 'object' ? code : { status: code };
        },
        winswBytes: () => {
            if (winsw instanceof Error) throw winsw;
            return winsw;
        },
        fs: {
            existsSync: (file) => existing.has(file),
            readFileSync: (file) => {
                if (!existing.has(file)) throw new Error(`ENOENT: no such file, open '${file}'`);
                return String(existing.get(file));
            },
            mkdirSync: (dir) => {
                for (let d = dir; !existing.has(d); d = path.win32.dirname(d)) {
                    existing.set(d, 'dir');
                    if (d === path.win32.dirname(d)) break;
                }
            },
            writeFileSync: (file, data) => {
                if (unwritable.includes(file))
                    throw new Error(`EPERM: operation not permitted, open '${file}'`);
                existing.set(file, Buffer.from(data));
            },
            rmSync: (file) => {
                if (locked.includes(file))
                    throw new Error(`EBUSY: resource busy or locked, unlink '${file}'`);
                existing.delete(file);
            },
            rmdirSync: (dir) => {
                if ([...existing.keys()].some((key) => key.startsWith(`${dir}\\`))) {
                    throw new Error(`ENOTEMPTY: directory not empty, rmdir '${dir}'`);
                }
                existing.delete(dir);
            },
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
        const system = fakeWindows({ status: { check: 1 }, files: ['C:\\ButlerSOS\\config'] });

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

    test('removes the files and the folders it made again when the service cannot be registered', () => {
        const system = fakeWindows({ status: { install: 1 } });

        expect(installService(request, system)).toBe(1);
        expect(system.files.has(WRAPPER)).toBe(false);
        expect(system.files.has(XML)).toBe(false);
        expect(system.files.has(`${SERVICE_DIR}\\logs`)).toBe(false);
        expect(system.files.has(SERVICE_DIR)).toBe(false);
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

    test('from source, runs the check and the service in the repository, where node-config finds its YAML parser', () => {
        const repo = 'C:\\src\\butler-sos';
        const system = { ...fakeWindows({ files: [repo] }), sourceRoot: repo };

        expect(installService(request, system)).toBe(0);

        expect(system.calls.find((call) => call.command === EXE).options).toEqual({ cwd: repo });
        expect(system.files.get(XML).toString()).toContain(
            `<workingdirectory>${repo}</workingdirectory>`
        );
        expect(system.lines.join('\n')).toContain(`In the folder:   ${repo}`);
    });

    test('runs the check without a working folder when the config folder does not exist, so the check says the file is missing', () => {
        const system = fakeWindows({ status: { check: 1 } });

        installService(request, system);

        expect(system.calls.find((call) => call.command === EXE).options).toEqual({
            cwd: undefined,
        });
    });

    test.each([
        ['exit code 130', { status: 130 }],
        ['exit code 143', { status: 143 }],
        ['a signal', { status: null, signal: 'SIGINT' }],
    ])('says the check was interrupted, and installs nothing, on %s', (_, result) => {
        const system = fakeWindows({ status: { check: result } });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(
            'The config check was interrupted, so no service was installed.'
        );
        expect(system.files.has(WRAPPER)).toBe(false);
    });

    test('reports a file it cannot write, removes what it wrote, and installs nothing', () => {
        const system = fakeWindows({ unwritable: [XML] });

        expect(installService(request, system)).toBe(1);

        const output = system.lines.join('\n');
        expect(output).toContain(
            `The service's files could not be written to ${SERVICE_DIR}: EPERM`
        );
        expect(output).toContain('No service was installed.');
        expect(system.files.has(WRAPPER)).toBe(false);
        expect(system.files.has(SERVICE_DIR)).toBe(false);
        expect(system.calls.some((call) => call.args?.[0] === 'install')).toBe(false);
    });

    test('keeps a service folder that was there before a failed install', () => {
        const system = fakeWindows({ status: { install: 1 }, files: [SERVICE_DIR] });

        installService(request, system);

        expect(system.files.has(SERVICE_DIR)).toBe(true);
        expect(system.files.has(`${SERVICE_DIR}\\logs`)).toBe(false);
    });

    test('stops when it cannot tell whether a service exists', () => {
        const system = fakeWindows({
            lookup: { status: 1, stdout: '', stderr: 'blocked by policy' },
        });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(
            'Could not check whether a butler-sos service exists: blocked by policy. No service was installed.'
        );
        expect(system.files.size).toBe(0);
    });

    test('says when it cannot check elevation, rather than that the prompt is not elevated', () => {
        const system = fakeWindows({
            whoami: { status: null, error: new Error('spawn whoami ENOENT') },
        });

        expect(installService(request, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(
            '--install-service could not check whether the prompt is elevated: whoami could not be run: spawn whoami ENOENT.'
        );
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

describe('installService, with several services on one server', () => {
    const PROD_DIR = String.raw`C:\ButlerSOS\config\service-butler-sos-prod`;
    const PROD_WRAPPER = `${PROD_DIR}\\butler-sos-service.exe`;
    const PROD_XML = `${PROD_DIR}\\butler-sos-service.xml`;
    const prod = {
        ...request,
        service: {
            name: 'butler-sos-prod',
            displayName: 'Butler SOS (production)',
            description: 'Metrics from the production cluster',
        },
    };

    test('installs a service of its own name into a folder of its own', () => {
        const system = fakeWindows();

        expect(installService(prod, system)).toBe(0);

        expect(system.files.get(PROD_WRAPPER)).toEqual(WINSW);
        const xml = system.files.get(PROD_XML).toString();
        expect(xml).toContain('<id>butler-sos-prod</id>');
        expect(xml).toContain('<name>Butler SOS (production)</name>');
        expect(xml).toContain('<description>Metrics from the production cluster</description>');
        expect(system.files.has(WRAPPER)).toBe(false);

        const output = system.lines.join('\n');
        expect(output).toContain('Installed the Windows service butler-sos-prod, and started it.');
        expect(output).toContain('services.msc shows it as: Butler SOS (production)');
        expect(output).toContain(`Its output goes: ${PROD_DIR}\\logs`);
        expect(output).toContain(
            `To remove it, from an elevated prompt: ${EXE} --uninstall-service --service-name butler-sos-prod`
        );
    });

    test('installs it beside a butler-sos service from the same config folder, without touching that one', () => {
        const system = fakeWindows({ imagePath: WRAPPER, files: [WRAPPER, XML] });
        const before = system.files.get(XML);

        expect(installService(prod, system)).toBe(0);

        expect(system.files.get(XML)).toBe(before);
        expect(system.calls.some((call) => call.command === WRAPPER)).toBe(false);
        expect(system.calls.filter((call) => call.command === PROD_WRAPPER)).toHaveLength(2);
    });

    test('stops when a service of that name exists, and says how to use another name', () => {
        const system = fakeWindows({ services: { 'butler-sos-prod': PROD_WRAPPER } });

        expect(installService(prod, system)).toBe(1);
        const output = system.lines.join('\n');
        expect(output).toContain(
            `A service named butler-sos-prod exists already, and runs ${PROD_WRAPPER}.`
        );
        expect(output).toContain('--uninstall-service --service-name butler-sos-prod');
        expect(output).toContain('another --service-name');
        expect(system.files.size).toBe(0);
    });

    test('takes a name that differs only in case for the same service, as Windows does', () => {
        const system = fakeWindows({ services: { 'butler-sos-prod': PROD_WRAPPER } });

        expect(installService({ ...prod, service: { name: 'Butler-SOS-Prod' } }, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('exists already');
    });

    test('treats Butler-SOS as the butler-sos service: its folder, and commands without --service-name', () => {
        const system = fakeWindows();

        expect(installService({ ...request, service: { name: 'Butler-SOS' } }, system)).toBe(0);

        expect(system.files.has(WRAPPER)).toBe(true);
        expect(system.lines.join('\n')).toContain(
            `To remove it, from an elevated prompt: ${EXE} --uninstall-service\n`.trimEnd()
        );
        expect(system.lines.join('\n')).not.toContain('--service-name');
    });

    test('refuses a name, display name or description it cannot use, before it checks or writes anything', () => {
        const system = fakeWindows();

        const code = installService(
            { ...request, service: { name: "prod'; Remove-Item C:\\", displayName: '100%' } },
            system
        );

        expect(code).toBe(1);
        const output = system.lines.join('\n');
        expect(output).toContain('The service name "prod\'; Remove-Item C:\\" cannot be used.');
        expect(output).toContain('The display name contains "%"');
        expect(output).toContain('No service was installed.');
        expect(system.calls).toEqual([]);
        expect(system.files.size).toBe(0);
    });
});

describe('uninstallService, with several services on one server', () => {
    const PROD_DIR = String.raw`C:\ButlerSOS\config\service-butler-sos-prod`;
    const PROD_WRAPPER = `${PROD_DIR}\\butler-sos-service.exe`;
    const PROD_XML = `${PROD_DIR}\\butler-sos-service.xml`;

    test('removes the service named, and leaves the others running', () => {
        const system = fakeWindows({
            imagePath: WRAPPER,
            services: { 'butler-sos-prod': PROD_WRAPPER },
            files: [WRAPPER, XML, PROD_WRAPPER, PROD_XML],
        });

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(0);

        expect(
            system.calls.filter((call) => call.command === PROD_WRAPPER).map((c) => c.args[0])
        ).toEqual(['stopwait', 'uninstall']);
        expect(system.calls.some((call) => call.command === WRAPPER)).toBe(false);
        expect(system.files.has(PROD_WRAPPER)).toBe(false);
        expect(system.files.has(WRAPPER)).toBe(true);
        expect(system.files.has(XML)).toBe(true);
        expect(system.lines.join('\n')).toContain('Removed the Windows service butler-sos-prod.');
    });

    test('writes the XML again with the service name, so that WinSW removes that service', () => {
        const system = fakeWindows({
            services: { 'butler-sos-prod': PROD_WRAPPER },
            files: [PROD_WRAPPER],
        });
        const written = [];
        const write = system.fs.writeFileSync;
        system.fs.writeFileSync = (file, data) => {
            written.push([file, String(data)]);
            write(file, data);
        };

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(0);
        expect(written[0][0]).toBe(PROD_XML);
        expect(written[0][1]).toContain('<id>butler-sos-prod</id>');
    });

    test('with no such service installed, removes what a failed install left in its own folder', () => {
        const system = fakeWindows({ files: [WRAPPER, XML, PROD_WRAPPER, PROD_XML] });

        expect(
            uninstallService({ configFile: CONFIG, service: { name: 'butler-sos-prod' } }, system)
        ).toBe(0);
        expect(system.files.has(PROD_WRAPPER)).toBe(false);
        expect(system.files.has(WRAPPER)).toBe(true);
        expect(system.lines.join('\n')).toContain('No butler-sos-prod service is installed.');
    });

    test('with no such service and no config file, says to run it again with the name and -c', () => {
        const system = fakeWindows();

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(0);
        expect(system.lines.join('\n')).toContain(
            'run --uninstall-service --service-name butler-sos-prod again with -c'
        );
    });

    test('does not run a wrapper whose XML is for another service, which WinSW would stop and remove instead', () => {
        const DEV_WRAPPER = String.raw`C:\ButlerSOS\config\service-butler-sos-dev\butler-sos-service.exe`;
        const system = fakeWindows({
            services: { 'butler-sos-prod': PROD_WRAPPER, 'butler-sos-dev': DEV_WRAPPER },
            files: [PROD_WRAPPER, PROD_XML],
            xmlIds: { [PROD_XML]: 'butler-sos-dev' },
        });

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(1);

        expect(system.calls.some((call) => call.command === PROD_WRAPPER)).toBe(false);
        expect(system.files.has(PROD_XML)).toBe(true);
        const output = system.lines.join('\n');
        expect(output).toContain(
            `that wrapper's XML file is for the service butler-sos-dev. Running it would stop and remove butler-sos-dev instead, so nothing was changed.`
        );
        expect(output).toContain('sc.exe delete butler-sos-prod');
    });

    test('runs the wrapper when its XML names the service in another case', () => {
        const system = fakeWindows({
            services: { 'butler-sos-prod': PROD_WRAPPER },
            files: [PROD_WRAPPER, PROD_XML],
            xmlIds: { [PROD_XML]: 'Butler-SOS-Prod' },
        });

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(0);
    });

    test('does not run a wrapper whose XML names no service', () => {
        const system = fakeWindows({
            services: { 'butler-sos-prod': PROD_WRAPPER },
            files: [PROD_WRAPPER, PROD_XML],
            xmlIds: { [PROD_XML]: '' },
        });

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('names no service, so its wrapper was not run');
        expect(system.calls.some((call) => call.command === PROD_WRAPPER)).toBe(false);
    });

    test('when the service does not stop, says which wrapper to end and repeats its name in the command', () => {
        const system = fakeWindows({
            services: { 'butler-sos-prod': PROD_WRAPPER },
            files: [PROD_WRAPPER, PROD_XML],
            status: { stopwait: 1 },
        });

        expect(uninstallService({ service: { name: 'butler-sos-prod' } }, system)).toBe(1);
        const output = system.lines.join('\n');
        expect(output).toContain(`end the butler-sos-service.exe that runs from ${PROD_DIR}`);
        expect(output).toContain('run --uninstall-service --service-name butler-sos-prod again');
    });

    test('refuses a name it cannot use, before it runs anything', () => {
        const system = fakeWindows();

        expect(uninstallService({ service: { name: 'a b' } }, system)).toBe(1);
        expect(system.lines.join('\n')).toContain('Nothing was changed.');
        expect(system.calls).toEqual([]);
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

    test('does not remove a service that did not stop, which Windows would only mark for deletion', () => {
        const system = fakeWindows({
            imagePath: WRAPPER,
            files: [WRAPPER, XML],
            status: { stopwait: 1 },
        });

        expect(uninstallService({}, system)).toBe(1);

        const wrapperCalls = system.calls
            .filter((call) => call.command === WRAPPER)
            .map((c) => c.args[0]);
        expect(wrapperCalls).toEqual(['stopwait']);
        expect(system.files.has(WRAPPER)).toBe(true);
        expect(system.lines.join('\n')).toContain(
            'The service did not stop, so it was not removed.'
        );
    });

    test('reports a wrapper still in use, rather than failing, once the service is removed', () => {
        const system = fakeWindows({
            imagePath: WRAPPER,
            files: [WRAPPER, XML],
            locked: [WRAPPER],
        });

        expect(uninstallService({}, system)).toBe(0);

        const output = system.lines.join('\n');
        expect(output).toContain('Removed the Windows service butler-sos.');
        expect(output).toContain('These files could not be removed. Delete them by hand:');
        expect(output).toContain(`${WRAPPER}: EBUSY`);
        expect(system.files.has(XML)).toBe(false);
    });

    test('changes nothing when it cannot write the XML it needs again', () => {
        const system = fakeWindows({ imagePath: WRAPPER, files: [WRAPPER], unwritable: [XML] });

        expect(uninstallService({}, system)).toBe(1);
        expect(system.calls.some((call) => call.command === WRAPPER)).toBe(false);
        expect(system.lines.join('\n')).toContain('could not be written');
    });

    test('says when it cannot tell whether a service is installed, rather than that none is', () => {
        const system = fakeWindows({
            lookup: { status: null, error: new Error('spawn powershell.exe EPERM') },
        });

        expect(uninstallService({}, system)).toBe(1);
        expect(system.lines.join('\n')).toContain(
            'Could not check whether a butler-sos service is installed: spawn powershell.exe EPERM. Nothing was changed.'
        );
    });

    test('finds a wrapper whose folder has letters such as Ö in it', () => {
        const dir = 'C:\\Qlik Övervakning\\config\\service';
        const wrapper = `${dir}\\butler-sos-service.exe`;
        const xml = `${dir}\\butler-sos-service.xml`;
        const system = fakeWindows({ imagePath: wrapper, files: [wrapper, xml] });

        expect(uninstallService({}, system)).toBe(0);
        expect(system.files.has(wrapper)).toBe(false);
        expect(system.files.has(xml)).toBe(false);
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
