import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * InfluxDB v2 proxy-session points carry the server tags (issue #1538).
 *
 * The v2 session points used to get only user_session_virtual_proxy and user_session_host. The
 * server tags (host, server_name, server_description and the server's own serverTags) came from
 * the default tags of a per-server write API, until the writes moved to a write API without
 * them. Then user_session_summary, user_session_list and user_session_details had no server
 * tags on v2, while v1 and v3 still had them.
 *
 * These tests build the points with the real InfluxDB client and real server tags, and read the
 * line protocol that would be sent.
 */

let influxVersion = 2;

const mockGlobals = {
    logger: {
        info: jest.fn(),
        verbose: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        silly: jest.fn(),
    },
    errorTracker: { incrementError: jest.fn() },
    config: {
        get: jest.fn((path) => {
            if (path === 'Butler-SOS.influxdbConfig.enable') return true;
            if (path === 'Butler-SOS.influxdbConfig.version') return influxVersion;
            if (path === 'Butler-SOS.userSessions.excludeUser') return [];
            return false;
        }),
        has: jest.fn().mockReturnValue(true),
    },
    getErrorMessage: (err) => err?.message || String(err),
};

jest.unstable_mockModule('../../globals.js', () => ({ default: mockGlobals }));

const mockRequest = jest.fn();
jest.unstable_mockModule('axios', () => ({ default: { request: mockRequest } }));

const mockPostProxySessionsToInfluxdb = jest.fn();
jest.unstable_mockModule('../influxdb/index.js', () => ({
    postProxySessionsToInfluxdb: mockPostProxySessionsToInfluxdb,
}));
jest.unstable_mockModule('../post-to-new-relic.js', () => ({
    postProxySessionsToNewRelic: jest.fn(),
}));
jest.unstable_mockModule('../post-to-mqtt.js', () => ({ postUserSessionsToMQTT: jest.fn() }));
jest.unstable_mockModule('../prom-client.js', () => ({
    saveUserSessionMetricsToPrometheus: jest.fn(),
}));
jest.unstable_mockModule('../cert-utils.js', () => ({
    createCertificateOptions: jest.fn().mockReturnValue({}),
    getCertificates: jest.fn().mockReturnValue({ cert: 'cert', key: 'key', ca: 'ca' }),
}));

const { getProxySessionStatsFromSense } = await import('../proxysessionmetrics.js');
const { getServerTags } = await import('../servertags.js');

const server = {
    host: 'sense1.example.com:4747',
    serverName: 'central',
    serverDescription: 'Central',
    serverTags: { env: 'prod', site: 'north' },
};

const SERVER_TAGS = {
    host: 'sense1.example.com',
    server_name: 'central',
    server_description: 'Central',
    env: 'prod',
    site: 'north',
};

/**
 * Fetches one proxy's sessions, with one session, and returns what would be written to
 * InfluxDB.
 *
 * @returns {Promise<object>} The prepared session data
 */
async function sessionsWritten() {
    mockRequest.mockResolvedValueOnce({
        status: 200,
        config: { url: 'https://sense1.example.com/qps/session' },
        data: [{ UserDirectory: 'CORP', UserId: 'anna', SessionId: 'sess-1', Attributes: [] }],
    });
    await getProxySessionStatsFromSense(
        server.serverName,
        'sense1.example.com',
        '/',
        getServerTags(mockGlobals.logger, server)
    );
    expect(mockPostProxySessionsToInfluxdb).toHaveBeenCalledTimes(1);
    return mockPostProxySessionsToInfluxdb.mock.calls[0][0];
}

/**
 * The tags in a line of InfluxDB line protocol.
 *
 * @param {string} line - The line
 * @returns {object} Tag names and values
 */
function tagsOf(line) {
    const [seriesKey] = line.split(' ');
    return Object.fromEntries(
        seriesKey
            .split(',')
            .slice(1)
            .map((pair) => pair.split('='))
    );
}

describe('InfluxDB v2 proxy-session points', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        influxVersion = 2;
    });

    test('each of the three measurements carries the server tags', async () => {
        const data = await sessionsWritten();
        const lines = data.datapointInfluxdb.map((point) => point.toLineProtocol());

        expect(lines.map((line) => line.split(',')[0])).toEqual([
            'user_session_summary',
            'user_session_list',
            'user_session_details',
        ]);
        for (const line of lines) {
            expect(tagsOf(line)).toMatchObject({
                ...SERVER_TAGS,
                user_session_virtual_proxy: '/',
                user_session_host: 'sense1.example.com',
            });
        }
        expect(tagsOf(lines[2])).toMatchObject({
            // The hash of 'sess-1': the ID itself works as the user's session cookie (#1696)
            user_session_id: 'abe633f3a47a2758',
            user_session_user_directory: 'CORP',
            user_session_user_id: 'anna',
        });
    });

    test('the v2 points carry the same tags as the v1 points', async () => {
        const v2 = (await sessionsWritten()).datapointInfluxdb.map((point) =>
            tagsOf(point.toLineProtocol())
        );

        jest.clearAllMocks();
        influxVersion = 1;
        const v1 = (await sessionsWritten()).datapointInfluxdb.map((point) => point.tags);

        expect(v2).toEqual(v1);
    });

    test('a server tag without a value is left out, not written as text', async () => {
        server.serverTags.site = null;
        try {
            const data = await sessionsWritten();
            for (const point of data.datapointInfluxdb) {
                expect(tagsOf(point.toLineProtocol())).not.toHaveProperty('site');
            }
        } finally {
            server.serverTags.site = 'north';
        }
    });
});
