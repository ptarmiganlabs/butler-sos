import dgram from 'dgram';
import { UdpQueueManager } from '../udp-queue-manager.js';
import { UdpEvents } from '../udp-event.js';
import { ErrorTracker, setupErrorCounterReset } from '../error-tracker.js';

/**
 * Initializes UDP servers, queue managers, and error tracking.
 *
 * @param {object} settings - The settings object to populate
 * @param {object} [options] - Options.
 * @param {boolean} [options.keepErrorTracker] - Keeps the error tracker there is, with the day's
 *     counts, as a config reload does. Its daily reset is started again either way.
 */
export function initUdp(settings, { keepErrorTracker = false } = {}) {
    // ------------------------------------
    // User activity UDP server
    settings.udpServerUserActivity = {};

    try {
        settings.udpServerUserActivity.host = settings.config.get(
            'Butler-SOS.userEvents.udpServerConfig.serverHost'
        );

        // Prepare to listen on port X for incoming UDP connections regarding user activity events
        settings.udpServerUserActivity.socket = dgram.createSocket({
            type: 'udp4',
            reuseAddr: false,
        });

        settings.udpServerUserActivity.portUserActivity = settings.config.get(
            'Butler-SOS.userEvents.udpServerConfig.portUserActivityEvents'
        );

        // Source validation settings
        settings.udpServerUserActivity.enableSourceValidation = settings.config.get(
            'Butler-SOS.userEvents.udpServerConfig.enableSourceValidation'
        );
        settings.udpServerUserActivity.allowedSourcesConfig =
            settings.config.get('Butler-SOS.userEvents.udpServerConfig.allowedSources') || [];
        settings.udpServerUserActivity.allowedIPs = []; // Populated after DNS resolution at startup
    } catch (err) {
        settings.logger.error(
            `CONFIG: Setting up UDP user activity listener: ${settings.getErrorMessage(err)}`
        );
    }

    // ------------------------------------
    // Log events UDP server
    settings.udpServerLogEvents = {};

    try {
        settings.udpServerLogEvents.host = settings.config.get(
            'Butler-SOS.logEvents.udpServerConfig.serverHost'
        );

        // Prepare to listen on port X for incoming UDP connections regarding user activity events
        settings.udpServerLogEvents.socket = dgram.createSocket({
            type: 'udp4',
            reuseAddr: false,
        });

        settings.udpServerLogEvents.port = settings.config.get(
            'Butler-SOS.logEvents.udpServerConfig.portLogEvents'
        );

        // Source validation settings
        settings.udpServerLogEvents.enableSourceValidation = settings.config.get(
            'Butler-SOS.logEvents.udpServerConfig.enableSourceValidation'
        );
        settings.udpServerLogEvents.allowedSourcesConfig =
            settings.config.get('Butler-SOS.logEvents.udpServerConfig.allowedSources') || [];
        settings.udpServerLogEvents.allowedIPs = []; // Populated after DNS resolution at startup
    } catch (err) {
        settings.logger.error(
            `CONFIG: Setting up UDP log events listener: ${settings.getErrorMessage(err)}`
        );
    }

    // ------------------------------------
    // Initialize UDP queue managers
    try {
        // User activity queue manager
        const userActivityQueueConfig = {
            messageQueue: settings.config.get('Butler-SOS.userEvents.udpServerConfig.messageQueue'),
            rateLimit: settings.config.get('Butler-SOS.userEvents.udpServerConfig.rateLimit'),
            maxMessageSize: settings.config.get(
                'Butler-SOS.userEvents.udpServerConfig.maxMessageSize'
            ),
        };
        settings.udpQueueManagerUserActivity = new UdpQueueManager(
            userActivityQueueConfig,
            settings.logger,
            'user_events'
        );

        // Log events queue manager
        const logEventsQueueConfig = {
            messageQueue: settings.config.get('Butler-SOS.logEvents.udpServerConfig.messageQueue'),
            rateLimit: settings.config.get('Butler-SOS.logEvents.udpServerConfig.rateLimit'),
            maxMessageSize: settings.config.get(
                'Butler-SOS.logEvents.udpServerConfig.maxMessageSize'
            ),
        };
        settings.udpQueueManagerLogEvents = new UdpQueueManager(
            logEventsQueueConfig,
            settings.logger,
            'log_events'
        );

        // Audit events queue manager (HTTP ingest)
        settings.auditEventsQueueManager = null;
        if (
            settings.config.has('Butler-SOS.auditEvents.enable') &&
            settings.config.get('Butler-SOS.auditEvents.enable') === true
        ) {
            const auditEventsQueueConfig = {
                messageQueue: settings.config.get('Butler-SOS.auditEvents.queue.messageQueue'),
                rateLimit: settings.config.get('Butler-SOS.auditEvents.queue.rateLimit'),
            };
            settings.auditEventsQueueManager = new UdpQueueManager(
                auditEventsQueueConfig,
                settings.logger,
                'audit_events'
            );
        }

        settings.logger.info('CONFIG: UDP queue managers initialized');
    } catch (err) {
        settings.logger.error(
            `CONFIG: Error initializing UDP queue managers: ${settings.getErrorMessage(err)}`
        );
    }

    // ------------------------------------
    // Count events, if the counts can be stored: nothing else reads them, or clears them. Without
    // counters no event is counted, and no timer is started to store the counts.
    /**
     * Whether a setting is on.
     *
     * @param {string} setting - The setting, as a dotted path
     * @returns {boolean} True when it is on
     */
    const isOn = (setting) => settings.config.get(setting) === true;
    const storeCounts = [
        'Butler-SOS.influxdbConfig.enable',
        'Butler-SOS.qlikSenseEvents.influxdb.enable',
    ];
    const countEvents = [...storeCounts, 'Butler-SOS.qlikSenseEvents.eventCount.enable'];
    const countRejected = [...storeCounts, 'Butler-SOS.qlikSenseEvents.rejectedEventCount.enable'];

    // User events and log events
    settings.udpEvents = countEvents.every(isOn) ? new UdpEvents(settings.logger) : null;

    // Rejected log events
    settings.rejectedEvents = countRejected.every(isOn) ? new UdpEvents(settings.logger) : null;

    // Rejected performance events are counted with the other rejected events, so tracking them does
    // nothing on its own. Say so once here, rather than for every event.
    const perfMonitor = 'Butler-SOS.logEvents.enginePerformanceMonitor';
    const trackRejected = `${perfMonitor}.trackRejectedEvents.enable`;
    if (!settings.rejectedEvents && isOn(`${perfMonitor}.enable`) && isOn(trackRejected)) {
        const off = countRejected.filter((setting) => !isOn(setting));
        settings.logger.warn(
            `CONFIG: Rejected performance events are not counted. ${trackRejected} is on, but also needs ${off.join(' and ')} to be on.`
        );
    }

    // ------------------------------------
    // Track API error counts
    if (!keepErrorTracker || !settings.errorTracker) {
        settings.errorTracker = new ErrorTracker(settings.logger);
        settings.logger.info('ERROR TRACKER: Initialized error tracking with daily UTC reset');
    }

    // Setup midnight UTC reset timer for error counters
    setupErrorCounterReset();
}

