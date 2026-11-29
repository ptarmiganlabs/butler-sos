# Checking a Config File Without Starting, and Staying Up on an Invalid One

Butler SOS checks its config file every time it starts, and by default it exits with code 1 when
the file has a problem. Two command-line options now give you more control over that:

- **`--check-config`** checks a config file and exits, without starting anything. Use it before
  a restart in production, in a CI pipeline, or from a config management tool.
- **`--on-invalid-config wait`** keeps Butler SOS running when the config file has a problem,
  instead of exiting. It starts none of its services, says why in the log, and waits to be
  stopped. Use it under a service manager that would otherwise restart Butler SOS over and over.

Both use the same problem report as a normal start. See _Reading a Config File Error_ for how
to read it.

---

## Checking a config file: `--check-config`

```bash
butler-sos -c /opt/butler-sos/config/production.yaml --check-config
```

Butler SOS runs every check a normal start runs, on the file given with `-c`: the file check
(YAML syntax, setting names, types and allowed values) and then the checks of settings that
must fit together (server tags, InfluxDB version, telemetry and so on). Then it exits. It opens
no ports, starts no services, and writes no log files.

One of those checks uses the network. With app name extraction on
(`Butler-SOS.appNames.enableAppNameExtract: true`), Butler SOS looks up
`Butler-SOS.appNames.hostIP` and tries to reach it on port 4242, as it does at a normal start.
A config check may run where your Qlik Sense host's name cannot be looked up, such as a CI
runner, so there a host name that does not resolve is a warning, not a problem, and does not
change the exit code:

```text
VERIFY CONFIG FILE WARNING: Butler-SOS.appNames.hostIP="qlik.corp.local" does not resolve to an IPv4 address from here. That is not counted as a problem in a config check, but Butler SOS will not start if it does not resolve on the server it runs on.
```

At a normal start the same host name is a problem, and Butler SOS does not start.

### When the file is valid

```text
VERIFY CONFIG FILE: Your config file at /opt/butler-sos/config/production.yaml is correctly formatted, good work!
CHECK CONFIG: The config file /opt/butler-sos/config/production.yaml is valid.
```

The exit code is **0**.

Warnings that do not stop Butler SOS from starting are printed too, as at a normal start. An
example is a host that cannot be reached right now. They do not change the exit code.

### When the file has problems

```text
Config file /opt/butler-sos/config/production.yaml has 1 problem:

  line 319, col 5  Butler-SOS.influxdbConfig.version
                   is 4, but must be 1, 2 or 3.

Fix this and run the check again.
```

The exit code is **1**. The report is the same as at a normal start, apart from its last line.

### Using it in a script

The exit code is what a script or pipeline should look at:

```bash
if butler-sos -c production.yaml --check-config; then
    systemctl restart butler-sos
else
    echo "Config file not valid, Butler SOS left running on the old one."
fi
```

On Windows, in PowerShell:

```powershell
& .\butler-sos.exe -c .\config\production.yaml --check-config
if ($LASTEXITCODE -eq 0) { Restart-Service butler-sos }
```

### Things to know about `--check-config`

- **It cannot be combined with `--skip-config-verification`.** A check that skips the checks
  would always pass, so Butler SOS refuses the combination:

    ```text
    error: option '--check-config' cannot be used with option '--skip-config-verification'
    ```

- **`--check-config` wins over `--on-invalid-config wait`.** If both are given, Butler SOS checks
  and exits, as `--check-config` asks.
- **Use the same Butler SOS version you will run.** The settings and values allowed can change
  between versions, so check the file with the version that is going to read it.

---

## Staying up on an invalid config: `--on-invalid-config wait`

```bash
butler-sos -c /opt/butler-sos/config/production.yaml --on-invalid-config wait
```

`--on-invalid-config` takes one of two values:

| Value  | What Butler SOS does when the config file has a problem                                            |
| ------ | -------------------------------------------------------------------------------------------------- |
| `exit` | Prints the report and exits with code 1. This is the default, and what Butler SOS has always done. |
| `wait` | Prints the report, starts none of its services, and keeps running until it is stopped.             |

With a valid config file, both values start Butler SOS normally. The option only changes what
happens when something is wrong.

### Why you might want it

Under Docker with `restart: always` or `restart: unless-stopped`, or under systemd with
`Restart=always`, a Butler SOS that exits is started again straight away. With a config file
that has a problem, that becomes a loop: start, report, exit, start again, every few seconds.
The log then fills with the same report, and the service manager may give up after a number of
attempts.

With `--on-invalid-config wait`, Butler SOS reports the problem once and stays up. The container
or service shows as running, the report stays at the top of the log, and nothing restarts until
you have fixed the file and restarted Butler SOS yourself.

