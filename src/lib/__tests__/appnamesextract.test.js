import { jest, describe, test, expect, beforeAll, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';

/**
 * The answers QRS can give are tested over real HTTP, with the real axios: only the scheme and the
 * port of the request are changed on the way, as the test server has no certificate and cannot
 * count on port 4242. Errors from the certificate check are made up here, with Node's own codes.
 */

const HOST = '127.0.0.1';
const RUN_AS = 'UserDirectory=Internal; UserId=sa_repository';
const SECRETS = ['client-cert-body', 'client-key-body', 'ca-body', 'key-passphrase', RUN_AS];

const realAxios = (await import('axios')).default;
const axiosRequest = jest.fn();
jest.unstable_mockModule('axios', () => ({ default: { request: axiosRequest } }));

const getCertificates = jest.fn();
const createCertificateOptions = jest.fn();
jest.unstable_mockModule('../cert-utils.js', () => ({ getCertificates, createCertificateOptions }));

const clonedeep = jest.fn((data) => structuredClone(data));
jest.unstable_mockModule('lodash.clonedeep', () => ({ default: clonedeep }));

/** @type {Record<string, unknown>} */
let config = {};
const logger = {
    verbose: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
};
const incrementError = jest.fn();
jest.unstable_mockModule('../../globals.js', () => ({
    default: {
        logger,
        config: { get: jest.fn((key) => config[key]), has: jest.fn((key) => key in config) },
        errorTracker: { incrementError },
        appNames: [],
    },
}));
const globals = (await import('../../globals.js')).default;

const { getAppNames, setupAppNamesExtractTimer, stopAppNamesExtractTimer } =
    await import('../appnamesextract.js');

const KEPT = [{ id: 'kept', name: 'Kept', description: '' }];

/**
 * What the stand-in for QRS does with a request.
 *
 * @type {http.RequestListener}
 */
let answer;
/** @type {http.IncomingMessage[]} */
let received = [];
/** @type {http.Server} */
let server;
let port;

/**
 * Makes the stand-in for QRS answer with this.
 *
 * @param {number} status The HTTP status.
 * @param {string} body The body.
 * @param {object} [headers] The headers.
 * @returns {void}
 */
function answerWith(status, body, headers = { 'Content-Type': 'application/json' }) {
    answer = (req, res) => {
        res.writeHead(status, headers);
        res.end(body);
    };
}

/**
 * Makes the request fail the way a failed certificate check does.
 *
 * @param {string} code Node's code for what is wrong.
 * @param {object} [cert] The server's certificate, which Node adds when only the name is wrong.
 * @returns {void}
 */
function failTheCheck(code, cert) {
    const cause = Object.assign(new Error('from Node'), { code, cert });
    axiosRequest.mockRejectedValue(
        Object.assign(new Error('certificate problem', { cause }), { code })
    );
}

/**
 * Lists every line that was logged, at any level.
 *
 * @returns {string[]} The lines.
 */
function allLogLines() {
    return Object.values(logger).flatMap((level) => level.mock.calls.map(([line]) => line));
}

/**
 * Lists the lines logged at error level.
 *
 * @returns {string[]} The lines.
 */
function errorLines() {
    return logger.error.mock.calls.map(([line]) => line);
}

beforeAll(async () => {
    server = http.createServer((req, res) => {
        received.push(req);
        answer(req, res);
    });
    // Neither may keep the test run going.
    server.unref();
    await new Promise((resolve) => {
        server.listen(0, HOST, resolve);
    });
    port = server.address().port;
});

beforeEach(() => {
    received = [];
    config = {
        'Butler-SOS.appNames.hostIP': HOST,
        'Butler-SOS.appNames.extractInterval': 60000,
        'Butler-SOS.serversToMonitor.rejectUnauthorized': true,
    };
    globals.appNames = KEPT;
    incrementError.mockResolvedValue();
    createCertificateOptions.mockReturnValue({ CertificatePassphrase: 'key-passphrase' });
    getCertificates.mockReturnValue({
        cert: Buffer.from('client-cert-body'),
        key: Buffer.from('client-key-body'),
        ca: Buffer.from('ca-body'),
    });
    axiosRequest.mockImplementation((settings) =>
        realAxios.request({
            ...settings,
            url: settings.url.replace(`https://${HOST}:4242/`, `http://${HOST}:${port}/`),
        })
    );
});

afterEach(async () => {
    // Also forgets the certificate problem that was explained last.
    await stopAppNamesExtractTimer();
    jest.useRealTimers();
    server.closeAllConnections();
    jest.resetAllMocks();
    clonedeep.mockImplementation((data) => structuredClone(data));
    globals.config.get.mockImplementation((key) => config[key]);
    globals.config.has.mockImplementation((key) => key in config);
});

describe('the request to QRS', () => {
    beforeEach(() => answerWith(200, '[]'));

    test('asks for all apps, as the repository service account', async () => {
        await getAppNames();

        expect(axiosRequest).toHaveBeenCalledTimes(1);
        expect(axiosRequest.mock.calls[0][0].url).toMatch(
            /^https:\/\/127\.0\.0\.1:4242\/qrs\/app\?xrfkey=[0-9a-f]{16}$/
        );
        expect(received).toHaveLength(1);
        expect(received[0].method).toBe('GET');
        expect(received[0].headers['x-qlik-user']).toBe(RUN_AS);
    });

    test('has the same key in the URL and the header, and a new one each time', async () => {
        await getAppNames();
        await getAppNames();

        const keys = received.map((req) => {
            const key = new URL(req.url, 'http://qrs').searchParams.get('xrfkey');
            expect(req.headers['x-qlik-xrfkey']).toBe(key);
            return key;
        });
        expect(new Set(keys).size).toBe(2);
    });

    test.each([true, false])(
        'follows serversToMonitor.rejectUnauthorized when it is %s',
        async (rejectUnauthorized) => {
            config['Butler-SOS.serversToMonitor.rejectUnauthorized'] = rejectUnauthorized;

            await getAppNames();

            const { options } = axiosRequest.mock.calls[0][0].httpsAgent;
            expect(options.rejectUnauthorized).toBe(rejectUnauthorized);
        }
    );

    test('uses the configured certificate, key, CA and passphrase', async () => {
        await getAppNames();

        const { options } = axiosRequest.mock.calls[0][0].httpsAgent;
        expect(options.cert.toString()).toBe('client-cert-body');
        expect(options.key.toString()).toBe('client-key-body');
        expect(options.ca.toString()).toBe('ca-body');
        expect(options.passphrase).toBe('key-passphrase');
        expect(getCertificates).toHaveBeenCalledWith(createCertificateOptions());
    });

    test('goes straight to the host, also with a proxy in the environment', async () => {
        const before = process.env.http_proxy;
        // Nothing listens here: a request through the proxy would fail.
        process.env.http_proxy = 'http://127.0.0.1:1';
        try {
            await getAppNames();
        } finally {
            if (before === undefined) delete process.env.http_proxy;
            else process.env.http_proxy = before;
        }

        expect(received).toHaveLength(1);
        expect(incrementError).not.toHaveBeenCalled();
    });

    test('gives a large site a minute to answer', async () => {
        await getAppNames();

        expect(axiosRequest.mock.calls[0][0].timeout).toBe(60000);
    });
});

describe('the answer from QRS', () => {
    test('id, name and description of each app become the app names', async () => {
        answerWith(
            200,
            JSON.stringify([
                { id: 'a1', name: 'App 1', description: 'First', owner: { userId: 'goran' } },
                { id: 'a2', name: 'Åre & Ö', description: '' },
            ])
        );

        await getAppNames();

        expect(globals.appNames).toEqual([
            { id: 'a1', name: 'App 1', description: 'First' },
            { id: 'a2', name: 'Åre & Ö', description: '' },
        ]);
        expect(incrementError).not.toHaveBeenCalled();
        expect(logger.verbose).toHaveBeenCalledWith('APP NAMES: Number of apps: 2');
        expect(logger.verbose).toHaveBeenCalledWith(
            'APP NAMES: Done getting app names from repository db'
        );
        expect(logger.debug).toHaveBeenCalledWith(
            expect.stringContaining('APP NAMES: App list JSON: [{"id":"a1"')
        );
    });

    test('a site without apps gives an empty list', async () => {
        answerWith(200, '[]');

        await getAppNames();

        expect(globals.appNames).toEqual([]);
        expect(incrementError).not.toHaveBeenCalled();
    });

    test('reads a list of 20,000 apps', async () => {
        const apps = Array.from({ length: 20000 }, (_, i) => ({
            id: `id-${i}`,
            name: `App ${i}`,
            description: 'd'.repeat(200),
        }));
        answerWith(200, JSON.stringify(apps));

        await getAppNames();

        expect(globals.appNames).toEqual(apps);
    });

    test.each([
        ['an HTML page', '<html><body>Sign in</body></html>', 'text/html'],
        ['an empty body', '', 'application/json'],
        ['an object', '{"value":[{"id":"a1"}]}', 'application/json'],
        ['null', 'null', 'application/json'],
        ['a list that was cut off', '[{"id":"a1","name":"App 1"},{"id":"a', 'application/json'],
    ])('%s is a failed read and leaves the names alone', async (_, body, type) => {
        answerWith(200, body, { 'Content-Type': type });

        await getAppNames();

        expect(globals.appNames).toBe(KEPT);
        expect(incrementError).toHaveBeenCalledTimes(1);
        expect(errorLines()[0]).toBe(
            'APP NAMES: Error getting app names: The answer from 127.0.0.1:4242 is not a list of apps'
        );
        expect(allLogLines().join('\n')).not.toContain('Sign in');
    });

    test('a list with something else than apps in it leaves the names alone', async () => {
        answerWith(200, '[{"id":"a1","name":"App 1"},null]');

        await getAppNames();

        expect(globals.appNames).toBe(KEPT);
        expect(incrementError).toHaveBeenCalledTimes(1);
    });

    test.each([201, 204, 400, 403, 500])('status %i is a failed read', async (status) => {
        answerWith(status, status === 204 ? undefined : '[{"id":"a1","name":"App 1"}]');

        await getAppNames();

        expect(globals.appNames).toBe(KEPT);
        expect(incrementError).toHaveBeenCalledWith(
            'APP_NAMES_EXTRACT',
            HOST,
            { host: HOST },
            expect.objectContaining({ response: expect.objectContaining({ status }) })
        );
        expect(errorLines()[0]).toBe(
            `APP NAMES: Error getting app names: Request failed with status code ${status}`
        );
    });

    test.each(['svc:Vinter-2026', 'svc:Vinter@2026', 'svc:Vinter\n2026'])(
        'the counter leaves out %j before the host',
        async (userAndPassword) => {
            // Only --skip-config-verification lets such a host through.
            config['Butler-SOS.appNames.hostIP'] = `${userAndPassword}@${HOST}`;
            answerWith(500);

            await getAppNames();

            expect(incrementError).toHaveBeenCalledWith(
                'APP_NAMES_EXTRACT',
                HOST,
                { host: HOST },
                expect.anything()
            );
        }
    );

    test('a redirect is not followed', async () => {
        answerWith(302, '', { Location: `http://${HOST}:${port}/elsewhere` });

        await getAppNames();

        expect(received.map((req) => req.url)).toEqual([expect.stringMatching(/^\/qrs\/app\?/)]);
        expect(globals.appNames).toBe(KEPT);
        expect(incrementError).toHaveBeenCalledTimes(1);
    });
});

describe('a failed read', () => {
    test('is counted and logged, with the host', async () => {
        axiosRequest.mockRejectedValue(new Error('connect ECONNREFUSED'));

        await getAppNames();

        expect(incrementError).toHaveBeenCalledWith(
            'APP_NAMES_EXTRACT',
            HOST,
            { host: HOST },
            expect.any(Error)
        );
        expect(errorLines()[0]).toBe('APP NAMES: Error getting app names: connect ECONNREFUSED');
    });

    test('a certificate file that cannot be read is a failed read', async () => {
        getCertificates.mockImplementation(() => {
            throw new Error('Failed to load certificates from filesystem.');
        });

        await getAppNames();

        expect(axiosRequest).not.toHaveBeenCalled();
        expect(incrementError).toHaveBeenCalledTimes(1);
        expect(errorLines()[0]).toContain('Failed to load certificates from filesystem.');
    });
});

describe("a server's certificate that does not pass the check", () => {
    test('the log says that the name is wrong, and which setting to change', async () => {
        failTheCheck('ERR_TLS_CERT_ALTNAME_INVALID');

        await getAppNames();

        expect(errorLines()).toHaveLength(1);
        const [line] = errorLines();
        expect(line).toContain(`from ${HOST}:4242`);
        expect(line).toContain('(ERR_TLS_CERT_ALTNAME_INVALID)');
        expect(line).toContain(`not valid for "${HOST}"`);
        expect(line).toContain('Set Butler-SOS.appNames.hostIP to a host name');
        expect(line).toContain('Butler-SOS.serversToMonitor.rejectUnauthorized is true');
        expect(line).not.toContain('clientCertCA');
        expect(incrementError).toHaveBeenCalledTimes(1);
        expect(globals.appNames).toBe(KEPT);
    });

    test.each([
        ['names', { subjectaltname: 'DNS:qs1.example.com, DNS:qs1' }, 'qs1.example.com, qs1'],
        [
            'names and an IP address',
            { subject: { CN: 'cn' }, subjectaltname: 'IP Address:10.0.0.5, DNS:qs1.example.com' },
            'qs1.example.com, 10.0.0.5',
        ],
        ['only a common name', { subject: { CN: 'qs1.example.com' } }, 'qs1.example.com'],
        [
            'a common name and an IP address',
            { subject: { CN: 'qs1' }, subjectaltname: 'IP Address:10.0.0.5' },
            'qs1, 10.0.0.5',
        ],
        ['two common names', { subject: { CN: ['qs1', 'qs2'] } }, 'qs1, qs2'],
        [
            'other kinds of entries, also with commas in them',
            {
                subject: { CN: 'cn' },
                subjectaltname:
                    'URI:"http://x/, DNS:not-a-name", email:a@example.com, DNS:qs1, othername:<unsupported>',
            },
            'qs1',
        ],
        [
            'nothing after a part that it cannot read',
            { subjectaltname: 'DNS:qs1.example.com, URI:http://x/,DNS:not-a-name' },
            'qs1.example.com',
        ],
        [
            'a line break in a name',
            { subject: { CN: 'qs1\nerror: made up' } },
            String.raw`qs1\u000aerror: made up`,
        ],
        [
            '200 names',
            { subjectaltname: Array.from({ length: 200 }, (_, i) => `DNS:qs${i}`).join(', ') },
            'qs0, qs1, qs2, qs3, qs4, qs5, qs6, qs7, qs8, qs9 and 190 more',
        ],
        ['a very long name', { subject: { CN: 'q'.repeat(5000) } }, 'q'.repeat(253)],
    ])('the log lists what the certificate is valid for: %s', async (_, cert, names) => {
        failTheCheck('ERR_TLS_CERT_ALTNAME_INVALID', {
            ...cert,
            issuer: { CN: 'the-issuer' },
            raw: Buffer.from('ca-body'),
        });

        await getAppNames();

        expect(errorLines()).toHaveLength(1);
        expect(errorLines()[0]).toContain(
            `It is not valid for "${HOST}", only for ${names}. Set Butler-SOS.appNames.hostIP`
        );
        expect(allLogLines().join('\n')).not.toContain('the-issuer');
    });

    test('the log lists no names when the certificate has none', async () => {
        failTheCheck('ERR_TLS_CERT_ALTNAME_INVALID', { subject: {} });

        await getAppNames();

        expect(errorLines()[0]).toContain(`It is not valid for "${HOST}". Set Butler-SOS`);
    });

    test.each([
        'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
        'SELF_SIGNED_CERT_IN_CHAIN',
        'DEPTH_ZERO_SELF_SIGNED_CERT',
        'UNABLE_TO_GET_ISSUER_CERT',
        'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
        'CERT_SIGNATURE_FAILURE',
    ])('%s: the log says that the CA file is another', async (code) => {
        failTheCheck(code);

        await getAppNames();

        const [line] = errorLines();
        expect(line).toContain(`(${code})`);
        expect(line).toContain('was not issued by the CA in the file');
        expect(line).toContain('Butler-SOS.cert.clientCertCA');
        expect(line).toContain('Butler-SOS.serversToMonitor.rejectUnauthorized is true');
        expect(line).not.toContain('appNames.hostIP');
    });

    test.each([
        ['CERT_HAS_EXPIRED', 'has expired'],
        ['CERT_NOT_YET_VALID', 'is not valid yet'],
    ])('%s: the log says so', async (code, words) => {
        failTheCheck(code);

        await getAppNames();

        const [line] = errorLines();
        expect(line).toContain(words);
        expect(line).toContain('Butler-SOS.serversToMonitor.rejectUnauthorized is true');
        expect(line).not.toContain('appNames.hostIP');
        expect(line).not.toContain('clientCertCA');
    });

    test('is explained once an hour while it lasts, but counted every time', async () => {
        jest.useFakeTimers();
        failTheCheck('CERT_HAS_EXPIRED');

        await getAppNames();
        jest.advanceTimersByTime(60 * 60 * 1000 - 1);
        await getAppNames();
        expect(errorLines()).toHaveLength(1);
        expect(logger.verbose).toHaveBeenCalledWith(
            `APP NAMES: The certificate of ${HOST}:4242 still does not pass the check (CERT_HAS_EXPIRED). App names were not read.`
        );

        jest.advanceTimersByTime(1);
        await getAppNames();
        expect(errorLines()).toHaveLength(2);
        expect(errorLines()[1]).toBe(errorLines()[0]);
        expect(incrementError).toHaveBeenCalledTimes(3);
    });

    test('is explained again when the problem or the host is another', async () => {
        failTheCheck('CERT_HAS_EXPIRED');
        await getAppNames();
        failTheCheck('ERR_TLS_CERT_ALTNAME_INVALID');
        await getAppNames();
        config['Butler-SOS.appNames.hostIP'] = 'sense.example.com';
        await getAppNames();

        expect(errorLines()).toHaveLength(3);
        expect(errorLines()[2]).toContain('not valid for "sense.example.com"');
    });

    test('is explained again when it comes back after a read that worked', async () => {
        failTheCheck('CERT_HAS_EXPIRED');
        await getAppNames();
        axiosRequest.mockResolvedValueOnce({ status: 200, data: [] });
        await getAppNames();
        await getAppNames();

        expect(errorLines()).toHaveLength(2);
    });

    test('is explained again after the timer was stopped, as a config reload does', async () => {
        failTheCheck('CERT_HAS_EXPIRED');
        await getAppNames();
        await stopAppNamesExtractTimer();
        await getAppNames();

        expect(errorLines()).toHaveLength(2);
    });
});

describe('stopping', () => {
    test('aborts the request, also halfway through the answer', async () => {
        const controller = new AbortController();
        let closed;
        const connectionClosed = new Promise((resolve) => {
            closed = resolve;
        });
        answer = (req, res) => {
            res.on('close', closed);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.write('[{"id":"a1","name":"App 1"},', () => controller.abort());
        };

        await getAppNames(controller.signal);
        await connectionClosed;

        expect(globals.appNames).toBe(KEPT);
        expect(logger.verbose).toHaveBeenCalledWith(
            'APP NAMES: Gave up on getting app names from the repository db: Butler SOS is stopping'
        );
        expect(incrementError).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });

    test('still counts an error that is not the abort, also during a stop', async () => {
        const controller = new AbortController();
        answerWith(200, '[{"id":"a1","name":"App 1"}]');
        // The stop comes while the answer is handled, and the handling then fails.
        clonedeep.mockImplementationOnce(() => {
            controller.abort();
            throw new Error('odd answer');
        });

        await getAppNames(controller.signal);

        expect(incrementError).toHaveBeenCalledTimes(1);
        expect(errorLines()[0]).toBe('APP NAMES: Error getting app names: odd answer');
    });

    test('the timer passes on its signal, and stopping it ends a request that hangs', async () => {
        jest.useFakeTimers();
        axiosRequest.mockImplementation(
            ({ signal }) =>
                new Promise((_, reject) => {
                    signal.addEventListener('abort', () =>
                        reject(Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' }))
                    );
                })
        );

        setupAppNamesExtractTimer();
        await jest.advanceTimersByTimeAsync(60000);
        expect(axiosRequest).toHaveBeenCalledTimes(1);
        const stopped = stopAppNamesExtractTimer();
        await jest.advanceTimersByTimeAsync(500);
        await stopped;

        expect(logger.verbose).toHaveBeenCalledWith(
            'APP NAMES: Gave up on getting app names from the repository db: Butler SOS is stopping'
        );
        expect(incrementError).not.toHaveBeenCalled();
    });
});

test('no log line holds a header, a key or a certificate', async () => {
    const answers = [
        () => answerWith(200, '[{"id":"a1","name":"App 1"}]'),
        () => answerWith(403, 'no'),
        () => answerWith(200, '<html></html>'),
        () => failTheCheck('CERT_HAS_EXPIRED'),
        () => failTheCheck('CERT_HAS_EXPIRED'),
    ];
    for (const prepare of answers) {
        prepare();
        await getAppNames();
    }

    const log = allLogLines().join('\n');
    const keys = received.map((req) => req.headers['x-qlik-xrfkey']);
    expect(keys).toHaveLength(3);
    for (const secret of [...SECRETS, ...keys, 'sa_repository', 'xrfkey']) {
        expect(log).not.toContain(secret);
    }
});
