# Plain Console Log Lines Outside a Terminal

Butler SOS colours the log level of each line it prints to the console: `info` green, `warn`
yellow, `error` red. It now does so **only when the console is a terminal that shows colour**.
Wherever its output is saved instead, the lines are plain text.

That covers:

- the Windows service log, `service\logs\butler-sos-service.out.log`;
- `docker logs`, and Docker log drivers that ship the container's output elsewhere;
- a systemd journal, or any other service manager that collects the output;
- output redirected to a file, or piped into another program.

Butler SOS's own log files (`Butler-SOS.fileLogging`) are not affected. They have never had
colour.

---

## What changed

Colour on a terminal is made with control codes mixed into the text. A terminal turns them into
colour and hides them. A log file or log viewer shows them as they are, so every line carried
clutter around its log level.

**Before**, in the Windows service log or in `docker logs`:

```text
2026-11-30T17:36:24.453Z [32minfo[39m: CONFIG: UDP queue managers initialized
2026-11-30T17:36:24.454Z [32minfo[39m: ERROR TRACKER: Initialized error tracking with daily UTC reset
```

Some viewers show the first character of each code as `ESC`, `^[` or a small box.

**Now**:

```text
2026-11-30T17:36:24.453Z info: CONFIG: UDP queue managers initialized
2026-11-30T17:36:24.454Z info: ERROR TRACKER: Initialized error tracking with daily UTC reset
```

Started from a command prompt, PowerShell or a terminal window, Butler SOS looks the same as
before, with coloured log levels.

This also makes the logs easier to search. A search for `error:` now finds error lines in the
service log and in `docker logs`; before, the colour codes sat between `error` and the colon.

---

## When lines are coloured

| How Butler SOS runs | Console log levels coloured? |
|---------------------|------------------------------|
| In a terminal window, command prompt or PowerShell | Yes |
| As a Windows service | No |
| In Docker, read with `docker logs` | No |
| In Docker, started with `docker run -t` (or `tty: true` in Docker Compose) | Yes |
| Output redirected to a file or piped to another program | No |
| In a terminal with `NO_COLOR` set (and `FORCE_COLOR` not set), or with `TERM=dumb` | No |

With `docker run -t` or `tty: true`, the container's output is a terminal, so `docker logs` shows
the colour codes, as before. Remove `-t` or `tty: true` to get plain lines in `docker logs`.

---

## Turning colour off in a terminal

Set the environment variable `NO_COLOR` to any value, for example `NO_COLOR=1`. Butler SOS then
writes plain lines to the terminal too. `FORCE_COLOR=0` does the same.

`FORCE_COLOR` takes precedence over `NO_COLOR`: if `FORCE_COLOR` is set to a colour level such as
`1`, `2` or `3`, `NO_COLOR` is ignored, lines stay coloured, and Node.js prints this warning at
startup:

```text
Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
```

To turn colour off, unset `FORCE_COLOR` or set it to `0`.

There is no way to turn colour on where the output is not a terminal. `FORCE_COLOR=1` does not
do it.

---

## Related settings

None. The behaviour follows from where Butler SOS's output goes.
