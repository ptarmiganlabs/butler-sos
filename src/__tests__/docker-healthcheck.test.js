import { afterAll, describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
    DEFAULT_PORT,
    configFileFromArgs,
    findButlerSosProcess,
    healthCheckPlan,
    healthCheckSettings,
} from '../docker-healthcheck.js';

// The Docker image's healthcheck asked port 12398 whatever the config said. With the config
// template's default, dockerHealthCheck.enable: false, nothing listens there, so a working
// container was reported unhealthy; so was one with another port set (#1553). It now reads the
// settings from the config file Butler SOS was started with, found through /proc.

// Made when the module loads: the test.each tables below are built before beforeAll runs.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-healthcheck-'));
const configDir = path.join(root, 'app');

/**
 * Writes a fake /proc entry for a process.
 *
 * @param {string} procRoot - The fake /proc
 * @param {string} pid - The process id
 * @param {string[]} args - Its command line
 * @param {string} cwd - Its working directory
 */
function fakeProcess(procRoot, pid, args, cwd) {
    fs.mkdirSync(path.join(procRoot, pid), { recursive: true });
    fs.writeFileSync(path.join(procRoot, pid, 'cmdline'), `${args.join('\0')}\0`);
    fs.symlinkSync(cwd, path.join(procRoot, pid, 'cwd'));
}

/**
 * A fake /proc with Butler SOS as process 1, started with the given config file text.
 *
 * @param {string} name - A name for this case
 * @param {string|null} configText - The config file's contents, or null for no file
 * @param {string[]} [args] - Butler SOS's command line
 * @returns {string} The fake /proc
 */
function procWithConfig(
    name,
    configText,
    args = ['node', 'src/butler-sos.js', '-c', 'config/production.yaml']
) {
    const procRoot = path.join(root, name);
    const cwd = path.join(configDir, name);
    fs.mkdirSync(path.join(cwd, 'config'), { recursive: true });
    if (configText !== null) {
        fs.writeFileSync(path.join(cwd, 'config/production.yaml'), configText);
    }
    fakeProcess(procRoot, '1', args, cwd);
    return procRoot;
}

/**
 * A config file's text with the given healthcheck settings.
 *
 * @param {string} section - The dockerHealthCheck section's lines
 * @returns {string} The config text
 */
function config(section) {
    return `Butler-SOS:\n    logLevel: info\n    dockerHealthCheck:\n${section}\n`;
}

afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

describe('healthCheckPlan', () => {
    test('the endpoint disabled, as in the config template: healthy, nothing to ask', () => {
        const plan = healthCheckPlan(
            procWithConfig('disabled', config('        enable: false\n        port: 12398'))
        );
        expect(plan).toMatchObject({ check: false });
        expect(plan.why).toContain('Butler-SOS.dockerHealthCheck.enable');
    });

    test('the endpoint enabled on another port: that port is asked', () => {
        const plan = healthCheckPlan(
            procWithConfig('other-port', config('        enable: true\n        port: 18000'))
        );
        expect(plan).toEqual({
            check: true,
            port: 18000,
            why: 'config file config/production.yaml',
        });
    });

    test('an absolute config path is read as given', () => {
        const cwd = path.join(configDir, 'absolute');
        fs.mkdirSync(cwd, { recursive: true });
        const file = path.join(cwd, 'butler.yaml');
        fs.writeFileSync(file, config('        enable: true\n        port: 18001'));
        const procRoot = path.join(root, 'absolute');
        fakeProcess(
            procRoot,
            '1',
            ['node', '/nodeapp/src/butler-sos.js', '--configfile', file],
            '/'
        );
        expect(healthCheckPlan(procRoot)).toMatchObject({ check: true, port: 18001 });
    });

    test.each([
        ['the config file is missing', procWithConfig('missing', null)],
        [
            'the config is not valid YAML',
            procWithConfig('bad-yaml', 'Butler-SOS:\n  a: b\n c: d\n'),
        ],
        [
            'the config has no dockerHealthCheck section',
            procWithConfig('no-section', 'Butler-SOS:\n    logLevel: info\n'),
        ],
        [
            'the command line names no config file',
            procWithConfig('no-c', config('        enable: false\n        port: 1'), [
                'node',
                'src/butler-sos.js',
            ]),
        ],
        ['there is no Butler SOS process', path.join(root, 'does-not-exist')],
    ])('when %s, the default port is asked, as before', (_, procRoot) => {
        expect(healthCheckPlan(procRoot)).toMatchObject({ check: true, port: DEFAULT_PORT });
    });

    // What js-yaml says about each of these has the lines around the mistake in it, and Docker
    // keeps what the healthcheck prints.
    test.each([
        ['in the line with the mistake', '  password: !hunter2secret\n', ', line 2, column 13'],
        ['before the mistake', '  password: hunter2secret\n   port: 1\n', ', line 3, column 8'],
        ['after the mistake', '  port: @1\n  password: hunter2secret\n', ', line 2, column 9'],
        ['in a second document', '  port: 1\n---\npassword: hunter2secret\n', ''],
    ])('a password %s is not in the reason, which says where the mistake is', (name, text, at) => {
        const procRoot = procWithConfig(name.replaceAll(' ', '-'), `Butler-SOS:\n${text}`);
        expect(healthCheckPlan(procRoot)).toEqual({
            check: true,
            port: DEFAULT_PORT,
            why: `config file config/production.yaml is not valid YAML${at}`,
        });
    });

    test('a config file that cannot be read: the reason says why', () => {
        const { why } = healthCheckPlan(procWithConfig('missing-why', null));
        expect(why).toMatch(/^config file config\/production\.yaml could not be read: ENOENT/);
    });
});

