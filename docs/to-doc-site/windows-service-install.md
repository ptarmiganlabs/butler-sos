# Running Butler SOS as a Windows Service

On Windows, Butler SOS usually runs as a service, so that it starts with the server and is
restarted if it stops. Butler SOS can now set that service up, and remove it again, by itself:

```powershell
.\butler-sos.exe --install-service -c C:\ButlerSOS\config\production.yaml --on-invalid-config wait
.\butler-sos.exe --uninstall-service
```

Until now an administrator did this by hand, with a third-party service wrapper and its own
configuration. You no longer need to.

Both options are for Windows only. On Linux, run Butler SOS as a systemd service; on macOS, as a
launchd service.

---

## Before you start

- **Use the Windows release of Butler SOS.** It carries the service wrapper (see _What the
  service is_ below).
- **Open an elevated prompt.** Right-click PowerShell or the Command Prompt and choose _Run as
  administrator_. Installing or removing a service needs one, and Butler SOS says so if the
  prompt is not elevated.
- **Have a working config file.** Butler SOS checks it before it installs anything (see below).
- **Put the certificate paths in the config file as full paths**, such as
  `C:\ButlerSOS\config\certificate\client.pem`. A service does not run in the folder you
  installed it from, so a path relative to "here" would point somewhere else.
- A relative `Butler-SOS.logDirectory`, such as `log`, is a folder beside `butler-sos.exe`, as it
  always is. An absolute one is used as it is.

The wrapper needs .NET Framework 4.6.1 or later, which every supported Windows Server has.

---

## Installing the service

From an elevated prompt, in the folder where `butler-sos.exe` is:

```powershell
.\butler-sos.exe --install-service -c C:\ButlerSOS\config\production.yaml --on-invalid-config wait
```

Give `--install-service` the same options you want the service to run Butler SOS with. They are
kept, except `--install-service` itself. A relative config file path is fine: it is turned into a
full path for the service.

### What it checks first

Butler SOS stops, and installs nothing, when:

- it is not on Windows;
- the prompt is not elevated;
- a service named `butler-sos` exists already. Remove it first, with `--uninstall-service` if
  Butler SOS installed it, or the way it was set up if not;
- the config file does not pass the same checks Butler SOS runs when it starts (the same as
  `--check-config`). The problems are listed, as at a normal start. This way a service that could
  not start is never installed;
- the command line has a secret on it (see _Options that are not accepted_ below).

### What it writes

In a folder called `service`, beside the config file:

```text
C:\ButlerSOS\config\
├── production.yaml
└── service\
    ├── butler-sos-service.exe    the service wrapper
    ├── butler-sos-service.xml    its settings: what to run, and how
    └── logs\                     the service's output
```

Then it registers the service and starts it, and says what it did:

```text
Installed the Windows service butler-sos, and started it.
  It runs:         C:\ButlerSOS\butler-sos.exe --configfile C:\ButlerSOS\config\production.yaml --on-invalid-config wait
  In the folder:   C:\ButlerSOS\config
  Its output goes: C:\ButlerSOS\config\service\logs
  It starts by itself when Windows starts, and is restarted when it fails.
  It runs as LocalSystem. To use another account, change it in services.msc. That account needs to read the config file, the certificates and the log folder.

To remove it, from an elevated prompt: C:\ButlerSOS\butler-sos.exe --uninstall-service
```

If Windows refuses to register the service, Butler SOS removes the two files again, and the
`service` folder if it made it and it is empty, and exits with code 1. If the service is registered but does not start, Butler SOS says so and exits with
code 1. The service's output, in the `logs` folder, says why.

### Use `--on-invalid-config wait` for a service

If the config file later develops a problem, by default Butler SOS exits at its next start, and
Windows restarts it: after 30 seconds, then 60 seconds, then every 5 minutes. With
`--on-invalid-config wait` Butler SOS stays up instead, starts none of its services, and reports
the problem in its log until you fix the file and restart the service. Butler SOS suggests this
when you install without it.

### Options that are not accepted

The service's command line is written to `butler-sos-service.xml` in plain text, where anyone who
can read the folder can read it. So `--install-service` refuses:

- `--new-relic-account-name`, `--new-relic-api-key` and `--new-relic-account-id`. Put the New
  Relic accounts in the config file instead, under `Butler-SOS.thirdPartyToolsCredentials.newRelic`;
