# The Session Monitor Shows a Hash Instead of the Session ID

The Qlik Sense session monitor (`qseow-session-monitor`) is a small program, separate from Butler SOS. It
shows how many of the five parallel sessions each Qlik Sense user has in use.

Qlik Sense gives each session an ID, and the user's browser holds that ID in the session cookie. While
the session lasts, anyone who has the ID and can reach the Qlik Sense proxy can use it to act as that
user.

Session monitor 0.4.0 and earlier showed these IDs as they are. From the next release, it shows a
**hash** of the ID instead: a short value computed from the ID, which can't be used as a session cookie
and can't be turned back into the ID.

- An ID: `aaaaaaaa-1111-4222-8333-444444444444`
- Its hash: `5ef00c0fb4d39eda`

There is no setting for this, and nothing to turn on.

---

## Where the hash is shown

| Where            | What                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| The page         | The first characters at each session in a user's timeline, and the whole hash when you hover over a row |
| The page         | The list of open sessions with **End** buttons, the question before a session is ended, and the result  |
| The console      | Lines about refused sessions, closed sessions and sessions ended from the page                          |
| Webhook and MQTT | The value of `sessionId` in messages about refused sessions                                             |
| Error messages   | A session ID in the address of a request to Qlik Sense, or in its answer, when the request fails        |

The names of the fields and of the MQTT topics stay the same.

In an error message about a failed request, every ID in the form of the example above is replaced,
whatever it is the ID of. The message doesn't say which of them belong to sessions.

When it is the list of sessions or the licence usage records that can't be read, the message gives the
address and the status code, but no longer what Qlik Sense answered, as that can hold session IDs.

---

## Ending a session from the page

With `--allow-session-delete`, which is for test sites only, **End** works as before. The page tells the
monitor the hash, and the monitor finds the session in its own list and sends the real ID to Qlik Sense.

The monitor ends nothing when it can't tell for sure which session is meant. The page then shows one of
these messages:

| Message                                                   | What it means                                                                                   |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `That session is not open, or has already ended.`         | No open session in the monitor's list has that hash.                                            |
| `More than one session has that hash, so none was ended.` | Two sessions have the same hash. This is not expected to happen. End the session in the QMC.    |
| `The monitor can’t end that session: its ID is unusual.`  | The ID has characters that could change the address of the request. End the session in the QMC. |
| `Not the hash of a session id.`                           | The page was opened before the upgrade. Reload it.                                              |

A line on the console when a session has been ended looks like this:

```text
2026-12-27T08:15:00.000Z ended proxy session 5ef00c0fb4d39eda of CORP\jane.doe on sense.example.com/sales (from the page)
```

---

## The same hash as in Butler SOS

Butler SOS uses the same hash, from the version after 15.8.0. A session that the monitor shows can
therefore be found in the Butler SOS data by its hash, for example in the field `session_id` in the
InfluxDB measurement `user_session_details`.

To find a session whose ID you have, for example from a Qlik Sense log, compute the hash. It is the first
16 characters of the ID's SHA-256 checksum, in lower case. Copy the ID exactly as it is, without spaces
or quotation marks around it.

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

---

## What to do

1. **Replace the program** with the new version and start it again. Nothing has to be changed in the
   config file.
2. **Reload the page** where it is open in a browser.
3. **Check what receives the webhook or MQTT messages,** if you use them. Something that passes
   `sessionId` on to Qlik Sense, for example to end the session, no longer works. It has to get the ID
   from Qlik Sense itself.
4. **Older output can stay.** Console output saved to a file and messages sent before the upgrade still
   hold IDs, but an ID only works while its session lasts. If you shared such a file from a running
   system, for example in a support ticket, delete the shared copy.
