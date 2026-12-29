import { Point } from '@influxdata/influxdb-client';
import globals from '../../../globals.js';
import { getConfigArray } from '../../util/config-utils.js';
import { cleanTags } from '../shared/event-tags.js';
import {
    isInfluxDbEnabled,
    validateRequiredFields,
    writeToInfluxWithRetry,
    stampPointsOnce,
    writePointsToInfluxV2,
} from '../shared/utils.js';

/**
 * Store user event to InfluxDB v2
 *
 * @description
 * Stores user interaction events from Qlik Sense to InfluxDB v2 for tracking user activity,
 * including app interactions, user agent information, and custom tags.
 *
 * @param {object} msg - User event message containing event details
 * @param {string} msg.host - Hostname of the Qlik Sense server
 * @param {string} msg.command - Event action/command (e.g., OpenApp, CreateApp, etc.)
 * @param {string} msg.user_directory - User directory
 * @param {string} msg.user_id - User ID
 * @param {string} msg.origin - Origin of the event (e.g., Qlik Sense, QlikView, etc.)
 * @param {string} [msg.appId] - Application ID (if applicable)
 * @param {string} [msg.appName] - Application name (if applicable)
 * @param {object} [msg.ua] - User agent information object
 * @param {object} [msg.ua.browser] - Browser information
 * @param {string} [msg.ua.browser.name] - Browser name
 * @param {string} [msg.ua.browser.major] - Browser major version
 * @param {object} [msg.ua.os] - Operating system information
 * @param {string} [msg.ua.os.name] - OS name
 * @param {string} [msg.ua.os.version] - OS version
 * @returns {Promise<void>} Promise that resolves when data has been posted to InfluxDB
 */
export async function storeUserEventV2(msg) {
    try {
        globals.logger.debug(`USER EVENT V2: ${JSON.stringify(msg)}`);

        // Only write to InfluxDB if enabled
        if (!isInfluxDbEnabled()) {
            return;
        }

        // Validate required fields
        if (
            !validateRequiredFields(
                msg,
                ['host', 'command', 'user_directory', 'user_id', 'origin'],
                'USER EVENT V2'
            )
        ) {
            return;
        }

        const org = globals.config.get('Butler-SOS.influxdbConfig.v2Config.org');
        const bucketName = globals.config.get('Butler-SOS.influxdbConfig.v2Config.bucket');

        // Create point using v2 Point class
        const point = new Point('user_events')
            .stringField('userFull', `${msg.user_directory}\\${msg.user_id}`)
            .stringField('userId', msg.user_id);

        const tags = {
            host: msg.host,
            event_action: msg.command,
            userFull: `${msg.user_directory}\\${msg.user_id}`,
            userDirectory: msg.user_directory,
            userId: msg.user_id,
            origin: msg.origin,
        };

        // Add app id and name to tags and fields if available
        if (msg?.appId) {
            tags.appId = msg.appId;
            point.stringField('appId_field', msg.appId);
        }
        if (msg?.appName) {
            tags.appName = msg.appName;
            point.stringField('appName_field', msg.appName);
        }

        // Add user agent info to tags if available
        if (msg?.ua?.browser?.name) tags.uaBrowserName = msg?.ua?.browser?.name;
        if (msg?.ua?.browser?.major) tags.uaBrowserMajorVersion = msg?.ua?.browser?.major;
        if (msg?.ua?.os?.name) tags.uaOsName = msg?.ua?.os?.name;
        if (msg?.ua?.os?.version) tags.uaOsVersion = msg?.ua?.os?.version;

        // Add custom tags from config file
        for (const { name, value } of getConfigArray(
            globals.config,
            'Butler-SOS.userEvents.tags'
        )) {
            if (name && value !== undefined && value !== null) tags[name] = String(value);
        }

        for (const [name, value] of Object.entries(cleanTags(tags))) point.tag(name, value);

        globals.logger.silly(
            `USER EVENT V2: Influxdb datapoint: ${JSON.stringify(point, null, 2)}`
        );

        // Timestamp the point once, so that a retry rewrites it instead of adding a copy
        stampPointsOnce([point], 'v2');

        // Write to InfluxDB with retry logic
        await writeToInfluxWithRetry(
            () => writePointsToInfluxV2(globals.influx, org, bucketName, point),
            `User event for ${msg.host}`,
            'v2',
            msg.host,
            { module: 'USER_EVENTS' },
            // Counted once, in the catch below
            { skipErrorTracking: true }
        );

        globals.logger.verbose('USER EVENT V2: Sent user event data to InfluxDB');
    } catch (err) {
        await globals.errorTracker.incrementError(
            'INFLUXDB_V2_WRITE',
            msg?.host ?? '',
            { module: 'USER_EVENTS' },
            err
        );
        globals.logger.error(
            `USER EVENT V2: Error saving user event: ${globals.getErrorMessage(err)}`
        );
    }
}
