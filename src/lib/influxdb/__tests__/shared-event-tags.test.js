import { describe, test, expect } from '@jest/globals';
import { cleanTags } from '../shared/event-tags.js';

describe('cleanTags', () => {
    test.each([
        ['one backslash at the end', 'srv\\', 'srv'],
        ['several backslashes at the end', 'srv\\\\\\', 'srv'],
        ['a space and a backslash at the end', 'srv \\', 'srv '],
        ['a comma and a backslash at the end', 'srv,\\', 'srv,'],
        ['a backslash inside it', 'LAB\\goran', 'LAB\\goran'],
        ['a backslash inside it and one at the end', 'LAB\\goran\\', 'LAB\\goran'],
        ['a backslash before a space', 'a\\ b', 'a\\ b'],
        ['a backslash before a space at the end', 'a\\ ', 'a\\ '],
        ['a backslash before a comma', 'a\\,b', 'a\\,b'],
        ['a backslash first', '\\a', '\\a'],
        ['no backslash', 'srv', 'srv'],
    ])('with %s', (_, text, expected) => {
        expect(cleanTags({ host: text })).toStrictEqual({ host: expected });
        expect(cleanTags({ [text]: 'x' })).toStrictEqual({ [expected]: 'x' });
    });

    test.each([
        ['a text of only backslashes', '\\\\'],
        ['an empty text', ''],
        ['undefined', undefined],
        ['null', null],
    ])('leaves out a tag whose value is %s', (_, value) => {
        expect(cleanTags({ host: value, level: 'WARN' })).toStrictEqual({ level: 'WARN' });
    });

    test.each([
        ['only backslashes', '\\\\'],
        ['empty', ''],
    ])('leaves out a tag whose name is %s', (_, name) => {
        expect(cleanTags({ [name]: 'x', level: 'WARN' })).toStrictEqual({ level: 'WARN' });
    });

    test('returns values that are not texts as they are', () => {
        // The InfluxDB 2 client leaves out the number 0, but stores the text "0"
        const tags = { log_row: 0, other_row: 14, flag: false };
        expect(cleanTags(tags)).toStrictEqual(tags);
    });

    test('does not change the object it is given', () => {
        const tags = { host: 'srv\\', level: '' };
        cleanTags(tags);
        expect(tags).toStrictEqual({ host: 'srv\\', level: '' });
    });
});
