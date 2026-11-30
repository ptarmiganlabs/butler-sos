/**
 * Reading what Windows commands report, for the service install: whether the prompt is elevated,
 * and where an installed service's wrapper is.
 *
 * Pure functions over command output, so that they can be tested anywhere.
 */

/**
 * The integrity levels that can install a service: High (an elevated prompt) and System. Matched
 * by SID, because the label's name is translated on a Windows that is not in English.
 */
const ELEVATED_LEVEL_SIDS = /\bS-1-16-(12288|16384)\b/;

/**
 * Whether `whoami /groups` says the prompt is elevated.
 *
 * An administrator's prompt that is not elevated has the Medium level, S-1-16-8192, although it
 * lists BUILTIN\Administrators: that group is there, marked "Group used for deny only". So the
 * level is what counts, not the group.
 *
 * @param {string} output - What `whoami /groups` printed.
 * @returns {boolean} True when the prompt has the High or System integrity level.
 */
export function isElevatedFromWhoamiGroups(output) {
    return ELEVATED_LEVEL_SIDS.test(output ?? '');
}

/**
 * Expands `%NAME%` environment variables the way Windows does: a name it does not know is left as
 * it is, and names are not case sensitive.
 *
 * @param {string} text - The text.
 * @param {object} env - Environment variables.
 * @returns {string} The text, expanded.
 */
export function expandWindowsVariables(text, env) {
    const byUpperName = new Map(
        Object.entries(env).map(([name, value]) => [name.toUpperCase(), value])
    );
    return text.replaceAll(
        /%([^%]+)%/g,
        (whole, name) => byUpperName.get(name.toUpperCase()) ?? whole
    );
}

/** The exit code of {@link imagePathCommand} when no service of that name exists. */
export const NO_SERVICE_EXIT_CODE = 3;

/**
 * The command that reads a service's `ImagePath` from the registry.
 *
 * Not `reg query`: redirected, it writes in the console's OEM code page, so a path with a letter
 * such as Ö in it came back garbled. Setting the console to UTF-8 first (`chcp 65001`, or
 * PowerShell's `[Console]::OutputEncoding`) would change it for the admin's prompt too, after
 * Butler SOS has exited. So PowerShell prints the value as base64 of its UTF-8 bytes, which is
 * plain ASCII. It exits {@link NO_SERVICE_EXIT_CODE} when there is no such service, and 1 with the
 * reason on stderr when the value cannot be read.
 *
 * @param {string} serviceId - The service's name.
 * @returns {{ command: string, args: string[] }} What to run.
 */
export function imagePathCommand(serviceId) {
    const script = [
        `$key = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\${serviceId}'`,
        `if (-not (Test-Path -LiteralPath $key)) { exit ${NO_SERVICE_EXIT_CODE} }`,
        'try { $value = (Get-ItemProperty -LiteralPath $key -Name ImagePath -ErrorAction Stop).ImagePath }',
        'catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
        '[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))',
    ].join('\n');
    return {
        command: 'powershell.exe',
        args: [
            '-NoProfile',
            '-NonInteractive',
            '-EncodedCommand',
            Buffer.from(script, 'utf16le').toString('base64'),
        ],
    };
}

/**
 * Finds the program a service runs, from its `ImagePath` value.
 *
 * The program is the quoted part when the value starts with a quote, as WinSW writes it, and
 * otherwise everything up to `.exe`, as an unquoted path with no arguments can also be written.
 *
 * @param {string} value - The value, such as `"C:\ButlerSOS\config\service\butler-sos-service.exe"`.
 * @param {object} [env] - Environment variables, to expand a REG_EXPAND_SZ value with.
 * @returns {string|null} The program's path, or null when the value has none.
 */
export function programFromImagePath(value, env = {}) {
    const text = (value ?? '').trim();
    let program;
    if (text.startsWith('"')) {
        const end = text.indexOf('"', 1);
        program = end === -1 ? text.slice(1) : text.slice(1, end);
    } else {
        const exe = /\.exe\b/i.exec(text);
        program = exe ? text.slice(0, exe.index + 4) : text;
    }

    program = expandWindowsVariables(program.trim(), env);
    return program === '' ? null : program;
}

/**
 * Reads what {@link imagePathCommand} reported: whether the service exists, and the program it
 * runs.
 *
 * Only exit code {@link NO_SERVICE_EXIT_CODE} means there is no service. Any other failure, such
 * as PowerShell being blocked or the value being unreadable, is an error to report, never taken
 * for "not installed".
 *
 * @param {{ status: number|null, stdout?: string, stderr?: string, error?: Error }} result - How
 *     the command ended.
 * @param {object} [env] - Environment variables, to expand the value with.
 * @returns {{ state: 'absent'|'present'|'error', program?: string, problem?: string }} What it
 *     found.
 */
export function installedServiceFrom(result, env = {}) {
    if (result.error) {
        return { state: 'error', problem: result.error.message };
    }
    if (result.status === NO_SERVICE_EXIT_CODE) {
        return { state: 'absent' };
    }
    if (result.status !== 0) {
        const reason = (result.stderr ?? '').trim();
        return {
            state: 'error',
            problem: reason || `PowerShell exited with code ${result.status}`,
        };
    }
    const value = Buffer.from((result.stdout ?? '').trim(), 'base64').toString('utf8');
    return {
        state: 'present',
        program: programFromImagePath(value, env) ?? '(an unknown program)',
    };
}
