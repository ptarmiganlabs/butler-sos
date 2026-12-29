import { jest, describe, test, expect, beforeEach } from '@jest/globals';
import { InfluxDB as InfluxDB1 } from 'influx';

/**
 * Log events and user events with backslashes in their texts, in InfluxDB 1, 2 and 3.
 *
 * InfluxDB reads a backslash at the end of a tag as an escape of the character that ends the tag, and
 * then refuses the event or stores it with the wrong tags. InfluxDB 3 also refuses a tag with a
 * backslash right before a space or a comma.
 *
 * The writers, the shared code and the clients are the real ones. Only the network is replaced. The
 * lines that would be sent are read here as InfluxDB reads them.
 */

const LOG_TAGS = 'Butler-SOS.logEvents.tags';
const USER_TAGS = 'Butler-SOS.userEvents.tags';

let settings = {};
let lines = [];

const mockGlobals = {
    logger: Object.fromEntries(
        ['info', 'verbose', 'debug', 'silly', 'warn', 'error'].map((level) => [level, jest.fn()])
    ),
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    errorTracker: { incrementError: jest.fn() },
    getErrorMessage: (err) => err.message,
    influx: null,
};
jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { storeLogEventV1 } = await import('../v1/log-events.js');
const { storeUserEventV1 } = await import('../v1/user-events.js');
const { storeLogEventV2 } = await import('../v2/log-events.js');
const { storeUserEventV2 } = await import('../v2/user-events.js');
const { postLogEventToInfluxdbV3 } = await import('../v3/log-events.js');
const { postUserEventToInfluxdbV3 } = await import('../v3/user-events.js');
const { initInfluxDBClient } = await import('../../globals/influxdb.js');

const keepLines = (text) => lines.push(...text.split('\n'));

const client1 = new InfluxDB1({ host: '127.0.0.1', database: 'database' });
client1._pool.discard = async ({ body }) => keepLines(body);

const CLIENTS = {
    1: client1,
    2: {
        getWriteApi: () => ({
            writePoints: (points) => points.forEach((point) => keepLines(point.toLineProtocol())),
            close: async () => {},
        }),
    },
    3: { write: async (text) => keepLines(text) },
};

/**
 * Splits the start of a line into measurement and tags, as InfluxDB 1 and 2 do: a space, comma or
 * equals sign with a backslash before it does not end anything.
 *
 * @param {string} line - The line
 * @returns {{tags: object, rest: string}} The tags by name, and what comes after them
 */
function readTags(line) {
    const [series, ...rest] = line.split(/(?<!\\) /);
    if (rest.length === 0) throw new Error(`missing fields: ${line}`);
    const [, ...tags] = series.split(/(?<!\\),/);
    const pairs = tags.map((tag) => {
        const pair = tag.split(/(?<!\\)=/).map((text) => text.replace(/\\([ ,=])/g, '$1'));
        if (pair.length !== 2 || pair.includes('')) throw new Error(`invalid tag: ${tag}`);
        return pair;
    });
    return { tags: Object.fromEntries(pairs), rest: rest.join(' ') };
}

/**
 * Splits the start of a line into measurement and tags, as InfluxDB 3 does: it also reads two
 * backslashes as one, and refuses a name or value that then ends in a backslash.
 *
 * @param {string} line - The line
 * @returns {{tags: object, rest: string}} The tags by name, and what comes after them
 */
function readTagsV3(line) {
    let at = 0;
    const readUntil = (ends) => {
        let text = '';
        while (at < line.length && !ends.includes(line[at])) {
            if (line[at] === '\\' && /^[\\ ,=]/.test(line.slice(at + 1))) at++;
            text += line[at++];
        }
        if (text === '' || text.endsWith('\\')) {
            throw new Error(`may not be empty or end with a backslash: ${line}`);
        }
        return text;
    };
    readUntil([',', ' ']);
    const tags = {};
    while (line[at] === ',') {
        at++;
        const name = readUntil(['=']);
        at++;
        tags[name] = readUntil([',', ' ']);
    }
    return { tags, rest: line.slice(at + 1) };
}

/**
 * The text fields after the tags in a line.
 *
 * @param {string} rest - The rest of the line
 * @returns {object} The texts, by field name
 */
function readTextFields(rest) {
    return Object.fromEntries(
        [...rest.matchAll(/(\w+)="((?:[^"\\]|\\.)*)"/g)].map(([, name, text]) => [
            name,
            text.replace(/\\(["\\])/g, '$1'),
        ])
    );
}

const LOG_EVENT = {
    level: 'WARN',
    host: 'srv1',
    subsystem: 'Some.Subsystem',
    log_row: 14,
    message: 'Text',
    user_full: 'LAB\\goran',
    user_directory: 'LAB',
    user_id: 'goran',
};

