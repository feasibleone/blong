#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Bring a blong host's k3d dev cluster up, and re-seed the back ends a restart empties
#
# Usage:
#   bash k3d-up.sh [CLUSTER]
#
# `k3d cluster start` alone is not enough. It can leave a node in the "Created" state after an
# unclean shutdown: the container exists but was never started, so its published service ports
# (MySQL 3306, Redis 6379, Keycloak 8180, Vault 8200, MinIO 9000, Kafka 9092, MongoDB 27017)
# never come up. The cluster looks up while the back ends are unreachable, which is a misleading
# state to debug a test against. This starts any node that is not running and waits for all of
# them to be Ready.
#
# It also re-seeds the back ends whose data is not on a PersistentVolumeClaim. Only MySQL,
# MongoDB and Keycloak declare one; MinIO, Redis, Kafka and Vault keep their data inside the
# container filesystem, so a host restart wipes them while their one-shot init Jobs stay
# "Complete" and never run again.
#
# The symptom is easy to misdiagnose: after a reboot an S3 test fails with `NoSuchBucket`
# ("The specified bucket does not exist") because the blong-integration bucket is gone, and the
# test itself is fine. Deleting the init Jobs before re-applying the manifests is what makes
# them run again — `kubectl apply -k` alone leaves a completed Job untouched.
#
# Every init Job is idempotent, so re-seeding is safe on a healthy cluster too.
#
# This runs as the dev user: the cluster is rootless, and kubectl reads the kubeconfig k3d wrote
# to $HOME/.kube/config.
# ==============================================================================

CLUSTER="${1:-${CLUSTER:-dev-cluster}}"
NS="${NS:-blong-integration}"

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
BLONG_REPO="${BLONG_REPO:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"
MANIFESTS="${BLONG_REPO}/test/integration"

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DOCKER_HOST="${DOCKER_HOST:-unix://${XDG_RUNTIME_DIR}/podman/podman.sock}"
export DOCKER_SOCK="${DOCKER_SOCK:-${XDG_RUNTIME_DIR}/podman/podman.sock}"

say() { printf '%s\n' "$*"; }
warn() { printf '  ⚠️  %s\n' "$*" >&2; }
die() { printf '❌ %s\n' "$*" >&2; exit 1; }

# 1. Start the cluster (idempotent — an already-running cluster is untouched).
if ! k3d cluster list 2>/dev/null | awk '{print $1}' | grep -qx "${CLUSTER}"; then
    say "Cluster '${CLUSTER}' does not exist yet."
    say "Create it first with: bash ${SCRIPT_DIR}/k3d-create.sh ${CLUSTER}"
    exit 1
fi
k3d cluster start "${CLUSTER}"

# 2. Ensure every node of this cluster is actually running.
k3d node list | awk -v c="${CLUSTER}" 'NR > 1 && $3 == c {print $1}' | while read -r node; do
    [ -n "${node}" ] || continue
    state="$(k3d node list | awk -v n="${node}" 'NR > 1 && $1 == n {print $4}')"
    if [ "${state}" != "running" ]; then
        say "  starting node '${node}' (state: ${state})"
        k3d node start "${node}"
    fi
done

# 3. Wait for all nodes to be Ready.
say "Waiting for all nodes to be Ready..."
kubectl wait --for=condition=Ready nodes --all --timeout=120s

# 4. Report node state and make a missing service port visible immediately, so the exact
#    "cluster up, ports never published" symptom is not mistaken for a passing run.
say "Cluster '${CLUSTER}' is up:"
k3d node list
missing=0
for port in 3306 6379 8180 8200 9000 9092 27017 9090; do
    if ! ss -tln | grep -q ":${port} "; then
        warn "expected service port ${port} is not listening on the host"
        missing=1
    fi
done
[ "${missing}" -eq 0 ] && say "All expected service ports are listening."

# 5. Re-seed the back ends whose data is not on a PersistentVolumeClaim.
if [ ! -d "${MANIFESTS}" ]; then
    say ""
    warn "manifests not found at '${MANIFESTS}' — skipping the backend re-seed."
    warn "Set BLONG_REPO=/path/to/blong/blong to enable it."
    exit 0
fi

say ""
say "Re-running backend init Jobs (delete + apply, so the one-shot Jobs run again)..."
if kubectl get ns "${NS}" >/dev/null 2>&1; then
    kubectl -n "${NS}" delete job --all --ignore-not-found
fi
kubectl apply -k "${MANIFESTS}"

say "Waiting for back ends in '${NS}' to accept connections..."
if ! bash "${MANIFESTS}/wait.sh"; then
    warn "not all back ends became ready — the re-seed below may fail."
fi

failed=0
jobs=()
while read -r name; do
    [ -n "${name}" ] && jobs+=("${name}")
done < <(kubectl -n "${NS}" get jobs -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')

if [ "${#jobs[@]}" -eq 0 ]; then
    warn "no init Jobs found in '${NS}' — nothing was re-seeded."
    failed=1
else
    for job in "${jobs[@]}"; do
        if kubectl -n "${NS}" wait --for=condition=complete "job/${job}" --timeout=300s >/dev/null 2>&1; then
            say "  OK   ${job}"
        else
            warn "FAIL ${job}   (kubectl -n ${NS} logs job/${job})"
            failed=1
        fi
    done
fi

if [ "${failed}" -ne 0 ]; then
    say ""
    say "Re-seed incomplete — see the warnings above."
    exit 1
fi

say ""
say "Back ends re-seeded for user '${USER:-$(id -un)}'."
say "Prometheus: http://localhost:9090"
