# Session Totals No Longer Count Excluded Users

Users that you exclude from session monitoring are now left out of the session totals too. Until now,
they were left out of the details of each session, but were still counted in the number of sessions and
still named in the list of users.

This applies if you use session monitoring (`Butler-SOS.userSessions.enableSessionExtract`) and have
listed one or more users in `Butler-SOS.userSessions.excludeUser`. The change is in the first release
after 15.9.2. No setting is added or changed.

---

## What changes

With this in the configuration file, and three open sessions of which two belong to `LAB\svc_monitor` and
one to `LAB\anna`:

```yaml
Butler-SOS:
    userSessions:
        excludeUser:
            - directory: LAB
              userId: svc_monitor
```

| Where                                                                                                                     | Before                         | Now         |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------- |
| InfluxDB, number of sessions (`session_count` in `user_session_summary`; also in `user_session_list` in InfluxDB 2 and 3) | 3                              | 1           |
| InfluxDB, list of users (`session_user_id_list` in `user_session_summary` and `user_session_list`)                        | `LAB\svc_monitor,LAB\anna`     | `LAB\anna`  |
| InfluxDB, details of each session (`user_session_details`)                                                                | Only the session of `LAB\anna` | Not changed |
| Prometheus, number of sessions (`butlersos_user_session_total`)                                                           | 3                              | 1           |
| New Relic, number of sessions (`qs_proxySessions`)                                                                        | 3                              | 1           |
| MQTT                                                                                                                      | All three sessions             | Not changed |

**MQTT still gets every session,** also those of excluded users.

If all sessions belong to excluded users, the number of sessions is 0 and the list of users is empty.

---

## What you may need to do

- **Expect lower numbers after the upgrade.** The number of sessions drops by as many sessions as the
  excluded users have. It isn't a sign that users have disappeared.
- **Look through alerts and dashboards** that use the number of sessions. If you raised a limit, or
  subtracted a fixed number, to make up for service accounts, change it back.
- **If you want the excluded users to be counted,** remove them from
  `Butler-SOS.userSessions.excludeUser`. Their sessions are then stored in the session details as well.

Data that is already stored is not changed.
