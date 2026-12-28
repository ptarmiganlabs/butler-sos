# Audit Events: QVD Destination

Butler SOS can store audit events received from the Qlik Sense audit extension in Qlik data files (QVD) on the local filesystem. The QVD destination stores one metadata row per accepted audit event.

## API Input

Audit events are received by the Butler SOS audit API:

- `POST /api/v1/audit-event` - Accepts audit event envelopes and returns `202 Accepted`.
- `POST /api/v1/audit-event-image` - Accepts a screenshot event together with its PNG image.
- `GET /api/v1/test-connection` - Returns a simple health response for connection tests.

When `Butler-SOS.auditEvents.apiToken` is configured, both endpoints require an `Authorization: Bearer <token>` header. Browser calls also require an allowed origin in `Butler-SOS.auditEvents.cors.allowedOrigins`. The POST endpoint accepts an envelope with these required top-level fields:

```json
{
    "schemaVersion": 1,
    "eventId": "165c9558-abcd-1234-a1b2-cc12e5aa9f01",
    "correlationId": "cc12e5aa-beef-4321-9876-abcdef012345",
    "timestamp": "2026-03-08T16:46:26.181Z",
    "type": "object.view.duration",
    "payload": {
        "context": {
            "user": "LAB\\johndoe",
            "appId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
            "appName": "Sales Dashboard",
            "sheetId": "sheet01",
            "sheetName": "Overview"
        },
        "event": {
            "objectId": "obj123",
            "duration": 1500,
            "enteredAt": "2026-03-08T16:46:24.681Z",
            "leftAt": "2026-03-08T16:46:26.181Z",
            "visible": false,
            "selectionTxnId": "txn-abc-123"
        }
    }
}
```

Known event types with payload validation are `selection.transaction.finalized`, `selection.state.changed`, `app.model.validated`, `screenshot.url.received`, `screenshot.image.received`, `event.unsupported.visualization`, and `object.view.duration`. Unknown event types are accepted and stored using the open envelope/payload model.

## Configuration

The QVD destination is configured in the `Butler-SOS.auditEvents.destination.qvd.metadata` section of the configuration file.

```yaml
Butler-SOS:
    auditEvents:
        destination:
            enable: true
            type: influxdb, qvd # Comma-delimited list of destinations.
            qvd:
                metadata:
                    exportDirectory: audit-events/qvd # Directory where QVD files will be stored.
                    maxBatchSize: 1000 # Flush immediately when this many audit events are buffered.
                    writeFrequency: 20000 # Flush buffered audit events this often (ms). Use 0 to write immediately per event.
                    maxBufferSizeMB: 100 # Most memory that buffered audit events may take (MB). Optional, default 100.
                    staticTags: # Optional static tags added to the tags field of every QVD row.
                        - name: qs_env
                            value: dev
```

### Settings

| Setting                | Description                                                                                                    |
| :--------------------- | :------------------------------------------------------------------------------------------------------------- |
| `exportDirectory`      | The directory where QVD files will be saved. Relative to the Butler SOS root directory or an absolute path.    |
| `maxBatchSize`         | The maximum number of events to buffer in memory before flushing to a new QVD file.                            |
| `writeFrequency`       | How often (in milliseconds) to flush the buffer to a new QVD file, even if `maxBatchSize` hasn't been reached. |
| `maxBufferSizeMB`      | The most memory, in MB, that buffered events may take. At half of it, the buffer is flushed to a new file. When it is reached, for example because the directory cannot be written to, the oldest events are dropped and the log says how many. Optional, 10 to 100, default 100. |
| `staticTags`           | Optional key-value pairs added to the `tags` field of every QVD row.                                           |

The shared configuration schema also allows an optional `destination.qvd.objectdata` subsection, but the current QVD implementation does not write a separate objectdata dataset. Object data is stored in the metadata row's `objectData` field whenever it is present in the incoming event.

## File Naming Convention

QVD files are created daily using UTC time. To avoid overwriting files and to support multiple flushes per day, a "part-file" concept is used:

`YYYYMMDD_partN.qvd`

Example:

- `20251228_part1.qvd`
- `20251228_part2.qvd`

## QVD Schema

The QVD files use the following schema. All fields are optional (nullable).

