import Fastify from 'fastify';
import FastifyRateLimit from '@fastify/rate-limit';
import FastifyCors from '@fastify/cors';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';

import globals from '../globals.js';
import { checkCompatibility } from './audit-qs-compatibility.js';
import { downloadScreenshot, storeReceivedScreenshot } from './audit-screenshots.js';
import {
    createImageRoom,
    createReceivedImages,
    IMAGE_EVENT_TYPE,
    IMAGE_UPLOAD_BODY_LIMIT,
    MAX_IMAGE_BYTES,
    MAX_IMAGE_MEMORY_BYTES,
    readImageUpload,
} from './audit-event-image.js';
import { writeAuditEventToDestinations } from './audit-destinations/index.js';
import { getPort, isHostAllowed, parseAllowedHosts } from './audit-screenshot-hosts.js';
import { escapeControlCharacters } from './util/log-text.js';

/**
 * Butler SOS's log, for the messages in this file. An event's text comes from outside Butler SOS,
 * so a line break in it is written as its code, and each message stays on one line.
 *
 * An error with its stack trace has line breaks of its own, and goes to `globals.logger` as it is.
 */
const auditLog = {
    debug: writeOnOneLine('debug'),
    verbose: writeOnOneLine('verbose'),
    info: writeOnOneLine('info'),
    warn: writeOnOneLine('warn'),
    error: writeOnOneLine('error'),
    isLevelEnabled: isLogLevelEnabled,
};

/**
 * Makes the function that logs at one level.
 *
 * @param {'debug' | 'verbose' | 'info' | 'warn' | 'error'} level The log level.
 * @returns {(message: string) => void} Logs a message, on one line.
 */
function writeOnOneLine(level) {
    return (message) => globals.logger[level](escapeControlCharacters(message));
}

/**
 * Tells whether messages of a level are logged at all.
 *
 * @param {string} level The log level.
 * @returns {boolean} True when they are.
 */
function isLogLevelEnabled(level) {
    return globals.logger.isLevelEnabled(level);
}

/** Regex matching a UUID in 8-4-4-4-12 hex format (case-insensitive). */
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CORRELATION_ID_MAX_LENGTH = 64;

/**
 * Exact set of event type strings accepted by this API.
 * Any type not in this set must match EVENT_WILDCARD_REGEX to be valid.
 */
const VALID_EVENT_TYPES = new Set([
    'selection.state.changed',
    'object.visibility.changed',
    'object.view.duration',
    'navigation.sheet.loaded',
    'app.model.validated',
    'screenshot.url.received',
    'event.bookmark',
    'event.unsupported.visualization',
    'audit.event',
]);

/** The one event type accepted by the route that takes the image with the event. */
const IMAGE_ROUTE_EVENT_TYPES = new Set([IMAGE_EVENT_TYPE]);

/**
 * Value Audit.qs sends in `payload.event.screenshotUrl` when it could not capture an image of a
 * chart. Accepted by the API and cleared before handling and storage so destinations record no URL.
 */
const NO_SCREENSHOT_AVAILABLE = 'no-screenshot-available';

/** Matches dynamic `event.{value}` types; requires at least one character after the dot. */
const EVENT_WILDCARD_REGEX = /^event\..+$/;
const MISSING_AUDIT_QS_WARN_WINDOW_MS = 60_000;
const MISSING_AUDIT_QS_WARN_STATE_TTL_MS = 15 * 60_000;
const MISSING_AUDIT_QS_WARN_CLEANUP_INTERVAL_MS = 60_000;

/** Per-source-IP rate-limit violation tracking (mirrors the missing-version WARN throttle). */
const RATE_LIMIT_WARN_THROTTLE_MS = 60_000;
const RATE_LIMIT_STATE_TTL_MS = 15 * 60_000;
const RATE_LIMIT_CLEANUP_INTERVAL_MS = 60_000;

/**
 * How long a request may take to arrive. Node.js looks every 30 seconds, so one that never ends is
 * cut off after 60 to 90. Audit.qs itself gives up on an image after 30.
 */
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Compares two strings using a constant-time algorithm to prevent timing attacks.
 *
 * Falls back to a dummy comparison when the strings have different lengths so that
 * timing does not reveal the expected token length.
 *
 * @param {string} a First string.
 * @param {string} b Second string.
 * @returns {boolean} True if the strings are equal.
 */
function safeStringEqual(a, b) {
    try {
        const bufA = Buffer.from(a, 'utf8');
        const bufB = Buffer.from(b, 'utf8');
        if (bufA.length !== bufB.length) {
            // Run a dummy timingSafeEqual so the branch does not become a timing oracle.
            crypto.timingSafeEqual(bufA, bufA);
            return false;
        }
        return crypto.timingSafeEqual(bufA, bufB);
    } catch {
        return false;
    }
}

/**
 * Normalizes a possibly duplicated HTTP header value to a single string.
 *
 * @param {string | string[] | undefined} headerValue - Header value from Fastify request headers.
 * @returns {string | undefined} First header value when duplicated, otherwise the original string.
 */
function normalizeHeaderToSingleValue(headerValue) {
    const stringValue = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    if (typeof stringValue !== 'string') {
        return undefined;
    }

    const firstValue = stringValue.split(',')[0]?.trim();
    if (!firstValue) {
        return undefined;
    }

    return firstValue;
}

/**
 * @typedef {object} AuditEventEnvelope
 * @property {number} schemaVersion - Schema version of the envelope.
 * @property {string} eventId - Unique ID for this event.
 * @property {string} [correlationId] - Optional correlation ID linking related events.
 * @property {string} timestamp - ISO-8601 timestamp.
 * @property {string} type - Message type identifier.
 * @property {Record<string, unknown>} [source] - Optional source metadata.
 * @property {Record<string, unknown>} payload - Event-type-specific payload.
 */

/**
 * Builds a consistent audit API response.
 *
 * @param {import('fastify').FastifyReply} reply - Fastify reply object.
 * @param {number} statusCode - HTTP status code.
 * @param {string} outcome - One of 'processed', 'dropped', 'error'.
 * @param {string} [reason] - Human-readable explanation.
 * @param {object} [details] - Optional additional data.
 * @returns {import('fastify').FastifyReply} The reply with the response sent.
 */
function buildAuditResponse(reply, statusCode, outcome, reason, details) {
    const body = {
        status: statusCode >= 400 ? 'error' : 'accepted',
        receivedAt: new Date().toISOString(),
        outcome,
    };
    if (reason) body.reason = reason;
    if (details) body.details = details;
    return reply.code(statusCode).send(body);
}

/**
 * @typedef {object} AuditRequestContext
 * @property {string} ip - Client IP address.
 * @property {Buffer} [image] - The PNG image that came with the event, if one did.
 */

/**
 * Validates semantic constraints on a parsed audit event envelope.
 *
 * All checks run unconditionally (no short-circuit) so that all violations
 * are surfaced in a single warning rather than requiring multiple retries.
 *
 * @param {AuditEventEnvelope} envelope - Parsed request body (already passed Fastify schema validation).
 * @param {boolean} hasImage - True for an event that came with its image. Such events have a type of
 *   their own, which is refused without an image, as every other type is with one.
 * @returns {{ valid: boolean, reasons: string[] }} Result with every failure reason collected.
 */
function validateEnvelopeConstraints(envelope, hasImage) {
    const reasons = [];

    if (envelope.eventId !== undefined && !UUID_REGEX.test(envelope.eventId)) {
        reasons.push(`eventId is not a valid UUID ("${envelope.eventId}")`);
    }

    if (
        envelope.correlationId !== undefined &&
        envelope.correlationId.length > CORRELATION_ID_MAX_LENGTH
    ) {
        reasons.push(
            `correlationId exceeds ${CORRELATION_ID_MAX_LENGTH} characters (length=${envelope.correlationId.length})`
        );
    }

    const appId = envelope.payload?.context?.appId;
    if (appId !== undefined && !UUID_REGEX.test(appId)) {
        reasons.push(`payload.context.appId is not a valid UUID ("${appId}")`);
    }

    const knownType = hasImage
        ? IMAGE_ROUTE_EVENT_TYPES.has(envelope.type)
        : VALID_EVENT_TYPES.has(envelope.type) || EVENT_WILDCARD_REGEX.test(envelope.type);
    if (!knownType) {
        reasons.push(`type is not a recognised event type ("${envelope.type}")`);
    }

    return { valid: reasons.length === 0, reasons };
}

/**
 * Returns the Fastify route schema for the audit events endpoint.
 *
 * The schema validates the incoming audit event envelope (versioned message)
 * and defines the success response payload.
 *
 * The envelope is intentionally forward-compatible:
 * - `additionalProperties: true` allows adding fields without breaking older servers.
 * - `payload` is open-ended to allow future message type expansions.
 *
 * @returns {import('fastify').RouteShorthandOptions['schema']} Fastify schema for request/response.
 */
function getAuditEventSchema() {
    return {
        body: {
            type: 'object',
            properties: {
                schemaVersion: { type: 'integer', minimum: 1 },
                eventId: { type: 'string', minLength: 1 },
                correlationId: { type: 'string' },
                timestamp: { type: 'string', format: 'date-time' },
                type: { type: 'string', minLength: 1 },
                source: {
                    type: 'object',
                    properties: {
                        kind: { type: 'string', enum: ['qlik-sense-extension'] },
                        name: { type: 'string', enum: ['audit-qs'] },
                        version: { type: 'string', minLength: 1 },
                    },
                    additionalProperties: false,
                },
                payload: {
                    type: 'object',
                    additionalProperties: true,
                },
            },
            required: ['schemaVersion', 'eventId', 'timestamp', 'type', 'payload'],
            additionalProperties: true,
        },
        response: {
            202: {
                type: 'object',
                properties: {
                    status: { type: 'string' },
                    receivedAt: { type: 'string', format: 'date-time' },
                    outcome: { type: 'string' },
                },
                required: ['status', 'receivedAt', 'outcome'],
            },
        },
    };
}

/**
 * Builds CORS configuration for the audit events API.
 *
 * Since the audit extension calls the API from a browser, CORS must be configured.
 * Best-practice default is to disable CORS unless explicitly allow-listed.
 *
 * Supported behavior:
 * - Empty list => CORS disabled (`origin: false`).
 * - Includes `*` => allow any origin (not recommended except for controlled testing).
 * - Otherwise => only allow listed origins.
 *
 * @param {unknown} corsOriginList - Value from config (`Butler-SOS.auditEvents.cors.allowedOrigins`).
 *
 * @returns {import('@fastify/cors').FastifyCorsOptions} CORS options for `@fastify/cors`.
 */
