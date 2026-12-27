# Todo — realm/blong-sport

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-sport`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-386 — Mock get should attach the child arrays the real get builds

> _2026-10-23 · realm/blong-sport · open · sha256:25ed56358417_

A story Open page renders its read-only child lists empty: the real get answers the row plus its
child arrays (participations, campaigns, conferrals, attachments). The mock answers get from the
fixture row alone, so the athlete tabs show an empty table. Either the mock joins the related
fixture keys by foreign key, or the fixture grows a way to declare the sibling arrays; until then
the Playwright tab captures are the proof that the lists fill. Filed while writing the stories.

### T-387 — Split qualification, quota and right of participation

> _2026-10-23 · realm/blong-sport · open · sha256:019ff158842f_

rules.md VII.1 separates the qualification record from the quota and the right of participation; the
POC keeps one table and labels the quota card as TBD. Split it once the owner rules, keeping the
athlete and cycle keys on all three.

### T-388 — Add teams and team quotas when the owner confirms entry

> _2026-10-23 · realm/blong-sport · open · sha256:7ba4d33e728c_

A team entry needs a sport.team entity and a quota that names it; participation.teamName holds the
POC case and quotaRecipientKind already allows team. Deferred with F-580.

### T-389 — Attach edit history once a core realm exposes it

> _2026-10-23 · realm/blong-sport · open · sha256:89c9471fcc13_

The plan defers field-level audit until the capability exists in a core realm; do not build a
realm-local history table. When it lands, attach it to the 23 sport tables rather than writing one.

### T-390 — Store and render document files

> _2026-10-23 · realm/blong-sport · open · sha256:d1489046e4a5_

referenceUrl and checksumValue are stored, not computed, and nothing renders a file. Add an upload
into the generic document table and compute the checksum on write; the attachment table then points
at the stored file.

### T-391 — Compute the Olympic potential indicators with the BOC method

> _2026-10-23 · realm/blong-sport · open · sha256:b87d8fc33e46_

The potential-assessment reading and the professional-contribution indicator are stubs because the
BOC methodology is not published. Implement them as a computed card once the method is available,
reading the qualification and result tables.

### T-392 — Build the electronic dossier page as a report model

> _2026-10-23 · realm/blong-sport · open · sha256:a9cb1bea0277_

The dossier is a report that gathers the athlete, their participations, results, qualifications,
awards and documents onto one printable page. Build it as a model report once the report page has a
print layout.

### T-393 — Decide record-level ACL per sport table

> _2026-10-23 · realm/blong-sport · open · sha256:39ebe7071590_

No sport table declares acl in meta/db/db.ts, so every caller with a capability reads every row.
Decide per table which ones are record-scoped and declare the acl spec; the athlete, document and
medical tables are the candidates.

### T-394 — Split sportManage into per-area capabilities

> _2026-10-23 · realm/blong-sport · open · sha256:fe70adaa388d_

One capability names every sport method, so a role either manages everything or nothing. Split it by
area (people, competition, records, reference) once the owner defines who may do what; the seed and
the browser.toolbar permissions are the two places to change.

### T-395 — Derive personName so no producer can forget it

> _2026-10-23 · realm/blong-sport · open · sha256:7ee3de24e333_

The resource label of a person is personName, and every producer of a person has to supply it: the
regression, the registration flow and two seeds each build it by hand. Move the derivation into a
party handler that runs on add and edit so a caller that sends only the name parts still gets a
label.

### T-396 — Move the document and attachment tables into blong-document

> _2026-10-23 · realm/blong-sport · open · sha256:e74eba22e4cd_

sport.document and sport.attachment are deliberately generic so a document realm can take them over.
When blong-document exists, move the tables and the two models there and keep sport reading through
the shared realm.

### T-397 — Turn the rules.md acceptance criteria into automated tests

> _2026-10-23 · realm/blong-sport · open · sha256:54bcb02cc3b3_

rules.md states 211 acceptance rules and none of them is executed. Take the sections that map to a
handler invariant and write them as server-side tap steps, so the rules document and the suite
cannot drift apart.

### T-400 — Assert one resource row and a person with two roles

> _2026-10-23 · realm/blong-sport · open · sha256:d14f79d5c468_

The plan ([#298](https://github.com/feasibleone/blong/issues/298), section 12) asks that add create
exactly one person, one resource and one profile row, and that a person with two roles end at two
profile rows and one resource. server/test/test/testAthlete.ts proves the person, the profile row
and the shared id, but asserts neither the resource row nor the second role, while profileRemove
already refuses to delete a party row another profile still holds. Extend the tap test with a
resource count and with an athlete and a coach created under one person id, then remove the athlete
and expect the person and the resource to survive.

### T-618 — Import the full club and coach registers in the upgrade intent

> _2026-11-07 · realm/blong-sport · open · sha256:8410c2df8ed3_

The register seed carries three clubs and two coaches per sport; the full registers (4 571 club
rows, 6 427 coach rows on 2026-11-07) are not seeded. A bulk import is a task of its own: a handler
that reads the exported CSV and writes it through the same reference resolution as
sport.register.merge, run in the upgrade intent rather than at every dev boot, with a report of the
rows it skipped. The club-to-federation link needs a home too — sport.club has no federation column,
so the seed keeps the member federation in clubNote and the history belongs to sport.affiliation.

### T-620 — A second Playwright run leaves deactivated classifier rows

> _2026-11-07 · realm/blong-sport · open · sha256:10cccee8ef0e_

cleanupModel drives the browse delete action, and a classifier model that declares deletion mode
deactivate sets sport.area.areaStatus to inactive instead of removing the row. A repeated run
therefore leaves one ENT-PLAY-AR-01 area per run, and the browse still lists them, so a spec that
opens by name can open a stale row: one reference.play.ts run captured the Edit Expert Area page
with Inactive selected even though its own row was active, and the same capture then failed against
a baseline it had just written. Two consecutive full runs passed once the leftovers were deleted by
hand, so the suite is green on a fresh database and only a re-run degrades.

Two ways out. The narrow one is to make the cleanup hard-delete: have cleanupModel call the object's
remove RPC when the spec names removeMethod, instead of the browse's Delete action, which is what a
deactivate-mode classifier needs. The broader one is to leave the model alone and give each spec its
own run stamp in the record name, the way testNomenclature does, so an old row can never match the
search. The first is cheaper and fixes every classifier spec at once; whichever is taken, the
verification is two full runs in a row on one database, with the row count for ENT-PLAY rows checked
between them.

### T-621 — Re-run the sport Playwright baselines after the logo and font change

> _2026-11-07 · realm/blong-sport · open · sha256:521625b6df78_

The portal's welcome state changed — its title is now the theme's sans stack instead of the serif a
bare Roboto fell back to, and the sport logo is drawn at 24rem with a real black rather than 8rem
of #221F1F. `test/portal.play.ts-snapshots/portal-sport-menu-linux.png` was regenerated and
reviewed. The rest of the sport baselines were not: the local dev stack could not finish a run
afterwards (the `accessAuthorizationMerge` seed sat for over two minutes at "ready ports 1/15", so
the Playwright webServer timed out at 60s), and every screenshot carries the menubar mark whose
black changed. Run the suite once with `--update-snapshots` when the dev database is responsive; the
colour change alone is inside Playwright's default `threshold` of 0.2 and is not expected to fail
anything, but the regeneration is what proves it.

### T-962 — The register merge nulls photoUrl on party.person

> _2026-12-10 · realm/blong-sport · open · sha256:96e23b4268bf_

sportRegisterMerge must stop clearing columns it does not write. A register row carries no photoUrl,
so the person it builds has none, and the shared merge writes every column the validated payload
names — which nulls photoUrl on every athlete the seed touches. The long-term fix is for the merge
to leave out columns absent from the row, or for this handler to read and re-send the existing party
half instead of a bare one. Until then the register seed must not be run against data that has
uploaded photos. The 2026-12-04 wipe was restored by hand from binlog.000014 (see the decision entry
recorded with this todo).

### T-1321 — Close the party and profile cross-realm transaction gap

> _2026-12-18 · realm/blong-sport · open · sha256:1df51aafc0e0_

Phase 2 wraps the profile row write and all related changes in one knex transaction, but the party
`person` add/edit calls remain the party realm's own handler-proxy transaction. A failure of the
profile transaction after the party call succeeds can leave an orphan `party_person`/`core_resource`
row. Close the gap when the party handlers accept the caller's transaction (or the profile helper
compensates by removing the party row), and cite the decision that records the chosen boundary.

### T-1416 — Share multi-crud payload preparation and result assembly with the profile helper

> _2026-12-20 · realm/blong-sport · open · sha256:875d5ba110c3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Remove the duplicate key generation/envelope filtering in `realm/blong-sport/adapter/db/profile.ts`;
have both entry points call the shared preparation and result-reading helpers. Keep the party half
outside the procedure.

- verify: athlete tap and Playwright multi-crud tests pass.

## Done

### T-374 — Scaffold realm/blong-sport and boot it

> _2026-10-23 · realm/blong-sport · done · sha256:cd316fde9a85_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`kukum realm add --subject=sport --target=./realm/blong-sport --object=athlete` — there is no global
`kukum`, so run `node core/blong-kukum/bin/kukum.ts realm add …` — then rename the scaffolded
`entry`/`line` files to `athlete`. The target already holds `.github/memory`, and a probe scaffold
confirmed it writes alongside and leaves those files untouched. Append the package to `rush.json`
(**at the end**: Playwright ports derive from the index) and run `rush update`. Boot check:
`blong <abs path>/realm/blong-sport/index.ts dev --exit=true` must print "Completed running …
Waiting for file changes", and `blong-dev sql "SHOW TABLES LIKE 'sport_%'"` must show the tables and
an empty `core_resource`. Wire `party` into `index.ts` and `index.browser.ts` with a `party: {}`
block, and attach `gateway`: party's `dbTest` ACL-matrix seeds grant an application its scope and
fail on the missing gateway tables without it (`@@F-581`).

### T-375 — Contribute the three identity columns and personName to blong-party

> _2026-10-23 · realm/blong-sport · done · sha256:566e5163da2f_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`internationalName`, `citizenship`, `photoUrl` and `personName` on `party.person` (`@@D-601`,
`@@D-602`), cited in the schema file; the four fields in `partyPersonModel`'s `personal` card with
`personName` first; `'party.person'` pointed at `resource: {nameColumn: 'personName'}` with
`personName` filled in the party seeds and `partyFixture`. Then party's own gates —
`node --run test` in `realm/blong-party` (77/77 tap assertions) and `ci-lint` — and a re-baseline of
its Playwright captures, which carry the person label in the browse table and in the ACL targets.
The re-baseline was needed again once the table widget rendered option labels and kept an ungrouped
integer (`@@D-612`, `@@D-613`).

### T-376 — Write the sport schema and its seeds

> _2026-10-23 · realm/blong-sport · done · sha256:567b6ba218c8_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

The 23 tables with their constraints in `meta/type/schema.ts` and their orders and
`resource: {nameColumn}` in `meta/db/db.ts`, plus `meta/db/0-coreTypeMerge.yaml` carrying the eight
type aliases. The asset's method name decides the target table, so the file must be named for
`core.type`; a `0-sportTypeMerge.yaml` asks for a `sport.type` table that does not exist. Then the
production seeds and the test seeds, resolving the shared-PK merge question as it goes and recording
the outcome (a friction entry, if YAML cannot express it). Verified with `blong-dev sql`: 23 tables,
the intended FK graph, and a `core_resource` row per seed for every resource-backed table.

### T-377 — Add the shared-PK profile handlers and the sport dropdown

> _2026-10-23 · realm/blong-sport · done · sha256:500159b4c191_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`adapter/db/profile.ts` as one library file (`profileFind`, `profileGet`, `profileCreate`,
`profileUpdate`) shared by the twenty thin handlers (`sportAthleteFind` … `sportClubEdit`), each one
file; `adapter/db/dropdownList.ts` serving `sport.dropdown.list`; the twenty gateway overrides in
`gateway/sport/`; and a server-side tap test `server/test/test/testAthlete.ts` — add → get (person
fields present) → edit (person changed, id stable) → find (search by last name) → remove. The
phase's frictions for the shared PK's cost and for the boot and seed traps are `@@F-581` …
`@@F-584`.

### T-378 — Build the classifier and organisation models

> _2026-10-23 · realm/blong-sport · done · sha256:5ca42d03df1b_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`sportSportModel`, `sportDisciplineModel`, `sportCycleModel`, `sportAreaModel`,
`sportFederationModel` and `sportClubModel`, with a `browse` card of 4–6 columns and an `identity`
card that mirrors the schema. Party fixture rows for the two organisation profiles and Storybook
stories for the seven models (`Reference.stories.tsx`, `Organisations.stories.tsx`). The fixture
serves all 23 entities; the sports and disciplines are the real Olympic programme and the people,
clubs and federations are invented and marine-themed, so no screenshot can be mistaken for a real
record.

### T-379 — Build the people models and their tabbed layouts

> _2026-10-23 · realm/blong-sport · done · sha256:5c93bf7896e0_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`sportAthleteModel` with the `editThumbIndex` of the plan: identification, sports profile, results,
Olympic status, awards and documents, the last four as read-only lists fed by `profileGet`'s
projection, and the potential-assessment tab waiting for the qualification reading (`@@D-606`).
`sportCoachModel` and `sportSpecialistModel` with their tab sets. Fixture rows covering an active
athlete, a retired athlete and a coach who holds a second role. Stories for the tabbed Open page,
the flat grid and the split layout; the tabs render in the declared order and the person fields
appear in identification. The child lists stay empty under the mock — `@@T-386`.

### T-380 — Build the competition models

> _2026-10-23 · realm/blong-sport · done · sha256:bf848a23f8eb_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`sportCompetitionModel` and `sportEditionModel` with the `competitionId` dropdown first — the
competition page lists its editions, which `sportCompetitionGet` supplies as an array, because a
resource-backed get returns the row alone — then `sportParticipationModel` and `sportResultModel`.
The three time-bound tables are not resource-backed, so `sport.dropdown.list` reads `sport.edition`
and `sport.participation` straight from their tables. Stories for the four, with the fixture
carrying the chain competition → edition → participation → result so the dropdowns have something to
show.

### T-381 — Build the Olympic, records and relationship models

> _2026-10-23 · realm/blong-sport · done · sha256:1ca5174a3eba_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`sportCampaignModel` and `sportQualificationModel` (quota card marked TBD in its label);
`sportDocumentModel`, `sportAttachmentModel`, `sportAwardModel` and `sportConferralModel`, with
`recipientKind` derived in `sportConferralAdd`/`Edit` — both hand the write to the generic CRUD
through `super.exec`, and a gateway override stops validation demanding the derived field; then
`sportCoachingModel`, `sportSupportModel` and `sportAffiliationModel`. Stories for the nine.

### T-382 — Wire the portal and write the fixture

> _2026-10-23 · realm/blong-sport · done · sha256:3c8b3f9f8aeb_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`component/sport.portal.ts` with the seven menu groups (people, organisations, reference,
competition, Olympic and awards, documents, relationships), `meta/fixture/sportFixture.ts` covering
all 23 objects and globbed in `browser.ts`, and a portal smoke story — the same shell the Playwright
portal spec photographs.

### T-383 — Prove the models with Playwright

> _2026-10-23 · realm/blong-sport · done · sha256:ba15b9dddc03_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

The eight specs (people, organisations, reference, competition, Olympic, records, relationships,
portal), each browse + create/edit, minting its own `ENT-PLAY-<prefix>` names and cleaning the
object before creating it in dependency order (result → participation → edition → competition;
conferral → attachment → athlete), because a retry re-evaluates the file and a name minted per run
would change under it. Athlete tab captures and the portal capture; the tabs had to be reachable
first — the generated Open page asked the editor for `edit`, so a layout declared under
`editThumbIndex` was never rendered until `IModelSpec.openLayout` named it (`@@D-610`). Final state:
100 tests green in one run of 1.3 minutes, against the live dev server, with the baseline
regenerated several times as the layout and the validations changed.

### T-384 — Verify the POC and close the plan

> _2026-10-23 · realm/blong-sport · done · sha256:746d2f3be60c_

Planned in [#298](https://github.com/feasibleone/blong/issues/298).

`blong-dev lint --files` on every touched file and `rush build --to` both packages; `ci-lint` clean
in `blong`, `blong-browser`, `blong-party` and `blong-sport`; the Playwright suites of the other
nine packages that own captures re-run after the widget changes (access, gateway, commander, realm,
kopi, suite and marine unchanged, party re-baselined). `blong-dev memory refs --dangling`,
`refs --sites`, `comply` and `check`: 561 references resolve and `check` reports 0 errors, though
the realm was untracked at the time, so its own citations are only read once the package is
committed (`@@F-590`). Then a screenshot review with the owner over 187 captures, whose defect list
was fixed rather than deferred: the base64 columns (`@@D-612`), the empty child tabs, the year
thousands separator (`@@D-613`) and the inconsistent athlete tabs (`@@D-611`) — the last also
applied to the coach and specialist editors. The fifth, the empty Results tab, was the spec's and is
fixed in `@@T-398`; the stale picture that hid the fix is why the pixel budget is worth revisiting
(`@@F-591`). The cascade the POC set out to prove landed as `@@T-399`, and the discipline became the
only classifier under a sport when the category was dropped (`@@D-787`).

### T-385 — Derive conferral recipientKind in a pre-write hook

> _2026-10-23 · realm/blong-sport · done · sha256:f2704f41e726_

sport.conferral.recipientKind is currently an operator select because an overridden add/edit cannot
call the generic CRUD it replaces (F-585). When a pre-write hook exists, read the kind from
core_resource for recipientResourceId and overwrite the payload, then drop the select from
sportConferralModel and the two cross-check labels from the sport.recipient dropdown.

Done: sportConferralAdd/Edit derive recipientKind via recipientKindOf in adapter/db/recipientKind.ts
and delegate with super.exec; recipientKind is readOnly again.

### T-398 — Capture the athlete Results tab from a record with a participation

> _2026-10-23 · realm/blong-sport · done · sha256:1a24165a999e_

The Results tab of the athlete editor is captured empty, because a participation requires an edition
and the edition belongs to the competition spec. Seed one competition, one edition and one
participation for the athlete the tab spec opens, or create them in the spec before it opens the
page, so the capture shows a row instead of the empty state.

The tab spec builds its own competition, edition and participation, so the Results tab captures a
row; the edition, format and status cells render their labels.

### T-399 — Cascade sport, discipline and category from the BOC nomenclature

> _2026-10-23 · realm/blong-sport · done · sha256:db8457762a9f_

The reviewer asked for the three reference pickers to cascade: choosing a sport narrows the
disciplines, and choosing a discipline narrows the categories. The nomenclature itself has to come
from the Bulgarian Olympic Committee first — the codes and the parent-child pairs the real list uses
— so the discipline table needs a parent sport and the category table a parent discipline before any
dropdown can be filtered by the one above it. Implement the cascade with the widget parent option
once the data is known, and keep the independent pickers working for a record that has no sport yet.

The cascade, the sex columns, the nomenclature and register seeds landed; the decisions are D-787,
D-788 and D-789 and the open items moved to manual-entry.md and T-618

### T-412 — Three sport browse shots are still unfiltered and empty

> _2026-10-25 · realm/blong-sport · done · sha256:67d3b28ac07e_

Three other browse shots in this realm are still unfiltered and are taken _before_ the spec creates
the row they could show: `organisations.play.ts` (federation) and `relationships.play.ts` (coaching,
support). They passed in CI because nothing else writes those tables, so a fresh database renders
`No rows.` — a deterministic but empty picture, and one that breaks the moment a seed or another
spec adds a row of that type. The fix is the one D-623 records for competition and campaign: move
the browse test after the create and pass `searchText` naming what it wrote, then re-capture the
baseline. Reading the browse page of an empty table also hides every column the model declares,
which is what a browse baseline is for.

Federation, coaching and support browse shots now create first and filter to their own row; all
three baselines re-captured and verified byte-identical across runs. D-623 extended.

### T-427 — Wire sport to core translations and the collector

> _2026-10-25 · realm/blong-sport · done · sha256:ec7491937e4a_

Add core as a browser child of realm/blong-sport, point playwright.config.ts at the two Bulgarian
seed files with blongLanguage bg, and grant the core translation permissions in the dev and test
seed. Verify one label edit round trip through the core page before the Bulgarian pass starts.

core is a browser child of blong-sport, portal.translation.load names core.label.list and
core.translation.list, and the test seed grants the translation methods. Evidence: the Bulgarian run
loads both dictionaries (403 then 200 after the grant) and renders translated resource names.

### T-428 — Translate sport labels to Bulgarian

> _2026-10-25 · realm/blong-sport · done · sha256:8fb96b699583_

bg-coreLabelSeed.yaml now holds 312 keys, 221 translated and 91 TODOs, generated from the model
vocabulary, and bg-coreTranslationSeed.yaml covers the seeded classifiers. Evidence: the Bulgarian
Playwright run renders the sport menu, full name and status labels and the translated sport name in
a table cell.

### T-429 — Capture the Bulgarian model screenshots

> _2026-10-25 · realm/blong-sport · done · sha256:93d0d1260337_

Add test/bgModels.play.ts covering Browse and empty New for every sport model with bg-prefixed
snapshots, asserting one translated landmark per page so a fallback to English fails instead of
writing an English baseline. Capture only after the seeds are in the database and review the
baselines before committing them.

test/bgModels.play.ts covers Browse and empty New for all 23 sport models. Evidence: npx playwright
test test/bgModels.play.ts --update-snapshots --workers=3 reported 46 passed and wrote 46 bg-
baselines; the athlete browse baseline shows Bulgarian headers, toolbar and a translated sport cell.

### T-434 — One pinned row per Bulgarian browse capture

> _2026-10-26 · realm/blong-sport · done · sha256:cda58d97b066_

Pin a stable seeded row where translated data should show (area, award, cycle, sport) and an
impossible term elsewhere, then recapture. Evidence: the 46 bg tests pass twice in a row on a
database carrying earlier runs' rows.

pinnedRow + NO_MATCH in bgModels.play.ts; 46 tests pass twice on a database with earlier runs'
leftovers.

### T-442 — Make blong-sport a deployable suite entry

> _2026-10-27 · realm/blong-sport · done · sha256:de5af345769c_

Make realm/blong-sport deployable through the existing index.ts: add pkg and the kustomize.deploy
suite definition, the release block with the blong-sport database connection, party and sport config
blocks, k8s and upgrade blocks, k8sRealmRole service, the runtime dependencies and vite build, the
deploy-sport scenario, release-please registration, the gitignore and npmignore entries, the
blong-sport MySQL user and grant, and the operator and portal TLS and issuer annotations. Verify the
flat tree, the artifact and dist.

Done: index.ts carries pkg, the kustomize.deploy suite (version from package.json), release db
config, k8s/upgrade blocks, role service, vite build, deploy-sport scenario, release-please entry,
ignores, MySQL user and operator/portal TLS. Verified the flat tree (one Deployment), the sport.zip
artifact (entry, dist, core) and 117 passing kustomize tests; lint added letsencrypt to the
dictionary.

### T-459 — Add the feedback realm to the sport suite

> _2026-10-28 · realm/blong-sport · done · sha256:cbedaf1c3cea_

Declare the realm as a child in index.ts and index.browser.ts with its config blocks, and set the
portal.feedback block the toggle and the review page read. Verify index.test.ts boots, login still
works and the gateway answers. Plan section 7.

feedback added as a server child and a browser child of blong-sport, with config blocks in
default/upgrade/dev/integration, and portal.feedback set in index.browser.ts (enabled, submit,
permission, find, get, shot, prose, update). @feasibleone/blong-feedback declared in sport's
package.json and linked by rush update. realm/blong-sport type-checks clean with tsc --noEmit.

### T-476 — Show the mode against real model pages

> _2026-10-28 · realm/blong-sport · done · sha256:fe19040f9da9_

src/stories/Feedback.stories.tsx adds AthleteBrowseFeedback and AthleteOpenFeedback: each opens a
real model page, writes feedback.active into the store (the storybook decorator renders App with
children, so the menubar switch is not in the picture while the overlay layer is), then clicks a
card, a column header or a field through a real MouseEvent so the guard and the layer's click
handling run, and fills the comment through the store. The store is cast because this realm sees
blong-browser's built declarations (F-624). Type-check and lint clean. Remaining: not rendered here,
since Storybook and the dev server cannot log in in this environment (F-623).

Verified twice through the story runner after the grammar change: the two sport stories select
targets by data-feedback-kind, comment through a real click, and render their callouts (2 callouts,
2 rings, ids like sport.athlete.browse/card:browse/field:athlete/table:athlete/column:personName).
70/70 sport stories pass.

### T-478 — Prove the flow end to end with Playwright

> _2026-10-28 · realm/blong-sport · done · sha256:d6636eeb086e_

test/feedback.play.ts walks the whole contract in one spec: stub getDisplayMedia with a painted
canvas stream, switch the mode on from the menubar, hover a card for the ring capture, click a card
and a column and fill both callouts, assert the two boxes do not overlap, submit, open the review
page from its menu, generate the document and assert the format marker and a target id in it, then
mark the session processed and assert it left the new queue. The dbTest seed was moved to the club
page so it no longer collides with the page the spec submits on. Type-check and lint clean.
Remaining: no baselines and no green run, because the dev server cannot log in in this environment —
the reference spec portal.play.ts fails identically (F-623). Run blong-dev playwright
test/feedback.play.ts --update-snapshots once the server serves.

Verified: the spec passes repeatedly with four baselines (hover, crop, callouts, review). The review
capture is taken of the detail pane after the queue is cleared by marking open sessions processed,
and it waits out the confirmation toast, so no run-specific timestamp or session id reaches the
picture. The document panel stays asserted by text rather than photographed.

### T-598 — Swap the sport logo for an approved Olympic asset

> _2026-11-02 · realm/blong-sport · done · sha256:45fa5c3a1fcc_

Replace `realm/blong-sport/public/sport-logo.svg` with the official Olympic mark once an approved,
licensed asset is available. The brief asked for it and the shipped file is a neutral stand-in (a
flame with laurel branches) because the rings are a protected mark. Only the file changes: the path
is named by `ui.portal.portal.brand.logoUrl` in `realm/blong-sport/index.browser.ts`, and the CSS
caps the toolbar mark at `--blong-portal-brand-height` and the empty-state mark at 40vh/320px, so a
square or landscape asset both fit without touching the layout.

sport-logo.svg is the BOC lockup extracted from plans/sport/Logo BOC_BG.pdf; sport-logo-mark.svg
carries the emblem for the menubar.

### T-601 — Sport feedback flow asserts a label target it no longer captures

> _2026-11-02 · realm/blong-sport · done · sha256:8c978bfea3cc_

`realm/blong-sport` test/feedback.play.ts fails on the assertion that the generated prose document
contains `/label`: the first captured field target is now
`sport.club.browse/card:browse/field:club/table:club` rather than a path ending in `label`, so the
item was stamped on the table wrapper instead of the field's label. Verified as pre-existing by
re-running the spec with the access realm's config block removed, and the rest of the run is green
(162 passed). The snapshots regenerated by that run therefore record the table target and should be
regenerated again once the stamping is understood.

Fixed in test/feedback.play.ts: the table is searched to nothing before the capture (so the pointers
and the screenshots stop depending on the clubs other specs created) and the document assertion pins
the field segment rather than the pixel-fragile tail. Baselines regenerated.

### T-604 — The feedback spec races its own list read before the capture

> _2026-11-03 · realm/blong-sport · done · sha256:113d16e9e780_

`realm/blong-sport/test/feedback.play.ts` fails on its first screenshot (`feedback-hover-1.png`,
2808 pixels, ratio 0.01) on a clean handler as well: the spec searches the club table to nothing,
waits for `No rows.`, and the table then fills again before the capture, because the initial
unfiltered read is still in flight and its answer lands after the search's. Reproduced with
`adapter/db/profile.ts` restored to HEAD, so it is the spec's race and not the joined-column filter
fix (`@@D-743`).

What it needs is a wait that means "this answer is the last one", not "a table rendered":
`waitForTableData` resolves on the empty state the search produced while the earlier request is
unresolved. Either the widget should cancel an in-flight list read when its params change, or the
spec should assert on a value only the searched answer can carry and then let the page settle before
capturing. Check the other specs that empty a table through the search box before capturing — the
same race is in each of them.

Fixed in D-744: FeedbackRegion and FeedbackPath render their provider whether the mode is on or off,
and the Card/Editor/TableWidget call sites pass path={node?.path}, so switching feedback mode no
longer remounts what it annotates. Verified in the app (the club search term and the empty table
survive the toggle, node identity kept), by a unit test in
core/blong-browser/src/feedback/feedback.test.tsx, and by test/feedback.play.ts which now passes
without a baseline change.

### T-606 — Sport's login screen loads the whole CRUD and test UI

> _2026-11-03 · realm/blong-sport · done · sha256:6e703da1357f_

The suite's cost was the boot: in the CI report the cheapest test in blong-sport — a boot, a login
and one assertion — took 9470 ms, and the 166 durations summed to 2282 s, exactly the 38m 02s the
build reports, so the run was one serial stream paying that floor 166 times. Three things were wrong
and are fixed, each measured on the app's dev server with a fresh context. The login screen fetched
478 scripts and 11.5 MB because an eager layer file in `realm/blong-party` imported its page module
at the top and the page imports the package root; the page now loads inside its registration, so the
graph is 230 scripts and 5.6 MB (D-747). `App` warms the page system on an idle callback after the
shell paints, leaving the login form at 880 ms while the first page open fell from 314-376 ms to
228-278 ms (D-747). And the tests no longer boot per test: every sport spec except the harvesting
`bgModels.play.ts` imports `test` from `@feasibleone/blong-browser/playwright/shared`, which signs
in once per worker and closes every tab between tests — so a file pays one boot instead of one per
test (D-748). Sharing worked only after three session caches were fixed, which is where the earlier
four failures came from: an option list read before a write kept answering for it, and a form
submitted a document id the database had already lost.

Measured locally after the change: `records` 16 tests in 24 s (it was 215 s in CI), `relationships`
plus `competition` 39 tests in 32 s (they were 564 s), the remaining eight specs 81 tests in 31 s,
`bgModels` 8 tests in 40 s after the `groupSize` grouping. What the next CI run should show is 166
boots falling to roughly one per file per worker, plus the smaller boot.

Left open deliberately: the citations of this entry in `prefetch.ts`, `pages.ts`, `shared.ts` and
the cache fixes want retargeting to D-747 and D-748 before this can be closed, and `bgModels` is the
one spec that cannot share a page (a shared page cannot attribute what it rendered to one test), so
its `groupSize` remains the answer there.

Closed with the boot fixed (D-747), the session caches fixed and the shared signed-in portal in use
across blong-sport (D-748); the citations were retargeted to those two entries first.

### T-613 — Sport athlete and club removal leaves party and resource rows behind

> _2026-11-06 · realm/blong-sport · done · sha256:611d2cdd40fb_

Removing an athlete or a club does not remove the party and resource rows behind it:
`sport.athlete.remove` and `sport.club.remove` delete the domain row, while `party_person` /
`party_organization` and `core_resource` stay. The browse page joins the domain table, so those
orphans are invisible to it and no `cleanupModel` can reach them — they accumulate, visible only to
a duplicate-name query on `core_resource`.

Eleven local suite runs left three `ENT-PLAY-RC Athlete` and three `ENT-PLAY-RL Club` resources with
no `sport_athlete` / `sport_club` row; they were removed by hand from the dev database, children
first and then `core_resource`. Two consequences worth fixing in the realm. The remove handlers
should cascade to the party contribution and to the resource, because a delete that leaves half an
object behind is a defect of the handler and not of the test. Until they do, every suite run leaks
one orphan pair per created athlete and club, so look for repeated `ENT-PLAY` names on
`core_resource` before trusting a capture that lists persons or organisations.

profileRemove now runs both halves through the generic remove with cascade, so the profile row, its
dependent sport rows, the party row and the resource row go together; verified in the dev database
that athlete, party_person, core_resource and the athlete's conferrals are all gone after one
delete.

### T-615 — Cover the four deletion modes with a Playwright spec

> _2026-11-06 · realm/blong-sport · done · sha256:a00fe2f0f9de_

The four deletion modes have no automated coverage. Add a Playwright spec next to
realm/blong-sport/test that creates an athlete with a conferral and exercises prompt (dialog names
the conferral, accept cascades), block on a classifier with dependants (refusal message), cascade on
a participation with a result, and deactivate on an expert area (status becomes inactive, row
stays). The scan answer is the assertion that does not depend on the theme.

realm/blong-sport/test/deletion.play.ts covers the four modes: the prompt dialog naming the
conferral and the cascade it accepts, the block refusal on a classifier with dependants, a
participation with a result going in one delete, and an expert area turning inactive while its row
stays. Fixtures are created through the page's handler proxy and purged first; the assertions are
the scan answer and the rendered text, so there are no baselines. Verified 4 passed, and
people/athleteTabs/records still pass.

### T-677 — sport: the document model attaches a file

> _2026-11-14 · realm/blong-sport · done · sha256:76b9d8f34937_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`meta/model/sportDocumentModel.ts` keeps `referenceUrl` — titled "File or Reference URL" — and gives
it `widget: {type: 'asset', accept: '.pdf,.doc,.docx,.xls,.xlsx,.xml,.json,.txt'}`, beside
`documentFormat` and `checksumValue`, which the widget fills from the committed blob (@@D-842). The
document card shows the icon for a stored file and the link for an external one.

- verify: `npm run ci-test` in `realm/blong-sport` opens a document and shows the attached file.

sportDocumentModel's referenceUrl keeps its column, is titled 'File or Reference URL' and gains
widget {type: 'asset', namespace: 'sport', accept: '.pdf,.doc,.docx,.xls,.xlsx,.xml,.json,.txt',
fill: {'document.documentFormat': 'extension', 'document.checksumValue': 'digest'}} — the file is
stored in the sport namespace and the two derived columns are filled from the record rather than
typed. The fill needed a mechanism the widget did not have, so IWidgetConfig gained 'fill' and
IWidgetProps 'onFill' (wired from the Card's setValue, only for a field that declares fill),
recorded as D-852; the widget test covers extension and digest from a real record, and blong-browser
is 868 tests with ci-lint clean. Sport ci-lint clean; its tap run is 16/17 with only the
pre-existing F-732 nomenclature failure on the reused database. The 'opens a document and shows the
attached file' proof is T-683's Playwright spec.

### T-683 — Playwright: the sport document

> _2026-11-14 · realm/blong-sport · done · sha256:2a74a9758b4a_

Planned in [#261](https://github.com/feasibleone/blong/issues/261), and done:
`test/documentFile.play.ts` attaches a PDF to a document, saves it, reopens the record, proves the
bytes are served, removes the file and then the record.

What it asserts, in the order a person does it: the widget's three calls commit a file and the
store's own measurements fill `documentFormat` and `checksumValue` (`@@D-852`); the saved record
points at a `blob://sport/<key>` (`@@D-842`); `GET /a/sport/<key>` answers those bytes at
`application/pdf`; the field shows the file's own name, its format's icon and a link to that route;
pressing _Remove_ and saving clears the reference, which the store answers with `referenceUrl: null`
while the record stays.

