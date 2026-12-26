/**
 * Reads `allowedImageDownloadHosts`, the list of servers that audit screenshots may be downloaded
 * from.
 *
 * An entry is a host name or IP address, optionally with a port: `qlik.example.com` or
 * `qlik.example.com:4747`. An entry with a port is for that port only.
 */

/** A host, or an IPv6 address in brackets, and an optional port. */
const HOST_ENTRY = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/;

/** Ports that a URL uses when it names none. */
const DEFAULT_PORTS = { 'https:': 443, 'http:': 80 };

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