function buildCorsOptions(corsOriginList) {
    const origins = Array.isArray(corsOriginList) ? corsOriginList : [];

    // Best-practice default: no CORS unless explicitly configured.
    if (origins.length === 0) {
        return { origin: false };
    }

    // If wildcard is present, use a static '*' header — never reflect the request Origin,
    // as reflected-origin responses are flagged as CORS misconfiguration (CWE-942).
    if (origins.includes('*')) {
        return {
            origin: '*',
            credentials: false,
            methods: ['GET', 'POST', 'OPTIONS'],
        };
    }

    return {
        origin: origins,
        credentials: false,
        methods: ['GET', 'POST', 'OPTIONS'],
    };
}

/**
 * Extracts the bearer token from an HTTP Authorization header.
 *
 * @param {unknown} authorizationHeader - Value of the `Authorization` header.
 *
 * @returns {string|null} The extracted token, or null if not present/invalid.
 */
function getBearerToken(authorizationHeader) {
    if (!authorizationHeader || typeof authorizationHeader !== 'string') return null;
    const prefix = 'bearer ';
    if (!authorizationHeader.toLowerCase().startsWith(prefix)) return null;
    const token = authorizationHeader.slice(prefix.length).trim();
    return token || null;
}

/**
 * Loads HTTPS/TLS server options for Fastify from configuration.
 *
 * @param {unknown} tlsConfig
 *   Configuration object (expected to be `Butler-SOS.auditEvents.tls`).
 * @returns {import('node:https').ServerOptions|null}
 *   HTTPS server options when enabled, otherwise null.
 */
function loadAuditEventsTlsOptions(tlsConfig) {
    if (!tlsConfig || typeof tlsConfig !== 'object') return null;
    if (tlsConfig.enable !== true) return null;

    const certPath = typeof tlsConfig.cert === 'string' ? tlsConfig.cert : '';
    const keyPath = typeof tlsConfig.key === 'string' ? tlsConfig.key : '';
    if (!certPath || !keyPath) {
        throw new Error('AUDIT API: tls.enable=true requires tls.cert and tls.key');
    }

    const resolvedCertPath = path.resolve(process.cwd(), certPath);
    const resolvedKeyPath = path.resolve(process.cwd(), keyPath);

    /** @type {import('node:https').ServerOptions} */
    const httpsOptions = {
        cert: fs.readFileSync(resolvedCertPath),
        key: fs.readFileSync(resolvedKeyPath),
    };

    if (typeof tlsConfig.ca === 'string' && tlsConfig.ca.length > 0) {
        const resolvedCaPath = path.resolve(process.cwd(), tlsConfig.ca);
        httpsOptions.ca = fs.readFileSync(resolvedCaPath);
    }

    if (typeof tlsConfig.passphrase === 'string' && tlsConfig.passphrase.length > 0) {
        httpsOptions.passphrase = tlsConfig.passphrase;
    }

    if (typeof tlsConfig.minVersion === 'string' && tlsConfig.minVersion.length > 0) {
        httpsOptions.minVersion = tlsConfig.minVersion;
    }

    return httpsOptions;
}

/**
 * Writes a debug message when the provided logger supports debug logging.
 *
 * @param {object} logger Logger instance.
 * @param {string} message Message to log.
 */
function debugLog(logger, message) {
    if (logger && typeof logger.debug === 'function') {
        logger.debug(message);
    }
}

/**
 * Writes a verbose message when the provided logger supports it, otherwise falls back to debug.
 *
 * @param {object} logger Logger instance.
 * @param {string} message Message to log.
 */
function verboseLog(logger, message) {
    if (logger && typeof logger.verbose === 'function') {
        logger.verbose(message);
        return;
    }

    debugLog(logger, message);
}

/**
 * Returns a URL summary suitable for debug logs without sensitive query values.
 *
 * @param {unknown} rawUrl URL to summarize.
 * @returns {string} Compact URL summary.
 */
function summarizeUrlForDebug(rawUrl) {
    if (typeof rawUrl !== 'string' || rawUrl.length === 0) return 'url=missing';

    try {
        const url = new URL(rawUrl);
        const queryKeys = Array.from(url.searchParams.keys()).join(',') || 'none';
        return `origin=${url.origin} path=${url.pathname} queryKeys=${queryKeys} serverNodeId=${
            url.searchParams.get('serverNodeId') || 'n/a'
        } hasQlikTicket=${url.searchParams.has('qlikTicket')}`;
    } catch {
        return 'url=invalid';
    }
}

/**
 * Returns sorted own-property names for debug logging.
 *
 * @param {unknown} value Candidate object.
 * @returns {string} Comma-delimited keys, or `none`.
 */
function summarizeKeysForDebug(value) {
    if (!value || typeof value !== 'object') return 'none';
    const keys = Object.keys(value).sort();
    return keys.length > 0 ? keys.join(',') : 'none';
}

/**
 * Builds a compact summary of screenshot download config.
 *
 * @param {unknown} config Screenshot download config.
 * @returns {string} Config summary for debug logs.
 */
function summarizeScreenshotConfigForDebug(config) {
    const cfg = config && typeof config === 'object' ? config : {};
    const storageTargets = Array.isArray(cfg.storageTargets) ? cfg.storageTargets : [];
    const enabledStorageTargets = storageTargets.filter((target) => target?.enable === true);
    const metadataConfig = cfg.addInImageMetadata;
    const metadataFields =
        metadataConfig && typeof metadataConfig === 'object' && metadataConfig.fields
            ? Object.entries(metadataConfig.fields)
                  .filter(([, enabled]) => enabled === true)
                  .map(([name]) => name)
                  .join(',') || 'none'
            : 'none';

    return `timeoutMs=${cfg.downloadTimeoutMs ?? 'n/a'} authMode=${
        cfg.auth?.mode || 'none'
    } storageTargets=${storageTargets.length} enabledStorageTargets=${
        enabledStorageTargets.length
    } metadataEnabled=${metadataConfig?.enable === true} metadataFields=${metadataFields}`;
}

/**
 * Tells whether screenshots are to be stored.
 *
 * @returns {boolean} True when `auditEvents.destination.screenshots.enable` is set.
 */
function areScreenshotsEnabled() {
    const key = 'Butler-SOS.auditEvents.destination.screenshots.enable';
    return globals.config.has(key) && globals.config.get(key) === true;
}

/**
 * Tells whether an image sent with its event would be stored: screenshots are enabled, and at
 * least one place to store them in is.
 *
 * @returns {boolean} True when it would.
 */
function canStoreReceivedImages() {
    if (!areScreenshotsEnabled()) return false;
    const targets = globals.config.get(
        'Butler-SOS.auditEvents.destination.screenshots.storageTargets'
    );
    return Array.isArray(targets) && targets.some((target) => target?.enable === true);
}

/**
 * Reads the settings that say how a screenshot is stored, however it got here.
 *
 * @returns {object} `addInImageMetadata` and `storageTargets` from the config file.
 */
function readScreenshotStorageConfig() {
    const prefix = 'Butler-SOS.auditEvents.destination.screenshots';
    return {
        addInImageMetadata: globals.config.has(`${prefix}.addInImageMetadata`)
            ? globals.config.get(`${prefix}.addInImageMetadata`)
            : undefined,
        storageTargets: globals.config.get(`${prefix}.storageTargets`),
    };
}

/**
 * Creates per-message-type handlers for audit event envelopes.
 *
 * The API is designed to be extensible: add more keys to the returned object
 * to support new `envelope.type` values.
 *
 * @param {object} logger - Logger instance to use.
 *
 * @returns {Record<string, (envelope: unknown, requestContext: AuditRequestContext) => Promise<object | undefined>>}
 *   Map from `envelope.type` to async handler. Handlers may return optional metadata.
 */
