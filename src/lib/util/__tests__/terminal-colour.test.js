import { describe, expect, test } from '@jest/globals';
import { PassThrough } from 'node:stream';

import { supportsColour } from '../terminal-colour.js';

/**
 * Colour codes used to be written to every stream, so a Windows service's log and `docker logs`
 * were full of text such as `[32minfo[39m`. These tests use stand-in streams, so their results do
 * not depend on the terminal or colour settings (FORCE_COLOR, NO_COLOR) of whoever runs them.
 *
 * @param {object} props - What the stand-in reports: isTTY and hasColors.
 * @returns {PassThrough} A stream with those properties.
 */
function streamWith(props) {
    return Object.assign(new PassThrough(), props);
}

describe('supportsColour', () => {
    test('is true for a terminal that supports colour', () => {
        expect(supportsColour(streamWith({ isTTY: true, hasColors: () => true }))).toBe(true);
    });

    test('is false for a file or pipe, such as a service log or docker logs', () => {
        expect(supportsColour(new PassThrough())).toBe(false);
    });

    test('is false for a stream that is not a terminal, whatever it reports about colour', () => {
        // FORCE_COLOR=1 makes some libraries colour any stream; it must not do so here.
        expect(supportsColour(streamWith({ isTTY: false, hasColors: () => true }))).toBe(false);
    });

    test('is false for a terminal without colour, or with NO_COLOR or TERM=dumb set', () => {
        // A real terminal's hasColors() is false for TERM=dumb, NO_COLOR and FORCE_COLOR=0
        expect(supportsColour(streamWith({ isTTY: true, hasColors: () => false }))).toBe(false);
    });

    test('is false for a terminal that cannot report its colour support', () => {
        expect(supportsColour(streamWith({ isTTY: true }))).toBe(false);
    });
});