/**
 * Closes a UDP socket. A socket that is already closed counts as closed.
 *
 * @param {object} [socket] - The socket, from `dgram.createSocket()`.
 * @returns {Promise<void>} Resolves when the socket has closed.
 */
function closeSocket(socket) {
    return new Promise((resolve) => {
        if (!socket) {
            resolve();
            return;
        }
        try {
            socket.close(() => resolve());
        } catch {
            // ERR_SOCKET_DGRAM_NOT_RUNNING: closed already.
            resolve();
        }
    });
}

/**
 * Closes the UDP servers for user events and log events, so that no new event comes in.
 * Events that had arrived are still in their queues, and are processed there.
 *
 * @param {object} settings - The settings object, with the UDP servers on it.
 * @returns {Promise<void>} Resolves when both servers have closed.
 */
export async function stopUdpServers(settings) {
    await Promise.all([
        closeSocket(settings.udpServerUserActivity?.socket),
        closeSocket(settings.udpServerLogEvents?.socket),
    ]);
}

/**
 * Waits until the user event, log event and audit event queues have processed every event in
 * them. Called once the UDP servers and the audit events API have stopped taking in events.
 *
 * @param {object} settings - The settings object, with the queue managers on it.
 * @returns {Promise<void>} Resolves when every queue is empty.
 */
export async function drainEventQueues(settings) {
    await Promise.all(
        [
            settings.udpQueueManagerUserActivity,
            settings.udpQueueManagerLogEvents,
            settings.auditEventsQueueManager,
        ]
            .filter((queueManager) => typeof queueManager?.drain === 'function')
            .map((queueManager) => queueManager.drain())
    );
}
