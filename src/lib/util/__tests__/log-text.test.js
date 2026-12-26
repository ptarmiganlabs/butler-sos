import { describe, test, expect } from '@jest/globals';

import { escapeControlCharacters } from '../log-text.js';

describe('escapeControlCharacters', () => {
    test.each([
        ['a line feed', 'a\nb', 'a\\u000ab'],
        ['a carriage return', 'a\rb', 'a\\u000db'],
        ['every one of them', '\n\n', '\\u000a\\u000a'],
        ['a terminal colour code', '\u001b[31mred', '\\u001b[31mred'],
        ['a C1 control character', 'a\u0085b', 'a\\u0085b'],
        ['a line separator', 'a\u2028b\u2029c', 'a\\u2028b\\u2029c'],
    ])('escapes %s', (_name, text, expected) => {
        expect(escapeControlCharacters(text)).toBe(expected);
    });

    test.each(['LAB\\goran', 'Försäljning 2026 – Q4', '日本語', '👩‍💻', ''])('keeps %j', (text) => {
        expect(escapeControlCharacters(text)).toBe(text);
    });

    test('takes a value that is not text', () => {
        expect(escapeControlCharacters(1200)).toBe('1200');
    });
});
