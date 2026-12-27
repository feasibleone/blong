# Changelog

## [1.73.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.72.0...blong-docs-v1.73.0) (2026-12-27)


### Features

* add HTTP liveness and readiness probes with metric thresholds ([ef0cc67](https://github.com/feasibleone/blong/commit/ef0cc67d4a1d4648f69640b81ecd3464f9a9ebbc))

## [1.72.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.71.0...blong-docs-v1.72.0) (2026-12-27)


### Features

* configuration UI public store read, portal and analytics config models [#641](https://github.com/feasibleone/blong/issues/641) ([26c10aa](https://github.com/feasibleone/blong/commit/26c10aa6e57bc353dc140b12b8dbd40e0dcfb10e))
* question-driven plan workflow, ticket activation, channel state titles and failure diagnostics ([0abd0e1](https://github.com/feasibleone/blong/commit/0abd0e156d0814080095e50c8411adafcad77a27))

## [1.71.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.70.0...blong-docs-v1.71.0) (2026-12-27)


### Features

* live session row and gesture-driven transcript scroll follow ([9432f63](https://github.com/feasibleone/blong/commit/9432f6316c027f1fd0ee8babb56874a515eca497))

## [1.70.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.69.0...blong-docs-v1.70.0) (2026-12-26)


### Features

* upgrade blong-gogo major dependencies with a no-regression verification gate ([#615](https://github.com/feasibleone/blong/issues/615)) ([56e8329](https://github.com/feasibleone/blong/commit/56e8329b37fee53fddeeb79a1a07407808af66c1))

## [1.69.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.68.0...blong-docs-v1.69.0) (2026-12-25)


### Features

* real types in gateway validations and generated handler schemas ([a408481](https://github.com/feasibleone/blong/commit/a4084811441076a380c542ed5b4199da8c2054b6))


### Bug Fixes

* make table-schema validation decode-safe and serializable ([3c3b427](https://github.com/feasibleone/blong/commit/3c3b42737eeb168c9e274c25d11c92f4b61946bb))

## [1.68.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.67.0...blong-docs-v1.68.0) (2026-12-24)


### Features

* **blong-dev:** planning from memory — rationale entries and Hindsight groups ([a44f466](https://github.com/feasibleone/blong/commit/a44f466db1274b81eac6c050b379a20bc2e6c69a))

## [1.67.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.66.1...blong-docs-v1.67.0) (2026-12-23)


### Features

* capability coverage audit for gateway methods ([7b71e74](https://github.com/feasibleone/blong/commit/7b71e74bfffec8cabfaa9339fd84c1c50559413f))
* primitive conformance placement, shape checks and discovery summary ([1fbcef3](https://github.com/feasibleone/blong/commit/1fbcef39d3e99f5f3d19ef5f923c6643f0e987e7))


### Bug Fixes

* repair CI failures from the dependency upgrade ([5a68356](https://github.com/feasibleone/blong/commit/5a683568d585eb7a554a51b5fc85b521ac028fb3))

## [1.66.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.66.0...blong-docs-v1.66.1) (2026-12-22)


### Bug Fixes

* CI E2E failure ([831dea8](https://github.com/feasibleone/blong/commit/831dea8755b911cc5c9ce374dff964abe8382824))
* operator policy ([17cb3ce](https://github.com/feasibleone/blong/commit/17cb3ceab07c2dfc001f641f54092dfe2c13f200))

## [1.66.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.65.0...blong-docs-v1.66.0) (2026-12-21)


### Features

* **kustomize:** deploy Prometheus in dev cluster and annotate deployments ([405f6a9](https://github.com/feasibleone/blong/commit/405f6a92e6e2c21491f387917637d8fb1f63c1a5))

## [1.65.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.64.0...blong-docs-v1.65.0) (2026-12-21)


### Features

* **fs:** add blong-fs realm with REST filesystem and shell ([342af17](https://github.com/feasibleone/blong/commit/342af17d4098d8ed568b2b136cf2c6131de0c4f2))


### Bug Fixes

* config validation ([2a3ecb6](https://github.com/feasibleone/blong/commit/2a3ecb6d3a7312671e41d1353ecb1a743cee3286))
* **kustomize:** make watch-mode fs edits work and complete suite smoke ([87e2547](https://github.com/feasibleone/blong/commit/87e25473e0107ffa28c4dcc762c20241c7a57b79))

## [1.64.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.63.0...blong-docs-v1.64.0) (2026-12-20)


### Features

* **artifact:** exclude dev paths and browser-only deps from deploy trees ([e87dc0d](https://github.com/feasibleone/blong/commit/e87dc0d2398249e02e8134a71017c4a143ecec92))
* narrow the framework boundary and artifact surface ([eb8c429](https://github.com/feasibleone/blong/commit/eb8c4292ac59970d9d47a5cee7db28d8f8de4894))

## [1.63.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.62.0...blong-docs-v1.63.0) (2026-12-20)


### Features

* **audit:** prefixed audit columns, migration user and qb.audit helper ([0d8f4b9](https://github.com/feasibleone/blong/commit/0d8f4b95f00f167a37c19ad28128635196acb4c5))

## [1.62.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.61.0...blong-docs-v1.62.0) (2026-12-19)


### Features

* add ci e2e diagnosis for Kustomize E2E runs ([8a7227f](https://github.com/feasibleone/blong/commit/8a7227ffe7176ef40f2ab15017ef4be6eec89243))
* generated MySQL stored procedures for multi-crud ([#555](https://github.com/feasibleone/blong/issues/555)) ([d818bb5](https://github.com/feasibleone/blong/commit/d818bb5d96a459c3609d9d6651f43c7b6f75a41c))

## [1.61.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.60.0...blong-docs-v1.61.0) (2026-12-18)


### Features

* API docs from the portal [#542](https://github.com/feasibleone/blong/issues/542) ([2ea8b27](https://github.com/feasibleone/blong/commit/2ea8b2794d310ef03f181a23f00a6d9e63acbaad))
* multi-crud phase 1 related model editing ([72aa0f1](https://github.com/feasibleone/blong/commit/72aa0f178c1979f06b318d83d6573bd4308b395b))
* multi-crud phase 2 persistence and generated validation ([4b60e8a](https://github.com/feasibleone/blong/commit/4b60e8aa9683b08e871a0385a06c33b65414d5be))
* portal analytics and browser configuration channel ([8139a06](https://github.com/feasibleone/blong/commit/8139a06633ef3a40b0e4c8c2f9c49d9d7022c00d))


### Bug Fixes

* worker assignee ([49f9430](https://github.com/feasibleone/blong/commit/49f9430056993518319fde75d9c0e8aed646276d))

## [1.60.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.59.0...blong-docs-v1.60.0) (2026-12-17)


### Features

* **blong-dev:** conflict-free memory files ([47d53bd](https://github.com/feasibleone/blong/commit/47d53bd0f136cdd19bd5cb9958ad939ff020fdbb))
* **kustomize:** add node watch to BlongDeployment ([#511](https://github.com/feasibleone/blong/issues/511)) ([384259b](https://github.com/feasibleone/blong/commit/384259b20f9c046fd49a5cf06db63cb444c76c0e))

## [1.59.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.58.0...blong-docs-v1.59.0) (2026-12-17)


### Features

* **ci:** reuse release artifacts and scan images before release ([2ae6ffb](https://github.com/feasibleone/blong/commit/2ae6ffb91d4b7af0959c286f2e7bfc494658608c))


### Bug Fixes

* **ci:** run full Build on release-please PRs unless previous build verified ([5a3d8a6](https://github.com/feasibleone/blong/commit/5a3d8a6b942c59fd085389105e5188584c2177fc))


### Performance Improvements

* **ci:** reuse the Build framework image in Kustomize E2E ([f723fa7](https://github.com/feasibleone/blong/commit/f723fa7c426b4d2123cb24e131f9403660db3acf))

## [1.58.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.57.2...blong-docs-v1.58.0) (2026-12-16)


### Features

* agent session export ([5755eb1](https://github.com/feasibleone/blong/commit/5755eb172bbcd6f81bd61edbe4fe66d46087fc4c))
* basic metrics ([0e1d450](https://github.com/feasibleone/blong/commit/0e1d450b9fd5cf0c360b3015a6ebc00152f09a4b))
* config editor ([ca9d15d](https://github.com/feasibleone/blong/commit/ca9d15d0726a141da178ff988fceed7be9ae038f))
* schedule orchestrator ([25923ac](https://github.com/feasibleone/blong/commit/25923ac0befd98f9ae752da6828dc12f763e682d))


### Bug Fixes

* db naming, exclusion ([4c161d2](https://github.com/feasibleone/blong/commit/4c161d2a8bf1b081c3c68ca964362be747e9a5a1))

## [1.57.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.57.1...blong-docs-v1.57.2) (2026-12-15)


### Bug Fixes

* copilot worker handling ([43b66c2](https://github.com/feasibleone/blong/commit/43b66c2509ba0e5466214f8e81f09a2f30a18c75))

## [1.57.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.57.0...blong-docs-v1.57.1) (2026-12-15)


### Bug Fixes

* ticket workflow ([e942eef](https://github.com/feasibleone/blong/commit/e942eefd7994988de919c6a11ced47d2d8cdf9df))

## [1.57.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.56.0...blong-docs-v1.57.0) (2026-12-14)


### Features

* allocate memory ids through core.counter.next ([#510](https://github.com/feasibleone/blong/issues/510)) ([#517](https://github.com/feasibleone/blong/issues/517)) ([9c021f2](https://github.com/feasibleone/blong/commit/9c021f27300908dd9d9c7a8cc2293df6ff81edf1))

## [1.56.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.55.2...blong-docs-v1.56.0) (2026-12-12)


### Features

* per realm table ordering ([8aa06ec](https://github.com/feasibleone/blong/commit/8aa06ec71addc1f6818bb196da6cb6e76d790058))

## [1.55.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.55.1...blong-docs-v1.55.2) (2026-12-11)


### Bug Fixes

* improve planning ([b84fd2c](https://github.com/feasibleone/blong/commit/b84fd2c54682d4d35dd308e8901901c8fda6c2ec))

## [1.55.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.55.0...blong-docs-v1.55.1) (2026-12-10)


### Bug Fixes

* improve agent session handling ([424bac0](https://github.com/feasibleone/blong/commit/424bac01684270679ae7d14c7c5341bc89f1210a))

## [1.55.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.54.0...blong-docs-v1.55.0) (2026-12-08)


### Features

* repair the semantic index per entry, not per file ([2c523fd](https://github.com/feasibleone/blong/commit/2c523fd3e2babd8fc64db46f02e0bf0190902769))

## [1.54.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.53.0...blong-docs-v1.54.0) (2026-12-06)


### Features

* work on ticket flow ([74239e1](https://github.com/feasibleone/blong/commit/74239e19dffc41763f87e7fbc65c4c9ca24869f8))

## [1.53.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.52.2...blong-docs-v1.53.0) (2026-12-05)


### Features

* improve ticket sync and display ([4fdb42a](https://github.com/feasibleone/blong/commit/4fdb42ae21703fc0b7f1ece983272cbaf1b7b589))

## [1.52.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.52.1...blong-docs-v1.52.2) (2026-12-04)


### Bug Fixes

* improve ticket mirroring, improve handlers ([48c134b](https://github.com/feasibleone/blong/commit/48c134bc3d4d2deff92fce55985e1e34258e2b66))

## [1.52.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.52.0...blong-docs-v1.52.1) (2026-12-04)


### Bug Fixes

* authenticated envelope ([2a12bb9](https://github.com/feasibleone/blong/commit/2a12bb9b8d23d08cbc90896f65a45ab4ce8a595a))

## [1.52.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.51.1...blong-docs-v1.52.0) (2026-12-04)


### Features

* blong-ticket ([d6e94b7](https://github.com/feasibleone/blong/commit/d6e94b77909d61b1c501a05539ee366e851dfa00))


### Bug Fixes

* ci failures ([6bf5298](https://github.com/feasibleone/blong/commit/6bf52985480f3f86d4d3d45b721865fdebd1d384))

## [1.51.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.51.0...blong-docs-v1.51.1) (2026-11-29)


### Bug Fixes

* deployment improvements ([caa64fe](https://github.com/feasibleone/blong/commit/caa64fe67405519ad649f419c2247e936439a84b))

## [1.51.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.50.0...blong-docs-v1.51.0) (2026-11-28)


### Features

* improve deployment handling ([cb3aeac](https://github.com/feasibleone/blong/commit/cb3aeacee38b61db9946675ed1646c9bf185a516))
* Kafka adapter provisioning and feed mode ([b64407e](https://github.com/feasibleone/blong/commit/b64407ebb19197cd05efda71b85d2b438d8e8bc2))


### Bug Fixes

* memory and lukaot reference handling ([b1a2ae3](https://github.com/feasibleone/blong/commit/b1a2ae3801f3437374071f206659d53ebd407cd6))

## [1.50.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.49.0...blong-docs-v1.50.0) (2026-11-25)


### Features

* agent session UI ([ee74722](https://github.com/feasibleone/blong/commit/ee747220fb431bef36ac091ded8f01d112eb4f34))
* deploy blong-agent ([098f08a](https://github.com/feasibleone/blong/commit/098f08ad542badbebb644c191cdc74762f0ddacc))


### Bug Fixes

* agent session follow-ups ([869d4c4](https://github.com/feasibleone/blong/commit/869d4c46269dc87d72d2acb0ee521eb043fa517e))
* session rendering during a real test ([d707c47](https://github.com/feasibleone/blong/commit/d707c47cbfd5a79988422a5ad851d6ff550db682))

## [1.49.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.48.1...blong-docs-v1.49.0) (2026-11-23)


### Features

* improve planning and GitHub sync ([0baa800](https://github.com/feasibleone/blong/commit/0baa8000acdca6f102d88471822e855acf6676fc))

## [1.48.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.48.0...blong-docs-v1.48.1) (2026-11-22)


### Bug Fixes

* CI failure ([5974513](https://github.com/feasibleone/blong/commit/59745136a258c0fad238c75001e23313b1cd1cbf))
* docs ([6bbcdba](https://github.com/feasibleone/blong/commit/6bbcdba6579c18f82de73d2c1af49aab6b568b30))
* improve stub generation for API definitions ([bf0f7ce](https://github.com/feasibleone/blong/commit/bf0f7cea5f8bc2539e388781e1d3d3a8140d7a3e))

## [1.48.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.47.0...blong-docs-v1.48.0) (2026-11-21)


### Features

* blong-viewer realm ([320d648](https://github.com/feasibleone/blong/commit/320d64869a309fa43dba926823eea260244ce7ac))

## [1.47.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.46.2...blong-docs-v1.47.0) (2026-11-20)


### Features

* align blong-log with lukaot ([21bba9e](https://github.com/feasibleone/blong/commit/21bba9e8207720a02c934dbd3a8c054de8402dcf))
* lukaot ([b845604](https://github.com/feasibleone/blong/commit/b8456044641c38ec9fe070f6be72bcc1a82140e8))

## [1.46.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.46.1...blong-docs-v1.46.2) (2026-11-17)


### Bug Fixes

* address blong-sport feedback ([f8d5881](https://github.com/feasibleone/blong/commit/f8d5881d3e33310841b295b53fd86255116122e7))

## [1.46.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.46.0...blong-docs-v1.46.1) (2026-11-16)


### Bug Fixes

* blob sameOrigin ingress ([2f471b9](https://github.com/feasibleone/blong/commit/2f471b93e36edb78b870aef80b94f952d53071c8))
* improve kustomize handling ([a4a9532](https://github.com/feasibleone/blong/commit/a4a9532f6da6b48ee20aa337d6085f613f3577c7))
* move settings from k8s rc ([253dc00](https://github.com/feasibleone/blong/commit/253dc0044453f08b95cb49aee1058213aff4e820))
* store config ([bd8e625](https://github.com/feasibleone/blong/commit/bd8e6259742957705bd1f35eb02e38b75f088a6f))

## [1.46.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.45.1...blong-docs-v1.46.0) (2026-11-15)


### Features

* blong-blob ([66ba8d7](https://github.com/feasibleone/blong/commit/66ba8d7ec61b1f268209126361055883f00f88ab))


### Bug Fixes

* improve planning and linting ([f8536e1](https://github.com/feasibleone/blong/commit/f8536e13376cceb32ed43cdeee497e6884566688))

## [1.45.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.45.0...blong-docs-v1.45.1) (2026-11-13)


### Bug Fixes

* deploy blong realm ([2e6510e](https://github.com/feasibleone/blong/commit/2e6510e48b804dd7f1ff98c8bfb544ab7634497f))
* deployments ([50e2d92](https://github.com/feasibleone/blong/commit/50e2d92baabdab0fe9a277e91ce87e97ece00e18))

## [1.45.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.44.0...blong-docs-v1.45.0) (2026-11-12)


### Features

* blong-dev progressive exposure ([c30e935](https://github.com/feasibleone/blong/commit/c30e935f5e325608f67be15510a69097aa6aacff))
* faq ([ccb5cae](https://github.com/feasibleone/blong/commit/ccb5caea605cdbb6bbfb3100c3d4c1e8add2b499))

## [1.44.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.43.1...blong-docs-v1.44.0) (2026-11-12)


### Features

* blong dev planning and execution with chat ([bad15ca](https://github.com/feasibleone/blong/commit/bad15ca0b42d6bbd6b1e81e6d29e525bd2665ffe))
* chat accounts schema, UI and cli ([6fb7174](https://github.com/feasibleone/blong/commit/6fb7174e56edca19bed8162a31aeba8c99607298))

## [1.43.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.43.0...blong-docs-v1.43.1) (2026-11-09)


### Bug Fixes

* UI improvements ([995fe70](https://github.com/feasibleone/blong/commit/995fe707d0cf6f0c01a74b8261c9e0788e7f6d48))

## [1.43.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.42.0...blong-docs-v1.43.0) (2026-11-06)


### Features

* feedback speech ([3bb4792](https://github.com/feasibleone/blong/commit/3bb4792611012bba1d7f97b9be6a765c6dfc0657))
* improve menu handling ([a12eb93](https://github.com/feasibleone/blong/commit/a12eb93a0c0b3fc2f37167a0c4ceaebb21faa54f))


### Bug Fixes

* improve DB handling ([241ed9d](https://github.com/feasibleone/blong/commit/241ed9de42d23982a1ebd7678737e563daf03125))

## [1.42.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.41.1...blong-docs-v1.42.0) (2026-11-04)


### Features

* blong-asset server ([3bc74fd](https://github.com/feasibleone/blong/commit/3bc74fd1f746c18dfca676076a5990de637635cd))

## [1.41.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.41.0...blong-docs-v1.41.1) (2026-11-03)


### Bug Fixes

* continuous deployment issues ([8b84ac3](https://github.com/feasibleone/blong/commit/8b84ac3e33baf217d8e750d85345cfe66e92775c))

## [1.41.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.40.0...blong-docs-v1.41.0) (2026-11-03)


### Features

* basic branding ([dc8f4d6](https://github.com/feasibleone/blong/commit/dc8f4d686932823754627aa3f295c565704bdc74))

## [1.40.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.39.0...blong-docs-v1.40.0) (2026-11-01)


### Features

* blong-agent ([ae5f0fb](https://github.com/feasibleone/blong/commit/ae5f0fb3992e42e74888ca5ac26afe79a9becaf0))
* support Anthropic and gateway providers ([ba418cc](https://github.com/feasibleone/blong/commit/ba418cca748fa10ea15d54c1208896f935cfe6c7))

## [1.39.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.38.0...blong-docs-v1.39.0) (2026-10-31)


### Features

* blong-chat ([045ad99](https://github.com/feasibleone/blong/commit/045ad99ac536a47252629c7739cafdbcf9df6c3d))

## [1.38.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.37.1...blong-docs-v1.38.0) (2026-10-30)


### Features

* blong-feedback ([8ce4585](https://github.com/feasibleone/blong/commit/8ce4585dbff462b6b4191d231b2510e30f3962af))


### Bug Fixes

* dbTest seed handling ([c102914](https://github.com/feasibleone/blong/commit/c1029142de54658eb3b08621db90d6fba23d9fac))

## [1.37.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.37.0...blong-docs-v1.37.1) (2026-10-28)


### Bug Fixes

* improve the continuous deployment ([ad5784a](https://github.com/feasibleone/blong/commit/ad5784a136bd11fb31867db929d114d674907f1b))
* improve the operator deployment ([8bd8c3e](https://github.com/feasibleone/blong/commit/8bd8c3ef8b16711b7e75e946d6bde829f8d020ff))

## [1.37.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.36.0...blong-docs-v1.37.0) (2026-10-27)


### Features

* continuous deployment ([bdcbe34](https://github.com/feasibleone/blong/commit/bdcbe341d0aa57653edde43c9c4fb5fbe8ab6f87))

## [1.36.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.35.0...blong-docs-v1.36.0) (2026-10-26)


### Features

* improve the translation handling ([4f3fe4d](https://github.com/feasibleone/blong/commit/4f3fe4d05a4cbed50ab4b58d2ee35efc897101ee))

## [1.35.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.34.0...blong-docs-v1.35.0) (2026-10-25)


### Features

* improve UI ([ca46bec](https://github.com/feasibleone/blong/commit/ca46bec86fc9f8380fd7f77a5fbab7a0894639f7))


### Bug Fixes

* CI failures ([1aa856b](https://github.com/feasibleone/blong/commit/1aa856b7f3dc9082168b41162e760963638c982b))
* CI failures ([cbddad6](https://github.com/feasibleone/blong/commit/cbddad6f0ea1a7c9e683932c45e0bdf8fee532b4))

## [1.34.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.33.0...blong-docs-v1.34.0) (2026-10-19)


### Features

* test console ([f87e501](https://github.com/feasibleone/blong/commit/f87e5012713df35631a7939886d1b2e0894c4a81))


### Bug Fixes

* CI failures ([691a611](https://github.com/feasibleone/blong/commit/691a6117d53a3db31b218c114636bf86e77decdb))

## [1.33.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.32.0...blong-docs-v1.33.0) (2026-10-17)


### Features

* blong-dev ci ([9b267e3](https://github.com/feasibleone/blong/commit/9b267e32f480c9b9ea0d3cf5f6c7f2fa59ac2d41))


### Bug Fixes

* analytics ([7c0a2a5](https://github.com/feasibleone/blong/commit/7c0a2a56f9f1cfc01b33ef932d76c818afe803bd))
* ci failures ([5c112d4](https://github.com/feasibleone/blong/commit/5c112d4defe9e996661d37d7489b960a2919117e))
* CI failures ([99950aa](https://github.com/feasibleone/blong/commit/99950aaf074ba747a17ae6797bf68505a36c680a))
* CI shared assets ([49404b7](https://github.com/feasibleone/blong/commit/49404b70b0c522992e5a7741db52d2da3944ea9f))
* config validation and hot reload ([4789ec1](https://github.com/feasibleone/blong/commit/4789ec10f0057e34442d3b0b6f43d760b0b02210))
* config validation and hot reload ([c6c0761](https://github.com/feasibleone/blong/commit/c6c0761145ba935072cd727547c13afddfdf7362))

## [1.32.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.31.0...blong-docs-v1.32.0) (2026-10-13)


### Features

* prose cross reference ([edd89f3](https://github.com/feasibleone/blong/commit/edd89f3ce53864e03a8a4aaa723882bef6d4df3e))


### Bug Fixes

* fill.ts ([837385e](https://github.com/feasibleone/blong/commit/837385e6f412c68d1bfa1f4bdc232b70fc1ca217))

## [1.31.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.30.0...blong-docs-v1.31.0) (2026-10-13)


### Features

* blong-kustomize improvements ([0a07e50](https://github.com/feasibleone/blong/commit/0a07e50275208a3fd8a23476e0abe9334ec3822d))

## [1.30.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.29.0...blong-docs-v1.30.0) (2026-10-11)


### Features

* blong-kustomize ([0ad6915](https://github.com/feasibleone/blong/commit/0ad6915af0d3c300a8741a509232aec7649999a1))


### Bug Fixes

* address CI issues ([d32fbb1](https://github.com/feasibleone/blong/commit/d32fbb10cc945db43eb492606792f63bfb848ae6))
* address CI issues ([bea0f62](https://github.com/feasibleone/blong/commit/bea0f62aba2dcef95cc4363b02c4ee3e05c620b1))
* docs link ([8bd6ca4](https://github.com/feasibleone/blong/commit/8bd6ca4270c3507363a80561a81d95c1c4d7964e))
* kustomize layout ([1e0eb50](https://github.com/feasibleone/blong/commit/1e0eb506617862db0e5e19f33d18ee0121c6aa42))
* remove resources belonging to the deploy from the base ([6cc8794](https://github.com/feasibleone/blong/commit/6cc8794352570867efef910e766ad014ae7730ba))
* test ACL with cucumber ([3a84be9](https://github.com/feasibleone/blong/commit/3a84be99a1544dd7ae599cdd976191cf21cabba9))

## [1.29.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.28.0...blong-docs-v1.29.0) (2026-10-01)


### Features

* blong-dev cspell ([fba1e26](https://github.com/feasibleone/blong/commit/fba1e26614946baaa922cb670ee13b6ac0977211))
* memory embedding ([a8350b1](https://github.com/feasibleone/blong/commit/a8350b1503be9f0d06a336a1f3245a6d4d923502))
* skills and docs embedding ([01b8acc](https://github.com/feasibleone/blong/commit/01b8acc1c0e209e168af38b319eb4ff2581cbc4d))
* storybook backend ([8a1adaa](https://github.com/feasibleone/blong/commit/8a1adaa047f7ef4ee28c70e271327cd1e6f76157))


### Bug Fixes

* error handling ([fc1af53](https://github.com/feasibleone/blong/commit/fc1af536ae814a88a661341936bd9f9c519b38d1))

## [1.28.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.27.0...blong-docs-v1.28.0) (2026-09-29)


### Features

* improve storybook scaffold ([cc66ab4](https://github.com/feasibleone/blong/commit/cc66ab480eb9af2def562873cac12d06591c0de4))


### Bug Fixes

* failed tests ([108caf5](https://github.com/feasibleone/blong/commit/108caf5f3e92151f8b929115e0a8f6b2acdd3d23))
* gaps ([19beb7d](https://github.com/feasibleone/blong/commit/19beb7d191e853c8182409256c97af7a1e413d57))
* markdown issue ([01ba93c](https://github.com/feasibleone/blong/commit/01ba93cf67c388ff7c4cec4a554fd4e07cf680e0))

## [1.27.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.26.0...blong-docs-v1.27.0) (2026-09-26)


### Features

* progress points in test reports ([fb73036](https://github.com/feasibleone/blong/commit/fb730360877eb371ab3d1603ae7bf35976c170dc))

## [1.26.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.25.0...blong-docs-v1.26.0) (2026-09-24)


### Features

* add from property to leg ([4925e76](https://github.com/feasibleone/blong/commit/4925e76a7d69000e83804cd9a5fa1ea58ab26d81))
* docs screenshots and diagrams ([65e37d9](https://github.com/feasibleone/blong/commit/65e37d93ef3e71d65b340541e14b50a25f14e3c8))
* sequence diagram progress points ([dc5b153](https://github.com/feasibleone/blong/commit/dc5b15327f31698a26a75ec73bdf9a0956a43dd9))


### Bug Fixes

* playwright race condition ([c4fb0a8](https://github.com/feasibleone/blong/commit/c4fb0a8519592e15e8fd5931560c7d65803c7c76))

## [1.25.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.24.0...blong-docs-v1.25.0) (2026-09-21)


### Features

* semantic log integration ([b1c0d4a](https://github.com/feasibleone/blong/commit/b1c0d4ab32fb54cda54d20deeaf9162b7c4a3db4))


### Bug Fixes

* CI test failures ([f1f4783](https://github.com/feasibleone/blong/commit/f1f4783828b0904f8addecec42c87dd7d406286f))
* decouple sequence diagrams from services ([9bc672a](https://github.com/feasibleone/blong/commit/9bc672a184ed07582452ede3a556aaf3ed0726d9))

## [1.24.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.23.0...blong-docs-v1.24.0) (2026-09-16)


### Features

* ACL ([0278431](https://github.com/feasibleone/blong/commit/027843153849ece048be0e61de51594f917a6277))

## [1.23.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.22.0...blong-docs-v1.23.0) (2026-09-15)


### Features

* **blong-dev:** keep frictions, todos and decisions as verified memory files ([4ca7a3b](https://github.com/feasibleone/blong/commit/4ca7a3be1f8919e0dc121974d3d5ad713883c456))
* semantic-log sequence diagrams ([1f78354](https://github.com/feasibleone/blong/commit/1f78354d79cf9235e9dab401d49f476b995b7c3c))


### Bug Fixes

* diagrams ([34d98de](https://github.com/feasibleone/blong/commit/34d98def1b8fba01fd343a963ec473f97b67a343))

## [1.22.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.21.0...blong-docs-v1.22.0) (2026-09-14)


### Features

* semantic-log ([77d1705](https://github.com/feasibleone/blong/commit/77d1705667269b161521b93a19f7ff1bad764dde))

## [1.21.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.20.2...blong-docs-v1.21.0) (2026-09-12)


### Features

* blong-kukum scaffolding as api ([abb1e0b](https://github.com/feasibleone/blong/commit/abb1e0b4836f25e4a04b035cbc3f2b4bbab94a9b))

## [1.20.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.20.1...blong-docs-v1.20.2) (2026-09-10)


### Bug Fixes

* split core to folders ([3900de8](https://github.com/feasibleone/blong/commit/3900de88defe8a3e9c492c5cf9388ac4ee81d781))

## [1.20.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.20.0...blong-docs-v1.20.1) (2026-09-09)


### Bug Fixes

* CI reporting ([4530692](https://github.com/feasibleone/blong/commit/4530692aa1d306a45d5f1485caec41520bec0f57))
* CI reporting ([24d8de5](https://github.com/feasibleone/blong/commit/24d8de50a5b260a60357ceecefc1c9f360bfb540))

## [1.20.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.19.0...blong-docs-v1.20.0) (2026-08-21)


### Features

* access sessions and audit ([694349f](https://github.com/feasibleone/blong/commit/694349f7e70973b984a30f696d2b6e892b55ec02))

## [1.19.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.18.0...blong-docs-v1.19.0) (2026-08-19)


### Features

* blong-access UI ([999de20](https://github.com/feasibleone/blong/commit/999de20b5f8e36979787bed71695de45a4006f5f))

## [1.18.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.17.0...blong-docs-v1.18.0) (2026-08-19)


### Features

* redis adapter and blong-gateway ([c28a68f](https://github.com/feasibleone/blong/commit/c28a68f5f9cfc2398771cca05c4366efc147eb6e))
* resolve some AI agent frictions and improve the framework features ([23b6986](https://github.com/feasibleone/blong/commit/23b69863b458e97f1dad249fcdeec5e182a69b74))
* self registration ([20f3791](https://github.com/feasibleone/blong/commit/20f3791c453d0f6f4cbf28c2e3af1fbb959a8d0d))


### Bug Fixes

* docs ([2364799](https://github.com/feasibleone/blong/commit/23647992a115a85dd656ee4eb7b6eaeb89c3b721))
* remove unused functions ([3de9db3](https://github.com/feasibleone/blong/commit/3de9db31032d269cbda9b1e57bc06eec5a3a2061))

## [1.17.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.16.0...blong-docs-v1.17.0) (2026-07-23)


### Features

* static routes ([b544ca3](https://github.com/feasibleone/blong/commit/b544ca3b4c3ed858457c93f21b8523147c30bf59))

## [1.16.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.15.2...blong-docs-v1.16.0) (2026-07-14)


### Features

* blong-mock, blong-server ([756caca](https://github.com/feasibleone/blong/commit/756cacab712db6792bf1b93830fc1d833b396f8d))
* implement subjectObjectSchema ([8ca3282](https://github.com/feasibleone/blong/commit/8ca32829277b9816eb5e43ce708d2f1d0cc3ef28))
* manifest concept ([ed3c038](https://github.com/feasibleone/blong/commit/ed3c038352644d2d8f828b3cb69cbea718e7084b))
* object schema ([688d5d2](https://github.com/feasibleone/blong/commit/688d5d2a4a895c8feba7b898da03c46b3a3f3292))
* playwright ([03071c2](https://github.com/feasibleone/blong/commit/03071c21758443a7ebecb6f1c79e7f25f3a8e1c0))
* playwright coverage ([616cf61](https://github.com/feasibleone/blong/commit/616cf61f8616dc7fa6fac8f75fcd5a8577e70448))
* schema sync ([ae63684](https://github.com/feasibleone/blong/commit/ae63684ea85d2b0f7adc8e8a380e51e0564d54c4))


### Bug Fixes

* Playwright, Storybook and realm DRY ([4302512](https://github.com/feasibleone/blong/commit/43025123e613ef43e0ac5b83ab00fbc0cabfccf2))
* Playwright, Storybook and realm DRY ([7bbfad8](https://github.com/feasibleone/blong/commit/7bbfad8160da0ead5600ad56b543e935bfd01954))

## [1.15.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.15.1...blong-docs-v1.15.2) (2026-05-25)


### Bug Fixes

* improve testing ([2b1d862](https://github.com/feasibleone/blong/commit/2b1d862fda71ed7910bc99f4bbbe11ef17be098c))

## [1.15.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.15.0...blong-docs-v1.15.1) (2026-05-19)


### Bug Fixes

* lint ([8cde9a7](https://github.com/feasibleone/blong/commit/8cde9a7b9d54d4556bf33b4f8f61d5c5597ca108))
* linting ([27102ca](https://github.com/feasibleone/blong/commit/27102ca91ddf21124439452486a086aa68fc8886))

## [1.15.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.14.0...blong-docs-v1.15.0) (2026-05-15)


### Features

* snapshot testing ([ffae636](https://github.com/feasibleone/blong/commit/ffae6360d9f6a04b42e733fc6be291e1cd707bfa))

## [1.14.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.13.0...blong-docs-v1.14.0) (2026-05-14)


### Features

* expected errors ([57ab05e](https://github.com/feasibleone/blong/commit/57ab05ed66b86405561f519e395e30f43b4fffa2))

## [1.13.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.12.0...blong-docs-v1.13.0) (2026-05-14)


### Features

* intents ([5b238b0](https://github.com/feasibleone/blong/commit/5b238b064be7e20a051e963f23762012ce96bcb9))


### Bug Fixes

* pivot table functionality ([a4736ff](https://github.com/feasibleone/blong/commit/a4736ff0e4ad87faf0c2ce211d5a9c78c3464bc7))

## [1.12.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.11.0...blong-docs-v1.12.0) (2026-05-12)


### Features

* implement rationale misalignment TODO items (Items 4-14) ([#145](https://github.com/feasibleone/blong/issues/145)) ([a7b3b44](https://github.com/feasibleone/blong/commit/a7b3b44c4389a8f6313819e42ff8053fb90e1904))

## [1.11.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.10.0...blong-docs-v1.11.0) (2026-04-26)


### Features

* implement wiring pipeline simplifications ([0a3dc01](https://github.com/feasibleone/blong/commit/0a3dc01e97c158d30491e8b76bef7d6bb4987529))
* model init ([7e18e00](https://github.com/feasibleone/blong/commit/7e18e002e3d9d9d2e996762d3ce7dd70d6a7d0be))

## [1.10.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.9.0...blong-docs-v1.10.0) (2026-04-10)


### Features

* blong-ui ([9ca1281](https://github.com/feasibleone/blong/commit/9ca1281c0178c69dfc722bc4a5978f649bc1fa0d))
* toolbar and multi-language ([4aea0d8](https://github.com/feasibleone/blong/commit/4aea0d873fc66fb2149746186e192ec00c6dd0e8))

## [1.9.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.8.0...blong-docs-v1.9.0) (2026-04-01)

### Features

* implement ConfigRuntime for hot configuration reload ([#115](https://github.com/feasibleone/blong/issues/115)) ([61bab7c](https://github.com/feasibleone/blong/commit/61bab7ce8587bf83d72fe80138aaef68943f21c4))
* unified test and handlers ([#117](https://github.com/feasibleone/blong/issues/117)) ([bf0ed96](https://github.com/feasibleone/blong/commit/bf0ed96c5df3d949fa225dd8a30fc25698a7855a))

## [1.8.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.7.0...blong-docs-v1.8.0) (2026-03-29)

### Features

* implement blong-cucumber package ([ee0e89b](https://github.com/feasibleone/blong/commit/ee0e89b7025885c6f0db3b1100f9e527a6db7ed6))

## [1.7.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.6.0...blong-docs-v1.7.0) (2026-03-29)

### Features

* implement blong-browser metadata-driven browser UI framework ([#103](https://github.com/feasibleone/blong/issues/103)) ([b793e3a](https://github.com/feasibleone/blong/commit/b793e3ab7404c00608b6663db634bf9d9c4c3753))

## [1.6.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.5.0...blong-docs-v1.6.0) (2026-03-26)

### Features

* add skills for test entry points and integration testing with Kubernetes backends ([59987b3](https://github.com/feasibleone/blong/commit/59987b33d6c0aa4b42260b52b123fddba1ad76bd))

## [1.5.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.4.0...blong-docs-v1.5.0) (2026-03-10)

### Features

* support activation-based config in handler folder config.ts ([#64](https://github.com/feasibleone/blong/issues/64)) ([78e13ba](https://github.com/feasibleone/blong/commit/78e13baa0c85b05c8f31c8efa374f035e0009704))

## [1.4.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.3.1...blong-docs-v1.4.0) (2026-03-06)

### Features

* blong-eip – EIP pattern handlers, server-side mock testing, docs & skills ([#57](https://github.com/feasibleone/blong/issues/57)) ([9914ddc](https://github.com/feasibleone/blong/commit/9914ddc76e6e8b38660ee5e722bc03cf56cf2d06))

## [1.3.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.3.0...blong-docs-v1.3.1) (2026-02-14)

### Bug Fixes

* build ([5a39d2f](https://github.com/feasibleone/blong/commit/5a39d2f26f27c7fc0b1af90ecfdf2d93e28866db))
* various errors in blong-log ([dec9b34](https://github.com/feasibleone/blong/commit/dec9b341f7b700213405eb862e26bafd665e3dd1))

## [1.3.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.2.0...blong-docs-v1.3.0) (2026-02-08)

### Features

* implement Proxy-based error system with simplified syntax and comprehensive tests ([3ac942a](https://github.com/feasibleone/blong/commit/3ac942a2782c94bd2c338fa185e07858a4c52669))

## [1.2.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.1.0...blong-docs-v1.2.0) (2026-02-03)

### Features

* implement blong-chain parallel testing framework ([589bd58](https://github.com/feasibleone/blong/commit/589bd587be36d9afea3e7eea35dea63c30255ee6))

## [1.1.0](https://github.com/feasibleone/blong/compare/blong-docs-v1.0.4...blong-docs-v1.1.0) (2026-01-27)

### Features

* implement rest-fs extension ([29589ff](https://github.com/feasibleone/blong/commit/29589ff7d57cb078b36c9df36ce27f513b9a8b3a))

### Bug Fixes

* update Docusaurus config URL and base path; add CNAME file ([651a89d](https://github.com/feasibleone/blong/commit/651a89db352ad9d9d45d418e630ac2cc9d8fd279))

## [1.0.4](https://github.com/feasibleone/blong/compare/blong-docs-v1.0.3...blong-docs-v1.0.4) (2026-01-25)

### Bug Fixes

* update tagline in Docusaurus config and add README files for login and test modules ([0dd37a4](https://github.com/feasibleone/blong/commit/0dd37a48a34d622e16544917a3f6ca89acbae43f))

## [1.0.3](https://github.com/feasibleone/blong/compare/blong-docs-v1.0.2...blong-docs-v1.0.3) (2026-01-25)

### Bug Fixes

* update keywords in package.json files for consistency ([3a391a7](https://github.com/feasibleone/blong/commit/3a391a740e4e9d33a0f0c23aa9be9d8f59013bf8))

## [1.0.2](https://github.com/feasibleone/blong/compare/blong-docs-v1.0.1...blong-docs-v1.0.2) (2026-01-25)

### Bug Fixes

* update repository URLs in package.json files for consistency ([a1856ea](https://github.com/feasibleone/blong/commit/a1856ea8d9ef44495a8776e72b18b81a7e692e7f))

## [1.0.1](https://github.com/feasibleone/blong/compare/blong-docs-v1.0.0...blong-docs-v1.0.1) (2026-01-25)

### Bug Fixes

* improve documentation clarity and consistency across multiple files ([585f217](https://github.com/feasibleone/blong/commit/585f217c7d6eaea7ff163841086a90ef738f4ccf))

## 1.0.0 (2026-01-25)

### Bug Fixes

* move onBrokenMarkdownLinks to markdown hooks in Docusaurus config ([ad54077](https://github.com/feasibleone/blong/commit/ad5407726b642a8cb93a12e9ee0831cc98d6c867))
* prepare for publishing ([6c4e8b1](https://github.com/feasibleone/blong/commit/6c4e8b1da59f5c79ddda19708276d746af6a64ca))