function createTypeHandlers(logger) {
    /**
     * Safely stringify values for logging.
     *
     * @param {unknown} value - Value to stringify.
     * @param {number} [maxLen] - Max string length before truncation.
     * @returns {string} JSON string (possibly truncated) suitable for logs.
     */
    function safeJsonForLog(value, maxLen = 8000) {
        try {
            const s = JSON.stringify(value);
            if (typeof s !== 'string') return '';
            return s.length > maxLen ? `${s.slice(0, maxLen)}…(truncated)` : s;
        } catch (err) {
            return '[unserializable]';
        }
    }

    /**
     * Picks a small, stable subset of fields from Qlik SelectionObject items.
     *
     * @param {unknown} details - Raw SelectionObject selections array.
     * @returns {Array<{qField?: unknown, qSelectedCount?: unknown, qSelected?: unknown}>}
     *   Reduced selection list for logging.
     */
    function pickSelectionDetailsForLog(details) {
        if (!Array.isArray(details)) return [];
        return details.map((d) => {
            const obj =
                d && typeof d === 'object' ? /** @type {Record<string, unknown>} */ (d) : {};
            return {
                qField: obj.qField,
                qSelectedCount: obj.qSelectedCount,
                qSelected: obj.qSelected,
            };
        });
    }

    /**
     * Handles a selection state change event.
     *
     * @param {unknown} envelope - The received audit event envelope.
     * @param {AuditRequestContext} requestContext - Minimal request context.
     *
     * @returns {Promise<object | undefined>} Optional metadata for downstream destinations.
     */
    async function handleSelectionStateChanged(envelope, requestContext) {
        const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
        const details = envelope?.payload?.event?.details;
        const selectionDetails = pickSelectionDetailsForLog(details);

        verboseLog(
            logger,
            `AUDIT API: selection.state.changed eventId=${envelope?.eventId} selectionTxnId=${selectionTxnId} details=${safeJsonForLog(
                selectionDetails,
                20000
            )} ip=${requestContext.ip}`
        );

        return {
            selectionDetails,
        };
    }

    /**
     * Handles an app model validated event.
     *
     * @param {unknown} envelope - The received audit event envelope.
     * @param {AuditRequestContext} requestContext - Minimal request context.
     *
     * @returns {Promise<object | undefined>} Optional metadata for downstream destinations.
     */
    async function handleAppModelValidated(envelope, requestContext) {
        const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
        const dataStateId = envelope?.payload?.event?.dataStateId;
        verboseLog(
            logger,
            `AUDIT API: app.model.validated eventId=${envelope?.eventId} selectionTxnId=${selectionTxnId} dataStateId=${dataStateId} ip=${requestContext.ip}`
        );

        return {
            dataStateId,
        };
    }

    /**
     * Logs the values that were on screen in a captured object, at debug level.
     *
     * @param {AuditEventEnvelope} envelope - The received audit event envelope.
     * @returns {void}
     */
    function logObjectData(envelope) {
        const objectData = envelope?.payload?.event?.objectData ?? null;
        if (objectData) {
            logger.debug(
                `AUDIT API: objectData for eventId=${envelope.eventId}: objectType=${objectData.objectType ?? 'unknown'} dimensions=${objectData.dimensions?.length ?? 0} measures=${objectData.measures?.length ?? 0}`
            );
            logger.debug(
                `AUDIT API: objectData detail for eventId=${envelope.eventId}: ${JSON.stringify(objectData)}`
            );
        } else {
            logger.debug(`AUDIT API: No objectData present for eventId=${envelope.eventId}`);
        }
    }

    /**
     * Handles a screenshot whose image came with the event.
     *
     * Nothing is downloaded, so the settings for downloads (timeout, sign-in and
     * `allowedImageDownloadHosts`) don't apply.
     *
     * @param {AuditEventEnvelope} envelope - The received audit event envelope.
     * @param {AuditRequestContext} requestContext - Minimal request context, with the image.
     *
     * @returns {Promise<object | undefined>} Where the image was saved, for downstream destinations.
     */
    async function handleScreenshotImageReceived(envelope, requestContext) {
        const { objectId, selectionTxnId, dataStateId } = envelope.payload.event;

        logger.verbose(
            `AUDIT API: ${IMAGE_EVENT_TYPE} eventId=${envelope.eventId} objectId=${objectId} selectionTxnId=${selectionTxnId} dataStateId=${dataStateId} imageBytes=${requestContext.image.length} ip=${requestContext.ip}`
        );
        logObjectData(envelope);

        if (!areScreenshotsEnabled()) {
            debugLog(
                logger,
                `AUDIT API: Received screenshot not stored eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} reason=disabled`
            );
            return undefined;
        }

        const result = await storeReceivedScreenshot(
            requestContext.image,
            envelope,
            { enable: true, ...readScreenshotStorageConfig() },
            logger
        );
        return result ? { screenshot: { savedPaths: result.savedPaths } } : undefined;
    }

    /**
     * Handles a screenshot URL notification sent by the audit extension.
     *
     * @param {unknown} envelope - The received audit event envelope.
     * @param {AuditRequestContext} requestContext - Minimal request context.
     *
     * @returns {Promise<object | undefined>} Optional metadata for downstream destinations.
     */
    async function handleScreenshotUrlReceived(envelope, requestContext) {
        // Envelope shape is validated at the route level. Payload remains intentionally open-ended.
        const screenshotUrl = envelope?.payload?.event?.screenshotUrl;
        const objectId = envelope?.payload?.event?.objectId;
        const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
        const dataStateId = envelope?.payload?.event?.dataStateId;
        const objectData = envelope?.payload?.event?.objectData ?? null;

        logger.verbose(
            `AUDIT API: screenshot.url.received eventId=${envelope.eventId} objectId=${objectId} selectionTxnId=${selectionTxnId} dataStateId=${dataStateId} urlSummary="${summarizeUrlForDebug(screenshotUrl)}" ip=${requestContext.ip}`
        );

        debugLog(
            logger,
            `AUDIT API: screenshot.url.received debug eventId=${envelope.eventId} correlationId=${
                envelope?.correlationId || 'n/a'
            } objectId=${objectId} objectType=${
                envelope?.payload?.event?.objectType || objectData?.objectType || 'n/a'
            } urlSummary="${summarizeUrlForDebug(screenshotUrl)}" payloadKeys=${summarizeKeysForDebug(
                envelope?.payload
            )} eventKeys=${summarizeKeysForDebug(envelope?.payload?.event)}`
        );

        logObjectData(envelope);

        const screenshotsEnabled = areScreenshotsEnabled();

        debugLog(
            logger,
            `AUDIT API: Screenshot download enable check eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} enabled=${screenshotsEnabled}`
        );

        if (!screenshotsEnabled) {
            debugLog(
                logger,
                `AUDIT API: Screenshot download skipped eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} reason=disabled`
            );
            return;
        }
        if (typeof screenshotUrl !== 'string' || screenshotUrl.length === 0) {
            debugLog(
                logger,
                `AUDIT API: Screenshot download skipped eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} reason=no-screenshot`
            );
            return;
        }

        // SSRF protection: enforce an explicit hostname allow-list (fail-closed).
        // Absent, null, or empty allowedImageDownloadHosts → block all downloads.
        const rawAllowedHosts = globals.config.has(
            'Butler-SOS.auditEvents.destination.screenshots.allowedImageDownloadHosts'
        )
            ? globals.config.get(
                  'Butler-SOS.auditEvents.destination.screenshots.allowedImageDownloadHosts'
              )
            : null;
        const allowedImageDownloadHosts =
            Array.isArray(rawAllowedHosts) && rawAllowedHosts.length > 0 ? rawAllowedHosts : null;

        if (allowedImageDownloadHosts === null) {
            logger.warn(
                `AUDIT API: Screenshot download blocked — no allowedImageDownloadHosts configured eventId=${envelope.eventId} selectionTxnId=${selectionTxnId}`
            );
            return;
        }

        let parsedScreenshotUrl;
        try {
            parsedScreenshotUrl = new URL(screenshotUrl);
        } catch {
            logger.warn(
                `AUDIT API: Screenshot download blocked — screenshotUrl is not a valid absolute URL eventId=${envelope.eventId} selectionTxnId=${selectionTxnId}`
            );
            return;
        }

        const hostname = parsedScreenshotUrl.hostname.toLowerCase();
        const allowedHosts = parseAllowedHosts(allowedImageDownloadHosts);
        if (!isHostAllowed(parsedScreenshotUrl, allowedHosts)) {
            // The host can be listed for other ports only.
            const port = allowedHosts.some((allowed) => allowed.hostname === hostname)
                ? ` with port ${getPort(parsedScreenshotUrl)}`
                : '';
            logger.warn(
                `AUDIT API: Screenshot download blocked — hostname '${hostname}'${port} is not in allowedImageDownloadHosts eventId=${envelope.eventId} selectionTxnId=${selectionTxnId}`
            );
            return;
        }

        const screenshotDownloadConfig = {
            enable: true,
            downloadTimeoutMs: globals.config.get(
                'Butler-SOS.auditEvents.destination.screenshots.downloadTimeoutMs'
            ),
            ...readScreenshotStorageConfig(),
            auth: globals.config.has('Butler-SOS.auditEvents.destination.screenshots.auth')
                ? globals.config.get('Butler-SOS.auditEvents.destination.screenshots.auth')
                : undefined,
            allowedImageDownloadHosts,
        };

        debugLog(
            logger,
            `AUDIT API: Screenshot download config eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} ${summarizeScreenshotConfigForDebug(
                screenshotDownloadConfig
            )}`
        );

        debugLog(
            logger,
            `AUDIT API: Calling screenshot downloader eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} urlSummary="${summarizeUrlForDebug(
                screenshotUrl
            )}"`
        );

        const result = await downloadScreenshot(
            screenshotUrl,
            envelope,
            screenshotDownloadConfig,
            logger
        );

        debugLog(
            logger,
            `AUDIT API: Screenshot downloader result eventId=${envelope.eventId} selectionTxnId=${selectionTxnId} savedPathCount=${
                Array.isArray(result?.savedPaths) ? result.savedPaths.length : 0
            } resultPresent=${result ? 'true' : 'false'}`
        );

        if (
            result?.savedPaths &&
            Array.isArray(result.savedPaths) &&
            result.savedPaths.length > 0
        ) {
            return {
                screenshot: {
                    savedPaths: result.savedPaths,
                },
            };
        }

        debugLog(
            logger,
            `AUDIT API: Screenshot handler produced no destination extras eventId=${envelope.eventId} selectionTxnId=${selectionTxnId}`
        );

        return undefined;
    }

    /**
     * Handles an "unsupported visualization" warning emitted by the audit extension.
     *
     * This is used when the extension falls back to the default handler for a visualization
     * type (for example box plots), which may lead to empty screenshots.
     *
     * @param {unknown} envelope - The received audit event envelope.
     * @param {AuditRequestContext} requestContext - Minimal request context.
     *
     * @returns {Promise<void>}
     */
    async function handleUnsupportedVisualization(envelope, requestContext) {
        const objectId = envelope?.payload?.event?.objectId;
        const vizType = envelope?.payload?.event?.vizType;
        const title = envelope?.payload?.event?.title;
        const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
        const dataStateId = envelope?.payload?.event?.dataStateId;
        const trigger = envelope?.payload?.event?.trigger;

        logger.warn(
            `AUDIT API: event.unsupported.visualization eventId=${envelope?.eventId} objectId=${objectId} vizType=${vizType} title=${title} selectionTxnId=${selectionTxnId} dataStateId=${dataStateId} trigger=${trigger} ip=${requestContext.ip}`
        );
    }

    /**
     * Handles a view duration event (object was visible for a measured duration).
     *
     * @param {unknown} envelope - The received audit event envelope.
     * @param {AuditRequestContext} requestContext - Minimal request context.
     *
     * @returns {Promise<object | undefined>} Optional metadata for downstream destinations.
     */
    async function handleObjectViewDuration(envelope, requestContext) {
        const objectId = envelope?.payload?.event?.objectId;
        const durationMs = envelope?.payload?.event?.duration;
        const enteredAt = envelope?.payload?.event?.enteredAt;
        const leftAt = envelope?.payload?.event?.leftAt;
        const selectionTxnId = envelope?.payload?.event?.selectionTxnId;
        const enterSelectionTxnId = envelope?.payload?.event?.enterSelectionTxnId;
        const leaveSelectionTxnId = envelope?.payload?.event?.leaveSelectionTxnId;

        verboseLog(
            logger,
            `AUDIT API: object.view.duration eventId=${envelope?.eventId} objectId=${objectId} durationMs=${durationMs} enteredAt=${enteredAt} leftAt=${leftAt} selectionTxnId=${selectionTxnId} enterSelectionTxnId=${enterSelectionTxnId} leaveSelectionTxnId=${leaveSelectionTxnId} ip=${requestContext.ip}`
        );
    }

    return {
        'selection.state.changed': handleSelectionStateChanged,
        'app.model.validated': handleAppModelValidated,
        'screenshot.url.received': handleScreenshotUrlReceived,
        [IMAGE_EVENT_TYPE]: handleScreenshotImageReceived,
        'event.unsupported.visualization': handleUnsupportedVisualization,
        'object.view.duration': handleObjectViewDuration,
    };
}

