/**
 * Factory for building file-based audit-event destinations.
 *
 * Both the Parquet and QVD destinations share a common pattern: events are
 * appended to an in-memory buffer that is flushed to a rotated `YYYYMMDD_partN.<ext>`
 * file either when a maximum batch size is reached or when a write-frequency
 * timer fires. This factory owns the buffer, timer, file-rotation and
 * error-recovery behaviour so each destination only has to provide the format-
 * specific row writer.
 */

import fs from 'node:fs';
import path from 'node:path';
import globals from '../../../globals.js';
import { extractAuditEventFields } from './extract-fields.js';
import { getAuditDestinationEnabled } from './helpers.js';
import { WaitingEvents } from './waiting-events.js';

/**
 * @typedef {object} CreateAuditDestinationOptions
 * @property {string} label Short uppercase label used as a log-line prefix (e.g. `PARQUET`, `QVD`).
 * @property {string} [displayName] Mixed-case form used in human-readable log text. Defaults to `label`.
 * @property {string} fileExtension File extension (without leading dot) for the output files.
 * @property {() => object} getConfig Returns the destination's config subtree.
 * @property {string} staticTagsKey Config key for the destination's static tags array.
 * @property {(rows: Array<Record<string, unknown>>, ctx: { filePath: string, exportDir: string, cfg: object }) => Promise<void>} writeRows
 *           Format-specific writer that persists the rows to `filePath`.
 */

/**
 * Build a file-based audit-event destination with shared buffer/flush logic.
 *
 * @param {CreateAuditDestinationOptions} options Factory options.
 * @returns {{
 *   bufferEvent: (envelope: unknown, extras?: object) => void,
 *   stop: () => Promise<void>,
 *   resume: () => void,
 *   _resetState: () => void,
 * }} Destination API.
 */
