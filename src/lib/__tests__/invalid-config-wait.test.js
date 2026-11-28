import { jest, describe, expect, test, afterEach } from '@jest/globals';

import { howToStop, waitWithInvalidConfig } from '../invalid-config-wait.js';

describe('howToStop', () => {
    test('names docker stop in a container', () => {
        expect(howToStop({ INVOCATION_ID: 'abc' }, true, false)).toContain('docker stop');
    });

    test('names systemctl stop under systemd', () => {
        // systemd sets INVOCATION_ID for every process of a service it starts.
        expect(howToStop({ INVOCATION_ID: 'abc' }, false, false)).toContain('systemctl stop');
    });

    test('names Ctrl+C in a terminal, even where the terminal passes INVOCATION_ID on', () => {
        // Terminal emulators that run as systemd user services, such as gnome-terminal-server,
        // hand INVOCATION_ID to every shell they start.
        expect(howToStop({ INVOCATION_ID: 'abc' }, false, true)).toContain('Ctrl+C');
    });

    test('names Ctrl+C otherwise', () => {
        expect(howToStop({}, false, false)).toBe(
            'To stop it, press Ctrl+C, or stop the service that started it.'
        );
    });
});

describe('waitWithInvalidConfig', () => {
    let timer;

    afterEach(() => {
        clearInterval(timer);
    });

    test('says why it is still running and how to stop it, and keeps the process alive', () => {
        const logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };
        const globals = { logger, configErrors: [{}, {}] };

        timer = waitWithInvalidConfig(globals, { env: {}, inDocker: false });

        expect(logger.error).toHaveBeenCalledWith(
            'MAIN: The config is not valid (2 problems, listed above), so Butler SOS has started none of its services.'
        );
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('because --on-invalid-config is set to wait')
        );
        expect(logger.warn).toHaveBeenCalledWith(
            'MAIN: To stop it, press Ctrl+C, or stop the service that started it.'
        );
        // The timer is what keeps the event loop, and so the process, alive.
        expect(timer.hasRef()).toBe(true);
    });

    test('counts one problem in the singular, and asks globals whether it runs in Docker', () => {
        const logger = { error: jest.fn(), warn: jest.fn() };
        const globals = { logger, configErrors: [{}], isRunningInDocker: () => true };

        timer = waitWithInvalidConfig(globals, { env: {} });

        expect(logger.error.mock.calls[0][0]).toContain('(1 problem, listed above)');
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('docker stop'));
    });
});
