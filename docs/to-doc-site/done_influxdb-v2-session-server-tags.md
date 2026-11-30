# InfluxDB v2: user session data carries the server tags again

This applies when Butler SOS writes to **InfluxDB v2**, and collects user sessions (`Butler-SOS.userSessions.enableSessionExtract: true`).

## What was wrong

From version 15.0.0, the user session data Butler SOS wrote to InfluxDB v2 was missing its server tags. Three measurements were affected:

- `user_session_summary`
- `user_session_list`
- `user_session_details`

These tags were missing from them:

- `host`
- `server_name`
- `server_description`
- every custom tag set for the server under `Butler-SOS.serversToMonitor.servers[].serverTags`

The data itself was written, with the tags `user_session_virtual_proxy` and `user_session_host`, and on `user_session_details` the user and session tags.

InfluxDB v1 and v3 were not affected. Neither were the other kinds of data on InfluxDB v2, such as health metrics.

## What you saw

Dashboards that filter or group user sessions by server, for example a Grafana panel with `server_name` in its query or a variable built on it, showed no session data on InfluxDB v2. With several Qlik Sense servers, their sessions could no longer be told apart.

## What changed

The three measurements carry the server tags again on InfluxDB v2, the same tags as on InfluxDB v1 and v3:

```
user_session_summary,env=prod,host=sense1.example.com,server_description=Central,server_name=central,user_session_host=sense1.example.com,user_session_virtual_proxy=/ session_count=1u,session_user_id_list="CORP\\anna"
```

A server tag with no value is left out, as before.

## What to do

Nothing for new data: your dashboards show it again from the upgrade onwards.

Session data written by versions 15.0.0 up to this fix has no server tags. Tags can't be added to data already in InfluxDB, so a dashboard that filters on a server tag shows a gap for that period.