Captures: `sport-document-new-filled`, `-saved`, `-open`, `-cleanup-confirm`, in the helper's own
format. The last one exists because the model now deletes with a prompt instead of refusing
(`@@D-859`), and `records.play.ts` no longer pictures a dialog whose message depends on how many
attachments a previous run left — that picture is this spec's, taken with a row it created.

Verified: `--update-snapshots` once, then the whole suite green twice (135 passed, then 134 passed
with one retry), so the captures repeat.

- verify: `npm run playwright` green.

Spec written and green; the deletion-mode change (D-859) is what unblocked it, and two
state-dependent captures were replaced with deterministic ones.

### T-696 — Cover the sport discipline cascade with a Playwright pick

> _2026-11-17 · realm/blong-sport · done · sha256:815c1ebc6ac4_

A Playwright spec should pick a discipline after a sport and assert the narrowed list, so the realm
proves its own cascade end to end rather than leaning on the blong-browser unit test. The obvious
home is competition.play.ts: after 'competition.sportId' is set to Athletics, select
'competition.disciplineId' and expect only Athletics disciplines in the open list — the created
competition does not have to keep it, choosing and clearing is enough, or pick a real seeded
discipline and let the row keep it. The reachable option list is in the dropdown answer from
sport.dropdown.list, which attaches sportId to every discipline option (D-789, D-875). Mind the
snapshots: the competition new/edit screenshots would change if the field is left filled.

