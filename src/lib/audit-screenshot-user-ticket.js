/**
 * Decides whether Butler SOS may sign in to Qlik Sense as the user in an audit event, to fetch
 * the screenshot in that event (`auth.mode: userTicket`).
 *
 * Butler SOS signs in only to fetch a temporary image, never as one of Qlik Sense's own accounts,
 * and only as users in the directories that the administrator lists, if there is a list.
 */

/** Path segment under which Qlik Sense serves temporary files, such as exported images. */
const TEMPORARY_CONTENT_SEGMENT = 'tempcontent';

/** User directory of the accounts that the Qlik Sense services use among themselves. */
const INTERNAL_USER_DIRECTORY = 'INTERNAL';

/**
 * Characters allowed in a path segment. Qlik Sense uses no others in these paths, so a
 * percent-encoded character means that the URL is for something else.
 */
const PLAIN_PATH_SEGMENT = /^[\w.~-]+$/;

/** Characters that do not show, and so make two different names look the same. */
const INVISIBLE_CHARACTER = /[\p{C}\p{Default_Ignorable_Code_Point}]/u;

/**
 * Checks that a URL is for a temporary file in Qlik Sense, on the default virtual proxy
 * (`/tempcontent/...`) or a named one (`/<virtual proxy>/tempcontent/...`).
 *
 * @param {unknown} rawUrl URL from the audit event.
 * @returns {boolean} True when the URL is for a temporary file.
 */
export function isTemporaryContentUrl(rawUrl) {
    let segments;
    try {
        segments = new URL(rawUrl).pathname.split('/').filter((segment) => segment.length > 0);
    } catch {
        return false;
    }

    // Only the first two segments count: at most a virtual proxy comes before the file.
    const index = segments
        .slice(0, 2)
        .findIndex((segment) => segment.toLowerCase() === TEMPORARY_CONTENT_SEGMENT);

    return (
        index !== -1 &&
        segments.length > index + 1 &&
        segments.every((segment) => PLAIN_PATH_SEGMENT.test(segment))
    );
}

/**
 * Brings a user directory to the form in which two of them are compared.
 *
 * @param {unknown} userDirectory User directory.
 * @returns {string} The user directory without surrounding spaces, in upper case.
 */
function normalizeUserDirectory(userDirectory) {
    return String(userDirectory).normalize('NFKC').trim().toUpperCase();
}

/**
 * Finds the reason, if any, why Butler SOS should not sign in as a user.
 *
 * @param {{ userDirectory: string, userId: string }} identity User from the audit event.
 * @param {string[]} [allowedUserDirectories] User directories the administrator allows. When the
 *   setting is absent, every directory but Qlik Sense's own is allowed.
 * @returns {string | null} The reason, worded to follow "but" in a log message, or null when the
 *   user is allowed.
 */
export function findUserTicketRefusal({ userDirectory, userId }, allowedUserDirectories) {
    if (INVISIBLE_CHARACTER.test(userDirectory) || INVISIBLE_CHARACTER.test(userId)) {
        return 'the payload context user contains invisible characters';
    }

    const directory = normalizeUserDirectory(userDirectory);
    if (directory === INTERNAL_USER_DIRECTORY) {
        return `the payload context user is in the user directory ${INTERNAL_USER_DIRECTORY}, which holds Qlik Sense's own service accounts`;
    }

    if (allowedUserDirectories === undefined) return null;

    const isListed =
        Array.isArray(allowedUserDirectories) &&
        allowedUserDirectories.some((allowed) => normalizeUserDirectory(allowed) === directory);

    return isListed
        ? null
        : "the payload context user's directory is not in auth.userTicket.allowedUserDirectories";
}
