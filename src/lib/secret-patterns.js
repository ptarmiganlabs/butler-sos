/**
 * Shared vocabulary of key names that identify credentials.
 *
 * Two places in Butler SOS have to recognise secrets, and they must not drift apart:
 * - `crash-dump.js` redacts `name=value` and JSON-style pairs out of error text and stack
 *   traces before writing a crash dump to disk, with {@link redactSensitivePatterns}.
 * - `config-obfuscate.js` masks config values before the config visualisation web server
 *   serves them over an unauthenticated HTTP endpoint.
 *
 * They previously carried two independent lists, and the config-obfuscate copy was the
 * weaker of the two — it omitted `passwd`, `pwd`, `api[_-]?key`, `api[_-]?token`,
 * `access[_-]?key`, `auth` and `client[_-]?secret`. The visible symptom was that a Qlik
 * server header named `X-Api-Key` received only a 5-character prefix mask in the config UI
 * while `X-Auth-Token` was fully masked, and that the same value would be redacted from a
 * crash dump but disclosed by the web UI.
 *
 * Keep this file as the single source of truth. Adding a keyword here strengthens both
 * consumers at once.
 */

/**
 * The words that make a name in free text the name of a credential, when it ends with one of them:
 * `insertApiKey=...` and `clientCertPassphrase: ...` count, `tokenCount: 5` does not. Ordinary words
 * that end with `pass`, such as `bypass`, do not count either.
 *
 * `[_-]?` makes the multi-word keywords tolerate `api_key`, `api-key` and `apikey`. A session
 * cookie of Qlik Sense has the name of its virtual proxy at the end. That part has a limit, so that
 * a long text of such names does not take long.
 */
export const SECRET_KEYWORD_SOURCE =
    'password|passwd|pwd|passphrase|(?<!by|com|sur|tres|over|under)pass|secret|credentials?|token|auth|(?:api|access|private|secret)[_-]?key|(?:qlik|qps)[_-]?ticket|x-qlik-session[\\w-]{0,64}';

/**
 * Keywords used to identify a *config key name* as holding a credential.
 *
 * Deliberately narrower than {@link SECRET_KEYWORD_SOURCE}. The free-text matchers above run
 * against `key=value` pairs, where a bare `auth` or `credential` is unambiguous. Config key
 * names are matched as substrings (so camelCase `insertApiKey` and header-style
 * `X-Auth-Token` are caught), and at that looseness those two words match container and flag
 * names rather than credentials:
 *
 * - `auth` matches `serversToMonitor.rejectUnauthorized` (a boolean) and the
 *   `influxdbConfig.v1Config.auth` container, whose `username` is meant to keep a readable
 *   prefix and whose `password` is already matched on its own name.
 * - `credential` matches the `thirdPartyToolsCredentials` container, whose `accountName` is
 *   not sensitive and whose `accountId` is meant to keep a readable prefix. The credential
 *   inside it, `insertApiKey`, is matched by `api[_-]?key`.
 *
 * Masking those containers wholesale destroys booleans and over-masks fields with deliberate
 * partial rules, so both words are omitted here. The schema-completeness test
 * (`config-obfuscate-coverage.test.js`) is the backstop: it fails CI if any config leaf ends
 * up neither masked nor explicitly classified as safe, which is what would surface a real
 * credential these two words would otherwise have caught.
 */
export const SECRET_KEY_NAME_SOURCE =
    'password|passwd|pwd|secret|token|api[_-]?key|api[_-]?token|access[_-]?key|passphrase|client[_-]?secret';

/**
 * Matches a config key *name* that identifies a credential.
 *
 * Deliberately unanchored and case-insensitive: config keys are camelCase (`apiToken`,
 * `clientCertPassphrase`, `insertApiKey`) or header-style (`X-Auth-Token`), so a substring
 * match is what is wanted. Used by `config-obfuscate.js` to decide whether a value must be
 * fully masked.
 *
 * Note this is a *name* matcher, not a value matcher — it never inspects the value.
 *
 * @type {RegExp}
 */
