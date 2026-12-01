# Docker Compose example configs now start

The Docker Compose examples in the Butler SOS repository each come with a config file, one for each of InfluxDB v1, v2 and v3, in `docs/docker-compose/config`. Those config files had fallen behind the settings Butler SOS requires, and Butler SOS refused to start with any of them.

## What you saw

Starting one of the examples stopped Butler SOS at once, with a report like this in the container log:

```
Config file /nodeapp/config/production_influxdb_v1.yaml has 4 problems:

  line 2, col 1    Butler-SOS.crashFile
                   is missing. Add it under Butler-SOS.

  line 2, col 1    Butler-SOS.errorTracking
                   is missing. Add it under Butler-SOS.

  line 142, col 9  Butler-SOS.logEvents.udpServerConfig.allowedSources
                   is missing. Add it under Butler-SOS.logEvents.udpServerConfig.

  line 142, col 9  Butler-SOS.logEvents.udpServerConfig.enableSourceValidation
                   is missing. Add it under Butler-SOS.logEvents.udpServerConfig.
```

With the compose file's `restart: unless-stopped`, the container restarted every few seconds and printed the same report each time.

## What changed

The three example config files now include the missing settings, so they start as shipped:

```yaml
Butler-SOS:
    crashFile:
        enable: true
        crashFileDirectory: log/crash_dumps
        crashFileCreateJson: true
        crashFileCreateText: true

    errorTracking:
        enable: true
        logSummary:
            enable: true
        influxdb:
            enable: true
            measurementName: butler_sos_errors

    logEvents:
        udpServerConfig:
            enableSourceValidation: false
            allowedSources: []
```

Crash dump files go to `log/crash_dumps`, inside the `log` folder the examples mount from the host. That puts them outside the container, where they survive a restart, and where Butler SOS can write them.

The shipped config template and these example files are now checked against the settings Butler SOS requires every time a change to Butler SOS is tested. That way they can't fall behind again unnoticed.

## What to do

- **You copied an example config before this change:** add the settings above to your copy, or run Butler SOS with `--check-config` to see exactly what your copy lacks.
- **You start from the examples now:** nothing. They work as shipped.
