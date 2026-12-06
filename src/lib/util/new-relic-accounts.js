/**
 * Helpers for New Relic account settings (`Butler-SOS.thirdPartyToolsCredentials.newRelic`).
 *
 * Each account carries an `insertApiKey`, which stays valid until it is revoked in New Relic.
 * Log lines that showed the account list used to stringify the whole objects, so the keys
 * reached verbose and debug logs, and the log files when `fileLogging` is on (issue #1697).
 */

/**
 * Returns New Relic accounts in a form that is safe to log: account name, account id, and
 * whether a key is set.
 *
 * This is an allow-list. Only `accountName` and `accountId` are copied, so a field added to the
 * account settings later stays out of the log until someone decides it belongs there. The key
 * itself is never copied. `hasInsertKey` says only whether one is set, which is the first thing
 * to check when New Relic rejects a post with 403. Its name leaves out the text `insertApiKey`,
 * so a search of old logs for that text still finds only lines that held a key.
 *
 * It never throws, because it runs on the paths that forward user and log events to New Relic.
 * A value that is not a list gives an empty list, and entries that are not objects are skipped.
 * The input is not changed.
 *
 * @param {Array<{accountName?: string, accountId?: string, insertApiKey?: string}>|null|undefined} accounts
 *     New Relic accounts, as in the config file or built from the `--new-relic-*` command-line
 *     options.
 * @returns {Array<{accountName: (string|undefined), accountId: (string|undefined), hasInsertKey: boolean}>}
 *     One entry per account, with its name, its id, and whether it has a non-blank key.
 */
export function newRelicAccountsForLog(accounts) {
    if (!Array.isArray(accounts)) return [];

    return accounts
        .filter((account) => account !== null && typeof account === 'object')
        .map(({ accountName, accountId, insertApiKey }) => ({
            accountName,
            accountId,
            hasInsertKey: typeof insertApiKey === 'string' && insertApiKey.trim() !== '',
        }));
}
