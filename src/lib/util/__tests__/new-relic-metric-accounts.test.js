import { describe, expect, test } from '@jest/globals';

import {
    getNewRelicMetricAccounts,
    METRIC_ACCOUNTS_PATH,
    USER_EVENT_ACCOUNTS_PATH,
} from '../new-relic-metric-accounts.js';

/**
 * A config object that behaves like node-config: `get()` throws for a setting that is not there.
 *
 * @param {Record<string, unknown>} settings - The settings, by path.
 * @returns {object} The config object.
 */
const configWith = (settings) => ({
    has: (path) => path in settings,
    get: (path) => {
        if (!(path in settings)) throw new Error(`Configuration property "${path}" is not defined`);
        return settings[path];
    },
});

describe('getNewRelicMetricAccounts', () => {
    test("uses the metrics' own list, not the user events' list", () => {
        const cfg = configWith({
            [METRIC_ACCOUNTS_PATH]: ['metrics'],
            [USER_EVENT_ACCOUNTS_PATH]: ['events'],
        });

        expect(getNewRelicMetricAccounts(cfg)).toEqual(['metrics']);
    });

    test.each([
        ['empty', { [METRIC_ACCOUNTS_PATH]: [] }],
        ['null, as in the config template', { [METRIC_ACCOUNTS_PATH]: null }],
        ['not in the config file', {}],
    ])("uses the user events' list when the metrics' own list is %s", (_name, settings) => {
        const cfg = configWith({ ...settings, [USER_EVENT_ACCOUNTS_PATH]: ['events'] });

        expect(getNewRelicMetricAccounts(cfg)).toEqual(['events']);
    });

    test('gives an empty list when neither list has an account', () => {
        expect(getNewRelicMetricAccounts(configWith({}))).toEqual([]);
        expect(
            getNewRelicMetricAccounts(
                configWith({ [METRIC_ACCOUNTS_PATH]: null, [USER_EVENT_ACCOUNTS_PATH]: null })
            )
        ).toEqual([]);
    });
});
