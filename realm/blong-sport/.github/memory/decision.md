# Decisions — realm/blong-sport

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-sport`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-595 — sport: profile tables share the party PK

> _2026-10-23 · realm/blong-sport · active · sha256:a3af924cb895_

One human is one core.resource. sport.athlete, sport.coach and sport.specialist use
party.person.personId as their own primary key, so a person holding two roles has two profile rows
and one resource. The cost is that the generic CRUD cannot read or write the person half, so find,
get, add and edit for the five profile tables are custom handlers over two library functions.

### D-596 — sport: person fields flattened into the profile payload

> _2026-10-23 · realm/blong-sport · active · sha256:cabba936f149_

The athlete, coach, specialist, federation and club models bind one flat master object, so the
person or organisation fields are projected into the profile payload as athlete.firstName and
written back by the profile handler. A nested non-detail object has no persistence in the model
system, which is why the fields are not nested.

### D-597 — sport: competition series and edition are separate tables

> _2026-10-23 · realm/blong-sport · active · sha256:69f7dc4325f6_

rules.md requires the type of a sports event and its specific edition to be distinguished and each
edition registered separately. The named recurring competition is sport.competition and a resource;
sport.edition is the time-bound row with year, dates, host and venue. The object is named
competition rather than event because event reads as a log or platform event in the runtime, and the
same type and instance shape then covers award and conferral.

### D-598 — sport: award and conferral are two objects

> _2026-10-23 · realm/blong-sport · active · sha256:735b0cbb2518_

model.md chapter 13 describes one award object, while rules.md requires the award type and a
specific conferral to be separate records. sport.award is the named reusable type with category,
level and conferring body; sport.conferral is the time-bound instance with recipient, date, basis,
document and status. One table would repeat the type attributes on every conferral and break the
single entry rule the model rests on; the cost is one extra model page and one dropdown.

### D-599 — sport: document tables stay generic

> _2026-10-23 · realm/blong-sport · active · sha256:76a3b5c7390c_

sport.document and sport.attachment carry no sport specific columns and no sport foreign key to the
document, because they are expected to move into a blong-document realm that is reusable beside
blong-party. Sport only keeps the single document foreign keys on result, qualification, edition and
conferral.

### D-600 — sport: relationship periods are their own models

> _2026-10-23 · realm/blong-sport · active · sha256:a21d7779e3bd_

Coaching, support and affiliation periods are edited as their own list pages with athlete, coach and
organisation dropdowns rather than as pivot grids on the athlete page. No realm in the repository
exercises the edge pivot yet, and a list page is honest about what the tables hold.

### D-601 — sport: party.person gains three identity columns

> _2026-10-23 · realm/blong-sport · active · sha256:4fda77636479_

The model needs the international spelling of the name, the citizenship and a photograph for all
three person roles, so party.person gains internationalName, citizenship and photoUrl. They belong
to the person, not to a role, and the party realm is the only place that keeps them single.

### D-602 — sport: party person label becomes the full name

> _2026-10-23 · realm/blong-sport · active · sha256:1a09fe517fd9_

party.person gains a personName column filled with the full name and resource.nameColumn points at
it, so every dropdown and every ACL target shows a full name instead of a surname. There is no
backwards compatibility requirement, so seeds, fixtures and the party screenshots move with the
change. A dev database that already holds persons may need the column added before the sync accepts
it.

### D-603 — sport: classification values are enums, not tables

> _2026-10-23 · realm/blong-sport · active · sha256:024b0411b26a_

Competition kind, result kind and document type are controlled values declared as widget options,
not classifier tables. Every object name in the runtime is a single word, and these value sets are
short and closed; the columns stay strings so a table can replace the enum later without a
migration.

### D-604 — sport: no fine-grained RBAC in the POC

> _2026-10-23 · realm/blong-sport · active · sha256:cddeffcb2248_

The POC declares a permission on every model but seeds no roles, capabilities or actions, and the
dev Admin role holds every action. Fine grained capabilities are deferred until the entity set is
stable.

### D-605 — sport: per-cycle athlete row is called campaign

> _2026-10-23 · realm/blong-sport · active · sha256:87b9f08a80e4_

The Olympic status and development group of model.md holds one row per athlete per Olympic cycle.
The table is sport.campaign with athleteId, cycleId, olympicStatus, the BOC programme flag, the
Olympic result and the rating fields; campaign reads as the athlete campaign for a cycle rather than
a duplicate of participation.

### D-606 — sport: qualification and quota are one table for now

> _2026-10-23 · realm/blong-sport · active · sha256:c484d087fb35_

rules.md wants separate records for the qualification achievement, the Olympic quota and the
confirmed right of participation, while model.md describes one object. The POC keeps one
sport.qualification table with quota columns, confirmed with the owner on 2026-10-23, and the quota
card in the model carries a TBD label until the split is decided.

### D-608 — Cards default to half width, tables opt into col-12

> _2026-10-23 · realm/blong-sport · active · sha256:ad839619e272_

Deck resolves a column as firstCard.config.className with the fallback col-12 xl:col-6, in both the
flat grid and the tab content, so two cards share a row on xl and a model overrides the width by
declaring className on the card. Every sport model therefore declares no className except the
child-list cards (the athlete results, Olympic status, awards and documents lists and the
competition editions list), which carry col-12 because a table needs the full row.

### D-609 — Lossless webp is 76 percent larger here, so PNG stays

> _2026-10-23 · realm/blong-sport · active · sha256:a4381b65ffa0_

The trial was confounded at first: the total stayed near 15 MB only because two changes cancelled.
Pruning the duplicate captures removed about 7 MB and switching to lossless webp added about 7 MB
back. Measured on the identical capture set, 175 pictures of this UI cost 8847259 bytes as PNG and
15641066 as WebP, so webp is 76 percent larger: lossless webp wins on photographs and loses on the
flat, text-heavy editor screens this realm photographs. The format stays a parameter of the model
helpers and test/sportPlay.ts names it, so the realm runs webp as an explicit trial until the owner
calls it; the recommendation is PNG.

### D-610 — A model names the layout its Open page renders

> _2026-10-23 · realm/blong-sport · active · sha256:a87d3f6aa5d8_

The generated Open page asked the editor for the layout named edit, so a model that declared its
tabs under editThumbIndex never showed them: the page came out as the flat grid. IModelSpec gains
openLayout (default edit) and withDefaults carries it into the resolved spec, which
subjectObjectOpen passes to the editor. The athlete declares openLayout editThumbIndex and keeps
edit flat, because the Playwright create helper fills every field in one pass and cannot walk tabs.

### D-611 — The athlete editor is tabbed on the create page too

> _2026-10-23 · realm/blong-sport · active · sha256:d66258ae4b7f_

The reviewer saw the athlete editor with tabs on the open page and without them on the create page,
because the create page resolved the flat `edit` grid while the open page asked for a separate
tabbed layout through `openLayout`. Two shapes for one page is a defect in the model, not in the
capture, so `edit` is now the six-tab thumb index and `editSplit` stays as the grid variant. The
cost is that the Playwright create helper must reach fields on tabs that are not mounted yet;
`fillFields` walks the thumb index until the field appears, which keeps one `fields` map able to
span several tabs.

### D-623 — The sport browse shots picture the row their spec created

> _2026-10-25 · realm/blong-sport · active · sha256:5064ef768fe0_

The competition and campaign browse shots now run _after_ the create test of the same file and
filter to what it wrote (`searchText: competitionName` / `'ENT-PLAY-OL rating body'`), because
neither table has a seeded row to point at. Before that they were unfiltered, so the baseline was a
picture of whatever the database happened to hold: `sport-competition-browse` carried four
accumulated `ENT-PLAY-CO-…` rows and `sport-campaign-browse` a stale `ENT-PLAY-OL-593990 Athlete`
row, while the CI runner's fresh database produced `No rows.` for the competition shot and a row
from a spec file that happened to run alongside for the campaign one. That is the same trap T-148
records for the marine lists, and the fix is the one `athleteTabs.play.ts` already used in this
realm: photograph the spec's own record, filtered, rather than "the first page of whatever exists".

The filter has to name a stored string column, not a joined label: the search runs over the object's
string properties, so `ratingOrganisationName` narrows the campaign table while the athlete label
shown in it (`ENT-PLAY-OL Athlete`) would not match at all. The cost is a search box that reads
`ENT-PLAY-CP Competition` in an otherwise product-looking picture; the alternative is seeding a
competition and a campaign (the campaign needs an athlete, which is a party person) into a demo
realm whose reference data is deliberately small.

T-412 finished the sweep: federation (`organisations.play.ts`) and coaching and support
(`relationships.play.ts`) had the same shape — browse declared before the create, no seed, so the
baseline was an empty table hiding every column the model declares. All three now create first and
filter by the row's own text (`legalName`, `basisNote`). Five browse shots in this realm follow the
rule; a new spec should start from it rather than from "browse, then create".

### D-637 — The sport deployment entry is the existing index.ts

> _2026-10-27 · realm/blong-sport · active · sha256:e359ef3a5cc2_

index.ts is already the standalone server bootstrap. The loader skips the testRealm child under
release because no testRealm config block is merged into that intent, so the test runner does not
load and no test package is needed in the artifact. A deploy.ts would duplicate the children and the
config for no gain. The suite settings (kustomize.deploy, release, k8s and upgrade) go into
index.ts, and the artifact entry is /opt/deploy/suite/realm/blong-sport/index.ts.

### D-638 — Sport runs as a monolith against the dev cluster external MySQL

> _2026-10-27 · realm/blong-sport · active · sha256:36171644e5c5_

The first deployment is one process (profile monolith) in namespace blong-sport, with the realm
declared as a service and the portal served by that single process. The database is the dev
cluster's existing mysql.blong-integration Service, reached through an ExternalName alias named db,
with a dedicated blong-sport schema and a dedicated blong-sport MySQL user granted all rights on it.
The database must exist before the process connects: MySQL answers Unknown database 'blong-sport'
when the connection names a schema nobody created, and the migration Job fails before it can create
anything. The init script therefore creates the database, the user and the grant, and the same
statements ran once on the running MySQL; the earlier assumption that the seed or migration job
creates the database was wrong. Generating a MySQL through kustomize would add a second database
workload to the dev cluster for one suite.

### D-674 — The story leaves its callouts where the solver put them

> _2026-10-29 · realm/blong-sport · active · sha256:006a8d501aeb_

Asked to move and resize the story callouts the way the capture has them, I tried three
arrangements: fixed deltas, deltas scaled to the box, and a target read from the anchor at run time.
All of them made the rendering worse, because at the article width the browse page has no free space
to move a box into: every attempt pushed one to the viewport edge or clamped it to the minimum size.
The smaller default (212x128 at 0.72rem) is what actually removes the clutter the request was about,
so the story keeps the solver placement and the arrangement code is gone rather than left
half-tuned. What did survive: a callout now carries data-feedback-target, and useDrag tolerates a
synthetic pointer whose capture cannot be taken, both of which let a story or a test take hold of
one box.

### D-780 — The sport menu is split classifiers, registry, competition

> _2026-11-06 · realm/blong-sport · active · sha256:37d42769061a_

Twenty-three generated pages in one Sport menu did not fit a laptop screen, so the realm now says
where each page belongs. The classifiers are sport, discipline, category, cycle, area, document and
award: each is reference data a form picks from, so they sit under the shared Classifiers root in a
Sport submenu. The registry pages (federation, club, athlete, coach, specialist and affiliation,
which links a person to an organisation) form a Registry group, and the remaining ten competition
and record pages stay in the realm's own Sport group. Document and award are borderline — both are
records with their own pages — and they were classified by use: a form picks a document eight times
and an award once, and neither is browsed as a work queue. Competition, edition, participation and
result stay in Sport because they are the register itself. Registry is ordered the way the register
is read — federations, clubs, athletes, coaches, specialists, affiliations — through the model's
menu.order rather than by sorting titles; every other group names no order and is therefore
alphabetical. The new group titles were added to the Bulgarian label seed so the menu is translated
like the rest.

### D-786 — Profile removal cascades the profile row and the party row

> _2026-11-06 · realm/blong-sport · active · sha256:b15dbaa43331_

Removing a profile now runs both halves through the generic remove with cascade: true. The profile
row goes first (with cascadeResource false, so the conferrals a person carries are left alone while
a sibling role still holds the person), then the party row behind it goes only when no sibling
profile holds the id. The cascade walks the foreign keys from INFORMATION_SCHEMA, so the sport rows
that point at the profile (participations, campaigns, qualifications, support, coaching) and the
rows that point at the person's core_resource (conferrals, attachments, affiliations) are removed
deepest first, and the party resource row goes last. Before this, a delete refused on the conferral
foreign key, and the eleven test runs recorded in T-613 left orphan party and resource rows behind.

### D-787 — disciplineSex: empty means both sexes, mixed one event

> _2026-11-07 · realm/blong-sport · active · sha256:474127fd60bd_

The classifier carries sex in two places, and the discipline is the only classifier under a sport:
the category table is gone, so a weight class, an apparatus and a distance are disciplines of their
own. sport.discipline.disciplineSex is nullable, and empty means the two sexes contest the
discipline in their own events, which is what 100 m Freestyle and the 100 m are. male and female
mark an event that exists for one sex only, so a boxing class or Women Rhythmic All-Around says so
in its name and in this column. mixed is reserved for the events the two sexes contest together and
no longer means "both sexes take part": Mixed 4 x 400 m Relay, Mixed Dressage Team, Table Tennis
Mixed Doubles, Mixed Golf Team. A sport-level sportSex is derived only when every event of the sport
is one sex, which no LA28 sport is, so all 36 seeded sports leave it empty.

The two readings differ where a naming rule would otherwise guess. A discipline is one row because
the picker would otherwise repeat a sport the register names once, and because a category would have
carried nothing but the sex. The cost is that a both-sexes event and a one-sex event now look alike
in a browse unless the column is shown, which is why disciplineSex is a browse column and a title.
Renaming a both-sexes event to say so was rejected: the event is the same event for men and women,
and a name is the register's, not the classifier's.

### D-788 — The classifier and register seeds are handler-backed and resolve names

> _2026-11-07 · realm/blong-sport · active · sha256:8414526c7659_

The classifier and the register are seeded by two handler-backed assets, not by the generic
per-table merge. The generic merge writes one table per file and names a resource by its own label,
so it cannot say which sport a discipline belongs to, and the task asked for two files (classifiers,
data) while the framework dispatches one file per method. sport.nomenclature.merge writes the sport,
discipline and category tables from one payload; sport.register.merge writes a federation or a club
(a party organisation plus its profile row) and an athlete or a coach (a party person plus a profile
row). Both resolve every reference by name and then delegate the actual row write to the generic
merge of the same adapter, so the resource, its type and its label are created exactly as a plain
seed creates them. The translations stay in bg-coreTranslationSeed.yaml: it is the mechanism the
i18n collector, the Playwright harvest and the page that reads them already use, so folding them
into the classifier file would have meant two sources for one dictionary.

### D-789 — The pickers cascade through parent keys on the dropdown answer

> _2026-11-07 · realm/blong-sport · active · sha256:6e769091033d_

The three reference pickers cascade sport to discipline, and the cascade is carried by the dropdown
answer, not by the widget. sport.dropdown.list returns the option list the base adapter built —
label translated in the caller's language, record-level ACL applied — and attaches each row's parent
key to it (sportId on a discipline), because rebuilding the list in the realm would have meant
repeating the translation join and the ACL filter. A form declares the narrowing as parent:
'competition.sportId' — the path the form stores the field under, which is what the widget watches —
and the option is matched under the field's own name, sportId, because that is the key the answer
carries (@@D-875). optionsFilter: {disciplineId: 'disciplineId'} is the explicit form for an option
that carries the key under another name. An empty parent field leaves the list whole, so the first
pick is never blocked.

### D-791 — Seeds are short tables and the handler derives the rest

> _2026-11-07 · realm/blong-sport · active · sha256:4f5f5e1e74fd_

The seeds are the realm's demonstration of the data, and a data dump is what they looked like: every
row repeated the source, the status, the kind and the sport prefix on every discipline name. They
are now written the way a reader wants them, one record per line, and the handlers supply what a
rule can supply. A discipline block is keyed by its sport and one name per line, a sport list and a
register list are padded ascii tables with a header row, and a single record can be a line of key:
value pairs. The parser is seedRow.ts, which reads a string, an array or a map; a bare segment is
the name, an empty cell is a value the file does not state, and a comment or a blank line is
nothing.

Two vocabularies keep the lines short. The nomenclature handler derives the resource label and the
international name from the name, defaults the kind to olympic or individual, the status to active,
the source to LA28 programme and the sex from a Men or Women token anywhere in the name, and derives
a sport's sex only when every one of its events is one sex. The register handler reads the
register's own words: eik, register, site, member, duty, born, sex, short, status, from and to,
splits a person name into first, middle and last, defaults nationality BUL and citizenship
Българско, and builds the club note from the federation it is a member of.

The explicit form survives on purpose: a map carrying the real column names is recognised by its
camelCase key and passed through, and any short key it also carries wins over the derived value.
That is what lets a file grow a column without touching the handler, and what keeps a seed readable
when the register's column is the odd one. The rule that separates the two is the repository's own:
every column of these tables is two words, so a key without a capital after its first character is
an input the handler has already spent. profile() is what enforces it, and it is also what stops eik
leaking into a profile insert as an unknown column.

### D-792 — Sport's logo is the committee's own lockup, with a separate toolbar mark

> _2026-11-07 · realm/blong-sport · active · sha256:83625775676d_

The sport suite's mark is now the Bulgarian Olympic Committee's own lockup, extracted from
`plans/sport/Logo BOC_BG.pdf` (Adobe Illustrator, one page, 98.603 x 175.058 pt) into
`realm/blong-sport/public/sport-logo.svg`. The PDF carries no text object and no raster: the lion,
the bowl, the rings and the committee's name are all outlined paths filled from two separations
(PANTONE 426 CVC at tint 1, which the tint function resolves to CMYK 0/0/0/1, and Gold, CMYK
0/0.2/0.6/0.2) plus four CMYK ring colours. The conversion walks the content stream — m, l, c, h, f,
k, cs, scn, q, Q over a FlateDecode stream of about 29 KB — and writes one path per fill, with the
colours sampled from a 4x render rather than converted naively: `#D1AB66` gold, and the Olympic
palette `#0080C8`, `#EE324E`, `#00A550`, `#FBB130`. That is why the file is not redrawn by hand: a
re-export from the source vector is the only thing that keeps the crest right at any size.

