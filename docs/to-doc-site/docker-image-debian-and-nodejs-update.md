# Newer Debian and Node.js in the Docker Image

The Butler SOS Docker image is built on Debian Linux and runs Butler SOS with Node.js. Version
15.7.1 moves both to newer builds: Debian from 18 December 2026, and Node.js 24.24.0, a security
release from 9 December 2026. Nothing changes in how you run or configure the container.

The visible effect is in vulnerability scans: if your organisation scans container images before
running them, 15.7.1 reports fewer findings than 15.7.0.

---

## What changed in the scan results

Scanned with Trivy on 2026-12-25, the Butler SOS 15.7.0 image has 19 findings rated HIGH and none
rated CRITICAL. A build of 15.7.1, scanned the same day, has neither:

| Where the findings were                                                        | 15.7.0 | 15.7.1 |
| ------------------------------------------------------------------------------ | -----: | -----: |
| `util-linux`, `mount` and six related packages, a set of basic system tools    |      8 |      0 |
| `libpam0g` and the other PAM packages, which handle logging in to a system     |      4 |      0 |
| `libc6` and `libc-bin`, the C library that most programs in the image build on |      2 |      0 |
| `login` and `passwd`, which handle logging in and user accounts                |      2 |      0 |
| `libzstd1` and `zlib1g`, data compression libraries                            |      2 |      0 |
| `axios`, a library Butler SOS uses for web requests                            |      1 |      0 |
| **Total**                                                                      | **19** |  **0** |

These numbers count only findings for which a fixed version exists. Other scanners, or other scan
settings, may report different totals. New vulnerabilities are published all the time, so a later
scan of the same image can show findings that nobody knew about that day.

---

## What the findings mean if you run 15.7.0

None of the 19 findings can be reached through Butler SOS:

- **The first 16 in the table** are in tools and libraries that every Debian system has. They only
  help someone who can already run programs inside the container to gain more rights there. The
  container runs nothing but Butler SOS and its health check, and no one logs in to it.
- **The two compression libraries** are used by Debian's own tools, such as its package installer,
  and none of those run in the container. Node.js has its own copies of both libraries.
- **The `axios` finding** is in a way of sending web requests that Butler SOS doesn't use.

We still recommend upgrading: 15.7.1 also has newer versions of other libraries that Butler SOS
does use.

---

## What is new in Node.js

In the Docker image, 15.7.0 runs on Node.js 24.22.3 and 15.7.1 on Node.js 24.24.0. The newer
version fixes 16 vulnerabilities, most of them in how it handles secure (TLS) and HTTP/2
connections. The [Node.js release notes](https://nodejs.org/en/blog/release/v24.24.0) list them
all.

You don't need to change any certificates or settings for this update. Node.js trusts the same
certificate authorities as before and supports the same TLS versions.
