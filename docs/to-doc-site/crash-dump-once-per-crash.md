# One Crash Dump per Crash

When Butler SOS hits an error it cannot recover from, it logs the error, writes a crash dump and
exits with code 1. It now writes one crash dump for such a crash, however often the error repeats
before Butler SOS has exited.

Nothing needs to be configured. The `Butler-SOS.crashFile` settings work as before.

---

## What was wrong before

Writing a crash dump takes a moment. If the same error happened again in that moment, it started a
crash dump of its own, and so did every repeat after it, faster than any of them could finish. An
error that repeats on its own, such as every write to a console that has gone away failing, could
do this thousands of times a second.

What that looked like:

- the crash dump folder (`./crash_dumps` by default) filled with thousands of crash dump files,
  most of them empty;
- Butler SOS could go on starting crash dumps rather than exit;
- the server could run out of open files, which can make other programs on it fail too.

---

## What happens now

The first error is logged and written to a crash dump, as before:

```text
FATAL: Uncaught exception – writing crash dump… <the error>
```

Errors that come while that crash dump is written are ignored, because Butler SOS is about to exit.
It then exits with code 1, and a restart policy such as Docker's `restart: on-failure` or systemd's
`Restart=on-failure` restarts it as usual.

---

## If you have seen this

Empty crash dump files in the crash dump folder are left over from such an event and can be
deleted. The crash dump files that have content describe the error. If you see the same error
again, it is worth reporting.