Black is written `#000000`, not the `#221F1F` a renderer produces for CMYK 0/0/0/1. The sampled
value was a colour-management artefact — a rich black that reads as warm dark grey — and it made the
bowl, the black ring and the wordmark look muddy beside the pure black of the app's own text. The
logo is drawn on a dark surface, and a mark that is not the same black as the type around it looks
like a printing error rather than a shadow.

The logo carries the committee's name under the emblem, and the menubar's brand slot is 28px tall,
so the lockup is 16px wide there and the name is a smudge. The brand therefore names two files:
`logoUrl` is the whole lockup, drawn on the login screen and in the portal's empty state, and
`markUrl` — the same file with the two wordmark paths dropped, viewBox `0 0 98.603 155.058` — is
what the menubar draws. `IPortalBrand.markUrl` exists for exactly this: a logo that is not a mark.

A portrait lockup also needs a height of its own: at the empty state's default 8rem this one is
189px wide against the 320px a square mark would take, so the crest reads small in whitespace built
to hold it. `IPortalBrand.logoHeight` (and `markHeight` for the bar) lets the suite answer with a
length, and the sport realm asks for `24rem` — three times the default. Naming a height also lifts
the 40vh guard the default carries, because a suite that has done the arithmetic should not be
overruled by a cap meant for an unbounded file.

