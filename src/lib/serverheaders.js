import globals from '../globals.js';
import { logError } from './log-error.js';

/**
 * Extracts HTTP headers from a server configuration object.
 *
 * This function processes a server configuration object and extracts any custom HTTP headers
 * defined in the server's headers property. These headers can be used when making API requests
 * to the server.
 *
 * @param {object} server - Server configuration object
 * @param {string} server.serverName - Name of the server
 * @param {object} [server.headers] - Optional HTTP headers to use with this server
 * @returns {object | Array} Object with all headers if successful, empty array on error
 */
export function getServerHeaders(server) {
    try {
        const headers = {};

        // Check if there are any headers for this server that should be added
        if (Object.prototype.hasOwnProperty.call(server, 'headers') && server.headers !== null) {
            // Loop over all headers defined for the current server.
            // Log the header names only: these headers usually authenticate to Qlik Sense, so
            // their values are credentials (#1546).
            Object.entries(server.headers).forEach(([key, value]) => {
                globals.logger.debug(`SERVERHEADERS: Found header: ${key}`);

                headers[key] = value;
            });
        }
        globals.logger.debug(
            `SERVERTAGS: Additional headers for server ${server.serverName} (values are not logged): ${JSON.stringify(
                Object.keys(headers)
            )}`
        );

        return headers;
    } catch (err) {
        logError('SERVERTAGS', err);
        return [];
    }
}

/**
 * Makes a copy of a server's config entry that is safe to write to the log (#1546).
 *
 * The entry's custom headers usually authenticate to Qlik Sense, so their values are
 * credentials. The copy lists the header names in their place, and keeps everything else. The
 * entry itself is not changed, and the function never throws: anything that is not an object
 * with headers is returned as it is.
 *
 * @param {object} server - A server from `Butler-SOS.serversToMonitor.servers`
 * @returns {object} The server entry, with the header names in place of the headers
 */
export function serverForLog(server) {
    if (server === null || typeof server !== 'object') return server;

    const { headers } = server;
    if (headers === null || typeof headers !== 'object') return server;

    return { ...server, headers: Object.keys(headers) };
}