/** An event of each kind, and the tags that hold its texts, by the name of the text. */
const EVENTS = {
    'qseow-engine': {
        event: {
            ...LOG_EVENT,
            source: 'qseow-engine',
            result_code: '500',
            windows_user: 'LAB\\svc',
            task_id: 'task-1',
            task_name: 'Reload',
            app_id: 'app-1',
            app_name: 'Sales',
            engine_exe_version: '12.1',
        },
        texts: `level host subsystem user_full user_directory user_id result_code windows_user task_id
            task_name app_id app_name engine_exe_version`,
    },
    'qseow-proxy': {
        event: { ...LOG_EVENT, source: 'qseow-proxy', result_code: '500' },
        texts: 'level host subsystem user_full user_directory user_id result_code',
    },
    'qseow-repository': {
        event: { ...LOG_EVENT, source: 'qseow-repository', result_code: '500' },
        texts: 'level host subsystem user_full user_directory user_id result_code',
    },
    'qseow-scheduler': {
        event: { ...LOG_EVENT, source: 'qseow-scheduler', task_id: 'task-1', task_name: 'Reload' },
        texts: 'level host subsystem user_full user_directory user_id task_id task_name',
    },
    'qseow-qix-perf': {
        event: {
            ...LOG_EVENT,
            source: 'qseow-qix-perf',
            method: 'Doc::GetLayout',
            object_type: 'barchart',
            proxy_session_id: 'session-1',
            session_id: 'session-2',
            event_activity_source: 'user',
            app_id: 'app-1',
            app_name: 'Sales',
            object_id: 'object-1',
            process_time: 1.5,
        },
        texts: `level host subsystem user_full user_directory user_id method object_type
            event_activity_source app_id app_name object_id`,
    },
    'user event': {
        event: {
            host: 'srv1',
            command: 'Start session',
            user_directory: 'LAB',
            user_id: 'goran',
            origin: 'AppAccess',
            appId: 'app-1',
            appName: 'Sales',
            ua: { browser: { name: 'Chrome', major: '120' }, os: { name: 'Windows' } },
        },
        texts: 'host command user_directory user_id origin appId appName',
        tagNames: { command: 'event_action', user_directory: 'userDirectory', user_id: 'userId' },
    },
};

/**
 * Texts, with what InfluxDB 1 and 2 store as a tag, what InfluxDB 3 stores, and the full name that
 * InfluxDB 3 stores for the user "goran" in a directory with that text. It reads two backslashes in a
 * row as one.
 */
const TEXTS = [
    ['srv\\', 'srv', 'srv', 'srv\\goran'],
    ['srv\\\\', 'srv', 'srv', 'srv\\\\goran'],
    ['srv \\', 'srv ', 'srv ', 'srv \\goran'],
    ['srv,\\', 'srv,', 'srv,', 'srv,\\goran'],
    ['\\', undefined, undefined, '\\goran'],
    ['a\\ b', 'a\\ b', 'a b', 'a b\\goran'],
    ['a\\,b', 'a\\,b', 'a,b', 'a,b\\goran'],
    ['LAB\\goran', 'LAB\\goran', 'LAB\\goran', 'LAB\\goran\\goran'],
    ['srv', 'srv', 'srv', 'srv\\goran'],
];

/**
 * Leaves out the tags without a value.
 *
 * @param {object} tags - The tags by name
 * @returns {object} Those that have a value
 */
const withValue = (tags) =>
    Object.fromEntries(Object.entries(tags).filter(([, value]) => value !== undefined));

