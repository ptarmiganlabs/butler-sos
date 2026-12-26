import { describe, test, expect } from '@jest/globals';

import {
    getPort,
    isHostAllowed,
    isPortListed,
    parseAllowedHosts,
} from '../audit-screenshot-hosts.js';

describe('audit-screenshot-hosts', () => {
    describe('parseAllowedHosts', () => {
        test.each([
            ['qlik.example.com', { hostname: 'qlik.example.com', port: null }],
            [' QLIK.example.com ', { hostname: 'qlik.example.com', port: null }],
            ['qlik.example.com:4747', { hostname: 'qlik.example.com', port: 4747 }],
            ['192.168.1.10:443', { hostname: '192.168.1.10', port: 443 }],
            ['[::1]', { hostname: '[::1]', port: null }],
            ['[::1]:4747', { hostname: '[::1]', port: 4747 }],
        ])('reads %s', (entry, expected) => {
            expect(parseAllowedHosts([entry])).toEqual([expected]);
        });

        // These never matched a URL's host name, and still must not.
        test.each([
            'https://qlik.example.com',
            'qlik.example.com:',
            'qlik.example.com:https',
            '::1',
        ])('keeps %s as it is, so that it allows nothing', (entry) => {
            expect(parseAllowedHosts([entry])).toEqual([{ hostname: entry, port: null }]);
            expect(
                isHostAllowed(new URL('https://qlik.example.com/'), parseAllowedHosts([entry]))
            ).toBe(false);
        });

        test.each([[undefined], [null], ['qlik.example.com'], [[]], [['', '  ', null, 5]]])(
            'finds no host in %j',
            (hosts) => {
                expect(parseAllowedHosts(hosts)).toEqual([]);
            }
        );
    });

    test.each([
        ['https://qlik.example.com/', 443],
        ['http://qlik.example.com/', 80],
        ['https://qlik.example.com:443/', 443],
        ['https://qlik.example.com:4747/', 4747],
        ['http://qlik.example.com:443/', 443],
    ])('getPort gives the port of %s', (url, expected) => {
        expect(getPort(new URL(url))).toBe(expected);
    });

    test.each([
        ['https://qlik.example.com/', ['qlik.example.com'], true, false],
        ['https://qlik.example.com:4747/', ['qlik.example.com'], true, false],
        ['https://qlik.example.com:4747/', ['qlik.example.com:4747'], true, true],
        [
            'https://qlik.example.com:4747/',
            ['qlik.example.com', 'QLIK.example.com:4747'],
            true,
            true,
        ],
        ['https://qlik.example.com/', ['qlik.example.com:443'], true, true],
        ['https://qlik.example.com/', ['qlik.example.com:4747'], false, false],
        ['https://qlik.example.com:4748/', ['qlik.example.com:4747'], false, false],
        ['https://other.example.com:4747/', ['qlik.example.com:4747'], false, false],
        ['https://[::1]:4747/', ['[::1]:4747'], true, true],
        ['https://qlik.example.com/', [], false, false],
    ])('%s with the list %j: allowed %s, port listed %s', (url, hosts, allowed, portListed) => {
        const allowedHosts = parseAllowedHosts(hosts);

        expect(isHostAllowed(new URL(url), allowedHosts)).toBe(allowed);
        expect(isPortListed(new URL(url), allowedHosts)).toBe(portListed);
    });
});
