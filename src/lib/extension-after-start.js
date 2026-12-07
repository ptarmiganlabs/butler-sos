/**
 * Runs a variant build's step after startup, if it has one, with what core hands it.
 *
 * Kept apart from `start-services.js`, which starts every service Butler SOS has, so that what the
 * step is given can be tested on its own.
 */

import { extensions } from '#extensions';
import {
    createAfterStartContext,
    createStartContext,
    hasAfterStart,
    runAfterStart,
} from './extensions/apply.js';
import { createExtensionWriters } from './extension-writers.js';
import { redactSensitivePatterns } from './secret-patterns.js';
import { checkConfigText } from './config-file-verify.js';

/**
 * Runs the build's `afterStart` hook, if it has one, once core's services have started.
 *
 * It gets core's InfluxDB and MQTT outputs to write through, and core's config check. Butler SOS
 * is running by then, so a failure is reported once and does not stop it. The stock build has no
 * step, and nothing is built for one.
 *
 * @param {object} globals - The globals singleton, with core's services started.
 * @param {{changedSettings: string[]}} [reload] - After a config reload, the settings that
 *     changed. Undefined at startup.
 * @returns {Promise<void>} Resolves when the hook has finished or failed, at once when there is
 *     none.
 */
export async function runExtensionAfterStart(globals, reload) {
    if (!hasAfterStart(extensions)) return;

    await runAfterStart(
        extensions,
        createAfterStartContext(
            createStartContext(globals, { checkConfig: checkConfigText }),
            createExtensionWriters(globals),
            reload
        ),
        (err) =>
            globals.logger.error(
                `EXTENSIONS: The step after startup failed, and Butler SOS carries on without it: ${redactSensitivePatterns(
                    globals.getErrorMessage(err)
                )}`
            )
    );
}
