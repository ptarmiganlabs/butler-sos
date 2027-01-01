# New Relic: One Failing Account No Longer Stops the Others

Butler SOS can send the same data to several New Relic accounts. Until now, when sending to one
account failed, the accounts listed after it got nothing for that send. That happened, for
example, when one account's insert key had been revoked or when its request timed out.

Each account is now sent to on its own. A failure for one account is logged, and Butler SOS goes
on to the next account in the list.

---

## Who is affected

Sites where both of these are true:

1. **More than one New Relic account is listed as a destination** for the same data, under
   `Butler-SOS.uptimeMonitor.storeNewRelic.destinationAccount`,
   `Butler-SOS.userEvents.sendToNewRelic.destinationAccount` or
   `Butler-SOS.logEvents.sendToNewRelic.destinationAccount`. In Butler SOS 15.9.2 and earlier,
   health metrics and proxy session metrics use the user events list. In later versions,
   they have [a list of their own](new-relic-accounts-for-metrics.md).
2. **Sending to an account other than the last one failed**, because of a revoked or wrong insert
   key, a network problem or a timeout.

On those sites, the accounts after the failing one had gaps in their data, with no log entry
about them. This applies to Butler SOS 15.5.1 and earlier. The fix is in the first release after
15.5.1.

---

## What the log shows now

A failed send now names the account it failed for. The start of each message is unchanged, so
searches and alerts that look for it keep working.

Before:

```text
error: HEALTH METRICS NEW RELIC: Error sending health metrics: Request failed with status code 403
```

After:

```text
error: HEALTH METRICS NEW RELIC: Error sending health metrics to New Relic account 1234567 ("Production"): Request failed with status code 403
```

The other kinds of data follow the same pattern:

| Data              | Message start                                                 |
| ----------------- | ------------------------------------------------------------- |
| Health metrics    | `HEALTH METRICS NEW RELIC: Error sending health metrics`      |
| Proxy sessions    | `PROXY SESSIONS NEW RELIC: Error sending proxy sessions`      |
| Butler SOS uptime | `UPTIME NEW RELIC: Error sending uptime`                      |
| User events       | `USER EVENT NEW RELIC: Error saving user event to New Relic!` |
| Log events        | `LOG EVENT NEW RELIC: Error saving event to New Relic!`       |

When error tracking is on, each failing account now counts as one error. Before, a send counted
as one error however many accounts it was meant for.

---

## What to do

Nothing is needed to get the fix. If the log shows one account failing again and again, check
that account's insert key and account ID in the Butler SOS config file. At `verbose` and `debug`
level, the log lines that list New Relic accounts show `hasInsertKey` as `false` for an account
with no key or an empty one.
