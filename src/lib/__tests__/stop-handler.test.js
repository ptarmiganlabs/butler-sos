import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { EventEmitter } from 'node:events';

import { addStopStep, clearStopSteps, registerStopHandler } from '../stop-handler.js';

/**
 * A process to stop: it records signal handlers, exits and what was written.
 *
 * @returns {object} The process.
 */
function fakeProcess() {
    const proc = new EventEmitter();
    proc.exit = jest.fn();
    const stream = { write: jest.fn((_text, done) => done?.()) };
    proc.stdout = stream;
    proc.stderr = stream;
    return proc;
}

/**
 * A logger that keeps its lines.
 *
 * @returns {object} The logger, with `lines`.
 */
function fakeLogger() {
    const lines = [];
    return {
        lines,
        info: (line) => lines.push(`info ${line}`),
        warn: (line) => lines.push(`warn ${line}`),
        error: (line) => lines.push(`error ${line}`),
    };
}

/**
 * Waits until the process has been told to exit.
 *
 * @param {object} proc - The fake process.
 * @returns {Promise<void>} Resolves once it has.
 */
const exited = (proc) =>
    new Promise((resolve) => {
        const check = () => (proc.exit.mock.calls.length > 0 ? resolve() : setImmediate(check));
        check();
    });

const handlers = [];

afterEach(() => {
    handlers.splice(0).forEach((handler) => handler.remove());
    clearStopSteps();
});

/**
 * Registers a stop handler on a fake process, with a fake logger.
 *
 * @param {object} [options] - For registerStopHandler.
 * @returns {{ proc: object, logger: object, handler: object }} The three.
 */
function setUp(options = {}) {
    const proc = fakeProcess();
    const logger = fakeLogger();
    const handler = registerStopHandler({ proc, ...options });
    handler.useLogger(logger);
    handlers.push(handler);
    return { proc, logger, handler };
}

