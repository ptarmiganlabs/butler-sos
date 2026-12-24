import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { load } from 'js-yaml';

/**
 * Guards how a release's files get from the jobs that build them to the release: no job both runs npm
 * code and can change a release, and what is attached is what was built or signed.
 *
 * The wiring is read from the workflow. The steps' own shell is taken out of it and run in a
 * temporary directory. macOS has its own tests, in macos-signing.test.js, and where the others do the
 * same thing these compare with macOS rather than spell it out again.
 *
 * A signing rehearsal does not run the publishing jobs. Without these tests, a release would be the
 * first run to show a mistake in them.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readWorkflow = (name) =>
    load(readFileSync(join(REPO_ROOT, '.github', 'workflows', name), 'utf8'));

const { jobs } = readWorkflow('ci.yaml');
const stepOf = (id, stepName) => jobs[id].steps.find(({ name }) => name === stepName);
const stepsOf = (id) => jobs[id].steps.map(({ name, uses }) => [name, uses?.split('@')[0]]);
const usesOf = (id, action) =>
    (jobs[id].steps ?? [])
        .filter(({ uses }) => uses?.startsWith(`${action}@`))
        .map((step) => step.with);

const sha256 = (content) => createHash('sha256').update(content).digest('hex');
const describePosix = process.platform === 'win32' ? describe.skip : describe;

test('an insiders build gives its scripts no token', () => {
    const { steps } = readWorkflow('insiders-build.yaml').jobs['insiders-build'];
    const builds = steps.filter(({ run }) => run?.includes('./scripts/insider-build-'));

    expect(builds.map(({ env }) => env)).toEqual([
        { DIST_FILE_NAME: 'butler-sos' },
        { DIST_FILE_NAME: 'butler-sos' },
    ]);
});

// npm packages run in these jobs, so what the job can do is what any of them can do.
const checkingOut = Object.keys(jobs).filter((id) => usesOf(id, 'actions/checkout').length > 0);

test.each(checkingOut)('%s runs repository code: it can only read, and has no secret', (id) => {
    expect(jobs[id].permissions).toEqual({ contents: 'read' });
    expect(JSON.stringify(jobs[id])).not.toMatch(/\bsecrets\b|github\.token/);
});

const VERSION = '${{ needs.release-please.outputs.release_version }}';
const zipNamed = (end) => ({
    install: 'npm ci --ignore-scripts',
    env: { ZIP_NAME: `butler-sos-${VERSION}-${end}.zip` },
    file: './${{ env.ZIP_NAME }}',
});

// What a release holds besides the macOS zip, by the name its jobs have for it, and the job that its
// publishing waits for.
const ASSETS = [
    { asset: 'linux-x64', before: 'build-linux-x64', ...zipNamed('linux-x64') },
    { asset: 'win64', before: 'sign-win64', ...zipNamed('win') },
    {
        asset: 'sbom',
        before: 'build-sbom',
        install: 'npm ci --omit=dev --ignore-scripts',
        env: undefined,
        file: './manifest.spdx.json',
    },
];

describe.each(ASSETS)('$asset', ({ asset, before, install, env, file }) => {
    const build = `build-${asset}`;
    const publish = `publish-${asset}`;

    test('is built when the macOS binary is, from the same commit, with no cache', () => {
        expect(jobs[build].if).toBe(jobs['build-macos-arm64'].if);
        for (const action of ['actions/checkout', 'actions/setup-node']) {
            expect(usesOf(build, action)).toEqual(usesOf('build-macos-arm64', action));
        }
        expect(stepOf(build, 'Install dependencies').run).toBe(install);
    });

    test('is published by a job that runs neither repository code nor a download', () => {
        expect(jobs[publish].permissions.contents).toBe('write');
        for (const { run = '', uses = '' } of jobs[publish].steps) {
            expect(uses).not.toMatch(/^actions\/(checkout|setup-node)@|^\.\//);
            expect(run).not.toMatch(/\b(npm|npx|node|curl)\b|\bscripts\//);
        }
    });

    test('is published only for a release, once the job before it succeeded', () => {
        expect([jobs[publish].needs].flat()).toEqual(
            expect.arrayContaining(['release-please', before])
        );
        expect(jobs[publish].if.replace(/\s+/g, ' ').trim()).toBe(
            "!cancelled() && needs.release-please.outputs.releases_created == 'true'" +
                ` && needs.${before}.result == 'success'`
        );
    });

    test('is attached under its own name, the way the macOS zip is', () => {
        const [macOs] = usesOf('publish-macos-arm64', 'ncipollo/release-action');

        expect(jobs[publish].env).toEqual(env);
        expect(usesOf(publish, 'ncipollo/release-action')).toEqual([{ ...macOs, artifacts: file }]);
    });

    test('has jobs that end in the end, and at an upload that finds nothing', () => {
        expect(jobs[build]['timeout-minutes']).toBeGreaterThan(0);
        expect(jobs[publish]['timeout-minutes']).toBeGreaterThan(0);
        for (const options of usesOf(build, 'actions/upload-artifact')) {
            expect(options['if-no-files-found']).toBe('error');
        }
    });
});

// What gets no signature is built by one job and published by the next. The artifact takes it there,
// and file and given are what the second job then has, on disk and in its environment, for 1.2.3.
const UNSIGNED = [
    {
        asset: 'linux-x64',
        what: 'zip',
        artifact: {
            name: 'butler-sos-${{ env.RELEASE_VERSION }}-linux-x64.zip',
            path: 'butler-sos-${{ env.RELEASE_VERSION }}-linux-x64.zip',
        },
        download: '${{ env.ZIP_NAME }}',
        file: 'butler-sos-1.2.3-linux-x64.zip',
        given: { ZIP_NAME: 'butler-sos-1.2.3-linux-x64.zip' },
    },
    {
        asset: 'sbom',
        what: 'SBOM',
        artifact: {
            name: 'sbom-${{ env.RELEASE_VERSION }}',
            path: 'build/_manifest/spdx_2.2/manifest.spdx.json',
        },
        download: `sbom-${VERSION}`,
        file: 'manifest.spdx.json',
        given: {},
    },
];

describe.each(UNSIGNED)('$asset, unsigned', ({ asset, what, artifact, download }) => {
    const build = `build-${asset}`;
    const publish = `publish-${asset}`;

    test('is built and published in these steps and no others', () => {
        expect(stepsOf(build)).toEqual([
            ['Checkout the commit being built', 'actions/checkout'],
            ['Setup Node.js', 'actions/setup-node'],
            ['Verify the checkout is the version being released', undefined],
            ['Install dependencies', undefined],
            [`Build the ${what}`, undefined],
            [`Upload the ${what}`, 'actions/upload-artifact'],
        ]);
        expect(stepsOf(publish)).toEqual([
            [`Download the ${what}`, 'actions/download-artifact'],
            [`Verify the ${what} is the one the build job made`, undefined],
            ['Attach to the release', 'ncipollo/release-action'],
        ]);
        for (const step of jobs[publish].steps) {
            expect(step).not.toHaveProperty('if');
            expect(step).not.toHaveProperty('continue-on-error');
        }
    });

    test('is compared with the one the build job reported', () => {
        expect(jobs[build].outputs).toEqual({ sha256: '${{ steps.build.outputs.sha256 }}' });
        expect(stepOf(build, `Build the ${what}`).id).toBe('build');
        expect(stepOf(publish, `Verify the ${what} is the one the build job made`).env).toEqual({
            BUILT: `\${{ needs.${build}.outputs.sha256 }}`,
        });
    });

    test('has the version of the release in its name, and in a rehearsal the commit', () => {
        const version = "release_version || format('rehearsal-{0}', github.sha)";

        expect(jobs[build].env).toEqual({
            RELEASE_VERSION: `\${{ needs.release-please.outputs.${version} }}`,
        });
        expect(usesOf(build, 'actions/upload-artifact')).toEqual([
            expect.objectContaining(artifact),
        ]);
        expect(usesOf(publish, 'actions/download-artifact')).toEqual([{ name: download }]);
    });
});

test('the SBOM is made by one version of sbom-tool, known by its hash', () => {
    expect(stepOf('build-sbom', 'Build the SBOM').env).toEqual({
        SBOM_TOOL_VERSION: expect.stringMatching(/^v\d+\.\d+\.\d+$/),
        SBOM_TOOL_SHA256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
});

describe('the Windows zip', () => {
    test('is published in these steps and no others', () => {
        const skippable = jobs['publish-win64'].steps.filter((step) => 'if' in step);

        expect(stepsOf('publish-win64')).toEqual([
            ['Download the files that ship beside the binary', 'actions/download-artifact'],
            ['Download the signed binary', 'actions/download-artifact'],
            ['Zip it', undefined],
            ['Verify the zip holds the binary that was signed', undefined],
            ['Generate build provenance', 'actions/attest-build-provenance'],
            ['Say why there is no build provenance', undefined],
            ['Attach to the release', 'ncipollo/release-action'],
        ]);
        // One or the other of these runs, and nothing else can be left out.
        expect(skippable.map(({ name }) => name)).toEqual([
            'Generate build provenance',
            'Say why there is no build provenance',
        ]);
        for (const step of jobs['publish-win64'].steps) {
            expect(step).not.toHaveProperty('continue-on-error');
        }
    });

    test('is compared with the binary that sign-win64 found correctly signed', () => {
        const { id, run } = stepOf('sign-win64', 'Verify the signature');

        expect(jobs['sign-win64'].outputs).toEqual({
            sha256: '${{ steps.verify.outputs.sha256 }}',
        });
        expect(id).toBe('verify');
        // Every check that can refuse the binary comes before the hash is reported.
        expect(run.indexOf('$env:GITHUB_OUTPUT')).toBeGreaterThan(run.lastIndexOf('throw '));
        expect(usesOf('sign-win64', 'actions/upload-artifact')).toEqual([
            expect.objectContaining({ name: 'win64-signed', path: 'to-sign/butler-sos.exe' }),
        ]);
        expect(
            stepOf('publish-win64', 'Verify the zip holds the binary that was signed').env
        ).toEqual({ SIGNED: '${{ needs.sign-win64.outputs.sha256 }}' });
    });
});

describePosix("the steps' own shell", () => {
    let dir;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'butler-sos-release-'));
        mkdirSync(join(dir, 'temp'));
        lay({
            // Only where there is no sha256sum, as on an older Mac: it comes last on the PATH.
            'bin/sha256sum': '#!/bin/bash\nexec shasum -a 256 "$@"\n',
            output: '',
        });
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    /**
     * Writes files, each of them executable, in the directory the steps run in.
     *
     * @param {Record<string, string>} files - What to write, by path.
     */
    function lay(files) {
        for (const [path, content] of Object.entries(files)) {
            mkdirSync(dirname(join(dir, path)), { recursive: true });
            writeFileSync(join(dir, path), content, { mode: 0o755 });
        }
    }

    /**
     * Runs a program in that directory, with the environment a step has.
     *
     * @param {string[]} command - The program and its arguments.
     * @param {object} [env] - Environment variables, besides those the runner sets.
     * @returns {{status: number, output: string}} How it ended, and what it said.
     */
    function run([program, ...args], env = {}) {
        const { status, stdout, stderr } = spawnSync(program, args, {
            cwd: dir,
            encoding: 'utf8',
            env: {
                PATH: [join(dir, 'first'), process.env.PATH, join(dir, 'bin')].join(delimiter),
                HOME: dir,
                GITHUB_OUTPUT: join(dir, 'output'),
                GITHUB_STEP_SUMMARY: join(dir, 'summary'),
                RUNNER_TEMP: join(dir, 'temp'),
                ...env,
            },
        });
        return { status, output: stdout + stderr };
    }

    /**
     * Runs a step's shell the way the runner does.
     *
     * @param {string} id - The job.
     * @param {string} name - The step.
     * @param {object} values - What GitHub would fill in, by environment variable.
     * @returns {{status: number, output: string}} How it ended, and what it said.
     */
    function runStep(id, name, values) {
        const step = stepOf(id, name);
        const env = { ...jobs[id].env, ...step.env, ...values };
        // Each one that the workflow computes needs a value here, under the name it has there.
        expect(Object.values(env).filter((value) => value.includes('${{'))).toEqual([]);

        writeFileSync(join(dir, 'step.sh'), step.run);
        const flags = step.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'];
        return run(['/bin/bash', ...flags, 'step.sh'], env);
    }

    const reported = () => readFileSync(join(dir, 'output'), 'utf8');
    const listed = (zip) => run(['unzip', '-Z1', zip]).output.trim().split('\n').sort();

    describe('building the Linux zip', () => {
        const build = (version) =>
            runStep('build-linux-x64', 'Build the zip', { RELEASE_VERSION: version });

        test.each(['1.2.3', 'rehearsal-d879090'])(
            'reports the zip that the script makes for %s, and uploads that one',
            (version) => {
                const [{ path }] = usesOf('build-linux-x64', 'actions/upload-artifact');
                const zip = path.replace('${{ env.RELEASE_VERSION }}', version);
                cpSync(
                    join(REPO_ROOT, 'scripts', 'release-linux.sh'),
                    join(dir, 'scripts', 'release-linux.sh')
                );
                lay({
                    // Instead of Node.js: names itself as the program to copy, and builds nothing.
                    'first/node': '#!/bin/bash\n[[ "$1" != -p ]] || echo "$0"\n',
                    'THIRD-PARTY-NOTICES.md': 'notices',
                    'src/config/production_template.yaml': 'config',
                    'src/config/log_appender_xml/readme.txt': 'appenders',
                });

                expect(build(version)).toMatchObject({ status: 0 });
                expect(reported()).toBe(`sha256=${sha256(readFileSync(join(dir, zip)))}\n`);
                expect(listed(zip)).toEqual([
                    'THIRD-PARTY-NOTICES.md',
                    'butler-sos',
                    'config/log_appender_xml/',
                    'config/log_appender_xml/readme.txt',
                    'config/production_template.yaml',
                ]);
            }
        );

        test.each([
            ['fails', 'echo zip > "butler-sos-$RELEASE_VERSION-linux-x64.zip"; exit 3'],
            ['leaves no zip', ''],
        ])('stops when the script %s', (_, script) => {
            lay({ 'scripts/release-linux.sh': script });

            expect(build('1.2.3').status).not.toBe(0);
            expect(reported()).toBe('');
        });
    });

    describe('building the SBOM', () => {
        // Stands in for sbom-tool: makes the SBOM where the real one does, below the folder that it is
        // given and that has to be there, and writes in it what it was asked.
        const TOOL = [
            '#!/bin/bash',
            '[[ "$1 $2" == "generate -b" && -d "$3" ]] || exit 1',
            'mkdir -p "$3/_manifest/spdx_2.2"',
            'echo "$*" > "$3/_manifest/spdx_2.2/manifest.spdx.json"',
            '',
        ].join('\n');

        /**
         * Builds the SBOM of a version with a tool that is pinned as v4.5.6.
         *
         * @param {string} served - What the download gives.
         * @param {object} [options] - What else to change.
         * @param {string} [options.version] - The version, or what a rehearsal has in its place.
         * @param {string} [options.pinned] - The tool whose hash is the pinned one.
         * @returns {{status: number, output: string}} How it ended, and what it said.
         */
        function build(served, { version = '1.2.3', pinned = TOOL } = {}) {
            lay({
                served,
                // Instead of the network. The address comes last, and the file to write after -o.
                'first/curl': [
                    '#!/bin/bash',
                    'echo "${!#}" > address',
                    'while [[ "$1" != -o ]]; do shift; done',
                    '[[ -s served ]] && cp served "$2" && chmod -x "$2"',
                    '',
                ].join('\n'),
            });
            return runStep('build-sbom', 'Build the SBOM', {
                RELEASE_VERSION: version,
                SBOM_TOOL_VERSION: 'v4.5.6',
                SBOM_TOOL_SHA256: sha256(pinned),
            });
        }

        test.each(['1.2.3', 'rehearsal-d879090'])(
            'reports the SBOM that the pinned tool makes for %s, and uploads that one',
            (version) => {
                const [{ path }] = usesOf('build-sbom', 'actions/upload-artifact');

                expect(build(TOOL, { version })).toMatchObject({ status: 0 });
                expect(readFileSync(join(dir, 'address'), 'utf8')).toBe(
                    'https://github.com/microsoft/sbom-tool/releases/download/v4.5.6/sbom-tool-linux-x64\n'
                );
                const sbom = readFileSync(join(dir, path), 'utf8');
                expect(sbom).toContain(` -bc . -pn butler-sos -pv ${version} -ps Ptarmigan Labs `);
                expect(reported()).toBe(`sha256=${sha256(sbom)}\n`);
            }
        );

        test('does not run a download that is not the pinned tool', () => {
            expect(build(`${TOOL}# changed\n`)).toMatchObject({
                status: 1,
                output: expect.stringContaining('Refusing to run'),
            });
            expect(existsSync(join(dir, 'build'))).toBe(false);
            expect(reported()).toBe('');
        });

        test('stops when there is nothing to download', () => {
            expect(build('').status).not.toBe(0);
            expect(reported()).toBe('');
        });

        test.each([
            ['fails', `${TOOL}exit 3\n`],
            ['leaves no SBOM', '#!/bin/bash\n'],
        ])('stops when the tool %s', (_, tool) => {
            expect(build(tool, { pinned: tool }).status).not.toBe(0);
            expect(reported()).toBe('');
        });
    });

    describe.each(UNSIGNED)('the jobs of $asset', ({ asset, what, file, given }) => {
        const verify = (built) =>
            runStep(`publish-${asset}`, `Verify the ${what} is the one the build job made`, {
                ...given,
                BUILT: built,
            });

        test.each([
            ['build the version being released', '1.2.3', 0],
            ['refuse to build another', '1.2.4', 1],
        ])('%s', (_, version, status) => {
            lay({ 'package.json': JSON.stringify({ version }) });

            expect(
                runStep(`build-${asset}`, 'Verify the checkout is the version being released', {
                    RELEASE_VERSION: '1.2.3',
                })
            ).toMatchObject({ status });
        });

        test('publish what was built', () => {
            lay({ [file]: what });

            expect(verify(sha256(what))).toMatchObject({ status: 0 });
        });

        test.each([
            ['anything else', sha256('another')],
            ['anything when the build job reported nothing', ''],
        ])('refuse to publish %s', (_, built) => {
            lay({ [file]: what });

            expect(verify(built)).toMatchObject({
                status: 1,
                output: expect.stringContaining('Refusing to publish'),
            });
        });

        test('stop when there is nothing to publish', () => {
            expect(verify('').status).not.toBe(0);
            expect(verify(sha256('')).status).not.toBe(0);
        });
    });

    describe('publishing the Windows zip', () => {
        const ZIP_NAME = 'butler-sos-1.2.3-win.zip';
        const SIGNED = 'the signed binary';
        const EXTRAS = { 'THIRD-PARTY-NOTICES.md': 'notices', 'config/template.yaml': 'config' };

        /**
         * Downloads what the job downloads, in the order it does, and zips it.
         *
         * @param {Record<string, Record<string, string>>} artifacts - The files in each artifact.
         * @returns {{status: number, output: string}} How the zipping ended, and what it said.
         */
        function zipIt(artifacts) {
            for (const { name, path } of usesOf('publish-win64', 'actions/download-artifact')) {
                for (const [file, content] of Object.entries(artifacts[name])) {
                    lay({ [join(path, file)]: content });
                }
            }
            return runStep('publish-win64', 'Zip it', { ZIP_NAME });
        }

        const verify = (signed) =>
            runStep('publish-win64', 'Verify the zip holds the binary that was signed', {
                ZIP_NAME,
                SIGNED: signed,
            });

        test.each([
            ['', EXTRAS],
            [
                ', even when they include one of the same name',
                { ...EXTRAS, 'butler-sos.exe': 'not signed' },
            ],
        ])('puts the signed binary beside the other files%s', (_, extras) => {
            const artifacts = {
                'win64-extras': extras,
                'win64-signed': { 'butler-sos.exe': SIGNED },
            };

            expect(zipIt(artifacts)).toMatchObject({ status: 0 });
            expect(verify(sha256(SIGNED))).toMatchObject({ status: 0 });
            expect(run(['unzip', '-p', ZIP_NAME, 'butler-sos.exe']).output).toBe(SIGNED);
            expect(listed(ZIP_NAME)).toEqual([
                'THIRD-PARTY-NOTICES.md',
                'butler-sos.exe',
                'config/',
                'config/template.yaml',
            ]);
        });

        test.each([
            ['another binary than the one signed', sha256('another')],
            ['any binary when the signing job reported nothing', ''],
        ])('refuses %s', (_, signed) => {
            zipIt({ 'win64-extras': EXTRAS, 'win64-signed': { 'butler-sos.exe': SIGNED } });

            expect(verify(signed)).toMatchObject({
                status: 1,
                output: expect.stringContaining('Refusing to publish'),
            });
        });

        test('stops when there is no binary', () => {
            expect(zipIt({ 'win64-extras': EXTRAS, 'win64-signed': {} }).status).not.toBe(0);

            zipIt({ 'win64-extras': EXTRAS, 'win64-signed': { 'butler-sos.exe': SIGNED } });
            run(['zip', '-q', '-d', ZIP_NAME, 'butler-sos.exe']);
            expect(verify(sha256(SIGNED)).status).not.toBe(0);
            expect(verify(sha256('')).status).not.toBe(0);
        });

        // GitHub's Linux runner has PowerShell. A computer without it leaves this one out.
        const hasPowerShell = process.env.PATH.split(delimiter).some((folder) =>
            existsSync(join(folder, 'pwsh'))
        );
        (hasPowerShell ? test : test.skip)('takes the hash as PowerShell writes it', () => {
            const { run: script } = stepOf('sign-win64', 'Verify the signature');
            lay({
                'to-sign/butler-sos.exe': SIGNED,
                // What comes after the checks of the signature, which only Windows can make.
                'report.ps1': script.slice(script.indexOf('$hash = ')),
            });

            expect(
                run(['pwsh', '-NoProfile', '-File', 'report.ps1'], {
                    POWERSHELL_TELEMETRY_OPTOUT: '1',
                })
            ).toEqual({ status: 0, output: '' });
            expect(reported()).toBe(`sha256=${sha256(SIGNED)}\n`);
        });
    });
});
