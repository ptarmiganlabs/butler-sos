/**
 * What Butler SOS does when its config is not valid and it was told to wait rather than exit
 * (`--on-invalid-config wait`): it starts none of its services, says why it is still running and
 * how to stop it, and stays up.
 *
 * Staying up is the point. Under a service manager that restarts a process which exits, such as
 * systemd with `Restart=always` or Docker with `restart: unless-stopped`, an invalid config
 * otherwise becomes a restart loop that repeats the same report every few seconds.
 */

/**
 * Says how to stop Butler SOS, in the terms of whatever started it.
 *
 * @param {object} env - Environment variables, normally process.env. systemd sets
 *     `INVOCATION_ID` for the processes of a service it starts.
 * @param {boolean} inDocker - Whether Butler SOS runs in a Docker container.
 * @param {boolean} [stdinIsTTY] - Whether standard input is a terminal. A service has none, while
 *     a shell in a terminal emulator that runs as a systemd user service inherits `INVOCATION_ID`
 *     from it, so a terminal means Butler SOS was started by hand.
 * @returns {string} One sentence.
 */
export function howToStop(env, inDocker, stdinIsTTY = process.stdin.isTTY === true) {
    if (inDocker) {
        return 'To stop it, stop its container, for example with "docker stop <container name>".';
    }
    if (env.INVOCATION_ID && !stdinIsTTY) {
        return 'To stop it, stop its systemd service, for example with "systemctl stop <service name>".';
    }
    return 'To stop it, press Ctrl+C, or stop the service that started it.';
}

/**
 * Logs why Butler SOS is still running without its services, and keeps the process alive.
 *
 * The problems themselves were printed when the config was checked, as one report. This adds why
 * the process did not exit, and how to stop it. Nothing listens and no timer of Butler SOS's own
 * runs, so without the keep-alive timer the process would end as soon as startup returned.
 * SIGTERM and Ctrl+C still end it the usual way.
 *
 * @param {object} globals - The globals singleton, in the "config not valid" state.
 * @param {object} [options] - Options, for tests.
 * @param {object} [options.env] - Environment variables, normally process.env.
 * @param {boolean} [options.inDocker] - Whether Butler SOS runs in Docker.
 * @param {boolean} [options.stdinIsTTY] - Whether standard input is a terminal.
 * @returns {ReturnType<typeof setInterval>} The keep-alive timer.
 */
export function waitWithInvalidConfig(
    globals,
    {
        env = process.env,
        inDocker = globals.isRunningInDocker?.() === true,
        stdinIsTTY = process.stdin.isTTY === true,
    } = {}
) {
    const count = globals.configErrors?.length ?? 0;
    const problems = count === 1 ? '1 problem' : `${count} problems`;

    globals.logger.error(
        `MAIN: The config is not valid (${problems}, listed above), so Butler SOS has started none of its services.`
    );
    globals.logger.warn(
        'MAIN: Butler SOS is staying up instead of exiting, because --on-invalid-config is set to wait. Fix the config file, then restart Butler SOS.'
    );
    globals.logger.warn(`MAIN: ${howToStop(env, inDocker, stdinIsTTY)}`);

    // The longest delay setInterval takes. The timer only holds the event loop open.
    return setInterval(() => {}, 2_147_483_647);
}
