import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import { DateTime } from 'luxon';
import setCookieParser from 'set-cookie-parser';

import pngjs from 'pngjs';

import globals from '../globals.js';
import {
    deleteCachedScreenshotSession,
    getCachedScreenshotSession,
    isScreenshotSessionCacheEnabled,
    setCachedScreenshotSession,
} from './audit-screenshot-session-cache.js';
import { createCertificateOptions, getCertificates } from './cert-utils.js';
import {
    addTextHeaderToPng,
    assertDecodable,
    PngNotDecodedError,
    readPngHeader,
} from './audit-screenshot-metadata-image.js';
import {
    findTicketUrlRefusal,
    isHostAllowed,
    parseAllowedHosts,
} from './audit-screenshot-hosts.js';
import { findUserTicketRefusal, findUserTicketUrlRefusal } from './audit-screenshot-user-ticket.js';
import { escapeControlCharacters } from './util/log-text.js';
import { extractVirtualProxyFromSessionCookieName } from './util/qlik-session-utils.js';
import { parseQlikUserIdentity } from './util/user-identity.js';

const { PNG } = pngjs;
const MAX_SCREENSHOT_REDIRECTS = 5;

/** How many times a screenshot is downloaded, or a received one stored, before giving up. */
const MAX_SCREENSHOT_ATTEMPTS = 3;

/** Wait before the second attempt; it doubles for each one after that. */
const SCREENSHOT_RETRY_BASE_DELAY_MS = 500;

/**
 * Minimal logger interface used by this module.
 *
 * @typedef {object} Logger
 * @property {(msg: string) => void} [debug] Logs debug messages.
 * @property {(msg: string) => void} info Logs informational messages.
 * @property {(msg: string) => void} warn Logs warning messages.
 * @property {(msg: string) => void} error Logs error messages.
 */

/**
 * Envelope metadata included with audit events.
 *
 * The fields are used to build deterministic filenames.
 *
 * @typedef {object} AuditEventEnvelope
 * @property {string} [timestamp] ISO-8601 timestamp (UTC recommended).
 * @property {string} [eventId] Unique event identifier.
 * @property {string} [correlationId] Correlation identifier used to link related events.
 */

/**
 * Flat-file screenshot storage target.
 *
 * @typedef {object} ScreenshotStorageTarget
 * @property {boolean} enable Whether to store screenshots for this target.
 * @property {'flat'} type Storage target type.
 * @property {string} directory Target directory where screenshots are written.
 */

/**
 * Qlik Sense QPS ticket request configuration.
 *
 * @typedef {object} QpsTicketConfig
 * @property {string} host QPS hostname.
 * @property {number} port QPS port.
 * @property {string} userDirectory Qlik user directory (e.g. "LAB").
 * @property {string} userId Qlik user id (e.g. "butler-sos").
 * @property {string} [virtualProxy] Optional virtual proxy prefix/name for the QPS ticket endpoint.
 * @property {number} [ticketTimeoutMs] Request timeout for the QPS ticket call in milliseconds.
 */

/**
 * Screenshot authentication configuration.
 *
 * - `none`: fetch the screenshot URL as-is.
 * - `qpsTicket`: obtain a QPS ticket using mutual TLS and add `qlikTicket=<ticket>` to the URL.
 * - `userTicket`: obtain a QPS ticket for the user from the audit event context.
 *
 * @typedef {object} ScreenshotAuthConfig
 * @property {'none'|'qpsTicket'|'userTicket'} [mode] Authentication mode (defaults to `none`).
 * @property {QpsTicketConfig} [qps] QPS ticket settings (required for ticket modes).
 * @property {{ allowedUserDirectories?: string[] }} [userTicket] Limits on whom `userTicket` signs in as.
 * @property {{ enable?: boolean, ttlSeconds?: number, maxEntries?: number }} [sessionCache] Optional session cookie cache settings.
 */

/**
 * @typedef {object} ScreenshotDownloadConfig
 * @property {boolean} enable Whether screenshot downloads are enabled.
 * @property {number} [downloadTimeoutMs] Timeout for the screenshot download request in milliseconds.
 * @property {ScreenshotAuthConfig} [auth] Screenshot authentication options.
 * @property {ScreenshotImageMetadataConfig} [addInImageMetadata] Optional metadata header rendered into PNG screenshots.
 * @property {ScreenshotStorageTarget[] | null} [storageTargets] Where to store downloaded screenshots.
 * @property {string[] | null} [allowedImageDownloadHosts] Hosts, each with or without a port, allowed for screenshot downloads and redirects.
 */

/**
 * Controls which metadata fields are rendered into the screenshot image.
 *
 * When `date` is enabled, two lines are rendered: UTC and server-local.
 *
 * @typedef {object} ScreenshotImageMetadataConfig
 * @property {boolean} [date] Render date lines (UTC and server-local).
 * @property {boolean} [eventId] Render envelope event id.
 * @property {boolean} [correlationId] Render envelope correlation id.
 * @property {boolean} [selectionTxnId] Render selection transaction id (payload.event.selectionTxnId).
 * @property {boolean} [user] Render the full user identity string (often `DOMAIN\\user`).
 * @property {boolean} [appId] Render app id.
 * @property {boolean} [appName] Render app name.
 * @property {boolean} [sheetName] Render sheet name.
 */

/**
 * Generates an XRF key used by Qlik APIs (16 characters).
 *
 * @returns {string} 16-character XRF key.
 */
function generateXrfkey() {
    return crypto.randomBytes(8).toString('hex');
}

/**
 * Creates an HTTPS agent configured with the globally configured Qlik client certificates.
 *
 * TLS server certificate verification is controlled via `Butler-SOS.serversToMonitor.rejectUnauthorized`.
 *
 * @returns {https.Agent} HTTPS agent for mutual TLS.
 */
function createQlikMutualTlsAgent() {
    const options = createCertificateOptions();
    const cert = getCertificates(options);

    return new https.Agent({
        cert: cert.cert,
        key: cert.key,
        ca: cert.ca,
        passphrase: options.CertificatePassphrase,
        rejectUnauthorized: globals.config.get('Butler-SOS.serversToMonitor.rejectUnauthorized'),
    });
}

/**
 * Requests a QPS ticket for a given user.
 *
 * Uses mutual TLS based on the global certificate configuration.
 *
 * @param {QpsTicketConfig} qps QPS ticket request settings.
 * @param {Logger} logger Logger.
 * @returns {Promise<string>} The QPS ticket.
 * @throws {Error} If the request fails or the response does not include a `Ticket` field.
 */
async function requestQpsTicket(qps, logger) {
    const xrfkey = generateXrfkey();
    const httpsAgent = createQlikMutualTlsAgent();
    const timeoutMs =
        typeof qps.ticketTimeoutMs === 'number' && qps.ticketTimeoutMs > 0
            ? qps.ticketTimeoutMs
            : 5000;
    const virtualProxy = normalizeVirtualProxyName(qps.virtualProxy);
    if (virtualProxy === null) {
        throw new Error(`Invalid QPS virtual proxy value: ${qps.virtualProxy}`);
    }

    const qpsPath = virtualProxy ? `/qps/${virtualProxy}/ticket` : '/qps/ticket';

    const url = `https://${qps.host}:${qps.port}${qpsPath}?Xrfkey=${xrfkey}`;

    debugLog(
        logger,
        `AUDIT API: Requesting QPS ticket qpsHost=${qps.host} qpsPort=${qps.port} qpsPath=${qpsPath} userDirectory=${qps.userDirectory} userId=${qps.userId} timeoutMs=${timeoutMs}`
    );

    const requestSettings = {
        url,
        method: 'post',
        headers: {
            'Content-Type': 'application/json',
            'X-Qlik-Xrfkey': xrfkey,
        },
        data: {
            UserDirectory: qps.userDirectory,
            UserId: qps.userId,
        },
        httpsAgent,
        timeout: timeoutMs,
        maxRedirects: 5,
    };

    const response = await axios.request(requestSettings);
    const ticket = response?.data?.Ticket;

    debugLog(
        logger,
        `AUDIT API: QPS ticket response status=${response?.status ?? 'n/a'} ticketPresent=${
            typeof ticket === 'string' && ticket.length > 0
        } ticketLength=${typeof ticket === 'string' ? ticket.length : 0}`
    );

    if (typeof ticket !== 'string' || ticket.length === 0) {
        logger.warn(
            `AUDIT API: QPS ticket response missing Ticket field. url=${url} status=${response?.status}`
        );
        throw new Error('QPS ticket response missing Ticket');
    }

    return ticket;
}

/**
 * Deletes a Qlik Sense session.
 *
 * @param {object} qps QPS settings.
 * @param {string} cookieName The name of the session cookie.
 * @param {string} sessionId The session ID to delete.
 * @param {Logger} logger Logger.
 */
async function deleteQpsSession(qps, cookieName, sessionId, logger) {
    if (!sessionId || !cookieName) return;

    try {
        const xrfkey = generateXrfkey();
        const httpsAgent = createQlikMutualTlsAgent();
        const vp = extractVirtualProxyFromSessionCookieName(cookieName);

        // Endpoint to delete a specific session: /qps/{vp}/session/{id}
        const vpPath = vp ? `${vp}/` : '';
        const url = `https://${qps.host}:${qps.port}/qps/${vpPath}session/${sessionId}?Xrfkey=${xrfkey}`;

        debugLog(
            logger,
            `AUDIT API: Deleting QPS session qpsHost=${qps.host} qpsPort=${qps.port} virtualProxy=${
                vp || '(default)'
            } cookieName=${cookieName} sessionIdLength=${sessionId.length} url=${url.replace(
                sessionId,
                '[session-id-redacted]'
            )}`
        );

        await axios.request({
            url,
            method: 'delete',
            headers: { 'X-Qlik-Xrfkey': xrfkey },
            httpsAgent,
            timeout: 5000,
        });

        if (typeof logger.verbose === 'function') {
            logger.verbose(
                `AUDIT API: Successfully deleted QPS session virtualProxy="${vp}" cookieName=${cookieName} sessionIdLength=${sessionId.length}`
            );
        } else {
            debugLog(
                logger,
                `AUDIT API: Successfully deleted QPS session virtualProxy="${vp}" cookieName=${cookieName} sessionIdLength=${sessionId.length}`
            );
        }
    } catch (err) {
        logger.warn(
            `AUDIT API: Failed to delete QPS session cookieName=${cookieName} sessionIdLength=${sessionId.length} error=${err.message}`
        );
    }
}

/**
 * Returns a new URL string with `qlikTicket` query param set.
 *
 * @param {string} rawUrl Original screenshot URL.
 * @param {string} ticket Qlik ticket.
 * @returns {string} Updated URL.
 */
function withQlikTicket(rawUrl, ticket) {
    const u = new URL(rawUrl);
    u.searchParams.set('qlikTicket', ticket);
    return u.toString();
}

/**
 * Normalizes a virtual proxy name/prefix for QPS endpoint construction.
 *
 * @param {unknown} value Candidate virtual proxy value.
 * @returns {string | null} Empty string for default proxy, normalized name, or null for invalid input.
 */
