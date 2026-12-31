import { inspect } from 'node:util';
import { describe, test, expect } from '@jest/globals';

import {
    isSecretConfigPath,
    redactSensitivePatterns,
    SECRET_CONFIG_PATHS,
} from '../secret-patterns.js';

describe('isSecretConfigPath', () => {
    test('is true for a setting whose name looks like a credential', () => {
        expect(isSecretConfigPath('Butler-SOS.influxdbConfig.v2Config.token')).toBe(true);
        expect(isSecretConfigPath('Butler-SOS.cert.clientCertPassphrase')).toBe(true);
        expect(
            isSecretConfigPath('Butler-SOS.thirdPartyToolsCredentials.newRelic[0].insertApiKey')
        ).toBe(true);
    });

    test('is true for anything inside a section whose name looks like a credential', () => {
        expect(isSecretConfigPath('Butler-SOS.secretStore.value')).toBe(true);
        expect(isSecretConfigPath('Butler-SOS.apiTokens[1]')).toBe(true);
    });

    test('is true at and under the paths the config page masks by path', () => {
        expect(isSecretConfigPath('Butler-SOS.newRelic.event.header[0].value')).toBe(true);
        expect(isSecretConfigPath('Butler-SOS.newRelic.metric.header[3].value')).toBe(true);
        expect(isSecretConfigPath('Butler-SOS.serversToMonitor.servers[2].headers.Cookie')).toBe(
            true
        );
        // A header name may contain dots.
        expect(isSecretConfigPath('Butler-SOS.serversToMonitor.servers[0].headers.X.Custom')).toBe(
            true
        );
    });

    test('is false for ordinary settings, including the same shape elsewhere', () => {
        expect(isSecretConfigPath('Butler-SOS.influxdbConfig.port')).toBe(false);
        // Same {name, value} shape as a New Relic header, but not a credential.
        expect(isSecretConfigPath('Butler-SOS.newRelic.event.attribute.static[0].value')).toBe(
            false
        );
        // The headers section itself, as opposed to a header in it.
        expect(isSecretConfigPath('Butler-SOS.serversToMonitor.servers[0].headers')).toBe(false);
        expect(isSecretConfigPath(null)).toBe(false);
    });

    test('lists every path the config page masks', () => {
        expect([...SECRET_CONFIG_PATHS]).toEqual([
            'newRelic.event.header[].value',
            'newRelic.metric.header[].value',
            'serversToMonitor.servers[].headers.*',
        ]);
    });
});

