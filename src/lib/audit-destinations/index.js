import globals from '../../globals.js';
import { writeAuditEventToInfluxdb } from './influxdb/index.js';
import { stopAuditInfluxBuffer } from './influxdb/buffer.js';
import { closeAuditInfluxClient } from './influxdb/shared/client.js';
import { writeAuditEventToJson } from './json/index.js';
import {
    resumeAuditParquetDestination,
    stopAuditParquetDestination,
    writeAuditEventToParquet,
} from './parquet/index.js';
import {
    resumeAuditQvdDestination,
    stopAuditQvdDestination,
    writeAuditEventToQvd,
} from './qvd/index.js';

/**
 * Write an audit event to all configured audit destinations.
 *
 * This is intentionally separate from Butler SOS' existing destinations/influxdbConfig,
 * as audit data can be stored in a separate InfluxDB instance/version/bucket/db.
 *
 * @param {unknown} envelope Audit event envelope.
 * @param {object} [extras] Optional handler-produced metadata (e.g. screenshot saved paths).
 * @returns {Promise<void>}
 */
export async function writeAuditEventToDestinations(envelope, extras = {}) {
    try {
        const destinationEnabled =
            globals.config.has('Butler-SOS.auditEvents.destination.enable') &&
            globals.config.get('Butler-SOS.auditEvents.destination.enable') === true;

        if (!destinationEnabled) return;

        const rawDestinationType = globals.config.get('Butler-SOS.auditEvents.destination.type');

        if (typeof rawDestinationType !== 'string' || rawDestinationType.trim() === '') {
            globals.logger.warn(
                "AUDIT DESTINATION: No valid 'Butler-SOS.auditEvents.destination.type' configured; no audit events will be stored."
            );
            return;
        }

        const destinations = rawDestinationType.split(',').map((d) => d.trim().toLowerCase());

        for (const destination of destinations) {
            if (destination === 'influxdb') {
                await writeAuditEventToInfluxdb(envelope, extras);
            } else if (destination === 'parquet') {
                await writeAuditEventToParquet(envelope, extras);
            } else if (destination === 'qvd') {
                await writeAuditEventToQvd(envelope, extras);
            } else if (destination === 'json') {
                await writeAuditEventToJson(envelope, extras);
            } else {
                globals.logger.warn(
                    `AUDIT DESTINATION: Unknown destination type='${destination}'. Event not stored.`
                );
            }
        }
    } catch (err) {
        globals.logger.error(
            `AUDIT DESTINATION: Error writing audit event to destination(s): ${globals.getErrorMessage(
                err
            )}`
        );
    }
}

/**
 * Writes the audit events that the InfluxDB, Parquet and QVD destinations have buffered, stops
 * their flush timers, and closes the audit InfluxDB client. The JSON destination writes each
 * event as it comes, and holds nothing.
 *
 * A destination that fails to write is logged by that destination, and does not keep the others
 * from writing.
 *
 * @returns {Promise<void>} Resolves when every destination has written what it held.
 * @throws {Error} When a destination could not write what it held, so that the stop exits with 1.
 */
export async function stopAuditDestinations() {
    const results = await Promise.allSettled([
        stopAuditInfluxBuffer(),
        stopAuditParquetDestination(),
        stopAuditQvdDestination(),
    ]);
    await closeAuditInfluxClient();

    const failures = results
        .filter((result) => result.status === 'rejected')
        .map((result) => result.reason?.message ?? String(result.reason));
    if (failures.length > 0) {
        throw new Error(failures.join('; '));
    }
}

/**
 * Lets the Parquet and QVD destinations take events again after their stop, as when Butler SOS
 * starts its services again for a reloaded config. The InfluxDB and JSON destinations need
 * nothing for that.
 *
 * @returns {void}
 */
export function resumeAuditDestinations() {
    resumeAuditParquetDestination();
    resumeAuditQvdDestination();
}
