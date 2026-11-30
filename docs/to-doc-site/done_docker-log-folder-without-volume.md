# Docker: Butler SOS starts without a volume for its log folder

This applies when you run Butler SOS from its **Docker image**.

## What was wrong

The config template writes log files to `log`, which in the container is `/nodeapp/log`. The image had no such folder, and the user Butler SOS runs as in the container could not create it. A container started without a volume at `/nodeapp/log` stopped at once, with exit code 1:

```
FATAL: Uncaught exception – writing crash dump… Cannot write log files to "/nodeapp/log", set by Butler-SOS.logDirectory: EACCES: permission denied, mkdir '/nodeapp/log/'. Absolute paths are used as given; for a folder inside the Butler SOS folder, use a relative path such as "log".
```

The advice at the end of that message pointed the wrong way: the setting already was the relative `log`. No crash dump was written either, because the crash dump folder, `/nodeapp/crash_dumps`, couldn't be created for the same reason.

The Docker Compose examples mount a volume at `/nodeapp/log`, so they were not affected.

## What changed

- **The image has both folders,** `/nodeapp/log` and `/nodeapp/crash_dumps`, writable by the user Butler SOS runs as. A container now starts with the default config whether or not a volume is mounted there. Without a volume, log files and crash dumps stay inside the container, and are gone when the container is removed. With a volume, they go to the volume, as before.
- **The error message gives only advice that fits.** The hint about absolute paths appears only when `Butler-SOS.logDirectory` is an absolute path. When the cause is a missing permission (`EACCES` or `EPERM`), the message says which user needs write access:

  ```
  Cannot write log files to "/nodeapp/log", set by Butler-SOS.logDirectory: EACCES: permission denied, mkdir '/nodeapp/log/'. The user Butler SOS runs as needs permission to create and write that folder. In the Docker image that user is "node", uid 1000, so a folder mounted there from a Linux host must be writable by uid 1000.
  ```

## What to do

- **To keep the log files,** mount a volume at `/nodeapp/log`, as the Docker Compose examples do, and at `/nodeapp/crash_dumps` if you want to keep crash dumps too.
- **On a Linux host, with a folder from the host mounted there** (a bind mount, such as `./log:/nodeapp/log`): the folder must be writable by uid 1000, the user Butler SOS runs as in the container. Docker creates a missing bind-mount folder as `root`, so create it first and give it to uid 1000:

  ```bash
  mkdir -p ./log
  sudo chown 1000:1000 ./log
  ```

  A named volume, such as `butler-sos-log:/nodeapp/log`, needs nothing: Docker gives it the owner of the folder in the image.