describe('redactSensitivePatterns', () => {
    const V = 'Zq7made-up';

    const MASKED = [
        // Names
        ['a name on its own', `password=${V}`, 'password=[REDACTED]'],
        ['a longer name', `insertApiKey=${V}`, 'insertApiKey=[REDACTED]'],
        [
            'a longer name with a colon',
            `clientCertPassphrase: ${V}`,
            'clientCertPassphrase: [REDACTED]',
        ],
        ['short names', `passwd=${V} pwd=${V}`, 'passwd=[REDACTED] pwd=[REDACTED]'],
        ['a secret', `client_secret: ${V}`, 'client_secret: [REDACTED]'],
        ['an environment variable', `INFLUX_TOKEN=${V} x`, 'INFLUX_TOKEN=[REDACTED] x'],
        ['a header', `X-Api-Key: ${V}`, 'X-Api-Key: [REDACTED]'],
        ['an arrow', `password => ${V}`, 'password => [REDACTED]'],
        ['a private key', `privateKey: ${V}`, 'privateKey: [REDACTED]'],
        ['credentials', `credentials=${V}`, 'credentials=[REDACTED]'],
        [
            'a ticket in an address',
            `https://sense/a.png?qlikTicket=${V}&x=1`,
            'https://sense/a.png?qlikTicket=[REDACTED]&x=1',
        ],
        [
            'a cookie by its name',
            `X-Qlik-Session-sales-HTTPS=${V}; b=1`,
            'X-Qlik-Session-sales-HTTPS=[REDACTED]; b=1',
        ],
        // Quotes
        ['a value in double quotes', `password: "a b ${V}", x: 1`, 'password: "[REDACTED]", x: 1'],
        ['a value in single quotes', `password: 'a ${V}', x: 1`, "password: '[REDACTED]', x: 1"],
        ['a value in backticks', `password: \`a ${V}\`, x: 1`, 'password: `[REDACTED]`, x: 1'],
        ['a YAML quote in quotes', `password: 'it''s ${V}'`, "password: '[REDACTED]'"],
        ['an escaped quote in quotes', `password: "a\\" ${V}"`, 'password: "[REDACTED]"'],
        ['a quote that is not closed', `password="a ${V}\nnext`, 'password="[REDACTED]\nnext'],
        [
            'a quote that is not closed, with quotes on the next line',
            `password="a ${V}\nsaid "no"`,
            'password="[REDACTED]\nsaid "no"',
        ],
        [
            'a backslash at the end',
            `password: "${V}\\\\", x: "1"`,
            'password: "[REDACTED]", x: "1"',
        ],
        [
            'a name at the end of a value',
            `password="${V} token=", x: 1`,
            'password="[REDACTED]", x: 1',
        ],
        [
            'a name inside a value',
            `password="${V} token='a", x: 'b'`,
            `password="[REDACTED]", x: 'b'`,
        ],
        ['a scheme as part of a password', `password: "Token ${V}"`, 'password: "[REDACTED]"'],
        ['text right after the quotes', `password="a"${V} x`, 'password=[REDACTED] x'],
        ['a word that starts harmless', `password="true ${V}"`, 'password="[REDACTED]"'],
        ['JSON', `{"insertApiKey":"${V}","a":1}`, '{"insertApiKey":"[REDACTED]","a":1}'],
        ['JSON over two lines', `{"password": "a\n${V}"}`, '{"password": "[REDACTED]"}'],
        [
            'JSON over two lines with a quote in the value',
            `{"password": "a\n${V}"b", "x": 1}`,
            '{"password": [REDACTED]", "x": 1}',
        ],
        ['the last value in brackets', `{a:1,token:${V}}`, '{a:1,token:[REDACTED]}'],
        ['a number in JSON', '{"password": 12345, "a": 1}', '{"password": [REDACTED], "a": 1}'],
        ['a list', `{"token":["${V}", "${V}"],"a":1}`, '{"token":[REDACTED],"a":1}'],
        ['a list that is cut off', `"token":["${V}", "${V}`, '"token":[REDACTED]'],
        ['a list that is cut off after an item', `"token":["${V}"`, '"token":[REDACTED]'],
        [
            'a list with more items than shown',
            `token: [ '${V}', '${V}', ... 5 more items ], a: 1`,
            'token: [REDACTED], ... 5 more items ], a: 1',
        ],
        ['text right after a list', `token=["a"]${V} x`, 'token=[REDACTED] x'],
        // Values without quotes
        ['a semicolon in it', `password=ab;${V} x`, 'password=[REDACTED] x'],
        ['an ampersand in it', `password=ab&${V} x`, 'password=[REDACTED] x'],
        ['a comma in it', `password=ab,${V} x`, 'password=[REDACTED] x'],
        ['a quote in it', `password=ab"${V} x`, 'password=[REDACTED] x'],
        ['a bracket in it', `password=ab)${V}(c x`, 'password=[REDACTED] x'],
        ['a bracket first', `password=(${V} x`, 'password=[REDACTED] x'],
        ['a separator first', `password=;${V} x`, 'password=[REDACTED] x'],
        [
            'a connection string',
            `Server=x;Password=ab;${V};Database=y`,
            'Server=x;Password=[REDACTED];Database=y',
        ],
        ['another setting in quotes after it', `{token:${V},"a":1}`, '{token:[REDACTED],"a":1}'],
        ['another credential after it', `token=a&auth: ${V}`, 'token=[REDACTED]&auth: [REDACTED]'],
        ['a credential at its end', `token=a(auth: ${V}`, 'token=[REDACTED] [REDACTED]'],
        ['a separator at the end', `(password=${V};) x`, '(password=[REDACTED]) x'],
        ['another setting after brackets', `(password=${V}),a=1`, '(password=[REDACTED]),a=1'],
        ['brackets around it', `(password=${V}), next`, '(password=[REDACTED]), next'],
        ['a JSON text around it', `{"a":"token=${V}","b":1}`, '{"a":"token=[REDACTED]","b":1}'],
        ['the mask with more after it', `password=[REDACTED]${V}`, 'password=[REDACTED]'],
        // Authorization
        [
            'a known scheme',
            `Authorization: ApiKey ${V} was refused`,
            'Authorization: ApiKey [REDACTED] was refused',
        ],
        ['no scheme', `Authorization: ${V}`, 'Authorization: [REDACTED]'],
        ['another scheme', `Authorization: Odd ${V}`, 'Authorization: [REDACTED]'],
        [
            'a scheme with parameters',
            `Authorization: Digest username="a b", response="${V}" was refused`,
            'Authorization: Digest [REDACTED] was refused',
        ],
        [
            'parameters without quotes',
            `Authorization: AWS4-HMAC-SHA256 Credential=a/b, Signature=${V}`,
            'Authorization: AWS4-HMAC-SHA256 [REDACTED]',
        ],
        [
            'an odd end of the parameters',
            `Authorization: Digest a="b"${V}, x`,
            'Authorization: Digest [REDACTED], x',
        ],
        [
            'the header in JSON',
            `{"Authorization":"Negotiate ${V}","a":1}`,
            '{"Authorization":"Negotiate [REDACTED]","a":1}',
        ],
        ['a scheme on its own', `sent Bearer ${V};${V} x`, 'sent Bearer [REDACTED] x'],
        ['a scheme after another name', `X-Token: Bearer ${V}`, 'X-Token: [REDACTED]'],
        ['a password that is a scheme', 'password=token next', 'password=[REDACTED]'],
        // A quoted value with a name of its own, after another name
        [
            'a quoted value after a name',
            `Invalid credentials: password="my ${V}" x`,
            'Invalid credentials: [REDACTED]="[REDACTED]" x',
        ],
        [
            'a quoted value after a name and an arrow',
            `credentials: password=>"my ${V}"`,
            'credentials: [REDACTED]=>"[REDACTED]"',
        ],
        [
            'a quoted value after an empty one',
            `token=\ndb_password='my ${V}'`,
            "token=\n[REDACTED]='[REDACTED]'",
        ],
        [
            'a quoted value after a scheme',
            `Bad token password="my ${V}"`,
            'Bad token [REDACTED]="[REDACTED]"',
        ],
        [
            'a quoted value after a header',
            `authorization: password: "my ${V}"`,
            'authorization: [REDACTED] "[REDACTED]"',
        ],
        [
            'one parameter in single quotes',
            `Authorization: password='my own ${V}'`,
            'Authorization: [REDACTED]',
        ],
        [
            'parameters in single quotes',
            `Authorization: a='b', password='my ${V}'`,
            'Authorization: [REDACTED]',
        ],
        // A name and its value as two texts
        [
            'a name and a value in JSON',
            `[{"name":"Api-Key","value":"${V}"}]`,
            '[{"name":"Api-Key","value":"[REDACTED]"}]',
        ],
        [
            'a name and a value in an object',
            `{ name: 'token', value: '${V}' }`,
            "{ name: 'token', value: '[REDACTED]' }",
        ],
        [
            'a list of headers',
            `[ 'Cookie', 'a=${V}', 'X-Auth-Token', '${V}', 'Host', 'h' ]`,
            "[ 'Cookie', '[REDACTED]', 'X-Auth-Token', '[REDACTED]', 'Host', 'h' ]",
        ],
        [
            'a header with a dash in its name in a list',
            `[ 'Api-Key', '${V}' ]`,
            "[ 'Api-Key', '[REDACTED]' ]",
        ],
        // Other ways to write a value
        [
            'a joined text that is cut off',
            `password: 'a' +\n  'b ${V}\nnext`,
            "password: '[REDACTED]\nnext",
        ],
        ['a value in brackets', `password: ('${V}'), a: 1`, 'password: [REDACTED], a: 1'],
        ['values in brackets', `credentials: ("a", "${V}") x`, 'credentials: [REDACTED] x'],
        // A quoted value after a scheme
        [
            'a quoted value after the scheme of a header',
            `Authorization: Bearer "my own ${V}" was refused`,
            'Authorization: Bearer "[REDACTED]" was refused',
        ],
        [
            'a quoted value after a scheme and another name',
            `password: Token 'my own ${V}', x: 1`,
            "password: [REDACTED]', x: 1",
        ],
        [
            'a scheme at the end of a JSON text',
            `{"a":"Authorization: Bearer ","token":"${V}"}`,
            '{"a":"Authorization: Bearer ","token":"[REDACTED]"}',
        ],
        // A quoted value with a name of its own, in other forms
        [
            'a value in backticks after a name',
            `credentials: password=\`my own ${V}\` x`,
            'credentials: [REDACTED]=`[REDACTED]` x',
        ],
        [
            'a quoted value after a name that looks like another setting',
            `credentials: password='ab=cd ${V}' x`,
            "credentials: [REDACTED]='[REDACTED]' x",
        ],
        [
            'a quoted value after a name that starts with a separator',
            `credentials: password=", ${V}" x`,
            'credentials: [REDACTED]="[REDACTED]" x',
        ],
        ['a backtick in it', `password=ab\`${V}=1 x`, 'password=[REDACTED] x'],
        ['a backtick and a separator in it', `password=ab\`,"${V} x`, 'password=[REDACTED] x'],
        [
            'a parameter with a name and a value in it',
            `Authorization: x=password="my own ${V}" y z`,
            'Authorization: [REDACTED] z',
        ],
        [
            'a parameter with a name and a value in single quotes in it',
            `Authorization: Digest x=password='my own ${V}' y`,
            'Authorization: Digest [REDACTED] y',
        ],
        [
            'a quote in a parameter',
            `Authorization: Digest a=b"${V} y`,
            'Authorization: Digest [REDACTED] y',
        ],
        // A name and its value as two texts, after an address
        [
            'an @ in a value in JSON after an address',
            `{"url":"http://h:80","h":{"name":"Api-Key","value":"p@${V}"}}`,
            '{"url":"http://[REDACTED]"}}',
        ],
        [
            'an @ in a value in a list after an address',
            `["http://h","X-Api-Key","p@${V}"]`,
            '["http://[REDACTED]"]',
        ],
        // The name pass
        ['a short name', `pass=${V} x`, 'pass=[REDACTED] x'],
        ['a number after a short name', 'dbPass=123456 x', 'dbPass=[REDACTED] x'],
        [
            'longer names that end with pass',
            `{ dbPass: '${V}', SMTP_PASS: '${V}', mqttpass: '${V}' }`,
            "{ dbPass: '[REDACTED]', SMTP_PASS: '[REDACTED]', mqttpass: '[REDACTED]' }",
        ],
        // Private keys
        [
            'a private key over several lines',
            `privateKey: -----BEGIN PRIVATE KEY-----\nab\n${V}\n-----END PRIVATE KEY-----\nnext`,
            'privateKey: [REDACTED]\nnext',
        ],
        [
            'a private key without a name',
            `Bad key -----BEGIN RSA PRIVATE KEY-----\nDEK-Info: AES-128-CBC,AB\n\n${V}\n-----END RSA PRIVATE KEY----- x`,
            'Bad key [REDACTED] x',
        ],
        [
            'a private key on one line',
            `-----BEGIN PRIVATE KEY----- ab ${V} -----END PRIVATE KEY----- x`,
            '[REDACTED] x',
        ],
        [
            'a private key in JSON',
            `{"key":"-----BEGIN PRIVATE KEY-----\\n${V}\\n-----END PRIVATE KEY-----\\n","a":1}`,
            '{"key":"[REDACTED]\\n","a":1}',
        ],
        [
            'a private key that is cut off',
            `key: -----BEGIN EC PRIVATE KEY-----\nab\n${V}`,
            'key: [REDACTED]',
        ],
        // Values over several lines
        [
            'a quote that is not closed before a stack trace',
            `password="a ${V}\n    at f (x)\n    at g ("b", c)`,
            'password="[REDACTED]\n    at f (x)\n    at g ("b", c)',
        ],
        [
            'a quote that is not closed before a stack trace with a quote in it',
            `password="a ${V}\n    at f (x")`,
            'password="[REDACTED]\n    at f (x")',
        ],
        ['a value over six lines', `password="a\n1\n2\n3\n4\n${V}" x`, 'password="[REDACTED]" x'],
        [
            'a value over many lines in JSON',
            `{"password":"a\n1\n2\n3\n4\n5\n6\n${V}","a":1}`,
            '{"password":"[REDACTED]","a":1}',
        ],
        [
            'an object with names without quotes',
            `tokens:{a:"${V}",b:1}`,
            'tokens:{a:"[REDACTED]",b:1}',
        ],
        [
            'a list with a quote inside a text',
            `tokens: ["a"${V}"], x: 1`,
            'tokens: [[REDACTED]], x: 1',
        ],
        [
            'a value in JSON that is cut off before a stack trace',
            `{"password":"a\n${V}\n    at f (x")\n    at g ("b")`,
            '{"password":"[REDACTED]\n    at f (x")\n    at g ("b")',
        ],
        [
            'a list that is cut off after a text, before a stack trace',
            `{"tokens":["${V}",\n    at f (x)\n    at g ("b") {\n  code: 'c'`,
            `{"tokens":["[REDACTED]",\n    at f (x)\n    at g ("b") {\n  code: 'c'`,
        ],
        [
            'a text many levels deep',
            `{"tokens":${'{"a":['.repeat(20)}"${V}"${']}'.repeat(20)},"b":"c"}`,
            `{"tokens":${'{"a":['.repeat(20)}"[REDACTED]"${']}'.repeat(20)},"b":"c"}`,
        ],
        [
            'a quote that is not closed on the next few lines',
            `password="a ${V}\n1\n2\n3\n4\n5\n6" x`,
            'password="[REDACTED]\n1\n2\n3\n4\n5\n6" x',
        ],
        [
            'a private key that is cut off before a stack trace',
            `key: -----BEGIN PRIVATE KEY-----\n${V}\n    at f (x)`,
            'key: [REDACTED]\n    at f (x)',
        ],
        [
            'an object that is cut off before a stack trace',
            `{"tokens":{"a":"${V}","b\n    at f ("x")`,
            '{"tokens":{"a":"[REDACTED]","[REDACTED]\n    at f ("x")',
        ],
        [
            'a value over two lines',
            `Login failed: password="a\n${V}", x: 1`,
            'Login failed: password="[REDACTED]", x: 1',
        ],
        ['a value over three lines', `password='a\r\nb\r\n${V}'`, "password='[REDACTED]'"],
        // Lists and objects
        [
            'a list with a name in the plural',
            `passwords: ["${V}"], a: 1`,
            'passwords: ["[REDACTED]"], a: 1',
        ],
        [
            'an object with a name in the plural',
            `{"cookies":{"sid":"${V}","b":1},"a":1}`,
            '{"cookies":{"sid":"[REDACTED]","b":1},"a":1}',
        ],
        [
            'an object under a name',
            `{"token":{"value":"${V}","for":["a"]},"a":1}`,
            '{"token":{"value":"[REDACTED]","for":["[REDACTED]"]},"a":1}',
        ],
        [
            'an object that is cut off',
            `{"tokens":{"a":"${V}","b":{"c":"${V}`,
            '{"tokens":{"a":"[REDACTED]","b":{"c":"[REDACTED]',
        ],
        [
            'an object that is cut off after a value',
            `{"tokens":{"a":5,"b":"${V}",`,
            '{"tokens":{"a":5,"b":"[REDACTED]",',
        ],
        [
            'objects of a class in a list',
            `cookies: [ Cookie { value: '${V}' } ] x`,
            "cookies: [ Cookie { value: '[REDACTED]' } ] x",
        ],
        ['text right after a list that is cut off', `token=["a"${V} x`, 'token=[REDACTED] x'],
        [
            'a set of credentials',
            `credentials: Set(1) { '${V}' }, b: 1`,
            'credentials: [REDACTED], b: 1',
        ],
        ['a list that starts with a comma', `token=[,"a ${V}"] x`, 'token=[REDACTED] x'],
        [
            'a list in a list',
            `secrets: [ [ '${V}' ], [ '${V}' ] ] x`,
            "secrets: [ [ '[REDACTED]' ], [ '[REDACTED]' ] ] x",
        ],
        [
            'a map',
            `password: Map(1) { 'a' => '${V}' }, b: 1`,
            "password: Map(1) { '[REDACTED]' => '[REDACTED]' }, b: 1",
        ],
        ['a String object', `password: [String: '${V}'], b: 1`, 'password: [REDACTED], b: 1'],
        [
            'an object without a prototype',
            `cookies: [Object: null prototype] { sid: '${V}' }, b: 1`,
            "cookies: [Object: null prototype] { sid: '[REDACTED]' }, b: 1",
        ],
        [
            'credentials in an object, and nothing else',
            `auth: { user: 'x', pass: '${V}' }, credentials: [ { user: 'y', token: '${V}' } ]`,
            "auth: { user: 'x', pass: '[REDACTED]' }, credentials: [ { user: 'y', token: '[REDACTED]' } ]",
        ],
        // Cookies
        ['cookies', `Cookie: a=${V}; b=${V}\nHost: h`, 'Cookie: [REDACTED]\nHost: h'],
        ['a cookie that is set', `Set-Cookie: a=${V}; Path=/`, 'Set-Cookie: [REDACTED]'],
        ['cookies with quotes', `Cookie: a="b"; c=${V}`, 'Cookie: [REDACTED]'],
        ['cookies with single quotes', `Cookie: a='b'; c=${V}`, 'Cookie: [REDACTED]'],
        [
            'cookies with quotes and commas',
            `Set-Cookie: a="b", c=${V}\nx`,
            'Set-Cookie: [REDACTED]\nx',
        ],
        [
            'an empty cookie in a JSON text',
            `{"a":"Cookie: b=","c":"d"}`,
            '{"a":"Cookie: [REDACTED]","c":"d"}',
        ],
        ['cookies in JSON', `{"Cookie":"a=${V}","b":1}`, '{"Cookie":"[REDACTED]","b":1}'],
        [
            'cookies in a JSON text',
            `{"a":"Cookie: b=${V}","c":1}`,
            '{"a":"Cookie: [REDACTED]","c":1}',
        ],
        [
            'a list of cookies',
            `{ 'set-cookie': [ 'a=${V}]; Path=/', 'b=${V}' ], c: 1 }`,
            "{ 'set-cookie': [REDACTED], c: 1 }",
        ],
        // Addresses
        ['an address', `mqtts://admin:${V}@h:8883 x`, 'mqtts://[REDACTED]@h:8883 x'],
        ['an @ in a password', `http://admin:p@${V}@h/x`, 'http://[REDACTED]@h/x'],
        ['a slash in a password', `http://admin:p/${V}@h/x`, 'http://[REDACTED]@h/x'],
        ['three slashes', `http:///admin:${V}@h:8086 x`, 'http://[REDACTED]@h:8086 x'],
        ['another scheme than file', `profile:///a:${V}@h`, 'profile://[REDACTED]@h'],
        [
            'an @ in a parameter of an address',
            `https://h/p?token=a@${V}&x=1`,
            'https://[REDACTED]&x=1',
        ],
        [
            'a masked address before another',
            `https://h/p?token=a@${V}&x=1,http://b:${V}@i`,
            'https://[REDACTED]&x=1,http://[REDACTED]@i',
        ],
        [
            'a name before an address',
            `token=${V} http://a:p/${V}@h`,
            'token=[REDACTED] http://[REDACTED]@h',
        ],
        [
            'an @ in a password after an address',
            `{"url":"http://h:80","password":"p@s ${V}"}`,
            '{"url":"http://[REDACTED]"}',
        ],
        [
            'an @ in a password in a connection string',
            `Server=http://h;Password=p@${V};a=1`,
            'Server=http://[REDACTED];a=1',
        ],
        ['an address with two @ and a name', `http://h;token=b;u=p@${V}@i`, 'http://[REDACTED]@i'],
        ['a value that starts with the @', `http://h/token=@${V} x`, 'http://[REDACTED] x'],
        ['a user that is a name', `http://token:${V}@h/x`, 'http://[REDACTED]@h/x'],
        ['a name inside an address', `http://a:b/token=c&x=${V}@h x`, 'http://[REDACTED]@h x'],
        [
            'two addresses',
            `http://a:${V}@h,http://b:${V}@i`,
            'http://[REDACTED]@h,http://[REDACTED]@i',
        ],
    ];

    test.each(MASKED)('masks %s', (_what, text, expected) => {
        expect(redactSensitivePatterns(text)).toBe(expected);
        // A fatal error can be masked twice on its way to the log.
        expect(redactSensitivePatterns(expected)).toBe(expected);
    });

    test.each([
        ['true and false', 'hasQlikTicket=true needsToken=false url=x'],
        ['an empty list', '{"token": [ ], "a": 1}'],
        ['null in JSON', '{"token":null,"password":"","a":1}'],
        ['undefined', "auth: { password: undefined, token: 'undefined' }"],
        ['no value', 'user=&password=&host=h'],
        ['a list of names', "one of 'password', 'token', 'secret'"],
        ['a name only', 'The password must be set, and the token too.'],
        ['a name that only starts like one', 'tokenCount: 5, authenticated=yes, passwordless: 1'],
        ['an object', "auth: { mode: 'x' }, credentials: {}, tokens: 5"],
        ['words that end with pass', 'bypass=1 compass: north, overpass: 5'],
        ['words for no value in capitals', 'password=NULL, token: False'],
        ['names in the plural', 'maxTokens=5 queryKeys=none keys: 3 tokens="a few"'],
        [
            'numbers in an object',
            '{"tokens":{"used":5,"max":[10]},"password":{"min":8,"digits":true}}',
        ],
        ['harmless texts in an object', '{"tokens":{"a":"","b":"true"}}'],
        ['a plural with an ordinary value', 'cookies: 5, tokens=few, passwords: [ ]'],
        ['the first line of a private key', 'expected -----BEGIN PRIVATE KEY----- but got nothing'],
        ['a path with an @', 'at f (file:///opt/x/node_modules/@influxdata/a.js:1:2)'],
        ['a user ID with an @', 'user:anna@example.com mail anna@example.com'],
        ['a mail address after an address', 'see http://h/x or mail anna@example.com'],
        ['an address with no credentials', 'https://@h/x http://h:8086/ping'],
        ['an ordinary line', 'CONFIG: Reloading the config at 10:00:00; author: Anna'],
    ])('leaves %s alone', (_what, text) => {
        expect(redactSensitivePatterns(text)).toBe(text);
    });

    test('masks JSON inside JSON, and leaves JSON that can be read', () => {
        const inner = JSON.stringify({ password: `a"b'c\\${V}`, token: `${V}"`, x: 1 });
        const middle = JSON.stringify({ data: inner });
        const outer = JSON.stringify(middle);

        for (const text of [middle, outer]) {
            const masked = redactSensitivePatterns(text);
            expect(masked).not.toContain(V);
            expect(redactSensitivePatterns(masked)).toBe(masked);
        }
        const { data } = JSON.parse(JSON.parse(redactSensitivePatterns(outer)));
        expect(JSON.parse(data)).toEqual({ password: '[REDACTED]', token: '[REDACTED]', x: 1 });
    });

    test.each([
        ['a single quote', "it's "],
        ['both quotes', 'a"b\'c '],
        ['all quotes', 'a"b\'c`d '],
        ['a line break', 'a\nb '],
        ['a backslash', 'a\\'],
    ])('masks a value with %s in the output of util.inspect', (_what, start) => {
        const text = inspect({
            password: `${start}${V}`,
            headers: { Authorization: `Token ${start}${V}`, Cookie: [`a=${start}${V}`] },
            map: new Map([['x-api-key', `${start}${V}`]]),
            next: 1,
        });
        const masked = redactSensitivePatterns(text);
        expect(masked).not.toContain(V);
        expect(masked).toContain('next: 1');
    });

    test('masks buffers, sets and long texts in the output of util.inspect', () => {
        const text = inspect({
            clientSecret: Buffer.from(V),
            token: new Set([V, V]),
            password: `${'a'.repeat(120)}\n${'b'.repeat(120)}\n${V}`,
            next: 1,
        });
        expect(redactSensitivePatterns(text).replaceAll(/\s+/g, ' ')).toBe(
            "{ clientSecret: [REDACTED], token: [REDACTED], password: '[REDACTED]', next: 1 }"
        );
    });

    test('gives an empty text for nothing', () => {
        expect(redactSensitivePatterns(undefined)).toBe('');
        expect(redactSensitivePatterns('')).toBe('');
    });

    test.each([
        ['letters', 'a'],
        ['addresses', 'http://a'],
        ['addresses before an @', '://a', '@'],
        ['names', 'token'],
        ['names of cookies', 'x-qlik-session'],
        ['names with quotes', 'password="'],
        ['names with escaped quotes', 'token=\\"'],
        ['backslashes', '\\'],
        ['separators', ',a', 'password='],
        ['brackets', ')', 'password='],
        ['parameters', 'a=1,Authorization=', 'Authorization='],
        ['parameters with an odd end', 'a="x",Authorization=', 'Authorization=', 'a="x"z'],
        ['lists', 'cookie: ["a",'],
        ['open lists', 'cookie: [\n'],
        ['spaces', ' ', 'Authorization: Basic'],
        ['quotes after a name', 'token="x', 'password=a'],
        ['cookies with quotes', 'a="b",', 'Cookie: '],
        ['joined texts', "'a' + ", 'password: '],
        ['names in quotes', "'cookie', "],
        ['addresses with names', ',token=@', 'http://a'],
        ['open brackets', '[', 'tokens: '],
        ['open brackets after a name', '{ ', 'password: Map(1) '],
        ['texts in an object', 'a:"b",', 'tokens:{'],
        ['texts that are not closed', "\n'a", 'tokens: ['],
        ['objects', 'token:{'],
        ['objects without texts', 'token:{a:{b:1}},'],
        ['lists in lists', 'token:[['],
        ['private keys', '-----BEGIN PRIVATE KEY-----'],
        ['private keys with line breaks', '-----BEGIN PRIVATE KEY-----\n'],
        ['values over several lines', 'token=\'a\ntoken="a\ntoken=`a\n'],
        ['parameters in parameters', 'a=', 'Authorization: '],
    ])('takes little time for a long text of %s', (_what, unit, before = '', after = '') => {
        const text = `${before}${unit.repeat(Math.ceil(64000 / unit.length))}${after}`;
        const start = performance.now();
        redactSensitivePatterns(text);
        // A few milliseconds. The limit is wide, for a busy build server.
        expect(performance.now() - start).toBeLessThan(500);
    });
});
