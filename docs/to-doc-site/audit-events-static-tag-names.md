# Audit Events in InfluxDB: Names That Static Tags Can't Have

This applies when Butler SOS stores audit events in InfluxDB, version 1, 2 or 3, and you add tags of
your own to them under `staticTags`.

Some names can't be used for these tags, because Butler SOS uses them itself. From the first release
after 15.9.2, Butler SOS logs a warning when it starts if one of your tags has such a name. What is
stored has not changed, and no setting is added or changed.

---

## The setting

```yaml
Butler-SOS:
    auditEvents:
        destination:
            influxdb:
                metadata:
                    staticTags:
                        - name: environment
                          value: production
```

Each tag in the list is added to every audit event that is stored in InfluxDB.

---

## Names to avoid

InfluxDB stores two kinds of values: **tags** and **fields**. Your static tags are tags. Butler SOS
stores the following details of an audit event as fields, so don't give a static tag any of these
names:

|                       |                    |                        |
| --------------------- | ------------------ | ---------------------- |
| `bookmarkId`          | `bookmarkName`     | `dataStateId`          |
| `durationMs`          | `enteredAt`        | `enterSelectionTxnId`  |
| `leaveSelectionTxnId` | `leftAt`           | `objectData`           |
| `objectId`            | `printMs`          | `screenshotSavedPaths` |
| `screenshotUrl`       | `selectionDetails` | `sheetId`              |
| `sheetName`           | `visible`          | `vizTitle`             |

Upper and lower case count as different, so `sheetname` is not the same name as `sheetName`. A name that
differs only in case is easy to mix up, though, so a clearly different one is better.

### `time`

Don't name a static tag `time` either. It is a reserved name in InfluxDB, and **every audit event** is
refused, whichever version of InfluxDB you have. Butler SOS gives no warning about this name when it
starts, but the refused events are in the log.

### Names of the tags that Butler SOS adds

Butler SOS also adds tags of its own to audit events. A static tag with one of the names below does not
make InfluxDB refuse anything, and gives no warning. But your value can take the place of the one in the
event, so avoid these names too:

`appId`, `appName`, `auditEventSchemaVersion`, `bookmarkAction`, `correlationId`, `eventId`,
`eventType`, `imagePath`, `objectType`, `selectionTxnId`, `senseVersion`, `user`, `userDirectory`,
`userId`, `vizType`

`objectType` is the other way round: events with chart data keep their own value, and only the other
events get yours.

---

## What goes wrong

### InfluxDB 3

InfluxDB 3 can't have a tag and a field with the same name in one table. The name stays what it was the
first time it was stored, and InfluxDB refuses every event that uses it as the other kind:

| What InfluxDB stored first                 | What it refuses                                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Your tag                                   | Every event that has the field. With a tag named `sheetName`, that is every event with a sheet name. |
| The field, because you added the tag later | **Every audit event**, as all of them have your tag.                                                 |

Refused events are not stored. If InfluxDB takes some of the events in a write and refuses others, Butler
SOS drops the refused ones. If it refuses all of them, Butler SOS keeps them in memory and tries again at
each write. When they take as much memory as
`Butler-SOS.auditEvents.destination.influxdb.metadata.maxBufferSizeMB` allows, the oldest are lost.

### InfluxDB 1 and 2

InfluxDB 1 and 2 store both, but queries become misleading or stop working:

- **InfluxDB 1:** with a tag named `sheetName`, `SELECT "sheetName"` gives the sheet's name, and a
  search for your tag's value with `WHERE "sheetName" = '...'` finds nothing.
- **InfluxDB 2:** a Flux query that turns fields into columns with `pivot()` stops with an error that
  says that the column already exists.

### Four names where your tag replaces the field

For `bookmarkId`, `bookmarkName`, `printMs` and `vizTitle`, Butler SOS stores your tag and leaves out
the event's own value. What InfluxDB 3 does then depends on what it stored first:

- **The field, because you added the tag later:** it refuses every audit event.
- **Your tag:** it refuses nothing for as long as the tag has that name. But when you give the tag
  another name, Butler SOS starts to store the event's own value, and InfluxDB 3 refuses every event that
  has it. So you also need a new table, see [What to do](#what-to-do).

---

## What you will see in the log

Butler SOS logs one warning for each such tag when it starts, and again when it reloads its config file.
With InfluxDB 3:

```text
warn: AUDIT INFLUX INIT: The static tag "sheetName" in 'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags' has the same name as a field that Butler SOS stores for audit events. InfluxDB 3 cannot store both, and refuses audit events because of it. Give the tag another name. If InfluxDB refuses audit events after that, also set 'measurementName' to a new name.
```

What the warning says goes wrong depends on the version of InfluxDB and on the name:

| Text                                                                                                         | When                                       |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `InfluxDB 3 cannot store both, and refuses audit events because of it.`                                      | InfluxDB 3                                 |
| `Both are stored, but queries that use the name can fail or find the wrong value.`                           | InfluxDB 1 and 2                           |
| `The audit events' own value is not stored.`                                                                 | InfluxDB 1 and 2, for the four names above |
| `The audit events' own value is not stored. If InfluxDB already has the field, it refuses all audit events.` | InfluxDB 3, for the four names above       |

The last sentence, about `measurementName`, is there with InfluxDB 3 only.

### When InfluxDB 3 refuses events

There are two messages, and both end with InfluxDB's own answer, which has the name in it.

**Some events of a write were refused.** They are dropped, and are lost. The others are stored:

```text
warn: AUDIT INFLUX BUFFER: InfluxDB refused 1 of 2 point(s), and would refuse them every time. They are dropped, and are not in InfluxDB. InfluxDB's answer: write buffer error: line protocol parse failed: invalid column type for column 'sheetName', expected iox::column_type::tag, got iox::column_type::field::string
```

**All events of a write were refused.** None is stored. They are kept in memory and tried again, so this
message comes back at every write:

```text
error: AUDIT INFLUX BUFFER: Flush failed; will retry 2 of 2 point(s) later: InfluxDB refused all of them. Its answer: write buffer error: line protocol parse failed: invalid column type for column 'sheetName', expected iox::column_type::field::string, got iox::column_type::tag
```

The end of the answer says what InfluxDB stored first: `expected ... tag` means your tag, and
`expected ... field` means the field.

---

## What to do

1. **Give the tag another name** in the config file, for example `siteSheetName` instead of `sheetName`,
   and restart Butler SOS.
2. **Update the dashboards and queries** that use the tag's old name.
3. **With InfluxDB 3, look in the log for refused events after the restart,** also if there were none
   before. If your tag was stored first, InfluxDB 3 refuses events that have the field, and this can
   start when the tag gets another name. Then store audit events in a new table: set
   `Butler-SOS.auditEvents.destination.influxdb.metadata.measurementName` to a new name, such as
   `audit_event_2`, and restart Butler SOS. Earlier events stay in the old table, so dashboards that
   show both periods must read both tables.

Refused events can't be stored afterwards. That goes for those that were dropped, and also for those
still kept in memory: they have the tag's old name, so InfluxDB refuses them once more when Butler SOS
stops, and they are lost.
