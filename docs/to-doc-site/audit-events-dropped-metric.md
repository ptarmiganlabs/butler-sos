# Audit Events: Metrics for Dropped Events

This applies when Butler SOS stores audit events (`Butler-SOS.auditEvents`) and writes metrics about
the audit event queue to InfluxDB.

Butler SOS drops audit events when a destination cannot store them, for example when InfluxDB has been
down for so long that there is no more room in memory. Until now, only the log said so. Now the number
of dropped events is also written to InfluxDB, so that you can show it in Grafana and get an alert.

---

## Turn it on

The numbers are part of the metrics for the audit event queue. If you already store those, you get the
new fields without any change. If not, turn them on. They are off by default.

```yaml
Butler-SOS:
    auditEvents:
        queue:
            queueMetrics:
                influxdb:
                    enable: true
                    writeFrequency: 20000
                    measurementName: audit_events_queue
                    tags:
```

The metrics are written to the InfluxDB that Butler SOS uses for all its other metrics
(`Butler-SOS.influxdbConfig`), which must be enabled. They are not written to the InfluxDB where the
audit events themselves are stored, unless both settings point to the same one.

---

## The new fields

Each field is the number of events dropped since the metrics were last written, normally 0.

| Field | Events that were lost because |
| --- | --- |
| `events_dropped_influxdb_buffer_full` | InfluxDB could not be written to, and the waiting events reached the limit `maxBufferSizeMB`. The oldest are dropped. |
| `events_dropped_influxdb_refused` | InfluxDB would refuse them every time, for example because the time in the event is older than InfluxDB keeps data, or because the event has no values to store. |
| `events_dropped_influxdb_config_changed` | the settings for the InfluxDB that stores audit events were changed and the config file reloaded, while events were waiting that could not be written with the old settings. |
| `events_dropped_parquet_buffer_full` | Parquet files could not be written, and the waiting events reached the limit `maxBufferSizeMB`. |
| `events_dropped_qvd_buffer_full` | QVD files could not be written, and the waiting events reached the limit `maxBufferSizeMB`. |
| `events_dropped_json_write_failed` | the JSON file for the event could not be written. |

There is a field for every destination, also for those you do not use. Those are always 0.

An event that one destination dropped may well be stored by another. Do not add up the fields to get the
number of lost events if you use more than one destination.

These fields are not the same as `messages_dropped_total` and the other `messages_dropped_*` fields in
the same measurement. Those count events that never got into the queue, because too many came in at once.

---

## Show it in Grafana

This InfluxQL query shows how many events were dropped because InfluxDB was down:

```sql
SELECT sum("events_dropped_influxdb_buffer_full")
FROM "audit_events_queue"
WHERE $timeFilter
GROUP BY time($__interval)
```

Use `sum`, not `mean` or `last`, as each point only has the events dropped since the previous one.

For an alert, a sum above 0 for any of the `buffer_full` fields or for `events_dropped_json_write_failed`
means that events are lost until you act. The other two fields are usually less urgent:

- `events_dropped_influxdb_refused`: a single computer whose clock is wrong is enough to raise it.
- `events_dropped_influxdb_config_changed`: it is raised once, by a config reload, and nothing more is lost
  after that.

---

## Good to know

- **During an outage the numbers may come late.** If the InfluxDB for metrics is down too, Butler SOS
  keeps the numbers and writes them when it is back. They then show up at that time, not at the time the
  events were dropped. To be told of the outage itself, use an alert for missing data.
- **Events that are lost because Butler SOS stops are not included.** These are events that were still
  waiting and could not be written in time. The log says how many: look for lines that end with
  `are lost`.
- **To keep waiting events, let InfluxDB come back before you change its settings.** Events that wait
  because InfluxDB is down are lost if you change settings under
  `Butler-SOS.auditEvents.destination.influxdb.metadata`, such as `host` or `maxBatchSize`, and reload the
  config file. The log then says `Destination config changed; dropped <n> audit event(s)`.
- **If Butler SOS stops before the numbers have been written, they are lost too.** The log still has
  them.
- **InfluxDB 1 does not always say how many events it refused.** Butler SOS then counts one, so
  `events_dropped_influxdb_refused` can be too low. The log line then says `dropped some of` or
  `dropped at least`.

---

## What to do

- **Nothing, for the upgrade itself.** Existing dashboards keep working.
- **If events are dropped:** the log says why. Look for lines that start with `AUDIT INFLUX BUFFER`,
  `AUDIT PARQUET`, `AUDIT QVD` or `AUDIT JSON`. Dropped events cannot be recovered, unless they were also
  written to another destination.
