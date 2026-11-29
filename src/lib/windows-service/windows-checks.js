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

/**
 * Finds the program an installed service runs, from `reg query` of its `ImagePath`.
 *
 * The output has a line like
 * `    ImagePath    REG_EXPAND_SZ    "C:\ButlerSOS\config\service\butler-sos-service.exe"`.
 * The program is the quoted part when the value starts with a quote, as WinSW writes it, and
 * otherwise everything up to `.exe`, as an unquoted path with no arguments can also be written.
 *
 * @param {string} output - What `reg query <key> /v ImagePath` printed.
 * @param {object} [env] - Environment variables, to expand a REG_EXPAND_SZ value with.
 * @returns {string|null} The program's path, or null when the output has no ImagePath.
 */
export function imagePathFromRegQuery(output, env = {}) {
    const valueStart = /^ImagePath\s+REG_(?:EXPAND_)?SZ\s+/i;
    const line = (output ?? '')
        .split(/\r?\n/)
        .map((text) => text.trim())
        .find((text) => valueStart.test(text));
    if (line === undefined) {
        return null;
    }

    const value = line.replace(valueStart, '');
    let program;
    if (value.startsWith('"')) {
        const end = value.indexOf('"', 1);
        program = end === -1 ? value.slice(1) : value.slice(1, end);
    } else {
        const exe = /\.exe\b/i.exec(value);
        program = exe ? value.slice(0, exe.index + 4) : value;
    }

    program = expandWindowsVariables(program.trim(), env);
    return program === '' ? null : program;
}
