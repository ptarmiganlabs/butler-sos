import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';

/**
 * How counts are kept until InfluxDB has stored them, for what the tests from the counters to the client,
 * in counts-kept-until-stored.test.js, don't get to.
 */

const settings = { measurement: 'm', tags: null, 'Butler-SOS.influxdbConfig.maxBatchSize': 1000 };

const mockGlobals = {
    logger: {
        ...Object.fromEntries(
            ['info', 'verbose', 'debug', 'silly', 'warn', 'error'].map((name) => [name, jest.fn()])
        ),
        isLevelEnabled: jest.fn(() => false),
    },
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    errorTracker: { incrementError: jest.fn(async () => {}) },
    getErrorMessage: (err) => err.message,
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { beginLastWrite, lostAtLastWrite, storeCounts } =
    await import('../shared/keep-until-stored.js');

/** The names of the points in each request, and how the client answers them. */
let requests = [];
let answer;

/** What has been counted: an object for each point. */
let counted = [];
const take = jest.fn(async () => counted.splice(0));
const letGo = jest.fn();
let owner;

const kind = {
    logPrefix: 'TEST',
    version: 'v1',
    context: 'Test counts',
    module: 'TEST_COUNTS',
    measurementSetting: 'measurement',
    tagsSetting: 'tags',
    makePoint: (values) => {
        if (values.isBad) throw new Error('no such number');
        return { measurement: 'm', tags: { name: values.name }, fields: { n: values.counter } };
    },
    letGo,
};
const store = (from = owner) => storeCounts(from, take, kind);

/**
 * Counts for some points.
 *
 * @param {number} points - How many points
 * @param {string} [name] - The start of their names
 * @returns {object[]} The values for each
 */
const count = (points, name = 'p') =>
    Array.from({ length: points }, (_, i) => ({ name: `${name}${i}`, counter: 1 }));

/**
 * The answer of InfluxDB 1 to a write that it doesn't store, or not in full.
 *
 * @param {number} status - The HTTP status
 * @param {string} message - What InfluxDB says
 * @returns {Error} The error that its client gives
 */
const refusal = (status, message = 'not allowed') =>
    Object.assign(new Error(`A ${status} error occurred: ${JSON.stringify({ error: message })}`), {
        res: { statusCode: status },
    });

const logged = (level) => mockGlobals.logger[level].mock.calls.map(([line]) => line);
const sent = () => requests.flat().length;

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    requests = [];
    counted = [];
    answer = async () => {};
    owner = {};
    mockGlobals.influx = {
        writePoints: (points) => {
            const names = points.map(({ tags }) => tags.name);
            requests.push(names);
            return answer(names);
        },
    };
});

afterEach(() => jest.useRealTimers());

