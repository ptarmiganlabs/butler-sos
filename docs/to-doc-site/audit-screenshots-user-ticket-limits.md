# Audit Screenshots: Limits When Butler SOS Signs In to Qlik Sense

This applies when Butler SOS downloads screenshots for audit events and signs in to Qlik Sense to do so. The
setting is `mode`:

```yaml
Butler-SOS:
    auditEvents:
        destination:
            screenshots:
                auth:
                    mode: userTicket # or qpsTicket
```

- With `userTicket`, Butler SOS signs in as the user in the event. All the limits below apply.
- With `qpsTicket`, Butler SOS signs in as one fixed user, the one in the config file. Only the limit on https
  and ports applies.
- With `none`, Butler SOS does not sign in, and nothing changes, except that `allowedImageDownloadHosts` can
  now hold ports (see below).

**Check three things before you upgrade** if you use `userTicket` or `qpsTicket`: whether your screenshot URLs
start with `http://`, whether they use a port other than 443, and whether Qlik Sense redirects them to another
address. See "What to do when you upgrade" at the end.

---

## What is new

Butler SOS versions after 15.8.0 have one limit for both `userTicket` and `qpsTicket`:

1. **Only over https, and only from ports you allow.** The ticket and the session that Butler SOS gets from
   Qlik Sense are never sent unencrypted. Port 443 is always allowed. Any other port must be listed.

`userTicket` has three more. The first two are always on. The last is a new setting that you can leave out.

2. **Only temporary images.** Butler SOS signs in only when the screenshot URL is for a temporary file in
   Qlik Sense. That is where Qlik Sense puts the images it makes for Audit.qs.
3. **Never as one of Qlik Sense's own accounts.** Butler SOS does not sign in as a user in the user
   directory `INTERNAL`, such as `INTERNAL\sa_repository`. Only the Qlik Sense services use those
   accounts.
4. **Only user directories that you list,** if you add a list.

When a limit stops a download, Butler SOS logs a warning and does not ask Qlik Sense for a ticket. The
audit event itself is stored as usual, without the screenshot.

The first two limits also apply when the server answers with a redirect: Butler SOS follows it only to
another URL that the limits allow.

---

## Which URLs are accepted

The URL must start with `https://`. With `userTicket`, its path must also start with `/tempcontent/` or
`/api/v1/tempcontent/`, or with a virtual proxy and then one of those:

| Screenshot URL | Accepted |
| --- | --- |
| `https://qlik.example.com/tempcontent/abc/image.png` | Yes, on the default virtual proxy |
| `https://qlik.example.com/analytics/tempcontent/abc/image.png` | Yes, on the virtual proxy `analytics` |
| `https://qlik.example.com/api/v1/tempcontent/abc/image.png` | Yes, on the default virtual proxy |
| `https://qlik.example.com:4747/tempcontent/abc/image.png` | Only if `qlik.example.com:4747` is listed (see below) |
| `http://qlik.example.com/tempcontent/abc/image.png` | No, not `https` |
| `https://qlik.example.com/content/default/image.png` | With `qpsTicket`: yes. With `userTicket`: no, not a temporary file |

The host name must still be in `allowedImageDownloadHosts`.

---

## Ports in `allowedImageDownloadHosts`

An entry in `allowedImageDownloadHosts` can now name a port:

```yaml
Butler-SOS:
    auditEvents:
        destination:
            screenshots:
                allowedImageDownloadHosts:
                    - qlik.example.com # Port 443. With mode none: any port.
                    - qlik-node1.example.com:4747 # This port only.
```

- An entry with a port allows only that port, whichever `mode` you use. To allow port 443 too, add the host
  name once more without a port.
- An entry without a port allows port 443 only, with `userTicket` and `qpsTicket`. With `mode: none`, it
  works as before and allows any port.

---

## New setting: list the user directories

This setting is for `userTicket` only.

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
- Capital and small letters count as the same. Otherwise the name must be exactly the same.
- `INTERNAL` is never accepted, even if you list it.
- If you add the `userTicket` section, the list must hold at least one name. If it is empty, the config
  file is not valid, and Butler SOS does not start.
