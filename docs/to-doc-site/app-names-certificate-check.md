# App Names: The Qlik Sense Server's Certificate Is Now Checked

Butler SOS can read the names of all apps from Qlik Sense, so that it can store an app's name and not only
its ID. It asks the server in `Butler-SOS.appNames.hostIP`, on port 4242.

Butler SOS 15.8.0 and earlier never checked that server's certificate when they asked for app names, whatever
the config file said. From the next release, Butler SOS follows the setting that already covers its health
checks and user sessions:

```yaml
Butler-SOS:
    serversToMonitor:
        rejectUnauthorized: true
```

With `true`, which is what the config template has, the certificate must pass the check. If it doesn't, Butler
SOS gets no app names until you correct the config file or the certificate.

**Check your config before you upgrade** if app names are on and `hostIP` is an IP address.

---

## Who is affected

| Your config file | After the upgrade |
| --- | --- |
| `appNames.enableAppNameExtract` is `false` | Nothing changes |
| `serversToMonitor.rejectUnauthorized` is `false` | Nothing changes: the certificate is still not checked |
| `rejectUnauthorized` is `true`, and `hostIP` is a host name in the server's certificate | App names work as before, and the certificate is now checked |
| `rejectUnauthorized` is `true`, and `hostIP` is an IP address | No app names, unless the certificate lists that IP address |
| `rejectUnauthorized` is `true`, and `hostIP` is a name that isn't in the certificate, such as a short name or an alias | No app names |
| `rejectUnauthorized` is `true`, and the file in `cert.clientCertCA` comes from another Qlik Sense site | No app names |
| `rejectUnauthorized` is `true`, and the server's certificate has expired | No app names |

