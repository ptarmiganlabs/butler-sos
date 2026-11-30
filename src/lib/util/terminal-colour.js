/**
 * Whether text written to a stream should be coloured.
 *
 * Colour is used only when the stream is a terminal that supports it, as its hasColors() reports.
 * That also honours NO_COLOR, NODE_DISABLE_COLORS, FORCE_COLOR=0 and TERM=dumb, though Node lets
 * FORCE_COLOR override NO_COLOR (and warns that it does). Anything else - a
 * file, a pipe, a Windows service's log or `docker logs` - gets plain text, because the escape
 * codes that make colour would show up there as clutter such as `[32minfo[39m`.
 *
 * FORCE_COLOR set to a colour level does not turn colour on for a stream that is not a terminal.
 * Libraries that colour by themselves, such as util.styleText, do; callers decide here instead.
 *
 * @param {object} stream - The stream the text is written to, such as process.stdout
 * @returns {boolean} True when the text should be coloured
 */
export function supportsColour(stream) {
    return stream.isTTY === true && typeof stream.hasColors === 'function' && stream.hasColors();
}