describe('findButlerSosProcess', () => {
    test('finds Butler SOS when it is not process 1, as under docker run --init', () => {
        const procRoot = path.join(root, 'init');
        fakeProcess(procRoot, '1', ['/sbin/docker-init', '--', 'node', 'x'], '/');
        fakeProcess(procRoot, '7', ['node', 'src/docker-healthcheck.js'], '/nodeapp');
        fakeProcess(procRoot, '9', ['node', 'src/butler-sos.js', '-c', 'a.yaml'], '/nodeapp');
        expect(findButlerSosProcess(procRoot)).toEqual({
            args: ['node', 'src/butler-sos.js', '-c', 'a.yaml'],
            cwd: '/nodeapp',
        });
    });

    test('does not take the healthcheck itself for Butler SOS, from a folder named butler-sos', () => {
        const procRoot = path.join(root, 'self');
        fakeProcess(procRoot, '1', ['node', '/opt/butler-sos/src/docker-healthcheck.js'], '/');
        expect(findButlerSosProcess(procRoot)).toBeNull();
    });

    test('finds the packaged binary', () => {
        const procRoot = path.join(root, 'binary');
        fakeProcess(
            procRoot,
            '1',
            ['/opt/butler-sos/butler-sos', '-c', 'p.yaml'],
            '/opt/butler-sos'
        );
        expect(findButlerSosProcess(procRoot)?.args[0]).toBe('/opt/butler-sos/butler-sos');
    });
});

describe('configFileFromArgs', () => {
    test.each([
        [['node', 'src/butler-sos.js', '-c', 'a.yaml'], 'a.yaml'],
        [['node', 'src/butler-sos.js', '--configfile', 'b.yaml', '--loglevel', 'info'], 'b.yaml'],
        [['node', 'src/butler-sos.js', '--configfile=c.yaml'], 'c.yaml'],
        [['node', 'src/butler-sos.js', '-cd.yaml'], 'd.yaml'],
        [['node', 'src/butler-sos.js', '--check-config'], null],
        [['node', 'src/butler-sos.js', '-c'], null],
    ])('reads %j as %s', (args, expected) => {
        expect(configFileFromArgs(args)).toBe(expected);
    });
});

describe('healthCheckSettings', () => {
    test('reads enable and port', () => {
        expect(healthCheckSettings(config('        enable: true\n        port: 9000'))).toEqual({
            enable: true,
            port: 9000,
        });
    });

    test('takes the default port when the port is not a whole number', () => {
        expect(healthCheckSettings(config('        enable: true\n        port: abc'))).toEqual({
            enable: true,
            port: DEFAULT_PORT,
        });
    });
});