- Without the `userTicket` section, users in all directories except `INTERNAL` are accepted.

The list is recommended if administrators have accounts in a user directory of their own: leave that
directory out.

---

## Log messages

Each message starts with `AUDIT API: Screenshot auth mode is`, the mode and `but`. It then says why, and ends
with details about the event:

```text
warn: AUDIT API: Screenshot auth mode is userTicket, but the screenshot URL is not for a temporary image in Qlik Sense. Screenshot not downloaded. selectionTxnId=...
```

| The message says | What to do |
| --- | --- |
| `the screenshot URL is not for a temporary image in Qlik Sense` | Look at `path=` in the message, and find out what sent the event. Audit.qs sends only URLs for temporary images. |
| `the screenshot URL does not start with https` | Open Qlik Sense with `https://` in the browser, as Audit.qs sends the address that the user has open. If you use the Audit.qs setting for the screenshot download host, start it with `https://`. |
| `the screenshot URL uses port ..., which allowedImageDownloadHosts does not list for that host` | If the port is right, add the host with that port to `allowedImageDownloadHosts`. |
| `the payload context user is in the user directory INTERNAL, which holds Qlik Sense's own service accounts` | Find out what sent the event. People who use Qlik Sense apps are never in this directory. |
| `the payload context user's directory is not in auth.userTicket.allowedUserDirectories` | Add the user directory to the list if its users should have screenshots. |
| `the payload context user contains invisible characters` | Find out what sent the event. Audit.qs sends the name as Qlik Sense gives it. |

When a redirect is stopped, the message is instead:

```text
warn: AUDIT API: Screenshot download redirect blocked reason=ticket-limit: the redirect URL is not for a temporary image in Qlik Sense. httpStatus=302 location=...
```

Look at `location=` in the message. If it is a sign-in page, Qlik Sense did not accept the ticket: check
that the virtual proxy in the screenshot URL is the one that the user signs in to.

If you keep sessions between screenshots (`sessionCache`), Qlik Sense can end a session before Butler SOS
does. Butler SOS then gets a new ticket and tries again, also when the redirect to the sign-in page is one that
the limits stop. This is logged as information, not as a warning:
`Screenshot download cached Qlik session rejected; evicted cache entry and retrying`.

When an entry in `allowedImageDownloadHosts` has the host but not the port, the message is
`Screenshot download blocked — hostname '...' with port ... is not in allowedImageDownloadHosts`.

Line breaks and other control characters in the details about the event are now written as codes, such as
`\u000a`, so that each of these messages stays on one line.

---

## What to do when you upgrade

Look in the Butler SOS log from before the upgrade:

- **The screenshot URLs** are after `urlSummary=`. The log level must be `verbose`.
- **Redirects** are in messages with `Screenshot download following redirect`, at log level `info` or
  `verbose`. The address that Butler SOS was sent on to is after `to=`. If there are no such messages, your
  screenshots are not redirected.

If all these addresses start with `https://` and use port 443, there is nothing to do. Screenshots from
Audit.qs are downloaded as before.

Leave out redirects to a sign-in page, such as `https://qlik.example.com:4244/windows_authentication/`. They
usually come from a session that has ended, and Butler SOS does not need to follow them.

Otherwise, with `userTicket` and `qpsTicket`, screenshots are no longer downloaded until you have done this:

- **Another port than 443:** add the host with its port to `allowedImageDownloadHosts`, such as
  `qlik-node1.example.com:4747`. Add it after the upgrade, or keep the entry without a port next to it, as
  Butler SOS 15.8.0 and earlier do not understand entries with a port.
- **`http://` in a screenshot URL:** use `https://` for Qlik Sense, as described under "Log messages".
- **`http://` in a redirect:** change what sends the redirect, so that it redirects to `https://`. It is often
  a reverse proxy or load balancer that handles `https` in front of Qlik Sense.

If you want the list of user directories, add the `userTicket` section and restart Butler SOS, or reload the
config file.