export const SECRET_KEY_NAME_REGEX = new RegExp(`(${SECRET_KEY_NAME_SOURCE})`, 'i');

/**
 * Config paths whose values are credentials even though their key name looks innocuous.
 *
 * Paths are relative to the `Butler-SOS` root, with `[]` standing for any list entry and a
 * trailing `.*` for every child of a section. Two places read this list: `config-obfuscate.js`,
 * which masks these values on the config visualisation page, and `config-error-format.js`, which
 * leaves them out of the config error report printed at startup.
 *
 * `newRelic.event.header[]` and `newRelic.metric.header[]` are the documented place to put
 * the New Relic ingest `Api-Key` (see `production_template.yaml`, and the consumption at
 * `post-to-new-relic.js`), but the entries are `{name, value}` pairs — so the credential
 * lives under the key `value`, which {@link SECRET_KEY_NAME_REGEX} cannot recognise.
 *
 * These must be matched by path, not by shape: `newRelic.event.attribute.static[]` uses the
 * identical `{name, value}` shape but holds non-sensitive dimensions, so masking every
 * `value` in a `{name, value}` pair would over-mask.
 */
export const SECRET_CONFIG_PATHS = new Set([
    'newRelic.event.header[].value',
    'newRelic.metric.header[].value',
    // Every value under a server's custom headers, whatever the header is called. These
    // headers exist to authenticate to Qlik Sense — `getServerHeaders` forwards them verbatim
    // on every outbound request — and the schema declares them `additionalProperties: true`,
    // so the header names are operator-chosen and cannot be enumerated. Names like
    // `Authorization`, `Cookie` and `X-Subscription-Key` do not match SECRET_KEY_NAME_REGEX, so
    // without this rule they fall through to a partial mask that discloses the first
    // characters of a live credential. The header *names* stay readable.
    'serversToMonitor.servers[].headers.*',
]);

/**
 * Tells whether a config setting holds a credential, so that its value must not be shown.
 *
 * A setting is a credential when the name of the setting, or of any section it is in, matches
 * {@link SECRET_KEY_NAME_REGEX}, or when it is at or under a path in {@link SECRET_CONFIG_PATHS}.
 * These are the same rules the config visualisation page masks by.
 *
 * @param {string|null} path - The setting as a dotted path with list indexes in brackets, for
 *     example `Butler-SOS.newRelic.event.header[0].value`.
 * @returns {boolean} True when the value must not be shown.
 */
export function isSecretConfigPath(path) {
    if (!path) return false;

    const names = path.replaceAll(/\[\d+\]/g, '').split('.');
    if (names.some((name) => SECRET_KEY_NAME_REGEX.test(name))) return true;

    const root = 'Butler-SOS.';
    if (!path.startsWith(root)) return false;
    const relative = path.slice(root.length).replaceAll(/\[\d+\]/g, '[]');

    for (const listed of SECRET_CONFIG_PATHS) {
        if (listed.endsWith('.*')) {
            if (relative.startsWith(listed.slice(0, -1))) return true;
        } else if (
            relative === listed ||
            relative.startsWith(`${listed}.`) ||
            relative.startsWith(`${listed}[`)
        ) {
            return true;
        }
    }
    return false;
}

/** What a masked value is replaced by. */
const MASK = '[REDACTED]';

/** Values that give nothing away, and say what is wrong. They are shown. */
const HARMLESS_VALUES = new Set(['', 'true', 'false', 'null', 'undefined']);

const NAME_SOURCE = `authorization|cookie|${SECRET_KEYWORD_SOURCE}`;
const NAME_AT_END = new RegExp(`(?:${NAME_SOURCE})$`, 'i');

