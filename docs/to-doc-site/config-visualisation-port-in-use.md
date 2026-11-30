# Config visualisation: the error names the address it could not use

This applies when the config visualisation web server is turned on, with
`Butler-SOS.configVisualisation.enable: true`.

## What was wrong

When the config visualisation server could not start, for example because another program
already used its port, Butler SOS logged an error that said `null` where the address should be,
and then stopped:

```text
error: CONFIG VIS: Could not set up config visualisation server on null. listen EADDRINUSE: address already in use 127.0.0.1:3100
```

The address was only in the system's own message at the end of the line, so the error was easy to
misread as a missing or empty setting.

## What changed

The error now starts with the host and port from the config file, the ones Butler SOS tried to
use. An IPv6 address is shown in brackets, as in `[::1]:3100`:

```text
error: CONFIG VIS: Could not set up config visualisation server on localhost:3100. listen EADDRINUSE: address already in use 127.0.0.1:3100
```

Butler SOS still stops with exit code 1, as before. Nothing else about the config visualisation
server changes.

## What to do

`EADDRINUSE: address already in use` means another program on the server already listens on that
port. Either:

- give Butler SOS another port, with `Butler-SOS.configVisualisation.port` in the config file; or
- stop the other program, if it should not be running.

Two Butler SOS instances on one server, for example two Windows services, need a port each for the
config visualisation server, as for every other server Butler SOS starts. The Windows service page
lists the port settings to check.

On Windows, this PowerShell command shows which program uses a port, here 3100. It prints nothing
when no program listens on the port:

```powershell
Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Get-Process -Id $_.OwningProcess }
```

A port that Windows' own web server (HTTP.sys) holds for another program, as for the Qlik Sense
services, shows as `System`, process ID 4. `netsh http show servicestate` lists which program
registered it.

On Linux:

```bash
sudo ss -ltnp 'sport = :3100'
```
