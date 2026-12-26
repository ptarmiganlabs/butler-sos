import { describe, test, expect, beforeEach } from '@jest/globals';
import {
    DROPPED_EVENT_FIELDS,
    countDroppedEvents,
    putBackDroppedEvents,
    takeDroppedEvents,
} from '../dropped-events.js';

const NONE = {
    influxdbBufferFull: 0,
    influxdbRefused: 0,
    influxdbConfigChanged: 0,
    parquetBufferFull: 0,
    qvdBufferFull: 0,
    jsonWriteFailed: 0,
};

describe('dropped audit events', () => {
    beforeEach(() => {
        takeDroppedEvents();
    });

    test('have a field in the queue metrics for each destination and reason', () => {
        // Dashboards and alerts use these names
        expect(DROPPED_EVENT_FIELDS.map(({ name }) => name)).toEqual([
            'events_dropped_influxdb_buffer_full',
            'events_dropped_influxdb_refused',
            'events_dropped_influxdb_config_changed',
            'events_dropped_parquet_buffer_full',
            'events_dropped_qvd_buffer_full',
            'events_dropped_json_write_failed',
        ]);
        expect(DROPPED_EVENT_FIELDS.map(({ source }) => source)).toEqual(Object.keys(NONE));
        expect(DROPPED_EVENT_FIELDS.every(({ type }) => type === 'int')).toBe(true);
    });

    test('are zero when none have been dropped', () => {
        expect(takeDroppedEvents()).toEqual(NONE);
    });

    test('are added up for each destination and reason, and start from zero once taken', () => {
        countDroppedEvents('influxdbBufferFull', 3);
        countDroppedEvents('influxdbBufferFull', 4);
        countDroppedEvents('influxdbRefused', 1);

        expect(takeDroppedEvents()).toEqual({
            ...NONE,
            influxdbBufferFull: 7,
            influxdbRefused: 1,
        });
        expect(takeDroppedEvents()).toEqual(NONE);
    });

    test('that were not written are added to those dropped since', () => {
        countDroppedEvents('qvdBufferFull', 5);
        const taken = takeDroppedEvents();
        countDroppedEvents('qvdBufferFull', 2);
        putBackDroppedEvents(taken);

        expect(takeDroppedEvents()).toEqual({ ...NONE, qvdBufferFull: 7 });
    });
});
