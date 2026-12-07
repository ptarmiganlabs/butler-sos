# Config Report: Credentials Written in Place of a Section Are No Longer Shown

When the config file has a mistake, Butler SOS prints a report that lists each problem with its
line, the setting and what is wrong. That happens at startup and with `--check-config`. The report
normally shows the wrong value, but it never shows the value of a setting that holds a password,
token, key or other credential, because the report also goes to the log.

One kind of mistake slipped past that rule. Some settings are **sections**: they hold other
settings rather than a value. When a credential was written directly where such a section belongs,
the report printed it. It no longer does.

---

## Who is affected

This happened only with a config file that had this mistake in it, and only for these sections:

- **The InfluxDB connection section of the version in use**, `Butler-SOS.influxdbConfig.v1Config`,
  `v2Config` or `v3Config`, when a token or password was written on the same line instead of under
  it.
- **A Qlik Sense server's custom headers**, `Butler-SOS.serversToMonitor.servers[].headers`, when
  a header such as `Authorization: Bearer ...` was written on the same line as `headers:`.
- **Any other section that has a credential in it**, written the same way.

For example, this is a mistake: the token is written where the section belongs.

```yaml
Butler-SOS:
    influxdbConfig:
        enable: true
        version: 3
        v3Config: apiv3_abc123...
```

The report printed it in full, and the report reached the console and the log:

```text
  line 560, col 15  Butler-SOS.influxdbConfig.v3Config
                    is "apiv3_abc123...", but must be a section of settings.
```

A config that Butler SOS accepted was never affected. Neither were credentials written under their
section, as the config template has them: those were already left out of the report.

Fixed in the first release after 15.6.1.

---

## What the report shows now

The same mistake is still reported, on the same line, but the value is left out:

```text
  line 560, col 15  Butler-SOS.influxdbConfig.v3Config
                    is a secret value (not shown), but must be a section of settings.
```

For custom headers written on one line:

```text
  line 98, col 11  Butler-SOS.serversToMonitor.servers[0].headers
                   is a secret value (not shown), but must be a section of settings or empty.
```

To fix the mistake, put each setting on a line of its own under the section, as in the config
template:

```yaml
v3Config:
    host: influxdb.mycompany.net
    token: apiv3_abc123...
```

---

## What to do if a credential was printed

If Butler SOS ever reported one of these mistakes in your installation, the credential is in the
console output and the log of that run:

1. **Search the log directory**, and any place your logs were copied to (a Windows service
   wrapper's log, Docker's log, a log collector), for the setting names above followed by `is "`.
2. **Replace a credential you find there.** Create a new token or password where it comes from,
   put it in the Butler SOS config file, and revoke the old one.
3. **Remove the old log lines**, including copies attached to support tickets or forum posts.

If Butler SOS never reported a problem with these settings, there is nothing to do.
