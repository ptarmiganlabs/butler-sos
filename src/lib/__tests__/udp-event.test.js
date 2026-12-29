import v8 from 'node:v8';
import vm from 'node:vm';
import { jest } from '@jest/globals';

// Mock dependencies
jest.unstable_mockModule('../../globals.js', () => ({
    default: {
        logger: {
            info: jest.fn(),
            warn: jest.fn(),
            verbose: jest.fn(),
            debug: jest.fn(),
            error: jest.fn(),
        },
        config: {
            get: jest.fn().mockImplementation((path) => {
                if (path === 'Butler-SOS.influxdbConfig.enable') return true;
                if (path === 'Butler-SOS.qlikSenseEvents.influxdb.enable') return true;
                if (path === 'Butler-SOS.qlikSenseEvents.influxdb.writeFrequency') return 10000;
                return undefined;
            }),
        },
        // The counters. The functions that store them are replaced, so they are not looked into.
        rejectedEvents: {},
        udpEvents: {},
        getErrorMessage: (err) => err.message,
    },
}));

jest.unstable_mockModule('../influxdb/index.js', () => ({
    storeRejectedEventCountInfluxDB: jest.fn(),
    storeEventCountInfluxDB: jest.fn(),
}));

jest.useFakeTimers();

const { default: globalsWithCounters } = await import('../../globals.js');

