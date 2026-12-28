import { readFileSync } from 'node:fs';
import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * Log events that arrive with fewer fields than expected, for example because they were cut short.
 *
 * Each source's event is cut after every field, and followed to what is sent on.
 */

const PERF_MONITOR = 'Butler-SOS.logEvents.enginePerformanceMonitor';
const settings = {
    'Butler-SOS.logEvents.source.engine.enable': true,
    'Butler-SOS.logEvents.source.proxy.enable': true,
    'Butler-SOS.logEvents.source.repository.enable': true,
    'Butler-SOS.logEvents.source.scheduler.enable': true,
    'Butler-SOS.logEvents.source.qixPerf.enable': true,
    'Butler-SOS.qlikSenseEvents.eventCount.enable': true,
    'Butler-SOS.logEvents.categorise.enable': true,
    'Butler-SOS.logEvents.categorise.rules': [
        {
            logLevel: ['WARN'],
            action: 'categorise',
            category: [{ name: 'kind', value: 'matched' }],
            filter: [{ type: 'so', value: 'undefined' }],
        },
    ],
    'Butler-SOS.logEvents.categorise.ruleDefault.enable': true,
    'Butler-SOS.logEvents.categorise.ruleDefault.category': [{ name: 'kind', value: 'default' }],
    [`${PERF_MONITOR}.enable`]: true,
    [`${PERF_MONITOR}.appNameLookup.enable`]: false,
    [`${PERF_MONITOR}.monitorFilter`]: {
        appSpecific: { enable: false },
        allApps: {
            enable: true,
            appExclude: [],
            objectType: { allObjectTypes: true, allObjectTypesExclude: [] },
            method: { allMethods: true, allMethodsExclude: [] },
        },
    },
};

const mockGlobals = {
    logger: {
        verbose: jest.fn(),
        debug: jest.fn(),
        silly: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        isLevelEnabled: jest.fn(() => false),
    },
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    udpEvents: { addLogEvent: jest.fn() },
    errorTracker: { incrementError: jest.fn() },
    appNames: [],
};

jest.unstable_mockModule('../../../../globals.js', () => ({ default: mockGlobals }));
jest.unstable_mockModule('../../../influxdb/index.js', () => ({
    postLogEventToInfluxdb: jest.fn(),
}));
jest.unstable_mockModule('../../../post-to-new-relic.js', () => ({
    postLogEventToNewRelic: jest.fn(),
}));
jest.unstable_mockModule('../../../post-to-mqtt.js', () => ({ postLogEventToMQTT: jest.fn() }));

const publishToDestinations = jest.fn();
jest.unstable_mockModule('../../utils/event-publisher.js', () => ({ publishToDestinations }));

const { messageEventHandler } = await import('../message-event.js');

const UUID = '3b3b3b3b-3b3b-4b3b-8b3b-3b3b3b3b3b3b';
const ISO = '20211109T153726.028+0200';
const START = `14;${ISO};2021-11-09 15:37:26,028;WARN;sense1;Some.Subsystem;LAB\\service`;

/** A whole event from each source, by the log appender file its layout is in. */
const EVENTS = [
    [
        'qseow-engine',
        'engine',
        `/qseow-engine/;${START};Text;${UUID};LAB;goran;${ISO};${UUID};14.1;${ISO};Entry;${UUID};${UUID}`,
    ],
    [
        'qseow-proxy',
        'proxy',
        `/qseow-proxy/;${START};Text;Exception;LAB;goran;Command;403;Origin;Context`,
    ],
    [
        'qseow-repository',
        'repository',
        `/qseow-repository/;${START};Text;Exception;LAB;goran;Command;403;Origin;Context`,
    ],
    [
        'qseow-scheduler',
        'scheduler',
        `/qseow-scheduler/;${START};Text;Exception;LAB;goran;LAB\\goran;Task;App;${UUID};${UUID};${UUID}`,
    ],
    [
        'qseow-qix-perf',
        'engine',
        `/qseow-qix-perf/;${START.replace('WARN', 'INFO')};${UUID};LAB;goran;${ISO};${UUID};${UUID};42;Doc::GetLayout;1;2;3;4;5;6;obj;7;8;barchart`,
    ],
];

const debugLines = () =>
    mockGlobals.logger.debug.mock.calls
        .map(([line]) => line)
        .filter((line) => /^LOG EVENT: Event from .* fields\./.test(line));

describe.each(EVENTS)('%s events with fields missing', (source, service, text) => {
    const parts = text.split(';');

    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('are compared with the number of fields that the shipped log appender sends', () => {
        const xml = readFileSync(
            new URL(
                `../../../../config/log_appender_xml/${service}/LocalLogConfig.xml`,
                import.meta.url
            ),
            'utf8'
        );
        const [, pattern] = new RegExp(`"(/${source}/;[^"]*)"`).exec(xml);

        expect(parts).toHaveLength(pattern.split(';').length);
    });

    test('are told from a whole event, which gives no debug line', async () => {
        await messageEventHandler(Buffer.from(text), {});

        expect(publishToDestinations).toHaveBeenCalledTimes(1);
        expect(debugLines()).toEqual([]);
        expect(publishToDestinations.mock.calls[0][0]).toMatchObject({
            source,
            host: 'sense1',
            level: parts[4],
            subsystem: 'Some.Subsystem',
            user_full: 'LAB\\goran',
        });
    });

    test.each(parts.slice(1).map((_, i) => [i + 1]))(
        'are sent on with the missing fields empty: %i left',
        async (count) => {
            await messageEventHandler(Buffer.from(parts.slice(0, count).join(';')), {});

            expect(mockGlobals.logger.error).not.toHaveBeenCalled();
            expect(publishToDestinations).toHaveBeenCalledTimes(1);
            const [event] = publishToDestinations.mock.calls[0];
            expect(Object.values(event)).not.toContain(undefined);
            expect(JSON.stringify(event)).not.toMatch(/undefined/);
            expect(event.source).toBe(source);

            // Fields that did arrive are kept
            expect(event.level).toBe(count > 4 ? parts[4] : '');
            expect(event.host).toBe(count > 5 ? 'sense1' : '');
            expect(event.subsystem).toBe(count > 6 ? 'Some.Subsystem' : '');
            expect(event.windows_user).toBe(count > 7 ? 'LAB\\service' : '');

            // The full user name is only there when both of its parts are
            expect(event.user_full).toBe(event.user_id === '' ? '' : 'LAB\\goran');

            // A missing message was the text "undefined", which a rule could match
            expect(event.category).toEqual([{ name: 'kind', value: 'default' }]);

            expect(debugLines()).toEqual([
                `LOG EVENT: Event from ${source} has ${count} of ${parts.length} fields. Leaving the missing ones empty.`,
            ]);
        }
    );

    test('are counted as Unknown where the host or the subsystem is missing', async () => {
        await messageEventHandler(Buffer.from(parts.slice(0, 6).join(';')), {});
        await messageEventHandler(Buffer.from(parts.slice(0, 5).join(';')), {});

        expect(mockGlobals.udpEvents.addLogEvent.mock.calls).toEqual([
            [{ source, host: 'sense1', subsystem: 'Unknown' }],
            [{ source, host: 'Unknown', subsystem: 'Unknown' }],
        ]);
    });
});