/**
 * Creates AJV validators for audit-event payloads, keyed by `envelope.type`.
 *
 * If a type is missing from the returned map, no payload validation is performed.
 *
 * @returns {{ validatePayloadByType: Record<string, import('ajv').ValidateFunction> }} Validators keyed by message type.
 */
function createPayloadValidators() {
    const ajv = new Ajv({ allErrors: true, strict: false, allowUnionTypes: true });
    addFormats(ajv);

    /**
     * Upper bound for every pixel dimension and offset in a `crop` object except `scrollTop`.
     *
     * 32767 is the maximum canvas dimension browsers will render, so it is also the largest
     * a genuine screenshot from the extension can be. A value above it cannot describe a real
     * rendered image, and only serves to drive absurd buffer offsets and PNG allocations.
     */
    const MAX_CROP_PIXELS = 32767;

    /**
     * Upper bound for `crop.scrollTop`, which is a scroll position rather than a dimension of
     * the image.
     *
     * The extension sends a scroll container's raw `Element.scrollTop`, and how large that gets
     * depends on the object. Legacy tables and pivot tables page their rows, so their scroll
     * area stays within about a page (measured on Sense May 2026: at most 87 px on a
     * 71,923-row table, 151 px on a 480-row pivot). An sn-table's scroller is as tall as all
     * of its rows (measured: 1,798,133 px for the same 71,923 rows), and on Sense versions
     * where Audit.qs finds that scroller it sends the absolute offset. Capping this at
     * MAX_CROP_PIXELS rejected those events with a 422 and dropped them entirely.
     *
     * 33554432 (2^25) is the largest layout size a browser can represent: Chromium and WebKit
     * store layout positions as 32-bit fixed point with 1/64 px precision, and Firefox's
     * limit is lower still. No real scroll offset can exceed it.
     *
     * This bound does not keep the download path safe on its own. Audit.qs makes the Printing
     * render taller by the scroll offset, so a large value can come with a very tall image,
     * and the decode budget (MAX_DECODED_PIXELS) is what keeps that from being decoded.
     * Within the budget, the composite step runs only when `scrollAreaOffsetY + scrollTop`
     * falls inside the decoded image, and its output is never larger than that image.
     */
    const MAX_SCROLL_TOP_PIXELS = 33554432;

    /**
     * Schema for the `crop` rectangle sent by the browser extension.
     *
     * `crop` is the one part of the screenshot payload that reaches arithmetic without passing
     * through AJV: the download path checks only that `width` and `height` are positive
     * numbers, then feeds `top`, `left`, `scrollTop`, `scrollAreaOffsetY` and
     * `renderingOverflow` straight into buffer offset calculations and PNG allocation. The
     * consequences were bounded -- range errors are caught and the uncropped image is used --
     * but the work was wasted and the values were attacker-controlled.
     *
     * Every field is bounded to a non-negative pixel count no larger than a renderable image,
     * apart from `scrollTop`, which is bounded by the largest possible scroll offset instead
     * (see MAX_SCROLL_TOP_PIXELS). Those bounds are where the value is: they stop absurd
     * magnitudes and negative offsets reaching buffer arithmetic.
     *
     * Deliberately `number` rather than `integer`. Browser geometry is fractional -- the
     * extension takes `scrollTop` straight from `Element.scrollTop`, which the CSSOM spec
     * defines as a double and which really is fractional at non-100% browser zoom and on
     * fractional-DPI displays. Requiring integers here would reject those perfectly legitimate
     * events with a 422 and silently drop the screenshot for any user who happens to be
     * zoomed in. Integrality is enforced where it actually matters instead, by flooring the
     * values before they are used in offset arithmetic.
     *
     * `additionalProperties` stays true, as everywhere else in these payload schemas, so a
     * future extension release can add fields without being rejected by an older Butler SOS.
     *
     * `null` is accepted and means "no crop", exactly like an absent field. Audit.qs sends
     * `crop: null` whenever the screenshot came from one of its fallback capture paths rather
     * than the Printing REST API, and the download path skips cropping for any crop that is
     * not an object with positive `width` and `height`. `properties` and `required` only
     * apply when the value is an object, so they do not constrain `null`.
     */
    const cropSchema = {
        type: ['object', 'null'],
        properties: {
            top: { type: 'number', minimum: 0, maximum: MAX_CROP_PIXELS },
            left: { type: 'number', minimum: 0, maximum: MAX_CROP_PIXELS },
            width: { type: 'number', exclusiveMinimum: 0, maximum: MAX_CROP_PIXELS },
            height: { type: 'number', exclusiveMinimum: 0, maximum: MAX_CROP_PIXELS },
            scrollTop: { type: 'number', minimum: 0, maximum: MAX_SCROLL_TOP_PIXELS },
            scrollAreaOffsetY: { type: 'number', minimum: 0, maximum: MAX_CROP_PIXELS },
            renderingOverflow: { type: 'number', minimum: 0, maximum: MAX_CROP_PIXELS },
        },
        required: ['width', 'height'],
        additionalProperties: true,
    };

    /**
     * Payload schema for screenshot.url.received.
     *
     * Expected shape: { event: { screenshotUrl?: string, objectId?: string, crop?: object | null } }
     *
     * `screenshotUrl` may be absent or the sentinel `no-screenshot-available` when Audit.qs could
     * not capture an image for the chart; any other value must be a valid URI.
     */
    const screenshotUrlReceivedPayloadSchema = {
        type: 'object',
        properties: {
            context: {
                type: 'object',
                properties: {
                    appId: { type: 'string' },
                    appName: { type: 'string', maxLength: 64 },
                    sheetId: { type: 'string', maxLength: 64 },
                    sheetName: { type: 'string', maxLength: 64 },
                    user: { type: 'string', maxLength: 256 },
                    userAgent: { type: 'string', maxLength: 512 },
                },
                additionalProperties: true,
            },
            event: {
                type: 'object',
                properties: {
                    screenshotUrl: {
                        anyOf: [
                            { type: 'string', minLength: 1, maxLength: 2048, format: 'uri' },
                            { const: NO_SCREENSHOT_AVAILABLE },
                        ],
                    },
                    objectId: { type: ['string', 'null'], maxLength: 64 },
                    selectionTxnId: { type: 'string', minLength: 1, maxLength: 36, format: 'uuid' },
                    crop: cropSchema,
                },
                required: ['selectionTxnId'],
                additionalProperties: true,
            },
        },
        required: ['event'],
        additionalProperties: true,
    };

    /**
     * Payload schema for screenshot.image.received: as for screenshot.url.received, without the
     * URL. The image is the request's other part.
     */
    const { screenshotUrl: _screenshotUrl, ...imageEventProperties } =
        screenshotUrlReceivedPayloadSchema.properties.event.properties;
    const screenshotImageReceivedPayloadSchema = {
        ...screenshotUrlReceivedPayloadSchema,
        properties: {
            ...screenshotUrlReceivedPayloadSchema.properties,
            event: {
                type: 'object',
                properties: imageEventProperties,
                required: ['selectionTxnId'],
                additionalProperties: true,
            },
        },
    };

    /**
     * Payload schema for event.unsupported.visualization.
     *
     * Expected shape: { event: { objectId?: string, vizType: string, selectionTxnId: string } }
     */
    const unsupportedVisualizationPayloadSchema = {
        type: 'object',
        properties: {
            context: {
                type: 'object',
                properties: {
                    appId: { type: 'string' },
                    appName: { type: 'string', maxLength: 64 },
                    sheetId: { type: 'string', maxLength: 64 },
                    sheetName: { type: 'string', maxLength: 64 },
                    user: { type: 'string', maxLength: 256 },
                    userAgent: { type: 'string', maxLength: 512 },
                },
                additionalProperties: true,
            },
            event: {
                type: 'object',
                properties: {
                    objectId: { type: ['string', 'null'], maxLength: 64 },
                    vizType: { type: 'string', minLength: 1, maxLength: 64 },
                    title: { type: ['string', 'null'], maxLength: 64 },
                    trigger: { type: ['string', 'null'], maxLength: 64 },
                    dataStateId: { type: ['number', 'string', 'null'] },
                    selectionTxnId: { type: 'string', minLength: 1, maxLength: 36, format: 'uuid' },
                },
                required: ['vizType', 'selectionTxnId'],
                additionalProperties: true,
            },
        },
        required: ['event'],
        additionalProperties: true,
    };

    /**
     * Payload schema for selection.state.changed.
     *
     * Expected shape: { event: { selectionTxnId: string, details: any[] } }
     */
    const selectionStateChangedPayloadSchema = {
        type: 'object',
        properties: {
            context: {
                type: 'object',
                properties: {
                    appId: { type: 'string' },
                    appName: { type: 'string', maxLength: 64 },
                    sheetId: { type: 'string', maxLength: 64 },
                    sheetName: { type: 'string', maxLength: 64 },
                    user: { type: 'string', maxLength: 256 },
                    userAgent: { type: 'string', maxLength: 512 },
                },
                additionalProperties: true,
            },
            event: {
                type: 'object',
                properties: {
                    selectionTxnId: { type: 'string', minLength: 1, maxLength: 36, format: 'uuid' },
                    details: { type: 'array', maxItems: 500 },
                },
                required: ['selectionTxnId', 'details'],
                additionalProperties: true,
            },
        },
        required: ['event'],
        additionalProperties: true,
    };

    /**
     * Payload schema for app.model.validated.
     *
     * Expected shape: { event: { selectionTxnId: string } }
     */
    const appModelValidatedPayloadSchema = {
        type: 'object',
        properties: {
            context: {
                type: 'object',
                properties: {
                    appId: { type: 'string' },
                    appName: { type: 'string', maxLength: 64 },
                    sheetId: { type: 'string', maxLength: 64 },
                    sheetName: { type: 'string', maxLength: 64 },
                    user: { type: 'string', maxLength: 256 },
                    userAgent: { type: 'string', maxLength: 512 },
                },
                additionalProperties: true,
            },
            event: {
                type: 'object',
                properties: {
                    selectionTxnId: { type: 'string', minLength: 1, maxLength: 36, format: 'uuid' },
                    dataStateId: { type: ['integer', 'null'] },
                    captureScheduled: { type: ['boolean', 'null'] },
                },
                required: ['selectionTxnId'],
                additionalProperties: true,
            },
        },
        required: ['event'],
        additionalProperties: true,
    };

    /**
     * Payload schema for object.view.duration.
     *
     * Expected shape: { event: { objectId: string, duration: number, leftAt: ISO string, enteredAt?: ISO string|null } }
     */
    const objectViewDurationPayloadSchema = {
        type: 'object',
        properties: {
            context: {
                type: 'object',
                properties: {
                    appId: { type: 'string' },
                    appName: { type: 'string', maxLength: 64 },
                    sheetId: { type: 'string', maxLength: 64 },
                    sheetName: { type: 'string', maxLength: 64 },
                    user: { type: 'string', maxLength: 256 },
                    userAgent: { type: 'string', maxLength: 512 },
                },
                additionalProperties: true,
            },
            event: {
                type: 'object',
                properties: {
                    objectId: { type: 'string', minLength: 1, maxLength: 64 },
                    duration: { type: 'number', minimum: 0 },
                    enteredAt: { type: ['string', 'null'], format: 'date-time' },
                    leftAt: { type: 'string', format: 'date-time' },
                    visible: { type: ['boolean', 'null'] },
                    selectionTxnId: { type: ['string', 'null'], maxLength: 36 },
                    enterSelectionTxnId: { type: ['string', 'null'], maxLength: 36 },
                    leaveSelectionTxnId: { type: ['string', 'null'], maxLength: 36 },
                    dataStateId: { type: ['integer', 'null'] },
                },
                required: ['objectId', 'duration', 'leftAt'],
                additionalProperties: true,
            },
        },
        required: ['event'],
        additionalProperties: true,
    };

    return {
        validatePayloadByType: {
            'selection.state.changed': ajv.compile(selectionStateChangedPayloadSchema),
            'app.model.validated': ajv.compile(appModelValidatedPayloadSchema),
            'screenshot.url.received': ajv.compile(screenshotUrlReceivedPayloadSchema),
            [IMAGE_EVENT_TYPE]: ajv.compile(screenshotImageReceivedPayloadSchema),
            'event.unsupported.visualization': ajv.compile(unsupportedVisualizationPayloadSchema),
            'object.view.duration': ajv.compile(objectViewDurationPayloadSchema),
        },
    };
}