function normalizeVirtualProxyName(value) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return null;

    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed === '/') return '';

    const normalized = trimmed.replace(/^\/+|\/+$/g, '');
    if (normalized.length === 0) return '';

    return /^[A-Za-z0-9._~-]+$/.test(normalized) ? normalized : null;
}

/**
 * Extracts a virtual proxy prefix from a Qlik Sense URL path when present.
 *
 * @param {string} rawUrl Candidate screenshot URL.
 * @returns {string | null} Virtual proxy name, empty string for the default proxy, or null for invalid input.
 */
function extractVirtualProxyFromQlikUrl(rawUrl) {
    try {
        const parsedUrl = new URL(rawUrl);
        const segments = parsedUrl.pathname
            .split('/')
            .map((segment) => segment.trim())
            .filter((segment) => segment.length > 0);

        if (segments.length === 0) return '';

        const first = segments[0].toLowerCase();
        if (first === 'qps') {
            const qpsSecondSegment = normalizeVirtualProxyName(segments[1]);
            if (!qpsSecondSegment || ['ticket', 'session'].includes(qpsSecondSegment)) return '';
            return qpsSecondSegment;
        }

        const defaultProxySegments = new Set([
            'api',
            'hub',
            'printing',
            'resources',
            'sense',
            'tempcontent',
        ]);

        if (defaultProxySegments.has(first)) return '';

        const virtualProxy = normalizeVirtualProxyName(segments[0]);
        return virtualProxy;
    } catch {
        return null;
    }
}

/**
 * Resolves the virtual proxy for a user-ticket request from the screenshot URL.
 *
 * @param {object} params Resolution parameters.
 * @param {string} params.screenshotUrl Original screenshot URL.
 * @returns {string | null} Normalized virtual proxy name, empty string for default, or null when invalid.
 */
function resolveUserTicketVirtualProxy({ screenshotUrl }) {
    return extractVirtualProxyFromQlikUrl(screenshotUrl);
}

/**
 * Extracts relevant context from an audit envelope for logging.
 *
 * This function is defensive: it treats the envelope as untrusted input and
 * only pulls a small set of known fields.
 *
 * @param {unknown} envelope Raw audit event envelope.
 * @returns {AuditContext} Extracted context values suitable for logging.
 */
function extractAuditContext(envelope) {
    const env = envelope && typeof envelope === 'object' ? envelope : null;
    const payload = env && 'payload' in env ? env.payload : null;
    const payloadObj = payload && typeof payload === 'object' ? payload : null;
    const ctx = payloadObj && 'context' in payloadObj ? payloadObj.context : null;
    const ctxObj = ctx && typeof ctx === 'object' ? ctx : null;
    const event = payloadObj && 'event' in payloadObj ? payloadObj.event : null;
    const eventObj = event && typeof event === 'object' ? event : null;

    /**
     * Reads a non-empty string field from a potentially untrusted object.
     *
     * @param {unknown} o Candidate object.
     * @param {string} k Field name.
     * @returns {string | undefined} Field value if present and non-empty.
     */
    const readString = (o, k) => {
        if (!o || typeof o !== 'object') return undefined;
        const v = o[k];
        return typeof v === 'string' && v.length > 0 ? v : undefined;
    };

    /**
     * Reads a finite number field from a potentially untrusted object.
     *
     * @param {unknown} o Candidate object.
     * @param {string} k Field name.
     * @returns {number | undefined} Field value if present and finite.
     */
    const readNumber = (o, k) => {
        if (!o || typeof o !== 'object') return undefined;
        const v = o[k];
        return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    };

    return {
        eventId: readString(env, 'eventId'),
        correlationId: readString(env, 'correlationId'),
        timestamp: readString(env, 'timestamp'),
        type: readString(env, 'type'),
        user: readString(ctxObj, 'user'),
        appId: readString(ctxObj, 'appId'),
        appName: readString(ctxObj, 'appName'),
        sheetId: readString(ctxObj, 'sheetId'),
        sheetName: readString(ctxObj, 'sheetName'),
        objectId: readString(eventObj, 'objectId'),
        objectName: readString(eventObj, 'objectName'),
        objectType: readString(eventObj, 'objectType'),
        viewingDuration: readNumber(eventObj, 'duration'),
        screenshotFormat: readString(eventObj, 'format'),
        screenshotWidth: readNumber(eventObj, 'width'),
        screenshotHeight: readNumber(eventObj, 'height'),
    };
}

/**
 * Extracted audit context used for log enrichment.
 *
 * @typedef {object} AuditContext
 * @property {string} [eventId] Event identifier.
 * @property {string} [correlationId] Correlation identifier.
 * @property {string} [timestamp] ISO-8601 timestamp.
 * @property {string} [type] Event type.
 * @property {string} [user] User identifier.
 * @property {string} [appId] Qlik Sense app identifier.
 * @property {string} [appName] Qlik Sense app name.
 * @property {string} [sheetId] Sheet identifier.
 * @property {string} [sheetName] Sheet name.
 * @property {string} [objectId] Object identifier.
 * @property {string} [objectName] Object name.
 * @property {string} [objectType] Object type.
 * @property {number} [viewingDuration] Duration the object was in view (ms).
 * @property {string} [screenshotFormat] Screenshot format (e.g. png/jpg).
 * @property {number} [screenshotWidth] Screenshot width in pixels.
 * @property {number} [screenshotHeight] Screenshot height in pixels.
 */

/**
 * Converts a context object into a compact `k=v` string.
 *
 * Empty/undefined values are omitted. The values come from the audit event, so control characters
 * in them are escaped.
 *
 * @param {Record<string, unknown>} context Context values to serialize.
 * @returns {string} Space-separated `k=v` pairs.
 */
function formatContextForLog(context) {
    if (!context || typeof context !== 'object') return '';

    const parts = [];
    for (const [key, value] of Object.entries(context)) {
        if (value === undefined || value === null || value === '') continue;
        parts.push(`${key}=${escapeControlCharacters(value)}`);
    }
    return parts.join(' ');
}

/**
 * Returns true if an HTTP status is likely transient and worth retrying.
 *
 * @param {number} status HTTP status code.
 * @returns {boolean} True if the status should be retried.
 */
function isRetryableHttpStatus(status) {
    return [404, 408, 425, 429, 500, 502, 503, 504].includes(status);
}

/**
 * Returns true when a cached session likely became invalid or unauthorized.
 *
 * @param {number} status HTTP status code.
 * @returns {boolean} True when the cached session should be evicted.
 */
function isCachedSessionAuthFailure(status) {
    return status === 401 || status === 403;
}

/**
 * Sleep helper used for retry backoff.
 *
 * @param {number} ms Delay in milliseconds.
 * @returns {Promise<void>} Resolves after the delay.
 */
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Builds a richer error string for axios errors.
 *
 * @param {unknown} err Error thrown by axios or other code.
 * @returns {string} Human-readable error summary.
 */
function formatAxiosError(err) {
    if (axios.isAxiosError && axios.isAxiosError(err)) {
        const status = err.response?.status;
        const code = err.code;
        const message = err.message;
        return `AxiosError message='${message}' code=${code || 'n/a'} status=${
            typeof status === 'number' ? status : 'n/a'
        }`;
    }

    if (err instanceof Error) {
        return `${err.name} message='${err.message}'`;
    }

    return String(err);
}

/**
 * Writes a debug message when the provided logger supports debug logging.
 *
 * @param {Logger} logger Logger.
 * @param {string} message Message to log.
 */
function debugLog(logger, message) {
    if (logger && typeof logger.debug === 'function') {
        logger.debug(message);
    }
}

/**
 * Reports whether debug-level diagnostics should be produced.
 *
 * Use this to guard work that only exists to feed a debug log — writing a debug image,
 * scanning a buffer to compute a value that is only ever logged. `debugLog` alone is not
 * enough for those: it suppresses the *message* but the caller has already paid for the
 * argument. Mirrors the `isLevelEnabled('debug')` guard used in `audit-events-api.js`.
 *
 * Falls back to false when the logger cannot answer, so a test double or a partially
 * initialised logger silently disables diagnostics rather than enabling them.
 *
 * @param {Logger} logger Logger.
 * @returns {boolean} True when the logger is emitting at debug level or below.
 */
function isDebugEnabled(logger) {
    return typeof logger?.isLevelEnabled === 'function' && logger.isLevelEnabled('debug') === true;
}

/**
 * Returns a copy of a crop rectangle with every geometry field floored to a whole pixel.
 *
 * The AJV `crop` sub-schema bounds these values but deliberately accepts fractional ones,
 * because browser geometry is fractional and rejecting it would drop real screenshots. This
 * is the other half of that decision: fractional offsets are meaningless once they reach
 * `Buffer.copy` and `new PNG({ width, height })`, so they are squared off here, at the only
 * place that actually does arithmetic with them.
 *
 * Non-numeric and negative values floor to 0 rather than propagating: the caller has already
 * checked that width and height are positive numbers, and the branch guards below treat 0 as
 * "this step does not apply".
 *
 * @param {object} crop - Crop rectangle as received from the browser extension.
 * @returns {object} Crop rectangle with whole-pixel geometry.
 */
function normalizeCrop(crop) {
    /**
     * Floors one field to a non-negative whole number of pixels.
     *
     * @param {unknown} value - Raw field value.
     * @returns {number} Floored, non-negative value; 0 when not a finite number.
     */
    const toPixels = (value) =>
        typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

    return {
        ...crop,
        top: toPixels(crop.top),
        left: toPixels(crop.left),
        width: toPixels(crop.width),
        height: toPixels(crop.height),
        scrollTop: toPixels(crop.scrollTop),
        scrollAreaOffsetY: toPixels(crop.scrollAreaOffsetY),
        renderingOverflow: toPixels(crop.renderingOverflow),
    };
}

/**
 * Returns a URL string with any qlikTicket query value redacted.
 *
 * @param {string} rawUrl URL to redact.
 * @returns {string} Redacted URL, or the original string if parsing fails.
 */
function redactQlikTicketInUrl(rawUrl) {
    try {
        const u = new URL(rawUrl);
        if (u.searchParams.has('qlikTicket')) {
            u.searchParams.set('qlikTicket', '[redacted]');
        }
        return u.toString();
    } catch {
        return rawUrl;
    }
}

/**
 * Builds a compact URL summary for debug logging.
 *
 * @param {string} rawUrl URL to summarize.
 * @returns {string} URL summary without sensitive query values.
 */
function summarizeUrlForDebug(rawUrl) {
    try {
        const u = new URL(rawUrl);
        const queryKeys = Array.from(u.searchParams.keys()).join(',') || 'none';
        return `origin=${u.origin} path=${u.pathname} queryKeys=${queryKeys} serverNodeId=${
            u.searchParams.get('serverNodeId') || 'n/a'
        } hasQlikTicket=${u.searchParams.has('qlikTicket')}`;
    } catch {
        return 'invalidUrl=true';
    }
}

/**
 * Builds a safe summary of a screenshot session for operational logs.
 *
 * @param {{ host?: string, port?: string|number, virtualProxy?: string }} qps QPS settings.
 * @param {{ name?: string, value?: string }} sessionCookie Session cookie.
 * @returns {string} Safe session summary.
 */
