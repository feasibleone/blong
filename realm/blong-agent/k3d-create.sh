#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Create the k3d dev cluster a blong host runs its own back ends in
#
# Usage:
#   bash k3d-create.sh [CLUSTER]
#
# Every host runs its own cluster: the integration suites talk to MySQL, Redis, Keycloak,
# Vault, MinIO, Kafka and MongoDB on fixed host ports, so two hosts cannot share one cluster
# without one of them publishing the ports the other expects. What they do share is Hindsight,
# which is an HTTP service and carries no state a test writes (see `.blong_devrc`).
#
# Rootless podman is the runtime: DOCKER_HOST points at the user's podman socket (blong-host.sh
# writes that), and k3d discovers the engine through it. Host ports are 8081/8443 because a
# rootless runtime cannot bind 80/443; Traefik still listens on 80/443 inside the cluster, so a
# router that must answer a public ACME challenge needs the forwarding named in the README.
#
# The last two steps are what make a cluster usable rather than merely up: the manifests in
# test/integration/ are applied, and the wait gate is entered, so a suite that starts straight
# after this script does not race the back ends it needs.
#
# kube-proxy runs in nftables mode rather than the iptables default. A dev cluster carries every
# suite's Services (dozens of them, two ports each), and the iptables proxier rewrites the whole
# `nat` table on every sync: past about a thousand rules the single netlink message that
# `iptables-restore` sends exceeds the socket buffer and fails with `sendmsg() failed: Message too
# large`, after which kube-proxy keeps retrying and the rules stay frozen at the last good snapshot.
# A rollout then leaves every Service DNATting to the pod that was replaced, so calls between
# realms answer `EHOSTUNREACH` — the `could not reach http://login…` records in blong-agent. The
# nftables proxier renders the same Services as maps and sets, and the host's `net.core.wmem_max`
# is raised by blong-host.sh to give the netlink message room as well.
#
# Re-running is safe. An existing cluster is started instead of recreated — pass --recreate
# when its shape has to change.
# ==============================================================================

# The cluster name may come first or after the flags, so a flag is never mistaken for it.
CLUSTER=""
for arg in "$@"; do
    [[ "${arg}" == --* ]] || { CLUSTER="${arg}"; break; }
done
CLUSTER="${CLUSTER:-${CLUSTER_NAME:-dev-cluster}}"

RECREATE=0
for arg in "$@"; do
    case "${arg}" in
        --recreate) RECREATE=1 ;;
        -h|--help) sed -n '4,26p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    esac
done

# The repo this script lives in (realm/blong-agent → two levels up). BLONG_REPO overrides. On a
# worker host the clone root is /var/lib/blong/workspaces, which is the workspace itself.
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
BLONG_REPO="${BLONG_REPO:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"
MANIFESTS="${BLONG_REPO}/test/integration"
AGENTS="${AGENTS:-1}"
NETWORK="${K3D_NETWORK:-k3d-net}"
API_PORT="${API_PORT:-6443}"

# The service ports the integration manifests publish, and the host ports they are mapped to.
# Kept as "<host>:<nodeport>" pairs so a host that already owns one of them can move it.
SERVICE_PORTS=(
    "8200:30002"   # Vault
    "3306:30006"   # MySQL
    "9000:30009"   # MinIO
    "8180:30080"   # Keycloak
    "9092:30092"   # Kafka
    "27017:30017"  # MongoDB
    "6379:30063"   # Redis
)
# The observability stack a develop host may also run beside the cluster.
EXTRA_PORTS=(
    "3000:30030"
    "4318:30031"
    "4317:30032"
    "3100:30034"
    "9090:30035"   # Prometheus
)

say() { printf '%s\n' "$*"; }
ok() { printf '  ✅ %s\n' "$*"; }
warn() { printf '  ⚠️  %s\n' "$*" >&2; }
die() { printf '❌ %s\n' "$*" >&2; exit 1; }

have() { command -v "$1" >/dev/null 2>&1; }

# ── the engine ───────────────────────────────────────────────────────────────
# k3d asks DOCKER_HOST which engine to use. On a blong host that socket is podman's, and if it
# is not up the cluster creation fails with a connection error rather than anything readable.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DOCKER_HOST="${DOCKER_HOST:-unix://${XDG_RUNTIME_DIR}/podman/podman.sock}"
export DOCKER_SOCK="${DOCKER_SOCK:-${XDG_RUNTIME_DIR}/podman/podman.sock}"

have k3d || die "k3d not found; provision the host first: sudo bash ${SCRIPT_DIR}/blong-host.sh"
have kubectl || die "kubectl not found; provision the host first: sudo bash ${SCRIPT_DIR}/blong-host.sh"

