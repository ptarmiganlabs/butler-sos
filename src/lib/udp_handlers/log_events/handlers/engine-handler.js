/**
 * Handler for qseow-engine log events
 */

import globals from '../../../../globals.js';
import {
    uuidRegex,
    formatUserFields,
    hashProxySessionIdPart,
    readIsoTimestamp,
    readLocalTimestamp,
} from '../utils/common-utils.js';
import { readEventFields } from '../utils/event-fields.js';
import { sanitizeField } from '../../../udp-queue-manager.js';
import { hashSessionId } from '../../../session-id-hash.js';

/**
 * Process engine log events
 *
 * Fields in log messages from engine service:
 * 0:  Message type. Always /qseow-engine/
 * 1:  Row number
 * 2:  ISO8601 formatted timestamp. Example: 20211109T153726.028+0200
 * 3:  Local timezone timestamp. Example: 2021-11-09 15:37:26,028
 * 4:  Log level. Possible values are: WARN, ERROR, FATAL
 * 5:  Hostname where the log event occured
 * 6:  QSEoW subsystem where log event occured
 * 7:  Windows username running the originating QSEoW service. Ex: COMPANYNAME\qlikservice
 * 8:  Message. Can contain single quotes and semicolons.
 * 9:  Proxy session ID (uuid)
 * 10: QSEoW user directory associated with the event
 * 11: QSEoW user id associated with the event
 * 12: Engine timestamp (ISO8601 date)
 * 13: Process ID (uuid)
 * 14: Engine exe version
 * 15: Server started (ISO8601 date)
 * 16: Entry type
 * 17: Session ID (uuid)
 * 18: App ID (uuid)
 *
 * The proxy session ID is replaced by its hash, as it works as the user's session cookie.
 *
 * @param {Array} msgParts - The message parts
 * @returns {object} Processed message object
 */
export function processEngineEvent(msgParts) {
    const fields = readEventFields(msgParts, 'qseow-engine');
    // Everything else is read from fields where the proxy session ID is hashed
    const msg = hashProxySessionIdPart(fields);

    globals.logger.verbose(`LOG EVENT: ${msg[0]}:${msg[5]}:${msg[4]}, ${msg[6]}, Msg: ${msg[8]}`);

    // log_row: numeric
    // ts_iso: ISO8601 date
    // ts_local: ISO8601 date
    // level: string
    // host: string
    // subsystem: string
    // windows_user: string
    // message: string
    // proxy_session_id: hash of a uuid
    // user_directory: string
    // user_id: string
    // engine_ts: ISO8601 date
    // process_id: uuid
    // engine_exe_version: string
    // server_started: ISO8601 date
    // entry_type: string
    // session_id: uuid
    // app_id: uuid
    const msgObj = {
        source: sanitizeField(msg[0], 100),
        log_row:
            Number.isInteger(parseInt(msg[1], 10)) && parseInt(msg[1], 10) > 0
                ? parseInt(msg[1], 10)
                : -1,
        ts_iso: readIsoTimestamp(msg[2]),
        ts_local: readLocalTimestamp(msg[3]),
        level: sanitizeField(msg[4], 20),
        host: sanitizeField(msg[5], 100),
        subsystem: sanitizeField(msg[6], 200),
        windows_user: sanitizeField(msg[7], 100),
        message: sanitizeField(msg[8], 1000),
        proxy_session_id: uuidRegex.test(fields[9]) ? hashSessionId(fields[9]) : '',
        user_directory: sanitizeField(msg[10], 100),
        user_id: sanitizeField(msg[11], 100),
        engine_ts: sanitizeField(msg[12], 50),
        process_id: uuidRegex.test(msg[13]) ? msg[13] : '',
        engine_exe_version: sanitizeField(msg[14], 50),
        server_started: sanitizeField(msg[15], 50),
        entry_type: sanitizeField(msg[16], 50),
        session_id: uuidRegex.test(msg[17]) ? msg[17] : '',
        app_id: uuidRegex.test(msg[18]) ? msg[18] : '',
    };

    formatUserFields(msgObj);

    return msgObj;
}