function summarizeScreenshotSessionForLog(qps, sessionCookie) {
    const virtualProxy = normalizeVirtualProxyName(qps?.virtualProxy);

    return `qpsHost=${qps?.host || 'n/a'} qpsPort=${qps?.port || 'n/a'} virtualProxy=${
        virtualProxy === null ? 'invalid' : virtualProxy || '(default)'
    } cookieName=${sessionCookie?.name || 'n/a'} sessionIdLength=${sessionCookie?.value?.length || 0}`;
}

/**
 * Counts Set-Cookie headers in an axios response.
 *
 * @param {unknown} setCookieHeader Set-Cookie header value.
 * @returns {number} Number of Set-Cookie header entries.
 */
function countSetCookieHeaders(setCookieHeader) {
    if (Array.isArray(setCookieHeader)) return setCookieHeader.length;
    if (typeof setCookieHeader === 'string' && setCookieHeader.length > 0) return 1;
    return 0;
}

/**
 * Returns a response header value using case-insensitive lookup.
 *
 * @param {Record<string, unknown> | null | undefined} headers Response headers.
 * @param {string} name Header name.
 * @returns {string | null} Header value, or null when absent.
 */
function getHeaderValue(headers, name) {
    if (!headers || typeof headers !== 'object') return null;

    const expectedName = name.toLowerCase();
    for (const [headerName, value] of Object.entries(headers)) {
        if (headerName.toLowerCase() !== expectedName) continue;
        if (Array.isArray(value)) return value.length > 0 ? String(value[0]) : null;
        if (value === undefined || value === null) return null;
        return String(value);
    }

    return null;
}

/**
 * Finds the reason, if any, why Butler SOS should not download from a URL with the ticket or
 * session that it uses in an authentication mode.
 *
 * @param {string} authMode Screenshot authentication mode.
 * @param {URL} url URL of the screenshot, or one that Butler SOS is redirected to.
 * @param {import('./audit-screenshot-hosts.js').AllowedHost[]} allowedHosts Explicit allowed hosts.
 * @returns {string | null} The reason, worded to follow "the URL" in a log message, or null when
 *   the URL is allowed.
 */
function findSignInUrlRefusal(authMode, url, allowedHosts) {
    if (authMode === 'userTicket') return findUserTicketUrlRefusal(url, allowedHosts);
    if (authMode === 'qpsTicket') return findTicketUrlRefusal(url, allowedHosts);
    return null;
}

/**
 * Returns whether a screenshot download host is allowed.
 *
 * If an explicit host allow-list is supplied, redirects must stay inside that
 * allow-list. Direct calls without an allow-list fall back to same-host only.
 *
 * @param {URL} url Candidate URL.
 * @param {import('./audit-screenshot-hosts.js').AllowedHost[]} allowedHosts Explicit allowed hosts.
 * @param {string} fallbackHostname Hostname allowed when no explicit list exists.
 * @param {boolean} hasExplicitAllowedHosts Whether an explicit allow-list was supplied.
 * @returns {boolean} True when the URL's host is allowed.
 */
function isScreenshotDownloadHostAllowed(
    url,
    allowedHosts,
    fallbackHostname,
    hasExplicitAllowedHosts
) {
    if (hasExplicitAllowedHosts) return isHostAllowed(url, allowedHosts);
    return url.hostname.toLowerCase() === fallbackHostname.toLowerCase();
}

/**
 * Returns true when an HTTP response is a redirect handled manually by the downloader.
 *
 * @param {number} status HTTP status code.
 * @returns {boolean} True when the status is a redirect.
 */
function isRedirectHttpStatus(status) {
    return [301, 302, 303, 307, 308].includes(status);
}

/**
 * Resolves a redirect Location value against the current download URL.
 *
 * @param {string} location Redirect Location header value.
 * @param {string} currentUrl Current download URL.
 * @returns {URL} Resolved redirect URL.
 */
function resolveRedirectUrl(location, currentUrl) {
    return new URL(location, currentUrl);
}

/**
 * Adds or replaces a cookie in a Cookie header value.
 *
 * @param {string | null} existingHeader Existing Cookie header value.
 * @param {string} cookieName Cookie name.
 * @param {string} cookieValue Cookie value.
 * @returns {string} Updated Cookie header value.
 */
function mergeCookieHeader(existingHeader, cookieName, cookieValue) {
    const replacement = `${cookieName}=${cookieValue}`;
    if (!existingHeader) return replacement;

    const filteredCookies = existingHeader
        .split(';')
        .map((cookie) => cookie.trim())
        .filter((cookie) => cookie.length > 0)
        .filter((cookie) => {
            const equalsIndex = cookie.indexOf('=');
            const name = equalsIndex >= 0 ? cookie.slice(0, equalsIndex) : cookie;
            return name.toLowerCase() !== cookieName.toLowerCase();
        });

    filteredCookies.push(replacement);
    return filteredCookies.join('; ');
}

/**
 * Sanitizes a string so it is safe to use as part of a filename.
 *
 * - Non-string or empty values are mapped to the literal string `none`.
 * - Unsafe characters are replaced with `_`.
 * - Output is capped to 128 characters.
 *
 * @param {unknown} value The value to sanitize.
 * @returns {string} Sanitized filename component.
 */
function sanitizeFilenameComponent(value) {
    if (typeof value !== 'string' || value.length === 0) return 'none';
    return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);
}

/**
 * Formats an ISO timestamp into a filesystem-friendly UTC string.
 *
 * If the timestamp is missing, current time is used.
 * If parsing fails, `invalid_timestamp` is returned.
 *
 * @param {string | null | undefined} timestamp ISO-8601 timestamp.
 * @returns {string} A UTC timestamp formatted as `YYYYMMDDThhmmss.mmmZ`.
 */
function formatTimestampForFilename(timestamp) {
    const date = timestamp ? new Date(timestamp) : new Date();
    if (Number.isNaN(date.getTime())) return 'invalid_timestamp';

    /**
     * Pads a number with leading zeroes.
     *
     * @param {number} n Number to pad.
     * @param {number} [width] Target width (defaults to 2).
     * @returns {string} Padded string.
     */
    const pad = (n, width = 2) => String(n).padStart(width, '0');

    const yyyy = date.getUTCFullYear();
    const mm = pad(date.getUTCMonth() + 1);
    const dd = pad(date.getUTCDate());
    const hh = pad(date.getUTCHours());
    const mi = pad(date.getUTCMinutes());
    const ss = pad(date.getUTCSeconds());
    const ms = pad(date.getUTCMilliseconds(), 3);

    return `${yyyy}${mm}${dd}T${hh}${mi}${ss}.${ms}Z`;
}

/**
 * Maps an HTTP Content-Type value to a preferred image file extension.
 *
 * Only a small allow-list is supported; unsupported types return `null`.
 *
 * @param {string | null | undefined} contentType Content-Type header value.
 * @returns {string | null} File extension without dot (e.g. `png`), or null.
 */
function extensionFromContentType(contentType) {
    if (typeof contentType !== 'string') return null;
    const ct = contentType.split(';')[0].trim().toLowerCase();
    if (ct === 'image/png') return 'png';
    if (ct === 'image/jpeg') return 'jpg';
    if (ct === 'image/webp') return 'webp';
    if (ct === 'image/gif') return 'gif';
    return null;
}

/**
 * Normalizes a possibly-empty value into a printable metadata string.
 *
 * @param {unknown} value Candidate value.
 * @returns {string} The value if it is a non-empty string, otherwise `n/a`.
 */
function safeMetadataValue(value) {
    return typeof value === 'string' && value.length > 0 ? value : 'n/a';
}

/**
 * Formats an ISO-8601 timestamp into UTC and server-local time.
 *
 * @param {string | null | undefined} timestamp ISO-8601 timestamp.
 * @returns {{ utc: string, local: string }} Formatted timestamps.
 */
function formatTimestampUtcAndLocal(timestamp) {
    const dt =
        typeof timestamp === 'string' && timestamp.length > 0
            ? DateTime.fromISO(timestamp, { setZone: true })
            : DateTime.utc();

    if (!dt.isValid) {
        return {
            utc: 'invalid_timestamp',
            local: 'invalid_timestamp',
        };
    }

    return {
        utc: dt.toUTC().toFormat('yyyy-LL-dd HH:mm:ss'),
        local: dt.toLocal().toFormat('yyyy-LL-dd HH:mm:ss'),
    };
}

/**
 * Checks whether any metadata flag is enabled.
 *
 * @param {ScreenshotImageMetadataConfig | null | undefined} flags Metadata flags.
 * @returns {boolean} True if at least one flag is set to true.
 */
function hasAnyEnabledMetadataFlag(flags) {
    if (!flags || typeof flags !== 'object') return false;
    // The flags object might contain the 'enable' property (which is handled by the caller)
    // or the 'fields' object.
    const fields = flags.fields || flags;
    return Object.values(fields).some((v) => v === true);
}

/**
 * Builds the list of metadata lines to render into the screenshot image.
 *
 * @param {AuditEventEnvelope | null | undefined} envelope Audit envelope.
 * @param {AuditContext} auditCtx Extracted audit context.
 * @param {ScreenshotImageMetadataConfig | null | undefined} flags Metadata flags.
 * @returns {Array<{ key: string, value: string }>} Lines to render.
 */
function buildScreenshotMetadataLines(envelope, auditCtx, flags) {
    if (!hasAnyEnabledMetadataFlag(flags)) return [];

    const lines = [];
    const fields = flags.fields || flags;

    if (fields.date === true) {
        const { utc, local } = formatTimestampUtcAndLocal(envelope?.timestamp);
        lines.push({ key: 'DATE (UTC)', value: utc });
        lines.push({ key: 'DATE (LOCAL)', value: local });
    }

    if (fields.eventId === true)
        lines.push({ key: 'EVENT ID', value: safeMetadataValue(envelope?.eventId) });
    if (fields.correlationId === true)
        lines.push({ key: 'CORRELATION ID', value: safeMetadataValue(envelope?.correlationId) });
    if (fields.selectionTxnId === true)
        lines.push({
            key: 'SELECTION TXN ID',
            value: safeMetadataValue(envelope?.payload?.event?.selectionTxnId),
        });

    if (fields.user === true) {
        lines.push({ key: 'USER', value: safeMetadataValue(auditCtx?.user) });
    }

    if (fields.appId === true)
        lines.push({ key: 'APP ID', value: safeMetadataValue(auditCtx?.appId) });
    if (fields.appName === true)
        lines.push({ key: 'APP NAME', value: safeMetadataValue(auditCtx?.appName) });
    if (fields.sheetName === true)
        lines.push({ key: 'SHEET NAME', value: safeMetadataValue(auditCtx?.sheetName) });

    if (fields.viewingDuration === true) {
        const durationMs = auditCtx?.viewingDuration;
        const durationSec = typeof durationMs === 'number' ? (durationMs / 1000).toFixed(2) : 'n/a';
        lines.push({ key: 'VIEWING DURATION (s)', value: durationSec });
    }

    return lines;
}

/**
 * Builds the output filename for the metadata-enhanced screenshot image.
 *
 * @param {string} originalFilename Original screenshot filename.
 * @returns {string} Filename with `_metadata` inserted before extension.
 */
