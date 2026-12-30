import { validate } from 'uuid';
import Bowser from 'bowser';

// Load global variables and functions
import globals from '../../../globals.js';
import { sanitizeField } from '../../udp-queue-manager.js';
import { postUserEventToInfluxdb } from '../../influxdb/index.js';
import { postUserEventToNewRelic } from '../../post-to-new-relic.js';
import { getConfigArray } from '../../util/config-utils.js';
import { postUserEventToMQTT } from '../../post-to-mqtt.js';
import { logError } from '../../log-error.js';
import { formatUserFields, logMissingFields } from '../log_events/utils/common-utils.js';
import { publishToDestinations } from '../utils/event-publisher.js';
import { hashSessionIdsInText } from '../../session-id-hash.js';

/** How many fields the shipped log appenders send in a user event. */
const FIELDS_IN_EVENT = 8;

/** Where the user directory is. The fields before it never hold a semicolon. */
const USER_DIRECTORY = 3;

/** Where the message is. It comes last. */
const MESSAGE = 7;

/**
 * Reads the fields of a user event from the parts it was split into, with the semicolons that are
 * part of a field back in place.
 *
 * In Sense's own logs, a semicolon in a user ID or a context is followed by a space, and no field
 * starts with one. So a part that starts with a space goes on with the field before it. Everything
 * after the context is the message, whatever semicolons it holds.
 *
 * An event that has too few fields when it is read like that, such as one from a log appender file
 * that was changed, is read with a field in every part.
 *
 * @param {Array<string>} parts - The parts of the event, starting with its type
 * @returns {Array<string>} The fields. The last one is the message, which is empty if there is none.
 */
function readFields(parts) {
    const all = [...parts.keys()];
    const joined = all.filter((i) => i <= USER_DIRECTORY || !/^\s/.test(parts[i]));
    // The first part of each field, and of each piece of the message
    const starts = joined.length < FIELDS_IN_EVENT ? all : joined;

    const fields = starts
        .slice(0, MESSAGE)
        .map((start, i) => parts.slice(start, starts[i + 1]).join(';'));
    return [...fields, parts.slice(starts[MESSAGE] ?? parts.length).join(';')];
}

/**
 * Handler for UDP messages relating to user events from Qlik Sense Proxy service.
 *
 * This function processes incoming UDP messages containing user activity information,
 * parses the message format, extracts relevant information such as user, app, browser details,
 * and forwards the processed data to configured destinations (MQTT, InfluxDB, New Relic).
 *
 * Message format expected:
 * - Field 0: Message type (/qseow-proxy-connection/ or /qseow-proxy-session/)
 * - Field 1: Host
 * - Field 2: Command (Start session, Stop session, Open connection, Close connection)
 * - Field 3: User directory
 * - Field 4: User ID. Can contain semicolons.
 * - Field 5: Origin
 * - Field 6: Context. Can contain semicolons.
 * - Field 7: Message (may contain semicolons and UserAgent information)
 *
 * The message can name the user's proxy session, whose ID works as the session cookie. The ID is
 * replaced by its hash before anything else is done with the message.
 *
 * @param {Buffer} message - The raw UDP message buffer
 * @param {object} _remote - Information about the remote sender (unused)
 * @returns {Promise<void>} A promise that resolves when processing is complete
 */
