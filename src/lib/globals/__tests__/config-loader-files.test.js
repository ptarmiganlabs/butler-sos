import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Butler SOS as it is started from source or in Docker, with the real node-config, which Jest cannot
// load: what it makes of the config file and the files beside it. `--check-config` loads the config
// as a start does, and then ends without starting anything.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const entryPoint = path.join(repoRoot, 'src/butler-sos.js');

// The shipped template with its placeholders filled in: a valid config.
const validText = fs
    .readFileSync(path.join(repoRoot, 'src/config/production_template.yaml'), 'utf8')
    .replaceAll('<IP or FQDN>', '127.0.0.1');

describe('loading the config files when not packaged', () => {
    let dir;
    const runs = {};

    /**
     * Checks a config, with Butler SOS started from an empty folder.
     *
     * @param {string} name - What the run is called.
     * @param {string} text - The config file's text.
     * @param {string} [localText] - The text of a `local.yaml` beside it.
     * @returns {Promise<void>} Settles once the run is in `runs`.
     */
    function checkConfig(name, text, localText) {
        const configDir = path.join(dir, name, 'config');
        const startDir = path.join(dir, name, 'empty');
        fs.mkdirSync(configDir, { recursive: true });
        fs.mkdirSync(startDir);
        const file = path.join(configDir, 'production.yaml');
        fs.writeFileSync(file, text);
        if (localText) fs.writeFileSync(path.join(configDir, 'local.yaml'), localText);

        const env = { ...process.env };
        delete env.NODE_ENV;
        delete env.NODE_CONFIG;
        delete env.NODE_CONFIG_DIR;
        return new Promise((resolve) => {
            execFile(
                process.execPath,
                [entryPoint, '--check-config', '-c', file],
                { cwd: startDir, env, timeout: 60000 },
                (err, stdout, stderr) => {
                    runs[name] = { status: err ? err.code : 0, configDir, output: stdout + stderr };
                    resolve();
                }
            );
        });
    }

    beforeAll(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-config-files-'));
        await Promise.all([
            checkConfig('valid', validText),
            checkConfig(
                'misread',
                validText,
                'Butler-SOS:\n  note: !hunter2secret\n  other: {{hunter2secret}}\n'
            ),
            checkConfig('faulty', validText, 'Butler-SOS:\n  note: *hunter2secret\n'),
            checkConfig(
                'comma',
                validText.replace(/^( +)password: .*$/m, '$1password: ,hunter2secret')
            ),
        ]);
    }, 90000);

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('works from any folder (issue #1675)', () => {
        // node-config looks for its YAML parser in the folder Butler SOS is started from.
        const { status, output } = runs.valid;
        expect(output).toContain('is valid.');
        expect(output).not.toContain('No YAML parser loaded');
        expect(status).toBe(0);
    });

    test('warns about a value that is read as something else, without showing it', () => {
        const { status, output, configDir } = runs.misread;
        expect(status).toBe(0);
        expect(output).toContain(
            `MAIN: Config file ${path.join(configDir, 'local.yaml')}, line 2, column 9: The value is not read as it is written. It starts with "!"`
        );
        expect(output).toContain('local.yaml, line 3, column 10: The value is not read');
        // Nor in a warning the parser or Node.js prints.
        expect(output).not.toContain('hunter2secret');
        expect(output).not.toContain('Warning: ');
    });

    test('names the file that is not valid YAML, without showing its values', () => {
        const { status, output, configDir } = runs.faulty;
        expect(status).toBe(1);
        expect(output).toContain(
            `The config could not be loaded, because of a problem in ${path.join(configDir, 'local.yaml')}, line 2, column 9. The file is not valid YAML: unidentified alias.`
        );
        expect(output).not.toContain('hunter2secret');
    });

    test('gives a full report on a mistake the file check does not find', () => {
        const { status, output } = runs.comma;
        expect(status).toBe(1);
        expect(output).toMatch(/line \d+, col \d+ {2}The file is not valid YAML: /);
        expect(output).toContain('password: ...');
        expect(output).not.toContain('hunter2secret');
    });
});