function buildMetadataFilename(originalFilename) {
    if (typeof originalFilename !== 'string' || originalFilename.length === 0) {
        return 'screenshot_metadata';
    }

    const ext = path.extname(originalFilename);
    if (!ext) return `${originalFilename}_metadata`;
    const base = originalFilename.slice(0, -ext.length);
    return `${base}_metadata${ext}`;
}

/**
 * Attempts to infer an image file extension from the URL path.
 *
 * Only a small allow-list is supported; unsupported/unknown extensions return `null`.
 * `jpeg` is normalized to `jpg`.
 *
 * @param {string} url Screenshot URL.
 * @returns {string | null} File extension without dot (e.g. `jpg`), or null.
 */
function extensionFromUrl(url) {
    try {
        const u = new URL(url);
        const ext = path.extname(u.pathname).toLowerCase().replace('.', '');
        if (!ext) return null;
        if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext))
            return ext === 'jpeg' ? 'jpg' : ext;
        return null;
    } catch {
        return null;
    }
}

/**
 * Axios `validateStatus` helper that accepts all HTTP statuses.
 *
 * This lets the caller handle non-2xx responses explicitly based on status code.
 *
 * @param {number} _status HTTP status code.
 * @returns {boolean} Always true.
 */
function acceptAllHttpStatuses(_status) {
    return true;
}

/**
 * Builds a unique filename for a screenshot.
 *
 * Required uniqueness properties:
 * - timestamp + eventId + correlationId
 *
 * If `contentType` is a supported image type, it is used to select the extension.
 * Otherwise the extension is inferred from the URL path; if that fails, `bin` is used.
 *
 * @param {AuditEventEnvelope | null | undefined} envelope Envelope metadata used to create the filename.
 * @param {string} url Screenshot URL (used to infer extension if needed).
 * @param {string | null | undefined} contentType HTTP Content-Type header value (preferred for extension selection).
 * @returns {string} Filename in the format `${timestamp}_${eventId}_${correlationId}.${ext}`.
 */
export function buildScreenshotFilename(envelope, url, contentType) {
    const ts = formatTimestampForFilename(envelope?.timestamp);
    const eventId = sanitizeFilenameComponent(envelope?.eventId);
    const correlationId = sanitizeFilenameComponent(envelope?.correlationId);

    const ext = extensionFromContentType(contentType) || extensionFromUrl(url) || 'bin';

    return `${ts}_${eventId}_${correlationId}.${ext}`;
}

/**
 * Crops a PNG image buffer to the specified rectangle.
 *
 * The Printing Service may render more rows than are visible on screen
 * (e.g. pivot tables with a virtualScroll buffer larger than the viewport).
 * The extension sends a `crop` object with the exact visible dimensions so
 * we can trim the PNG to match what the user actually sees.
 *
 * @param {Buffer} buffer - The original PNG image buffer.
 * @param {{ top: number, left: number, width: number, height: number, scrollTop?: number, scrollAreaOffsetY?: number }} crop - Crop rectangle with optional scroll metadata.
 * @param {Logger} [logger] Logger.
 * @returns {{ bytes: Buffer, decoded: { width: number, height: number, data: Buffer } | null }}
 *   `bytes` is the cropped PNG, or the original buffer if cropping was unnecessary. `decoded`
 *   is that same image already decoded, for a caller that needs pixels next — null when the
 *   header fast path returned without decoding anything.
 *
 *   Deliberately typed structurally, not as `pngjs.PNG`: `PNG.sync.read` returns pngjs's plain
 *   metaData object, which is NOT a PNG instance and has no methods, while the composite and
 *   crop branches return a real `new PNG`. Consumers may read width/height/data and nothing
 *   else — `decoded.bitblt(...)` works on some branches and throws on others.
 */
