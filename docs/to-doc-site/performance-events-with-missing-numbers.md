# Engine Performance Events with a Missing Number Are No Longer Lost

From version 15.9.0, Butler SOS stores an engine performance event in InfluxDB also when one of its
numbers is missing or can't be read. Only that number is left out. Before, the whole event was
usually lost.

This applies if you use the engine performance monitor
(`Butler-SOS.logEvents.enginePerformanceMonitor`) and store its events in InfluxDB, version 1, 2
or 3. No setting is added or changed.

---

## What was wrong

A performance event from the Qlik Sense engine holds five times, in milliseconds: `process_time`,
`work_time`, `lock_time`, `validate_time` and `traverse_time`. Now and then one of them can be empty,
or hold something that is not a number.

InfluxDB can't store such a value, and refused more than just the value:

| | InfluxDB 1 | InfluxDB 2 | InfluxDB 3 |
| --- | --- | --- | --- |
| **A performance event with an empty time** | The whole event was lost | The whole event was lost | Stored, without that time |
| **The totals of rejected events**, after one event with an empty process time | The totals for that combination of app, method and object type were lost | All totals from that write were lost | All totals from that write were lost |

The totals of rejected events are those that Butler SOS keeps for performance events that don't match
your filters, when `Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable` is
`true`. They hold the number of events, and the sum of their process times.

The log had lines like these when it happened:

```text
error: LOG EVENT V1: Error saving log event: Error: Failed to write 1 of 1 point(s): ...
error: LOG EVENT V2: Error saving log event: Error: invalid float value for field 'process_time': NaN
error: REJECTED EVENT COUNT V2: Error saving rejected event counts: Error: invalid float value for field 'process_time': NaN
error: REJECTED LOG EVENT INFLUXDB V3: Error writing data to InfluxDB: Error: invalid float value for field 'process_time': 'NaN'!
```

---

## What happens now

All three InfluxDB versions are treated the same way:

- **Performance events:** the event is stored with everything else it holds, and without the time that
  is missing. A missing time is never stored as 0.
- **Totals of rejected events:** every rejected event is counted in `counter`. `process_time` is the
  sum of the process times that could be read. If none could be read, `counter` is stored without a
  `process_time`.

`handle`, `net_ram` and `peak_ram` work as before: when Butler SOS can't read them, it stores -99 for
`handle`, and -1 for the other two. The same now goes for a value that is too large for InfluxDB to
store. Such a value also used to cost the whole event.

**MQTT messages are the same as before.** A time that can't be read is sent as `null`:

```json
{ "process_time": null, "work_time": 110.25, "lock_time": 1.5 }
```

---

## What you may notice

- **More events in InfluxDB 1 and 2**, if some of your events have a missing time. Charts that count
  performance events can go up a little after the upgrade.
- **Averages, sums and maximums of a time are still right.** InfluxDB skips the events that don't have
  that time.
- **An average for rejected events can be slightly low.** If you divide `process_time` by `counter`,
  the events without a process time are included in `counter`, but add nothing to `process_time`.
- **Fewer errors in the log.** The lines above no longer appear for this reason.

To see which times are missing, set `Butler-SOS.logLevel` to `debug` for a while and look for this
line:

```text
debug: LOG EVENT: Qix performance event has no valid number for process_time, work_time. Leaving that out.
```

---

## Data stored before the upgrade

Events and totals that were lost before version 15.9.0 can't be brought back. What was stored is
correct and needs no changes. For the time before the upgrade, the number of performance events and
the totals of rejected events may be too low.
