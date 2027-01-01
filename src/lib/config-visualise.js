import Fastify from 'fastify';
import FastifyRateLimit from '@fastify/rate-limit';
import FastifyStatic from '@fastify/static';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

import globals from '../globals.js';
import configObfuscate from './config-obfuscate.js';
import { prepareFile, compileTemplate } from './file-prep.js';
import { logError } from './log-error.js';

/**
 * Serves the custom 404 error page
 *
 * @param {object} request - The Fastify request object
 * @param {object} reply - The Fastify reply object
 * @returns {void}
 */
async function serve404Page(request, reply) {
    try {
        const host = globals.config.get('Butler-SOS.configVisualisation.host');
        const port = globals.config.get('Butler-SOS.configVisualisation.port');

        // Get the 404 template file path
        const filePath = globals.isSea
            ? '/404.html'
            : path.resolve(globals.appBasePath, 'static', '404.html');

        globals.logger.verbose(`CONFIG VIS: Getting 404.html template from ${filePath}`);

        // Use the file prep utility to get the file
        const fileResult = await prepareFile(filePath, 'utf8');

        if (!fileResult.found) {
            globals.logger.error(`CONFIG VIS: Could not find 404.html template`);
            reply.code(404).send({ error: 'Page not found' });
            return;
        }

        // Compile handlebars template and replace variables
        const renderedHtml = compileTemplate(fileResult.content, {
            visTaskHost: host,
            visTaskPort: port,
        });

        // Send 404 response with custom page
        reply.code(404).header('Content-Type', 'text/html; charset=utf-8').send(renderedHtml);
    } catch (err) {
        logError('CONFIG VIS: Error serving 404 page', err);
        reply.code(404).send({ error: 'Page not found' });
    }
}

/**
 * Writes a host and port as an address, with an IPv6 host in brackets, as in `[::1]:3100`, so that
 * the port is not read as part of the address.
 *
 * @param {string} host - The host name or IP address.
 * @param {number|string} port - The port.
 * @returns {string} The address.
 */
export function hostAndPort(host, port) {
    const text = String(host);
    return text.includes(':') ? `[${text}]:${port}` : `${text}:${port}`;
}

/** The config visualisation server, once it has been set up. */
let configVisServerInstance = null;

/**
 * Sets up and starts a web server for visualizing Butler SOS configuration.
 *
 * This function creates a Fastify server that serves a web interface where users can
 * view the current Butler SOS configuration in a more readable format. It includes:
 * - Rate limiting to prevent abuse
 * - Optional obfuscation of sensitive configuration values
 * - Serving static files for the web interface
 * - Rendering the configuration as both JSON and YAML
 *
 * @param {object} [logger] - Optional logger object (not used in this function)
 * @param {object} [config] - Optional configuration object (not used in this function)
 * @returns {Promise<import('fastify').FastifyInstance>} The server, once it is set up and asked to
 *     listen. Listening goes on in the background: a failure is logged, and Butler SOS exits.
 * @throws {Error} If there's an error setting up the server
 */
