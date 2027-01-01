# Rules That Drop Log Events Now Drop Them

A categorisation rule with `action: drop` now does what it says: log events that match it are not sent to
InfluxDB, MQTT or New Relic. Until now, such events were sent on like all others, only without a category.

**If you have a rule with `action: drop`, fewer log events are stored after the upgrade.** Look through
those rules before you upgrade.

This applies if categorisation of log events is on (`Butler-SOS.logEvents.categorise.enable`). The change
is in the first release after 15.9.2. No setting is added or changed.

---

## What changes for drop rules

This rule drops all warnings that start with `Known noise`:

```yaml
Butler-SOS:
    logEvents:
        categorise:
            enable: true
            rules:
                - description: Leave out known noise
                  logLevel:
                      - WARN
                  action: drop
                  category: # Needed also for drop rules, but not used by them
                      - name: qs_log_category
                        value: noise
                  filter:
                      - type: sw
                        value: Known noise
```

| A log event that matches the rule                              | Before                   | Now         |
| -------------------------------------------------------------- | ------------------------ | ----------- |
| InfluxDB, MQTT and New Relic                                   | Sent, without a category | Not sent    |
| Number of received events (`event_count` in InfluxDB)          | Counted                  | Not changed |
| Number of rejected events (`rejected_event_count` in InfluxDB) | Not counted              | Counted     |

- **A drop rule always wins.** If an event matches both a drop rule and other rules, it is dropped,
  whatever order the rules are in.
- **Upper and lower case don't matter** in `action`, `logLevel` and the `type` of a filter. Until now,
  `action: Drop` was accepted but worked like `categorise`, and a filter with `type: SW` never matched. The
  text to look for, in `value`, is still case sensitive.
- **To see how many events are dropped,** turn on `Butler-SOS.qlikSenseEvents.rejectedEventCount.enable`.
  It also needs `Butler-SOS.qlikSenseEvents.influxdb.enable` and `Butler-SOS.influxdbConfig.enable`. If any
  of the three is off, nothing is counted, and there is no warning about it. There is one number for each
  Qlik Sense service, such as `qseow-repository` in the tag `source`. Performance events (`qseow-qix-perf`)
  that a rule drops are not in this number, as it only has those that the performance monitor's own filters
  leave out.
- **To see each dropped event,** set the log level of Butler SOS to `debug` for a while. The log then has a
  line for each of them, which starts with `LOG EVENT: Dropped a log event from`.

---

## Performance events are no longer lost

Performance events from the Qlik Sense engine (`qseow-qix-perf`) have no message text. If the log level of
such an event was listed in any of the rules, the event was lost, whatever the rule did. This is most
likely with rules for the log level `INFO`. The Butler SOS log had these errors for each lost event:

```text
LOG EVENT CATEGORISATION: Error processing log event: Cannot read properties of undefined (reading 'startsWith')
LOG EVENT: Error handling message: Cannot read properties of null (reading 'category')
```

The first line can also end with `endsWith` or `includes`, depending on the rule.

These events are now stored. They get the default category, if you use one
(`Butler-SOS.logEvents.categorise.ruleDefault`).

A rule whose filter has an empty text (`value: ""`) matches every event of its log levels, and that now
includes performance events.

---

## What you may need to do

- **Look through your rules with `action: drop`,** and rules where `action` or `type` has upper case
  letters. Remove a rule, or change it to `action: categorise`, if you want to keep the events it matches.
- **Look through alerts and dashboards** that use log events which a drop rule matches. They no longer get
  any new ones.
- **Expect more performance events** if you have rules for the log level of those events.

Data that is already stored is not changed.
