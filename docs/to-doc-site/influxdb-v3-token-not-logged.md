# InfluxDB v3: No Part of the Token Is Written to the Log

When Butler SOS connects to InfluxDB v3 at startup, it writes a short summary of the connection
to its log: host, port, database, timeouts and token. For the token it used to show the first
four characters, followed by `***`. It now shows only whether a token is set, and how many
characters it has.

```text
info: INFLUXDB3 METRICS INIT:   The token is set, 88 characters
```

Before, the same line read:

```text
info: INFLUXDB3 METRICS INIT:   Token: apiv***
```

Butler SOS 15.6.1 to 15.9.2 write the same thing as `Token: set, 88 characters`.

---

## Who is affected

Every installation that writes to InfluxDB v3, `Butler-SOS.influxdbConfig.version: 3`, on Butler
SOS **15.0.0 to 15.6.0**. The line is written at `info` level, the default, so it is in the
normal log. It is written at startup and each time the configuration is reloaded. The fix is in
15.6.1.

---

## Do you need to do anything?

No. Four characters of a token are not enough to use it or to guess the rest. Tokens from
InfluxDB 3 Core and Enterprise also all begin with the same `apiv3_` text, so their first four
characters are the same in every installation. There is no need to replace your token.

The change keeps any part of the token out of the log, as Butler SOS already does for every other
credential.

## Why the length is shown

A token that was cut short while copying it into the config file is a common reason for InfluxDB
to refuse writes. The length lets you compare the token in the config file with the one InfluxDB
gave you, without showing any of it. `The token is not set` means that
the setting is empty.
