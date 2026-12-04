import { describe, expect, jest, test } from '@jest/globals';
import dgram from 'node:dgram';
import path from 'node:path';

jest.unstable_mockModule(path.resolve('src/globals.js'), () => ({
    default: { logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } },
}));

const { stopUdpServers, drainEventQueues } = await import('../udp-servers.js');
const { closeInfluxDB } = await import('../influxdb.js');

describe('stopUdpServers', () => {
    test('closes both UDP servers, so that their ports are free again', async () => {
        const userEvents = dgram.createSocket('udp4');
        const logEvents = dgram.createSocket('udp4');
        await new Promise((resolve) => userEvents.bind(0, '127.0.0.1', resolve));
        await new Promise((resolve) => logEvents.bind(0, '127.0.0.1', resolve));
        const userPort = userEvents.address().port;
        const closed = [];
        userEvents.on('close', () => closed.push('user'));
        logEvents.on('close', () => closed.push('log'));

        await stopUdpServers({
            udpServerUserActivity: { socket: userEvents },
            udpServerLogEvents: { socket: logEvents },
        });

        expect(closed.sort()).toEqual(['log', 'user']);

        // The port can be bound again.
        const again = dgram.createSocket('udp4');
        await new Promise((resolve, reject) => {
            again.once('error', reject);
            again.bind(userPort, '127.0.0.1', resolve);
        });
        again.close();
    });

    test('counts a server that never started, or is already closed, as closed', async () => {
        const neverBound = dgram.createSocket('udp4');
        const closedAlready = dgram.createSocket('udp4');
        await new Promise((resolve) => closedAlready.close(resolve));

        await expect(
            stopUdpServers({
                udpServerUserActivity: { socket: neverBound },
                udpServerLogEvents: { socket: closedAlready },
            })
        ).resolves.toBeUndefined();
        await expect(stopUdpServers({})).resolves.toBeUndefined();
    });
});

describe('drainEventQueues', () => {
    test('drains every queue there is, and skips the ones that are not set up', async () => {
        const userQueue = { drain: jest.fn(async () => 0) };
        const auditQueue = { drain: jest.fn(async () => 0) };

        await drainEventQueues({
            udpQueueManagerUserActivity: userQueue,
            udpQueueManagerLogEvents: undefined,
            auditEventsQueueManager: auditQueue,
        });

        expect(userQueue.drain).toHaveBeenCalled();
        expect(auditQueue.drain).toHaveBeenCalled();
    });
});

describe('closeInfluxDB', () => {
    /**
     * Settings with a logger that keeps its warnings.
     *
     * @param {object} fields - The InfluxDB fields.
     * @returns {object} The settings.
     */
    const settingsWith = (fields) => ({
        logger: { warn: jest.fn() },
        getErrorMessage: (err) => err.message,
        ...fields,
    });

    test('closes each InfluxDB v2 write API, which sends what it holds', async () => {
        const writeApis = [{ close: jest.fn(async () => {}) }, { close: jest.fn(async () => {}) }];
        const settings = settingsWith({
            influx: {},
            influxWriteApi: writeApis.map((writeAPI, i) => ({ serverName: `s${i}`, writeAPI })),
        });

        await closeInfluxDB(settings);

        writeApis.forEach((writeAPI) => expect(writeAPI.close).toHaveBeenCalledTimes(1));
    });

    test('closes the InfluxDB v3 client once, though every server entry shares it', async () => {
        const client = { close: jest.fn(async () => {}) };
        const settings = settingsWith({
            influx: client,
            influxWriteApi: [
                { serverName: 's1', writeAPI: client },
                { serverName: 's2', writeAPI: client },
            ],
        });

        await closeInfluxDB(settings);

        expect(client.close).toHaveBeenCalledTimes(1);
    });

    test('tries every close, warns about one that fails, and then fails', async () => {
        const failing = { close: jest.fn(async () => Promise.reject(new Error('timed out'))) };
        const working = { close: jest.fn(async () => {}) };
        const settings = settingsWith({
            influx: {},
            influxWriteApi: [{ writeAPI: failing }, { writeAPI: working }],
        });

        await expect(closeInfluxDB(settings)).rejects.toThrow(
            'InfluxDB: 1 connection(s) did not close cleanly'
        );

        expect(working.close).toHaveBeenCalled();
        expect(settings.logger.warn).toHaveBeenCalledWith(
            'INFLUXDB: Error closing the connection to InfluxDB: timed out'
        );
    });

    test('does nothing for InfluxDB v1, or when InfluxDB is off', async () => {
        await expect(
            closeInfluxDB(settingsWith({ influx: {}, influxWriteApi: [] }))
        ).resolves.toBeUndefined();
        await expect(closeInfluxDB(settingsWith({}))).resolves.toBeUndefined();
    });
});