This supersedes the earlier decision to ship a neutral torch instead of the rings, which was taken
because the rings are a protected mark and the file had no owner; the committee's own artwork now
does, so the placeholder goes.

### D-859 — The document register deletes with a prompt, not a refusal

> _2026-11-15 · realm/blong-sport · active · sha256:8818c6326d2e_

`sport.document` was the one register that declared `deletion: {mode: 'block'}`, and the reasoning
was sound in general — a document is pointed at by the attachments filed against it, and a delete
that silently took them with it would be a delete the operator did not ask for (`@@D-784`). What it
cost was the one thing a register needs: it could not be tidied. `block` never asks, so the browse
toolbar's delete refused every attempt with a count, and a record created in error stayed for good.
So the model declares `prompt`: the same scan runs, the same counts are the dialog's message, and
the operator answers — which is also the mode every other non-cascading model in the realm uses.

Two captures moved with it, and both were made independent of history rather than re-pinned in
place: the register's browse page is pictured after the file's own cleanup has emptied it, and the
delete dialog is pictured by the spec that creates the record it deletes (`@@T-683`). A picture of
"however many rows a previous run left" is not a baseline — it is a snapshot of a developer's
database.

### D-932 — The sport classification speaks of gender

> _2026-11-20 · realm/blong-sport · active · sha256:265ff7adb640_