export async function messageEventHandler(message, _remote) {
    try {
        // >> Fields in user activity log messages from proxy service
        // 0: Message type. Possible values are /qseow-proxy-connection/, /qseow-proxy-session/
        // 1: Host
        // 2: Command
        // 3: User directory
        // 4: user ID. Can contain semicolons
        // 5: Origin
        // 6: Context. Can contain semicolons
        // 7: Message. Can contain single quotes and semicolons

        // >> Field 2 (command):
        // Start session
        // Stop session
        // Open connection
        // Close connection

        const rawEvent = hashSessionIdsInText(message.toString());
        globals.logger.silly(`USER EVENT (raw): ${rawEvent}`);

        const parts = rawEvent.split(';');
        const msg = readFields(parts);

        globals.logger.verbose(`USER EVENT: ${msg[0]} - ${msg[4]} - ${msg[6]}`);

        // Clean up the first message field (=message source)
        // Remove leading and trailing /
        msg[0] = msg[0].toLowerCase().replace('/', '');
        msg[0] = msg[0].replace('/', '');

        // Check if the message is a user event message we recognise
        // If not, log a warning and return
        // Take into account that msg[0] may be undefined, so check for that first
        if (
            msg[0] === undefined ||
            (msg[0].toLowerCase() !== 'qseow-proxy-connection' &&
                msg[0].toLowerCase() !== 'qseow-proxy-session')
        ) {
            // Show warning, include first 512 characters of the message
            const msgShort = rawEvent.substring(0, 512);
            globals.logger.warn(
                `USER EVENT: Received message that is not a recognised user event: ${msgShort}`
            );

            // There are only counters if events are counted
            await globals.udpEvents?.addUserEvent({
                source: 'Unknown',
                host: 'Unknown',
                subsystem: 'Unknown',
            });

            return;
        }

        logMissingFields('USER EVENT', msg[0], parts.length, FIELDS_IN_EVENT);

        // Add counter for received user events
        // There are only counters if events are counted
        if (globals.udpEvents) {
            globals.logger.debug(
                `USER EVENT: Received message that is a recognised user event: ${msg[0]}`
            );

            // Increase counter for user events
            // Make source lower case, also remove leading and trailing /
            let source = msg[0].toLowerCase().replace('/', '');
            source = source.replace('/', '');

            await globals.udpEvents.addUserEvent({
                source,
                host: msg[1],
                subsystem: msg[5],
            });
        }

        // Build object and convert to JSON
        let msgObj;
        if (msg[0] === 'qseow-proxy-connection' || msg[0] === 'qseow-proxy-session') {
            msgObj = {
                messageType: sanitizeField(msg[0], 100),
                host: sanitizeField(msg[1], 100),
                command: sanitizeField(msg[2], 100),
                user_directory: sanitizeField(msg[3], 100),
                user_id: sanitizeField(msg[4], 100),
                origin: sanitizeField(msg[5], 200),
                context: sanitizeField(msg[6], 500),
                message: sanitizeField(msg[7], 1000),
            };

            formatUserFields(msgObj);
        }

        // Log the user event object for debugging and testing
        globals.logger.debug('USER EVENT (json):', msgObj);

        // Is user in blacklist?
        // If so skip this event
        const excludeList = getConfigArray(globals.config, 'Butler-SOS.userEvents.excludeUser');
        if (
            excludeList.some(
                (blacklistUser) =>
                    blacklistUser.directory === msgObj.user_directory &&
                    blacklistUser.userId === msgObj.user_id
            )
        ) {
            // The user associated with the event was found in the blacklist. Return with no further action.
            return;
        }

        // Do we have an app id in the msgObj.context field?
        // If that field starts with /app/<guid>?... then we have an app id
        // Get that app ID and verify its a valid GUID
        if (msgObj?.context.startsWith('/app/')) {
            const appIdTmp = msgObj.context.split('?')[0];
            const appIdTmp2 = appIdTmp.split('/app/')[1];

            // Use uuid lib to verify that we have a valid GUID
            if (validate(appIdTmp2)) {
                msgObj.appId = appIdTmp2;
            }
        }

        // Do we have an app id to app name lookup table?
        // If so, get the app name from the app id
        if (msgObj?.appId?.length > 0) {
            const app = globals?.appNames.find((element) => element.id === msgObj.appId);
            if (app?.name === undefined) {
                msgObj.appName = '<unknown app name>';
            } else {
                msgObj.appName = app?.name;
            }
        }

        // Is there a user agent (browser etc) in the message?
        // The user starts with UserAgent: and uses rest of the message
        if (msgObj?.message?.includes('UserAgent:')) {
            let userAgent = msgObj.message.split('UserAgent:')[1];

            // Remove leading and trailing spaces and single quotes
            userAgent = userAgent.trim();
            userAgent = userAgent.replace(/'/g, '');

            const ua = userAgent.length > 0 ? Bowser.parse(userAgent) : { browser: {}, os: {} };
            const browserVersion =
                typeof ua.browser?.version === 'string' ? ua.browser.version : '';
            const browserMajor = /^(\d+)/.exec(browserVersion)?.[1];

            msgObj.ua = {
                browser: {
                    name: ua.browser?.name ?? '',
                    version: browserVersion,
                    major: browserMajor,
                },
                os: ua.os ?? {},
                ua: userAgent,
            };
        }

        publishToDestinations(msgObj, 'userEvents', {
            mqtt: postUserEventToMQTT,
            influxdb: postUserEventToInfluxdb,
            newRelic: postUserEventToNewRelic,
        });
    } catch (err) {
        await globals.errorTracker.incrementError(
            'UDP_USER_EVENT',
            '',
            { module: 'UDP_USER_EVENTS' },
            err
        );

        logError('USER EVENT: Error processing user activity event', err);
    }
}