competition.play.ts opens the create page, picks Athletics and asserts the open discipline list
equals that sport subset of the dropdown answer, naming Marathon in and 200 m Butterfly out. The
whole file passes, 17 tests.

### T-1031 — Renumber the sport tables into the bands

> _2026-12-12 · realm/blong-sport · done · sha256:74e5e13d616f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `sport` 360, `cycle` 360 and `area` 360 (one foreign key each); `discipline`,
`specialist`, `document`, `award`, `federation`, `club` and `affiliation` 370 (two each, and none
points at another 370 table); `athlete` 371 (above discipline, federation and club), `coach` 371
(above federation), `attachment` 371 (above document), `competition` 371 (above discipline and
federation) and `conferral` 371 (above award and document); `edition` 372 (above competition),
`campaign` 372 (above athlete), `coaching` 372 (above athlete and coach) and `support` 372 (above
athlete and specialist); `participation` 373 and `qualification` 373 (above edition); `result` 374
(above participation; its self-reference is inside the table). Replace the "orders start at 400"
header with the band rule and the note that the sport suite lists party before sport for the profile
foreign keys. Once the group's fresh sync is green, close `@@F-582` with a note naming the new rule.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-sport/meta/db/db.ts` shows only 360 and
  370–374; `blong-dev lint --files meta/db/db.ts` from realm/blong-sport