describe('udp-event', () => {
    let UdpEvents;
    let setupUdpEventsStorage;
    let globals;
    let influxDBModule;
    let udpEventsInstance;

    beforeEach(async () => {
        jest.clearAllMocks();

        // Import mocked modules and the module under test
        const udpModule = await import('../udp-event.js');
        UdpEvents = udpModule.UdpEvents;
        setupUdpEventsStorage = udpModule.setupUdpEventsStorage;

        globals = (await import('../../globals.js')).default;
        influxDBModule = await import('../influxdb/index.js');

        // Create an instance of UdpEvents for testing
        udpEventsInstance = new UdpEvents(globals.logger);
    });

    afterEach(async () => {
        // The timer and the store mocks outlive a test. Stop a timer a test left running, with
        // writes that end, so that the next test starts with neither.
        influxDBModule.storeEventCountInfluxDB.mockReset();
        influxDBModule.storeEventCountInfluxDB.mockResolvedValue(undefined);
        influxDBModule.storeRejectedEventCountInfluxDB.mockReset();
        influxDBModule.storeRejectedEventCountInfluxDB.mockResolvedValue(undefined);
        const { stopUdpEventsStorage } = await import('../udp-event.js');
        await stopUdpEventsStorage();
        jest.clearAllTimers();
    });

    test('UdpEvents should start without any counters', async () => {
        expect(await udpEventsInstance.getLogEvents()).toEqual([]);
        expect(await udpEventsInstance.getUserEvents()).toEqual([]);
        expect(await udpEventsInstance.getRejectedLogEvents()).toEqual([]);
        expect(udpEventsInstance.logger).toBe(globals.logger);
    });

    test('addLogEvent should add a new log event to the array', async () => {
        const logEvent = {
            source: 'test-source',
            host: 'test-host',
            subsystem: 'test-subsystem',
        };

        await udpEventsInstance.addLogEvent(logEvent);

        const events = await udpEventsInstance.getLogEvents();
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            source: 'test-source',
            host: 'test-host',
            subsystem: 'test-subsystem',
            counter: 1,
        });
    });

    test('addLogEvent should increment counter for existing log event', async () => {
        const logEvent = {
            source: 'test-source',
            host: 'test-host',
            subsystem: 'test-subsystem',
        };

        await udpEventsInstance.addLogEvent(logEvent);
        await udpEventsInstance.addLogEvent(logEvent);

        const events = await udpEventsInstance.getLogEvents();
        expect(events).toHaveLength(1);
        expect(events[0].counter).toBe(2);
    });

    test('addUserEvent should add a new user event to the array', async () => {
        const userEvent = {
            source: 'test-source',
            host: 'test-host',
            subsystem: 'test-subsystem',
        };

        await udpEventsInstance.addUserEvent(userEvent);

        const events = await udpEventsInstance.getUserEvents();
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            source: 'test-source',
            host: 'test-host',
            subsystem: 'test-subsystem',
            counter: 1,
        });
    });

    test('addUserEvent should increment counter for existing user event', async () => {
        const userEvent = {
            source: 'test-source',
            host: 'test-host',
            subsystem: 'test-subsystem',
        };

        await udpEventsInstance.addUserEvent(userEvent);
        await udpEventsInstance.addUserEvent(userEvent);

        const events = await udpEventsInstance.getUserEvents();
        expect(events).toHaveLength(1);
        expect(events[0].counter).toBe(2);
    });

    test('addRejectedLogEvent should add a new performance log event to the array', async () => {
        const perfLogEvent = {
            source: 'qseow-qix-perf',
            appId: 'test-app-id',
            appName: 'Test App',
            method: 'test-method',
            objectType: 'test-object-type',
            processTime: 100.5,
        };

        await udpEventsInstance.addRejectedLogEvent(perfLogEvent);

        const events = await udpEventsInstance.getRejectedLogEvents();
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            source: 'qseow-qix-perf',
            appId: 'test-app-id',
            appName: 'Test App',
            method: 'test-method',
            objectType: 'test-object-type',
            counter: 1,
            processTime: 100.5,
        });
    });

    describe('the summed process time of rejected performance events', () => {
        const perfLogEvent = {
            source: 'qseow-qix-perf',
            appId: 'test-app-id',
            appName: 'Test App',
            method: 'test-method',
            objectType: 'test-object-type',
        };

        test.each([
            ['only good numbers', [10.5, 20, 0], 30.5],
            ['a bad number in the middle', [10.5, NaN, 20], 30.5],
            ['a bad number first', [null, 10.5, 20], 30.5],
            ['a bad number last', [10.5, 20, undefined], 30.5],
            ['an infinite number', [10.5, Infinity, 20], 30.5],
            ['0 as the only good number', [null, 0, NaN], 0],
            ['no good number', [null, NaN, undefined], null],
            ['one event without a number', [null], null],
        ])('counts every event and sums the good numbers: %s', async (_, times, sum) => {
            for (const processTime of times) {
                await udpEventsInstance.addRejectedLogEvent({ ...perfLogEvent, processTime });
            }

            expect(await udpEventsInstance.getRejectedLogEvents()).toStrictEqual([
                { ...perfLogEvent, counter: times.length, processTime: sum },
            ]);
        });
    });

    test('addRejectedLogEvent should add a new non-performance log event to the array', async () => {
        const nonPerfLogEvent = {
            source: 'other-source',
        };

        await udpEventsInstance.addRejectedLogEvent(nonPerfLogEvent);

        const events = await udpEventsInstance.getRejectedLogEvents();
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            source: 'other-source',
            counter: 1,
        });
    });

    test('takeEventCounts gives the log and user event counts once', async () => {
        const event = { source: 'test-source', host: 'test-host', subsystem: 'test-subsystem' };
        await udpEventsInstance.addLogEvent(event);
        await udpEventsInstance.addLogEvent(event);
        await udpEventsInstance.addUserEvent(event);
        await udpEventsInstance.addRejectedLogEvent({ source: 'test-source' });

        expect(await udpEventsInstance.takeEventCounts()).toEqual([
            { eventType: 'log', ...event, counter: 2 },
            { eventType: 'user', ...event, counter: 1 },
        ]);
        expect(await udpEventsInstance.takeEventCounts()).toEqual([]);
        expect(await udpEventsInstance.getRejectedLogEvents()).toHaveLength(1);
    });

    test('takeRejectedEventCounts gives the rejected event counts once', async () => {
        const event = { source: 'test-source', host: 'test-host', subsystem: 'test-subsystem' };
        await udpEventsInstance.addLogEvent(event);
        await udpEventsInstance.addRejectedLogEvent({ source: 'test-source' });
        await udpEventsInstance.addRejectedLogEvent({ source: 'test-source' });

        expect(await udpEventsInstance.takeRejectedEventCounts()).toEqual([
            { source: 'test-source', counter: 2 },
        ]);
        expect(await udpEventsInstance.takeRejectedEventCounts()).toEqual([]);
        expect(await udpEventsInstance.getLogEvents()).toHaveLength(1);
    });

    test('each event is in one count only when events arrive while counts are taken', async () => {
        const event = { source: 'test-source', host: 'test-host', subsystem: 'test-subsystem' };
        const arriving = [];
        const taken = [];
        for (let i = 0; i < 100; i++) {
            arriving.push(udpEventsInstance.addLogEvent(event));
            if (i % 10 === 0) taken.push(udpEventsInstance.takeEventCounts());
        }
        await Promise.all(arriving);
        taken.push(udpEventsInstance.takeEventCounts());

        const counts = (await Promise.all(taken)).flat();
        expect(counts.reduce((sum, { counter }) => sum + counter, 0)).toBe(100);
    });

    describe.each([
        ['log', 'addLogEvent', 'getLogEvents'],
        ['user', 'addUserEvent', 'getUserEvents'],
    ])('what a %s event is counted by', (_, add, get) => {
        test.each([
            ['is missing', undefined],
            ['is empty', ''],
            ['holds only control characters', '\u0000\u0007\u001f'],
        ])('is "Unknown" for a text that %s', async (__, text) => {
            await udpEventsInstance[add]({ source: text, host: text, subsystem: text });

            expect(await udpEventsInstance[get]()).toEqual([
                { source: 'Unknown', host: 'Unknown', subsystem: 'Unknown', counter: 1 },
            ]);
            expect(globals.logger.error).not.toHaveBeenCalled();
        });

        test('has no control characters, and is no longer than in the stored event', async () => {
            await udpEventsInstance[add]({
                source: `\u0001${'a'.repeat(5000)}`,
                host: `h\u0007${'b'.repeat(5000)}`,
                subsystem: `${'c'.repeat(5000)}\n`,
            });

            expect(await udpEventsInstance[get]()).toEqual([
                {
                    source: 'a'.repeat(100),
                    host: `h${'b'.repeat(99)}`,
                    subsystem: 'c'.repeat(200),
                    counter: 1,
                },
            ]);
        });

        test.each([
            ['ends in a backslash', 'LAB\\', 'LAB'],
            ['ends in several backslashes', 'LAB\\\\\\', 'LAB'],
            [
                'is cut right after a backslash',
                `${'a'.repeat(99)}\\${'b'.repeat(200)}`,
                'a'.repeat(99),
            ],
            ['is only backslashes', '\\\\', 'Unknown'],
            ['has a backslash inside it', 'LAB\\goran', 'LAB\\goran'],
        ])('does not end in a backslash when the text %s', async (__, text, expected) => {
            // InfluxDB takes a backslash at the end of a tag as part of what follows the tag
            await udpEventsInstance[add]({ source: text, host: text, subsystem: 'sub\\' });

            expect(await udpEventsInstance[get]()).toEqual([
                { source: expected, host: expected, subsystem: 'sub', counter: 1 },
            ]);
        });

        test('does not end in a backslash when a long subsystem is cut right after one', async () => {
            const subsystem = `${'a'.repeat(199)}\\${'b'.repeat(80)}`;
            await udpEventsInstance[add]({ source: 'source', host: 'host', subsystem });

            const [counted] = await udpEventsInstance[get]();
            expect(counted.subsystem).toBe('a'.repeat(199));
        });

        test('tells events apart whatever characters the texts hold', async () => {
            await udpEventsInstance[add]({ source: 'a,b', host: 'c', subsystem: 'd' });
            await udpEventsInstance[add]({ source: 'a', host: 'b,c', subsystem: 'd' });
            await udpEventsInstance[add]({ source: 'a","b', host: 'c', subsystem: 'd' });
            await udpEventsInstance[add]({ source: 'a', host: 'b","c', subsystem: 'd' });

            expect(await udpEventsInstance[get]()).toHaveLength(4);
        });
    });

    test('a rejected performance event is counted by clean texts, and empty ones stay empty', async () => {
        const long = 'x'.repeat(5000);
        await udpEventsInstance.addRejectedLogEvent({
            source: 'qseow-qix-perf',
            appId: `\u0001${long}`,
            appName: long,
            method: long,
            objectType: long,
            processTime: 5,
        });
        await udpEventsInstance.addRejectedLogEvent({ source: 'qseow-qix-perf', appId: 'app1' });

        expect(await udpEventsInstance.getRejectedLogEvents()).toEqual([
            {
                source: 'qseow-qix-perf',
                appId: 'x'.repeat(100),
                appName: 'x'.repeat(200),
                method: 'x'.repeat(100),
                objectType: 'x'.repeat(100),
                counter: 1,
                processTime: 5,
            },
            {
                source: 'qseow-qix-perf',
                appId: 'app1',
                appName: '',
                method: '',
                objectType: '',
                counter: 1,
                processTime: null,
            },
        ]);
    });

    test('a rejected performance event is counted by texts that do not end in a backslash', async () => {
        await udpEventsInstance.addRejectedLogEvent({
            source: 'qseow-qix-perf',
            appId: 'app1\\',
            appName: `${'n'.repeat(199)}\\${'x'.repeat(80)}`,
            method: '\\',
            objectType: `${'t'.repeat(99)}\\${'x'.repeat(80)}`,
        });

        expect(await udpEventsInstance.getRejectedLogEvents()).toEqual([
            {
                source: 'qseow-qix-perf',
                appId: 'app1',
                appName: 'n'.repeat(199),
                method: '',
                objectType: 't'.repeat(99),
                counter: 1,
                processTime: null,
            },
        ]);
    });

    describe('the memory that the counters hold', () => {
        const EVENTS = 200;
        const MESSAGE_SIZE = 60_000;

        /**
         * The memory in use, after a garbage collection.
         *
         * @returns {number} Bytes
         */
        function memoryInUse() {
            v8.setFlagsFromString('--expose_gc');
            vm.runInNewContext('gc')();
            return process.memoryUsage().heapUsed;
        }

        // A text cut out of a message, with slice() or split(), keeps the whole message in memory. So
        // does a text that is shortened with slice().
        test.each([
            ['log events', 'addLogEvent', 'getLogEvents', ['host', 'subsystem']],
            ['user events', 'addUserEvent', 'getUserEvents', ['host', 'subsystem']],
            [
                'rejected events',
                'addRejectedLogEvent',
                'getRejectedLogEvents',
                ['appId', 'appName', 'method', 'objectType'],
            ],
        ])('of %s does not include the messages they came in', async (_, add, get, names) => {
            const logger = { debug: () => {}, warn: () => {}, error: () => {} };
            const counters = new UdpEvents(logger);
            const before = memoryInUse();

            for (let i = 0; i < EVENTS; i++) {
                // One text to count by is shorter than its limit, the others are longer
                const message = Buffer.from(`${i}-${'x'.repeat(MESSAGE_SIZE)}`).toString();
                const texts = names.map((name, n) => [name, message.slice(0, n === 0 ? 50 : 5000)]);
                await counters[add]({ source: 'qseow-qix-perf', ...Object.fromEntries(texts) });
            }

            const held = memoryInUse() - before;
            expect(await counters[get]()).toHaveLength(EVENTS);
            // The messages are 12 MB
            expect(held).toBeLessThan((EVENTS * MESSAGE_SIZE) / 4);
        });
    });

    describe('the limit on the number of counters', () => {
        const other = { source: 'Other', host: 'Other', subsystem: 'Other' };
        const perf = (i) => ({
            source: 'qseow-qix-perf',
            appId: `app${i}`,
            appName: `name${i}`,
            method: 'method',
            objectType: 'type',
            processTime: 2,
        });
        const event = (i) => ({ source: 'source', host: `host${i}`, subsystem: 'subsystem' });
        const KINDS = [
            {
                events: 'log events',
                max: 10_000,
                add: (i) => udpEventsInstance.addLogEvent(event(i)),
                get: () => udpEventsInstance.getLogEvents(),
                take: () => udpEventsInstance.takeEventCounts(),
                rest: { ...other, counter: 5 },
            },
            {
                events: 'log events from unknown sources',
                max: 100,
                add: (i) => udpEventsInstance.addLogEvent(event(i), { unknownSource: true }),
                get: () => udpEventsInstance.getLogEvents(),
                take: () => udpEventsInstance.takeEventCounts(),
                rest: { ...other, counter: 5 },
            },
            {
                events: 'user events',
                max: 10_000,
                add: (i) => udpEventsInstance.addUserEvent(event(i)),
                get: () => udpEventsInstance.getUserEvents(),
                take: () => udpEventsInstance.takeEventCounts(),
                rest: { ...other, counter: 5 },
            },
            {
                events: 'rejected events',
                max: 10_000,
                add: (i) => udpEventsInstance.addRejectedLogEvent(perf(i)),
                get: () => udpEventsInstance.getRejectedLogEvents(),
                take: () => udpEventsInstance.takeRejectedEventCounts(),
                rest: {
                    source: 'qseow-qix-perf',
                    appId: 'Other',
                    appName: 'Other',
                    method: 'Other',
                    objectType: 'Other',
                    counter: 5,
                    processTime: 10,
                },
            },
        ];

        test.each(KINDS)(
            '$events: past $max counters the rest are counted as "Other", with one warning',
            async ({ events, max, add, get, take, rest }) => {
                const warning = `EVENT COUNTS: There are more than ${max} different combinations to count for ${events}. The rest are counted together as "Other", until the counts have been stored.`;

                for (let i = 0; i < max; i++) await add(i);
                // One that has a counter already does not need another
                await add(0);
                expect(await get()).toHaveLength(max);
                expect(globals.logger.warn).not.toHaveBeenCalled();

                for (let i = max; i < max + 5; i++) await add(i);
                await add(1);
                const counters = await get();
                expect(counters).toHaveLength(max + 1);
                expect(counters.at(-1)).toEqual(rest);
                expect(counters[0].counter).toBe(2);
                expect(counters[1].counter).toBe(2);
                expect(counters.reduce((sum, { counter }) => sum + counter, 0)).toBe(max + 7);
                expect(globals.logger.warn.mock.calls).toEqual([[warning]]);

                // Once the counts are taken there is room again, and a new warning when it is used up
                expect(await take()).toHaveLength(max + 1);
                for (let i = 0; i < max; i++) await add(max + i);
                expect(await get()).toHaveLength(max);
                expect(globals.logger.warn).toHaveBeenCalledTimes(1);
                await add(0);
                expect(globals.logger.warn).toHaveBeenCalledTimes(2);
            }
        );

        test('events from unknown sources do not take the room of other log events', async () => {
            for (let i = 0; i < 500; i++) {
                await udpEventsInstance.addLogEvent(
                    { source: `junk${i}`, host: 'h', subsystem: 's' },
                    { unknownSource: true }
                );
            }
            for (let i = 0; i < 10_000; i++) await udpEventsInstance.addLogEvent(event(i));

            const counters = await udpEventsInstance.getLogEvents();
            expect(counters).toHaveLength(100 + 1 + 10_000);
            expect(counters.filter(({ source }) => source === 'source')).toHaveLength(10_000);
            expect(counters.find(({ source }) => source === 'Other').counter).toBe(400);
        });
    });

    test('setupUdpEventsStorage should set up timer for storing event counts', async () => {
        // Set up a promise that will resolve when the timer callback completes
        const timerCallbackPromise = new Promise((resolve) => {
            // Call the function with a callback that will resolve the promise
            setupUdpEventsStorage(resolve);

            // Fast forward to trigger the timer
            jest.advanceTimersByTime(10000);
        });

        // Wait for the timer callback to complete
        await timerCallbackPromise;

        // Verify that the store functions were called
        expect(influxDBModule.storeEventCountInfluxDB).toHaveBeenCalled();
        expect(influxDBModule.storeRejectedEventCountInfluxDB).toHaveBeenCalled();
    }, 10000);

    test('stopUdpEventsStorage writes the counts one last time, and stops the timer', async () => {
        const { stopUdpEventsStorage } = await import('../udp-event.js');
        setupUdpEventsStorage();

        await stopUdpEventsStorage();

        expect(influxDBModule.storeEventCountInfluxDB).toHaveBeenCalledTimes(1);
        expect(influxDBModule.storeRejectedEventCountInfluxDB).toHaveBeenCalledTimes(1);

        // The timer is gone: nothing more is written.
        jest.advanceTimersByTime(30000);
        await Promise.resolve();
        expect(influxDBModule.storeEventCountInfluxDB).toHaveBeenCalledTimes(1);
    });

    test('stopUdpEventsStorage writes nothing when the timer is not running', async () => {
        const { stopUdpEventsStorage } = await import('../udp-event.js');

        await stopUdpEventsStorage();

        expect(influxDBModule.storeEventCountInfluxDB).not.toHaveBeenCalled();
    });

    test('stopUdpEventsStorage does not wait for a write under way that gets no answer', async () => {
        const { stopUdpEventsStorage } = await import('../udp-event.js');
        influxDBModule.storeEventCountInfluxDB.mockReturnValueOnce(new Promise(() => {}));

        setupUdpEventsStorage();
        jest.advanceTimersByTime(10000);
        await stopUdpEventsStorage();

        expect(influxDBModule.storeEventCountInfluxDB).toHaveBeenCalledTimes(2);
        expect(influxDBModule.storeRejectedEventCountInfluxDB).toHaveBeenCalledTimes(2);
    });

    test('an error when event counts are stored is logged, and the next write is made', async () => {
        influxDBModule.storeEventCountInfluxDB.mockRejectedValueOnce(new Error('unexpected'));
        let written = Promise.withResolvers();
        setupUdpEventsStorage(() => written.resolve());

        jest.advanceTimersByTime(10000);
        await written.promise;
        expect(globals.logger.error.mock.calls).toEqual([
            ['EVENT COUNTS: Error storing event counts in InfluxDB: unexpected'],
        ]);

        written = Promise.withResolvers();
        jest.advanceTimersByTime(10000);
        await written.promise;
        expect(influxDBModule.storeEventCountInfluxDB).toHaveBeenCalledTimes(2);
        expect(globals.logger.error).toHaveBeenCalledTimes(1);
    });

    describe('when events are counted', () => {
        const { udpEvents, rejectedEvents } = globalsWithCounters;

        afterEach(() => {
            Object.assign(globals, { udpEvents, rejectedEvents });
        });

        test.each([
            ['event counts and rejected event counts', { udpEvents, rejectedEvents }],
            ['event counts', { udpEvents, rejectedEvents: null }],
            ['rejected event counts', { udpEvents: null, rejectedEvents }],
        ])('setupUdpEventsStorage stores %s', async (stored, counters) => {
            Object.assign(globals, counters);
            const written = new Promise((resolve) => setupUdpEventsStorage(resolve));
            jest.advanceTimersByTime(10000);
            await written;

            expect(globals.logger.info).toHaveBeenCalledWith(
                `EVENT COUNTS: Storing ${stored} in InfluxDB`
            );
            expect(influxDBModule.storeEventCountInfluxDB).toHaveBeenCalledTimes(
                counters.udpEvents ? 1 : 0
            );
            expect(influxDBModule.storeRejectedEventCountInfluxDB).toHaveBeenCalledTimes(
                counters.rejectedEvents ? 1 : 0
            );
        });

        test('setupUdpEventsStorage sets up no timer when nothing is counted', () => {
            Object.assign(globals, { udpEvents: null, rejectedEvents: null });

            expect(setupUdpEventsStorage()).toBeUndefined();

            jest.advanceTimersByTime(10000);
            expect(influxDBModule.storeEventCountInfluxDB).not.toHaveBeenCalled();
            expect(influxDBModule.storeRejectedEventCountInfluxDB).not.toHaveBeenCalled();
            expect(globals.logger.info).toHaveBeenCalledWith(
                expect.stringContaining('EVENT COUNTS: Feature is disabled in config file')
            );
        });
    });
});
