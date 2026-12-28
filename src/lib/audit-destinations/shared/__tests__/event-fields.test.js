import { describe, expect, jest, test } from '@jest/globals';

jest.unstable_mockModule('../../../../globals.js', () => ({ default: {} }));

const { MAX_TEXT_LENGTH, readSharedEventFields } = await import('../event-fields.js');

/** What an event without any of the fields gives. */
const NOTHING = {
    appName: null,
    sheetName: null,
    senseVersion: null,
    printMs: null,
    imagePath: null,
    bookmarkAction: null,
    bookmarkId: null,
    bookmarkName: null,
    vizType: null,
    vizTitle: null,
};

/** Values that are no text. */
const NOT_TEXT = [undefined, null, '', 7, true, { a: 1 }, ['a']];

/**
 * Reads the shared fields of an event.
 *
 * @param {string} type The envelope's type.
 * @param {object} event The payload's event.
 * @param {object} [context] The payload's context.
 * @returns {object} The fields.
 */
const read = (type, event, context = {}) =>
    readSharedEventFields({ type, payload: { context, event } });

describe('shared/event-fields', () => {
    test.each([
        null,
        undefined,
        'text',
        {},
        { payload: 1 },
        { payload: { context: 1, event: 'x' } },
    ])('gives null for every field when the envelope is %j', (envelope) => {
        expect(readSharedEventFields(envelope)).toEqual(NOTHING);
    });

    test('reads the Sense version, print time and image path of a screenshot event', () => {
        const event = { printMs: 4200, imagePath: 'printing' };
        expect(read('screenshot.url.received', event, { senseVersion: '15.13.14' })).toEqual({
            ...NOTHING,
            senseVersion: '15.13.14',
            printMs: 4200,
            imagePath: 'printing',
        });
    });

    test.each([
        [0, 0],
        [12.6, 13],
        [null, null],
        [undefined, null],
        ['4200', null],
        [Infinity, null],
        [NaN, null],
        [1e300, null],
        [{}, null],
    ])('a print time of %p is stored as %p', (printMs, expected) => {
        expect(read('screenshot.url.received', { printMs }).printMs).toBe(expected);
    });

    test('reads the action, ID and name of a bookmark event', () => {
        const event = { action: 'removed', id: 'bm-1', name: 'Q1 filter' };
        expect(read('event.bookmark', event)).toEqual({
            ...NOTHING,
            bookmarkAction: 'removed',
            bookmarkId: 'bm-1',
            bookmarkName: 'Q1 filter',
        });
    });

    test('reads the type and title of an unsupported chart', () => {
        const event = { vizType: 'sn-custom', title: 'My chart' };
        expect(read('event.unsupported.visualization', event)).toEqual({
            ...NOTHING,
            vizType: 'sn-custom',
            vizTitle: 'My chart',
        });
    });

    test.each(['event.custom', 'screenshot.url.received', undefined])(
        'leaves the general names alone in an event of type %s',
        (type) => {
            const event = { action: 'a', id: 'i', name: 'n', title: 't', vizType: 'v' };
            expect(read(type, event)).toEqual(NOTHING);
        }
    );

    test('does not mix up bookmark events and unsupported charts', () => {
        const event = { action: 'a', id: 'i', name: 'n', title: 't', vizType: 'v' };
        expect(read('event.bookmark', event)).toMatchObject({ vizType: null, vizTitle: null });
        expect(read('event.unsupported.visualization', event)).toMatchObject({
            bookmarkAction: null,
            bookmarkId: null,
            bookmarkName: null,
        });
    });

    test.each(NOT_TEXT)('gives null for text fields that hold %j', (value) => {
        const context = { appName: value, sheetName: value, senseVersion: value };
        const event = {
            imagePath: value,
            action: value,
            id: value,
            name: value,
            vizType: value,
            title: value,
        };
        expect(read('event.bookmark', event, context)).toEqual(NOTHING);
        expect(read('event.unsupported.visualization', event, context)).toEqual(NOTHING);
    });

    describe('names that Audit.qs has shortened', () => {
        const names = [
            ['appName', 'navigation.sheet.loaded', 'context', 'appName'],
            ['sheetName', 'navigation.sheet.loaded', 'context', 'sheetName'],
            ['vizType', 'event.unsupported.visualization', 'event', 'vizType'],
            ['vizTitle', 'event.unsupported.visualization', 'event', 'title'],
        ];

        describe.each(names)('%s', (stored, type, holder, sent) => {
            /**
             * Reads the name from an event with these values.
             *
             * @param {unknown} short The field itself.
             * @param {unknown} whole The field with the whole name.
             * @returns {string | null} What is stored.
             */
            const stores = (short, whole) => {
                const payload = { context: {}, event: {} };
                payload[holder] = { [sent]: short, [`${sent}Full`]: whole };
                return readSharedEventFields({ type, payload })[stored];
            };

            test('takes the whole name when there is one', () => {
                expect(stores('Finan…', 'Finance')).toBe('Finance');
                expect(stores(undefined, 'Finance')).toBe('Finance');
            });

            test.each(NOT_TEXT)('keeps the short name when the whole one is %j', (whole) => {
                expect(stores('Finan…', whole)).toBe('Finan…');
            });

            test('keeps the short name when the whole one is longer than the limit', () => {
                const longest = 'x'.repeat(MAX_TEXT_LENGTH);
                expect(stores('x…', longest)).toBe(longest);
                expect(stores('x…', `${longest}x`)).toBe('x…');
            });

            test('counts an emoji as one character', () => {
                const longest = '📊'.repeat(MAX_TEXT_LENGTH);
                expect(stores('📊…', longest)).toBe(longest);
                expect(stores('📊…', `${longest}x`)).toBe('📊…');
            });
        });
    });

    test('leaves out text that is too long for an InfluxDB tag', () => {
        const longest = 'x'.repeat(MAX_TEXT_LENGTH);
        const all = (text) =>
            read('event.bookmark', { action: text, imagePath: text }, { senseVersion: text });

        expect(all(longest)).toMatchObject({
            bookmarkAction: longest,
            imagePath: longest,
            senseVersion: longest,
        });
        expect(all(`${longest}x`)).toEqual(NOTHING);
    });

    test('keeps a bookmark name and ID of any length, as they are no tags', () => {
        const text = 'x'.repeat(MAX_TEXT_LENGTH * 4);
        expect(read('event.bookmark', { id: text, name: text })).toMatchObject({
            bookmarkId: text,
            bookmarkName: text,
        });
    });
});
