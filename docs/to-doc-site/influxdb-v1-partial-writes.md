# InfluxDB 1.x partial writes are logged once, not retried

This applies when Butler SOS writes to **InfluxDB 1.x**.

## What a partial write is

InfluxDB 1.x sometimes stores only part of what it is sent. It stores the data points it can, and drops the ones it won't take:

- **Points outside the retention policy.** A point stamped further back than the database's retention period, for example older than 10 days when the retention policy is `10d`. The retention policy Butler SOS creates by default is set by `Butler-SOS.influxdbConfig.v1Config.retentionPolicy.duration`.
- **Points with a field type conflict.** A field that arrives as a number when the measurement already stores it as text, or the other way round.

InfluxDB then answers with an error that starts with "partial write", and says how many points it dropped.

## What happened before

Butler SOS took that answer to mean the whole write had failed. It wrote the same points again, in smaller and smaller batches, down to one point at a time. Every attempt got the same answer for the same points, and each one wrote warnings to the log. A single write could produce several hundred warning and error lines in a few seconds, and end with an error like this, although InfluxDB had stored every point it was going to:

```
INFLUXDB V1 BATCH: <what was written> - Failed to write 101 of 576 point(s), even with batch size 1
```

## What happens now

Butler SOS treats a partial write as done, because InfluxDB has stored everything it will store. It doesn't write those points again, and logs **one warning per write**, saying how many points InfluxDB dropped and why, in InfluxDB's own words:

```
INFLUXDB V1 BATCH: <what was written> - InfluxDB stored the write but dropped 101 of 576 point(s): points beyond retention policy or outside permissible write window
```

The reason is worded by InfluxDB, and differs a little between InfluxDB versions.

When InfluxDB doesn't say how many it dropped, the warning says "dropped some of".

Every other kind of failed write is handled as before: InfluxDB not answering, an authentication error, InfluxDB being overloaded or unavailable, and any other rejected write.

## What to do

If you see this warning regularly:

- **Points beyond the retention policy:** something is writing points with old timestamps, or the retention period is shorter than the data you want to keep. Check the retention policy of the Butler SOS database, and whether the warning names a kind of data that is backfilled or delayed.
- **Field type conflict:** the same field has been written with two different types. The warning names the field and the measurement. That usually follows a change in what writes to the database. A field's type can't be changed within one InfluxDB 1.x shard, so the conflict ends when a new shard starts, or if the measurement is dropped.