export async function setupConfigVisServer(logger, config) {
    try {
        // Register rate limit for API
        // 0 means no rate limit

        // This code registers the FastifyRateLimit plugin.
        // The plugin limits the number of API requests that
        // can be made from a given IP address within a given
        // time window.

        const configVisServer = Fastify({ logger: true });

        // Set Fastify log level based on log level in Butler config file
        const currLogLevel = globals.getLoggingLevel();
        if (currLogLevel === 'debug' || currLogLevel === 'silly') {
            configVisServer.log.level = 'info';
        } else {
            configVisServer.log.level = 'silent';
        }

        // 30 requests per minute
        await configVisServer.register(FastifyRateLimit, {
            max: 300,
            timeWindow: '1 minute',
        });

        // Add custom error handler for 429 errors (rate limit exceeded)
        configVisServer.setErrorHandler((error, request, reply) => {
            if (error.statusCode === 429) {
                globals.logger.warn(
                    `CONFIG VIS: Rate limit exceeded for source IP address ${request.ip}. Method=${request.method}, endpoint=${request.url}`
                );
            }
            reply.send(error);
        });

        // This loads all plugins defined in plugins.
        // Those should be support plugins that are reused through your application
        await configVisServer.register(import('../plugins/sensible.js'), { options: {} });
        await configVisServer.register(import('../plugins/support.js'), { options: {} });

        // Create absolute path to the html directory
        // appBasePath points to the directory where this file (app.js) is located, taking into account
        // if the app is running as a packaged app or as a Node.js app.

        // Handle static files differently depending on whether we're running in SEA mode or not
        if (globals.isSea) {
            // Running as standalone SEA app
            // In SEA mode, we need to manually handle each static file route
            // since files don't exist on disk
            globals.logger.info(
                `CONFIG VIS: Running in SEA mode, setting up custom static file handlers`
            );

            // We'll use the MIME types defined in file-prep.js

            // Set up routes for the static files listed in sea-config.json
            configVisServer.get('/:filename', async (request, reply) => {
                try {
                    // Sanitize: strip any directory traversal — only serve flat filenames
                    const filename = path.basename(request.params.filename);
                    const assetPath = `/configvis/${filename}`;
                    const fileExtension = path.extname(filename);

                    // Use the file prep utility to get the file
                    const fileResult = await prepareFile(assetPath);

                    if (!fileResult.found) {
                        // File not found - serve custom 404 page
                        await serve404Page(request, reply);
                        return;
                    }

                    // Send the file content with correct MIME type
                    reply
                        .code(200)
                        .header('Content-Type', fileResult.mimeType)
                        .send(fileResult.content);
                } catch (err) {
                    globals.logger.error(
                        `CONFIG VIS: Error serving static file in SEA mode: ${err.message}`
                    );
                    await serve404Page(request, reply);
                }
            });

            // Add specific handler for the butler-sos.png file at the root path
            configVisServer.get('/butler-sos.png', async (request, reply) => {
                try {
                    // Use the file prep utility to get the file
                    const fileResult = await prepareFile('/butler-sos.png');

                    if (!fileResult.found) {
                        globals.logger.error(`CONFIG VIS: Could not find butler-sos.png in assets`);
                        reply.code(404).send({ error: 'Logo not found' });
                        return;
                    }

                    reply.code(200).header('Content-Type', 'image/png').send(fileResult.content);
                } catch (err) {
                    globals.logger.error(
                        `CONFIG VIS: Error serving logo in SEA mode: ${err.message}`
                    );
                    reply.code(500).send({ error: 'Internal server error' });
                }
            });

            globals.logger.info(`CONFIG VIS: Custom static file handlers set up for SEA mode`);
        } else {
            // Running Node.js script
            const STATIC_PATH = path.join(globals.appBasePath, './static');

            // Get directory contents of static directory (for debugging)
            try {
                const dirContents = fs.readdirSync(STATIC_PATH);
                globals.logger.verbose(
                    `CONFIG VIS: Directory contents of "${STATIC_PATH}": ${dirContents}`
                );
            } catch (err) {
                logError('CONFIG VIS: Error reading static directory', err);
            }

            const htmlDir = path.resolve(STATIC_PATH, 'configvis');
            globals.logger.info(`CONFIG VIS: Serving static files from ${htmlDir}`);

            // Use FastifyStatic plugin to serve static files in Node.js mode
            await configVisServer.register(FastifyStatic, {
                root: htmlDir,
                // prefix: '/configvis/',
                constraints: {}, // optional: default {}. Example: { host: 'example.com' }
                redirect: true, // Redirect to trailing '/' when the pathname is a dir
            });
        }

        // Set up a global 404 handler for both running modes
        configVisServer.setNotFoundHandler(serve404Page);

        configVisServer.get('/', async (request, reply) => {
            try {
                // Obfuscate the config file before presenting it to the user, to avoid
                // leaking sensitive information to users who should not have access to it.
                //
                // configObfuscate() does its own JSON round-trip, which both deep-copies and
                // strips the node-config prototype, so no pre-copy is needed on this branch.
                // The un-obfuscated branch still needs its own round-trip for the same
                // prototype-stripping reason before yaml.dump() sees the object.
                let newConfig;

                if (globals.config.get('Butler-SOS.configVisualisation.obfuscate')) {
                    newConfig = configObfuscate(globals.config);
                } else {
                    newConfig = JSON.parse(JSON.stringify(globals.config));
                }

                // Convert the (potentially obfuscated) config object to YAML format (=string)
                const butlerConfigYaml = yaml.dump(newConfig);

                // Get index.html path depending on whether we're in SEA mode or not
                const filePath = globals.isSea
                    ? '/configvis/index.html'
                    : path.resolve(globals.appBasePath, 'static/configvis', 'index.html');

                globals.logger.verbose(`CONFIG VIS: Getting index.html template from ${filePath}`);

                // Use the file prep utility to get the file
                const fileResult = await prepareFile(filePath, 'utf8');

                if (!fileResult.found) {
                    globals.logger.error(`CONFIG VIS: Could not find index.html template`);
                    reply.code(500).send({ error: 'Internal server error: Template not found' });
                    return;
                }

                // Get config as HTML encoded JSON string
                const butlerSosConfigJsonEncoded = JSON.stringify(newConfig);

                // The YAML for the download button, as JSON in a script element. The page inserts it as
                // it is, so no "<" may be left in it: "</script>" would end the element.
                const butlerConfigYamlJson = JSON.stringify(butlerConfigYaml).replaceAll(
                    '<',
                    String.raw`\u003c`
                );

                // Compile handlebars template and replace variables
                const renderedText = compileTemplate(fileResult.content, {
                    butlerSosConfigJsonEncoded,
                    butlerConfigYaml,
                    butlerConfigYamlJson,
                });

                // Log only the page's length. With obfuscate off, the page holds every secret in
                // the config (#1546).
                globals.logger.debug(
                    `CONFIG VIS: Rendered config page, ${renderedText.length} characters`
                );

                // Send reply as HTML
                reply
                    .code(200)
                    .header('Content-Type', 'text/html; charset=utf-8')
                    .send(renderedText);
            } catch (err) {
                logError('CONFIG VIS: Error serving home page', err);
                reply.code(500).send({ error: 'Internal server error' });
            }
        });

        const host = globals.config.get('Butler-SOS.configVisualisation.host');
        const port = globals.config.get('Butler-SOS.configVisualisation.port');

        configVisServer.listen(
            {
                host,
                port,
            },
            (err, address) => {
                if (err) {
                    // Fastify passes no address when listening fails, so name the one configured.
                    globals.logger.error(
                        `CONFIG VIS: Could not set up config visualisation server on ${hostAndPort(host, port)}. ${err.message}`
                    );
                    process.exit(1);
                    return;
                }
                globals.logger.info(
                    `CONFIG VIS: Config visualisation server listening on ${address}`
                );

                configVisServer.ready((err2) => {
                    if (err2) throw err2;
                });
            }
        );

        configVisServerInstance = configVisServer;
        return configVisServer;
    } catch (err) {
        globals.logger.error(
            `CONFIG VIS: Error setting up config visualisation server: ${globals.getErrorMessage(err)}`
        );
        throw err;
    }
}

/**
 * Stops the config visualisation server. Does nothing when it is not running.
 *
 * @returns {Promise<void>} Resolves when the server has closed.
 */
export async function stopConfigVisServer() {
    const server = configVisServerInstance;
    configVisServerInstance = null;
    if (server) {
        await server.close();
    }
}
