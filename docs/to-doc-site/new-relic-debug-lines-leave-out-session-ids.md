# New Relic: Debug Log Lines No Longer Show Proxy Session IDs

A Qlik Sense proxy session ID is the value of the user's session cookie. Anyone who has a current
one, and can reach the Qlik Sense proxy, can use it to act as that user until the session ends.

Two `debug` log lines written while sending data to New Relic used to include these IDs. They no
longer do:

- **Proxy sessions.** The line that starts `PROXY SESSIONS NEW RELIC: User sessions:` used to hold
  the ID of every open session on the virtual proxy. It now shows the session count, the user
  list and the other summary values, without the per-session details.
- **Log events.** The line that starts `LOG EVENT NEW RELIC: Payload:` used to hold the event's
  proxy session ID, in the `qs_proxy_session_id` field. It now leaves that field out.

What Butler SOS sends to New Relic did not change with this. Log events still carry
`qs_proxy_session_id` in New Relic.

This change is about the two New Relic lines only. Up to and including Butler SOS 15.8.0, New Relic,
InfluxDB, MQTT and other log lines still got the session IDs as they are. Later releases replace each ID
with a hash, a short value that can't be used as a session cookie. The names, such as
`qs_proxy_session_id`, stay the same.

---

## A log line with a corrected label

When sending a log event to New Relic, Butler SOS logs the address it sends to. That line was
labelled as a user event. It now carries the log event label:

```text
debug: LOG EVENT NEW RELIC: Event API url=https://insights-collector.eu01.nr-data.net/v1/accounts/1234567/events
```

Before, the same line started with `USER EVENT NEW RELIC:`. If you search the log for
`USER EVENT NEW RELIC` to follow user events, log events no longer show up among them.

---

## Who is affected

Sites that send proxy session metrics or log events to New Relic and run Butler SOS at `debug`
level. Butler SOS 15.5.1 and earlier wrote the IDs. The fix is in the first release after 15.5.1.

## What to do

A session ID stops working when its session ends: at logout, or when the virtual proxy's
inactivity timeout expires. IDs in older log files are therefore only a risk while those sessions
last. If debug logs from a running system were shared, for example in a support ticket, delete
the shared copies.