The classification in `realm/blong-sport` says **gender**, not sex: `sportGender`,
`disciplineGender`, the `seedGender` helper, the field titles and the prose around them. The values
are unchanged (`male`, `female`, `mixed`), so the rename is vocabulary only — a column, a helper and
a title — and the seeds regenerate what the old name held.

### D-1051 — The full name is a display widget composed from the name parts

> _2026-11-30 · realm/blong-sport · active · sha256:5bb5de98a54b_

The person's full name is a `display` widget and is never typed: the profile handler composes it
from first, middle and last on create, and now also on edit whenever the form sent any of the parts,
because the page sends back the value it loaded and that value goes stale the moment a part changes.
The name therefore reads as a fact under the photograph, and a record that is not saved yet shows no
name at all rather than an empty box that looks like it wants typing.

### D-1145 — The wiped photoUrl values were restored from the binlog before images

> _2026-12-10 · realm/blong-sport · active · sha256:8509123639b2_

The photoUrl values wiped by the 2026-12-04 13:21:53 register merge were restored from the MySQL
row-based binlog rather than from a backup: binlog_row_image is FULL, so every party_person UPDATE
carries a before image, and binlog.000014 held the wipe with the old blob URL on all ten rows. The
upload bindings were confirmed in binlog.000013, where each party.person.edit sets a NULL photoUrl
to a `blob://party/<key>` on 2026-11-30 between 15:03 and 15:18. The mapping restored was, as
personId hex to blob key in namespace party: 295aeda5 02724930 adce6909 6bafb9fb to 69756f65;
012774cf 61d144b7 91080053 734a5005 to 144d6156; 6f8e8d16 f75b4909 95e1d5a5 be691d6d to a61efd43;
7c12a47f f3dc43ef af5cc917 2c97a7c0 to c1554f5d; 0237a01c e8104c2a a3ce609f e0c183f2 to a36490f0;
54a50eef b1e84350 99c302d3 9748ab9f to 49a51d66; 2455f761 ed2845a8 b567e385 7d1056e5 to 239fce85;
1cd2edc8 50774f7a 8ed8c4c5 47dc3b95 to 9a7527d1; 01103042 c8b0443c 9fc0f8fa 6385ba69 to 6fc78334;
5264e29b 5df542e4 a2d45a76 075ad3f2 to 7e19be18. Two more images uploaded on 2026-11-30 (keys
a19507ed and fc5fcd46) were never bound to a row — no UPDATE in any retained binlog ever set them —
so nothing was lost when the merge ran. The blobs themselves were never touched; they stay in the
party namespace of the blob-storage claim.

