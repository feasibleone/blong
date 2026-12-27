# Changelog

## [1.79.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.78.0...blong-gogo-v1.79.0) (2026-12-27)


### Features

* add HTTP liveness and readiness probes with metric thresholds ([ef0cc67](https://github.com/feasibleone/blong/commit/ef0cc67d4a1d4648f69640b81ecd3464f9a9ebbc))

## [1.78.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.77.1...blong-gogo-v1.78.0) (2026-12-27)


### Features

* question-driven plan workflow, ticket activation, channel state titles and failure diagnostics ([0abd0e1](https://github.com/feasibleone/blong/commit/0abd0e156d0814080095e50c8411adafcad77a27))

## [1.77.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.77.0...blong-gogo-v1.77.1) (2026-12-26)


### Bug Fixes

* worker ping ([75306f0](https://github.com/feasibleone/blong/commit/75306f0147fde3517d0b84499c2b2369742c33e6))

## [1.77.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.76.0...blong-gogo-v1.77.0) (2026-12-26)


### Features

* upgrade blong-gogo major dependencies with a no-regression verification gate ([#615](https://github.com/feasibleone/blong/issues/615)) ([56e8329](https://github.com/feasibleone/blong/commit/56e8329b37fee53fddeeb79a1a07407808af66c1))

## [1.76.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.75.0...blong-gogo-v1.76.0) (2026-12-25)


### Features

* real types in gateway validations and generated handler schemas ([a408481](https://github.com/feasibleone/blong/commit/a4084811441076a380c542ed5b4199da8c2054b6))


### Bug Fixes

* make table-schema validation decode-safe and serializable ([3c3b427](https://github.com/feasibleone/blong/commit/3c3b42737eeb168c9e274c25d11c92f4b61946bb))

## [1.75.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.74.0...blong-gogo-v1.75.0) (2026-12-24)


### Features

* **blong-dev:** planning from memory — rationale entries and Hindsight groups ([a44f466](https://github.com/feasibleone/blong/commit/a44f466db1274b81eac6c050b379a20bc2e6c69a))


### Bug Fixes

* deploy ([5f70e1b](https://github.com/feasibleone/blong/commit/5f70e1b207b13308fcc4199475743fa91e729fe6))
* empty folder ([4d0a791](https://github.com/feasibleone/blong/commit/4d0a791bfe248e706a2b27cf81e047867bc24dde))

## [1.74.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.73.1...blong-gogo-v1.74.0) (2026-12-23)


### Features

* primitive conformance placement, shape checks and discovery summary ([1fbcef3](https://github.com/feasibleone/blong/commit/1fbcef39d3e99f5f3d19ef5f923c6643f0e987e7))
* upgrade blong-gogo minor and patch dependencies ([#574](https://github.com/feasibleone/blong/issues/574)) ([51abbd6](https://github.com/feasibleone/blong/commit/51abbd61479ba80af11d1cdb6c4305ad93b3a21f))


### Bug Fixes

* ignore missing core_resource when mapping foreign-key refusals ([ffefefd](https://github.com/feasibleone/blong/commit/ffefefd5f0deffe11ff926f48a55b10f625bf9a5))
* repair CI failures from the dependency upgrade ([5a68356](https://github.com/feasibleone/blong/commit/5a683568d585eb7a554a51b5fc85b521ac028fb3))
* restore CI after conformance rollout ([1025673](https://github.com/feasibleone/blong/commit/1025673a74c2b0bd0075d5f28c63b473f116c36f))
* restore CI fixtures after conformance rollout ([5b5ce95](https://github.com/feasibleone/blong/commit/5b5ce95dacb8041606f8dec74a4776135fbe0a9d))

## [1.73.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.73.0...blong-gogo-v1.73.1) (2026-12-23)


### Bug Fixes

* CI failure ([599dfc8](https://github.com/feasibleone/blong/commit/599dfc8d18c40a8fb8c771df846f28e5a430c7a0))
* ticket sync ([768d0d2](https://github.com/feasibleone/blong/commit/768d0d2904fba954f59b09ee3cd098a997008f7b))

## [1.73.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.72.1...blong-gogo-v1.73.0) (2026-12-22)


### Features

* route session expiry to login popup and show user role cards ([22b7e2e](https://github.com/feasibleone/blong/commit/22b7e2e8a8ec46d4b93955069db6e2a7df151d4d))


### Bug Fixes

* switch to Kafka fork for bug fixes ([72ab30a](https://github.com/feasibleone/blong/commit/72ab30a6ffdb73d00eb9fd838c2a5fa0427c0723))

## [1.72.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.72.0...blong-gogo-v1.72.1) (2026-12-21)


### Bug Fixes

* CodeQL alerts ([f1d0774](https://github.com/feasibleone/blong/commit/f1d0774c75e0cdb38de52e2c54c55093132def24))
* config validation ([2a3ecb6](https://github.com/feasibleone/blong/commit/2a3ecb6d3a7312671e41d1353ecb1a743cee3286))
* **kustomize:** make watch-mode fs edits work and complete suite smoke ([87e2547](https://github.com/feasibleone/blong/commit/87e25473e0107ffa28c4dcc762c20241c7a57b79))

## [1.72.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.71.0...blong-gogo-v1.72.0) (2026-12-20)


### Features

* **artifact:** exclude dev paths and browser-only deps from deploy trees ([e87dc0d](https://github.com/feasibleone/blong/commit/e87dc0d2398249e02e8134a71017c4a143ecec92))
* narrow the framework boundary and artifact surface ([eb8c429](https://github.com/feasibleone/blong/commit/eb8c4292ac59970d9d47a5cee7db28d8f8de4894))


### Bug Fixes

* CI failure ([7a66e5b](https://github.com/feasibleone/blong/commit/7a66e5bf631cbea1553409da2b19daba05aa479f))

## [1.71.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.70.0...blong-gogo-v1.71.0) (2026-12-20)


### Features

* **audit:** prefixed audit columns, migration user and qb.audit helper ([0d8f4b9](https://github.com/feasibleone/blong/commit/0d8f4b95f00f167a37c19ad28128635196acb4c5))


### Bug Fixes

* **audit:** strip caller round-tripped audit columns from generic writes ([c2eb386](https://github.com/feasibleone/blong/commit/c2eb38677bc0c1777139a09d7e1c602ee1a9302e))

## [1.70.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.69.0...blong-gogo-v1.70.0) (2026-12-19)


### Features

* generated MySQL stored procedures for multi-crud ([#555](https://github.com/feasibleone/blong/issues/555)) ([d818bb5](https://github.com/feasibleone/blong/commit/d818bb5d96a459c3609d9d6651f43c7b6f75a41c))


### Bug Fixes

* address code scanning alerts ([3df00de](https://github.com/feasibleone/blong/commit/3df00de050f85a61a61451a75a0228ed44c984cb))
* blong-operator portal ([a495892](https://github.com/feasibleone/blong/commit/a495892e5748ccaf7b2cce66b0f3adf6f68838eb))
* browser.config.get, uid handling ([71d3c7c](https://github.com/feasibleone/blong/commit/71d3c7ca7b337566568cdc56d51e057a004f7e03))
* CI failure ([65bc3f9](https://github.com/feasibleone/blong/commit/65bc3f9d4f0b720c8ce503bb48a07c3448fb4ba8))
* support auto-increment keys in generated procedures and keep procedure paths ([21dd269](https://github.com/feasibleone/blong/commit/21dd2696bfbc886775fb060f76311ed6b149d739))

## [1.69.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.68.0...blong-gogo-v1.69.0) (2026-12-18)


### Features

* agent session steer and stop ([dce0571](https://github.com/feasibleone/blong/commit/dce0571c37e70390a1f45a176891b3a8b16d0097))
* API docs from the portal [#542](https://github.com/feasibleone/blong/issues/542) ([2ea8b27](https://github.com/feasibleone/blong/commit/2ea8b2794d310ef03f181a23f00a6d9e63acbaad))


### Bug Fixes

* CI failure ([bf7f64f](https://github.com/feasibleone/blong/commit/bf7f64f016ca2d8990d29b61e644b157c4e2554e))

## [1.68.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.67.1...blong-gogo-v1.68.0) (2026-12-17)


### Features

* **blong-dev:** conflict-free memory files ([47d53bd](https://github.com/feasibleone/blong/commit/47d53bd0f136cdd19bd5cb9958ad939ff020fdbb))

## [1.67.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.67.0...blong-gogo-v1.67.1) (2026-12-17)


### Bug Fixes

* session revive ([5b9e83f](https://github.com/feasibleone/blong/commit/5b9e83fc353b25a6fb166081bbac71dcb49ea154))

## [1.67.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.66.5...blong-gogo-v1.67.0) (2026-12-16)


### Features

* agent session export ([5755eb1](https://github.com/feasibleone/blong/commit/5755eb172bbcd6f81bd61edbe4fe66d46087fc4c))
* basic metrics ([0e1d450](https://github.com/feasibleone/blong/commit/0e1d450b9fd5cf0c360b3015a6ebc00152f09a4b))
* schedule orchestrator ([25923ac](https://github.com/feasibleone/blong/commit/25923ac0befd98f9ae752da6828dc12f763e682d))


### Bug Fixes

* db naming, exclusion ([4c161d2](https://github.com/feasibleone/blong/commit/4c161d2a8bf1b081c3c68ca964362be747e9a5a1))

## [1.66.5](https://github.com/feasibleone/blong/compare/blong-gogo-v1.66.4...blong-gogo-v1.66.5) (2026-12-15)


### Bug Fixes

* copilot worker handling ([43b66c2](https://github.com/feasibleone/blong/commit/43b66c2509ba0e5466214f8e81f09a2f30a18c75))

## [1.66.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.66.3...blong-gogo-v1.66.4) (2026-12-13)


### Bug Fixes

* Slack channel handling ([81d9043](https://github.com/feasibleone/blong/commit/81d9043124af18f3fa87939c167494841271ba9f))

## [1.66.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.66.2...blong-gogo-v1.66.3) (2026-12-13)


### Bug Fixes

* improve ticket and session handling ([9c1e301](https://github.com/feasibleone/blong/commit/9c1e301fa5fbacbc6789f70d95c34b1851117d25))

## [1.66.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.66.1...blong-gogo-v1.66.2) (2026-12-13)


### Bug Fixes

* improve planning ([86cea74](https://github.com/feasibleone/blong/commit/86cea74a0240ae6fcf157d1aadfa3a4388b893ad))
* improve session and question handling ([73a315a](https://github.com/feasibleone/blong/commit/73a315ac3360c3e046bbdfc1089fa7c801de0f41))

## [1.66.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.66.0...blong-gogo-v1.66.1) (2026-12-12)


### Bug Fixes

* improve planning ([55e9d86](https://github.com/feasibleone/blong/commit/55e9d86faca80b3a846d3ac2660a72e3362ced8d))

## [1.66.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.65.2...blong-gogo-v1.66.0) (2026-12-12)


### Features

* per realm table ordering ([8aa06ec](https://github.com/feasibleone/blong/commit/8aa06ec71addc1f6818bb196da6cb6e76d790058))


### Bug Fixes

* observe api deployment ([31663aa](https://github.com/feasibleone/blong/commit/31663aa07ce3c2aa77a6963109afafe6bbe8d3fd))

## [1.65.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.65.1...blong-gogo-v1.65.2) (2026-12-12)


### Bug Fixes

* improve planning ([27e07bb](https://github.com/feasibleone/blong/commit/27e07bb94f19050b07d3cde6fb285ea29e011008))

## [1.65.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.65.0...blong-gogo-v1.65.1) (2026-12-11)


### Bug Fixes

* improve planning ([b84fd2c](https://github.com/feasibleone/blong/commit/b84fd2c54682d4d35dd308e8901901c8fda6c2ec))

## [1.65.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.64.2...blong-gogo-v1.65.0) (2026-12-11)


### Features

* improve planning ([76b30e0](https://github.com/feasibleone/blong/commit/76b30e068072e8815242c332fe44b33412f14a07))


### Bug Fixes

* mysql public key retrieval ([d3a3ac6](https://github.com/feasibleone/blong/commit/d3a3ac6fd7a9ba3f2aa05d002e528c0b2986d866))

## [1.64.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.64.1...blong-gogo-v1.64.2) (2026-12-10)


### Bug Fixes

* improve agent session handling ([424bac0](https://github.com/feasibleone/blong/commit/424bac01684270679ae7d14c7c5341bc89f1210a))

## [1.64.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.64.0...blong-gogo-v1.64.1) (2026-12-09)


### Bug Fixes

* update dependencies ([19148f4](https://github.com/feasibleone/blong/commit/19148f47a53a73bbfd3b8099e4499998196e5ab3))
* update dependencies ([b02a832](https://github.com/feasibleone/blong/commit/b02a832beb3d399618a6b961886d2506a858f641))

## [1.64.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.63.0...blong-gogo-v1.64.0) (2026-12-09)


### Features

* improve agent session handling ([5e8e336](https://github.com/feasibleone/blong/commit/5e8e33684b15d020273345caabe6a43582f6f38b))

## [1.63.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.62.0...blong-gogo-v1.63.0) (2026-12-08)


### Features

* improve agent session handling ([3a3bf8b](https://github.com/feasibleone/blong/commit/3a3bf8b3514749c503d995f5b667cb387a615f5d))

## [1.62.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.61.0...blong-gogo-v1.62.0) (2026-12-06)


### Features

* work on ticket flow ([74239e1](https://github.com/feasibleone/blong/commit/74239e19dffc41763f87e7fbc65c4c9ca24869f8))

## [1.61.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.60.3...blong-gogo-v1.61.0) (2026-12-05)


### Features

* improve ticket sync and display ([4fdb42a](https://github.com/feasibleone/blong/commit/4fdb42ae21703fc0b7f1ece983272cbaf1b7b589))

## [1.60.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.60.2...blong-gogo-v1.60.3) (2026-12-04)


### Bug Fixes

* improve ticket mirroring, improve handlers ([48c134b](https://github.com/feasibleone/blong/commit/48c134bc3d4d2deff92fce55985e1e34258e2b66))

## [1.60.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.60.1...blong-gogo-v1.60.2) (2026-12-04)


### Bug Fixes

* migration job missing master key ([d03d7c4](https://github.com/feasibleone/blong/commit/d03d7c4017859289361ae9d68a46036ee81115f8))

## [1.60.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.60.0...blong-gogo-v1.60.1) (2026-12-04)


### Bug Fixes

* authenticated envelope ([2a12bb9](https://github.com/feasibleone/blong/commit/2a12bb9b8d23d08cbc90896f65a45ab4ce8a595a))

## [1.60.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.59.0...blong-gogo-v1.60.0) (2026-12-04)


### Features

* blong-ticket ([d6e94b7](https://github.com/feasibleone/blong/commit/d6e94b77909d61b1c501a05539ee366e851dfa00))


### Bug Fixes

* blong-ticket ([0168f00](https://github.com/feasibleone/blong/commit/0168f00169d3c0f6f10df1275dc5d2e254b0bef6))

## [1.59.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.58.4...blong-gogo-v1.59.0) (2026-12-02)


### Features

* session initiation, follow up prompts ([a466f52](https://github.com/feasibleone/blong/commit/a466f528e1990c2884461f173786a49857cb8359))

## [1.58.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.58.3...blong-gogo-v1.58.4) (2026-11-30)


### Bug Fixes

* upgrade tinyglobby ([207ae92](https://github.com/feasibleone/blong/commit/207ae9271b2b2929a796467e409c38da200a01e2))

## [1.58.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.58.2...blong-gogo-v1.58.3) (2026-11-29)


### Bug Fixes

* check for connect() during start() ([9cfc6c7](https://github.com/feasibleone/blong/commit/9cfc6c7cde73af23478008084aaced58585d812f))

## [1.58.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.58.1...blong-gogo-v1.58.2) (2026-11-29)


### Bug Fixes

* check for connect() during start() ([41457a0](https://github.com/feasibleone/blong/commit/41457a0f80bd7a4e900f113ecc1709c373cce34f))

## [1.58.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.58.0...blong-gogo-v1.58.1) (2026-11-29)


### Bug Fixes

* closing a watching consumer ([d00363a](https://github.com/feasibleone/blong/commit/d00363aa15d23ae3a6c05fc7c836459c7f985fd2))
* operator rbac handling ([3ac2838](https://github.com/feasibleone/blong/commit/3ac283868d9c0572264e6f181afe3f4fb55043ed))

## [1.58.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.57.0...blong-gogo-v1.58.0) (2026-11-28)


### Features

* improve deployment handling ([cb3aeac](https://github.com/feasibleone/blong/commit/cb3aeacee38b61db9946675ed1646c9bf185a516))
* Kafka adapter provisioning and feed mode ([b64407e](https://github.com/feasibleone/blong/commit/b64407ebb19197cd05efda71b85d2b438d8e8bc2))


### Bug Fixes

* ci failures ([2ccf586](https://github.com/feasibleone/blong/commit/2ccf586419eeca248208abf37071275039e1c65d))
* ci failures ([0c0e6fc](https://github.com/feasibleone/blong/commit/0c0e6fc74c3b91a4395ca79b3a77582b7cf0d86b))
* E2E failure in CI ([f934544](https://github.com/feasibleone/blong/commit/f934544b58199d7d7c96d983b8c1df14331f7b20))
* E2E/timeout failures in CI ([2b447bc](https://github.com/feasibleone/blong/commit/2b447bc7b2b76723e2f0e95cfe2bfaf3ce452236))

## [1.57.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.56.0...blong-gogo-v1.57.0) (2026-11-25)


### Features

* agent session UI ([ee74722](https://github.com/feasibleone/blong/commit/ee747220fb431bef36ac091ded8f01d112eb4f34))


### Bug Fixes

* session rendering during a real test ([d707c47](https://github.com/feasibleone/blong/commit/d707c47cbfd5a79988422a5ad851d6ff550db682))

## [1.56.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.55.0...blong-gogo-v1.56.0) (2026-11-23)


### Features

* Copilot agent ([9df1ecc](https://github.com/feasibleone/blong/commit/9df1eccaa7e430d42fcc8cea3d008b1a65393c87))

## [1.55.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.54.3...blong-gogo-v1.55.0) (2026-11-23)


### Features

* improve planning and GitHub sync ([0baa800](https://github.com/feasibleone/blong/commit/0baa8000acdca6f102d88471822e855acf6676fc))

## [1.54.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.54.2...blong-gogo-v1.54.3) (2026-11-22)


### Bug Fixes

* improve stub generation for API definitions ([bf0f7ce](https://github.com/feasibleone/blong/commit/bf0f7cea5f8bc2539e388781e1d3d3a8140d7a3e))

## [1.54.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.54.1...blong-gogo-v1.54.2) (2026-11-22)


### Bug Fixes

* udp writer and signal handling ([af3e381](https://github.com/feasibleone/blong/commit/af3e381e8d4b3d463a89b0793cef03a0b3e1bdca))

## [1.54.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.54.0...blong-gogo-v1.54.1) (2026-11-22)


### Bug Fixes

* blong-viewer follow up fixes ([58df4c5](https://github.com/feasibleone/blong/commit/58df4c5daf0343177f2380c2f140630a4779dd19))
* CI failure ([027a00e](https://github.com/feasibleone/blong/commit/027a00e26bc958bff9b801954909945e8f600db9))

## [1.54.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.53.0...blong-gogo-v1.54.0) (2026-11-21)


### Features

* blong-viewer realm ([320d648](https://github.com/feasibleone/blong/commit/320d64869a309fa43dba926823eea260244ce7ac))


### Bug Fixes

* CI failure ([4ded03b](https://github.com/feasibleone/blong/commit/4ded03b0f333485b61f3f5c1fca648c79a90778d))
* CI failure ([033fd72](https://github.com/feasibleone/blong/commit/033fd720a2834d60256aab1febaefa5b528dbfcf))
* gateway stream keep alive ([685d66b](https://github.com/feasibleone/blong/commit/685d66b74952a60bc054d4b1d7611a9f8ac382b6))

## [1.53.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.52.1...blong-gogo-v1.53.0) (2026-11-20)


### Features

* align blong-log with lukaot ([21bba9e](https://github.com/feasibleone/blong/commit/21bba9e8207720a02c934dbd3a8c054de8402dcf))
* lukaot ([b845604](https://github.com/feasibleone/blong/commit/b8456044641c38ec9fe070f6be72bcc1a82140e8))

## [1.52.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.52.0...blong-gogo-v1.52.1) (2026-11-15)


### Bug Fixes

* remove incorrect runtime dependency ([3309992](https://github.com/feasibleone/blong/commit/33099921982a1ad194572a73b9354fc3658f78f6))

## [1.52.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.51.0...blong-gogo-v1.52.0) (2026-11-15)


### Features

* blong-blob ([66ba8d7](https://github.com/feasibleone/blong/commit/66ba8d7ec61b1f268209126361055883f00f88ab))


### Bug Fixes

* trimmed question in Slack ([537257e](https://github.com/feasibleone/blong/commit/537257e3abd8ff2835b1eac1b3a7e4eb39d058d3))

## [1.51.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.50.0...blong-gogo-v1.51.0) (2026-11-13)


### Features

* improve navigator handling ([fb53f00](https://github.com/feasibleone/blong/commit/fb53f00eb5f1a35e1cf319544f7e11a8f2dc831d))

## [1.50.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.49.2...blong-gogo-v1.50.0) (2026-11-12)


### Features

* blong dev planning and execution with chat ([bad15ca](https://github.com/feasibleone/blong/commit/bad15ca0b42d6bbd6b1e81e6d29e525bd2665ffe))
* chat accounts schema, UI and cli ([6fb7174](https://github.com/feasibleone/blong/commit/6fb7174e56edca19bed8162a31aeba8c99607298))

## [1.49.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.49.1...blong-gogo-v1.49.2) (2026-11-09)


### Bug Fixes

* UI improvements ([ca9d3c8](https://github.com/feasibleone/blong/commit/ca9d3c837fe5243092453bd4687d68c785ca81c3))

## [1.49.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.49.0...blong-gogo-v1.49.1) (2026-11-06)


### Bug Fixes

* improve DB handling ([241ed9d](https://github.com/feasibleone/blong/commit/241ed9de42d23982a1ebd7678737e563daf03125))

## [1.49.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.48.0...blong-gogo-v1.49.0) (2026-11-04)


### Features

* blong-asset server ([3bc74fd](https://github.com/feasibleone/blong/commit/3bc74fd1f746c18dfca676076a5990de637635cd))

## [1.48.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.47.0...blong-gogo-v1.48.0) (2026-11-03)


### Features

* basic branding ([dc8f4d6](https://github.com/feasibleone/blong/commit/dc8f4d686932823754627aa3f295c565704bdc74))


### Bug Fixes

* automated testing issues ([7b02ab9](https://github.com/feasibleone/blong/commit/7b02ab9dac4d1f4116fbf3248e86566f3d425803))

## [1.47.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.46.0...blong-gogo-v1.47.0) (2026-11-02)


### Features

* agent persona ([492b178](https://github.com/feasibleone/blong/commit/492b1788c1db8b81fcb11757bdae1b35c353eac4))


### Bug Fixes

* move plain module ([8f1e103](https://github.com/feasibleone/blong/commit/8f1e103602c9b006b288b61cf476ac330d40ca92))

## [1.46.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.45.0...blong-gogo-v1.46.0) (2026-11-01)


### Features

* blong-agent ([ae5f0fb](https://github.com/feasibleone/blong/commit/ae5f0fb3992e42e74888ca5ac26afe79a9becaf0))
* support Anthropic and gateway providers ([ba418cc](https://github.com/feasibleone/blong/commit/ba418cca748fa10ea15d54c1208896f935cfe6c7))


### Bug Fixes

* lint ([ff5b930](https://github.com/feasibleone/blong/commit/ff5b93050691420387c3120dfd763ee187340f74))

## [1.45.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.44.0...blong-gogo-v1.45.0) (2026-10-31)


### Features

* blong-chat ([045ad99](https://github.com/feasibleone/blong/commit/045ad99ac536a47252629c7739cafdbcf9df6c3d))


### Bug Fixes

* remove Gateway positional params ([f0c570a](https://github.com/feasibleone/blong/commit/f0c570a6c8aee0e604ddaa8bbcb14aaaa7b3bc56))

## [1.44.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.43.1...blong-gogo-v1.44.0) (2026-10-30)


### Features

* blong-feedback ([8ce4585](https://github.com/feasibleone/blong/commit/8ce4585dbff462b6b4191d231b2510e30f3962af))

## [1.43.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.43.0...blong-gogo-v1.43.1) (2026-10-27)


### Bug Fixes

* suite version handling ([ce57fee](https://github.com/feasibleone/blong/commit/ce57fee3fc5600018f00e27ee3e9d886c28dab78))

## [1.43.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.42.0...blong-gogo-v1.43.0) (2026-10-26)


### Features

* improve the translation handling ([4f3fe4d](https://github.com/feasibleone/blong/commit/4f3fe4d05a4cbed50ab4b58d2ee35efc897101ee))

## [1.42.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.41.0...blong-gogo-v1.42.0) (2026-10-25)


### Features

* improve UI ([ca46bec](https://github.com/feasibleone/blong/commit/ca46bec86fc9f8380fd7f77a5fbab7a0894639f7))


### Bug Fixes

* CI failures ([cbddad6](https://github.com/feasibleone/blong/commit/cbddad6f0ea1a7c9e683932c45e0bdf8fee532b4))

## [1.41.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.40.1...blong-gogo-v1.41.0) (2026-10-19)


### Features

* test console ([f87e501](https://github.com/feasibleone/blong/commit/f87e5012713df35631a7939886d1b2e0894c4a81))

## [1.40.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.40.0...blong-gogo-v1.40.1) (2026-10-17)


### Bug Fixes

* CI failures ([1848195](https://github.com/feasibleone/blong/commit/1848195d9b2f8365ddf5e5461dfc83536cece38c))
* config validation and hot reload ([4789ec1](https://github.com/feasibleone/blong/commit/4789ec10f0057e34442d3b0b6f43d760b0b02210))
* config validation and hot reload ([c6c0761](https://github.com/feasibleone/blong/commit/c6c0761145ba935072cd727547c13afddfdf7362))
* dependency ([33c38e3](https://github.com/feasibleone/blong/commit/33c38e3da4a055135ab348f80364be9f529962ad))
* dependency ([e30a388](https://github.com/feasibleone/blong/commit/e30a388fa6919320138a4b09605d382f2f03c0e5))
* injected library functions in kukum ([cb63c44](https://github.com/feasibleone/blong/commit/cb63c44b324a81629e20f3a7b730146d44a5259c))
* test build ([31026bf](https://github.com/feasibleone/blong/commit/31026bfab8c6b815793f78591500647f98e5f20d))
* update graceful shutdown test to handle port conflicts and improve error reporting ([9abdd6d](https://github.com/feasibleone/blong/commit/9abdd6dd601c22d8df9057f6d5df65194bc60579))

## [1.40.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.39.0...blong-gogo-v1.40.0) (2026-10-13)


### Features

* blong-kustomize improvements ([0a07e50](https://github.com/feasibleone/blong/commit/0a07e50275208a3fd8a23476e0abe9334ec3822d))
* blong-kustomize operator UI ([2599dab](https://github.com/feasibleone/blong/commit/2599dab9c5ac734c9949f9af9b11fcb181eb8c7f))


### Bug Fixes

* flaky tests ([226d4a6](https://github.com/feasibleone/blong/commit/226d4a6c1bb912e2fff0919bda975ba487d3e060))

## [1.39.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.38.1...blong-gogo-v1.39.0) (2026-10-11)


### Features

* blong-kustomize ([0ad6915](https://github.com/feasibleone/blong/commit/0ad6915af0d3c300a8741a509232aec7649999a1))


### Bug Fixes

* address CI issues ([83b8957](https://github.com/feasibleone/blong/commit/83b895773bb020e1e1424513ecffd3e15b13dec6))
* address CI issues ([d23b652](https://github.com/feasibleone/blong/commit/d23b652b79eebfbaf46716ee4d7e7381730b384e))
* address CI issues ([10cc9bf](https://github.com/feasibleone/blong/commit/10cc9bfe68f3f8bc40dba97eb627b303e1fe64b5))
* address CI issues ([a2ff403](https://github.com/feasibleone/blong/commit/a2ff4035086ecb726d9df08798dae4a5556af7dd))
* address CI issues ([5ce588b](https://github.com/feasibleone/blong/commit/5ce588b763bee75afc2fca603998252d41443da5))
* address CI issues ([d32fbb1](https://github.com/feasibleone/blong/commit/d32fbb10cc945db43eb492606792f63bfb848ae6))
* address CI issues ([bea0f62](https://github.com/feasibleone/blong/commit/bea0f62aba2dcef95cc4363b02c4ee3e05c620b1))
* address CI issues, improve snapshots ([a86310a](https://github.com/feasibleone/blong/commit/a86310a8317e28e610a33072a483afc83b4b5bd2))
* address latency issue ([7504310](https://github.com/feasibleone/blong/commit/750431029b7345100e4124675f36404b6e1693fa))
* kustomize layout ([1e0eb50](https://github.com/feasibleone/blong/commit/1e0eb506617862db0e5e19f33d18ee0121c6aa42))
* test ACL with cucumber ([3a84be9](https://github.com/feasibleone/blong/commit/3a84be99a1544dd7ae599cdd976191cf21cabba9))

## [1.38.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.38.0...blong-gogo-v1.38.1) (2026-10-01)


### Bug Fixes

* error handling ([fc1af53](https://github.com/feasibleone/blong/commit/fc1af536ae814a88a661341936bd9f9c519b38d1))

## [1.38.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.37.0...blong-gogo-v1.38.0) (2026-09-29)


### Features

* improve storybook scaffold ([cc66ab4](https://github.com/feasibleone/blong/commit/cc66ab480eb9af2def562873cac12d06591c0de4))


### Bug Fixes

* failed tests ([108caf5](https://github.com/feasibleone/blong/commit/108caf5f3e92151f8b929115e0a8f6b2acdd3d23))
* gaps ([19beb7d](https://github.com/feasibleone/blong/commit/19beb7d191e853c8182409256c97af7a1e413d57))

## [1.37.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.36.0...blong-gogo-v1.37.0) (2026-09-26)


### Features

* progress points in test reports ([fb73036](https://github.com/feasibleone/blong/commit/fb730360877eb371ab3d1603ae7bf35976c170dc))


### Bug Fixes

* chain dynamic import ([7db222f](https://github.com/feasibleone/blong/commit/7db222f0a6469b624fa1935027f63b0593585ee6))
* misc CI failures ([950289d](https://github.com/feasibleone/blong/commit/950289d65e6187d10658dd0fd76361bd4d3d56e8))

## [1.36.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.35.0...blong-gogo-v1.36.0) (2026-09-24)


### Features

* add from property to leg ([4925e76](https://github.com/feasibleone/blong/commit/4925e76a7d69000e83804cd9a5fa1ea58ab26d81))
* docs screenshots and diagrams ([65e37d9](https://github.com/feasibleone/blong/commit/65e37d93ef3e71d65b340541e14b50a25f14e3c8))
* sequence diagram progress points ([dc5b153](https://github.com/feasibleone/blong/commit/dc5b15327f31698a26a75ec73bdf9a0956a43dd9))


### Bug Fixes

* build errors ([145a424](https://github.com/feasibleone/blong/commit/145a424ffc2dc4dfc14801f1002c7fa1e7a543ce))

## [1.35.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.34.0...blong-gogo-v1.35.0) (2026-09-21)


### Features

* semantic log integration ([b1c0d4a](https://github.com/feasibleone/blong/commit/b1c0d4ab32fb54cda54d20deeaf9162b7c4a3db4))


### Bug Fixes

* build ([18ea6c6](https://github.com/feasibleone/blong/commit/18ea6c6c737e70ebb8715eba8bd19c7f459c2c41))
* decouple sequence diagrams from services ([9bc672a](https://github.com/feasibleone/blong/commit/9bc672a184ed07582452ede3a556aaf3ed0726d9))
* load ([492a0cf](https://github.com/feasibleone/blong/commit/492a0cf317e57cfea618337c8c2c572c220d8b30))
* MermaidRenderer loop ([afd21eb](https://github.com/feasibleone/blong/commit/afd21ebe87aa3e90c14a2b676414c55a38415744))
* sequence diagram leg capturing logic ([65f51cf](https://github.com/feasibleone/blong/commit/65f51cf98f4691caead56d9e4d22200fe40cc5bf))
* test failures ([6aad7e4](https://github.com/feasibleone/blong/commit/6aad7e444238b7ad9801de4017eaedadb55f16cc))

## [1.34.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.33.0...blong-gogo-v1.34.0) (2026-09-16)


### Features

* ACL ([0278431](https://github.com/feasibleone/blong/commit/027843153849ece048be0e61de51594f917a6277))

## [1.33.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.32.0...blong-gogo-v1.33.0) (2026-09-15)


### Features

* **blong-dev:** keep frictions, todos and decisions as verified memory files ([4ca7a3b](https://github.com/feasibleone/blong/commit/4ca7a3be1f8919e0dc121974d3d5ad713883c456))

## [1.32.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.31.3...blong-gogo-v1.32.0) (2026-09-12)


### Features

* blong-kukum scaffolding as api ([abb1e0b](https://github.com/feasibleone/blong/commit/abb1e0b4836f25e4a04b035cbc3f2b4bbab94a9b))


### Bug Fixes

* small test fixes ([4adb7eb](https://github.com/feasibleone/blong/commit/4adb7eb1b899099fe71b05b96cd210af7d7ce51a))
* small test/lint fixes ([0f52e7a](https://github.com/feasibleone/blong/commit/0f52e7a30fa479c1a91f95ba5d8bb1ae4706856c))

## [1.31.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.31.2...blong-gogo-v1.31.3) (2026-09-10)


### Bug Fixes

* split core to folders ([3900de8](https://github.com/feasibleone/blong/commit/3900de88defe8a3e9c492c5cf9388ac4ee81d781))

## [1.31.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.31.1...blong-gogo-v1.31.2) (2026-09-09)


### Bug Fixes

* dependencies ([519f8ea](https://github.com/feasibleone/blong/commit/519f8eace2d9ef5bbe69b8a8b2fd05a0ed656fbe))

## [1.31.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.31.0...blong-gogo-v1.31.1) (2026-09-09)


### Bug Fixes

* CI reporting ([4530692](https://github.com/feasibleone/blong/commit/4530692aa1d306a45d5f1485caec41520bec0f57))
* CI reporting ([1678ace](https://github.com/feasibleone/blong/commit/1678acec404970b171e0b22ce10c22364c227dde))
* CI reporting ([24d8de5](https://github.com/feasibleone/blong/commit/24d8de50a5b260a60357ceecefc1c9f360bfb540))
* dependencies ([d9da54c](https://github.com/feasibleone/blong/commit/d9da54cbc85b3046829175df6823e8a611e4d276))

## [1.31.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.30.0...blong-gogo-v1.31.0) (2026-09-07)


### Features

* blong-commander ([#163](https://github.com/feasibleone/blong/issues/163)) ([b7fe11b](https://github.com/feasibleone/blong/commit/b7fe11b44b1d1ee0e14e4be96523d403b59311c2))

## [1.30.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.29.0...blong-gogo-v1.30.0) (2026-08-21)


### Features

* access sessions and audit ([694349f](https://github.com/feasibleone/blong/commit/694349f7e70973b984a30f696d2b6e892b55ec02))
* improve MySQL handling in CI ([4770eec](https://github.com/feasibleone/blong/commit/4770eec3a24cd38cd1931da1c553e0a804ca58dd))


### Bug Fixes

* api gateway wiring ([cbdb743](https://github.com/feasibleone/blong/commit/cbdb7439a997925ca6a4ba07e046ad2809d37218))
* blong-access-mock, silent error, expected error ([dc00429](https://github.com/feasibleone/blong/commit/dc00429a63a973996d6e94359830cc52d149b995))
* build ([fc98bed](https://github.com/feasibleone/blong/commit/fc98beda0e7ba800682bd663eeebd4408ce04bf1))

## [1.29.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.28.0...blong-gogo-v1.29.0) (2026-08-19)


### Features

* blong-access UI ([999de20](https://github.com/feasibleone/blong/commit/999de20b5f8e36979787bed71695de45a4006f5f))

## [1.28.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.27.0...blong-gogo-v1.28.0) (2026-08-19)


### Features

* blong-dev log ([88ea53b](https://github.com/feasibleone/blong/commit/88ea53bbe411803a540c3158d151220a1c9bee26))
* master-detail handling ([03c5bbd](https://github.com/feasibleone/blong/commit/03c5bbd9401a82a9427577e7611f2622aadee4e5))
* redis adapter and blong-gateway ([c28a68f](https://github.com/feasibleone/blong/commit/c28a68f5f9cfc2398771cca05c4366efc147eb6e))
* resolve some AI agent frictions ([13ca27f](https://github.com/feasibleone/blong/commit/13ca27f09f0271a25ea7ad45a2ce3f73bf6710e0))
* resolve some AI agent frictions and improve the framework features ([23b6986](https://github.com/feasibleone/blong/commit/23b69863b458e97f1dad249fcdeec5e182a69b74))
* self registration ([20f3791](https://github.com/feasibleone/blong/commit/20f3791c453d0f6f4cbf28c2e3af1fbb959a8d0d))
* update blong-kopi and relevant skills to the latest patterns ([52dacae](https://github.com/feasibleone/blong/commit/52dacae17410933d262637de593bd8dc5db628e8))


### Bug Fixes

* improve tooling ([c484c28](https://github.com/feasibleone/blong/commit/c484c28de5ec3e574297b27e49ea42365ea956c1))
* missing party permissions ([afeb4da](https://github.com/feasibleone/blong/commit/afeb4da93412c0d93da3b2d735471fd3e3a28b27))
* registry logger ([443a9ed](https://github.com/feasibleone/blong/commit/443a9ed3948a871d42a5c7ff748751ec99ee460b))
* remove unused functions ([3de9db3](https://github.com/feasibleone/blong/commit/3de9db31032d269cbda9b1e57bc06eec5a3a2061))
* schema refresh and model list handling ([920e453](https://github.com/feasibleone/blong/commit/920e453f69b9335a07d8c901d042c3d360d4c010))
* UI issues ([653baaf](https://github.com/feasibleone/blong/commit/653baaf796b20dd4c42ba5be9a2a8be3668e7227))
* update dependencies ([0f86433](https://github.com/feasibleone/blong/commit/0f86433e1777df5348643e69ecfc28d31dceac35))

## [1.27.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.26.0...blong-gogo-v1.27.0) (2026-07-23)


### Features

* compress static assets ([a0a376d](https://github.com/feasibleone/blong/commit/a0a376dc141a8b3041ad0c83895bd3de5675c2e2))
* static routes ([b544ca3](https://github.com/feasibleone/blong/commit/b544ca3b4c3ed858457c93f21b8523147c30bf59))

## [1.26.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.25.1...blong-gogo-v1.26.0) (2026-07-14)


### Features

* authorization ([cf1a7ff](https://github.com/feasibleone/blong/commit/cf1a7ff605de0a6078fc859a31532443386808b2))
* blong-mock, blong-server ([756caca](https://github.com/feasibleone/blong/commit/756cacab712db6792bf1b93830fc1d833b396f8d))
* blong-party ([602a3b4](https://github.com/feasibleone/blong/commit/602a3b422e1f76c27a96b1cd5d5a8cf0edbc268f))
* check access credentials ([e6af405](https://github.com/feasibleone/blong/commit/e6af405c43921cb9c553db9c4986b7fe56154724))
* core.resource merging ([371d3e2](https://github.com/feasibleone/blong/commit/371d3e2b3f519dfd59ca4fd480bc33317992afcd))
* implement subjectObjectSchema ([8ca3282](https://github.com/feasibleone/blong/commit/8ca32829277b9816eb5e43ce708d2f1d0cc3ef28))
* improve playwright ([c88dca8](https://github.com/feasibleone/blong/commit/c88dca832548a878ce81aab7320395c3c6a81551))
* manifest concept ([ed3c038](https://github.com/feasibleone/blong/commit/ed3c038352644d2d8f828b3cb69cbea718e7084b))
* object schema ([688d5d2](https://github.com/feasibleone/blong/commit/688d5d2a4a895c8feba7b898da03c46b3a3f3292))
* playwright coverage ([616cf61](https://github.com/feasibleone/blong/commit/616cf61f8616dc7fa6fac8f75fcd5a8577e70448))
* schema helpers and constraints ([8409257](https://github.com/feasibleone/blong/commit/84092571f6b327c1166ef142f70cb7d91b013eaf))
* schema sync ([ae63684](https://github.com/feasibleone/blong/commit/ae63684ea85d2b0f7adc8e8a380e51e0564d54c4))
* seed ([5c76603](https://github.com/feasibleone/blong/commit/5c7660392bc1197638810e864bfd47ce1218b2e5))
* support expressions in the configuration ([843bb58](https://github.com/feasibleone/blong/commit/843bb58c97456d85eac573874c90755bdb68bc95))
* vitest coverage ([4c6d9cb](https://github.com/feasibleone/blong/commit/4c6d9cb941957b0291cbe091e06884589b1e8f06))


### Bug Fixes

* authorization flow test ([f816dc2](https://github.com/feasibleone/blong/commit/f816dc2fb0d1556dff04d42901cfe5c36cca0717))
* build ([de22713](https://github.com/feasibleone/blong/commit/de2271393350945b8d793ca0ec89670465bba085))
* core.resource merging ([f191055](https://github.com/feasibleone/blong/commit/f1910558ce0f369f556911c4c0f6397b8003fd33))
* full stack alignment for CRUD ([8795e08](https://github.com/feasibleone/blong/commit/8795e087182402ac28c3ea03c6bee27319069625))
* handle existing PK ([fb0041b](https://github.com/feasibleone/blong/commit/fb0041b8f6ac7ba2f0dc0a752ab19dd49c09d79f))
* hanging playwright install ([13bf7a4](https://github.com/feasibleone/blong/commit/13bf7a4031f1f94160e0cb9d8b4f83a1732e70af))
* keep running the server in CI for the playwright intent ([5d01f3b](https://github.com/feasibleone/blong/commit/5d01f3b044f4506c2f6fab3c2c048b116b59accb))
* login ([4def73d](https://github.com/feasibleone/blong/commit/4def73d33473d2b9183e91fa1ab030b2ccb85ad5))
* Playwright, Storybook and realm DRY ([4302512](https://github.com/feasibleone/blong/commit/43025123e613ef43e0ac5b83ab00fbc0cabfccf2))
* Playwright, Storybook and realm DRY ([7bbfad8](https://github.com/feasibleone/blong/commit/7bbfad8160da0ead5600ad56b543e935bfd01954))
* portal loading in the browser ([5c2bc76](https://github.com/feasibleone/blong/commit/5c2bc762dea53d7d2caa0022ea3d7e3f106fdddb))

## [1.25.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.25.0...blong-gogo-v1.25.1) (2026-05-25)


### Bug Fixes

* dependencies ([cc6ba83](https://github.com/feasibleone/blong/commit/cc6ba830a721dfb063f5331d44e26a97e28c7f9a))
* improve testing ([2b1d862](https://github.com/feasibleone/blong/commit/2b1d862fda71ed7910bc99f4bbbe11ef17be098c))

## [1.25.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.24.0...blong-gogo-v1.25.0) (2026-05-19)


### Features

* blong-dev ([8eb1aa4](https://github.com/feasibleone/blong/commit/8eb1aa4a8acb6a3dcdd52fb51582e0403efa4064))


### Bug Fixes

* lint ([9fa11d1](https://github.com/feasibleone/blong/commit/9fa11d15495a801b63668cb0c8399bae5e9fd6e1))
* lint ([8cde9a7](https://github.com/feasibleone/blong/commit/8cde9a7b9d54d4556bf33b4f8f61d5c5597ca108))
* linting ([73ea70a](https://github.com/feasibleone/blong/commit/73ea70a36de49b9c5b0f15d945f52c0eee4cc98f))
* linting ([27102ca](https://github.com/feasibleone/blong/commit/27102ca91ddf21124439452486a086aa68fc8886))
* linting ([46d7549](https://github.com/feasibleone/blong/commit/46d7549477c6b863e09972e8c6903a38b5836a8e))

## [1.24.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.23.0...blong-gogo-v1.24.0) (2026-05-15)


### Features

* snapshot testing ([ffae636](https://github.com/feasibleone/blong/commit/ffae6360d9f6a04b42e733fc6be291e1cd707bfa))

## [1.23.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.22.0...blong-gogo-v1.23.0) (2026-05-14)


### Features

* expected errors ([57ab05e](https://github.com/feasibleone/blong/commit/57ab05ed66b86405561f519e395e30f43b4fffa2))

## [1.22.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.21.0...blong-gogo-v1.22.0) (2026-05-14)


### Features

* intents ([5b238b0](https://github.com/feasibleone/blong/commit/5b238b064be7e20a051e963f23762012ce96bcb9))


### Bug Fixes

* improve integration test coverage for keycloak, S3, and vault adapters ([#149](https://github.com/feasibleone/blong/issues/149)) ([453c9ac](https://github.com/feasibleone/blong/commit/453c9ac17bdde48c526d92e465aeeb6a6fd816bb))
* integration tests coverage report ([ce3ae79](https://github.com/feasibleone/blong/commit/ce3ae79e8056fab2d09d5f0779f24997773ba3c8))
* integration tests coverage report ([4215fc1](https://github.com/feasibleone/blong/commit/4215fc1a8620e3cf36d748f55aabb0c85917d2f2))
* integration tests coverage report ([bb8d3c7](https://github.com/feasibleone/blong/commit/bb8d3c7b0eb64c6be9d90d70ac1469c065139f31))

## [1.21.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.20.0...blong-gogo-v1.21.0) (2026-05-12)


### Features

* **blong-int-adapter:** expand mysql/mongodb/kafka integration test coverage ([#143](https://github.com/feasibleone/blong/issues/143)) ([b4bb9dd](https://github.com/feasibleone/blong/commit/b4bb9dd130ed9adcb6f4f28d57534f69b174321f))

## [1.20.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.19.1...blong-gogo-v1.20.0) (2026-05-11)


### Features

* add runtime introspection endpoints for development troubleshooting ([#144](https://github.com/feasibleone/blong/issues/144)) ([81d665c](https://github.com/feasibleone/blong/commit/81d665c3d09bdd767ee78e824d4e529fed5f00d5))

## [1.19.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.19.0...blong-gogo-v1.19.1) (2026-05-09)


### Bug Fixes

* improve model and mock ([20b530c](https://github.com/feasibleone/blong/commit/20b530cc9d00284a52ad99b63b95fbb7bd4e4e82))

## [1.19.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.18.1...blong-gogo-v1.19.0) (2026-04-29)


### Features

* rename blong-int-sql → blong-int-adapter with full adapter integration test suite ([#135](https://github.com/feasibleone/blong/issues/135)) ([ee2b0f6](https://github.com/feasibleone/blong/commit/ee2b0f64b181f787a71c404e08fd62959a7f0e8e))


### Bug Fixes

* type errors ([2f105bd](https://github.com/feasibleone/blong/commit/2f105bd3546b30ad1505ccde63ba43f3ccd575a8))
* type errors ([#133](https://github.com/feasibleone/blong/issues/133)) ([5b33e54](https://github.com/feasibleone/blong/commit/5b33e54b6b57eb561748a72f400a48f70af7f311))

## [1.18.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.18.0...blong-gogo-v1.18.1) (2026-04-26)


### Bug Fixes

* build ([cdcdec3](https://github.com/feasibleone/blong/commit/cdcdec3722cbd994321a9d1d5a6dd76ceb8062ec))

## [1.18.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.17.1...blong-gogo-v1.18.0) (2026-04-26)


### Features

* add support for the browser platform ([f483e14](https://github.com/feasibleone/blong/commit/f483e149711acdeebcf9ee5afa3bf7ac7a6b669c))
* implement wiring pipeline simplifications ([0a3dc01](https://github.com/feasibleone/blong/commit/0a3dc01e97c158d30491e8b76bef7d6bb4987529))
* model handling ([168e77e](https://github.com/feasibleone/blong/commit/168e77ec3284bbcebf5d7d6bb07cc624d0d1a56e))
* model mocks ([118a142](https://github.com/feasibleone/blong/commit/118a14254f87b8d1cf0b4d217939a9d49942f93e))
* pino cacache log transport with ULID-linked terminal entries and VSCode click-to-inspect ([#126](https://github.com/feasibleone/blong/issues/126)) ([b3a91f5](https://github.com/feasibleone/blong/commit/b3a91f5d8e6fab1eaf02b81bbd20f2136e5ef267))


### Bug Fixes

* dependencies ([a21d8eb](https://github.com/feasibleone/blong/commit/a21d8ebe4ce9b476060dec8eeb9017a5eb7f07b5))
* dependencies ([705b2f7](https://github.com/feasibleone/blong/commit/705b2f7a72ac2dc93aea0f586394dde71192c1b6))
* eslint ([a3b9f2b](https://github.com/feasibleone/blong/commit/a3b9f2bed4f958abfb378d97d372b3e7a6cd5a21))
* generic adapter ([e5ac7e7](https://github.com/feasibleone/blong/commit/e5ac7e7073aaf0e12258830585a38b055e2905ae))
* optimize browser loading ([0aac985](https://github.com/feasibleone/blong/commit/0aac985a24520810dc05eb34d314ed7dec4f1962))
* remove heft lint ([c4d0eaa](https://github.com/feasibleone/blong/commit/c4d0eaa81714c04e9f9adec01c6ae7fa068f1948))

## [1.17.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.17.0...blong-gogo-v1.17.1) (2026-04-10)


### Bug Fixes

* build ([32951e4](https://github.com/feasibleone/blong/commit/32951e46561648651ee4e032545655007c05e274))

## [1.17.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.16.0...blong-gogo-v1.17.0) (2026-04-10)


### Features

* auto-discover and run blong from a folder with loose handler files ([#120](https://github.com/feasibleone/blong/issues/120)) ([4b407b6](https://github.com/feasibleone/blong/commit/4b407b6d0888eed0bb6cdc8428d82ed15f5152c5))
* **blong-gogo:** browser compatibility — replace got/tls with ky+undici, add BrowserLog, static tree-shaking split ([#123](https://github.com/feasibleone/blong/issues/123)) ([91b8d1a](https://github.com/feasibleone/blong/commit/91b8d1a159463f9e5a0f4f6d52c4c285989cac43))
* blong-ui ([9ca1281](https://github.com/feasibleone/blong/commit/9ca1281c0178c69dfc722bc4a5978f649bc1fa0d))
* improve logging ([5f43391](https://github.com/feasibleone/blong/commit/5f43391a43a99e0dd591401e24c45cd02b3bdba2))
* simplify api loading ([e6ff342](https://github.com/feasibleone/blong/commit/e6ff34239d7f1f53e3a21d30768ed5ab45042786))


### Bug Fixes

* bin deduplicate ([af41171](https://github.com/feasibleone/blong/commit/af41171c0c4dbb0599f7bbe1c82efc4923fd79c8))

## [1.16.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.15.0...blong-gogo-v1.16.0) (2026-04-01)


### Features

* implement ConfigRuntime for hot configuration reload ([#115](https://github.com/feasibleone/blong/issues/115)) ([61bab7c](https://github.com/feasibleone/blong/commit/61bab7ce8587bf83d72fe80138aaef68943f21c4))
* unified test and handlers ([#117](https://github.com/feasibleone/blong/issues/117)) ([bf0ed96](https://github.com/feasibleone/blong/commit/bf0ed96c5df3d949fa225dd8a30fc25698a7855a))

## [1.15.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.14.3...blong-gogo-v1.15.0) (2026-03-29)


### Features

* built-in REST-FS server component for remote filesystem over Gateway ([#108](https://github.com/feasibleone/blong/issues/108)) ([352ef2a](https://github.com/feasibleone/blong/commit/352ef2a86a4da1f29eaf931c6057d018918fedaf))

## [1.14.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.14.2...blong-gogo-v1.14.3) (2026-03-24)


### Bug Fixes

* type generation ([425c3ca](https://github.com/feasibleone/blong/commit/425c3cac5863253c39138a3245be876f0e0a74dd))

## [1.14.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.14.1...blong-gogo-v1.14.2) (2026-03-23)


### Bug Fixes

* update node-vault dependency to version 0.10.10 in blong and blong-gogo packages ([108532c](https://github.com/feasibleone/blong/commit/108532cea49dcf745d581394b0efab62c4337c4e))

## [1.14.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.14.0...blong-gogo-v1.14.1) (2026-03-23)


### Bug Fixes

* types and remove duplicated code ([cb5eb2b](https://github.com/feasibleone/blong/commit/cb5eb2bc7898cee6256317667a39d95e05186316))

## [1.14.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.8...blong-gogo-v1.14.0) (2026-03-20)


### Features

* realm loading and sim improvements ([a2c0ebe](https://github.com/feasibleone/blong/commit/a2c0ebe1fa1608ab4af5ffdc26e7518219710bdb))

## [1.13.8](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.7...blong-gogo-v1.13.8) (2026-03-18)


### Bug Fixes

* update Dockerfile to include missing dependencies for builder and release stages ([bc93b00](https://github.com/feasibleone/blong/commit/bc93b00421745191a1e79e4a4f0bc832ed0fbd3a))
* update Dockerfile to install additional dependencies for release image ([f4861fe](https://github.com/feasibleone/blong/commit/f4861fe2446198399a43454d3b2be2d4f9115f64))

## [1.13.7](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.6...blong-gogo-v1.13.7) (2026-03-18)


### Bug Fixes

* include additional package.json references in Dockerfile ([46b0571](https://github.com/feasibleone/blong/commit/46b05713b7bb31b2db5c9d8a45f1272ecd2be718))

## [1.13.6](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.5...blong-gogo-v1.13.6) (2026-03-18)


### Bug Fixes

* specify target package in install command in Dockerfile ([dbf69b0](https://github.com/feasibleone/blong/commit/dbf69b097177bac3319799ba8215d2dd60079170))

## [1.13.5](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.4...blong-gogo-v1.13.5) (2026-03-18)


### Bug Fixes

* update Dockerfile to remove unnecessary package.json references and adjust node version for release ([9578411](https://github.com/feasibleone/blong/commit/9578411fee04bfd7178059998886b06de2e7d80a))

## [1.13.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.3...blong-gogo-v1.13.4) (2026-03-18)


### Bug Fixes

* remove --watch flag from blong script and update Dockerfile symlinks ([3f55ac1](https://github.com/feasibleone/blong/commit/3f55ac197b47e805771a7da4ac26c4d4c6466117))

## [1.13.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.2...blong-gogo-v1.13.3) (2026-03-17)


### Bug Fixes

* reduce dependencies ([e1798f5](https://github.com/feasibleone/blong/commit/e1798f590a2e2c6d9de99477cfe09c282433dcbc))

## [1.13.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.1...blong-gogo-v1.13.2) (2026-03-17)


### Bug Fixes

* remove ut-config dependency from package.json ([02fea32](https://github.com/feasibleone/blong/commit/02fea3272ad034662f43ce8b40d146f48ed2b3fd))
* update jose dependency to version 6.2.1 and adjust related configurations ([111b597](https://github.com/feasibleone/blong/commit/111b597d48eec66f9d79358b21ffcfc386d64e55))

## [1.13.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.13.0...blong-gogo-v1.13.1) (2026-03-16)


### Bug Fixes

* build ([8d5e84b](https://github.com/feasibleone/blong/commit/8d5e84bbf3095c3600b00e6bc5d9988abd2f538f))

## [1.13.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.12.2...blong-gogo-v1.13.0) (2026-03-16)


### Features

* add blong-config package with configuration loading and parsing functionality ([cc31b0a](https://github.com/feasibleone/blong/commit/cc31b0a062fe3261204ba9433901765415aad4f8))

## [1.12.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.12.1...blong-gogo-v1.12.2) (2026-03-15)


### Bug Fixes

* remove unused exports field from package.json ([a846ac0](https://github.com/feasibleone/blong/commit/a846ac0bb283cabeead1eee05e9e5a47ac3961af))

## [1.12.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.12.0...blong-gogo-v1.12.1) (2026-03-15)


### Bug Fixes

* build ([3d35ac3](https://github.com/feasibleone/blong/commit/3d35ac3058279a941eeacbc02888bf5cd74ce93a))

## [1.12.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.11.2...blong-gogo-v1.12.0) (2026-03-15)


### Features

* improve api loading ([2008fa3](https://github.com/feasibleone/blong/commit/2008fa38272252682f259e22632f10e8c33d64f5))


### Bug Fixes

* imports ([c179b6d](https://github.com/feasibleone/blong/commit/c179b6d2d0709f548560e13a99dc2e62facad645))

## [1.11.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.11.1...blong-gogo-v1.11.2) (2026-03-15)


### Bug Fixes

* update Dockerfile to correct working directory and entrypoint path ([eed8be1](https://github.com/feasibleone/blong/commit/eed8be10d26d30ef037cc900984793da8f85b3b1))

## [1.11.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.11.0...blong-gogo-v1.11.1) (2026-03-15)


### Bug Fixes

* correct command chaining in Dockerfile for link creation ([2ef3992](https://github.com/feasibleone/blong/commit/2ef3992ce5760fc93cae684dfb993156de7e3b32))

## [1.11.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.10.5...blong-gogo-v1.11.0) (2026-03-14)


### Features

* add Dockerfile for blong-gogo and update deployment configuration ([56be8f4](https://github.com/feasibleone/blong/commit/56be8f4b15ebb32ca4912aec19366fd94f2c7702))
* add GitHub adapter with release management capabilities and update CI publish scripts ([bf01aef](https://github.com/feasibleone/blong/commit/bf01aef3d7028edaf6770321a5542bc2651665e0))
* add support for custom resources in Kubernetes API adapter ([e32e0c9](https://github.com/feasibleone/blong/commit/e32e0c95c544ed72c6e075ed7e2924c10212fe4f))
* allow config override during start, improve types ([58c3840](https://github.com/feasibleone/blong/commit/58c3840b1543ce2d963c0bbdcb1a0712feface7c))
* enhance adapter type definitions to support additional context ([326ad32](https://github.com/feasibleone/blong/commit/326ad32c0a8d012c7cabead3b2f33e7793c9f7ab))
* enhance error handling in Keycloak adapter and add MySQL configuration to Knex adapter ([2124a53](https://github.com/feasibleone/blong/commit/2124a531496291f62c337232be5488a79461db51))
* enhance Keycloak adapter with token handling and authentication improvements ([4cbcb51](https://github.com/feasibleone/blong/commit/4cbcb51590c761a46eca9ebd61322a6fccc74d1a))
* enhance logging details and improve MongoDB adapter operations ([11eb992](https://github.com/feasibleone/blong/commit/11eb992ec31799b84c50344f98e1c6900cfef671))
* implement blong-chain parallel testing framework ([589bd58](https://github.com/feasibleone/blong/commit/589bd587be36d9afea3e7eea35dea63c30255ee6))
* implement Proxy-based error system with simplified syntax and comprehensive tests ([3ac942a](https://github.com/feasibleone/blong/commit/3ac942a2782c94bd2c338fa185e07858a4c52669))
* implement rest-fs extension ([29589ff](https://github.com/feasibleone/blong/commit/29589ff7d57cb078b36c9df36ce27f513b9a8b3a))
* nested test context integration and error reporting capabilities ([9470aa5](https://github.com/feasibleone/blong/commit/9470aa53c9d1d676cd50ff004b3bb0eea491d782))
* run as TypeScript ([fd7c6b7](https://github.com/feasibleone/blong/commit/fd7c6b7af21a76e88c35fddd9a4158852ac71ff6))
* self-contained layers ([9b80e3a](https://github.com/feasibleone/blong/commit/9b80e3a1bfd1b6843ece5dba80b619444ec93c84))
* support activation-based config in handler folder config.ts ([#64](https://github.com/feasibleone/blong/issues/64)) ([78e13ba](https://github.com/feasibleone/blong/commit/78e13baa0c85b05c8f31c8efa374f035e0009704))
* update @rushstack/heft and related plugins to latest versions ([f6a6f26](https://github.com/feasibleone/blong/commit/f6a6f26bdfd9cc95cb1322461aa494f5345bd821))
* update dependencies across multiple packages ([03269a5](https://github.com/feasibleone/blong/commit/03269a57405c53a3d6f16f7531f82cde2a31c5cc))
* update dependencies and enhance type definitions ([d969546](https://github.com/feasibleone/blong/commit/d96954690b8f7393d1b43866ce8b18afe951129a))
* update handler to include remote parameter for improved functionality ([dedcb53](https://github.com/feasibleone/blong/commit/dedcb53f7993db7d6d5c0a7db516f290352d53cc))
* update package.json for blong-gogo and blong ([0bf8331](https://github.com/feasibleone/blong/commit/0bf83314fd91cb9c96062286d1957e9c960ae374))
* upgrade typebox ([6631428](https://github.com/feasibleone/blong/commit/6631428be08fda73571c3e4c623893fad668c25d))


### Bug Fixes

* add .grype.yaml for vulnerability management configuration ([ecc6c20](https://github.com/feasibleone/blong/commit/ecc6c200e1fd1876ee6ff71a25d1a7a881370af7))
* add ESLint configuration files and update Watch class to use FSWatcher type ([3f358aa](https://github.com/feasibleone/blong/commit/3f358aae8c00cd223a612225f4663a054678d198))
* bin script ([e26c9ee](https://github.com/feasibleone/blong/commit/e26c9eef1785b594c3afddddb7d4b8d57be93ae2))
* build ([3c2343b](https://github.com/feasibleone/blong/commit/3c2343b30e72ed15b354aca01e24f6b926f53317))
* build ([9db5396](https://github.com/feasibleone/blong/commit/9db5396dfcb3a4a334f4d607a821c5090a22e7dd))
* build errors ([9da9b4a](https://github.com/feasibleone/blong/commit/9da9b4a06f1d6cb6d1526dbe0b9c8d9dcd48e951))
* correct package name in Dockerfile deployment command ([7024e03](https://github.com/feasibleone/blong/commit/7024e032d09d7ea48bec0c1aa07e342cde1b935f))
* deps ([b6c52e5](https://github.com/feasibleone/blong/commit/b6c52e56dc8943801908fd2fc5209361e7da3d6c))
* deps ([9644d8d](https://github.com/feasibleone/blong/commit/9644d8d07dce1dab2e64f4714fef1c5602e6ac5a))
* enable link creation in deploy configuration and update Dockerfile for link creation ([2f1ce92](https://github.com/feasibleone/blong/commit/2f1ce9266b8069676ba3d467fe3d9b0a82446fb6))
* enhance type definitions ([2e683f0](https://github.com/feasibleone/blong/commit/2e683f0371950dff9fb6b62d9a202fed54ead434))
* enhance URL handling and response type management in HTTP adapter ([7e29eff](https://github.com/feasibleone/blong/commit/7e29effdb8241652fc6bd373fd70d1713fdfd5ff))
* ensure handler names match filenames and report mismatches ([#23](https://github.com/feasibleone/blong/issues/23)) ([62f409f](https://github.com/feasibleone/blong/commit/62f409f36b9763e19830b54b7886d14befef9e14))
* filter out falsy values in loaded modules and update tsconfig includes ([cb00bb4](https://github.com/feasibleone/blong/commit/cb00bb4afce43ad58281bc290d8f94e1cd8f887e))
* include additional package.json files in Dockerfile for build process ([40ea66e](https://github.com/feasibleone/blong/commit/40ea66e3a6780a90b8909fa4598e1a278cd69a96))
* prepare for publishing ([6c4e8b1](https://github.com/feasibleone/blong/commit/6c4e8b1da59f5c79ddda19708276d746af6a64ca))
* publish ([2fd8373](https://github.com/feasibleone/blong/commit/2fd8373198b2c9390411ce50260b65b0df7a9e20))
* publish ([1a336cc](https://github.com/feasibleone/blong/commit/1a336cc6b461090a811767922bfe7954917e187b))
* refactor event emitter usage in Watch class ([fa82762](https://github.com/feasibleone/blong/commit/fa82762fe36adc7f9b4d57c03e78b9fd0d281dfc))
* schema generation and bin script ([df2ffa9](https://github.com/feasibleone/blong/commit/df2ffa9e1128d248f2a9c749b0559ea9fad09a26))
* simplify Dockerfile build process by removing redundant rebuild step ([d4b087e](https://github.com/feasibleone/blong/commit/d4b087eb434ab06680fd3c3351b24098a5a55901))
* typings ([57141bd](https://github.com/feasibleone/blong/commit/57141bd41c21e37fc672321f039d9c33176aba2e))
* update dependencies ([3330815](https://github.com/feasibleone/blong/commit/3330815d11e64c79c6c14af05a75a903e0cbfac7))
* update dependencies and add .npmignore for blong-kopi ([c6f578d](https://github.com/feasibleone/blong/commit/c6f578de9f5989b2b8b0f062d3430a3208b37d98))
* update Dockerfile paths for deployment and entrypoint ([e7113e9](https://github.com/feasibleone/blong/commit/e7113e95a7d1e44e8ce135cc6e663165a096671c))
* update Dockerfile to correct working directory and link creation process ([cf65989](https://github.com/feasibleone/blong/commit/cf65989cc03a5c1633cd2548e06d86a8757d4682))
* update fastify version to 5.8.1 and adjust exports path in package.json ([b2a7078](https://github.com/feasibleone/blong/commit/b2a7078db1d5eafd36f8a64ce98a30210e0a80be))
* update fastify version to 5.8.2 in package.json and pnpm-lock.yaml ([95662c8](https://github.com/feasibleone/blong/commit/95662c8cebb05b1ede63b41a037b3b609a4378ff))
* update glob to version 13.0.3 and change log level to info ([b2f8197](https://github.com/feasibleone/blong/commit/b2f8197d8557f14eee7826a2b62045d65bbfd94f))
* update pino to version 10.3.1 and refactor logging configuration ([c2cd894](https://github.com/feasibleone/blong/commit/c2cd894b03737df1f6d341f3d1d8f85176236ddc))
* update rushstack dependencies across multiple packages to latest versions ([1d9f043](https://github.com/feasibleone/blong/commit/1d9f043899593b55cafc99bef319791ba7b55ace))
* update shebang in blong.ts to include --inspect flag ([c0637a8](https://github.com/feasibleone/blong/commit/c0637a853a473f4a3ef4378a641331b45157c44b))
* update shebang in blong.ts to remove watch and inspect flags ([6ceb175](https://github.com/feasibleone/blong/commit/6ceb1759058e9aced0a7ea9e080fe9d1912bed70))
* update type definitions ([c59d627](https://github.com/feasibleone/blong/commit/c59d6275e7f3b0fb3790a7fc52e7619ef0a825ff))
* watch and types ([19f82db](https://github.com/feasibleone/blong/commit/19f82db37f38d6f769551b24c6b205b978753ece))

## [1.10.5](https://github.com/feasibleone/blong/compare/blong-gogo-v1.10.4...blong-gogo-v1.10.5) (2026-03-14)


### Bug Fixes

* update Dockerfile to correct working directory and link creation process ([cf65989](https://github.com/feasibleone/blong/commit/cf65989cc03a5c1633cd2548e06d86a8757d4682))

## [1.10.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.10.3...blong-gogo-v1.10.4) (2026-03-14)


### Bug Fixes

* update Dockerfile paths for deployment and entrypoint ([e7113e9](https://github.com/feasibleone/blong/commit/e7113e95a7d1e44e8ce135cc6e663165a096671c))

## [1.10.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.10.2...blong-gogo-v1.10.3) (2026-03-14)


### Bug Fixes

* build ([3c2343b](https://github.com/feasibleone/blong/commit/3c2343b30e72ed15b354aca01e24f6b926f53317))

## [1.10.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.10.1...blong-gogo-v1.10.2) (2026-03-14)


### Bug Fixes

* add .grype.yaml for vulnerability management configuration ([ecc6c20](https://github.com/feasibleone/blong/commit/ecc6c200e1fd1876ee6ff71a25d1a7a881370af7))

## [1.10.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.10.0...blong-gogo-v1.10.1) (2026-03-14)


### Bug Fixes

* enable link creation in deploy configuration and update Dockerfile for link creation ([2f1ce92](https://github.com/feasibleone/blong/commit/2f1ce9266b8069676ba3d467fe3d9b0a82446fb6))

## [1.10.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.9.4...blong-gogo-v1.10.0) (2026-03-14)


### Features

* add Dockerfile for blong-gogo and update deployment configuration ([56be8f4](https://github.com/feasibleone/blong/commit/56be8f4b15ebb32ca4912aec19366fd94f2c7702))
* add GitHub adapter with release management capabilities and update CI publish scripts ([bf01aef](https://github.com/feasibleone/blong/commit/bf01aef3d7028edaf6770321a5542bc2651665e0))
* add support for custom resources in Kubernetes API adapter ([e32e0c9](https://github.com/feasibleone/blong/commit/e32e0c95c544ed72c6e075ed7e2924c10212fe4f))
* allow config override during start, improve types ([58c3840](https://github.com/feasibleone/blong/commit/58c3840b1543ce2d963c0bbdcb1a0712feface7c))
* enhance adapter type definitions to support additional context ([326ad32](https://github.com/feasibleone/blong/commit/326ad32c0a8d012c7cabead3b2f33e7793c9f7ab))
* enhance error handling in Keycloak adapter and add MySQL configuration to Knex adapter ([2124a53](https://github.com/feasibleone/blong/commit/2124a531496291f62c337232be5488a79461db51))
* enhance Keycloak adapter with token handling and authentication improvements ([4cbcb51](https://github.com/feasibleone/blong/commit/4cbcb51590c761a46eca9ebd61322a6fccc74d1a))
* enhance logging details and improve MongoDB adapter operations ([11eb992](https://github.com/feasibleone/blong/commit/11eb992ec31799b84c50344f98e1c6900cfef671))
* implement blong-chain parallel testing framework ([589bd58](https://github.com/feasibleone/blong/commit/589bd587be36d9afea3e7eea35dea63c30255ee6))
* implement Proxy-based error system with simplified syntax and comprehensive tests ([3ac942a](https://github.com/feasibleone/blong/commit/3ac942a2782c94bd2c338fa185e07858a4c52669))
* implement rest-fs extension ([29589ff](https://github.com/feasibleone/blong/commit/29589ff7d57cb078b36c9df36ce27f513b9a8b3a))
* nested test context integration and error reporting capabilities ([9470aa5](https://github.com/feasibleone/blong/commit/9470aa53c9d1d676cd50ff004b3bb0eea491d782))
* run as TypeScript ([fd7c6b7](https://github.com/feasibleone/blong/commit/fd7c6b7af21a76e88c35fddd9a4158852ac71ff6))
* self-contained layers ([9b80e3a](https://github.com/feasibleone/blong/commit/9b80e3a1bfd1b6843ece5dba80b619444ec93c84))
* support activation-based config in handler folder config.ts ([#64](https://github.com/feasibleone/blong/issues/64)) ([78e13ba](https://github.com/feasibleone/blong/commit/78e13baa0c85b05c8f31c8efa374f035e0009704))
* update @rushstack/heft and related plugins to latest versions ([f6a6f26](https://github.com/feasibleone/blong/commit/f6a6f26bdfd9cc95cb1322461aa494f5345bd821))
* update dependencies across multiple packages ([03269a5](https://github.com/feasibleone/blong/commit/03269a57405c53a3d6f16f7531f82cde2a31c5cc))
* update dependencies and enhance type definitions ([d969546](https://github.com/feasibleone/blong/commit/d96954690b8f7393d1b43866ce8b18afe951129a))
* update handler to include remote parameter for improved functionality ([dedcb53](https://github.com/feasibleone/blong/commit/dedcb53f7993db7d6d5c0a7db516f290352d53cc))
* update package.json for blong-gogo and blong ([0bf8331](https://github.com/feasibleone/blong/commit/0bf83314fd91cb9c96062286d1957e9c960ae374))
* upgrade typebox ([6631428](https://github.com/feasibleone/blong/commit/6631428be08fda73571c3e4c623893fad668c25d))


### Bug Fixes

* add ESLint configuration files and update Watch class to use FSWatcher type ([3f358aa](https://github.com/feasibleone/blong/commit/3f358aae8c00cd223a612225f4663a054678d198))
* bin script ([e26c9ee](https://github.com/feasibleone/blong/commit/e26c9eef1785b594c3afddddb7d4b8d57be93ae2))
* build ([9db5396](https://github.com/feasibleone/blong/commit/9db5396dfcb3a4a334f4d607a821c5090a22e7dd))
* build errors ([9da9b4a](https://github.com/feasibleone/blong/commit/9da9b4a06f1d6cb6d1526dbe0b9c8d9dcd48e951))
* correct package name in Dockerfile deployment command ([7024e03](https://github.com/feasibleone/blong/commit/7024e032d09d7ea48bec0c1aa07e342cde1b935f))
* deps ([b6c52e5](https://github.com/feasibleone/blong/commit/b6c52e56dc8943801908fd2fc5209361e7da3d6c))
* deps ([9644d8d](https://github.com/feasibleone/blong/commit/9644d8d07dce1dab2e64f4714fef1c5602e6ac5a))
* enhance type definitions ([2e683f0](https://github.com/feasibleone/blong/commit/2e683f0371950dff9fb6b62d9a202fed54ead434))
* enhance URL handling and response type management in HTTP adapter ([7e29eff](https://github.com/feasibleone/blong/commit/7e29effdb8241652fc6bd373fd70d1713fdfd5ff))
* ensure handler names match filenames and report mismatches ([#23](https://github.com/feasibleone/blong/issues/23)) ([62f409f](https://github.com/feasibleone/blong/commit/62f409f36b9763e19830b54b7886d14befef9e14))
* filter out falsy values in loaded modules and update tsconfig includes ([cb00bb4](https://github.com/feasibleone/blong/commit/cb00bb4afce43ad58281bc290d8f94e1cd8f887e))
* include additional package.json files in Dockerfile for build process ([40ea66e](https://github.com/feasibleone/blong/commit/40ea66e3a6780a90b8909fa4598e1a278cd69a96))
* prepare for publishing ([6c4e8b1](https://github.com/feasibleone/blong/commit/6c4e8b1da59f5c79ddda19708276d746af6a64ca))
* publish ([2fd8373](https://github.com/feasibleone/blong/commit/2fd8373198b2c9390411ce50260b65b0df7a9e20))
* publish ([1a336cc](https://github.com/feasibleone/blong/commit/1a336cc6b461090a811767922bfe7954917e187b))
* refactor event emitter usage in Watch class ([fa82762](https://github.com/feasibleone/blong/commit/fa82762fe36adc7f9b4d57c03e78b9fd0d281dfc))
* schema generation and bin script ([df2ffa9](https://github.com/feasibleone/blong/commit/df2ffa9e1128d248f2a9c749b0559ea9fad09a26))
* simplify Dockerfile build process by removing redundant rebuild step ([d4b087e](https://github.com/feasibleone/blong/commit/d4b087eb434ab06680fd3c3351b24098a5a55901))
* typings ([57141bd](https://github.com/feasibleone/blong/commit/57141bd41c21e37fc672321f039d9c33176aba2e))
* update dependencies ([3330815](https://github.com/feasibleone/blong/commit/3330815d11e64c79c6c14af05a75a903e0cbfac7))
* update dependencies and add .npmignore for blong-kopi ([c6f578d](https://github.com/feasibleone/blong/commit/c6f578de9f5989b2b8b0f062d3430a3208b37d98))
* update fastify version to 5.8.1 and adjust exports path in package.json ([b2a7078](https://github.com/feasibleone/blong/commit/b2a7078db1d5eafd36f8a64ce98a30210e0a80be))
* update fastify version to 5.8.2 in package.json and pnpm-lock.yaml ([95662c8](https://github.com/feasibleone/blong/commit/95662c8cebb05b1ede63b41a037b3b609a4378ff))
* update glob to version 13.0.3 and change log level to info ([b2f8197](https://github.com/feasibleone/blong/commit/b2f8197d8557f14eee7826a2b62045d65bbfd94f))
* update pino to version 10.3.1 and refactor logging configuration ([c2cd894](https://github.com/feasibleone/blong/commit/c2cd894b03737df1f6d341f3d1d8f85176236ddc))
* update rushstack dependencies across multiple packages to latest versions ([1d9f043](https://github.com/feasibleone/blong/commit/1d9f043899593b55cafc99bef319791ba7b55ace))
* update shebang in blong.ts to include --inspect flag ([c0637a8](https://github.com/feasibleone/blong/commit/c0637a853a473f4a3ef4378a641331b45157c44b))
* update shebang in blong.ts to remove watch and inspect flags ([6ceb175](https://github.com/feasibleone/blong/commit/6ceb1759058e9aced0a7ea9e080fe9d1912bed70))
* update type definitions ([c59d627](https://github.com/feasibleone/blong/commit/c59d6275e7f3b0fb3790a7fc52e7619ef0a825ff))
* watch and types ([19f82db](https://github.com/feasibleone/blong/commit/19f82db37f38d6f769551b24c6b205b978753ece))

## [1.9.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.9.3...blong-gogo-v1.9.4) (2026-03-14)


### Bug Fixes

* build ([9db5396](https://github.com/feasibleone/blong/commit/9db5396dfcb3a4a334f4d607a821c5090a22e7dd))

## [1.9.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.9.2...blong-gogo-v1.9.3) (2026-03-13)


### Bug Fixes

* correct package name in Dockerfile deployment command ([7024e03](https://github.com/feasibleone/blong/commit/7024e032d09d7ea48bec0c1aa07e342cde1b935f))

## [1.9.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.9.1...blong-gogo-v1.9.2) (2026-03-13)


### Bug Fixes

* simplify Dockerfile build process by removing redundant rebuild step ([d4b087e](https://github.com/feasibleone/blong/commit/d4b087eb434ab06680fd3c3351b24098a5a55901))

## [1.9.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.9.0...blong-gogo-v1.9.1) (2026-03-13)


### Bug Fixes

* include additional package.json files in Dockerfile for build process ([40ea66e](https://github.com/feasibleone/blong/commit/40ea66e3a6780a90b8909fa4598e1a278cd69a96))

## [1.9.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.8.1...blong-gogo-v1.9.0) (2026-03-13)


### Features

* add Dockerfile for blong-gogo and update deployment configuration ([56be8f4](https://github.com/feasibleone/blong/commit/56be8f4b15ebb32ca4912aec19366fd94f2c7702))

## [1.8.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.8.0...blong-gogo-v1.8.1) (2026-03-11)


### Bug Fixes

* schema generation and bin script ([df2ffa9](https://github.com/feasibleone/blong/commit/df2ffa9e1128d248f2a9c749b0559ea9fad09a26))

## [1.8.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.7.3...blong-gogo-v1.8.0) (2026-03-10)


### Features

* allow config override during start, improve types ([58c3840](https://github.com/feasibleone/blong/commit/58c3840b1543ce2d963c0bbdcb1a0712feface7c))
* support activation-based config in handler folder config.ts ([#64](https://github.com/feasibleone/blong/issues/64)) ([78e13ba](https://github.com/feasibleone/blong/commit/78e13baa0c85b05c8f31c8efa374f035e0009704))

## [1.7.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.7.2...blong-gogo-v1.7.3) (2026-03-07)


### Bug Fixes

* bin script ([e26c9ee](https://github.com/feasibleone/blong/commit/e26c9eef1785b594c3afddddb7d4b8d57be93ae2))

## [1.7.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.7.1...blong-gogo-v1.7.2) (2026-03-07)


### Bug Fixes

* update fastify version to 5.8.2 in package.json and pnpm-lock.yaml ([95662c8](https://github.com/feasibleone/blong/commit/95662c8cebb05b1ede63b41a037b3b609a4378ff))

## [1.7.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.7.0...blong-gogo-v1.7.1) (2026-03-06)


### Bug Fixes

* update fastify version to 5.8.1 and adjust exports path in package.json ([b2a7078](https://github.com/feasibleone/blong/commit/b2a7078db1d5eafd36f8a64ce98a30210e0a80be))

## [1.7.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.7...blong-gogo-v1.7.0) (2026-03-06)


### Features

* update package.json for blong-gogo and blong ([0bf8331](https://github.com/feasibleone/blong/commit/0bf83314fd91cb9c96062286d1957e9c960ae374))

## [1.6.7](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.6...blong-gogo-v1.6.7) (2026-03-06)


### Bug Fixes

* update dependencies and add .npmignore for blong-kopi ([c6f578d](https://github.com/feasibleone/blong/commit/c6f578de9f5989b2b8b0f062d3430a3208b37d98))

## [1.6.6](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.5...blong-gogo-v1.6.6) (2026-03-04)


### Bug Fixes

* refactor event emitter usage in Watch class ([fa82762](https://github.com/feasibleone/blong/commit/fa82762fe36adc7f9b4d57c03e78b9fd0d281dfc))

## [1.6.5](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.4...blong-gogo-v1.6.5) (2026-03-04)


### Bug Fixes

* publish ([2fd8373](https://github.com/feasibleone/blong/commit/2fd8373198b2c9390411ce50260b65b0df7a9e20))

## [1.6.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.3...blong-gogo-v1.6.4) (2026-03-04)


### Bug Fixes

* publish ([1a336cc](https://github.com/feasibleone/blong/commit/1a336cc6b461090a811767922bfe7954917e187b))

## [1.6.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.2...blong-gogo-v1.6.3) (2026-03-03)


### Bug Fixes

* deps ([b6c52e5](https://github.com/feasibleone/blong/commit/b6c52e56dc8943801908fd2fc5209361e7da3d6c))

## [1.6.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.1...blong-gogo-v1.6.2) (2026-03-03)


### Bug Fixes

* deps ([9644d8d](https://github.com/feasibleone/blong/commit/9644d8d07dce1dab2e64f4714fef1c5602e6ac5a))

## [1.6.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.6.0...blong-gogo-v1.6.1) (2026-03-02)


### Bug Fixes

* update rushstack dependencies across multiple packages to latest versions ([1d9f043](https://github.com/feasibleone/blong/commit/1d9f043899593b55cafc99bef319791ba7b55ace))

## [1.6.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.5.0...blong-gogo-v1.6.0) (2026-03-01)


### Features

* upgrade typebox ([6631428](https://github.com/feasibleone/blong/commit/6631428be08fda73571c3e4c623893fad668c25d))

## [1.5.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.4.0...blong-gogo-v1.5.0) (2026-02-28)


### Features

* self-contained layers ([9b80e3a](https://github.com/feasibleone/blong/commit/9b80e3a1bfd1b6843ece5dba80b619444ec93c84))

## [1.4.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.3.5...blong-gogo-v1.4.0) (2026-02-21)


### Features

* add support for custom resources in Kubernetes API adapter ([e32e0c9](https://github.com/feasibleone/blong/commit/e32e0c95c544ed72c6e075ed7e2924c10212fe4f))
* enhance Keycloak adapter with token handling and authentication improvements ([4cbcb51](https://github.com/feasibleone/blong/commit/4cbcb51590c761a46eca9ebd61322a6fccc74d1a))
* update handler to include remote parameter for improved functionality ([dedcb53](https://github.com/feasibleone/blong/commit/dedcb53f7993db7d6d5c0a7db516f290352d53cc))

## [1.3.5](https://github.com/feasibleone/blong/compare/blong-gogo-v1.3.4...blong-gogo-v1.3.5) (2026-02-17)


### Bug Fixes

* enhance type definitions ([2e683f0](https://github.com/feasibleone/blong/commit/2e683f0371950dff9fb6b62d9a202fed54ead434))

## [1.3.4](https://github.com/feasibleone/blong/compare/blong-gogo-v1.3.3...blong-gogo-v1.3.4) (2026-02-16)


### Bug Fixes

* enhance URL handling and response type management in HTTP adapter ([7e29eff](https://github.com/feasibleone/blong/commit/7e29effdb8241652fc6bd373fd70d1713fdfd5ff))

## [1.3.3](https://github.com/feasibleone/blong/compare/blong-gogo-v1.3.2...blong-gogo-v1.3.3) (2026-02-15)


### Bug Fixes

* update glob to version 13.0.3 and change log level to info ([b2f8197](https://github.com/feasibleone/blong/commit/b2f8197d8557f14eee7826a2b62045d65bbfd94f))

## [1.3.2](https://github.com/feasibleone/blong/compare/blong-gogo-v1.3.1...blong-gogo-v1.3.2) (2026-02-15)


### Bug Fixes

* update pino to version 10.3.1 and refactor logging configuration ([c2cd894](https://github.com/feasibleone/blong/commit/c2cd894b03737df1f6d341f3d1d8f85176236ddc))

## [1.3.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.3.0...blong-gogo-v1.3.1) (2026-02-15)


### Bug Fixes

* watch and types ([19f82db](https://github.com/feasibleone/blong/commit/19f82db37f38d6f769551b24c6b205b978753ece))

## [1.3.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.2.0...blong-gogo-v1.3.0) (2026-02-14)


### Features

* add GitHub adapter with release management capabilities and update CI publish scripts ([bf01aef](https://github.com/feasibleone/blong/commit/bf01aef3d7028edaf6770321a5542bc2651665e0))


### Bug Fixes

* ensure handler names match filenames and report mismatches ([#23](https://github.com/feasibleone/blong/issues/23)) ([62f409f](https://github.com/feasibleone/blong/commit/62f409f36b9763e19830b54b7886d14befef9e14))

## [1.2.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.1.1...blong-gogo-v1.2.0) (2026-02-08)


### Features

* enhance error handling in Keycloak adapter and add MySQL configuration to Knex adapter ([2124a53](https://github.com/feasibleone/blong/commit/2124a531496291f62c337232be5488a79461db51))
* enhance logging details and improve MongoDB adapter operations ([11eb992](https://github.com/feasibleone/blong/commit/11eb992ec31799b84c50344f98e1c6900cfef671))
* implement Proxy-based error system with simplified syntax and comprehensive tests ([3ac942a](https://github.com/feasibleone/blong/commit/3ac942a2782c94bd2c338fa185e07858a4c52669))


### Bug Fixes

* typings ([57141bd](https://github.com/feasibleone/blong/commit/57141bd41c21e37fc672321f039d9c33176aba2e))

## [1.1.1](https://github.com/feasibleone/blong/compare/blong-gogo-v1.1.0...blong-gogo-v1.1.1) (2026-02-05)


### Bug Fixes

* update dependencies ([3330815](https://github.com/feasibleone/blong/commit/3330815d11e64c79c6c14af05a75a903e0cbfac7))

## [1.1.0](https://github.com/feasibleone/blong/compare/blong-gogo-v1.0.0...blong-gogo-v1.1.0) (2026-02-04)


### Features

* run as TypeScript ([fd7c6b7](https://github.com/feasibleone/blong/commit/fd7c6b7af21a76e88c35fddd9a4158852ac71ff6))

## 1.0.0 (2026-02-03)


### Features

* enhance adapter type definitions to support additional context ([326ad32](https://github.com/feasibleone/blong/commit/326ad32c0a8d012c7cabead3b2f33e7793c9f7ab))
* implement blong-chain parallel testing framework ([589bd58](https://github.com/feasibleone/blong/commit/589bd587be36d9afea3e7eea35dea63c30255ee6))
* implement rest-fs extension ([29589ff](https://github.com/feasibleone/blong/commit/29589ff7d57cb078b36c9df36ce27f513b9a8b3a))
* nested test context integration and error reporting capabilities ([9470aa5](https://github.com/feasibleone/blong/commit/9470aa53c9d1d676cd50ff004b3bb0eea491d782))
* update @rushstack/heft and related plugins to latest versions ([f6a6f26](https://github.com/feasibleone/blong/commit/f6a6f26bdfd9cc95cb1322461aa494f5345bd821))
* update dependencies across multiple packages ([03269a5](https://github.com/feasibleone/blong/commit/03269a57405c53a3d6f16f7531f82cde2a31c5cc))
* update dependencies and enhance type definitions ([d969546](https://github.com/feasibleone/blong/commit/d96954690b8f7393d1b43866ce8b18afe951129a))


### Bug Fixes

* add ESLint configuration files and update Watch class to use FSWatcher type ([3f358aa](https://github.com/feasibleone/blong/commit/3f358aae8c00cd223a612225f4663a054678d198))
* build errors ([9da9b4a](https://github.com/feasibleone/blong/commit/9da9b4a06f1d6cb6d1526dbe0b9c8d9dcd48e951))
* filter out falsy values in loaded modules and update tsconfig includes ([cb00bb4](https://github.com/feasibleone/blong/commit/cb00bb4afce43ad58281bc290d8f94e1cd8f887e))
* prepare for publishing ([6c4e8b1](https://github.com/feasibleone/blong/commit/6c4e8b1da59f5c79ddda19708276d746af6a64ca))
* update shebang in blong.ts to include --inspect flag ([c0637a8](https://github.com/feasibleone/blong/commit/c0637a853a473f4a3ef4378a641331b45157c44b))
* update type definitions ([c59d627](https://github.com/feasibleone/blong/commit/c59d6275e7f3b0fb3790a7fc52e7619ef0a825ff))
