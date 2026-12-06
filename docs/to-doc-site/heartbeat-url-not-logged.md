# Heartbeat: The Full Heartbeat URL Is No Longer Written to the Log

Butler SOS can call a URL at a set interval, so that a monitoring service knows it is running.
You set this in `Butler-SOS.heartbeat.remoteURL`. Most heartbeat services identify your check by
a secret in that URL: an id or token in the path, a key in the query string, or a user name and
password. Anyone who has the URL can send heartbeats as if they were Butler SOS. That can hide a
real outage from your monitoring.

At `debug` log level, Butler SOS used to write the whole URL to its log, at startup and with every
heartbeat. It now writes only the scheme, host and port. The heartbeat itself still goes to the
whole URL, exactly as before.

---

## Who is affected

All three of these must be true:

1. **Heartbeats are enabled**: `Butler-SOS.heartbeat.enable: true`. The default is `false`.
2. **The log level was `debug`** at some point, in `Butler-SOS.logLevel` or with
   `--loglevel debug`. The default, `info`, never logged the URL.
3. **The log output was kept or shared.** With `Butler-SOS.fileLogging: true`, as in the config
   template, the URL was written to the log files in `Butler-SOS.logDirectory`. It also appeared
   in the console output, which a Windows service wrapper, Docker or a log collector may have
   captured.

Affected versions: every Butler SOS version with the heartbeat feature, **up to and including
15.5.1**. The fix is in the first release after 15.5.1.

---

## What the log shows now

Before, at `debug` level:

```text
debug: HEARTBEAT: Setting up heartbeat to remote: https://hc-ping.com/1f6c3a2e-...
debug: HEARTBEAT: Sent heartbeat to https://hc-ping.com/1f6c3a2e-...
```

After:

```text
debug: HEARTBEAT: Setting up heartbeat to remote: https://hc-ping.com (rest of the URL is not logged)
debug: HEARTBEAT: Sent heartbeat to https://hc-ping.com (rest of the URL is not logged)
```

A URL with nothing after the host and port is shown in full. If `remoteURL` is not a valid URL,
the log shows `(not a valid URL)` in its place.

The config visualisation page already shows only the first characters of the heartbeat URL.

---

## What to do if your heartbeat URL was logged

1. **Check whether your logs hold the URL.** Search the log directory, and any place your logs
   were copied to, for `HEARTBEAT: Sent heartbeat to` and
   `HEARTBEAT: Setting up heartbeat to remote`. Any hit that shows more than the host means the
   whole URL was logged.
2. **If the URL holds a secret, get a new one.** In your heartbeat service, create a new check or
   a new URL for the existing check. Put it in `Butler-SOS.heartbeat.remoteURL`, restart Butler
   SOS, and check that the service receives heartbeats. Then delete the old check or URL.
3. **Remove the old log files** that hold the URL, or remove those lines from them. That includes
   copies attached to support tickets or forum posts, and copies held by log collectors.

If heartbeats were never enabled, or you never ran Butler SOS at `debug` level with them, there
is nothing to do.