/**
 * Registers audit event routes and supporting middleware on a Fastify instance.
 *
 * Adds:
 * - `@fastify/cors` for browser-origin calls
 * - `@fastify/rate-limit` to reduce abuse
 * - A simple bearer token check (if `apiToken` is configured)
 * - `POST /api/v1/audit-event` route that validates/logs and dispatches by `type`
 * - `POST /api/v1/audit-event-image` route that does the same for a screenshot event that brings
 *   its image with it
 * - `GET /api/v1/test-connection` route that tells Audit.qs whether this server is compatible, and
 *   whether it takes images
 *
 * @param {import('fastify').FastifyInstance} fastify - Fastify instance to register routes on.
 * @param {object} [options] - Registration options.
 * @param {string} [options.apiToken] - Bearer token expected in `Authorization` header.
 * @param {string[]} [options.corsOrigins] - Allowed CORS origins.
 * @param {object} [options.rateLimitOpts] - Rate limit configuration options.
 *
 * @returns {Promise<void>} Resolves when registration is complete.
 */
async function registerAuditEventRoutes(fastify, { apiToken, corsOrigins, rateLimitOpts } = {}) {
    // CORS (browser calls)
    await fastify.register(FastifyCors, buildCorsOptions(corsOrigins));

    // A request that is still arriving when the server closes is not cut off. It can end after the
    // stop has emptied the queue for the last time.
    let isClosing = false;
    fastify.addHook('preClose', async () => {
        isClosing = true;
    });

    // The server closes the connections that are not in use, and waits for the others until the
    // client closes them. A browser keeps its connection for the next event, so the answer ends it.
    fastify.addHook('onSend', async (_request, reply, payload) => {
        if (isClosing) {
            reply.header('Connection', 'close');
        }
        return payload;
    });

    // Per-source-IP rate-limit violation tracking. In-memory only; cleared on Butler SOS restart.
    /** @type {Map<string, { count: number, firstAt: number, lastAt: number, lastWarnTs: number }>} */
    const rateLimitViolationState = new Map();
    const rateLimitGlobalStats = { count: 0, firstAt: 0, lastAt: 0 };
    let lastRateLimitStateCleanupTs = 0;

    /**
     * Deletes stale per-IP rate-limit entries that have not been seen recently.
     *
     * @param {number} now - Current timestamp in milliseconds.
     * @returns {void}
     */
    function cleanupRateLimitViolationState(now) {
        if (now - lastRateLimitStateCleanupTs < RATE_LIMIT_CLEANUP_INTERVAL_MS) {
            return;
        }

        for (const [ip, state] of rateLimitViolationState.entries()) {
            if (now - state.lastAt > RATE_LIMIT_STATE_TTL_MS) {
                rateLimitViolationState.delete(ip);
            }
        }

        lastRateLimitStateCleanupTs = now;
    }

    // Rate limit (simple abuse protection)
    if (rateLimitOpts?.enable !== false) {
        const maxPerMinute = rateLimitOpts?.maxPerMinute ?? 300;

        await fastify.register(FastifyRateLimit, {
            max: maxPerMinute,
            timeWindow: '1 minute',
            /**
             * Builds a minimal, well-formed 429 response payload. The audit API's error handler
             * detects `statusCode === 429` and skips the error log
             * (and its stack trace); the WARN emitted by `onExceeded` is the
             * authoritative operator signal.
             *
             * @returns {object} A 429 response body tagged with a recognisable code.
             */
            errorResponseBuilder: () => ({
                statusCode: 429,
                error: 'Too Many Requests',
                message: 'Rate limit exceeded',
                code: 'AUDIT_RATE_LIMIT_EXCEEDED',
            }),
            /**
             * Called when a client exceeds the rate limit. Emits a single aggregated
             * WARN per source IP per `RATE_LIMIT_WARN_THROTTLE_MS`, and DEBUG lines
             * for the additional hits inside the same window.
             *
             * @param {import('fastify').FastifyRequest} req - The Fastify request object.
             * @param {string} key - The rate limit key (defaults to client IP address).
             */
            onExceeded: (req, key) => {
                const now = Date.now();
                cleanupRateLimitViolationState(now);
                const ip = req.ip || 'n/a';

                const prev = rateLimitViolationState.get(ip);
                const ipStats = prev
                    ? {
                          count: prev.count + 1,
                          firstAt: prev.firstAt,
                          lastAt: now,
                          lastWarnTs: prev.lastWarnTs,
                      }
                    : { count: 1, firstAt: now, lastAt: now, lastWarnTs: 0 };
                rateLimitViolationState.set(ip, ipStats);

                if (rateLimitGlobalStats.count === 0) {
                    rateLimitGlobalStats.firstAt = now;
                }
                rateLimitGlobalStats.count += 1;
                rateLimitGlobalStats.lastAt = now;

                const shouldEmitWarn =
                    ipStats.lastWarnTs === 0 ||
                    now - ipStats.lastWarnTs >= RATE_LIMIT_WARN_THROTTLE_MS;

                if (shouldEmitWarn) {
                    const ipFirstViolationAgo = Math.max(
                        0,
                        Math.floor((now - ipStats.firstAt) / 1000)
                    );
                    auditLog.warn(
                        `AUDIT API: HTTP rate limit exceeded ip=${ip} url=${req.url} key=${key} ` +
                            `max=${maxPerMinute}/1m ` +
                            `ipViolations=${ipStats.count} ipFirstViolationAgo=${ipFirstViolationAgo}s ` +
                            `globalViolations=${rateLimitGlobalStats.count} ` +
                            `windowSeconds=${Math.floor(RATE_LIMIT_WARN_THROTTLE_MS / 1000)}`
                    );
                    ipStats.lastWarnTs = now;
                } else {
                    auditLog.debug(
                        `AUDIT API: HTTP rate limit exceeded (suppressed) ip=${ip} ` +
                            `ipViolations=${ipStats.count} globalViolations=${rateLimitGlobalStats.count}`
                    );
                }
            },
        });
    }

    /**
     * Fastify `preHandler` hook that enforces simple bearer-token authentication.
     *
     * If no `apiToken` is configured, authentication is skipped.
     *
     * @param {import('fastify').FastifyRequest} request - Fastify request.
     * @param {import('fastify').FastifyReply} reply - Fastify reply.
     *
     * @returns {Promise<void>} Resolves when the request is allowed to proceed.
     */
    async function auditEventAuthPreHandler(request, reply) {
        // Browser CORS preflight requests do not include Authorization headers.
        // If we require auth here, the preflight will fail and the browser will block the real POST.
        if (request.method === 'OPTIONS') return;

        if (!apiToken) return;

        const token = getBearerToken(request.headers.authorization);
        if (!token || !safeStringEqual(token, apiToken)) {
            auditLog.warn(
                `AUDIT API: Unauthorized request ip=${request.ip} method=${request.method} url=${request.url}`
            );
            return buildAuditResponse(reply, 401, 'dropped', 'Unauthorized');
        }
    }

    // Auth hook (simple token + CORS)
    fastify.addHook('preHandler', auditEventAuthPreHandler);

    const handlers = createTypeHandlers(auditLog);
    const { validatePayloadByType } = createPayloadValidators();
    /** @type {Map<string, { lastWarnTs: number, suppressedCount: number, lastSeenTs: number }>} */
    const missingAuditQsVersionWarnState = new Map();
    let lastMissingAuditQsWarnCleanupTs = 0;
    const receivedImages = createReceivedImages();
    const imageRoom = createImageRoom(MAX_IMAGE_MEMORY_BYTES);
    const parseJsonBody = fastify.getDefaultJsonParser('error', 'error');

    /**
     * Reads JSON as Fastify reads the body of a JSON request, so that an envelope is refused on
     * both routes or on neither: one with a `__proto__` key, for example.
     *
     * @param {string} text The JSON.
     * @returns {unknown} What it holds.
     * @throws {Error} When it isn't JSON that Fastify accepts.
     */
    function parseJson(text) {
        let result;
        // `void`: its type allows a promise, but Fastify's own parser calls back before it returns.
        void parseJsonBody(null, text, (error, value) => {
            result = { error, value };
        });
        if (result.error) throw result.error;
        return result.value;
    }

    /**
     * Deletes stale per-IP WARN rate-limit entries that have not been seen recently.
     *
     * @param {number} now - Current timestamp in milliseconds.
     * @returns {void}
     */
    function cleanupMissingAuditQsVersionWarnState(now) {
        if (now - lastMissingAuditQsWarnCleanupTs < MISSING_AUDIT_QS_WARN_CLEANUP_INTERVAL_MS) {
            return;
        }

        for (const [ip, state] of missingAuditQsVersionWarnState.entries()) {
            if (now - state.lastSeenTs > MISSING_AUDIT_QS_WARN_STATE_TTL_MS) {
                missingAuditQsVersionWarnState.delete(ip);
            }
        }

        lastMissingAuditQsWarnCleanupTs = now;
    }

    /**
     * Validates `envelope.payload` using a per-type AJV schema.
     *
     * If a schema is not registered for the given type, validation is skipped.
     *
     * @param {AuditEventEnvelope} envelope - The received audit event envelope
     * @returns {{ valid: boolean, errors?: object[] }} Result with validity and errors if any.
     */
    function validatePayload(envelope) {
        const validator = Object.hasOwn(validatePayloadByType, envelope?.type)
            ? validatePayloadByType[envelope?.type]
            : undefined;
        if (!validator) {
            debugLog(
                auditLog,
                `AUDIT API: Payload validation skipped type=${envelope?.type} eventId=${envelope?.eventId} reason=no-validator`
            );
            return { valid: true };
        }

        const ok = validator(envelope?.payload);
        if (!ok) {
            auditLog.warn(
                `AUDIT API: Payload validation failed type=${envelope?.type} eventId=${envelope?.eventId} errors=${JSON.stringify(
                    validator.errors
                )}`
            );
            if (auditLog.isLevelEnabled('debug')) {
                auditLog.debug(
                    `AUDIT API: Full invalid payload: ${JSON.stringify(envelope?.payload)}`
                );
            }
            return { valid: false, errors: validator.errors };
        }
        debugLog(
            auditLog,
            `AUDIT API: Payload validation passed type=${envelope?.type} eventId=${envelope?.eventId}`
        );
        return { valid: true };
    }

    /**
     * Removes the `no-screenshot-available` sentinel from `screenshot.url.received` events so
     * handlers and audit destinations treat it the same as an absent `screenshotUrl`.
     *
     * @param {AuditEventEnvelope} envelope - Validated audit event envelope.
     * @returns {AuditEventEnvelope} The envelope as-is, or a shallow copy without `screenshotUrl`.
     */
    function normalizeScreenshotUrl(envelope) {
        if (
            envelope.type !== 'screenshot.url.received' ||
            envelope.payload.event.screenshotUrl !== NO_SCREENSHOT_AVAILABLE
        ) {
            return envelope;
        }

        const event = { ...envelope.payload.event };
        delete event.screenshotUrl;
        return {
            ...envelope,
            payload: {
                ...envelope.payload,
                event,
            },
        };
    }

    /**
     * Processes an audit event envelope by dispatching to a type-specific handler.
     *
     * @param {AuditEventEnvelope} envelope - The received audit event envelope
     * @param {AuditRequestContext} requestContext - Minimal request context safe to use asynchronously
     * @returns {Promise<void>}
     */
    async function processAuditEventEnvelope(envelope, requestContext) {
        const normalizedEnvelope = normalizeScreenshotUrl(envelope);
        const handler = Object.hasOwn(handlers, normalizedEnvelope.type)
            ? handlers[normalizedEnvelope.type]
            : undefined;
        /** @type {object} */
        let extras = {};

        // Debug log the full incoming payload for all event types
        auditLog.debug(
            `AUDIT API: Processing envelope type=${normalizedEnvelope.type} eventId=${normalizedEnvelope.eventId} ip=${requestContext.ip}`
        );
        auditLog.debug(`AUDIT API: Full envelope payload: ${JSON.stringify(envelope.payload)}`);
        debugLog(
            auditLog,
            `AUDIT API: Handler dispatch type=${normalizedEnvelope.type} eventId=${normalizedEnvelope.eventId} handlerFound=${
                handler ? 'true' : 'false'
            } payloadKeys=${summarizeKeysForDebug(normalizedEnvelope.payload)} eventKeys=${summarizeKeysForDebug(
                normalizedEnvelope.payload?.event
            )}`
        );

        if (handler) {
            const handlerResult = await handler(normalizedEnvelope, requestContext);
            if (handlerResult && typeof handlerResult === 'object') {
                extras = handlerResult;
            }
            debugLog(
                auditLog,
                `AUDIT API: Handler completed type=${normalizedEnvelope.type} eventId=${normalizedEnvelope.eventId} extrasKeys=${summarizeKeysForDebug(
                    extras
                )}`
            );
        } else {
            verboseLog(
                auditLog,
                `AUDIT API: Received audit event type=${normalizedEnvelope.type} eventId=${normalizedEnvelope.eventId} ip=${requestContext.ip}`
            );
            // Log full envelope at debug only — it may contain PII (userAgent, userId, appName, etc.)
            auditLog.debug(`AUDIT API: Full envelope: ${JSON.stringify(normalizedEnvelope)}`);
        }

        debugLog(
            auditLog,
            `AUDIT API: Writing audit event to destinations type=${normalizedEnvelope.type} eventId=${normalizedEnvelope.eventId} extrasKeys=${summarizeKeysForDebug(
                extras
            )}`
        );
        await writeAuditEventToDestinations(normalizedEnvelope, extras);
        debugLog(
            auditLog,
            `AUDIT API: Finished writing audit event to destinations type=${normalizedEnvelope.type} eventId=${normalizedEnvelope.eventId}`
        );
    }

    /**
     * Logs missing Audit.qs version information using per-IP WARN rate limiting.
     *
     * Emits DEBUG for every individual event without version info.
     * Emits WARN at most once per minute per source IP with an aggregated counter
     * for events observed since the previous WARN for that IP.
     *
     * @param {string} ip - Source IP address.
     * @param {string | undefined} eventType - Audit event type.
     * @param {string | undefined} eventId - Audit event id.
     * @param {string} butlerSosVersion - Current Butler SOS version.
     * @returns {void}
     */
    function logMissingAuditQsVersion(ip, eventType, eventId, butlerSosVersion) {
        const sourceIp = ip || 'n/a';
        const now = Date.now();
        cleanupMissingAuditQsVersionWarnState(now);
        const state = missingAuditQsVersionWarnState.get(sourceIp) || {
            lastWarnTs: 0,
            suppressedCount: 0,
            lastSeenTs: now,
        };

        auditLog.debug(
            `AUDIT API: Received audit event without version info type=${eventType} eventId=${eventId} ip=${sourceIp} butlerSosVersion=${butlerSosVersion}. Consider upgrading Audit.qs to a version that sends the X-Audit-QS-Version header.`
        );

        if (now - state.lastWarnTs >= MISSING_AUDIT_QS_WARN_WINDOW_MS) {
            const missingVersionCount = state.suppressedCount + 1;
            auditLog.warn(
                `AUDIT API: Received audit event(s) without version info type=${eventType} eventId=${eventId} ip=${sourceIp} butlerSosVersion=${butlerSosVersion} missingVersionCount=${missingVersionCount} windowSeconds=60. Individual events are logged at DEBUG level.`
            );
            missingAuditQsVersionWarnState.set(sourceIp, {
                lastWarnTs: now,
                suppressedCount: 0,
                lastSeenTs: now,
            });
            return;
        }

        missingAuditQsVersionWarnState.set(sourceIp, {
            lastWarnTs: state.lastWarnTs,
            suppressedCount: state.suppressedCount + 1,
            lastSeenTs: now,
        });
    }

    /**
     * Fastify `preParsing` hook of the image route: takes room in memory for the upload before any
     * of it is read, and refuses it when there is none. An upload that arrives slowly, or never
     * ends, takes memory all the while.
     *
     * The room is given back when the request ends, however it does, unless the event's image has
     * gone to the queue by then.
     *
     * @param {import('fastify').FastifyRequest} request - Fastify request.
     * @param {import('fastify').FastifyReply} reply - Fastify reply.
     *
     * @returns {Promise<import('fastify').FastifyReply | undefined>} The reply, if there is no room.
     */
    async function takeImageRoomPreParsing(request, reply) {
        const contentLength = Number(request.headers['content-length']);
        // Fastify answers this one with 413, and reads none of it.
        if (contentLength > IMAGE_UPLOAD_BODY_LIMIT) return undefined;

        // An upload that doesn't say how large it is may become as large as the limit.
        const uploadBytes = Number.isInteger(contentLength)
            ? contentLength
            : IMAGE_UPLOAD_BODY_LIMIT;
        const giveBackRoom = imageRoom.take(uploadBytes);
        if (!giveBackRoom) {
            const reason = 'Too many images waiting';
            auditLog.warn(
                `AUDIT API: Dropped audit event with image - ${reason} ip=${request.ip} bodyBytes=${uploadBytes} heldImageBytes=${imageRoom.held()}`
            );
            await globals.auditEventsQueueManager?.handleSizeDrop();
            return buildAuditResponse(reply, 503, 'dropped', reason);
        }

        request.giveBackImageRoom = giveBackRoom;
        reply.raw.once('close', () => request.giveBackImageRoom?.());
        return undefined;
    }

    /**
     * Fastify `preValidation` hook of the image route: takes the upload apart, so that the rest of
     * the request is handled as any other audit event. The envelope becomes the request's body,
     * and the image goes beside it.
     *
     * @param {import('fastify').FastifyRequest} request - Fastify request.
     * @param {import('fastify').FastifyReply} reply - Fastify reply.
     *
     * @returns {Promise<import('fastify').FastifyReply | undefined>} The reply, if the upload can't be used.
     */
    async function readImageUploadPreValidation(request, reply) {
        const upload = await readImageUpload(
            request.body,
            request.headers['content-type'],
            parseJson
        );
        if (upload.problem) {
            const { statusCode, reason } = upload.problem;
            auditLog.warn(
                `AUDIT API: Dropped audit event with image - ${reason} ip=${request.ip} bodyBytes=${request.body?.length ?? 0}`
            );
            return buildAuditResponse(reply, statusCode, 'dropped', reason);
        }

        request.body = upload.envelope;
        request.auditImage = upload.image;
        return undefined;
    }

    /**
     * Fastify route handler for receiving audit events, with or without an image.
     *
     * Validates the envelope (via JSON schema and semantic constraints), then dispatches
     * allowed `envelope.type` values to their handlers.
     *
     * @param {import('fastify').FastifyRequest} request - Fastify request.
     * @param {import('fastify').FastifyReply} reply - Fastify reply.
     *
     * @returns {Promise<void>} Resolves when the response is sent.
     */
    async function handleAuditEventPost(request, reply) {
        /** @type {AuditEventEnvelope} */
        const envelope = request.body;
        const image = request.auditImage;

        const requestContext = {
            ip: request.ip,
            image,
        };

        debugLog(
            auditLog,
            `AUDIT API: Received POST ${request.routeOptions.url} type=${envelope?.type} eventId=${envelope?.eventId} correlationId=${
                envelope?.correlationId || 'n/a'
            } ip=${request.ip} origin=${request.headers.origin || 'n/a'} queueManager=${
                globals.auditEventsQueueManager ? 'present' : 'absent'
            } payloadKeys=${summarizeKeysForDebug(envelope?.payload)}`
        );

        // Validate envelope-level semantic constraints (UUID formats, event type allow-list).
        // All checks run unconditionally so every violation is surfaced in a single warning.
        const { valid: constraintsValid, reasons: constraintReasons } = validateEnvelopeConstraints(
            envelope,
            Boolean(image)
        );
        if (!constraintsValid) {
            auditLog.warn(
                `AUDIT API: Dropped audit event - constraint violations: ${constraintReasons.join('; ')} [eventId=${envelope?.eventId ?? 'n/a'} type=${envelope?.type ?? 'n/a'}]`
            );
            if (auditLog.isLevelEnabled('debug')) {
                auditLog.debug(`AUDIT API: Full invalid envelope: ${JSON.stringify(envelope)}`);
            }
            return buildAuditResponse(reply, 422, 'dropped', 'One or more constraint violations', {
                errors: constraintReasons.map((r) => ({ message: r })),
            });
        }

        // Verify Audit.qs version compatibility.
        // If a version is provided and is incompatible, drop the event with a 422 response.
        // If no version is provided, log a warning for observability but still accept the event
        // (backward compatibility with older Audit.qs clients that do not send version info).
        const headerAuditQsVersion = normalizeHeaderToSingleValue(
            request.headers['x-audit-qs-version']
        );
        const auditQsVersion = headerAuditQsVersion || envelope?.source?.version;
        const butlerSosVersion = globals.appVersion;
        const compatResult = checkCompatibility(butlerSosVersion, auditQsVersion);

        if (auditQsVersion && !compatResult.compatible) {
            auditLog.warn(
                `AUDIT API: Dropped audit event from incompatible Audit.qs version type=${envelope?.type} eventId=${envelope?.eventId} ip=${request.ip} butlerSosVersion=${butlerSosVersion} auditQsVersion=${auditQsVersion} message=${compatResult.message}`
            );
            return buildAuditResponse(reply, 422, 'dropped', 'Incompatible Audit.qs version', {
                butlerSosVersion,
                auditQsVersion,
                compatible: false,
            });
        }

        if (!auditQsVersion) {
            logMissingAuditQsVersion(
                request.ip,
                envelope?.type,
                envelope?.eventId,
                butlerSosVersion
            );
        }

        // Validate payload structure using per-type AJV schema (envelope is validated by Fastify schema).
        // If payload validation fails, return HTTP 422 with validation errors and do not enqueue the event.
        const payloadResult = validatePayload(envelope);
        if (!payloadResult.valid) {
            debugLog(
                auditLog,
                `AUDIT API: Rejected audit event due to payload validation failure type=${envelope?.type} eventId=${envelope?.eventId}`
            );
            return buildAuditResponse(reply, 422, 'dropped', 'Payload validation failed', {
                errors: payloadResult.errors,
            });
        }

        // Audit.qs sends an image event again, with the image or with a link to it, when it got no
        // answer. If the first one did arrive, it is not stored a second time.
        if (receivedImages.has(envelope.eventId)) {
            verboseLog(
                auditLog,
                `AUDIT API: Audit event already received with its image type=${envelope.type} eventId=${envelope.eventId} ip=${request.ip}`
            );
            return buildAuditResponse(reply, 202, 'processed');
        }

        // If queue manager is available, enqueue processing and return quickly.
        const queueManager = globals.auditEventsQueueManager;
        if (queueManager) {
            // Nothing may be left to process it, so the sender must not hear that it was taken.
            // Audit.qs sends an event again after a 503.
            if (isClosing) {
                const reason = 'Butler SOS is stopping';
                auditLog.warn(
                    `AUDIT API: Dropped audit event - ${reason} type=${envelope.type} eventId=${envelope.eventId} ip=${request.ip}`
                );
                return buildAuditResponse(reply, 503, 'dropped', reason);
            }

            try {
                // Drop on rate limit
                const rateLimitOk = queueManager.checkRateLimit();
                debugLog(
                    auditLog,
                    `AUDIT API: Queue rate-limit check type=${envelope.type} eventId=${envelope.eventId} allowed=${rateLimitOk}`
                );
                if (!rateLimitOk) {
                    await queueManager.handleRateLimitDrop();
                    auditLog.warn(
                        `AUDIT API: Dropped audit event due to queue rate limit type=${envelope.type} eventId=${envelope.eventId} ip=${request.ip}`
                    );
                    return buildAuditResponse(reply, 429, 'dropped', 'Rate limit exceeded', {
                        retryAfter: 60,
                    });
                }

                // From here on, the image waits for the queue and not for this request.
                const giveBackRoom = request.giveBackImageRoom;
                request.giveBackImageRoom = null;
                if (image) receivedImages.add(envelope.eventId);
                let queued = false;
                try {
                    queued = await queueManager.addToQueue(async () => {
                        try {
                            await processAuditEventEnvelope(envelope, requestContext);
                        } finally {
                            giveBackRoom?.();
                        }
                    });
                } finally {
                    if (!queued) {
                        giveBackRoom?.();
                        if (image) receivedImages.remove(envelope.eventId);
                    }
                }

                debugLog(
                    auditLog,
                    `AUDIT API: Queue add result type=${envelope.type} eventId=${envelope.eventId} queued=${queued}`
                );

                if (!queued) {
                    auditLog.warn(
                        `AUDIT API: Dropped audit event due to full queue type=${envelope.type} eventId=${envelope.eventId} ip=${request.ip}`
                    );
                    return buildAuditResponse(reply, 503, 'dropped', 'Event queue is full');
                }
            } catch (err) {
                globals.logger.error(
                    `AUDIT API: Error while enqueueing audit event: ${globals.getErrorMessage(err)}`
                );
                return buildAuditResponse(
                    reply,
                    500,
                    'error',
                    'Internal error while processing event'
                );
            }

            return buildAuditResponse(reply, 202, 'processed');
        }

        const giveBackRoom = request.giveBackImageRoom;
        request.giveBackImageRoom = null;
        try {
            debugLog(
                auditLog,
                `AUDIT API: Processing audit event inline type=${envelope.type} eventId=${envelope.eventId}`
            );
            if (image) receivedImages.add(envelope.eventId);
            await processAuditEventEnvelope(envelope, requestContext);
        } catch (err) {
            if (image) receivedImages.remove(envelope.eventId);
            globals.logger.error(
                `AUDIT API: Error while handling audit event: ${globals.getErrorMessage(err)}`
            );
            return buildAuditResponse(reply, 500, 'error', 'Internal error while processing event');
        } finally {
            giveBackRoom?.();
        }

        return buildAuditResponse(reply, 202, 'processed');
    }

    /**
     * Fastify handler for the test connection endpoint.
     *
     * This endpoint is covered by the `auditEventAuthPreHandler` hook,
     * so it requires a valid API token if one is configured.
     *
     * @param {import('fastify').FastifyRequest} request - Fastify request.
     * @param {import('fastify').FastifyReply} reply - Fastify reply.
     *
     * @returns {Promise<void>} Resolves when the response is sent.
     */
    async function handleTestConnectionGet(request, reply) {
        const auditQsVersion = normalizeHeaderToSingleValue(request.headers['x-audit-qs-version']);
        const butlerSosVersion = globals.appVersion;

        debugLog(
            auditLog,
            `AUDIT API: test-connection request ip=${request.ip} origin=${request.headers.origin || 'n/a'} auditQsVersion=${auditQsVersion || 'n/a'}`
        );

        const compatResult = checkCompatibility(butlerSosVersion, auditQsVersion);

        if (compatResult.compatible) {
            auditLog.info(
                `AUDIT API: Connection test successful ip=${request.ip} origin=${request.headers.origin || 'n/a'} butlerSosVersion=${butlerSosVersion} auditQsVersion=${auditQsVersion || 'n/a'}`
            );
        } else if (auditQsVersion) {
            auditLog.warn(
                `AUDIT API: Connection test from incompatible Audit.qs version ip=${request.ip} origin=${request.headers.origin || 'n/a'} butlerSosVersion=${butlerSosVersion} auditQsVersion=${auditQsVersion} message=${compatResult.message}`
            );
        } else {
            auditLog.warn(
                `AUDIT API: Connection test without Audit.qs version info ip=${request.ip} origin=${request.headers.origin || 'n/a'} butlerSosVersion=${butlerSosVersion}. Consider upgrading Audit.qs to a version that sends the X-Audit-QS-Version header.`
            );
        }

        reply.code(200).send({
            status: 'ok',
            message: 'Butler SOS Audit API is reachable',
            timestamp: new Date().toISOString(),
            butlerSosVersion,
            auditQsVersion: auditQsVersion || null,
            compatible: compatResult.compatible,
            // What this server can do beyond what every version with this API can. Audit.qs sends
            // an image only when it is listed here, and a link to it otherwise.
            capabilities: canStoreReceivedImages()
                ? { auditEventImage: { maxImageBytes: MAX_IMAGE_BYTES } }
                : {},
        });
    }

    fastify.get('/api/v1/test-connection', handleTestConnectionGet);
    fastify.post('/api/v1/audit-event', { schema: getAuditEventSchema() }, handleAuditEventPost);

    // Not in a scope of its own: the error handler and the response headers that
    // setupAuditEventsApiServer adds after this would then not reach every route.
    fastify.decorateRequest('auditImage', null);
    fastify.decorateRequest('giveBackImageRoom', null);
    fastify.addContentTypeParser(
        'multipart/form-data',
        { parseAs: 'buffer' },
        (_request, body, done) => done(null, body)
    );
    fastify.post(
        '/api/v1/audit-event-image',
        {
            schema: getAuditEventSchema(),
            bodyLimit: IMAGE_UPLOAD_BODY_LIMIT,
            // The token is checked before the body is read, not after it as on the other
            // routes: these bodies can be large.
            preParsing: [auditEventAuthPreHandler, takeImageRoomPreParsing],
            preValidation: readImageUploadPreValidation,
        },
        handleAuditEventPost
    );
}

