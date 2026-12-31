import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * What is written to InfluxDB when every session on a virtual proxy belongs to an excluded user
 * (issue #1542): a count of 0 and an empty user list, as when there are no sessions at all. Without
 * them, a dashboard goes on showing the last values from before.
 *
 * The points are built with the real InfluxDB clients.
 */

let influxVersion;

jest.unstable_mockModule('../../globals.js', () => ({
    default: {
        logger: { debug: jest.fn(), verbose: jest.fn(), warn: jest.fn(), error: jest.fn() },
        errorTracker: { incrementError: jest.fn() },
        config: {
            get: (path) => {
                if (path === 'Butler-SOS.influxdbConfig.enable') return true;
                if (path === 'Butler-SOS.influxdbConfig.version') return influxVersion;
                if (path === 'Butler-SOS.userSessions.excludeUser')
                    return [{ directory: 'LAB', userId: 'svc' }];
                return false;
            },
            has: () => true,
        },
        getErrorMessage: (err) => err?.message || String(err),
    },
}));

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

/**
 * Fetches the sessions of one virtual proxy, and returns the points written to InfluxDB.
 *
 * @param {object[]} sessions - The sessions Qlik Sense answers with
 * @returns {Promise<Array>} The points, as line protocol for InfluxDB 2 and 3
 */
async function pointsWritten(sessions) {
    mockRequest.mockResolvedValueOnce({ status: 200, config: { url: 'url' }, data: sessions });
    await getProxySessionStatsFromSense('srv', 'srv.example.com', '/', {});
    expect(mockPostProxySessionsToInfluxdb).toHaveBeenCalledTimes(1);
    const { datapointInfluxdb } = mockPostProxySessionsToInfluxdb.mock.calls[0][0];
    return datapointInfluxdb.map((point) => point.toLineProtocol?.() ?? point);
}

const EXCLUDED = [
    { UserDirectory: 'LAB', UserId: 'svc', SessionId: 's1' },
    { UserDirectory: 'LAB', UserId: 'svc', SessionId: 's2' },
];
const TAGS = 'user_session_host=srv.example.com,user_session_virtual_proxy=/';

describe('every session on a virtual proxy belongs to an excluded user', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('InfluxDB 1', async () => {
        influxVersion = 1;
        const tags = { user_session_host: 'srv.example.com', user_session_virtual_proxy: '/' };

        expect(await pointsWritten(EXCLUDED)).toEqual([
            {
                measurement: 'user_session_summary',
                tags,
                fields: { session_count: 0, session_user_id_list: '' },
            },
            { measurement: 'user_session_list', tags, fields: { session_user_id_list: '' } },
        ]);
    });

    test.each([
        [2, 'u'],
        [3, 'i'],
    ])('InfluxDB %i', async (version, integerMark) => {
        influxVersion = version;
        const fields = `session_count=0${integerMark},session_user_id_list=""`;

        const lines = await pointsWritten(EXCLUDED);
        expect(lines.map((line) => line.replace(/ \d+$/, ''))).toEqual([
            `user_session_summary,${TAGS} ${fields}`,
            `user_session_list,${TAGS} ${fields}`,
        ]);
    });
});
