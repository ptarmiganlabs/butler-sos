/**
 * What Butler SOS stops, and in which order, when it is told to stop.
 *
 * The steps are added to the stop handler ({@link addStopStep}), which runs them on Ctrl+C,
 * SIGTERM and a Windows service stop. In order:
 *
 * 1. Stop taking in events: close the UDP servers and the audit events API.
 * 2. Stop the pollers and timers: the Sense health check, user session and app name pollers,
 *    the heartbeat, uptime monitoring, the daily error counter reset and the config file watch. A
 *    poll under way gets a short while to finish, so that what it gathered is passed on, and is
 *    aborted after that.
 * 3. Process the events already received: the user event, log event and audit event queues, and
 *    wait for the writes to InfluxDB, MQTT and New Relic that those events and the last polls
 *    started.
 * 4. Write buffered data: the audit events buffered for InfluxDB, Parquet and QVD, the event
 *    counts and the queue metrics. An extension's `beforeStop` hook runs here too, so that what
 *    it started writes what it holds while the connections are still open.
 * 5. Close the connections: InfluxDB, MQTT, the telemetry client, and the HTTP servers for
 *    Prometheus, the config visualisation and the Docker health check.
 *
 * Every stop is safe to run for a service that never started, so the steps can be added before
 * Butler SOS starts anything, and a stop during startup stops what had started by then.
 *
 * Each step has a time limit, so that one that hangs (a destination that does not answer, say)
 * leaves time for the steps after it. The stop handler's deadline bounds them all together.
 *
 * The same steps stop the services when Butler SOS reloads its config, before it starts them
 * again with the new one.
 */

import globals from '../globals.js';
import { addStopStep } from './stop-handler.js';
import { stopAuditEventsApiServer } from './audit-events-api.js';
import { stopAuditDestinations } from './audit-destinations/index.js';
import { stopHealthMetricsTimer } from './healthmetrics.js';
import { stopUserSessionsTimer } from './proxysessionmetrics.js';
import { stopAppNamesExtractTimer } from './appnamesextract.js';
import { stopHeartbeatTimer } from './heartbeat.js';
import { serviceUptimeStop } from './service_uptime.js';
import { stopErrorCounterReset } from './error-tracker.js';
import { stopUdpEventsStorage } from './udp-event.js';
import { stopUdpQueueMetricsStorage } from './influxdb/index.js';
import { stopAnonUsageReportTimer } from './telemetry.js';
import { stopConfigVisServer } from './config-visualise.js';
import { drainEventQueues, stopUdpServers } from './globals/udp-servers.js';
import { closeInfluxDB } from './globals/influxdb.js';
import { describePendingWrites, waitForPendingWrites } from './util/pending-writes.js';
import { stopConfigFileWatch } from './config-reload.js';

/**
 * Time limits of the stop steps, in milliseconds.
 *
 * Together they stay under the stop handler's deadline, with room to spare, so that every step
 * gets its full limit even when the ones before it used theirs: a slow destination in one step
 * never costs the last step, which closes the connections, its turn.
 */
export const STOP_STEP_TIMEOUTS_MS = {
    intake: 500,
    pollers: 1_000,
    queues: 1_500,
    buffers: 2_000,
    connections: 1_000,
};

/**
 * Runs tasks side by side, and waits for all of them. A task that fails does not stop the
 * others.
 *
 * @param {[string, () => (void|Promise<void>)][]} tasks - Each task's name, for the error, and
 *     the task.
 * @returns {Promise<void>} Resolves when every task has finished.
 * @throws {Error} Once all have finished, if any of them failed. The message names each one
 *     that failed, and why.
 */
export async function runAll(tasks) {
    const results = await Promise.allSettled(tasks.map(([, task]) => (async () => task())()));
    const failures = results
        .map((result, index) =>
            result.status === 'rejected'
                ? `${tasks[index][0]}: ${result.reason?.message ?? result.reason}`
                : null
        )
        .filter(Boolean);
    if (failures.length > 0) {
        throw new Error(failures.join('; '));
    }
}

/**
 * Closes the MQTT client, after it has sent the messages it has under way. Does nothing when
 * there is no MQTT client.
 *
 * The closed client stays on the settings object, as the InfluxDB clients do. A publish that
 * comes late, from a poll that was given up on, then fails with the MQTT client's own "client
 * disconnecting" error rather than on a missing client. A closed client cannot be used again:
 * publishing to MQTT again, as a config reload would, needs a new client.
 *
 * @param {object} settings - The settings object, with the MQTT client on it.
 * @returns {Promise<void>} Resolves when the client has closed.
 */
