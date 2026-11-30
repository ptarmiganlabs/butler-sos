import { jest, describe, expect, test, beforeEach, afterEach } from '@jest/globals';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { stripVTControlCharacters } from 'node:util';

import { formatErrorBlock, initCommandLine, missingConfigFileMessage } from '../command-line.js';

/**
 * Starting Butler SOS without a config file used to print the help text and exit with code 0,
 * with nothing saying what was wrong. The usual way to get there is
 * `npm run butler-sos -c <file>`, where npm takes `-c` for itself, so the user had specified a
 * config file and was given no clue why it was ignored.
 */

describe('missingConfigFileMessage', () => {
    test('names the missing option', () => {
        const message = missingConfigFileMessage({});

        expect(message).toContain('Error: No config file specified');
        expect(message).toContain('-c <file>');
        expect(message).not.toContain('npm');
    });

    test('explains that npm took -c when run through npm run', () => {
        const message = missingConfigFileMessage({
            npm_config_call: 'src/config/production.yaml',
            npm_command: 'run',
            npm_lifecycle_event: 'butler-sos',
        });

        expect(message).toContain('npm read "-c src/config/production.yaml"');
        expect(message).toContain('npm run butler-sos -- -c src/config/production.yaml');
    });

    test('gives no npm hint for npm exec -c, which also sets npm_config_call', () => {
        const message = missingConfigFileMessage({
            npm_config_call: 'node src/butler-sos.js',
            npm_command: 'exec',
            npm_lifecycle_event: 'npx',
        });

        expect(message).not.toContain('npm read');
    });

    test.each([
        ['macOS and Linux shells', 'linux', `-c 'config/my config.yaml'`],
        ['Windows', 'win32', `-c "config/my config.yaml"`],
    ])('quotes a path with spaces in the suggested command, for %s', (_, platform, quoted) => {
        // npm keeps the file name without the quotes it was typed with. Unquoted, the suggested
        // command would split it into two arguments and fail again.
        const message = missingConfigFileMessage(
            {
                npm_config_call: 'config/my config.yaml',
                npm_command: 'run',
                npm_lifecycle_event: 'butler-sos',
            },
            platform
        );

        expect(message).toContain(`npm run butler-sos -- ${quoted}`);
    });

    test('quotes a single quote inside a path for macOS and Linux shells', () => {
        const message = missingConfigFileMessage(
            {
                npm_config_call: "goran's.yaml",
                npm_command: 'run',
                npm_lifecycle_event: 'butler-sos',
            },
            'darwin'
        );

        expect(message).toContain(`npm run butler-sos -- -c 'goran'\\''s.yaml'`);
    });

    test.each([
        // macOS and Linux shells treat a backslash as an escape, so it must be quoted there...
        [
            'macOS and Linux shells',
            'linux',
            String.raw`config/qlik\prod.yaml`,
            String.raw`-c 'config/qlik\prod.yaml'`,
        ],
        // ...while on Windows it separates folders and needs no quotes
        [
            'Windows',
            'win32',
            String.raw`C:\butler-sos\config\prod.yaml`,
            String.raw`-c C:\butler-sos\config\prod.yaml`,
        ],
    ])('keeps backslashes in the suggested command, for %s', (_, platform, path, expected) => {
        const message = missingConfigFileMessage(
            { npm_config_call: path, npm_command: 'run', npm_lifecycle_event: 'butler-sos' },
            platform
        );

        expect(message).toContain(`npm run butler-sos -- ${expected}`);
    });

    test.each([
        ['$ (PowerShell expands it)', 'config/$prod.yaml'],
        ['% (cmd.exe expands it)', 'config/%ENV%.yaml'],
        ['a backtick (PowerShell escape)', 'config/a`b.yaml'],
    ])(
        'shows a placeholder on Windows for a path with %s, as no quoting keeps it literal',
        (_, path) => {
            const message = missingConfigFileMessage(
                { npm_config_call: path, npm_command: 'run', npm_lifecycle_event: 'butler-sos' },
                'win32'
            );

            expect(message).toContain('npm run butler-sos -- -c <path to the config file>');
            // The path itself is still shown, in the line saying what npm did
            expect(message).toContain(`npm read "-c ${path}"`);
        }
    );

    test('quotes a path with $ normally on macOS and Linux, where single quotes keep it literal', () => {
        const message = missingConfigFileMessage(
            {
                npm_config_call: 'config/$prod.yaml',
                npm_command: 'run',
                npm_lifecycle_event: 'butler-sos',
            },
            'linux'
        );

        expect(message).toContain(`npm run butler-sos -- -c 'config/$prod.yaml'`);
    });
});

