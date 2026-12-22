---
slug: bislama-blong-blong
title: Bislama blong Blong
authors: [kalinkrustev]
tags: [blong, design]
---

Vanuatu is the most language-dense country in the world: roughly 113 to 130 indigenous languages are
spread across 83 islands. The language they share is Bislama — an English-based creole born in the
Pacific trade and plantation era, and the national language since 1980. Nobody owns it, every island
speaks it, and it exists so that strangers can understand each other without either of them giving
up their own tongue.

Blong is named after one of Bislama's most versatile words, and its architecture follows the same
idea. The external systems a suite talks to are the islands: each speaks its own dialect — SQL,
Kafka, HTTP, TCP — and none of them is required to learn the framework's language. Inside the
boundary everything speaks one internal API, and the adapters translate at the shore.

_Bislama blong Blong_ is the Bislama of Blong — the common tongue that belongs to the framework's
components.

<!-- truncate -->

## A language built between islands

Bislama grew out of the contact language of mid-nineteenth-century whaling ships and shore stations
— "Beach-la-Mar", from _bêche-de-mer_, the sea cucumber the traders came for. It took its present
shape on the plantations of Queensland and Fiji in the 1860s–1890s, where Ni-Vanuatu recruited — and
often kidnapped — to work alongside labourers from other Pacific islands had no language in common.
They stabilized a pidgin with English words and Melanesian grammar: over 95% of its vocabulary is
English, while its grammar is organized entirely differently.

The workers took it home. Under the joint British and French administration that began in 1906 it
spread across the archipelago, picking up a few French loanwords and becoming the practical common
tongue. Independence leaders used it to campaign across island boundaries in the 1970s, and the 1980
constitution made it the national language beside English and French — a neutral choice that avoided
favouring either colonial language. Today it is the first language of about a tenth of Ni-Vanuatu,
mostly in Port Vila and Luganville, and the language of parliamentary debate, national radio and
public notices.

Two properties of Bislama matter to the parallel. It is **small** — a learner can hold a
conversation with a modest vocabulary and a handful of particles — and it is **shared by people who
keep their own languages**. For most of its history Bislama has been a second language; the island
languages stayed the languages of home.

## The islands are the external systems

A Blong suite is built the same way around its boundaries. Each external system is an island: a SQL
database with its dialect of tables and constraints, a Kafka broker with its topics and partitions,
a vendor's HTTP API, an HSM on a TCP socket. Hexagonal architecture says the business logic must not
know those languages, and Blong puts the common tongue where the logic lives: the internal API.

The internal API is the [backbone and Bislama](/docs/concepts/api) of the framework. It is what
every handler is named in, what orchestrators and adapters call each other with, and what the
gateway exposes. A handler's name is a semantic triple — `subjectObjectPredicate` — a singular
subject, a singular object and a present-tense predicate. The words come from the business domain
and the grammar around them is fixed and short: `get`, `find`, `add`, `edit`, `remove`, `merge` for
one record; `insert`, `update`, `delete` for many. A new handler invents no syntax; it picks a
subject, an object and one of the standard predicates from the grammar the
[naming concept](/docs/concepts/naming) describes.

```mermaid
flowchart LR
    O["orchestrator<br/>speaks the internal API"]
    A1["db adapter"]
    A2["kafka adapter"]
    A3["http adapter"]
    A4["tcp adapter"]
    DB["SQL database<br/>its dialect"]
    K["Kafka broker<br/>its topics"]
    H["vendor API<br/>its HTTP"]
    T["HSM<br/>its bytes"]
    O -- "realm.entity.predicate" --> A1
    O -- "realm.entity.predicate" --> A2
    O -- "realm.entity.predicate" --> A3
    O -- "realm.entity.predicate" --> A4
    A1 -- "its protocol" --> DB
    A2 -- "its protocol" --> K
    A3 -- "its protocol" --> H
    A4 -- "its protocol" --> T
    classDef nowrap white-space:nowrap
    class O,A1,A2,A3,A4,DB,K,H,T nowrap
```

