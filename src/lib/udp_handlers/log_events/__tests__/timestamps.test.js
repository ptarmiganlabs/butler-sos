import { readFileSync } from 'node:fs';
import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * The timestamps of log events, as the shipped log appender files make them.
 *
 * The events are built from the patterns in src/config/log_appender_xml, so that each timestamp is
 * tested in the format, and in the place, in which Qlik Sense sends it.
 */

const settings = {
    'Butler-SOS.logEvents.enginePerformanceMonitor.enable': true,
    'Butler-SOS.logEvents.enginePerformanceMonitor.appNameLookup.enable': false,
    'Butler-SOS.logEvents.enginePerformanceMonitor.monitorFilter': {
        appSpecific: { enable: false },
        allApps: { enable: true },
    },
};

jest.unstable_mockModule('../../../../globals.js', () => ({
    default: {
        logger: { verbose: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
        config: { get: jest.fn((path) => settings[path]) },
        appNames: [],
    },
}));

jest.unstable_mockModule('../filters/qix-perf-filters.js', () => ({
    processAppSpecificFilters: jest.fn(() => false),
    processAllAppsFilters: jest.fn(() => true),
}));

const { processEngineEvent } = await import('../handlers/engine-handler.js');
const { processProxyEvent } = await import('../handlers/proxy-handler.js');
const { processQixPerfEvent } = await import('../handlers/qix-perf-handler.js');
const { processRepositoryEvent } = await import('../handlers/repository-handler.js');
const { processSchedulerEvent } = await import('../handlers/scheduler-handler.js');

/**
 * Builds the parts of a log event from the pattern of a shipped log appender.
 *
 * @param {string} service - The service whose log appender file to use
 * @param {string} source - The source of the event
 * @param {object} texts - The texts for the pattern's placeholders, by placeholder
 * @returns {string[]} The parts of the event. A placeholder without a text is left as it is.
 */
function eventFromLogAppender(service, source, texts) {
    const xml = readFileSync(
        new URL(
            `../../../../config/log_appender_xml/${service}/LocalLogConfig.xml`,
            import.meta.url
        ),
        'utf8'
    );
    const [, pattern] = new RegExp(`conversionpattern" value="/${source}/;([^"]*)"`, 'i').exec(xml);
    return [source, ...pattern.split(';').map((placeholder) => texts[placeholder] ?? placeholder)];
}

describe.each([
    ['engine', 'qseow-engine', processEngineEvent],
    ['proxy', 'qseow-proxy', processProxyEvent],
    ['repository', 'qseow-repository', processRepositoryEvent],
    ['scheduler', 'qseow-scheduler', processSchedulerEvent],
    ['engine', 'qseow-qix-perf', processQixPerfEvent],
])('timestamps from the %s log appender, %s events', (service, source, processEvent) => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test.each([
        ['east of UTC', '20211109T153726.028+0200'],
        ['west of UTC', '20211109T083726.028-0500'],
        ['UTC', '20211109T133726.028+0000'],
        ['half an hour off, east of UTC', '20211109T190726.028+0530'],
        ['half an hour off, west of UTC', '20211109T100726.028-0330'],
        ['with hyphens and colons', '2021-11-09T15:37:26.028+0200'],
        ['with hyphens and colons, west of UTC', '2021-11-09T08:37:26.028-0500'],
    ])('keeps both timestamps, %s', async (_, isoDate) => {
        const event = await processEvent(
            eventFromLogAppender(service, source, {
                '%longIso8601date': isoDate,
                '%date': '2021-11-09 15:37:26,028',
            })
        );

        expect(event.source).toBe(source);
        expect(event.ts_iso).toBe(isoDate);
        expect(event.ts_local).toBe('2021-11-09 15:37:26,028');
    });

    // Performance events keep whatever text is in these fields
    if (source !== 'qseow-qix-perf') {
        test.each([
            ['empty', ''],
            ['text', 'n/a'],
            ['a date without a time', '2021-11-09'],
            ['a timestamp without an offset', '20211109T153726.028'],
            ['a timestamp with text after it', '20211109T153726.028+0200 x'],
        ])('leaves out what is not a timestamp: %s', async (_, text) => {
            const event = await processEvent(
                eventFromLogAppender(service, source, { '%longIso8601date': text, '%date': text })
            );

            expect(event.ts_iso).toBe('');
            expect(event.ts_local).toBe('');
        });
    }
});