/** A name with its separator, right before a value. */
const NAMED_AT_END = new RegExp(`(?:${NAME_SOURCE})\\\\*["'\`]?(?:=>|[=:])$`, 'i');
/** A name with its separator, or as the first text of a pair, after something else. */
const NAMED_AFTER_OTHER = new RegExp(
    `[,;&{("'\`][\\w.$-]*(?:${NAME_SOURCE})\\\\*(?:["'\`]?(?:=>|[=:])|["'\`],)`,
    'i'
);

/**
 * What comes before a value that must be masked. Group 1 is the name, and it has one of these after
 * it: a separator, with the s of a plural in group 2 and the quote before the separator in group 3,
 * or what is between the two texts of a pair such as `"name":"Api-Key","value":"..."` or
 * `'Cookie', '...'`, in group 4. The scheme of an authorization header counts on its own.
 */
const BEFORE_VALUE = new RegExp(
    `(${NAME_SOURCE})(?:(s)?(\\\\*["'\`])?\\s*(?:=>|[=:])\\s*|(\\\\*["'\`]\\s*,\\s*(?:\\\\*["'\`]?value\\\\*["'\`]?\\s*[=:]\\s*|(?=\\\\*["'\`]))))|\\b(?:Bearer|Basic|Token)\\s+(?=[A-Za-z0-9+/=._-]{8})`,
    'gi'
);

