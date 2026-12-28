# Missing Fields in Log and User Events Are Left Empty

From version 15.9.0, a field that is missing from a log event or a user event is left empty. Before,
Butler SOS filled it in with the word `undefined`, and stored and sent that as if it were a real value.

This applies if you use log events (`Butler-SOS.logEvents`) or user events (`Butler-SOS.userEvents`).
No setting is added or changed.

---

## What was wrong

Qlik Sense sends each event as one line of text, with a fixed number of fields in a fixed order. An
event can arrive with fewer fields than expected, for example when the log appender file on the Qlik
Sense server has been changed.

The fields that weren't there got the text `undefined`. It could show up as:

- **A host, a log level or a subsystem called `undefined`** in InfluxDB, and so in the charts, tables
  and drop-down lists of a Grafana dashboard.
- **A user called `undefined\undefined`**.
- **An MQTT topic that ends in `/undefined`**, if you send log events to a topic for each subsystem.
- **A log event in the wrong category**, if one of your categorisation rules looks for the text
  `undefined` in the message.

InfluxDB 1 had one more problem. It refused a log event whose log level, host or subsystem was empty, and
the event was lost. It also refused the totals of rejected performance events when the app, method or
object type was empty.

---

## What happens now

A missing field is handled in the same way as a field that is there but empty:

| Where | What you see for a missing field |
| --- | --- |
| **InfluxDB, log events** | The event is stored without that host, log level or subsystem. InfluxDB 3 stores `n/a` for a missing subsystem. |
| **InfluxDB, engine performance events** | `<Unknown>` in InfluxDB 1 and `Unknown` in InfluxDB 3. In InfluxDB 2 the event is stored without that value. |
| **InfluxDB, totals of rejected performance events** | The total is stored without that app, method or object type. |
| **InfluxDB, number of events per host and subsystem** | Log events without a host or subsystem are counted as `Unknown`. From version 15.9.1, so are user events without a host or origin. |
| **MQTT** | An empty text, `""`. A log event without a subsystem goes to the base topic with a `/` at the end. |
| **New Relic** | An empty text. The full user name of a log event without a user is a single `\`. |

**No event is lost because of this change,** and InfluxDB 1 now also stores the events that it used to
refuse. Events with all of their fields are stored and sent just as before.

User events that lack a host, command, user directory, user ID or origin are not stored in InfluxDB,
with a warning in the log. This has not changed.

User events without a host or an origin are still counted, if you count events
(`Butler-SOS.qlikSenseEvents.eventCount.enable` is `true`). The missing value is counted as `Unknown`.
Before version 15.9.1 they weren't counted, and the log had an error line that started like this:

```text
error: USER EVENT TRACKER: User event object must have properties "source", "subsystem" and "host":
```

To see whether you get events with missing fields, set `Butler-SOS.logLevel` to `debug` for a while and
look for lines like these:

```text
debug: LOG EVENT: Event from qseow-engine has 7 of 19 fields. Leaving the missing ones empty.
debug: USER EVENT: Event from qseow-proxy-session has 6 of 8 fields. Leaving the missing ones empty.
```

If you see them often, compare the log appender file on that Qlik Sense server with the one that comes
with Butler SOS.

---

## What you may need to do

Look for the word `undefined` in what you have built around these events:

- **Dashboards and alerts** that look for a host, log level or subsystem called `undefined`: look for
  events without that value instead.
- **MQTT subscribers** that listen to a topic ending in `/undefined`: listen to the base topic with a
  `/` at the end instead.
- **Categorisation rules** with `undefined` as the text to look for: remove them. They no longer match
  events without a message.

---

## Data stored before the upgrade

Butler SOS doesn't change what is already stored. Events from before version 15.9.0 keep the value
`undefined`, and it stays in charts and drop-down lists for as long as that data is kept. You can
leave those events out of a chart by adding a condition to its query, such as this one for InfluxDB 1:

```text
"host" != 'undefined'
```

Events that InfluxDB 1 refused before the upgrade can't be brought back.