sport 360/370-374 by dependency, athlete/coach/attachment/competition/conferral at 371 and later
rings above them; header no longer claims a global band.

### T-1039 — Verify a fresh sport schema syncs in the suite's realm order

> _2026-12-12 · realm/blong-sport · done · sha256:28b4c534eb3c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

The `blong-sport` database is empty on this host, so this is a fresh create rather than a no-op. The
sport suite lists gateway, party, sport, feedback, which exercises the realm rank and the
`sport.*` → `party.*` foreign keys. A second run must exit 0 without issuing DDL.

- verify: `blong ./realm/blong-sport/index.ts upgrade` exits 0;
  `blong-dev sql --database blong-sport "show tables like 'sport%'" --output json` lists the 22
  sport tables; a second `blong ./realm/blong-sport/index.ts upgrade` is a no-op

Fresh blong-sport upgrade created 22 sport tables and exited 0; a second run exited 0; a temporarily
swapped suite order logged the cross-realm warning and still synced.

### T-1089 — Load the browser configuration realm and the analytics realm in the sport portal

> _2026-12-12 · realm/blong-sport · done · sha256:d3c71e56abe3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`server.ts` and `index.ts` gain the `browser` child and its `{}` block in `default`, `release`,
`k8s` and `upgrade` (the loader skips a child whose block is absent); `package.json` moves
`@feasibleone/blong-browser` from `devDependencies` to `dependencies`, so a released artifact
carries it. `index.browser.ts` gains the `analytics` child, its `{}` block and
`ui.portal.portal.mount: ['analytics.start']`.

