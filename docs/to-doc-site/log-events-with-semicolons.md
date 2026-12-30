# Log Events With Semicolons Are Stored With the Right Values

From version 15.9.2, a semicolon (`;`) in the text of a log event no longer mixes up the details of that
event. Before, the text was cut off at the semicolon, and details such as the user, the task and the app
were stored under the wrong names.

This applies if you use log events (`Butler-SOS.logEvents`) from the Qlik Sense engine, proxy, repository
or scheduler service, or engine performance events. No setting is added or changed, and the log appender
files on the Qlik Sense servers stay as they are.

---

## What was wrong

Qlik Sense sends each log event to Butler SOS as one line of text, with a semicolon between the fields. A
message can have a semicolon in it too, and so can a user ID or a task name. Butler SOS took each one for
the end of a field, so every field after it ended up one place too far along.

This is what a warning from the scheduler looked like, with the message `Request failed; retry in 5 s`:

| Field                         | Before                       | From version 15.9.2            |
| ----------------------------- | ---------------------------- | ------------------------------ |
| Message                       | `Request failed`             | `Request failed; retry in 5 s` |
| Exception message             | ` retry in 5 s`              | (empty)                        |
| User directory                | (empty)                      | `LAB`                          |
| User ID                       | `LAB`                        | `anna`                         |
| Task name                     | `LAB\anna`                   | `Daily reload`                 |
| App name                      | `Daily reload`               | `Sales`                        |
| Task ID, app ID, execution ID | In the wrong place, or empty | Right                          |

The wrong values went to every destination that log events are sent to: InfluxDB, MQTT and New Relic.

Engine performance events have no message, but they do have a user ID. With a semicolon in it, such as
`userdirectory=lab; userid=anna`, the app ID, the method and the times ended up in the wrong place too. The
filters for engine performance monitoring were then compared with the wrong app, method and object type.

The host, the log level, the subsystem and the time of an event were always right, as they come before the
message and the user.

---

## What happens now

The message, the exception message, the user ID, the task name and the app name are stored whole, with
their semicolons, and every other detail is stored under its own name. A text can be up to 1,000
characters long, as before.

**Events without a semicolon in a text or a name are stored and sent just as before.** The same goes for
events with fewer fields than usual.

### Semicolons without a space after them

In the logs of Qlik Sense, a semicolon in a text or a name is followed by a space, and Butler SOS uses
that to tell it from the end of a field. A semicolon without a space after it can't always be told apart.
Butler SOS then compares the fields with what they normally hold, such as a time or a number, and picks
the best match. If that doesn't settle it, the event is read as before. This leaves a few things to know
about:

- **In an exception message,** the text before the last semicolon is stored at the end of the message
  instead. No text is lost.
- **In a user ID, a command or an origin,** some details of the event can still be stored under the wrong
  names. The same goes for an event that names no user, task or app.
- **In an app name,** the text before the semicolon can be stored at the end of the task name. The app
  `Sales;North` with the task `Daily` is then stored as the app `North` with the task `Daily;Sales`.
- **In a context,** the text is cut off at the semicolon.
- **In an engine event,** an ID or a word that stands alone between two semicolons can be stored as a hash,
  a short value computed from it, just like the proxy session ID of the event.

### If you have changed the log appender files

Events with extra fields at the end are read as before, and the extra fields are ignored. With a semicolon
in a text or a name, they are now stored with the right values too. One thing stays as it was: for engine
events with extra fields, a hash can be stored in place of the user directory or the user ID.

---

## What you may need to do

Nothing, in most cases. Have a look at these if you use them:

- **Categorisation rules** (`Butler-SOS.logEvents.categorise.rules`) are now compared with the whole
  message. A rule that looks for how a message ends, or for the exact message, may have been written for
  the part before the semicolon. A rule can now also match text after a semicolon.
- **Dashboards and alerts** that group log events by user, task or result code no longer get the wrong
  values from new events.
- **Filters for engine performance monitoring** now also match events from users with a semicolon in their
  user ID, so you may see more of those events, or fewer.
- **MQTT subscribers and scripts** that read the message get the whole text.

---

## Data stored before the upgrade

Butler SOS doesn't change what is already stored. Older events that had a semicolon in their text keep the
wrong values. In InfluxDB, some of these are tags, such as the user, the task name and the result code, so
they stay in drop-down lists for as long as that data is kept.

To find such events, look for an exception message that starts with a space. This is the condition in a
query for InfluxDB 1:

```text
"exception_message" =~ /^ /
```

It finds events from the proxy, repository and scheduler services. Engine events have no exception
message, so it doesn't find those.