function cropPngBuffer(buffer, crop, logger) {
    // Work from whole pixels. Browser geometry is fractional -- scrollTop in particular comes
    // straight from Element.scrollTop, a double that really is fractional at non-100% zoom --
    // and fractional values have no meaning as buffer offsets or PNG dimensions. Floor here
    // rather than rejecting them upstream, which would drop legitimate screenshots.
    crop = normalizeCrop(crop);

    const debugEnabledEarly = isDebugEnabled(logger);

    // Fast path: decide from the 24-byte PNG header whether any pixel work is needed at all.
    //
    // Decoding is expensive and fully blocks the event loop. Cost scales with how well the
    // image compresses, not just its dimensions, so a single "cost at 1920x1080" figure is
    // misleading. Measured at that size: a mostly-flat sheet decodes in ~17-31 ms,
    // incompressible content in ~65-76 ms; the re-encode afterwards is roughly twice either
    // figure. A tall pivot table sits between.
    //
    // The common case is that the Printing Service rendered exactly the requested size, so
    // every branch below is skipped and the function returns the original buffer untouched.
    // Paying for a full decode to discover that is pure waste.
    //
    // The conditions mirror the branch guards below exactly: no scroll composite, no overflow
    // composite, and the standard crop's own early return. Debug mode is excluded because it
    // scans pixels, which needs the decode.
    if (!debugEnabledEarly) {
        // Nothing is decoded here, so any header that reads is safe to compare. A buffer without
        // one skips the fast path, and assertDecodable below refuses it.
        const header = readPngHeader(buffer);

        if (header !== null) {
            const scrollTopEarly = crop.scrollTop || 0;
            const scrollAreaOffsetYEarly = crop.scrollAreaOffsetY || 0;
            const wouldScrollComposite =
                scrollTopEarly > 0 &&
                scrollAreaOffsetYEarly >= 0 &&
                scrollAreaOffsetYEarly + scrollTopEarly < header.height;
            const wouldOverflowComposite = (crop.renderingOverflow || 0) > 0;
            const wouldCrop = header.width > crop.width || header.height > crop.height;

            if (!wouldScrollComposite && !wouldOverflowComposite && !wouldCrop) {
                // `decoded: null` is the honest answer: nothing was decoded, so a downstream
                // stage that needs pixels has to pay for its own decode.
                return { bytes: buffer, decoded: null };
            }
        }
    }

    // This decode blocks the event loop for its whole duration. See the cost figures on the
    // fast path above; the encode below is roughly twice as expensive again.
    //
    // An asynchronous decode via pngjs's `parse()` was tried here and reverted. pngjs reports
    // some decode failures on internal streams a caller cannot reach without depending on
    // private fields: a PNG whose IHDR overstates its height — which `PNG.sync.read` decodes
    // without complaint — left the promise unsettled and then killed the process from the
    // threadpool. Containing it needs a listener on `png._parser._filter`, and a pngjs bump
    // renaming that would silently reintroduce a process kill.
    //
    // It was also the smaller half of the problem. The encoding is what dominated: the
    // composite branches below used to encode images that the final crop then discarded, so
    // the worst case paid three encodes where one would do. Encoding lazily instead (see
    // `setSrc` / `encodedCurrent` below) took the worst-case stall at 1920x1080 from ~512 ms
    // to ~215 ms on incompressible content. An async decode would have saved a further
    // ~65-76 ms of that remainder — the decode figure quoted on the fast path above.
    //
    // The decode is also unbounded in memory, whatever the download size, so the chunk headers
    // are checked first (see assertDecodable). An image refused here throws before anything is
    // allocated for its pixels, and the caller stores it uncropped.
    assertDecodable(buffer, 'cropPngBuffer');
    let src = PNG.sync.read(buffer);

    // A valid encoding of the CURRENT `src`, or null if there isn't one yet.
    //
    // Seeded with the caller's own bytes, which really are an encoding of what was just
    // decoded from them. That is what makes the no-composite case free: the early return
    // below hands `buffer` straight back rather than burning an encode to produce different
    // bytes for identical pixels. Seeding also avoids holding the original decode alive as a
    // separate identity anchor, which doubled peak RGBA memory on every composite path.
    let srcBytes = buffer;

    /**
     * Replaces the working image, dropping any cached encoding of the previous one.
     *
     * The cache and the image it describes are only ever changed together, through here. That
     * is the point: the alternative — a bare `src = composite` next to a hand-written
     * `srcBytes = null` — put the invariant in the programmer's head, where a third composite
     * stage could quietly forget it and ship a screenshot showing the *previous* stage's
     * pixels. No crash, no log line, wrong evidence in an audit trail.
     *
     * Note this guards replacement only. It cannot protect against a stage that mutates the
     * pixels of the object `src` already points at — every stage must produce a new PNG.
     *
     * @param {{ width: number, height: number, data: Buffer }} next - The new working image.
     */
    const setSrc = (next) => {
        src = next;
        srcBytes = null;
    };

    /**
     * Encodes the current `src`, at most once.
     *
     * Both consumers — the debug image write and the early return — go through here, so a
     * composite that is both dumped for debugging and returned early is encoded a single time
     * rather than twice.
     *
     * @returns {Buffer} PNG bytes for the current `src`.
     */
    const encodedCurrent = () => (srcBytes ??= PNG.sync.write(src));

    // Every diagnostic below is gated on debug being enabled, not merely on a logger being
    // present. A real logger is always passed, so `if (logger)` was always true: at any log
    // level, every cropped screenshot wrote PNGs into <cwd>/audit-events/debug/ and ran the
    // O(width x height) scan below purely to produce one number for a log line nobody would
    // see.
    const debugEnabled = debugEnabledEarly;

    if (debugEnabled) {
        // Scan from the bottom to find the last row that contains non-white pixels.
        // This tells us where the actual table content ends in the rendered image.
        let contentBottomY = 0;
        for (let y = src.height - 1; y >= 0; y--) {
            let hasContent = false;
            for (let x = 0; x < src.width; x++) {
                const idx = (y * src.width + x) * 4;
                const r = src.data[idx];
                const g = src.data[idx + 1];
                const b = src.data[idx + 2];
                // Non-white pixel (with some tolerance for anti-aliasing)
                if (r < 250 || g < 250 || b < 250) {
                    hasContent = true;
                    break;
                }
            }
            if (hasContent) {
                contentBottomY = y + 1;
                break;
            }
        }

        logger.debug(
            `AUDIT API: cropPngBuffer source=${src.width}x${src.height} crop={top:${crop.top},left:${crop.left},w:${crop.width},h:${crop.height},scrollTop:${crop.scrollTop || 0},scrollAreaOffsetY:${crop.scrollAreaOffsetY || 0},renderingOverflow:${crop.renderingOverflow || 0}} needsCrop=${src.width > crop.width || src.height > crop.height} contentBottomY=${contentBottomY}`
        );

        // Save debug copy of the pre-crop image
        try {
            const debugDir = path.join(process.cwd(), 'audit-events', 'debug');
            if (!fsSync.existsSync(debugDir)) {
                fsSync.mkdirSync(debugDir, { recursive: true });
            }
            const debugFile = path.join(debugDir, `pre-crop-${src.width}x${src.height}.png`);
            fsSync.writeFileSync(debugFile, buffer);
            logger.debug(`AUDIT API: Saved pre-crop debug image to ${debugFile}`);
        } catch (dbgErr) {
            logger.debug(`AUDIT API: Failed to save debug image: ${dbgErr.message}`);
        }
    }

    // SCROLL-AWARE COMPOSITE CROP:
    // When the extension reports scrollTop > 0, the Printing API rendered from
    // scrollTop=0 (no scroll applied). The rendered image contains:
    //   y=0 .. scrollAreaOffsetY           → title area (outside scroll container)
    //   y=scrollAreaOffsetY .. +scrollTop   → scroll content that was scrolled past
    //   y=scrollAreaOffsetY+scrollTop .. end → visible scroll content (headers + data)
    //
    // We composite: keep the title region, skip scrolled-past content, keep the
    // rest. Then the standard overflow crop trims the bottom edge.
    const scrollTop = crop.scrollTop || 0;
    const scrollAreaOffsetY = crop.scrollAreaOffsetY || 0;
    if (scrollTop > 0 && scrollAreaOffsetY >= 0 && scrollAreaOffsetY + scrollTop < src.height) {
        const skipEnd = scrollAreaOffsetY + scrollTop;
        const regionAHeight = scrollAreaOffsetY; // title
        const regionBHeight = src.height - skipEnd; // visible scroll content
        const compositeHeight = regionAHeight + regionBHeight;

        if (debugEnabled) {
            logger.debug(
                `AUDIT API: Scroll composite: titleRegion=0..${regionAHeight} skip=${scrollAreaOffsetY}..${skipEnd} visibleRegion=${skipEnd}..${src.height} compositeHeight=${compositeHeight}`
            );
        }

        const composite = new PNG({ width: src.width, height: compositeHeight });

        // Copy Region A: title area (y=0 to y=scrollAreaOffsetY)
        for (let y = 0; y < regionAHeight; y++) {
            const srcOff = y * src.width * 4;
            const dstOff = y * src.width * 4;
            src.data.copy(composite.data, dstOff, srcOff, srcOff + src.width * 4);
        }

        // Copy Region B: visible scroll content (y=skipEnd to y=src.height)
        for (let y = 0; y < regionBHeight; y++) {
            const srcOff = (skipEnd + y) * src.width * 4;
            const dstOff = (regionAHeight + y) * src.width * 4;
            src.data.copy(composite.data, dstOff, srcOff, srcOff + src.width * 4);
        }

        // Use composite as the new source for the standard crop step
        setSrc(composite);

        if (debugEnabled) {
            // Save debug composite image. The encode is deferred to here rather than run on
            // every pass: the final crop replaces this image on the common path, and encoding
            // it first was pure waste. It is shared with the early returns via encodedCurrent().
            //
            // Deliberately outside the try below. A failing encoder is a fault in the image
            // pipeline, not a debug-image problem, so it must reach the caller's warn-level
            // handler rather than be swallowed as a debug-level "failed to save debug image"
            // line while the operator is watching.
            //
            // This is narrower than the pre-change guarantee, not equal to it: the old code
            // encoded every composite unconditionally, so an encoder fault surfaced at any log
            // level. Now, with debug off and a final crop following, the composite is never
            // encoded at all and such a fault simply does not occur here.
            const debugBytes = encodedCurrent();

            try {
                const debugDir = path.join(process.cwd(), 'audit-events', 'debug');
                if (!fsSync.existsSync(debugDir)) {
                    fsSync.mkdirSync(debugDir, { recursive: true });
                }
                const debugFile = path.join(
                    debugDir,
                    `composite-${src.width}x${compositeHeight}.png`
                );
                fsSync.writeFileSync(debugFile, debugBytes);
                logger.debug(`AUDIT API: Saved composite debug image to ${debugFile}`);
            } catch (dbgErr) {
                logger.debug(`AUDIT API: Failed to save composite debug image: ${dbgErr.message}`);
            }
        }
    }

    // OVERFLOW-AWARE COMPOSITE CROP:
    // The Printing API renders ALL data rows fully — it never clips rows. When a
    // partial row is visible on screen (e.g. 18px of a 21px row), the inflate+crop
    // approach inflates the rendering height so rows render at their correct pixel
    // height, then expects cropping to clip the last row. However, the Printing API
    // places table content with a margin at the bottom, so a simple bottom crop
    // removes margin pixels, not data row pixels. The last row stays fully visible.
    //
    // Fix: detect the table's bottom grid line (a uniform horizontal line marking
    // the end of data rows), then composite the image by removing `overflow` pixels
    // from just above that line. This clips into the last data row, producing the
    // correct partial-row effect. The margin below is preserved.
    const renderingOverflow = crop.renderingOverflow || 0;
    if (renderingOverflow > 0) {
        // Find the table grid bottom line: scan upward from near the bottom,
        // looking for a uniform horizontal line in the grid-line brightness
        // range (160-245). We skip the outer border columns (first/last ~50px)
        // because the table frame border has a different color than interior
        // grid lines, which would break a uniformity check starting at x=0.
        let gridLineY = -1;
        const margin = Math.min(50, Math.floor(src.width * 0.05));
        const startY = Math.max(0, src.height - 5);
        for (let y = startY; y >= Math.floor(src.height / 2); y--) {
            // Use a reference pixel from the interior, not the border frame
            const refX = Math.floor(src.width / 4);
            const firstIdx = (y * src.width + refX) * 4;
            const refR = src.data[firstIdx];
            const refG = src.data[firstIdx + 1];
            const refB = src.data[firstIdx + 2];
            const brightness = (refR + refG + refB) / 3;
            // Grid-line brightness range includes darker separators (e.g. native
            // table header separator at ~166) through light row separators (~242).
            if (brightness < 160 || brightness > 245) continue;

            let isUniform = true;
            let checked = 0;
            for (let x = margin; x < src.width - margin; x += 10) {
                const idx = (y * src.width + x) * 4;
                const r = src.data[idx];
                const g = src.data[idx + 1];
                const b = src.data[idx + 2];
                if (Math.abs(r - refR) > 5 || Math.abs(g - refG) > 5 || Math.abs(b - refB) > 5) {
                    isUniform = false;
                    break;
                }
                checked++;
            }
            if (isUniform && checked > 10) {
                // Verify this is a real data grid line, not part of a margin band
                // or the outer border frame. Two checks:
                // 1. The row above must be brighter (data cell background ≈ 255)
                //    than the gridline (≈ 204-242). A margin/border row has similar
                //    brightness to the candidate, so brightness difference is small.
                // 2. Fall back: if the row above is also uniform but has clearly
                //    different brightness (>10 apart), accept the candidate —
                //    it's a gridline adjacent to a white data row.
                if (y > 0) {
                    const aboveRefX = Math.floor(src.width / 4);
                    const aboveRefIdx = ((y - 1) * src.width + aboveRefX) * 4;
                    const aboveRefR = src.data[aboveRefIdx];
                    const aboveRefG = src.data[aboveRefIdx + 1];
                    const aboveRefB = src.data[aboveRefIdx + 2];
                    const aboveBrightness = (aboveRefR + aboveRefG + aboveRefB) / 3;

                    // Check if row above is non-uniform (has varied cell content).
                    //
                    // All three channels, matching the primary scan above. Testing red alone
                    // called a colour-coded measure row "uniform" whenever its shading varied
                    // only in green and blue — a heat-mapped column in a pivot table is exactly
                    // that — which sent the candidate to the brightness fallback below, got it
                    // rejected against a ~204 grid line, and silently skipped the overflow
                    // composite the row was meant to trigger.
                    let aboveUniform = true;
                    for (let x = margin; x < src.width - margin; x += 10) {
                        const idx = ((y - 1) * src.width + x) * 4;
                        if (
                            Math.abs(src.data[idx] - aboveRefR) > 5 ||
                            Math.abs(src.data[idx + 1] - aboveRefG) > 5 ||
                            Math.abs(src.data[idx + 2] - aboveRefB) > 5
                        ) {
                            aboveUniform = false;
                            break;
                        }
                    }

                    if (!aboveUniform) {
                        // Row above has varied content → real gridline
                        gridLineY = y;
                        break;
                    }
                    // Row above is uniform — accept if it's significantly brighter
                    // (white data cell ≈255 vs gridline ≈242 → diff ≈13).
                    // Reject if brightness difference is small (adjacent border band).
                    if (aboveBrightness - brightness > 8) {
                        gridLineY = y;
                        break;
                    }
                }
            }
        }

        if (gridLineY >= 0 && gridLineY - renderingOverflow >= 0) {
            // Composite: keep content up to (gridLine - overflow), skip overflow,
            // keep grid line and everything below (margin area).
            const keepAbove = gridLineY - renderingOverflow; // rows 0..keepAbove-1
            const keepBelow = src.height - gridLineY; // gridLine row + margin below
            const overflowCompositeHeight = keepAbove + keepBelow;

            if (debugEnabled) {
                logger.debug(
                    `AUDIT API: Overflow composite: gridLineY=${gridLineY} overflow=${renderingOverflow} keepAbove=${keepAbove} keepBelow=${keepBelow} compositeHeight=${overflowCompositeHeight}`
                );
            }

            const ovComp = new PNG({ width: src.width, height: overflowCompositeHeight });

            // Copy region above the overflow strip (data with partial last row)
            for (let y = 0; y < keepAbove; y++) {
                const srcOff = y * src.width * 4;
                const dstOff = y * src.width * 4;
                src.data.copy(ovComp.data, dstOff, srcOff, srcOff + src.width * 4);
            }

            // Copy grid line + margin (from gridLineY to end)
            for (let y = 0; y < keepBelow; y++) {
                const srcOff = (gridLineY + y) * src.width * 4;
                const dstOff = (keepAbove + y) * src.width * 4;
                src.data.copy(ovComp.data, dstOff, srcOff, srcOff + src.width * 4);
            }

            setSrc(ovComp);

            if (debugEnabled) {
                // Encoded outside the try for the same reason as the scroll composite above:
                // only the filesystem work is diagnostics-only.
                const debugBytes = encodedCurrent();

                try {
                    const debugDir = path.join(process.cwd(), 'audit-events', 'debug');
                    if (!fsSync.existsSync(debugDir)) {
                        fsSync.mkdirSync(debugDir, { recursive: true });
                    }
                    const debugFile = path.join(
                        debugDir,
                        `overflow-composite-${src.width}x${overflowCompositeHeight}.png`
                    );
                    fsSync.writeFileSync(debugFile, debugBytes);
                    logger.debug(`AUDIT API: Saved overflow composite debug image to ${debugFile}`);
                } catch (dbgErr) {
                    logger.debug(
                        `AUDIT API: Failed to save overflow composite debug image: ${dbgErr.message}`
                    );
                }
            }
        } else if (debugEnabled) {
            logger.debug(
                `AUDIT API: Overflow composite skipped — grid line not found (gridLineY=${gridLineY}, overflow=${renderingOverflow})`
            );
        }
    }

    // Standard crop: trim to the target dimensions (handles overflow at bottom edge)
    //
    // Nothing left to trim, or nothing left to trim to. Either way the current image is the
    // result, and encodedCurrent() hands back the caller's own bytes unless a composite
    // replaced them. Encoding here rather than up in the composite branches is the whole
    // point: on the far more common path that continues to the crop below, this encode never
    // happens at all.
    const cropW = Math.min(crop.width, src.width - crop.left);
    const cropH = Math.min(crop.height, src.height - crop.top);

    if ((src.width <= crop.width && src.height <= crop.height) || cropW <= 0 || cropH <= 0) {
        return { bytes: encodedCurrent(), decoded: src };
    }

    const dst = new PNG({ width: cropW, height: cropH });

    for (let y = 0; y < cropH; y++) {
        const srcOffset = ((crop.top + y) * src.width + crop.left) * 4;
        const dstOffset = y * cropW * 4;
        src.data.copy(dst.data, dstOffset, srcOffset, srcOffset + cropW * 4);
    }

    return { bytes: PNG.sync.write(dst), decoded: dst };
}

