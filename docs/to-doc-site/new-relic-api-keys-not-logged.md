# New Relic: Insert API Keys Are No Longer Written to the Log

Butler SOS used to write the insert API key of every configured New Relic account into its log
when the log level was `verbose` or `debug`. It no longer does. Log lines about New Relic
accounts now show each account's **name and account ID**, and whether a key is set, never the
key itself.

If you have used New Relic with Butler SOS and have ever run it at `verbose` or `debug` level,
read the section on [what to do](#what-to-do-if-your-keys-were-logged) below.

---

## Who is affected

All three of these must be true:

1. **New Relic accounts are configured**, in the config file under
   `Butler-SOS.thirdPartyToolsCredentials.newRelic` or on the command line with
   `--new-relic-account-name`, `--new-relic-api-key` and `--new-relic-account-id`.
2. **The log level was `debug` at some point, or `verbose` on Butler SOS 10.2.0 or later**, in
   `Butler-SOS.logLevel` or with `--loglevel`. The default, `info`, never logged the keys.
3. **The log output was kept or shared.** With `Butler-SOS.fileLogging: true`, as in the config
   template, the keys were written to the log files in `Butler-SOS.logDirectory`. They also
   appeared in the console output, which a Windows service wrapper, Docker or a log collector
   may have captured.

Affected versions, by log level:

| Log level | Versions that logged the keys |
| --------- | ----------------------------- |
| `debug`   | 9.2.0 to 15.5.1               |
| `verbose` | 10.2.0 to 15.5.1              |

The fix is in the first release after 15.5.1.

### Where the keys appeared

- **At startup** (`verbose`, from 10.2.0): one line listing all New Relic accounts.
- **Every time data was sent to New Relic** (`debug`, from 9.2.0): two lines per send, for health
  metrics, proxy sessions, Butler SOS uptime, user events and log events. At `debug` level these
  lines repeat many times a minute, so a debug log from a busy server can hold the keys thousands
  of times.

---

## What the log shows now

Before, at `debug` level:

```text
debug: UPTIME NEW RELIC: Complete New Relic config=[{"accountName":"Production","accountId":"1234567","insertApiKey":"NRAK-..."}]
debug: UPTIME NEW RELIC: New Relic config=[{"accountName":"Production","accountId":"1234567","insertApiKey":"NRAK-..."}]
```

After:

```text
debug: UPTIME NEW RELIC: Complete New Relic config=[{"accountName":"Production","accountId":"1234567","hasInsertKey":true}]
debug: UPTIME NEW RELIC: New Relic config=[{"accountName":"Production","accountId":"1234567","hasInsertKey":true}]
```

The startup line has new wording:

```text
verbose: New Relic accounts (via command line or config file; API keys are not logged): [
  {
    "accountName": "Production",
    "accountId": "1234567",
    "hasInsertKey": true
  }
]
```

`hasInsertKey` is `false` when an account has no key, or an empty one. That is worth checking
first when New Relic rejects data with HTTP status 403.

The `Complete New Relic config=` and `New Relic config=` texts are unchanged, so searches and
alerts that look for them keep working.

Nothing else changes. Butler SOS still sends each account's key to New Relic exactly as before.

---

## What to do if your keys were logged

An insert API key stays valid until you delete it in New Relic, so a key in an old log file is
still usable by anyone who reads that file.

1. **Check whether your logs hold keys.** Search the log directory, and any place your logs were
   copied to, for `insertApiKey`. Any hit means a key was written there.
2. **Replace the keys.** In New Relic, open the API keys page and create a new ingest key of the
   same kind for each account. Put the new key in the Butler SOS config file or command line,
   restart Butler SOS, and confirm that data still reaches New Relic. Then delete the old key in
   New Relic.
3. **Remove the old log files** that hold keys, or remove the lines with `insertApiKey` from
   them. That includes copies attached to support tickets or forum posts, and copies held by log
   collectors.

If you never ran Butler SOS above `info` level with New Relic configured, there is nothing to do.

---

## Related

- Keys set as HTTP headers in `Butler-SOS.newRelic.metric.header` or
  `Butler-SOS.newRelic.event.header` were not part of these log lines. This change does not
  affect them.
- **One other log entry also held the keys before this release.** With the config visualisation
  page enabled and `Butler-SOS.configVisualisation.obfuscate` set to `false`, every page load at
  `debug` level wrote the whole configuration to the log, New Relic keys included. The same
  release fixes that entry too. The search for `insertApiKey` above also finds keys written that
  way.
- The config visualisation page itself already masks New Relic insert API keys when `obfuscate`
  is `true`.