describe('counts kept until they are stored', () => {
    test('a point that cannot be made is let go, and the others are stored', async () => {
        const bad = { name: 'bad', counter: 5, isBad: true };
        counted = [...count(1, 'a'), bad, ...count(1, 'b')];
        await store();

        expect(requests).toEqual([['a0', 'b0']]);
        expect(logged('warn')).toEqual([
            'TEST: 1 point(s) for 5 event(s) cannot be made, and are not stored in InfluxDB: no such number',
        ]);
        expect(letGo.mock.calls).toEqual([[bad]]);
        expect(logged('error')).toEqual([]);
    });

    test('what is stored is logged at level debug, and not made into text otherwise', async () => {
        const toJSON = jest.fn(() => 'the counts');
        counted = [{ name: 'a', counter: 1, toJSON }];
        await store();
        expect(toJSON).not.toHaveBeenCalled();

        mockGlobals.logger.isLevelEnabled.mockReturnValueOnce(true);
        counted = [{ name: 'a', counter: 1, toJSON }];
        await store();
        expect(logged('debug')).toContainEqual(expect.stringMatching(/^TEST: To store: .*counts/s));
    });

    test('a request that never gets an answer does not hold up the counts for ever', async () => {
        answer = () => new Promise(() => {});
        counted = count(1, 'a');
        const first = store();
        await jest.advanceTimersByTimeAsync(600_000);
        await first;
        expect(logged('error')).toContainEqual(
            expect.stringMatching(/^TEST: Error saving data: .*no complete answer/)
        );

        answer = async () => {};
        counted = count(1, 'b');
        await store();
        expect(requests.slice(-2)).toEqual([['a0'], ['b0']]);
        expect(logged('info')).toHaveLength(1);
    });

    test.each([
        ['a point it can never take', 'partial write: field type conflict: input field dropped=1'],
        [
            'points past a limit',
            'partial write: max-values-per-tag limit exceeded (100000/100000): dropped=1',
        ],
    ])('InfluxDB 1 leaves out %s: said once, and nothing is sent again', async (_, message) => {
        answer = () => Promise.reject(refusal(400, message));
        counted = count(3);
        await store();
        answer = async () => {};
        await store();

        expect(requests).toEqual([['p0', 'p1', 'p2']]);
        expect(logged('warn')).toEqual([expect.stringMatching(/^TEST: .*dropped/s)]);
        expect(logged('error')).toEqual([]);
        expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
    });

    test('only the points that InfluxDB refuses are given up, also when it refuses many before it takes one', async () => {
        const stored = [];
        // All of the first ten, and one of the others
        const bad = count(11).map(({ name }) => name);
        answer = async (names) => {
            if (names.some((name) => bad.includes(name))) throw refusal(400, 'bad data');
            stored.push(...names);
        };
        counted = count(20);
        await store();
        // The others have not been tried one by one yet
        expect(letGo).toHaveBeenCalledTimes(10);
        await store();

        expect(stored.toSorted()).toEqual(
            count(20)
                .slice(11)
                .map(({ name }) => name)
                .toSorted()
        );
        expect(letGo).toHaveBeenCalledTimes(11);
        expect(logged('warn')).toContainEqual(
            expect.stringMatching(/^TEST: InfluxDB refused 10 point\(s\) for 10 event\(s\)/)
        );
    });

    test('counts of different kinds do not wait for each other', async () => {
        const { promise, resolve } = Promise.withResolvers();
        answer = ([name]) => (name === 'slow0' ? promise : Promise.resolve());
        counted = count(1, 'slow');
        const slow = store();
        await jest.advanceTimersByTimeAsync(0);
        counted = count(1, 'other');
        await store({});

        expect(requests).toEqual([['slow0'], ['other0']]);
        resolve();
        await slow;
    });

    describe('that InfluxDB refuses with HTTP 403', () => {
        const refuse = (isRefused) => (names) =>
            names.some(isRefused) ? Promise.reject(refusal(403)) : Promise.resolve();

        test.each([1, 9, 13, 60])(
            'are given up as soon as others are stored, when there are %i',
            async (number) => {
                answer = refuse((name) => name.startsWith('bad'));
                counted = count(number, 'bad');
                await store();
                expect(letGo).not.toHaveBeenCalled();

                counted = count(3, 'good');
                await store();
                expect(requests.filter((names) => names[0].startsWith('good'))).not.toEqual([]);
                expect(letGo).toHaveBeenCalledTimes(number);
                expect(logged('warn').at(-1)).toMatch(
                    `TEST: InfluxDB refused ${number} point(s) for ${number} event(s), and would refuse them every time`
                );

                requests = [];
                counted = count(1, 'later');
                await store();
                expect(requests).toEqual([['later0']]);
            }
        );

        test('are all kept while it refuses everything, but no more and more of them', async () => {
            answer = refuse(() => true);
            for (let i = 0; i < 20; i++) {
                counted.push(...count(30, `t${i}-`));
                await store();
            }
            // 4 times 30 is more than the 100 that can wait together. The rest is still counted.
            expect(take).toHaveBeenCalledTimes(4);
            expect(counted).toHaveLength(16 * 30);
            expect(letGo).not.toHaveBeenCalled();
            // It is soon clear that it is no use
            expect(requests.length).toBeLessThan(20 * 30);

            answer = async () => {};
            requests = [];
            await store();
            expect(sent()).toBe(20 * 30);
            expect(logged('info')).toHaveLength(1);
        });
    });

    describe('at a stop', () => {
        test('nothing is lost when there is nothing to store', async () => {
            beginLastWrite(owner);
            await store();
            expect(requests).toEqual([]);
            expect(lostAtLastWrite(owner)).toBe('');
        });

        test('there may be no counters at all', () => {
            expect(() => beginLastWrite(null)).not.toThrow();
            expect(lostAtLastWrite(null)).toBe('');
        });

        test('it is known that counts are lost when they cannot be read', async () => {
            take.mockRejectedValueOnce(new Error('broken'));
            beginLastWrite(owner);
            await store();
            expect(lostAtLastWrite(owner)).toBe('the last counts');
            expect(logged('error')).toEqual(['TEST: Error saving data: broken']);
        });

        test('what a call before it is reading is stored too', async () => {
            const { promise, resolve } = Promise.withResolvers();
            take.mockReturnValueOnce(promise);
            const before = store();
            await jest.advanceTimersByTimeAsync(0);

            beginLastWrite(owner);
            counted = count(1, 'last');
            const last = store();
            resolve(count(1, 'before'));
            await Promise.all([before, last]);

            expect(requests).toEqual([['before0', 'last0']]);
            expect(lostAtLastWrite(owner)).toBe('');
        });

        test.each([1, 3])(
            'the others are stored in time when InfluxDB refuses %i of them',
            async (refused) => {
                jest.setSystemTime(500);
                // InfluxDB 3 confirms writes once a second, and refuses them at once
                answer = (names) =>
                    names.some((name) => name.startsWith('bad'))
                        ? Promise.reject(refusal(400))
                        : new Promise((resolve) => {
                              setTimeout(resolve, 1000 - (Date.now() % 1000));
                          });
                counted = [...count(400), ...count(refused, 'bad'), ...count(500, 'q')];
                beginLastWrite(owner);
                let isDone = false;
                const last = store().then(() => (isDone = true));

                // This step of the stop has 2 seconds
                await jest.advanceTimersByTimeAsync(1900);
                expect(isDone).toBe(true);
                await last;
                expect(letGo).toHaveBeenCalledTimes(refused);
                expect(lostAtLastWrite(owner)).toBe('');
                expect(mockGlobals.errorTracker.incrementError).toHaveBeenCalledTimes(1);
            }
        );

        test('no more than 50 requests are under way at once', async () => {
            settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 10;
            let underWay = 0;
            let most = 0;
            answer = async () => {
                underWay += 1;
                most = Math.max(most, underWay);
                await new Promise((resolve) => setTimeout(resolve, 10));
                underWay -= 1;
            };
            counted = count(700);
            beginLastWrite(owner);
            const last = store();
            await jest.advanceTimersByTimeAsync(100);
            await last;
            settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 1000;

            expect(sent()).toBe(700);
            expect(most).toBe(50);
        });

        test('only the points that InfluxDB refuses are given up, however many, when it is slow to confirm the others', async () => {
            const stored = [];
            // As InfluxDB 3: it refuses at once, but confirms once a second
            answer = async (names) => {
                if (names.some((name) => name.startsWith('bad'))) throw refusal(400, 'bad data');
                await new Promise((resolve) => setTimeout(resolve, 1000));
                stored.push(...names);
            };
            counted = [...count(25, 'bad'), ...count(400, 'good')];

            beginLastWrite(owner);
            const last = store();
            await jest.advanceTimersByTimeAsync(2000);
            await last;

            expect(stored.toSorted()).toEqual(
                count(400, 'good')
                    .map(({ name }) => name)
                    .toSorted()
            );
            expect(logged('warn')).toContainEqual(
                expect.stringMatching(/^TEST: InfluxDB refused 25 point\(s\) for 25 event\(s\)/)
            );
            expect(letGo).toHaveBeenCalledTimes(25);
            expect(lostAtLastWrite(owner)).toBe('');
        });

        test('it is soon known that InfluxDB cannot be reached, and the rest is not tried', async () => {
            settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 10;
            answer = () =>
                Promise.reject(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
            counted = count(700);
            beginLastWrite(owner);
            const last = store();
            await jest.advanceTimersByTimeAsync(1100);
            await last;
            settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 1000;

            // One retry for each of the first 50
            expect(requests).toHaveLength(100);
            expect(lostAtLastWrite(owner)).toBe('700 point(s) for 700 event(s)');
            expect(letGo).toHaveBeenCalledTimes(700);
            expect(mockGlobals.errorTracker.incrementError).toHaveBeenCalledTimes(1);
        });
    });
});