/**
 * Logs a startup warning when the HTTP and queue rate-limit settings look inconsistent.
 *
 * The HTTP rate limit (per source IP) runs first, so the queue rate limit (global) can
 * only become the effective ceiling when it is at or below the per-IP HTTP number.
 * - If `queueMax > httpMax`, the queue limit is unreachable in a single-client deployment
 *   and suspicious in a multi-client one. Warn.
 * - If `queueMax < httpMax / 2`, the queue limit will be the effective ceiling for any
 *   single client, which is fine if intentional. Warn to make it visible.
 * - If either side is disabled (passed as `undefined`), no comparison is made.
 *
 * Exported for unit testing.
 *
 * @param {object} [opts] - Named arguments.
 * @param {number} [opts.httpMaxPerMinute] - HTTP rate limit (per source IP), or undefined if disabled.
 * @param {number} [opts.queueMaxPerMinute] - Queue rate limit (global), or undefined if disabled.
 * @returns {void}
 */
function warnIfRateLimitsLookInconsistent({ httpMaxPerMinute, queueMaxPerMinute } = {}) {
    if (typeof httpMaxPerMinute !== 'number' || typeof queueMaxPerMinute !== 'number') {
        return;
    }
    if (queueMaxPerMinute > httpMaxPerMinute) {
        auditLog.warn(
            `AUDIT API: auditEvents.queue.rateLimit.maxMessagesPerMinute (${queueMaxPerMinute}) ` +
                `is higher than auditEvents.rateLimit.maxPerMinute (${httpMaxPerMinute}). ` +
                'In a single-client deployment, the queue limit is unreachable because the HTTP rate limit runs first; ' +
                'raise the HTTP limit or lower the queue limit.'
        );
        return;
    }
    if (queueMaxPerMinute > 0 && queueMaxPerMinute < httpMaxPerMinute / 2) {
        auditLog.warn(
            `AUDIT API: auditEvents.queue.rateLimit.maxMessagesPerMinute (${queueMaxPerMinute}) ` +
                `is less than half of auditEvents.rateLimit.maxPerMinute (${httpMaxPerMinute}). ` +
                'The queue limit will be the effective ceiling for accepted events; ' +
                'make sure this is intentional.'
        );
    }
}

