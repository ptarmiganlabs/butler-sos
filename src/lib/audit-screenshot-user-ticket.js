/**
 * Decides whether Butler SOS may sign in to Qlik Sense as the user in an audit event, to fetch
 * the screenshot in that event (`auth.mode: userTicket`).
 *
 * Butler SOS signs in only to fetch a temporary image, over https, from a port that the
 * administrator allows. It never signs in as one of Qlik Sense's own accounts, and only as users
 * in the directories that the administrator lists, if there is a list.
 */

import { getPort, isPortListed } from './audit-screenshot-hosts.js';

/** Paths, as segments, under which Qlik Sense serves temporary files, such as exported images. */
const TEMPORARY_CONTENT_PATHS = [['tempcontent'], ['api', 'v1', 'tempcontent']];

/** Port for https, which needs no entry of its own in `allowedImageDownloadHosts`. */
const HTTPS_PORT = 443;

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
 * (`/tempcontent/...` or `/api/v1/tempcontent/...`) or a named one, whose name then comes first.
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

    if (!segments.every((segment) => PLAIN_PATH_SEGMENT.test(segment))) return false;

    /**
     * Checks whether the URL has a file under a path, after a number of other segments.
     *
     * @param {string[]} path The path, as segments.
     * @param {number} start How many segments come before it.
     * @returns {boolean} True when it has.
     */
    const hasFileUnder = (path, start) =>
        segments.length > start + path.length &&
        path.every((segment, index) => segments[start + index].toLowerCase() === segment);

    // At most a virtual proxy comes before the path.
    return TEMPORARY_CONTENT_PATHS.some((path) => hasFileUnder(path, 0) || hasFileUnder(path, 1));
}

/**
 * Finds the reason, if any, why Butler SOS should not send a user's ticket or session to a URL.
 *
 * @param {URL} url URL of the screenshot, or one that Butler SOS is redirected to.
 * @param {import('./audit-screenshot-hosts.js').AllowedHost[]} allowedHosts Hosts that the
 *   administrator allows. Whether the URL's host is one of them is checked elsewhere.
 * @returns {string | null} The reason, worded to follow "the URL" in a log message, or null when
 *   the URL is allowed.
 */
export function findUserTicketUrlRefusal(url, allowedHosts) {
    if (!isTemporaryContentUrl(url.href)) return 'is not for a temporary image in Qlik Sense';
    if (url.protocol !== 'https:') return 'does not start with https';
    if (getPort(url) !== HTTPS_PORT && !isPortListed(url, allowedHosts)) {
        return `uses port ${getPort(url)}, which allowedImageDownloadHosts does not list for that host`;
    }
    return null;
}

/**
 * Checks whether a user directory is Qlik Sense's own, also when it is written in letters that
 * only look different, such as full-width ones.
 *
 * @param {string} userDirectory User directory.
 * @returns {boolean} True when it is.
 */
function isInternalUserDirectory(userDirectory) {
    return userDirectory.normalize('NFKC').trim().toUpperCase() === INTERNAL_USER_DIRECTORY;
}

/**
 * Checks whether two user directories are the same, apart from capital and small letters.
 *
 * Both forms are compared because either one alone makes some different letters equal. In upper
 * case, for example, `ß` becomes `SS`.
 *
 * @param {string} first A user directory.
 * @param {string} second Another one.
 * @returns {boolean} True when they are the same.
 */
function isSameUserDirectory(first, second) {
    return (
        first.toUpperCase() === second.toUpperCase() && first.toLowerCase() === second.toLowerCase()
    );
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

    if (isInternalUserDirectory(userDirectory)) {
        return `the payload context user is in the user directory ${INTERNAL_USER_DIRECTORY}, which holds Qlik Sense's own service accounts`;
    }

    if (allowedUserDirectories === undefined) return null;

    const isListed =
        Array.isArray(allowedUserDirectories) &&
        allowedUserDirectories.some((allowed) =>
            isSameUserDirectory(allowed.trim(), userDirectory)
        );

    return isListed
        ? null
        : "the payload context user's directory is not in auth.userTicket.allowedUserDirectories";
}
