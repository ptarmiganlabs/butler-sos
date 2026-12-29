# Event Counts Are Stored When Their Own Setting Is On

Butler SOS can count the log events and user events it receives, and store the counts in InfluxDB. It can
also count the log events that it rejects because of your filter settings. From version 15.9.1, each of the
two counts works on its own. Before, they only worked when both were turned on.

The counts are also more reliable: each server is counted under its own name, and events without a host or
subsystem are no longer left out.

**Your event counts can go up after the upgrade,** and counts stored before it may be too low. No setting is
added or changed.

---

## Who is affected

You are affected if you store event counts in InfluxDB (`Butler-SOS.qlikSenseEvents.influxdb.enable` is
`true`), with InfluxDB 1, 2 or 3. These are the settings this page is about:

| Setting                                                                    | What it counts                                                                                 |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Butler-SOS.qlikSenseEvents.eventCount.enable`                             | Log events and user events, for each host and subsystem                                        |
| `Butler-SOS.qlikSenseEvents.rejectedEventCount.enable`                     | Log events that Butler SOS rejects because of your filters                                     |
| `Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable` | Adds engine performance events to the rejected events. Needs `rejectedEventCount` to be on too |

---

## What was wrong

| `eventCount` | `rejectedEventCount` | Up to 15.9.0                                                                                     | From 15.9.1                              |
| ------------ | -------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| On           | On                   | Both counts were stored                                                                          | Both counts are stored                   |
| On           | Off                  | **Nothing was stored**                                                                           | The event counts are stored              |
| Off          | On                   | **Nothing was stored in InfluxDB 1 and 3.** InfluxDB 2 worked, but with an error line in the log | The counts of rejected events are stored |
| Off          | Off                  | Nothing is counted                                                                               | Nothing is counted                       |

With `eventCount` off and `rejectedEventCount` on, the log had one of these lines every time the counts should
have been stored. The first is for InfluxDB 1 and 3, the second for InfluxDB 2:

```text
error: Unhandled promise rejection: TypeError: Cannot read properties of null (reading 'getLogEvents')
error: EVENT COUNT V2: Error saving event counts: TypeError: Cannot read properties of null (reading 'getLogEvents')
```

With InfluxDB 1 and 3, Butler SOS also ended with exit code 1 when you stopped it, as it does when something
goes wrong during a stop.

With `trackRejectedEvents` on and `rejectedEventCount` off, the log had a line like this for every rejected
performance event:

```text
error: Unhandled promise rejection: TypeError: Cannot read properties of null (reading 'addRejectedLogEvent')
```

None of these lines appear in version 15.9.1.

To see what Butler SOS stores, look for one of these lines when it starts. The first one names both counts, or
just the one that is on. The second one means that neither is stored:

```text
info: EVENT COUNTS: Storing event counts and rejected event counts in InfluxDB
info: EVENT COUNTS: Feature is disabled in config file. Skipping setup of timer for storing event counts to InfluxDB
```

---

## A message at start-up when a setting is missing

Tracking rejected performance events does nothing unless rejected events are also counted and stored. Butler
SOS now says so once when it starts, and again if you reload the configuration:

```text
warn: CONFIG: Rejected performance events are not counted. Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable is on, but also needs Butler-SOS.qlikSenseEvents.rejectedEventCount.enable to be on.
```

The line names every setting that is missing. Turn those on if you want the counts. Otherwise, turn
`trackRejectedEvents` off.

---

## Which host an event is counted under

Log events are counted by source, host and subsystem. Two things were wrong with the host and subsystem.

**Sources that are turned off.** Butler SOS also counts log events from Qlik Sense services that you have
turned off under `Butler-SOS.logEvents.source`. Those events were counted with the row number of the log line
as the host, and the host as the subsystem. One server could show up as thousands of different hosts, with
names such as `4711`. Now they are counted by their real host and subsystem, just like other events.

**Events without a host or subsystem.** User events where one of these was empty weren't counted at all, and
gave an error line in the log. The same was true of log events from sources that are turned off or unknown,
and of engine performance events when performance monitoring is turned off. Now they are counted with the
value `Unknown`, as other log events already were. For user events, the subsystem is the origin of the event,
such as `AppAccess`.

---

## A limit on the number of different counts

Butler SOS keeps one counter in memory for each different combination of values, until the counts are stored.
There is now a limit on how many counters there can be at a time:

| Events                        | Highest number of counters |
| ----------------------------- | -------------------------- |
| Log events from Qlik Sense    | 10,000                     |
| Log events from other sources | 100                        |
| User events                   | 10,000                     |
| Rejected events               | 10,000                     |

Qlik Sense normally stays far below these limits. Events above a limit are still counted, but together, with
`Other` as their host, subsystem, app and so on. The total is right. The log says so once for each time
the counts are stored:

```text
warn: EVENT COUNTS: There are more than 100 different combinations to count for log events from unknown sources. The rest are counted together as "Other", until the counts have been stored.
```

If you see this line for **unknown sources**, something other than Butler SOS's own log appenders in Qlik
Sense sends messages to the UDP port for log events. Look at the `source` and `host` values in the event
count measurement to find out what it is. If you see the line for one of the other kinds, look in the
measurement for values you don't recognise.

Long values are also shortened before they are counted: hosts, sources, app IDs, methods and object types to
100 characters, and subsystems and app names to 200. A backslash at the end of a value is left out, because
InfluxDB would otherwise refuse the count, or store it under a different value. With InfluxDB 3, every
backslash is left out of the counts, because it also refuses one right before a space or a comma. That
includes the tags you add to the counts in the configuration file.

**The limit is for each time the counts are stored, not for InfluxDB as a whole.** If new values keep coming,
the number of series in InfluxDB still grows, only more slowly.

---

## What you may need to do

- **Dashboards and alerts on event counts:** expect higher numbers after the upgrade, and check that alert
  limits still fit. They can be higher because counts are stored that weren't before, and because events
  without a host or subsystem are included.
- **Queries that pick out hosts or subsystems by name:** if one of your sources is turned off, its events now
  have the real host as `host`. They used to have it as `subsystem`.
- **If you turned on `rejectedEventCount` only to get the event counts stored,** you can turn it off again.

---

## Data stored before the upgrade

Butler SOS doesn't change what is already stored:

- Counts from before version 15.9.1 may be too low. The events that were left out can't be added afterwards.
- Hosts that are really row numbers stay in charts and drop-down lists until InfluxDB removes that data, at
  the end of your retention period. Until then you can leave them out in the query. This condition for
  InfluxDB 1 leaves out hosts that are only digits:

    ```text
    "host" !~ /^[0-9]+$/
    ```