/** The audit events API server, while it is listening. */
let auditEventsApiServer = null;

/**
 * Starts a dedicated Fastify server for receiving audit events from the browser extension.
 *
 * The server reads config from:
 * - `Butler-SOS.auditEvents.enable`
 * - `Butler-SOS.auditEvents.host`
 * - `Butler-SOS.auditEvents.port`
 * - `Butler-SOS.auditEvents.apiToken`
 * - `Butler-SOS.auditEvents.cors.allowedOrigins`
 *
 * If disabled, this function logs and returns without starting a server.
 *
 * @returns {Promise<void>} Resolves when the server is started (or skipped if disabled).
 *
 * @throws {Error} Re-throws startup errors after logging.
 */
export async function setupAuditEventsApiServer() {
    try {
        const enabled =
            globals.config.has('Butler-SOS.auditEvents.enable') &&
            globals.config.get('Butler-SOS.auditEvents.enable') === true;

        debugLog(auditLog, `AUDIT API: setup enabled=${enabled}`);

        if (!enabled) {
            auditLog.info('AUDIT API: Audit events API is disabled.');
            return;
        }

        const tlsConfig = globals.config.has('Butler-SOS.auditEvents.tls')
            ? globals.config.get('Butler-SOS.auditEvents.tls')
            : null;
        const httpsOptions = loadAuditEventsTlsOptions(tlsConfig);

        debugLog(
            auditLog,
            `AUDIT API: setup TLS enabled=${Boolean(httpsOptions)} tlsConfigPresent=${Boolean(
                tlsConfig
            )}`
        );

        if (httpsOptions) {
            const secureTlsVersions = ['TLSv1.2', 'TLSv1.3'];
            const effectiveMinVersion = httpsOptions.minVersion || tls.DEFAULT_MIN_VERSION;
            auditLog.info(`AUDIT API: TLS minimum version: ${effectiveMinVersion}`);
            if (!secureTlsVersions.includes(effectiveMinVersion)) {
                auditLog.warn(
                    `AUDIT API: TLS minVersion "${effectiveMinVersion}" is below TLS 1.2 — consider upgrading to TLSv1.2 or TLSv1.3.`
                );
            }
        }

        const auditServer = Fastify({
            logger: true,
            requestTimeout: REQUEST_TIMEOUT_MS,
            ...(httpsOptions ? { https: httpsOptions } : {}),
        });

        // Keep Fastify logs quiet; use Butler SOS logger instead.
        const currLogLevel = globals.getLoggingLevel();
        if (currLogLevel === 'debug' || currLogLevel === 'silly') {
            auditServer.log.level = 'info';
        } else {
            auditServer.log.level = 'silent';
        }

        const apiToken = globals.config.get('Butler-SOS.auditEvents.apiToken');
        const corsOrigins = globals.config.get('Butler-SOS.auditEvents.cors.allowedOrigins');
        const rateLimitOpts = globals.config.get('Butler-SOS.auditEvents.rateLimit');

        debugLog(
            auditLog,
            `AUDIT API: setup route config apiTokenConfigured=${Boolean(apiToken)} corsOrigins=${
                Array.isArray(corsOrigins) ? corsOrigins.length : 'n/a'
            } rateLimit=${JSON.stringify(rateLimitOpts)} fastifyLogLevel=${auditServer.log.level}`
        );

        // Warn if the HTTP and queue rate-limit settings look inconsistent.
        // Either side may be disabled (passed as undefined) in which case we skip the comparison.
        const httpRateLimitMax =
            rateLimitOpts?.enable === false ? undefined : (rateLimitOpts?.maxPerMinute ?? 300);
        const queueRateLimit = globals.config.has('Butler-SOS.auditEvents.queue.rateLimit')
            ? globals.config.get('Butler-SOS.auditEvents.queue.rateLimit')
            : null;
        const queueRateLimitMax =
            queueRateLimit?.enable === false ? undefined : queueRateLimit?.maxMessagesPerMinute;
        warnIfRateLimitsLookInconsistent({
            httpMaxPerMinute: httpRateLimitMax,
            queueMaxPerMinute: queueRateLimitMax,
        });

        await registerAuditEventRoutes(auditServer, { apiToken, corsOrigins, rateLimitOpts });

        // Log schema validation failures (400) with offending field details
        auditServer.setErrorHandler((error, request, reply) => {
            // Rate-limit hits are signalled by the onExceeded WARN; do not log them as
            // errors (and avoid the resulting stack trace).
            if (error.statusCode === 429) {
                return buildAuditResponse(reply, 429, 'dropped', 'Rate limit exceeded');
            }
            // The user closed the page, or the network failed. There is nobody left to answer.
            if (error.code === 'ECONNRESET' && !request.raw.complete) {
                auditLog.verbose(
                    `AUDIT API: Connection closed before the whole request had arrived ip=${request.ip ?? 'n/a'} method=${request.method} url=${request.url}`
                );
                return buildAuditResponse(reply, 400, 'dropped', 'Connection closed');
            }
            if (error.statusCode === 400 && error.validation) {
                const validationErrors = error.validation.map((v) => ({
                    instancePath: v.instancePath,
                    message: v.message,
                    params: v.params,
                }));
                auditLog.warn(
                    `AUDIT API: Fastify schema validation failed for ip=${request.ip} errors=${JSON.stringify(validationErrors)}`
                );
                if (auditLog.isLevelEnabled('debug')) {
                    auditLog.debug(
                        `AUDIT API: Full invalid envelope: ${JSON.stringify(request.body)}`
                    );
                }
                return buildAuditResponse(reply, 400, 'dropped', 'Schema validation failed', {
                    errors: validationErrors,
                });
            }
            globals.logger.error(
                `AUDIT API: Unexpected error for ip=${request.ip} method=${request.method} url=${request.url} statusCode=${error.statusCode} message=${globals.getErrorMessage(error)}`
            );
            return buildAuditResponse(
                reply,
                error.statusCode || 500,
                'error',
                'An unexpected error occurred'
            );
        });

        // Add security headers to every response from the audit events API server.
        // HSTS is only meaningful (and correct) when TLS is active.
        auditServer.addHook('onSend', async (_request, reply, payload) => {
            reply.header('X-Content-Type-Options', 'nosniff');
            reply.header('X-Frame-Options', 'DENY');
            reply.header('Cache-Control', 'no-store');
            // Pure JSON API — no resources should ever be loaded from responses.
            reply.header('Content-Security-Policy', "default-src 'none'");
            // API endpoint — suppress referrer leakage entirely.
            reply.header('Referrer-Policy', 'no-referrer');
            // API endpoint — deny all browser feature access.
            reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
            reply.header('Cross-Origin-Resource-Policy', 'same-origin');
            reply.header('Cross-Origin-Opener-Policy', 'same-origin');
            if (httpsOptions) {
                reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
            }
            return payload;
        });

        const host = globals.config.get('Butler-SOS.auditEvents.host');
        const port = globals.config.get('Butler-SOS.auditEvents.port');

        await auditServer.listen({ host, port });
        auditEventsApiServer = auditServer;

        const scheme = httpsOptions ? 'https' : 'http';
        auditLog.info(`AUDIT API: Listening on ${scheme}://${host}:${port}/api/v1/audit-event`);
        if (!apiToken) {
            auditLog.warn(
                'AUDIT API: No apiToken configured. This is not recommended; set Butler-SOS.auditEvents.apiToken.'
            );
        }
    } catch (err) {
        globals.logger.error(
            `AUDIT API: Error setting up audit events API: ${globals.getErrorMessage(err)}`
        );
        throw err;
    }
}

/**
 * Stops the audit events API server: it takes no new request, and the requests it is answering
 * finish first. The audit events those requests accepted are in the audit events queue, and are
 * processed there. Does nothing when the server is not running.
 *
 * @returns {Promise<void>} Resolves when the server has closed.
 */
export async function stopAuditEventsApiServer() {
    const server = auditEventsApiServer;
    auditEventsApiServer = null;
    if (server) {
        await server.close();
        auditLog.info('AUDIT API: Stopped');
    }
}

export { registerAuditEventRoutes, warnIfRateLimitsLookInconsistent };
