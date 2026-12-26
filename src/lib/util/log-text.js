/** Control characters, and the two other characters that some programs show as a line break. */
const CONTROL_CHARACTERS = /[\p{Cc}\u2028\u2029]/gu;

/**
 * Makes text from outside Butler SOS safe to put in a log message: a line break or another control
 * character is written as its code, such as `\u000a`, so that the message stays on one line.
 *
 * @param {string | number} value The text, or a number to write as text.
 * @returns {string} The text without control characters.
 */
export function escapeControlCharacters(value) {
    return String(value).replace(
        CONTROL_CHARACTERS,
        (character) => String.raw`\u` + character.codePointAt(0).toString(16).padStart(4, '0')
    );
}