If the paths in `Butler-SOS.cert` are relative, such as `certs/client.pem`, also read about
[relative paths](#relative-paths-to-the-certificate-files). That applies whatever `rejectUnauthorized` is.

Everything else that Butler SOS collects is unaffected. While app names are missing:

- Health data in InfluxDB has app IDs in the fields for app names.
- User events have `<unknown app name>` as the app name.
- Engine performance log events have an empty app name, and filter rules that use `appName` match nothing.

App names that Butler SOS has already read stay in use until it restarts.

---

## How to check before you upgrade

### 1. Look at the config file

Find these settings:

```yaml
Butler-SOS:
    appNames:
        enableAppNameExtract: true
        hostIP: 10.0.0.5
    serversToMonitor:
        rejectUnauthorized: true
```

If `enableAppNameExtract` is `false`, there is nothing to do. If `rejectUnauthorized` is `false`, you only need
to check for [relative paths](#relative-paths-to-the-certificate-files).

### 2. See which names the certificate is valid for

Run this on a computer that can reach the Qlik Sense server, with the value of `hostIP` in place of `10.0.0.5`.
It needs the `openssl` program, which most Linux and macOS computers have. On Windows, it comes with Git for
Windows. Run it there in Git Bash.

```bash
openssl s_client -connect 10.0.0.5:4242 </dev/null 2>/dev/null | openssl x509 -noout -text | grep -E -A1 "Issuer:|Not After|Alternative Name"
```

The answer looks like this:

```text
        Issuer: CN=qs1.example.com-CA
        Validity
--
            Not After : Jan  1 00:00:00 2036 GMT
        Subject: CN=qs1.example.com
--
            X509v3 Subject Alternative Name:
                DNS:qs1.example.com
```

- The names after `DNS:` are the ones that `hostIP` can have. An IP address can be used only if it is listed
  there too, after `IP Address:`.
- `Not After` is when the certificate expires.

### 3. Check the certificate against your CA file

This command makes the same check as Butler SOS. Use the host name from step 2, twice, and the files that
`cert.clientCertCA`, `cert.clientCert` and `cert.clientCertKey` name. It needs OpenSSL 1.1.1 or later, so it
doesn't work with the `openssl` that comes with macOS.

```bash
openssl s_client -connect qs1.example.com:4242 -verify_hostname qs1.example.com -CAfile root.pem -cert client.pem -key client_key.pem </dev/null 2>/dev/null | grep "Verify return code"
```

`Verify return code: 0 (ok)` means that app names will work with that host name. Other answers say what is
wrong, for example `hostname mismatch` or `certificate has expired`. If nothing is printed, leave out
`2>/dev/null` to see why.

---

## What to change

**`hostIP` is an IP address, or a name that isn't in the certificate.** Set it to a name that is, usually the
server's full host name:

```yaml
Butler-SOS:
    appNames:
        hostIP: qs1.example.com
```

Despite its name, the setting takes a host name as well as an IP address. The computer that Butler SOS runs on
must be able to look the name up. If it can't, add the name to your DNS server or to that computer's `hosts`
file. In Docker, use `extra_hosts` in the Docker Compose file. You can make this change before you upgrade, as
earlier versions accept a host name too.

**The CA file belongs to another site.** Export the certificates again from the QMC of the Qlik Sense site
that the server belongs to. Then use the `root.pem`, `client.pem` and `client_key.pem` from that export.
Health checks and user sessions use the same files, so they fail in the same way today.

**The certificate has expired.** Renew it in Qlik Sense, then export the certificates again from the QMC.

**You can't correct it right away.** Setting `serversToMonitor.rejectUnauthorized` to `false` turns the check
off, and app names work as before. That also turns it off for health checks, user sessions and audit screenshots
that are fetched with a Qlik Sense ticket, so another computer could then pass itself off as your Qlik Sense
server. Use it only until the cause is corrected.

Restart Butler SOS after the change, or let it reload its config file.

---

## New log messages

When the certificate doesn't pass the check, Butler SOS logs an error that says why, which setting it is about
and what to do. This is the message for an IP address in `hostIP`:

```text
error: APP NAMES: Could not get app names from 10.0.0.5:4242, as the server's certificate did not pass the check (ERR_TLS_CERT_ALTNAME_INVALID). It is not valid for "10.0.0.5", only for qs1.example.com. Set Butler-SOS.appNames.hostIP to a host name that the certificate is valid for, usually the server's full host name. The certificate is checked because Butler-SOS.serversToMonitor.rejectUnauthorized is true. While the problem lasts, this message is repeated once an hour.
```

The message lists up to 10 of the names that the certificate is valid for. The code in parentheses says what is
wrong:

| Code | What is wrong |
| --- | --- |
| `ERR_TLS_CERT_ALTNAME_INVALID` | The certificate isn't valid for the host name or IP address in `hostIP` |
| `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `SELF_SIGNED_CERT_IN_CHAIN`, `DEPTH_ZERO_SELF_SIGNED_CERT`, `UNABLE_TO_GET_ISSUER_CERT`, `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, `CERT_SIGNATURE_FAILURE` | The certificate wasn't issued by the CA in the file that `cert.clientCertCA` names |
| `CERT_HAS_EXPIRED` | The certificate, or the CA's own certificate, has expired |
| `CERT_NOT_YET_VALID` | The certificate, or the CA's own certificate, isn't valid yet. Check the clocks of both computers |

Butler SOS tries again at every `appNames.extractInterval`. The error is logged the first time, and then once an
hour for as long as the problem lasts. The attempts in between are logged at `verbose` level:

```text
verbose: APP NAMES: The certificate of 10.0.0.5:4242 still does not pass the check (ERR_TLS_CERT_ALTNAME_INVALID). App names were not read.
```

If error tracking is on, every failed attempt is counted, with the category `certificate_error` in InfluxDB.

---

## Relative paths to the certificate files

This concerns `cert.clientCert`, `cert.clientCertKey` and `cert.clientCertCA`. Full paths, such as
`/opt/butler-sos/certs/client.pem` or `C:\butler-sos\certs\client.pem`, work as before.

For app names, a relative path used to start from the folder of Butler SOS's own program files. It now starts
from the folder that Butler SOS is started in (its working directory), as it already does for health checks
and user sessions. If those work today, the paths are right for app names too.

If a file isn't found there, the log says
`APP NAMES: Error getting app names: Failed to load certificates from filesystem`, followed by the full paths
that Butler SOS tried. Use full paths in the config file to be independent of the folder it is started in.

---

## Other changes to app names

- **A limit on how long Butler SOS waits.** If Qlik Sense hasn't started to answer within 60 seconds, or stops
  in the middle of an answer for that long, Butler SOS gives up and tries again at the next interval. The log
  then says `APP NAMES: Error getting app names: timeout of 60000ms exceeded`. Earlier versions had no limit.
- **Only a complete list of apps is used.** If the answer is something else, such as a web page from a proxy
  server, the app names already read are kept. The log says
  `APP NAMES: Error getting app names: The answer from qs1.example.com:4242 is not a list of apps`.
- **Redirects are not followed.** They count as a failed attempt.
- **Certificates with a passphrase work.** If `cert.clientCertPassphrase` is set, it is now used for app names
  too.
- **The other error messages have a new wording.** They still begin with `APP NAMES: Error getting app names`.
  An HTTP error, for example, now reads `Request failed with status code 403`.
