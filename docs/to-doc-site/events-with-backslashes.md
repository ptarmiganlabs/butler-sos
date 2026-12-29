# Log and User Events With Backslashes Are Stored in InfluxDB 1 and 2

From version 15.9.1, log events and user events are stored in InfluxDB 1 and 2 also when a text in them
ends with a backslash (`\`), such as a user ID. Before, InfluxDB refused these events.

This applies if you use log events (`Butler-SOS.logEvents`) or user events (`Butler-SOS.userEvents`) and
store them in InfluxDB 1 or 2. No setting is added or changed.

---

## What was wrong

Butler SOS stores each event with a number of **tags**, such as the host, the log level, the subsystem
and the user. They are what you filter and group by in a Grafana dashboard. The message and other details
are stored as **fields**.

InfluxDB reads a backslash at the end of a tag as part of the separator after it, so the tag runs on into
the next one. InfluxDB 1 and 2 then refused the event, and it was lost.

The same was true for the tags that you add yourself in the configuration file
(`Butler-SOS.logEvents.tags` and `Butler-SOS.userEvents.tags`), and for the categories of log events. A
backslash at the end of the name or the value of one of your own tags affected every event of that kind.

A backslash in the middle of a text, such as the one in `LAB\goran`, was not a problem.

---

## What happens now

Backslashes at the end of a tag are left out. All others stay:

| Text in the event | Tag in InfluxDB 1 and 2 |
| --- | --- |
| The host `srv1\` | `srv1` |
| The full user name `LAB\goran\` | `LAB\goran` |
| The full user name `LAB\Anna\ Berg` | `LAB\Anna\ Berg` |
| The task name `D:\Reports\` | `D:\Reports` |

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
```

For user events, look for `USER EVENT` in place of `LOG EVENT`.

---

## Data stored before the upgrade

Butler SOS doesn't change what is already stored. Events that InfluxDB refused before the upgrade can't be
brought back.
