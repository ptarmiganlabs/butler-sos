# Audit.qs can send the screenshot itself, and Audit.qs 0.7 is accepted

Until now, Audit.qs sent Butler SOS a **link** to each screenshot, and Butler SOS then signed in to
Qlik Sense and downloaded the image. From Butler SOS **15.9.0**, Audit.qs **0.7** can send the
**image itself**, together with the audit event. Butler SOS stores it straight away.

Nothing needs to be switched on. Audit.qs asks Butler SOS whether it accepts images, and goes on
sending links to a Butler SOS that doesn't.

Butler SOS 15.9.0 also accepts Audit.qs **0.7.x**, alongside 0.3.x, 0.4.x, 0.5.x and 0.6.x. Earlier
versions of Butler SOS refuse Audit.qs 0.7, so **upgrade Butler SOS first, then Audit.qs**.

---

## What changes for you

- **Screenshots arrive without a download.** A link to a Sense screenshot only works for a limited
  time, and Butler SOS needs to be allowed to sign in to Sense to use it. An image that arrives with
  its event needs neither.
- **The stored files are the same.** File names, the trimming to what was visible on screen, and the
  copy with a metadata header (`addInImageMetadata`) work as they do for downloaded screenshots.
- **There is a new event type.** An event that came with its image has the type
  `screenshot.image.received`. An event with a link keeps the type `screenshot.url.received`. Both
  hold the same information, except that `screenshotUrl` is empty when the image came with the event.

### Update dashboards and reports that filter on the event type

A Grafana panel, a Qlik Sense app or a query that selects `screenshot.url.received` will not show
the events that came with an image. Include both types. For InfluxDB, for example:

```sql
WHERE "eventType" IN ('screenshot.url.received', 'screenshot.image.received')
```

You will see a mix of the two types in normal use: Audit.qs still sends a link when it can't send
the image, for example when a user closes the page in the middle of an upload.

---

## Which settings apply

All settings are under `Butler-SOS.auditEvents.destination.screenshots` in the config file.

| Setting                               | Screenshot sent as a link | Image sent with the event |
| ------------------------------------- | ------------------------- | ------------------------- |
| `enable`                              | Yes                       | Yes                       |
| `storageTargets`                      | Yes                       | Yes                       |
| `addInImageMetadata`                  | Yes                       | Yes                       |
| `allowedImageDownloadHosts`           | Yes                       | No, nothing is downloaded |
| `downloadTimeoutMs`                   | Yes                       | No                        |
| `auth` (how to sign in to Qlik Sense) | Yes                       | No                        |

Images are accepted when `enable` is `true` and at least one of the `storageTargets` is enabled.
Otherwise Audit.qs is told to send links, as before.

**Keep the download settings.** Audit.qs falls back to a link when it can't send the image, and
Butler SOS then needs them.

---

## Limits

- **An image can be up to 5 MiB.** Screenshots are normally well below 1 MB. Audit.qs sends a link
  for a larger one.
- **Only PNG images are accepted.**
- **Images can take up to 128 MiB of memory together.** That covers the uploads that are arriving and
  the images that wait to be stored. Above that, Butler SOS answers that it is busy, and Audit.qs
  tries again a little later. The metrics for the audit event queue count these answers in
  `messages_dropped_size`, which was always 0 for audit events before. An event that is refused twice
  is counted twice.
  This is separate from `maxBufferSizeMB`, which limits the events that wait for a destination such as
  InfluxDB. An event no longer holds its image by then, so a destination that is down doesn't make
  images pile up in memory.
- **A request has 60 seconds to arrive.** After that, Butler SOS closes the connection within half a
  minute. This is new for all requests to the audit events API. Before, there was no limit.
- **The API token and the rate limits** are the same as for other audit events.
- **An event is stored once.** If Audit.qs gets no answer and sends the same event again, Butler SOS
  recognises it.

If a proxy or load balancer sits between the users' browsers and Butler SOS, check that it lets
through request bodies of about 6 MB to `/api/v1/audit-event-image`. Some are limited to 1 MB by
default. If it doesn't, Audit.qs falls back to links.

---

## Messages in the log

When an image can't be used, Butler SOS logs one warning and answers with an HTTP status that
tells Audit.qs why. Audit.qs then sends a link to the same screenshot. After a 503 it first tries
again with the image, for a few minutes.

| HTTP status | Reason in the log                           | What it means                                                                   |
| ----------- | ------------------------------------------- | ------------------------------------------------------------------------------- |
| 400         | `The body is not valid multipart/form-data` | The upload was cut off or changed on the way. Check any proxy in between.       |
| 400         | `The envelope is not valid JSON`            | As above.                                                                       |
| 413         | `The image is larger than 5242880 bytes`    | The image is above the limit.                                                   |
| 422         | `The image is not a PNG`                    | Something other than a screenshot was sent, or the image was damaged.           |
| 503         | `Too many images waiting`                   | Images arrive faster than they can be stored. Check the disk they are saved to. |
| 503         | `Butler SOS is stopping`                    | The upload ended while Butler SOS was being stopped or restarted.               |

For example:

```text
warn: AUDIT API: Dropped audit event with image - The image is not a PNG ip=10.0.0.12 bodyBytes=20480
```

If an image was received but can't be written to disk after three attempts, the audit event is still
recorded, without the screenshot, and this error is logged:

```text
error: AUDIT API: Received screenshot could not be stored after 3 attempts. ...
```

---

## Which versions work together

| Butler SOS                     | Accepted Audit.qs versions        | Screenshots from Audit.qs 0.7 |
| ------------------------------ | --------------------------------- | ----------------------------- |
| 15.1.2 to 15.8.x               | 0.3.x, 0.4.x, 0.5.x, 0.6.x        | Refused, with all its events  |
| 15.9.0 and later 15.x releases | 0.3.x, 0.4.x, 0.5.x, 0.6.x, 0.7.x | Sent as images                |

You can check a server with the **Test Connection** button in the Audit.qs property panel. The same
answer can be seen by opening `/api/v1/test-connection` on the audit events API with an HTTP client:
a server that accepts images lists them under `capabilities`:

```json
{
    "status": "ok",
    "butlerSosVersion": "15.9.0",
    "auditQsVersion": "0.7.0",
    "compatible": true,
    "capabilities": { "auditEventImage": { "maxImageBytes": 5242880 } }
}
```
