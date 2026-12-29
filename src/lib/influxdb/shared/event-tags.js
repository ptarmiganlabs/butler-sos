/**
 * Makes the tags of log events and user events safe to store in InfluxDB.
 *
 * InfluxDB reads a backslash at the end of a tag's name or value as an escape of the character that
 * ends it. The tag then runs on into what comes after it, so that InfluxDB refuses the event, or
 * stores it with the next tag inside this one. No client escapes the backslash.
 *
 * Fields don't have this problem, so they keep their text as it is.
 */

/**
 * Removes the backslashes that a text ends with.
 *
 * Anything but a text is returned as it is. A name in the configuration file can be a number, or be
 * missing, when Butler SOS is told not to check that file.
 *
 * Also used for the list of tag names that the InfluxDB 1 client accepts. It has to hold the names as
 * cleanTags() returns them, as the client refuses an event that has any other tag.
 *
 * @param {unknown} text - The text, or any other value
 * @returns {unknown} The text without backslashes at its end, or the other value
 */
export function withoutTrailingBackslashes(text) {
    if (typeof text !== 'string') return text;
    let end = text.length;
    while (text[end - 1] === '\\') end--;
    return text.slice(0, end);
}

/**
 * Makes the tags of an event safe to store in InfluxDB 1 and 2.
 *
 * Backslashes at the end of a name or a value are removed. All others stay, such as the one in
 * "LAB\goran". Tags without a name or a value are left out, as InfluxDB 1 refuses an event that has
 * one, and stores a missing value as the text "undefined".
 *
 * A value that is not a text is returned as it is. The InfluxDB 2 client leaves out a tag with the
 * number 0, and would store the text "0".
 *
 * @param {object} tags - The tags, by name
 * @returns {object} The tags that have a name and a value
 */
export function cleanTags(tags) {
    return Object.fromEntries(
        Object.entries(tags)
            .map(([name, value]) => [
                withoutTrailingBackslashes(name),
                withoutTrailingBackslashes(value),
            ])
            .filter(
                ([name, value]) =>
                    name !== '' && value !== '' && value !== undefined && value !== null
            )
    );
}

/**
 * Makes the name or the value of a tag safe to store in InfluxDB 3.
 *
 * InfluxDB 3 also refuses an event that has a backslash right before a space or a comma in a tag, so
 * those are removed too. All others stay, such as the one in "LAB\goran".
 *
 * @param {unknown} text - The name or value
 * @returns {unknown} The text without those backslashes. Anything but a text is returned as it is.
 */
export function cleanTagTextV3(text) {
    // The lookbehind makes each run of backslashes be tried once, from its start
    return typeof text === 'string' ? text.replace(/(?<!\\)\\+(?=[ ,]|$)/g, '') : text;
}
