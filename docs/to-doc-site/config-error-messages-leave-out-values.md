# Config Error Messages Leave Out More Values

When the config file has a mistake, Butler SOS prints a report that lists each problem with its line,
the setting and what is wrong. That happens at startup, with `--check-config` and when the config is
reloaded. The report normally shows the wrong value. It leaves out the value of a setting that holds a
password, token, key or other credential, because the report also goes to the log.

From version 15.9.2, the messages leave out values in more cases. They also say more often what to
write instead.

No setting is added or changed. A config file that works today works as before.

---

## What is left out

| Mistake in the config file                                                                                                          | Example                                            | Left out from version |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------- |
| A value where a section belongs, when the section has a credential in it                                                            | `v3Config: apiv3_abc123`                           | 15.7.0                |
| A password or token that starts with `!` or `*`, without quotes                                                                     | `password: !abc123`                                | 15.9.2                |
| An address that is not valid, or an address where only a host name belongs                                                          | `host: http://admin:abc123@influxdb.mycompany.net` | 15.9.2                |
| No space after the colon, in braces or quotes                                                                                       | `{password:abc123}`                                | 15.9.2                |
| Any other mistake that makes the file invalid YAML, when Butler SOS runs from source or in Docker with `--skip-config-verification` | `password: @abc123`                                | 15.9.2                |

---

## What the messages say now

### A value that starts with a special character

Some characters have a meaning of their own in YAML when a value starts with them: `!`, `*`, `&`, `%`,
`@`, `` ` ``, `|`, `>`, `{`, `[`, `}`, `]` and `,`. This is common in passwords made by a password
generator. The message gives the character, but not the rest of the value:

```text
  line 584, col 27  The file is not valid YAML: unidentified alias. The value starts with "*", which has a meaning of its own in YAML. If it is meant as text, such as a password, put it in single quotes.
                    582 |                 enable: ...
                    583 |                 username: ...
                    584 |                 password: ...
                        |                           ^
                    585 |             dbName: ...
                    (Values are left out, because the file may hold passwords.)
```

**Fix:** put the value in single quotes. If the value has a single quote in it, write that one twice.

```yaml
password: '*abc123'
token: "!it's-a-token"
```

### An address

A web address can have a user name and password in it, or a token. When the address is not a valid one,
the message no longer shows any of it:

```text
  line 63, col 9  Butler-SOS.heartbeat.remoteURL
                  is a value that may have a password in it (not shown), but must be a full URL, for example https://example.com/path.
```

Where only a host name or an IP address belongs, the message also says what to leave out:

```text
  line 563, col 9  Butler-SOS.influxdbConfig.host
                   is a value that may have a password in it (not shown), but must be a host name, for example qlik.example.com. Leave out http://, the port and the path.
```

**Fix:** for the example above, write `host: influxdb.mycompany.net`. The port has a setting of its own.

The messages about `Butler-SOS.appNames.hostIP` leave out such an address too, also when it is set in a
`local.yaml` or in the `NODE_CONFIG` environment variable.

A plain name that is not valid, such as `host: my server`, is still shown.

### No space after the colon

YAML needs a space after the colon. Without it, in braces or quotes, YAML reads the name and the value as
one long name. The message shows only the part before the colon:

```text
  line 583, col 17  Butler-SOS.influxdbConfig.v1Config.auth.password
                    is not written as a setting. Write its name, a colon, a space and then its value. "password" is required.
```

**Fix:** add the space: `{ username: butler, password: abc123 }`.

The names of your own server tags, under `Butler-SOS.serversToMonitor.servers[].serverTags`, are always
shown in full.

### A value where a section belongs

Some settings are sections: they hold other settings rather than a value. This is a mistake, because the
token is written where the section belongs:

```yaml
v3Config: apiv3_abc123
```

The message is:

```text
  line 560, col 15  Butler-SOS.influxdbConfig.v3Config
                    is a secret value (not shown), but must be a section of settings.
```

**Fix:** put each setting on a line of its own under the section, as in the config template.

---

## With `--skip-config-verification`

With this option, Butler SOS starts without checking the config file. When it runs from source or in
Docker, two things are different from version 15.9.2:

- **A file that is not valid YAML** gets the same report as without the option, with the line, the column
  and what is wrong. Before, the message had the whole line of the file in it.
- **A value that is read as something else** gets a warning. A password such as `!abc123` does not stop
  Butler SOS with this option, but the password it uses is empty or incomplete, so logging in with it
  fails. The warning says where the value is:

```text
MAIN: Config file /opt/butler-sos/config/production.yaml, line 584, column 27: The value is not read as it is written. It starts with "!", which has a meaning of its own in YAML. If it is meant as text, such as a password, put it in single quotes.
```

The same messages, now with the name of the file, are given for a `default.yaml` or `local.yaml` in the
same folder as the config file, also without the option.

---

## The Docker health check

The health check of the Docker image reads the config file too, to find which port to ask. When the file is
not valid YAML, it asks the default port, 12398, and says why in the container's health log. Before version
15.9.2, that text had the lines around the mistake in it, with their values. Now it has only the name of
the file and where the mistake is:

```text
Docker health: unhealthy, port 12398 (config file /nodeapp/config/production.yaml is not valid YAML, line 584, column 27):
```

**Fix:** the report from Butler SOS itself, in the container's log, says what is wrong.

---

## Run from source, started from any folder

Butler SOS run from source with `node src/butler-sos.js` could load its config file only when it was
started from the folder it is installed in. From another folder, such as with a systemd service without
`WorkingDirectory`, it printed `No YAML parser loaded` and stopped. From version 15.9.2 it starts from
any folder.

The downloaded programs for Windows, macOS and Linux and the Docker image did not have this problem.

---

## What to do if a credential was printed

If Butler SOS has reported one of these mistakes in your installation, the credential can be in the
console output of that run. For a mistake found when the config was reloaded, it can also be in the log
files. In Docker, it can also be in the container's health log, which `docker inspect` shows. That log
keeps the latest five checks, and is gone when the container is removed.

1. **Search the console output and the logs**, and any place they were copied to (a Windows service
   wrapper's log, Docker's log, a log collector), for `has 1 problem:`, `problems:` and
   `YAMLWarning`. Search Docker's health log, and any monitoring that collects it, for
   `could not be read:`.
2. **Replace a credential you find there.** Create a new password or token where it comes from, put it in
   the Butler SOS config file, and revoke the old one.
3. **Remove the old log lines**, including copies attached to support tickets or forum posts.

If Butler SOS never reported a problem with the config file, there is nothing to do.
