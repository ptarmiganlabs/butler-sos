# Interval settings must be between 1 second and about 24.8 days

Several config settings say how often Butler SOS does something, in milliseconds. Butler SOS now refuses values for them that would make it run that task every millisecond.

## What was wrong

A value of `0`, a negative number, or a very large number, for example one with a few zeros too many, was accepted. The timer that uses the value then ran every millisecond, not at the interval meant. Depending on the setting, that meant polling the Qlik Sense servers' APIs, or writing to InfluxDB, a thousand times a second.

The largest delay a timer can have is 2,147,483,647 milliseconds, about 24.8 days. Anything above that ran every millisecond too.

## What changed

These settings must now be between **1000** (1 second) and **2147483647** (about 24.8 days):

| Setting                                                                      | What it sets                                                |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `Butler-SOS.serversToMonitor.pollingInterval`                                | How often the Qlik Sense servers' health API is polled      |
| `Butler-SOS.userSessions.pollingInterval`                                    | How often user sessions are polled                          |
| `Butler-SOS.appNames.extractInterval`                                        | How often app names are read from Qlik Sense                |
| `Butler-SOS.qlikSenseEvents.influxdb.writeFrequency`                         | How often event counts are written to InfluxDB              |
| `Butler-SOS.userEvents.udpServerConfig.queueMetrics.influxdb.writeFrequency` | How often user-event queue metrics are written to InfluxDB  |
| `Butler-SOS.logEvents.udpServerConfig.queueMetrics.influxdb.writeFrequency`  | How often log-event queue metrics are written to InfluxDB   |
| `Butler-SOS.auditEvents.queue.queueMetrics.influxdb.writeFrequency`          | How often audit-event queue metrics are written to InfluxDB |

The write frequencies of the audit event destinations, `Butler-SOS.auditEvents.destination.<influxdb, parquet or qvd>.<metadata or objectdata>.writeFrequency`, can still be `0`, which turns their timed writes off. They can't be larger than 2147483647.

A value outside the range is reported when Butler SOS starts, or when you run it with `--check-config`, with its line in the config file:

```
Config file /opt/butler-sos/config/production.yaml has 2 problems:

  line 590, col 9  Butler-SOS.appNames.extractInterval
                   is 6000000000, but must be at most 2147483647.

  line 606, col 9  Butler-SOS.serversToMonitor.pollingInterval
                   is 0, but must be at least 1000.
```

A setting in a section that is turned off, for example `userEvents` with `enable: false`, is not checked this closely.

## What to do

Nothing, if your intervals are the ones in the config template (between 20 and 60 seconds), or anything from one second up.

**Before upgrading,** you can run the new version with `--check-config` against your config file. A setting outside the range is reported, and Butler SOS would not start with it until it is fixed.
