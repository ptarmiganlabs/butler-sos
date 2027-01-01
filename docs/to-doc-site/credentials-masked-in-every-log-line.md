# Credentials Are Masked in Every Log Line

Log messages can have a password or a key in them, for example when an error from another system
repeats the address that Butler SOS tried to reach. Butler SOS now replaces such values with
`[REDACTED]` in every line it logs. Before, it did so only in a few messages: the ones about errors it
could not recover from, and the ones that say why it did not start.

Nothing needs to be configured.

---

## What it looks like

```text
error: Could not write to http://[REDACTED]@influxdb:8086, token=[REDACTED]
```

This applies at all log levels, and wherever Butler SOS writes its log: on the console, in the log
files, in the log of a Windows service and in `docker logs`.

Butler SOS masks:

- the user and password in an address;
- the value of a name that ends with a word such as `password`, `secret`, `token`, `apiKey` or
  `passphrase`, also in JSON;
- a Qlik Sense ticket in an address;
- `Authorization` and `Cookie` headers;
- private keys.

`true`, `false`, `null`, `undefined` and empty values are shown. `password=undefined`, for example,
tells you that no password was set.

---

## What changes in the log

Butler SOS's own messages stay as they were, except for one. With InfluxDB 3, the startup summary has
a new text about the token:

| Now                                | Butler SOS 15.6.1 to 15.9.2 |
| ---------------------------------- | --------------------------- |
| `The token is set, 88 characters`  | `Token: set, 88 characters` |
| `The token is not set`             | `Token: not set`            |

If you search the log for the old text, adjust the search.

---

## Before you share a log file

The masking goes by how a text looks. It recognises the usual ways to write a credential, but not every
possible one. It also leaves user names, server names and app names in the log, as they are often what
you need to find a problem. Read through a log file before you attach it to a support ticket or a public
issue.

Log files that earlier versions wrote are not changed.
