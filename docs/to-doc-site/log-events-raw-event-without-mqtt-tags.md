# Log Events in InfluxDB No Longer Hold Tags Meant for MQTT

Butler SOS stores each log event as it was received in the InfluxDB field `raw_event`. If log events were
also sent to MQTT, the tags that Butler SOS adds to the MQTT message ended up in that field too. They no
longer do, so `raw_event` is the same with and without MQTT.

This applies if you send log events both to MQTT (`Butler-SOS.logEvents.sendToMQTT`) and to InfluxDB 1, 2
or 3 (`Butler-SOS.logEvents.sendToInfluxdb`). The change is in the first release after 15.9.2. No setting
is added or changed.

---

## What changes

Before, `raw_event` ended with a `tags` part, with the tags from `Butler-SOS.logEvents.tags`, or empty if
there were none:

```text
{"source":"qseow-repository","level":"WARN","host":"srv1", … ,"user_full":"LAB\\anna","tags":{"qs_env":"prod"}}
```

Now it ends without it:

```text
{"source":"qseow-repository","level":"WARN","host":"srv1", … ,"user_full":"LAB\\anna"}
```

- **The MQTT messages are not changed.** They still have the tags.
- **The InfluxDB tags are not changed.** The tags from `Butler-SOS.logEvents.tags` are still stored as
  tags of each log event, which is where to filter and group by them.

---

## What you may need to do

Nothing, unless you have a query or a script that reads `tags` out of `raw_event`. If so, use the tags of
the log event instead. Data that is already stored is not changed.
