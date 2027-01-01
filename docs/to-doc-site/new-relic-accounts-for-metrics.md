# New Relic: Health Metrics and Proxy Sessions Use Their Own Account List

Butler SOS can send health metrics and proxy session counts to New Relic. The config file has a list
for the accounts that should get them, `Butler-SOS.newRelic.metric.destinationAccount`. Butler SOS
15.9.2 and earlier did not use that list. They sent the metrics to the accounts listed for **user
events** instead.

From the first release after 15.9.2, the metrics are sent to the accounts in their own list.

---

## Who is affected

Sites that send health metrics or proxy sessions to New Relic, which means that
`Butler-SOS.newRelic.enable` is `true`.

What happens after the upgrade depends on two lists in the config file:

- **The metrics' list**: `Butler-SOS.newRelic.metric.destinationAccount`
- **The user events' list**: `Butler-SOS.userEvents.sendToNewRelic.destinationAccount`

| Metrics' list | User events' list     | Where the metrics were sent | Where they are sent now  |
| ------------- | --------------------- | --------------------------- | ------------------------ |
| Has accounts  | Has the same accounts | To those accounts           | No change                |
| Has accounts  | Has other accounts    | To the user events' list    | **To the metrics' list** |
| Has accounts  | Empty                 | Nowhere                     | **To the metrics' list** |
| Empty         | Has accounts          | To the user events' list    | No change, but see below |
| Empty         | Empty                 | Nowhere                     | Nowhere                  |

User events, log events and Butler SOS uptime are sent to the same accounts as before.

---

## What to do

1. Look at `Butler-SOS.newRelic.metric.destinationAccount` in the config file, and make sure that it
   has the accounts that should get health metrics and proxy sessions.
2. Make sure that each name in the list is also the `accountName` of an account under
   `Butler-SOS.thirdPartyToolsCredentials.newRelic`.

```yaml
Butler-SOS:
    thirdPartyToolsCredentials:
        newRelic:
            - accountName: Production
              insertApiKey: <insert API key>
              accountId: '<account ID>'
    newRelic:
        enable: true
        metric:
            destinationAccount:
                - Production
```

Keep the quotes around the account ID. Without them, an ID that has only digits is read as a number, and
Butler SOS does not start.

If the metrics move to another account, dashboards and alerts that use them have to be moved too. More
data in an account can also affect what New Relic charges for it.

---

## When the metrics' list is empty

The user events' list is still used when the metrics' list is empty, so that a config file that worked
before keeps working. This is **deprecated**. Add the accounts to the metrics' list, also when they are
the same as for user events.

---

## What the log shows

Butler SOS checks the lists when it starts, and may log these warnings.

**The metrics' list is empty, and the user events' list is used:**

```text
VERIFY CONFIG FILE WARNING: Butler-SOS.newRelic.metric.destinationAccount is empty, so health metrics and/or proxy sessions are sent to the New Relic accounts in Butler-SOS.userEvents.sendToNewRelic.destinationAccount. This is deprecated. Add the accounts to Butler-SOS.newRelic.metric.destinationAccount.
```

**The two lists have different accounts:**

```text
VERIFY CONFIG FILE WARNING: Health metrics and/or proxy sessions are sent to the New Relic accounts in Butler-SOS.newRelic.metric.destinationAccount. Butler SOS 15.9.2 and earlier sent them to the accounts in Butler-SOS.userEvents.sendToNewRelic.destinationAccount, which are not the same. Check that Butler-SOS.newRelic.metric.destinationAccount has the right accounts.
```

It is fine for the lists to be different. If the metrics' list is right, there is nothing to do, and the
warning can be ignored.

**Both lists are empty:**

```text
VERIFY CONFIG FILE WARNING: Health metrics and/or proxy sessions are set to be sent to New Relic, but Butler-SOS.newRelic.metric.destinationAccount is empty. No data will be sent to New Relic.
```

**The user events' list is empty, and user events are set to be sent to New Relic**
(`Butler-SOS.userEvents.sendToNewRelic.enable` is `true`):

```text
VERIFY CONFIG FILE WARNING: User events are set to be sent to New Relic, but Butler-SOS.userEvents.sendToNewRelic.destinationAccount is empty. No data will be sent to New Relic.
```

This one is about user events only. An empty user events' list gives no warning about the metrics when the
metrics' list has accounts.

### A warning that has changed

Butler SOS 15.9.2 and earlier had one warning for user events, health metrics and proxy sessions
together:

```text
VERIFY CONFIG FILE WARNING: User events, health metrics and/or proxy sessions are set to be sent to New Relic, but Butler-SOS.userEvents.sendToNewRelic.destinationAccount is empty. No data will be sent to New Relic.
```

It is no longer logged. There are now separate warnings for the metrics and for user events, as shown
above. If you have searches or alerts that look for the old text, update them.

### A name that is not among the accounts

If a name in the metrics' list is not the name of an account under
`Butler-SOS.thirdPartyToolsCredentials.newRelic`, nothing is sent for that name. An error is then logged
each time Butler SOS tries:

```text
HEALTH METRICS NEW RELIC: New Relic config "Production" does not exist in the Butler SOS config file.
```