/**
 * Tells whether a screenshot can be cropped with the crop rectangle its event has.
 *
 * @param {object | null | undefined} crop The event's crop rectangle, if it has one.
 * @returns {boolean} True when it has a width and a height above zero.
 */
function isCropUsable(crop) {
    return (
        typeof crop?.width === 'number' &&
        typeof crop.height === 'number' &&
        crop.width > 0 &&
        crop.height > 0
    );
}

/**
 * Crops a PNG screenshot to the visible area.
 *
 * The Printing Service may render more content than what's visible on screen (e.g. pivot tables
 * with buffered rows beyond the viewport).
 *
 * @param {Buffer} image The PNG image.
 * @param {object} crop The event's crop rectangle.
 * @param {object} about What the log messages say about the screenshot.
 * @param {'downloaded' | 'received'} about.how How Butler SOS got it.
 * @param {string | undefined} about.selectionTxnId Its selection transaction ID.
 * @param {string} about.auditCtxStr The context of its event.
 * @param {boolean} about.wantsMetadata Whether a metadata copy of it is wanted.
 * @param {Logger} logger Logger.
 * @returns {{ buffer: Buffer, decoded: { width: number, height: number, data: Buffer } | null, isRefused: boolean }}
 *   `buffer` is the cropped image, or the image as it was if it could not be cropped. `decoded` is
 *   that image's pixels, if cropping decoded it. `isRefused` is true when the image was not decoded
 *   on purpose: the metadata step would refuse the same bytes for the same reason.
 */
function cropScreenshot(image, crop, about, logger) {
    const { how, selectionTxnId, auditCtxStr, wantsMetadata } = about;
    try {
        const { bytes, decoded } = cropPngBuffer(image, crop, logger);
        logger.debug(
            `AUDIT API: Cropped screenshot PNG to ${crop.width}x${crop.height} (top=${crop.top ?? 0}, left=${crop.left ?? 0}). selectionTxnId=${selectionTxnId} beforeBytes=${image.length} afterBytes=${bytes.length}`
        );
        return { buffer: bytes, decoded, isRefused: false };
    } catch (cropErr) {
        const isRefused = cropErr instanceof PngNotDecodedError;
        if (isRefused) {
            // A deliberate refusal, not a failure: the screenshot is still stored.
            logger.warn(
                `AUDIT API: Screenshot stored as ${how}, untrimmed${wantsMetadata ? ' and without its _metadata copy' : ''}: ${cropErr.reason}. selectionTxnId=${selectionTxnId} ${auditCtxStr}`
            );
        } else {
            logger.warn(
                `AUDIT API: Failed to crop screenshot PNG. selectionTxnId=${selectionTxnId} error=${formatAxiosError(cropErr)} ${auditCtxStr}`
            );
        }
        // Continue with the uncropped image
        return { buffer: image, decoded: null, isRefused };
    }
}

/**
 * Makes the copy of a screenshot that has a header with details about its event.
 *
 * @param {{ buffer: Buffer, decoded: { width: number, height: number, data: Buffer } | null }} screenshot
 *   The PNG image, and its pixels if it is already decoded.
 * @param {Array<{ key: string, value: string }>} metadataLines The lines of the header.
 * @param {object} about What the log messages say about the screenshot.
 * @param {string | undefined} about.selectionTxnId Its selection transaction ID.
 * @param {string} about.auditCtxStr The context of its event.
 * @param {Logger} logger Logger.
 * @returns {Buffer | undefined} The copy, or undefined if it could not be made.
 */
function makeMetadataCopy({ buffer, decoded }, metadataLines, about, logger) {
    const { selectionTxnId, auditCtxStr } = about;
    try {
        // With the decoded pixels, it does not decode bytes that cropping just encoded.
        return addTextHeaderToPng(buffer, metadataLines, { decoded, valueMaxChars: 160 });
    } catch (err) {
        if (err instanceof PngNotDecodedError) {
            logger.warn(
                `AUDIT API: Screenshot _metadata copy not written: ${err.reason}. selectionTxnId=${selectionTxnId} ${auditCtxStr}`
            );
        } else {
            logger.warn(
                `AUDIT API: Failed to add metadata header to screenshot PNG. selectionTxnId=${selectionTxnId}error=${formatAxiosError(
                    err
                )} ${auditCtxStr}`
            );
        }
        return undefined;
    }
}

/**
 * Crops a screenshot to what the user saw, and makes its metadata copy if one is wanted.
 *
 * Only encoded images leave this function. The decoded pixels are a full uncompressed RGBA frame:
 * 8.3 MB at 1920x1080, 33 MB at 4K, typically 5-20x the encoded image beside it. Holding them
 * while the files are written would keep that much memory in use for every screenshot stored at the
 * same time.
 *
 * @param {Buffer} image The image, as downloaded or received.
 * @param {object} source Where the image came from, as for `storeScreenshot`.
 * @param {'downloaded' | 'received'} source.how How Butler SOS got it, for the log.
 * @param {string} source.url Its URL, or an empty string if it came without one.
 * @param {string | null} source.contentType Its content type.
 * @param {AuditEventEnvelope | null | undefined} envelope Envelope of the event it belongs to.
 * @param {ScreenshotDownloadConfig} config Screenshot configuration.
 * @param {Logger} logger Logger.
 * @returns {{ buffer: Buffer, metadataBuffer: Buffer | undefined }} The image to store, and its
 *   metadata copy if there is one.
 */
function prepareScreenshot(image, { how, url, contentType }, envelope, config, logger) {
    const { selectionTxnId, crop, width, height } = envelope?.payload?.event ?? {};
    const auditCtx = extractAuditContext(envelope);
    const ext = extensionFromContentType(contentType) || extensionFromUrl(url);
    const isPng = ext === 'png';

    const metadataFlags = config?.addInImageMetadata;
    const metadataLines =
        isPng && metadataFlags?.enable === true
            ? buildScreenshotMetadataLines(envelope, auditCtx, metadataFlags)
            : [];
    const wantsMetadata = metadataLines.length > 0;
    const about = {
        how,
        selectionTxnId,
        auditCtxStr: formatContextForLog(auditCtx),
        wantsMetadata,
    };

    logger.debug(
        `AUDIT API: Pre-crop check: ext=${ext} eventDims=${width}x${height} crop=${JSON.stringify(crop)} selectionTxnId=${selectionTxnId}`
    );
    const screenshot =
        isPng && isCropUsable(crop)
            ? cropScreenshot(image, crop, about, logger)
            : { buffer: image, decoded: null, isRefused: false };

    const metadataBuffer =
        wantsMetadata && !screenshot.isRefused
            ? makeMetadataCopy(screenshot, metadataLines, about, logger)
            : undefined;

    return { buffer: screenshot.buffer, metadataBuffer };
}

/**
 * Writes one file of a screenshot, and logs that it was saved.
 *
 * @param {string} filePath Where to write it.
 * @param {Buffer} bytes The file's content.
 * @param {string} message What to log, before the file's path.
 * @param {Logger} logger Logger.
 * @returns {Promise<void>} Resolves when the file has been written.
 */
async function saveScreenshotFile(filePath, bytes, message, logger) {
    await fs.writeFile(filePath, bytes);

    const line = `${message} file=${filePath}`;
    if (typeof logger.verbose === 'function') {
        logger.verbose(line);
    } else {
        debugLog(logger, line);
    }
}

/**
 * Crops a screenshot to what the user saw, adds the metadata copy if one is wanted, and stores
 * both in every enabled storage target.
 *
 * @param {Buffer} image The image, as downloaded or received.
 * @param {object} source Where the image came from.
 * @param {'downloaded' | 'received'} source.how How Butler SOS got it, for the log.
 * @param {string} source.url Its URL, or an empty string if it came without one.
 * @param {string | null} source.contentType Its content type.
 * @param {AuditEventEnvelope | null | undefined} envelope Envelope of the event it belongs to.
 * @param {ScreenshotDownloadConfig} config Screenshot configuration.
 * @param {Logger} logger Logger.
 * @returns {Promise<{ savedPaths: string[] } | null>} Saved file paths, or null if none was saved.
 */
async function storeScreenshot(image, source, envelope, config, logger) {
    const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
    const { buffer, metadataBuffer } = prepareScreenshot(image, source, envelope, config, logger);
    const filename = buildScreenshotFilename(envelope, source.url, source.contentType);

    /** @type {string[]} */
    const savedPaths = [];

    for (const target of enabledStorageTargets(config)) {
        if (target.type !== 'flat') continue;

        const directoryPath = path.resolve(target.directory);
        await fs.mkdir(directoryPath, { recursive: true });

        const filePath = path.join(directoryPath, filename);
        await saveScreenshotFile(
            filePath,
            buffer,
            `AUDIT API: Saved screenshot, selectionTxnId=${selectionTxnId}`,
            logger
        );
        savedPaths.push(filePath);

        if (metadataBuffer?.length > 0) {
            const metadataFilePath = path.join(directoryPath, buildMetadataFilename(filename));
            await saveScreenshotFile(
                metadataFilePath,
                metadataBuffer,
                `AUDIT API: Saved screenshot metadata, selectionTxnId=${selectionTxnId}`,
                logger
            );
            savedPaths.push(metadataFilePath);
        }
    }

    return savedPaths.length > 0 ? { savedPaths } : null;
}

/**
 * The storage targets that are switched on.
 *
 * @param {ScreenshotDownloadConfig} config Screenshot configuration.
 * @returns {ScreenshotStorageTarget[]} The enabled targets.
 */
function enabledStorageTargets(config) {
    return Array.isArray(config?.storageTargets)
        ? config.storageTargets.filter((t) => t && t.enable === true)
        : [];
}

/**
 * Stores a PNG image that came with its audit event, as a downloaded one is stored: cropped, with
 * its metadata copy if one is wanted, and under the same file name.
 *
 * Best effort, like the download: a failure is logged, and the event is still recorded.
 *
 * @param {Buffer} image The PNG image.
 * @param {AuditEventEnvelope} envelope Envelope of the event it came with.
 * @param {ScreenshotDownloadConfig} config Screenshot configuration.
 * @param {Logger} logger Logger.
 * @returns {Promise<{ savedPaths: string[] } | null>} Saved file paths, or null if none was saved.
 */
