# Config Visualisation: The Page Is No Longer Written to the Log

Each time someone opened the config visualisation page, Butler SOS wrote the whole page to its
log at `debug` level. That page shows your configuration. When masking is turned off, it shows
every setting in full, passwords, tokens and API keys included, so each page load put all of
them in the log.

Butler SOS now logs only the page's size:

```text
debug: CONFIG VIS: Rendered config page, 52467 characters
```

The page itself is unchanged and shows exactly what it showed before.

---

## Who is affected

All three of these must be true:

1. **The config visualisation page was enabled**: `Butler-SOS.configVisualisation.enable: true`.
   The default is `false`.
2. **The log level was `debug`**, in `Butler-SOS.logLevel` or with `--loglevel debug`.
3. **Someone opened the page** while both were true. Each page load wrote one log entry.

How much the entry exposed depends on `Butler-SOS.configVisualisation.obfuscate`:

- **`obfuscate: false`**: every credential in the configuration, in full. Among them are InfluxDB
  passwords and tokens, New Relic insert API keys and header values, the header values of the
  Qlik Sense servers being monitored, the client certificate passphrase, and the audit events
  API's token (`Butler-SOS.auditEvents.apiToken`) and TLS key passphrase
  (`Butler-SOS.auditEvents.tls.passphrase`). This list gives examples only. The log entry itself
  shows every credential your configuration held.
- **`obfuscate: true`** (the default): the masked page, so the log held what the page shows.
  Before Butler SOS 15.1.0, masking missed some credentials, among them the InfluxDB v3 token
  and New Relic keys set as HTTP headers. Those were then logged in full too.

Affected versions: Butler SOS **10.2.0 to 15.5.1**. The fix is in the first release after 15.5.1.

As before, log entries go to the console, and also to the log files in
`Butler-SOS.logDirectory` when `Butler-SOS.fileLogging` is `true`.

---

## What to do if this applies to you

1. **Check your logs.** Search the log directory, and any place your logs were copied to, for
   `CONFIG VIS: Rendered text`. That is how the old log entry started. No hits means nothing was
   written this way.
2. **If there are hits, replace the credentials they hold.** Read one of the entries to see which
   settings it shows in full. For each, create a new password, token or key at its source
   (InfluxDB, New Relic, Qlik Sense), update the Butler SOS config file, restart Butler SOS, and
   then revoke the old one. The audit events API token is one you choose yourself: set a new one
   in the config file and in every client that calls the API.
3. **Remove the old log entries**, or the log files that hold them. That includes copies
   attached to support tickets or forum posts, and copies held by log collectors.

---

## Keep masking on

Leave `Butler-SOS.configVisualisation.obfuscate` at `true`, its default, unless you have a
specific reason to change it. The page has no login: anyone who can reach its port sees what it
shows. Turning masking off shows every credential in the configuration to anyone who opens it.

```yaml
Butler-SOS:
    configVisualisation:
        enable: false # Default false. Only enable when you need it.
        host: localhost # Keep it on localhost unless you have a specific reason.
        port: 3100
        obfuscate: true # Keep true. False shows every credential on the page.
```
