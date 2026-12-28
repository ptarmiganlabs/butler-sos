# Proxy Session IDs Are Stored as a Hash

Qlik Sense gives each signed-in user a proxy session, and each proxy session an ID. The browser holds
that ID in the session cookie. While the session lasts, anyone who has the ID and can reach the Qlik
Sense proxy can use it to act as that user.

Butler SOS 15.8.0 and earlier stored these IDs as they are. From the next release, Butler SOS replaces
each one with a **hash**: a short value computed from the ID, which can't be used as a session cookie
and can't be turned back into the ID.

- An ID: `aaaaaaaa-1111-4222-8333-444444444444`
- Its hash: `5ef00c0fb4d39eda`

The same ID always gets the same hash. A session in the proxy session data therefore still has the same
value in the log events.

There is no setting for this, and nothing to turn on.

---

## Which values change

The names of all tags, fields, attributes and MQTT topics stay the same. Only the values are different.

| Where                 | Name                                                                                                                                            | Data                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| InfluxDB (v1, v2, v3) | Tag `user_session_id` and field `session_id` in `user_session_details`                                                                          | Proxy sessions                             |
| InfluxDB (v1, v2, v3) | Tag `proxy_session_id` in `log_event`                                                                                                           | Engine performance log events              |
| InfluxDB (v1, v2, v3) | `proxy_session_id` inside the field `raw_event` in `log_event`                                                                                  | Engine and engine performance log events   |
| MQTT                  | `SessionId` in messages on the `usersession` topics                                                                                             | Proxy sessions                             |
| MQTT                  | `proxy_session_id` in log event messages                                                                                                        | Engine and engine performance log events   |
| MQTT                  | A session ID in the text in `message`, in user event messages                                                                                   | User events                                |
| New Relic             | Attribute `qs_proxy_session_id`                                                                                                                 | Log events                                 |
| Butler SOS's own log  | The lines at `debug` and `silly` level that show sessions, log events or user events, and the warning about a user event that is not recognised | Proxy sessions, log events and user events |

A log event or a user event can also name a session in its message text. Butler SOS replaces the ID
there too, and leaves the rest of the text as it was. It recognises:

- An ID in the usual form, `aaaaaaaa-1111-4222-8333-444444444444`, with the word "session" right before
  it. Examples are `SessionId: <ID>`, `session <ID>` and the session cookie, `X-Qlik-Session-HTTPS=<ID>`.
- An ID in any form in the Qlik Sense proxy's own wording, `for session '<ID>'`.
- An ID in any form after a clear label, if it has 16 characters or more. The labels are `SessionId`,
  `session_id` or `Session ID` followed by `:` or `=`, and the name of the session cookie followed by `=`.

An ID that a text gives in another way stays as it is. Examples are the second ID in a list, and an ID in
an unusual form without such a label. The text doesn't say which kind of session it means, so the ID of a
session in the Qlik Sense engine is replaced as well when it is given in one of these ways.

These values do **not** change:

- An empty value, `0` or `-1`, which means that there is no user session, for example for work the engine
  does on its own.
- `session_id` in log events (`qs_session_id` in New Relic, and `session_id_field` for engine log events
  in InfluxDB 3). That is the ID of the session in the Qlik Sense engine, not of the proxy session.

---

## What this means for your data

- **Dashboards and queries keep working.** Counting different sessions gives the same result as before,
  as different IDs get different hashes.
- **A session that is open during the upgrade shows up under two values:** its ID before the upgrade, and
  the hash after it. A count of different sessions over a period that includes the upgrade is therefore
  too high by the number of sessions that were open at the time.
- **Data that is already stored is not changed.** It keeps the IDs from before the upgrade. Such an ID
  stops working when its session ends: when the user signs out, or when the virtual proxy's inactivity
  timeout has passed.
- **Anything that uses a session ID from Butler SOS needs a look.** A query, an alert or an MQTT client
  that looks for one specific session must use the hash. A script that takes an ID from Butler SOS and
  passes it to Qlik Sense, for example to end the session, no longer works. It has to get the ID from
  Qlik Sense itself.

---

## Finding a session from Qlik Sense's own logs

To find a session from a Qlik Sense log in the Butler SOS data, compute the hash of its ID. The hash is
the first 16 characters of the ID's SHA-256 checksum, in lower case. Copy the ID exactly as the log
shows it, without spaces or quotation marks around it.

In PowerShell:

```powershell
$id = 'aaaaaaaa-1111-4222-8333-444444444444'
$bytes = [System.Text.Encoding]::UTF8.GetBytes($id)
$hash = [System.Security.Cryptography.SHA256]::Create().ComputeHash($bytes)
-join ($hash[0..7] | ForEach-Object { $_.ToString('x2') })
```

On Linux, and in the same way on macOS with `shasum -a 256` in place of `sha256sum`:

```bash
printf '%s' 'aaaaaaaa-1111-4222-8333-444444444444' | sha256sum | cut -c1-16
```

Both print `5ef00c0fb4d39eda`.

**Not every Qlik Sense log can be used for this.** The proxy's audit activity and audit security logs
don't hold the session ID. Qlik Sense writes a hash of its own there, which is different from the one
Butler SOS uses, so a value from those logs matches nothing in Butler SOS.

One log that does have the ID is the Repository service's license log, `<server>_License_Repository.txt` in
the `Repository\Trace` folder. When Qlik Sense refuses a session, for example because the user already has
too many, that log gets a `UsageDenied` message with the ID after `SessionId:`.

---

## What to do

1. **Upgrade.** Nothing has to be changed in the config file.
2. **Check your own queries, alerts and MQTT clients** if any of them looks for one specific session or
   passes a session ID on to Qlik Sense.
3. **Older data can stay.** The IDs in it only work while their sessions last. If a copy of the database
   or of a debug log was shared from a running system, for example in a support ticket, delete the shared
   copy.

Treat a session ID in a Qlik Sense log like a password while the session is open. Compute the hash on
your own computer, not on a web page.
