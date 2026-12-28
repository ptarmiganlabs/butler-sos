# Engine and Scheduler Log Events Now Have Their Timestamps

From version 15.9.0, log events from the Qlik Sense engine and scheduler services hold the time at
which Qlik Sense wrote them. Before, their two timestamps were always empty.

Log events from the proxy and repository services had their timestamps already, but one of the two was
empty on servers west of UTC. That is fixed too.

This applies if you use log events (`Butler-SOS.logEvents`) and read their timestamps, in InfluxDB,
MQTT or New Relic. No setting is added or changed.

---

## What was wrong

Every log event from Qlik Sense holds two timestamps:

| Timestamp | Example | In InfluxDB and MQTT | In New Relic |
| --- | --- | --- | --- |
| **With the server's UTC offset** | `20211109T153726.028+0200` | `ts_iso` | `qs_ts_iso` |
| **The server's local time** | `2021-11-09 15:37:26,028` | `ts_local` | `qs_ts_local` |

Butler SOS didn't recognise all of the formats that Qlik Sense uses. It left a timestamp that it
didn't recognise empty:

| Events from | Server east of UTC, or on UTC | Server west of UTC |
| --- | --- | --- |
| **Engine, scheduler** | Both were empty | Both were empty |
| **Proxy, repository** | Both were there | `ts_iso` was empty |
| **Engine performance monitor** | Both were there | Both were there |

---

## What happens now

Both timestamps are there for all of these events, whatever the server's time zone is. That includes
time zones that are not a whole number of hours from UTC, such as `+0530` and `-0330`.

The timestamps are passed on exactly as Qlik Sense wrote them. Butler SOS doesn't convert them to
another format or time zone. If a field holds something that is not a timestamp, it's still left empty.

---

## Where to find them

- **InfluxDB:** in the `raw_event` field of the `log_event` measurement. It holds the whole event as
  JSON text, with `ts_iso` and `ts_local` in it.
- **MQTT:** `ts_iso` and `ts_local` in the message:

  ```json
  {
      "source": "qseow-engine",
      "ts_iso": "20211109T153726.028+0200",
      "ts_local": "2021-11-09 15:37:26,028"
  }
  ```

- **New Relic:** the `qs_ts_iso` and `qs_ts_local` attributes of the log event.

**The time on the time axis of your charts is the same as before.** InfluxDB charts use the time at
which Butler SOS stored the event, not these two timestamps.

---

## What you may need to do

Nothing, unless something of your own reads these timestamps. If a script, an MQTT subscriber or a New
Relic query handles an empty timestamp in a special way, for example by using the time at which the
event arrived, it will now get a real one instead.

---

## Data stored before the upgrade

Events that were stored before version 15.9.0 keep their empty timestamps. Everything else in those
events is correct. For them, use the time that InfluxDB or New Relic shows for the event: it's when
Butler SOS handled it, usually very shortly after Qlik Sense wrote it.