describe('formatErrorBlock', () => {
    const message = 'Error: Short headline.\nA somewhat longer second line.';

    // These results depend only on the stream, not on the colour settings (FORCE_COLOR,
    // NO_COLOR) of whoever runs the tests: a PassThrough is not a terminal, and the colour tests
    // use a stand-in terminal that reports its own colour support.

    test('frames the message with rules as wide as its longest line', () => {
        const block = formatErrorBlock(message, new PassThrough());
        const rule = '='.repeat('A somewhat longer second line.'.length);

        expect(block).toBe(
            `\n${rule}\nError: Short headline.\nA somewhat longer second line.\n${rule}`
        );
    });

    test('caps the rules at the terminal width', () => {
        const stream = new PassThrough();
        stream.columns = 10;

        const lines = formatErrorBlock(message, stream).split('\n');

        expect(lines[1]).toBe('='.repeat(10));
        expect(lines.at(-1)).toBe('='.repeat(10));
    });

    test('colours the rules and headline red on a colour terminal', () => {
        const stream = new PassThrough();
        stream.isTTY = true;
        stream.hasColors = () => true;

        const lines = formatErrorBlock(message, stream).split('\n');

        expect(lines[1]).toContain('\u001b[31m');
        expect(lines[2]).toContain('\u001b[1m');
        expect(lines[2]).toContain('\u001b[31m');
        expect(lines[3]).toBe('A somewhat longer second line.');
    });

    test('leaves colour out on a terminal without colour support, or with NO_COLOR set', () => {
        // A real terminal's hasColors() is false for TERM=dumb, NO_COLOR and FORCE_COLOR=0
        const stream = new PassThrough();
        stream.isTTY = true;
        stream.hasColors = () => false;

        expect(formatErrorBlock(message, stream)).not.toContain('\u001b[');
    });
});

