import { describe, test, expect } from '@jest/globals';
import { hashSessionId, hashSessionIdsInText, sessionsToJson } from '../session-id-hash.js';

// Made-up session IDs. The hashes were computed with `shasum -a 256` and `openssl dgst -sha256`,
// not with the code under test.
const ID_A = 'aaaaaaaa-1111-4222-8333-444444444444';
const HASH_A = '5ef00c0fb4d39eda';
const ID_B = 'bbbbbbbb-1111-4222-8333-555555555555';
const HASH_B = '0e4fb01b96bf7880';

describe('hashSessionId', () => {
    test('gives the first 16 hex characters of the SHA-256 of the ID, in lower case', () => {
        expect(hashSessionId(ID_A)).toBe(HASH_A);
        expect(hashSessionId(ID_B)).toBe(HASH_B);
    });

    test('hashes an ID that is not a GUID, which Qlik Sense allows', () => {
        expect(hashSessionId('made-up-session-id')).toBe('fc5617793cbd9b89');
    });

    test('hashes an ID that arrives as a number', () => {
        expect(hashSessionId(12345)).toBe(hashSessionId('12345'));
        expect(hashSessionId(12345)).toMatch(/^[0-9a-f]{16}$/);
    });

    test.each([[''], ['0'], ['-1'], ['(null)'], [undefined], [null], [0], [-1]])(
        'leaves %p, which is not a session ID, as it is',
        (value) => {
            expect(hashSessionId(value)).toBe(value);
        }
    );
});

describe('sessionsToJson', () => {
    const sessions = [
        { UserDirectory: 'CORP', UserId: 'anna', Attributes: [{ group: 'x' }], SessionId: ID_A },
        { UserDirectory: 'CORP', UserId: 'bo', Attributes: [], SessionId: ID_B },
    ];

    test('replaces each SessionId and keeps everything else, order and layout included', () => {
        const expected = JSON.stringify(sessions, null, 2)
            .replace(ID_A, HASH_A)
            .replace(ID_B, HASH_B);

        expect(sessionsToJson(sessions, 2)).toBe(expected);
    });

    test('takes one session as well as a list, and does not change what it was given', () => {
        expect(JSON.parse(sessionsToJson(sessions[0])).SessionId).toBe(HASH_A);
        expect(sessions[0].SessionId).toBe(ID_A);
    });

    test('keeps an empty list, and a session without an ID, as they are', () => {
        expect(sessionsToJson([], 2)).toBe('[]');
        expect(sessionsToJson([{ UserId: 'anna' }])).toBe('[{"UserId":"anna"}]');
        expect(sessionsToJson([{ SessionId: '' }])).toBe('[{"SessionId":""}]');
    });

    test('hashes the IDs in a reply that did not parse as JSON', () => {
        const json = sessionsToJson(`[{"UserId":"anna","SessionId":"${ID_A}"},{"UserId`);

        expect(json).toContain(HASH_A);
        expect(json).not.toContain(ID_A);
    });
});