### D-1222 — The browser realm joins the released artifact as a runtime dependency

> _2026-12-12 · realm/blong-sport · active · sha256:a18662116816_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

A suite that serves `browser.config.get` loads `@feasibleone/blong-browser/server.ts` in its
process, and `rush deploy` ships dependencies rather than dev dependencies — so the package moves
from `devDependencies` to `dependencies` in the suite that turns the channel on. The browser bundle
is unaffected: vite bundles it either way.

### D-1321 — The main model's standard get/add/edit actions carry the envelope

> _2026-12-18 · realm/blong-sport · active · sha256:0db205553252_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

No separate `multiGet`/`multiAdd`/`multiEdit` methods are introduced. The model's existing
`methods.get/add/edit` (and permissions, gateway routes and page factories) stay in place; phase 2
specializes the handlers behind those names and generates their validation from the model, and phase
3 backs them with the generated procedure. The model declaration is the single list of tables
involved.

### D-1337 — The model's detail declaration is shared with the athlete handler

> _2026-12-18 · realm/blong-sport · active · sha256:589a0e0cc5b2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Move the athlete `details` array to a pure `realm/blong-sport/meta/model/sportAthleteDetails.ts`
module exporting `sportAthleteDetails: IModelDetail[]`, imported by both `sportAthleteModel.ts` and
the athlete db handlers/profiling helper. The related table name and columns are derived from the
detail's subject/object and the injected `schema` context, keeping the model declaration the single
list of tables (`@@D-1321`). A runtime model lookup is rejected because it adds a cross-namespace
call per save when the declaration is static source metadata.

