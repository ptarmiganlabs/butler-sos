# Butler SOS Stops Cleanly on Ctrl+C and SIGTERM

When Butler SOS is told to stop, it now says so in its log, says when it has stopped, and exits
with code 0. That holds for every way of stopping it:

- **Ctrl+C** in a console window;
- **the Windows service** stopping it (see _Running Butler SOS as a Windows Service_), which
  sends Ctrl+C;
- **`docker stop`**, Kubernetes, and **systemd** (`systemctl stop`), which send SIGTERM.

The last lines in the log, both on the console and in Butler SOS's own log file, are:

```text
2026-11-29T08:39:17.626Z info: MAIN: Received SIGINT. Butler SOS is stopping.
2026-11-29T08:39:17.627Z info: MAIN: Butler SOS stopped cleanly.
```

The signal named is `SIGINT` for Ctrl+C and `SIGTERM` for the others. Stopping takes well under
a second.

It works the same when Butler SOS is waiting with a config file it cannot use
(`--on-invalid-config wait`).

A stop that comes before Butler SOS has finished starting is an interruption, not a clean stop.
Butler SOS logs `MAIN: Butler SOS stopped before it had finished starting.` and exits with code
130 after Ctrl+C, or 143 after SIGTERM, as an interrupted command does. This matters most for
`--check-config`: an interrupted check never exits 0, so a script can't mistake it for a config
that passed.

---

## What changes for you

**Before**, Butler SOS ended at once on Ctrl+C or SIGTERM. Nothing in the log said it had been
stopped rather than crashed, and the exit code was not 0.

**Now**:

- The log ends with the two lines above, so you can tell a stop from a crash.
- The exit code is 0. A service manager that restarts only on failure, such as systemd with
  `Restart=on-failure` or Docker with `restart: on-failure`, does not restart a Butler SOS that
  was stopped on purpose.
- **`docker stop` is quicker.** Butler SOS used to ignore SIGTERM inside its container, so
  `docker stop` waited its full 10 seconds and then killed it. Now Butler SOS exits as soon as it
  is asked, and `docker stop`, `docker compose down` and container restarts finish in about a
  second.

---

## What it does not do yet

Stopping does not yet write out data that Butler SOS holds in memory, or close its connections
to InfluxDB, MQTT and other destinations first. Data that was waiting to be written when Butler
SOS stopped is lost, as before. A full graceful shutdown is planned.
