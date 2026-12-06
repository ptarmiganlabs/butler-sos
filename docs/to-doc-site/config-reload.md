# Reload the Config File Without Restarting Butler SOS

Butler SOS can now read its config file again while it runs. Change a setting, ask Butler SOS to
reload, and it starts using the new settings. The Butler SOS process keeps running: the Windows
service, the Docker container or the systemd unit is not restarted.

Before, every change to the config file needed a restart of Butler SOS.

---

## Two ways to ask for a reload

### 1. Send Butler SOS the SIGHUP signal (Linux, macOS and Docker)

This works on Linux and macOS when Butler SOS does not run in a terminal, with no setting to turn
on. That covers Butler SOS run by systemd or pm2, and in a Docker container started without `-t`.

| Where Butler SOS runs | Command |
| --- | --- |
| A Linux or macOS host | `kill -HUP <process id>` |
| A Docker container | `docker kill --signal=HUP <container name>` |
| Docker Compose | `docker compose kill -s HUP <service name>` |

Despite its name, `docker kill --signal=HUP` does not stop the container by itself. It only
delivers the signal.

With **systemd**, `systemctl reload` works once the unit file says how to reload. Add this line to
the `[Service]` section of the unit file, then run `systemctl daemon-reload`:

```ini
ExecReload=/bin/kill -HUP $MAINPID
```

**In a terminal, SIGHUP stops Butler SOS.** Closing a terminal window, or losing the SSH connection
it runs over, sends SIGHUP to what runs in it. So when Butler SOS runs in a terminal, SIGHUP stops
it, writing out its data first as any stop does, rather than reloading the config. This includes a
Docker container started with `-t` (`docker run -t`, or `tty: true` in Docker Compose). To reload
the config of Butler SOS that runs in a terminal, use the file watch below.

Windows has no SIGHUP signal. On Windows, use the file watch below.

### 2. Let Butler SOS watch its config file (every platform)

With this setting on, Butler SOS reloads the config by itself when the config file is saved. It is
off by default.

```yaml
Butler-SOS:
    configReload:
        watchFile: true # Reload the config when this file is saved. Default: false.
```

The `configReload` section is optional. A config file without it is not watched, and SIGHUP still
reloads it outside a terminal.

How the watch works:

- Butler SOS looks at the file every 2 seconds. This also works for a config file on a network
  share, or mounted into a Docker container.
- It reloads once the file has stayed unchanged for 1 second, because some editors save a file in
  more than one write.
- It reloads only when the file's content has changed. Saving the file without changing anything
  does nothing.
- Only the config file itself is watched. Turning the watch on or off takes effect at the next
  reload.

**Docker: mount the folder, not the file.** Many editors save a file by writing a new file and
renaming it over the old one. When the config file itself is mounted into a container, the
container keeps seeing the old file after such a save, and neither the watch nor a SIGHUP picks up
the change. Mount the folder that holds the config file instead, for example
`./config:/nodeapp/config`.

---

## What happens on a reload

1. **Butler SOS reads the config file and checks it**, exactly as it does at startup. A file that
   fails a check is reported in the log, with the same report as at startup, and Butler SOS keeps
   running on the config it has. Nothing is stopped. Fix the file and reload again.
2. **It compares the new config with the one it runs on.** When no setting has changed, nothing
   happens.
3. **It logs which settings changed**, by name only. Their values are never logged, as they may be
   passwords or API keys.
4. **It stops all of its services, then starts them again with the new settings.** Stopping takes
   the same steps as when Butler SOS stops (see the page on stopping Butler SOS): it stops taking
   in events, processes the events it has already received, writes the data it holds in memory,
   and closes its connections. Only then does it start everything again.

Every service is restarted, whichever setting changed. Stopping the services gets at most 6.5
seconds, as when Butler SOS stops.

### What a reload log looks like

```text
2026-12-05T10:15:02.113Z info: CONFIG RELOAD: Reloading the config file /nodeapp/config/production.yaml (SIGHUP).
2026-12-05T10:15:02.164Z info: CONFIG RELOAD: 2 setting(s) changed: Butler-SOS.logLevel, Butler-SOS.serversToMonitor.pollingInterval. Restarting Butler SOS's services to use them.
2026-12-05T10:15:02.165Z info: [UDP] User activity server socket closed
2026-12-05T10:15:02.165Z info: [UDP] Log events server socket closed
...
2026-12-05T10:15:02.890Z info: CONFIG RELOAD: Done. Butler SOS runs on the reloaded config.
```

When the reload was asked for by the file watch, the first line ends with
`(the config file changed)` instead of `(SIGHUP)`.

### What stays the same across a reload

- **Command-line options still win over the config file.** A log level given with `--loglevel`,
  and New Relic accounts given on the command line, stay in force. Changing the config file's
  `Butler-SOS.logLevel` has no effect while `--loglevel` is given.
- **The config file is the same file.** A reload reads the file Butler SOS started with.
- **The day's error counts carry on.** The error counts that `Butler-SOS.errorTracking` keeps,
  and summarises in the log at midnight UTC, are not reset by a reload.
- **The uptime counts from when Butler SOS started**, also when a reload is what turns
  `Butler-SOS.uptimeMonitor` on.
- **Anonymous telemetry carries on, on its schedule.** A reload sends no extra report. A reload
  that turns `Butler-SOS.anonTelemetry` off stops the reports.
- **The startup banner** (version, host, memory) is not logged again.

### Log files

The log level, `Butler-SOS.fileLogging` and `Butler-SOS.logDirectory` all take effect on a
reload. When the new log folder cannot be used, for example because Butler SOS may not write
there, Butler SOS logs an error, goes on logging to the console only, and keeps running. Fix the
setting and reload again. At startup the same problem stops Butler SOS.

