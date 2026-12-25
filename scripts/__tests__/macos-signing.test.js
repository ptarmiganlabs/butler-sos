import { afterEach, beforeEach, describe, test, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    chmodSync,
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { load } from 'js-yaml';

/**
 * Guards how the macOS binary is signed: no job both runs repository code and holds a signing
 * credential, and nothing that is not signed and notarized gets published.
 *
 * - The wiring is read from every workflow: which jobs and steps see the Apple secrets, and what
 *   else those jobs do.
 * - The steps' own shell is taken out of the workflow files and run, with stand-ins for Apple's
 *   tools first on the PATH. No keychain is touched and nothing is sent to Apple, on a Mac either.
 *
 * What this cannot show is that Apple accepts the result. A signing rehearsal does:
 * gh workflow run ci.yaml --ref master -f rehearse_signing=true
 *
 * POSIX only: the steps are bash, and they run on macOS and Linux runners.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = join(REPO_ROOT, '.github', 'workflows');
const describePosix = process.platform === 'win32' ? describe.skip : describe;

const read = (relative) => readFileSync(join(REPO_ROOT, relative), 'utf8');
const sha256 = (content) => createHash('sha256').update(content).digest('hex');

/**
 * Every workflow somebody wrote by hand, parsed. The .lock.yml files are generated.
 *
 * @returns {Map<string, object>} The workflows, by file name.
 */
function readWorkflows() {
    const names = readdirSync(WORKFLOWS).filter((name) => /(?<!\.lock)\.ya?ml$/.test(name));
    return new Map(names.map((name) => [name, load(readFileSync(join(WORKFLOWS, name), 'utf8'))]));
}

const workflows = readWorkflows();
const jobs = [...workflows].flatMap(([file, workflow]) =>
    Object.entries(workflow.jobs).map(([id, job]) => ({ file, id, job, name: `${file} ${id}` }))
);
const job = (name) => jobs.find((candidate) => candidate.name === name).job;
const stepOf = (jobName, stepName) => job(jobName).steps.find(({ name }) => name === stepName);

// A job names its environment outright, or in an object.
const environmentOf = ({ environment }) => (environment?.name ?? environment)?.toLowerCase();

/**
 * Whether part of a workflow can read an Apple secret: by its name, by an index, with all the
 * others at once, or because it inherits them.
 *
 * @param {object} [part] - A workflow's env, a job or a step.
 * @returns {boolean} True when it can.
 */
function readsAppleSecrets(part) {
    const expressions = JSON.stringify(part ?? null).match(/\$\{\{.*?\}\}/g) ?? [];
    return (
        part?.secrets === 'inherit' ||
        expressions.some((text) => /\bsecrets\b(?!\.(?!PROD_MACOS_)\w)/i.test(text))
    );
}

const BUILD = 'ci.yaml build-macos-arm64';
const CALL = 'ci.yaml sign-macos-arm64';
const INSIDERS = 'insiders-build.yaml insiders-build-macos';
const SIGN = 'sign-macos.yaml sign';
const PACKAGE = 'sign-macos.yaml package';
const PUBLISH = 'ci.yaml publish-macos-arm64';

test('no job reads another one that it does not wait for', () => {
    for (const { name, job: reader } of jobs) {
        const waitsFor = [reader.needs ?? []].flat();
        const reads = [...JSON.stringify(reader).matchAll(/\bneeds\.([\w-]+)/g)];
        // GitHub says nothing about a job that is missing from needs. It reads as empty.
        const missing = reads.map(([, id]) => id).filter((id) => !waitsFor.includes(id));
        expect([name, missing]).toEqual([name, []]);
    }
});

describe('the jobs that hold a signing credential', () => {
    const holders = jobs.filter(({ job: candidate }) => environmentOf(candidate) !== undefined);

    test('are these four', () => {
        expect(
            holders.map(({ name, job: holder }) => [name, environmentOf(holder)]).sort()
        ).toEqual(
            [
                'ci.yaml sign-win64',
                'session-monitor-release.yaml sign-macos',
                'session-monitor-release.yaml sign-windows',
                SIGN,
            ].map((name) => [name, 'release-signing'])
        );
    });

    test.each(holders)('$name runs no repository code', ({ name, job: { steps } }) => {
        const checkouts = steps.filter(({ uses }) => uses?.startsWith('actions/checkout@'));
        // The session monitor's takes one file, its entitlements, and nothing that runs.
        expect(checkouts.map((step) => step.with['sparse-checkout'])).toEqual(
            name === 'session-monitor-release.yaml sign-macos'
                ? ['tools/session-monitor/release-config']
                : []
        );

        for (const { run = '', uses = '' } of steps) {
            expect(uses).not.toMatch(/setup-node|^\.\//);
            expect(run.replace(/^\s*#.*$/gm, '')).not.toMatch(/\b(npm|npx|node)\b|\bscripts\//);
        }
    });

    test.each(holders)('$name uses no cache, and gives up in the end', ({ job: holder }) => {
        expect(holder['cache-mode']).toBe('none');
        expect(holder['timeout-minutes']).toBeGreaterThan(0);
    });

    test('are, with the one that calls one of them, the only ones that read an Apple secret', () => {
        const readers = jobs.filter(({ job: candidate }) => readsAppleSecrets(candidate));

        expect(readers.map(({ name }) => name).sort()).toEqual([
            CALL,
            'session-monitor-release.yaml sign-macos',
            SIGN,
        ]);
        for (const [file, workflow] of workflows) {
            expect([file, readsAppleSecrets(workflow.env)]).toEqual([file, false]);
        }
    });
});

describe('sign-macos.yaml', () => {
    const declared = workflows.get('sign-macos.yaml').on.workflow_call;

    test('runs only when it is called, with everything it has to be told', () => {
        const { on } = workflows.get('sign-macos.yaml');
        const inputs = Object.entries(declared.inputs);

        expect(Object.keys(on)).toEqual(['workflow_call']);
        expect(inputs.map(([name, { required, type }]) => [name, required, type])).toEqual([
            ['sha256', true, 'string'],
            ['zip', true, 'string'],
            ['retention-days', true, 'number'],
        ]);
        expect(Object.keys(job(CALL).with).sort()).toEqual(Object.keys(declared.inputs).sort());
    });

    test('is handed five secrets by name, and no others', () => {
        const names = Object.keys(declared.secrets);
        const passed = Object.fromEntries(names.map((name) => [name, `\${{ secrets.${name} }}`]));
        const calls = jobs.filter(({ job: { secrets } }) => secrets !== undefined);

        expect(names).toHaveLength(5);
        expect(Object.values(declared.secrets)).toEqual(names.map(() => ({ required: true })));
        expect(calls.map(({ name, job: { uses, secrets } }) => [name, uses, secrets])).toEqual([
            [CALL, './.github/workflows/sign-macos.yaml', passed],
        ]);
    });

    test('gives each secret to the one step that needs it', () => {
        const { env, steps } = job(SIGN);
        const seen = steps.filter(readsAppleSecrets).map((step) => [step.name, step.env]);

        expect(readsAppleSecrets(env)).toBe(false);
        expect(seen).toEqual([
            [
                'Sign with the Developer ID',
                {
                    MACOS_CERTIFICATE: '${{ secrets.PROD_MACOS_CERTIFICATE_BASE64_CODESIGN }}',
                    MACOS_CERTIFICATE_PWD: '${{ secrets.PROD_MACOS_CERTIFICATE_CODESIGN_PWD }}',
                },
            ],
            [
                'Notarize',
                {
                    NOTARY_APPLE_ID: '${{ secrets.PROD_MACOS_NOTARIZATION_APPLE_ID }}',
                    NOTARY_TEAM_ID: '${{ secrets.PROD_MACOS_NOTARIZATION_TEAM_ID }}',
                    NOTARY_PWD: '${{ secrets.PROD_MACOS_NOTARIZATION_PWD }}',
                },
            ],
        ]);
    });

    test('has no permission in the repository', () => {
        const { permissions } = workflows.get('sign-macos.yaml');
        const named = [CALL, SIGN, PACKAGE].map((name) => job(name).permissions);

        expect([permissions, ...named]).toEqual([{}, {}, {}, {}]);
    });

    test('gives Apple the time that it asks Apple to take', () => {
        const [, minutes] = stepOf(SIGN, 'Notarize').run.match(/ --timeout (\d+)m /);

        expect(job(SIGN)['timeout-minutes']).toBeGreaterThan(Number(minutes));
    });
});

describe('from the build to the release', () => {
    /**
     * The artifacts a job uploads or downloads.
     *
     * @param {string} name - The job, as "<file> <id>".
     * @param {'upload' | 'download'} direction - Which of the two.
     * @returns {Array<[string, string]>} Each one's name, and the path it is taken from or put in.
     */
    const artifacts = (name, direction) =>
        job(name)
            .steps.filter(({ uses }) => uses?.startsWith(`actions/${direction}-artifact@`))
            .map((step) => [step.with.name, step.with.path]);
    const condition = (name) => job(name).if.replace(/\s+/g, ' ').trim();

    test.each([
        [
            SIGN,
            'macos-15',
            [
                ['Download the unsigned binary', 'actions/download-artifact'],
                ['Verify the binary is the one the build job made', undefined],
                ['Sign with the Developer ID', undefined],
                ['Verify the signature', undefined],
                ['Notarize', undefined],
                ['Upload the signed binary', 'actions/upload-artifact'],
            ],
        ],
        [
            PACKAGE,
            'macos-15',
            [
                ['Download the files that ship beside the binary', 'actions/download-artifact'],
                ['Download the signed binary', 'actions/download-artifact'],
                ['Zip them', undefined],
                ['Upload the zip', 'actions/upload-artifact'],
                ['Run the signed binary, out of the zip', undefined],
            ],
        ],
        [
            PUBLISH,
            'ubuntu-latest',
            [
                ['Download the zip', 'actions/download-artifact'],
                ['Verify the zip holds the binary that was signed', undefined],
                ['Attach to the release', 'ncipollo/release-action'],
            ],
        ],
    ])('%s runs on a hosted %s, in these steps and no others', (name, runner, steps) => {
        expect(job(name)['runs-on']).toBe(runner);
        expect(job(name).steps.map((step) => [step.name, step.uses?.split('@')[0]])).toEqual(steps);
    });

    test('the build starts from the commit and its lockfile', () => {
        const options = (action) =>
            job(BUILD).steps.find(({ uses }) => uses?.startsWith(`actions/${action}@`)).with;

        expect(job(BUILD)['runs-on']).toBe('macos-15');
        expect(job(BUILD).permissions).toEqual({ contents: 'read' });
        expect(options('checkout')).toEqual({
            // The commit that was released, which need not be the one that started the run. A
            // rehearsal has no release, and builds the commit it was started on.
            ref: "${{ needs.release-please.outputs.releases_created == 'true' && needs.release-please.outputs.release_sha || github.sha }}",
            'persist-credentials': false,
        });
        // No cache: what it builds gets signed.
        expect(options('setup-node')).toEqual({ 'node-version': 24, 'check-latest': true });
        expect(stepOf(BUILD, 'Install dependencies').run.trim()).toBe('npm ci --ignore-scripts');
    });

    test('a release checks that it builds the version being released', () => {
        const check = stepOf(BUILD, 'Verify the checkout is the version being released');

        expect([check.if, check.env]).toEqual([
            "needs.release-please.outputs.releases_created == 'true'",
            { RELEASE_VERSION: '${{ needs.release-please.outputs.release_version }}' },
        ]);
    });

    test('every job ends in the end, and at an upload that finds nothing', () => {
        for (const name of [BUILD, SIGN, PACKAGE, PUBLISH, INSIDERS]) {
            const { steps, 'timeout-minutes': minutes } = job(name);
            const uploads = steps.filter(({ uses }) =>
                uses?.startsWith('actions/upload-artifact@')
            );
            const otherwise = uploads.map((step) => step.with['if-no-files-found']);

            expect([name, minutes]).toEqual([name, expect.any(Number)]);
            expect([name, otherwise]).toEqual([name, uploads.map(() => 'error')]);
        }
    });

    test('every artifact is fetched by the name it was left under', () => {
        expect(artifacts(BUILD, 'upload')).toEqual([
            ['macos-arm64-unsigned', 'butler-sos'],
            ['macos-arm64-extras', 'macos-arm64-extras/'],
        ]);
        expect(artifacts(SIGN, 'download')).toEqual([['macos-arm64-unsigned', 'to-sign']]);
        expect(artifacts(SIGN, 'upload')).toEqual([
            ['macos-arm64-signed', 'to-sign/${{ env.BINARY }}'],
        ]);
        expect(artifacts(PACKAGE, 'download')).toEqual([
            ['macos-arm64-extras', 'package'],
            ['macos-arm64-signed', 'package'],
        ]);
        expect(artifacts(PACKAGE, 'upload')).toEqual([['${{ inputs.zip }}', '${{ inputs.zip }}']]);
        expect(artifacts(PUBLISH, 'download')).toEqual([['${{ env.ZIP_NAME }}', undefined]]);
    });

    test('the binary is signed only if it is the one the build job reported', () => {
        expect(job(BUILD).outputs).toEqual({ sha256: '${{ steps.build.outputs.sha256 }}' });
        expect(job(BUILD).steps.find(({ id }) => id === 'build').run).toContain(
            'sha256=$(shasum -a 256 butler-sos | cut -d \' \' -f 1)\necho "sha256=$sha256" >> "$GITHUB_OUTPUT"\n'
        );
        expect(job(CALL).with.sha256).toBe('${{ needs.build-macos-arm64.outputs.sha256 }}');
        expect(stepOf(SIGN, 'Verify the binary is the one the build job made').env).toEqual({
            BUILT: '${{ inputs.sha256 }}',
        });
    });

    test('the binary is published only if it is the one the signing job reported', () => {
        expect(job(SIGN).outputs).toEqual({ sha256: '${{ steps.notarize.outputs.sha256 }}' });
        expect(stepOf(SIGN, 'Notarize').id).toBe('notarize');
        expect(stepOf(PACKAGE, 'Run the signed binary, out of the zip').env).toEqual({
            SIGNED: '${{ needs.sign.outputs.sha256 }}',
        });
        expect(workflows.get('sign-macos.yaml').on.workflow_call.outputs.sha256.value).toBe(
            '${{ jobs.sign.outputs.sha256 }}'
        );
        expect(stepOf(PUBLISH, 'Verify the zip holds the binary that was signed').env).toEqual({
            SIGNED: '${{ needs.sign-macos-arm64.outputs.sha256 }}',
        });
    });

    test('no job goes on unless the one before it succeeded, and a rehearsal publishes nothing', () => {
        expect(condition(BUILD)).toBe(
            "!cancelled() && (needs.release-please.outputs.releases_created == 'true'" +
                " || (github.event_name == 'workflow_dispatch' && inputs.rehearse_signing))"
        );
        expect(condition(CALL)).toBe(
            "${{ !cancelled() && needs.build-macos-arm64.result == 'success' }}"
        );
        // It has no job before it in its own workflow, and its callers have checked theirs.
        expect(condition(SIGN)).toBe('${{ !cancelled() }}');
        expect(condition(PACKAGE)).toBe("${{ !cancelled() && needs.sign.result == 'success' }}");
        expect(condition(PUBLISH)).toBe(
            "!cancelled() && needs.release-please.outputs.releases_created == 'true'" +
                " && needs.sign-macos-arm64.result == 'success'"
        );
    });

    test('no step is skipped, or fails without stopping its job', () => {
        for (const name of [SIGN, PACKAGE, PUBLISH]) {
            const { steps, ...rest } = job(name);
            expect(rest).not.toHaveProperty('continue-on-error');
            for (const step of steps) {
                expect(step).not.toHaveProperty('continue-on-error');
                expect(step).not.toHaveProperty('if');
            }
        }
    });

    test('a release gets the zip of its version, and nothing else in it changes', () => {
        const zip =
            'butler-sos-${{ needs.release-please.outputs.release_version }}-macos-arm64.zip';

        expect(job(CALL).with.zip).toBe(
            zip.replace(' }}', " || format('rehearsal-{0}', github.sha) }}")
        );
        expect(job(PACKAGE).env).toEqual({ ZIP_NAME: '${{ inputs.zip }}' });
        expect(job(PUBLISH).env).toEqual({ ZIP_NAME: zip });
        expect(job(PUBLISH).permissions).toEqual({ contents: 'write' });
        // The other platforms' zips and the text of the release stay as they are, and so does a
        // release that is already published when this runs again.
        expect(stepOf(PUBLISH, 'Attach to the release').with).toEqual({
            allowUpdates: true,
            omitBodyDuringUpdate: true,
            omitNameDuringUpdate: true,
            draft: true,
            omitDraftDuringUpdate: true,
            artifactContentType: 'raw',
            tag: '${{ needs.release-please.outputs.release_tag_name }}',
            artifacts: './${{ env.ZIP_NAME }}',
            token: '${{ github.token }}',
        });
    });
});

describe('an insiders build', () => {
    test('is made for the same commits as on the other platforms, from their lockfile', () => {
        const [checkout, node, install] = job(INSIDERS).steps;

        expect(job(INSIDERS).if).toBe(job('insiders-build.yaml insiders-build').if);
        // An Intel Mac would build an x64 binary under an arm64 name.
        expect(job(INSIDERS)['runs-on']).toBe('macos-15');
        expect(checkout.with).toEqual({ 'persist-credentials': false });
        expect(node.with).toEqual({ 'node-version': 24, 'check-latest': true, cache: 'npm' });
        expect(install.run.trim()).toBe('npm ci --ignore-scripts');
    });

    test('has nothing to sign it with', () => {
        expect(job(INSIDERS).permissions).toEqual({});
        expect(JSON.stringify(job(INSIDERS))).not.toMatch(/\bsecrets\b|github\.token/);
    });
});

test('the scripts that build the binary know nothing about signing it', () => {
    for (const name of ['release-macos.sh', 'insider-build-mac.sh']) {
        expect(read(`scripts/${name}`)).not.toMatch(
            /\bsecurity [a-z]+-|notarytool|MACOS_CERTIFICATE|NOTARIZATION|--timestamp/
        );
    }
});

describePosix("the steps' own shell", () => {
    // Says so when it runs, which nothing in the signing job may make it do.
    const UNSIGNED = '#!/bin/bash\necho "the binary ran" >> "$CALLS"\n';
    const CERTIFICATE_PASSWORD = 'certificate-password';
    const APP_PASSWORD = 'app-password';
    let dir;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'butler-sos-signing-'));
        mkdirSync(join(dir, 'bin'));
        mkdirSync(join(dir, 'temp'));
        mkdirSync(join(dir, 'to-sign'));
        writeFileSync(join(dir, 'to-sign', 'butler-sos'), UNSIGNED, { mode: 0o755 });
        for (const name of ['output', 'summary', 'calls']) writeFileSync(join(dir, name), '');
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    /**
     * Puts a command first on the PATH that records how it was called, then does what is asked.
     *
     * @param {string} name - The command it stands in for.
     * @param {string} [body] - What it does, in shell.
     */
    function standIn(name, body = ':') {
        const file = join(dir, 'bin', name);
        writeFileSync(file, `#!/bin/bash\necho "${name} $*" >> "$CALLS"\n${body}\n`);
        chmodSync(file, 0o755);
    }

    /**
     * Runs a step's shell the way the runner does: with pipefail where the step or its workflow
     * names bash as the shell, and without it where neither does.
     *
     * @param {string} jobName - The job, as "<file> <id>".
     * @param {string} stepName - The step's name.
     * @param {object} [options] - What to change.
     * @param {object} [options.env] - Environment variables, besides those the runner sets.
     * @param {(script: string) => string} [options.edit] - Changes the script before it runs.
     * @returns {{status: number, output: string, calls: string[]}} How it ended, and what it ran.
     */
    function runStep(jobName, stepName, { env = {}, edit = (script) => script } = {}) {
        const step = stepOf(jobName, stepName);
        const script = edit(step.run);
        // The stand-ins hide Apple's tools only from a script that calls them by name.
        expect(script).not.toMatch(/\/(security|xcrun|ditto|plutil)\b/);
        writeFileSync(join(dir, 'step.sh'), script);

        const { defaults, env: shared } = workflows.get(jobName.split(' ')[0]);
        const shell = step.shell ?? defaults?.run?.shell;
        const flags = shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'];
        // On a Mac this is bash 3.2, as it is where the steps run.
        const { status, stdout, stderr } = spawnSync('/bin/bash', [...flags, 'step.sh'], {
            cwd: dir,
            encoding: 'utf8',
            env: {
                PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
                HOME: dir,
                TMPDIR: join(dir, 'temp'),
                RUNNER_TEMP: join(dir, 'temp'),
                GITHUB_OUTPUT: join(dir, 'output'),
                GITHUB_STEP_SUMMARY: join(dir, 'summary'),
                CALLS: join(dir, 'calls'),
                ...shared,
                ...env,
            },
        });
        const output = stdout + stderr;
        const calls = readFileSync(join(dir, 'calls'), 'utf8').split('\n').filter(Boolean);
        expect(calls).not.toContain('the binary ran');
        for (const password of [CERTIFICATE_PASSWORD, APP_PASSWORD]) {
            expect(output).not.toContain(password);
        }
        return { status, output, calls };
    }

    describe('building', () => {
        /**
         * Runs the build step around a stand-in for the script it runs.
         *
         * @param {string} body - What the stand-in does, in shell.
         * @returns {{status: number, output: string, calls: string[]}} How it ended.
         */
        function build(body) {
            mkdirSync(join(dir, 'scripts'));
            writeFileSync(join(dir, 'scripts', 'release-macos.sh'), body);
            return runStep(BUILD, job(BUILD).steps.find(({ id }) => id === 'build').name);
        }

        const reported = () => readFileSync(join(dir, 'output'), 'utf8');

        test('reports the hash of the binary that the script built', () => {
            expect(build("printf 'built' > butler-sos").status).toBe(0);
            expect(reported()).toBe(`sha256=${sha256('built')}\n`);
        });

        test.each([
            ['fails', "printf 'built' > butler-sos; exit 3"],
            ['leaves no binary', ''],
        ])('stops when the script %s', (_, body) => {
            expect(build(body).status).not.toBe(0);
            expect(reported()).toBe('');
        });

        test.each([
            ['builds the version being released', '1.2.3', 0],
            ['refuses to build another', '1.2.4', 1],
        ])('a release %s', (_, version, expected) => {
            writeFileSync(join(dir, 'package.json'), JSON.stringify({ version }));

            expect(
                runStep(BUILD, 'Verify the checkout is the version being released', {
                    env: { RELEASE_VERSION: '1.2.3' },
                }).status
            ).toBe(expected);
        });
    });

    describe('an insiders build', () => {
        const SHA = '0123456789abcdef0123456789abcdef01234567';
        const zips = () => readdirSync(dir).filter((name) => name.endsWith('.zip'));

        /**
         * Runs the job's build step: its own script, around a stand-in for the release's.
         *
         * @param {string} release - What the stand-in does, in shell.
         * @returns {{status: number, output: string, calls: string[]}} How it ended.
         */
        function build(release) {
            const script = join('scripts', 'insider-build-mac.sh');

            mkdirSync(join(dir, 'scripts'));
            cpSync(join(REPO_ROOT, script), join(dir, script));
            writeFileSync(join(dir, 'scripts', 'release-macos.sh'), release);
            writeFileSync(join(dir, 'package.json'), '{\n    "version": "1.2.3"\n}\n');
            standIn('git', `[[ "$*" == *--short* ]] && echo ${SHA.slice(0, 7)} || echo ${SHA}`);
            return runStep(INSIDERS, 'Create binaries (macOS)', { env: { GITHUB_SHA: SHA } });
        }

        test('is stamped before it is built, and zipped like a release', () => {
            // The stand-in's binary is the package.json that it was built from.
            const { status, output } = build(
                `install -m 755 package.json butler-sos
                mkdir -p macos-arm64-extras/config
                echo notices > macos-arm64-extras/THIRD-PARTY-NOTICES.md
                echo config > macos-arm64-extras/config/production_template.yaml`
            );
            const { name, path } = job(INSIDERS).steps.at(-1).with;
            const zip = 'butler-sos--macos-arm64--${{ github.sha }}.zip';

            expect([status, output]).toEqual([0, expect.any(String)]);
            expect([name, path]).toEqual([zip, zip]);
            expect(zips()).toEqual([zip.replace('${{ github.sha }}', SHA)]);

            const unzip = (...options) =>
                spawnSync('unzip', [...options, join(dir, zips()[0])], { encoding: 'utf8' }).stdout;

            expect(unzip('-Z1').trim().split('\n').sort()).toEqual([
                'THIRD-PARTY-NOTICES.md',
                'butler-sos',
                'config/',
                'config/production_template.yaml',
            ]);
            expect(unzip('-Z')).toMatch(/^-rwxr-xr-x .* butler-sos$/m);
            unzip('-q', '-d', join(dir, 'unzipped'));
            expect(JSON.parse(readFileSync(join(dir, 'unzipped', 'butler-sos'), 'utf8'))).toEqual({
                version: expect.stringMatching(/^1\.2\.3_\d{4}-[A-Z][a-z]{2}-\d{2}_0123456$/),
            });
        });

        test('stops when the build fails, and leaves no zip', () => {
            expect(build('touch butler-sos; mkdir macos-arm64-extras; exit 3').status).toBe(3);
            expect(zips()).toEqual([]);
        });
    });

    describe('the check before signing', () => {
        const check = (built) =>
            runStep(SIGN, 'Verify the binary is the one the build job made', {
                env: { BUILT: built },
            });

        test('passes the binary the build job reported', () => {
            expect(check(sha256(UNSIGNED))).toMatchObject({ status: 0 });
        });

        test.each([
            ['any other', sha256('another')],
            ['every binary when the build job reported nothing', ''],
        ])('refuses %s', (_, built) => {
            expect(check(built)).toMatchObject({
                status: 1,
                output: expect.stringContaining('Refusing to sign'),
            });
        });
    });

    describe('signing', () => {
        const IDENTITY = 'A'.repeat(40);
        const CERTIFICATE = 'the certificate';
        const APPLE_CA = 'what the stand-in for curl downloads';

        beforeEach(() => {
            // Keeps what the step hands over: the .p12, and the entitlements codesign gets.
            standIn(
                'security',
                `case "$1" in
                    import) [[ "$2" != *.p12 ]] || cp "$2" "$KEPT/certificate.p12" ;;
                    list-keychains)
                        [[ "$*" == *-s* ]] || { echo '    "/a/login.keychain-db"'; exit "$SEARCH_LIST_STATUS"; } ;;
                    find-identity) [[ "$*" == *' -v '* ]] && printf '%s' "$IDENTITIES" || echo 'one that has expired' ;;
                esac`
            );
            standIn(
                'codesign',
                `while [[ $# -gt 0 ]]; do
                    if [[ "$1" == --entitlements ]]; then
                        cp "$2" "$KEPT/entitlements.plist"
                        [[ ! -e "$(dirname "$2")/certificate.p12" ]] || echo 'the .p12 is still there' >> "$CALLS"
                    fi
                    shift
                done
                [[ $(grep -c '^codesign ' "$CALLS") -gt "$CODESIGN_FAILURES" ]]`
            );
            standIn(
                'curl',
                `while [[ $# -gt 0 ]]; do
                    [[ "$1" != -o ]] || printf '%s' '${APPLE_CA}' > "$2"
                    shift
                done`
            );
            standIn('sleep');
        });

        /**
         * Runs the signing step, with the hashes it expects Apple's certificates to have replaced
         * by that of what the stand-in downloads, unless told not to.
         *
         * @param {object} [options] - What to change.
         * @param {string} [options.identities] - What the keychain says it holds.
         * @param {number} [options.codesignFailures] - How many times codesign fails first.
         * @param {boolean} [options.realPins] - Leave the hashes as they are.
         * @param {number} [options.searchListStatus] - What reading the search list exits with.
         * @returns {{status: number, output: string, calls: string[]}} How it ended.
         */
        function sign({
            identities = `  1) ${IDENTITY} "Developer ID Application: Somebody (8DSHWRDQ8C)"\n     1 valid identities found\n`,
            codesignFailures = 0,
            realPins = false,
            searchListStatus = 0,
        } = {}) {
            return runStep(SIGN, 'Sign with the Developer ID', {
                env: {
                    KEPT: dir,
                    IDENTITIES: identities,
                    CODESIGN_FAILURES: String(codesignFailures),
                    SEARCH_LIST_STATUS: String(searchListStatus),
                    MACOS_CERTIFICATE: Buffer.from(CERTIFICATE).toString('base64'),
                    MACOS_CERTIFICATE_PWD: CERTIFICATE_PASSWORD,
                },
                edit: (script) =>
                    realPins
                        ? script
                        : script.replace(/^[0-9a-f]{64}(?= https:)/gm, sha256(APPLE_CA)),
            });
        }

        const codesigned = (calls) => calls.filter((call) => call.startsWith('codesign '));
        const ended = (calls) => calls.at(-1);

        test('makes a keychain of its own, signs with what is in it, and deletes it', () => {
            const { status, calls } = sign();
            const keychain = '<work>/signing.keychain-db';
            const download =
                'curl -fsSL --proto =https --retry 3 -o <work>/apple-ca.cer https://www.apple.com';

            expect(status).toBe(0);
            expect(
                calls.map((call) =>
                    call
                        .replace(/\S+\/signing\.\w{6}(?=\/)/g, '<work>')
                        .replace(/\b[0-9a-f]{48}\b/g, '<its password>')
                )
            ).toEqual([
                `security create-keychain -p <its password> ${keychain}`,
                `security set-keychain-settings -t 3600 ${keychain}`,
                `security unlock-keychain -p <its password> ${keychain}`,
                `${download}/certificateauthority/DeveloperIDG2CA.cer`,
                `security import <work>/apple-ca.cer -k ${keychain}`,
                `${download}/appleca/AppleIncRootCertificate.cer`,
                `security import <work>/apple-ca.cer -k ${keychain}`,
                // Nothing but codesign may use the key, and nothing may export it.
                `security import <work>/certificate.p12 -k ${keychain} -P ${CERTIFICATE_PASSWORD} -T /usr/bin/codesign -x`,
                `security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k <its password> ${keychain}`,
                // The keychains that were on the search list stay there.
                'security list-keychains -d user',
                `security list-keychains -d user -s ${keychain} /a/login.keychain-db`,
                `security find-identity -v -p codesigning ${keychain}`,
                // The name macOS knows the binary by, and what notarization requires.
                `codesign --force --sign ${IDENTITY} --keychain ${keychain} --identifier butler-sos --options runtime --timestamp --entitlements <work>/entitlements.plist to-sign/butler-sos`,
                `security delete-keychain ${keychain}`,
            ]);
            expect(readFileSync(join(dir, 'certificate.p12'), 'utf8')).toBe(CERTIFICATE);
            expect(readdirSync(join(dir, 'temp'))).toEqual([]);
        });

        test('stops when the search list cannot be read, which only pipefail notices', () => {
            const { status, calls } = sign({ searchListStatus: 1 });

            expect(status).toBe(1);
            expect(codesigned(calls)).toEqual([]);
            expect(ended(calls)).toMatch(/^security delete-keychain /);
        });

        test('gives the binary these entitlements, in a file with no comment in it', () => {
            sign();

            // The whole file, so no comment either: codesign's parser refuses some that plutil takes.
            expect(readFileSync(join(dir, 'entitlements.plist'), 'utf8').split('\n')).toEqual([
                '<?xml version="1.0" encoding="UTF-8"?>',
                '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
                '<plist version="1.0">',
                '<dict>',
                '    <key>com.apple.security.cs.allow-jit</key><true/>',
                '    <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>',
                '    <key>com.apple.security.cs.disable-executable-page-protection</key><true/>',
                '    <key>com.apple.security.cs.allow-dyld-environment-variables</key><true/>',
                '    <key>com.apple.security.cs.disable-library-validation</key><true/>',
                '    <key>com.apple.security.get-task-allow</key><true/>',
                '</dict>',
                '</plist>',
                '',
            ]);
        });

        test('tries again, a little later, when the timestamp server does not answer', () => {
            const { status, calls } = sign({ codesignFailures: 2 });
            const tries = calls
                .filter((call) => /^(codesign|sleep) /.test(call))
                .map((call) => call.replace(/^codesign .*/, 'codesign'));

            expect(status).toBe(0);
            expect(tries).toEqual(['codesign', 'sleep 5', 'codesign', 'sleep 5', 'codesign']);
        });

        test('gives up after three tries, and still deletes the keychain', () => {
            const { status, output, calls } = sign({ codesignFailures: 3 });

            expect(status).toBe(1);
            expect(output).toContain('codesign failed three times');
            expect(codesigned(calls)).toHaveLength(3);
            expect(ended(calls)).toMatch(/^security delete-keychain /);
            expect(readdirSync(join(dir, 'temp'))).toEqual([]);
        });

        test('refuses a certificate with no valid identity', () => {
            const { status, output, calls } = sign({
                identities: '     0 valid identities found\n',
            });

            expect(status).toBe(1);
            expect(output).toContain('no valid code-signing identity');
            expect(output).toContain('one that has expired');
            expect(codesigned(calls)).toEqual([]);
            expect(ended(calls)).toMatch(/^security delete-keychain /);
        });

        test("knows Apple's two certificates by their hashes", () => {
            const { run } = job(SIGN).steps.find(
                ({ name }) => name === 'Sign with the Developer ID'
            );

            expect(
                [...run.matchAll(/^([0-9a-f]{64}) (https:\S+)$/gm)].map(([line]) => line)
            ).toEqual([
                'f16cd3c54c7f83cea4bf1a3e6a0819c8aaa8e4a1528fd144715f350643d2df3a https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer',
                'b0b1730ecbc7ff4505142c49f1295e6eda6bcaed7e2c68c5be91b5a11001f024 https://www.apple.com/appleca/AppleIncRootCertificate.cer',
            ]);
        });

        test("refuses a file that is not Apple's certificate", () => {
            const { status, output, calls } = sign({ realPins: true });

            expect(status).toBe(1);
            expect(output).toContain('FAILED');
            expect(calls.filter((call) => /^security import .*\.cer/.test(call))).toEqual([]);
            expect(codesigned(calls)).toEqual([]);
            expect(ended(calls)).toMatch(/^security delete-keychain /);
        });
    });

    describe('the check after signing', () => {
        const GOOD = [
            'Identifier=butler-sos',
            'CodeDirectory v=20500 size=1 flags=0x10000(runtime) hashes=1+7 location=embedded',
            'Timestamp=7 Dec 2026 at 07:01:20',
        ];

        /**
         * Runs the step that checks the signature.
         *
         * @param {string[]} details - What codesign says about the binary.
         * @param {number} [verdict] - What codesign's own verification exits with.
         * @returns {{status: number, output: string, calls: string[]}} How it ended.
         */
        function verify(details, verdict = 0) {
            standIn('codesign', `[[ "$1" == --display ]] || exit ${verdict}\necho "$DETAILS" >&2`);
            const { env } = job(SIGN).steps.find(({ name }) => name === 'Verify the signature');
            return runStep(SIGN, 'Verify the signature', {
                env: { ...env, DETAILS: details.join('\n') },
            });
        }

        test("accepts a hardened, timestamped signature by this team's Developer ID", () => {
            const { status, calls } = verify(GOOD);

            expect(status).toBe(0);
            expect(calls[0]).toBe(
                'codesign --verify --strict --verbose=2 --test-requirement==' +
                    'identifier "butler-sos" and anchor apple generic' +
                    ' and certificate 1[field.1.2.840.113635.100.6.2.6] exists' +
                    ' and certificate leaf[field.1.2.840.113635.100.6.1.13] exists' +
                    ' and certificate leaf[subject.OU] = "8DSHWRDQ8C" to-sign/butler-sos'
            );
        });

        test('refuses what codesign refuses', () => {
            expect(verify(GOOD, 3).status).not.toBe(0);
        });

        test('refuses a signature without the hardened runtime', () => {
            const details = GOOD.map((line) => line.replace('0x10000(runtime)', '0x0(none)'));

            expect(verify(details)).toMatchObject({
                status: 1,
                output: expect.stringContaining('(runtime)'),
            });
        });

        test('refuses a signature without a timestamp', () => {
            const details = GOOD.map((line) => line.replace('Timestamp=', 'Signed Time='));

            expect(verify(details)).toMatchObject({
                status: 1,
                output: expect.stringContaining('^Timestamp='),
            });
        });
    });

    describe('notarizing', () => {
        /**
         * Runs the notarization step.
         *
         * @param {string} answer - What notarytool prints.
         * @param {number} [exitCode] - What notarytool exits with.
         * @param {number} [logExitCode] - What it exits with when asked for Apple's log.
         * @returns {{status: number, output: string, calls: string[]}} How it ended.
         */
        function notarize(answer, exitCode = 0, logExitCode = 0) {
            standIn('ditto');
            standIn(
                'xcrun',
                `[[ "$2" == submit ]] || { echo "the log Apple wrote"; exit ${logExitCode}; }
                printf '%s' "$ANSWER"; exit ${exitCode}`
            );
            // plutil -extract <key> raw -o - <file>, which exists on a Mac only.
            standIn(
                'plutil',
                `node -e '
                    const value = JSON.parse(require("fs").readFileSync(process.argv[2]))[process.argv[1]];
                    if (value === undefined) process.exit(1);
                    process.stdout.write(value);
                ' "$2" "$6"`
            );
            return runStep(SIGN, 'Notarize', {
                env: {
                    ANSWER: answer,
                    NOTARY_APPLE_ID: 'somebody@example.com',
                    NOTARY_TEAM_ID: 'TEAM',
                    NOTARY_PWD: APP_PASSWORD,
                },
            });
        }

        const written = (name) => readFileSync(join(dir, name), 'utf8');

        test('hands on the hash of the binary Apple accepted', () => {
            const { status, output, calls } = notarize('{"id":"1-2-3","status":"Accepted"}');
            const account = `--apple-id somebody@example.com --team-id TEAM --password ${APP_PASSWORD}`;

            expect(status).toBe(0);
            expect(output).toContain('the log Apple wrote');
            expect(
                calls
                    .filter((call) => /^(ditto|xcrun) /.test(call))
                    .map((call) => call.replace(/\S+(?=\/notarize\.zip)/g, '<temp>'))
            ).toEqual([
                'ditto -c -k --keepParent to-sign/butler-sos <temp>/notarize.zip',
                `xcrun notarytool submit <temp>/notarize.zip ${account} --wait --timeout 30m --output-format json`,
                `xcrun notarytool log 1-2-3 ${account}`,
            ]);
            expect(written('output')).toBe(`sha256=${sha256(UNSIGNED)}\n`);
            expect(written('summary')).toContain(sha256(UNSIGNED));
        });

        test("goes on without Apple's log when it cannot be fetched", () => {
            expect(notarize('{"id":"1-2-3","status":"Accepted"}', 0, 1)).toMatchObject({
                status: 0,
            });
        });

        test('refuses a binary Apple calls invalid, even when notarytool exits 0', () => {
            const { status, output, calls } = notarize('{"id":"1-2-3","status":"Invalid"}');

            expect(status).toBe(1);
            expect(output).toContain('the log Apple wrote');
            expect(output).toContain("Its verdict: 'Invalid'");
            expect(calls.at(-1)).toMatch(/^xcrun notarytool log 1-2-3 /);
            expect(written('output')).toBe('');
        });

        test.each([
            ['no answer', '', 'No verdict from Apple'],
            ['an answer without a verdict', '{"message":"Unauthorized"}', 'No verdict from Apple'],
            ['something else than an answer', 'HTTP status code: 401', 'No verdict from Apple'],
            ['a verdict still to come', '{"id":"1-2-3","status":"In Progress"}', "'In Progress'"],
        ])('refuses %s, and says so', (_, answer, said) => {
            for (const exitCode of [1, 0]) {
                const { status, output } = notarize(answer, exitCode);
                expect([status, output]).toEqual([1, expect.stringContaining(said)]);
                expect(output).toContain(answer);
            }
            expect(written('output')).toBe('');
        });
    });

    describe('packaging and publishing', () => {
        // By the name the jobs give it, because zip takes options from one called ZIP.
        const ZIP_NAME = 'butler-sos-1.2.3-macos-arm64.zip';
        const BINARY = '#!/bin/bash\necho "$1 of the signed binary"\n';

        /** Lays out what the packaging job has downloaded, and zips it. */
        function zipIt() {
            mkdirSync(join(dir, 'package', 'config'), { recursive: true });
            writeFileSync(join(dir, 'package', 'butler-sos'), BINARY);
            writeFileSync(join(dir, 'package', 'THIRD-PARTY-NOTICES.md'), 'notices');
            writeFileSync(join(dir, 'package', 'config', 'production_template.yaml'), 'config');
            expect(runStep(PACKAGE, 'Zip them', { env: { ZIP_NAME } })).toMatchObject({
                status: 0,
            });
        }

        const smoke = (signed) =>
            runStep(PACKAGE, 'Run the signed binary, out of the zip', {
                env: { ZIP_NAME, SIGNED: signed },
            });
        const publish = (signed) =>
            runStep(PUBLISH, 'Verify the zip holds the binary that was signed', {
                env: { ZIP_NAME, SIGNED: signed },
            });

        beforeEach(() => {
            // What the publishing job's Linux has, and an older Mac has not.
            standIn('sha256sum', 'shasum -a 256');
            zipIt();
        });

        test('puts the binary at the top of the zip, with the other files beside it', () => {
            const { stdout } = spawnSync('unzip', ['-Z1', join(dir, ZIP_NAME)], {
                encoding: 'utf8',
            });

            expect(stdout.trim().split('\n').sort()).toEqual([
                'THIRD-PARTY-NOTICES.md',
                'butler-sos',
                'config/',
                'config/production_template.yaml',
            ]);
        });

        test('runs the binary as it ships, executable bit included', () => {
            expect(smoke(sha256(BINARY))).toMatchObject({
                status: 0,
                output: expect.stringContaining('--version of the signed binary'),
            });
        });

        test('publishes the binary that was signed', () => {
            expect(publish(sha256(BINARY))).toMatchObject({ status: 0 });
        });

        test.each([
            ['another binary than the one signed', sha256('another')],
            ['anything when the signing job named no hash', ''],
        ])('refuses %s', (_, signed) => {
            expect(smoke(signed)).toMatchObject({ status: 1 });
            expect(existsSync(join(dir, 'unzipped', 'butler-sos'))).toBe(true);
            expect(publish(signed)).toMatchObject({
                status: 1,
                output: expect.stringContaining('Refusing to publish'),
            });
        });

        test('refuses a zip without the binary', () => {
            spawnSync('zip', ['-q', '-d', join(dir, ZIP_NAME), 'butler-sos']);

            expect(publish(sha256(BINARY)).status).not.toBe(0);
            expect(publish(sha256('')).status).not.toBe(0);
        });
    });
});