| Field | Type | Description |
| :--- | :--- | :--- |
| `timestamp` | `Number` | Event timestamp in milliseconds (UTC). |
| `date` | `String` | Event date in `YYYYMMDD` format (UTC). |
| `eventId` | `String` | Unique identifier for the event. |
| `correlationId` | `String` | ID linking related events. |
| `eventType` | `String` | Type of audit event (e.g., `screenshot.url.received`, `object.view.duration`). |
| `user` | `String` | Full Qlik Sense user identity from `payload.context.user`. |
| `userDirectory` | `String` | Parsed Qlik Sense user directory when available. |
| `userId` | `String` | Parsed Qlik Sense user ID when available. |
| `appId` | `String` | Qlik Sense App GUID. |
| `appName` | `String` | Qlik Sense App Name. |
| `sheetId` | `String` | Qlik Sense Sheet GUID. |
| `sheetName` | `String` | Qlik Sense Sheet Name. |
| `objectId` | `String` | Qlik Sense Object ID. |
| `objectType` | `String` | Visualization type (e.g., `barchart`, `table`). Extracted from `objectData`. |
| `selectionTxnId` | `String` | Selection transaction ID. |
| `durationMs` | `Number` | Duration in milliseconds. |
| `visible` | `Number` | Qlik boolean value: `-1` for true, `0` for false, `null` when unknown. |
| `enteredAt` | `String` | ISO timestamp when object was entered. |
| `leftAt` | `String` | ISO timestamp when object was left. |
| `dataStateId` | `Number` | Data state identifier. |
| `selectionDetails` | `String` | JSON string of selection details. |
| `screenshotUrl` | `String` | URL to the captured screenshot. Empty when the image came with the event (`screenshot.image.received`) or when no screenshot was captured. |
| `screenshotSavedPaths` | `String` | JSON string of local paths where screenshots were saved. |
| `objectData` | `String` | JSON string containing extracted object data (dimensions/measures) from the visualization. See [Object Data](#object-data). |
| `tags` | `String` | JSON string containing static tags and other metadata. |
| `senseVersion` | `String` | Version that Qlik Sense reports about itself, such as `15.13.14`. |
| `printMs` | `Number` | Time in milliseconds from reading the object's data to the finished screenshot, when the Qlik Sense Printing service was used, whether or not it succeeded. Empty when no print was tried. |
| `imagePath` | `String` | What made the screenshot: `printing` (the Printing service), `capability-api` or `enigma` (the fallbacks), or `none` (no image). |
| `bookmarkAction` | `String` | `created` or `removed`. Only for `event.bookmark`. |
| `bookmarkId` | `String` | Qlik Sense bookmark ID. Only for `event.bookmark`. |
| `bookmarkName` | `String` | Bookmark title. Only for `event.bookmark`. |
| `vizType` | `String` | Type of a chart that Audit.qs does not support. Only for `event.unsupported.visualization`. |
| `vizTitle` | `String` | Title of that chart. Only for `event.unsupported.visualization`. |

A whole name that Audit.qs sends beside a shortened one is stored in the same column: `payload.context.appNameFull` in `appName`, `sheetNameFull` in `sheetName`, `payload.event.vizTypeFull` in `vizType` and `titleFull` in `vizTitle`. If it is longer than 256 characters, the shortened name is stored.

The columns after `tags` were added later than the others. QVD files written before that do not have them.

## Implementation Details

- **Library**: Uses `qvdjs` for high-performance QVD encoding.
- **Buffering**: Events are buffered in memory to minimize disk I/O and create reasonably sized QVD files.
- **UTC**: All timestamps and date strings are based on UTC.

## Object Data

The `objectData` field contains a JSON-serialized object with the actual dimension and measure values extracted from the visualization at the time the audit event was captured. This field is populated whenever the incoming event contains `payload.event.objectData`; otherwise it is stored as `null`.

### Structure

```json
{
    "schemaVersion": 1,
    "objectType": "barchart",
    "extractedAt": "2026-02-08T07:30:00.000Z",
    "visibleRange": {
        "rowStart": 0,
        "rowEnd": 10,
        "colStart": 0,
        "colEnd": 4,
        "source": "scroll-state"
    },
    "dimensions": [
        {
            "fieldName": "Region",
            "label": "Sales Region",
            "values": ["North", "South", "East", "West"]
        }
    ],
    "measures": [
        {
            "label": "Revenue",
            "values": ["15000.50", "22000.00", "18500.75", "30000.00"]
        }
    ]
}
```

### Size Constraints

The audit extension is expected to limit and sanitize object data before sending it. Butler SOS stores the received `objectData` payload as-is, after JSON serialization. Typical extension-side limits are:

- Max 50 dimensions, max 50 measures
- Max 10,000 values per dimension/measure
- Max 1,000 characters per value (truncated with `...`)
- `objectData` is `null` when data is unavailable, extraction fails, or the visualization type is unsupported
