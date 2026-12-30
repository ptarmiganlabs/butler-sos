# Log and User Events With Semicolons Are Stored With the Right Values

From version 15.9.2, a semicolon (`;`) in the text of a log event, or in the user ID of a user event, no
longer mixes up the details of that event. Before, the text was cut off at the semicolon, and details such
as the user, the task and the app were stored under the wrong names.

This applies if you use one of these:

- **Log events** (`Butler-SOS.logEvents`) from the Qlik Sense engine, proxy, repository or scheduler
  service, or engine performance events.
- **User events** (`Butler-SOS.userEvents`), which tell when users open and close sessions and connections.

No setting is added or changed, and the log appender files on the Qlik Sense servers stay as they are.

---

## What was wrong

Qlik Sense sends each event to Butler SOS as one line of text, with a semicolon between the fields. A
message can have a semicolon in it too, and so can a user ID or a task name. Butler SOS took each one for
the end of a field, so every field after it ended up one place too far along.

The wrong values went to every destination that the events are sent to: InfluxDB, MQTT and New Relic.

### Log events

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

Engine performance events have no message, but they do have a user ID. With a semicolon in it, such as
`userdirectory=lab; userid=anna`, the app ID, the method and the times ended up in the wrong place too. The
filters for engine performance monitoring were then compared with the wrong app, method and object type.

The host, the log level, the subsystem and the time of a log event were always right, as they come before
the message and the user.

### User events

The message of a user event comes last, so semicolons in it were never a problem. A semicolon in the user
ID was. This is what an event looked like for the user ID `userdirectory=lab; userid=anna`:

| Field               | Before                               | From version 15.9.2              |
| ------------------- | ------------------------------------ | -------------------------------- |
| User ID             | `userdirectory=lab`                  | `userdirectory=lab; userid=anna` |
| Origin              | ` userid=anna`                       | `AppAccess`                      |
| Context             | `AppAccess`                          | `/app/<app ID>`                  |
| App ID and app name | Missing                              | Right                            |
| Message             | The context, followed by the message | The message                      |

Users with such a user ID could not be left out with `Butler-SOS.userEvents.excludeUser`, as only the part
before the semicolon was compared with the list. If you count events
(`Butler-SOS.qlikSenseEvents.eventCount`), these were counted under the wrong subsystem.

A semicolon in the context cut the context off there, and the rest of it was put before the message.

The host, the command and the user directory of a user event were right.

---

## What happens now

**In log events,** the message, the exception message, the user ID, the task name and the app name are
stored whole, with their semicolons, and every other detail is stored under its own name.

**In user events,** the same goes for the user ID and the context.

A text can be as long as before, such as 1,000 characters for a message and 100 for a user ID.

**Events without a semicolon in a text or a name are stored and sent just as before.** The same goes for
events with fewer fields than usual.

### Semicolons without a space after them

In the logs of Qlik Sense, a semicolon in a text or a name is followed by a space, and Butler SOS uses
that to tell it from the end of a field. A semicolon without a space after it can't always be told apart.
Butler SOS then compares the fields with what they normally hold, such as a time or a number, and picks
the best match. If that doesn't settle it, the event is read as before. This leaves a few things to know
about in log events:

- **In an exception message,** the text before the last semicolon is stored at the end of the message
  instead. No text is lost.
- **In a user ID, a command or an origin,** some details of the event can still be stored under the wrong
  names. The same goes for an event that names no user, task or app.
- **In an app name,** the text before the semicolon can be stored at the end of the task name. The app
  `Sales;North` with the task `Daily` is then stored as the app `North` with the task `Daily;Sales`.
- **In a context,** the text is cut off at the semicolon.
- **In an engine event,** an ID or a word that stands alone between two semicolons can be stored as a hash,
  a short value computed from it, just like the proxy session ID of the event.

In a user event, a semicolon without a space after it still ends the user ID or the context, as before. In
the message, any semicolon is fine.

### If you have changed the log appender files

**Log events** with extra fields at the end are read as before, and the extra fields are ignored. With a
semicolon in a text or a name, they are now stored with the right values too. One thing stays as it was:
for engine events with extra fields, a hash can be stored in place of the user directory or the user ID.

**User events** should not have a space after the semicolons between the fields. If your file adds one, such
as before the message, the start of a message that has a semicolon without a space after it can be stored
at the end of the context. The files that come with Butler SOS have no such spaces.

---

## What you may need to do

Nothing, in most cases. Have a look at these if you use them:

- **Categorisation rules** (`Butler-SOS.logEvents.categorise.rules`) are now compared with the whole
  message. A rule that looks for how a message ends, or for the exact message, may have been written for
  the part before the semicolon. A rule can now also match text after a semicolon.
- **Users to leave out of user events** (`Butler-SOS.userEvents.excludeUser`) are now compared with the
  whole user ID. If you have an entry with only the part before the semicolon, such as
  `userdirectory=lab`, it no longer matches. Change it to the whole user ID, one entry for each user:

    ```yaml
    excludeUser:
        - directory: LAB
          userId: 'userdirectory=lab; userid=anna'
    ```

- **Dashboards and alerts** that group log events by user, task or result code, or user events by user,
  origin or app, no longer get the wrong values from new events. Users whose IDs start in the same way,
  such as `userdirectory=lab; userid=anna` and `userdirectory=lab; userid=bo`, are now told apart.
- **Scrambled users in New Relic** (`Butler-SOS.userEvents.sendToNewRelic.scramble`) get a new scrambled
  value if there is a semicolon in their user ID, as it's now computed from the whole ID.
- **Filters for engine performance monitoring** now also match events from users with a semicolon in their
  user ID, so you may see more of those events, or fewer.
- **MQTT subscribers and scripts** that read the message get the whole text.

---

## Data stored before the upgrade

Butler SOS doesn't change what is already stored. Older events that had a semicolon in their text keep the
wrong values. In InfluxDB, some of these are tags, such as the user, the task name and the result code, so
they stay in drop-down lists for as long as that data is kept.

To find such log events, look for an exception message that starts with a space. This is the condition in
a query for InfluxDB 1:

```text
"exception_message" =~ /^ /
```

It finds events from the proxy, repository and scheduler services. Engine events have no exception
message, so it doesn't find those.

To find such user events, look for an origin that starts with a space:

```text
"origin" =~ /^ /
```

In New Relic, the same applies to `qs_origin` in older `qs_userEvent` events: it can hold a part of the user
ID, such as ` userid=anna`. That part isn't scrambled, even if
`Butler-SOS.userEvents.sendToNewRelic.scramble` is on.
