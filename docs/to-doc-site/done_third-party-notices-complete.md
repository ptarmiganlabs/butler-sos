# Third-party notices now list every bundled package

Each Butler SOS release zip, for Windows, Linux and macOS, has a file named `THIRD-PARTY-NOTICES.md` beside the executable. The Docker image has the same file in `/nodeapp`.

## What was wrong

Up to and including version 15.3.0, that file listed a single package. The Butler SOS executable, however, contains about 280 open-source packages that Butler SOS is built from. Most of their licences (MIT, ISC, BSD and Apache 2.0) ask that their copyright notice and licence text travel with every copy. The release zips did not carry them.

## What changed

`THIRD-PARTY-NOTICES.md` now lists every third-party package Butler SOS ships. Each entry gives:

- the package's name and version;
- its licence, for example `MIT` or `Apache-2.0`;
- where its source code is;
- the full licence text, exactly as the package itself ships it.

A few packages ship no licence file of their own. For those, the entry says which licence the package declares, and who its author is.

The file is rebuilt from the exact package versions in each release, and the release is checked against it, so it can't fall behind a dependency update.

## What to do

Nothing, in most cases. If your organisation reviews the licences of the software it runs, `THIRD-PARTY-NOTICES.md` in the release zip, or in the Docker image, is now the complete list to review.
