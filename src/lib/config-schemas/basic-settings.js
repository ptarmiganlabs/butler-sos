/**
 * Schema definition for Butler SOS basic application settings.
 *
 * This schema covers the fundamental application configuration options:
 * - Log level and file logging settings
 * - Anonymous telemetry settings
 * - System information gathering settings
 * - Crash dump file settings
 *
 * @type {object} JSON Schema object for basic settings validation
 */
export const basicSettingsSchema = {
    logLevel: {
        type: 'string',
        enum: ['error', 'warn', 'info', 'verbose', 'debug', 'silly'],
        transform: ['trim'],
    },
    fileLogging: { type: 'boolean' },
    logDirectory: { type: 'string' },
    /**
     * Reloading the config file while Butler SOS runs.
     *
     * SIGHUP reloads it on Linux and macOS whatever this says, when Butler SOS does not run in a
     * terminal. In a terminal, SIGHUP stops Butler SOS. With `watchFile` true, saving the file
     * reloads it too, on every platform, Windows included. Optional: a config file without this
     * section is not watched.
     */
    configReload: {
        type: 'object',
        properties: {
            watchFile: { type: 'boolean', default: false },
        },
        additionalProperties: false,
    },
    anonTelemetry: { type: 'boolean' },
    /**
     * Crash dump file configuration.
     *
     * When enabled, Butler SOS writes a crash dump file (JSON and/or plain text)
     * when it encounters an unrecoverable error such as an uncaught exception,
     * unhandled promise rejection, or an explicit fatal error.
     *
     * Sensitive config fields (passwords, tokens, IPs, etc.) are never written.
     * Error messages and stack traces are included with best-effort redaction
     * of common secret patterns, but may still contain sensitive data.
     */
    crashFile: {
        type: 'object',
        properties: {
            enable: { type: 'boolean' },
            crashFileDirectory: { type: 'string' },
            crashFileCreateJson: { type: 'boolean' },
            crashFileCreateText: { type: 'boolean' },
        },
        required: ['enable', 'crashFileDirectory', 'crashFileCreateJson', 'crashFileCreateText'],
        additionalProperties: false,
    },
    /**
     * System information gathering configuration.
     *
     * When enabled (default), Butler SOS uses the systeminformation npm package
     * to collect detailed system information. This package executes certain OS commands
     * on Windows that may trigger security alerts in enterprise environments:
     * - `cmd.exe /d /s /c \chcp` (code page information)
     * - `netstat -r` (routing table)
     * - `cmd.exe /d /s /c \echo %COMPUTERNAME%.%USERDNSDOMAIN%` (computer/domain names)
     *
     * Set to false in security-sensitive environments to disable detailed system
     * information gathering and prevent these OS command executions.
     */
    systemInfo: {
        type: 'object',
        properties: {
            enable: { type: 'boolean' },
        },
        required: ['enable'],
        additionalProperties: false,
    },
};
