import { beforeEach, describe, expect, jest, test } from '@jest/globals';

/** Records the order in which the stops are called. */
const calls = [];

/**
 * A stop that records its name when it is called.
 *
 * @param {string} name - The name to record.
 * @returns {jest.Mock} The stop.
 */
const stop = (name) => jest.fn(async () => calls.push(name));

const globals = { mqttClient: undefined };

jest.unstable_mockModule('../../globals.js', () => ({ default: globals }));
jest.unstable_mockModule('../audit-events-api.js', () => ({
    stopAuditEventsApiServer: stop('audit events API'),
}));
jest.unstable_mockModule('../audit-destinations/index.js', () => ({
    stopAuditDestinations: stop('audit destinations'),
}));
jest.unstable_mockModule('../healthmetrics.js', () => ({
    stopHealthMetricsTimer: stop('health check poller'),
}));
jest.unstable_mockModule('../proxysessionmetrics.js', () => ({
    stopUserSessionsTimer: stop('user session poller'),
}));
jest.unstable_mockModule('../appnamesextract.js', () => ({
    stopAppNamesExtractTimer: stop('app name poller'),
}));
jest.unstable_mockModule('../heartbeat.js', () => ({ stopHeartbeatTimer: stop('heartbeat') }));
jest.unstable_mockModule('../service_uptime.js', () => ({ serviceUptimeStop: stop('uptime') }));
jest.unstable_mockModule('../error-tracker.js', () => ({
    stopErrorCounterReset: stop('error counter reset'),
}));
jest.unstable_mockModule('../udp-event.js', () => ({ stopUdpEventsStorage: stop('event counts') }));
jest.unstable_mockModule('../influxdb/index.js', () => ({
    stopUdpQueueMetricsStorage: stop('queue metrics'),
}));
jest.unstable_mockModule('../telemetry.js', () => ({
    stopAnonUsageReportTimer: stop('telemetry'),
}));
jest.unstable_mockModule('../config-visualise.js', () => ({
    stopConfigVisServer: stop('config visualisation server'),
}));
jest.unstable_mockModule('../globals/udp-servers.js', () => ({
    stopUdpServers: stop('UDP servers'),
    drainEventQueues: stop('event queues'),
}));
jest.unstable_mockModule('../globals/influxdb.js', () => ({ closeInfluxDB: stop('InfluxDB') }));
jest.unstable_mockModule('../config-reload.js', () => ({
    stopConfigFileWatch: stop('config file watch'),
}));
const describePendingWrites = jest.fn(() => '');
jest.unstable_mockModule('../util/pending-writes.js', () => ({
    waitForPendingWrites: stop('writes under way'),
    describePendingWrites,
}));

const { registerShutdownSteps, runAll, closeMqttClient, closeHttpServer, STOP_STEP_TIMEOUTS_MS } =
    await import('../graceful-shutdown.js');

/**
 * Registers the shutdown steps, and keeps them.
 *
 * @param {object} [options] - For registerShutdownSteps.
 * @returns {{ name: string, run: () => Promise<void>, options: object }[]} The steps.
 */
function registeredSteps(options = {}) {
    const steps = [];
    registerShutdownSteps({
        ...options,
        add: (name, run, stepOptions) => steps.push({ name, run, options: stepOptions }),
    });
    return steps;
}

beforeEach(() => {
    calls.length = 0;
    globals.mqttClient = undefined;
});

const { STOP_DEADLINE_MS, STOP_TAIL_MS } = await import('../stop-handler.js');

describe('time limits', () => {
    test('the steps fit in the deadline with room to spare, so the last one always runs', () => {
        const total = Object.values(STOP_STEP_TIMEOUTS_MS).reduce((sum, ms) => sum + ms, 0);
        expect(total).toBeLessThanOrEqual(STOP_DEADLINE_MS - 500);
    });

    test('a stop, log included, ends at least a second before docker stop kills it', () => {
        expect(STOP_DEADLINE_MS + STOP_TAIL_MS).toBeLessThanOrEqual(10_000 - 1_000);
    });
});

