# Fewer Vulnerability-Scan Findings in the Docker Image

The Butler SOS Docker image is built on Debian Linux. This release moves it to a newer Debian
build, which includes fixed versions of two operating-system packages: `perl-base` and `apt`.
Nothing changes in how you run or configure the container.

The visible effect is in vulnerability scans: if your organisation scans container images before
running them, this release reports fewer findings than 15.4.0.

---

## What changed in the scan results

Scanned with Trivy on 2026-11-30, the Butler SOS 15.4.0 image has 15 findings rated HIGH or
CRITICAL. In this release:

| Where the findings were                                                    | 15.4.0 | This release |
| -------------------------------------------------------------------------- | -----: | -----------: |
| `perl-base`, the core of the Perl programming language                     |      7 |            0 |
| `apt` and `libapt-pkg6.0`, Debian's package installer                      |      2 |            0 |
| `libpam0g` and the other PAM packages, which handle logging in to a system |      4 |            4 |
| `libzstd1`, a data compression library                                     |      1 |            1 |
| `zlib1g`, a data compression library                                       |      1 |            1 |
| **Total**                                                                  | **15** |        **6** |

The `zlib1g` finding was published on 2026-11-30, so a scan of 15.4.0 made before then shows 14.
These numbers count only findings for which a fixed version exists. Other scanners, or other scan
settings, may report different totals.

---

## The findings that remain

Six findings remain, all in operating-system packages that Debian installs in every system:

- **The PAM packages** (`libpam0g`, `libpam-modules`, `libpam-modules-bin` and `libpam-runtime`)
  handle logging in to a Linux system. Nothing logs in to the Butler SOS container: it starts
  Butler SOS directly.
- **`libzstd1`** and **`zlib1g`** are compression libraries used by Debian's package tools. Those
  tools never run in the container. Butler SOS doesn't use either library: the Node.js runtime
  it runs on has its own copies of both.

None of these can be reached through Butler SOS.

Debian has released fixed versions of all of them, but so far only as security updates. They are not yet
included in any Debian base image, and are expected in one after Debian's next point release.
Butler SOS moves to newer Debian base images as they are published, so a later release is
expected to include the fixes. Check the release notes of later versions, or scan the image of a
newer release yourself, to confirm.
