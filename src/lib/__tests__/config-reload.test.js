import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.unstable_mockModule('../../globals.js', () => ({ default: {} }));
jest.unstable_mockModule('../globals/config-loader.js', () => ({
    loadConfigForReload: jest.fn(),
}));

const {
    createConfigReloader,
    diffConfig,
    registerConfigReload,
    RELOAD_SIGNAL,
    startConfigFileWatch,
    stopConfigFileWatch,
} = await import('../config-reload.js');

/**
 * A logger whose calls can be checked.
 *
 * @returns {object} The logger.
 */
const fakeLogger = () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    verbose: jest.fn(),
});

/**
 * A deep copy of a config, made in the test's own realm, as node-config makes it in the app's.
 *
 * @param {object} config - The config.
 * @returns {object} The copy.
 */
const clone = (config) => JSON.parse(JSON.stringify(config));

/**
 * Waits until a check passes, or fails the test when it has not after a while.
 *
 * @param {() => boolean} check - The check.
 * @param {number} [timeoutMs] - How long to wait.
 * @returns {Promise<void>}
 */
const waitFor = async (check, timeoutMs = 3000) => {
    const end = Date.now() + timeoutMs;
    while (!check()) {
        if (Date.now() > end) {
            throw new Error('The condition was not met in time.');
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
};

describe('diffConfig', () => {
    test('finds no change between equal configs', () => {
        const config = { 'Butler-SOS': { logLevel: 'info', list: [1, 2], nested: { a: 1 } } };
        expect(diffConfig(config, clone(config))).toEqual([]);
    });

    test('names each changed, added and removed setting by its path, in order', () => {
        const current = { 'Butler-SOS': { logLevel: 'info', removed: true, deep: { a: 1, b: 2 } } };
        const next = { 'Butler-SOS': { logLevel: 'debug', added: 1, deep: { a: 1, b: 3 } } };
        expect(diffConfig(current, next)).toEqual([
            'Butler-SOS.added',
            'Butler-SOS.deep.b',
            'Butler-SOS.logLevel',
            'Butler-SOS.removed',
        ]);
    });

    test('counts a list that differs in any way as one changed setting', () => {
        const current = { s: { servers: [{ host: 'a' }, { host: 'b' }] } };
        const next = { s: { servers: [{ host: 'a' }, { host: 'c' }] } };
        expect(diffConfig(current, next)).toEqual(['s.servers']);
    });

    test('counts a section that became a value as one changed setting', () => {
        expect(diffConfig({ s: { a: 1 } }, { s: null })).toEqual(['s']);
    });
});

describe('createConfigReloader', () => {
    let settings;
    let load;
    let stopHandler;
    let startServices;
    let startFailed;

    /**
     * A reloader with the fakes, its services not started yet.
     *
     * @returns {object} The reloader.
     */
    const reloaderWithFakes = () =>
        createConfigReloader({ stopHandler, startServices, settings, load, startFailed });

    /**
     * A reloader with the fakes, its services started.
     *
     * @returns {object} The reloader.
     */
    const startedReloader = () => {
        const reloader = reloaderWithFakes();
        reloader.servicesStarted();
        return reloader;
    };

    beforeEach(() => {
        settings = {
            logger: fakeLogger(),
            configFile: undefined,
            config: { 'Butler-SOS': { logLevel: 'info', secret: 'old-secret' } },
            applyReloadedConfig: jest.fn(async () => {}),
        };
        load = jest.fn(async () => ({
            config: { 'Butler-SOS': { logLevel: 'debug', secret: 'new-secret' } },
            problems: [],
        }));
        stopHandler = {
            restart: jest.fn(async (startAgain) => {
                await startAgain();
                return { outcome: 'restarted', clean: true };
            }),
        };
        startServices = jest.fn(async () => {});
        startFailed = jest.fn(async () => {});
    });

    test('does a reload asked for while Butler SOS starts once it has started', async () => {
        const reloader = reloaderWithFakes();

        await expect(reloader.reload('SIGHUP')).resolves.toBe('starting');
        expect(load).not.toHaveBeenCalled();
        expect(settings.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('while Butler SOS is still starting')
        );

        reloader.servicesStarted();
        await waitFor(() => startServices.mock.calls.length === 1);
        expect(load).toHaveBeenCalledTimes(1);
    });

    test('takes no reload while Butler SOS waits for a valid config', async () => {
        settings.configValid = false;
        const reloader = startedReloader();

        await expect(reloader.reload('SIGHUP')).resolves.toBe('waiting');
        expect(load).not.toHaveBeenCalled();
        expect(settings.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('waiting for a valid config')
        );
    });

    test('keeps running on the config it has when the reloaded one is not valid', async () => {
        load.mockResolvedValue({
            problems: [{ path: 'Butler-SOS.logLevel', message: 'must be one of the levels' }],
        });

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('invalid');
        expect(stopHandler.restart).not.toHaveBeenCalled();
        const [line] = settings.logger.error.mock.calls[0];
        expect(line).toContain('Butler-SOS.logLevel');
        expect(line).toContain('Until then Butler SOS keeps running on the config it has.');
    });

    test('logs what loading the config says at verbose, as startup logged it at info already', async () => {
        load.mockImplementation(async (_settings, log) => {
            log.info('MAIN: Treating 2 empty config setting(s) as empty lists: a, b');
            log.warn('MAIN: a setting was out of range');
            return { config: clone(settings.config), problems: [] };
        });

        await startedReloader().reload('SIGHUP');

        expect(settings.logger.verbose).toHaveBeenCalledWith(
            'MAIN: Treating 2 empty config setting(s) as empty lists: a, b'
        );
        expect(settings.logger.warn).toHaveBeenCalledWith('MAIN: a setting was out of range');
    });

    test('restarts nothing when no setting has changed', async () => {
        load.mockResolvedValue({ config: clone(settings.config), problems: [] });

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('unchanged');
        expect(stopHandler.restart).not.toHaveBeenCalled();
        expect(settings.logger.info).toHaveBeenCalledWith(
            'CONFIG RELOAD: No setting has changed, so nothing is restarted.'
        );
    });

    test('restarts the services on the reloaded config when a setting has changed', async () => {
        const next = { 'Butler-SOS': { logLevel: 'debug', secret: 'new-secret' } };
        load.mockResolvedValue({ config: next, problems: [] });
        const order = [];
        settings.applyReloadedConfig.mockImplementation(async () => order.push('apply'));
        startServices.mockImplementation(async () => order.push('start'));

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('reloaded');
        expect(settings.applyReloadedConfig).toHaveBeenCalledWith(next);
        expect(startServices).toHaveBeenCalledWith({
            changedSettings: ['Butler-SOS.logLevel', 'Butler-SOS.secret'],
        });
        expect(order).toEqual(['apply', 'start']);
        expect(settings.logger.info).toHaveBeenCalledWith(
            'CONFIG RELOAD: Done. Butler SOS runs on the reloaded config.'
        );
    });

    test('logs the names of changed settings but never their values', async () => {
        await startedReloader().reload('SIGHUP');

        const logged = settings.logger.info.mock.calls.map(([line]) => line).join('\n');
        expect(logged).toContain('Butler-SOS.secret');
        expect(logged).not.toContain('old-secret');
        expect(logged).not.toContain('new-secret');
    });

    test('warns when not every stop step finished', async () => {
        stopHandler.restart.mockImplementation(async (startAgain) => {
            await startAgain();
            return { outcome: 'restarted', clean: false };
        });

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('reloaded');
        expect(settings.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Not every stop step finished')
        );
    });

    test('reports a restart that Butler SOS refused because it is stopping', async () => {
        stopHandler.restart.mockResolvedValue({ outcome: 'refused' });

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('refused');
        expect(settings.applyReloadedConfig).not.toHaveBeenCalled();
    });

    test('starts nothing again when Butler SOS began to stop during the restart', async () => {
        stopHandler.restart.mockResolvedValue({ outcome: 'stopping', clean: true });

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('stopping');
        expect(startServices).not.toHaveBeenCalled();
        expect(settings.logger.warn).not.toHaveBeenCalled();
    });

    test('warns when not every stop step finished before a stop began', async () => {
        stopHandler.restart.mockResolvedValue({ outcome: 'stopping', clean: false });

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('stopping');
        expect(settings.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Not every stop step finished')
        );
    });

    test('ends Butler SOS when its services fail to start again, as at startup', async () => {
        const err = new Error('port in use');
        startServices.mockRejectedValue(err);

        await expect(startedReloader().reload('SIGHUP')).resolves.toBe('failed');
        const [line] = settings.logger.error.mock.calls[0];
        expect(line).toContain('port in use');
        expect(line).toContain('Butler SOS exits, as it would at startup.');
        expect(startFailed).toHaveBeenCalledWith(err);
    });

    test('logs an error it did not expect, keeps the config, and takes the next reload', async () => {
        load.mockRejectedValueOnce(new Error('unreadable'));
        load.mockResolvedValue({ config: clone(settings.config), problems: [] });
        const reloader = startedReloader();

        await expect(reloader.reload('SIGHUP')).resolves.toBe('failed');
        expect(settings.logger.error).toHaveBeenCalledWith(
            'CONFIG RELOAD: Reloading the config failed: unreadable. Butler SOS keeps running on the config it has.'
        );
        expect(stopHandler.restart).not.toHaveBeenCalled();

        await expect(reloader.reload('SIGHUP')).resolves.toBe('unchanged');
        expect(load).toHaveBeenCalledTimes(2);
    });

    test('runs one reload at a time, and follows it with one more for what came meanwhile', async () => {
        let release;
        load.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    release = () => resolve({ config: clone(settings.config), problems: [] });
                })
        );
        load.mockResolvedValue({ config: clone(settings.config), problems: [] });
        const reloader = startedReloader();

        const first = reloader.reload('SIGHUP');
        const second = reloader.reload('the config file changed');
        const third = reloader.reload('SIGHUP');
        await waitFor(() => release !== undefined);
        expect(load).toHaveBeenCalledTimes(1);
        release();

        await expect(Promise.all([first, second, third])).resolves.toEqual([
            'unchanged',
            'unchanged',
            'unchanged',
        ]);
        expect(load).toHaveBeenCalledTimes(2);
    });

    test('takes a new reload once the last one has finished', async () => {
        load.mockResolvedValue({ config: clone(settings.config), problems: [] });
        const reloader = startedReloader();

        await reloader.reload('SIGHUP');
        await reloader.reload('SIGHUP');
        expect(load).toHaveBeenCalledTimes(2);
    });
});

