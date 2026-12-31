// The Docker image's HEALTHCHECK. Runs in a process of its own, beside Butler SOS, and exits 0
// when Butler SOS is healthy, 1 when it is not.
//
// It asks Butler SOS's healthcheck endpoint, on the port Butler-SOS.dockerHealthCheck.port sets.
// It finds that setting in the config file Butler SOS was started with, which it reads from
// Butler SOS's command line in /proc. So it follows the config without any setting of its own:
//
// - Endpoint enabled: the endpoint is asked, on the configured port.
// - Endpoint disabled (the config template's default): there is nothing to ask, and the container
//   is reported healthy. Reporting it unhealthy would make Docker, and anything acting on its
//   health status, treat a working Butler SOS as broken (#1553).
// - The config cannot be found or read: the endpoint is asked on the default port, 12398.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';

export const DEFAULT_PORT = 12398;

/** Butler SOS's entry script, or the packaged binary, as the last part of an argument. */
const BUTLER_SOS_ENTRY = /(?:^|[\\/])butler-sos(?:\.js|\.exe)?$/i;

/**
 * The config file a Butler SOS command line names with -c or --configfile.
 *
 * @param {string[]} args - The command line, one argument per entry
 *
 * @returns {string|null} The config file as given, or null when the command line names none
 */
export function configFileFromArgs(args) {
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '-c' || arg === '--configfile') {
            return args[i + 1] ?? null;
        }
        if (arg.startsWith('--configfile=')) {
            return arg.slice('--configfile='.length);
        }
        if (arg.startsWith('-c') && arg.length > 2 && !arg.startsWith('--')) {
            return arg.slice(2);
        }
    }
    return null;
}

/**
 * Butler SOS's process in this container: its command line and working directory.
 *
 * In the image, Butler SOS is process 1. Started with an init process such as `docker run
 * --init`, it is not, so the other processes are searched for the one that runs butler-sos.
 *
 * @param {string} [procRoot] - Where the process file system is mounted
 *
 * @returns {{args: string[], cwd: string}|null} The process, or null when it is not found
 */
export function findButlerSosProcess(procRoot = '/proc') {
    /**
     * One process's command line and working directory, if it runs Butler SOS.
     *
     * @param {string} pid - The process id
     * @returns {{args: string[], cwd: string}|null} The process
     */
    function butlerSos(pid) {
        try {
            const args = fs
                .readFileSync(path.join(procRoot, pid, 'cmdline'), 'utf8')
                .split('\0')
                .filter(Boolean);
            if (!args.some((arg) => BUTLER_SOS_ENTRY.test(arg))) {
                return null;
            }
            return { args, cwd: fs.readlinkSync(path.join(procRoot, pid, 'cwd')) };
        } catch {
            return null;
        }
    }

    const first = butlerSos('1');
    if (first) return first;

    let pids = [];
    try {
        pids = fs.readdirSync(procRoot).filter((name) => /^\d+$/.test(name) && name !== '1');
    } catch {
        return null;
    }
    for (const pid of pids.sort((a, b) => a - b)) {
        const found = butlerSos(pid);
        if (found) return found;
    }
    return null;
}

/**
 * The healthcheck endpoint's settings, from the text of a config file.
 *
 * @param {string} text - The config file's contents
 *
 * @returns {{enable: boolean, port: number}|null} The settings, or null when the file does not
 *   say
 */
export function healthCheckSettings(text) {
    const section = load(text)?.['Butler-SOS']?.dockerHealthCheck;
    if (typeof section?.enable !== 'boolean') {
        return null;
    }
    return {
        enable: section.enable,
        port: Number.isInteger(section.port) ? section.port : DEFAULT_PORT,
    };
}

/**
 * The plan when the config does not say: ask the default port.
 *
 * @param {string} why - Why the config does not say
 * @returns {{check: boolean, port: number, why: string}} The plan
 */
function fallback(why) {
    return { check: true, port: DEFAULT_PORT, why };
}

/**
 * What the healthcheck should do, worked out from the Butler SOS process in this container.
 *
 * @param {string} [procRoot] - Where the process file system is mounted
 *
 * @returns {{check: boolean, port: number, why: string}} Whether to ask the endpoint, on which
 *   port, and why
 */
export function healthCheckPlan(procRoot = '/proc') {
    const proc = findButlerSosProcess(procRoot);
    if (!proc) return fallback('Butler SOS process not found');

    const configFile = configFileFromArgs(proc.args);
    if (!configFile) return fallback('no config file on the Butler SOS command line');

    let text;
    try {
        text = fs.readFileSync(path.resolve(proc.cwd, configFile), 'utf8');
    } catch (err) {
        return fallback(`config file ${configFile} could not be read: ${err.message}`);
    }

    let settings;
    try {
        settings = healthCheckSettings(text);
    } catch (err) {
        // Not the parser's own message: it quotes the lines around the mistake, which can hold a
        // password, and Docker keeps what is printed here. Butler SOS's own report says more.
        const mark = err?.mark;
        const position = mark ? `, line ${mark.line + 1}, column ${mark.column + 1}` : '';
        return fallback(`config file ${configFile} is not valid YAML${position}`);
    }
    if (!settings) return fallback(`config file ${configFile} has no dockerHealthCheck settings`);

    if (!settings.enable) {
        return {
            check: false,
            port: settings.port,
            why: 'the healthcheck endpoint is disabled in the config (Butler-SOS.dockerHealthCheck.enable)',
        };
    }
    return { check: true, port: settings.port, why: `config file ${configFile}` };
}

/**
 * Runs the healthcheck and ends the process with its result.
 */
function main() {
    const plan = healthCheckPlan();
    if (!plan.check) {
        console.log(`Docker health: healthy, as ${plan.why}, so there is nothing to check.`);
        process.exit(0);
    }

    const request = http.request(
        { host: 'localhost', port: plan.port, path: '/health', timeout: 2000 },
        (res) => {
            console.log(`Docker health: ${res.statusCode} from port ${plan.port} (${plan.why}).`);
            process.exit(res.statusCode === 200 ? 0 : 1);
        }
    );
    request.on('timeout', () => request.destroy(new Error('no answer within 2 seconds')));
    request.on('error', (err) => {
        console.log(`Docker health: unhealthy, port ${plan.port} (${plan.why}): ${err.message}`);
        process.exit(1);
    });
    request.end();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
