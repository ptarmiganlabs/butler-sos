# Audit Events: Each Log Message Stays on One Line

Butler SOS writes details from the audit events it receives to its log: the event type and ID, the
object, the type and title of a visualization, and at log level `debug` the whole event. Until now, a
line break in such a text went into the log as it was. One message then became several lines, and the
rest of the text could look like a log message of its own.

From Butler SOS 15.9.0, line breaks and other control characters in these messages are written as
codes, such as `\u000a` for a line break:

```text
warn: AUDIT API: Dropped audit event - constraint violations: type is not a recognised event type ("made\u000aup") ...
```

This applies to all messages that start with `AUDIT API:`. The one exception is an error with its
technical details, which Butler SOS writes over several lines when it runs from source code.

Nothing needs to be changed. The events are stored as they were sent; only the log is different.

If you search the log or collect it with another tool, a text with a line break in it is now found
with its code.