The [adapter](/docs/concepts/adapter) is the translator at the shore. The `db` adapter turns
`agent.session.get` into a query; the `kafka` adapter turns a message into a handler call and back.
The rest of the suite never sees a protocol, and no layer is allowed to cross: an adapter reaches
exactly one system, and an orchestrator is the only place a sequence of calls belongs. When a
deployment splits a suite into [microservices](/docs/concepts/kustomize), the process boundary is
carried by JSON-RPC over the same internal API — the common tongue is also the wire — so moving from
a monolith to services is a deployment decision, not a rewrite.

## The sign at the gate

![A hand-painted Bislama warning sign on a dark green wall in front of palm fronds: TABU above YU NO KAM INSAED, a yellow PSS diamond, and Pacific Security Services contact details.](./yu-no-kam-insaed.jpg)

The sign is one of my favourites, and in four words it says what the boundary is for. This is
Bislama in its most essential form: English words, Bislama spelling. Easy to understand, just say it
aloud.

An external system is _tabu_ to the rest of a Blong suite. Business logic does not reach into a
database or a vendor's API, and one adapter does not reach into another adapter's island: the only
door onto each island is its adapter, and the only language spoken through that door on the inside
is the internal API. The sign is also a fair warning to new code: when a handler finds itself
wanting to _kam insaed_ an external system directly, what is being written is an adapter — or an
orchestrator that should call one.

## The words the framework borrowed

The framework's vocabulary comes from Bislama in more than its name. These are the words that name
pieces of it:

| Bislama  | In Bislama                                                                         | In Blong                                                                                  |
| -------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `blong`  | of, belonging to; the most frequent word in written Bislama                        | the framework; the internal API every component speaks                                    |
| `kukum`  | to cook                                                                            | the scaffolding API that turns recipes into handlers and realms                           |
| `lukaot` | look out                                                                           | the declared vocabulary of what a process reports — lines, errors, captures and decisions |
| `gogo`   | continued action: _hem i kukum kumala gogo_ — "he keeps on cooking sweet potatoes" | the runtime that loads, wires and keeps a suite running: `core/blong-gogo`                |

_Blong_ is ambiguous on purpose. In Bislama a noun phrase puts the thing before its owner — _nem
blong mi_ is "my name", literally "name of me" — so _Bislama blong Blong_ reads as "the Bislama of
Blong". The word it turns on, _blong_, marks belonging, origin, intention and material, which is why
it is the language's most frequent word and why the framework borrowed it.

_Gogo_ is the aspect marker for an action that keeps going: _hem i kukum kumala gogo_ is "he keeps
on cooking sweet potatoes". The [runtime package](/docs/rationale/wiring-pipeline) that loads a
suite, wires its layers and keeps the process serving earned the name.

## Where the parallel stops

There is a warning in Bislama's success. Its dominance in towns and media has contributed to the
decline of some of the smallest indigenous languages — the common tongue made the other languages
less necessary. The same trade-off exists in a framework with one internal API: a protocol's
richness reaches the inside only if somebody has modelled it as a triple, and once every component
speaks one language, a wrong word is a mistake that travels everywhere.

The answer in both places is the same: keep the common language small, and keep the local languages
close to home. Since 2012, early primary education in Vanuatu has brought Bislama and local
vernaculars into the classroom; in Blong the dialect stays in the adapter, the internal API stays a
triple and a short predicate list, and anything that cannot be said in it is said at the shore.

## Read more

- [API](/docs/concepts/api) — the internal API and the other API concepts
- [Naming](/docs/concepts/naming) — why the triple is the API
- [Adapter](/docs/concepts/adapter) — what may cross the boundary and what may not
- [Glossary](/docs/concepts/glossary) — Bislama, gogo, kukum, lukaot and the rest of the vocabulary
- [kukum](/docs/concepts/kukum) and [lukaot](/docs/concepts/lukaot) — two of the words in detail