### D-1339 — The server owns the foreign key, row scope and missing keys for related rows

> _2026-12-18 · realm/blong-sport · active · sha256:31916a96edee_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Related payloads are filtered to the table schema's declared properties; `added` rows ignore
client-supplied key/FK values, generate the key from the column's schema default marker
(`ulid`/`uuid`, encoded for `binary(16)`) and set `foreignKey` to the host key; `edited` rows
require their key and update only rows matching key AND host FK, rejecting a key not owned by the
host and never moving the FK; `deleted` keys delete only rows matching key AND host FK. This keeps
the hidden FK server-owned and prevents one host's save from mutating another host's child rows; a
client cannot forge ownership or cross-host deletes.

### D-1341 — Real integration tests replace the in-memory multi-crud contract double

> _2026-12-18 · realm/blong-sport · active · sha256:53c5f490113b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Delete the phase-1 in-memory `store.ts`, `testAthlete{Add,Edit,Get}.ts` and their manual gateway
validations, and rewrite `test.multi.crud` against the real `sport.athlete.*` handlers and database.
Keeping a parallel in-memory implementation would let the real handlers drift while the tap test
still passes; the real tap and Playwright coverage replaces it with the same assertions plus
scoping, transaction and cleanup checks.

### D-1342 — Profile add/edit keep the flat main response shape while related arrays come from the database

