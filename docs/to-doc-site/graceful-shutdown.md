# Butler SOS Writes Out Its Data Before It Stops

When Butler SOS is told to stop, it now finishes the work it has accepted before it exits. Events
that have arrived are processed, data held in memory is written to its destinations, and the
connections to those destinations are closed properly. Before, everything Butler SOS held in
memory at the moment it stopped was lost.

This applies to every way of stopping Butler SOS:

- **Ctrl+C** in a console window;
- **the Windows service** being stopped, which sends Ctrl+C;
- **`docker stop`**, `docker compose down`, Kubernetes, and **systemd** (`systemctl stop`), which
  send SIGTERM;
- **closing the terminal window** Butler SOS runs in, on Linux and macOS, which sends SIGHUP.
  The console is gone by then, so what Butler SOS logs while it stops goes only to its log files,
  when `Butler-SOS.fileLogging` is on. Outside a terminal, SIGHUP reloads the config instead (see
  the page on reloading the config).

Nothing needs to be configured. The behaviour is on by default.

**When the console goes away** while Butler SOS runs, for example because its terminal was closed
or the program reading its output ended, what Butler SOS writes to it is lost, and the errors this
gives are ignored. With
`Butler-SOS.fileLogging` on, it carries on, and says so once in its log files. With file logging
off, it carries on in a terminal, where closing the terminal stops it as above. Anywhere else, such
as in a Docker container where the console is the log, nothing would record what it logs, so it
exits with code 1, and a restart policy starts it again.

---

## What was lost before

Butler SOS keeps some data in memory for a while before it writes it, so that it can write many
records at once rather than one at a time. When Butler SOS stopped, all of that was thrown away:

- **Audit events buffered for InfluxDB, Parquet and QVD.** These destinations write every
  `writeFrequency` milliseconds (20 seconds by default). Up to one full interval of audit events
  was lost on every stop, restart, upgrade or host reboot. The audit events API had already told
  the sender that those events were accepted.
- **Events waiting in the user event, log event and audit event queues**, which Butler SOS had
  received but not yet processed.
- **Event counts and queue metrics** gathered since they were last written to InfluxDB.
- **A health check or user session poll that was under way**, together with what it had fetched
  from Qlik Sense.

---

## What happens now when Butler SOS stops

Butler SOS stops in five steps, in this order. The order matters: nothing new comes in while the
data already accepted is written.

