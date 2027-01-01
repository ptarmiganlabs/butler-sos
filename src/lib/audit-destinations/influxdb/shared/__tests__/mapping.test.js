import fs from 'node:fs';

import { jest, describe, test, expect, beforeEach } from '@jest/globals';

const mockGlobals = {
    config: {
        get: jest.fn(),
        has: jest.fn(),
    },
};

jest.unstable_mockModule('../../../../../globals.js', () => ({
    default: mockGlobals,
}));

describe('audit-destinations/influxdb/shared/mapping', () => {
    beforeEach(() => {
        jest.clearAllMocks();

        mockGlobals.config.has.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags')
                return false;
            return false;
        });

        mockGlobals.config.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.measurementName')
                return 'audit_event';
            if (
                key ===
                'Butler-SOS.auditEvents.destination.influxdb.metadata.auditEventSchemaVersion'
            )
                return '1';
            throw new Error(`Unexpected config.get key: ${key}`);
        });
    });

    test('maps staticTags from config into tags (ignores invalid entries)', async () => {
        mockGlobals.config.has.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags')
                return true;
            return false;
        });

        mockGlobals.config.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.measurementName')
                return 'audit_event';
            if (
                key ===
                'Butler-SOS.auditEvents.destination.influxdb.metadata.auditEventSchemaVersion'
            )
                return '1';
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags')
                return [
                    { name: 'env', value: 'prod' },
                    { name: 'region', value: 'eu-north-1' },
                    { name: '', value: 'ignored' },
                    { name: 'missingValue' },
                    null,
                ];
            throw new Error(`Unexpected config.get key: ${key}`);
        });

        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'object.visibility.changed',
            eventId: 'evt-static-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: {
                    appId: 'app-1',
                },
                event: {
                    objectId: 'obj-1',
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});

        expect(model.tags.env).toBe('prod');
        expect(model.tags.region).toBe('eu-north-1');
        expect(model.tags.missingValue).toBeUndefined();
        expect(model.tags['']).toBeUndefined();
    });

    describe('the lists of field names', () => {
        // Has every value that Butler SOS stores as a field
        const envelope = {
            type: 'event.bookmark',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: { sheetId: 'sheet-1', sheetName: 'Sheet 1' },
                event: {
                    objectId: 'obj-1',
                    duration: 1234,
                    visible: true,
                    enteredAt: '2025-01-01T00:00:00.000Z',
                    leftAt: '2025-01-01T00:00:01.000Z',
                    enterSelectionTxnId: 'txn-1',
                    leaveSelectionTxnId: 'txn-2',
                    dataStateId: 17,
                    screenshotUrl: 'https://example.com/a.png',
                    printMs: 200,
                    id: 'bookmark-1',
                    name: 'Bookmark 1',
                    objectData: { objectType: 'barchart' },
                },
            },
        };
        const unsupportedVisualization = {
            type: 'event.unsupported.visualization',
            payload: { event: { title: 'Chart 1' } },
        };
        const extras = {
            selectionDetails: [{ field: 'Region' }],
            screenshot: { savedPaths: ['/a.png'] },
        };

        /**
         * Sets the static tags in the config.
         *
         * @param {string[]} names Names of the static tags.
         * @returns {void}
         */
        function useStaticTags(names) {
            const key = 'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags';
            const tags = names.map((name) => ({ name, value: 'mine' }));
            mockGlobals.config.has.mockImplementation((k) => k === key);
            mockGlobals.config.get.mockImplementation((k) => (k === key ? tags : '1'));
        }

        // A field is written only when the event has its value, so an envelope that lacks a new field
        // would not show that the field is missing from the lists. The code does.
        test('have every field that the code of the mapping names', async () => {
            const names = await import('../field-names.js');
            const code = fs.readFileSync(new URL('../mapping.js', import.meta.url), 'utf8');

            const named = [...code.matchAll(/\bfields\.(\w+) = /g)].map((match) => match[1]);
            expect(named.toSorted()).toEqual(names.AUDIT_FIELDS_BESIDE_STATIC_TAG.toSorted());

            // The others are written in one loop, the only place that does not name its field
            expect(code.match(/\bfields\[/g)).toHaveLength(1);
            const loop = /of Object\.entries\(\{ ([\w, ]+) \}\)\) \{\s+if \(.*\) fields\[/.exec(
                code
            );
            expect(loop[1].split(', ').toSorted()).toEqual(
                names.AUDIT_FIELDS_REPLACED_BY_STATIC_TAG.toSorted()
            );
        });

        test('have every field that is written, and no other', async () => {
            const mapping = await import('../mapping.js');
            const names = await import('../field-names.js');

            const written = [
                ...Object.keys(mapping.buildAuditInfluxPointModel(envelope, extras).fields),
                ...Object.keys(mapping.buildAuditInfluxPointModel(unsupportedVisualization).fields),
            ];

            expect(written.toSorted()).toEqual(
                [
                    ...names.AUDIT_FIELDS_BESIDE_STATIC_TAG,
                    ...names.AUDIT_FIELDS_REPLACED_BY_STATIC_TAG,
                ].toSorted()
            );
        });

        test('tell which fields are left out when a static tag has the name', async () => {
            const mapping = await import('../mapping.js');
            const names = await import('../field-names.js');
            useStaticTags([
                ...names.AUDIT_FIELDS_BESIDE_STATIC_TAG,
                ...names.AUDIT_FIELDS_REPLACED_BY_STATIC_TAG,
            ]);

            const { fields } = mapping.buildAuditInfluxPointModel(envelope, extras);

            expect(Object.keys(fields).toSorted()).toEqual(
                names.AUDIT_FIELDS_BESIDE_STATIC_TAG.toSorted()
            );
            expect(mapping.buildAuditInfluxPointModel(unsupportedVisualization).fields).toEqual({});
        });
    });

    test('maps visibility/duration fields and does not emit empty-string tags', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'object.visibility.changed',
            eventId: 'evt-visibility-1',
            correlationId: '',
            timestamp: '2025-02-03T04:05:06.789Z',
            payload: {
                context: {
                    user: '',
                    appId: 'app-1',
                    appName: '',
                    sheetId: 'sheet-1',
                    sheetName: '',
                },
                event: {
                    objectId: 'obj-1',
                    duration: 1234,
                    visible: true,
                    selectionTxnId: '',
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});

        expect(model.timestampMs).toBe(Date.parse('2025-02-03T04:05:06.789Z'));

        expect(model.tags).toMatchObject({
            eventType: 'object.visibility.changed',
            eventId: 'evt-visibility-1',
            appId: 'app-1',
            auditEventSchemaVersion: '1',
        });

        expect(model.tags.correlationId).toBeUndefined();
        expect(model.tags.user).toBeUndefined();
        expect(model.tags.userDirectory).toBeUndefined();
        expect(model.tags.userId).toBeUndefined();
        expect(model.tags.appName).toBeUndefined();
        expect(model.tags.selectionTxnId).toBeUndefined();

        expect(model.fields).toMatchObject({
            sheetId: 'sheet-1',
            objectId: 'obj-1',
            durationMs: 1234,
            visible: true,
        });

        expect(model.fields.sheetName).toBeUndefined();
    });

    test('maps screenshot saved paths from handler extras into fields', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'screenshot.url.received',
            eventId: 'evt-1',
            correlationId: 'corr-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: {
                    user: 'LAB\\test-user',
                    appId: 'app-1',
                    appName: 'Test App',
                    sheetId: 'sheet-1',
                    sheetName: 'Sheet 1',
                },
                event: {
                    objectId: 'obj-1',
                    selectionTxnId: 'txn-1',
                    screenshotUrl: 'https://example.com/screenshot.png',
                },
            },
        };

        const savedPaths = ['/tmp/audit/1.png', '/tmp/audit/1.meta.png'];
        const extras = {
            screenshot: {
                savedPaths,
            },
        };

        const model = buildAuditInfluxPointModel(envelope, extras);

        expect(model.measurementName).toBe('audit_event');
        expect(model.timestampMs).toBe(Date.parse('2025-01-01T00:00:00.000Z'));

        expect(model.tags).toMatchObject({
            eventType: 'screenshot.url.received',
            eventId: 'evt-1',
            correlationId: 'corr-1',
            selectionTxnId: 'txn-1',
            user: 'LAB\\test-user',
            userDirectory: 'LAB',
            userId: 'test-user',
            appId: 'app-1',
            appName: 'Test App',
            auditEventSchemaVersion: '1',
        });

        expect(model.fields).toMatchObject({
            sheetId: 'sheet-1',
            sheetName: 'Sheet 1',
            objectId: 'obj-1',
            screenshotUrl: 'https://example.com/screenshot.png',
            screenshotSavedPaths: JSON.stringify(savedPaths),
        });
    });

    test('does not include screenshotSavedPaths field when extras are missing', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'screenshot.url.received',
            eventId: 'evt-2',
            correlationId: 'corr-2',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: {
                    appId: 'app-1',
                    appName: 'Test App',
                },
                event: {
                    objectId: 'obj-2',
                    screenshotUrl: 'https://example.com/screenshot.png',
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});
        expect(model.fields.screenshotSavedPaths).toBeUndefined();
    });

    test('maps dataStateId and selectionDetails from extras into fields', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'selection.state.changed',
            eventId: 'evt-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: { appId: 'app-1' },
                event: { selectionTxnId: 'txn-1' },
            },
        };

        const selectionDetails = [{ qField: 'Dim1', qSelectedCount: 1, qSelected: 'A' }];
        const extras = {
            selectionDetails,
            dataStateId: 123456789,
        };

        const model = buildAuditInfluxPointModel(envelope, extras);

        expect(model.fields.dataStateId).toBe(123456789);
        expect(model.fields.selectionDetails).toBe(JSON.stringify(selectionDetails));
    });

    test('maps dataStateId from envelope payload if present', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'app.validation.settled',
            eventId: 'evt-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: { appId: 'app-1' },
                event: {
                    selectionTxnId: 'txn-1',
                    dataStateId: 987654321,
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});

        expect(model.fields.dataStateId).toBe(987654321);
    });

    test('maps objectData as field and objectType as tag when present', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const objectData = {
            schemaVersion: 1,
            objectType: 'barchart',
            extractedAt: '2025-01-01T00:00:00.000Z',
            dimensions: [{ fieldName: 'Dim1', label: 'Dimension 1', values: ['A', 'B'] }],
            measures: [{ label: 'Sales', values: ['100', '200'] }],
        };

        const envelope = {
            type: 'screenshot.url.received',
            eventId: 'evt-dim-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: { appId: 'app-1', appName: 'Test App' },
                event: {
                    objectId: 'obj-1',
                    screenshotUrl: 'data:image/png;base64,...',
                    objectData,
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});

        expect(model.tags.objectType).toBe('barchart');
        expect(model.fields.objectData).toBe(JSON.stringify(objectData));
    });

    test('does not include objectData field or objectType tag when objectData is absent', async () => {
        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'screenshot.url.received',
            eventId: 'evt-no-dim-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: { appId: 'app-1' },
                event: {
                    objectId: 'obj-1',
                    screenshotUrl: 'data:image/png;base64,...',
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});

        expect(model.tags.objectType).toBeUndefined();
        expect(model.fields.objectData).toBeUndefined();
    });

    test('always includes objectData when present (includeObjectData toggle removed)', async () => {
        mockGlobals.config.has.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags')
                return false;
            return false;
        });

        mockGlobals.config.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata.measurementName')
                return 'audit_event';
            if (
                key ===
                'Butler-SOS.auditEvents.destination.influxdb.metadata.auditEventSchemaVersion'
            )
                return '1';
            throw new Error(`Unexpected config.get key: ${key}`);
        });

        const { buildAuditInfluxPointModel } = await import('../mapping.js');

        const envelope = {
            type: 'screenshot.url.received',
            eventId: 'evt-dim-always-1',
            timestamp: '2025-01-01T00:00:00.000Z',
            payload: {
                context: { appId: 'app-1' },
                event: {
                    objectId: 'obj-1',
                    objectData: {
                        objectType: 'barchart',
                        dimensions: [{ fieldName: 'Dim1', label: 'D1', values: ['A'] }],
                        measures: [],
                    },
                },
            },
        };

        const model = buildAuditInfluxPointModel(envelope, {});

        expect(model.tags.objectType).toBe('barchart');
        expect(model.fields.objectData).toBeDefined();
        expect(model.fields.screenshotUrl).toBeUndefined();
        expect('screenshotUrl' in model.fields).toBe(false);
    });

    test('builds version-specific InfluxDB points from shared model', async () => {
        const { buildAuditInfluxPoint } = await import('../mapping.js');
        const model = {
            measurementName: 'audit',
            tags: { t1: 'v1', skipNull: null, skipUndefined: undefined },
            fields: { f1: true, f2: 's1', f3: 123, skipObject: {} },
            timestampMs: 1234567890,
        };
        /**
         * Assert the key invariants for a serialized InfluxDB point.
         *
         * @param {string} lineProtocol Serialized point in line protocol format.
         */
        const expectLineProtocolPoint = (lineProtocol) => {
            expect(lineProtocol).toMatch(/^audit,t1=v1 /);
            expect(lineProtocol).toContain('f1=T');
            expect(lineProtocol).toContain('f2="s1"');
            expect(lineProtocol).toContain('f3=123');
            expect(lineProtocol).not.toContain('skipNull');
            expect(lineProtocol).not.toContain('skipUndefined');
            expect(lineProtocol).not.toContain('skipObject');
            expect(lineProtocol).toMatch(/ 1234567890000000$/);
        };

        const v1Point = buildAuditInfluxPoint(model, 1);
        expect(v1Point).toMatchObject({
            measurement: 'audit',
            fields: model.fields,
            timestamp: new Date(1234567890),
        });
        expect(v1Point.tags).toEqual({ t1: 'v1' });

        const v2LineProtocol = buildAuditInfluxPoint(model, 2).toLineProtocol();
        expectLineProtocolPoint(v2LineProtocol);

        const v3LineProtocol = buildAuditInfluxPoint(model, 3).toLineProtocol();
        expectLineProtocolPoint(v3LineProtocol);

        expect(buildAuditInfluxPoint(model, 99)).toBeNull();
    });

    test('preserves unix epoch timestamps when building InfluxDB points', async () => {
        const { buildAuditInfluxPoint } = await import('../mapping.js');
        const model = {
            measurementName: 'audit',
            tags: { t1: 'v1' },
            fields: { f1: true },
            timestampMs: 0,
        };

        expect(buildAuditInfluxPoint(model, 1)).toMatchObject({
            timestamp: new Date(0),
        });
        expect(buildAuditInfluxPoint(model, 2).toLineProtocol()).toMatch(/ 0+$/);
        expect(buildAuditInfluxPoint(model, 3).toLineProtocol()).toMatch(/ 0+$/);
    });

    test('writes a tag that ends with backslashes without them, for every version', async () => {
        const { buildAuditInfluxPoint } = await import('../mapping.js');
        const model = {
            measurementName: 'audit',
            tags: { a: 'Sales\\', b: 'LAB\\anna', c: '\\\\' },
            fields: { f: 1 },
            timestampMs: 0,
        };

        expect(buildAuditInfluxPoint(model, 1).tags).toEqual({ a: 'Sales', b: 'LAB\\anna' });
        for (const version of [2, 3]) {
            const line = buildAuditInfluxPoint(model, version).toLineProtocol();
            expect(line).toMatch(/^audit,a=Sales,b=LAB\\anna f=1/);
        }
    });

    test('puts tag and field values on one line for v1 only', async () => {
        const { buildAuditInfluxPoint } = await import('../mapping.js');
        const model = {
            measurementName: 'audit',
            tags: { a: 'Sales\r\nEurope', b: 'one\n\ntwo\n' },
            fields: { name: 'Sheet\none', n: 1, ok: true },
            timestampMs: 0,
        };

        expect(buildAuditInfluxPoint(model, 1)).toMatchObject({
            tags: { a: 'Sales Europe', b: 'one two ' },
            fields: { name: 'Sheet one', n: 1, ok: true },
        });

        // The v2 and v3 clients escape line breaks in tags themselves
        for (const version of [2, 3]) {
            const line = buildAuditInfluxPoint(model, version).toLineProtocol();
            expect(line).toContain('a=Sales\\r\\nEurope');
            expect(line).toContain('name="Sheet\none"');
        }
    });
});