- verify: `cd realm/blong-sport && blong-dev test` — the portal boots, no menu entry appears, the
  mount runs, and `browser.config.get` answers from a dev run

Sport server.ts adds browser to k8sNeeds; index.ts adds the browser child and blocks in default,
release, k8s and upgrade; package moves blong-browser to dependencies and adds blong-analytics;
index.browser.ts adds analytics child, block and mount; sport blong-dev test passes and a dev run
answers browser.config.get.

### T-1090 — Admit google-analytics in the sport portal's content security policy

> _2026-12-12 · realm/blong-sport · done · sha256:a9e2eaff442d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`kustomize.deploy.assetServer.csp.directives` gains `script-src` (restating `'self'` and
`'unsafe-eval'`, plus `https://www.googletagmanager.com`), `connect-src` (plus
`https://www.google-analytics.com` and `https://region1.google-analytics.com`) and `img-src` (plus
`https://www.google-analytics.com`). The tag is loaded from the first and beacons to the other two;
a policy that omits either reports the beacons as violations and no view arrives.

- verify: regenerate the tree with the command in the next task and read
  `system/kustomize/base/configmaps/assets-config.yaml` — the three directives carry the hosts

Added sport kustomize.deploy.assetServer.csp directives for script-src, connect-src and img-src;
regenerated tree carries the hosts in assets-config and the example CR.

### T-1091 — Regenerate the sport tree and prove it does not drift

> _2026-12-12 · realm/blong-sport · done · sha256:7f496ee0bfab_

The tree is committed and CI regenerates it before diffing, so the same command locally is the
check. The tree and the example CR carry no account and no tenant title: those are the tenant's rc
file, and a `G-` string or a deployment's own wording in the tree is a value that does not belong in
a repository.

verify: regenerate, then confirm a second run is clean and no account appears anywhere in the tree:

```bash
cd realm/blong-sport
node --conditions=development ../../core/blong-gogo/bin/blong.ts index.ts k8s \
  --kustomize.deploy.layout=base --kustomize.deploy.outputDir=system/kustomize
git --no-pager diff --stat -- system
grep -r "G-" system
```

Regenerated the sport system tree with the exact k8s command; a second run produced identical file
hashes and system holds no G- account string.

### T-1109 — Add a sport configuration model as the worked cross-realm example

> _2026-12-13 · realm/blong-sport · done · sha256:99c0ade3f98d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`realm/blong-sport/meta/model/sportConfigModel.ts`: `subject: 'sport'`, `object: 'config'`,
`pages: 'none'`, with two settings (`competition.defaultRoundCount` and `club.renewalNoticeDays`)
and one card grouping them. The sport browser glob already loads `meta/model`; the model registers
no page and no menu entry, and the composed page is the only place it appears.

- verify: `cd realm/blong-sport && blong-dev test` and the sport spec's Sport tab.

Added sportConfigModel pages none with competition.defaultRoundCount and club.renewalNoticeDays
grouped in one card; Sport tab renders in composed page.

