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
            { accountName: 'First NR account', accountId: '1111', hasInsertKey: true },
            { accountName: 'Second NR account', accountId: '2222', hasInsertKey: true },
        ]);
        expect(JSON.stringify(result)).not.toContain('NRAK-');
        // A search of old logs for this text must still find only lines that held a key.
        expect(JSON.stringify(result)).not.toContain('insertApiKey');
    });

    test('leaves out fields it does not know, so a new account field is not logged by default', () => {
        const result = newRelicAccountsForLog([
            { accountName: 'a', accountId: '1', insertApiKey: 'k', region: 'EU', licenseKey: 'x' },
        ]);

        expect(result).toEqual([{ accountName: 'a', accountId: '1', hasInsertKey: true }]);
    });

    test.each([
        ['missing', {}],
        ['null, as from an empty setting in the config file', { insertApiKey: null }],
        ['empty, as from --new-relic-api-key ""', { insertApiKey: '' }],
        ['blank', { insertApiKey: '   ' }],
        ['not a string', { insertApiKey: 42 }],
    ])('says hasInsertKey: false when the key is %s', (_label, key) => {
        expect(newRelicAccountsForLog([{ accountName: 'a', accountId: '1', ...key }])).toEqual([
            { accountName: 'a', accountId: '1', hasInsertKey: false },
        ]);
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
        ).toEqual([{ accountName: 'a', accountId: '1', hasInsertKey: false }]);
    });
});
