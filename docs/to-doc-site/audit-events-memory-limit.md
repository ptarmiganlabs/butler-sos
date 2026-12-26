# Audit Events: A Limit on the Memory That Waiting Events Take

This applies when Butler SOS stores audit events in InfluxDB, Parquet files or QVD files
(`Butler-SOS.auditEvents.destination`). JSON files are not affected, as each event is written to them
at once.

Butler SOS collects audit events in memory and writes them together. When a destination cannot be
written to, the events wait in memory until it works again. Until now there was no limit to how many,
so a long outage could use up the memory of Butler SOS and stop it, metrics and all.

Now the waiting events may take 100 MB for each destination. When there is no more room, the oldest
of them are dropped, and the log says how many.

---

## How much 100 MB is

| Events | How many fit in 100 MB |
| --- | --- |
| Ordinary events, such as a sheet that is opened | About 75,000. At 10 events per second that is two hours. |
| Events with 60 KB of chart data each | About 1,500 |

An event counts as the size of its text plus 1 KB, which is close to what it takes in memory. Text
with characters outside the western European ones, such as `€` or Japanese, counts double, as it takes
twice the memory.

Events that are being written at that moment come on top. During an outage, Butler SOS can thus hold up
to twice the limit for each destination.

---

## Events are written before the limit is reached

Butler SOS writes the waiting events every `writeFrequency` milliseconds, or as soon as `maxBatchSize`
events are waiting. Now it also writes them when they take half of the memory they may, so that events
are not dropped while the destination works. Only a sudden burst of very large events, more than the
other half has room for, can still lead to that.

With many large events, or a long time between writes, this can give more Parquet and QVD files than
before.

---

## InfluxDB: one write at a time

During an outage, Butler SOS could start a new write to InfluxDB while earlier ones were still being
tried, so that more and more ran side by side. Now there is one at a time. Events that come in
meanwhile are written when it has ended.

Butler SOS gives up on a request to InfluxDB that has no complete answer after two minutes, and tries
again.

---

## The setting

`maxBufferSizeMB` is optional, and each destination has its own. You do not have to add it to your
config file: without it, the limit is 100 MB.

```yaml
Butler-SOS:
    auditEvents:
        destination:
            influxdb:
                metadata:
                    maxBatchSize: 1000
                    writeFrequency: 20000
                    maxBufferSizeMB: 100
```

| Destination | Setting | Allowed values |
| --- | --- | --- |
| InfluxDB | `Butler-SOS.auditEvents.destination.influxdb.metadata.maxBufferSizeMB` | 10 to 1000 |
| Parquet | `Butler-SOS.auditEvents.destination.parquet.metadata.maxBufferSizeMB` | 10 to 1000 |
| QVD | `Butler-SOS.auditEvents.destination.qvd.metadata.maxBufferSizeMB` | 10 to 100 |

The value is a whole number. QVD has a lower maximum because all waiting events go into one file, and
Butler SOS cannot write a QVD file with more than about 120,000 events.

---

## What you will see in the log

| Message | Level | Meaning |
| --- | --- | --- |
| `AUDIT INFLUX BUFFER: Dropped <n> audit event(s), as the events waiting to be written reached the limit of <max> MB (maxBufferSizeMB). They are lost.` | error | `<n>` events were dropped since the last such line, the oldest first. |

For files, the message starts with `AUDIT PARQUET` or `AUDIT QVD`.

There is at most one such line per minute, plus one when a write succeeds again and one when Butler SOS
stops. Add up the numbers to get all dropped events.

---

## What to do

- **Nothing, for the upgrade itself.**
- **If events are dropped:** look for the reason earlier in the log. Lines with `Flush failed` (InfluxDB)
  or `Error flushing audit` (files) say why the events could not be written. Once that is corrected,
  the waiting events are written at the next write. Dropped events cannot be recovered, unless they
  were also written to another destination.
- **If you need to get through longer outages:** the safest way is to also write the events to a second
  destination, such as JSON files. You can also raise `maxBufferSizeMB`, but free memory on the computer
  is not enough for that: Node.js, which Butler SOS runs on, sets its own limit. It is about 4 GB at
  most, and lower on computers and in containers with less memory. In a test with 2 GB and much chart
  data in the events, Butler SOS managed 300 MB, and ran out of memory with 500 MB.
- **If Butler SOS has little memory, for example in a small container:** lower `maxBufferSizeMB`.
  Writing takes memory too, for a short time and on top of the limit. In tests with 100 MB of waiting
  events, that was several hundred MB, and more than 1 GB for InfluxDB when each event had 60 KB of
  chart data. For InfluxDB, `maxBatchSize: 100` instead of 1000 brought it down to a third.