export async function closeMqttClient(settings) {
    const client = settings.mqttClient;
    if (typeof client?.end !== 'function') {
        return;
    }
    await new Promise((resolve) => {
        client.end(false, {}, () => resolve());
    });
}

/**
 * Closes a Fastify server, if it is listening. A server that was set up but never listened, as
 * when its feature is turned off, is left alone: closing it would first start its plugins.
 *
 * @param {{ close: () => Promise<unknown>, server?: { listening?: boolean } }} server - The
 *     Fastify server.
 * @returns {Promise<void>} Resolves when the server has closed.
 */
export async function closeHttpServer(server) {
    if (server?.server?.listening) {
        await server.close();
    }
}

/**
 * Adds the steps that stop Butler SOS's services to the stop handler.
 *
 * Call it once, before Butler SOS starts its services.
 *
 * @param {object} [options] - Options.
 * @param {() => [string, { close: () => Promise<unknown> }][]} [options.httpServers] - The HTTP
 *     servers set up outside the services' own modules (Prometheus, the Docker health check),
 *     each with its name, to close in the last step. A function, as each start of the services
 *     makes new ones. A server that is not listening is left alone.
 * @param {(run: import('./stop-handler.js').StopStepRun) => Promise<void>} [options.extensionStop]
 *     - Stops what an extension started, before the connections close. Runs alongside the writes
 *     of buffered data, in that step, and is given its signal and the reason for the stop.
 * @param {(name: string, run: () => Promise<void>, options: object) => void} [options.add] - Adds
 *     a step. For tests.
 * @returns {void}
 */
export function registerShutdownSteps({
    httpServers = () => [],
    extensionStop,
    add = addStopStep,
} = {}) {
    add(
        'stop taking in events',
        () =>
            runAll([
                ['UDP servers', () => stopUdpServers(globals)],
                ['audit events API', () => stopAuditEventsApiServer()],
            ]),
        { timeoutMs: STOP_STEP_TIMEOUTS_MS.intake }
    );

    add(
        'stop the pollers and timers',
        () =>
            runAll([
                ['heartbeat', () => stopHeartbeatTimer()],
                ['uptime monitor', () => serviceUptimeStop()],
                ['error counter reset', () => stopErrorCounterReset()],
                ['health check poller', () => stopHealthMetricsTimer()],
                ['user session poller', () => stopUserSessionsTimer()],
                ['app name poller', () => stopAppNamesExtractTimer()],
                ['config file watch', () => stopConfigFileWatch()],
            ]),
        { timeoutMs: STOP_STEP_TIMEOUTS_MS.pollers }
    );

    add(
        'process the events already received',
        async () => {
            await drainEventQueues(globals);
            // The event handlers and pollers do not wait for their writes: wait for them here,
            // before the connections they write through are closed.
            await waitForPendingWrites();
        },
        {
            timeoutMs: STOP_STEP_TIMEOUTS_MS.queues,
            /**
             * Names the writes still under way. A destination that is down holds its writes:
             * naming it makes the log point at it rather than at the event queues.
             *
             * @returns {string|undefined} The writes, by destination, or nothing.
             */
            unfinished: () => {
                const writes = describePendingWrites();
                return writes ? `writes to ${writes}` : undefined;
            },
        }
    );

    add(
        'write buffered data',
        (run) =>
            runAll([
                ['audit event destinations', () => stopAuditDestinations()],
                ['event counts', () => stopUdpEventsStorage()],
                ['queue metrics', () => stopUdpQueueMetricsStorage()],
                ...(extensionStop ? [['extensions', () => extensionStop(run)]] : []),
            ]),
        { timeoutMs: STOP_STEP_TIMEOUTS_MS.buffers }
    );

    // A config reload leaves telemetry running, on its schedule: starting it again would report
    // as if Butler SOS had just started.
    add(
        'close connections',
        (run) =>
            runAll([
                ['InfluxDB', () => closeInfluxDB(globals)],
                ['MQTT', () => closeMqttClient(globals)],
                ...(run?.reason === 'reload'
                    ? []
                    : [['telemetry', () => stopAnonUsageReportTimer()]]),
                ['config visualisation server', () => stopConfigVisServer()],
                ...httpServers().map(([name, server]) => [name, () => closeHttpServer(server)]),
            ]),
        { timeoutMs: STOP_STEP_TIMEOUTS_MS.connections }
    );
}
