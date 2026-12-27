# Changelog

## [1.42.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.41.0...blong-dev-v1.42.0) (2026-12-27)


### Features

* upgrade Rush to 5.183.0 and pnpm to 12.31.0 [#643](https://github.com/feasibleone/blong/issues/643) ([#644](https://github.com/feasibleone/blong/issues/644)) ([4838d58](https://github.com/feasibleone/blong/commit/4838d587d592009ecd34095192c196f33090315f))

## [1.41.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.40.0...blong-dev-v1.41.0) (2026-12-27)


### Features

* question-driven plan workflow, ticket activation, channel state titles and failure diagnostics ([0abd0e1](https://github.com/feasibleone/blong/commit/0abd0e156d0814080095e50c8411adafcad77a27))

## [1.40.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.39.0...blong-dev-v1.40.0) (2026-12-26)


### Features

* upgrade blong-gogo major dependencies with a no-regression verification gate ([#615](https://github.com/feasibleone/blong/issues/615)) ([56e8329](https://github.com/feasibleone/blong/commit/56e8329b37fee53fddeeb79a1a07407808af66c1))

## [1.39.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.38.0...blong-dev-v1.39.0) (2026-12-25)


### Features

* real types in gateway validations and generated handler schemas ([a408481](https://github.com/feasibleone/blong/commit/a4084811441076a380c542ed5b4199da8c2054b6))

## [1.38.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.37.0...blong-dev-v1.38.0) (2026-12-24)


### Features

* **blong-dev:** planning from memory — rationale entries and Hindsight groups ([a44f466](https://github.com/feasibleone/blong/commit/a44f466db1274b81eac6c050b379a20bc2e6c69a))

## [1.37.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.36.2...blong-dev-v1.37.0) (2026-12-23)


### Features

* isolated BYOK plan lifecycle e2e with real copilot runtime ([440d9c7](https://github.com/feasibleone/blong/commit/440d9c7757273b16aba6a15625b5d0408f1f1d2b))
* upgrade blong-gogo minor and patch dependencies ([#574](https://github.com/feasibleone/blong/issues/574)) ([51abbd6](https://github.com/feasibleone/blong/commit/51abbd61479ba80af11d1cdb6c4305ad93b3a21f))

## [1.36.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.36.1...blong-dev-v1.36.2) (2026-12-22)


### Bug Fixes

* operator policy ([17cb3ce](https://github.com/feasibleone/blong/commit/17cb3ceab07c2dfc001f641f54092dfe2c13f200))

## [1.36.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.36.0...blong-dev-v1.36.1) (2026-12-21)


### Bug Fixes

* CI failure ([dbcd4a4](https://github.com/feasibleone/blong/commit/dbcd4a49d10059a3e5c64a6e56f0e607dda8b319))
* CodeQL alerts ([f1d0774](https://github.com/feasibleone/blong/commit/f1d0774c75e0cdb38de52e2c54c55093132def24))
* config validation ([2a3ecb6](https://github.com/feasibleone/blong/commit/2a3ecb6d3a7312671e41d1353ecb1a743cee3286))

## [1.36.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.35.0...blong-dev-v1.36.0) (2026-12-20)


### Features

* **artifact:** exclude dev paths and browser-only deps from deploy trees ([e87dc0d](https://github.com/feasibleone/blong/commit/e87dc0d2398249e02e8134a71017c4a143ecec92))
* narrow the framework boundary and artifact surface ([eb8c429](https://github.com/feasibleone/blong/commit/eb8c4292ac59970d9d47a5cee7db28d8f8de4894))


### Bug Fixes

* CI failure ([7a66e5b](https://github.com/feasibleone/blong/commit/7a66e5bf631cbea1553409da2b19daba05aa479f))

## [1.35.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.34.0...blong-dev-v1.35.0) (2026-12-20)


### Features

* **audit:** prefixed audit columns, migration user and qb.audit helper ([0d8f4b9](https://github.com/feasibleone/blong/commit/0d8f4b95f00f167a37c19ad28128635196acb4c5))

## [1.34.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.33.0...blong-dev-v1.34.0) (2026-12-19)


### Features

* add ci e2e diagnosis for Kustomize E2E runs ([8a7227f](https://github.com/feasibleone/blong/commit/8a7227ffe7176ef40f2ab15017ef4be6eec89243))


### Bug Fixes

* address code scanning alerts ([3df00de](https://github.com/feasibleone/blong/commit/3df00de050f85a61a61451a75a0228ed44c984cb))

## [1.33.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.32.0...blong-dev-v1.33.0) (2026-12-17)


### Features

* **blong-dev:** conflict-free memory files ([47d53bd](https://github.com/feasibleone/blong/commit/47d53bd0f136cdd19bd5cb9958ad939ff020fdbb))

## [1.32.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.31.0...blong-dev-v1.32.0) (2026-12-17)


### Features

* **ci:** reuse release artifacts and scan images before release ([2ae6ffb](https://github.com/feasibleone/blong/commit/2ae6ffb91d4b7af0959c286f2e7bfc494658608c))


### Bug Fixes

* **ci:** run full Build on release-please PRs unless previous build verified ([5a3d8a6](https://github.com/feasibleone/blong/commit/5a3d8a6b942c59fd085389105e5188584c2177fc))

## [1.31.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.30.1...blong-dev-v1.31.0) (2026-12-16)


### Features

* agent session export ([5755eb1](https://github.com/feasibleone/blong/commit/5755eb172bbcd6f81bd61edbe4fe66d46087fc4c))

## [1.30.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.30.0...blong-dev-v1.30.1) (2026-12-15)


### Bug Fixes

* ticket workflow ([e942eef](https://github.com/feasibleone/blong/commit/e942eefd7994988de919c6a11ced47d2d8cdf9df))

## [1.30.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.6...blong-dev-v1.30.0) (2026-12-14)


### Features

* allocate memory ids through core.counter.next ([#510](https://github.com/feasibleone/blong/issues/510)) ([#517](https://github.com/feasibleone/blong/issues/517)) ([9c021f2](https://github.com/feasibleone/blong/commit/9c021f27300908dd9d9c7a8cc2293df6ff81edf1))

## [1.29.6](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.5...blong-dev-v1.29.6) (2026-12-13)


### Bug Fixes

* Slack channel handling ([81d9043](https://github.com/feasibleone/blong/commit/81d9043124af18f3fa87939c167494841271ba9f))

## [1.29.5](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.4...blong-dev-v1.29.5) (2026-12-13)


### Bug Fixes

* improve ticket and session handling ([9c1e301](https://github.com/feasibleone/blong/commit/9c1e301fa5fbacbc6789f70d95c34b1851117d25))

## [1.29.4](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.3...blong-dev-v1.29.4) (2026-12-13)


### Bug Fixes

* improve planning ([86cea74](https://github.com/feasibleone/blong/commit/86cea74a0240ae6fcf157d1aadfa3a4388b893ad))

## [1.29.3](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.2...blong-dev-v1.29.3) (2026-12-12)


### Bug Fixes

* improve planning ([55e9d86](https://github.com/feasibleone/blong/commit/55e9d86faca80b3a846d3ac2660a72e3362ced8d))

## [1.29.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.1...blong-dev-v1.29.2) (2026-12-12)


### Bug Fixes

* improve planning ([27e07bb](https://github.com/feasibleone/blong/commit/27e07bb94f19050b07d3cde6fb285ea29e011008))

## [1.29.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.29.0...blong-dev-v1.29.1) (2026-12-11)


### Bug Fixes

* improve planning ([b84fd2c](https://github.com/feasibleone/blong/commit/b84fd2c54682d4d35dd308e8901901c8fda6c2ec))

## [1.29.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.28.1...blong-dev-v1.29.0) (2026-12-11)


### Features

* improve planning ([76b30e0](https://github.com/feasibleone/blong/commit/76b30e068072e8815242c332fe44b33412f14a07))


### Bug Fixes

* mysql public key retrieval ([d3a3ac6](https://github.com/feasibleone/blong/commit/d3a3ac6fd7a9ba3f2aa05d002e528c0b2986d866))

## [1.28.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.28.0...blong-dev-v1.28.1) (2026-12-09)


### Bug Fixes

* update dependencies ([19148f4](https://github.com/feasibleone/blong/commit/19148f47a53a73bbfd3b8099e4499998196e5ab3))
* update dependencies ([b02a832](https://github.com/feasibleone/blong/commit/b02a832beb3d399618a6b961886d2506a858f641))

## [1.28.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.27.0...blong-dev-v1.28.0) (2026-12-08)


### Features

* improve agent session handling ([7fd991c](https://github.com/feasibleone/blong/commit/7fd991cdbeefe8083c1e431b4cc938b45c932254))

## [1.27.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.26.0...blong-dev-v1.27.0) (2026-12-08)


### Features

* repair the semantic index per entry, not per file ([2c523fd](https://github.com/feasibleone/blong/commit/2c523fd3e2babd8fc64db46f02e0bf0190902769))

## [1.26.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.25.2...blong-dev-v1.26.0) (2026-12-06)


### Features

* work on ticket flow ([74239e1](https://github.com/feasibleone/blong/commit/74239e19dffc41763f87e7fbc65c4c9ca24869f8))


### Bug Fixes

* ticketNextClaim ([8ab0d04](https://github.com/feasibleone/blong/commit/8ab0d04742b9521f2706d26d37c819fee80045b8))

## [1.25.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.25.1...blong-dev-v1.25.2) (2026-12-04)


### Bug Fixes

* improve ticket mirroring, improve handlers ([48c134b](https://github.com/feasibleone/blong/commit/48c134bc3d4d2deff92fce55985e1e34258e2b66))

## [1.25.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.25.0...blong-dev-v1.25.1) (2026-12-04)


### Bug Fixes

* authenticated envelope ([2a12bb9](https://github.com/feasibleone/blong/commit/2a12bb9b8d23d08cbc90896f65a45ab4ce8a595a))

## [1.25.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.24.2...blong-dev-v1.25.0) (2026-12-04)


### Features

* blong-ticket ([d6e94b7](https://github.com/feasibleone/blong/commit/d6e94b77909d61b1c501a05539ee366e851dfa00))


### Bug Fixes

* blong-ticket ([0168f00](https://github.com/feasibleone/blong/commit/0168f00169d3c0f6f10df1275dc5d2e254b0bef6))

## [1.24.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.24.1...blong-dev-v1.24.2) (2026-12-03)


### Bug Fixes

* replace ut-function.interpolate with blong-template ([#335](https://github.com/feasibleone/blong/issues/335)) ([d2d477d](https://github.com/feasibleone/blong/commit/d2d477d3630f8de8271d1d82257aff43574f60f2))

## [1.24.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.24.0...blong-dev-v1.24.1) (2026-11-28)


### Bug Fixes

* ci failures ([bc8d2e9](https://github.com/feasibleone/blong/commit/bc8d2e94da39fc9bca9b323510cf6fd13a3cf29e))
* ci failures ([2ccf586](https://github.com/feasibleone/blong/commit/2ccf586419eeca248208abf37071275039e1c65d))
* E2E/timeout failures in CI ([2b447bc](https://github.com/feasibleone/blong/commit/2b447bc7b2b76723e2f0e95cfe2bfaf3ce452236))
* memory and lukaot reference handling ([b1a2ae3](https://github.com/feasibleone/blong/commit/b1a2ae3801f3437374071f206659d53ebd407cd6))

## [1.24.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.23.0...blong-dev-v1.24.0) (2026-11-25)


### Features

* agent session UI ([ee74722](https://github.com/feasibleone/blong/commit/ee747220fb431bef36ac091ded8f01d112eb4f34))
* deploy blong-agent ([098f08a](https://github.com/feasibleone/blong/commit/098f08ad542badbebb644c191cdc74762f0ddacc))


### Bug Fixes

* agent session follow-ups ([869d4c4](https://github.com/feasibleone/blong/commit/869d4c46269dc87d72d2acb0ee521eb043fa517e))

## [1.23.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.22.0...blong-dev-v1.23.0) (2026-11-23)


### Features

* Copilot agent ([9df1ecc](https://github.com/feasibleone/blong/commit/9df1eccaa7e430d42fcc8cea3d008b1a65393c87))

## [1.22.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.21.1...blong-dev-v1.22.0) (2026-11-23)


### Features

* improve planning and GitHub sync ([0baa800](https://github.com/feasibleone/blong/commit/0baa8000acdca6f102d88471822e855acf6676fc))

## [1.21.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.21.0...blong-dev-v1.21.1) (2026-11-22)


### Bug Fixes

* CI failure ([5974513](https://github.com/feasibleone/blong/commit/59745136a258c0fad238c75001e23313b1cd1cbf))

## [1.21.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.20.0...blong-dev-v1.21.0) (2026-11-21)


### Features

* blong-viewer realm ([320d648](https://github.com/feasibleone/blong/commit/320d64869a309fa43dba926823eea260244ce7ac))

## [1.20.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.19.3...blong-dev-v1.20.0) (2026-11-20)


### Features

* lukaot ([b845604](https://github.com/feasibleone/blong/commit/b8456044641c38ec9fe070f6be72bcc1a82140e8))

## [1.19.3](https://github.com/feasibleone/blong/compare/blong-dev-v1.19.2...blong-dev-v1.19.3) (2026-11-16)


### Bug Fixes

* profile person creation ([fba6647](https://github.com/feasibleone/blong/commit/fba66472fa828e6539fd3adc0de8d52a9f06ddbc))

## [1.19.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.19.1...blong-dev-v1.19.2) (2026-11-15)


### Bug Fixes

* remove incorrect runtime dependency ([3309992](https://github.com/feasibleone/blong/commit/33099921982a1ad194572a73b9354fc3658f78f6))

## [1.19.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.19.0...blong-dev-v1.19.1) (2026-11-15)


### Bug Fixes

* CI failures ([78b998a](https://github.com/feasibleone/blong/commit/78b998ad7e76f3a991d7fb90a48cc8e1c5b0a086))
* CI handling ([9b3480c](https://github.com/feasibleone/blong/commit/9b3480cfbcd13b26ece3b69629ea4a06e703503b))
* improve planning and linting ([f8536e1](https://github.com/feasibleone/blong/commit/f8536e13376cceb32ed43cdeee497e6884566688))

## [1.19.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.18.0...blong-dev-v1.19.0) (2026-11-12)


### Features

* blong-dev progressive exposure ([c30e935](https://github.com/feasibleone/blong/commit/c30e935f5e325608f67be15510a69097aa6aacff))
* faq ([ccb5cae](https://github.com/feasibleone/blong/commit/ccb5caea605cdbb6bbfb3100c3d4c1e8add2b499))


### Bug Fixes

* remove help from git ignore ([904eb91](https://github.com/feasibleone/blong/commit/904eb915b635700b2d2eca1332bb262f416a7717))

## [1.18.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.17.0...blong-dev-v1.18.0) (2026-11-12)


### Features

* blong dev planning and execution with chat ([bad15ca](https://github.com/feasibleone/blong/commit/bad15ca0b42d6bbd6b1e81e6d29e525bd2665ffe))
* chat accounts schema, UI and cli ([6fb7174](https://github.com/feasibleone/blong/commit/6fb7174e56edca19bed8162a31aeba8c99607298))

## [1.17.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.16.2...blong-dev-v1.17.0) (2026-11-06)


### Features

* feedback speech ([3bb4792](https://github.com/feasibleone/blong/commit/3bb4792611012bba1d7f97b9be6a765c6dfc0657))
* improve menu handling ([a12eb93](https://github.com/feasibleone/blong/commit/a12eb93a0c0b3fc2f37167a0c4ceaebb21faa54f))

## [1.16.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.16.1...blong-dev-v1.16.2) (2026-11-03)


### Bug Fixes

* browser optimizations ([fe90754](https://github.com/feasibleone/blong/commit/fe907546914e84915b08481ca6a198d4a5a7cc6a))

## [1.16.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.16.0...blong-dev-v1.16.1) (2026-11-03)


### Bug Fixes

* automated testing issues ([7b02ab9](https://github.com/feasibleone/blong/commit/7b02ab9dac4d1f4116fbf3248e86566f3d425803))

## [1.16.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.15.0...blong-dev-v1.16.0) (2026-11-01)


### Features

* blong-agent ([ae5f0fb](https://github.com/feasibleone/blong/commit/ae5f0fb3992e42e74888ca5ac26afe79a9becaf0))

## [1.15.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.14.0...blong-dev-v1.15.0) (2026-10-31)


### Features

* blong-chat ([045ad99](https://github.com/feasibleone/blong/commit/045ad99ac536a47252629c7739cafdbcf9df6c3d))

## [1.14.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.13.1...blong-dev-v1.14.0) (2026-10-30)


### Features

* blong-feedback ([8ce4585](https://github.com/feasibleone/blong/commit/8ce4585dbff462b6b4191d231b2510e30f3962af))


### Bug Fixes

* expected errors: ([57b182e](https://github.com/feasibleone/blong/commit/57b182ecec11aec2c5d08412bb39cf1aa0352ef7))

## [1.13.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.13.0...blong-dev-v1.13.1) (2026-10-28)


### Bug Fixes

* improve the continuous deployment ([ad5784a](https://github.com/feasibleone/blong/commit/ad5784a136bd11fb31867db929d114d674907f1b))

## [1.13.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.12.0...blong-dev-v1.13.0) (2026-10-25)


### Features

* improve UI ([ca46bec](https://github.com/feasibleone/blong/commit/ca46bec86fc9f8380fd7f77a5fbab7a0894639f7))


### Bug Fixes

* CI failures ([1aa856b](https://github.com/feasibleone/blong/commit/1aa856b7f3dc9082168b41162e760963638c982b))

## [1.12.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.11.0...blong-dev-v1.12.0) (2026-10-17)


### Features

* blong-dev ci ([9b267e3](https://github.com/feasibleone/blong/commit/9b267e32f480c9b9ea0d3cf5f6c7f2fa59ac2d41))


### Bug Fixes

* analytics ([7c0a2a5](https://github.com/feasibleone/blong/commit/7c0a2a56f9f1cfc01b33ef932d76c818afe803bd))
* ci failures ([5c112d4](https://github.com/feasibleone/blong/commit/5c112d4defe9e996661d37d7489b960a2919117e))
* CI failures ([99950aa](https://github.com/feasibleone/blong/commit/99950aaf074ba747a17ae6797bf68505a36c680a))
* ci reporting ([26f7b98](https://github.com/feasibleone/blong/commit/26f7b988dc206a485e935630eb1adc2075bb133b))
* CI shared assets ([49404b7](https://github.com/feasibleone/blong/commit/49404b70b0c522992e5a7741db52d2da3944ea9f))
* config validation and hot reload ([c6c0761](https://github.com/feasibleone/blong/commit/c6c0761145ba935072cd727547c13afddfdf7362))
* injected library functions in kukum ([cb63c44](https://github.com/feasibleone/blong/commit/cb63c44b324a81629e20f3a7b730146d44a5259c))
* render signal in failure messages for killed processes ([659fb5e](https://github.com/feasibleone/blong/commit/659fb5e6cc1f1907a50e12b00e8e44e11abad486))
* update graceful shutdown test to handle port conflicts and improve error reporting ([9abdd6d](https://github.com/feasibleone/blong/commit/9abdd6dd601c22d8df9057f6d5df65194bc60579))

## [1.11.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.10.0...blong-dev-v1.11.0) (2026-10-13)


### Features

* prose cross reference ([edd89f3](https://github.com/feasibleone/blong/commit/edd89f3ce53864e03a8a4aaa723882bef6d4df3e))

## [1.10.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.9.0...blong-dev-v1.10.0) (2026-10-13)


### Features

* blong-kustomize improvements ([0a07e50](https://github.com/feasibleone/blong/commit/0a07e50275208a3fd8a23476e0abe9334ec3822d))

## [1.9.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.8.0...blong-dev-v1.9.0) (2026-10-11)


### Features

* blong-kustomize ([0ad6915](https://github.com/feasibleone/blong/commit/0ad6915af0d3c300a8741a509232aec7649999a1))


### Bug Fixes

* address CI issues ([d32fbb1](https://github.com/feasibleone/blong/commit/d32fbb10cc945db43eb492606792f63bfb848ae6))
* address CI issues ([bea0f62](https://github.com/feasibleone/blong/commit/bea0f62aba2dcef95cc4363b02c4ee3e05c620b1))
* address CI issues, improve snapshots ([a86310a](https://github.com/feasibleone/blong/commit/a86310a8317e28e610a33072a483afc83b4b5bd2))
* address latency issue ([7504310](https://github.com/feasibleone/blong/commit/750431029b7345100e4124675f36404b6e1693fa))
* summary ([af7bbca](https://github.com/feasibleone/blong/commit/af7bbcab5327f1a6f6357abff884a64e1bc65cd4))
* test ACL with cucumber ([3a84be9](https://github.com/feasibleone/blong/commit/3a84be99a1544dd7ae599cdd976191cf21cabba9))

## [1.8.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.7.1...blong-dev-v1.8.0) (2026-10-01)


### Features

* blong-dev cspell ([fba1e26](https://github.com/feasibleone/blong/commit/fba1e26614946baaa922cb670ee13b6ac0977211))
* memory embedding ([a8350b1](https://github.com/feasibleone/blong/commit/a8350b1503be9f0d06a336a1f3245a6d4d923502))
* skills and docs embedding ([01b8acc](https://github.com/feasibleone/blong/commit/01b8acc1c0e209e168af38b319eb4ff2581cbc4d))
* storybook backend ([8a1adaa](https://github.com/feasibleone/blong/commit/8a1adaa047f7ef4ee28c70e271327cd1e6f76157))


### Bug Fixes

* error handling ([fc1af53](https://github.com/feasibleone/blong/commit/fc1af536ae814a88a661341936bd9f9c519b38d1))

## [1.7.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.7.0...blong-dev-v1.7.1) (2026-09-29)


### Bug Fixes

* failed tests ([108caf5](https://github.com/feasibleone/blong/commit/108caf5f3e92151f8b929115e0a8f6b2acdd3d23))
* gaps ([19beb7d](https://github.com/feasibleone/blong/commit/19beb7d191e853c8182409256c97af7a1e413d57))

## [1.7.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.6.0...blong-dev-v1.7.0) (2026-09-26)


### Features

* progress points in test reports ([fb73036](https://github.com/feasibleone/blong/commit/fb730360877eb371ab3d1603ae7bf35976c170dc))


### Bug Fixes

* misc CI failures ([950289d](https://github.com/feasibleone/blong/commit/950289d65e6187d10658dd0fd76361bd4d3d56e8))

## [1.6.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.5.0...blong-dev-v1.6.0) (2026-09-24)


### Features

* docs screenshots and diagrams ([65e37d9](https://github.com/feasibleone/blong/commit/65e37d93ef3e71d65b340541e14b50a25f14e3c8))

## [1.5.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.4.0...blong-dev-v1.5.0) (2026-09-21)


### Features

* semantic log integration ([b1c0d4a](https://github.com/feasibleone/blong/commit/b1c0d4ab32fb54cda54d20deeaf9162b7c4a3db4))


### Bug Fixes

* CI test failures ([f1f4783](https://github.com/feasibleone/blong/commit/f1f4783828b0904f8addecec42c87dd7d406286f))
* decouple sequence diagrams from services ([9bc672a](https://github.com/feasibleone/blong/commit/9bc672a184ed07582452ede3a556aaf3ed0726d9))

## [1.4.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.3.0...blong-dev-v1.4.0) (2026-09-15)


### Features

* **blong-dev:** keep frictions, todos and decisions as verified memory files ([4ca7a3b](https://github.com/feasibleone/blong/commit/4ca7a3be1f8919e0dc121974d3d5ad713883c456))
* improve CI reports ([93276a2](https://github.com/feasibleone/blong/commit/93276a2745d038da49ae1d521259c3d85654d6cc))


### Bug Fixes

* align report and comment ([e780a58](https://github.com/feasibleone/blong/commit/e780a581a7825894a1bc10e2d3c920bb8d183219))
* align report and comment ([bec1de0](https://github.com/feasibleone/blong/commit/bec1de0e72fad81a760dd07c7cf818daaa7e19e2))
* improve CI reports ([5715c44](https://github.com/feasibleone/blong/commit/5715c442cc71facad52a4ade22274768e600c43d))

## [1.3.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.2.2...blong-dev-v1.3.0) (2026-09-12)


### Features

* blong-kukum scaffolding as api ([abb1e0b](https://github.com/feasibleone/blong/commit/abb1e0b4836f25e4a04b035cbc3f2b4bbab94a9b))


### Bug Fixes

* cyclic dependency ([f59764b](https://github.com/feasibleone/blong/commit/f59764b3e54cb0a8a0fd6ea111c8479e65033e2f))

## [1.2.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.2.1...blong-dev-v1.2.2) (2026-09-10)


### Bug Fixes

* split core to folders ([3900de8](https://github.com/feasibleone/blong/commit/3900de88defe8a3e9c492c5cf9388ac4ee81d781))

## [1.2.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.2.0...blong-dev-v1.2.1) (2026-09-09)


### Bug Fixes

* CI reporting ([4530692](https://github.com/feasibleone/blong/commit/4530692aa1d306a45d5f1485caec41520bec0f57))
* CI reporting ([24d8de5](https://github.com/feasibleone/blong/commit/24d8de50a5b260a60357ceecefc1c9f360bfb540))
* dependencies ([d9da54c](https://github.com/feasibleone/blong/commit/d9da54cbc85b3046829175df6823e8a611e4d276))

## [1.2.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.1.1...blong-dev-v1.2.0) (2026-08-19)


### Features

* blong-dev log ([88ea53b](https://github.com/feasibleone/blong/commit/88ea53bbe411803a540c3158d151220a1c9bee26))
* resolve some AI agent frictions ([13ca27f](https://github.com/feasibleone/blong/commit/13ca27f09f0271a25ea7ad45a2ce3f73bf6710e0))
* resolve some AI agent frictions and improve the framework features ([23b6986](https://github.com/feasibleone/blong/commit/23b69863b458e97f1dad249fcdeec5e182a69b74))


### Bug Fixes

* improve tooling ([c484c28](https://github.com/feasibleone/blong/commit/c484c28de5ec3e574297b27e49ea42365ea956c1))

## [1.1.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.1.0...blong-dev-v1.1.1) (2026-07-17)


### Bug Fixes

* ignore Debian vulnerabilities ([0c4e1e8](https://github.com/feasibleone/blong/commit/0c4e1e80b2a90f2652732dfaf9d4e03679548e70))

## [1.1.0](https://github.com/feasibleone/blong/compare/blong-dev-v1.0.2...blong-dev-v1.1.0) (2026-07-14)


### Features

* improve playwright ([c88dca8](https://github.com/feasibleone/blong/commit/c88dca832548a878ce81aab7320395c3c6a81551))
* playwright ([03071c2](https://github.com/feasibleone/blong/commit/03071c21758443a7ebecb6f1c79e7f25f3a8e1c0))
* playwright coverage ([616cf61](https://github.com/feasibleone/blong/commit/616cf61f8616dc7fa6fac8f75fcd5a8577e70448))


### Bug Fixes

* playwright download bug ([e7214d2](https://github.com/feasibleone/blong/commit/e7214d2b3f29aeea566ae6402db6d97762f20164))
* portal loading in the browser ([5c2bc76](https://github.com/feasibleone/blong/commit/5c2bc762dea53d7d2caa0022ea3d7e3f106fdddb))
* update CI logic for Playwright browser installation ([276db2c](https://github.com/feasibleone/blong/commit/276db2c7a862f31655503f7eb33f9407d11ac5ec))
* update Playwright trace option and improve report generation ([cd8eaa4](https://github.com/feasibleone/blong/commit/cd8eaa4b4f64d068fd569673ace497012fbabf52))

## [1.0.2](https://github.com/feasibleone/blong/compare/blong-dev-v1.0.1...blong-dev-v1.0.2) (2026-05-25)


### Bug Fixes

* improve testing ([69f58a7](https://github.com/feasibleone/blong/commit/69f58a7e4115605ee12f7a2e2e5c5bd8b96ca290))
* improve testing ([2b1d862](https://github.com/feasibleone/blong/commit/2b1d862fda71ed7910bc99f4bbbe11ef17be098c))

## [1.0.1](https://github.com/feasibleone/blong/compare/blong-dev-v1.0.0...blong-dev-v1.0.1) (2026-05-22)


### Bug Fixes

* build ([c2bd253](https://github.com/feasibleone/blong/commit/c2bd25316d42e4856b4cc02b910a6c0c33fe6c75))

## 1.0.0 (2026-05-19)


### Features

* blong-dev ([8eb1aa4](https://github.com/feasibleone/blong/commit/8eb1aa4a8acb6a3dcdd52fb51582e0403efa4064))


### Bug Fixes

* build ([5bb8ca9](https://github.com/feasibleone/blong/commit/5bb8ca9886dd802aca221232826a720a67202c62))
* build ([379f6a1](https://github.com/feasibleone/blong/commit/379f6a13666dc778da1924e0d93c5baf5b3b9117))
* lint ([9fa11d1](https://github.com/feasibleone/blong/commit/9fa11d15495a801b63668cb0c8399bae5e9fd6e1))
* lint ([8cde9a7](https://github.com/feasibleone/blong/commit/8cde9a7b9d54d4556bf33b4f8f61d5c5597ca108))