Revised after review (D-1273): sportConfigModel is auto-discovered by core.config; its schema root
and card field paths use the realm key sport, matching the stored document.

### T-1110 — Prove the configuration page shows a tab per realm and persists an edit

> _2026-12-13 · realm/blong-sport · done · sha256:c61b917fe752_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`realm/blong-sport/test/config.play.ts`: sign in with the admin permissions, open the page with
`portal.menuClick('core.config.open')`, assert a `Core` and a `Sport` panel-menu item, edit
`sport.competition.defaultRoundCount` in the Sport tab, save, reload the page, assert the saved
value, then restore the original and save again. The cleanup leaves the seeded state.

- verify: `cd realm/blong-sport && blong-dev playwright test/config.play.ts`.

config.play.ts proves Core/Sport tabs, edit save, reload persistence and restore; cd
realm/blong-sport && blong-dev playwright test/config.play.ts passes (1 test).

### T-1134 — Set node watch in the sport deployment and regenerate its tree

> _2026-12-13 · realm/blong-sport · done · sha256:73b046cdae5d_

Add `node: {watch: true}` to the `kustomize.deploy` block in `index.ts` (beside `profile`).
Regenerate the repository half with the command CI runs, from the package folder:

```text
node --conditions=development ../../core/blong-gogo/bin/blong.ts \
    index.ts k8s --kustomize.deploy.layout=base \
    --kustomize.deploy.outputDir=system/kustomize
```

Expect `command` under the `blong` container in `base/deployments/blong-sport.yaml`,
`node: {watch: true}` in `example/blongdeployment.yaml`, and a new `spec-hash` on the Deployment
only.

- verify: `grep -n -- '--watch' realm/blong-sport/system/kustomize/base/deployments/*.yaml`
- verify: `git status --short realm/blong-sport/system`

sport config sets node watch and base/example trees regenerated with --watch command and spec.node.

### T-1292 — Declare participation as a related model on the athlete model

> _2026-12-18 · realm/blong-sport · done · sha256:60edb4a10f8a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

In `realm/blong-sport/meta/model/sportAthleteModel.ts`, replace the inline read-only
`participations` schema property/card with a `details` declaration for `participation` reusing
`sport.participation` (`object: 'participation'`, `foreignKey: 'athleteId'`; default
`presentation: 'page'` so the Results tab is the auto-generated detail page/tab), point the existing
Results tab at the generated related card/tab (or let the default auto page provide it), and keep
the other read-only tabs working. Remove the duplicated participation field/widget definitions from
the athlete model so the page truly reuses `sport.participation`'s schema, cards, layouts and widget
columns; ensure the athlete model's overrides (tab label/order, any hidden fields) remain in the
host model. Demonstrate or exercise the alternative card-in-existing-tab placement with a
model-level test/fixture (not by forcing the athlete Results tab away from the default page). Check
`realm/blong-sport/meta/fixture/sportFixture.ts` and any Storybook fixture supports the related rows
under the aggregate key.

- verify: `cd realm/blong-sport && blong-dev lint --files meta/model/sportAthleteModel.ts` and the
  model component/story check for the athlete page

Declared participation related model on athlete model, removed duplicated participation schema/card,
kept Results tab and host overrides; compose fixture covers card placement.

### T-1293 — Return participation rows and ignore secondary writes in athlete handlers

> _2026-12-18 · realm/blong-sport · done · sha256:38125cebf84c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Update `realm/blong-sport/adapter/db/profile.ts`: `profileGet` for `athlete` returns current
`sport_participation` rows under the aggregate key `participation` (replacing the read-only
`participations` projection key; keep or deliberately migrate the other read-only projections and
their tests), and `profileCreate`/`profileUpdate` accept the aggregate envelope's main `athlete`
object plus an optional `participation` envelope, ignoring the related change set in phase 1 and
returning the full aggregate shape the contract expects (`{athlete, participation}` with the current
participation rows) so the page keeps loading/saving with honest server state. Update
`sportAthleteAdd.ts`/`sportAthleteEdit.ts`/`sportAthleteGet.ts` handler wrappers if they need to
pass the envelope through, and keep the shared-PK/person splitting (`@@D-595`, `@@D-596`) and
existing flat athlete form fields intact.

- verify: `cd realm/blong-sport && blong-dev test` (athlete server group)

profileGet returns participation aggregate key and profileCreate/Update accept envelope, ignore
secondary writes and return athlete/participation aggregate.

### T-1294 — Describe the athlete multi-crud envelope in manual gateway validations

> _2026-12-18 · realm/blong-sport · done · sha256:72fa2e1582af_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Update `realm/blong-sport/gateway/sport/sportAthleteAdd.ts`, `sportAthleteEdit.ts` and
`sportAthleteGet.ts` so their manual TypeBox schemas admit the flat athlete object plus an optional
`participation` change envelope (`added`/`edited` row arrays with participation fields, `deleted`
key values) and return the aggregate object with the `participation` array, while rejecting
malformed related envelopes. Keep these validations explicitly marked as phase-1 manual overrides
that phase 2 replaces with generated validation. Add a server test that a valid aggregate payload
passes and an invalid change envelope is refused by validation.

- verify: `cd realm/blong-sport && blong-dev test` (gateway validation coverage)

Manual athlete gateway validations accept flat athlete plus participation change envelope, reject
malformed envelopes, and return aggregate; nullable fields accepted.

### T-1295 — Add in-memory multi-crud test handlers and tap coverage for athlete

> _2026-12-18 · realm/blong-sport · done · sha256:92c08c034fe8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Add an integration-only test handler group under `realm/blong-sport/server/test/` implementing the
get/add/edit contract in memory for the athlete/participation aggregate: add assigns keys to new
athlete/participation rows and returns the full aggregate with derived fields; edit applies
`added`/`edited`/`deleted` to the stored aggregate and returns it; get returns the aggregate.
Register the new test group in `realm/blong-sport/index.ts` (`integration.watch.test` and the
`testRun.serverGroups` lists where the existing groups are registered) and in the test-run catalog
if one lists server groups, then add tap steps (in `server/test/test/testAthlete.ts` or a new
`testMultiCrud.ts`) asserting: add with participation rows returns `athleteId`, `participationId`
and derived values; get returns the aggregate; edit with added/edited/deleted rows yields the
expected aggregate; malformed change envelopes are rejected by validation.

- verify: `cd realm/blong-sport && blong-dev test` (the new multi-crud group)

Added in-memory multi-crud test handlers and tap group test.multi.crud covering add/get/edit,
generated keys, derived values and malformed envelope rejection.

### T-1296 — Verify athlete server tap tests cover the multi-crud API shape

> _2026-12-18 · realm/blong-sport · done · sha256:f63ee36cf765_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Run the sport tap suite and confirm the athlete profile flow, the new multi-crud contract flow, the
gateway validation checks and the existing nomenclature/scope groups all pass, with the deployed
athlete handlers persisting only the main record and the test handlers covering the full contract.

- verify: `cd realm/blong-sport && blong-dev test`

Sport tap suite passes with test.athlete, test.multi.crud, test.nomenclature and test.scope.

### T-1297 — Add a Playwright spec for athlete participation create, edit and delete

> _2026-12-18 · realm/blong-sport · done · sha256:afbdd9838e7d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Add a Playwright spec (e.g. `realm/blong-sport/test/multiCrud.play.ts`) that opens the athlete
New/Open page, uses the Results tab's related editor (reusing the participation model's cards and
fields), adds participation rows, edits a field, deletes a row, and saves. Assert the page sends the
table-keyed change envelope to `sport.athlete.add`/`edit` (capture the RPC request via the page
request listener or the test proxy), shows the server response shape, and that after a create save
the page is in edit mode with the server-returned values. Verify the deployed sport handler
persisted the athlete/person while leaving secondary participation changes unpersisted (phase 1
boundary).

- verify: `cd realm/blong-sport && blong-dev playwright test/multiCrud.play.ts` (and the updated
  `test/athleteTabs.play.ts`)

Added multiCrud.play.ts covering related Results detail rendering, add/edit/delete change envelope
send and create-to-edit state; test passes.

### T-1298 — Update Playwright baselines and capture the detail-rendering screenshots

> _2026-12-18 · realm/blong-sport · done · sha256:c3986610142d_