| Step | What Butler SOS does |
| --- | --- |
| 1. Stop taking in events | Closes the UDP servers for user events and log events, and the audit events API. A request to the audit API that is being answered finishes first, and its connection is closed once the answer has been sent. An audit event that is still arriving when the stop begins is not taken in: see [Audit events that arrive during the stop](#audit-events-that-arrive-during-the-stop). |
| 2. Stop the pollers and timers | Stops polling the Qlik Sense health check API, user sessions and app names, and stops the heartbeat, uptime monitor and other timers. A poll that is under way gets half a second to finish, so that what it has fetched is passed on. After that its request to Qlik Sense is cancelled, and the servers it has not reached yet are skipped. If that was the request for app names, Butler SOS keeps the app names it already had. |
| 3. Process the events already received | Works through the events left in the user event, log event and audit event queues, and waits for the writes to InfluxDB, MQTT and New Relic that these events, the last polls and the uptime monitor started. |
| 4. Write buffered data | Writes the audit events buffered for InfluxDB, Parquet and QVD, the event counts, and the queue metrics. From version 15.9.1, that includes the event counts and queue metrics of earlier writes that InfluxDB has not confirmed. |
| 5. Close connections | Closes the connections to InfluxDB and MQTT, and the web servers for Prometheus, the config visualisation and the Docker health check. |

New Relic receives its data as it is gathered, so there is nothing buffered to send to it.

### How long stopping takes

Usually well under a second. Each step has its own time limit, so that a destination that does
not answer cannot hold up the steps after it: a step that goes over its limit is given up on and
the next step runs. The limits are set so that every step, the last one included, always gets
its turn. All five steps together get at most 6.5 seconds. Writing out the last log lines
afterwards takes at most 2 seconds more.

That keeps Butler SOS more than a second inside the 10 seconds `docker stop` waits by default
before it kills a container, and well inside the 15 seconds the Windows service waits. You do
not need to raise `stop_grace_period` in Docker Compose, or `--stop-timeout` with `docker run`.

### Audit events that arrive during the stop

An audit event that has arrived in full when the stop begins is accepted, and is stored as
described above. One that arrives in full only after that is refused, as there may be nothing left
to store it: the audit events API answers with HTTP status 503 and the reason
`Butler SOS is stopping`, and logs a warning.

Audit.qs sends such an event again a few times over the next minutes. The event is stored if Butler
SOS is running again by then, and the user still has the page open.

### Browsers that keep their connection open

A browser keeps its connection to the audit events API open after an event, and uses it again for
the next one. When Butler SOS stops, it closes these connections: at once if nothing is being
answered on them, and otherwise as soon as the answer has been sent. The browser gets its answer,
and makes a new connection when Butler SOS is running again.

Before version 15.9.0, Butler SOS left a connection open if it was answering a request on it when
the stop began, and waited for the browser to close it. The first step then ran out of time, Butler
SOS logged the warning below, and it exited with code 1. No accepted audit event was lost.

```text
MAIN: Stop step "stop taking in events" did not finish within 500 ms. Going on with the next one.
```

The same warning is still logged, and the exit code is still 1, when half a second is not enough for
a client to finish sending a request it has begun, or when a client has connected but not sent
anything. Accepted audit events are not lost then either.

### Pressing Ctrl+C twice

A second Ctrl+C (or SIGTERM) within a second of the first is taken to be the same request,
delivered twice, and is ignored: Butler SOS goes on writing out its data. Some terminals and
process managers send the signal twice for one key press. A second Ctrl+C after that ends
Butler SOS at once, without waiting for the remaining steps, and it exits with code 1. Use it
only when a stop seems stuck.

### What you see in the log

A clean stop now looks like this:

```text
2026-12-04T18:52:54.742Z info: MAIN: Received SIGTERM. Butler SOS is stopping.
2026-12-04T18:52:54.743Z info: [UDP] User activity server socket closed
2026-12-04T18:52:54.743Z info: [UDP] Log events server socket closed
2026-12-04T18:52:54.743Z info: AUDIT API: Stopped
2026-12-04T18:52:54.743Z info: AUDIT PARQUET: Writing 5 buffered events before stopping
2026-12-04T18:52:54.747Z info: AUDIT PARQUET: Wrote 5 events to /data/audit/parquet/20261204_part1.parquet
2026-12-04T18:52:54.748Z info: MAIN: Butler SOS stopped cleanly.
```

The lines in between depend on which features are enabled. At log level `verbose`, Butler SOS
also names each step as it starts it, for example `MAIN: Stopping: write buffered data`.

The `[UDP] ... server socket closed` lines used to be logged as warnings. They are now
information: the sockets are closed on purpose.

---

## Log messages

| Message | Level | Meaning |
| --- | --- | --- |
| `MAIN: Stopping: <step>` | verbose | Butler SOS started this step of the stop. |
| `[UDP Queue] Processing the <n> message(s) still in the <queue> queue before stopping` | info | Events had arrived but were not yet processed when Butler SOS was told to stop. They are processed now. `<queue>` is `user_events`, `log_events` or `audit_events`. |
| `AUDIT PARQUET: Writing <n> buffered events before stopping` | info | The Parquet destination writes the audit events it held. |
| `AUDIT QVD: Writing <n> buffered events before stopping` | info | The same, for the QVD destination. |
| `AUDIT INFLUX BUFFER: Writing <n> buffered point(s) before stopping` | info | The same, for the InfluxDB audit destination. |
| `AUDIT PARQUET: <n> buffered events could not be written before stopping, and are lost` | error | The write failed, for example because the disk was full or the folder could not be written to. The reason is in an error line just before this one. Butler SOS goes on stopping, and exits with code 1. The same message exists for `AUDIT QVD` and, with `point(s)`, for `AUDIT INFLUX BUFFER`. |
| `AUDIT PARQUET: An audit event came in after the buffered events were written at stop, and is lost. Any more are logged at verbose.` | error | An audit event was still being processed when the time for processing the received events ran out, and reached the Parquet destination after it had written its buffer. That event is not written. The same message exists for `AUDIT QVD`. Butler SOS exits with code 1. |
| `AUDIT PARQUET: An audit event came in after the buffered events were written at stop, and is lost (<n> so far)` | verbose | The same, for each further event that came in too late, with how many were lost so far. Only the first one is logged as an error, so that a full queue does not fill the log with errors. |
| `EVENT COUNTS: Storing the last event counts before stopping` | verbose | The event counts gathered since the last write are written to InfluxDB. |
| `EVENT COUNT V1: InfluxDB has not confirmed <n> point(s) for <n> event(s). Sending them again, with the last ones, before stopping` | info | From version 15.9.1. InfluxDB was away or had not answered yet when the stop began. No event is counted twice by this. The line starts with `REJECTED EVENT COUNT` for the counts of rejected events, and with `USER EVENT QUEUE METRICS`, `LOG EVENT QUEUE METRICS` or `AUDIT EVENT QUEUE METRICS` for queue metrics. `V1` is the InfluxDB version: `V1`, `V2` or `INFLUXDB V3`. |
| `EVENT COUNT V1: <n> point(s) for <n> event(s) could not be stored before stopping, and are lost` | error | From version 15.9.1. InfluxDB did not store the last counts, usually because it is down. The reason is in an error line just before this one. Butler SOS exits with code 1. The same message exists for the counts and metrics named in the row above. Lost queue metrics do not change the exit code. |
| `AUDIT API: Dropped audit event - Butler SOS is stopping type=<event type> eventId=<ID> ip=<address>` | warn | An audit event arrived in full after the stop had begun, and was refused with status 503. Audit.qs sends it again later. |
| `AUDIT API: Stopped` | info | The audit events API takes no more requests. |
| `INFLUXDB: Error closing the connection to InfluxDB: <reason>` | warn | Closing the InfluxDB connection failed. With InfluxDB v2, the points the connection still held may not have been written. Butler SOS goes on stopping, and exits with code 1. |
| `MAIN: Stop step "<step>" did not finish within <n> ms. Going on with the next one.` | warn | A step took longer than its time limit, usually because a destination did not answer. For `stop taking in events`, see [Browsers that keep their connection open](#browsers-that-keep-their-connection-open). Butler SOS goes on with the next step, and exits with code 1. |
| `MAIN: Stop step "<step>" was still waiting for <what>.` | warn | Follows a line saying that a step ran out of time, and names what it was waiting for. For `process the events already received` that can be `writes to MQTT (2), InfluxDB (1)`: those destinations did not answer in time, often because they are down or cannot be reached. Check them rather than the event queues. |
| `MAIN: Stop step "<step>" failed: <reason>` | error | Something in that step failed. The reason names what. Butler SOS goes on with the next step, and exits with code 1. |
| `HEALTH: Gave up on the health check of server '<name>' (<host>): Butler SOS is stopping` | verbose | A health check was still waiting for Qlik Sense when Butler SOS stopped, and was cancelled. It is not counted as an error. |
| `PROXY SESSIONS: Gave up on the session poll of server '<name>' (<host>), virtual proxy '<prefix>': Butler SOS is stopping` | verbose | The same, for a user session poll. |
| `APP NAMES: Gave up on getting app names from the repository db: Butler SOS is stopping` | verbose | The same, for the app names. Butler SOS keeps the app names it already had. |
| `TELEMETRY: Could not send the last telemetry before stopping: <reason>` | verbose | The anonymous telemetry could not be sent in time, for example because the telemetry host cannot be reached from this server. It does not change the exit code. |
| `MAIN: Received <signal> again. Butler SOS is already stopping.` | info | A second Ctrl+C or SIGTERM came within a second of the first, and was ignored. |
| `MAIN: Received <signal> again while stopping. Exiting now.` | warn | A second Ctrl+C or SIGTERM came later than that. Butler SOS exits at once, with code 1, without finishing the stop. |
| `MAIN: Stopping took too long, at "<step>". Exiting anyway.` | warn | The 6.5 seconds for all steps ran out. Butler SOS exits with code 1. |
| `MAIN: Butler SOS stopped, but not every stop step finished.` | warn | The last line of a stop where a step failed or ran out of time. Exit code 1. A stop that comes while a config reload stops the services counts the reload's steps too. |
| `MAIN: The console Butler SOS writes to has gone away (<code>). Butler SOS carries on, and logs to its log files only.` | warn | The console went away, and file logging is on. Butler SOS keeps running. `<code>` is the error the console gave, such as `EIO` or `EPIPE`. |

---

## Exit codes

| Exit code | Meaning |
| --- | --- |
| 0 | Butler SOS stopped cleanly, and everything it held was written. Two things can still be missing, and the log says so if they are: queue metrics, and event counts that InfluxDB refuses and would refuse every time (look for a line with `InfluxDB refused`). |
| 1 | Butler SOS stopped, but at least one step failed or ran out of time, or a second Ctrl+C ended the stop early. A step fails when data it held could not be written, other than queue metrics. Check the log for which. Some data may not have been written. |
| 129 / 130 / 143 | Butler SOS was stopped before it had finished starting (after SIGHUP / Ctrl+C / SIGTERM). 130 and 143 are unchanged from earlier versions. |

A container or service that you stop yourself, with `docker stop` or `systemctl stop`, is not
restarted by its restart policy, whatever the exit code. The exit code is there for you and your
monitoring: a 1 says that the log is worth a look.

---

## What is still not covered

- **Events that Qlik Sense sends while Butler SOS is stopped are not received.** Qlik Sense sends
  user events and log events over UDP and does not send them again, so events sent between the
  moment Butler SOS closes its UDP servers and the moment it is running again are lost. This is
  how it has always been, and keeping restarts short keeps the gap short.
- **A destination that is down when Butler SOS stops** cannot receive the buffered data. Butler
  SOS tries to write it within the time limits above, logs what could not be written, and stops.
- **Event counts with only `eventCount` turned on, up to version 15.9.0.** In those versions, the
  event counts are only written to InfluxDB when
  `Butler-SOS.qlikSenseEvents.rejectedEventCount.enable` is `true` too. From version 15.9.1,
  `Butler-SOS.qlikSenseEvents.eventCount.enable` is enough, also when Butler SOS stops.
- **A forced kill** (`docker kill`, `kill -9`, ending the process in Task Manager, a power cut)
  gives Butler SOS no chance to write anything, as before.
