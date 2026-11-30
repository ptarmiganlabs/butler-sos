// Bounds for config settings that set a timer, in milliseconds.
//
// Node runs a timer whose delay is below 1 or above 2^31 - 1 ms after 1 ms instead. A poll
// interval of 0, a negative one, or one with a few zeros too many therefore polled Qlik Sense or
// wrote to InfluxDB every millisecond (#1556). The config check refuses such values instead.

/** The longest delay Node honours for a timer, in milliseconds: about 24.8 days. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

/** The shortest interval accepted for a timer that polls or writes, in milliseconds. */
export const MIN_INTERVAL_MS = 1000;

/**
 * The schema for a setting that sets how often something runs, in milliseconds.
 *
 * @param {object} [extra] - More schema keywords, such as a default
 *
 * @returns {object} The schema
 */
export function intervalSetting(extra = {}) {
    return { type: 'number', minimum: MIN_INTERVAL_MS, maximum: MAX_TIMER_DELAY_MS, ...extra };
}