describe('initCommandLine', () => {
    let originalArgv;
    let exitSpy;
    let stderrSpy;
    let stdoutSpy;

    beforeEach(() => {
        originalArgv = process.argv;
        exitSpy = jest.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`process.exit(${code})`);
        });
        stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
        stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    });

    afterEach(() => {
        process.argv = originalArgv;
        jest.restoreAllMocks();
    });

    test('exits with code 1 and says why when no config file is given', () => {
        process.argv = ['node', 'butler-sos.js'];

        expect(() => initCommandLine({ appVersion: '1.2.3' })).toThrow('process.exit(1)');

        // Colour depends on whether stderr is a colour terminal; only the text is checked here
        const stderr = stripVTControlCharacters(
            stderrSpy.mock.calls.map((call) => call[0]).join('')
        );
        expect(stderr).toContain('Usage: butler-sos [options]');
        expect(stderr).toMatch(/=+\nError: No config file specified\./);
        expect(stdoutSpy).not.toHaveBeenCalled();
    });

    test('accepts a config file given with -c', () => {
        process.argv = ['node', 'butler-sos.js', '-c', 'production.yaml'];
        const settings = { appVersion: '1.2.3' };

        initCommandLine(settings);

        expect(settings.options.configfile).toBe('production.yaml');
        expect(exitSpy).not.toHaveBeenCalled();
    });

    test('reports the bare version, as it always has', () => {
        process.argv = ['node', 'butler-sos.js', '-c', 'production.yaml'];
        const settings = { appVersion: '1.2.3' };

        initCommandLine(settings);

        expect(settings.versionReport).toBe('1.2.3');
    });

    test('starts and exits as it always has unless told otherwise', () => {
        process.argv = ['node', 'butler-sos.js', '-c', 'production.yaml'];
        const settings = { appVersion: '1.2.3' };

        initCommandLine(settings);

        expect(settings.options.checkConfig).toBe(false);
        expect(settings.options.onInvalidConfig).toBe('exit');
    });

    test('takes --check-config and --on-invalid-config wait', () => {
        process.argv = [
            'node',
            'butler-sos.js',
            '-c',
            'production.yaml',
            '--check-config',
            '--on-invalid-config',
            'wait',
        ];
        const settings = { appVersion: '1.2.3' };

        initCommandLine(settings);

        expect(settings.options.checkConfig).toBe(true);
        expect(settings.options.onInvalidConfig).toBe('wait');
    });

    test('refuses an --on-invalid-config action it does not know', () => {
        process.argv = ['node', 'butler-sos.js', '-c', 'p.yaml', '--on-invalid-config', 'retry'];

        expect(() => initCommandLine({ appVersion: '1.2.3' })).toThrow('process.exit(1)');
        const stderr = stderrSpy.mock.calls.map((call) => call[0]).join('');
        expect(stderr).toContain('Allowed choices are exit, wait.');
    });

    test('refuses --check-config together with --skip-config-verification', () => {
        // A check that skips the checks would always say the config is valid.
        process.argv = [
            'node',
            'butler-sos.js',
            '-c',
            'p.yaml',
            '--check-config',
            '--skip-config-verification',
        ];

        expect(() => initCommandLine({ appVersion: '1.2.3' })).toThrow('process.exit(1)');
        const stderr = stderrSpy.mock.calls.map((call) => call[0]).join('');
        expect(stderr).toMatch(/--check-config.*cannot be used with.*--skip-config-verification/);
    });

    describe('--install-service and --uninstall-service', () => {
        test('hands the install the service arguments, with the config file as a full path, and exits with its code', () => {
            process.argv = [
                'node',
                'butler-sos.js',
                '--install-service',
                '-c',
                'config/production.yaml',
                '--on-invalid-config',
                'wait',
            ];
            const runService = jest.fn(() => 0);

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(0)'
            );

            const configFile = path.resolve('config/production.yaml');
            expect(runService).toHaveBeenCalledWith('install', {
                configFile,
                args: ['--configfile', configFile, '--on-invalid-config', 'wait'],
                refused: [],
                service: { name: undefined, displayName: undefined, description: undefined },
            });
        });

        test('hands the install the service name, display name and description, apart from the service arguments', () => {
            process.argv = [
                'node',
                'butler-sos.js',
                '--install-service',
                '-c',
                'p.yaml',
                '--service-name',
                'butler-sos-prod',
                '--service-display-name',
                'Butler SOS (production)',
                '--service-description',
                'Metrics from the production cluster',
            ];
            const runService = jest.fn(() => 0);

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(0)'
            );

            const [, request] = runService.mock.calls[0];
            expect(request.service).toEqual({
                name: 'butler-sos-prod',
                displayName: 'Butler SOS (production)',
                description: 'Metrics from the production cluster',
            });
            expect(request.args).toEqual(['--configfile', path.resolve('p.yaml')]);
        });

        test('hands the removal the service name', () => {
            process.argv = [
                'node',
                'butler-sos.js',
                '--uninstall-service',
                '--service-name',
                'butler-sos-prod',
            ];
            const runService = jest.fn(() => 0);

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(0)'
            );
            expect(runService.mock.calls[0][1].service.name).toBe('butler-sos-prod');
        });

        test('refuses the service options without --install-service or --uninstall-service', () => {
            for (const option of [
                ['--service-name', 'prod'],
                ['--service-display-name', 'Prod'],
                ['--service-description', 'Prod'],
            ]) {
                process.argv = ['node', 'butler-sos.js', '-c', 'p.yaml', ...option];
                const runService = jest.fn();

                expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                    'process.exit(1)'
                );
                expect(runService).not.toHaveBeenCalled();
            }
            const stderr = stderrSpy.mock.calls.map((call) => call[0]).join('');
            expect(stderr).toContain('are only used with --install-service or --uninstall-service');
        });

        test('refuses --service-name together with --check-config', () => {
            process.argv = [
                'node',
                'butler-sos.js',
                '-c',
                'p.yaml',
                '--check-config',
                '--service-name',
                'butler-sos-prod',
            ];
            const runService = jest.fn();

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(1)'
            );
            expect(runService).not.toHaveBeenCalled();
            const stderr = stderrSpy.mock.calls.map((call) => call[0]).join('');
            expect(stderr).toMatch(/--service-name.*cannot be used with.*--check-config/);
        });

        test('refuses a display name or description with --uninstall-service, which only needs the name', () => {
            for (const option of ['--service-display-name', '--service-description']) {
                process.argv = ['node', 'butler-sos.js', '--uninstall-service', option, 'x'];
                const runService = jest.fn();

                expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                    'process.exit(1)'
                );
                expect(runService).not.toHaveBeenCalled();
            }
        });

        test('passes on a failed install as exit code 1', () => {
            process.argv = ['node', 'butler-sos.js', '--install-service', '-c', 'p.yaml'];

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService: () => 1 })).toThrow(
                'process.exit(1)'
            );
        });

        test('lists the New Relic options as refused, so that no API key is written to the XML', () => {
            process.argv = [
                'node',
                'butler-sos.js',
                '--install-service',
                '-c',
                'p.yaml',
                '--new-relic-api-key',
                'NRAK-1',
            ];
            const runService = jest.fn(() => 1);

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow();

            const [, request] = runService.mock.calls[0];
            expect(request.refused.map((r) => r.flag)).toEqual(['--new-relic-api-key']);
            expect(request.args).not.toContain('NRAK-1');
        });

        test('still needs a config file to install', () => {
            process.argv = ['node', 'butler-sos.js', '--install-service'];
            const runService = jest.fn();

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(1)'
            );
            expect(runService).not.toHaveBeenCalled();
        });

        test('removes the service without a config file, as it finds it from the registry', () => {
            process.argv = ['node', 'butler-sos.js', '--uninstall-service'];
            const runService = jest.fn(() => 0);

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(0)'
            );
            expect(runService).toHaveBeenCalledWith('uninstall', {
                configFile: undefined,
                args: [],
                refused: [],
                service: { name: undefined, displayName: undefined, description: undefined },
            });
        });

        test('refuses --install-service together with --check-config or --uninstall-service', () => {
            for (const other of ['--check-config', '--uninstall-service']) {
                process.argv = [
                    'node',
                    'butler-sos.js',
                    '-c',
                    'p.yaml',
                    '--install-service',
                    other,
                ];
                const runService = jest.fn();

                expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                    'process.exit(1)'
                );
                expect(runService).not.toHaveBeenCalled();
            }
        });

        test('refuses --uninstall-service together with --check-config, which reads as a dry run', () => {
            process.argv = ['node', 'butler-sos.js', '--uninstall-service', '--check-config'];
            const runService = jest.fn();

            expect(() => initCommandLine({ appVersion: '1.2.3' }, { runService })).toThrow(
                'process.exit(1)'
            );
            expect(runService).not.toHaveBeenCalled();
            const stderr = stderrSpy.mock.calls.map((call) => call[0]).join('');
            expect(stderr).toMatch(/--uninstall-service.*cannot be used with.*--check-config/);
        });

        test('says in --help that both are for Windows', () => {
            process.argv = ['node', 'butler-sos.js', '--help'];

            expect(() => initCommandLine({ appVersion: '1.2.3' })).toThrow('process.exit(0)');

            const help = stdoutSpy.mock.calls.map((call) => call[0]).join('');
            expect(help).toMatch(/--install-service\s+Windows only/);
            expect(help).toMatch(/--uninstall-service\s+Windows only/);
        });
    });
});