if [[ ! -S "${DOCKER_SOCK}" ]]; then
    say "🔌 Starting the podman user socket"
    systemctl --user enable --now podman.socket || true
    for _ in $(seq 1 20); do [[ -S "${DOCKER_SOCK}" ]] && break; sleep 0.5; done
fi
[[ -S "${DOCKER_SOCK}" ]] ||
    die "no container socket at ${DOCKER_SOCK}; run 'sudo bash ${SCRIPT_DIR}/blong-host.sh'"

# Rootless podman needs a named network whose dnsname plugin answers between nodes; the default
# podman network has no DNS, so the server cannot address an agent by container name.
podman network exists "${NETWORK}" 2>/dev/null || podman network create "${NETWORK}" >/dev/null
ok "podman network '${NETWORK}' ready"

# ── the cluster ──────────────────────────────────────────────────────────────
if k3d cluster list 2>/dev/null | awk '{print $1}' | grep -qx "${CLUSTER}"; then
    if [[ "${RECREATE}" -eq 1 ]]; then
        say "♻️  Recreating cluster '${CLUSTER}'"
        k3d cluster delete "${CLUSTER}"
    else
        say "ℹ️  Cluster '${CLUSTER}' already exists; starting it instead of recreating."
        say "    (--recreate replaces it, which also discards the back ends' ephemeral data.)"
        exec bash "${SCRIPT_DIR}/k3d-up.sh" "${CLUSTER}"
    fi
fi

PORT_ARGS=()
for port in "${SERVICE_PORTS[@]}" "${EXTRA_PORTS[@]}"; do
    PORT_ARGS+=(-p "${port}@agent:0:direct")
done

say "🚀 Creating cluster '${CLUSTER}' with ${AGENTS} agent(s)"
# `proxy-mode=nftables` is the reason the header gives: the iptables proxier's whole-table restore
# stops fitting the netlink message once the dev cluster carries every suite's Services.
k3d cluster create "${CLUSTER}" \
    --network "${NETWORK}" \
    --agents "${AGENTS}" \
    --api-port "${API_PORT}" \
    -p "8081:80@loadbalancer" \
    -p "8443:443@loadbalancer" \
    "${PORT_ARGS[@]}" \
    -e "K3S_URL=https://k3d-${CLUSTER}-server-0:${API_PORT}@agent:0" \
    -e "KUBECONFIG=/etc/rancher/k3s/k3s.yaml@agent:0" \
    --k3s-arg '--kubelet-arg=feature-gates=KubeletInUserNamespace=true@server:*' \
    --k3s-arg '--kubelet-arg=feature-gates=KubeletInUserNamespace=true@agent:*' \
    --k3s-arg '--kube-proxy-arg=conntrack-max-per-core=0@server:*' \
    --k3s-arg '--kube-proxy-arg=conntrack-max-per-core=0@agent:*' \
    --k3s-arg '--kube-proxy-arg=proxy-mode=nftables@server:*' \
    --k3s-arg '--kube-proxy-arg=proxy-mode=nftables@agent:*' \
    --k3s-arg '--disable=metrics-server@server:*'

say "Waiting for nodes to be ready..."
kubectl wait --for=condition=Ready nodes --all --timeout=120s
ok "cluster '${CLUSTER}' is up"

# ── the back ends ────────────────────────────────────────────────────────────
if [[ ! -d "${MANIFESTS}" ]]; then
    warn "manifests not found at ${MANIFESTS}; the cluster is empty."
    warn "Set BLONG_REPO=/path/to/blong/blong and re-run to apply them."
    exit 0
fi

say "📦 Applying ${MANIFESTS}"
kubectl apply -k "${MANIFESTS}"

say "Waiting for the back ends to accept connections..."
bash "${MANIFESTS}/wait.sh" mysql prometheus || {
    warn "the back ends did not all become ready; run 'bash ${SCRIPT_DIR}/k3d-up.sh' to retry"
    exit 1
}

say ""
say "✅ Cluster '${CLUSTER}' is ready."
say "   kubeconfig:        ${HOME}/.kube/config (context k3d-${CLUSTER})"
for port in "${SERVICE_PORTS[@]}"; do
    say "   localhost:${port%%:*}  →  nodePort ${port##*:}"
done
say "   Prometheus:        http://localhost:9090  →  nodePort 30035"
say ""
say "   The back ends' data is ephemeral except MySQL, MongoDB and Keycloak (PVC-backed): after"
say "   a host restart, run 'bash ${SCRIPT_DIR}/k3d-up.sh' to start the nodes and re-seed them."
