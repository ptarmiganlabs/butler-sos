# Audit Events in InfluxDB: One Refused Event No Longer Holds Up the Rest

This applies when Butler SOS stores audit events in InfluxDB, version 1, 2 or 3
(`Butler-SOS.auditEvents.destination.influxdb`). No setting is added or changed.

Butler SOS collects audit events in memory and writes them to InfluxDB together: every
`writeFrequency` milliseconds, or as soon as `maxBatchSize` events are waiting. Three things about
those writes have changed:

- **An event that InfluxDB refuses no longer holds up the others.** Before, one such event made
  Butler SOS send all waiting events again at every write, until it was restarted.
- **Events are no longer lost without a trace when a full batch fails** (InfluxDB 2).
- **Butler SOS gives up sooner when InfluxDB is down**, and keeps the events for the next write.

---

## What was wrong

### One refused event kept every other event waiting

InfluxDB refuses some events, and refuses them every time they are sent. The most common reasons:

- the event's time is older than InfluxDB keeps data, or too far in the future
- the event has no values to store
- with InfluxDB 1, a name in the event, such as the app name, has a line break in it

Butler SOS put such an event back to try again later, together with all the events written along
with it, also those InfluxDB had already stored. At the next write everything was sent again, plus
the new events, first together and then in smaller and smaller batches, down to one event per
request. The number of waiting events only grew.

With 100 events per write and one refused event, the first write took 117 requests instead of one,
the second 228 and the third 340. The signs of this were a log that repeated this line at every
write, and memory use that rose slowly until Butler SOS was restarted:

```text
error: AUDIT INFLUX BUFFER: Flush failed; will retry later: Failed to write audit batch after trying all progressive sizes
```

No events were stored twice, as InfluxDB recognises an event it already has.

### A full batch that failed was reported as written (InfluxDB 2)

With InfluxDB 2, a batch of 1,000 events or more could fail while the log said that the events had
been written. Those events were lost. 1,000 is the default `maxBatchSize`, so this could happen
whenever many events came in while InfluxDB was not taking writes.

### A write during an outage went on for a long time

When InfluxDB was down, Butler SOS tried all the smaller batches too, each with its own retries. For
a hundred waiting events that took many minutes, and filled the log.

---

## What happens now

| What InfluxDB does | What Butler SOS does |
| --- | --- |
| Stores all events | Done. |
| Refuses one event, and takes others | Drops the refused event, and says so in the log. The other events are stored, and are not sent again. |
| Refuses all events, or does not accept the user name, password or token | Keeps all events and tries again at the next write. The reason may be a setting, and the events can be stored once it is corrected. |
| Has reached a limit of its own (InfluxDB 1, see [What to do](#what-to-do)) | Keeps the events it could not store and tries again at the next write. |
| Is down, overloaded or cannot be reached | Tries four times in about 7 seconds, or longer if InfluxDB asks for a longer pause. Then keeps the events and tries again at the next write. |

Only events that were not stored are kept. They are written before newer events.

One case still takes long: InfluxDB 2 or 3 that accepts the connection but never answers. Butler SOS
then tries smaller batches too, as a smaller one can succeed where a large one takes too long.

Events that are waiting are kept in memory, not on disk, and may take 100 MB unless you set another
limit: see [Audit Events: A Limit on the Memory That Waiting Events Take](audit-events-memory-limit.md).
As before, they are lost if InfluxDB does not take them within the two seconds they get when Butler SOS
stops.

### Names with line breaks or a backslash at the end

- **InfluxDB 1:** a line break in a name or other text is replaced with a space. In a user name, app
  name or other tag, a line break made InfluxDB refuse the event. In other texts, such as the sheet
  name, InfluxDB took it. They are changed too, as newer versions of the InfluxDB 1 client that Butler
  SOS uses do not allow line breaks anywhere.
- **All versions:** a backslash at the very end of a user name, app name or other tag is removed.
  InfluxDB cannot store one there: it refused the event, or stored it with the next tag as part of
  the name.

---

## What you will see in the log

| Message | Level | Meaning |
| --- | --- | --- |
| `AUDIT INFLUX BUFFER: InfluxDB stored the write but dropped <n> of <total> point(s): <reason>` | warn | InfluxDB 1 stored all events but `<n>`, and gave this reason. Says `some` when InfluxDB does not say how many. |
| `AUDIT INFLUX BUFFER: InfluxDB refused <n> of <total> point(s), and would refuse them every time. They are dropped, and are not in InfluxDB. InfluxDB's answer: <reason>` | warn | Butler SOS found the events that InfluxDB refuses, and dropped them. The others are stored. |
| `AUDIT INFLUX BUFFER: Audit event <event ID> has no values that InfluxDB can store, and is not written to InfluxDB` | warn | The event has neither a sheet, an object nor any other value. InfluxDB stores no such data points. |
| `AUDIT INFLUX BUFFER: Flush failed; will retry <n> of <total> point(s) later: <reason>` | error | `<n>` events were not stored. They are kept, and written at the next write. Before, the message had no numbers. |

The lines about each write now have the same wording as those for metrics. If you search the log or
have alerts on the old wording, look for lines that start with `INFLUXDB V1 BATCH: Audit events` (or
`V2`, `V3`) instead of `AUDIT INFLUX V1 BATCH: Audit events`.

**Error counts:** a failed write of audit events is now counted as one InfluxDB write error. Before,
each failed request was counted, so one refused event could add several errors at every write. The
daily error count drops after the upgrade if this happened to you.

---

## What to do

- **Nothing, for the upgrade itself.** Events that were waiting when the old version stopped are not
  written by the new one.
- **If you see that events are dropped because of their time:** compare the clock of the computers
  where the Audit.qs extension runs with that of the InfluxDB server. The time in an audit event comes
  from the user's computer.
- **If the reason says `max-values-per-tag limit exceeded`:** InfluxDB 1 takes no more audit events
  until you change its configuration. Butler SOS keeps the events in memory until then, as many as its
  memory limit allows, so do this soon, and before you restart Butler SOS. Each audit event has an ID of its own, which is stored as a tag,
  and InfluxDB 1 allows 100,000 different values per tag unless told otherwise. In the `[data]` section
  of InfluxDB's own configuration file, either set `max-values-per-tag = 0` (no limit) or change to
  the disk-based index, `index-version = "tsi1"`, which does not have the limit. InfluxDB's
  documentation describes how to convert existing data to that index. Then restart InfluxDB. The
  waiting events are written at the next write.
- **If events are dropped for another reason:** the message has InfluxDB's own explanation. Audit
  events that are also written to JSON, Parquet or QVD files are not affected, and can be found there.
- **If all events are kept and nothing is stored:** correct what the message says, for example the
  token. The waiting events are written at the next write after that.
