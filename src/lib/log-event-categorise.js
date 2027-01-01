import globals from '../globals.js';
import { logError } from './log-error.js';
import { getConfigArray } from './util/config-utils.js';

// How a log message is compared with a filter's value, by the filter's type
const FILTER_TYPES = new Map([
    ['sw', (message, value) => message.startsWith(value)],
    ['ew', (message, value) => message.endsWith(value)],
    ['so', (message, value) => message.includes(value)],
]);

/**
 * Makes a word from a rule comparable. The configuration check accepts these words in any case, and with
 * spaces around them, but leaves them as they are written. It can be skipped, so a word can be missing.
 *
 * @param {string} [word] - A log level, an action or a filter type
 * @returns {string} The word in lower case, without spaces around it
 */
const normalised = (word) =>
    String(word ?? '')
        .trim()
        .toLowerCase();

/**
 * Checks if a log message matches one of a rule's filters. Warns if the filter's type is not recognised.
 *
 * @param {string} logMessage - The log message of the log event
 * @param {{type: string, value: string}} filter - The filter
 * @returns {boolean} True if the message matches the filter
 */
const matchesFilter = (logMessage, filter) => {
    const isMatch = FILTER_TYPES.get(normalised(filter.type));

    if (!isMatch) {
        globals.logger.warn(
            `LOG EVENT CATEGORISATION: Filter type '${filter.type}' is not recognised`
        );
        return false;
    }

    return isMatch(logMessage, filter.value);
};

/**
 * Categorizes log events based on configured rules.
 *
 * This function analyzes log events from Qlik Sense services and categorizes them
 * based on matching rules defined in the configuration. Rules can match on log level
 * and message content using different filters (starts with, ends with, contains).
 * Rules can also specify if a matched log event should be dropped.
 *
 * The function returns an object with two properties:
 * - category: An array of objects, each representing a category.
 *   Each category object has two properties: name and value.
 * - actionTaken: A string indicating the action taken on the log event.
 *   Possible values are 'categorised' and 'dropped'.
 *
 * If no rule matches, then the function uses the default category
 * (if enabled in the config file) and sets actionTaken to 'categorised'.
 *
 * If an error occurs while processing the log event, then the function
 * logs an error message and returns null.
 *
 * @param {string} logLevel - The log level of the log event
 * @param {string} [logMessage] - The log message of the log event. QIX performance events have none.
 * @returns {object | null} An object with category and actionTaken properties, or null on errors
 */
export function categoriseLogEvent(logLevel, logMessage = '') {
    const logEventCategory = [];

    try {
        let match = false;

        // Loop over all rules in the config file

        for (const rule of getConfigArray(
            globals.config,
            'Butler-SOS.logEvents.categorise.rules'
        )) {
            // Check if the log event matches any of the rule's log levels (which are found in the array 'logLevel' property)
            if (!rule.logLevel.map(normalised).includes(normalised(logLevel))) continue;

            // Check if the log event message matches any of the rule's filters
            // The rule filters are found in the 'filter' property, which is an array of objects with the following properties:
            // - type: The type of the filter. Possible values are 'sw', 'ew', 'so'
            // - value: The value of the filter
            // Make the check of the value case sensitive
            for (const filter of rule.filter) {
                if (!matchesFilter(logMessage, filter)) continue;

                // If action is 'drop', then drop the log event
                if (normalised(rule.action) === 'drop') {
                    return { category: [], actionTaken: 'dropped' };
                }

                // One matching filter is enough. Copy the categories from the rule to the log event.
                match = true;
                logEventCategory.push(...rule.category);
                break;
            }
        }

        // Remove any duplicate categories
        // Both name and value must match for the category to be considered a duplicate
        const uniqueCategories = [];
        logEventCategory.forEach((category) => {
            if (
                !uniqueCategories.some(
                    (x) => x.name === category.name && x.value === category.value
                )
            ) {
                uniqueCategories.push(category);
            }
        });

        // If no rule matched, then use default rule (if enabled in the config file)
        if (
            match === false &&
            globals.config.get('Butler-SOS.logEvents.categorise.ruleDefault.enable') === true
        ) {
            // Deep copy the categories from the default rule to the log event.
            // Spreading is the same trap as iterating: `...null` throws "null is not iterable".
            uniqueCategories.push(
                ...getConfigArray(
                    globals.config,
                    'Butler-SOS.logEvents.categorise.ruleDefault.category'
                )
            );
        }

        // Return the log event category and the action taken
        return { category: uniqueCategories, actionTaken: 'categorised' };
    } catch (err) {
        logError('LOG EVENT CATEGORISATION: Error processing log event', err);
        return null;
    }
}
