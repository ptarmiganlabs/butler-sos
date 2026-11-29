import { describe, expect, test } from '@jest/globals';
import path from 'node:path';
import { Command, Option } from 'commander';

import {
    buildRemovalXml,
    buildServiceXml,
    escapeXml,
    joinWindowsArguments,
    quoteWindowsArgument,
    serviceArgumentsFrom,
    valuesWinswWouldChange,
} from '../service-definition.js';

/**
 * Splits a Windows command line the way the Microsoft C runtime does (and so Node on Windows),
 * to check that what quoteWindowsArgument writes comes back unchanged.
 *
 * @param {string} commandLine - The arguments part of a command line.
 * @returns {string[]} The arguments.
 */
function parseWindowsArguments(commandLine) {
    const args = [];
    let i = 0;
    while (i < commandLine.length) {
        while (commandLine[i] === ' ' || commandLine[i] === '\t') i += 1;
        if (i >= commandLine.length) break;

        let arg = '';
        let inQuotes = false;
        while (i < commandLine.length) {
            const c = commandLine[i];
            if (c === '\\') {
                let count = 0;
                while (commandLine[i + count] === '\\') count += 1;
                if (commandLine[i + count] === '"') {
                    arg += '\\'.repeat(Math.floor(count / 2));
                    if (count % 2 === 1) {
                        arg += '"';
                        i += count + 1;
                    } else {
                        i += count;
                    }
                } else {
                    arg += '\\'.repeat(count);
                    i += count;
                }
                continue;
            }
            if (c === '"') {
                if (inQuotes && commandLine[i + 1] === '"') {
                    arg += '"';
                    i += 2;
                    continue;
                }
                inQuotes = !inQuotes;
                i += 1;
                continue;
            }
            if (!inQuotes && (c === ' ' || c === '\t')) break;
            arg += c;
            i += 1;
        }
        args.push(arg);
    }
    return args;
}

describe('quoteWindowsArgument', () => {
    test.each([
        [
            'a plain path',
            String.raw`C:\ButlerSOS\config\production.yaml`,
            String.raw`C:\ButlerSOS\config\production.yaml`,
        ],
        ['an option', '--on-invalid-config', '--on-invalid-config'],
        [
            'a path with spaces',
            String.raw`C:\Program Files\Butler SOS\p.yaml`,
            String.raw`"C:\Program Files\Butler SOS\p.yaml"`,
        ],
        [
            'a folder ending in a backslash',
            String.raw`C:\My Folder\ `.trim(),
            String.raw`"C:\My Folder\\"`,
        ],
        ['a double quote', 'say "hi"', String.raw`"say \"hi\""`],
        ['backslashes before a double quote', String.raw`a\"b`, String.raw`"a\\\"b"`],
        ['an empty argument', '', '""'],
        ['a tab', 'a\tb', '"a\tb"'],
    ])('writes %s so that it reads back the same', (_, argument, expected) => {
        const quoted = quoteWindowsArgument(argument);

        expect(quoted).toBe(expected);
        expect(parseWindowsArguments(quoted)).toEqual([argument]);
    });

    test('round-trips awkward combinations of spaces, quotes and backslashes', () => {
        const pieces = ['a', ' ', '"', '\\', '\\\\', 'C:', '\t', 'é'];
        for (let seed = 0; seed < 500; seed += 1) {
            let argument = '';
            let n = seed;
            for (let k = 0; k < 6; k += 1) {
                argument += pieces[n % pieces.length];
                n = Math.floor(n / pieces.length) + seed * 7 + k;
            }
            const args = [argument, 'next'];
            expect(parseWindowsArguments(joinWindowsArguments(args))).toEqual(args);
        }
    });
});

/**
 * A command line with the options that matter here, parsed as Butler SOS parses its own.
 *
 * @param {string[]} argv - The arguments after the program name.
 * @returns {Command} The parsed program.
 */