> _2026-12-18 · realm/blong-sport · active · sha256:734a71de207c_

`profileCreate`/`profileUpdate` keep returning the phase-1 flat
`{[object]: {...party, ...own, [key]: id}}` main shape, with the declared related arrays read from
the database after commit. Returning the full `profileQuery` row instead changed the People
create/edit saved screenshots because the extra nullable columns altered the form's dirty state,
while the aggregate contract only needs generated keys, derived `personName` and the related rows.
The response stays in step with the fresh `get` for related rows and generated identities.

### D-1353 — The athlete uses the procedure for participation, campaign and qualification details

> _2026-12-18 · realm/blong-sport · active · sha256:ae8dac833dd9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

`sportAthleteDetails` declares `participation`, `campaign` and `qualification`; every detail
resolves to a ULID-keyed sport table whose FK `athleteId` targets `sport.athlete.athleteId`.
`sportAthleteModel` sets `storedProcedure: true`, producing the tracked
`meta/model/_sport_athleteMultiCrud.sql` with four involved tables (athlete, then the three details
in declaration order). The profile helper keeps splitting party person fields and calling the party
handler as today, then calls the generated procedure for the `sport_athlete` row plus the three
detail envelopes on add/edit and for get, merging party columns, derived `personName` and the
remaining read-only projections (`conferrals`, `attachments`) so the phase-2 response shape stays
intact. The party call remaining outside the procedure is the accepted phase-2 boundary
(`@@D-1338`).

### D-1354 — The editable campaign detail replaces the read-only campaigns projection and card

> _2026-12-18 · realm/blong-sport · active · sha256:8d82c625790c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