export async function storeReceivedScreenshot(image, envelope, config, logger) {
    if (!config?.enable) return null;

    const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
    if (enabledStorageTargets(config).length === 0) {
        logger.warn(
            `AUDIT API: Screenshot received, but no storageTargets are enabled. selectionTxnId=${selectionTxnId}`
        );
        return null;
    }

    const source = { how: 'received', url: '', contentType: 'image/png' };
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await storeScreenshot(image, source, envelope, config, logger);
        } catch (err) {
            const details = `selectionTxnId=${selectionTxnId} error=${formatAxiosError(err)} ${formatContextForLog(extractAuditContext(envelope))}`;
            if (attempt >= MAX_SCREENSHOT_ATTEMPTS) {
                logger.error(
                    `AUDIT API: Received screenshot could not be stored after ${attempt} attempts. ${details}`
                );
                return null;
            }
            const delayMs = SCREENSHOT_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
            logger.info(
                `AUDIT API: Storing received screenshot again attempt=${attempt + 1}/${MAX_SCREENSHOT_ATTEMPTS} in ${delayMs}ms ${details}`
            );
            await sleep(delayMs);
        }
    }
}

/**
 * Downloads a screenshot URL and stores it to all enabled storage targets.
 *
 * Notes:
 * - This function is "best effort" and logs warnings on failures.
 * - When authentication mode is `qpsTicket`, a QPS ticket is requested and appended as `qlikTicket`.
 * - If the response `Content-Type` is present and not an image type, the file is not written.
 *
 * @param {string} url Screenshot URL.
 * @param {AuditEventEnvelope | null | undefined} envelope Envelope metadata (used for filename generation).
 * @param {ScreenshotDownloadConfig} config Screenshot download configuration.
 * @param {Logger} logger Logger.
 * @returns {Promise<{ savedPaths: string[] } | null>} Saved file paths, or null if not saved.
 */
