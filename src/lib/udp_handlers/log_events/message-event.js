import globals from '../../../globals.js';
import { postLogEventToInfluxdb } from '../../influxdb/index.js';
import { postLogEventToNewRelic } from '../../post-to-new-relic.js';
import { postLogEventToMQTT } from '../../post-to-mqtt.js';
import { categoriseLogEvent } from '../../log-event-categorise.js';
import { logError } from '../../log-error.js';
import { sanitizeField } from '../../udp-queue-manager.js';
import { hashSessionIdsInText } from '../../session-id-hash.js';
import { publishToDestinations } from '../utils/event-publisher.js';
import { hashProxySessionIdPart, logMissingFields } from './utils/common-utils.js';
import { FIELDS_IN_EVENT } from './utils/event-fields.js';

// Import handlers for different log event sources
import { processEngineEvent } from './handlers/engine-handler.js';
import { processProxyEvent } from './handlers/proxy-handler.js';
import { processRepositoryEvent } from './handlers/repository-handler.js';
import { processSchedulerEvent } from './handlers/scheduler-handler.js';
import { processQixPerfEvent } from './handlers/qix-perf-handler.js';

/**
 * Handler for UDP messages containing Qlik Sense log events.
 *
 * This function processes incoming UDP messages from Qlik Sense Enterprise on Windows (QSEoW)
 * log events. It supports different log sources:
 * - qseow-engine: Engine service logs
 * - qseow-proxy: Proxy service logs
 * - qseow-repository: Repository service logs
 * - qseow-scheduler: Scheduler service logs
 * - qseow-qix-perf: QIX performance logs
 *
 * Each log event type is processed by a specialized handler function, then categorized
 * (if enabled), and finally forwarded to configured destinations (MQTT, InfluxDB, New Relic).
 * An event that matches a categorisation rule with the action "drop" is counted as received and
 * rejected, but not forwarded.
 *
 * Proxy session IDs work as the users' session cookies, so they are hashed before anything is
 * logged or forwarded: in the texts here, and the proxy session ID field in its handlers.
 *
 * @param {Buffer} message - The raw UDP message buffer containing the log event
 * @param {object} _remote - Information about the remote sender (unused in this handler)
 * @returns {Promise<void>} A promise that resolves when processing is complete
 */