function parsed(argv) {
    const program = new Command()
        .exitOverride()
        .option('-c, --configfile <file>', 'config file')
        .addOption(new Option('-l, --loglevel <level>', 'log level').choices(['info', 'verbose']))
        .option('--new-relic-account-name  <name...>', 'New Relic account name')
        .option('--new-relic-api-key <key...>', 'New Relic API key')
        .option('--skip-config-verification', 'skip', false)
        .addOption(new Option('--on-invalid-config <action>', 'action').default('exit'))
        .option('--install-service', 'install', false)
        .option('--uninstall-service', 'uninstall', false)
        // As a variant build might add them
        .option('--extra-certs-dir <folder>', 'a folder')
        .option('--qlik-api-token <token>', 'a secret')
        .option('--tags <tag...>', 'several values')
        .option('--tls', 'a flag with a negated twin')
        .option('--no-tls', 'its twin');
    program.parse(argv, { from: 'user' });
    return program;
}

/**
 * Makes a path full as it would be on Windows, run from C:\work.
 *
 * @param {string} value - The path.
 * @returns {string} The full path.
 */
const resolveOnWindows = (value) => path.win32.resolve('C:\\work', value);

describe('serviceArgumentsFrom', () => {
    test('makes the config file a full path and drops the service option', () => {
        const { args, refused } = serviceArgumentsFrom(
            parsed(['--install-service', '-c', String.raw`config\production.yaml`]),
            { resolvePath: resolveOnWindows }
        );

        expect(args).toEqual(['--configfile', String.raw`C:\work\config\production.yaml`]);
        expect(refused).toEqual([]);
    });

    test.each([
        ['--configfile=file', ['--configfile=p.yaml']],
        ['-cfile', ['-cp.yaml']],
        ['--configfile file', ['--configfile', 'p.yaml']],
    ])('reads the config file however it is written: %s', (_, argv) => {
        const { args } = serviceArgumentsFrom(parsed(['--install-service', ...argv]), {
            resolvePath: resolveOnWindows,
        });

        expect(args).toEqual(['--configfile', String.raw`C:\work\p.yaml`]);
    });

    test('keeps the other options given, and leaves defaults out', () => {
        const { args } = serviceArgumentsFrom(
            parsed([
                '-c',
                String.raw`C:\ButlerSOS\p.yaml`,
                '--install-service',
                '-l',
                'verbose',
                '--on-invalid-config',
                'wait',
                '--skip-config-verification',
                '--tags',
                'a',
                'b c',
            ]),
            { resolvePath: resolveOnWindows }
        );

        expect(args).toEqual([
            '--configfile',
            String.raw`C:\ButlerSOS\p.yaml`,
            '--loglevel',
            'verbose',
            '--skip-config-verification',
            '--on-invalid-config',
            'wait',
            '--tags',
            'a',
            'b c',
        ]);
    });

    test.each([
        [['--tls'], ['--tls']],
        [['--no-tls'], ['--no-tls']],
        [['--tls', '--no-tls'], ['--no-tls']],
        [['--no-tls', '--tls'], ['--tls']],
    ])(
        'writes one flag of a --x/--no-x pair, the one that gives the final value: %j',
        (given, kept) => {
            const { args } = serviceArgumentsFrom(parsed(['-c', 'p.yaml', ...given]), {
                resolvePath: resolveOnWindows,
            });

            expect(args.filter((arg) => arg.endsWith('tls'))).toEqual(kept);
        }
    );

    test('makes any option whose value is a file or folder a full path', () => {
        const { args } = serviceArgumentsFrom(
            parsed(['-c', 'p.yaml', '--extra-certs-dir', String.raw`..\certs`]),
            { resolvePath: resolveOnWindows }
        );

        expect(args).toContain(String.raw`C:\certs`);
    });

    test('refuses secrets and the New Relic options, which would be written in plain text', () => {
        const { args, refused } = serviceArgumentsFrom(
            parsed([
                '-c',
                'p.yaml',
                '--new-relic-account-name',
                'prod',
                '--new-relic-api-key',
                'NRAK-123',
                '--qlik-api-token',
                'tok',
            ]),
            { resolvePath: resolveOnWindows }
        );

        expect(refused.map((r) => r.flag)).toEqual([
            '--new-relic-account-name',
            '--new-relic-api-key',
            '--qlik-api-token',
        ]);
        expect(refused[0].reason).toContain('thirdPartyToolsCredentials.newRelic');
        expect(args.join(' ')).not.toMatch(/NRAK|tok|prod/);
    });
});