The athlete model and `profileGet` currently project `campaigns` read-only from `sport_campaign` and
render it in the read-only `olympicCard`. Declaring `campaign` as a related detail makes it editable
with the related model's schema/cards through the standard change envelope, so the plural
`campaigns` inline property, read-only projection and `olympicCard` are retired to avoid two
representations of the same rows. The `campaign` detail uses `presentation: 'card'` in the existing
`olympic` tab; `qualification` gets the default generated detail page/tab. The `conferrals` and
`attachments` projections stay read-only because their FK columns target a resource id rather than
the athlete key and are out of this phase's single-FK detail contract.

### D-1338 — The athlete handler applies related changes in one transaction beside the profile write

> _2026-12-18 · realm/blong-sport · active · sha256:48cfe28d348a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

`profileCreate`/`profileUpdate` wrap the profile row write and all related inserts/updates/deletes
in one knex transaction so a failed related write cannot leave the profile half-applied. The party
half stays the existing `partyPersonAdd`/`partyPersonEdit` handler-proxy call with its own
transaction (the party realm owns the resource and validation); the remaining cross-realm gap (an
orphan party row if the profile transaction then fails) is an accepted, documented constraint of
this phase, not a reason to duplicate party logic. Generic stored-procedure transactions are phase 3
(`@@D-1363`).

### D-1340 — Phase 2 stays specialized to the athlete profile

> _2026-12-18 · realm/blong-sport · active · sha256:4a9bb4a5b29b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

The persistence work lives in the sport profile handler and is proven with
`sport.athlete`/`sport.participation`; it does not extend `adapter.knex` generic CRUD to envelopes
or emit MySQL stored procedures. Other shared-PK profile manual gateway overrides (`coach`,
`specialist`, `club`, `federation`) stay as they are because those models declare no related
details; the generated validation capability is general, the persistence specialization is the
phase-2 scope. Phase 3 implements this handoff (`@@D-1363`).

### D-1414 — The profile helper shares payload preparation with the generic adapter

> _2026-12-20 · realm/blong-sport · active · sha256:eae6908bffa8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Two implementations of key generation, binary/date normalisation and envelope filtering will drift.
Extract the common preparation and result assembly so the profile path and the generic `exec` path
feed the same procedure contract.

### D-1448 — Profile handler validates added detail rows and maps procedure failures to typed errors

> _2026-12-20 · realm/blong-sport · active · sha256:b59c175c7752_

The profile handler validates an added related row against the table schema's required columns
before building the procedure payload, and names the missing column in a typed sport.invalidDetail
error. It maps a procedure failure row to the typed knex.procedure error the generic adapter already
throws, so expected rejections can be declared with $meta.expect. This mirrors the generated gateway
validation on the in-process handler path and keeps raw MySQL column errors out of the log and the
caller response.

## Superseded

### D-735 — Sport's logo is a neutral torch mark, not the Olympic rings

> _2026-11-02 · realm/blong-sport · superseded · sha256:296310639ce3_

The brief asked for the Olympic rings as the sport suite's logo, and the mark shipped is a neutral
one instead: a flame flanked by two laurel branches in `realm/blong-sport/public/sport-logo.svg`.
The rings are a protected mark (IOC/NOC territory) and a repository that redistributes the file in
every deployment artifact is the wrong place to test that. The colouring keeps the Olympic palette
so the suite still reads as sport. Swap the file, and nothing else, when an approved asset exists:
`ui.portal.portal.brand.logoUrl` names it by path and no code knows what the mark is.

Superseded by `D-792`.

The committee's own artwork is now the source, and the mark is a separate file.

### D-1326 — Phase 1 uses test handlers and manual gateway validation; sport ignores secondary writes

> _2026-12-18 · realm/blong-sport · superseded · sha256:88a36ca0d151_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

The deployed `sport.athlete.add/edit` handlers accept the aggregate envelope and continue to persist
only the athlete/person; `sport.athlete.get` returns current participation rows under
`participation` so the page loads them. Test-only handlers under `realm/blong-sport/server/test/`
implement the full contract in memory, including generated keys and derived values, for tap
coverage. The athlete gateway validations are manual in phase 1 and are replaced by model-generated
validation in phase 2.

Superseded by `D-1338`.

Phase 2 persists related rows and generates validation from the model declaration and table schemas;
D-1338 is the phase-2 persistence decision.
