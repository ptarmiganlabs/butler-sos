# The Uptime of Qlik Sense Servers Is Correct in All Time Zones

Butler SOS stores how long each Qlik Sense server has been running, as a text such as
`5 days, 3h 45m 12s`. The text was wrong when the Butler SOS server or the Qlik Sense server used another
time zone than UTC. It is now correct in all time zones.

This applies if you store health metrics in InfluxDB 1, 2 or 3. The change is in the first release after
15.9.2. No setting is added or changed.

---

## What was wrong

The text is in the field `uptime` of the measurement `sense_server`. There were two faults:

- The time zone of the Butler SOS server was added to the hours.
- The start time from Qlik Sense says which time zone it is in, such as `20261231T133901.124+0100`. That
  part was not used.

Together they could make the uptime wrong by many hours, and the number of days wrong too. For example,
with a Qlik Sense server that has been running for 3 hours and 5 minutes, whose start time is given in UTC:

| Time zone of the Butler SOS server | Before                | Now                  |
| ---------------------------------- | --------------------- | -------------------- |
| UTC                                | `0 days, 3h 05m 00s`  | `0 days, 3h 05m 00s` |
| Stockholm, in winter               | `0 days, 5h 05m 00s`  | `0 days, 3h 05m 00s` |
| Kolkata                            | `0 days, 14h 05m 00s` | `0 days, 3h 05m 00s` |

A change to or from daylight saving time no longer affects the uptime either.

If the clock of the Qlik Sense server is slightly ahead of the clock of the Butler SOS server, the uptime
is `0 days, 0h 00m 00s` until the clocks have caught up. Before, it could say almost 24 hours for a server
that had just started.

---

## What you may need to do

Nothing. The form of the text is the same, and the field `started`, which holds the start time as Qlik
Sense gives it, was correct all along. Data that is already stored is not changed, so older uptimes stay
wrong.