export async function messageEventHandler(message, _remote) {
    try {
        // Parse the message
        const msgParts = hashSessionIdsInText(message.toString()).split(';');

        // The proxy session ID field is hashed for this line, so only when the line is written
        if (globals.logger.isLevelEnabled('silly')) {
            const parts = hashProxySessionIdPart(msgParts, { forLogLine: true });
            globals.logger.silly(`LOG EVENT (raw): ${parts.join(';')}`);
        }

        // Check if any of the log event sources are enabled in the configuration
        if (
            (globals.config.get('Butler-SOS.logEvents.source.engine.enable') === true &&
                msgParts[0].toLowerCase() === '/qseow-engine/') ||
            (globals.config.get('Butler-SOS.logEvents.source.proxy.enable') === true &&
                msgParts[0].toLowerCase() === '/qseow-proxy/') ||
            (globals.config.get('Butler-SOS.logEvents.source.repository.enable') === true &&
                msgParts[0].toLowerCase() === '/qseow-repository/') ||
            (globals.config.get('Butler-SOS.logEvents.source.scheduler.enable') === true &&
                msgParts[0].toLowerCase() === '/qseow-scheduler/') ||
            (globals.config.get('Butler-SOS.logEvents.source.qixPerf.enable') === true &&
                msgParts[0].toLowerCase() === '/qseow-qix-perf/')
        ) {
            // Clean up the first message field (=message source)
            // Remove leading and trailing /
            msgParts[0] = msgParts[0].toLowerCase().replace('/', '');
            msgParts[0] = msgParts[0].replace('/', '');

            logMissingFields(
                'LOG EVENT',
                msgParts[0],
                msgParts.length,
                FIELDS_IN_EVENT[msgParts[0]]
            );

            // Build object based on message source
            let msgObj = {};

            // Process event based on source
            switch (msgParts[0]) {
                case 'qseow-engine':
                    msgObj = processEngineEvent(msgParts);
                    break;
                case 'qseow-proxy':
                    msgObj = processProxyEvent(msgParts);
                    break;
                case 'qseow-repository':
                    msgObj = processRepositoryEvent(msgParts);
                    break;
                case 'qseow-scheduler':
                    msgObj = processSchedulerEvent(msgParts);
                    break;
                case 'qseow-qix-perf':
                    msgObj = await processQixPerfEvent(msgParts);
                    // If null is returned, it means the event should be skipped
                    if (msgObj === null) {
                        return;
                    }
                    break;
                default:
                    globals.logger.warn(`LOG EVENT: Unknown source: ${msgParts[0]}`);

                    // Count it as unknown, if events are counted
                    await globals.udpEvents?.addLogEvent({
                        source: 'Unknown',
                        host: 'Unknown',
                        subsystem: 'Unknown',
                    });

                    return;
            }

            // Add counter for received log events
            // There are only counters if events are counted
            if (globals.udpEvents) {
                globals.logger.debug(
                    `LOG EVENT: Received message that is a recognised log event: ${msgParts[0]}`
                );

                await globals.udpEvents.addLogEvent({
                    source: msgObj.source,
                    host: msgObj.host,
                    subsystem: msgObj.subsystem,
                });
            }

            // If message parsing was done and categorisation is enabled, categorise the log event
            if (
                Object.keys(msgObj).length !== 0 &&
                globals.config.get('Butler-SOS.logEvents.categorise.enable') === true
            ) {
                // Categorise the log event based on the message content, according to rules in the config file
                const categoryResult = categoriseLogEvent(msgObj.level, msgObj.message);
                globals.logger.debug(
                    `LOG EVENT: Categorised log event as ${JSON.stringify(categoryResult)}`
                );

                // A rule says that this event should not go any further
                if (categoryResult?.actionTaken === 'dropped') {
                    globals.logger.debug(
                        `LOG EVENT: Dropped a log event from ${msgObj.source}, as it matches a categorisation rule with the action "drop"`
                    );

                    // Count it as rejected, if rejected events are counted. Not performance events:
                    // their counts say what the performance monitor's own filters leave out.
                    if (msgObj.source !== 'qseow-qix-perf') {
                        await globals.rejectedEvents?.addRejectedLogEvent({
                            source: msgObj.source,
                        });
                    }

                    return;
                }

                // Add the categories to the log event object. There is no result if the event could
                // not be categorised, which is already logged. The event is still sent on.
                msgObj.category = categoryResult?.category ?? [];
            }

            globals.logger.debug(`LOG EVENT (json): ${JSON.stringify(msgObj, null, 2)}`);

            publishToDestinations(msgObj, 'logEvents', {
                mqtt: postLogEventToMQTT,
                influxdb: postLogEventToInfluxdb,
                newRelic: postLogEventToNewRelic,
            });
        } else {
            // Always emit a WARN when the message type is not recognized, including a
            // sanitized preview of the first 25 chars of the raw message so operators
            // can see what strange/unexpected payload is arriving.
            const sanitizedPreview = sanitizeField(msgParts.join(';'), 25);
            globals.logger.warn(
                `LOG EVENT: Log event source not recognized or not enabled. First 25 chars: "${sanitizedPreview}"`
            );

            globals.logger.debug(
                `LOG EVENT: Log event source not recognized or not enabled in configuration, skipping message: ${msgParts[0]}`
            );

            // Count the event, if events are counted. An event from a source that is turned off is
            // laid out as when it is on. For other senders there is no layout to go by.
            const source = msgParts[0].toLowerCase().replace('/', '').replace('/', '');
            const unknownSource = !Object.hasOwn(FIELDS_IN_EVENT, source);
            await globals.udpEvents?.addLogEvent(
                {
                    source,
                    host: unknownSource ? msgParts[1] : msgParts[5],
                    subsystem: unknownSource ? msgParts[5] : msgParts[6],
                },
                { unknownSource }
            );
        }
    } catch (err) {
        await globals.errorTracker.incrementError(
            'UDP_LOG_EVENT',
            '',
            { module: 'UDP_LOG_EVENTS' },
            err
        );

        logError('LOG EVENT: Error handling message', err);
    }
}