export async function downloadScreenshot(url, envelope, config, logger) {
    if (!config?.enable) return null;

    const selectionTxnId = envelope?.payload?.event?.selectionTxnId;

    // Validate the URL scheme to prevent Server-Side Request Forgery (SSRF).
    // Only http: and https: schemes are permitted; file://, ftp://, data:, etc. are rejected.
    let parsedInitialUrl;
    try {
        parsedInitialUrl = new URL(url);
        if (parsedInitialUrl.protocol !== 'https:' && parsedInitialUrl.protocol !== 'http:') {
            logger.warn(
                `AUDIT API: Screenshot download rejected — URL scheme '${parsedInitialUrl.protocol}' is not allowed. Only http: and https: are permitted. selectionTxnId=${selectionTxnId}`
            );
            return null;
        }
    } catch {
        logger.warn(
            `AUDIT API: Screenshot download rejected — URL is not a valid absolute URL. selectionTxnId=${selectionTxnId}`
        );
        return null;
    }

    const targets = enabledStorageTargets(config);

    if (targets.length === 0) {
        logger.warn(
            `AUDIT API: Screenshot download enabled, but no storageTargets are enabled. selectionTxnId=${selectionTxnId}`
        );
        return null;
    }

    const auditCtx = extractAuditContext(envelope);
    const auditCtxStr = formatContextForLog(auditCtx);

    const timeoutMs =
        typeof config.downloadTimeoutMs === 'number' && config.downloadTimeoutMs > 0
            ? config.downloadTimeoutMs
            : 15000;

    const authMode = config?.auth?.mode || 'none';
    const maxAttempts = MAX_SCREENSHOT_ATTEMPTS;
    const baseDelayMs = SCREENSHOT_RETRY_BASE_DELAY_MS;
    const hasExplicitRedirectHosts = Array.isArray(config.allowedImageDownloadHosts);
    const allowedRedirectHosts = parseAllowedHosts(config.allowedImageDownloadHosts);

    debugLog(
        logger,
        `AUDIT API: Screenshot download configured selectionTxnId=${selectionTxnId} authMode=${authMode} timeoutMs=${timeoutMs} maxAttempts=${maxAttempts} enabledTargets=${targets
            .map((target) => `${target.type}:${target.directory}`)
            .join(',')} urlSummary="${summarizeUrlForDebug(url)}" ${auditCtxStr}`
    );

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        let downloadUrl = url;
        let httpsAgent;
        let requestCookieHeader = null;
        let responseSessionCookieHeader = null;
        let responseSessionCached = false;
        let ticketQpsForAttempt = null;
        let cacheEnabledForAttempt = false;
        let usedCachedSession = false;

        try {
            debugLog(
                logger,
                `AUDIT API: Screenshot download attempt start attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} authMode=${authMode} urlSummary="${summarizeUrlForDebug(
                    url
                )}"`
            );

            if (authMode === 'qpsTicket' || authMode === 'userTicket') {
                const qps = config?.auth?.qps;
                if (!qps?.host || !qps?.port) {
                    logger.warn(
                        `AUDIT API: Screenshot auth mode is ${authMode}, but QPS host/port settings are missing. selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                    );
                    return null;
                }

                const urlRefusal = findSignInUrlRefusal(
                    authMode,
                    parsedInitialUrl,
                    allowedRedirectHosts
                );
                if (urlRefusal) {
                    logger.warn(
                        `AUDIT API: Screenshot auth mode is ${authMode}, but the screenshot URL ${urlRefusal}. Screenshot not downloaded. selectionTxnId=${selectionTxnId} urlSummary="${summarizeUrlForDebug(url)}" ${auditCtxStr}`
                    );
                    return null;
                }

                let ticketQps = qps;
                if (authMode === 'qpsTicket') {
                    if (!qps.userDirectory || !qps.userId) {
                        logger.warn(
                            `AUDIT API: Screenshot auth mode is qpsTicket, but fixed QPS user settings are missing. selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                        );
                        return null;
                    }
                } else {
                    const userIdentity = parseQlikUserIdentity(envelope?.payload?.context?.user);
                    if (!userIdentity.canRequestQpsTicket) {
                        logger.warn(
                            `AUDIT API: Screenshot auth mode is userTicket, but payload context user could not be parsed into a Qlik user directory and user id. selectionTxnId=${selectionTxnId} user=${escapeControlCharacters(
                                userIdentity.user || '(missing)'
                            )} ${auditCtxStr}`
                        );
                        return null;
                    }

                    const refusal = findUserTicketRefusal(
                        userIdentity,
                        config.auth.userTicket?.allowedUserDirectories
                    );
                    if (refusal) {
                        logger.warn(
                            `AUDIT API: Screenshot auth mode is userTicket, but ${refusal}. Screenshot not downloaded. selectionTxnId=${selectionTxnId} urlSummary="${summarizeUrlForDebug(url)}" ${auditCtxStr}`
                        );
                        return null;
                    }

                    const virtualProxy = resolveUserTicketVirtualProxy({ screenshotUrl: url });
                    if (virtualProxy === null) {
                        logger.warn(
                            `AUDIT API: Screenshot auth mode is userTicket, but the resolved virtual proxy value is invalid. selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                        );
                        return null;
                    }

                    ticketQps = {
                        ...qps,
                        userDirectory: userIdentity.userDirectory,
                        userId: userIdentity.userId,
                        virtualProxy,
                    };
                }

                ticketQpsForAttempt = ticketQps;
                cacheEnabledForAttempt = isScreenshotSessionCacheEnabled(config.auth);

                if (cacheEnabledForAttempt) {
                    const cachedSession = getCachedScreenshotSession(
                        config.auth,
                        ticketQps,
                        logger
                    );
                    if (cachedSession) {
                        usedCachedSession = true;
                        requestCookieHeader = cachedSession.cookieHeader;
                        httpsAgent = createQlikMutualTlsAgent();

                        debugLog(
                            logger,
                            `AUDIT API: Screenshot download using cached Qlik session attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} authMode=${authMode} qpsHost=${ticketQps.host} qpsPort=${ticketQps.port} virtualProxy=${
                                ticketQps.virtualProxy || '(default)'
                            } cookieName=${cachedSession.cookieName} sessionIdLength=${cachedSession.cookieValue.length}`
                        );
                    }
                }

                if (!usedCachedSession) {
                    debugLog(
                        logger,
                        `AUDIT API: Screenshot download requesting QPS ticket attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} authMode=${authMode} qpsHost=${ticketQps.host} qpsPort=${ticketQps.port} virtualProxy=${
                            ticketQps.virtualProxy || '(default)'
                        } cacheEnabled=${cacheEnabledForAttempt}`
                    );

                    const ticket = await requestQpsTicket(ticketQps, logger);
                    downloadUrl = withQlikTicket(url, ticket);
                    httpsAgent = createQlikMutualTlsAgent();

                    debugLog(
                        logger,
                        `AUDIT API: Screenshot download received QPS ticket attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ticketLength=${ticket.length} downloadUrlSummary="${summarizeUrlForDebug(
                            downloadUrl
                        )}"`
                    );
                }
            }

            let response;
            let contentType = null;
            let buffer = Buffer.alloc(0);
            let redirectCount = 0;
            let redirectRefusal = null;

            while (true) {
                debugLog(
                    logger,
                    `AUDIT API: Screenshot download HTTP GET attempt=${attempt}/${maxAttempts} redirect=${redirectCount}/${MAX_SCREENSHOT_REDIRECTS} selectionTxnId=${selectionTxnId} url=${redactQlikTicketInUrl(
                        downloadUrl
                    )} httpsAgent=${httpsAgent ? 'mutualTls' : 'default'} cookieHeader=${
                        requestCookieHeader ? 'present' : 'none'
                    } timeoutMs=${timeoutMs}`
                );

                response = await axios.request({
                    url: downloadUrl,
                    method: 'get',
                    headers: requestCookieHeader ? { Cookie: requestCookieHeader } : undefined,
                    responseType: 'arraybuffer',
                    httpsAgent,
                    timeout: timeoutMs,
                    // Keep Axios redirect following disabled so Butler SOS can validate
                    // each Location header against the screenshot host allow-list.
                    maxRedirects: 0,
                    // Limit downloaded content to 50 MB to prevent memory exhaustion.
                    maxContentLength: 50 * 1024 * 1024,
                    validateStatus: acceptAllHttpStatuses,
                });

                contentType = response.headers?.['content-type'] || null;
                buffer = response.data ? Buffer.from(response.data) : Buffer.alloc(0);

                debugLog(
                    logger,
                    `AUDIT API: Screenshot download HTTP response attempt=${attempt}/${maxAttempts} redirect=${redirectCount}/${MAX_SCREENSHOT_REDIRECTS} selectionTxnId=${selectionTxnId} status=${response.status} contentType=${
                        contentType || 'n/a'
                    } bytes=${buffer.length} setCookieCount=${countSetCookieHeaders(
                        response.headers?.['set-cookie']
                    )} url=${redactQlikTicketInUrl(downloadUrl)}`
                );

                // Extract session cookie immediately using set-cookie-parser for reliability.
                // set-cookie-parser handles joined header strings and complex attributes.
                const cookies = setCookieParser.parse(response, { decodeValues: false });
                const sessionCookie = cookies.find((c) =>
                    c.name.toLowerCase().startsWith('x-qlik-session-')
                );

                debugLog(
                    logger,
                    `AUDIT API: Screenshot download parsed cookies attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} cookieCount=${cookies.length} sessionCookieName=${
                        sessionCookie?.name || 'none'
                    } sessionCookieVirtualProxy=${
                        sessionCookie
                            ? extractVirtualProxyFromSessionCookieName(sessionCookie.name) ||
                              '(default)'
                            : 'n/a'
                    } sessionCookieValueLength=${sessionCookie?.value?.length || 0}`
                );

                if (sessionCookie) {
                    responseSessionCookieHeader = {
                        name: sessionCookie.name,
                        value: sessionCookie.value,
                    };
                    requestCookieHeader = mergeCookieHeader(
                        requestCookieHeader,
                        sessionCookie.name,
                        sessionCookie.value
                    );
                }

                if (!isRedirectHttpStatus(response.status)) break;

                const location = getHeaderValue(response.headers, 'location');
                if (!location) {
                    logger.warn(
                        `AUDIT API: Screenshot download redirect blocked reason=missing-location httpStatus=${response.status} url=${redactQlikTicketInUrl(
                            downloadUrl
                        )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                    );
                    return null;
                }

                if (redirectCount >= MAX_SCREENSHOT_REDIRECTS) {
                    logger.warn(
                        `AUDIT API: Screenshot download redirect blocked reason=max-redirects httpStatus=${response.status} maxRedirects=${MAX_SCREENSHOT_REDIRECTS} location=${redactQlikTicketInUrl(
                            location
                        )} url=${redactQlikTicketInUrl(
                            downloadUrl
                        )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                    );
                    return null;
                }

                let redirectedUrl;
                try {
                    redirectedUrl = resolveRedirectUrl(location, downloadUrl);
                } catch {
                    logger.warn(
                        `AUDIT API: Screenshot download redirect blocked reason=invalid-location httpStatus=${response.status} location=${redactQlikTicketInUrl(
                            location
                        )} url=${redactQlikTicketInUrl(
                            downloadUrl
                        )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                    );
                    return null;
                }

                if (redirectedUrl.protocol !== 'https:' && redirectedUrl.protocol !== 'http:') {
                    logger.warn(
                        `AUDIT API: Screenshot download redirect blocked reason=invalid-scheme scheme=${redirectedUrl.protocol} httpStatus=${response.status} location=${redactQlikTicketInUrl(
                            location
                        )} url=${redactQlikTicketInUrl(
                            downloadUrl
                        )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                    );
                    return null;
                }

                if (
                    isScreenshotDownloadHostAllowed(
                        redirectedUrl,
                        allowedRedirectHosts,
                        parsedInitialUrl.hostname,
                        hasExplicitRedirectHosts
                    )
                ) {
                    // The session goes along with the redirect, so the same limits apply.
                    const urlRefusal = findSignInUrlRefusal(
                        authMode,
                        redirectedUrl,
                        allowedRedirectHosts
                    );
                    if (urlRefusal) {
                        redirectRefusal = `reason=ticket-limit: the redirect URL ${urlRefusal}.`;
                    }
                } else {
                    redirectRefusal = `reason=host-not-allowed hostname=${redirectedUrl.hostname.toLowerCase()}`;
                }
                if (redirectRefusal) {
                    redirectRefusal += ` httpStatus=${response.status} location=${redactQlikTicketInUrl(location)}`;
                    break;
                }

                redirectCount += 1;
                logger.info(
                    `AUDIT API: Screenshot download following redirect redirect=${redirectCount}/${MAX_SCREENSHOT_REDIRECTS} httpStatus=${response.status} selectionTxnId=${selectionTxnId} from=${redactQlikTicketInUrl(
                        downloadUrl
                    )} to=${redactQlikTicketInUrl(redirectedUrl.toString())} ${auditCtxStr}`
                );
                downloadUrl = redirectedUrl.toString();
            }

            // When Qlik Sense has ended the session, it redirects to a sign-in page. That is often
            // on a port or host that is not allowed.
            if (
                usedCachedSession &&
                (redirectRefusal || isCachedSessionAuthFailure(response.status))
            ) {
                deleteCachedScreenshotSession(config.auth, ticketQpsForAttempt, logger);

                if (attempt < maxAttempts) {
                    logger.info(
                        `AUDIT API: Screenshot download cached Qlik session rejected; evicted cache entry and retrying attempt=${
                            attempt + 1
                        }/${maxAttempts} httpStatus=${response.status} selectionTxnId=${selectionTxnId} url=${redactQlikTicketInUrl(
                            downloadUrl
                        )} (original=${url}) ${auditCtxStr}`
                    );
                    continue;
                }
            }

            if (redirectRefusal) {
                logger.warn(
                    `AUDIT API: Screenshot download redirect blocked ${redirectRefusal} url=${redactQlikTicketInUrl(
                        downloadUrl
                    )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                );
                return null;
            }

            // Non-2xx
            if (response.status < 200 || response.status >= 300) {
                const retryable = isRetryableHttpStatus(response.status);

                if (retryable && attempt < maxAttempts) {
                    const delayMs = baseDelayMs * 2 ** (attempt - 1);
                    logger.info(
                        `AUDIT API: Screenshot download retrying attempt=${attempt + 1}/${maxAttempts} in ${delayMs}ms httpStatus=${
                            response.status
                        } selectionTxnId=${selectionTxnId} url=${redactQlikTicketInUrl(
                            downloadUrl
                        )} (original=${url}) ${auditCtxStr}`
                    );
                    await sleep(delayMs);
                    continue;
                }

                const level = retryable ? 'error' : 'warn';
                logger[level](
                    `AUDIT API: Screenshot download failed httpStatus=${response.status} url=${redactQlikTicketInUrl(
                        downloadUrl
                    )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} ${auditCtxStr}`
                );
                return;
            }

            // 2xx but not an image
            if (
                typeof contentType === 'string' &&
                !contentType.toLowerCase().startsWith('image/')
            ) {
                const preview = buffer
                    .subarray(0, 200)
                    .toString('utf8')
                    .replace(/\s+/g, ' ')
                    .trim();

                if (attempt < maxAttempts) {
                    const delayMs = baseDelayMs * 2 ** (attempt - 1);
                    logger.info(
                        `AUDIT API: Screenshot download retrying attempt=${attempt + 1}/${maxAttempts} in ${delayMs}ms selectionTxnId=${selectionTxnId} nonImageContentType='${
                            contentType
                        }' url=${redactQlikTicketInUrl(downloadUrl)} (original=${url}) ${auditCtxStr}`
                    );
                    await sleep(delayMs);
                    continue;
                }

                logger.error(
                    `AUDIT API: Screenshot download returned non-image content-type='${contentType}'. url=${redactQlikTicketInUrl(
                        downloadUrl
                    )} (original=${url}) attempt=${attempt}/${maxAttempts} selectionTxnId=${selectionTxnId} preview='${preview}' ${auditCtxStr}`
                );
                return;
            }

            if (cacheEnabledForAttempt && !usedCachedSession && responseSessionCookieHeader) {
                setCachedScreenshotSession(
                    config.auth,
                    ticketQpsForAttempt,
                    responseSessionCookieHeader,
                    async (entry, reason) => {
                        logger.info(
                            `AUDIT API: Removed cached screenshot QPS session reason=${reason} authMode=${entry.authMode} ${summarizeScreenshotSessionForLog(
                                entry.qps,
                                {
                                    name: entry.cookieName,
                                    value: entry.cookieValue,
                                }
                            )}`
                        );
                        debugLog(
                            logger,
                            `AUDIT API: Screenshot session cache cleanup reason=${reason} cookieName=${entry.cookieName} virtualProxy=${
                                extractVirtualProxyFromSessionCookieName(entry.cookieName) ||
                                '(default)'
                            } sessionIdLength=${entry.cookieValue.length}`
                        );
                        await deleteQpsSession(
                            entry.qps,
                            entry.cookieName,
                            entry.cookieValue,
                            logger
                        );
                    },
                    logger
                );
                responseSessionCached = true;
                logger.info(
                    `AUDIT API: Established cached screenshot QPS session after acquiring a new ticket selectionTxnId=${selectionTxnId} authMode=${authMode} ${summarizeScreenshotSessionForLog(
                        ticketQpsForAttempt,
                        responseSessionCookieHeader
                    )}`
                );
            } else if (cacheEnabledForAttempt && !usedCachedSession) {
                debugLog(
                    logger,
                    `AUDIT API: Screenshot session cache skipped store selectionTxnId=${selectionTxnId} reason=no-session-cookie attempt=${attempt}/${maxAttempts}`
                );
            }

            return await storeScreenshot(
                buffer,
                { how: 'downloaded', url, contentType },
                envelope,
                config,
                logger
            );
        } catch (err) {
            if (attempt < maxAttempts) {
                const delayMs = baseDelayMs * 2 ** (attempt - 1);
                logger.info(
                    `AUDIT API: Screenshot download retrying attempt=${attempt + 1}/${maxAttempts} in ${delayMs}ms selectionTxnId=${selectionTxnId} error=${formatAxiosError(
                        err
                    )} url=${redactQlikTicketInUrl(downloadUrl)} (original=${url}) ${auditCtxStr}`
                );
                await sleep(delayMs);
                continue;
            }

            logger.error(
                `AUDIT API: Screenshot download failed after ${maxAttempts} attempts. selectionTxnId=${selectionTxnId} error=${formatAxiosError(
                    err
                )} url=${redactQlikTicketInUrl(downloadUrl)} (original=${url}) ${auditCtxStr}`
            );
            return null;
        } finally {
            if (
                responseSessionCookieHeader &&
                !responseSessionCached &&
                !usedCachedSession &&
                (authMode === 'qpsTicket' || authMode === 'userTicket')
            ) {
                debugLog(
                    logger,
                    `AUDIT API: Screenshot download cleanup deleting QPS session selectionTxnId=${selectionTxnId} cookieName=${responseSessionCookieHeader.name} virtualProxy=${
                        extractVirtualProxyFromSessionCookieName(
                            responseSessionCookieHeader.name
                        ) || '(default)'
                    } sessionIdLength=${responseSessionCookieHeader.value.length}`
                );
                await deleteQpsSession(
                    ticketQpsForAttempt || config.auth.qps,
                    responseSessionCookieHeader.name,
                    responseSessionCookieHeader.value,
                    logger
                );
            } else if (
                responseSessionCookieHeader &&
                responseSessionCached &&
                (authMode === 'qpsTicket' || authMode === 'userTicket')
            ) {
                debugLog(
                    logger,
                    `AUDIT API: Screenshot download cleanup skipped QPS session delete selectionTxnId=${selectionTxnId} reason=session-cached attempt=${attempt}/${maxAttempts}`
                );
            } else if (
                responseSessionCookieHeader &&
                usedCachedSession &&
                (authMode === 'qpsTicket' || authMode === 'userTicket')
            ) {
                debugLog(
                    logger,
                    `AUDIT API: Screenshot download cleanup skipped QPS session delete selectionTxnId=${selectionTxnId} reason=cache-hit attempt=${attempt}/${maxAttempts}`
                );
            } else if (authMode === 'qpsTicket' || authMode === 'userTicket') {
                debugLog(
                    logger,
                    `AUDIT API: Screenshot download cleanup skipped QPS session delete selectionTxnId=${selectionTxnId} reason=no-session-cookie attempt=${attempt}/${maxAttempts}`
                );
            }
        }
    }

    return null;
}