Deliberately update the affected athlete Playwright baselines (`athleteTabs.play.ts`,
`people.play.ts` and any other athlete capture whose Results tab changes from the read-only
projection to the related editor) with `blong-dev playwright --update-snapshots` limited to those
specs, and add captured screenshots in the multi-crud spec that confirm the expected rendering: (1)
the athlete New/Open page's auto-generated Results detail page/tab populated with participation
rows, showing the reused participation fields/cards and the add/edit/delete controls; (2) the
dedicated-card placement (`presentation: 'card'` inside an existing tab) rendered with rows, proving
the model override; and (3) the post-create edit state showing server-returned keys/values. Review
that the baselines are deterministic (fixture or created data pinned/cleaned up like
`athleteTabs.play.ts`) and commit them with the spec, so CI compares against the intended detail
rendering rather than a stale layout.

- verify: `cd realm/blong-sport && blong-dev playwright test/multiCrud.play.ts` and
  `blong-dev playwright test/athleteTabs.play.ts test/people.play.ts`; inspect the committed
  snapshot files

Regenerated athlete Results baseline and added multi-crud results detail and post-create snapshots;
inspected committed captures.

### T-1299 — Verify the athlete portal page preserves main persistence and secondary omission

> _2026-12-18 · realm/blong-sport · done · sha256:acd7621e62f7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Run the sport Playwright suite (at least the athlete/people/tabs/multi-crud specs) and confirm the
updated detail-rendering baselines are green without unrelated snapshot drift, the new multi-crud
spec is green, and the deployed portal behaves as phase 1 requires: the main athlete saves, related
change envelopes are accepted and sent, and secondary participation changes are not persisted.

- verify: `cd realm/blong-sport && blong-dev playwright` (or the affected specs) and
  `blong-dev lint` for the touched files

Sport Playwright multi-crud, athleteTabs and people specs pass; deployed handler persists main
record and ignores secondary participation writes.

### T-1308 — Share the athlete participation declaration with its handler

> _2026-12-18 · realm/blong-sport · done · sha256:898ad9f780d4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Add `realm/blong-sport/meta/model/sportAthleteDetails.ts` exporting
`sportAthleteDetails: IModelDetail[]` with
`{object: 'participation', keyField: 'participationId', foreignKey: 'athleteId'}`; import it in
`sportAthleteModel.ts` (`details: sportAthleteDetails`) and pass it from
`realm/blong-sport/adapter/db/sportAthlete{Get,Add,Edit}.ts` into the profile helpers. Keep the
table name and columns derived from the detail subject/object and injected `schema` context, with no
second list of table names in `profile.ts` (`@@D-1321`).

- verify:

  ```text
  cd realm/blong-sport && blong-dev lint --files meta/model/sportAthleteDetails.ts meta/model/sportAthleteModel.ts adapter/db/sportAthleteGet.ts adapter/db/sportAthleteAdd.ts adapter/db/sportAthleteEdit.ts
  ```

Added shared sportAthleteDetails module and wired handlers.

### T-1309 — Persist related change envelopes inside the profile transaction

> _2026-12-18 · realm/blong-sport · done · sha256:912ad6d4ea07_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Extend `realm/blong-sport/adapter/db/profile.ts` (or an injected library file beside it) so profile
create/update apply each declared related table's change envelope in one knex transaction with the
profile row write. Resolve each related detail (`subject`, `relatedObject`, `keyField`,
`foreignKey`) against the injected `schema[subject][relatedObject]` and verify the table exists,
`keyField` is a property, and `foreignKey` maps in `constraints.foreign` to
`${host.subject}.${host.object}.${host.keyField}`. For `added` rows ignore client key/FK, generate
keys from the column default marker (`ulid`/`uuid` via injected lib, encoded for `binary(16)`), set
`foreignKey` to the host key, and filter columns to table schema properties; for `edited` rows
require the key and update only rows matching key AND host FK (reject keys not owned by the host;
never change the FK); for `deleted` keys delete only rows matching key AND host FK. Reuse the
existing binary/date/wire conversions so returned rows match generic adapter encoding. `profileGet`
reads declared related tables as sibling arrays; other profile objects keep current behavior unless
they declare details.

- verify: `cd realm/blong-sport && blong-dev lint --files adapter/db/profile.ts`

Implemented and verified in group 2.

### T-1310 — Wire athlete add, edit and get to related persistence

> _2026-12-18 · realm/blong-sport · done · sha256:947c08b246f7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Pass the shared details and injected schema from `adapter/db/sportAthlete{Get,Add,Edit}.ts` into the
profile helpers; make `sportAthleteGet` return `{athlete, participation}` from the table (keeping
existing read-only `campaigns`, `conferrals` and `attachments` projections) and
`sportAthleteAdd`/`sportAthleteEdit` return the full aggregate after commit, including generated
keys and derived `personName`. Remove the phase-1 `if (object === 'athlete')` ignored-write branch
and hardcoded participation helper; keep `testAthlete.ts` flat person/profile behavior working.
Remove the manual athlete gateway overrides `gateway/sport/sportAthlete{Get,Add,Edit}.ts` so
generated validation applies; keep `sportAthleteRemove.ts` and the other profile overrides.

- verify: `cd realm/blong-sport && npm run typecheck`

Implemented and verified in group 2.

### T-1311 — Retire phase-1 manual athlete validation and memory test doubles

> _2026-12-18 · realm/blong-sport · done · sha256:74fa674d5f49_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Delete `realm/blong-sport/server/test/test/store.ts`, `testAthleteAdd.ts`, `testAthleteEdit.ts`,
`testAthleteGet.ts` and `realm/blong-sport/gateway/test/testAthlete{Add,Edit,Get}.ts`; remove any
imports or registrations that referenced them. Keep `test.multi.crud` wired in
`realm/blong-sport/index.ts`, rewrite its handler to call the real `sport.athlete.*` methods, and
update comments that describe phase-1 ignored writes or cite `@@D-1326` before the decision is
superseded.

- verify: `cd realm/blong-sport && npm run typecheck`

Implemented and verified in group 2.

### T-1312 — Prove real athlete persistence and generated validation in tap

> _2026-12-18 · realm/blong-sport · done · sha256:3711744e95d0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Rewrite `realm/blong-sport/server/test/test/testMultiCrud.ts` to exercise real
`sport.athlete.add/edit/get` handlers against the database and clean up created rows (build real
sport/competition/edition fixtures because participation foreign keys are now enforced). Cover: add
athlete with an added participation row returns generated `athleteId` and `participationId`, derived
`personName`, and host `athleteId`; get returns the row; edit with added, edited and deleted rows
returns and persists the aggregate; a malformed envelope (non-array `added`, unknown envelope key)
and an added row missing a required column (e.g. `sportId`) are refused by generated validation; an
edited or deleted key owned by another athlete is rejected or does not mutate that athlete's row; an
added row with a forged `athleteId` receives the host athlete id. Keep the `test.multi.crud` group
name and remove reliance on the deleted store.

- verify: `cd realm/blong-sport && blong-dev test`

Implemented and verified in group 2.

### T-1313 — Verify athlete persistence round trip through server tap tests

> _2026-12-18 · realm/blong-sport · done · sha256:53bb6503653e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Run the sport server tap suite (`test.athlete`, `test.multi.crud`, `test.scope`) and package
typecheck/lint. Fix generated-validation issues exposed by `test.athlete` (flat person fields,
optional add key, edit key) in the generator rather than reintroducing a manual override.

- verify: `cd realm/blong-sport && blong-dev test && npm run typecheck`

Implemented and verified in group 2.

### T-1314 — Assert persisted participation changes in the athlete Playwright spec

> _2026-12-18 · realm/blong-sport · done · sha256:cc4d200ea0e4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Extend `realm/blong-sport/test/multiCrud.play.ts` with an API helper (as `deletion.play.ts` uses) to
verify after saving from the Results tab that a fresh `sport.athlete.get` returns the added row with
a generated key and host `athleteId`, the edited row's new status, and no deleted key; after
creating an athlete with a participation row, verify the server-returned keys are shown and a fresh
get/reload shows the persisted row. Keep the existing envelope action capture assertions and update
screenshots/baselines only after inspecting the rendered change.

- verify: `cd realm/blong-sport && blong-dev playwright test/multiCrud.play.ts`

Playwright persistence assertions, snapshots inspected, portal round trip verified.

### T-1315 — Confirm unchanged athlete tabs and screenshots after persistence

> _2026-12-18 · realm/blong-sport · done · sha256:b9e91253ee65_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Run the multi-crud, athlete tabs, people and photo specs and inspect all baseline diffs. Expected
screenshot changes are limited to the multi-crud captures where persisted rows now appear after save
or post-create; update those with `--update-snapshots` using a single worker (the language baseline
trap `@@F-692`) and confirm unrelated snapshots are unchanged. Verify the dedicated-card fixture and
Results tab still render the related rows through the reused participation model.