// The expressions below are read at one position of a text, with matchAt.
const OPENING_QUOTE = /\\*["'`]/y;
const SCHEME =
    /(?:Bearer|Basic|Token|Digest|NTLM|Negotiate|Kerberos|Api-?Key|OAuth|Signature|HMAC|AWS4-HMAC-SHA256)[^\S\n]+(?=\S)/iy;
/** One parameter of an authorization header. Its value can have a name of its own: `a=password="b"`. */
const PARAMETER = /(?:[\w-]+=)+(?:"[^"\n]*"?|'[^'\n]*'|[^\s,"]+)/y;
const BEFORE_PARAMETER = /,[^\S\n]*/y;
const SPACE_BEFORE_WORD = /[^\S\n]+(?=\S)/y;
const LIST_SEPARATOR = /[\s,]*/y;
/** What Node writes between the parts of a long text with line breaks. */
const JOINED_WITH = /\s*\+\s*(?=["'`])/y;
/** A buffer, as Node writes it. */
const BUFFER = /<Buffer[^>\n]*>?/y;
/** The start of a set or a String object, as Node writes them, up to what is before its texts. */
const SET = /Set\(\d+\) (?=\{)|\[String:(?= )/y;
/** The start of a list or an object that can have texts in it. */
const GROUP =
    /(?:(?:Map|Set)\(\d+\) |\[Object: null prototype\] )?(?:[[({](?=[\s"'`[({\\])|\{(?=[\w$-]+:))/y;
const NAME_SEPARATOR = /\s*:/y;
/** Names that often have more than a credential in them: a user, or how to log in. */
const NAMES_OF_OBJECTS = new Set(['auth', 'authorization', 'credential', 'credentials']);
/** The start of a line of a stack trace. */
const STACK_FRAME = /[^\S\n]+at /y;
/** How many line breaks a value in quotes can have when its name has no quotes. */
const MAX_LINE_BREAKS = 5;
const SPACE_OR_END = /\s|$/y;
/** A private key, up to a stack trace. Group 1 is the key, and group 2 the line that ends it. */
const PRIVATE_KEY =
    /-----BEGIN [\w ]{0,40}PRIVATE KEY-----((?:(?!-----|\n[^\S\n]+at )[^])*)(-----END [\w ]{0,40}-----)?/g;
/** An opening bracket that starts an object or a list, or has nothing in it. */
const NOT_A_VALUE =
    /(?:Map\(\d+\) |\[Object: null prototype\] )?[[({](?:$|[\s"'`[({\\])|\{\}|\[\]|\(\)/y;
/** What follows a quote or a closing bracket that is not part of the value before it. */
const AFTER_CLOSING = /[)}\]"'\\]{0,8}(?:$|\s|[,;:.](?:$|[\s"'[({\\]))/y;
/** What can follow the closing quote of a value. */
const AFTER_QUOTED = /$|[\s,;:.&)}\]"'`\\<]/y;
const ALREADY_MASKED = /\[REDACTED\](?=$|[\s,;:.=&@)}\]"'`\\<[({])/y;
/** Another `name=value`. Group 1 is the name, group 2 what its value starts with. */
const NEXT_PAIR = /["'`]?([a-z_$][\w.$-]*)["'`]? ?[=:](?=([^=\s])?)/iy;

/**
 * Matches an expression at one position of a text.
 *
 * @param {RegExp} regex - A sticky expression.
 * @param {string} text - The text.
 * @param {number} index - The position.
 * @returns {RegExpExecArray|null} The match, or null when the text at that position is not one.
 */
function matchAt(regex, text, index) {
    regex.lastIndex = index;
    return regex.exec(text);
}

/**
 * Tells whether another `name=value` starts at a position, so that a separator before it ends the
 * value it follows.
 *
 * @param {string} text - The text.
 * @param {number} index - The position after the separator.
 * @returns {boolean} True for a name with a value, and for the name of a credential.
 */
function startsPair(text, index) {
    const pair = matchAt(NEXT_PAIR, text, index);
    return pair !== null && (pair[2] !== undefined || NAME_AT_END.test(pair[1]));
}

/**
 * Tells whether the text before a position is the name of a credential with its separator.
 *
 * @param {string} text - The text.
 * @param {number} start - Where the part to look at starts.
 * @param {number} index - The position.
 * @returns {boolean} True for a name with its separator.
 */
function isAfterName(text, start, index) {
    if (!'=:>'.includes(text.charAt(index - 1))) return false;
    // No name with its separator is longer than this.
    return NAMED_AT_END.test(text.slice(Math.max(start, index - 90), index));
}

/**
 * Finds the end of the line.
 *
 * @param {string} text - The text.
 * @param {number} start - A position in the line.
 * @returns {number} The position of the line break, or the end of the text.
 */
function endOfLine(text, start) {
    const end = text.indexOf('\n', start);
    return end === -1 ? text.length : end;
}

/**
 * Finds where a text in quotes ends.
 *
 * The quotes of JSON inside JSON have backslashes before them. Such a text ends at a quote with as
 * many, where a quote that belongs to the text has more.
 *
 * @param {string} text - The text.
 * @param {number} start - The position after the opening quote.
 * @param {string} opening - The opening quote, with the backslashes before it.
 * @param {boolean} acrossLines - Whether the text in quotes often goes on on the next line. When not,
 *     a quote counts on the next few lines only, before a stack trace, and with nothing that belongs
 *     to a text right after it.
 * @returns {number} The position of the closing quote and its backslashes, or -1 without one. A text
 *     that often goes on on the next line ends before a stack trace when it is cut off.
 */
function endOfQuoted(text, start, opening, acrossLines) {
    const quote = opening.at(-1);
    const escapes = opening.length - 1;
    const quotes = /(?<!\\)\\*["'`]|\n/g;
    let lineBreaks = 0;
    quotes.lastIndex = start;

    for (let found = quotes.exec(text); found; found = quotes.exec(text)) {
        const [mark] = found;
        if (mark === '\n') {
            lineBreaks += 1;
            // Cut off: the quotes in a stack trace are not part of the value.
            if (matchAt(STACK_FRAME, text, quotes.lastIndex)) return acrossLines ? found.index : -1;
            if (!acrossLines && lineBreaks > MAX_LINE_BREAKS) return -1;
        } else if (mark.at(-1) === quote && (mark.length - 1) % (2 * opening.length) === escapes) {
            // YAML writes a single quote inside single quotes twice.
            const isDoubled = opening === "'" && text[quotes.lastIndex] === "'";
            if (!isDoubled) {
                const isSure = acrossLines || lineBreaks === 0;
                if (!isSure && !matchAt(AFTER_QUOTED, text, quotes.lastIndex)) return -1;
                return quotes.lastIndex - opening.length;
            }
            quotes.lastIndex += 1;
        }
    }
    return -1;
}

/**
 * Tells whether a value without quotes ends at a character that can also be part of it.
 *
 * @param {string} text - The text.
 * @param {string} mark - The character: a quote, a bracket or a separator.
 * @param {number} after - The position after it.
 * @returns {boolean} True when the value ends before the character.
 */
function endsBareValue(text, mark, after) {
    if ('[({'.includes(mark)) return matchAt(SPACE_OR_END, text, after) !== null;
    if ('&,;'.includes(mark)) {
        return matchAt(SPACE_OR_END, text, after) !== null || startsPair(text, after);
    }
    // A backtick is rarely around a setting, and can be part of a password.
    if (mark === '`') return false;
    return (
        matchAt(AFTER_CLOSING, text, after) !== null ||
        startsPair(text, after) ||
        (/[,;]/.test(text.charAt(after)) && startsPair(text, after + 1))
    );
}

/**
 * Finds where a value without quotes ends.
 *
 * It ends at a space. A separator, quote or bracket can be part of a password, and is taken for
 * one unless what follows shows that the value was over: `ab;cd` is one value, and in
 * `ab;Database=x` it is `ab`. It also ends where a value in quotes with a name of its own starts, so
 * that all of that value is masked: `credentials: password="a b"`.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the value.
 * @returns {number} The position after the value.
 */
function endOfBare(text, start) {
    const marks = /\s|(?<!\\)\\*["'`]|[&,;[\](){}]/g;
    marks.lastIndex = start;

    for (let found = marks.exec(text); found; found = marks.exec(text)) {
        const mark = found[0].at(-1);
        // First, because what is in the quotes can look like another setting.
        if (/["'`]/.test(mark) && isAfterName(text, start, found.index)) {
            return found.index - (text[found.index - 1] === '>' ? 2 : 1);
        }
        if (/\s/.test(mark) || endsBareValue(text, mark, marks.lastIndex)) return found.index;
    }
    return text.length;
}

/**
 * Finds where a list of texts in quotes ends.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the opening bracket.
 * @returns {number} The position after the list, or -1 when it is not such a list.
 */
function endOfList(text, start) {
    let index = start + 1;
    let endOfLast = -1;

    for (;;) {
        index += matchAt(LIST_SEPARATOR, text, index)[0].length;
        const opening = matchAt(OPENING_QUOTE, text, index)?.[0];
        if (!opening) break;
        const end = endOfQuoted(text, index + opening.length, opening, false);
        if (end === -1) return endOfLine(text, index);
        endOfLast = end + opening.length;
        index = endOfLast;
    }
    if (endOfLast === -1) return -1;

    // Without a closing bracket the list is cut off, or goes on with "... 5 more items".
    const after = '])}'.includes(text.charAt(index) || ' ') ? index + 1 : endOfLast;
    return matchAt(AFTER_QUOTED, text, after) ? after : endOfBare(text, after);
}

/**
 * Finds where the credential of an authorization header ends: one word, or a list of parameters
 * such as `username="x", response="y"`.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the credential.
 * @returns {number} The position after it.
 */
function endOfCredential(text, start) {
    let end = start;
    let parameter = matchAt(PARAMETER, text, end);
    while (parameter) {
        end += parameter[0].length;
        const separator = matchAt(BEFORE_PARAMETER, text, end);
        parameter = separator && matchAt(PARAMETER, text, end + separator[0].length);
        if (parameter) end += separator[0].length;
    }
    return endOfBare(text, end);
}

/**
 * Finds where the cookies of a header end: at the end of the line, or at the quote that closes the
 * text the header is in. The value of a cookie can be in quotes too.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the cookies.
 * @returns {number} The position after them.
 */
function endOfCookies(text, start) {
    const ends =
        /=\\*"[^"\n]*"(?=[^\S\n]*(?:[,;]|\\*["'`]|$))|\n|(?<!\\)\\*["'`](?=[^\S\n]*(?:[,)}\]\n]|$))/g;
    ends.lastIndex = start;

    let found = ends.exec(text);
    while (found?.[0].startsWith('=')) found = ends.exec(text);
    return found?.index ?? text.length;
}

/**
 * Finds the part to mask of a value in quotes.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the opening quote.
 * @param {string} opening - The opening quote, with the backslashes before it.
 * @param {boolean} nameInQuotes - Whether the name is in quotes too, as in JSON.
 * @returns {number[]} Where the part starts and ends.
 */
function quotedValue(text, start, opening, nameInQuotes) {
    const from = start + opening.length;
    let end = endOfQuoted(text, from, opening, nameInQuotes);

    let joined = end === -1 ? null : matchAt(JOINED_WITH, text, end + opening.length);
    while (joined) {
        const next = joined.index + joined[0].length + 1;
        end = endOfQuoted(text, next, text[next - 1], false);
        if (end === -1) return [from, endOfLine(text, next)];
        joined = matchAt(JOINED_WITH, text, end + 1);
    }
    if (end === -1) return [from, endOfLine(text, from)];

    // Text right after the closing quote: the quotes are part of a value without quotes.
    const after = end + opening.length;
    if (!matchAt(AFTER_QUOTED, text, after)) return [start, endOfBare(text, after)];

    return [from, end];
}

/**
 * Finds the part to mask of what follows the scheme of an authorization header.
 *
 * @param {string} text - The text.
 * @param {number} start - The position after the scheme.
 * @returns {number[]} Where the part starts and ends.
 */
function afterScheme(text, start) {
    if (matchAt(ALREADY_MASKED, text, start)) return [start, start];

    const opening = matchAt(OPENING_QUOTE, text, start)?.[0];
    // A quote with nothing after it closes the text that the scheme is in.
    const isOpening = opening && !matchAt(AFTER_CLOSING, text, start + opening.length);
    return isOpening
        ? quotedValue(text, start, opening, false)
        : [start, endOfCredential(text, start)];
}

/**
 * Finds the part to mask of a value without quotes.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the value.
 * @param {string|undefined} name - The name of the credential, in lower case.
 * @returns {number[]} Where the part starts and ends.
 */
function bareValue(text, start, name) {
    if (name === 'cookie') return [start, endOfCookies(text, start)];
    if (matchAt(NOT_A_VALUE, text, start)) return [start, start];

    const buffer = matchAt(BUFFER, text, start);
    if (buffer) return [start, start + buffer[0].length];

    const scheme = matchAt(SCHEME, text, start);
    if (scheme) {
        const credential = afterScheme(text, start + scheme[0].length);
        // Shown for the header only: it can also be the whole password, or the start of it.
        return name === 'authorization' ? credential : [start, credential[1]];
    }
    if (name !== 'authorization') return [start, endOfBare(text, start)];

    // Not a scheme known here, or a credential without one: the word after it goes too.
    const end = endOfCredential(text, start);
    const space = isAfterName(text, start, end) ? null : matchAt(SPACE_BEFORE_WORD, text, end);
    return [start, space ? endOfCredential(text, end + space[0].length) : end];
}

/**
 * Finds the part to mask of a value that belongs to the name of a credential.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the value.
 * @param {string|undefined} name - The name of the credential, in lower case. Undefined for what
 *     follows the scheme of an authorization header.
 * @param {boolean} nameInQuotes - Whether the name is in quotes, as in JSON.
 * @returns {number[]} Where the part starts and ends. The same position twice means none.
 */
function valueAt(text, start, name, nameInQuotes) {
    if (matchAt(ALREADY_MASKED, text, start)) return [start, start];

    const opening = matchAt(OPENING_QUOTE, text, start)?.[0];
    if (opening) {
        const [from, to] = quotedValue(text, start, opening, nameInQuotes);
        const scheme = name === 'authorization' ? matchAt(SCHEME, text, from) : null;
        const credential = from + (scheme?.[0].length ?? 0);
        return [credential < to ? credential : from, to];
    }

    const list = start + (matchAt(SET, text, start)?.[0].length ?? 0);
    const isList = list > start || '[('.includes(text.charAt(start) || ' ');
    const listEnd = isList ? endOfList(text, list) : -1;
    return listEnd === -1 ? bareValue(text, start, name) : [start, listEnd];
}

/**
 * Tells whether what was found before a value is the name of that value. Two texts next to each
 * other are taken for a name and its value only when the first is the name of a header, because a
 * list of names such as `'password', 'token'` has no values.
 *
 * @param {string} text - The text.
 * @param {RegExpMatchArray} match - A match of BEFORE_VALUE.
 * @returns {boolean} True when what follows is the value.
 */
function isNameOfValue(text, match) {
    const [, name, , , between] = match;
    if (between === undefined || /value/i.test(between)) return true;
    return /^(?:authorization|cookie)$|-/i.test(name) || text[match.index - 1] === '-';
}

/**
 * Finds the texts in quotes in a list or an object, at any depth. The names in an object are left
 * out. A list or an object that is cut off ends with the text, or before a stack trace.
 *
 * @param {string} text - The text.
 * @param {number} start - The position of the value.
 * @returns {{texts: number[][], end: number}} Where each text starts and ends, and the position after
 *     the list or object. That is the start when the value is not a list or an object.
 */
function textsInGroup(text, start) {
    const texts = [];
    const group = matchAt(GROUP, text, start);
    if (!group) return { texts, end: start };

    const marks = /(?<!\\)\\*["'`]|[[\](){}]|\n[^\S\n]+at /g;
    marks.lastIndex = start + group[0].length;
    let depth = 1;

    while (depth > 0) {
        const found = marks.exec(text);
        if (!found || found[0].startsWith('\n')) return { texts, end: found?.index ?? text.length };

        const [mark] = found;
        if ('[({'.includes(mark)) depth += 1;
        else if ('])}'.includes(mark)) depth -= 1;
        else {
            const [from, to] = quotedValue(text, found.index, mark, false);
            const after = text.startsWith(mark, to) ? to + mark.length : to;
            // With the first quote masked, the last one goes too.
            const end = from === found.index ? after : to;
            if (!matchAt(NAME_SEPARATOR, text, after)) texts.push([from, end]);
            marks.lastIndex = after;
        }
    }
    return { texts, end: marks.lastIndex };
}

/**
 * Tells whether a value says nothing about a credential: it is empty, or a word such as `true`.
 *
 * @param {string} value - The value.
 * @returns {boolean} True when the value can be shown.
 */
function isHarmless(value) {
    return HARMLESS_VALUES.has(value.toLowerCase());
}

/**
 * Finds the values in a text that have the name of a credential. For a list or an object these are the
 * texts in it, also when the name is in the plural.
 *
 * @param {string} text - The text.
 * @returns {number[][]} Where each part to mask starts and ends.
 */
function namedSecrets(text) {
    const parts = [];
    let done = 0;
    let groupsDone = 0;

    for (const match of text.matchAll(BEFORE_VALUE)) {
        const [before, name, plural, quote, between] = match;
        const start = match.index + before.length;

        // A name inside a value that is masked already. One at its very end, as in
        // `password=abc(token: x`, can still have a value after it.
        if (start <= done) continue;

        if (start >= groupsDone && !NAMES_OF_OBJECTS.has(name?.toLowerCase())) {
            const { texts, end } = textsInGroup(text, start);
            groupsDone = end;
            for (const [from, to] of texts) {
                if (!isHarmless(text.slice(from, to))) parts.push([from, to]);
            }
        }
        if (!plural && isNameOfValue(text, match)) {
            const inQuotes = Boolean(quote ?? between);
            const [from, to] = valueAt(text, start, name?.toLowerCase(), inQuotes);
            if (!isHarmless(text.slice(from, to))) {
                parts.push([from, to]);
                done = to;
            }
        }
    }
    return parts;
}

/**
 * Finds credentials in addresses where the @ comes after a slash, question mark or hash: a password
 * that is not encoded can have those in it.
 *
 * The path of a `file:///` address is left alone. It has no credentials, and often a folder that
 * starts with an @.
 *
 * @param {string} text - The text, with the ordinary credentials in addresses masked.
 * @returns {number[][]} Where each part to mask starts and ends, in order.
 */
function addressSecrets(text) {
    const parts = [];

    for (const word of text.matchAll(/(?<!\S)\S+/g)) {
        // Up to the last @, so that the search below never runs to the end of the word in vain.
        const upToAt = word[0].slice(0, word[0].lastIndexOf('@') + 1);
        for (const address of upToAt.matchAll(
            /(?<!(?<![\w+.-])file(?=:\/\/\/)):\/\/(?!\[REDACTED\])[^@]+(?:@[^/?#@]*(?=@))*(?=@)/gi
        )) {
            const start = word.index + address.index;
            parts.push([start + '://'.length, start + address[0].length]);
        }
    }
    return parts;
}

/**
 * Finds private keys, whatever comes before them.
 *
 * @param {string} text - The text.
 * @returns {number[][]} Where each part to mask starts and ends, in order.
 */
function privateKeys(text) {
    const parts = [];

    for (const { index, 0: whole, 1: key, 2: lastLine } of text.matchAll(PRIVATE_KEY)) {
        // Without the last line it is a key that is cut off, or a text that only names the first line.
        if (lastLine || /^[\\\r\n]/.test(key)) parts.push([index, index + whole.length]);
    }
    return parts;
}

/**
 * Applies best-effort redaction of common sensitive patterns to a string.
 *
 * Covers credentials in addresses, authorization and cookie headers, private keys, and the value of
 * anything whose name ends with one of the keywords above, written as `name=value`, `name: value` or
 * in JSON, with or without quotes. Of a list or an object with such a name, the texts in quotes are
 * masked. What is before the value stays as it was written, and masking a text a second time does not
 * change it.
 *
 * Best-effort only: it cannot guarantee every secret is removed, especially when errors embed
 * unusual formats. A password without quotes that has a space in it, or something that looks like
 * another setting (`ab;x=1`), is masked up to there.
 *
 * Used both by `crash-dump.js`, before error text is persisted to a dump file, and by
 * `process-safety-net.js`, before an escaped error is written to the log or stderr. Error
 * messages from HTTP and database clients routinely carry credentials — a connection URL
 * with an embedded password, or an echoed Authorization header — so the two paths must
 * scrub identically. Redacting in only one of them was a real gap: the same error was
 * sanitised in the crash dump and disclosed in the log file.
 *
 * @param {string|undefined} text - The text to redact.
 * @returns {string} Text with common sensitive patterns replaced.
 */
export function redactSensitivePatterns(text) {
    if (!text) return '';

    let source = text;
    let parts = [];
    if (text.includes('://') && text.includes('@')) {
        // protocol://user:pass@host, up to the last @ before the path. With the name of another
        // credential in it, the @ can be part of that one: the steps below mask both.
        source = text.replace(/(?<=:\/\/)(?!@|\[REDACTED\]@)(?:[^\s/?#@]*@)+/g, (found) =>
            NAMED_AFTER_OTHER.test(found) ? found : `${MASK}@`
        );
        parts = addressSecrets(source);
    }
    parts = [...parts, ...privateKeys(source), ...namedSecrets(source)].sort((a, b) => a[0] - b[0]);

    let result = '';
    let done = 0;
    for (const [from, to] of parts) {
        // Parts that overlap or touch become one.
        if (from > done || done === 0) result += source.slice(done, from) + MASK;
        done = Math.max(done, to);
    }
    return result + source.slice(done);
}