- any other option whose name says it holds a secret, such as a key, token or password.

```text
The service's command line is written to its XML file in plain text, so --install-service does not take these options:
  --new-relic-api-key: put the New Relic accounts in the config file instead, under Butler-SOS.thirdPartyToolsCredentials.newRelic.
No service was installed.
```

A path with a `%` in it is refused too: the service wrapper would read it as an environment
variable.

---

## What the service is

A Windows service must answer the Windows service control manager, which a Node.js program such
as Butler SOS cannot do. So the service runs a small, widely used wrapper,
[WinSW](https://github.com/winsw/winsw) v2.12.0 (MIT licence), which starts Butler SOS, watches it
and stops it. `butler-sos-service.exe` is WinSW under a name that finds its settings file beside
it. Its licence notice is in `THIRD-PARTY-NOTICES.md` in the release.

The service:

| Setting            | Value                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| Name               | `butler-sos`                                                                                     |
| Runs               | `butler-sos.exe` by its full path, with the options it was installed with                        |
| Working folder     | The config file's folder                                                                         |
| Start type         | Automatic (delayed start)                                                                        |
| Account            | LocalSystem                                                                                      |
| When it fails      | Restart after 30 s, then 60 s, then every 5 min; the count resets after 1 hour without a failure |
| When it is stopped | Butler SOS gets Ctrl+C and 15 s to stop, then it is ended                                        |
| Its output         | `service\logs`, in files rolled at 10 MB, 8 of each kept                                         |

### Where the logs are

- `service\logs\butler-sos-service.out.log`: everything Butler SOS prints, as you would see it
  in a console.
- `service\logs\butler-sos-service.err.log`: what it prints as errors, such as a config file
  report.
- `service\logs\butler-sos-service.wrapper.log`: what the wrapper itself did: start, stop,
  restart.
- Butler SOS's own log files, when `Butler-SOS.fileLogging` is `true`, are where
  `Butler-SOS.logDirectory` says, as before.

The service also writes start and stop events to the Windows Application event log, under the
source `butler-sos`.

### Stopping

When the service is stopped, the wrapper sends Butler SOS Ctrl+C. Butler SOS logs that it is
stopping and that it stopped, and exits, which takes well under a second:

```text
2026-11-29T08:39:17.626Z info: MAIN: Received SIGINT. Butler SOS is stopping.
2026-11-29T08:39:17.627Z info: MAIN: Butler SOS stopped cleanly.
```

If it has not exited after 15 seconds, the wrapper ends it.

---

## Running it as another account

The service runs as LocalSystem. To run it as another account, change it in `services.msc`:
open the `butler-sos` service, go to the _Log On_ tab, and choose _This account_. Then restart
the service. That account needs to be able to:

- read the config file and the certificate files;
- write to `service\logs` and to Butler SOS's own log folder;
- run `butler-sos.exe` and `service\butler-sos-service.exe`.

---

## Removing the service

From an elevated prompt:

```powershell
.\butler-sos.exe --uninstall-service
```

It finds the installed service from its entry in the Windows registry, so you can run it from
any folder, and it needs no config file. It stops the service, waits for it to stop, removes it,
and deletes `butler-sos-service.exe` and `butler-sos-service.xml`. **The `logs` folder is kept.**

```text
Removed the Windows service butler-sos.
Its logs are kept, in C:\ButlerSOS\config\service\logs.
If services.msc is open, Windows may list the service until it is closed.
```

- If `butler-sos-service.exe` or `butler-sos-service.xml` was deleted, Butler SOS writes it again
  first, as the wrapper needs both to remove the service, and says so.
- If the service does not stop, it is **not** removed: Windows would only mark a running service
  for deletion, and Butler SOS would keep running. Butler SOS says so and exits with code 1.
- If no service is installed, it says so and exits with code 0. Given the config file with `-c`,
  it also removes any wrapper files a failed install left in that config file's `service` folder.
- A `butler-sos` service that Butler SOS did not install, for example one set up by hand with
  another wrapper, is left alone. Remove it the way it was set up, for example with
  `sc.exe delete butler-sos`.

---

## Upgrading Butler SOS

The service runs `butler-sos.exe` from where it is, so an upgrade is a file swap:

1. Stop the service: `Stop-Service butler-sos`, or from `services.msc`.
2. Replace `butler-sos.exe` with the new version, in the same folder.
3. Start the service: `Start-Service butler-sos`.

There is no need to remove and install the service again, unless you want to change the options
it runs Butler SOS with. To change those, run `--uninstall-service`, then `--install-service`
with the new options.

---

## Code signing and endpoint protection

`butler-sos.exe` is signed by Ptarmigan Labs. The service wrapper, `butler-sos-service.exe`, is
WinSW exactly as its project releases it, and WinSW's releases are **not** code signed. Windows
reports it as _NotSigned_.

Most Windows servers run it without a question. If your endpoint protection or application
control (AppLocker, Windows Defender Application Control and the like) only allows signed
programs, or programs from known publishers, a publisher rule for Ptarmigan Labs allows
`butler-sos.exe` but not the wrapper. Allow the wrapper with a file hash rule, or by its path.

Create the hash rule from the installed wrapper. AppLocker and Windows Defender Application
Control compute their own hash of a program, which is not the SHA-256 shown below, so that value
does not work in a hash rule. For AppLocker, run this in PowerShell as an administrator, with the
path to your `service` folder:

```powershell
Get-AppLockerFileInformation -Path 'C:\ButlerSOS\config\service\butler-sos-service.exe' |
    New-AppLockerPolicy -RuleType Hash -User Everyone -Xml |
    Out-File butler-sos-service-applocker.xml
```

Then merge `butler-sos-service-applocker.xml` into your AppLocker policy the way you manage it:
for example with `Set-AppLockerPolicy -XmlPolicy .\butler-sos-service-applocker.xml -Merge` on a
server that is not managed by Group Policy. For Windows Defender Application Control, add a rule
at the `Hash` level for the same file.

The wrapper is the same file in every Butler SOS release that carries WinSW v2.12.0, so the rule
keeps working when you upgrade Butler SOS. A release that moves to another WinSW version says so
in its release notes, and the rule then needs to be created again from the new file.

To check that a wrapper on disk is the genuine one, compare its SHA-256 with this value:

```powershell
Get-FileHash 'C:\ButlerSOS\config\service\butler-sos-service.exe' -Algorithm SHA256
```

```text
B5066B7BBDFBA1293E5D15CDA3CAAEA88FBEAB35BD5B38C41C913D492AADFC4F
```

Butler SOS checks the same value itself before it writes the wrapper to disk, and refuses a
wrapper that does not match.

---

## Troubleshooting

| What you see                                                                                                                        | What it means                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--install-service needs an elevated prompt`                                                                                        | Open PowerShell or the Command Prompt with _Run as administrator_.                                                                                                                                                                                            |
| `A service named butler-sos exists already, and runs ...`                                                                           | Remove the existing service first.                                                                                                                                                                                                                            |
| `The config file did not pass the check, so no service was installed.`                                                              | Fix the problems listed above that line, then install again.                                                                                                                                                                                                  |
| `--install-service is for Windows only.`                                                                                            | On Linux use systemd, on macOS launchd.                                                                                                                                                                                                                       |
| `This build of Butler SOS does not include the service wrapper, WinSW.`                                                             | Use a Windows release of Butler SOS.                                                                                                                                                                                                                          |
| `The butler-sos service was not installed by Butler SOS`                                                                            | Remove that service the way it was set up.                                                                                                                                                                                                                    |
| `The service did not stop, so it was not removed.`                                                                                  | Stop it from `services.msc`. If it will not stop, end `butler-sos-service.exe` in Task Manager and run `--uninstall-service` again straight away: Windows starts the service again after 30 seconds.                                                          |
| `Could not check whether a butler-sos service exists` (or `is installed`)                                                           | Butler SOS reads the service's registry entry with PowerShell. The reason follows the message; often PowerShell is blocked by policy.                                                                                                                         |
| `These files could not be removed. Delete them by hand:`                                                                            | The service is removed, but a file was still in use. Delete the files listed once nothing uses them.                                                                                                                                                          |
| `The config check was interrupted, so no service was installed.`                                                                    | The check was stopped with Ctrl+C. Run `--install-service` again.                                                                                                                                                                                             |
| The service will not stop, and `sc.exe stop butler-sos` says _The service cannot accept control messages at this time_ (error 1061) | Seen once in testing, when the service was stopped within a second of being installed, and not again in a dozen tries. In Task Manager, end `butler-sos-service.exe`; Windows starts the service again after 30 seconds, and it can then be stopped as usual. |
