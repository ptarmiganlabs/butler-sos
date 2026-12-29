# Log and User Events With Backslashes Are Stored in InfluxDB

From version 15.9.1, log events and user events are stored in InfluxDB also when a text in them ends
with a backslash (`\`), such as a user ID. Before, InfluxDB refused many of these events, or stored them
with the wrong values.

This applies if you use log events (`Butler-SOS.logEvents`) or user events (`Butler-SOS.userEvents`) and
store them in InfluxDB 1, 2 or 3. No setting is added or changed.

---

## What was wrong

Butler SOS stores each event with a number of **tags**, such as the host, the log level, the subsystem
and the user. They are what you filter and group by in a Grafana dashboard. The message and other details
are stored as **fields**.

InfluxDB reads a backslash at the end of a tag as part of the separator after it, so the tag runs on into
the next one. What happened then depends on the version of InfluxDB:

| Version | Which tags | What happened to the event |
| --- | --- | --- |
| **InfluxDB 1 and 2** | Any tag that ends with a backslash. | It was refused, and lost. |
| **InfluxDB 3** | A host, log level, subsystem or full user name that ends with a backslash, or has one right before a space or a comma. | It was refused and lost, or stored with the wrong values. A host could be called `srv1,level=WARN`, for example, with no log level. |

The same was true for the tags that you add yourself in the configuration file
(`Butler-SOS.logEvents.tags` and `Butler-SOS.userEvents.tags`), and for the categories of log events. In
InfluxDB 1 and 2, a backslash at the end of the name or the value of one of your own tags affected every
event of that kind. In InfluxDB 3, only the names of log event tags and categories were affected.

A backslash in the middle of a text, such as the one in `LAB\goran`, was not a problem.

---

## What happens now

**In InfluxDB 1 and 2,** backslashes at the end of a tag are left out. All others stay.

**In InfluxDB 3,** backslashes at the end of the host, log level, subsystem and full user name are left
out, and so are those right before a space or a comma. All others in these four tags stay. The other tags
are stored without any backslashes, as before.

| Text in the event | InfluxDB 1 and 2 | InfluxDB 3 |
| --- | --- | --- |
| The host `srv1\` | `srv1` | `srv1` |
| The full user name `LAB\goran\` | `LAB\goran` | `LAB\goran` |
| The full user name `LAB\Anna\ Berg` | `LAB\Anna\ Berg` | `LAB\Anna Berg` |
| The task name `D:\Reports\` | `D:\Reports` | `D:Reports` (as before) |

If a text has nothing but backslashes, the event is stored without that tag.

The names of your own tags and categories are cleaned in the same way. A tag or category whose name has
nothing but backslashes is left out.

**Fields are not changed.** The message, and the other texts that are stored as fields, keep all of their
backslashes.

**Events that InfluxDB stored correctly before are stored in the same way now.**

---

## What you may need to do

Nothing, in most cases. To see whether events have been lost in this way, look in the Butler SOS log from
before the upgrade for error lines that start like these, and that show a backslash at the end of a tag:

```text
error: LOG EVENT V1: Error saving log event: Error: Failed to write 1 of 1 point(s): A 400 Bad Request error occurred: {"error":"unable to parse 'log_event,host=srv1\\,level=WARN,
error: LOG EVENT V2: Error saving log event: HttpError: Failed to write 1 of 1 point(s): unable to parse 'log_event,host=srv1\,level=WARN,
error: LOG EVENT INFLUXDB V3: Error saving log event to InfluxDB! HttpError: Failed to write 1 of 1 point(s): write buffer error: line protocol parse failed: Measurements, tag keys and values, and field keys may not end with a backslash
```

For user events, look for `USER EVENT` in place of `LOG EVENT`.

If you use InfluxDB 3, also look through your dashboards and alerts for a host, log level, subsystem or
user with a comma and an equals sign in its name, such as `srv1,level=WARN`. New events no longer get such
values.

---

## Data stored before the upgrade

Butler SOS doesn't change what is already stored. In InfluxDB 3, events that were stored with the wrong
values keep them for as long as that data is kept. Events that InfluxDB refused before the upgrade can't
be brought back.