export function createAuditDestination({
    label,
    displayName,
    fileExtension,
    getConfig,
    staticTagsKey,
    writeRows,
}) {
    const name = displayName ?? label;
    /** The rows that wait to be written. */
    const waiting = new WaitingEvents(`AUDIT ${label}`, `${label.toLowerCase()}BufferFull`);
    let flushTimer = null;
    let flushQueued = false;
    let flushPending = false;
    /** @type {Promise<void>|null} The flush under way, if there is one. */
    let flushRunning = null;
    /** Whether the destination has been stopped, so that it takes no more events. */
    let stopped = false;
    /** How many events came in after the stop, and were lost. */
    let lostAfterStop = 0;

    /**
     * Stop the interval-based flush timer.
     *
     * @returns {void}
     */
    function stopFlushTimer() {
        if (flushTimer) {
            clearInterval(flushTimer);
            flushTimer = null;
        }
    }

    /**
     * Ensure the interval-based flush timer exists when buffering is enabled.
     *
     * @param {object} cfg Destination config.
     * @returns {void}
     */
    function ensureFlushTimer(cfg) {
        const writeFrequency = cfg?.writeFrequency ?? 0;

        if (!getAuditDestinationEnabled() || writeFrequency <= 0) {
            stopFlushTimer();
            return;
        }

        if (flushTimer) return;

        flushTimer = setInterval(() => {
            requestFlush('interval');
        }, writeFrequency);
    }

    /**
     * Request a buffer flush, coalescing concurrent requests.
     *
     * @param {string} reason Reason for flush.
     * @returns {Promise<void>}
     */
    async function requestFlush(reason) {
        if (waiting.length === 0) return;

        if (flushQueued) {
            flushPending = true;
            return;
        }

        flushQueued = true;
        flushRunning = (async () => {
            try {
                let flushReason = reason;
                do {
                    flushPending = false;
                    await flushBuffer(flushReason);
                    flushReason = 'pending';
                } while (flushPending && waiting.length > 0);
            } finally {
                flushQueued = false;
                flushRunning = null;
            }
        })();
        await flushRunning;
    }

    /**
     * Stop the flush timer and write what the buffer holds, waiting for a flush that is already
     * under way first. Used when Butler SOS stops: without it, the events buffered since the
     * last flush would be lost.
     *
     * From then on the destination takes no more events: one that still comes in, from an event
     * queue that was not done when its time ran out, is logged as lost.
     *
     * @returns {Promise<void>} Resolves when the buffer has been written.
     * @throws {Error} When buffered events could not be written, so that the stop exits with 1.
     */
    async function stop() {
        stopped = true;
        stopFlushTimer();

        // Before the wait, as Butler SOS does not wait for long
        waiting.logDropped();

        // A full batch can start another flush while this one is waited for: wait for that too.
        let running = flushRunning;
        while (running !== null) {
            await running;
            waiting.logDropped();
            running = flushRunning;
        }

        if (waiting.length > 0) {
            globals.logger.info(
                `AUDIT ${label}: Writing ${waiting.length} buffered events before stopping`
            );
            await requestFlush('stop');
        }

        if (waiting.length > 0) {
            const lost = waiting.length;
            globals.logger.error(
                `AUDIT ${label}: ${lost} buffered events could not be written before stopping, and are lost`
            );
            throw new Error(`${name}: ${lost} buffered events lost`);
        }
    }

    /**
     * Flush the audit buffer to disk via the format-specific writer.
     *
     * @param {string} reason Reason for flush.
     * @returns {Promise<void>}
     */
    async function flushBuffer(reason) {
        const rowsToWrite = waiting.take();

        if (rowsToWrite.length === 0) return;

        globals.logger.debug(
            `AUDIT ${label}: Flushing ${rowsToWrite.length} events to disk (reason=${reason})`
        );

        try {
            const cfg = getConfig();
            const exportDir = path.resolve(cfg.exportDirectory);

            // Ensure directory exists
            if (!fs.existsSync(exportDir)) {
                fs.mkdirSync(exportDir, { recursive: true });
            }

            // Determine filename: YYYYMMDD_partN.<ext> (UTC)
            const now = new Date();
            const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');

            let part = 1;
            let fileName;
            let filePath;
            while (true) {
                fileName = `${dateStr}_part${part}.${fileExtension}`;
                filePath = path.join(exportDir, fileName);
                if (!fs.existsSync(filePath)) {
                    break;
                }
                part++;
            }

            // Delegate format-specific persistence
            await writeRows(rowsToWrite, { filePath, exportDir, cfg });
            waiting.logDropped();

            globals.logger.info(
                `AUDIT ${label}: Wrote ${rowsToWrite.length} events to ${filePath}`
            );
        } catch (err) {
            globals.logger.error(
                `AUDIT ${label}: Error flushing audit ${name} buffer: ${globals.getErrorMessage(err)}`
            );
            waiting.putBack(rowsToWrite);
        }
    }

    /**
     * Buffer an audit event for later persistence.
     *
     * @param {unknown} envelope Audit event envelope.
     * @param {object} [extras] Optional handler-produced metadata.
     * @returns {void}
     */
    function bufferEvent(envelope, extras = {}) {
        if (stopped) {
            lostAfterStop += 1;
            // The first one at error, the rest at verbose: a full queue would otherwise give a line
            // at error for every event in it.
            if (lostAfterStop === 1) {
                globals.logger.error(
                    `AUDIT ${label}: An audit event came in after the buffered events were written at stop, and is lost. Any more are logged at verbose.`
                );
            } else {
                globals.logger.verbose(
                    `AUDIT ${label}: An audit event came in after the buffered events were written at stop, and is lost (${lostAfterStop} so far)`
                );
            }
            return;
        }

        const cfg = getConfig();

        if (!cfg || typeof cfg !== 'object') {
            globals.logger.warn(
                `AUDIT ${label}: ${name} destination config subtree is missing or invalid`
            );
            return;
        }

        if (typeof cfg.exportDirectory !== 'string' || cfg.exportDirectory.length === 0) {
            globals.logger.warn(
                `AUDIT ${label}: ${name} destination config is missing a valid exportDirectory`
            );
            return;
        }

        ensureFlushTimer(cfg);

        const row = extractAuditEventFields(envelope, extras, staticTagsKey);
        waiting.add(row, cfg.maxBufferSizeMB);

        if (cfg.maxBatchSize > 0 && waiting.length >= cfg.maxBatchSize) {
            void requestFlush('batchSize');
        } else if (waiting.isHalfFull) {
            void requestFlush('memory');
        }
    }

    /**
     * Lets the destination take events again after its stop, as when Butler SOS starts its
     * services again for a reloaded config.
     *
     * @returns {void}
     */
    function resume() {
        stopped = false;
        lostAfterStop = 0;
    }

    /**
     * Reset the destination's internal state.
     * ONLY FOR TESTING PURPOSES.
     *
     * @returns {void}
     */
    function _resetState() {
        waiting.clear();
        stopFlushTimer();
        flushQueued = false;
        flushPending = false;
        stopped = false;
        lostAfterStop = 0;
    }

    return { bufferEvent, stop, resume, _resetState };
}
