# Qlik Sense Servers: Custom Header Values Are No Longer Written to the Log

For each Qlik Sense server it monitors, Butler SOS can send extra HTTP headers with its health
check requests. You set them under `Butler-SOS.serversToMonitor.servers[].headers`. Such headers
are usually there to get past an authenticating proxy or gateway, so their values are often
passwords, API keys or tokens.

At `debug` log level, Butler SOS used to write those header values to its log, in full, on every
health check, and once more at startup when Prometheus or user session monitoring is enabled. It no
longer does. The log now shows only the **names** of the headers. The values are still sent with
every request, exactly as before.

---

## Who is affected

All three of these must be true:

1. **Custom headers are set** for at least one server, under
   `Butler-SOS.serversToMonitor.servers[].headers`. The config template has them commented out.
2. **The log level was `debug`** at some point, in `Butler-SOS.logLevel` or with
   `--loglevel debug`. The default, `info`, never logged the values.
3. **The log output was kept or shared.** With `Butler-SOS.fileLogging: true`, as in the config
   template, the values were written to the log files in `Butler-SOS.logDirectory`. They also
   appeared in the console output, which a Windows service wrapper, Docker or a log collector may
   have captured.

Affected versions: Butler SOS **9.10.0 to 15.8.0**. The fix came in two steps:

- **Up to 15.6.0**, the values were written on every health check of every server, so a debug log
  from a busy installation can hold them thousands of times. 15.6.1 fixed these lines, and the line
  that Prometheus adds at startup.
- **15.6.1 to 15.8.0** still wrote the values in one line, when Butler SOS started or reloaded its
  config with user session monitoring enabled (`Butler-SOS.userSessions.enableSessionExtract`). It
  begins with `PROXY SESSIONS: Monitor user sessions for these servers/virtual proxies`. Earlier
  versions wrote it too. The first release after 15.8.0 fixes it.

---

## What the log shows now

Before, at `debug` level, with one header called `Authorization`:

```text
debug: HEALTH: Server details: {"host":"sense1.mycompany.net:4747","serverName":"sense1",...,"headers":{"Authorization":"Bearer eyJhbGciOi..."}}
debug: SERVERHEADERS: Found header: Bearer eyJhbGciOi...: Bearer eyJhbGciOi...
debug: SERVERTAGS: Additional headers for server sense1: {"Authorization":"Bearer eyJhbGciOi..."}
debug: HEALTH: Found header: ["Authorization","Bearer eyJhbGciOi..."]
```

After:

```text
debug: HEALTH: Server details: {"host":"sense1.mycompany.net:4747","serverName":"sense1",...,"headers":["Authorization"]}
debug: SERVERHEADERS: Found header: Authorization
debug: SERVERTAGS: Additional headers for server sense1 (values are not logged): ["Authorization"]
debug: HEALTH: Found header: Authorization
```

When Prometheus is enabled, the `PROM: Server details:` line written at startup changes the same
way: it lists the header names in place of the headers. So does the line that begins with
`PROXY SESSIONS: Monitor user sessions for these servers/virtual proxies`, from the first release
after 15.8.0. It shows the whole server list, spread over several lines in the log.

The `SERVERHEADERS: Found header` line used to show the header's value twice where its name was
meant. It now shows the name.

The config visualisation page already masked these values when
`Butler-SOS.configVisualisation.obfuscate` is `true`, its default.

---

## What to do if your header values were logged

1. **Check whether your logs hold header values.** Search the log directory, and any place your
   logs were copied to, for `Server details:`, `SERVERHEADERS: Found header`,
   `HEALTH: Found header` and `Additional headers for server`. Read a hit: if it shows a value
   after the header name, that value was logged. Search for `PROXY SESSIONS: Monitor user sessions`
   too. There, the values are in the lines that follow, after `"headers"`.
2. **Replace the values that are credentials.** If a header holds a password, API key or token,
   create a new one where it comes from (the proxy, gateway or service that checks it), put it in
   the Butler SOS config file, restart Butler SOS, and check that health data still arrives. Then
   revoke the old one. A header that only names a user or a setting needs nothing.
3. **Remove the old log files** that hold the values, or remove those lines from them. That
   includes copies attached to support tickets or forum posts, and copies held by log collectors.

If you have no custom headers configured, or never ran Butler SOS at `debug` level with them,
there is nothing to do.
