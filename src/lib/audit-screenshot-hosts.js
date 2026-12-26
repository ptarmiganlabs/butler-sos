/**
 * Reads `allowedImageDownloadHosts`, the list of servers that audit screenshots may be downloaded
 * from, and decides which of their addresses may get a Qlik Sense ticket or session.
 *
 * An entry is a host name or IP address, optionally with a port: `qlik.example.com` or
 * `qlik.example.com:4747`. An entry with a port is for that port only.
 */

/** A host, or an IPv6 address in brackets, and an optional port. */
const HOST_ENTRY = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/;

/** Ports that a URL uses when it names none. */
const DEFAULT_PORTS = { 'https:': 443, 'http:': 80 };

/** Port for https, which needs no entry of its own to get a ticket or session. */
const HTTPS_PORT = 443;

/**
 * An entry of `allowedImageDownloadHosts`.
 *
 * @typedef {object} AllowedHost
 * @property {string} hostname Host name or IP address, in lower case.
 * @property {number | null} port The only port that the entry is for, or null when it names none.
 */

/**
 * Reads the list of allowed hosts from the config.
 *
 * @param {unknown} hosts Value of `allowedImageDownloadHosts`.
 * @returns {AllowedHost[]} The entries. Empty when there is no list.
 */
export function parseAllowedHosts(hosts) {
    if (!Array.isArray(hosts)) return [];

    return hosts
        .filter((host) => typeof host === 'string' && host.trim().length > 0)
        .map((host) => {
            const text = host.trim().toLowerCase();
            const [, hostname = text, port] = HOST_ENTRY.exec(text) ?? [];
            return { hostname, port: port === undefined ? null : Number(port) };
        });
}

/**
 * Gives the port that a URL uses.
 *
 * @param {URL} url An http or https URL.
 * @returns {number} The port.
 */
export function getPort(url) {
    return url.port === '' ? DEFAULT_PORTS[url.protocol] : Number(url.port);
}

/**
 * Checks whether the list allows downloads from the server in a URL.
 *
 * @param {URL} url An http or https URL.
 * @param {AllowedHost[]} allowedHosts The allowed hosts.
 * @returns {boolean} True when an entry has the URL's host, and its port or none.
 */
export function isHostAllowed(url, allowedHosts) {
    const hostname = url.hostname.toLowerCase();
    return allowedHosts.some(
        (allowed) =>
            allowed.hostname === hostname &&
            (allowed.port === null || allowed.port === getPort(url))
    );
}

/**
 * Checks whether the list names both the host and the port in a URL.
 *
 * @param {URL} url An http or https URL.
 * @param {AllowedHost[]} allowedHosts The allowed hosts.
 * @returns {boolean} True when an entry has the URL's host and port.
 */
export function isPortListed(url, allowedHosts) {
    const hostname = url.hostname.toLowerCase();
    return allowedHosts.some(
        (allowed) => allowed.hostname === hostname && allowed.port === getPort(url)
    );
}

/**
 * Finds the reason, if any, why Butler SOS should not send a Qlik Sense ticket or session to a URL.
 *
 * @param {URL} url URL of the screenshot, or one that Butler SOS is redirected to.
 * @param {AllowedHost[]} allowedHosts The allowed hosts. Whether the URL's host is one of them is
 *   checked elsewhere.
 * @returns {string | null} The reason, worded to follow "the URL" in a log message, or null when
 *   the URL is allowed.
 */
export function findTicketUrlRefusal(url, allowedHosts) {
    if (url.protocol !== 'https:') return 'does not start with https';
    if (getPort(url) !== HTTPS_PORT && !isPortListed(url, allowedHosts)) {
        return `uses port ${getPort(url)}, which allowedImageDownloadHosts does not list for that host`;
    }
    return null;
}