describe.each([
    [1, storeLogEventV1, storeUserEventV1],
    [2, storeLogEventV2, storeUserEventV2],
    [3, postLogEventToInfluxdbV3, postUserEventToInfluxdbV3],
])('InfluxDB %i', (version, storeLogEvent, storeUserEvent) => {
    beforeEach(() => {
        jest.clearAllMocks();
        lines = [];
        mockGlobals.influx = CLIENTS[version];
        settings = {
            'Butler-SOS.influxdbConfig.enable': true,
            'Butler-SOS.influxdbConfig.version': version,
            'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
            'Butler-SOS.influxdbConfig.v2Config.org': 'org',
            'Butler-SOS.influxdbConfig.v2Config.bucket': 'bucket',
            'Butler-SOS.influxdbConfig.v3Config.database': 'database',
        };
    });

    /**
     * Stores an event, and reads what InfluxDB would store.
     *
     * @param {string} kind - The kind of event
     * @param {object} event - The event
     * @returns {Promise<{tags: object, fields: object}>} The tags and the text fields, by name
     */
    async function stored(kind, event) {
        lines = [];
        await (kind === 'user event' ? storeUserEvent : storeLogEvent)(event);
        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
        expect(lines).toHaveLength(1);
        const { tags, rest } = version === 3 ? readTagsV3(lines[0]) : readTags(lines[0]);
        return { tags, fields: readTextFields(rest) };
    }

    describe.each(Object.keys(EVENTS))('%s', (kind) => {
        const { event, texts, tagNames = {} } = EVENTS[kind];
        const names = texts.split(/\s+/);
        // InfluxDB 3 gets the other tags without any backslashes
        const keptInV3 =
            kind === 'qseow-qix-perf'
                ? ['user_full']
                : ['host', 'level', 'subsystem', 'user_full', 'userFull'].filter(
                      (name) => kind !== 'user event' || name === 'userFull'
                  );

        test('has all of its tags', async () => {
            // Every text and number of a log event is a tag, but for these two
            const { message: _message, process_time: _time, ...tagged } = event;
            const expected =
                kind === 'user event'
                    ? [
                          ...names.map((name) => tagNames[name] ?? name),
                          ...['userFull', 'uaBrowserName', 'uaBrowserMajorVersion', 'uaOsName'],
                      ]
                    : Object.keys(tagged);

            const { tags } = await stored(kind, event);

            expect(Object.keys(tags).toSorted()).toStrictEqual(expected.toSorted());
        });

        test.each(TEXTS)(
            'with the text %j in one of its tags',
            async (text, tag, tagV3, fullV3) => {
                const { tags: before } = await stored(kind, event);
                const value = version === 3 ? tagV3 : tag;

                for (const name of names) {
                    const tagName = tagNames[name] ?? name;
                    const changed = { ...event, [name]: text };
                    const expected = { ...before, [tagName]: value };
                    if (version === 3 && !keptInV3.includes(tagName)) {
                        expected[tagName] = text.replaceAll('\\', '') || undefined;
                    }
                    if (kind === 'user event' && name === 'user_directory') {
                        expected.userFull = version === 3 ? fullV3 : `${text}\\goran`;
                    }
                    if (kind === 'user event' && name === 'user_id') {
                        // Only the directory is left when the user ID is nothing but backslashes
                        expected.userFull = value === undefined ? 'LAB' : `LAB\\${value}`;
                    }

                    const { tags, fields } = await stored(kind, changed);

                    expect(tags).toStrictEqual(withValue(expected));
                    if (kind === 'user event') {
                        // Fields keep the text as it came
                        const suffix = version === 3 ? '_field' : '';
                        expect(fields).toMatchObject({
                            [`userFull${suffix}`]: `${changed.user_directory}\\${changed.user_id}`,
                            [`userId${suffix}`]: changed.user_id,
                            [`appName${version === 1 ? '' : '_field'}`]: changed.appName,
                        });
                    } else {
                        expect(JSON.parse(fields.raw_event)).toStrictEqual(changed);
                    }
                }
            }
        );

        test('with a backslash at the end of all its tags', async () => {
            const { tags: before } = await stored(kind, event);
            const changed = {
                ...event,
                ...Object.fromEntries(names.map((name) => [name, `${event[name]}\\`])),
            };
            const expected = { ...before };
            if (kind === 'user event')
                expected.userFull = version === 3 ? 'LAB\\goran' : 'LAB\\\\goran';

            expect((await stored(kind, changed)).tags).toStrictEqual(expected);
        });

        test('with backslashes in the tags from the configuration file', async () => {
            const { tags: before } = await stored(kind, event);
            settings[kind === 'user event' ? USER_TAGS : LOG_TAGS] = [
                { name: 'env', value: 'PROD\\' },
                { name: 'site\\', value: 'LAB\\north' },
                { name: 'path', value: 'C:\\\\' },
                { name: 'nothing', value: '\\' },
                { name: '\\', value: 'x' },
            ];

            expect((await stored(kind, event)).tags).toStrictEqual({
                ...before,
                env: 'PROD',
                site: version === 3 ? 'LABnorth' : 'LAB\\north',
                path: 'C:',
            });
        });

        test('with tags from the configuration file that are not texts', async () => {
            const { tags: before } = await stored(kind, event);
            settings[kind === 'user event' ? USER_TAGS : LOG_TAGS] = [
                { name: 'floor', value: 0 },
                { name: 'test', value: false },
                { name: 'empty', value: '' },
                { name: 'nothing', value: null },
                { name: '', value: 'x' },
            ];

            expect((await stored(kind, event)).tags).toStrictEqual({
                ...before,
                floor: '0',
                test: 'false',
            });
        });
    });

    describe.each(Object.keys(EVENTS).filter((kind) => kind !== 'user event'))('%s', (kind) => {
        const { event } = EVENTS[kind];

        test('with backslashes in its categories', async () => {
            const { tags: before } = await stored(kind, event);
            const category = [
                { name: 'cause\\', value: 'disk' },
                { name: 'disk', value: 'C:\\' },
                { name: 'share', value: 'srv\\data' },
                { name: 'nothing', value: '\\\\' },
                { name: '\\', value: 'x' },
            ];

            expect((await stored(kind, { ...event, category })).tags).toStrictEqual({
                ...before,
                cause: 'disk',
                disk: 'C:',
                share: version === 3 ? 'srvdata' : 'srv\\data',
            });
        });

        test('with a user directory but no user ID', async () => {
            const { tags: before } = await stored(kind, event);
            const { user_id: _id, ...rest } = before;

            const { tags } = await stored(kind, { ...event, user_full: 'LAB\\', user_id: '' });

            expect(tags).toStrictEqual({ ...rest, user_full: 'LAB' });
        });
    });
});