describe('hashSessionIdsInText', () => {
    test.each([
        [`UsageDenied, SessionId: ${ID_A}, SessionCount: 5`],
        [`Backend web socket connection Opened for session '${ID_A}' with resource`],
        [`Closed for session ${ID_A}`],
        [`ProxySessionId=${ID_A}`],
        [`"SessionId" : "${ID_A}"`],
        [`session id (${ID_A})`],
        [`Cookie X-Qlik-Session=${ID_A}`],
        [`Cookie: X-Qlik-Session-HTTP=${ID_A}`],
        [`Cookie: X-Qlik-Session-sales-HTTPS=${ID_A}; other=1`],
        [`Cookie: X-Qlik-Session-my_proxy: ${ID_A}`],
        [`{\\"SessionId\\":\\"${ID_A}\\"}`],
        [`Closed session with id ${ID_A}`],
        [`Session ID is ${ID_A}`],
        [`DELETE /qps/sales/session/${ID_A}?xrfkey=0123456789abcdef`],
    ])('replaces the ID in: %s', (text) => {
        expect(hashSessionIdsInText(text)).toBe(text.replace(ID_A, HASH_A));
    });

    test('replaces both halves of a cookie that holds two GUIDs', () => {
        expect(hashSessionIdsInText(`X-Qlik-Session=${ID_B}:${ID_A};`)).toBe(
            `X-Qlik-Session=${HASH_B}:${HASH_A};`
        );
    });

    test("replaces whatever the proxy quotes in `for session '<id>'`, GUID or not", () => {
        const text = (id) => `Backend web socket connection Opened for session '${id}' with 'x'`;

        expect(hashSessionIdsInText(text('made-up-session-id'))).toBe(text('fc5617793cbd9b89'));
        expect(hashSessionIdsInText(text(ID_A))).toBe(text(HASH_A));
        expect(hashSessionIdsInText(text(`${ID_B}:${ID_A}`))).toBe(text(`${HASH_B}:${HASH_A}`));
    });

    test.each([['0'], [''], ['(null)']])("leaves for session '%s' as it is", (value) => {
        expect(hashSessionIdsInText(`Closed for session '${value}'`)).toBe(
            `Closed for session '${value}'`
        );
    });

    // 18 characters, and its hash
    const OTHER = 'made-up-session-id';
    const HASH_OTHER = 'fc5617793cbd9b89';

    test.each([
        [`UsageDenied, SessionId: ${OTHER}, SessionCount: 5`],
        [`session_id=${OTHER}`],
        [`Proxy Session ID : '${OTHER}'`],
        [`{"SessionId":"${OTHER}","UserId":"anna"}`],
        [`{\\"SessionId\\":\\"${OTHER}\\"}`],
        [`GET /qps/user?SessionId=${OTHER}&xrfkey=0123456789abcdef`],
        [`Cookie: X-Qlik-Session=${OTHER}; other=1`],
        [`Cookie: X-Qlik-Session-HTTPS=${OTHER}`],
        [`Cookie: a=1; X-Qlik-Session-my_proxy-HTTP=${OTHER};`],
    ])('replaces an ID that is not a GUID after a clear label in: %s', (text) => {
        expect(hashSessionIdsInText(text)).toBe(text.replace(OTHER, HASH_OTHER));
    });

    test('replaces an ID after a label from 16 characters on, and leaves a shorter value', () => {
        expect(hashSessionIdsInText('SessionId: abcdefghijklmnop')).toBe(
            `SessionId: ${hashSessionId('abcdefghijklmnop')}`
        );
        expect(hashSessionIdsInText('SessionId: abcdefghijklmno')).toBe(
            'SessionId: abcdefghijklmno'
        );
    });

    test.each([
        [`SessionId: X-Qlik-Session-HTTPS = ${ID_A}`],
        [`SessionId: CloseProxySession ${ID_A}`],
        [`SessionId: made-up-session-id/session/${ID_A}`],
        [`SessionId: ServiceUnavailable for session '${ID_A}'`],
    ])('finds a GUID behind a long word that follows a label in: %s', (text) => {
        const hashed = hashSessionIdsInText(text);

        expect(hashed).not.toContain(ID_A);
        expect(hashed).toContain(HASH_A);
    });

    test('gives a GUID after a clear label the same hash as before', () => {
        for (const label of ['SessionId: ', 'session_id=', 'X-Qlik-Session-sales-HTTPS=']) {
            expect(hashSessionIdsInText(`${label}${ID_A}`)).toBe(`${label}${HASH_A}`);
            expect(hashSessionIdsInText(`${label}${ID_B}:${ID_A}`)).toBe(
                `${label}${HASH_B}:${HASH_A}`
            );
        }
    });

    test('replaces an ID after a label when a GUID follows it, comes before it, or both', () => {
        expect(hashSessionIdsInText(`SessionId: ${OTHER} then session ${ID_A} end`)).toBe(
            `SessionId: ${HASH_OTHER} then session ${HASH_A} end`
        );
        expect(hashSessionIdsInText(`session ${ID_A}, SessionId: ${OTHER}, session ${ID_B}`)).toBe(
            `session ${HASH_A}, SessionId: ${HASH_OTHER}, session ${HASH_B}`
        );
    });

    test('replaces every ID in the text', () => {
        expect(hashSessionIdsInText(`session ${ID_A} replaced session ${ID_B}`)).toBe(
            `session ${HASH_A} replaced session ${HASH_B}`
        );
    });

    test.each([
        [`Start session for user CORP\\anna`],
        [`Could not open app ${ID_A}`],
        [`/app/${ID_A}`],
        [`/app/SessionApp_${ID_A}`],
        [`session-app ${ID_A}`],
        [`Waited for session 'cleanup of old files'`],
        [`Closed for session 'cut short`],
        [`5 sessions; app ${ID_A}`],
        ['SessionId: none, SessionId: unknown, SessionId: (null), SessionId: 0, SessionId: -1'],
        ['SessionId: , SessionCount: 5'],
        ['SessionId: \nServiceUnavailableException'],
        ['SessionId: \\nServiceUnavailableException'],
        [`SessionId: 'cleanup of old files'`],
        ['session: ServiceUnavailableException'],
        ['Session=ServiceUnavailableException'],
        ['Session ServiceUnavailableException'],
        ['X-My-Session=ServiceUnavailableException'],
        ['SessionIdentifier: ServiceUnavailableException'],
        [''],
    ])('leaves text without a session ID as it is: %s', (text) => {
        expect(hashSessionIdsInText(text)).toBe(text);
    });

    test('takes about as long per character for a long hostile text as for a short one', () => {
        // Each of these makes a pattern with unbounded repeats try every way to split the run
        for (const text of [
            `session${' '.repeat(65000)}x`,
            'session'.repeat(9000),
            `session id${'"'.repeat(65000)}`,
            'session-'.repeat(8000),
            `session-${'a'.repeat(65000)}`,
            'session with id '.repeat(4000),
            "for session '".repeat(5000),
            `for session '${'a'.repeat(65000)}`,
            'SessionId: '.repeat(6000),
            'SessionId=abcdefghijklmno '.repeat(2500),
            `SessionId${' '.repeat(65000)}: x`,
            'X-Qlik-Session-'.repeat(4400),
            `X-Qlik-Session-${'a'.repeat(65000)}=`,
        ]) {
            const start = performance.now();
            expect(hashSessionIdsInText(text)).toBe(text);
            expect(performance.now() - start).toBeLessThan(500);
        }
    });
});
