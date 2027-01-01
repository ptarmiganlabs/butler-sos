import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as yaml from 'js-yaml';

// #1555: "Download YAML" on the config page saved a damaged file. These tests click the button in the
// page as it is served, and look at the file.

/** The repository root, where the real `static/configvis/index.html` template lives. */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const settings = {
    'Butler-SOS.configVisualisation.host': '127.0.0.1',
    'Butler-SOS.configVisualisation.port': 0,
};

const mockGlobals = {
    logger: {
        error: jest.fn(),
        warn: jest.fn(),
        info: jest.fn(),
        verbose: jest.fn(),
        debug: jest.fn(),
        silly: jest.fn(),
    },
    config: {
        get: jest.fn((key) => settings[key]),
        has: jest.fn((key) => settings[key] !== undefined),
    },
    // Running from source, so the page is built from the real template on disk.
    isSea: false,
    appBasePath: repoRoot,
    getLoggingLevel: jest.fn(() => 'info'),
    getErrorMessage: jest.fn((err) => err.message),
};
jest.unstable_mockModule('../../globals.js', () => ({ default: mockGlobals }));

const { setupConfigVisServer } = await import('../config-visualise.js');

/**
 * The page's script elements. As in a browser, an element ends at the first "</script", and its text is
 * taken as it is: character references such as `&quot;` mean nothing there.
 *
 * @param {string} html - The page
 * @returns {Array<{id: string | undefined, type: string | undefined, text: string}>} The script elements
 */
const scriptElements = (html) =>
    [...html.matchAll(/<script([^>]*)>(.*?)<\/script/gis)].map(([, attributes, text]) => ({
        id: /\bid="([^"]*)"/.exec(attributes)?.[1],
        type: /\btype="([^"]*)"/.exec(attributes)?.[1],
        text,
    }));

/**
 * The YAML that the page shows, with the character references decoded as a browser does.
 *
 * @param {string} html - The page
 * @returns {string} The text
 */
const shownYaml = (html) =>
    /<code class="language-yaml">(.*?)<\/code>/s
        .exec(html)[1]
        .replace(/&#x([0-9A-F]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&amp;', '&');

/**
 * Runs the page's own scripts, and clicks "Download YAML".
 *
 * @param {string} html - The page
 * @returns {{name: string, content: string}} The downloaded file
 */
const clickDownload = (html) => {
    const scripts = scriptElements(html);
    const files = [];
    const blobs = new Map();
    let onClick;

    const context = vm.createContext({
        document: {
            getElementById: (id) =>
                id === 'downloadYaml'
                    ? { addEventListener: (_, listener) => (onClick = listener) }
                    : { textContent: scripts.find((script) => script.id === id).text },
            createElement: () => ({
                click() {
                    files.push({ name: this.download, content: blobs.get(this.href) });
                },
            }),
            addEventListener: () => {},
            body: { appendChild: () => {}, removeChild: () => {} },
        },
        Blob: class {
            constructor(parts) {
                this.content = parts.join('');
            }
        },
        URL: {
            createObjectURL: (blob) => {
                blobs.set('blob:1', blob.content);
                return 'blob:1';
            },
            revokeObjectURL: () => {},
        },
        console,
    });

    scripts
        .filter(({ type, text }) => type === undefined && text.trim() !== '')
        .forEach(({ text }) => vm.runInContext(text, context));
    onClick();

    expect(files).toHaveLength(1);
    return files[0];
};

let server;
let exitSpy;

// setupConfigVisServer calls process.exit(1) when it cannot listen. The requests below go through
// inject(), which needs no socket, so a failed listen must not end the Jest worker.
beforeEach(() => {
    exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
});

afterEach(async () => {
    await server?.close();
    server = undefined;
    exitSpy.mockRestore();
});

/**
 * Serves the config page for a configuration.
 *
 * @param {object} config - What is under `Butler-SOS`
 * @param {boolean} obfuscate - The setting `Butler-SOS.configVisualisation.obfuscate`
 * @returns {Promise<string>} The page
 */
const servePage = async (config, obfuscate) => {
    mockGlobals.config['Butler-SOS'] = config;
    settings['Butler-SOS.configVisualisation.obfuscate'] = obfuscate;
    server = await setupConfigVisServer();

    const res = await server.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    return res.body;
};

const VALUES = [
    ['single quotes', "it's '*'"],
    ['double quotes', 'say "hello"'],
    ['a URL with parameters', 'http://a?b=1&c=2'],
    ['text that looks like an HTML character', '&quot; &#x27; &amp;amp;'],
    ['a user with a domain', String.raw`INTERNAL\sa_api`],
    ['a Windows path', String.raw`C:\ProgramData\Qlik\Sense\new\temp`],
    ['a UNC path', String.raw`\\server\share\x`],
    ['a path with \\u and \\x', String.raw`D:\users\xfer\u12`],
    ['backticks', 'run `this`'],
    ['a dollar sign and braces', '${1 + 1} ${missing} {{butlerConfigYaml}}'],
    ['the end of a script element', '</script><script>x</script>'],
    ['the start of an HTML comment', '<!-- <script>'],
    ['the end of a code element', '</code></pre>'],
    ['several lines', 'line 1\nline 2\r\n\ttabbed\n\n'],
    ['a long text', 'word '.repeat(60)],
    ['other alphabets and symbols', 'åäö 日本語 😀 \u2028 \u2029 \u0000'],
    ['an empty text', ''],
];

describe.each([
    ['on', true],
    ['off', false],
])('the downloaded file, with obfuscate %s,', (_, obfuscate) => {
    test.each(VALUES)('is the YAML that the page shows, for %s', async (_name, value) => {
        const config = { logLevel: 'info', text: value, list: [value, value] };

        const html = await servePage(config, obfuscate);
        const file = clickDownload(html);

        expect(file.name).toBe('config.yaml');
        expect(file.content).toBe(shownYaml(html));
        expect(yaml.load(file.content)).toEqual({ 'Butler-SOS': config });
    });
});

test('the text for the download cannot end its script element, or start another', async () => {
    const html = await servePage({ text: VALUES.map(([, value]) => value) }, false);

    const data = scriptElements(html).find(({ id }) => id === 'configYaml');

    expect(data.type).toBe('application/json');
    expect(data.text).not.toContain('<');
});

describe('a credential', () => {
    const SECRET = String.raw`NRAK-"SENTINEL"\u<&`;
    const config = {
        thirdPartyToolsCredentials: {
            newRelic: [{ accountName: 'a', accountId: '1', insertApiKey: SECRET }],
        },
    };

    test('is masked in the downloaded file and everywhere in the page, with obfuscate on', async () => {
        const html = await servePage(config, true);
        const { content } = clickDownload(html);

        const [account] = yaml.load(content)['Butler-SOS'].thirdPartyToolsCredentials.newRelic;
        expect(account.insertApiKey).toBe('**********');
        expect(html).not.toContain('SENTINEL');
    });

    test('is in the downloaded file as it is written, with obfuscate off', async () => {
        const { content } = clickDownload(await servePage(config, false));

        const [account] = yaml.load(content)['Butler-SOS'].thirdPartyToolsCredentials.newRelic;
        expect(account.insertApiKey).toBe(SECRET);
    });
});
