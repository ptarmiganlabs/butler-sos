import { describe, expect, test } from '@jest/globals';

import { newRelicAccountsForLog } from '../new-relic-accounts.js';

describe('newRelicAccountsForLog', () => {
    test('keeps each account name and id, and leaves out the insert API key', () => {
        const accounts = [
            { accountName: 'First NR account', accountId: '1111', insertApiKey: 'NRAK-ONE' },
            { accountName: 'Second NR account', accountId: '2222', insertApiKey: 'NRAK-TWO' },
        ];

        const result = newRelicAccountsForLog(accounts);

        expect(result).toEqual([
            { accountName: 'First NR account', accountId: '1111' },
            { accountName: 'Second NR account', accountId: '2222' },
        ]);
        expect(JSON.stringify(result)).not.toContain('NRAK-');
    });

    test('leaves out fields it does not know, so a new account field is not logged by default', () => {
        const result = newRelicAccountsForLog([
            { accountName: 'a', accountId: '1', insertApiKey: 'k', region: 'EU', licenseKey: 'x' },
        ]);

        expect(result).toEqual([{ accountName: 'a', accountId: '1' }]);
    });

    test('does not change the accounts it is given', () => {
        const accounts = [{ accountName: 'a', accountId: '1', insertApiKey: 'k' }];

        newRelicAccountsForLog(accounts);

        expect(accounts).toEqual([{ accountName: 'a', accountId: '1', insertApiKey: 'k' }]);
    });

    test.each([
        ['null, as in the config template', null],
        ['undefined', undefined],
        ['an object', {}],
        ['a string', 'account'],
    ])('returns an empty list for %s', (_label, value) => {
        expect(newRelicAccountsForLog(value)).toEqual([]);
    });

    test('skips entries that are not objects, without throwing', () => {
        expect(
            newRelicAccountsForLog([null, 'x', 42, { accountName: 'a', accountId: '1' }])
        ).toEqual([{ accountName: 'a', accountId: '1' }]);
    });
});