---

## What a reload cannot avoid

- **Qlik Sense events sent during the restart are not received.** The UDP servers for user events
  and log events are closed while the services restart. Qlik Sense sends these events once and
  does not send them again. The gap is short: in a test with InfluxDB turned off, the UDP ports
  were closed for a few milliseconds. Butler SOS connects to InfluxDB again before it opens them,
  so the gap is longer when InfluxDB is slow to answer or cannot be reached. A restart of Butler
  SOS leaves the same gap, and a longer one.
- **The audit events API does not answer during the restart.** Audit events sent to it in that
  moment get no answer. Whether they are sent again is up to the sender.
- **A setting that stops Butler SOS from starting also ends it on a reload.** For example, an
  audit events API, Docker health check or Prometheus Node.js metrics port
  (`Butler-SOS.prometheus.nodeMetricsPort`) that is already in use makes Butler SOS exit with code
  1, as it would at startup, so that a restart policy such as Docker's `restart: on-failure` or
  systemd's `Restart=on-failure` starts it again. The data Butler SOS held was written before the
  restart began.

A reload checks the file before it stops anything, so a mistake in the file does no harm: it is
reported, and Butler SOS carries on as it was. A port that another program already uses is not
something that check can see.

---

## Butler SOS that is waiting for a valid config

When Butler SOS was started with `--on-invalid-config wait` and its config is not valid, it starts
none of its services and does not take reloads. Outside a terminal, a SIGHUP is logged and
otherwise ignored. Fix the config file, then restart Butler SOS.

---

## Log messages

| Message | Level | Meaning |
| --- | --- | --- |
| `CONFIG RELOAD: Reloading the config file <file> (<reason>).` | info | A reload began. `<reason>` is `SIGHUP` or `the config file changed`. |
| `CONFIG RELOAD: Config file <file> has <n> problem(s): ... Until then Butler SOS keeps running on the config it has.` | error | The changed config file failed a check. The problems are listed as at startup. Nothing was stopped or changed. Fix the file and reload again. |
| `CONFIG RELOAD: No setting has changed, so nothing is restarted.` | info | The file was read, and every setting is as before. |
| `CONFIG RELOAD: <n> setting(s) changed: <settings>. Restarting Butler SOS's services to use them.` | info | The settings named have changed. Butler SOS now stops its services and starts them again. |
| `CONFIG RELOAD: Done. Butler SOS runs on the reloaded config.` | info | The reload finished. Every service runs with the new settings. |
| `CONFIG RELOAD: Not every stop step finished, so some of the data Butler SOS held in memory may have been lost.` | warn | One of the stop steps failed or ran out of time while the services stopped. The lines before it say which, and why. The services were started again anyway, unless Butler SOS was told to stop meanwhile: then it stops, and exits with code 1. |
| `MAIN: Stopping the services took too long, at "<step>". Starting them again anyway.` | warn | Stopping the services took more than 6.5 seconds, usually because a destination did not answer. Butler SOS starts its services again with the new settings. |
| `CONFIG RELOAD: Starting the services again failed: <reason>. Butler SOS exits, as it would at startup.` | error | A service could not start with the new settings, for example because its port is already in use. Butler SOS exits with code 1, and the lines that follow are the same as for that failure at startup. A restart policy starts it again. Fix the setting before it does, or it fails again. |
| `CONFIG RELOAD: Reloading the config failed: <reason>. Butler SOS keeps running on the config it has.` | error | Something unexpected went wrong while the file was read or checked. Nothing was stopped or changed. If it happens again, it is worth reporting. |
| `MAIN: Starting the services again failed: <reason>` | error | A service could not start with the new settings, and Butler SOS had been told to stop meanwhile. It stops, and exits with code 1. |
| `CONFIG RELOAD: Butler SOS is stopping, so the config is not reloaded.` | warn | A reload was asked for while Butler SOS was stopping. |
| `CONFIG RELOAD: Received SIGHUP while running in a terminal, where it is what closing the terminal sends. Butler SOS stops rather than reloading its config. To reload the config of Butler SOS run in a terminal, turn on Butler-SOS.configReload.watchFile.` | info | Butler SOS runs in a terminal and got SIGHUP, for example because the terminal was closed. It stops, as described on the page on stopping Butler SOS. |
| `CONFIG RELOAD: Butler SOS began to stop while its services stopped, so they are not started again.` | info | Butler SOS was told to stop (Ctrl+C, SIGTERM, `docker stop`) during a reload. It stops, and does not start its services again. |
| `CONFIG RELOAD: Asked to reload the config (<reason>) while Butler SOS is still starting. It is reloaded once Butler SOS has started.` | info | A reload was asked for, or the config file changed, before Butler SOS had started all of its services. The reload follows once they run. |
| `CONFIG RELOAD: Asked to reload the config (<reason>), but Butler SOS is waiting for a valid config and has started none of its services. Fix the config file, then restart Butler SOS.` | warn | See "Butler SOS that is waiting for a valid config" above. |
| `CONFIG RELOAD: Watching the config file <file> for changes.` | verbose | The file watch is on. Logged at startup and after each reload. |
| `LOGGING: Cannot write log files to "<folder>", set by Butler-SOS.logDirectory: <reason> Logging to the console only.` | error | After a reload, the log folder cannot be used. Butler SOS keeps running and logs to the console only, until the setting is fixed and the config reloaded. |

The step lines of a stop, such as `MAIN: Stopping: <step>` at verbose level and
`MAIN: Stop step "<step>" did not finish within <n> ms. Going on with the next one.`, are logged
during a reload too, and mean the same as when Butler SOS stops.
