import { describe, test, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';

const utilsUrl = new URL('../shared/utils.js', import.meta.url).href;

/**
 * Server start times, the time it is now, and the uptime they give in every time zone.
 *
 * `now` is a list of local date parts where the start time has no UTC offset.
 */
const CASES = [
    {
        name: 'a few hours',
        started: '20260115T100000.000Z',
        now: '2026-01-15T13:05:09Z',
        uptime: '0 days, 3h 05m 09s',
    },
    {
        name: 'more than a day',
        started: '20260612T081500.250+0200',
        now: '2026-06-17T21:20:01Z',
        uptime: '5 days, 15h 05m 00s',
    },
    {
        name: 'across the start of daylight saving time in Stockholm',
        started: '20260328T120000.000+0100',
        now: '2026-03-29T10:00:00Z',
        uptime: '0 days, 23h 00m 00s',
    },
    {
        name: 'across the end of daylight saving time in Stockholm',
        started: '20261024T120000.000+0200',
        now: '2026-10-25T11:00:00Z',
        uptime: '1 days, 1h 00m 00s',
    },
    {
        name: 'a server behind UTC, in half hours',
        started: '20260115T100000.000-0330',
        now: '2026-01-15T14:00:00Z',
        uptime: '0 days, 0h 30m 00s',
    },
    {
        name: 'a start time without a UTC offset is local time',
        started: '20260615T120000',
        now: [2026, 5, 15, 15, 5, 0],
        uptime: '0 days, 3h 05m 00s',
    },
    {
        name: 'a server whose clock is a little ahead',
        started: '20260115T100003.000Z',
        now: '2026-01-15T10:00:00Z',
        uptime: '0 days, 0h 00m 00s',
    },
];

/**
 * Works out the uptime of every case in a process of its own, as Node.js reads the time zone from
 * the environment and Jest keeps tests from changing it.
 *
 * @param {string} timeZone - The time zone of the host
 * @returns {Array<{offset: number, uptimes: string[]}>} The uptimes, in the order of the cases,
 *     and the UTC offset in January, in minutes, which shows that the time zone was used
 */
function uptimesIn(timeZone) {
    const script = `
        import { registerHooks } from 'node:module';
        registerHooks({
            resolve: (specifier, context, next) =>
                specifier.endsWith('/globals.js')
                    ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
                    : next(specifier, context),
        });
        const { getFormattedTime } = await import(${JSON.stringify(utilsUrl)});
        const uptimes = ${JSON.stringify(CASES)}.map(({ started, now }) => {
            const time = Array.isArray(now) ? new Date(...now) : new Date(now);
            Date.now = () => time.getTime();
            return getFormattedTime(started);
        });
        const offset = -new Date(2026, 0, 15).getTimezoneOffset();
        console.log(JSON.stringify({ offset, uptimes }));
    `;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, TZ: timeZone, NODE_OPTIONS: '' },
        encoding: 'utf8',
    });
    if (result.status !== 0) throw new Error(result.stderr);
    return JSON.parse(result.stdout);
}

describe('uptime of a Sense server, by the time zone of the Butler SOS host', () => {
    test.each([
        ['UTC', 0],
        ['Europe/Stockholm', 60],
        ['Asia/Kolkata', 330],
        ['America/New_York', -300],
    ])('%s', (timeZone, offset) => {
        const result = uptimesIn(timeZone);

        expect(result.offset).toBe(offset);
        expect(
            Object.fromEntries(CASES.map(({ name }, index) => [name, result.uptimes[index]]))
        ).toEqual(Object.fromEntries(CASES.map(({ name, uptime }) => [name, uptime])));
    });
});
