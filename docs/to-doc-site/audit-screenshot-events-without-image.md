# Audit Screenshot Events Without an Image Are Now Recorded

When the Audit.qs browser extension cannot capture an image of a Qlik Sense chart, it still sends
a `screenshot.url.received` audit event with `screenshotUrl` set to `no-screenshot-available`.
That event can still carry the chart's data (`objectData`) and metadata about what the user was
looking at.

From Butler SOS **15.9.0** these events are stored, so you can see how often captures fail, and for
which apps and charts. See [Find the failed captures](#find-the-failed-captures).

Earlier versions of Butler SOS refused them with HTTP status **422**, because they only accepted a URL
in `screenshotUrl`. Both the event itself and any chart data it carried were lost, leaving only a
warning in the log:

```text
warn: AUDIT API: Payload validation failed type=screenshot.url.received ...
```

---

## What changes for you

- **Failed captures are now recorded.** Butler SOS accepts `screenshot.url.received` events when
  `screenshotUrl` is `no-screenshot-available` or omitted. Any other non-URL value is still refused
  with HTTP status **422**.
- **Chart data is kept.** Any `objectData` included in the event is written to the configured
  audit destinations (InfluxDB, Parquet, QVD and JSON) as normal.
- **`screenshotUrl` is left empty in stored audit data.** Butler SOS does not store the placeholder
  text `no-screenshot-available`. In InfluxDB the `screenshotUrl` field is omitted; in Parquet, QVD
  and JSON files it is `null`.
- **No download is attempted and no warning is logged.** Even when screenshot downloads are
  enabled, Butler SOS skips the download quietly without logging a warning.

---

## Do I need to do anything?

No. There are no new or changed configuration settings, and no action is required when upgrading.

If you have a report or dashboard that counts `screenshot.url.received` events, its numbers can go up
after the upgrade, as failed captures are now among them. To count only the events with an image, leave
out those with an empty `screenshotUrl`.

---

## Find the failed captures

What to look for depends on the version of Audit.qs:

| Audit.qs version | A failed capture is an event where |
| --- | --- |
| 0.6.2 and later | `imagePath` is `none` |
| All versions | `eventType` is `screenshot.url.received`, and `screenshotUrl` is empty |

`imagePath` tells what made the image. Audit.qs versions before 0.6.2 do not send it, so there it is
empty for all screenshots, also those that worked. If you have more than one version of Audit.qs, or are
not sure which one you have, use the second way. It finds all failed captures.

Do not go by an empty `screenshotUrl` alone. It is also empty for events that are not about
screenshots, and for `screenshot.image.received` events, where the image came with the event.

The names are the same everywhere:

| Destination | Where to look |
| --- | --- |
| InfluxDB | `imagePath` and `eventType` are tags, `screenshotUrl` is a field. |
| Parquet and QVD files | All three are columns. |
| JSON files | All three are fields in the file. Only events with chart data are written to JSON files, so a failed capture without chart data is not there. Use another destination to count them. |

The InfluxDB examples below cover the last 7 days. `audit_event` and `butler-audit` are the names of the
measurement and the InfluxDB 2 bucket; use your own if they are different. Days are in UTC.

### InfluxDB 1 (InfluxQL)

Failed captures per app and day, with Audit.qs 0.6.2 or later:

```sql
SELECT COUNT("objectId") AS "failed"
FROM "audit_event"
WHERE "imagePath" = 'none' AND time > now() - 7d
GROUP BY "appName", time(1d) fill(none)
```

InfluxQL cannot search for a field that is missing. For all versions of Audit.qs, count the events and
the images instead. The difference is the number of failed captures. An empty `with_image` means that none
of them had an image:

```sql
SELECT COUNT("objectId") AS "all", COUNT("screenshotUrl") AS "with_image"
FROM "audit_event"
WHERE "eventType" = 'screenshot.url.received' AND time > now() - 7d
GROUP BY "appName", time(1d) fill(none)
```

### InfluxDB 2 (Flux)

Failed captures per app and day, with Audit.qs 0.6.2 or later:

```text
from(bucket: "butler-audit")
  |> range(start: -7d)
  |> filter(fn: (r) => r._measurement == "audit_event" and r.imagePath == "none")
  |> filter(fn: (r) => r._field == "objectId")
  |> group(columns: ["appName"])
  |> aggregateWindow(every: 1d, fn: count, timeSrc: "_start", createEmpty: false)
```

A list of the failed captures, for all versions of Audit.qs:

```text
from(bucket: "butler-audit")
  |> range(start: -7d)
  |> filter(fn: (r) => r._measurement == "audit_event" and r.eventType == "screenshot.url.received")
  |> filter(fn: (r) => r._field == "objectId" or r._field == "screenshotUrl")
  |> pivot(rowKey: ["_time", "eventId"], columnKey: ["_field"], valueColumn: "_value")
  |> filter(fn: (r) => not exists r.screenshotUrl)
  |> group()
  |> keep(columns: ["_time", "appName", "objectId"])
  |> sort(columns: ["_time"], desc: true)
```

### InfluxDB 3 (SQL)

Failed captures per app and day, with Audit.qs 0.6.2 or later:

```sql
SELECT date_trunc('day', time) AS "day", "appName", COUNT(*) AS "failed"
FROM "audit_event"
WHERE "imagePath" = 'none' AND time > now() - INTERVAL '7 days'
GROUP BY 1, 2
ORDER BY 1, 2
```

If the answer is an error with `No field named "imagePath"`, no event from Audit.qs 0.6.2 or later has had an
`imagePath` yet. Use the next query instead.

A list of the failed captures, for all versions of Audit.qs:

```sql
SELECT time, "appName", "sheetName", "objectId"
FROM "audit_event"
WHERE "eventType" = 'screenshot.url.received' AND "screenshotUrl" IS NULL
  AND time > now() - INTERVAL '7 days'
ORDER BY time DESC
```

If the answer is an error with `No field named "screenshotUrl"`, no event with an image URL has been stored yet.
All `screenshot.url.received` events are then failed captures. Leave out `AND "screenshotUrl" IS NULL` to
list them.

### JSON files (PowerShell)

A list of the failed captures that had chart data, for all versions of Audit.qs. Use the folder that
`Butler-SOS.auditEvents.destination.json.objectdata.exportDirectory` is set to. This command goes through
all files in it, not only those from the last 7 days:

```powershell
Get-ChildItem "C:\butler-sos\audit-events\json\*.json" |
    ForEach-Object { Get-Content $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json } |
    Where-Object { $_.eventType -eq "screenshot.url.received" -and -not $_.screenshotUrl } |
    Select-Object timestamp, appName, sheetName, objectId
```

---

## What the numbers do not tell

- **Failed captures from before the upgrade are not in the data.** If the first ones are from the day you
  upgraded, that does not mean that the failures started then. Search the older log files for the
  warning at the top of this page to see whether there were any before.
- **An image that Butler SOS could not download is something else.** Audit.qs did make that image, so the
  event has a URL in `screenshotUrl`, and `imagePath` is not `none`. The reason is in the Butler SOS log.
- **Not every capture ends in an event.** If a user leaves the sheet while Audit.qs is still working on the
  image, for example, Audit.qs 0.6.2 and later send nothing. Such captures are not counted.