describe('registerShutdownSteps', () => {
    test('adds the steps in the order that loses no data, each with a time limit', () => {
        const steps = registeredSteps();

        expect(steps.map((step) => step.name)).toEqual([
            'stop taking in events',
            'stop the pollers and timers',
            'process the events already received',
            'write buffered data',
            'close connections',
        ]);
        expect(steps.map((step) => step.options.timeoutMs)).toEqual([
            STOP_STEP_TIMEOUTS_MS.intake,
            STOP_STEP_TIMEOUTS_MS.pollers,
            STOP_STEP_TIMEOUTS_MS.queues,
            STOP_STEP_TIMEOUTS_MS.buffers,
            STOP_STEP_TIMEOUTS_MS.connections,
        ]);
    });

    test('stops every service, with the event intake first and the connections last', async () => {
        const prometheus = { server: { listening: true }, close: stop('Prometheus server') };
        const steps = registeredSteps({ httpServers: () => [['Prometheus server', prometheus]] });

        const perStep = [];
        for (const step of steps) {
            calls.length = 0;
            await step.run();
            perStep.push([...calls].sort());
        }

        expect(perStep).toEqual([
            ['UDP servers', 'audit events API'].sort(),
            [
                'app name poller',
                'config file watch',
                'error counter reset',
                'health check poller',
                'heartbeat',
                'uptime',
                'user session poller',
            ],
            ['event queues', 'writes under way'],
            ['audit destinations', 'event counts', 'queue metrics'],
            ['InfluxDB', 'Prometheus server', 'config visualisation server', 'telemetry'].sort(),
        ]);
    });

    test('leaves telemetry running, on its schedule, when the services stop for a reload', async () => {
        const steps = registeredSteps();

        calls.length = 0;
        await steps.at(-1).run({ signal: new AbortController().signal, reason: 'reload' });

        expect(calls).toContain('InfluxDB');
        expect(calls).not.toContain('telemetry');
    });

    test('closes the MQTT client in the last step', async () => {
        const end = jest.fn((_force, _options, done) => done());
        globals.mqttClient = { end };
        const steps = registeredSteps();

        await steps.at(-1).run();

        expect(end).toHaveBeenCalledWith(false, {}, expect.any(Function));
        // The closed client stays, so that a late publish fails with the client's own error.
        expect(globals.mqttClient).toEqual({ end });
    });

    test('waits for the writes under way once the event queues are processed', async () => {
        const steps = registeredSteps();

        await steps[2].run();

        expect(calls).toEqual(['event queues', 'writes under way']);
    });

    test('names the writes still under way when processing the events runs out of time', () => {
        const { unfinished } = registeredSteps()[2].options;

        describePendingWrites.mockReturnValueOnce('MQTT (2), InfluxDB (1)');
        expect(unfinished()).toBe('writes to MQTT (2), InfluxDB (1)');

        describePendingWrites.mockReturnValueOnce('');
        expect(unfinished()).toBeUndefined();
    });

    test("stops an extension's services with the buffered data, before the connections close", async () => {
        const extensionStop = stop('extensions');
        const steps = registeredSteps({ extensionStop });

        await steps[3].run();
        expect(calls.sort()).toEqual(
            ['audit destinations', 'event counts', 'extensions', 'queue metrics'].sort()
        );

        calls.length = 0;
        await steps[4].run();
        expect(calls).not.toContain('extensions');
    });

    test('names a failed extension stop, so that the stop exits with 1', async () => {
        const steps = registeredSteps({
            extensionStop: async () => Promise.reject(new Error('writer gone')),
        });

        await expect(steps[3].run()).rejects.toThrow('extensions: writer gone');
    });

    test("hands the extension stop the step's signal and the reason for the stop", async () => {
        const extensionStop = jest.fn(async () => {});
        const steps = registeredSteps({ extensionStop });
        const run = { signal: new AbortController().signal, reason: 'reload' };

        await steps[3].run(run);

        expect(extensionStop).toHaveBeenCalledWith(run);
    });

    test('closes the HTTP servers of the latest start, not those there were when registered', async () => {
        let servers = [['first server', { server: { listening: true }, close: stop('first') }]];
        const steps = registeredSteps({ httpServers: () => servers });
        servers = [['second server', { server: { listening: true }, close: stop('second') }]];

        calls.length = 0;
        await steps.at(-1).run();

        expect(calls).toContain('second');
        expect(calls).not.toContain('first');
    });
});

describe('runAll', () => {
    test('runs every task, also after one fails, and names each failure', async () => {
        const ran = [];
        const result = runAll([
            ['first', () => Promise.reject(new Error('refused'))],
            ['second', () => ran.push('second')],
            [
                'third',
                () => {
                    throw new Error('broken');
                },
            ],
        ]);

        await expect(result).rejects.toThrow('first: refused; third: broken');
        expect(ran).toEqual(['second']);
    });

    test('resolves when every task succeeds', async () => {
        await expect(runAll([['one', () => {}]])).resolves.toBeUndefined();
    });
});

describe('closeMqttClient', () => {
    test('does nothing without a client', async () => {
        await expect(closeMqttClient({})).resolves.toBeUndefined();
    });
});

describe('closeHttpServer', () => {
    test('closes a server that is listening', async () => {
        const close = jest.fn(async () => {});
        await closeHttpServer({ server: { listening: true }, close });
        expect(close).toHaveBeenCalled();
    });

    test('leaves a server alone that never listened', async () => {
        const close = jest.fn(async () => {});
        await closeHttpServer({ server: { listening: false }, close });
        expect(close).not.toHaveBeenCalled();
    });
});
