<p align="center"><img src="img/butler-sos-small.png" alt="Butler SOS logo"></p>

<h1 align="center">Butler SOS</h1>

<p align="center"><strong>Real-time operational metrics for client-managed Qlik Sense</strong></p>

<p align="center">
<a href="https://github.com/ptarmiganlabs/butler-sos"><img src="https://img.shields.io/badge/Source---" alt="Source"></a>
<a href="https://github.com/ptarmiganlabs/butler-sos/actions/workflows/ci.yaml"><img src="https://github.com/ptarmiganlabs/butler-sos/actions/workflows/ci.yaml/badge.svg?branch=master" alt="Build pipeline"></a>
<a href="https://github.com/ptarmiganlabs/butler-sos/actions/workflows/docker-image-build.yaml"><img src="https://github.com/ptarmiganlabs/butler-sos/actions/workflows/docker-image-build.yaml/badge.svg?branch=master" alt="Docker build"></a>
<a href="https://www.repostatus.org/#active"><img src="https://www.repostatus.org/badges/latest/active.svg" alt="Project Status: Active – The project has reached a stable, usable state and is being actively developed." /></a>
<a href="https://github.com/ptarmiganlabs/butler-sos/releases"><img src="https://img.shields.io/github/downloads/ptarmiganlabs/butler-sos/total.svg?label=downloads%20since%20April%202022" /></a>
<a href="https://github.com/sponsors/ptarmiganlabs"><img src="https://img.shields.io/badge/Sponsor-%E2%9D%A4-db61a2?logo=githubsponsors" alt="Sponsor Ptarmigan Labs on GitHub"></a>
</p>

<p align="center">
<a href="https://butler-sos.ptarmiganlabs.com">Documentation</a> ·
<a href="https://github.com/ptarmiganlabs/butler-sos/discussions">Questions</a> ·
<a href="https://github.com/ptarmiganlabs/butler-sos/issues">Report a bug</a> ·
<a href="https://github.com/sponsors/ptarmiganlabs">❤️ Sponsor</a>
</p>

Butler SOS is an open source DevOps monitoring tool for Qlik Sense Enterprise on Windows. It
collects real-time operational metrics from Sense and sends them to InfluxDB, Prometheus, New Relic
or MQTT, ready for dashboards and alerts. Adapt it to your needs, and please consider sharing
enhancements with the wider community.

## Installing

Download Butler SOS for Windows, Linux or macOS from the
[releases page](https://github.com/ptarmiganlabs/butler-sos/releases), or run it in Docker. The
[documentation](https://butler-sos.ptarmiganlabs.com) explains how to set it up.

On Windows, Butler SOS can install itself as a Windows service. From an elevated prompt
(_Run as administrator_):

```powershell
.\butler-sos.exe --install-service -c C:\ButlerSOS\config\production.yaml --on-invalid-config wait
```

It checks the config file first, then sets the service up to start with Windows and to restart
when it fails. `.\butler-sos.exe --uninstall-service` removes it again, and keeps its logs. The
documentation page _Running Butler SOS as a Windows Service_ covers what the service runs, where
its logs go, running it as another account, and upgrading. On Linux, run Butler SOS as a systemd
service; on macOS, as a launchd service.

## ❤️ Support the project

Butler SOS is free and open source, under the MIT licence. If you use it, please consider sponsoring its development: sponsorships pay for maintenance, bug fixes and new features, and keep the project going.

**[❤️ Sponsor Ptarmigan Labs on GitHub](https://github.com/sponsors/ptarmiganlabs)**

Other ways to help:

- ⭐ **Star the repository**: it helps others find the project.
- 💬 **Share your feedback** in [Discussions](https://github.com/ptarmiganlabs/butler-sos/discussions): tell us how you use it.
- 🐛 **Report issues** in [Issues](https://github.com/ptarmiganlabs/butler-sos/issues).
- 🍴 **Contribute**: pull requests are welcome.

_Maintained by [Göran Sander](https://github.com/mountaindude) and supported by [Ptarmigan Labs](https://ptarmiganlabs.com)._

---

**Documentation is available at [https://butler-sos.ptarmiganlabs.com](https://butler-sos.ptarmiganlabs.com).**
\
Commercial getting-started services for Butler SOS are available, more info [here](https://ptarmiganlabs.com/services/).
