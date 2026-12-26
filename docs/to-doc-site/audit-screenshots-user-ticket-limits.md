# Audit Screenshots: Limits When Butler SOS Signs In as the User

This applies when Butler SOS downloads screenshots for audit events and signs in to Qlik Sense as the
user in the event, that is, with this setting:

```yaml
Butler-SOS:
    auditEvents:
        destination:
            screenshots:
                auth:
                    mode: userTicket
```

With `mode: none` or `mode: qpsTicket`, nothing changes.

---

## What is new

In Butler SOS versions after 15.8.0, `userTicket` has three limits. The first two are always on. The
third is a new setting that you can leave out.

1. **Only temporary images.** Butler SOS signs in only when the screenshot URL is for a temporary file in
   Qlik Sense. That is where Qlik Sense puts the images it makes for Audit.qs.
2. **Never as one of Qlik Sense's own accounts.** Butler SOS does not sign in as a user in the user
   directory `INTERNAL`, such as `INTERNAL\sa_repository`. Only the Qlik Sense services use those
   accounts.
3. **Only user directories that you list,** if you add a list.

When a limit stops a download, Butler SOS logs a warning and does not ask Qlik Sense for a ticket. The
audit event itself is stored as usual, without the screenshot.

---

## Which URLs are accepted

The path must start with `/tempcontent/`, or with a virtual proxy and then `/tempcontent/`:

| Screenshot URL | Accepted |
| --- | --- |
| `https://qlik.example.com/tempcontent/abc/image.png` | Yes, on the default virtual proxy |
| `https://qlik.example.com/analytics/tempcontent/abc/image.png` | Yes, on the virtual proxy `analytics` |
| `https://qlik.example.com/content/default/image.png` | No |

Audit.qs sends URLs of the first two kinds, so its screenshots are downloaded as before.

The host name must still be in `allowedImageDownloadHosts`.

---

## New setting: list the user directories

If you know which user directories your users are in, list them. Butler SOS then signs in only as users in
those directories:

```yaml
Butler-SOS:
    auditEvents:
        destination:
            screenshots:
                enable: true
                downloadTimeoutMs: 15000
                auth:
                    mode: userTicket
                    qps:
                        host: qlik.example.com
                        port: 4243
                        ticketTimeoutMs: 5000
                    userTicket:
                        allowedUserDirectories: # Optional. Leave out the userTicket section for no list.
                            - COMPANY
                            - PARTNERS
```

(`storageTargets`, `allowedImageDownloadHosts` and the settings outside `screenshots` are left out here.)

- Use the names in the **User directory** column under **Users** in the Qlik Management Console (QMC).
- Capital and small letters count as the same.
- `INTERNAL` is never accepted, even if you list it.
- If you add the `userTicket` section, the list must hold at least one name. If it is empty, the config
  file is not valid, and Butler SOS does not start.
- Without the `userTicket` section, users in all directories except `INTERNAL` are accepted.

The list is recommended if administrators have accounts in a user directory of their own: leave that
directory out.

---

## Log messages

Each message starts with `AUDIT API: Screenshot auth mode is userTicket, but`, says why, and ends with
details about the event:

```text
warn: AUDIT API: Screenshot auth mode is userTicket, but the screenshot URL is not for a temporary image in Qlik Sense. Screenshot not downloaded. selectionTxnId=...
```

| The message says | What to do |
| --- | --- |
| `the screenshot URL is not for a temporary image in Qlik Sense` | Look at `path=` in the message, and find out what sent the event. Audit.qs sends only URLs for temporary images. |
| `the payload context user is in the user directory INTERNAL, which holds Qlik Sense's own service accounts` | Find out what sent the event. People who use Qlik Sense apps are never in this directory. |
| `the payload context user's directory is not in auth.userTicket.allowedUserDirectories` | Add the user directory to the list if its users should have screenshots. |
| `the payload context user contains invisible characters` | Find out what sent the event. Audit.qs sends the name as Qlik Sense gives it. |

---

## What to do when you upgrade

Nothing. Screenshots from Audit.qs are downloaded as before.

If you want the list, add the `userTicket` section and restart Butler SOS, or reload the config file.
