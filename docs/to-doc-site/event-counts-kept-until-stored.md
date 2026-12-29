# Event Counts Are Kept Until InfluxDB Has Stored Them

Butler SOS counts the events it receives, and stores the counts in InfluxDB at a fixed interval. From
version 15.9.1, as long as Butler SOS keeps running, no count is lost and none is stored twice because
InfluxDB is slow, restarts or is away for a while. Before, the numbers could be too low or too high.

This applies to:

- **Event counts**: how many log events and user events have come in, and how many log events were rejected
  because of your filters (`Butler-SOS.qlikSenseEvents`).
- **Queue metrics**: the numbers about the queues for user events, log events and audit events
  (`queueMetrics` under `udpServerConfig` and under `Butler-SOS.auditEvents.queue`).

It works the same way for InfluxDB 1, 2 and 3. No setting is added or changed.

---

## What was wrong

- **Events that came in while the counts were being written were not counted.** They were lost with every
  write, and most of all with InfluxDB 3, which takes up to a second to confirm one. On a busy server with
  InfluxDB 3, most of the events could be missing from the counts.
- **When InfluxDB was away or slow,** event counts were lost, and queue metrics could be stored twice.
- **When InfluxDB refused one count,** others could be lost with it, or be stored over and over again.

**Your event counts can therefore go up after the upgrade,** most of all with InfluxDB 3. Queue metrics can
go up or down. The new numbers are the right ones. Numbers that are already stored are not changed.

---

## What happens now

When it is time to store the counts, Butler SOS takes them, starts counting from zero, and sends what it
took to InfluxDB. It keeps those counts in memory until InfluxDB has confirmed them:

- **If InfluxDB confirms them,** they are done.
- **If InfluxDB doesn't answer, or can't store them now,** Butler SOS sends the same counts again at the next
  interval, and goes on until they are stored. New events are counted meanwhile, and stored after them.

It is safe to send the same counts more than once: InfluxDB then replaces what it has, and doesn't add to it.

### What an outage looks like in a graph

InfluxDB has two values for the time it was away: the counts from just before the outage, and one value for
everything after that. The second one is stored when InfluxDB is back, and gets that time.

So a graph shows **a gap, and then a spike**. The spike is not a burst of events, it is the whole outage in
one value. The sum over the period is right.

An alert on a high number of events can go off when InfluxDB comes back after a long outage.

### Memory during an outage

A long outage doesn't make Butler SOS use more and more memory. There is one counter for each combination
of host, subsystem and so on, however many events there are, and at most 10,000 for each kind of event.
Events beyond that are counted together as `Other`.

---

## Counts that InfluxDB refuses

InfluxDB can refuse a count for good, for example because a field already has another type in the database.
Butler SOS then finds out which ones it refuses, stores all the others, and doesn't send the refused ones
again. The log says how many there were, and gives InfluxDB's answer:

```text
warn: EVENT COUNT V2: InfluxDB refused 1 point(s) for 12 event(s), and would refuse them every time. They are not sent again, and are not in InfluxDB. InfluxDB's answer: ...
```

A **point** is one row in InfluxDB, here the count for one host and subsystem.

If the refusal can have to do with something else, such as a token that has expired or a database that is
missing, Butler SOS keeps the counts. They are stored once you have corrected it.

---

InfluxDB 1 can also store a write but leave out some of it, for example because a limit in its own
configuration has been reached. Those counts are lost too, and the log has a line like this:

```text
warn: EVENT COUNT V1: InfluxDB stored the write but dropped 1 of 14 point(s): ...
```

---

## When Butler SOS stops

Butler SOS sends all the counts it still has before it stops, and takes up to two seconds for that. If
InfluxDB doesn't store them in that time, they are lost. The log then says so, and for event counts Butler
SOS exits with code 1:

```text
error: EVENT COUNT V1: 14 point(s) for 230 event(s) could not be stored before stopping, and are lost
```

If InfluxDB takes the connection but gives no answer at all, that line is missing. The log then has this one
instead, and Butler SOS exits with code 1, also when only queue metrics are stored:

```text
warn: MAIN: Stop step "write buffered data" did not finish within 2000 ms. Going on with the next one.
```

Lost queue metrics are logged in the same way as event counts. They don't change the exit code, unless the
stop step ran out of time.

**A config reload works like a stop.** Counts that are waiting because InfluxDB is away are lost if you
reload the config file before it is back.

---

## Log messages

Each line starts with what it is about:

| The line starts with                                                               | It is about                          |
| ---------------------------------------------------------------------------------- | ------------------------------------ |
| `EVENT COUNT`                                                                      | Counts of log events and user events |
| `REJECTED EVENT COUNT`                                                             | Counts of rejected log events        |
| `USER EVENT QUEUE METRICS`, `LOG EVENT QUEUE METRICS`, `AUDIT EVENT QUEUE METRICS` | Metrics of that queue                |

After that comes the InfluxDB version: `V1`, `V2` or `INFLUXDB V3`.

| Message                                                                                                                                                           | Level   | Meaning                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `Error saving data: <reason>`                                                                                                                                     | error   | InfluxDB could not store all of it.                                                                               |
| `<n> point(s) for <n> event(s) are kept in memory, and sent again until InfluxDB has stored them. What comes in meanwhile is counted, and stored after them.`     | warn    | Follows the first error. It is logged once for each outage. Nothing is lost, as long as Butler SOS keeps running. |
| `InfluxDB has now stored the points that were kept in memory`                                                                                                     | info    | The outage is over, and everything has been stored.                                                               |
| `InfluxDB refused <n> point(s) for <n> event(s), and would refuse them every time. They are not sent again, and are not in InfluxDB. InfluxDB's answer: <answer>` | warn    | These counts are lost. The others have been stored, or will be.                                                   |
| `<n> point(s) for <n> event(s) cannot be made, and are not stored in InfluxDB: <reason>`                                                                          | warn    | Butler SOS could not turn these counts into data for InfluxDB. They are lost.                                     |
| `The write before this one is still under way. The counts are stored after it.`                                                                                   | verbose | InfluxDB is slow, or Butler SOS is still trying again.                                                            |
| `InfluxDB has not confirmed <n> point(s) for <n> event(s). Sending them again, with the last ones, before stopping`                                               | info    | Butler SOS stops while counts are waiting, or while a write is under way.                                         |
| `<n> point(s) for <n> event(s) could not be stored before stopping, and are lost`                                                                                 | error   | InfluxDB didn't store the last counts in time.                                                                    |

For queue metrics, the text `for <n> event(s)` is left out.

---

## What to do

- **Nothing, for the upgrade itself.** Existing dashboards keep working.
- **Look at alerts and limits that are based on event counts or queue metrics.** If you set them from numbers
  that were too low, they may now go off too early.
- **Let InfluxDB come back before you restart Butler SOS or reload its config file.** Then the counts that
  are waiting are stored first.
