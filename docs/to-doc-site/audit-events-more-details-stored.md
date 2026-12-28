# Audit Events: Sense Version, Bookmarks, Unsupported Charts and Whole Names Are Stored

Audit.qs sends several details with its audit events that Butler SOS accepted, but did not store. From
Butler SOS **15.9.0** they are stored in all places audit events can go to: InfluxDB, Parquet files,
QVD files and JSON files.

There is nothing to switch on. If you already have reports or dashboards on audit events, read
[When you upgrade](#when-you-upgrade) first: apps with long names get their whole name, and the files
get new columns.

---

## What is new

| Name | Events | What it tells you | InfluxDB |
| --- | --- | --- | --- |
| `senseVersion` | All | The version Qlik Sense reports about itself, such as `15.13.14`. Useful when you upgrade Sense, or run more than one version. | tag |
| `printMs` | Screenshots | How long it took, in milliseconds, to get the screenshot from the Qlik Sense Printing service, whether or not that succeeded. Added up over time, it shows the load that screenshots put on a Sense server. | field |
| `imagePath` | Screenshots | What made the screenshot: `printing` (the Printing service), `capability-api` or `enigma` (what Audit.qs falls back on), or `none` (no image). | tag |
| `bookmarkAction` | Bookmarks | `created` or `removed`. | tag |
| `bookmarkId` | Bookmarks | The bookmark's ID in Qlik Sense. | field |
| `bookmarkName` | Bookmarks | The bookmark's title. | field |
| `vizType` | Unsupported charts | The type of a chart that Audit.qs cannot read data from. | tag |
| `vizTitle` | Unsupported charts | That chart's title. | field |

Bookmark events have the event type `event.bookmark`, and unsupported charts have
`event.unsupported.visualization`. Before, a bookmark event said who did something and in which app,
but not which bookmark it was about, or whether it was created or removed. The type and title of an
unsupported chart were only in the log.

The names are the same everywhere: as columns in Parquet and QVD files, as fields in JSON files, and as
tags or fields in InfluxDB. A detail that Audit.qs did not send is empty in the files, and is left out in
InfluxDB. In `printMs`, 0 is a real value, and empty means that no print was tried.

### Which Audit.qs version you need

| Detail | Sent by Audit.qs |
| --- | --- |
| `senseVersion`, `printMs`, `imagePath` | 0.6.2 and later |
| Whole names of apps, sheets and unsupported charts | 0.6.3 and later |
| Bookmarks and unsupported charts | Also earlier versions |

If a column stays empty, or names are still shortened, check the Audit.qs version first.

### Whole names

Audit.qs shortens names of more than 64 characters, and ends them with `…`. From version 0.6.3 it sends
the whole name too, and Butler SOS now stores that one: in `appName` and `sheetName`, and in `vizType` and
`vizTitle`.

A whole name can have up to 256 characters. Qlik Sense allows 255 in a title, so that is room for all
normal names. If one is longer still, the shortened name is stored, as before.

---

## When you upgrade

### Files written before the upgrade do not have the new columns

The new columns come last in Parquet and QVD files, after `tags`. The columns that were there before
have the same names and types, and are in the same order. Files that Butler SOS wrote earlier are not
changed.

**If a Qlik Sense app loads all files with one `LOAD *`,** change its script before you upgrade. Qlik
Sense puts files in the same table only when they have exactly the same fields. Files from before and
after the upgrade would become two tables, joined by a synthetic key. Say which table the rows belong
to instead:

```text
AuditEvents:
LOAD Null() AS eventId AUTOGENERATE 0;

Concatenate (AuditEvents)
LOAD * FROM [lib://AuditEvents/*.qvd] (qvd);
```

An app that names the fields it loads works as before. If you add the new names to it, it can no longer
load the earlier files with the same statement, as they lack those fields.

**Other tools that read a folder of Parquet files** may take the columns from the first file they open,
and then miss the new ones or stop with an error. Look for a setting that matches columns by name, such
as `union_by_name` in DuckDB.

### An app with a long name gets a new name in InfluxDB

This only concerns apps whose names have more than 64 characters. In InfluxDB, `appName` is a tag. Once
both Butler SOS and Audit.qs (0.6.3 or later) are upgraded, events from such an app have its whole name
there, and earlier events keep the shortened one. The app then shows up as two:

| Stored | `appName` |
| --- | --- |
| Before the upgrade | `Finance and controlling, consolidated monthly report for the No…` |
| After the upgrade | `Finance and controlling, consolidated monthly report for the Nordic countries` |

- **A filter on the shortened name** finds nothing new after the upgrade. This goes for dashboards,
  alerts and reports, also those that read Parquet or QVD files. Change the filter to the whole name, or
  filter on `appId`, which is the same before and after.
- **Lists that sort or group by `appName`** show both names for as long as the earlier events are kept.
  Group by `appId` to count them as one app.

The same goes for `sheetName`, which is a field in InfluxDB. The sheet's ID, `sheetId`, does not change.

### Tags of your own with the same names

If you have given InfluxDB a tag of your own, under `staticTags`, with the same name as one of the
[new details](#what-is-new), your value is stored in InfluxDB and not the one from Audit.qs. Rename your
tag to get both.

---

## Good to know

- **Events that are stored already are not changed.** The new details are there from the upgrade on.
- **JSON files hold events with chart data only.** Audit.qs sends no chart data with bookmarks and
  unsupported charts, so these events are in InfluxDB, Parquet and QVD, but not in the JSON files. The
  bookmark and `viz...` fields in JSON files are therefore always empty.
- **No event is refused because of these details.** Earlier versions of Audit.qs send none or some of
  them, and their events are stored as before. A detail that is not of the expected kind, such as a
  text where a number should be, is left empty. So is a Sense version, image path or bookmark action of
  more than 256 characters, as InfluxDB 1 and 2 refuse events with very long tags.

---

## Examples

How long screenshots take, and how many come from each source, by day (InfluxDB 1, InfluxQL):

```sql
SELECT COUNT("printMs"), MEAN("printMs"), MAX("printMs")
FROM "audit_event"
WHERE time > now() - 7d
GROUP BY time(1d), "imagePath"
```

Who removed which bookmark:

```sql
SELECT "bookmarkName", "user", "appName"
FROM "audit_event"
WHERE "eventType" = 'event.bookmark' AND "bookmarkAction" = 'removed'
```

`audit_event` is the default name. If you have set another one in `measurementName`, use that.
