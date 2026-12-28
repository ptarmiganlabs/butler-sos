# InfluxDB 3: Engine Log Events and Performance Events Can Be Stored Together

From version 15.9.0, Butler SOS can store both log events from the Qlik Sense engine and engine
performance events in InfluxDB 3. Before, InfluxDB 3 accepted only one of the two kinds, and every event
of the other kind was lost.

**Some sites have to do something after the upgrade.** This page shows how to see if yours is one of them.

---

## Who is affected

You are affected if all of this is true:

- You store data in **InfluxDB 3** (`Butler-SOS.influxdbConfig.version` is `3`).
- You run Butler SOS **15.0.0 to 15.8.0**.
- **Engine log events** are on: `Butler-SOS.logEvents.source.engine.enable`.
- **Engine performance events** are on: `Butler-SOS.logEvents.source.qixPerf.enable` and
  `Butler-SOS.logEvents.enginePerformanceMonitor.enable`.

InfluxDB 1 and 2 are not affected. MQTT and New Relic got all events all along.

If you use InfluxDB 3 with only one of the two kinds of events, no events were lost. Two parts of this
page still matter to you: the new field name, and what to do before you turn on the other kind.

---

## What was wrong

Butler SOS stores both kinds of events in the same table, `log_event`. Both hold a value called
`session_id`, the ID of the session in the Qlik Sense engine. For engine log events it was stored as a
field, and for performance events as a tag.

InfluxDB 3 decides whether a name is a field or a tag the first time it's used in a table. After that, it
refuses every event that uses the name in the other way. So the kind of event that happened to come first
was stored, and the other kind was refused.

---

## What has changed

Engine log events now store the value in a field called **`session_id_field`**. Performance events still
use the tag `session_id`.

| | Up to 15.8.0 | From 15.9.0 |
| --- | --- | --- |
| **Engine log events** | Field `session_id` | Field `session_id_field` |
| **Performance events** | Tag `session_id` | Tag `session_id` |

This is for InfluxDB 3 only. The names in InfluxDB 1 and 2, MQTT and New Relic are the same as before.

---

## How to see if you need to do something

Upgrade Butler SOS first. Then let it run until both kinds of events have come in, and look in its log for
a line like this one:

```text
error: LOG EVENT INFLUXDB V3: Error saving log event to InfluxDB! HttpError: Failed to write 1 of 1 point(s): write buffer error: line protocol parse failed: invalid column type for column 'session_id', expected iox::column_type::field::string, got iox::column_type::tag
```

- **The line is not there:** you don't need to do anything. Either your database is new, or performance
  events came first in it. Both kinds of events are stored from now on.
- **The line is still there:** engine log events came first in your database. `session_id` is still a field
  in the table, so InfluxDB 3 keeps refusing the performance events. Continue with the next section.

You can also ask InfluxDB 3 directly, before or after the upgrade. Replace `mydatabase` with the name in
`Butler-SOS.influxdbConfig.v3Config.database`:

```text
influxdb3 query --database mydatabase "SELECT data_type FROM information_schema.columns WHERE table_name = 'log_event' AND column_name = 'session_id'"
```

| Answer | What it means |
| --- | --- |
| `Utf8` | It's a field. Performance events are refused, also after the upgrade. |
| `Dictionary(Int32, Utf8)` | It's a tag. Both kinds of events are stored after the upgrade. |
| No rows | The name isn't used yet. Both kinds of events are stored after the upgrade. |

**Only engine log events on today?** Check this before you turn on performance events. If the answer is
`Utf8`, they will be refused until you have done one of the two things below.

---

## What to do if performance events are still refused

InfluxDB 3 can't change a field into a tag, so the table has to start again. There are two ways. Do either
of them **after** the upgrade to 15.9.0. An older version would bring the problem back.

| | Delete the `log_event` table | Use a new database |
| --- | --- | --- |
| **What you lose** | All stored log events, from all Qlik Sense services | Nothing |
| **What stays in place** | All other data, such as server metrics, user events and event counts, and the database's retention period | Everything stays in the old database, but new data goes to the new one |
| **Dashboards** | Work as before, but have no older log events | Must be pointed at the new database. Older data has to be read from the old one |
| **Restart Butler SOS** | Not needed | Needed |

### Delete the `log_event` table

Use this if you can do without the log events that are stored now.

1. Run this command on the InfluxDB 3 server, with the name of your own database:

   ```text
   influxdb3 delete table --database mydatabase log_event
   ```

   If your InfluxDB 3 requires a token, add `--token` and an admin token. If it runs in Docker, put
   `docker exec -it` and the container's name first.

2. Check that the command shows the right database and table, and answer `yes`.

Butler SOS creates the table again with the next event. You can leave Butler SOS running, and the name can
be used again at once.

**You have a short time to change your mind about the old data.** Unless your InfluxDB 3 is set up
differently, it keeps the deleted table for three days, and then removes it for good. Until then you can
read it under a new name, which is the old one with the date and time added, such as
`log_event-20261228T161538`. This command shows the name:

```text
influxdb3 query --database mydatabase "SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'log_event%'"
```

### Use a new database

Use this if you want to keep the log events that are stored now.

1. See how long the old database keeps its data. This command shows the retention period of each database:

   ```text
   influxdb3 show retention
   ```

2. Create the new database with the retention period you want, for example 30 days:

   ```text
   influxdb3 create database --retention-period 30d mynewdatabase
   ```

3. Set `Butler-SOS.influxdbConfig.v3Config.database` to the new name, and restart Butler SOS.
4. Point your dashboards at the new database.

**Don't skip step 2.** Without it, InfluxDB 3 creates the database when Butler SOS stores the first data,
and such a database keeps its data forever. The setting `v3Config.retentionDuration` doesn't change that.

If your InfluxDB 3 requires a token, or runs in Docker, change the commands in the same way as for deleting
the table.

InfluxDB 3 Core allows five databases at most. If you already have five, you can't create another one.

*Both ways were tested with InfluxDB 3 Core 3.9.1.*

---

## Queries that read `session_id`

Change the name in dashboards, alerts and scripts that read `session_id` from **engine log events** in
InfluxDB 3. Queries for performance events don't change.

If a table holds engine log events from both before and after the upgrade, this SQL query reads both:

```sql
SELECT time, COALESCE(session_id_field, session_id) AS engine_session
FROM log_event
WHERE source = 'qseow-engine'
```

---

## Data that was lost before the upgrade

Events that InfluxDB 3 refused were never stored, and can't be brought back. For the time before the
upgrade, the table holds only the kind of event that came first: engine log events or performance events.