describe('buildServiceXml', () => {
    const xml = buildServiceXml({
        executable: String.raw`C:\Program Files\Butler SOS\butler-sos.exe`,
        args: [
            '--configfile',
            String.raw`C:\Butler SOS\config\production.yaml`,
            '--on-invalid-config',
            'wait',
        ],
        workingDirectory: String.raw`C:\Butler SOS\config`,
    });

    test('names the service butler-sos and describes it', () => {
        expect(xml).toContain('<id>butler-sos</id>');
        expect(xml).toContain('<name>butler-sos</name>');
        expect(xml).toMatch(/<description>Butler SOS: .+<\/description>/);
    });

    test('runs the executable by its full path, with its arguments quoted for Windows', () => {
        expect(xml).toContain(
            String.raw`<executable>C:\Program Files\Butler SOS\butler-sos.exe</executable>`
        );
        expect(xml).toContain(
            String.raw`<arguments>--configfile &quot;C:\Butler SOS\config\production.yaml&quot; --on-invalid-config wait</arguments>`
        );
        expect(xml).toContain(
            String.raw`<workingdirectory>C:\Butler SOS\config</workingdirectory>`
        );
    });

    test('starts automatically, delayed, and restarts after 30 s, 60 s, then 5 min', () => {
        expect(xml).toContain('<startmode>Automatic</startmode>');
        expect(xml).toContain('<delayedAutoStart>true</delayedAutoStart>');
        expect(
            [...xml.matchAll(/<onfailure action="restart" delay="([^"]+)"\/>/g)].map((m) => m[1])
        ).toEqual(['30 sec', '60 sec', '5 min']);
        expect(xml).toContain('<resetfailure>1 hour</resetfailure>');
    });

    test('gives Butler SOS 15 s to stop, and rolls its output at 10 MB, keeping 8 files', () => {
        expect(xml).toContain('<stoptimeout>15 sec</stoptimeout>');
        expect(xml).toContain(String.raw`<logpath>%BASE%\logs</logpath>`);
        expect(xml).toMatch(
            /<log mode="roll-by-size">\s*<sizeThreshold>10240<\/sizeThreshold>\s*<keepFiles>8<\/keepFiles>\s*<\/log>/
        );
    });

    test('has no "--" in a comment, which XML does not allow and WinSW refuses', () => {
        for (const text of [xml, buildRemovalXml('C:\\x\\butler-sos.exe')]) {
            const comments = [...text.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]);
            expect(comments.length).toBeGreaterThan(0);
            for (const comment of comments) {
                expect(comment).not.toContain('--');
                expect(comment.endsWith('-')).toBe(false);
            }
        }
    });

    test('runs as LocalSystem, as it sets no account', () => {
        expect(xml).not.toContain('<serviceaccount>');
    });

    test('escapes what XML would otherwise read as markup', () => {
        const awkward = buildServiceXml({
            executable: String.raw`C:\R&D\<x>\butler-sos.exe`,
            args: [],
            workingDirectory: 'C:\\R&D',
        });

        expect(awkward).toContain(
            String.raw`<executable>C:\R&amp;D\&lt;x&gt;\butler-sos.exe</executable>`
        );
        expect(escapeXml(`a'b"c`)).toBe('a&apos;b&quot;c');
    });
});

describe('buildRemovalXml', () => {
    test('has the service id WinSW needs to remove the service', () => {
        const xml = buildRemovalXml(String.raw`C:\ButlerSOS\butler-sos.exe`);

        expect(xml).toContain('<id>butler-sos</id>');
        expect(xml).toContain(String.raw`<executable>C:\ButlerSOS\butler-sos.exe</executable>`);
    });
});

describe('valuesWinswWouldChange', () => {
    test('finds values with a %, which WinSW would read as an environment variable', () => {
        expect(
            valuesWinswWouldChange([
                { label: 'The config folder', value: String.raw`C:\100%\config` },
                { label: 'An argument', value: '--loglevel' },
            ])
        ).toEqual([
            String.raw`The config folder contains "%", which the service wrapper would read as an environment variable: C:\100%\config`,
        ]);
    });
});