- verify:

  ```text
  cd realm/blong-sport && blong-dev playwright test/multiCrud.play.ts test/athleteTabs.play.ts test/people.play.ts test/photo.play.ts
  ```

Playwright persistence assertions, snapshots inspected, portal round trip verified.

### T-1316 — Verify the portal persists and reloads athlete participation changes

> _2026-12-18 · realm/blong-sport · done · sha256:fe30fb0f0de4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Run the Playwright coverage and package lint after the spec changes; prove a fresh page load after
save shows added rows with server keys, edited statuses, and no deleted rows, while create-to-edit
still shows returned keys and derived name and all unrelated screenshots remain stable.

- verify:

  ```text
  cd realm/blong-sport && blong-dev playwright test/multiCrud.play.ts test/athleteTabs.play.ts test/people.play.ts test/photo.play.ts && blong-dev lint
  ```

Playwright persistence assertions, snapshots inspected, portal round trip verified.

### T-1318 — Supersede the phase-1 manual validation decision and retarget citations

> _2026-12-18 · realm/blong-sport · done · sha256:d333ef30b8ac_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

After phase 2 lands, close the phase-1 boundary decision (`@@D-1326`) with the new phase-2
persistence decision created by this plan as its successor
(`blong-dev memory close D-1326 --by <new-id> --note ...`). Retarget any remaining `@@D-1326`
references in source, docs or knowledge files to the active decision, ensure new
persistence/validation code cites the new decisions, and record any deferred party/profile
transaction work as a todo rather than leaving it implicit.

- verify: `blong-dev memory refs --dangling && blong-dev memory comply`

Superseded D-1326 with D-1338, retargeted docs, added deferred transaction todo.

### T-1333 — Turn on generated procedures for the athlete with participation, campaign and qualification

> _2026-12-18 · realm/blong-sport · done · sha256:f083c8c0ed52_

Extend `meta/model/sportAthleteDetails.ts` to declare `participation`, `campaign`
(`keyField: 'campaignId'`, `foreignKey: 'athleteId'`, `presentation: 'card'`, `tab: 'olympic'`) and
`qualification` (`keyField: 'qualificationId'`, `foreignKey: 'athleteId'`, default page/tab). Retire
the read-only `campaigns` inline property, the `profileGet` `campaigns` projection and the read-only
`olympicCard` so the Olympic tab renders the generated `details-campaign` card; leave `conferrals`
and `attachments` projections untouched. Set `storedProcedure: true` on `sportAthleteModel` and
commit the migration-generated `meta/model/_sport_athleteMultiCrud.sql` (athlete + three detail
tables). Update `adapter/db/profile.ts` (and its add/edit/get entry handlers as needed) so the
athlete table plus all three detail change envelopes use the generated procedure for
`get`/`add`/`edit`, while the party person call remains outside and the flat person+profile payload,
derived `personName`, generated keys and remaining read-only projections keep the phase-2 response
shape. Keep the phase-2 scoping and validation behavior and add/adjust tap assertions proving the
athlete path runs through the procedure for all three details.

- verify: `cd realm/blong-sport && blong-dev test "server/test/test/testMultiCrud.ts"`

Athlete details declare participation, campaign and qualification, retire the campaigns
projection/card, opt in with storedProcedure, track _sport_athleteMultiCrud.sql and route the
profile helper through the procedure; sport tap suite passed 26 tests.

### T-1335 — Verify the athlete portal round trip and existing suites stay green

> _2026-12-18 · realm/blong-sport · done · sha256:31175ccab907_

Extend `test/multiCrud.play.ts` to add/edit/delete campaign and qualification rows through the
generated detail UI and prove they persist across a fresh `get`/reload, alongside participation; run
the athlete tab/people/photo/olympic specs to confirm the procedure-backed profile persistence, the
replaced campaign detail UI and the new qualification tab render as expected. Update screenshots
only where the campaign/qualification UI change makes them stale, after inspecting them. Run the
touched packages' typecheck/lint/test commands and record any generated-file or screenshot change
after inspecting it.

- verify: `cd realm/blong-sport && blong-dev lint && blong-dev test`
- verify: `cd realm/blong-sport && blong-dev playwright "test/multiCrud.play.ts"`

Extended multiCrud.play.ts with campaign/qualification UI round trip and fixed empty date rows;
multiCrud.play.ts passed 12 tests, athleteTabs 16 (snapshot updated) and people/photo/olympic
passed.

### T-977 — Add the audit columns to the sport tables the registers write

> _2026-12-10 · realm/blong-sport · done · sha256:cb7ff78fa841_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

Nothing for the named classifiers (`sport_sport`, `sport_discipline`, `sport_cycle`, `sport_area`,
`sport_competition`, `sport_document`, `sport_award`): they are resource-backed and reuse
`core_resource`. `...type.audit('<object>')` on the person and organisation profiles (`athlete`,
`coach`, `specialist`, `federation`, `club`) and on the plain time-bound rows the seeds write
(`edition`, `participation`, `result`, `qualification`, `campaign`, `attachment`, `conferral`,
`coaching`, `support`, `affiliation`), which are not resource-backed. `sport` already documents that
server-managed fields must be nullable — this is the declaration that comment anticipates.

- verify: `cd realm/blong-sport && node --run ci-test`

Sport profile and plain time-bound tables declare type.audit; profile handlers and generated athlete
procedure stamp main and detail rows.

### T-1148 — Add report actions to the sport capability seed

> _2026-12-14 · realm/blong-sport · done · sha256:747ae1d0ec8e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `${subject}.${object}.report` for the 22 public sport models beside each model's `find` action
in `sportView`, `sportMaintain` and `sportManage` in
`realm/blong-sport/meta/db/accessAuthorizationMerge.yaml`, preserving the existing role map.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-sport`
- verify: `cd realm/blong-sport && node --run ci-test`

Added report actions for all 22 public sport models to sportView, sportMaintain and sportManage.

### T-1669 — Point the sport portal at the public configuration read

> _2026-12-27 · realm/blong-sport · done · sha256:d8c331b9d01b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Set `config.default.browser.config` in `realm/blong-sport/index.ts` to
`{databaseSource: 'core.config.public', publicRealms: ['ui', 'analytics']}`; the `default` block
merges into `release`, `k8s` and `upgrade`, so their `browser: {}` stays and inherits it. The suite
already carries `core`; the browser server half reaches the method by name through the handler proxy
(`@@D-1215`) and does not import `blong-core`. Assert in the sport tests that `browser.config.get`
answers a stored `analytics` or `ui` value over the rc/built value and never answers `core`, `sport`
or `login`; leave `core/blong-browser`'s own default empty so a suite that does not carry the store
makes no call.

- verify: `cd realm/blong-sport && blong-dev test` (a server test or an assertion in
  `test/config.play.ts`)

Sport config.default.browser.config points at core.config.public with publicRealms
`[ui, analytics]`; config.play proves stored analytics/ui override the served document and
core/sport/login stay absent.

### T-1673 — Prove a UI edit of the analytics account reaches the portal

> _2026-12-27 · realm/blong-sport · done · sha256:c8a008601c96_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Extend `realm/blong-sport/test/config.play.ts`: open Configuration, assert the Portal and Analytics
tabs are present, enter a valid `analytics.measurementId` (for example `G-PLAY123`) in the Analytics
tab, save through the editor, reload, and assert that `browser.config.get` answers the stored value,
the portal has the tag script (`script[data-blong-analytics="G-PLAY123"]`), and a realm not in
`publicRealms` (`core`, `sport`, `login`) is absent from the answer. Then clear the stored value,
save, reload and assert no tag is installed when no account is configured and that an rc value
returns as the fallback. Restore the store and the page state before the spec ends.

- verify: `cd realm/blong-sport && blong-dev playwright test/config.play.ts`

config.play.ts proves Analytics tab edit persists via core.config.edit, survives reload, installs
`script[data-blong-analytics]`, browser.config.get includes stored analytics and excludes
core/sport/login, clearing removes the tag, and store is restored.

### T-1674 — Prove a UI edit of the portal identity reaches the rendered shell

> _2026-12-27 · realm/blong-sport · done · sha256:a29122ee625e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

In the same spec (or a sibling `test/configUi.play.ts`), edit `ui.portal.portal.title` in the Portal
tab, save, reload and assert the portal renders the stored title (the welcome/menubar text read from
`portalSettings.title`) and `browser.config.get` answers it; change `theme` to another option and
assert the theme changes; clear the stored title and assert the rc or build-time title returns.
Restore both fields at the end.

- verify: `cd realm/blong-sport && blong-dev playwright test/config.play.ts`

config.play.ts proves Portal title and theme edits render after reload, browser.config.get answers
them, clearing returns the build-time title and default theme, and original store is restored.
