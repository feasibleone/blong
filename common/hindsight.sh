#!/usr/bin/env bash
#
# The Hindsight memory server behind `blong-dev memory search`.
#
# The markdown tree is the source of truth and the bank is a derived index, so this
# can be deleted and rebuilt at any time with `blong-dev memory index --semantic`.
# The bank holds three streams — the memory entries, the documentation pages and the
# agent skills — and they are embedded by the same settings, which is why the model is
# chosen here, once, rather than per query.
#
# Nothing is baked in: the Ollama host, the model names, the ports and the volume all
# take an environment override, so the same script runs against a local Ollama, a LAN
# host, or with no Ollama at all. The defaults assume a local Ollama and the built-in
# embedding model — the configuration the numbers below were measured with.
#
# `EMBED_MODEL` selects the embedding model: `local` (the image's built-in
# `BAAI/bge-small-en-v1.5`, 384 wide, no Ollama involved) or any embedding model the
# Ollama host serves (`nomic-embed-text` 768, `mxbai-embed-large` 1024). It is measured
# against the same corpus by `plans/memory-index/eval/`; see
# `plans/memory-index/embedding-model-comparison.md` for the numbers that decided it.
#
# Measured on the 591 entries the tree held at the time: the three candidates rank every
# benchmark query identically while the reranker runs, so the built-in `local` model is
# the default on purpose (D-336).
#
# Two things to know before changing the embedding model:
#
#   * Hindsight has no `ollama` embeddings provider. Ollama is reached through its
#     OpenAI-compatible endpoint, which is why the settings below are named
#     `..._EMBEDDINGS_OPENAI_*`. The key name carries the provider segment — a misnamed
#     key is silently ignored and the server falls back to OpenAI's
#     `text-embedding-3-small` against the wrong host.
#   * The embedding width is fixed once data exists: `nomic-embed-text` is 768,
#     `mxbai-embed-large` is 1024. Switching model (or back to the built-in `local`
#     default, 384) requires wiping the documents and re-running the backfill.
#
# `LLM_MODEL` is configured for the LLM lanes, but the bank runs
# `retain_extraction_mode: chunks`, so ingestion calls no LLM at all and recall returns
# entries verbatim rather than LLM-rewritten facts. Point the LLM at a stronger model
# before switching a bank to extraction.
#
# Usage:
#   common/hindsight.sh                                 # local defaults
#   EMBED_MODEL=nomic-embed-text common/hindsight.sh    # a wider model
#   OLLAMA=http://192.168.8.212:11434 common/hindsight.sh
#   BANK=blong-pilot common/hindsight.sh                # the pilot bank
#
# Environment:
#   RUNTIME       container runtime (default: podman; docker works)
#   CONTAINER     container name (default: hindsight)
#   VOLUME        state volume (default: hindsight-data)
#   PORT          API port (default: 8888) — what HINDSIGHT_API_URL points at
#   DEBUG_PORT    debug port (default: 9999)
#   SHM_SIZE      container /dev/shm size (default: 1g) — see @@F-1044
#   IMAGE         container image (default: ghcr.io/vectorize-io/hindsight:1.4.1)
#   BANK          bank to configure (default: blong; HINDSIGHT_BANK on the CLI)
#   BANK_CONFIG   0 to skip applying the bank's own settings
#   OLLAMA        Ollama base URL (default: http://localhost:11434)
#   LLM_MODEL     model for the LLM lanes (default: qwen2.5-coder:14b)
#   EMBED_MODEL   `local` for the built-in model, else an Ollama embedding model
#   OBSERVATIONS  1 enables observation consolidation; default 0. The workstream
#                 mission makes qwen3.5:9b write one theme observation per package and
#                 cite later facts into it, which the pilot proved; enabling it also
#                 makes docs/skill stream chunks candidates, so trigger consolidation
#                 for the memory scopes only (see the note under BANK_CONFIG) and keep
#                 auto-consolidation off (@@D-1500 @@D-1503 @@D-1506)
#   AUTO_CONSOLIDATION  1 lets the server consolidate in the background; default 0
#   LLM_MAX_CONCURRENT / LLM_TIMEOUT / LLM_CONNECT_TIMEOUT  LLM call guards
#   LLM_OLLAMA_NUM_CTX  Ollama context window (default: 8192)
#   CONSOLIDATION_MAX_TOKENS / CONSOLIDATION_MAX_COMPLETION_TOKENS  consolidation caps
#   RETAIN_MAX_COMPLETION_TOKENS / REFLECT_MAX_COMPLETION_TOKENS  extract/reflect caps
#   OBSERVATION_MISSION  what consolidation should synthesise
#   MAX_OBSERVATIONS_PER_SCOPE   bound for work:open observations (default: 300)
#   CLOSED_OBSERVATIONS_PER_SCOPE  bound for work:closed observations (default: 300)
#   DOCS_OBSERVATIONS_PER_SCOPE / SKILL_OBSERVATIONS_PER_SCOPE  page bounds
#   CONSOLIDATION_BATCH_SIZE     LLM batch size for consolidation (default: 16)
#   CONSOLIDATION_SOURCE_FACTS   source-fact token budget (default: 4096)
#   CONSOLIDATION_FACTS_PER_OBSERVATION  per-observation budget (default: 2048)
#   RECALL_MAX_TOKENS  the bank recall token ceiling (default: 4096)
#   GRAPH_RETRIEVAL   1 enables graph retrieval (default: 0, off)
#   HINDSIGHT_ENTITIES  1 attaches explicit package/entry entities at retain time

