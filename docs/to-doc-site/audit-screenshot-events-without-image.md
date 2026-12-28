# Audit Screenshot Events Without an Image Are Now Recorded

When the Audit.qs browser extension cannot capture an image of a Qlik Sense chart, it still sends
a `screenshot.url.received` audit event with `screenshotUrl` set to `no-screenshot-available`.
That event can still carry the chart's data (`objectData`) and metadata about what the user was
looking at.

In earlier versions of Butler SOS, those events were refused with HTTP status **422** because
Butler SOS only accepted a URL in `screenshotUrl`. Both the event itself and any chart data it
carried were lost, leaving only a warning in the log:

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