describe('registerConfigReload', () => {
    /**
     * The fakes a reloader needs, which never get to reload anything here.
     *
     * @returns {object} The fakes.
     */
    const deps = () => ({
        stopHandler: { restart: jest.fn(), stop: jest.fn(async () => {}) },
        startServices: jest.fn(),
        settings: { logger: fakeLogger() },
        load: jest.fn(),
        startFailed: jest.fn(),
    });

    test('asks for a reload on SIGHUP, outside a terminal', async () => {
        const proc = new EventEmitter();
        const settingsDeps = deps();
        registerConfigReload({
            proc,
            platform: 'linux',
            inTerminal: () => false,
            ...settingsDeps,
        });

        proc.emit(RELOAD_SIGNAL);
        await waitFor(() => settingsDeps.settings.logger.info.mock.calls.length > 0);
        expect(settingsDeps.settings.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('(SIGHUP)')
        );
        expect(settingsDeps.stopHandler.stop).not.toHaveBeenCalled();
    });

    test('stops Butler SOS on SIGHUP in a terminal, which closing the terminal sends', async () => {
        const proc = new EventEmitter();
        const settingsDeps = deps();
        const reloader = registerConfigReload({
            proc,
            platform: 'linux',
            inTerminal: () => true,
            ...settingsDeps,
        });
        reloader.servicesStarted();

        proc.emit(RELOAD_SIGNAL);

        expect(settingsDeps.stopHandler.stop).toHaveBeenCalledWith('SIGHUP');
        expect(settingsDeps.settings.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('Butler SOS stops rather than reloading its config')
        );
        await new Promise((resolve) => setImmediate(resolve));
        expect(settingsDeps.load).not.toHaveBeenCalled();
    });

    test('exits 1 when stopping on SIGHUP in a terminal fails', async () => {
        const proc = Object.assign(new EventEmitter(), { exit: jest.fn() });
        const settingsDeps = deps();
        settingsDeps.stopHandler.stop.mockRejectedValue(new Error('stop failed'));
        registerConfigReload({ proc, platform: 'linux', inTerminal: () => true, ...settingsDeps });

        proc.emit(RELOAD_SIGNAL);

        await waitFor(() => proc.exit.mock.calls.length > 0);
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('listens for no signal on Windows', () => {
        const proc = new EventEmitter();
        registerConfigReload({ proc, platform: 'win32', ...deps() });

        expect(proc.listenerCount(RELOAD_SIGNAL)).toBe(0);
    });
});

describe('startConfigFileWatch', () => {
    const watchOptions = { intervalMs: 20, settleMs: 20 };
    let dir;
    let file;
    let settings;
    let load;

    /**
     * Settings for a watch of the temporary config file.
     *
     * @param {boolean|undefined} watchFile - Butler-SOS.configReload.watchFile.
     * @returns {object} The settings.
     */
    const settingsWith = (watchFile) => ({
        logger: fakeLogger(),
        configFile: file,
        // get() and has() are hidden, as node-config hides them, so that they are no settings.
        config: Object.defineProperties(
            { 'Butler-SOS': { logLevel: 'info' } },
            {
                has: {
                    value: (key) =>
                        key === 'Butler-SOS.configReload.watchFile' && watchFile !== undefined,
                },
                get: { value: () => watchFile },
            }
        ),
        applyReloadedConfig: jest.fn(),
    });

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-config-reload-'));
        file = path.join(dir, 'production.yaml');
        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: info\n');
        settings = settingsWith(true);
        load = jest.fn(async () => ({
            config: { 'Butler-SOS': { logLevel: 'info' } },
            problems: [],
        }));
        const reloader = registerConfigReload({
            proc: new EventEmitter(),
            platform: 'linux',
            inTerminal: () => false,
            stopHandler: { restart: jest.fn() },
            startServices: jest.fn(),
            settings,
            load,
        });
        reloader.servicesStarted();
    });

    afterEach(() => {
        stopConfigFileWatch();
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('asks for a reload when the file has changed and settled', async () => {
        startConfigFileWatch(settings, watchOptions);
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(load).not.toHaveBeenCalled();

        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: debug\n');
        await waitFor(() => load.mock.calls.length === 1);
        expect(settings.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('(the config file changed)')
        );
    });

    test('asks for no reload when the file is saved with the same content', async () => {
        startConfigFileWatch(settings, watchOptions);
        await new Promise((resolve) => setTimeout(resolve, 60));

        const later = new Date(Date.now() + 5000);
        fs.utimesSync(file, later, later);
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(load).not.toHaveBeenCalled();
    });

    test('asks for a reload at once for a change made while it was not watching', async () => {
        settings.configFileFingerprint = 'the file as it was last loaded';

        startConfigFileWatch(settings, watchOptions);
        await waitFor(() => load.mock.calls.length === 1);
        expect(settings.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('(the config file changed)')
        );
    });

    test('reloads a change made while Butler SOS started once it has started', async () => {
        settings.configFileFingerprint = 'the file as it was when startup read it';
        // Butler SOS is still starting, as when a variant build's afterStart step is still running.
        const reloader = registerConfigReload({
            proc: new EventEmitter(),
            platform: 'linux',
            inTerminal: () => false,
            stopHandler: { restart: jest.fn() },
            startServices: jest.fn(),
            settings,
            load,
        });

        startConfigFileWatch(settings, watchOptions);
        await waitFor(() => settings.logger.info.mock.calls.length > 0);
        expect(settings.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('while Butler SOS is still starting')
        );
        expect(load).not.toHaveBeenCalled();

        reloader.servicesStarted();
        await waitFor(() => load.mock.calls.length === 1);
    });

    test('watches nothing when watching the file is turned off', async () => {
        settings = settingsWith(false);
        settings.configFileFingerprint = 'the file as it was last loaded';

        startConfigFileWatch(settings, watchOptions);
        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: debug\n');
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(load).not.toHaveBeenCalled();
    });

    test('watches nothing when the setting is missing', async () => {
        settings = settingsWith(undefined);
        settings.configFileFingerprint = 'the file as it was last loaded';

        startConfigFileWatch(settings, watchOptions);
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(load).not.toHaveBeenCalled();
    });

    test('asks for no reload once the watch has stopped', async () => {
        startConfigFileWatch(settings, watchOptions);
        await new Promise((resolve) => setTimeout(resolve, 60));
        stopConfigFileWatch();

        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: debug\n');
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(load).not.toHaveBeenCalled();
    });
});
