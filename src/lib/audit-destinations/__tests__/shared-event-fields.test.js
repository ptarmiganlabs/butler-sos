/**
 * Sends the same events through all four destinations, with their real writers, and reads back
 * what each one stored.
 */

import { afterAll, beforeAll, describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Comes with hyparquet-writer, which only writes files
import { parquetReadObjects } from 'hyparquet';
import { QvdDataFrame } from 'qvdjs';

const PREFIX = 'Butler-SOS.auditEvents.destination';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-shared-fields-'));
const SITE_TAGS = [
    { name: 'vizType', value: 'set by the site' },
    { name: 'vizTitle', value: 'also set by the site' },
];
const fileConfig = (name) => ({
    exportDirectory: path.join(folder, name),
    maxBatchSize: 1000,
    writeFrequency: 0,
});
const settings = {
    [`${PREFIX}.enable`]: true,
    [`${PREFIX}.parquet.metadata`]: fileConfig('parquet'),
    [`${PREFIX}.qvd.metadata`]: fileConfig('qvd'),
    [`${PREFIX}.json.objectdata`]: { enable: true, exportDirectory: path.join(folder, 'json') },
    [`${PREFIX}.influxdb.metadata.measurementName`]: 'audit_event',
};
const noop = () => {};

jest.unstable_mockModule('../../../globals.js', () => ({
    default: {
        config: { has: (key) => key in settings, get: (key) => settings[key] },
        logger: { error: noop, warn: noop, info: noop, verbose: noop, debug: noop },
        getErrorMessage: (err) => err.message,
    },
}));

const { stopAuditParquetDestination, writeAuditEventToParquet } =
    await import('../parquet/index.js');
const { stopAuditQvdDestination, writeAuditEventToQvd } = await import('../qvd/index.js');
const { writeAuditEventToJson } = await import('../json/index.js');
const { buildAuditInfluxPoint, buildAuditInfluxPointModel } =
    await import('../influxdb/shared/mapping.js');

/** The columns Parquet and QVD files had before the shared fields came, in their order. */
const EARLIER_COLUMNS = [
    'timestamp',
    'date',
    'eventId',
    'correlationId',
    'eventType',
    'user',
    'userDirectory',
    'userId',
    'appId',
    'appName',
    'sheetId',
    'sheetName',
    'objectId',
    'objectType',
    'selectionTxnId',
    'durationMs',
    'visible',
    'enteredAt',
    'leftAt',
    'dataStateId',
    'selectionDetails',
    'screenshotUrl',
    'screenshotSavedPaths',
    'objectData',
    'tags',
];
const NOTHING = {
    senseVersion: null,
    printMs: null,
    imagePath: null,
    bookmarkAction: null,
    bookmarkId: null,
    bookmarkName: null,
    vizType: null,
    vizTitle: null,
};
const NAMES = { appName: 'Sales', sheetName: 'Overview' };
const WHOLE_APP = `Sales ${'a'.repeat(80)}`;
const WHOLE_SHEET = `Overview ${'b'.repeat(80)}`;
// The JSON destination only writes events that have it
const objectData = { objectType: 'barchart' };

/** Each event, and what every destination is to store for it. */
const cases = {
    'an event from an Audit.qs that sends none of the fields': {
        type: 'screenshot.url.received',
        context: NAMES,
        event: {},
        stored: { ...NOTHING, ...NAMES },
    },
    'a screenshot event': {
        type: 'screenshot.url.received',
        context: { ...NAMES, senseVersion: '15.13.14' },
        event: { printMs: 4200, imagePath: 'printing' },
        stored: {
            ...NOTHING,
            ...NAMES,
            senseVersion: '15.13.14',
            printMs: 4200,
            imagePath: 'printing',
        },
    },
    'a print that took no time': {
        type: 'screenshot.image.received',
        context: NAMES,
        event: { printMs: 0, imagePath: 'none' },
        stored: { ...NOTHING, ...NAMES, printMs: 0, imagePath: 'none' },
    },
    'a bookmark event': {
        type: 'event.bookmark',
        context: NAMES,
        event: { action: 'removed', id: 'bm-1', name: '📊 Q1, "north"' },
        stored: {
            ...NOTHING,
            ...NAMES,
            bookmarkAction: 'removed',
            bookmarkId: 'bm-1',
            bookmarkName: '📊 Q1, "north"',
        },
    },
    'an unsupported chart': {
        type: 'event.unsupported.visualization',
        context: NAMES,
        event: { vizType: 'sn-custom', title: 'My…', titleFull: 'My chart' },
        stored: { ...NOTHING, ...NAMES, vizType: 'sn-custom', vizTitle: 'My chart' },
    },
    'an event of another type with the same general names': {
        type: 'event.custom',
        context: NAMES,
        event: { action: 'a', id: 'i', name: 'n', vizType: 'v', title: 't' },
        stored: { ...NOTHING, ...NAMES },
    },
    'shortened names': {
        type: 'navigation.sheet.loaded',
        context: {
            appName: 'Sales a…',
            appNameFull: WHOLE_APP,
            sheetName: 'Overview b…',
            sheetNameFull: WHOLE_SHEET,
        },
        event: {},
        stored: { ...NOTHING, appName: WHOLE_APP, sheetName: WHOLE_SHEET },
    },
    'values of the wrong type': {
        type: 'event.bookmark',
        context: { ...NAMES, appNameFull: 1, sheetNameFull: {}, senseVersion: 15 },
        event: { printMs: '4200', imagePath: null, action: 1, id: {}, name: [] },
        stored: { ...NOTHING, ...NAMES },
    },
};
const envelopeOf = (name) => {
    const { type, context, event } = cases[name];
    return { eventId: name, type, payload: { context, event: { ...event, objectData } } };
};

/** What each file destination stored, by event. */
const stored = { parquet: {}, qvd: {}, json: {} };
let parquetColumns;
let qvdColumns;

beforeAll(async () => {
    for (const name of Object.keys(cases)) {
        const envelope = envelopeOf(name);
        await writeAuditEventToParquet(envelope);
        await writeAuditEventToQvd(envelope);
        await writeAuditEventToJson(envelope);
    }
    await stopAuditParquetDestination();
    await stopAuditQvdDestination();

    const [parquetFile] = fs.readdirSync(path.join(folder, 'parquet'));
    const file = new Uint8Array(fs.readFileSync(path.join(folder, 'parquet', parquetFile))).buffer;
    for (const row of await parquetReadObjects({ file })) {
        parquetColumns = Object.keys(row);
        // A Parquet INT64 is read as a BigInt
        const printMs = typeof row.printMs === 'bigint' ? Number(row.printMs) : row.printMs;
        stored.parquet[row.eventId] = { ...row, printMs };
    }

    const [qvdFile] = fs.readdirSync(path.join(folder, 'qvd'));
    const allowedDir = path.join(folder, 'qvd');
    const table = await QvdDataFrame.fromQvd(path.join(allowedDir, qvdFile), { allowedDir });
    qvdColumns = table.columns;
    for (const values of table.data) {
        const row = Object.fromEntries(qvdColumns.map((column, i) => [column, values[i]]));
        stored.qvd[row.eventId] = row;
    }

    for (const jsonFile of fs.readdirSync(path.join(folder, 'json'))) {
        const row = JSON.parse(fs.readFileSync(path.join(folder, 'json', jsonFile), 'utf8'));
        stored.json[row.eventId] = row;
    }
});

afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('the fields that all audit destinations share', () => {
    describe.each(['parquet', 'qvd', 'json'])('%s', (destination) => {
        test.each(Object.keys(cases))('stores %s', (name) => {
            expect(stored[destination][name]).toMatchObject(cases[name].stored);
        });
    });

    test('come after the columns that Parquet and QVD files had before', () => {
        const columns = [...EARLIER_COLUMNS, ...Object.keys(NOTHING)];
        expect(parquetColumns).toEqual(columns);
        expect(qvdColumns).toEqual(columns);
    });

    describe('InfluxDB', () => {
        const TAGS = ['appName', 'senseVersion', 'imagePath', 'bookmarkAction', 'vizType'];

        test.each(Object.keys(cases))('stores %s, and nothing for a null', (name) => {
            const { tags, fields } = buildAuditInfluxPointModel(envelopeOf(name));

            for (const [key, value] of Object.entries(cases[name].stored)) {
                const [holder, other] = TAGS.includes(key) ? [tags, fields] : [fields, tags];
                expect(holder[key]).toBe(value ?? undefined);
                expect(other).not.toHaveProperty(key);
            }
        });

        test('keeps a static tag of the site that has the same name as a new tag or field', () => {
            const key = `${PREFIX}.influxdb.metadata.staticTags`;
            settings[key] = SITE_TAGS;
            try {
                const { tags, fields } = buildAuditInfluxPointModel(
                    envelopeOf('an unsupported chart')
                );
                expect(tags).toMatchObject({
                    vizType: 'set by the site',
                    vizTitle: 'also set by the site',
                });
                // InfluxDB 3 refuses a point that has a tag and a field with the same name
                expect(fields).not.toHaveProperty('vizTitle');
            } finally {
                delete settings[key];
            }
        });

        test('writes the values with every version of the client', () => {
            const model = buildAuditInfluxPointModel(envelopeOf('a screenshot event'));

            expect(buildAuditInfluxPoint(model, 1)).toMatchObject({
                tags: { senseVersion: '15.13.14', imagePath: 'printing' },
                fields: { printMs: 4200 },
            });
            for (const line of [
                buildAuditInfluxPoint(model, 2).toLineProtocol(),
                buildAuditInfluxPoint(model, 3).toLineProtocol(),
            ]) {
                expect(line).toContain(',imagePath=printing,');
                expect(line).toContain(',senseVersion=15.13.14');
                expect(line).toMatch(/printMs=4200[, ]/);
            }
        });
    });
});
