# More Kinds of Credentials Are Masked in Crash Dumps

When Butler SOS hits an error it cannot recover from, it writes the error to its log and to a crash
dump. Error messages from other systems can have a password or a key in them, so Butler SOS replaces
such values with `[REDACTED]` first. It now recognises more of them.

Nothing needs to be configured.

---

## What is masked

The text `[REDACTED]` replaces the value in all of these. The names in the table are examples.

| What                                                                                                              | Example of what you see                                        |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| User and password in an address, also when the password has an `@` in it                                          | `http://[REDACTED]@influxdb:8086`                              |
| The value of a name that ends with a word such as `password`, `secret`, `pass`, `token`, `apiKey` or `passphrase` | `insertApiKey=[REDACTED]`, `clientCertPassphrase: [REDACTED]`  |
| The same in JSON, or with quotes around the value                                                                 | `{"insertApiKey":"[REDACTED]"}`, `password: "[REDACTED]"`      |
| A Qlik Sense ticket in an address                                                                                 | `https://sense.example.com/image.png?qlikTicket=[REDACTED]`    |
| `Authorization` headers of every kind, not only `Bearer`, `Basic` and `Token`                                     | `Authorization: NTLM [REDACTED]`                               |
| `Cookie` and `Set-Cookie` headers                                                                                 | `Cookie: [REDACTED]`                                           |
| The texts in a list or an object with such a name, also in the plural                                             | `{"cookies":{"sid":"[REDACTED]"}}`, `tokens: [ '[REDACTED]' ]` |
| Private keys                                                                                                      | `privateKey: [REDACTED]`                                       |

A password with a `;`, `&`, `,`, quote or bracket in it is now masked as a whole, also when there are
no quotes around it, unless the rest of it looks like another setting, such as `;name=value`. With
quotes around it, a password can also have spaces and line breaks in it.

This applies to the crash dump files in the folder set in `Butler-SOS.crashFile.crashFileDirectory`
(`./crash_dumps` by default), and to these log messages:

- `FATAL: Uncaught exception`
- `Unhandled promise rejection`
- messages that say why Butler SOS did not start

---

## What looks different

- **What is before the value stays as it was written.** `apiToken: ...` is now shown as
  `apiToken: [REDACTED]`. Earlier versions wrote `apiToken=[REDACTED]`. If you search logs or crash
  dumps for such a text, adjust the search.
- **`true`, `false`, `null`, `undefined` and empty values are shown.** `password=undefined`, for
  example, tells you that no password was set.
- **File paths in stack traces are complete.** Earlier versions replaced the first part of a path
  such as `file:///.../node_modules/@influxdata/...` with `[REDACTED]`, although there is no
  credential in it.

---

## Before you share a crash dump

The masking recognises the usual ways to write a credential, but not every possible one. For
example, it cannot tell where a password without quotes ends if there is a space in it, or something
that looks like another setting. Read through a crash dump or a log file before you attach it to a
support ticket or a public issue.
