# Audit Events: The InfluxDB Database Is Created Also With Several Destinations

This applies when Butler SOS stores audit events (`Butler-SOS.auditEvents`) in InfluxDB 1 or 2 and in
at least one more place, such as Parquet files.

When Butler SOS starts, it creates the database for audit events in InfluxDB if there is none. In
InfluxDB 2 this is called a bucket. Until now, Butler SOS only did so when InfluxDB was the only
destination. Now it also does so when InfluxDB is one of several.

---

## Who is affected

All of these must be true:

1. **`Butler-SOS.auditEvents.destination.type` lists several destinations,** and `influxdb` is one of
   them. An example is `influxdb, parquet`. The same goes for `influxdb` alone if it is written with
   capital letters.
2. **The audit events go to InfluxDB 1.** With InfluxDB 2, Butler SOS created the bucket when it wrote
   the first audit events, so nothing was lost.
3. **Nobody has created the database by hand.**

Butler SOS then stored no audit events in InfluxDB. The other destinations got them as they should. The
log had this line, again and again:

```text
error: AUDIT INFLUX BUFFER: Flush failed; will retry 1 of 1 point(s) later: Error: A 404 Not Found error occurred: {"error":"database not found: \"butler-audit\""}
```

Affected versions: Butler SOS **15.0.0 to 15.7.2**.

InfluxDB 3 works as before. Butler SOS does not create a database there, so you must do it yourself.

---

## What happens now

If the database is missing, Butler SOS creates it with the retention policy from the config file. This
happens at start, and when the config file is reloaded:

```yaml
Butler-SOS:
    auditEvents:
        destination:
            enable: true
            type: influxdb, parquet
            influxdb:
                metadata:
                    version: 1
                    v1Config:
                        dbName: butler-audit
                        retentionPolicy:
                            name: audit_events
                            duration: 30d
```

(The other settings for InfluxDB and Parquet are left out here.)

The log then says:

```text
info: AUDIT INFLUX INIT: Created new InfluxDB v1 database: butler-audit
info: AUDIT INFLUX INIT: Created new InfluxDB v1 retention policy: audit_events
```

If the database exists, it is left as it is, with the retention policies that it has. The log says
`AUDIT INFLUX INIT: Found InfluxDB v1 database: butler-audit`.

Butler SOS asks InfluxDB about this before it starts to receive audit events. If InfluxDB is down, Butler
SOS logs an error and goes on. If InfluxDB takes the connection but never answers, this can take 30
seconds.

---

## If the InfluxDB settings are missing

If `influxdb` was the only destination and the config file had no
`Butler-SOS.auditEvents.destination.influxdb.metadata` section, Butler SOS stopped at start with a crash
dump. Now it starts, and logs this warning:

```text
warn: AUDIT INFLUX INIT: 'influxdb' is among the audit destinations, but the config file has no 'Butler-SOS.auditEvents.destination.influxdb.metadata' section. No audit events will be stored in InfluxDB.
```

You get the same warning when InfluxDB is one of several destinations. Before, nothing said that the
events were not stored in InfluxDB.

---

## What to do

- **If you have created the database by hand:** nothing. It is used as before.
- **If you had the error above:** upgrade, and check the `retentionPolicy` settings first, as they decide
  how long audit events are kept. The database is created at the next start. Audit events from before are
  not in InfluxDB, but are in your other destinations.
- **If InfluxDB requires a user name and password:** the user in `v1Config.auth` must be allowed to create
  databases. If not, the log says `AUDIT INFLUX INIT: Error creating InfluxDB v1 database`, and you create
  the database yourself.
