# Changelog

## [15.9.3](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.9.2...butler-sos-v15.9.3) (2027-01-01)


### Bug Fixes

* calculate the uptime of Sense servers correctly in all time zones ([3577f5e](https://github.com/ptarmiganlabs/butler-sos/commit/3577f5e5cc63704e304aef570cf4ba405cb106a9))
* keep MQTT tags out of the log events stored in InfluxDB ([148ab17](https://github.com/ptarmiganlabs/butler-sos/commit/148ab17b6df30058756fb8064a54365b3864df00))
* leave excluded users out of the session totals ([d11c0bd](https://github.com/ptarmiganlabs/butler-sos/commit/d11c0bd44337f150dad66f26793d55a436fc2255))
* make categorisation rules drop the log events they should ([00efb4a](https://github.com/ptarmiganlabs/butler-sos/commit/00efb4a8b2752a2f3fa8d67c92843c5b3f27e348))
* save the YAML unchanged from the config visualisation page ([c746288](https://github.com/ptarmiganlabs/butler-sos/commit/c746288505eab976eacb923c8098026a9950aada))
* send New Relic metrics to the accounts in their own list ([12d9034](https://github.com/ptarmiganlabs/butler-sos/commit/12d9034062cac8d20908692bd8e154163d1bc0b8))
* warn when a static tag has the name of an audit field ([2734788](https://github.com/ptarmiganlabs/butler-sos/commit/2734788c6ed4c95eb6640d36fe49f20eb038af14))


### Miscellaneous

* **deps:** bump ws from 8.23.1 to 8.23.4 in /tools/session-monitor ([fc060ee](https://github.com/ptarmiganlabs/butler-sos/commit/fc060eea6f4a54d4fbfe18a7ed430ad9875e0715))


### Refactoring

* move the matching of log event filters to its own function ([b96bae2](https://github.com/ptarmiganlabs/butler-sos/commit/b96bae2de9117fedc2f068435c67ab6f5bcc8f3b))


### Documentation

* say that a downloaded configuration should be checked before sharing ([24ddb37](https://github.com/ptarmiganlabs/butler-sos/commit/24ddb3700845e95e48795c6a42363984bf39d3f2))

## [15.9.2](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.9.1...butler-sos-v15.9.2) (2026-12-31)


### Bug Fixes

* give only file, line and column in the Docker health check ([85da61a](https://github.com/ptarmiganlabs/butler-sos/commit/85da61a02f01b3bcb4450a056b540350eb798e73))
* leave out an app names host that may have a password in it ([08a7753](https://github.com/ptarmiganlabs/butler-sos/commit/08a7753c7752dd724b6498f7b3a3a24ad7e3cab3))
* leave out more values in config error messages ([52c503b](https://github.com/ptarmiganlabs/butler-sos/commit/52c503b33dac99c170e64520fc985e3b36186188))
* mask a crash dump's stack before its file paths are shortened ([2135ac5](https://github.com/ptarmiganlabs/butler-sos/commit/2135ac5f7daae9acea2b8cd56ac02ab8bc8f4fac))
* mask more kinds of credentials in crash dumps and fatal errors ([fa0f81d](https://github.com/ptarmiganlabs/butler-sos/commit/fa0f81d4bfc26c81a3d863f4dfc16b4af13882c2))
* mask private keys, lists and objects with credentials in crash dumps ([8e1e916](https://github.com/ptarmiganlabs/butler-sos/commit/8e1e9166b292b5a500e32f21cdc0c8f5df38521f))
* store log events with semicolons under the right names ([b93ed25](https://github.com/ptarmiganlabs/butler-sos/commit/b93ed257103c8c808a1e860caab121a3ae4ffd93))
* store user events with semicolons under the right names ([78d0d0b](https://github.com/ptarmiganlabs/butler-sos/commit/78d0d0b2f4d6ae4349010db7364ae69c82edd7a7))


### Miscellaneous

* **deps-dev:** update js-yaml in the development tools ([42c8837](https://github.com/ptarmiganlabs/butler-sos/commit/42c88373ce7bef255d12312c6b514505b2498ec1))
* **deps:** bump @grpc/grpc-js from 1.14.5 to 1.14.7 ([07aa970](https://github.com/ptarmiganlabs/butler-sos/commit/07aa9704b20e8173eb1079dd8f4081411e1f1ca2))
* **deps:** update ws to 8.23.4 ([aef535f](https://github.com/ptarmiganlabs/butler-sos/commit/aef535f7c5cc437998d2455c746871756dfc2408))
* put the first line of a made-up private key together from parts ([6dcd446](https://github.com/ptarmiganlabs/butler-sos/commit/6dcd446023d6f5c074e3485f8730bac6e3789b60))
* regenerate third-party notices for @grpc/grpc-js 1.14.7 ([6b406a5](https://github.com/ptarmiganlabs/butler-sos/commit/6b406a5b815e139f6cc5a933651d529c929118a2))


### Refactoring

* find the first brace of a value with a counter of its own ([795f22e](https://github.com/ptarmiganlabs/butler-sos/commit/795f22e06fe38295394700534959ed98ef4bcf45))


### Documentation

* say what older user events in New Relic can hold ([dc5921f](https://github.com/ptarmiganlabs/butler-sos/commit/dc5921f92995837ea33079bf0ef198b8301449b8))

## [15.9.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.9.0...butler-sos-v15.9.1) (2026-12-29)


### Bug Fixes

* count rejected performance events only when they can be stored ([bec4ca9](https://github.com/ptarmiganlabs/butler-sos/commit/bec4ca9b5f31167d58799055d5be493f65f05d1a)), closes [#1533](https://github.com/ptarmiganlabs/butler-sos/issues/1533)
* keep event counts until InfluxDB has stored them ([72611c3](https://github.com/ptarmiganlabs/butler-sos/commit/72611c3aa5d4522053221e9a3a52f9b084638695))
* keep queue metrics until InfluxDB has stored them ([24e724f](https://github.com/ptarmiganlabs/butler-sos/commit/24e724fb37ffe4fee26db4ad4139dfc6b9760aca)), closes [#1530](https://github.com/ptarmiganlabs/butler-sos/issues/1530)
* store event counts and rejected event counts independently ([c656661](https://github.com/ptarmiganlabs/butler-sos/commit/c6566613967ca9d09f5204214fb6682e0158ac2d)), closes [#1529](https://github.com/ptarmiganlabs/butler-sos/issues/1529)
* store event counts whose texts have a backslash ([8a23aae](https://github.com/ptarmiganlabs/butler-sos/commit/8a23aae23718821443baea0634eeb1e920c4ba01))
* store events with a trailing backslash in InfluxDB 1 and 2 ([dab1a4e](https://github.com/ptarmiganlabs/butler-sos/commit/dab1a4eb304ab867cd01db1d9d198b817826c9b5))
* store events with a trailing backslash in InfluxDB 3 ([b3799fc](https://github.com/ptarmiganlabs/butler-sos/commit/b3799fc3fe2dae437fb4cb17df7708ecc3d75051))


### Miscellaneous

* **deps:** update tar to 8.1.12 in the licence checker's dependency tree ([ba76031](https://github.com/ptarmiganlabs/butler-sos/commit/ba76031bc84c5c824d80ebb3862f36f762333375))


### Refactoring

* handle a failed write of counts in a function of its own ([e9699ef](https://github.com/ptarmiganlabs/butler-sos/commit/e9699efd02ba88c923a42e2aca769bc79c9099b6))
* let the tag cleaning take any value ([7fa6e1c](https://github.com/ptarmiganlabs/butler-sos/commit/7fa6e1c9be1f553d9943fdf872a47e8a7019345f))
* read InfluxDB's answers to a write in one shared file ([9f9ed0d](https://github.com/ptarmiganlabs/butler-sos/commit/9f9ed0db264637833d99284314e4fbe726e3c1ce))
* remove a redundant assignment of the app name ([984439e](https://github.com/ptarmiganlabs/butler-sos/commit/984439e6316c7197bcbe03e0130853c2fd9f6114))


### Documentation

* remove a stray line from the page about event counts ([d12632e](https://github.com/ptarmiganlabs/butler-sos/commit/d12632e2d260ef4687f2dee1534d8fc8e58cb495))
* say that the session monitor is no longer maintained ([5c47add](https://github.com/ptarmiganlabs/butler-sos/commit/5c47add3f838292b04ef31f5b00838fae6e87620))

## [15.9.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.8.0...butler-sos-v15.9.0) (2026-12-28)


### Features

* accept audit screenshots as images, not only as links ([02c3419](https://github.com/ptarmiganlabs/butler-sos/commit/02c34198616c035017bed03ce70f0e2e3eab8290)), closes [#1728](https://github.com/ptarmiganlabs/butler-sos/issues/1728)
* add limits to the userTicket sign-in for audit screenshots ([e16fa62](https://github.com/ptarmiganlabs/butler-sos/commit/e16fa626b3e58a8431671b9fcd32d9cae5a8ad30))
* allow a port in allowedImageDownloadHosts ([a614108](https://github.com/ptarmiganlabs/butler-sos/commit/a6141081da48e7f9cb1719003ad2f867479506c7))
* store more of what Audit.qs sends with its audit events ([1a62530](https://github.com/ptarmiganlabs/butler-sos/commit/1a62530d281e11df746f42584f638e6a3403c1b9))


### Bug Fixes

* accept screenshot.url.received events without an image ([f742ca0](https://github.com/ptarmiganlabs/butler-sos/commit/f742ca04beb30e834f87b304697ce6a6518743e6))
* accept screenshot.url.received events without an image ([9292e44](https://github.com/ptarmiganlabs/butler-sos/commit/9292e441b53da0e6989738cf89c6d03903dc38d4)), closes [#1753](https://github.com/ptarmiganlabs/butler-sos/issues/1753)
* check the server's certificate when reading app names ([40632b0](https://github.com/ptarmiganlabs/butler-sos/commit/40632b0d48f2d90d9b2d28e490391c8e7a84b75b)), closes [#1548](https://github.com/ptarmiganlabs/butler-sos/issues/1548)
* close kept connections to the audit events API at a stop ([3bedf32](https://github.com/ptarmiganlabs/butler-sos/commit/3bedf327a2bf617f9d4b831e62503b3ef43ef8d4))
* hash session IDs of any form after a clear label ([257b781](https://github.com/ptarmiganlabs/butler-sos/commit/257b781d009b1eea655ab413902c761daf7ede16)), closes [#1696](https://github.com/ptarmiganlabs/butler-sos/issues/1696)
* hash session IDs of any form in the raw log event lines ([3f5403d](https://github.com/ptarmiganlabs/butler-sos/commit/3f5403d7794c8e0cfc71316bc5d8582c6c6f53cd)), closes [#1696](https://github.com/ptarmiganlabs/butler-sos/issues/1696)
* hold qpsTicket screenshots to https and listed ports ([62146bb](https://github.com/ptarmiganlabs/butler-sos/commit/62146bb3a1779a040f5047472886d3357576af46))
* hold userTicket screenshots to https, listed ports and exact names ([846330e](https://github.com/ptarmiganlabs/butler-sos/commit/846330ead87072f8a81f2f3918c10e0d30deb7a1))
* keep each audit events API log message on one line ([2f778b2](https://github.com/ptarmiganlabs/butler-sos/commit/2f778b25c0bbcf5a16c189c38dd99cf5f0d6021b)), closes [#1728](https://github.com/ptarmiganlabs/butler-sos/issues/1728)
* keep each audit screenshot log message on one line ([a6f7fdc](https://github.com/ptarmiganlabs/butler-sos/commit/a6f7fdcfd31168aa330b36f80bb36021d99f574f))
* keep performance events that have a bad number ([cda001a](https://github.com/ptarmiganlabs/butler-sos/commit/cda001a32c52e26239c7129fdef20a94173f5ba1)), closes [#1534](https://github.com/ptarmiganlabs/butler-sos/issues/1534)
* keep the timestamps of engine and scheduler log events ([eb6697f](https://github.com/ptarmiganlabs/butler-sos/commit/eb6697f1266576208512664c6343821500f5774f)), closes [#1531](https://github.com/ptarmiganlabs/butler-sos/issues/1531)
* leave missing fields in log and user events empty ([60a193b](https://github.com/ptarmiganlabs/butler-sos/commit/60a193b34719dfa18bd2a0211096658a35cc3698)), closes [#1535](https://github.com/ptarmiganlabs/butler-sos/issues/1535)
* leave server header values out of the user session debug line ([2a49318](https://github.com/ptarmiganlabs/butler-sos/commit/2a49318e538f2dc5663cdfc28fe8574bd1c6bfa2)), closes [#1696](https://github.com/ptarmiganlabs/butler-sos/issues/1696)
* refuse audit events that arrive in full while Butler SOS is stopping ([15241ec](https://github.com/ptarmiganlabs/butler-sos/commit/15241eced33652b79ec196768784f3ddc074aaf4)), closes [#1728](https://github.com/ptarmiganlabs/butler-sos/issues/1728)
* replace a cached screenshot session that Qlik Sense has ended ([16ca7c5](https://github.com/ptarmiganlabs/butler-sos/commit/16ca7c57558d4ea92cd6558982c73921898ca205))
* show a hash instead of the session ID in the session monitor ([3482cfc](https://github.com/ptarmiganlabs/butler-sos/commit/3482cfceb52f9fbee10d8892934f249f144dd4a9)), closes [#1696](https://github.com/ptarmiganlabs/butler-sos/issues/1696)
* store and send a hash instead of the proxy session ID ([a9dc3e0](https://github.com/ptarmiganlabs/butler-sos/commit/a9dc3e020c3a72d44d251e67bb65dd79be512a37)), closes [#1696](https://github.com/ptarmiganlabs/butler-sos/issues/1696)
* store engine and performance events together in InfluxDB 3 ([e8b5a3d](https://github.com/ptarmiganlabs/butler-sos/commit/e8b5a3dbe67b50571cad1ab47b94106e3e4f8195)), closes [#1762](https://github.com/ptarmiganlabs/butler-sos/issues/1762)


### Refactoring

* clear SonarCloud's findings in the app names code ([a633673](https://github.com/ptarmiganlabs/butler-sos/commit/a633673d0f278016941d1918422620645e33be77)), closes [#1548](https://github.com/ptarmiganlabs/butler-sos/issues/1548)
* clear SonarCloud's findings on the performance event numbers ([9b7a0ce](https://github.com/ptarmiganlabs/butler-sos/commit/9b7a0ce8752159b43d07c06b31a5649eaf8cf5e4))
* move normalizeScreenshotUrl to the outer scope ([c806ecd](https://github.com/ptarmiganlabs/butler-sos/commit/c806ecd79810060d0a69c538d943eb67acb4d7d1))
* split the function that stores a screenshot into smaller ones ([fbc7e9f](https://github.com/ptarmiganlabs/butler-sos/commit/fbc7e9f0cd705271ea41870d91b3a416b002a16a)), closes [#1728](https://github.com/ptarmiganlabs/butler-sos/issues/1728)
* use Number.NaN in the shared audit event fields ([6d108e1](https://github.com/ptarmiganlabs/butler-sos/commit/6d108e1372933a4fc46e424b4c035604b330a5fa))


### Documentation

* explain how to find failed screenshot captures ([93e1e39](https://github.com/ptarmiganlabs/butler-sos/commit/93e1e397a0c1d5a286ea818d3b91045bbef4a57c))
* say what happens to audit events that arrive during a stop ([e4ea59d](https://github.com/ptarmiganlabs/butler-sos/commit/e4ea59d57c7c804c6f89256122d508d835330b74))
* say what rejectUnauthorized checks and covers ([9f1ae2d](https://github.com/ptarmiganlabs/butler-sos/commit/9f1ae2ddb7a110c99c45a1efa08350c077a4333b)), closes [#1548](https://github.com/ptarmiganlabs/butler-sos/issues/1548)
* tell administrators to check for screenshot redirects before upgrading ([532048e](https://github.com/ptarmiganlabs/butler-sos/commit/532048e45109a6b03b8d0754248fa71d8ecf3e75))

## [15.8.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.7.2...butler-sos-v15.8.0) (2026-12-26)


### Features

* add metrics for audit events that a destination had to drop ([7e75412](https://github.com/ptarmiganlabs/butler-sos/commit/7e75412b7cdda92ebf0cb27546dec574fef5658a))
* count audit events that are dropped when the InfluxDB config changes ([1ec1c5c](https://github.com/ptarmiganlabs/butler-sos/commit/1ec1c5ca3c3e9e98e740cd42cdfa9b5320353ab8))


### Bug Fixes

* create the audit database also when InfluxDB is one of several destinations ([673a7b1](https://github.com/ptarmiganlabs/butler-sos/commit/673a7b102be91e01bf87ae55154269be0778fbef))
* read how many audit events InfluxDB 1 refused from its own number ([85552ba](https://github.com/ptarmiganlabs/butler-sos/commit/85552ba2eb68601dc9ab9c849265dcbc4934d30d))
* start also when the settings for the audit InfluxDB are missing ([6a23d5e](https://github.com/ptarmiganlabs/butler-sos/commit/6a23d5e1a9e1585b9ba839be54e6759dcd801686))


### Documentation

* quote the missing audit database error as the released program logs it ([62e8b06](https://github.com/ptarmiganlabs/butler-sos/commit/62e8b06ccd4d300d5c0db19005669b8276ec65e4))

## [15.7.2](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.7.1...butler-sos-v15.7.2) (2026-12-26)


### Bug Fixes

* clean line breaks and trailing backslashes in audit events for InfluxDB ([d1855f9](https://github.com/ptarmiganlabs/butler-sos/commit/d1855f98d1adb515dbe9b27885f4c7f5287eb5e7))
* keep one refused audit event from holding up the rest in InfluxDB ([d1855f9](https://github.com/ptarmiganlabs/butler-sos/commit/d1855f98d1adb515dbe9b27885f4c7f5287eb5e7))
* limit the memory that audit events waiting to be written may take ([d1855f9](https://github.com/ptarmiganlabs/butler-sos/commit/d1855f98d1adb515dbe9b27885f4c7f5287eb5e7))
* stop writes of audit events to InfluxDB from piling up in an outage ([a4137fc](https://github.com/ptarmiganlabs/butler-sos/commit/a4137fcfb67b96cd96c14ca133159bfa925a2e14)), closes [#1527](https://github.com/ptarmiganlabs/butler-sos/issues/1527)


### Miscellaneous

* **deps-dev:** bump semver from 6.3.1 to 6.3.2 for GHSA-rfgr-cjwv-66j6 ([1f551e6](https://github.com/ptarmiganlabs/butler-sos/commit/1f551e65b6c1827f6e0d7c98a5a728264f5c8cc7))


### Documentation

* describe the memory limit for waiting audit events ([dec1c28](https://github.com/ptarmiganlabs/butler-sos/commit/dec1c28c458da99db1dbc18b4097d264be52552e))

## [15.7.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.7.0...butler-sos-v15.7.1) (2026-12-26)


### Miscellaneous

* attach the Linux zip from a job that runs no repository code ([c5184de](https://github.com/ptarmiganlabs/butler-sos/commit/c5184dee55e15fe5d3b48e0aaa107e89d44fbd39))
* **deps-dev:** bump npm-check-updates from 23.0.1 to 23.1.0 ([dd5c07c](https://github.com/ptarmiganlabs/butler-sos/commit/dd5c07c90044c89ef059e31a32c2dec6ed79ff2d))
* **deps-dev:** bump postcss-selector-parser from 7.1.6 to 7.2.1 ([91dcdc5](https://github.com/ptarmiganlabs/butler-sos/commit/91dcdc596ebdfa91cfaf525efb3cb09368de7a94))
* **deps:** bump @fastify/rate-limit from 11.2.0 to 11.3.0 ([8297107](https://github.com/ptarmiganlabs/butler-sos/commit/8297107b9ef53128c2c89d7ac9556bd1fe93c07d))
* **deps:** bump astral-sh/setup-uv from 10.4.0 to 10.4.2 ([d8eec5c](https://github.com/ptarmiganlabs/butler-sos/commit/d8eec5c5bdec4422970e75fc44221e099195fe39))
* **deps:** bump axios from 1.20.0 to 1.22.0 ([b6aa931](https://github.com/ptarmiganlabs/butler-sos/commit/b6aa931e51de774925d6d8b093e81ef35fa5daf1))
* **deps:** bump docker/build-push-action from 7.0.0 to 7.4.0 ([9b40297](https://github.com/ptarmiganlabs/butler-sos/commit/9b40297118760ac85064b6c18ff5a2f67dad373c))
* **deps:** bump fastify from 5.12.7 to 5.12.10 ([f3949fb](https://github.com/ptarmiganlabs/butler-sos/commit/f3949fbd0a80a509b50f0237965bcd2d39073aa2))
* **deps:** bump fastify-plugin from 6.0.0 to 6.0.1 ([17afbc4](https://github.com/ptarmiganlabs/butler-sos/commit/17afbc400495f8e9f747d41855eb891e7734b4dc))
* **deps:** bump github/codeql-action/analyze from 4.32.6 to 4.39.7 ([16789a6](https://github.com/ptarmiganlabs/butler-sos/commit/16789a6772d40b06d99c0bdd6a7ee2467e0c1469))
* **deps:** bump github/codeql-action/upload-sarif ([afb0399](https://github.com/ptarmiganlabs/butler-sos/commit/afb0399d96aea8bedfdb839ac958dc43988a88d8))
* **deps:** bump node ([cfac5af](https://github.com/ptarmiganlabs/butler-sos/commit/cfac5af903b236832d61464e976aa6b9bae7b640))
* **deps:** bump protobufjs from 7.6.5 to 7.6.6 ([213dabf](https://github.com/ptarmiganlabs/butler-sos/commit/213dabfa2d8a29b71820661f795502b224cf2f6b))
* keep the error summary tests away from midnight UTC ([d805a67](https://github.com/ptarmiganlabs/butler-sos/commit/d805a674c4868d1b23101744171f01a5da4995bc))
* make the SBOM in a job that cannot change a release ([2ce7451](https://github.com/ptarmiganlabs/butler-sos/commit/2ce74516c5320c22839a4201e6922c4b431dbedb))
* move CodeQL's init and autobuild to 4.39.7, like analyze ([c82362c](https://github.com/ptarmiganlabs/butler-sos/commit/c82362c1746969cef4d2584611345a4cf8fc1f52))
* move the Docker image to Debian bookworm-20261218-slim ([9a67ae3](https://github.com/ptarmiganlabs/butler-sos/commit/9a67ae3313694df970cbced80770506a5541fa54))
* publish the Windows binary only if it is the one that was signed ([c8c1cc5](https://github.com/ptarmiganlabs/butler-sos/commit/c8c1cc51c382ff9501811cbfca827acecefa636c))
* regenerate third-party notices for @fastify/rate-limit 11.3.0 ([2e4bb3e](https://github.com/ptarmiganlabs/butler-sos/commit/2e4bb3eb6479dfbfd7c584274dca01d191d9de41))
* regenerate third-party notices for axios 1.22.0 ([636f049](https://github.com/ptarmiganlabs/butler-sos/commit/636f049bceb73aca4311701e8950233e8f201e9f))
* regenerate third-party notices for fastify 5.12.10 ([b11424f](https://github.com/ptarmiganlabs/butler-sos/commit/b11424f25e773e8a488be211706f622151083be9))
* regenerate third-party notices for fastify-plugin 6.0.1 ([1216e6a](https://github.com/ptarmiganlabs/butler-sos/commit/1216e6ad144a5b3d29caf6c0f858dbc5fcc0e685))
* regenerate third-party notices for protobufjs 7.6.6 ([818f3ff](https://github.com/ptarmiganlabs/butler-sos/commit/818f3ffcf4e8dabfca327a03c7200c05d7aa7fa6))
* run the OSV scanner action at v2.7.1, like its reporter ([5a1f28f](https://github.com/ptarmiganlabs/butler-sos/commit/5a1f28f4950dc4b4fcedbbe61bf9ced321932a8d))
* sign the macOS binary in a job that runs no repository code ([278f890](https://github.com/ptarmiganlabs/butler-sos/commit/278f89097a3f014a28c818b93917308f292cf6f1))


### Documentation

* describe the newer Debian and Node.js in the Docker image ([08e4af6](https://github.com/ptarmiganlabs/butler-sos/commit/08e4af62d69283427e76bfa5eb319628bbfec4c1))

## [15.7.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.6.1...butler-sos-v15.7.0) (2026-12-07)


### Features

* let an extension check config text before saving it ([95ae7ff](https://github.com/ptarmiganlabs/butler-sos/commit/95ae7ff8c64eeca463a60592f6beeaf37ae489b4)), closes [#1708](https://github.com/ptarmiganlabs/butler-sos/issues/1708)


### Bug Fixes

* hide credentials written in place of a section in the config report ([3d77f1e](https://github.com/ptarmiganlabs/butler-sos/commit/3d77f1ea115d57d4676b9192465598876b41c1fb))
* tighten the config text check after review ([8805303](https://github.com/ptarmiganlabs/butler-sos/commit/8805303d168bc89eee45319d6ecd8d588ddbb050))


### Miscellaneous

* **deps:** bump actions/setup-node from 6.3.0 to 7.1.0 ([532cb36](https://github.com/ptarmiganlabs/butler-sos/commit/532cb366f66891c98c15b2be081b3c13800c9a53))
* **deps:** bump minimatch from 11.0.9 to 11.0.10 ([90d3f4e](https://github.com/ptarmiganlabs/butler-sos/commit/90d3f4e833af21ea23ebeeb7be01aaada3cd7fd6))
* regenerate third-party notices for minimatch 11.0.10 ([f7f9742](https://github.com/ptarmiganlabs/butler-sos/commit/f7f97429555cb718e1b25b653ddfbc290afb6681))


### Refactoring

* drop the await on the config schema validator ([0ac6c7f](https://github.com/ptarmiganlabs/butler-sos/commit/0ac6c7f71713f3609fdad28efb6905c5cb7b9342))


### Documentation

* say 15.6.0 still logs the secrets that 15.6.1 keeps out ([21da822](https://github.com/ptarmiganlabs/butler-sos/commit/21da8221d35dd7288c97c70d60ec90d997698bcb)), closes [#1546](https://github.com/ptarmiganlabs/butler-sos/issues/1546)
* stage a note on credentials no longer shown in the config report ([3fc72ab](https://github.com/ptarmiganlabs/butler-sos/commit/3fc72abf2d1b82e0cb5ceef2b641ebf23916f102))

## [15.6.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.6.0...butler-sos-v15.6.1) (2026-12-06)


### Bug Fixes

* keep Qlik Sense server header values out of the log ([18deb8f](https://github.com/ptarmiganlabs/butler-sos/commit/18deb8fc6d03a9851398b0ea5ebbd739fa0cf779)), closes [#1546](https://github.com/ptarmiganlabs/butler-sos/issues/1546)
* keep the InfluxDB v3 token out of the log ([0434687](https://github.com/ptarmiganlabs/butler-sos/commit/0434687e23b51bcb68aaa172ca2221fee5904559)), closes [#1546](https://github.com/ptarmiganlabs/butler-sos/issues/1546)
* keep the secret parts of the heartbeat URL out of the log ([e10ea90](https://github.com/ptarmiganlabs/butler-sos/commit/e10ea9035fbb4922d941d6976a183275ccd0177e)), closes [#1546](https://github.com/ptarmiganlabs/butler-sos/issues/1546)
* name the scheme and host of a heartbeat URL that has no origin ([ca03cbe](https://github.com/ptarmiganlabs/butler-sos/commit/ca03cbe102c6e895ebaf32b3d094c3f7b3a0165d)), closes [#1546](https://github.com/ptarmiganlabs/butler-sos/issues/1546)


### Miscellaneous

* add the GitNexus Claude Code hooks ([d02fdcb](https://github.com/ptarmiganlabs/butler-sos/commit/d02fdcbd1f5e843d48f07f2b39d1b1a253aad119))
* keep removing husky's hooks path on git before 2.26 ([fac2b42](https://github.com/ptarmiganlabs/butler-sos/commit/fac2b429fba1c2a2b6fc7f79b910265d07589fc9))
* refuse arguments after the GitNexus runner's mode ([f12984e](https://github.com/ptarmiganlabs/butler-sos/commit/f12984e18e9cd64fa5eb88492b377710f2f8137a))
* remove husky's hooks path from a worktree's own config too ([8946d7c](https://github.com/ptarmiganlabs/butler-sos/commit/8946d7ce4e4cd20f64a84e817ef8f2312bd2ac04))
* restore the server list after the health check timer test ([77776b7](https://github.com/ptarmiganlabs/butler-sos/commit/77776b7548ea0ce73542bc237760660952caa57a))
* run GitNexus through a shell runner, with a name per worktree ([7a9c2aa](https://github.com/ptarmiganlabs/butler-sos/commit/7a9c2aae66e35f53e370f87606ce7cd12b1e8e66))
* stop committing the files GitNexus generates ([43c49ac](https://github.com/ptarmiganlabs/butler-sos/commit/43c49ace2b0fe71b17b84ce0e5dca40762f26d98))
* stop the graph check flagging files GitNexus never indexes ([5e564db](https://github.com/ptarmiganlabs/butler-sos/commit/5e564db0ed1c7abb81371c63d6b55c7c26f53a97))
* turn off commit signing in the installer's worktree test ([b02554b](https://github.com/ptarmiganlabs/butler-sos/commit/b02554b7b51433bae75a92bf3a1667ce8d2e2d6d))


### Documentation

* say what GitNexus leaves out and how to drop a worktree's entry ([ce87961](https://github.com/ptarmiganlabs/butler-sos/commit/ce87961d9c7c86e7327f93e1bb3279bf3b8ac1cd))
* write the GitNexus guidance for agents by hand ([6a89279](https://github.com/ptarmiganlabs/butler-sos/commit/6a89279a6e81ed9ecbe5c48b31b5a14a97d43dd0))

## [15.6.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.5.1...butler-sos-v15.6.0) (2026-12-06)


### Features

* let extensions stop their services before the connections close ([a64b9fd](https://github.com/ptarmiganlabs/butler-sos/commit/a64b9fd3900abbb6d5425bd0043d5729e68f302b)), closes [#1525](https://github.com/ptarmiganlabs/butler-sos/issues/1525)
* reload the config file without restarting Butler SOS ([f6c6879](https://github.com/ptarmiganlabs/butler-sos/commit/f6c6879551f7e011b80c8f9be8061702b03fdedc)), closes [#1658](https://github.com/ptarmiganlabs/butler-sos/issues/1658)
* write out buffered data and close connections on shutdown ([308e731](https://github.com/ptarmiganlabs/butler-sos/commit/308e7313f695727873919c8691faf5a74389324e)), closes [#1525](https://github.com/ptarmiganlabs/butler-sos/issues/1525)


### Bug Fixes

* count the uptime from when Butler SOS started ([60f0c25](https://github.com/ptarmiganlabs/butler-sos/commit/60f0c259cb89344ffb1b164a4984992e74fd7df8))
* **deps:** raise the minimatch override to 11.0.9 for GHSA-cf2h-pxjq-68xw ([5f07e3c](https://github.com/ptarmiganlabs/butler-sos/commit/5f07e3c86d6e9bad0a7fd03264085f86a7020db7))
* **deps:** update ws to 8.23.1 for the pong memory-exhaustion advisory ([6133730](https://github.com/ptarmiganlabs/butler-sos/commit/6133730d97228fc8189f51893d96e7ef6b3e7f18))
* exit when the console is lost and nothing else records the log ([1334e00](https://github.com/ptarmiganlabs/butler-sos/commit/1334e007fe76f985309255d0255c75daed1f77de))
* handle a stop, a failure and an early request during a config reload ([ff88633](https://github.com/ptarmiganlabs/butler-sos/commit/ff8863333304acf06d24bc37d54ec626cbf15dbf))
* keep anonymous telemetry running across a config reload ([3fb23a7](https://github.com/ptarmiganlabs/butler-sos/commit/3fb23a73c33175d74c325e6c1dbd714e1ad1e402))
* keep New Relic insert API keys out of the log ([687f018](https://github.com/ptarmiganlabs/butler-sos/commit/687f0185d240c6c59c13ad7d2f5f07afa3b4fd92)), closes [#1697](https://github.com/ptarmiganlabs/butler-sos/issues/1697)
* keep sending to the other New Relic accounts when one fails ([e8b8181](https://github.com/ptarmiganlabs/butler-sos/commit/e8b818150f7de6e07f01884ba4553fcc46c105af))
* keep stack traces out of the extension stop step's error ([43353f7](https://github.com/ptarmiganlabs/butler-sos/commit/43353f7e46a95fb1fac4b09e86f0053d97e7b49f))
* leave proxy session ids out of New Relic debug lines ([79c61d9](https://github.com/ptarmiganlabs/butler-sos/commit/79c61d9e23ef57b5b7d1f8a2c0ab8ef156aadd1d))
* link GitHub sources over https in the third-party notices ([5753637](https://github.com/ptarmiganlabs/butler-sos/commit/57536378b160b8a647284268b0a84cbf7452337d))
* log audit events that reach Parquet or QVD after their stop as lost ([03f39d9](https://github.com/ptarmiganlabs/butler-sos/commit/03f39d981b98658d5825097179a1c34541eec2c1))
* log only the config page's length, not the page ([f174033](https://github.com/ptarmiganlabs/butler-sos/commit/f174033d436d9cceb2e345e273d8bfbc563ff1f8))
* log only the first audit event lost after a stop as an error ([1b824c8](https://github.com/ptarmiganlabs/butler-sos/commit/1b824c85178c352b940bb45840be80557d6d6916))
* log the config checks' warnings during a reload ([ed344f5](https://github.com/ptarmiganlabs/butler-sos/commit/ed344f5b3469de663ad15aa6b2ba44a936168c6d))
* name the writes a stop is still waiting for when its time runs out ([7b53db1](https://github.com/ptarmiganlabs/butler-sos/commit/7b53db11bf6ff59859280f5dba9af15842a288b3))
* show whether each New Relic account has an insert key in the log ([c0355da](https://github.com/ptarmiganlabs/butler-sos/commit/c0355da560de2d58090ba81ec8c47e3a5542224d))
* wait for in-flight writes on stop, and exit 1 when data is lost ([2f485d6](https://github.com/ptarmiganlabs/butler-sos/commit/2f485d687bf299c1a8dbd26085cd36071e4c6693)), closes [#1525](https://github.com/ptarmiganlabs/butler-sos/issues/1525)
* wait for the uptime monitor's writes before closing connections ([7e8d05e](https://github.com/ptarmiganlabs/butler-sos/commit/7e8d05e090e959ebe63313d86acec169f717baff))
* write one crash dump per crash ([3aac916](https://github.com/ptarmiganlabs/butler-sos/commit/3aac916b6544e9237f528e088692a7e1ae7f3cc1)), closes [#1700](https://github.com/ptarmiganlabs/butler-sos/issues/1700)


### Miscellaneous

* build the packaged-binary canary's extension for seam version 3 ([5ef9375](https://github.com/ptarmiganlabs/butler-sos/commit/5ef9375d9f7c0756f21fd520398194035b0e77af))
* build the private-key header in mock certificates from parts ([6dc2376](https://github.com/ptarmiganlabs/butler-sos/commit/6dc23763d62d6f888ff48c8aa43df0825989bd02))
* **deps-dev:** bump cross-spawn from 7.0.6 to 7.1.2 ([3309f25](https://github.com/ptarmiganlabs/butler-sos/commit/3309f25337ccdb3db4c07e4483600ed17dc9bdb9))
* **deps-dev:** bump cross-spawn from 7.0.6 to 7.1.2 ([1f68c8d](https://github.com/ptarmiganlabs/butler-sos/commit/1f68c8d63da6cb4982a720247da6208c4395765b))
* **deps:** limit the tar override to the licence checker's dependencies ([63bcfef](https://github.com/ptarmiganlabs/butler-sos/commit/63bcfef7f1129c20e98e6f02a3b15edf3476d3bc))
* **deps:** override tar to 8.0.2 in the licence checker's dependency tree ([49796ef](https://github.com/ptarmiganlabs/butler-sos/commit/49796ef45c8dd105bd398f9f6c0ad6eb8a06453c))
* name Butler Sheet Icons Plus as where the installer's story happened ([f85fb45](https://github.com/ptarmiganlabs/butler-sos/commit/f85fb4555378116cc2c78c83711b06dc457ca1c1))
* restore process.exit spies in globals and config page tests ([bab075e](https://github.com/ptarmiganlabs/butler-sos/commit/bab075e1855708fbbb46fc6bba36143281b026d6))
* run every git hook through pre-commit again, and check them on each pull request ([5828092](https://github.com/ptarmiganlabs/butler-sos/commit/58280922a2b8682be25970bb1ff4728fdb520b09))
* spot pre-commit's hooks by their banner text, not its web address ([7631795](https://github.com/ptarmiganlabs/butler-sos/commit/7631795264de3b624b584f08ce8b7702d032084b))


### Refactoring

* make the stop wait loops and timer promises explicit ([f431f89](https://github.com/ptarmiganlabs/butler-sos/commit/f431f89b71e9da2ddc0627137ce2546c9867ffd2)), closes [#1525](https://github.com/ptarmiganlabs/butler-sos/issues/1525)
* remove the config loader's strict-mode setting ([0472e0a](https://github.com/ptarmiganlabs/butler-sos/commit/0472e0a21d5d73fa65bcbcc93e448e0a26b53b0d)), closes [#1661](https://github.com/ptarmiganlabs/butler-sos/issues/1661)
* run the stop steps outside stop() ([359d4bf](https://github.com/ptarmiganlabs/butler-sos/commit/359d4bf0763af223029fab9b98efed4d47afb7ee))
* send to each New Relic account through one helper ([88110e8](https://github.com/ptarmiganlabs/butler-sos/commit/88110e843e66fb4819c08fe5fcc78f8d032e8b23))
* settle what SonarCloud found in the config reload code ([2f83b6a](https://github.com/ptarmiganlabs/butler-sos/commit/2f83b6a0a6fd5018ababd25729eb7ca96fef206d))


### Documentation

* correct affected versions and exposed credentials in two notes ([7f7f75a](https://github.com/ptarmiganlabs/butler-sos/commit/7f7f75a9e044cee4160d49651de214675a37e73f))
* say how the git hooks are installed, and why husky is gone ([9f87966](https://github.com/ptarmiganlabs/butler-sos/commit/9f87966e7d5a00a4fea3e119b470dfc0b0c59c11))
* say that event counts are stored only when rejected-event counting is on ([7b8f359](https://github.com/ptarmiganlabs/butler-sos/commit/7b8f359e410b59cd4ea0a95f0235bb5f74891c0d))
* say that writes to a lost console still happen and fail ([7f32c76](https://github.com/ptarmiganlabs/butler-sos/commit/7f32c76581838056cebead0150c2ae67ba54d6d7))
* stage doc-site notes on secrets kept out of the log ([8c085fa](https://github.com/ptarmiganlabs/butler-sos/commit/8c085fa4d7c78a508efb012384862baff7b4a8de))

## [15.5.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.5.0...butler-sos-v15.5.1) (2026-12-01)


### Bug Fixes

* retry the WinSW download, and fall back on a copy kept on the build runner ([1ad08fa](https://github.com/ptarmiganlabs/butler-sos/commit/1ad08fab2579032df9a1bc60218e10235be90684)), closes [#1681](https://github.com/ptarmiganlabs/butler-sos/issues/1681)
* time out stalled WinSW download attempts, and keep the runner cache tidy ([6c8437d](https://github.com/ptarmiganlabs/butler-sos/commit/6c8437dac6f74ec898d2937eece340186a81928c))
* update glob to 14.0.6 for the ignore-pattern brace expansion advisory ([0a6d677](https://github.com/ptarmiganlabs/butler-sos/commit/0a6d6773621744dfcff75725beb8cceb09e72319))


### Miscellaneous

* accept the Debian zlib finding until a slim image has the fix ([2bdda0a](https://github.com/ptarmiganlabs/butler-sos/commit/2bdda0affecf9b792959a1a29770638be90f6424))
* regenerate third-party notices for posthog-node 5.73.1 ([371b99d](https://github.com/ptarmiganlabs/butler-sos/commit/371b99d0b34cbc060e439237e956363b29697f23))
* regenerate third-party notices for semver 7.8.6 ([cbe7739](https://github.com/ptarmiganlabs/butler-sos/commit/cbe7739d5f052e13d77a8570130fe53471234efc))


### Documentation

* add the zlib finding to the Docker image's scan results ([1dd439b](https://github.com/ptarmiganlabs/butler-sos/commit/1dd439b1d9ebb960cbe7c999c1aeb89722503190))
* mark the staged doc pages that are on the doc site as done ([8cecef6](https://github.com/ptarmiganlabs/butler-sos/commit/8cecef6a1182dde150688fe8e5805170bc0fc76a))

## [15.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.4.0...butler-sos-v15.5.0) (2026-11-30)


### Features

* install several Windows services on one server, each with its own name ([94ecaac](https://github.com/ptarmiganlabs/butler-sos/commit/94ecaac51e9e2c534b4536b0b47e17f5f602d7ac)), closes [#1676](https://github.com/ptarmiganlabs/butler-sos/issues/1676)


### Bug Fixes

* check which service a wrapper removes before running it ([4cbdfcc](https://github.com/ptarmiganlabs/butler-sos/commit/4cbdfcc423a4d118697d4e926723786dcdfb5ff7))
* name the host and port when the config visualisation server cannot start ([f58309c](https://github.com/ptarmiganlabs/butler-sos/commit/f58309c1a1e1cd3b8ac592815b7f67b74a45234c))
* rethrow the config visualisation server's ready() error, not the listen one ([5a7a1e8](https://github.com/ptarmiganlabs/butler-sos/commit/5a7a1e839f18e9083aa7bb49e13136e690dd14ba))
* show an IPv6 config visualisation host in brackets in the start-up error ([f9fce6d](https://github.com/ptarmiganlabs/butler-sos/commit/f9fce6dc3a8e4405aec2fdb2c83741848a9823b5))
* tighten the checks on service names and display names ([cd7fd2d](https://github.com/ptarmiganlabs/butler-sos/commit/cd7fd2dd9daa2c50b1ba286b18f43dee4c2be92b))
* write plain console log lines when output is not a colour terminal ([f6c62e8](https://github.com/ptarmiganlabs/butler-sos/commit/f6c62e86680b754b47990068282ed2ef2edd310b))


### Miscellaneous

* accept the Debian PAM and zstd findings until a slim image has the fixes ([53a1d0f](https://github.com/ptarmiganlabs/butler-sos/commit/53a1d0f4d336a27c0df726c7d9c20e82d6f90039))
* close the config visualisation server and fail fast in its listen test ([554cf92](https://github.com/ptarmiganlabs/butler-sos/commit/554cf92d6575d53643eb74d5e9793996d31ae9eb))
* cover --service-name with --check-config, and a named service that will not stop ([0037403](https://github.com/ptarmiganlabs/butler-sos/commit/00374035cd52fb26c47b7664966d2c49c691b1e6))
* move the Docker image to Debian bookworm-20261104-slim ([ba07fa2](https://github.com/ptarmiganlabs/butler-sos/commit/ba07fa2e0797d904cb222bb0a08942be83a722f3))


### Refactoring

* read the service id from WinSW's XML without backtracking ([12e129b](https://github.com/ptarmiganlabs/butler-sos/commit/12e129bb5ebdf64f02e7424b9397abae44c6796c))
* share the colour-terminal check ([76f601a](https://github.com/ptarmiganlabs/butler-sos/commit/76f601a050e3565798b12378312b630024dc055f))


### Documentation

* describe the Docker image's remaining scan findings ([efa42e5](https://github.com/ptarmiganlabs/butler-sos/commit/efa42e5b37bf6c415119e60540e1d00a006877c2))
* explain running several Butler SOS services on one server ([9c32554](https://github.com/ptarmiganlabs/butler-sos/commit/9c3255447d5d5673d4480c25b740f7dd90aa96d7))
* make the port check quiet when the port is free ([77474c9](https://github.com/ptarmiganlabs/butler-sos/commit/77474c9ab0ba50994d47d1fb21396b1b86b7aa73))
* note FORCE_COLOR precedence and tty: true in the console colour page ([74c57b6](https://github.com/ptarmiganlabs/butler-sos/commit/74c57b65c92534754c2ce5377a72b8b0e58bfc97))
* say that the Node.js metrics port needs setting for each service ([d02c0c2](https://github.com/ptarmiganlabs/butler-sos/commit/d02c0c2365e202961dab7b3e32f122c26e60a01c))
* show how to allow the unsigned service wrapper in AppLocker and WDAC ([2203bfc](https://github.com/ptarmiganlabs/butler-sos/commit/2203bfcef6e05ea0f6bf2b6172ae3686abf54886))
* update the service page for the review fixes ([9f6ef87](https://github.com/ptarmiganlabs/butler-sos/commit/9f6ef8700605ddcd010fdaa712fa48195a703985))

## [15.4.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.3.0...butler-sos-v15.4.0) (2026-11-29)


### Features

* check a config without starting, and wait on an invalid one ([23c49f0](https://github.com/ptarmiganlabs/butler-sos/commit/23c49f06087d2e263f0e49c9a81ca917f2bac7d8)), closes [#1657](https://github.com/ptarmiganlabs/butler-sos/issues/1657)
* install and uninstall Butler SOS as a Windows service ([a3d05df](https://github.com/ptarmiganlabs/butler-sos/commit/a3d05dfe3b4f6e9046e41a8b7d62bdc610c46f89)), closes [#1664](https://github.com/ptarmiganlabs/butler-sos/issues/1664)
* report config file errors in plain language with setting, line and fix ([35189b0](https://github.com/ptarmiganlabs/butler-sos/commit/35189b0e604e2b576b29baa99d98bdc6e2711e5b)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)
* stop cleanly on Ctrl+C and SIGTERM ([80f60f1](https://github.com/ptarmiganlabs/butler-sos/commit/80f60f19540e75873554a8316e5b73bb7bb9ee31))


### Bug Fixes

* add the settings the docker-compose example configs were missing ([69bb752](https://github.com/ptarmiganlabs/butler-sos/commit/69bb752e1487ea8e9f31d8a39049b71dc7bc7fc1))
* address review findings on the config check and wait state ([1036e79](https://github.com/ptarmiganlabs/butler-sos/commit/1036e79067310c3d7dc8e5487cf61a79333f21f2))
* keep secret values out of the config error report ([6fdc125](https://github.com/ptarmiganlabs/butler-sos/commit/6fdc125458bfd47e3012aa10a817ad0901680578)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)
* let the Docker image start without a volume for its log folder ([1e4fae7](https://github.com/ptarmiganlabs/butler-sos/commit/1e4fae7d92f7301bc8aca5fdeb6dbc1e66c0d88b)), closes [#1600](https://github.com/ptarmiganlabs/butler-sos/issues/1600)
* list every bundled package in the third-party notices ([fb3453e](https://github.com/ptarmiganlabs/butler-sos/commit/fb3453e7ded7e63aa7c55f655b76c9e6b51a2e52)), closes [#1662](https://github.com/ptarmiganlabs/butler-sos/issues/1662)
* make the Docker healthcheck follow the config's healthcheck settings ([c8999c8](https://github.com/ptarmiganlabs/butler-sos/commit/c8999c8eb2618ffb4a49768a5863ec03b63b1717)), closes [#1553](https://github.com/ptarmiganlabs/butler-sos/issues/1553)
* make the service install and uninstall safe when a step fails ([b17ad0c](https://github.com/ptarmiganlabs/butler-sos/commit/b17ad0cabdd5efd93cbcc93e57fc4eeaf81040ac))
* only warn about an unresolvable app names host in a config check ([aadb49d](https://github.com/ptarmiganlabs/butler-sos/commit/aadb49d0f79b3a954c7e5cd2ee74bccd4237b52a))
* put the server tags back on InfluxDB v2 user session points ([a248d47](https://github.com/ptarmiganlabs/butler-sos/commit/a248d473ddf7f6724a3ba222d9a20deda65fc357)), closes [#1538](https://github.com/ptarmiganlabs/butler-sos/issues/1538)
* read the partial-write reason the way InfluxDB 1.12 words it ([7cc3315](https://github.com/ptarmiganlabs/butler-sos/commit/7cc331500694ec1f709e08e21c8919ce4e501cf5)), closes [#1663](https://github.com/ptarmiganlabs/butler-sos/issues/1663)
* refuse --uninstall-service together with --check-config ([d2d0d8a](https://github.com/ptarmiganlabs/butler-sos/commit/d2d0d8afffaca8820632f8d217528316a104da96))
* refuse interval settings that would run their timer every millisecond ([2ab957f](https://github.com/ptarmiganlabs/butler-sos/commit/2ab957fe93f657a2061797ee6ff7bfedcf490e32)), closes [#1556](https://github.com/ptarmiganlabs/butler-sos/issues/1556)
* report an app names host that does not resolve instead of crashing ([f7db54a](https://github.com/ptarmiganlabs/butler-sos/commit/f7db54ab46730f6f64a75cb6338f57a67f73c420))
* tell a stop during startup from a clean stop ([cc9b43e](https://github.com/ptarmiganlabs/butler-sos/commit/cc9b43ec2f209a101dbbfb534a9596f2a7af8a18))
* treat an InfluxDB v1 partial write as written, and log it once ([a49c439](https://github.com/ptarmiganlabs/butler-sos/commit/a49c43916d16ff28adc5b4085647c0d481d8b723)), closes [#1663](https://github.com/ptarmiganlabs/butler-sos/issues/1663)
* use documentation addresses in config error examples ([338a34c](https://github.com/ptarmiganlabs/butler-sos/commit/338a34c25d7403977313fa39709fac26571247a5)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)
* write one flag of a --x/--no-x pair on the service command line ([f4f6e38](https://github.com/ptarmiganlabs/butler-sos/commit/f4f6e389a26c287651236d72a4215ccfa91f8a9f))


### Miscellaneous

* check the shipped config files against the config schema ([7ecb2db](https://github.com/ptarmiganlabs/butler-sos/commit/7ecb2db09429ff98ce390fcea876110d00295ddd)), closes [#1569](https://github.com/ptarmiganlabs/butler-sos/issues/1569)
* **ci:** remove the Copilot coding agent setup workflow ([b1d3988](https://github.com/ptarmiganlabs/butler-sos/commit/b1d398879af07bf9d1d61056e9579a1bf63b6695))
* match the new config error report in the extensions canary ([ac05727](https://github.com/ptarmiganlabs/butler-sos/commit/ac0572739aa172139eda092cc664ec5eb78de816)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)


### Refactoring

* clear SonarCloud findings in the config error formatter ([c35c733](https://github.com/ptarmiganlabs/butler-sos/commit/c35c73394cc2531dee01d4b5245dc59fdeb81c3a)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)
* clear SonarCloud's new complexity findings on the service code ([63cc531](https://github.com/ptarmiganlabs/butler-sos/commit/63cc53167f693e0cc7b4fa6ed6ba07c0d435dc96))
* clear SonarCloud's reliability findings on the service code ([8272908](https://github.com/ptarmiganlabs/butler-sos/commit/82729084dda199d9572fd5293ebae7afe0c0d9f9))
* clear SonarCloud's remaining findings on the service code ([68dcb15](https://github.com/ptarmiganlabs/butler-sos/commit/68dcb157cdd5dab2e3b7df66f1547a89ae05a9f7))
* cut the partial-write count from the reason without a backtracking regex ([08e1981](https://github.com/ptarmiganlabs/butler-sos/commit/08e198111b3e235557d83c8ec1770c49a8fb518e)), closes [#1663](https://github.com/ptarmiganlabs/butler-sos/issues/1663)
* define the queue metrics schema once for all three queues ([e732085](https://github.com/ptarmiganlabs/butler-sos/commit/e732085f1ff9646860c46d8c8ff30ed7ee604532)), closes [#1556](https://github.com/ptarmiganlabs/butler-sos/issues/1556)
* move the healthcheck's default-port plan to module scope ([6f52b01](https://github.com/ptarmiganlabs/butler-sos/commit/6f52b0180f83df87ab00f03073c267c71fb9f17b)), closes [#1553](https://github.com/ptarmiganlabs/butler-sos/issues/1553)
* name the log field types that keep their own text form ([e469211](https://github.com/ptarmiganlabs/butler-sos/commit/e4692111f13cb7f5d2adcf81d90d012bae7804ec))
* return config check results instead of printing them ([4ff2fca](https://github.com/ptarmiganlabs/butler-sos/commit/4ff2fca3461605936f565b85ae9e6417c177e220))
* split verifyAppConfig into one function per check ([d830ee1](https://github.com/ptarmiganlabs/butler-sos/commit/d830ee16f9a3bc66cda21347aaa7d2064d3aeed6)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)
* write every log line through one formatter ([3eadef1](https://github.com/ptarmiganlabs/butler-sos/commit/3eadef1ea3d1cd0fdd59085efa78eecfdf5790d2))


### Documentation

* add WinSW's MIT notice to the third-party notices ([a8f1d31](https://github.com/ptarmiganlabs/butler-sos/commit/a8f1d313fc6de2b0c4d613559a2f190327cd30af))
* explain --check-config and --on-invalid-config ([42965a0](https://github.com/ptarmiganlabs/butler-sos/commit/42965a0ffba676eb3834af847a03378b87784937))
* explain how InfluxDB v1 partial writes are logged ([163d5b6](https://github.com/ptarmiganlabs/butler-sos/commit/163d5b651f84933ae51f529358c00dca000f91c9))
* explain how to read a config file error ([33ae5be](https://github.com/ptarmiganlabs/butler-sos/commit/33ae5be4d4b6a566fe4bfd05b02d8436f2d65fd1)), closes [#1656](https://github.com/ptarmiganlabs/butler-sos/issues/1656)
* explain the bounds on interval settings ([c9c1706](https://github.com/ptarmiganlabs/butler-sos/commit/c9c1706cb52e1f2e6c08e294c82553568e69317f))
* explain the complete third-party notices ([e7207f9](https://github.com/ptarmiganlabs/butler-sos/commit/e7207f9fd76bae803e17abaf48d7de4bb2ae1552))
* explain the Docker log folder and the healthcheck that follows the config ([ca4394c](https://github.com/ptarmiganlabs/butler-sos/commit/ca4394c7ad41ddabe69e8514c9c14567b9b6da96))
* explain the fixed docker-compose example configs ([48c2434](https://github.com/ptarmiganlabs/butler-sos/commit/48c2434e51396606f5f8e146292bb6a18787797a))
* explain the restored server tags on InfluxDB v2 session data ([2b44e15](https://github.com/ptarmiganlabs/butler-sos/commit/2b44e15c47a9f117ef43d9a835c774538f22a8fd))
* show the InfluxDB 1.12 wording of a partial write ([beccf6f](https://github.com/ptarmiganlabs/butler-sos/commit/beccf6fbc81004c4edd2afff58b7e33fd2593813))

## [15.3.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.2.0...butler-sos-v15.3.0) (2026-11-21)


### Features

* let an extension write through Butler SOS's outputs once its services are up ([699dedf](https://github.com/ptarmiganlabs/butler-sos/commit/699dedf07ed217867ca0ec65b1932de795569097)), closes [#1649](https://github.com/ptarmiganlabs/butler-sos/issues/1649)


### Miscellaneous

* check the step after startup in the extension canary ([e77731b](https://github.com/ptarmiganlabs/butler-sos/commit/e77731b7a60a819467308d3eadc7de9ca7cbd38a)), closes [#1649](https://github.com/ptarmiganlabs/butler-sos/issues/1649)

## [15.2.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.1.3...butler-sos-v15.2.0) (2026-11-20)


### Features

* add --port to the session monitor, and give advice that works without a config file ([9d466e8](https://github.com/ptarmiganlabs/butler-sos/commit/9d466e8f93a9d3625a5c1d6b4f53396eb2eeb7a9))
* add a build-time extension point for variant builds ([1785d50](https://github.com/ptarmiganlabs/butler-sos/commit/1785d5013d08978fa09897ccf0b25dd4d49fcd65))
* add QSEoW session monitor with live view ([80962dd](https://github.com/ptarmiganlabs/butler-sos/commit/80962dd73c1795a587b8064f0083cf9e3128d4af))
* add the Ptarmigan Labs logo to the session monitor ([ac30d7c](https://github.com/ptarmiganlabs/butler-sos/commit/ac30d7ceb8e37ffcc39b7d274a3fc5059b34564f))
* let the session monitor end proxy sessions from the page with --allow-session-delete ([2250d7f](https://github.com/ptarmiganlabs/butler-sos/commit/2250d7fdb7d27af1bde41b4cce092458bb174b51))
* show each slot bucket's highest count since the session monitor started ([6d1a033](https://github.com/ptarmiganlabs/butler-sos/commit/6d1a0331b2c6ef0a7cdaa12aedf54c2ebc657e9d))
* start the session monitor with no configuration on a Sense server ([af91f6b](https://github.com/ptarmiganlabs/butler-sos/commit/af91f6bf9b803fe7ebd829a9a9fb949b04cd9678))


### Bug Fixes

* avoid false refusals and stale MQTT rows after outages and restarts ([4a49362](https://github.com/ptarmiganlabs/butler-sos/commit/4a49362fce3c58db2feb9bfef26fb610cb4bb860))
* avoid MQTT identity clashes and held webhook connections ([f29af4d](https://github.com/ptarmiganlabs/butler-sos/commit/f29af4d438f33206a84cb0d98a07f4dc55d816d0))
* call a session monitor slot a slot, and say it isn't a licence ([2fa64df](https://github.com/ptarmiganlabs/butler-sos/commit/2fa64dfa6fe9fc3dde7f6409b9853b1a2a54321c))
* close the remaining review gaps in the session monitor ([19fe445](https://github.com/ptarmiganlabs/butler-sos/commit/19fe445ff49d9e83f2fe8d892f4462c7132e63bb))
* **deps:** update @fastify/static to 10.1.10 for patched glob ([6915e81](https://github.com/ptarmiganlabs/butler-sos/commit/6915e81f759bcb2214d5995531d0558cff2cdcb0))
* **deps:** update fast-uri to 3.1.9 ([da2fead](https://github.com/ptarmiganlabs/butler-sos/commit/da2fead290cbdddb0c8e2104ab246ed55c52d4a9))
* don't take sessions on new proxies or from licence outages for refused ([3d9b06b](https://github.com/ptarmiganlabs/butler-sos/commit/3d9b06b3a56f81add5cc6e04fc7761673993ec6f))
* end a session on the proxy where the monitor last saw it ([5fcce88](https://github.com/ptarmiganlabs/butler-sos/commit/5fcce8860ac2e6d39d9886a519263dd50df9957f))
* explain that a session in use keeps its slot ([d738ac0](https://github.com/ptarmiganlabs/butler-sos/commit/d738ac094b3cb6e12d483213e75413ee185d3eb3))
* harden the session monitor after review ([cfa9c66](https://github.com/ptarmiganlabs/butler-sos/commit/cfa9c66cfcfea1b90a4573cb0789a18d43b7cec6))
* keep the open-session list out of the session monitor's MQTT user state ([ca17f12](https://github.com/ptarmiganlabs/butler-sos/commit/ca17f12db441747d1453769e411b356a4b73f883))
* keep the session monitor's layout inside the screen at laptop widths ([796d52b](https://github.com/ptarmiganlabs/butler-sos/commit/796d52b2b1597cd9f01179ad05d3008fd573369b))
* keep the session monitor's web page from stopping or bloating the monitor ([adb63ee](https://github.com/ptarmiganlabs/butler-sos/commit/adb63eeb95985507ce9e152d43f8d0b71a63741a))
* keep the simulated demo site from growing when left running ([0336916](https://github.com/ptarmiganlabs/butler-sos/commit/0336916acdca5672ad0f4b0740c0f9e789a06bfb))
* lay out the session monitor's Live feed help as readable sentences ([ba6450e](https://github.com/ptarmiganlabs/butler-sos/commit/ba6450ed07b46d787dbef3d8c2f48e16b0a2e239))
* let Ctrl+C stop the session monitor at once ([84f1de8](https://github.com/ptarmiganlabs/butler-sos/commit/84f1de8799358a5f1e92f08383c3308abc72a84a))
* list every open session for ending, not only those on the capped timeline ([4724dc0](https://github.com/ptarmiganlabs/butler-sos/commit/4724dc0ff1e1949e020524dbe2b8ed0fa1b57e32))
* make active user filters obvious in the session monitor ([4fcfa43](https://github.com/ptarmiganlabs/butler-sos/commit/4fcfa436340b5363206d5d262ae3c99c7ff24074))
* make the session monitor robust to odd names and proxy outages ([e3027f1](https://github.com/ptarmiganlabs/butler-sos/commit/e3027f12a308440fe6378ea089329862352bae12))
* make the simulated site renew slots like Sense does ([0373745](https://github.com/ptarmiganlabs/butler-sos/commit/03737450e1b53fdfd70ff45a195c5f9d755dceed))
* notice ended sessions on working proxies while another is down ([abd775f](https://github.com/ptarmiganlabs/butler-sos/commit/abd775fdd5154bcfd47bf5fc2e84c2b30c8a239d))
* put an IPv6 address in brackets in the session monitor's page address ([5f109ab](https://github.com/ptarmiganlabs/butler-sos/commit/5f109ab37b91a445212366fecb46c9fcbaf4959f))
* read relative certificate paths in a session monitor config file from its own folder ([297f74a](https://github.com/ptarmiganlabs/butler-sos/commit/297f74ae70ae1f48d96e343754af6b3034af4fe1))
* read the Sense host name from Host.cfg in more encodings ([ab55652](https://github.com/ptarmiganlabs/butler-sos/commit/ab556527a27dcaa9b7bc8a508fc685bdbc1deb1e))
* refuse a session monitor config file that was named but is missing ([ad6546d](https://github.com/ptarmiganlabs/butler-sos/commit/ad6546daa26141e8de5d58de001442ebee07f051))
* show and use one up-to-date location for each session the page can end ([00717da](https://github.com/ptarmiganlabs/butler-sos/commit/00717da8199a70c757dc5e8f5b9884371282b94e))
* show every session monitor startup failure before its window closes ([c3ef97f](https://github.com/ptarmiganlabs/butler-sos/commit/c3ef97f55b7d84deddd5259d800a3a13f609b603))
* show slot counts as unknown until licences have been read once ([7782e35](https://github.com/ptarmiganlabs/butler-sos/commit/7782e356c5a7a587af3ff978aa92caa0f7ef94f1))


### Miscellaneous

* accept a variant build's version headline in the Windows release smoke test ([3903c22](https://github.com/ptarmiganlabs/butler-sos/commit/3903c22ec95be5abae41021b30da29d3aa0f3037))
* build the Docker image only for Butler SOS releases ([09139d0](https://github.com/ptarmiganlabs/butler-sos/commit/09139d0bea3cd749364fd0ffca665cd7cb9ec775))
* build the session monitor into a single executable ([1863555](https://github.com/ptarmiganlabs/butler-sos/commit/186355542f1aa25f362518db4475cf4f09d316f4))
* bump the session monitor to 0.2.0 ([dc8aead](https://github.com/ptarmiganlabs/butler-sos/commit/dc8aead23dc717356f0acaf0fb57a64ca58afe34))
* bump the session monitor to 0.3.0 ([2f6f5b5](https://github.com/ptarmiganlabs/butler-sos/commit/2f6f5b547f1676000face76f2be80f16473edd8d))
* bump the session monitor to 0.4.0 ([7e38199](https://github.com/ptarmiganlabs/butler-sos/commit/7e38199d863484433493b5b23644f71a211d22d6))
* canary the extensions override in packaged binaries ([f37b305](https://github.com/ptarmiganlabs/butler-sos/commit/f37b305dfb8e230710ad9362124d521ab6a88dca))
* define the esbuild bundle and postject inject steps once, in scripts/bundle.mjs ([e61b891](https://github.com/ptarmiganlabs/butler-sos/commit/e61b8916a52ce918f9b5b29a24151bf1c42137a9))
* **deps:** bump follow-redirects from 1.16.1 to 1.16.3 ([7636ce0](https://github.com/ptarmiganlabs/butler-sos/commit/7636ce0b594a91071e3ccd51b6927c368ef4c361))
* **deps:** bump follow-redirects from 1.16.1 to 1.16.3 ([5f3f1bc](https://github.com/ptarmiganlabs/butler-sos/commit/5f3f1bc393f10c6d3fbffdabb0b05dfbb25b8509))
* **deps:** bump systeminformation from 5.33.1 to 5.33.16 ([5081aae](https://github.com/ptarmiganlabs/butler-sos/commit/5081aaee98e82452a26ebef73a616bf98bda6ff9))
* **deps:** bump systeminformation from 5.33.1 to 5.33.16 ([5ccc73e](https://github.com/ptarmiganlabs/butler-sos/commit/5ccc73e906ea1119c781ff9e5956f64bf78d80b4))
* **deps:** override vulnerable glob and minimatch in dev tooling ([4ffddcb](https://github.com/ptarmiganlabs/butler-sos/commit/4ffddcb4f2d37ff1d3e637d09d34a4d68baaff88))
* fail the session monitor release when Apple rejects notarisation ([aacdee2](https://github.com/ptarmiganlabs/butler-sos/commit/aacdee2604ba729fd83042978157b9cb8b1aaf05))
* guard the extension point's boundary in lint and at commit time ([3a757cc](https://github.com/ptarmiganlabs/butler-sos/commit/3a757ccb43e6f373c993bad927479d1a82583c3c))
* ignore every release archive, not only the Windows one ([d099c88](https://github.com/ptarmiganlabs/butler-sos/commit/d099c888e0ab2915f294e186e31126890689d288))
* keep jest out of tools/ ([7b7eeed](https://github.com/ptarmiganlabs/butler-sos/commit/7b7eeed437fad4bac1936c217e3d115fc34b4423))
* let the macOS session monitor build run, and keep its signing credentials from it ([15043c1](https://github.com/ptarmiganlabs/butler-sos/commit/15043c199bc2007a7e27e77e83af3a38c9dc61d0))
* make the slot-peak test fail if peaks move during a failed licence read ([d1923ad](https://github.com/ptarmiganlabs/butler-sos/commit/d1923ade7fd6636157422b019d612436aed52d8d))
* pin the diagram's narrow security policy and the page's own ([95aa5fa](https://github.com/ptarmiganlabs/butler-sos/commit/95aa5fa0fd07a6ef472b90e945d305d812f10a5a))
* release the session monitor as signed binaries ([001d931](https://github.com/ptarmiganlabs/butler-sos/commit/001d931b2f79da831fe8d28b51a8c0e1530ac01e))
* say in session monitor release notes to verify the unzipped program ([e430dd8](https://github.com/ptarmiganlabs/butler-sos/commit/e430dd823eb90a40e8033718fe3cd6f1a56cbee3))
* stop the local and insider Windows builds when the SEA blob step fails ([5708151](https://github.com/ptarmiganlabs/butler-sos/commit/5708151e2d1ca0eafcbcfb8681a6ca4f2e6db2e9))


### Refactoring

* read the session monitor's page files from the binary once ([d765474](https://github.com/ptarmiganlabs/butler-sos/commit/d7654743056fb343102c0e6263275734bbec7861))


### Documentation

* add a diagram of how the session monitor works ([39aaa30](https://github.com/ptarmiganlabs/butler-sos/commit/39aaa301a7b230fb7dee4f122bc5647cd0bb64c2))
* add a portrait cut of the session monitor diagram for narrow columns ([d525bde](https://github.com/ptarmiganlabs/butler-sos/commit/d525bdedbaa81f99f357f156c23f5e5c7b356b7b))
* add sponsor section to README ([730cde5](https://github.com/ptarmiganlabs/butler-sos/commit/730cde538a3bba9bc6b50b242ba2c139242a403a))
* describe the session monitor's download-and-run quick start ([3650fce](https://github.com/ptarmiganlabs/butler-sos/commit/3650fce7fce58b11e1c711b2cea40375b416aebf))
* explain the session monitor's testing-only session ending ([b9db94f](https://github.com/ptarmiganlabs/butler-sos/commit/b9db94fc173afb358c6ea64c82638bc374ed9ab1))
* link the session limit blog post from the session monitor README ([db4f982](https://github.com/ptarmiganlabs/butler-sos/commit/db4f982ae107363ff9dbbf71d381b6e0aa7759ca))
* link the session monitor video from its README ([73baa11](https://github.com/ptarmiganlabs/butler-sos/commit/73baa110494bf1867cb92f0bdeb713882f6c9ee1))
* mark the session monitor diagram's intervals as defaults, and the webhook as JSON ([f47b46b](https://github.com/ptarmiganlabs/butler-sos/commit/f47b46b578c93ede8bfa7340cf8b4cab345bfd51))
* point the session monitor's quick start at its 0.2.0 release ([f9793d6](https://github.com/ptarmiganlabs/butler-sos/commit/f9793d6ce531069de95321579f0fec48378a15c2))
* point the session monitor's quick start at its 0.4.0 release ([9f8153b](https://github.com/ptarmiganlabs/butler-sos/commit/9f8153b75920cb07ed450955a7b672fb73218759))
* say that a relative certDir is relative to the session monitor's config file ([e63c450](https://github.com/ptarmiganlabs/butler-sos/commit/e63c450f105dbec3930df9551501c1f40bc625b5))
* say the session monitor keeps everything in memory, not only a half hour ([ac35e43](https://github.com/ptarmiganlabs/butler-sos/commit/ac35e43f9126d2b9589bcf6c30f83a48106764be))
* say the session monitor's attestation is checked on the unzipped program ([04180a9](https://github.com/ptarmiganlabs/butler-sos/commit/04180a9e86fb3b172504d239134272547bbcb328))
* say the session monitor's hourly clean-up never frees a slot early ([9f1d608](https://github.com/ptarmiganlabs/butler-sos/commit/9f1d608aafbc748859c33597222baf79b089362a))
* say which Sense version the clean-up measurement was made on ([e7447d8](https://github.com/ptarmiganlabs/butler-sos/commit/e7447d8d50a3ede7e67ae7f102ada749aee1e920))
* tidy the session monitor README's closing sections ([706bc7a](https://github.com/ptarmiganlabs/butler-sos/commit/706bc7ae66c2252b4ec15ca13694bb062c695772))

## [15.1.3](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.1.2...butler-sos-v15.1.3) (2026-10-24)


### Bug Fixes

* **deps:** build the Docker image on Node 24.22.1, for its security fixes ([7ae3788](https://github.com/ptarmiganlabs/butler-sos/commit/7ae3788537d2611a6c67ce2ea44ebbe0df849e8a))


### Miscellaneous

* allow LadybugDB's install script in gitnexus:install ([de6347d](https://github.com/ptarmiganlabs/butler-sos/commit/de6347d6b3567d09685f040794ed32de6e85c587))
* bump pinned GitNexus to 1.6.12 ([96c3f6c](https://github.com/ptarmiganlabs/butler-sos/commit/96c3f6c7d8431a36894394fd8be87b61b71fc1ca))
* **deps-dev:** bump markdown-it from 14.3.2 to 14.3.3 ([d6bd7ea](https://github.com/ptarmiganlabs/butler-sos/commit/d6bd7ea5010f15cb5ceb75279a78e44edc2cac89))
* **deps-dev:** bump markdown-it from 14.3.2 to 14.3.3 ([a344020](https://github.com/ptarmiganlabs/butler-sos/commit/a34402027832373fa89d8d7dc172eae41ae93723))
* **deps:** bump follow-redirects from 1.16.0 to 1.16.1 ([b406830](https://github.com/ptarmiganlabs/butler-sos/commit/b4068308472afb0f12baa6d4eac82c2ef1c5131a))
* **deps:** bump follow-redirects from 1.16.0 to 1.16.1 ([03b620c](https://github.com/ptarmiganlabs/butler-sos/commit/03b620c9ab38e6bdc237015e9efaef2565c81b73))
* **deps:** clear the high-severity npm audit findings ([f42d334](https://github.com/ptarmiganlabs/butler-sos/commit/f42d334ae90b39115e0739e09ec97b074a02fcb3))
* move the GitNexus area skills to 1.6.12's layout ([b3c4bfc](https://github.com/ptarmiganlabs/butler-sos/commit/b3c4bfc09b63c850d5356d0bdfb99d2249b824c2))


### Documentation

* format the Node 24.22.1 note with Prettier ([2a17bec](https://github.com/ptarmiganlabs/butler-sos/commit/2a17bec30d77819038d3606c430a5efc9846ebbd))
* narrow the Node 24.22.1 note to the eight blocked emSign intermediates ([ba7419d](https://github.com/ptarmiganlabs/butler-sos/commit/ba7419d20501832e154f908f25a0dbe9610aca05))
* stage the doc-site note for the Node 24.22.1 Docker image ([f0d3c6a](https://github.com/ptarmiganlabs/butler-sos/commit/f0d3c6a536e68d42a7571f3b63fe4efb47e3053e))
* treat an empty certificate check as inconclusive ([ed53cd1](https://github.com/ptarmiganlabs/butler-sos/commit/ed53cd197e9565125a94b4f91af471d87c6b5def))

## [15.1.2](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.1.1...butler-sos-v15.1.2) (2026-10-19)


### Bug Fixes

* accept Audit.qs 0.6.x in Butler SOS 15.x ([e26e1d0](https://github.com/ptarmiganlabs/butler-sos/commit/e26e1d010dccc2ab9fdccc71239efb0bd2960843))
* count failed v1 user-event queue-metrics writes ([121617c](https://github.com/ptarmiganlabs/butler-sos/commit/121617c76303d1657e5e5a4ee68ca8163616dc11)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* count failed v2 health, session and user-event writes once ([d51e00d](https://github.com/ptarmiganlabs/butler-sos/commit/d51e00d9cef88b59570ff04cafddde85c48c56f0)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* decide colour from the stream, not FORCE_COLOR, in the config error ([950b7d6](https://github.com/ptarmiganlabs/butler-sos/commit/950b7d68f8ef5a4890a43565fe9f1ed02ddb7608))
* do not write a failed short last chunk again unchanged ([ce90bc9](https://github.com/ptarmiganlabs/butler-sos/commit/ce90bc9741be2b7d54bd9dd6f17577d9dc2ec31d)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* honour an HTTP-date Retry-After from the InfluxDB v2 client ([892fe9f](https://github.com/ptarmiganlabs/butler-sos/commit/892fe9fd5cd773f469aa1d06b8875aea27e55533)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* keep failed chunks apart so a failed single point is not retried ([59b4e54](https://github.com/ptarmiganlabs/butler-sos/commit/59b4e54ba7165da2af579cec2262485d5e3576f3)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* keep point timestamps unique when the clock is set back ([a5c5871](https://github.com/ptarmiganlabs/butler-sos/commit/a5c587151033bf1d14080a655eb92edd7f30bae6)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* keep stack traces out of error log lines in Docker ([797b36a](https://github.com/ptarmiganlabs/butler-sos/commit/797b36ab7c16faaf1da0edd5dc710934f03d1667))
* keep the original error name on a failed batch write ([6755b41](https://github.com/ptarmiganlabs/butler-sos/commit/6755b41d72c0776585063b7a9ca414b4d496af52)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* name Butler-SOS.logDirectory when the log folder cannot be used ([20106bd](https://github.com/ptarmiganlabs/butler-sos/commit/20106bdadd7b6cb4e6df02ae6cb8d0d23e4a3b02))
* name the full path when the config file does not exist ([50e8127](https://github.com/ptarmiganlabs/butler-sos/commit/50e81276e42e4032fc7060066a1d02da660c2445))
* quote a config path with spaces in the npm hint ([a5ae2d1](https://github.com/ptarmiganlabs/butler-sos/commit/a5ae2d1b49fc30d5da55f34fb148572067e6f2f0))
* quote backslashes in the npm hint on macOS and Linux ([d9148f6](https://github.com/ptarmiganlabs/butler-sos/commit/d9148f6f535767de4e88eeb64fb4568c82b3ba0c))
* report failed InfluxDB v2 writes of full batches ([9851a4a](https://github.com/ptarmiganlabs/butler-sos/commit/9851a4ab465585f9ca9ad0b4a1d1eca430d95e3c)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* retry InfluxDB writes on 429 and 503, and stop if they persist ([b3ab5bc](https://github.com/ptarmiganlabs/butler-sos/commit/b3ab5bca3b1e0b7494d1cf5a78afa619b4c4ce52)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* retry only failed InfluxDB writes, and stop when InfluxDB is unreachable ([e6bebd3](https://github.com/ptarmiganlabs/butler-sos/commit/e6bebd3e9cbdafc7a56558482174cbcb56cec5cf)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* retry temporary DNS and routing failures before giving up a batch ([0b073a8](https://github.com/ptarmiganlabs/butler-sos/commit/0b073a8b84f975dfedf4234248daf40149158aa6)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* say why Butler SOS does not start when no config file is given ([de987f3](https://github.com/ptarmiganlabs/butler-sos/commit/de987f37ab475d17ba4b51da40d2d0d61c7a589a))
* timestamp InfluxDB points once, before the first write attempt ([affe40c](https://github.com/ptarmiganlabs/butler-sos/commit/affe40cd4a0c50e2239837b675a4fe209d82a034)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)
* use a placeholder in the npm hint for Windows paths with $ or % ([5345610](https://github.com/ptarmiganlabs/butler-sos/commit/5345610ba2de34679475ede64977aff0c9cba5aa))
* write InfluxDB v2 session snapshots in batches ([aa384ea](https://github.com/ptarmiganlabs/butler-sos/commit/aa384ea4c5ecb1890b00c790ff8dbadbcad1f984)), closes [#1524](https://github.com/ptarmiganlabs/butler-sos/issues/1524)


### Miscellaneous

* accept the sprintf-js advisory in the OSV scan until 2026-11-30 ([d5c7dff](https://github.com/ptarmiganlabs/butler-sos/commit/d5c7dff80f3e144ffe87ceae75cd33c6f951fcc5))


### Refactoring

* import node:path in the shared directory helper ([72650e6](https://github.com/ptarmiganlabs/butler-sos/commit/72650e62c58a999ea5e5ae4d88134497bd75efa4))
* keep the transient HTTP statuses in a Set ([c228364](https://github.com/ptarmiganlabs/butler-sos/commit/c228364fc15a750c92e393c4e7e206d9fcf9299b))
* resolve log and crash dump folders with one shared helper ([5649cbc](https://github.com/ptarmiganlabs/butler-sos/commit/5649cbc0a6582dd84131d0bdc4fd175a8041fbf6))
* split the progressive batch writer to cut its complexity ([6c1a3b0](https://github.com/ptarmiganlabs/butler-sos/commit/6c1a3b05e88645a8ff9b63a5e75b48831283a3a7))


### Documentation

* mark the error tracking staging page as migrated ([d42b585](https://github.com/ptarmiganlabs/butler-sos/commit/d42b5853fdc09a17697a3661e9420214d3bc5061)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)
* quote the startup error as packaged and Docker runs print it ([efe4f45](https://github.com/ptarmiganlabs/butler-sos/commit/efe4f45205b33146ce735d39f2062a44ca098117))
* remove the insiders deploy and log-monitor documentation ([64c840b](https://github.com/ptarmiganlabs/butler-sos/commit/64c840b2553d77654ca1e304e3a54bf5d4f7d8e3))
* say how the InfluxDB retry changes reach audit events ([1bf1d8f](https://github.com/ptarmiganlabs/butler-sos/commit/1bf1d8f8fe364fe25c9617ac03dae28f5bfd625b))

## [15.1.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.1.0...butler-sos-v15.1.1) (2026-10-16)


### Bug Fixes

* attest Windows provenance only when it names the built commit ([0589080](https://github.com/ptarmiganlabs/butler-sos/commit/05890803a414e7b3528b1c0fd96e6197e4c11cbe))
* build the Docker image on a base with a patched libpcre2 ([6f71ebc](https://github.com/ptarmiganlabs/butler-sos/commit/6f71ebca6e8fc388fad99b978629953ed5b8e239))
* build the Docker runtime stage on plain Debian ([dc0fcbd](https://github.com/ptarmiganlabs/butler-sos/commit/dc0fcbd3d9466fe842f91ddcbc8b5eefda28c9c8))
* compare the Windows signer's name exactly ([ce5e2aa](https://github.com/ptarmiganlabs/butler-sos/commit/ce5e2aac4ae628c4e17c0a8ed082014fb25c1286))
* harden the Windows release jobs found in review ([af35b2f](https://github.com/ptarmiganlabs/butler-sos/commit/af35b2f16b407716598c7861c4228cbd64bc0986))
* keep the Node.js license notices in the Docker image ([d453f84](https://github.com/ptarmiganlabs/butler-sos/commit/d453f84fa422093876f9380b122c3c82657ee664))
* log each day's final error totals once, whichever path ends the day ([685bf8f](https://github.com/ptarmiganlabs/butler-sos/commit/685bf8fe386587ddbdf54912b0a8912638be44cb)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)
* log the running error summary at most once a minute ([67e091c](https://github.com/ptarmiganlabs/butler-sos/commit/67e091cc36331d5e5f7dd9ba61a17567228011ff)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)
* never log the running error summary twice within a minute ([07ed2d5](https://github.com/ptarmiganlabs/butler-sos/commit/07ed2d5c5232d382a864070b20765452052696e5)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)
* remove npm from the Docker runtime image ([c7f8bea](https://github.com/ptarmiganlabs/butler-sos/commit/c7f8bea6a6771c48cdd593e8dc616b47c2a3472a))
* sign the Windows binary through Azure Artifact Signing ([ec4c45d](https://github.com/ptarmiganlabs/butler-sos/commit/ec4c45d20ed18cb3a51042ddf7b9f28179d67497))
* stop error tracker from tracking its own InfluxDB write failures ([c718a2b](https://github.com/ptarmiganlabs/butler-sos/commit/c718a2bdbbae6d86d204d2c3ab33bf68c519c912)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)


### Miscellaneous

* accept the perl-base findings in the release image scan until 2026-11-30 ([9090ae1](https://github.com/ptarmiganlabs/butler-sos/commit/9090ae1abc6cccddacadad8c94b7ef3e7515a321))
* **deps-dev:** update http-cache-semantics to 4.3.0 ([fc33bfb](https://github.com/ptarmiganlabs/butler-sos/commit/fc33bfbb4ae5403c1dc5e7585cc72b41faa86a94))
* **deps:** bump handlebars from 4.7.9 to 4.7.10 ([2dff326](https://github.com/ptarmiganlabs/butler-sos/commit/2dff3269dd807c8021c9a4803d82688b23fe7768))
* ignore Node major updates for the Docker base image ([d739b4a](https://github.com/ptarmiganlabs/butler-sos/commit/d739b4aa7b3727d3eb45ff076ea3e2906a0085a3))
* keep published releases published when release jobs re-run ([f867f17](https://github.com/ptarmiganlabs/butler-sos/commit/f867f170ecc558203c218ee48f46b9591e0fa1e1))
* move the macOS release and insiders builds to GitHub-hosted runners ([3b29357](https://github.com/ptarmiganlabs/butler-sos/commit/3b29357bf8448f53c6582fe53c9dd35ee01c4a23))
* pin the Docker base images by exact version tag ([2644595](https://github.com/ptarmiganlabs/butler-sos/commit/26445956c56c6ab7e8587c7c2e56bea5bce40581))
* run the macOS signing jobs in the release-signing environment ([4aba393](https://github.com/ptarmiganlabs/butler-sos/commit/4aba393c1764f84b0c9cd3d50a72bc5c3bdc9893))
* tag each release when release-please creates its draft ([76662e4](https://github.com/ptarmiganlabs/butler-sos/commit/76662e4e06be5a99106aaff6f4596551f2572f22))
* update release-please-action to v5.0.0 ([cc997de](https://github.com/ptarmiganlabs/butler-sos/commit/cc997dea4a8bdcdf1e26f87b5b8d180b519debf3))


### Refactoring

* move failed-write tracking out of writeToInfluxWithRetry ([7a5446b](https://github.com/ptarmiganlabs/butler-sos/commit/7a5446be7364a86aa1970ac2901cd3a502041e9e)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)
* track a failed InfluxDB write once, after the retry loop ([ee7a9b5](https://github.com/ptarmiganlabs/butler-sos/commit/ee7a9b5c48524aa19e3c556b5a09b5cc3e9c4d1c)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)


### Documentation

* describe how releases are tagged and published ([2df7295](https://github.com/ptarmiganlabs/butler-sos/commit/2df7295e6e6832fff0dcdb3daa7670c29f8affd1))
* describe how the macOS binaries are built and signed ([9a0d577](https://github.com/ptarmiganlabs/butler-sos/commit/9a0d577aefb9a54ae10364b9f1eb77d10ddeb15a))
* describe how the Windows binary is signed ([72dc1fe](https://github.com/ptarmiganlabs/butler-sos/commit/72dc1fea56ae48ad8825d7dbb7545ba0da539f0a))
* describe when the last running error summary is written ([d359752](https://github.com/ptarmiganlabs/butler-sos/commit/d359752a0427a54d51afb18fbdf805dc50a1de56)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)
* give the base-image update its own staging page ([d223fbf](https://github.com/ptarmiganlabs/butler-sos/commit/d223fbf40e312004a7181604fea2f332592b5070))
* stage error-tracking changes for the doc site ([df4e2a6](https://github.com/ptarmiganlabs/butler-sos/commit/df4e2a6fbd4fa2ae8ff177d4df85f703a4e4b31c)), closes [#1522](https://github.com/ptarmiganlabs/butler-sos/issues/1522)

## [15.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.1...butler-sos-v15.1.0) (2026-10-07)


### Features

* Add AI-generated wiki explaining the Butler SOS codebase ([2f5430c](https://github.com/ptarmiganlabs/butler-sos/commit/2f5430cd29cc16844b054109bc1ccd24382445c9))
* Add initial documentation and configuration files for Butler SOS OpenWiki ([d0a3b6f](https://github.com/ptarmiganlabs/butler-sos/commit/d0a3b6fbdaf9e97978de7a61a2e62bfdc12c8a84))
* **audit:** enhance rate limit feature of audit API, incl of for rate limit violations ([b0ee993](https://github.com/ptarmiganlabs/butler-sos/commit/b0ee9931781ebd6863c38b3d0482cb2d3114dac5))
* Improve error handling for InfluxDB v2 ([ae01582](https://github.com/ptarmiganlabs/butler-sos/commit/ae01582c9e27cc58a857d5030a181ea3f2eb20a0))
* make the Node.js metrics endpoint host and port configurable ([5ecc731](https://github.com/ptarmiganlabs/butler-sos/commit/5ecc7314c489a75ac4b63182b9fcfe164b9df994))


### Bug Fixes

* accept Audit.qs 0.5.x in Butler SOS 15.x ([887e217](https://github.com/ptarmiganlabs/butler-sos/commit/887e217a1b5778de3924ff336fa79d140601b1f7))
* accept fractional crop geometry from zoomed browsers ([a51fed6](https://github.com/ptarmiganlabs/butler-sos/commit/a51fed6013f545060881720151cab0a0756f478e))
* accept fractional ttlSeconds in screenshot session cache ([0d40ecd](https://github.com/ptarmiganlabs/butler-sos/commit/0d40ecdf4c87627df72bc0b1b875cee974aefc0e))
* accept null crop and deep table scroll offsets on screenshot events ([d8bb185](https://github.com/ptarmiganlabs/butler-sos/commit/d8bb185e6accc7041c6f4ea2de66468a15112b17))
* add logging for DNS lookup failures in host-utils ([60b230f](https://github.com/ptarmiganlabs/butler-sos/commit/60b230f0c197779eb2c14ea59c9814e1bb552390))
* address CodeQL and SonarCloud findings on the new CI and test code ([4c29c59](https://github.com/ptarmiganlabs/butler-sos/commit/4c29c59ddb55209e594d61935170c9ee2f08ae66))
* close three credential-disclosure gaps found in review ([a0a7853](https://github.com/ptarmiganlabs/butler-sos/commit/a0a78539514f54dc07387b17a867bf09a79579ee))
* correct and bound screenshot session cache TTL handling ([9171061](https://github.com/ptarmiganlabs/butler-sos/commit/917106103f7658439c6b2bf5db109ab9db240c80))
* correct the hook's diagnostics and restore argument passthrough ([e29ea8d](https://github.com/ptarmiganlabs/butler-sos/commit/e29ea8df4d371b37f9f8479d493e11c7e4a954f9))
* correct two JSDoc tags flagged by eslint-plugin-jsdoc 63.3.3 ([2cdf734](https://github.com/ptarmiganlabs/butler-sos/commit/2cdf73431b6a3b26de0d461256eabf062dfc3920))
* **deps:** resolve 16 of 17 high advisories in fastify, axios, js-yaml and transitive deps ([64e929c](https://github.com/ptarmiganlabs/butler-sos/commit/64e929ce84625f71a2d17291a68b9822667c7d2c))
* **deps:** resolve security advisories and declare undeclared dependencies ([ad6c6de](https://github.com/ptarmiganlabs/butler-sos/commit/ad6c6de8695e5e1a639fdd1778a19449b5937907))
* keep the Sonar token out of the test step's environment ([fb28a1c](https://github.com/ptarmiganlabs/butler-sos/commit/fb28a1c74b8f79f2fe8864074f72ea53d935147a))
* let stderr drain before the wrapper exits ([f023147](https://github.com/ptarmiganlabs/butler-sos/commit/f02314704cc310d370e0a2df3435eb67540d9fad))
* lock the build-time postject dependency and harden the OSV workflow ([636bb75](https://github.com/ptarmiganlabs/butler-sos/commit/636bb752eacef95dcd91e19dd90369c87b5ad2a0))
* log unhandled promise rejections instead of discarding them ([da9d1b9](https://github.com/ptarmiganlabs/butler-sos/commit/da9d1b91ba8f77e9ca67e48e4a21cfb78b376bb2))
* mask all credentials in the config visualisation UI ([6d8db7f](https://github.com/ptarmiganlabs/butler-sos/commit/6d8db7fb470ad657a75e09838bef04fbdff0639a))
* refine the screenshot size limit for 16-bit and interlaced images ([10c2b18](https://github.com/ptarmiganlabs/butler-sos/commit/10c2b18fb180afdce57ce9a55518d144d87d3c79))
* refuse PNGs with an extreme chunk count before decoding them ([3784103](https://github.com/ptarmiganlabs/butler-sos/commit/37841034cae5d78fd786a99acdd74a246fc6b51f))
* refuse PNGs with an invalid palette before decoding them ([d50aab7](https://github.com/ptarmiganlabs/butler-sos/commit/d50aab7db585c92b927fd4f28a2599df7d253855))
* refuse to decode oversized or malformed screenshots ([cd8e727](https://github.com/ptarmiganlabs/butler-sos/commit/cd8e7271f136ce9ff853235bf1bd1bd4d35e907f))
* reject and clamp out-of-range screenshot session cache TTLs ([13bc34d](https://github.com/ptarmiganlabs/butler-sos/commit/13bc34d3301c584acf0e0fc5f126c4d8643441d4))
* resolve the four deferred P2 audit findings ([7935d83](https://github.com/ptarmiganlabs/butler-sos/commit/7935d83f0845077bff6818950621bf15f7c12076))
* restore Docker image publishing and close the ncu supply-chain path ([de8ff7c](https://github.com/ptarmiganlabs/butler-sos/commit/de8ff7cbf33da80de1cb3c0b55ed3e8885735c3a))
* restrict appNames host validation to IPv4 ([ecc2253](https://github.com/ptarmiganlabs/butler-sos/commit/ecc2253245b3b6cc17d4224302abf650ef5d1b8e))
* security and stability audit remediation ([bf234d9](https://github.com/ptarmiganlabs/butler-sos/commit/bf234d9d37c99cd193094aa3f6091f113e276cdc))
* start cleanly when optional config lists are left empty ([ee1aff1](https://github.com/ptarmiganlabs/butler-sos/commit/ee1aff103a2eee6733a05b2adb8fb5549023ab68))
* stop the GitNexus hook installing packages on demand ([da0f6da](https://github.com/ptarmiganlabs/butler-sos/commit/da0f6da58d056d5def736b6cb52a429584aa10bd))
* stop writing screenshot debug images at every log level ([6b75771](https://github.com/ptarmiganlabs/butler-sos/commit/6b75771b7e6a818b33c1c3cde036b4fc5a05d4d4))
* trim partial rows on screenshots of colour-coded Sense tables ([d9070e6](https://github.com/ptarmiganlabs/butler-sos/commit/d9070e615896d49952e5919bf7535f720046c66e))
* validate screenshot crop geometry from the browser extension ([c03ea36](https://github.com/ptarmiganlabs/butler-sos/commit/c03ea36e9f552f29bc4cc0ed494071aa0ae185bb))


### Miscellaneous

* add mocked dns.lookup tests for hostname resolution path ([ed28d2b](https://github.com/ptarmiganlabs/butler-sos/commit/ed28d2bbeb31fd14ad163a802fffefe9c3dfba66))
* add the missing audit-ci config so deps:audit can run ([bd08281](https://github.com/ptarmiganlabs/butler-sos/commit/bd08281a1577db97babb8c169b61cfcdfc8b5938))
* automate GitNexus index freshness, backfill doc-site staging for [#1439](https://github.com/ptarmiganlabs/butler-sos/issues/1439) ([32cf454](https://github.com/ptarmiganlabs/butler-sos/commit/32cf45429a688c46c47fece90b8475b84a6c372f))
* bump pinned GitNexus to 1.6.9 ([c85998e](https://github.com/ptarmiganlabs/butler-sos/commit/c85998e1a670c0d7e8683ccf2b7544f0f6c2bb77))
* cache npm downloads in the build jobs ([c741f2c](https://github.com/ptarmiganlabs/butler-sos/commit/c741f2c12f55284e1fd64e4690e1020cfc5ec867))
* close out most open medium code-scanning alerts and CI housekeeping ([077386e](https://github.com/ptarmiganlabs/butler-sos/commit/077386e7c0db2e6f19bb509230f6a8d774473189))
* close out the open medium code-scanning alerts and CI housekeeping ([a0b3a09](https://github.com/ptarmiganlabs/butler-sos/commit/a0b3a09b7284015e52c3e69a742c08b74aa9a8ad))
* close three gaps in the GitNexus guard tests ([29f7442](https://github.com/ptarmiganlabs/butler-sos/commit/29f7442c85a625be64e76120a932c2a0a738ef1d))
* cover the grid-line brightness fallback and the blue channel ([9c8d968](https://github.com/ptarmiganlabs/butler-sos/commit/9c8d9688181762a5da9d4a5b8dc5a04438cf868d))
* **deps-dev:** bump npm-check-updates from 22.2.9 to 23.0.1 ([b114520](https://github.com/ptarmiganlabs/butler-sos/commit/b114520db7e0c79633e13fbbc8b6ffd2edb80c0d))
* **deps-dev:** remove the unused typescript dependency ([a6b5a84](https://github.com/ptarmiganlabs/butler-sos/commit/a6b5a84a6ddce7cf6c87469d61791055aa7984d8))
* **deps:** bump 20 dependencies to latest minor/patch ([eff55fc](https://github.com/ptarmiganlabs/butler-sos/commit/eff55fc821873e7c5173783d90c0a02199745295))
* **deps:** bump config from 4.4.2 to 5.0.0 ([5583361](https://github.com/ptarmiganlabs/butler-sos/commit/55833617af41ef7743df36b7948c0fdf6e317cb4))
* **deps:** bump fastify-plugin from 5.1.0 to 6.0.0 ([494d5ad](https://github.com/ptarmiganlabs/butler-sos/commit/494d5addb9d2198213435f0e6763bd190c501344))
* **deps:** resolve three of the four held-back major updates ([8805453](https://github.com/ptarmiganlabs/butler-sos/commit/88054537c93cdf4d3117431295db2dc112d61f9c))
* give SonarCloud a coverage report to read ([3536a4f](https://github.com/ptarmiganlabs/butler-sos/commit/3536a4f621edb89a2690d835fcd282f4e37ba545))
* guard the schema-walk path helpers against prototype pollution ([b977a0a](https://github.com/ptarmiganlabs/butler-sos/commit/b977a0a0cbf093e3dfa3a2336a10345bdb15c72f))
* keep the GitNexus index fresh with git hooks ([11512dd](https://github.com/ptarmiganlabs/butler-sos/commit/11512dd1d2762e44364be1737f9084a08265e01f))
* make the SonarCloud coverage gate real, plus CI and test-coverage cleanup ([64f090a](https://github.com/ptarmiganlabs/butler-sos/commit/64f090ab74034c3f4cfa774e24e4c5c3d15dacc5))
* regenerate GitNexus skill files for 1.6.9 ([8931be9](https://github.com/ptarmiganlabs/butler-sos/commit/8931be95ca3435355c13b7d57b57f5bbff10a45e))
* remove dead commented-out MQTT notification steps ([77285a6](https://github.com/ptarmiganlabs/butler-sos/commit/77285a6766a4e2322050e63459bcfb7a18291374))
* run lint, tests and dependency audit in CI ([f4656ae](https://github.com/ptarmiganlabs/butler-sos/commit/f4656aed9b71ce7ac9d5e7b6b0a488e78b0a9445))
* update @fastify/rate-limit and js-yaml dependencies ([50988fa](https://github.com/ptarmiganlabs/butler-sos/commit/50988fa6292a44bcb69ce7c4302f075f15ca810a))
* update @types/node to version 26.1.0 in package.json and package-lock.json ([65e3f7f](https://github.com/ptarmiganlabs/butler-sos/commit/65e3f7fe2b17f5d4980d0017a30a0dcaece3f2f2))
* update dependencies and fix associated tests ([98a377f](https://github.com/ptarmiganlabs/butler-sos/commit/98a377fe361c2b47f5bbb6b268c1d8fed742b414))
* update dependencies in package.json ([0c855b3](https://github.com/ptarmiganlabs/butler-sos/commit/0c855b3313a183f85d0dd1ef4c3a63818124d149))
* upgrade gh-aw to v0.85.0 to fix workflow template injection ([9ff63e2](https://github.com/ptarmiganlabs/butler-sos/commit/9ff63e20434eaddfeb5a543c57c9b3791ffa9b09))


### Refactoring

* Centralize event publishing to enabled destinations ([b9838d0](https://github.com/ptarmiganlabs/butler-sos/commit/b9838d0da6bd46d20d21b1d21ec25def19d3bad4))
* define the pinned GitNexus version in one place ([7111f8c](https://github.com/ptarmiganlabs/butler-sos/commit/7111f8cc6e236e4cf92310a823ae75ed5bdded40))
* Improve startup validation of hosts specified in config  file ([1523e4d](https://github.com/ptarmiganlabs/butler-sos/commit/1523e4de21feab2a83367b30ff0273c2a0057ada))
* Improve validation of incoming user event UDP messages ([e9d8847](https://github.com/ptarmiganlabs/butler-sos/commit/e9d88474b0e0f2bd5940140bac088eca2586cb27))
* simplify DNS check during startup ([a0b303d](https://github.com/ptarmiganlabs/butler-sos/commit/a0b303d2cd4d873b480e1e381c96b89da13d9314))


### Documentation

* collapse duplicated agent instructions into single sources of truth ([5b36d54](https://github.com/ptarmiganlabs/butler-sos/commit/5b36d54598151c8c4cbb0d0f8658b7ab1c4630e1))
* describe the GitNexus wrapper in the file that now owns the subject ([3cc7255](https://github.com/ptarmiganlabs/butler-sos/commit/3cc7255658e1478f6b4fb97830edde24296e3047))
* keep the API token off the command line in the manual connection check ([e764c72](https://github.com/ptarmiganlabs/butler-sos/commit/e764c72779f123c1cb9157692f5d6be289036102))
* require a claude/ prefix on agent-created branch names ([25c6b21](https://github.com/ptarmiganlabs/butler-sos/commit/25c6b219719aab5f2fa6f16ceeeb18870ea5b21d))
* require agents to stop before committing and to group commits by topic ([3030794](https://github.com/ptarmiganlabs/butler-sos/commit/3030794adc3fc7459c52be8635f2ee9211c70824))
* require doc-site staging content for user-visible changes ([05dcddb](https://github.com/ptarmiganlabs/butler-sos/commit/05dcddb61becdaa59e0224b7d90058352a13ba4f))
* require up-front clarifying questions when the goal is ambiguous ([17a15a9](https://github.com/ptarmiganlabs/butler-sos/commit/17a15a930f8477249fa3f72e128e60da811e7936))
* restore two rules lost in the de-duplication, scope two others ([f36c366](https://github.com/ptarmiganlabs/butler-sos/commit/f36c366198426a594220804ef54fd6bc664a1991))
* say when the screenshot size warning is logged ([ccde57c](https://github.com/ptarmiganlabs/butler-sos/commit/ccde57c7db6f09ceef386a991bfc9e635ddf68b5))
* stage doc-site content for the non-zero startup exit code ([c007baa](https://github.com/ptarmiganlabs/butler-sos/commit/c007baa877be69385b86b48f6cfe21a9faac2b84))
* stage doc-site content for the Prometheus Node.js metrics endpoint ([71c40fc](https://github.com/ptarmiganlabs/butler-sos/commit/71c40fc7978ae9f8b6bc345ec1418814466ffd0c))
* stage doc-site content for the screenshot debug image change ([0e1fa39](https://github.com/ptarmiganlabs/butler-sos/commit/0e1fa398dca0877cc029dbe54c4cfa57a2229ec5))
* stage doc-site content for the wider config visualisation masking ([8c49ecd](https://github.com/ptarmiganlabs/butler-sos/commit/8c49ecd5854892bdad3507023c89a2054b602709))

## [15.0.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.1) (2026-06-09)


### Bug Fixes

* remove redundant esbuild install step from CI workflows ([b95417e](https://github.com/ptarmiganlabs/butler-sos/commit/b95417edd3813f0030cc6261ec01f02caaaf6f9b))
* update Audit.qs version range for Butler SOS 15.0.0 compatibility ([4385677](https://github.com/ptarmiganlabs/butler-sos/commit/43856771fa404d686b218a739c2b90096ace5723))


### Miscellaneous

* update dependencies to latest versions ([fbc02f5](https://github.com/ptarmiganlabs/butler-sos/commit/fbc02f588f2e5369dfaedeedb8e49bd0710309da))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-24)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* update insiders-build workflow to prevent execution on release commits ([eaa0b2c](https://github.com/ptarmiganlabs/butler-sos/commit/eaa0b2cc0dc6484dbc16b2c2a0e9849929101671))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([6cd6391](https://github.com/ptarmiganlabs/butler-sos/commit/6cd6391aec8931d01923d543b44e2700987bf74f))
* **master:** release butler-sos 15.0.0 ([9f0a6da](https://github.com/ptarmiganlabs/butler-sos/commit/9f0a6da159b5a18321044c16a2efc673564dc857))
* **master:** release butler-sos 15.0.0 ([8a1ea23](https://github.com/ptarmiganlabs/butler-sos/commit/8a1ea23b89584c96643c50ea02f213262527af84))
* **master:** release butler-sos 15.0.0 ([66aaf26](https://github.com/ptarmiganlabs/butler-sos/commit/66aaf2690b682a7ee45a4454c6347809d69f06aa))
* **master:** release butler-sos 15.0.0 ([d076ac2](https://github.com/ptarmiganlabs/butler-sos/commit/d076ac2883511cb6991e486dbf0278731bdd6c34))
* **master:** release butler-sos 15.0.0 ([c52b720](https://github.com/ptarmiganlabs/butler-sos/commit/c52b7200a5200b2410ce0f7bda554b8d5c07ab8b))
* **master:** release butler-sos 15.0.0 ([46fea8a](https://github.com/ptarmiganlabs/butler-sos/commit/46fea8a8e92886a76b5b7cd86951bf87de193b2b))
* **master:** release butler-sos 15.0.0 ([26dd570](https://github.com/ptarmiganlabs/butler-sos/commit/26dd5707ea92fb55e3f939bd86342d3a8d52f4d5))
* **master:** release butler-sos 15.0.0 ([626c9d3](https://github.com/ptarmiganlabs/butler-sos/commit/626c9d313b15ef4bf4dcf9e39df0faa6a746f246))
* **master:** release butler-sos 15.0.0 ([ccabe38](https://github.com/ptarmiganlabs/butler-sos/commit/ccabe38d38d71f621d0f55733e2ba70eaa829356))
* **master:** release butler-sos 15.0.0 ([9ff91b6](https://github.com/ptarmiganlabs/butler-sos/commit/9ff91b643dfb4bf0ef0eb2002da78db03fcc51ba))
* **master:** release butler-sos 15.0.0 ([7a288ea](https://github.com/ptarmiganlabs/butler-sos/commit/7a288ea8be74ebabc8d2543e57cc5683a20bd9fe))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-24)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([8a1ea23](https://github.com/ptarmiganlabs/butler-sos/commit/8a1ea23b89584c96643c50ea02f213262527af84))
* **master:** release butler-sos 15.0.0 ([66aaf26](https://github.com/ptarmiganlabs/butler-sos/commit/66aaf2690b682a7ee45a4454c6347809d69f06aa))
* **master:** release butler-sos 15.0.0 ([d076ac2](https://github.com/ptarmiganlabs/butler-sos/commit/d076ac2883511cb6991e486dbf0278731bdd6c34))
* **master:** release butler-sos 15.0.0 ([c52b720](https://github.com/ptarmiganlabs/butler-sos/commit/c52b7200a5200b2410ce0f7bda554b8d5c07ab8b))
* **master:** release butler-sos 15.0.0 ([46fea8a](https://github.com/ptarmiganlabs/butler-sos/commit/46fea8a8e92886a76b5b7cd86951bf87de193b2b))
* **master:** release butler-sos 15.0.0 ([26dd570](https://github.com/ptarmiganlabs/butler-sos/commit/26dd5707ea92fb55e3f939bd86342d3a8d52f4d5))
* **master:** release butler-sos 15.0.0 ([626c9d3](https://github.com/ptarmiganlabs/butler-sos/commit/626c9d313b15ef4bf4dcf9e39df0faa6a746f246))
* **master:** release butler-sos 15.0.0 ([ccabe38](https://github.com/ptarmiganlabs/butler-sos/commit/ccabe38d38d71f621d0f55733e2ba70eaa829356))
* **master:** release butler-sos 15.0.0 ([9ff91b6](https://github.com/ptarmiganlabs/butler-sos/commit/9ff91b643dfb4bf0ef0eb2002da78db03fcc51ba))
* **master:** release butler-sos 15.0.0 ([7a288ea](https://github.com/ptarmiganlabs/butler-sos/commit/7a288ea8be74ebabc8d2543e57cc5683a20bd9fe))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-24)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([d076ac2](https://github.com/ptarmiganlabs/butler-sos/commit/d076ac2883511cb6991e486dbf0278731bdd6c34))
* **master:** release butler-sos 15.0.0 ([c52b720](https://github.com/ptarmiganlabs/butler-sos/commit/c52b7200a5200b2410ce0f7bda554b8d5c07ab8b))
* **master:** release butler-sos 15.0.0 ([46fea8a](https://github.com/ptarmiganlabs/butler-sos/commit/46fea8a8e92886a76b5b7cd86951bf87de193b2b))
* **master:** release butler-sos 15.0.0 ([26dd570](https://github.com/ptarmiganlabs/butler-sos/commit/26dd5707ea92fb55e3f939bd86342d3a8d52f4d5))
* **master:** release butler-sos 15.0.0 ([626c9d3](https://github.com/ptarmiganlabs/butler-sos/commit/626c9d313b15ef4bf4dcf9e39df0faa6a746f246))
* **master:** release butler-sos 15.0.0 ([ccabe38](https://github.com/ptarmiganlabs/butler-sos/commit/ccabe38d38d71f621d0f55733e2ba70eaa829356))
* **master:** release butler-sos 15.0.0 ([9ff91b6](https://github.com/ptarmiganlabs/butler-sos/commit/9ff91b643dfb4bf0ef0eb2002da78db03fcc51ba))
* **master:** release butler-sos 15.0.0 ([7a288ea](https://github.com/ptarmiganlabs/butler-sos/commit/7a288ea8be74ebabc8d2543e57cc5683a20bd9fe))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-24)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([46fea8a](https://github.com/ptarmiganlabs/butler-sos/commit/46fea8a8e92886a76b5b7cd86951bf87de193b2b))
* **master:** release butler-sos 15.0.0 ([26dd570](https://github.com/ptarmiganlabs/butler-sos/commit/26dd5707ea92fb55e3f939bd86342d3a8d52f4d5))
* **master:** release butler-sos 15.0.0 ([626c9d3](https://github.com/ptarmiganlabs/butler-sos/commit/626c9d313b15ef4bf4dcf9e39df0faa6a746f246))
* **master:** release butler-sos 15.0.0 ([ccabe38](https://github.com/ptarmiganlabs/butler-sos/commit/ccabe38d38d71f621d0f55733e2ba70eaa829356))
* **master:** release butler-sos 15.0.0 ([9ff91b6](https://github.com/ptarmiganlabs/butler-sos/commit/9ff91b643dfb4bf0ef0eb2002da78db03fcc51ba))
* **master:** release butler-sos 15.0.0 ([7a288ea](https://github.com/ptarmiganlabs/butler-sos/commit/7a288ea8be74ebabc8d2543e57cc5683a20bd9fe))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-24)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([626c9d3](https://github.com/ptarmiganlabs/butler-sos/commit/626c9d313b15ef4bf4dcf9e39df0faa6a746f246))
* **master:** release butler-sos 15.0.0 ([ccabe38](https://github.com/ptarmiganlabs/butler-sos/commit/ccabe38d38d71f621d0f55733e2ba70eaa829356))
* **master:** release butler-sos 15.0.0 ([9ff91b6](https://github.com/ptarmiganlabs/butler-sos/commit/9ff91b643dfb4bf0ef0eb2002da78db03fcc51ba))
* **master:** release butler-sos 15.0.0 ([7a288ea](https://github.com/ptarmiganlabs/butler-sos/commit/7a288ea8be74ebabc8d2543e57cc5683a20bd9fe))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-24)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([9ff91b6](https://github.com/ptarmiganlabs/butler-sos/commit/9ff91b643dfb4bf0ef0eb2002da78db03fcc51ba))
* **master:** release butler-sos 15.0.0 ([7a288ea](https://github.com/ptarmiganlabs/butler-sos/commit/7a288ea8be74ebabc8d2543e57cc5683a20bd9fe))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([1be0677](https://github.com/ptarmiganlabs/butler-sos/commit/1be0677aef06840f44c70ef554bc1dbc748649d7))
* **master:** release butler-sos 15.0.0 ([4eb505b](https://github.com/ptarmiganlabs/butler-sos/commit/4eb505b857082ba65232749b447e92904f4b1043))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([5a67815](https://github.com/ptarmiganlabs/butler-sos/commit/5a678158d43b632b266aa583a6b5c40f0e10190d))
* **master:** release butler-sos 15.0.0 ([2a15481](https://github.com/ptarmiganlabs/butler-sos/commit/2a1548116577f1a6337c4762eb4b1dd2b1e77694))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docker-image-build:** enhance input handling and disable debug context dumps ([53ebadd](https://github.com/ptarmiganlabs/butler-sos/commit/53ebaddfac512075cd3445c35980f52518a1a45d))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* escape dots in semver regex and use double quotes for env var echoes ([d0f6060](https://github.com/ptarmiganlabs/butler-sos/commit/d0f6060a844a650131f693509758dcf465fcaf74))
* **insider-build-win:** remove ./config staging dir after zipping ([542b715](https://github.com/ptarmiganlabs/butler-sos/commit/542b71565f2e4c0e0b68be20374e30e021802344))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([4b1b939](https://github.com/ptarmiganlabs/butler-sos/commit/4b1b939664d8cf21c1a59f7f9c9e5a2bad76a23a))
* **master:** release butler-sos 15.0.0 ([534605b](https://github.com/ptarmiganlabs/butler-sos/commit/534605b89bc485b60ceb14ee065320f029fe1975))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* **insider-build-win:** comment out signing process for review ([e02770f](https://github.com/ptarmiganlabs/butler-sos/commit/e02770f1a4e88d5bbbf85f75910183d40a5892bd))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docker-image-build:** enhance input handling and disable debug context dumps ([53ebadd](https://github.com/ptarmiganlabs/butler-sos/commit/53ebaddfac512075cd3445c35980f52518a1a45d))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* escape dots in semver regex and use double quotes for env var echoes ([d0f6060](https://github.com/ptarmiganlabs/butler-sos/commit/d0f6060a844a650131f693509758dcf465fcaf74))
* **insider-build-win:** remove ./config staging dir after zipping ([542b715](https://github.com/ptarmiganlabs/butler-sos/commit/542b71565f2e4c0e0b68be20374e30e021802344))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* SHA mismatch, add set -e to macOS script, and add Windows error handling ([1340dce](https://github.com/ptarmiganlabs/butler-sos/commit/1340dceade6d307403acffee52bfb7e1eeed5695))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([31d7a90](https://github.com/ptarmiganlabs/butler-sos/commit/31d7a904a6a5d628920fa8c611f662754701c2a7))
* **master:** release butler-sos 15.0.0 ([5542f64](https://github.com/ptarmiganlabs/butler-sos/commit/5542f64ad6f3c4f8afadc876f9f207046a038f4e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* improve build scripts for Windows, macOS, and Linux; streamline artifact creation process ([bc9feb3](https://github.com/ptarmiganlabs/butler-sos/commit/bc9feb362481d7066a4a17ea19e8abae57a103c8))
* **insider-build-win:** comment out signing process for review ([e02770f](https://github.com/ptarmiganlabs/butler-sos/commit/e02770f1a4e88d5bbbf85f75910183d40a5892bd))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* **docker-image-build:** enhance input handling and disable debug context dumps ([53ebadd](https://github.com/ptarmiganlabs/butler-sos/commit/53ebaddfac512075cd3445c35980f52518a1a45d))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* escape dots in semver regex and use double quotes for env var echoes ([d0f6060](https://github.com/ptarmiganlabs/butler-sos/commit/d0f6060a844a650131f693509758dcf465fcaf74))
* **insider-build-win:** remove ./config staging dir after zipping ([542b715](https://github.com/ptarmiganlabs/butler-sos/commit/542b71565f2e4c0e0b68be20374e30e021802344))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* SHA mismatch, add set -e to macOS script, and add Windows error handling ([1340dce](https://github.com/ptarmiganlabs/butler-sos/commit/1340dceade6d307403acffee52bfb7e1eeed5695))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* update Trivy vulnerability scanner to version 0.36.0 ([2757d11](https://github.com/ptarmiganlabs/butler-sos/commit/2757d1133f4736347e09a8f2406f655ebf1387ac))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* add restrictive permissionsto workflow files for improved workflow security ([081f604](https://github.com/ptarmiganlabs/butler-sos/commit/081f6049b24de13162f5be149d78e5b7961b5637))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([92f2490](https://github.com/ptarmiganlabs/butler-sos/commit/92f2490601d8e0c7d8bba16c3b5ecad80b286bab))
* **master:** release butler-sos 15.0.0 ([9452084](https://github.com/ptarmiganlabs/butler-sos/commit/9452084febd45b708b39cc6a6d096bc9eb4eb565))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* improve build scripts for Windows, macOS, and Linux; streamline artifact creation process ([bc9feb3](https://github.com/ptarmiganlabs/butler-sos/commit/bc9feb362481d7066a4a17ea19e8abae57a103c8))
* **insider-build-win:** comment out signing process for review ([e02770f](https://github.com/ptarmiganlabs/butler-sos/commit/e02770f1a4e88d5bbbf85f75910183d40a5892bd))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))
* track failed polls from Qlik Sense servers to InfluxDB ([e91be03](https://github.com/ptarmiganlabs/butler-sos/commit/e91be03c97003bc66e090cb2315ee61ddc1c9f27))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* address reviewer feedback on writePointsToInfluxV2 JSDoc and test cleanup ([6796888](https://github.com/ptarmiganlabs/butler-sos/commit/67968885acc1fe274a28e79a610276f2a8796044))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* disable default tracking of failed polls in InfluxDB ([7307a8f](https://github.com/ptarmiganlabs/butler-sos/commit/7307a8f457d744936962e9558c508354bbe4f2ad))
* **docker-image-build:** enhance input handling and disable debug context dumps ([53ebadd](https://github.com/ptarmiganlabs/butler-sos/commit/53ebaddfac512075cd3445c35980f52518a1a45d))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* escape dots in semver regex and use double quotes for env var echoes ([d0f6060](https://github.com/ptarmiganlabs/butler-sos/commit/d0f6060a844a650131f693509758dcf465fcaf74))
* **insider-build-win:** remove ./config staging dir after zipping ([542b715](https://github.com/ptarmiganlabs/butler-sos/commit/542b71565f2e4c0e0b68be20374e30e021802344))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* SHA mismatch, add set -e to macOS script, and add Windows error handling ([1340dce](https://github.com/ptarmiganlabs/butler-sos/commit/1340dceade6d307403acffee52bfb7e1eeed5695))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* update Trivy vulnerability scanner to version 0.36.0 ([2757d11](https://github.com/ptarmiganlabs/butler-sos/commit/2757d1133f4736347e09a8f2406f655ebf1387ac))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* add restrictive permissionsto workflow files for improved workflow security ([081f604](https://github.com/ptarmiganlabs/butler-sos/commit/081f6049b24de13162f5be149d78e5b7961b5637))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([07b7843](https://github.com/ptarmiganlabs/butler-sos/commit/07b7843ef2341608ed61be78d76e605fe60ebc8b))
* **master:** release butler-sos 15.0.0 ([920752e](https://github.com/ptarmiganlabs/butler-sos/commit/920752e7f289d00b56982ec8cb8921493564c941))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* extract InfluxDB v2 write boilerplate into writePointsToInfluxV2 helper ([15a291b](https://github.com/ptarmiganlabs/butler-sos/commit/15a291bb4db1e8d2c6506d90313d109de61d6785))
* improve build scripts for Windows, macOS, and Linux; streamline artifact creation process ([bc9feb3](https://github.com/ptarmiganlabs/butler-sos/commit/bc9feb362481d7066a4a17ea19e8abae57a103c8))
* **insider-build-win:** comment out signing process for review ([e02770f](https://github.com/ptarmiganlabs/butler-sos/commit/e02770f1a4e88d5bbbf85f75910183d40a5892bd))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v15.0.0...butler-sos-v15.0.0) (2026-05-23)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))
* track failed polls from Qlik Sense servers to InfluxDB ([e91be03](https://github.com/ptarmiganlabs/butler-sos/commit/e91be03c97003bc66e090cb2315ee61ddc1c9f27))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* address reviewer feedback on writePointsToInfluxV2 JSDoc and test cleanup ([6796888](https://github.com/ptarmiganlabs/butler-sos/commit/67968885acc1fe274a28e79a610276f2a8796044))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* disable default tracking of failed polls in InfluxDB ([7307a8f](https://github.com/ptarmiganlabs/butler-sos/commit/7307a8f457d744936962e9558c508354bbe4f2ad))
* **docker-image-build:** enhance input handling and disable debug context dumps ([53ebadd](https://github.com/ptarmiganlabs/butler-sos/commit/53ebaddfac512075cd3445c35980f52518a1a45d))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* eliminate flaky globals tests by using stable mock references ([952b539](https://github.com/ptarmiganlabs/butler-sos/commit/952b5392b01f73753c7154c142840ed0cdb9fea4))
* escape dots in semver regex and use double quotes for env var echoes ([d0f6060](https://github.com/ptarmiganlabs/butler-sos/commit/d0f6060a844a650131f693509758dcf465fcaf74))
* **insider-build-win:** remove ./config staging dir after zipping ([542b715](https://github.com/ptarmiganlabs/butler-sos/commit/542b71565f2e4c0e0b68be20374e30e021802344))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* SHA mismatch, add set -e to macOS script, and add Windows error handling ([1340dce](https://github.com/ptarmiganlabs/butler-sos/commit/1340dceade6d307403acffee52bfb7e1eeed5695))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* update Trivy vulnerability scanner to version 0.36.0 ([2757d11](https://github.com/ptarmiganlabs/butler-sos/commit/2757d1133f4736347e09a8f2406f655ebf1387ac))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* add restrictive permissionsto workflow files for improved workflow security ([081f604](https://github.com/ptarmiganlabs/butler-sos/commit/081f6049b24de13162f5be149d78e5b7961b5637))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* clarify sleep test tolerance comment ([c0ba486](https://github.com/ptarmiganlabs/butler-sos/commit/c0ba486010ab4d1dc41892c335d589bbb3606a38))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **master:** release butler-sos 15.0.0 ([9c466f2](https://github.com/ptarmiganlabs/butler-sos/commit/9c466f2b97e35e190283bd0a5dbf147b316da169))
* **master:** release butler-sos 15.0.0 ([90e4b67](https://github.com/ptarmiganlabs/butler-sos/commit/90e4b674cc0076ee13e4870a0c60ab7be81b803b))
* **security:** Add standalone Zizmor workflow ([34ea6e4](https://github.com/ptarmiganlabs/butler-sos/commit/34ea6e42fecd6f58d8a54dc62cc1815cb2b08f96))
* **security:** Update Zizmor workflow to upload SARIF file ([0473ae7](https://github.com/ptarmiganlabs/butler-sos/commit/0473ae7d8a803ae22ac063e3eb0a06b53c16a30b))
* Tighten CI workflow security ([325f48a](https://github.com/ptarmiganlabs/butler-sos/commit/325f48a8c31c4d339f0ddcc01c7ce03607896a4d))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* extract InfluxDB v2 write boilerplate into writePointsToInfluxV2 helper ([15a291b](https://github.com/ptarmiganlabs/butler-sos/commit/15a291bb4db1e8d2c6506d90313d109de61d6785))
* improve build scripts for Windows, macOS, and Linux; streamline artifact creation process ([bc9feb3](https://github.com/ptarmiganlabs/butler-sos/commit/bc9feb362481d7066a4a17ea19e8abae57a103c8))
* **insider-build-win:** comment out signing process for review ([e02770f](https://github.com/ptarmiganlabs/butler-sos/commit/e02770f1a4e88d5bbbf85f75910183d40a5892bd))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [15.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v14.0.0...butler-sos-v15.0.0) (2026-05-22)


### ⚠ BREAKING CHANGES

* make Butler SOS handle events from Audit.qs Qlik Sense extension

### Features

* add source host validation for UDP endpoints ([95a67f2](https://github.com/ptarmiganlabs/butler-sos/commit/95a67f2e3991adbd8a2be0eb75680918d9b956d2))
* **audit:** add envelope validation for UUIDs and event types ([faa0920](https://github.com/ptarmiganlabs/butler-sos/commit/faa092075f78cd7af4fdcffce1d6f9f27d854d5e))
* **audit:** add logging for schema validation and payload errors ([29854c5](https://github.com/ptarmiganlabs/butler-sos/commit/29854c58a8805cb55c8456b42819fe9b887cdb4c))
* **audit:** check TLS version for  audit events API, warn if deprecated ([9671493](https://github.com/ptarmiganlabs/butler-sos/commit/9671493ad975c91f15d9dbb23080dd675035b6b8))
* **audit:** enhance logging for connection test success and failures ([8a80b13](https://github.com/ptarmiganlabs/butler-sos/commit/8a80b1352e9b005d91d5d45588568a13cf33d8d8))
* **audit:** enhance screenshot download functionality with redirect handling and host validation ([386dabf](https://github.com/ptarmiganlabs/butler-sos/commit/386dabf42f70c16e9122cafe6c06a9daefce26f5))
* **audit:** implement Audit.qs version compatibility checks and update documentation ([92480aa](https://github.com/ptarmiganlabs/butler-sos/commit/92480aa6373a64b52e872477498ae54e9995e510))
* **audit:** implement consistent response structure and codes ([c57d15f](https://github.com/ptarmiganlabs/butler-sos/commit/c57d15f5ecb141dc062a78c6222ea61dc8f5f25c))
* **audit:** implement HTTP rate limiting configuration and validation ([494a529](https://github.com/ptarmiganlabs/butler-sos/commit/494a52940c3fb792d6b43fbb087c11260aee539c))
* **audit:** implement SSRF protection with hostname allow-list for screenshot downloads ([d96e673](https://github.com/ptarmiganlabs/butler-sos/commit/d96e673bab5237ee418c94e795e8a1b1d5dff7e1))
* **audit:** implement verbose logging for audit events and enhance tests ([4a18df7](https://github.com/ptarmiganlabs/butler-sos/commit/4a18df757151d83cd685691da6a0fbf7e35858b8))
* **audit:** update audit events schema to include user ticket support and enhance session caching ([ad579d1](https://github.com/ptarmiganlabs/butler-sos/commit/ad579d196293d02a85e11858e9484ca20e0603ce))
* **audit:** update user ticket handling to derive virtual proxy from screenshot URL ([8921cd6](https://github.com/ptarmiganlabs/butler-sos/commit/8921cd63bd8cf36820381e601a2c1bcc05523c4a))
* make Butler SOS handle events from Audit.qs Qlik Sense extension ([d63cf97](https://github.com/ptarmiganlabs/butler-sos/commit/d63cf97ae4859c966acf392aa7aabc63d4736095))
* track failed polls from Qlik Sense servers to InfluxDB ([e91be03](https://github.com/ptarmiganlabs/butler-sos/commit/e91be03c97003bc66e090cb2315ee61ddc1c9f27))


### Bug Fixes

* address review feedback on UDP source validation ([b127825](https://github.com/ptarmiganlabs/butler-sos/commit/b127825909fa38ca46687575fc365b5e0fd3c9fa))
* address reviewer feedback on writePointsToInfluxV2 JSDoc and test cleanup ([6796888](https://github.com/ptarmiganlabs/butler-sos/commit/67968885acc1fe274a28e79a610276f2a8796044))
* **audit:** gate debug JSON.stringify behind isLevelEnabled check to avoid eager PII evaluation ([bca65d4](https://github.com/ptarmiganlabs/butler-sos/commit/bca65d421b29ccef4db0ec74aee8548a9c58d619))
* **audit:** refine CORS and headers handling for audit API ([1fca905](https://github.com/ptarmiganlabs/butler-sos/commit/1fca90586e27fc2cba6acd8758f16214e0907117))
* **audit:** update config schema to require 'destination' and 'tls' properties ([7960808](https://github.com/ptarmiganlabs/butler-sos/commit/79608083e76e68e2e716d32e99c22cc1d3fed8fd))
* **ci:** remove corrupted inline script from Windows build ([f999556](https://github.com/ptarmiganlabs/butler-sos/commit/f9995567514394e0e6e3fd11f8c080246a4a631a))
* **dependabot:** add cooldown to reduce supply-chain risk ([093360e](https://github.com/ptarmiganlabs/butler-sos/commit/093360ed21b8acb386643834afb3d62b50ecc88e))
* disable default tracking of failed polls in InfluxDB ([7307a8f](https://github.com/ptarmiganlabs/butler-sos/commit/7307a8f457d744936962e9558c508354bbe4f2ad))
* **docker-image-build:** enhance input handling and disable debug context dumps ([53ebadd](https://github.com/ptarmiganlabs/butler-sos/commit/53ebaddfac512075cd3445c35980f52518a1a45d))
* **docs:** update agent instruction files ([5ff9fce](https://github.com/ptarmiganlabs/butler-sos/commit/5ff9fce4aa72f23d021e07fb4c209f97ab0e8cd6))
* eliminate flaky globals tests by using stable mock references ([952b539](https://github.com/ptarmiganlabs/butler-sos/commit/952b5392b01f73753c7154c142840ed0cdb9fea4))
* escape dots in semver regex and use double quotes for env var echoes ([d0f6060](https://github.com/ptarmiganlabs/butler-sos/commit/d0f6060a844a650131f693509758dcf465fcaf74))
* **insider-build-win:** remove ./config staging dir after zipping ([542b715](https://github.com/ptarmiganlabs/butler-sos/commit/542b71565f2e4c0e0b68be20374e30e021802344))
* **insiders-build:** prevent template-injection in deploy step ([b67b69a](https://github.com/ptarmiganlabs/butler-sos/commit/b67b69ae6773d4c5964651bc0e35dd925ee689eb))
* parallel DNS resolution, early IP check, throttled reject logs for UDP handlers ([c5ab84d](https://github.com/ptarmiganlabs/butler-sos/commit/c5ab84dbe6db7359841e3d54958e5274795de6da))
* SHA mismatch, add set -e to macOS script, and add Windows error handling ([1340dce](https://github.com/ptarmiganlabs/butler-sos/commit/1340dceade6d307403acffee52bfb7e1eeed5695))
* **startup:** Log successful startup of rejected events tracking ([3825015](https://github.com/ptarmiganlabs/butler-sos/commit/382501560db5eca1c8d0b0fc854cb058ba3293e2))
* throttle missing-version warn state cleanup to once per minute ([a96d6b5](https://github.com/ptarmiganlabs/butler-sos/commit/a96d6b5c669738e74f88c814c1d16a733d173a8a))
* update Trivy vulnerability scanner to version 0.36.0 ([2757d11](https://github.com/ptarmiganlabs/butler-sos/commit/2757d1133f4736347e09a8f2406f655ebf1387ac))
* use callback-based publishAsync to capture broker-side MQTT errors; add broker-side error test ([9b86a0d](https://github.com/ptarmiganlabs/butler-sos/commit/9b86a0d29ab6a911f0234b78e5fc43bba8de1980))


### Miscellaneous

* add .gitkeep to docs/to-doc-site directory ([72a1439](https://github.com/ptarmiganlabs/butler-sos/commit/72a143965e8bfde60d2774a200bb67ecd5b3215a))
* add comprehensive tests for error-categorizer.js (getErrorCategory and getErrorMetadata) ([61fbbe5](https://github.com/ptarmiganlabs/butler-sos/commit/61fbbe56092a105dadc3fc900ec09b7e461f6570))
* add InfluxDB-writing paths and config gate tests for ErrorTracker; fix config-file-verify.js and docs ([bd48f94](https://github.com/ptarmiganlabs/butler-sos/commit/bd48f94eadd31f15ae4c43c2d3de2b61d8d8f738))
* add JSDoc for audit-events test helpers ([b0affe5](https://github.com/ptarmiganlabs/butler-sos/commit/b0affe5db6aa96f44ad459e360d11b717a68d64b))
* add restrictive permissionsto workflow files for improved workflow security ([081f604](https://github.com/ptarmiganlabs/butler-sos/commit/081f6049b24de13162f5be149d78e5b7961b5637))
* Add unit tests for tracking of error scenarios ([2ab6175](https://github.com/ptarmiganlabs/butler-sos/commit/2ab6175fd345e8808eb0012f7a70d01816ce75e5))
* clarify sleep test tolerance comment ([c0ba486](https://github.com/ptarmiganlabs/butler-sos/commit/c0ba486010ab4d1dc41892c335d589bbb3606a38))
* **deps:** update dependencies to latest versions ([1b989ba](https://github.com/ptarmiganlabs/butler-sos/commit/1b989baa2245fbbb55ee200b5b47d029bacde1b3))
* **deps:** update ESLint and related packages to latest versions ([429c1f1](https://github.com/ptarmiganlabs/butler-sos/commit/429c1f1a5fb13ce9c31873da416cf37488f0348e))
* **security:** Add standalone Zizmor workflow ([34ea6e4](https://github.com/ptarmiganlabs/butler-sos/commit/34ea6e42fecd6f58d8a54dc62cc1815cb2b08f96))
* **security:** Update Zizmor workflow to upload SARIF file ([0473ae7](https://github.com/ptarmiganlabs/butler-sos/commit/0473ae7d8a803ae22ac063e3eb0a06b53c16a30b))
* Tighten CI workflow security ([325f48a](https://github.com/ptarmiganlabs/butler-sos/commit/325f48a8c31c4d339f0ddcc01c7ce03607896a4d))
* update dependencies ([99cfb83](https://github.com/ptarmiganlabs/butler-sos/commit/99cfb8347d43c0d5dfc31e5fa21c2fcb8e8cfbaa))
* update dependencies and improve InfluxDB metrics handling ([18676a9](https://github.com/ptarmiganlabs/butler-sos/commit/18676a903d2c8611008037cb8bfc9b936f571a21))
* update package.json to add knip ([b3dec68](https://github.com/ptarmiganlabs/butler-sos/commit/b3dec68977146675e3f53dd145df61109343289d))


### Refactoring

* **ci:** extract build scripts to external files ([5ee8e74](https://github.com/ptarmiganlabs/butler-sos/commit/5ee8e740a52ed876e09943e805763c6125abb609))
* consolidate error tracking to be consistent across codebase ([d740287](https://github.com/ptarmiganlabs/butler-sos/commit/d740287d5d3f423af1fa0a8188985d84a588f519))
* enhance error tracking by including error objects in metrics ([7c1b7e3](https://github.com/ptarmiganlabs/butler-sos/commit/7c1b7e345caae837696d7058213bc16943c5fed1))
* extract createRejectThrottle to shared utility, add tests, prune stale map entries ([69bb8f5](https://github.com/ptarmiganlabs/butler-sos/commit/69bb8f5196c165fb7cf24de4d75e64cd166607de))
* extract InfluxDB v2 write boilerplate into writePointsToInfluxV2 helper ([15a291b](https://github.com/ptarmiganlabs/butler-sos/commit/15a291bb4db1e8d2c6506d90313d109de61d6785))
* improve build scripts for Windows, macOS, and Linux; streamline artifact creation process ([bc9feb3](https://github.com/ptarmiganlabs/butler-sos/commit/bc9feb362481d7066a4a17ea19e8abae57a103c8))
* **insider-build-win:** comment out signing process for review ([e02770f](https://github.com/ptarmiganlabs/butler-sos/commit/e02770f1a4e88d5bbbf85f75910183d40a5892bd))
* move error tracking configuration to a separate schema file ([3c029b8](https://github.com/ptarmiganlabs/butler-sos/commit/3c029b889f7490a8ff0576b558b8637409e3ca0b))
* update correlationId handling in audit events API and documentation ([4968e82](https://github.com/ptarmiganlabs/butler-sos/commit/4968e8247f320807b2522da6c98004b18d6cf3bb))


### Documentation

* add comprehensive security precautions documentation ([a0083ba](https://github.com/ptarmiganlabs/butler-sos/commit/a0083ba181b68252a83e00ba1cebf1169928565d))
* add detailed documentation for Audit Events API, including status codes, rate limiting, and crash dump feature ([784e682](https://github.com/ptarmiganlabs/butler-sos/commit/784e682780f5db3a399b051bcdf3f4048f68bf15))
* add TLS and CORS configuration documentation for audit events API ([0b6ab86](https://github.com/ptarmiganlabs/butler-sos/commit/0b6ab865d7a4071d5039649f5750a2c12abfd847))
* clarify gitnexus CLI alternatives and add PR 1345 doc-site summary ([7468a0f](https://github.com/ptarmiganlabs/butler-sos/commit/7468a0fbd16efce64fdc015904f4a734083b3c9c))
* update GitNexus project details and CLI command instructions in AGENTS.md and CLAUDE.md ([6571022](https://github.com/ptarmiganlabs/butler-sos/commit/6571022847bf7b2406e6e2e7c836b5d61eeb4394))
* update README to clarify InfluxDB configuration for metrics and audit events ([b3b2a05](https://github.com/ptarmiganlabs/butler-sos/commit/b3b2a0542a032b546b00350159560c27d744dbb7))

## [14.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v13.0.0...butler-sos-v14.0.0) (2025-12-09)

### ⚠ BREAKING CHANGES

* **events:** Add proper queue for incoming log and user events

### Features

* Enhance logging for incoming UDP log events ([02858c2](https://github.com/ptarmiganlabs/butler-sos/commit/02858c2ed3ce77cbf3c82dd1d0e137154a6b6feb))
* **events:** Add proper queue for incoming log and user events ([22fdc30](https://github.com/ptarmiganlabs/butler-sos/commit/22fdc30a5be9f33aa28ada0544fccd652e912202))
* **events:** Sanitize all incoming event data before using it ([e536f0e](https://github.com/ptarmiganlabs/butler-sos/commit/e536f0e18f406cbe7946efd6664c1b3994d2d326))


### Bug Fixes

* Not captured log events from QSEoW due to bug introduced in recent refactoring of the codebase ([b3db037](https://github.com/ptarmiganlabs/butler-sos/commit/b3db037be336631057905ac19ea3db5dfd6be034))


### Miscellaneous

* **deps:** update dependencies in package.json ([26ccb62](https://github.com/ptarmiganlabs/butler-sos/commit/26ccb629b8131b33dd2e6964a6ecf557d8b9bd9b))
* **deps:** Update dependencies to latest versions ([49195b9](https://github.com/ptarmiganlabs/butler-sos/commit/49195b906bfeac4221cccdc6e15d2d27cbb01700))
* **workflows:** update action versions in CI configuration files ([ad4f3e8](https://github.com/ptarmiganlabs/butler-sos/commit/ad4f3e8b1ccbf76ec38723f2b4d75a61d0732f56))

## [13.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v12.0.1...butler-sos-v13.0.0) (2025-09-29)


### ⚠ BREAKING CHANGES

* -c / --configfile option is now mandatory

### Features

* -c / --configfile option is now mandatory ([b5a3c91](https://github.com/ptarmiganlabs/butler-sos/commit/b5a3c9178f16819a399fe83cdafdef14fcdb349f))
* Add version info to description of the binary, shown when started with no command line options ([720a8db](https://github.com/ptarmiganlabs/butler-sos/commit/720a8db661d6ba7517c88df2c0839074d7362d6f))
* **build:** Inject git SHA and date into package.json for versioning in insidier's builds ([ffcc8ba](https://github.com/ptarmiganlabs/butler-sos/commit/ffcc8ba498a867a0080a171629052af524443b65))
* **telemetry:** Enhance telemetry messaging for user clarity and support ([8f05c3c](https://github.com/ptarmiganlabs/butler-sos/commit/8f05c3cd1f1a63be21d72c00fc8b891ca12fbf72))


### Bug Fixes

* **telemetry:** Make telemetry handling and error management more robust ([c03e92a](https://github.com/ptarmiganlabs/butler-sos/commit/c03e92ae04aafcf1acaeb27cffeea9fec5cec73f))


### Miscellaneous

* **deps:** update actions/checkout action to v5 ([27e77ab](https://github.com/ptarmiganlabs/butler-sos/commit/27e77abff03890dce19ca1e53745ee03472a6c8d))
* **deps:** update actions/checkout action to v5 ([b746fa4](https://github.com/ptarmiganlabs/butler-sos/commit/b746fa43f837a9bd4236bdd2c907d504bcc7ff8e))
* **deps:** update actions/download-artifact action to v5 ([9946680](https://github.com/ptarmiganlabs/butler-sos/commit/9946680e3000cd037d5ff04235ecfd57b32871f8))
* **deps:** update actions/download-artifact action to v5 ([43859ac](https://github.com/ptarmiganlabs/butler-sos/commit/43859ac1e3b7b4a607d3f5333803433537ea3312))
* **deps:** update actions/setup-node action to v5 ([a3d4270](https://github.com/ptarmiganlabs/butler-sos/commit/a3d42707f94389eb4fdbdc1f95ea11b995a920ed))
* **deps:** update actions/setup-node action to v5 ([43cd744](https://github.com/ptarmiganlabs/butler-sos/commit/43cd744a6d05e9e561c24290e94ba72f22a23e02))
* **deps:** update dependency eslint-plugin-jsdoc to v60.4.1 ([e158e57](https://github.com/ptarmiganlabs/butler-sos/commit/e158e573acd03889017a7d7e29288f3607a44992))
* **deps:** update dependency eslint-plugin-jsdoc to v60.4.1 ([5e6fe40](https://github.com/ptarmiganlabs/butler-sos/commit/5e6fe40d700898d59e7bdacd1b637bb02458053d))
* **deps:** update google/osv-scanner-action action to v2.2.2 ([76449d8](https://github.com/ptarmiganlabs/butler-sos/commit/76449d812fc0536aabf9118c8113de81b9f4a8d3))
* **deps:** update google/osv-scanner-action action to v2.2.2 ([46f22b3](https://github.com/ptarmiganlabs/butler-sos/commit/46f22b34fb54705314d28ba902ffa62447b23a1f))
* **deps:** update influxdb docker tag to v1.12.2 ([b1eee8d](https://github.com/ptarmiganlabs/butler-sos/commit/b1eee8d561f54156e664a19ecd99df5a6a75efb0))
* **deps:** update influxdb docker tag to v1.12.2 ([1798e11](https://github.com/ptarmiganlabs/butler-sos/commit/1798e11e8654fad90674835e840005dc73b15777))
* enhance CI/CD pipeline with improved monitoring of insider builds ([b3363e1](https://github.com/ptarmiganlabs/butler-sos/commit/b3363e1ac5316527a1578a14ad5ecfc3f48f0a58))
* update dependencies in package.json ([d48e98d](https://github.com/ptarmiganlabs/butler-sos/commit/d48e98d1a2ea93a1efcbbf929f4c320f86af4dc8))


### Refactoring

* improve and make error logging more consistent ([7137608](https://github.com/ptarmiganlabs/butler-sos/commit/71376082015bc1bd97ec66fcfbb76e1e178fa1a8))
* improve andf make error logging more consistent ([37a5bc3](https://github.com/ptarmiganlabs/butler-sos/commit/37a5bc3a422141c6863c52280d359eac67edd9e6))

## [12.0.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v12.0.0...butler-sos-v12.0.1) (2025-07-31)


### Bug Fixes

* load certificate files properly when running as pre-built binary ([d8a7027](https://github.com/ptarmiganlabs/butler-sos/commit/d8a702729ac4070ebba7ac0207824f470e37e096))
* load certificate files properly when running as pre-built binary ([e71b6b2](https://github.com/ptarmiganlabs/butler-sos/commit/e71b6b24b24bdef13e55ab2836dd9dc4a4019eb8))

## [12.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.1.0...butler-sos-v12.0.0) (2025-07-31)


### ⚠ BREAKING CHANGES

* Add new setting in YAML config file to disable retrieval of info about the host where Butler SOS is running.

### Features

* Add new setting in YAML config file  to disable retrieval of info about the host where Butler SOS is running. ([85add0c](https://github.com/ptarmiganlabs/butler-sos/commit/85add0c2240984eeb66d6653df7b3cd098aa4566))
* Add new setting in YAML config file to disable retrieval of info about the host where Butler SOS is running. ([cc1efde](https://github.com/ptarmiganlabs/butler-sos/commit/cc1efdedb9637fae55b8145a743388f2682c7e0d))
* Enhance build process and security measures ([fe5628b](https://github.com/ptarmiganlabs/butler-sos/commit/fe5628bc4668ded52f2f2d2ae0f41d66e9bf23ca))


### Bug Fixes

* **deps:** update dependency mqtt to v5.14.0 ([d0ea578](https://github.com/ptarmiganlabs/butler-sos/commit/d0ea578f3f0c961dcfb29826533e39dad6a3cdc3))
* **deps:** update dependency mqtt to v5.14.0 ([fb4b474](https://github.com/ptarmiganlabs/butler-sos/commit/fb4b474d46d0ae28f06db79e04725fc8e0f9f74f))
* Enhance Docker architecture logging in mainScript for better clarity on environment ([989e3a4](https://github.com/ptarmiganlabs/butler-sos/commit/989e3a4273a93e8162b93fb2ea31ae66a06d06cd))
* Improve input validation in getFormattedTime and enhance logging in messageEventHandler ([1a22e46](https://github.com/ptarmiganlabs/butler-sos/commit/1a22e46b3667fd7f3266e256c933d35e8bbd281b))
* Only verify settings in YAML config file if the setting's associated feature is enabled ([8f50c5d](https://github.com/ptarmiganlabs/butler-sos/commit/8f50c5df0eb0c89056d42263df00b8a17d0d0b4c))
* Remove trailing slash warning in healthcheck endpoint requests ([e1a33df](https://github.com/ptarmiganlabs/butler-sos/commit/e1a33df3a54077ff86df387aec79c40a13ba22c5)), closes [#942](https://github.com/ptarmiganlabs/butler-sos/issues/942)
* update error message for telemetry and system info configuration ([121d8fd](https://github.com/ptarmiganlabs/butler-sos/commit/121d8fdcc37307678368c96f3e676ea6848277bf))


### Miscellaneous

* Add OSV-Scanner scheduled workflow for automated vulnerability scanning ([803fd4d](https://github.com/ptarmiganlabs/butler-sos/commit/803fd4dfeb8f667c2a19d1ca2c2be25f8b207b24))
* Add test cases for file interactions in SEA vs non-SEA modes ([8c14980](https://github.com/ptarmiganlabs/butler-sos/commit/8c14980b43dc1ee8cc2a3b13f2653ee2002a29cb))
* Add unit test guidelines to copilot instructions ([438d59d](https://github.com/ptarmiganlabs/butler-sos/commit/438d59da3eaf4a7367058375546ac3f136b5edc9))
* **deps:** update google/osv-scanner-action action to v2.1.0 ([043f402](https://github.com/ptarmiganlabs/butler-sos/commit/043f402ceb9dbebb0f1e1d2965e6d19069d28dc1))
* **deps:** update google/osv-scanner-action action to v2.1.0 ([88c12c0](https://github.com/ptarmiganlabs/butler-sos/commit/88c12c000e4d265e3c92f8dbaec63b7f8ad4f13e))
* Implement comprehensive license checking and reporting using license-checker-rseidelsohn ([a13b1e3](https://github.com/ptarmiganlabs/butler-sos/commit/a13b1e36dc63fc71c57a915a49a126fe694fc975))
* **master:** release butler-sos 11.1.0 ([7a53515](https://github.com/ptarmiganlabs/butler-sos/commit/7a535154e808cd4df705256ace6243d6bb9170c8))
* **master:** release butler-sos 11.1.0 ([210613d](https://github.com/ptarmiganlabs/butler-sos/commit/210613dfcc5fa6e62f86533ace9bc54c3070cf1e))
* update dependencies in package.json ([33cd762](https://github.com/ptarmiganlabs/butler-sos/commit/33cd762dca61f62c4ba74cf5a81d92d853f54f71))
* Update influxdb Docker tag to v1.11.8 ([0b892e6](https://github.com/ptarmiganlabs/butler-sos/commit/0b892e6381862b1c23d3760002aa37a2dbef1304))
* update package dependencies and add new scripts ([eec0d4e](https://github.com/ptarmiganlabs/butler-sos/commit/eec0d4e06ff5cee5e8b3297fb18ba18f65402a59))
* Update security scanning details and add npm-check-updates dependency ([cf25e92](https://github.com/ptarmiganlabs/butler-sos/commit/cf25e920114e82f985089eb3f921f34cef46d8d9))
* Upgrade Jest to v30.0.5 and fix ES module compatibility ([490768f](https://github.com/ptarmiganlabs/butler-sos/commit/490768f95b908e07625d49f4b0449efe4af962fd))


### Refactoring

* Simplify return statements and improve code readability in prism.js ([b53aa8b](https://github.com/ptarmiganlabs/butler-sos/commit/b53aa8b42deadfcc58650d03534eb3405eb87906))

## [11.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.1.0...butler-sos-v11.1.0) (2025-05-23)


### Features

* Add custom 404 page for config visualisation server ([3523025](https://github.com/ptarmiganlabs/butler-sos/commit/35230252ff6cc578263726ee3f7e24e2fe6d3588))
* Build binary specifically for Apple Silicon ([1c4b906](https://github.com/ptarmiganlabs/butler-sos/commit/1c4b90677eb84d3d68421c3af3446ef3ff99b648))
* enhance 404 page with improved styling and interactive elements ([f1548c7](https://github.com/ptarmiganlabs/butler-sos/commit/f1548c7a27a1fc5dd73661f03e4d4db8c8721675))
* enhance 404 page with improved styling and interactive elements ([57461c6](https://github.com/ptarmiganlabs/butler-sos/commit/57461c63b3cb636ae5e91e504bcdb6d7ae2a4648))


### Bug Fixes

* **config-visualise:** Update asset retrieval to use binary format for images ([8f11a11](https://github.com/ptarmiganlabs/butler-sos/commit/8f11a110bc315ce0e44a17add779388ae4d96703))
* **docker:** Update base image to Node22 ([7f3ad5a](https://github.com/ptarmiganlabs/butler-sos/commit/7f3ad5ae8002917067d3abbe00a4bcd3de596538))
* **docker:** Update base image to Node22 ([642c608](https://github.com/ptarmiganlabs/butler-sos/commit/642c60830777b7f52e624a5192a8ee0f27a435e0))


### Miscellaneous

* Add a first set of ca 90 unit tests ([12d44bd](https://github.com/ptarmiganlabs/butler-sos/commit/12d44bd4098fdc29d446c866bffc4b3c4e1dff3e))
* Add copilot instructions for code formatting and JSDoc comments ([dc6233a](https://github.com/ptarmiganlabs/butler-sos/commit/dc6233a158891c29a9ecfa50530862fddb527686))
* **deeps:** update dependencies for commander, ua-parser-js, and eslint-config-prettier. Update code and tests to handle changes in those libs. ([78bc8c7](https://github.com/ptarmiganlabs/butler-sos/commit/78bc8c783e7c59d867e4f808f1ab67c808147889))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([1fc604e](https://github.com/ptarmiganlabs/butler-sos/commit/1fc604ecd442bbe1d5cbdc36c33b4b5fb6a138af))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([9c77b14](https://github.com/ptarmiganlabs/butler-sos/commit/9c77b142c386cfa2f163b032f8492d4eeef9473d))
* **deps:** update dependencies for fastify, eslint, eslint-plugin-jsdoc, and snyk ([aa5cd1d](https://github.com/ptarmiganlabs/butler-sos/commit/aa5cd1d7e946454783ed3c500806253868cf2ef2))
* **deps:** Update dependencies: bump @fastify/rate-limit to 10.3.0, commander to 14.0.0, and config to 4.0.0 ([0bcd12d](https://github.com/ptarmiganlabs/butler-sos/commit/0bcd12d9d9709fa71fc167dcc98577b01785bfa9))
* **deps:** update Fastify and related dependencies to latest versions ([3707472](https://github.com/ptarmiganlabs/butler-sos/commit/3707472cdb239c8121a9ab96d3ef57e472f497bc))
* **deps:** update uuid and globals dependencies to latest versions ([cf669f8](https://github.com/ptarmiganlabs/butler-sos/commit/cf669f8a09535361920d9acc8d8b7cc237d4d919))
* **deps:** Upgrade Prism to 1.30 ([e0287cd](https://github.com/ptarmiganlabs/butler-sos/commit/e0287cd230ce7d37ba18cf4e410bc9d8c71c8424))
* **master:** release butler-sos 11.1.0 ([ef206b7](https://github.com/ptarmiganlabs/butler-sos/commit/ef206b7a7f877520305a30c0df31601b2cb739ff))
* **master:** release butler-sos 11.1.0 ([138472d](https://github.com/ptarmiganlabs/butler-sos/commit/138472dc4a43c299ab3518f9f5bf3c660135229f))
* **master:** release butler-sos 11.1.0 ([7614d5a](https://github.com/ptarmiganlabs/butler-sos/commit/7614d5a30e1cb7567399042df56bc3f6cbd24424))
* **master:** release butler-sos 11.1.0 ([9ad83e3](https://github.com/ptarmiganlabs/butler-sos/commit/9ad83e30500f038ad58186151bd44b56f40e6364))
* **master:** release butler-sos 11.1.0 ([061c58e](https://github.com/ptarmiganlabs/butler-sos/commit/061c58e665b2c8f7e459476c0a34af32ab3ec80e))
* **master:** release butler-sos 11.1.0 ([986dab6](https://github.com/ptarmiganlabs/butler-sos/commit/986dab65564ab1204b63686edf1c64f7ca1008ec))
* **master:** release butler-sos 11.1.0 ([144e586](https://github.com/ptarmiganlabs/butler-sos/commit/144e5862da25c74fb459ad5875bb11619ab0f37c))
* **master:** release butler-sos 11.1.0 ([a9880a6](https://github.com/ptarmiganlabs/butler-sos/commit/a9880a618b6cf65a82bfeafbe55a2c94100b79dd))
* Switch to using Node SEA when building binaries for Windows, macOS-x64 and Linux ([d073518](https://github.com/ptarmiganlabs/butler-sos/commit/d073518dca90ff08720224df486ace6484b1d76b))
* Update runtime version to 22 for dev work ([bf226b3](https://github.com/ptarmiganlabs/butler-sos/commit/bf226b39db8db0d409e9ab048e49439bf7c30d43))


### Refactoring

* Add JSDoc comments to ALL functions ([b406e6c](https://github.com/ptarmiganlabs/butler-sos/commit/b406e6cae1a52d33cee16c04d461839a0aa7f55d))
* Make parsing of event messages from QS more scalable, maintainable and testable. ([4d8dcea](https://github.com/ptarmiganlabs/butler-sos/commit/4d8dcea5de956f5d33d01ce751b3c34869494e51))


### Documentation

* Add new Markdown source code overview file and cmd for creating it ([53c4a77](https://github.com/ptarmiganlabs/butler-sos/commit/53c4a7730165afef3bad5c789ac5b5991cd75ee3))

## [11.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.1.0...butler-sos-v11.1.0) (2025-05-23)


### Features

* Add custom 404 page for config visualisation server ([3523025](https://github.com/ptarmiganlabs/butler-sos/commit/35230252ff6cc578263726ee3f7e24e2fe6d3588))
* Build binary specifically for Apple Silicon ([1c4b906](https://github.com/ptarmiganlabs/butler-sos/commit/1c4b90677eb84d3d68421c3af3446ef3ff99b648))
* enhance 404 page with improved styling and interactive elements ([f1548c7](https://github.com/ptarmiganlabs/butler-sos/commit/f1548c7a27a1fc5dd73661f03e4d4db8c8721675))
* enhance 404 page with improved styling and interactive elements ([57461c6](https://github.com/ptarmiganlabs/butler-sos/commit/57461c63b3cb636ae5e91e504bcdb6d7ae2a4648))


### Bug Fixes

* **config-visualise:** Update asset retrieval to use binary format for images ([8f11a11](https://github.com/ptarmiganlabs/butler-sos/commit/8f11a110bc315ce0e44a17add779388ae4d96703))
* **docker:** Update base image to Node22 ([7f3ad5a](https://github.com/ptarmiganlabs/butler-sos/commit/7f3ad5ae8002917067d3abbe00a4bcd3de596538))
* **docker:** Update base image to Node22 ([642c608](https://github.com/ptarmiganlabs/butler-sos/commit/642c60830777b7f52e624a5192a8ee0f27a435e0))


### Miscellaneous

* Add a first set of ca 90 unit tests ([12d44bd](https://github.com/ptarmiganlabs/butler-sos/commit/12d44bd4098fdc29d446c866bffc4b3c4e1dff3e))
* Add copilot instructions for code formatting and JSDoc comments ([dc6233a](https://github.com/ptarmiganlabs/butler-sos/commit/dc6233a158891c29a9ecfa50530862fddb527686))
* **deeps:** update dependencies for commander, ua-parser-js, and eslint-config-prettier. Update code and tests to handle changes in those libs. ([78bc8c7](https://github.com/ptarmiganlabs/butler-sos/commit/78bc8c783e7c59d867e4f808f1ab67c808147889))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([1fc604e](https://github.com/ptarmiganlabs/butler-sos/commit/1fc604ecd442bbe1d5cbdc36c33b4b5fb6a138af))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([9c77b14](https://github.com/ptarmiganlabs/butler-sos/commit/9c77b142c386cfa2f163b032f8492d4eeef9473d))
* **deps:** update dependencies for fastify, eslint, eslint-plugin-jsdoc, and snyk ([aa5cd1d](https://github.com/ptarmiganlabs/butler-sos/commit/aa5cd1d7e946454783ed3c500806253868cf2ef2))
* **deps:** Update dependencies: bump @fastify/rate-limit to 10.3.0, commander to 14.0.0, and config to 4.0.0 ([0bcd12d](https://github.com/ptarmiganlabs/butler-sos/commit/0bcd12d9d9709fa71fc167dcc98577b01785bfa9))
* **deps:** update Fastify and related dependencies to latest versions ([3707472](https://github.com/ptarmiganlabs/butler-sos/commit/3707472cdb239c8121a9ab96d3ef57e472f497bc))
* **deps:** update uuid and globals dependencies to latest versions ([cf669f8](https://github.com/ptarmiganlabs/butler-sos/commit/cf669f8a09535361920d9acc8d8b7cc237d4d919))
* **deps:** Upgrade Prism to 1.30 ([e0287cd](https://github.com/ptarmiganlabs/butler-sos/commit/e0287cd230ce7d37ba18cf4e410bc9d8c71c8424))
* **master:** release butler-sos 11.1.0 ([7614d5a](https://github.com/ptarmiganlabs/butler-sos/commit/7614d5a30e1cb7567399042df56bc3f6cbd24424))
* **master:** release butler-sos 11.1.0 ([9ad83e3](https://github.com/ptarmiganlabs/butler-sos/commit/9ad83e30500f038ad58186151bd44b56f40e6364))
* **master:** release butler-sos 11.1.0 ([061c58e](https://github.com/ptarmiganlabs/butler-sos/commit/061c58e665b2c8f7e459476c0a34af32ab3ec80e))
* **master:** release butler-sos 11.1.0 ([986dab6](https://github.com/ptarmiganlabs/butler-sos/commit/986dab65564ab1204b63686edf1c64f7ca1008ec))
* **master:** release butler-sos 11.1.0 ([144e586](https://github.com/ptarmiganlabs/butler-sos/commit/144e5862da25c74fb459ad5875bb11619ab0f37c))
* **master:** release butler-sos 11.1.0 ([a9880a6](https://github.com/ptarmiganlabs/butler-sos/commit/a9880a618b6cf65a82bfeafbe55a2c94100b79dd))
* Switch to using Node SEA when building binaries for Windows, macOS-x64 and Linux ([d073518](https://github.com/ptarmiganlabs/butler-sos/commit/d073518dca90ff08720224df486ace6484b1d76b))
* Update runtime version to 22 for dev work ([bf226b3](https://github.com/ptarmiganlabs/butler-sos/commit/bf226b39db8db0d409e9ab048e49439bf7c30d43))


### Refactoring

* Add JSDoc comments to ALL functions ([b406e6c](https://github.com/ptarmiganlabs/butler-sos/commit/b406e6cae1a52d33cee16c04d461839a0aa7f55d))
* Make parsing of event messages from QS more scalable, maintainable and testable. ([4d8dcea](https://github.com/ptarmiganlabs/butler-sos/commit/4d8dcea5de956f5d33d01ce751b3c34869494e51))


### Documentation

* Add new Markdown source code overview file and cmd for creating it ([53c4a77](https://github.com/ptarmiganlabs/butler-sos/commit/53c4a7730165afef3bad5c789ac5b5991cd75ee3))

## [11.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.1.0...butler-sos-v11.1.0) (2025-05-23)


### Features

* Add custom 404 page for config visualisation server ([3523025](https://github.com/ptarmiganlabs/butler-sos/commit/35230252ff6cc578263726ee3f7e24e2fe6d3588))
* Build binary specifically for Apple Silicon ([1c4b906](https://github.com/ptarmiganlabs/butler-sos/commit/1c4b90677eb84d3d68421c3af3446ef3ff99b648))
* enhance 404 page with improved styling and interactive elements ([f1548c7](https://github.com/ptarmiganlabs/butler-sos/commit/f1548c7a27a1fc5dd73661f03e4d4db8c8721675))
* enhance 404 page with improved styling and interactive elements ([57461c6](https://github.com/ptarmiganlabs/butler-sos/commit/57461c63b3cb636ae5e91e504bcdb6d7ae2a4648))


### Bug Fixes

* **config-visualise:** Update asset retrieval to use binary format for images ([8f11a11](https://github.com/ptarmiganlabs/butler-sos/commit/8f11a110bc315ce0e44a17add779388ae4d96703))
* **docker:** Update base image to Node22 ([7f3ad5a](https://github.com/ptarmiganlabs/butler-sos/commit/7f3ad5ae8002917067d3abbe00a4bcd3de596538))
* **docker:** Update base image to Node22 ([642c608](https://github.com/ptarmiganlabs/butler-sos/commit/642c60830777b7f52e624a5192a8ee0f27a435e0))


### Miscellaneous

* Add a first set of ca 90 unit tests ([12d44bd](https://github.com/ptarmiganlabs/butler-sos/commit/12d44bd4098fdc29d446c866bffc4b3c4e1dff3e))
* Add copilot instructions for code formatting and JSDoc comments ([dc6233a](https://github.com/ptarmiganlabs/butler-sos/commit/dc6233a158891c29a9ecfa50530862fddb527686))
* **deeps:** update dependencies for commander, ua-parser-js, and eslint-config-prettier. Update code and tests to handle changes in those libs. ([78bc8c7](https://github.com/ptarmiganlabs/butler-sos/commit/78bc8c783e7c59d867e4f808f1ab67c808147889))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([1fc604e](https://github.com/ptarmiganlabs/butler-sos/commit/1fc604ecd442bbe1d5cbdc36c33b4b5fb6a138af))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([9c77b14](https://github.com/ptarmiganlabs/butler-sos/commit/9c77b142c386cfa2f163b032f8492d4eeef9473d))
* **deps:** update dependencies for fastify, eslint, eslint-plugin-jsdoc, and snyk ([aa5cd1d](https://github.com/ptarmiganlabs/butler-sos/commit/aa5cd1d7e946454783ed3c500806253868cf2ef2))
* **deps:** Update dependencies: bump @fastify/rate-limit to 10.3.0, commander to 14.0.0, and config to 4.0.0 ([0bcd12d](https://github.com/ptarmiganlabs/butler-sos/commit/0bcd12d9d9709fa71fc167dcc98577b01785bfa9))
* **deps:** update Fastify and related dependencies to latest versions ([3707472](https://github.com/ptarmiganlabs/butler-sos/commit/3707472cdb239c8121a9ab96d3ef57e472f497bc))
* **deps:** update uuid and globals dependencies to latest versions ([cf669f8](https://github.com/ptarmiganlabs/butler-sos/commit/cf669f8a09535361920d9acc8d8b7cc237d4d919))
* **deps:** Upgrade Prism to 1.30 ([e0287cd](https://github.com/ptarmiganlabs/butler-sos/commit/e0287cd230ce7d37ba18cf4e410bc9d8c71c8424))
* **master:** release butler-sos 11.1.0 ([061c58e](https://github.com/ptarmiganlabs/butler-sos/commit/061c58e665b2c8f7e459476c0a34af32ab3ec80e))
* **master:** release butler-sos 11.1.0 ([986dab6](https://github.com/ptarmiganlabs/butler-sos/commit/986dab65564ab1204b63686edf1c64f7ca1008ec))
* **master:** release butler-sos 11.1.0 ([144e586](https://github.com/ptarmiganlabs/butler-sos/commit/144e5862da25c74fb459ad5875bb11619ab0f37c))
* **master:** release butler-sos 11.1.0 ([a9880a6](https://github.com/ptarmiganlabs/butler-sos/commit/a9880a618b6cf65a82bfeafbe55a2c94100b79dd))
* Switch to using Node SEA when building binaries for Windows, macOS-x64 and Linux ([d073518](https://github.com/ptarmiganlabs/butler-sos/commit/d073518dca90ff08720224df486ace6484b1d76b))
* Update runtime version to 22 for dev work ([bf226b3](https://github.com/ptarmiganlabs/butler-sos/commit/bf226b39db8db0d409e9ab048e49439bf7c30d43))


### Refactoring

* Add JSDoc comments to ALL functions ([b406e6c](https://github.com/ptarmiganlabs/butler-sos/commit/b406e6cae1a52d33cee16c04d461839a0aa7f55d))
* Make parsing of event messages from QS more scalable, maintainable and testable. ([4d8dcea](https://github.com/ptarmiganlabs/butler-sos/commit/4d8dcea5de956f5d33d01ce751b3c34869494e51))


### Documentation

* Add new Markdown source code overview file and cmd for creating it ([53c4a77](https://github.com/ptarmiganlabs/butler-sos/commit/53c4a7730165afef3bad5c789ac5b5991cd75ee3))

## [11.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.1.0...butler-sos-v11.1.0) (2025-05-23)


### Features

* Add custom 404 page for config visualisation server ([3523025](https://github.com/ptarmiganlabs/butler-sos/commit/35230252ff6cc578263726ee3f7e24e2fe6d3588))
* Build binary specifically for Apple Silicon ([1c4b906](https://github.com/ptarmiganlabs/butler-sos/commit/1c4b90677eb84d3d68421c3af3446ef3ff99b648))
* enhance 404 page with improved styling and interactive elements ([f1548c7](https://github.com/ptarmiganlabs/butler-sos/commit/f1548c7a27a1fc5dd73661f03e4d4db8c8721675))
* enhance 404 page with improved styling and interactive elements ([57461c6](https://github.com/ptarmiganlabs/butler-sos/commit/57461c63b3cb636ae5e91e504bcdb6d7ae2a4648))


### Bug Fixes

* **config-visualise:** Update asset retrieval to use binary format for images ([8f11a11](https://github.com/ptarmiganlabs/butler-sos/commit/8f11a110bc315ce0e44a17add779388ae4d96703))
* **docker:** Update base image to Node22 ([7f3ad5a](https://github.com/ptarmiganlabs/butler-sos/commit/7f3ad5ae8002917067d3abbe00a4bcd3de596538))
* **docker:** Update base image to Node22 ([642c608](https://github.com/ptarmiganlabs/butler-sos/commit/642c60830777b7f52e624a5192a8ee0f27a435e0))


### Miscellaneous

* Add a first set of ca 90 unit tests ([12d44bd](https://github.com/ptarmiganlabs/butler-sos/commit/12d44bd4098fdc29d446c866bffc4b3c4e1dff3e))
* Add copilot instructions for code formatting and JSDoc comments ([dc6233a](https://github.com/ptarmiganlabs/butler-sos/commit/dc6233a158891c29a9ecfa50530862fddb527686))
* **deeps:** update dependencies for commander, ua-parser-js, and eslint-config-prettier. Update code and tests to handle changes in those libs. ([78bc8c7](https://github.com/ptarmiganlabs/butler-sos/commit/78bc8c783e7c59d867e4f808f1ab67c808147889))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([1fc604e](https://github.com/ptarmiganlabs/butler-sos/commit/1fc604ecd442bbe1d5cbdc36c33b4b5fb6a138af))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([9c77b14](https://github.com/ptarmiganlabs/butler-sos/commit/9c77b142c386cfa2f163b032f8492d4eeef9473d))
* **deps:** update dependencies for fastify, eslint, eslint-plugin-jsdoc, and snyk ([aa5cd1d](https://github.com/ptarmiganlabs/butler-sos/commit/aa5cd1d7e946454783ed3c500806253868cf2ef2))
* **deps:** Update dependencies: bump @fastify/rate-limit to 10.3.0, commander to 14.0.0, and config to 4.0.0 ([0bcd12d](https://github.com/ptarmiganlabs/butler-sos/commit/0bcd12d9d9709fa71fc167dcc98577b01785bfa9))
* **deps:** update Fastify and related dependencies to latest versions ([3707472](https://github.com/ptarmiganlabs/butler-sos/commit/3707472cdb239c8121a9ab96d3ef57e472f497bc))
* **deps:** update uuid and globals dependencies to latest versions ([cf669f8](https://github.com/ptarmiganlabs/butler-sos/commit/cf669f8a09535361920d9acc8d8b7cc237d4d919))
* **deps:** Upgrade Prism to 1.30 ([e0287cd](https://github.com/ptarmiganlabs/butler-sos/commit/e0287cd230ce7d37ba18cf4e410bc9d8c71c8424))
* **master:** release butler-sos 11.1.0 ([144e586](https://github.com/ptarmiganlabs/butler-sos/commit/144e5862da25c74fb459ad5875bb11619ab0f37c))
* **master:** release butler-sos 11.1.0 ([a9880a6](https://github.com/ptarmiganlabs/butler-sos/commit/a9880a618b6cf65a82bfeafbe55a2c94100b79dd))
* Switch to using Node SEA when building binaries for Windows, macOS-x64 and Linux ([d073518](https://github.com/ptarmiganlabs/butler-sos/commit/d073518dca90ff08720224df486ace6484b1d76b))
* Update runtime version to 22 for dev work ([bf226b3](https://github.com/ptarmiganlabs/butler-sos/commit/bf226b39db8db0d409e9ab048e49439bf7c30d43))


### Refactoring

* Add JSDoc comments to ALL functions ([b406e6c](https://github.com/ptarmiganlabs/butler-sos/commit/b406e6cae1a52d33cee16c04d461839a0aa7f55d))
* Make parsing of event messages from QS more scalable, maintainable and testable. ([4d8dcea](https://github.com/ptarmiganlabs/butler-sos/commit/4d8dcea5de956f5d33d01ce751b3c34869494e51))


### Documentation

* Add new Markdown source code overview file and cmd for creating it ([53c4a77](https://github.com/ptarmiganlabs/butler-sos/commit/53c4a7730165afef3bad5c789ac5b5991cd75ee3))

## [11.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.0.3...butler-sos-v11.1.0) (2025-05-23)


### Features

* Add custom 404 page for config visualisation server ([3523025](https://github.com/ptarmiganlabs/butler-sos/commit/35230252ff6cc578263726ee3f7e24e2fe6d3588))
* Build binary specifically for Apple Silicon ([1c4b906](https://github.com/ptarmiganlabs/butler-sos/commit/1c4b90677eb84d3d68421c3af3446ef3ff99b648))
* enhance 404 page with improved styling and interactive elements ([f1548c7](https://github.com/ptarmiganlabs/butler-sos/commit/f1548c7a27a1fc5dd73661f03e4d4db8c8721675))
* enhance 404 page with improved styling and interactive elements ([57461c6](https://github.com/ptarmiganlabs/butler-sos/commit/57461c63b3cb636ae5e91e504bcdb6d7ae2a4648))


### Bug Fixes

* **config-visualise:** Update asset retrieval to use binary format for images ([8f11a11](https://github.com/ptarmiganlabs/butler-sos/commit/8f11a110bc315ce0e44a17add779388ae4d96703))
* **docker:** Update base image to Node22 ([7f3ad5a](https://github.com/ptarmiganlabs/butler-sos/commit/7f3ad5ae8002917067d3abbe00a4bcd3de596538))
* **docker:** Update base image to Node22 ([642c608](https://github.com/ptarmiganlabs/butler-sos/commit/642c60830777b7f52e624a5192a8ee0f27a435e0))


### Miscellaneous

* Add a first set of ca 90 unit tests ([12d44bd](https://github.com/ptarmiganlabs/butler-sos/commit/12d44bd4098fdc29d446c866bffc4b3c4e1dff3e))
* Add copilot instructions for code formatting and JSDoc comments ([dc6233a](https://github.com/ptarmiganlabs/butler-sos/commit/dc6233a158891c29a9ecfa50530862fddb527686))
* **deeps:** update dependencies for commander, ua-parser-js, and eslint-config-prettier. Update code and tests to handle changes in those libs. ([78bc8c7](https://github.com/ptarmiganlabs/butler-sos/commit/78bc8c783e7c59d867e4f808f1ab67c808147889))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([1fc604e](https://github.com/ptarmiganlabs/butler-sos/commit/1fc604ecd442bbe1d5cbdc36c33b4b5fb6a138af))
* **deps:** update @fastify/static, posthog-node, and systeminformation to latest versions ([9c77b14](https://github.com/ptarmiganlabs/butler-sos/commit/9c77b142c386cfa2f163b032f8492d4eeef9473d))
* **deps:** update dependencies for fastify, eslint, eslint-plugin-jsdoc, and snyk ([aa5cd1d](https://github.com/ptarmiganlabs/butler-sos/commit/aa5cd1d7e946454783ed3c500806253868cf2ef2))
* **deps:** Update dependencies: bump @fastify/rate-limit to 10.3.0, commander to 14.0.0, and config to 4.0.0 ([0bcd12d](https://github.com/ptarmiganlabs/butler-sos/commit/0bcd12d9d9709fa71fc167dcc98577b01785bfa9))
* **deps:** update Fastify and related dependencies to latest versions ([3707472](https://github.com/ptarmiganlabs/butler-sos/commit/3707472cdb239c8121a9ab96d3ef57e472f497bc))
* **deps:** update uuid and globals dependencies to latest versions ([cf669f8](https://github.com/ptarmiganlabs/butler-sos/commit/cf669f8a09535361920d9acc8d8b7cc237d4d919))
* **deps:** Upgrade Prism to 1.30 ([e0287cd](https://github.com/ptarmiganlabs/butler-sos/commit/e0287cd230ce7d37ba18cf4e410bc9d8c71c8424))
* Switch to using Node SEA when building binaries for Windows, macOS-x64 and Linux ([d073518](https://github.com/ptarmiganlabs/butler-sos/commit/d073518dca90ff08720224df486ace6484b1d76b))
* Update runtime version to 22 for dev work ([bf226b3](https://github.com/ptarmiganlabs/butler-sos/commit/bf226b39db8db0d409e9ab048e49439bf7c30d43))


### Refactoring

* Add JSDoc comments to ALL functions ([b406e6c](https://github.com/ptarmiganlabs/butler-sos/commit/b406e6cae1a52d33cee16c04d461839a0aa7f55d))
* Make parsing of event messages from QS more scalable, maintainable and testable. ([4d8dcea](https://github.com/ptarmiganlabs/butler-sos/commit/4d8dcea5de956f5d33d01ce751b3c34869494e51))


### Documentation

* Add new Markdown source code overview file and cmd for creating it ([53c4a77](https://github.com/ptarmiganlabs/butler-sos/commit/53c4a7730165afef3bad5c789ac5b5991cd75ee3))

## [11.0.3](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.0.2...butler-sos-v11.0.3) (2024-10-23)


### Bug Fixes

* **config:** Add missing property in sample config file ([51b64b3](https://github.com/ptarmiganlabs/butler-sos/commit/51b64b3f5d577815a2dd83c396b1385f095f32bf)), closes [#930](https://github.com/ptarmiganlabs/butler-sos/issues/930)
* **config:** Allow empty New Relic destination array in config file ([9601a9c](https://github.com/ptarmiganlabs/butler-sos/commit/9601a9caa9cce0c8a0a8752579f1751b841a0a26)), closes [#929](https://github.com/ptarmiganlabs/butler-sos/issues/929)
* **influxdb2:** Allow pos/neg engine cache values ([f9d8ecb](https://github.com/ptarmiganlabs/butler-sos/commit/f9d8ecb66f2ae51a63bfc1a340171efef3ab3e85)), closes [#933](https://github.com/ptarmiganlabs/butler-sos/issues/933)
* **startup:** Make sure log level can be set via command line ([45733c9](https://github.com/ptarmiganlabs/butler-sos/commit/45733c93131aaec4191f10a10ac12d0385ea5dba)), closes [#932](https://github.com/ptarmiganlabs/butler-sos/issues/932)
* **startup:** Make sure no attempts to access InfluxDB if it is disabled in config file ([4010a1c](https://github.com/ptarmiganlabs/butler-sos/commit/4010a1c6c2bd2e98eaa5182b342b16225b76b18e)), closes [#931](https://github.com/ptarmiganlabs/butler-sos/issues/931)

## [11.0.2](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.0.1...butler-sos-v11.0.2) (2024-10-21)


### Bug Fixes

* **build:** Pre-build binaries no longer crash in some conditions during startup ([dbaece8](https://github.com/ptarmiganlabs/butler-sos/commit/dbaece8bdd05aed20ba44e28e74915e33463e5d1)), closes [#924](https://github.com/ptarmiganlabs/butler-sos/issues/924)
* **startup:** Better detection of invalid config file structure and content ([befc5ee](https://github.com/ptarmiganlabs/butler-sos/commit/befc5ee49d763b3cf4ab539b764cda589e40bd49)), closes [#925](https://github.com/ptarmiganlabs/butler-sos/issues/925)


### Miscellaneous

* **deps:** Update dependencies ([6b6c965](https://github.com/ptarmiganlabs/butler-sos/commit/6b6c965e49732e03d1e42eb8da87801e2b3517bc))

## [11.0.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v11.0.0...butler-sos-v11.0.1) (2024-09-20)


### Bug Fixes

* Remove leftover references to Postgress log db in the code ([1c3fbcc](https://github.com/ptarmiganlabs/butler-sos/commit/1c3fbcc147d1eef3e72a778d3783a99dca582a6e))


### Miscellaneous

* Remove Postgress dependency, as log db support has been discontinued ([94aea42](https://github.com/ptarmiganlabs/butler-sos/commit/94aea424416039afba0b6b3eb25f5d07aabc5543))


### Documentation

* Update README file badges ([0eb42c1](https://github.com/ptarmiganlabs/butler-sos/commit/0eb42c14f73e3d7778f62d24b55e95f9d4eb954e))

## [11.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v10.2.1...butler-sos-v11.0.0) (2024-09-20)


### ⚠ BREAKING CHANGES

* **log-db:** Remove support for getting logs from Sense log db
* **config:** Make naming of InfluxDB tags consistent across entire config file

### Features

* **qix performance:** Add fine-grained performance monitoring for app objects ([818c702](https://github.com/ptarmiganlabs/butler-sos/commit/818c702a791f983506eb7d2c038e2f930b0b6299)), closes [#320](https://github.com/ptarmiganlabs/butler-sos/issues/320)
* **qs-event:** Categorise events from Qlik Sense as user created or automated ([9c1bb5b](https://github.com/ptarmiganlabs/butler-sos/commit/9c1bb5bf2ec9f34a03c2ba80025ec408c6a856a0)), closes [#889](https://github.com/ptarmiganlabs/butler-sos/issues/889)
* **qs-events:** Add counters for incoming Qlik Sense events ([e8d8a13](https://github.com/ptarmiganlabs/butler-sos/commit/e8d8a13e37ecafe3aa9a72b369619a62c3e26e40)), closes [#884](https://github.com/ptarmiganlabs/butler-sos/issues/884)


### Bug Fixes

* **config-vis:** Cosmetic changes to config visualisation web page ([5285967](https://github.com/ptarmiganlabs/butler-sos/commit/52859670d4f2a7e8827f321f856b442aa15a2d2f))
* **config:** Make naming of InfluxDB tags consistent across entire config file ([0ed25d5](https://github.com/ptarmiganlabs/butler-sos/commit/0ed25d576cc19dc9368999a8a9ec170d3b7fb62a)), closes [#890](https://github.com/ptarmiganlabs/butler-sos/issues/890)
* **config:** Validate hostname, url and pasword fields in config file. ([4a7671e](https://github.com/ptarmiganlabs/butler-sos/commit/4a7671e0cc97e123531f8c5fb515c8727b1a3e2f))
* **docker:** Update sample docker-compose file wrt Butler SOS 11.0 ([7336fb7](https://github.com/ptarmiganlabs/butler-sos/commit/7336fb7881b2016ab8ec1c26b00ed3018c797191))


### Miscellaneous

* **deps:** Update dependencies ([6c4e02f](https://github.com/ptarmiganlabs/butler-sos/commit/6c4e02f0cc86e1010ef065b5cd40a01135ee9cef))


### Refactoring

* **log-db:** Remove support for getting logs from Sense log db ([6e7043b](https://github.com/ptarmiganlabs/butler-sos/commit/6e7043b7696744be61c1cfc5e774d9f3f2765e55)), closes [#860](https://github.com/ptarmiganlabs/butler-sos/issues/860)
* Make config file verification more robust ([9be5d8a](https://github.com/ptarmiganlabs/butler-sos/commit/9be5d8a56028c8884f4cec384e5703c43509651e)), closes [#902](https://github.com/ptarmiganlabs/butler-sos/issues/902)


### Documentation

* Minor tweak ([2c1ffd3](https://github.com/ptarmiganlabs/butler-sos/commit/2c1ffd3d6aa4782f47a0a21783ff90a5957a5257))

## [10.2.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v10.2.0...butler-sos-v10.2.1) (2024-08-28)


### Bug Fixes

* **config-vis:** Obfuscate host name of config visualisation server ([f76db6b](https://github.com/ptarmiganlabs/butler-sos/commit/f76db6bd34363e9a476119532757b25586ebb49f)), closes [#869](https://github.com/ptarmiganlabs/butler-sos/issues/869)
* **sense-events:** Better handling of unknown UDP messages ([d122863](https://github.com/ptarmiganlabs/butler-sos/commit/d122863cac529f5c7cc2865b766f7c4a33f468ee)), closes [#880](https://github.com/ptarmiganlabs/butler-sos/issues/880)


### Miscellaneous

* **deps:** Update config vis library to latest version ([ae49d81](https://github.com/ptarmiganlabs/butler-sos/commit/ae49d81032b40bb8606494920c84be57813175f9))
* **deps:** Update dependencies ([adffeda](https://github.com/ptarmiganlabs/butler-sos/commit/adffedab62ce05d02d876844e1ace163b99f9e20))

## [10.2.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v10.1.1...butler-sos-v10.2.0) (2024-08-20)


### Features

* **config:** Show info at startup whether Docker is used or not ([aff1855](https://github.com/ptarmiganlabs/butler-sos/commit/aff185589dd6a01b457c8db5328ced5386ae0daa)), closes [#861](https://github.com/ptarmiganlabs/butler-sos/issues/861)
* **config:** Visualise obfuscated config file in Butler SOS hosted web page ([2b067c8](https://github.com/ptarmiganlabs/butler-sos/commit/2b067c8e4cdb858506c88710cb33200f39fec1b8)), closes [#858](https://github.com/ptarmiganlabs/butler-sos/issues/858)
* **logs:** Add catgegorisation of Qlik Sense log events ([3fbdccf](https://github.com/ptarmiganlabs/butler-sos/commit/3fbdccff226d5a04806b4aa415f720249178687b)), closes [#849](https://github.com/ptarmiganlabs/butler-sos/issues/849)


### Bug Fixes

* **config:** Better config file verification (and exit app when incorrect) ([510a583](https://github.com/ptarmiganlabs/butler-sos/commit/510a583d7a2e38b0c236c44bdd3c3f950a32cad0)), closes [#857](https://github.com/ptarmiganlabs/butler-sos/issues/857)
* **config:** More thorough verification of config file structure ([bb46e00](https://github.com/ptarmiganlabs/butler-sos/commit/bb46e0078f66b41f4d19bc34ba21614e7c56d990)), closes [#857](https://github.com/ptarmiganlabs/butler-sos/issues/857)
* **new-relic:** Allow empty static uptime attributes w/o errors ([c2b1579](https://github.com/ptarmiganlabs/butler-sos/commit/c2b1579371bb2044d8dca593d0fc44abc757b962)), closes [#863](https://github.com/ptarmiganlabs/butler-sos/issues/863)
* **new-relic:** Better error messages when there is no New Relic config, but NR features are enabled ([d937208](https://github.com/ptarmiganlabs/butler-sos/commit/d9372084cbf51eb7a5519d9c2d66d05b3cee5347)), closes [#863](https://github.com/ptarmiganlabs/butler-sos/issues/863)


### Miscellaneous

* **deps:** Update dependencies ([8ca9558](https://github.com/ptarmiganlabs/butler-sos/commit/8ca955894651c456dc7f651acdcee86c8c4a5ebf))
* Major update - refactored entire code base from CJS &gt; ESM ([ae4083b](https://github.com/ptarmiganlabs/butler-sos/commit/ae4083b33e77303076f6a4b3e780d4e01a115afd)), closes [#859](https://github.com/ptarmiganlabs/butler-sos/issues/859)

## [10.1.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v10.1.0...butler-sos-v10.1.1) (2024-08-15)


### Bug Fixes

* **influxdb:** Double quote app names in in-memory-apps-lists ([a7dbb05](https://github.com/ptarmiganlabs/butler-sos/commit/a7dbb05ab3fba852838e77e40ca6a46277cc1f8f)), closes [#843](https://github.com/ptarmiganlabs/butler-sos/issues/843)


### Miscellaneous

* **deps:** Update dependencies ([a32e32c](https://github.com/ptarmiganlabs/butler-sos/commit/a32e32c7cdd218215e8c2878e928d1a271d5d6f1))
* **deps:** update docker/build-push-action action to v6 ([cbe758e](https://github.com/ptarmiganlabs/butler-sos/commit/cbe758e9ea2d0826225a53e3c413eb513f73379c))

## [10.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v10.0.0...butler-sos-v10.1.0) (2024-06-04)


### Features

* **config:** Verify server tags when Butler SOS starts ([a30c34b](https://github.com/ptarmiganlabs/butler-sos/commit/a30c34b3e300eaf0d551d2c2afcf63f66e0b4edf)), closes [#815](https://github.com/ptarmiganlabs/butler-sos/issues/815)


### Bug Fixes

* **influxdb:** Flush data to InfluxDB v2 every 5 seconds ([2384b6c](https://github.com/ptarmiganlabs/butler-sos/commit/2384b6cb20325b0085335a5563dbaf8be22ffccd))
* **influxdb:** Storing proxy session data in InfluxDB v1 works again ([45312d7](https://github.com/ptarmiganlabs/butler-sos/commit/45312d7e565c07381c7c149361c8a7c9d240085b)), closes [#816](https://github.com/ptarmiganlabs/butler-sos/issues/816)
* **telemetry:** Update telemetry data to reflect current config options ([1ba4391](https://github.com/ptarmiganlabs/butler-sos/commit/1ba4391df5fca5d20aaed587adad7097c4beb143)), closes [#813](https://github.com/ptarmiganlabs/butler-sos/issues/813)

## [10.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.10.3...butler-sos-v10.0.0) (2024-06-03)


### ⚠ BREAKING CHANGES

* Added support for InfluxDB v2, config file format has changed

### Bug Fixes

* **config:** Allow empty arrays in config file ([df98478](https://github.com/ptarmiganlabs/butler-sos/commit/df984789331ec86a0bba158df60ae68717ab0509))
* **config:** Make template YAML config file easier to get started with by commenting out all optional array values ([a26d0f0](https://github.com/ptarmiganlabs/butler-sos/commit/a26d0f01ef9e276d29bbb918ae182d62f4743c88)), closes [#808](https://github.com/ptarmiganlabs/butler-sos/issues/808)
* **log-event:** Make handling of log and user events sent from QS server more robust ([45822c5](https://github.com/ptarmiganlabs/butler-sos/commit/45822c5a330c312b831605e06a3839ff5794be80)), closes [#806](https://github.com/ptarmiganlabs/butler-sos/issues/806)
* **log-events:** Ensure only QS engine messages are forwarded as qseow-engine messages to Butler SOS ([9dcc328](https://github.com/ptarmiganlabs/butler-sos/commit/9dcc3287cbfd08d315124357b6244d4043eff6dd)), closes [#805](https://github.com/ptarmiganlabs/butler-sos/issues/805)
* **logdb:** Don't set up log db data structures if that feature is disabled in config file ([153ad9d](https://github.com/ptarmiganlabs/butler-sos/commit/153ad9dc2ab3febee3623e4bdc678ec53754f120))
* **startup:** Add 5 second delay during startup to make that phase more robust ([4e75727](https://github.com/ptarmiganlabs/butler-sos/commit/4e757273885b575bc93c0db9f088074e3aef9122))
* **startup:** Make indentation of startup info consistent ([0d70f52](https://github.com/ptarmiganlabs/butler-sos/commit/0d70f52d4b5e76882aa4dd9d629d59b29038202e)), closes [#761](https://github.com/ptarmiganlabs/butler-sos/issues/761)
* **uptime:** Round uptime seconds value to whole seconds ([16097a0](https://github.com/ptarmiganlabs/butler-sos/commit/16097a0cae9ed5f2bb99da25999d5c2284cf9bc1)), closes [#807](https://github.com/ptarmiganlabs/butler-sos/issues/807)


### Miscellaneous

* **deps:** Update dependencies ([95be9a0](https://github.com/ptarmiganlabs/butler-sos/commit/95be9a0f0ad3c1df138c494d5f1b6674a504d2d7))
* **deps:** Update dependencies ([a56f5a7](https://github.com/ptarmiganlabs/butler-sos/commit/a56f5a79b8359499f075c8b0d18c3f688cadb2bb))
* **deps:** Update dependencies to stay safe and secure ([e7ba150](https://github.com/ptarmiganlabs/butler-sos/commit/e7ba150c0c79e6df9f055297cc6a5c139d88b142))


### Refactoring

* **config:** Remove support for old config file formats now that all config file settings are mandatory ([350f57c](https://github.com/ptarmiganlabs/butler-sos/commit/350f57ca8d1b5d12d3b5c262fe819f44cdfa9b0b))
* Remove support for old, long deprecated config file formats ([1d6989e](https://github.com/ptarmiganlabs/butler-sos/commit/1d6989e221e9b51eafe4e989eddab349e313e4c3))


### Documentation

* Added support for InfluxDB v2, config file format has changed ([97e5faa](https://github.com/ptarmiganlabs/butler-sos/commit/97e5faae2f0d9cec86364702f03be7ad153e9db3))

## [9.10.3](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.10.2...butler-sos-v9.10.3) (2024-04-09)


### Bug Fixes

* Fix broken Linux build ([8a8e160](https://github.com/ptarmiganlabs/butler-sos/commit/8a8e160be3beb14b8d6513abba1e5ab153bd914c))

## [9.10.2](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.10.1...butler-sos-v9.10.2) (2024-04-09)


### Bug Fixes

* Fix broken Docker image build ([2c3a291](https://github.com/ptarmiganlabs/butler-sos/commit/2c3a291bf7c2d812ac296e8de5c461c4cb90db0a))
* Fix incorrect zip file names for pre-compiled binaries ([f506ce1](https://github.com/ptarmiganlabs/butler-sos/commit/f506ce1e5fc254411ce9bff184fe634328b89b18))
* Supress experimental/deprecated warnings on startup ([e2090a7](https://github.com/ptarmiganlabs/butler-sos/commit/e2090a76ff9426cc32ca0b139cda5808b2ef48ae)), closes [#762](https://github.com/ptarmiganlabs/butler-sos/issues/762)


### Miscellaneous

* **master:** release butler-sos 9.10.1 ([6c7b297](https://github.com/ptarmiganlabs/butler-sos/commit/6c7b297c9456994c75485ac0e2813287086c8a66))

## [9.10.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.10.1...butler-sos-v9.10.1) (2024-04-09)


### Bug Fixes

* Debugging release-please ([03759e5](https://github.com/ptarmiganlabs/butler-sos/commit/03759e5cd0971ffaddf72cb52308f148ae359d84))
* Fix incorrect zip file names for pre-compiled binaries ([f506ce1](https://github.com/ptarmiganlabs/butler-sos/commit/f506ce1e5fc254411ce9bff184fe634328b89b18))


### Miscellaneous

* Add defender-for-devops code scanning ([cfd29f3](https://github.com/ptarmiganlabs/butler-sos/commit/cfd29f307f9634b213f2bfaf7dde36afa7168b03))
* Configure scheduled Snaky code scanning ([518bffd](https://github.com/ptarmiganlabs/butler-sos/commit/518bffd70613a0032cab4d47a299b2b898d6b0fd))
* Debug MS Defender code scanning ([179a1df](https://github.com/ptarmiganlabs/butler-sos/commit/179a1df593e9d13cc6233ccd4b36f3423e73168e))
* Debugging release-please ([ba8b1ec](https://github.com/ptarmiganlabs/butler-sos/commit/ba8b1ec1b64bec9f2bc4ae24d6a76984858bd567))
* Debugging release-please... ([493dd3a](https://github.com/ptarmiganlabs/butler-sos/commit/493dd3a5086186c63279c166d02f8f8f8142bb76))
* **deps:** Update dependencies ([03b8118](https://github.com/ptarmiganlabs/butler-sos/commit/03b811800cc6b26f1075552f812acf4fba14a3a3))
* Disable MS Defender for DevOps action due to Node 16 no longer supported by GHA ([9cbe018](https://github.com/ptarmiganlabs/butler-sos/commit/9cbe018ac5d6cee30b88f09a68a99fad39cf8f94))
* Fix GH Actions triggers ([1e0d0d6](https://github.com/ptarmiganlabs/butler-sos/commit/1e0d0d690f260f03d4720ffdb8ea28d93a344505))
* Make insiders build more robust ([890962c](https://github.com/ptarmiganlabs/butler-sos/commit/890962c2c7388b0ceae0082d1ee18338848a9245))
* **master:** release butler-sos 9.10.1 ([40d759a](https://github.com/ptarmiganlabs/butler-sos/commit/40d759ac3a3f1103ea33e4c8995fb7a2195d9ba0))
* Rename code quality GH action ([e8dc094](https://github.com/ptarmiganlabs/butler-sos/commit/e8dc094fab6d734ed4c15d26f29fee712bcc78e5))
* Update MS Defender code scanning GH Action ([c80f239](https://github.com/ptarmiganlabs/butler-sos/commit/c80f239a433fe6f8a56255004c2a110e4c175704))
* Update Snyk config ([ed36d1d](https://github.com/ptarmiganlabs/butler-sos/commit/ed36d1d2e615002a1efce22b3a77a3eefe877fc8))

## [9.10.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.10.0...butler-sos-v9.10.1) (2024-04-09)


### Bug Fixes

* Debugging release-please ([03759e5](https://github.com/ptarmiganlabs/butler-sos/commit/03759e5cd0971ffaddf72cb52308f148ae359d84))


### Miscellaneous

* Add defender-for-devops code scanning ([cfd29f3](https://github.com/ptarmiganlabs/butler-sos/commit/cfd29f307f9634b213f2bfaf7dde36afa7168b03))
* Configure scheduled Snaky code scanning ([518bffd](https://github.com/ptarmiganlabs/butler-sos/commit/518bffd70613a0032cab4d47a299b2b898d6b0fd))
* Debug MS Defender code scanning ([179a1df](https://github.com/ptarmiganlabs/butler-sos/commit/179a1df593e9d13cc6233ccd4b36f3423e73168e))
* Debugging release-please ([ba8b1ec](https://github.com/ptarmiganlabs/butler-sos/commit/ba8b1ec1b64bec9f2bc4ae24d6a76984858bd567))
* Debugging release-please... ([493dd3a](https://github.com/ptarmiganlabs/butler-sos/commit/493dd3a5086186c63279c166d02f8f8f8142bb76))
* **deps:** Update dependencies ([03b8118](https://github.com/ptarmiganlabs/butler-sos/commit/03b811800cc6b26f1075552f812acf4fba14a3a3))
* Disable MS Defender for DevOps action due to Node 16 no longer supported by GHA ([9cbe018](https://github.com/ptarmiganlabs/butler-sos/commit/9cbe018ac5d6cee30b88f09a68a99fad39cf8f94))
* Fix GH Actions triggers ([1e0d0d6](https://github.com/ptarmiganlabs/butler-sos/commit/1e0d0d690f260f03d4720ffdb8ea28d93a344505))
* Make insiders build more robust ([890962c](https://github.com/ptarmiganlabs/butler-sos/commit/890962c2c7388b0ceae0082d1ee18338848a9245))
* Rename code quality GH action ([e8dc094](https://github.com/ptarmiganlabs/butler-sos/commit/e8dc094fab6d734ed4c15d26f29fee712bcc78e5))
* Update MS Defender code scanning GH Action ([c80f239](https://github.com/ptarmiganlabs/butler-sos/commit/c80f239a433fe6f8a56255004c2a110e4c175704))
* Update Snyk config ([ed36d1d](https://github.com/ptarmiganlabs/butler-sos/commit/ed36d1d2e615002a1efce22b3a77a3eefe877fc8))

## [9.10.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.9.1...v9.10.0) (2024-02-17)


### Features

* Configurable headers when getting health data from Sense ([a4a27dd](https://github.com/ptarmiganlabs/butler-sos/commit/a4a27ddc3698242153f4e0072aa91022932a7366)), closes [#720](https://github.com/ptarmiganlabs/butler-sos/issues/720)

## [9.9.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.9.0...v9.9.1) (2024-02-17)


### Bug Fixes

* Version debuggig ([6c0b6ea](https://github.com/ptarmiganlabs/butler-sos/commit/6c0b6ea0dbde02a090ad6fccf62ed39b09f8f540))

## [9.9.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.8.0...v9.9.0) (2024-02-17)


### Miscellaneous Chores

* release 9.9.0 ([96fbbc9](https://github.com/ptarmiganlabs/butler-sos/commit/96fbbc9ae811c59e8d593f310502373773349dec))

## [9.8.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.7.1...v9.8.0) (2023-12-14)


### Features

* **config:** Include sample config file in release ZIP ([4c650d7](https://github.com/ptarmiganlabs/butler-sos/commit/4c650d74ccbd9f48b3ef234a6328b2235f4f8bbf)), closes [#689](https://github.com/ptarmiganlabs/butler-sos/issues/689)
* **influxdb:** Store Butler SOS version as tag when storing uptime data ([28e7878](https://github.com/ptarmiganlabs/butler-sos/commit/28e78789c122ad4feb636a41f9e26710f2f32454)), closes [#688](https://github.com/ptarmiganlabs/butler-sos/issues/688)


### Miscellaneous

* **deps:** Update dependencies ([27a892e](https://github.com/ptarmiganlabs/butler-sos/commit/27a892e1c53b774954bd0bb20ad2c4d55914cba7))

## [9.7.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.7.0...v9.7.1) (2023-11-28)


### Bug Fixes

* Write to InfluxDB even when there is no app ID present ([b92cd2d](https://github.com/ptarmiganlabs/butler-sos/commit/b92cd2d8db761448606a7932ada0dabc22f68c2c)), closes [#678](https://github.com/ptarmiganlabs/butler-sos/issues/678)


### Miscellaneous

* Add shell script to send test user events ([958236e](https://github.com/ptarmiganlabs/butler-sos/commit/958236ed2efcd816036d574b9d0984f006755bfa))
* **deps:** Update dependencies ([dd494a4](https://github.com/ptarmiganlabs/butler-sos/commit/dd494a4703e6e99568b318ba7e1bf5e84e1289a3))

## [9.7.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.6.4...v9.7.0) (2023-11-26)


### Features

* **user-event:** Add app id/name to user event logging ([5298866](https://github.com/ptarmiganlabs/butler-sos/commit/5298866939e913eb76d425fe6dcabf2cd6ddbd26)), closes [#674](https://github.com/ptarmiganlabs/butler-sos/issues/674)
* **user-event:** Add browser & OS info to user events ([396b76d](https://github.com/ptarmiganlabs/butler-sos/commit/396b76df1f631949957c381ca2e5c2dab03043c5)), closes [#673](https://github.com/ptarmiganlabs/butler-sos/issues/673)

## [9.6.4](https://github.com/ptarmiganlabs/butler-sos/compare/v9.6.3...v9.6.4) (2023-11-25)


### Bug Fixes

* Change default Influxdb config settings to avoid startup warning ([7e9ef40](https://github.com/ptarmiganlabs/butler-sos/commit/7e9ef40b04c1a29daffdf3d64a2b02d68b8a5443))


### Miscellaneous

* **deps:** Bump setup-node to v4 ([8bda3b0](https://github.com/ptarmiganlabs/butler-sos/commit/8bda3b0ac27a2c21ff3579a87f53a47725e9283c))
* **deps:** Update dependencies to stay safe and secure ([684417a](https://github.com/ptarmiganlabs/butler-sos/commit/684417a599792c65d8e535b8ddd8ca251082b48c))
* **deps:** Update deps Snyk and Prettier ([ae5bc0c](https://github.com/ptarmiganlabs/butler-sos/commit/ae5bc0c976a72c6280cccc62d3a154363b00540b))
* Switch to Node 20 ([a4bf1bf](https://github.com/ptarmiganlabs/butler-sos/commit/a4bf1bf7788661c840615900bd8a5d14cef776a5))

## [9.6.3](https://github.com/ptarmiganlabs/butler-sos/compare/v9.6.2...v9.6.3) (2023-09-23)


### Bug Fixes

* **deps:** update dependency eslint to v8.50.0 ([bb15f73](https://github.com/ptarmiganlabs/butler-sos/commit/bb15f73c4c93343a321e5bf36389cd1c467f0951))


### Miscellaneous

* **deps:** update actions/checkout action to v4 ([d4906ab](https://github.com/ptarmiganlabs/butler-sos/commit/d4906abfaf9a3e491ef0bace568dce2b1c9d34fd))
* **deps:** update crazy-max/ghaction-virustotal action to v4 ([7e18183](https://github.com/ptarmiganlabs/butler-sos/commit/7e18183fc6c1911a61527e19c751759200fdcad5))
* **deps:** Update dependencies ([750790d](https://github.com/ptarmiganlabs/butler-sos/commit/750790d79310dbf51f8707fa9831775ca8b5381e))
* **deps:** update docker/build-push-action action to v5 ([52b8773](https://github.com/ptarmiganlabs/butler-sos/commit/52b8773662ab782ca02314e7a57faae24a9a8a9f))
* **deps:** update docker/login-action action to v3 ([9693cc9](https://github.com/ptarmiganlabs/butler-sos/commit/9693cc9a711e179a02a1af8af4671b12ebf69ee7))
* **deps:** update docker/metadata-action action to v5 ([18c3934](https://github.com/ptarmiganlabs/butler-sos/commit/18c3934282933d588e7771b9d33a706f3d3ce7de))
* **deps:** update docker/setup-buildx-action action to v3 ([a3dc2c2](https://github.com/ptarmiganlabs/butler-sos/commit/a3dc2c2aff78ceff761045ad3e156a0c13844886))
* **deps:** update docker/setup-qemu-action action to v3 ([eae1706](https://github.com/ptarmiganlabs/butler-sos/commit/eae1706399bfc18b654af3b50a135f2e2790edeb))

## [9.6.2](https://github.com/ptarmiganlabs/butler-sos/compare/v9.6.1...v9.6.2) (2023-08-22)


### Bug Fixes

* Add missing entries to template config file ([d850543](https://github.com/ptarmiganlabs/butler-sos/commit/d85054395c9590321b36aaf8dadb90842692ffef)), closes [#600](https://github.com/ptarmiganlabs/butler-sos/issues/600)
* Make thirdPartyToolsCredentials section in config file optional ([c20927b](https://github.com/ptarmiganlabs/butler-sos/commit/c20927bf05dbdd30cacabdb77c033b0fe208f7e1)), closes [#600](https://github.com/ptarmiganlabs/butler-sos/issues/600)

## [9.6.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.6.0...v9.6.1) (2023-08-21)


### Bug Fixes

* Make InfluxDB debug msgs during startup more informative ([212fc72](https://github.com/ptarmiganlabs/butler-sos/commit/212fc721b6971407d60521c838b563ec55cf2cae)), closes [#596](https://github.com/ptarmiganlabs/butler-sos/issues/596)
* Make QS cert passphrase optional ([9e77d10](https://github.com/ptarmiganlabs/butler-sos/commit/9e77d1080da2e04ff498d629cc76d952a499f26d))
* Won't start when no config file specified on command line ([d1d0090](https://github.com/ptarmiganlabs/butler-sos/commit/d1d00902c6f6c5829024ccff2a55a399a5603970))

## [9.6.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.5.3...v9.6.0) (2023-08-21)


### Features

* **config:** Config file verification ([8e3e6f4](https://github.com/ptarmiganlabs/butler-sos/commit/8e3e6f4178e931effc882286eaf07055495fafe0)), closes [#585](https://github.com/ptarmiganlabs/butler-sos/issues/585)


### Miscellaneous

* **deps-dev:** Bump semver from 6.3.0 to 6.3.1 ([24b8d35](https://github.com/ptarmiganlabs/butler-sos/commit/24b8d35df52840caed2b7fed738c15675593085f))
* **deps:** Update dependencies to stay safe and secure ([9980039](https://github.com/ptarmiganlabs/butler-sos/commit/998003974fe96cc2743b7461f3c0202e4e064681))


### Refactoring

* More consistent source code structure ([d52a029](https://github.com/ptarmiganlabs/butler-sos/commit/d52a029fc4abe0f7b07832d5f46dae5d6a414368))

## [9.5.3](https://github.com/ptarmiganlabs/butler-sos/compare/v9.5.2...v9.5.3) (2023-08-18)


### Bug Fixes

* **deps:** update dependency pg to v8.11.3 ([51d2c9c](https://github.com/ptarmiganlabs/butler-sos/commit/51d2c9c812aa0db23de43a2a815bccc368b610e5))
* **deps:** update dependency posthog-node to v3.1.2 ([1a1817f](https://github.com/ptarmiganlabs/butler-sos/commit/1a1817f43f7595e1686dc0537a098d17fc97bece))
* **docker:** Fix broken Docker image ([16f57cd](https://github.com/ptarmiganlabs/butler-sos/commit/16f57cd960187f6b474cf389656ec484cd8cc1be))
* **telemetry:** Set telemetry reporting interval to 12 hours ([cb2f518](https://github.com/ptarmiganlabs/butler-sos/commit/cb2f518c1981f5737fda4cef914b9b595f438f6e)), closes [#581](https://github.com/ptarmiganlabs/butler-sos/issues/581)
* Update README.md ([d043446](https://github.com/ptarmiganlabs/butler-sos/commit/d043446de950aaa3ceb1f153ae3ef93044f88dea))


### Miscellaneous

* **deps:** update dependency snyk to v1.1203.0 ([835444d](https://github.com/ptarmiganlabs/butler-sos/commit/835444ddc5a283181f17a1daa8941f98a63b22a8))
* Fine tuning of build pipeline ([2d7ef9b](https://github.com/ptarmiganlabs/butler-sos/commit/2d7ef9bd018f4f5f8e5022e2afec0437121fb583))


### Documentation

* FIxing typos in readme file ([6d9920f](https://github.com/ptarmiganlabs/butler-sos/commit/6d9920f5ca7786181b7b249b8a61de9660004360))
* Update docs ([be1ef8d](https://github.com/ptarmiganlabs/butler-sos/commit/be1ef8d54649f4d1b054dad41d1d3f462e5cd21b))

## [9.5.2](https://github.com/ptarmiganlabs/butler-sos/compare/v9.5.1...v9.5.2) (2023-08-16)


### Bug Fixes

* **deps:** update dependency mqtt to v5.0.3 ([8bb01ca](https://github.com/ptarmiganlabs/butler-sos/commit/8bb01caae1395434143d1b3768678c9c94a9f201))
* Tweaking CI... ([67f7823](https://github.com/ptarmiganlabs/butler-sos/commit/67f7823c80aeb722506fd726a203a11374090b53))
* Update Dockerfile ([00cb3a5](https://github.com/ptarmiganlabs/butler-sos/commit/00cb3a571f81843a6b27fa7c0f90de38b33b681f))

## [9.5.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.5.0...v9.5.1) (2023-08-16)


### Bug Fixes

* Update ci.yaml ([4e9326d](https://github.com/ptarmiganlabs/butler-sos/commit/4e9326d0e65f5fbb22ee60019731590688bdfcf2))


### Refactoring

* Tweak CI ([989db19](https://github.com/ptarmiganlabs/butler-sos/commit/989db197240b1aaf83f8c0d5cf6b853cc729b441))

## [9.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.5.2...v9.5.0) (2023-08-16)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))
* **telemetry:** Replace existing telemetry solution with PostHog ([0f60edc](https://github.com/ptarmiganlabs/butler-sos/commit/0f60edcdd421fd4956b8e26897ad75b4239fad26)), closes [#523](https://github.com/ptarmiganlabs/butler-sos/issues/523)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))
* **build:** Disable Docker image build status via MQTT ([84c1bae](https://github.com/ptarmiganlabs/butler-sos/commit/84c1bae136a9fedca52b7cb21fe51ec4d56006f8))
* **build:** Fix broken Docker build ([eaa36d3](https://github.com/ptarmiganlabs/butler-sos/commit/eaa36d307b74be3bc787db5d5c93b5681a535044))
* **docs:** Status badges in README now show as intended ([5b154af](https://github.com/ptarmiganlabs/butler-sos/commit/5b154af26bf4c7a16a743c040565f0e450e84976))
* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))
* Refine Docker image build ([2a07f8a](https://github.com/ptarmiganlabs/butler-sos/commit/2a07f8a259a8e1e936b841dc4a17182a10767f94))


### Miscellaneous

* **build:** Clean up build script ([5a42aad](https://github.com/ptarmiganlabs/butler-sos/commit/5a42aad08757b141c8c8cbb5a12eab4e019ce5e3))
* **deps:** Update dependencies to stay safe and secure ([cfee6f7](https://github.com/ptarmiganlabs/butler-sos/commit/cfee6f7e739f9ee495e4f70054e5b50dc7f48dcb))
* **deps:** Update dependencies to stay safe and secure ([3244a0d](https://github.com/ptarmiganlabs/butler-sos/commit/3244a0dabc07a5e27a27b62fd495448c56f992a4))
* **deps:** Update dependencies to stay safe and secure ([48efac0](https://github.com/ptarmiganlabs/butler-sos/commit/48efac0041dbccf604b325f5732c40df424b9172))
* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))
* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))
* Fix broken builds ([00cef7b](https://github.com/ptarmiganlabs/butler-sos/commit/00cef7b68547c1839db268fff76e370c191ceb89))
* **master:** release 9.3.2 ([6211b5a](https://github.com/ptarmiganlabs/butler-sos/commit/6211b5ab0404dd95649971a734d6ced6383ba9f1))
* **master:** release 9.3.3 ([6d920a5](https://github.com/ptarmiganlabs/butler-sos/commit/6d920a5c9a9b525c36029cfc686b3b550d4e37c2))
* **master:** release 9.4.0 ([084b336](https://github.com/ptarmiganlabs/butler-sos/commit/084b336da413466dfc1df0be53fbf7fd19e7561d))
* **master:** release 9.4.1 ([5888553](https://github.com/ptarmiganlabs/butler-sos/commit/58885533cf077b251d70c046f35b3090f0d85fca))
* **master:** release 9.5.2 ([fd99774](https://github.com/ptarmiganlabs/butler-sos/commit/fd99774c983be5b864f38c5ca3c1a602ff697e02))
* **master:** release butler-sos 9.5.0 ([76f3b18](https://github.com/ptarmiganlabs/butler-sos/commit/76f3b18d14bcac4b78fcfbf83bbb6921808b6128))
* **master:** release butler-sos 9.5.0 ([e3c5ed1](https://github.com/ptarmiganlabs/butler-sos/commit/e3c5ed147a1d62d45921b62e9dab78031c469fbf))
* **master:** release butler-sos 9.5.0 ([ab5c2ec](https://github.com/ptarmiganlabs/butler-sos/commit/ab5c2ec7b055f68428682b0cbe59abda9aacf050))
* **master:** release butler-sos 9.5.0 ([d5edb61](https://github.com/ptarmiganlabs/butler-sos/commit/d5edb61cec4afc1278847ba1054f5f9b96d6e588))
* **master:** release butler-sos 9.5.0 ([49bfff2](https://github.com/ptarmiganlabs/butler-sos/commit/49bfff29550a54eb74791e9f2d2dbe4862734c29))
* **master:** release butler-sos 9.5.1 ([ad2255c](https://github.com/ptarmiganlabs/butler-sos/commit/ad2255c9c24f68d0adb5255159fa5a849ab880e4))
* **master:** release butler-sos 9.5.2 ([9f235d9](https://github.com/ptarmiganlabs/butler-sos/commit/9f235d9f438f09879b80f50cd9a75769ed15311b))
* Sign Win binaries, upload binaries to antivirus scanner ([da537d8](https://github.com/ptarmiganlabs/butler-sos/commit/da537d8210024d0319b64555f3e39cdef02966a1))


### Refactoring

* Change structure of source code for better maintainability ([a4ebe4e](https://github.com/ptarmiganlabs/butler-sos/commit/a4ebe4e2cacac0c104895b514f691b7ce6ba98f1))


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))

## [9.5.2](https://github.com/ptarmiganlabs/butler-sos/compare/v9.5.2...v9.5.2) (2023-08-16)


### Bug Fixes

* **build:** Fix broken Docker build ([eaa36d3](https://github.com/ptarmiganlabs/butler-sos/commit/eaa36d307b74be3bc787db5d5c93b5681a535044))


### Miscellaneous

* **master:** release butler-sos 9.5.2 ([9f235d9](https://github.com/ptarmiganlabs/butler-sos/commit/9f235d9f438f09879b80f50cd9a75769ed15311b))


### Refactoring

* Change structure of source code for better maintainability ([a4ebe4e](https://github.com/ptarmiganlabs/butler-sos/commit/a4ebe4e2cacac0c104895b514f691b7ce6ba98f1))

## [9.5.2](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.1...butler-sos-v9.5.2) (2023-08-16)


### Bug Fixes

* **build:** Fix broken Docker build ([eaa36d3](https://github.com/ptarmiganlabs/butler-sos/commit/eaa36d307b74be3bc787db5d5c93b5681a535044))

## [9.5.1](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.0...butler-sos-v9.5.1) (2023-08-16)


### Bug Fixes

* **build:** Disable Docker image build status via MQTT ([84c1bae](https://github.com/ptarmiganlabs/butler-sos/commit/84c1bae136a9fedca52b7cb21fe51ec4d56006f8))
* **docs:** Status badges in README now show as intended ([5b154af](https://github.com/ptarmiganlabs/butler-sos/commit/5b154af26bf4c7a16a743c040565f0e450e84976))


### Miscellaneous

* **build:** Clean up build script ([5a42aad](https://github.com/ptarmiganlabs/butler-sos/commit/5a42aad08757b141c8c8cbb5a12eab4e019ce5e3))

## [9.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.0...butler-sos-v9.5.0) (2023-08-15)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))
* **telemetry:** Replace existing telemetry solution with PostHog ([0f60edc](https://github.com/ptarmiganlabs/butler-sos/commit/0f60edcdd421fd4956b8e26897ad75b4239fad26)), closes [#523](https://github.com/ptarmiganlabs/butler-sos/issues/523)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))
* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))


### Miscellaneous

* **deps:** Update dependencies to stay safe and secure ([cfee6f7](https://github.com/ptarmiganlabs/butler-sos/commit/cfee6f7e739f9ee495e4f70054e5b50dc7f48dcb))
* **deps:** Update dependencies to stay safe and secure ([3244a0d](https://github.com/ptarmiganlabs/butler-sos/commit/3244a0dabc07a5e27a27b62fd495448c56f992a4))
* **deps:** Update dependencies to stay safe and secure ([48efac0](https://github.com/ptarmiganlabs/butler-sos/commit/48efac0041dbccf604b325f5732c40df424b9172))
* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))
* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))
* Fix broken builds ([00cef7b](https://github.com/ptarmiganlabs/butler-sos/commit/00cef7b68547c1839db268fff76e370c191ceb89))
* **master:** release 9.3.2 ([6211b5a](https://github.com/ptarmiganlabs/butler-sos/commit/6211b5ab0404dd95649971a734d6ced6383ba9f1))
* **master:** release 9.3.3 ([6d920a5](https://github.com/ptarmiganlabs/butler-sos/commit/6d920a5c9a9b525c36029cfc686b3b550d4e37c2))
* **master:** release 9.4.0 ([084b336](https://github.com/ptarmiganlabs/butler-sos/commit/084b336da413466dfc1df0be53fbf7fd19e7561d))
* **master:** release 9.4.1 ([5888553](https://github.com/ptarmiganlabs/butler-sos/commit/58885533cf077b251d70c046f35b3090f0d85fca))
* **master:** release butler-sos 9.5.0 ([e3c5ed1](https://github.com/ptarmiganlabs/butler-sos/commit/e3c5ed147a1d62d45921b62e9dab78031c469fbf))
* **master:** release butler-sos 9.5.0 ([ab5c2ec](https://github.com/ptarmiganlabs/butler-sos/commit/ab5c2ec7b055f68428682b0cbe59abda9aacf050))
* **master:** release butler-sos 9.5.0 ([d5edb61](https://github.com/ptarmiganlabs/butler-sos/commit/d5edb61cec4afc1278847ba1054f5f9b96d6e588))
* **master:** release butler-sos 9.5.0 ([49bfff2](https://github.com/ptarmiganlabs/butler-sos/commit/49bfff29550a54eb74791e9f2d2dbe4862734c29))
* Sign Win binaries, upload binaries to antivirus scanner ([da537d8](https://github.com/ptarmiganlabs/butler-sos/commit/da537d8210024d0319b64555f3e39cdef02966a1))


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))

## [9.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.0...butler-sos-v9.5.0) (2023-08-15)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))
* **telemetry:** Replace existing telemetry solution with PostHog ([0f60edc](https://github.com/ptarmiganlabs/butler-sos/commit/0f60edcdd421fd4956b8e26897ad75b4239fad26)), closes [#523](https://github.com/ptarmiganlabs/butler-sos/issues/523)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))
* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))


### Miscellaneous

* **deps:** Update dependencies to stay safe and secure ([48efac0](https://github.com/ptarmiganlabs/butler-sos/commit/48efac0041dbccf604b325f5732c40df424b9172))
* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))
* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))
* Fix broken builds ([00cef7b](https://github.com/ptarmiganlabs/butler-sos/commit/00cef7b68547c1839db268fff76e370c191ceb89))
* **master:** release 9.3.2 ([6211b5a](https://github.com/ptarmiganlabs/butler-sos/commit/6211b5ab0404dd95649971a734d6ced6383ba9f1))
* **master:** release 9.3.3 ([6d920a5](https://github.com/ptarmiganlabs/butler-sos/commit/6d920a5c9a9b525c36029cfc686b3b550d4e37c2))
* **master:** release 9.4.0 ([084b336](https://github.com/ptarmiganlabs/butler-sos/commit/084b336da413466dfc1df0be53fbf7fd19e7561d))
* **master:** release 9.4.1 ([5888553](https://github.com/ptarmiganlabs/butler-sos/commit/58885533cf077b251d70c046f35b3090f0d85fca))
* **master:** release butler-sos 9.5.0 ([ab5c2ec](https://github.com/ptarmiganlabs/butler-sos/commit/ab5c2ec7b055f68428682b0cbe59abda9aacf050))
* **master:** release butler-sos 9.5.0 ([d5edb61](https://github.com/ptarmiganlabs/butler-sos/commit/d5edb61cec4afc1278847ba1054f5f9b96d6e588))
* **master:** release butler-sos 9.5.0 ([49bfff2](https://github.com/ptarmiganlabs/butler-sos/commit/49bfff29550a54eb74791e9f2d2dbe4862734c29))
* Sign Win binaries, upload binaries to antivirus scanner ([da537d8](https://github.com/ptarmiganlabs/butler-sos/commit/da537d8210024d0319b64555f3e39cdef02966a1))


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))

## [9.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.0...butler-sos-v9.5.0) (2023-08-15)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))
* **telemetry:** Replace existing telemetry solution with PostHog ([0f60edc](https://github.com/ptarmiganlabs/butler-sos/commit/0f60edcdd421fd4956b8e26897ad75b4239fad26)), closes [#523](https://github.com/ptarmiganlabs/butler-sos/issues/523)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))
* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))


### Miscellaneous

* **deps:** Update dependencies to stay safe and secure ([48efac0](https://github.com/ptarmiganlabs/butler-sos/commit/48efac0041dbccf604b325f5732c40df424b9172))
* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))
* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))
* Fix broken builds ([00cef7b](https://github.com/ptarmiganlabs/butler-sos/commit/00cef7b68547c1839db268fff76e370c191ceb89))
* **master:** release 9.3.2 ([6211b5a](https://github.com/ptarmiganlabs/butler-sos/commit/6211b5ab0404dd95649971a734d6ced6383ba9f1))
* **master:** release 9.3.3 ([6d920a5](https://github.com/ptarmiganlabs/butler-sos/commit/6d920a5c9a9b525c36029cfc686b3b550d4e37c2))
* **master:** release 9.4.0 ([084b336](https://github.com/ptarmiganlabs/butler-sos/commit/084b336da413466dfc1df0be53fbf7fd19e7561d))
* **master:** release 9.4.1 ([5888553](https://github.com/ptarmiganlabs/butler-sos/commit/58885533cf077b251d70c046f35b3090f0d85fca))
* **master:** release butler-sos 9.5.0 ([d5edb61](https://github.com/ptarmiganlabs/butler-sos/commit/d5edb61cec4afc1278847ba1054f5f9b96d6e588))
* **master:** release butler-sos 9.5.0 ([49bfff2](https://github.com/ptarmiganlabs/butler-sos/commit/49bfff29550a54eb74791e9f2d2dbe4862734c29))
* Sign Win binaries, upload binaries to antivirus scanner ([da537d8](https://github.com/ptarmiganlabs/butler-sos/commit/da537d8210024d0319b64555f3e39cdef02966a1))


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))

## [9.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.0...butler-sos-v9.5.0) (2023-07-30)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))
* **telemetry:** Replace existing telemetry solution with PostHog ([0f60edc](https://github.com/ptarmiganlabs/butler-sos/commit/0f60edcdd421fd4956b8e26897ad75b4239fad26)), closes [#523](https://github.com/ptarmiganlabs/butler-sos/issues/523)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))
* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))


### Miscellaneous

* **deps:** Update dependencies to stay safe and secure ([48efac0](https://github.com/ptarmiganlabs/butler-sos/commit/48efac0041dbccf604b325f5732c40df424b9172))
* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))
* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))
* Fix broken builds ([00cef7b](https://github.com/ptarmiganlabs/butler-sos/commit/00cef7b68547c1839db268fff76e370c191ceb89))
* **master:** release 9.3.2 ([6211b5a](https://github.com/ptarmiganlabs/butler-sos/commit/6211b5ab0404dd95649971a734d6ced6383ba9f1))
* **master:** release 9.3.3 ([6d920a5](https://github.com/ptarmiganlabs/butler-sos/commit/6d920a5c9a9b525c36029cfc686b3b550d4e37c2))
* **master:** release 9.4.0 ([084b336](https://github.com/ptarmiganlabs/butler-sos/commit/084b336da413466dfc1df0be53fbf7fd19e7561d))
* **master:** release 9.4.1 ([5888553](https://github.com/ptarmiganlabs/butler-sos/commit/58885533cf077b251d70c046f35b3090f0d85fca))
* **master:** release butler-sos 9.5.0 ([49bfff2](https://github.com/ptarmiganlabs/butler-sos/commit/49bfff29550a54eb74791e9f2d2dbe4862734c29))
* Sign Win binaries, upload binaries to antivirus scanner ([da537d8](https://github.com/ptarmiganlabs/butler-sos/commit/da537d8210024d0319b64555f3e39cdef02966a1))


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))

## [9.5.0](https://github.com/ptarmiganlabs/butler-sos/compare/butler-sos-v9.5.0...butler-sos-v9.5.0) (2023-07-30)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))
* **telemetry:** Replace existing telemetry solution with PostHog ([0f60edc](https://github.com/ptarmiganlabs/butler-sos/commit/0f60edcdd421fd4956b8e26897ad75b4239fad26)), closes [#523](https://github.com/ptarmiganlabs/butler-sos/issues/523)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))
* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))


### Miscellaneous

* **deps:** Update dependencies to stay safe and secure ([48efac0](https://github.com/ptarmiganlabs/butler-sos/commit/48efac0041dbccf604b325f5732c40df424b9172))
* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))
* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))
* Fix broken builds ([00cef7b](https://github.com/ptarmiganlabs/butler-sos/commit/00cef7b68547c1839db268fff76e370c191ceb89))
* **master:** release 9.3.2 ([6211b5a](https://github.com/ptarmiganlabs/butler-sos/commit/6211b5ab0404dd95649971a734d6ced6383ba9f1))
* **master:** release 9.3.3 ([6d920a5](https://github.com/ptarmiganlabs/butler-sos/commit/6d920a5c9a9b525c36029cfc686b3b550d4e37c2))
* **master:** release 9.4.0 ([084b336](https://github.com/ptarmiganlabs/butler-sos/commit/084b336da413466dfc1df0be53fbf7fd19e7561d))
* **master:** release 9.4.1 ([5888553](https://github.com/ptarmiganlabs/butler-sos/commit/58885533cf077b251d70c046f35b3090f0d85fca))
* Sign Win binaries, upload binaries to antivirus scanner ([da537d8](https://github.com/ptarmiganlabs/butler-sos/commit/da537d8210024d0319b64555f3e39cdef02966a1))


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))

## [9.4.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.4.0...v9.4.1) (2023-03-30)


### Bug Fixes

* Fix broken Windows build pipeline ([72ab01f](https://github.com/ptarmiganlabs/butler-sos/commit/72ab01f356a3707c3ca018bc7714aa0931d3f5fe))


### Miscellaneous

* **deps:** Upgrade Docker build pipeline ([c6ad9c7](https://github.com/ptarmiganlabs/butler-sos/commit/c6ad9c7e80d28c524d934bf07e818fceebf1b1b0))

## [9.4.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.3.3...v9.4.0) (2023-03-30)


### Features

* Sign windows binaries ([9d2a311](https://github.com/ptarmiganlabs/butler-sos/commit/9d2a311fd697154d518d28692684cb52596c1a45))

## [9.3.3](https://github.com/ptarmiganlabs/butler-sos/compare/v9.3.2...v9.3.3) (2023-03-30)


### Bug Fixes

* Build process broken ([5fb2a51](https://github.com/ptarmiganlabs/butler-sos/commit/5fb2a51c0c39eca775bb5e6f51b1c11fbeab4665))

## [9.3.2](https://github.com/ptarmiganlabs/butler-sos/compare/v9.3.1...v9.3.2) (2023-03-29)


### Documentation

* Add status badge to README file ([11871c8](https://github.com/ptarmiganlabs/butler-sos/commit/11871c82aa828269ca17b3a36c692525453ecfa3))


### Miscellaneous

* **deps:** Update dependencies to stay safe and secure ([e7de02b](https://github.com/ptarmiganlabs/butler-sos/commit/e7de02b1d8244c1a62f1a60b8f45d39212bf493c))

## [9.3.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.3.0...v9.3.1) (2023-01-11)


### Miscellaneous

* **deps:** Update dependencies to stay safe & secure ([bf91c4f](https://github.com/ptarmiganlabs/butler-sos/commit/bf91c4f05a45d1d4e5422576aee082381453c649))
* **deps:** update node.js to v19 ([ba72504](https://github.com/ptarmiganlabs/butler-sos/commit/ba72504eb2ab1a6e6e3f613ce94b2c07f7eb8d97))
* **security:** Add automatic scans for updated dependencies ([e61e28e](https://github.com/ptarmiganlabs/butler-sos/commit/e61e28ee7696743af0e05a67a2d8d10bd92f43da))


### Documentation

* Clean up Markdown ([cd79b3c](https://github.com/ptarmiganlabs/butler-sos/commit/cd79b3c9aae394e787ceb224b15478c3e8198c25))

## [9.3.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.2.2...v9.3.0) (2023-01-04)


### Features

* Add virus/malware scanning of standalone binaries during build ([2aaf091](https://github.com/ptarmiganlabs/butler-sos/commit/2aaf0919b62e724b2063e17572ac2ba84364c4a7)), closes [#449](https://github.com/ptarmiganlabs/butler-sos/issues/449)


### Miscellaneous

* **deps:** Update dependencies to stay safe & secure ([600b22d](https://github.com/ptarmiganlabs/butler-sos/commit/600b22d745b1df46a47a480708ecbb1b7f393213))
* **deps:** Update dependencies to stay safe & secure ([2142590](https://github.com/ptarmiganlabs/butler-sos/commit/2142590e34ab672ed04cb9d4307c342214deef58))

## [9.2.2](https://github.com/ptarmiganlabs/butler-sos/compare/v9.2.1...v9.2.2) (2022-10-13)


### Miscellaneous

* **deps:** bump fastify from 4.5.3 to 4.8.1 ([42d6f52](https://github.com/ptarmiganlabs/butler-sos/commit/42d6f52024f5aa10239348fd94dd9750a4b2aaaf))

## [9.2.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.2.0...v9.2.1) (2022-08-27)


### Bug Fixes

* Incorrect comments in sample docker-compose files ([326cf58](https://github.com/ptarmiganlabs/butler-sos/commit/326cf5846fde12f5f149be96dc66b284a8dc2422)), closes [#439](https://github.com/ptarmiganlabs/butler-sos/issues/439)
* Unmatched server tags in sample YAML config file ([5a9d3b6](https://github.com/ptarmiganlabs/butler-sos/commit/5a9d3b67010202b58effbc22da6a17924a6e7ee0)), closes [#438](https://github.com/ptarmiganlabs/butler-sos/issues/438)


### Documentation

* Add Grafana 9 dashboard for Butler SOS 9.2 ([4c21567](https://github.com/ptarmiganlabs/butler-sos/commit/4c2156782b6130c4f03fe4f262f1c80540292744)), closes [#440](https://github.com/ptarmiganlabs/butler-sos/issues/440)

## [9.2.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.1.0...v9.2.0) (2022-08-08)


### Features

* Add support for storing Sense engine warning/error log messages in InfluxDB. ([40d784f](https://github.com/ptarmiganlabs/butler-sos/commit/40d784f037c5db57ab9ad4c5931303ae61bf914b)), closes [#435](https://github.com/ptarmiganlabs/butler-sos/issues/435)
* Make it possible to specify one or more New Relic account credentials via command line ([66cda6d](https://github.com/ptarmiganlabs/butler-sos/commit/66cda6d0ab9b9a5d1dd853ec7b8008115ad0f8b5)), closes [#429](https://github.com/ptarmiganlabs/butler-sos/issues/429)
* Specify zero or more New Relic credentials via command line option ([fccea2a](https://github.com/ptarmiganlabs/butler-sos/commit/fccea2a053e644596073af49a510e93952760e30)), closes [#429](https://github.com/ptarmiganlabs/butler-sos/issues/429)
* support for sending metrics and events to multiple New Relic accounts ([a872181](https://github.com/ptarmiganlabs/butler-sos/commit/a8721816dffac938ccc3b9783a1fec1e17d7cdeb)), closes [#417](https://github.com/ptarmiganlabs/butler-sos/issues/417)
* Write info on startup about execution type ([4e99e5f](https://github.com/ptarmiganlabs/butler-sos/commit/4e99e5f34379914c0f138f828ddeab1c5f84c5a5)), closes [#430](https://github.com/ptarmiganlabs/butler-sos/issues/430)


### Bug Fixes

* Add missing XML log appender file for QS engine service ([6b0f79a](https://github.com/ptarmiganlabs/butler-sos/commit/6b0f79a1a224e79c38fe24ca9b5c3c0132648999)), closes [#433](https://github.com/ptarmiganlabs/butler-sos/issues/433)
* Log events now correctly sent to New Relic, incl engine log events. ([54123fb](https://github.com/ptarmiganlabs/butler-sos/commit/54123fb280ac167eddfbd19e1f60cea5882eeb51)), closes [#432](https://github.com/ptarmiganlabs/butler-sos/issues/432)


### Refactoring

* Remove unnecessary handling of engine performance log messages ([f05d501](https://github.com/ptarmiganlabs/butler-sos/commit/f05d5017aa48e1950829ccf1a961379512250199)), closes [#434](https://github.com/ptarmiganlabs/butler-sos/issues/434)


### Miscellaneous

* **deps:** Updated dependencies ([7836739](https://github.com/ptarmiganlabs/butler-sos/commit/7836739c27eb2fe95e51c87232674ebceba6e907))

## [9.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/v9.0.2...v9.1.0) (2022-07-27)


### Features

* Better logging when warnings and errors occur ([f8abc64](https://github.com/ptarmiganlabs/butler-sos/commit/f8abc6427c09c99882c02b259ee1b8a831cfe332)), closes [#404](https://github.com/ptarmiganlabs/butler-sos/issues/404)


### Bug Fixes

* Send correct tags to Prometheus endpoint ([04f735e](https://github.com/ptarmiganlabs/butler-sos/commit/04f735e65aca1dd02b5aa176e78052f7f38df9e9)), closes [#422](https://github.com/ptarmiganlabs/butler-sos/issues/422)


### Refactoring

* Apply consistent formatting to all source and doc files ([2f1634e](https://github.com/ptarmiganlabs/butler-sos/commit/2f1634ebc5bd9e3aec509a680f2a033726062e75)), closes [#419](https://github.com/ptarmiganlabs/butler-sos/issues/419)
* Upgrade Prometheus metrics lib to latest version ([61d363a](https://github.com/ptarmiganlabs/butler-sos/commit/61d363a80e23dd68c984a3a4eef4a82fb9a110e6))


### Miscellaneous

* Update dependencies ([caa2f5c](https://github.com/ptarmiganlabs/butler-sos/commit/caa2f5c95af30d83dc918faf72fbfba3c36a04bb))
* update minor dependencies ([b89d155](https://github.com/ptarmiganlabs/butler-sos/commit/b89d155abf7bac4ddca06278317a3df6a97dc86f))
* upgrade to Fastify 4.x ([496f4ec](https://github.com/ptarmiganlabs/butler-sos/commit/496f4ec88c986d42eff344f5be9e2b65f5f6fe4a))

### [9.0.2](https://github.com/ptarmiganlabs/butler-sos/compare/v9.0.1...v9.0.2) (2022-05-23)


### Bug Fixes

* Properly show warnings when trying to send log events to New Relic ([8739c48](https://github.com/ptarmiganlabs/butler-sos/commit/8739c48eefb987de7d4e58d72bb9c50b6d6cfb57)), closes [#411](https://github.com/ptarmiganlabs/butler-sos/issues/411)

### [9.0.1](https://github.com/ptarmiganlabs/butler-sos/compare/v9.0.0...v9.0.1) (2022-05-16)


### Bug Fixes

* **docs:** Add missing New Relic entries to sample config file ([9a70111](https://github.com/ptarmiganlabs/butler-sos/commit/9a701111ab5086e271cd3e735b19c94613669eb7)), closes [#407](https://github.com/ptarmiganlabs/butler-sos/issues/407)

## [9.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/v8.1.2...v9.0.0) (2022-05-16)


### ⚠ BREAKING CHANGES

* Add external memory to uptime data in InfluxDB

### Features

* Add command line options to Butler SOS ([e1d6577](https://github.com/ptarmiganlabs/butler-sos/commit/e1d65778878b2d16db3b099e5a83f53659201f01)), closes [#387](https://github.com/ptarmiganlabs/butler-sos/issues/387)
* Add external memory to uptime data in InfluxDB ([45447aa](https://github.com/ptarmiganlabs/butler-sos/commit/45447aae8b2b173d7725583191e9fd018f5c4767))
* Add New Relic as destination for SenseOps metrics ([394945a](https://github.com/ptarmiganlabs/butler-sos/commit/394945af429fc80bec0ae40071a45b0f59647963))
* Add optional scrambling of user id for user events sent to New Relic ([33364f5](https://github.com/ptarmiganlabs/butler-sos/commit/33364f591ec5674ed85c90cb46407d183a1ab0fc)), closes [#398](https://github.com/ptarmiganlabs/butler-sos/issues/398)
* Send engine, proxy and session metrics to New Relic. ([0b52eb5](https://github.com/ptarmiganlabs/butler-sos/commit/0b52eb5cb222f03f7a4b18eeafdb9f700758b7ee))


### Bug Fixes

* Compress stand-alone binaries ([028c9ab](https://github.com/ptarmiganlabs/butler-sos/commit/028c9ab23695e22f4f44f09ee4a1e89b10c52efa))
* **deps:** update dependency axios to ^0.27.0 ([efce7c8](https://github.com/ptarmiganlabs/butler-sos/commit/efce7c82896c8d27d68fb3fe75b5f66ad86b3e5a))
* Include New Relic status in telemtry data ([23c292c](https://github.com/ptarmiganlabs/butler-sos/commit/23c292cae4fd0dd18fec100641952a21c425ad3f))


### Refactoring

* Make proxy related log entries easier to understand ([fafe419](https://github.com/ptarmiganlabs/butler-sos/commit/fafe41980a806dbd8bffcde3d82db1436e3322b9)), closes [#392](https://github.com/ptarmiganlabs/butler-sos/issues/392)
* Make user event log messages easier to understand ([3740a2c](https://github.com/ptarmiganlabs/butler-sos/commit/3740a2ceaf8afb7aa8ce1ffcc73d5952725dbfd7)), closes [#396](https://github.com/ptarmiganlabs/butler-sos/issues/396)
* More relvant log prefixes for proxy session logging ([76ab969](https://github.com/ptarmiganlabs/butler-sos/commit/76ab969d1f8b0c1dd2a1e435f61296121ec8e7ef)), closes [#392](https://github.com/ptarmiganlabs/butler-sos/issues/392)


### Miscellaneous

* **deps:** update docker/build-push-action action to v3 ([c04b422](https://github.com/ptarmiganlabs/butler-sos/commit/c04b4226e9ce0c8dde904ceb986bccf66c6a4aac))
* **deps:** update docker/login-action action to v2 ([907c6bf](https://github.com/ptarmiganlabs/butler-sos/commit/907c6bf485b3daa4b6191880f623c958a567c7e8))
* **deps:** update docker/metadata-action action to v4 ([99f1fbf](https://github.com/ptarmiganlabs/butler-sos/commit/99f1fbffc9fdad3129ab3096c1dd9f3a3ac38b8f))
* **deps:** update docker/setup-buildx-action action to v2 ([c488648](https://github.com/ptarmiganlabs/butler-sos/commit/c488648b7e929849a7bb0f64cee144efd8dce8d6))
* **deps:** update docker/setup-qemu-action action to v2 ([b1352a2](https://github.com/ptarmiganlabs/butler-sos/commit/b1352a274ea334acb4ca73293ccb2c40bc209dac))
* **deps:** update github/codeql-action action to v2 ([f01bfad](https://github.com/ptarmiganlabs/butler-sos/commit/f01bfadd210f90ba0f7c062d41f6f41e7fff4508))
* **deps:** update node.js to v18 ([9276b68](https://github.com/ptarmiganlabs/butler-sos/commit/9276b68a8a756661c98d872bc5432d202ac091c9))

### [8.1.2](https://github.com/ptarmiganlabs/butler-sos/compare/v8.1.1...v8.1.2) (2022-04-09)


### Bug Fixes

* **deps:** update dependency eslint-config-prettier to v8.5.0 ([3331840](https://github.com/ptarmiganlabs/butler-sos/commit/3331840476da16287b891c0f142d38e65b0aebaf))
* **deps:** update dependency url-join to v5 ([ecc997f](https://github.com/ptarmiganlabs/butler-sos/commit/ecc997f3fb082bb7f8209d97a71ed6d47363a739))


### Miscellaneous

* **deps:** bump moment from 2.29.1 to 2.29.2 ([120888d](https://github.com/ptarmiganlabs/butler-sos/commit/120888dc58812647f6d94d90945c2bb6599e58f1))
* **deps:** update actions/checkout action to v3 ([4acf81c](https://github.com/ptarmiganlabs/butler-sos/commit/4acf81ce8ec8209992a75806857dec902dc8eae8))
* **deps:** update actions/download-artifact action to v3 ([c8ea704](https://github.com/ptarmiganlabs/butler-sos/commit/c8ea7042c20be155695b03c321ef3ffa9a776b11))
* **deps:** update actions/upload-artifact action to v3 ([776c4e9](https://github.com/ptarmiganlabs/butler-sos/commit/776c4e987aad46a579d10a1930859e4565ad3473))
* **deps:** update dependency prettier to v2.6.2 ([04456f7](https://github.com/ptarmiganlabs/butler-sos/commit/04456f752f11709ca67a755b99a00e60ad43b248))

### [8.1.1](https://github.com/ptarmiganlabs/butler-sos/compare/v8.1.0...v8.1.1) (2022-02-19)


### Bug Fixes

* Incorrect parsing of git tags > Incorrect Docker tags ([728c16a](https://github.com/ptarmiganlabs/butler-sos/commit/728c16a5f9cbdae8d36686fc8c75a8aea97f49f7))

## [8.1.0](https://github.com/ptarmiganlabs/butler-sos/compare/v8.0.0...v8.1.0) (2022-02-19)


### Features

* Scan for vulnerabilities as part of each release ([9d0d18d](https://github.com/ptarmiganlabs/butler-sos/commit/9d0d18df77e7ddc989cb0b1752f7d8c5b8119cd9)), closes [#361](https://github.com/ptarmiganlabs/butler-sos/issues/361)


### Bug Fixes

* Clean up Docker images ([d818060](https://github.com/ptarmiganlabs/butler-sos/commit/d81806038e00e4eeb6837d255918ea545f979102)), closes [#363](https://github.com/ptarmiganlabs/butler-sos/issues/363)
* Move docker-compose demo files to docs folder ([9f7a063](https://github.com/ptarmiganlabs/butler-sos/commit/9f7a0635b66412cbaa18e151ff6371cc1a64692e)), closes [#362](https://github.com/ptarmiganlabs/butler-sos/issues/362)

## [8.0.0](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.11...v8.0.0) (2022-02-19)


### ⚠ BREAKING CHANGES

* Restructure repository to get better working CI

### Bug Fixes

* CI debugging ([783a59b](https://github.com/ptarmiganlabs/butler-sos/commit/783a59b38f3542fb8352eb01ceece1a4fb0e90a4))
* Restructure repository to get better working CI ([dec58ce](https://github.com/ptarmiganlabs/butler-sos/commit/dec58ce7943f73957c8159573246a9fef5ddaf26)), closes [#357](https://github.com/ptarmiganlabs/butler-sos/issues/357)

### [7.1.9](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.8...v7.1.9) (2022-02-19)


### Bug Fixes

* App signing for macOS ([3585a70](https://github.com/ptarmiganlabs/butler-sos/commit/3585a701b8296892bee4862338179136a2526293))

### [7.1.8](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.7...v7.1.8) (2022-02-19)


### Bug Fixes

* Debug standalone executables ([298b076](https://github.com/ptarmiganlabs/butler-sos/commit/298b0767810b7ccdd80efaf99c5ef1ffec8fcb5a))

### [7.1.7](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.6...v7.1.7) (2022-02-19)


### Bug Fixes

* macOS app signing ([74c7559](https://github.com/ptarmiganlabs/butler-sos/commit/74c75591d347e5ab5b647c73ddec34480df0ab4b))

### [7.1.6](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.5...v7.1.6) (2022-02-19)


### Bug Fixes

* Fix macOS app signing ([94bd512](https://github.com/ptarmiganlabs/butler-sos/commit/94bd5121d80dbe03056c1c2fa4de8aaf3577fcb8))

### [7.1.5](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.4...v7.1.5) (2022-02-19)


### Bug Fixes

* Broken CI for macOS executable ([2b96667](https://github.com/ptarmiganlabs/butler-sos/commit/2b96667a6121e41e4c9b672a64b8e4487b5bf1c1))

### [7.1.4](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.3...v7.1.4) (2022-02-19)


### Bug Fixes

* Broken CI for macOS executable ([be80745](https://github.com/ptarmiganlabs/butler-sos/commit/be80745a8b1f0b4c4727860f573348630ffeb1ae))

### [7.1.3](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.2...v7.1.3) (2022-02-19)


### Bug Fixes

* CI tweaking ([49f2268](https://github.com/ptarmiganlabs/butler-sos/commit/49f22680171451484b5f1282c76c92f0ef6569e3))

### [7.1.2](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.1...v7.1.2) (2022-02-19)


### Bug Fixes

* CI tweaking ([3e0d357](https://github.com/ptarmiganlabs/butler-sos/commit/3e0d357f0456d2ee5dfdc42ae87f6e6dce86c677))
* CI tweaking ([56d25de](https://github.com/ptarmiganlabs/butler-sos/commit/56d25de0ef4cdf0c4ac6417e5083e88c50f97e6b))

### [7.1.1](https://github.com/ptarmiganlabs/butler-sos/compare/v7.1.0...v7.1.1) (2022-02-19)


### Documentation

* CI tweaking ([9107993](https://github.com/ptarmiganlabs/butler-sos/commit/9107993c912a8fdbc6cf6f06900f0cff8a168d6e))