describe('InfluxDB 1, with the client that Butler SOS sets up', () => {
    const CATEGORISE = 'Butler-SOS.logEvents.categorise';
    const event = EVENTS['qseow-engine'].event;

    beforeEach(async () => {
        jest.clearAllMocks();
        lines = [];
        settings = {
            'Butler-SOS.influxdbConfig.enable': true,
            'Butler-SOS.influxdbConfig.version': 1,
            'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
            'Butler-SOS.influxdbConfig.host': '127.0.0.1',
            'Butler-SOS.influxdbConfig.v1Config.dbName': 'database',
            [LOG_TAGS]: [
                { name: 'site\\', value: 'LAB' },
                { name: 'env', value: 'PROD' },
            ],
            [`${CATEGORISE}.enable`]: true,
            [`${CATEGORISE}.rules`]: [
                {
                    category: [
                        { name: 'cause\\\\', value: 'disk' },
                        { name: 'team\\a', value: 'ops' },
                    ],
                },
            ],
            [`${CATEGORISE}.ruleDefault.enable`]: true,
            [`${CATEGORISE}.ruleDefault.category`]: [{ name: 'default\\', value: 'other' }],
        };

        await setUpClient();
    });

    /** Sets up the client with the tag names in the settings, the only ones it then accepts. */
    async function setUpClient() {
        const databases = jest
            .spyOn(InfluxDB1.prototype, 'getDatabaseNames')
            .mockResolvedValue(['database']);
        await initInfluxDBClient(mockGlobals);
        databases.mockRestore();
        mockGlobals.influx._pool.discard = async ({ body }) => keepLines(body);
    }

    test.each([
        ['a tag in the configuration file', undefined, {}],
        ['a rule', `${CATEGORISE}.rules`, { cause: 'disk', 'team\\a': 'ops' }],
        ['the default rule', `${CATEGORISE}.ruleDefault.category`, { default: 'other' }],
    ])('stores an event with a name from %s that ends in a backslash', async (_, path, tags) => {
        const found = settings[path] ?? [];
        const category = found.flatMap((entry) => entry.category ?? entry);

        await storeLogEventV1({ ...event, category });

        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
        expect(lines).toHaveLength(1);
        const stored = readTags(lines[0]).tags;
        expect(stored).toMatchObject({ host: 'srv1', site: 'LAB', env: 'PROD', ...tags });
        expect(Object.keys(stored).filter((name) => name.endsWith('\\'))).toStrictEqual([]);
    });

    // The configuration file can have such names when Butler SOS is told not to check it
    describe.each([[2024], [undefined]])('with the name %p, which is not a text', (name) => {
        const entry = { name, value: 'x' };

        test.each([
            ['a tag', LOG_TAGS, [entry], undefined],
            ['a category of a rule', `${CATEGORISE}.rules`, [{ category: [entry] }], [entry]],
            ['a default category', `${CATEGORISE}.ruleDefault.category`, [entry], [entry]],
        ])('for %s, stores the event', async (_, path, value, category) => {
            settings[LOG_TAGS] = [];
            settings[path] = value;
            await setUpClient();

            await storeLogEventV1({ ...event, category });

            expect(mockGlobals.logger.error).not.toHaveBeenCalled();
            expect(lines).toHaveLength(1);
            expect(readTags(lines[0]).tags).toMatchObject({ host: 'srv1', [name]: 'x' });
        });
    });

    test('still refuses a name that is not in the configuration file', async () => {
        const category = [{ name: 'unknown', value: 'x' }];

        await expect(storeLogEventV1({ ...event, category })).rejects.toThrow(/unknown/);
        expect(lines).toHaveLength(0);
    });
});