set -euo pipefail

RUNTIME=${RUNTIME:-podman}
CONTAINER=${CONTAINER:-hindsight}
VOLUME=${VOLUME:-hindsight-data}
PORT=${PORT:-8888}
DEBUG_PORT=${DEBUG_PORT:-9999}
# The image's embedded PostgreSQL builds a per-bank HNSW index with
# maintenance_work_mem=512MB in /dev/shm; the runtime default of 64 MB fails the
# bank PUT with "could not resize shared memory segment" @@F-1044.
SHM_SIZE=${SHM_SIZE:-1g}
IMAGE=${IMAGE:-ghcr.io/vectorize-io/hindsight:1.4.1}
BANK=${BANK:-blong}
OLLAMA=${OLLAMA:-http://localhost:11434}
LLM_MODEL=${LLM_MODEL:-qwen2.5-coder:14b}
EMBED_MODEL=${EMBED_MODEL:-local}
OBSERVATIONS=${OBSERVATIONS:-0}
OBSERVATION_MISSION=${OBSERVATION_MISSION:-"The bank is a planning index. Observations are WORKSTREAM THEMES, not single facts. This MISSION overrides the one-facet rule above. A theme is one package or subsystem, taken from the fact's area or from the package path in the fact text (core/blong-gogo, core/blong-browser, realm/blong-kustomize, realm/blong-agent, tools/blong-dev, ci, docs, cross-cutting). Write ONE observation per theme: a short sentence naming the package or subsystem and the shared kind of problem its entries describe. Never write one observation per entry. In a batch, for the FIRST fact of a theme set adds to 'yes' and put the theme sentence in new. For every other fact of the same theme, even when it describes a different problem, set adds to 'no', leave new empty and set same_as_fact to the first fact of that theme. Here same_as_fact means the same THEME, not the same wording. If an existing observation already names the theme, every fact of that theme marks it effect 'changes', copies its observation_text and writes text equal to the theme sentence, adding the new aspect if needed, with adds 'no'; never create a second observation for a theme that already has one. When the CAPACITY CONSTRAINT says no new observations are allowed, still attach every lasting fact to the nearest existing theme observation whose text names a package the fact mentions, with effect 'changes' and adds 'no'. Never leave a lasting fact with adds 'no' and no existing change."}
MAX_OBSERVATIONS_PER_SCOPE=${MAX_OBSERVATIONS_PER_SCOPE:-300}
CLOSED_OBSERVATIONS_PER_SCOPE=${CLOSED_OBSERVATIONS_PER_SCOPE:-300}
AUTO_CONSOLIDATION=${AUTO_CONSOLIDATION:-0}
DOCS_OBSERVATIONS_PER_SCOPE=${DOCS_OBSERVATIONS_PER_SCOPE:-20}
SKILL_OBSERVATIONS_PER_SCOPE=${SKILL_OBSERVATIONS_PER_SCOPE:-10}
LLM_MAX_CONCURRENT=${LLM_MAX_CONCURRENT:-4}
LLM_TIMEOUT=${LLM_TIMEOUT:-600}
LLM_CONNECT_TIMEOUT=${LLM_CONNECT_TIMEOUT:-10}
LLM_OLLAMA_NUM_CTX=${LLM_OLLAMA_NUM_CTX:-8192}
CONSOLIDATION_BATCH_SIZE=${CONSOLIDATION_BATCH_SIZE:-16}
CONSOLIDATION_MAX_TOKENS=${CONSOLIDATION_MAX_TOKENS:-1024}
CONSOLIDATION_MAX_COMPLETION_TOKENS=${CONSOLIDATION_MAX_COMPLETION_TOKENS:-4096}
CONSOLIDATION_SOURCE_FACTS=${CONSOLIDATION_SOURCE_FACTS:-4096}
CONSOLIDATION_FACTS_PER_OBSERVATION=${CONSOLIDATION_FACTS_PER_OBSERVATION:-2048}
RECALL_MAX_TOKENS=${RECALL_MAX_TOKENS:-4096}
GRAPH_RETRIEVAL=${GRAPH_RETRIEVAL:-0}
HINDSIGHT_ENTITIES=${HINDSIGHT_ENTITIES:-0}
RETAIN_MAX_COMPLETION_TOKENS=${RETAIN_MAX_COMPLETION_TOKENS:-64000}
REFLECT_MAX_COMPLETION_TOKENS=${REFLECT_MAX_COMPLETION_TOKENS:-}

# `local` needs no settings at all: leaving the provider unset is what makes the image
# use its built-in model, and setting the provider name explicitly is the one spelling
# that could be wrong on a given image version.
EMBED_ENV=()
if [[ "$EMBED_MODEL" != local ]]; then
  EMBED_ENV=(
    -e HINDSIGHT_API_EMBEDDINGS_PROVIDER=openai
    -e HINDSIGHT_API_EMBEDDINGS_OPENAI_BASE_URL="$OLLAMA/v1"
    -e HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL="$EMBED_MODEL"
    -e HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY=ollama
  )
fi

# `-d` without `-t`: this is a server. An interactive terminal is not just unnecessary,
# it makes the container refuse to start from a script or a CI job. The Ollama tuning
# lives on the container because the model server is one Ollama shared by every bank;
# the caps below are the 1.4.1 names (`LLM_MAX_CONTEXT` and `LLM_READ_TIMEOUT` are not
# read by any Hindsight release).
TUNING_ENV=(
  -e HINDSIGHT_API_LLM_MAX_CONCURRENT="$LLM_MAX_CONCURRENT"
  -e HINDSIGHT_API_LLM_TIMEOUT="$LLM_TIMEOUT"
  -e HINDSIGHT_API_LLM_CONNECT_TIMEOUT="$LLM_CONNECT_TIMEOUT"
  -e HINDSIGHT_API_LLM_OLLAMA_NUM_CTX="$LLM_OLLAMA_NUM_CTX"
  -e HINDSIGHT_API_CONSOLIDATION_MAX_TOKENS="$CONSOLIDATION_MAX_TOKENS"
  -e HINDSIGHT_API_CONSOLIDATION_MAX_COMPLETION_TOKENS="$CONSOLIDATION_MAX_COMPLETION_TOKENS"
  -e HINDSIGHT_API_CONSOLIDATION_SOURCE_FACTS_MAX_TOKENS="$CONSOLIDATION_SOURCE_FACTS"
  -e HINDSIGHT_API_CONSOLIDATION_SOURCE_FACTS_MAX_TOKENS_PER_OBSERVATION="$CONSOLIDATION_FACTS_PER_OBSERVATION"
  -e HINDSIGHT_API_RETAIN_MAX_COMPLETION_TOKENS="$RETAIN_MAX_COMPLETION_TOKENS"
)
if [[ -n "$REFLECT_MAX_COMPLETION_TOKENS" ]]; then
  TUNING_ENV+=(-e HINDSIGHT_API_REFLECT_MAX_COMPLETION_TOKENS="$REFLECT_MAX_COMPLETION_TOKENS")
fi
"$RUNTIME" run -d --pull always --name "$CONTAINER" --restart unless-stopped \
  --shm-size "$SHM_SIZE" \
  -p "$PORT:8888" -p "$DEBUG_PORT:9999" \
  -e HINDSIGHT_API_LLM_PROVIDER=ollama \
  -e HINDSIGHT_API_LLM_BASE_URL="$OLLAMA/v1" \
  -e HINDSIGHT_API_LLM_MODEL="$LLM_MODEL" \
  -e OLLAMA_HOST="$OLLAMA" \
  "${TUNING_ENV[@]}" \
  "${EMBED_ENV[@]}" \
  -v "$VOLUME:/home/hindsight/.pg0" \
  "$IMAGE"

# The bank's own settings are per-bank, not per-container, and they are the ones that
# decide whether ingestion calls an LLM at all. They are applied here rather than left
# as an instruction in a comment, so a fresh bank comes up the way the index expects.
# The call is idempotent: re-applying the settings a bank already has changes nothing.
#
# The observation settings stay in the PUT/PATCH even while OBSERVATIONS defaults to 0:
# a later `OBSERVATIONS=1` enables them with the scopes, mission and bounds the pilot
# settled rather than the old per-kind scopes. Auto-consolidation stays off so the run
# is scoped to the memory streams — docs and skill chunks have no page identity in the
# prompt and produce one observation per chunk:
#
#   curl -fsS -X POST "http://localhost:$PORT/v1/default/banks/$BANK/consolidate" \
#     -H 'content-type: application/json' \
#     -d '{"observation_scopes":[["memory","work:open"],["memory","work:closed"]]}'
#
# Watch it with `GET .../banks/$BANK/operations/{operation_id}`. The per-scope cap must
# exceed the number of themes: when a scope is full Hindsight truncates new observations
# and re-asks the facts, so raise MAX_OBSERVATIONS_PER_SCOPE before a larger tree.
#
# `enable_reranking` is on deliberately and is what makes the embedding model
# irrelevant — the cross-encoder reorders every candidate, so the built-in model and the
# two Ollama models return the same ranking. It is also the whole latency budget: about
# 7.5 s per query at 591 entries, against 66 ms with it off (D-337).
if [[ "${BANK_CONFIG:-1}" != 0 ]]; then
  printf 'waiting for http://localhost:%s ...\n' "$PORT"
  for _ in $(seq 1 60); do
    if curl -fsS -o /dev/null "http://localhost:$PORT/v1/default/banks/$BANK/config"; then
      break
    fi
    sleep 1
  done
  ENABLE_OBSERVATIONS=false
  ENABLE_AUTO_CONSOLIDATION=false
  case "$OBSERVATIONS" in
    0|false|no|off) ;;
    *) ENABLE_OBSERVATIONS=true ;;
  esac
  case "$AUTO_CONSOLIDATION" in
    1|true|yes|on) ENABLE_AUTO_CONSOLIDATION=true ;;
  esac
  ENABLE_GRAPH=false
  case "$GRAPH_RETRIEVAL" in
    1|true|yes|on) ENABLE_GRAPH=true ;;
  esac
  BANK_CONFIG_JSON=$(cat <<EOF
{
  "retain_extraction_mode": "chunks",
  "enable_observations": $ENABLE_OBSERVATIONS,
  "enable_auto_consolidation": $ENABLE_AUTO_CONSOLIDATION,
  "observations_mission": "$OBSERVATION_MISSION",
  "max_observations_per_scope": $MAX_OBSERVATIONS_PER_SCOPE,
  "consolidation_strategies": [
    {"scopes": [{"tags": ["work:open"]}], "max_observations_per_scope": $MAX_OBSERVATIONS_PER_SCOPE},
    {"scopes": [{"tags": ["work:closed"]}], "max_observations_per_scope": $CLOSED_OBSERVATIONS_PER_SCOPE},
    {"scopes": [{"tags": ["kind:documentation"]}], "max_observations_per_scope": $DOCS_OBSERVATIONS_PER_SCOPE},
    {"scopes": [{"tags": ["kind:agent-skill"]}], "max_observations_per_scope": $SKILL_OBSERVATIONS_PER_SCOPE}
  ],
  "consolidation_llm_batch_size": $CONSOLIDATION_BATCH_SIZE,
  "consolidation_source_facts_max_tokens": $CONSOLIDATION_SOURCE_FACTS,
  "consolidation_source_facts_max_tokens_per_observation": $CONSOLIDATION_FACTS_PER_OBSERVATION,
  "recall_max_tokens": $RECALL_MAX_TOKENS,
  "enable_temporal_retrieval": false,
  "enable_graph_retrieval": $ENABLE_GRAPH,
  "enable_text_search": true,
  "enable_reranking": true
}
EOF
)
  curl -fsS -X PUT "http://localhost:$PORT/v1/default/banks/$BANK" \
    -H 'content-type: application/json' \
    --data-binary "$BANK_CONFIG_JSON" >/dev/null
  curl -fsS -X PATCH "http://localhost:$PORT/v1/default/banks/$BANK/config" \
    -H 'content-type: application/json' \
    --data-binary "{\"updates\": $BANK_CONFIG_JSON}" >/dev/null
  printf '\nbank %s configured\n' "$BANK"
fi

cat <<EOF

The server is up. Point the CLI at it with:
  HINDSIGHT_API_URL=http://localhost:$PORT blong-dev memory index --semantic
  HINDSIGHT_API_URL=http://localhost:$PORT blong-dev memory search "<question>"

Ingest everything, then check what the bank holds:
  blong-dev memory index --semantic --sources entry,docs,skill --stats

Logs:    $RUNTIME logs -f $CONTAINER
Remove:  $RUNTIME rm -f $CONTAINER && $RUNTIME volume rm $VOLUME

Models must exist on the Ollama host first:
  ollama pull nomic-embed-text
  ollama pull mxbai-embed-large     # an alternative, needs a wipe to adopt
  ollama pull $LLM_MODEL

If HTTP_PROXY/HTTPS_PROXY are set, add \$OLLAMA to NO_PROXY: nothing, not even
localhost, is exempted automatically.
EOF
