import { describe, test, expect } from '@jest/globals';

import { parseAllowedHosts } from '../audit-screenshot-hosts.js';
import {
    findUserTicketRefusal,
    findUserTicketUrlRefusal,
    isTemporaryContentUrl,
} from '../audit-screenshot-user-ticket.js';

describe('audit-screenshot-user-ticket', () => {
    describe('isTemporaryContentUrl', () => {
        test.each([
            'https://qlik.example.com/tempcontent/1a6b9842-9706-4b53-8549-e6f63dcd28ab/51cbc8f551674e8aafd35e037bfc7a46.png?serverNodeId=fe76340e-44fd-45ce-bb6b-23c553568b72',
            'https://qlik.example.com/analytics/tempcontent/abc/screenshot.png',
            'https://node1.example.com:4747/tempcontent/abc.png',
            'https://qlik.example.com//tempcontent/abc/screenshot.png',
            'https://qlik.example.com/TempContent/abc/screenshot.png',
            'https://qlik.example.com/my_vp-1.2~a/tempcontent/abc/screenshot.png',
            'https://qlik.example.com/api/v1/tempcontent/abc/screenshot.png',
            'https://qlik.example.com/API/v1/tempcontent/abc',
            'https://qlik.example.com/analytics/api/v1/tempcontent/abc/screenshot.png',
        ])('accepts %s', (url) => {
            expect(isTemporaryContentUrl(url)).toBe(true);
        });

        test.each([
            'https://qlik.example.com/',
            'https://qlik.example.com/tempcontent',
            'https://qlik.example.com/tempcontent/',
            'https://qlik.example.com/analytics/tempcontent/',
            'https://qlik.example.com/qrs/app/full',
            'https://qlik.example.com/qrs/app/full?x=/tempcontent/abc.png',
            'https://qlik.example.com/qrs/app/full#/tempcontent/abc.png',
            'https://qlik.example.com/analytics/qrs/tempcontent/abc.png',
            'https://qlik.example.com/tempcontentx/abc.png',
            'https://qlik.example.com/tempcontent/../qrs/app/full',
            'https://qlik.example.com/tempcontent/%2e%2e/qrs/app/full',
            'https://qlik.example.com/tempcontent/..%2fqrs%2fapp%2ffull',
            'https://qlik.example.com/tempcontent/..%5cqrs%5capp',
            'https://qlik.example.com/tempcontent/..;/qrs/app/full',
            'https://qlik.example.com/tempcontent\\..\\qrs\\app\\full',
            'https://qlik.example.com/%74empcontent/abc.png',
            'https://qlik.example.com/a%2fb/tempcontent/abc.png',
            'https://qlik.example.com/api/v1/tempcontent',
            'https://qlik.example.com/api/v1/tempcontent/',
            'https://qlik.example.com/api/v1/apps/tempcontent/abc.png',
            'https://qlik.example.com/api/v2/tempcontent/abc.png',
            'https://qlik.example.com/v1/api/tempcontent/abc.png',
            'https://qlik.example.com/a/b/api/v1/tempcontent/abc.png',
            'https://qlik.example.com/api/v1/tempcontent/../apps',
            'https://qlik.example.com/printing/export/object/image',
            'not a url',
            '',
            undefined,
        ])('refuses %s', (url) => {
            expect(isTemporaryContentUrl(url)).toBe(false);
        });
    });

    describe('findUserTicketUrlRefusal', () => {
        test.each([
            ['https://qlik.example.com/tempcontent/abc.png', []],
            ['https://qlik.example.com:443/tempcontent/abc.png', ['qlik.example.com']],
            ['https://qlik.example.com:4747/tempcontent/abc.png', ['qlik.example.com:4747']],
            ['https://[::1]:4747/tempcontent/abc.png', ['[::1]:4747']],
        ])('allows %s when the list holds %j', (url, hosts) => {
            expect(findUserTicketUrlRefusal(new URL(url), parseAllowedHosts(hosts))).toBeNull();
        });

        test.each([
            ['https://qlik.example.com/qrs/app/full', [], 'temporary image'],
            ['http://qlik.example.com/tempcontent/abc.png', ['qlik.example.com'], 'https'],
            ['http://qlik.example.com/tempcontent/abc.png', ['qlik.example.com:80'], 'https'],
            ['http://qlik.example.com:443/tempcontent/abc.png', ['qlik.example.com'], 'https'],
            ['https://qlik.example.com:8080/tempcontent/a.png', ['qlik.example.com'], 'port 8080'],
            ['https://qlik.example.com:80/tempcontent/a.png', ['qlik.example.com'], 'port 80'],
            [
                'https://qlik.example.com:8080/tempcontent/a.png',
                ['qlik.example.com:4747', 'other.example.com:8080'],
                'port 8080',
            ],
        ])('refuses %s when the list holds %j', (url, hosts, reason) => {
            expect(findUserTicketUrlRefusal(new URL(url), parseAllowedHosts(hosts))).toContain(
                reason
            );
        });
    });

    describe('findUserTicketRefusal', () => {
        test.each([
            ['no list', undefined],
            ['the directory listed', ['LAB']],
            ['the directory listed with other capitals and spaces', [' lab ']],
            ['the directory listed among others', ['PARTNERS', 'LAB']],
        ])('allows an ordinary user with %s', (_name, allowedUserDirectories) => {
            expect(
                findUserTicketRefusal(
                    { userDirectory: 'LAB', userId: 'goran' },
                    allowedUserDirectories
                )
            ).toBeNull();
        });

        test.each(['INTERNAL', 'internal', 'Internal', 'ＩＮＴＥＲＮＡＬ'])(
            'refuses the directory %s, also when it is listed',
            (userDirectory) => {
                const identity = { userDirectory, userId: 'sa_repository' };

                expect(findUserTicketRefusal(identity, undefined)).toContain('INTERNAL');
                expect(findUserTicketRefusal(identity, [userDirectory])).toContain('INTERNAL');
            }
        );

        test.each([
            ['a zero-width space in the directory', 'INTER\u200bNAL', 'sa_repository'],
            ['a soft hyphen in the directory', 'INTER\u00adNAL', 'sa_repository'],
            ['a combining grapheme joiner in the directory', 'INTER\u034fNAL', 'sa_repository'],
            ['a null character in the directory', 'INTERNAL\u0000', 'sa_repository'],
            ['a line break in the user id', 'LAB', 'go\nran'],
        ])('refuses %s', (_name, userDirectory, userId) => {
            expect(findUserTicketRefusal({ userDirectory, userId }, undefined)).toContain(
                'invisible'
            );
        });

        test('allows letters outside English', () => {
            expect(
                findUserTicketRefusal({ userDirectory: 'MALMÖ', userId: 'göran.åäö' }, ['malmö'])
            ).toBeNull();
        });

        test.each([
            ['full-width letters', 'ＬＡＢ', 'LAB'],
            ['another letter that becomes the same in upper case', 'STRAßE', 'STRASSE'],
            ['a long s', 'LAB\u017f', 'LABS'],
            ['a dotless i', 'M\u0131LAN', 'MILAN'],
            ['the sign for kelvin', '\u212aLAB', 'KLAB'],
        ])('refuses a directory that only looks like a listed one: %s', (_name, event, listed) => {
            const identity = { userDirectory: event, userId: 'goran' };

            expect(findUserTicketRefusal(identity, [listed])).toContain('allowedUserDirectories');
            expect(findUserTicketRefusal(identity, [event])).toBeNull();
        });

        test.each([
            ['another directory', ['PARTNERS']],
            ['a directory that only starts the same', ['LA', 'LABS']],
            ['an empty list', []],
            ['something that is not a list', 'LAB'],
            ['null', null],
        ])('refuses a user when the list holds %s', (_name, allowedUserDirectories) => {
            expect(
                findUserTicketRefusal(
                    { userDirectory: 'LAB', userId: 'goran' },
                    allowedUserDirectories
                )
            ).toContain('allowedUserDirectories');
        });
    });
});
