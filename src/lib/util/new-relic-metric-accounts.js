import { getConfigArray } from './config-utils.js';

/** The list of New Relic accounts that health metrics and proxy sessions are sent to. */
export const METRIC_ACCOUNTS_PATH = 'Butler-SOS.newRelic.metric.destinationAccount';

/** The list of New Relic accounts that user events are sent to. */
export const USER_EVENT_ACCOUNTS_PATH = 'Butler-SOS.userEvents.sendToNewRelic.destinationAccount';

/**
 * Returns the names of the New Relic accounts that health metrics and proxy sessions are sent to.
 *
 * That is the metrics' own list. Up to 15.9.2 the user events' list was used instead, and the
 * metrics' own list was not read at all (issue #1539). So when the metrics' own list is empty, the
 * user events' list is still used: a config file that worked before keeps its metrics. The config
 * check warns about that at startup, see `config-file-verify.js`.
 *
 * @param {object} cfg - The configuration object.
 * @returns {string[]} The account names, or an empty list when both lists are empty.
 */
export function getNewRelicMetricAccounts(cfg) {
    const metricAccounts = getConfigArray(cfg, METRIC_ACCOUNTS_PATH);
    return metricAccounts.length > 0
        ? metricAccounts
        : getConfigArray(cfg, USER_EVENT_ACCOUNTS_PATH);
}