describe('registerStopHandler', () => {
    test.each(['SIGINT', 'SIGTERM'])(
        'logs the stop and a clean stop, and exits 0, on %s',
        async (signal) => {
            const { proc, logger } = setUp();

            proc.emit(signal, signal);
            await exited(proc);

            expect(logger.lines).toEqual([
                `info MAIN: Received ${signal}. Butler SOS is stopping.`,
                'info MAIN: Butler SOS stopped cleanly.',
            ]);
            expect(proc.exit).toHaveBeenCalledWith(0);
        }
    );

    test('lets the log drain before it exits', async () => {
        const { proc } = setUp();
        let drained = false;
        proc.stdout = {
            write: (_text, done) =>
                setTimeout(() => {
                    drained = true;
                    done();
                }, 20),
        };
        proc.exit.mockImplementation(() => expect(drained).toBe(true));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);
    });

    test('waits for the log file to be written before it exits, so it ends with the stop', async () => {
        const { proc, logger, handler } = setUp();
        let fileClosed = false;
        const file = new EventEmitter();
        file.close = () =>
            setTimeout(() => {
                fileClosed = true;
                file.emit('finish');
            }, 20);
        const consoleTransport = new EventEmitter();
        const removed = [];
        handler.useLogger({
            ...logger,
            transports: [consoleTransport, file],
            remove: (transport) => {
                removed.push(transport);
                transport.close();
            },
        });
        proc.exit.mockImplementation(() => expect(fileClosed).toBe(true));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(proc.exit).toHaveBeenCalledWith(0);
        // The console stays, so a line logged in the moment before the exit still has somewhere
        // to go, rather than making winston warn that it has no transports.
        expect(removed).toEqual([file]);
    });

    test.each([
        ['SIGINT', 130],
        ['SIGTERM', 143],
    ])(
        'counts a %s before startup has finished as an interruption, and exits %i, so an interrupted --check-config never exits 0',
        async (signal, code) => {
            const proc = fakeProcess();
            const handler = registerStopHandler({ proc });
            handlers.push(handler);
            const info = jest.spyOn(console, 'info').mockImplementation(() => {});
            const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

            proc.emit(signal, signal);
            await exited(proc);

            expect(info).toHaveBeenCalledWith(`MAIN: Received ${signal}. Butler SOS is stopping.`);
            expect(warn).toHaveBeenCalledWith(
                'MAIN: Butler SOS stopped before it had finished starting.'
            );
            expect(proc.exit).toHaveBeenCalledWith(code);
            info.mockRestore();
            warn.mockRestore();
        }
    );

    test('runs the stop steps in the order they were added, before the clean stop', async () => {
        const { proc, logger } = setUp();
        addStopStep('first', () => logger.info('step 1'));
        addStopStep('second', async () => logger.info('step 2'));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines.slice(1)).toEqual([
            'info step 1',
            'info step 2',
            'info MAIN: Butler SOS stopped cleanly.',
        ]);
        expect(proc.exit).toHaveBeenCalledWith(0);
    });

    test('carries on past a stop step that fails, and exits 1', async () => {
        const { proc, logger } = setUp();
        addStopStep('flush', () => {
            throw new Error('disk full');
        });
        addStopStep('close', () => logger.info('closed'));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines).toContain('error MAIN: Stop step "flush" failed: disk full');
        expect(logger.lines).toContain('info closed');
        expect(logger.lines.at(-1)).toBe(
            'warn MAIN: Butler SOS stopped, but not every stop step finished.'
        );
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('exits anyway when stopping takes longer than its deadline', async () => {
        const { proc, logger } = setUp({ deadlineMs: 20 });
        addStopStep('hang', () => new Promise(() => {}));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines).toContain(
            'warn MAIN: Stopping took too long, at "hang". Exiting anyway.'
        );
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('gives up on a step that goes over its own time limit, and runs the next one', async () => {
        const { proc, logger } = setUp({ deadlineMs: 5_000 });
        addStopStep('hang', () => new Promise(() => {}), { timeoutMs: 20 });
        addStopStep('flush', () => logger.info('flushed'));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines).toContain(
            'warn MAIN: Stop step "hang" did not finish within 20 ms. Going on with the next one.'
        );
        expect(logger.lines).toContain('info flushed');
        expect(logger.lines.at(-1)).toBe(
            'warn MAIN: Butler SOS stopped, but not every stop step finished.'
        );
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('names what a step that ran out of time was still waiting for', async () => {
        const { proc, logger } = setUp({ deadlineMs: 5_000 });
        addStopStep('hang', () => new Promise(() => {}), {
            timeoutMs: 20,
            unfinished: () => 'writes to MQTT (1)',
        });
        addStopStep('quiet', () => new Promise(() => {}), {
            timeoutMs: 20,
            unfinished: () => undefined,
        });

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines).toContain(
            'warn MAIN: Stop step "hang" was still waiting for writes to MQTT (1).'
        );
        expect(logger.lines.filter((line) => line.includes('was still waiting for'))).toHaveLength(
            1
        );
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('lets the deadline win over a longer time limit of a step', async () => {
        const { proc, logger } = setUp({ deadlineMs: 20 });
        addStopStep('hang', () => new Promise(() => {}), { timeoutMs: 5_000 });
        addStopStep('flush', () => logger.info('flushed'));

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines).toContain(
            'warn MAIN: Stopping took too long, at "hang". Exiting anyway.'
        );
        expect(logger.lines).not.toContain('info flushed');
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('logs each step it runs at verbose level, when the logger has one', async () => {
        const { proc, logger } = setUp();
        logger.verbose = (line) => logger.lines.push(`verbose ${line}`);
        addStopStep('close connections', () => {});

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(logger.lines).toContain('verbose MAIN: Stopping: close connections');
    });

    test('ignores a second signal that comes right after the first, as the same stop', async () => {
        let clock = 0;
        const { proc, logger } = setUp({ now: () => clock });
        let finish;
        addStopStep('flush', () => new Promise((resolve) => (finish = resolve)));

        proc.emit('SIGINT', 'SIGINT');
        clock = 400;
        proc.emit('SIGINT', 'SIGINT');

        expect(logger.lines).toContain(
            'info MAIN: Received SIGINT again. Butler SOS is already stopping.'
        );
        expect(proc.exit).not.toHaveBeenCalled();

        // The step starts on a later tick.
        while (!finish) await new Promise((resolve) => setImmediate(resolve));
        finish();
        await exited(proc);
        expect(proc.exit).toHaveBeenCalledWith(0);
    });

    test('exits at once on a second signal while stopping', async () => {
        let clock = 0;
        const { proc, logger } = setUp({ now: () => clock });
        addStopStep('slow', () => new Promise(() => {}));

        proc.emit('SIGINT', 'SIGINT');
        clock = 1_500;
        proc.emit('SIGINT', 'SIGINT');

        expect(logger.lines).toContain(
            'warn MAIN: Received SIGINT again while stopping. Exiting now.'
        );
        expect(proc.exit).toHaveBeenCalledWith(1);
    });
});

describe('step signal', () => {
    test("aborts a step's signal when the step runs out of time, and tells it why it runs", async () => {
        let given;
        addStopStep(
            'slow step',
            (run) => {
                given = run;
                return new Promise(() => {});
            },
            { timeoutMs: 5 }
        );
        const { proc } = setUp({ deadlineMs: 1_000 });

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(given.reason).toBe('stop');
        expect(given.signal.aborted).toBe(true);
        expect(given.signal.reason.name).toBe('TimeoutError');
    });

    test('leaves the signal of a step that finished in time alone', async () => {
        let given;
        addStopStep('quick step', (run) => {
            given = run;
        });
        const { proc } = setUp();

        proc.emit('SIGTERM', 'SIGTERM');
        await exited(proc);

        expect(given.signal.aborted).toBe(false);
    });
});

describe('restart', () => {
    test('runs the stop steps for a reload, does not exit, and starts the services again', async () => {
        const order = [];
        addStopStep('first', (run) => order.push(`first ${run.reason}`));
        addStopStep('second', (run) => order.push(`second ${run.reason}`));
        const { proc, handler } = setUp();

        const result = await handler.restart(async () => order.push('started'));

        expect(result).toEqual({ outcome: 'restarted', clean: true });
        expect(order).toEqual(['first reload', 'second reload', 'started']);
        expect(proc.exit).not.toHaveBeenCalled();
    });

    test('says when a stop step did not finish, and starts the services again anyway', async () => {
        addStopStep('failing step', () => Promise.reject(new Error('broke')));
        const { handler, logger } = setUp();
        const startAgain = jest.fn(async () => {});

        const result = await handler.restart(startAgain);

        expect(result).toEqual({ outcome: 'restarted', clean: false });
        expect(startAgain).toHaveBeenCalledTimes(1);
        expect(logger.lines).toContain('error MAIN: Stop step "failing step" failed: broke');
    });

    test('names a reload, not an exit, when stopping the services takes too long', async () => {
        addStopStep('hanging step', () => new Promise(() => {}));
        const { handler, logger } = setUp({ deadlineMs: 5 });

        await handler.restart(async () => {});

        expect(logger.lines).toContain(
            'warn MAIN: Stopping the services took too long, at "hanging step". Starting them again anyway.'
        );
    });

    test('does nothing before Butler SOS has finished starting', async () => {
        const proc = fakeProcess();
        const handler = registerStopHandler({ proc });
        handlers.push(handler);
        const step = jest.fn();
        addStopStep('step', step);
        const startAgain = jest.fn();

        await expect(handler.restart(startAgain)).resolves.toEqual({ outcome: 'refused' });
        expect(step).not.toHaveBeenCalled();
        expect(startAgain).not.toHaveBeenCalled();
    });

    test('does nothing while Butler SOS is stopping', async () => {
        let release;
        addStopStep('slow step', () => new Promise((resolve) => (release = resolve)));
        const { proc, handler } = setUp();
        proc.emit('SIGTERM', 'SIGTERM');
        const startAgain = jest.fn();

        await expect(handler.restart(startAgain)).resolves.toEqual({ outcome: 'refused' });
        while (!release) {
            await new Promise((resolve) => setImmediate(resolve));
        }
        release();
        await exited(proc);
        expect(startAgain).not.toHaveBeenCalled();
    });

    test('refuses a second restart while one runs', async () => {
        let release;
        addStopStep('slow step', () => new Promise((resolve) => (release = resolve)));
        const { handler } = setUp();

        const first = handler.restart(async () => {});
        await expect(handler.restart(async () => {})).resolves.toEqual({ outcome: 'refused' });
        while (!release) {
            await new Promise((resolve) => setImmediate(resolve));
        }
        release();
        await expect(first).resolves.toEqual({ outcome: 'restarted', clean: true });
    });

    test('lets a stop that comes during the restart win: the services are not started again', async () => {
        const runs = [];
        let release;
        addStopStep('slow step', (run) => {
            runs.push(run.reason);
            if (run.reason === 'reload') {
                return new Promise((resolve) => (release = resolve));
            }
            return undefined;
        });
        const { proc, handler } = setUp();
        const startAgain = jest.fn();

        const restarting = handler.restart(startAgain);
        // The restart's stop step is under way when the stop comes.
        while (!release) {
            await new Promise((resolve) => setImmediate(resolve));
        }
        proc.emit('SIGTERM', 'SIGTERM');
        release();

        await expect(restarting).resolves.toEqual({ outcome: 'stopping', clean: true });
        await exited(proc);
        expect(startAgain).not.toHaveBeenCalled();
        // The stop ran its own steps once the restart's had finished.
        expect(runs).toEqual(['reload', 'stop']);
        expect(proc.exit).toHaveBeenCalledWith(0);
    });

    test("counts what the restart's stop steps left unfinished when a stop comes during them", async () => {
        let release;
        addStopStep('write buffered data', (run) => {
            if (run.reason === 'reload') {
                return new Promise((_resolve, reject) => {
                    release = () => reject(new Error('5 events lost'));
                });
            }
            return undefined;
        });
        const { proc, logger, handler } = setUp();

        const restarting = handler.restart(jest.fn());
        while (!release) {
            await new Promise((resolve) => setImmediate(resolve));
        }
        proc.emit('SIGTERM', 'SIGTERM');
        release();

        await expect(restarting).resolves.toEqual({ outcome: 'stopping', clean: false });
        await exited(proc);
        // The stop's own run of the steps passes, as everything has stopped already.
        expect(logger.lines).toContain(
            'warn MAIN: Butler SOS stopped, but not every stop step finished.'
        );
        expect(logger.lines).not.toContain('info MAIN: Butler SOS stopped cleanly.');
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('leaves it to a stop that began meanwhile when starting the services again fails', async () => {
        const { proc, logger, handler } = setUp();

        const restarting = handler.restart(async () => {
            proc.emit('SIGTERM', 'SIGTERM');
            throw new Error('port in use');
        });

        await expect(restarting).resolves.toEqual({ outcome: 'stopping', clean: false });
        await exited(proc);
        expect(logger.lines).toContain(
            'error MAIN: Starting the services again failed: port in use'
        );
        expect(proc.exit).toHaveBeenCalledWith(1);
    });

    test('passes on what starting the services again throws', async () => {
        const { handler } = setUp();

        await expect(
            handler.restart(() => Promise.reject(new Error('port in use')))
        ).rejects.toThrow('port in use');
        // A later restart is taken again.
        await expect(handler.restart(async () => {})).resolves.toEqual({
            outcome: 'restarted',
            clean: true,
        });
    });
});
