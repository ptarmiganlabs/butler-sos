# The Session Monitor Is No Longer Maintained

The Qlik Sense session monitor (`qseow-session-monitor`) is no longer maintained. Version 0.4.0 is the last
release, and there will be no more fixes. It will be removed from future Butler SOS releases.

The session monitor is a small program of its own, with a live web page that shows how many of the five
parallel sessions each Qlik Sense user has in use. It is kept in the same GitHub repository as Butler SOS,
but it isn't part of the Butler SOS program.

---

## Is Butler SOS affected?

No. Butler SOS itself works as before. That includes its own monitoring of user sessions, which you turn on
with `Butler-SOS.userSessions.enableSessionExtract`. No setting is changed.

If you have never downloaded `qseow-session-monitor`, there is nothing to do.

---

## If you use the session monitor

- **It keeps working.** The program doesn't stop, but problems in it won't be fixed, and it isn't tested with
  new versions of Qlik Sense.
- **Plan to stop using it.** Don't build anything new on its page, or on the webhook and MQTT messages it can
  send.
- **Be careful with who can see it.** Version 0.4.0 shows the IDs of the users' Qlik Sense sessions as they
  are. While a session lasts, anyone who has its ID and can reach the Qlik Sense proxy can use it to act as
  that user. Only let people you trust see the page, the console output and the messages.