### What you will see

```text
Config file /opt/butler-sos/config/production.yaml has 1 problem:

  line 2, col 3  Butler-SOS.logLevel
                 is "chatty", but must be one of: "error", "warn", "info", "verbose", "debug", "silly".

Fix this and restart Butler SOS. Until then it starts none of its services.
2026-11-28T22:17:02.146Z info: Using config file: /opt/butler-sos/config/production.yaml
2026-11-28T22:17:02.147Z error: MAIN: The config is not valid (1 problem, listed above), so Butler SOS has started none of its services.
2026-11-28T22:17:02.147Z warn: MAIN: Butler SOS is staying up instead of exiting, because --on-invalid-config is set to wait. Fix the config file, then restart Butler SOS.
2026-11-28T22:17:02.147Z warn: MAIN: To stop it, stop its systemd service, for example with "systemctl stop <service name>".
```

The last line depends on how Butler SOS was started:

| Started by    | The last line says                                                                        |
| ------------- | ----------------------------------------------------------------------------------------- |
| Docker        | `To stop it, stop its container, for example with "docker stop <container name>".`        |
| systemd       | `To stop it, stop its systemd service, for example with "systemctl stop <service name>".` |
| anything else | `To stop it, press Ctrl+C, or stop the service that started it.`                          |

Stopping it works the usual way: `docker stop`, `systemctl stop`, stopping a Windows service, or
Ctrl+C in a terminal.

### What runs while it waits

Nothing that depends on the config file:

- no UDP servers for user events or log events;
- no connection to InfluxDB, MQTT, New Relic or any other destination;
- no polling of Qlik Sense servers, user sessions or app names;
- no Prometheus endpoints, Docker healthcheck endpoint, config visualisation page or audit API;
- no heartbeats, uptime monitoring or telemetry.

Logging goes to the console only, which is where Docker and systemd collect it from. The config
file's own log settings are not used, because they may be part of what is wrong, so no log file
is written while Butler SOS waits. The log level is `info`, or the one given with `--loglevel`.

The Docker healthcheck endpoint is not started either. With the endpoint turned on in the config
(`Butler-SOS.dockerHealthCheck.enable: true`), the Docker image's healthcheck therefore reports the
container unhealthy. That is intended: the container is up, but Butler SOS is not doing its job.
With the endpoint turned off, the image's healthcheck has nothing to ask, and reports the container
healthy, as it does for any config that turns the endpoint off.

### A config file that is missing

A config file that is not where `-c` points is handled in the same way. With
`--on-invalid-config wait`, Butler SOS reports it as one problem and waits:

```text
Config file /opt/butler-sos/config/production.yaml has 1 problem:

  There is no config file at /opt/butler-sos/config/production.yaml.

Fix this and restart Butler SOS. Until then it starts none of its services.
```

Starting Butler SOS without any `-c` option at all is different. That is a mistake on the
command line, not in the config file. Butler SOS shows its help text and exits with code 1,
whatever `--on-invalid-config` says.

### After fixing the file

Butler SOS does not watch the config file. Once the file is fixed, restart Butler SOS: restart
the container or service, or stop it and start it again. Running `--check-config` first tells
you whether the fix is complete before you restart.

---

## Changed messages

A config file that does not exist, a file name that does not end in `.yaml`, and a config that
cannot be loaded are now reported in the same report format as every other config problem.
These lines are no longer printed:

```text
Error: Config file extension must be yaml
Error: Config file does not exist: /opt/butler-sos/config/production.yaml
MAIN: Failed to load config file: ...
SEA: Failed to load or parse config file: ...
```

They are replaced by a report like this one:

```text
Config file /opt/butler-sos/config/production.yaml has 1 problem:

  There is no config file at /opt/butler-sos/config/production.yaml.

Fix this and start Butler SOS again. Run with --help for the command-line options.
```

The problem text in each case:

| Before                                               | Now                                                               |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| `Error: Config file extension must be yaml`          | `The file name must end in .yaml.`                                |
| `Error: Config file does not exist: <path>`          | `There is no config file at <path>.`                              |
| `MAIN: Failed to load config file: <reason>`         | `The config could not be loaded: <reason>`                        |
| `SEA: Failed to load or parse config file: <reason>` | `The file is not valid YAML: <reason>.`, with its line and column, or `The file could not be read: <reason>` when the file cannot be read |

The last row is for the standalone Butler SOS executables. A YAML syntax error there is now
reported with its line, its column and the lines around it, as it already was when Butler SOS
runs from source.

The exit code in all these cases is still 1, unless `--on-invalid-config wait` is given.
