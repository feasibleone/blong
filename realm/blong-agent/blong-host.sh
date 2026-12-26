#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Blong dev-host dependency provisioning (Ubuntu / Linux Mint)
#
# Usage:
#   sudo bash blong-host.sh [--with-playwright] [--hindsight URL]   (BLONG_CLONE in the env)
#        bash blong-host.sh [--check] [--with-playwright]
#
# copilot-runtime.sh provisions what the agent's runtime needs; this provisions what blong
# itself needs on the same host: a rootless container runtime for the k3d dev cluster,
# kubectl and k3d to drive it, nvm and Node 24 to run the framework, rush for the monorepo,
# and optionally the Playwright system libraries the browser suites link against.
#
# The work is split because only half of it needs root. The root phase installs podman with
# its rootless companions, gives the dev user the subordinate id ranges rootless podman maps
# containers onto, and starts the user's podman socket — without lingering and a socket there
# is no runtime for k3d to talk to. The user phase needs no privileges at all: nvm, Node, the
# rush global install and the two CLIs all live under $HOME.
#
# Run it with sudo and the user phase is re-executed as the invoking user, so one command
# provisions a host — the same shape copilot-runtime.sh uses. Run it as the user and it
# completes everything it can, then prints the one command left.
#
# DOCKER_HOST points at podman's socket rather than an engine socket: k3d and the container
# tools pick their runtime from it, and a dev host here runs podman, never docker.
#
# Everything is idempotent — a re-run upgrades in place and reports what it found already
# present. Versions are pinned to the ones CI provisions (k3d v5.8.3, the kubectl minor this
# repo's k3s serves), and every archive is checked against its published digest.
#
# `--hindsight URL` points this host's `blong-dev memory search` at a shared Hindsight bank.
# A host runs its own cluster, because the integration back ends publish fixed ports, but the
# semantic index is a derived cache of a markdown tree every clone carries: sharing one bank
# is what makes a search on any host answer with what the others wrote.
# ==============================================================================

# ── what and where ────────────────────────────────────────────────────────────
NODE_MAJOR="${NODE_MAJOR:-24}"
NVM_VERSION="${NVM_VERSION:-v0.40.4}"
NVM_INSTALL_URL="https://raw.githubusercontent.com/nvm-sh/nvm/${NVM_VERSION}/install.sh"
RUSH_VERSION="${RUSH_VERSION:-5.182.1}"
# The client triple-matched to the k3s in the k3d cluster CI creates; a client two minors
# ahead works, but the pinned one is what the working host runs.
KUBECTL_VERSION="${KUBECTL_VERSION:-v1.35.0}"
K3D_VERSION="${K3D_VERSION:-v5.8.3}"

# A blong clone whose bin/ scripts are linked into ~/.local/bin as `blong`, `blong-dev` and
# `blong-watch`. Optional: the CLIs are per-clone TypeScript, so there is nothing to install
# globally, but a host that builds the repo wants them on PATH.
BLONG_CLONE="${BLONG_CLONE:-}"

# Rootless podman maps container uids onto a range owned by the user; this is the range Ubuntu
# hands a login user (100000 + 65536).
SUBID_START="${SUBID_START:-100000}"
SUBID_COUNT="${SUBID_COUNT:-65536}"

MARKER_BEGIN="# >>> blong host >>>"
MARKER_END="# <<< blong host <<<"

MODE="provision"
MINIMUM="all"
WITH_PLAYWRIGHT=0
HINDSIGHT_URL=""
HINDSIGHT_BANK="blong"
for ((i = 1; i <= $#; i++)); do
    case "${!i}" in
        --check) MODE="check" ;;
        --with-playwright) WITH_PLAYWRIGHT=1 ;;
        # Accepted so the hand-over can be explicit about what it is not asking for.
        --no-playwright) WITH_PLAYWRIGHT=0 ;;
        # The hand-over re-invokes this script as the dev user; that invocation is the user
        # phase regardless of who runs it.
        --user-only) MINIMUM="user" ;;
        --hindsight) i=$((i + 1)); HINDSIGHT_URL="${!i:-}" ;;
        --hindsight-bank) i=$((i + 1)); HINDSIGHT_BANK="${!i:-}" ;;
        -h|--help) sed -n '4,32p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "❌ Unknown argument: ${arg:-${!i}}" >&2; exit 1 ;;
    esac
done

# The phase this invocation runs is decided by who is invoking: root runs the root phase and
# then hands over, the dev user runs the user phase.
if [[ "${MINIMUM}" == "user" ]]; then
    PHASE="user"
elif [[ $EUID -eq 0 ]]; then
    PHASE="root"
else
    PHASE="user"
fi

SELF="$(readlink -f "$0")"
TARGET_USER="${BLONG_HOST_USER:-${SUDO_USER:-$(id -un)}}"
TARGET_HOME="$(getent passwd "${TARGET_USER}" | cut -d: -f6)"
TARGET_UID="$(id -u "${TARGET_USER}")"
LOCAL_BIN="${TARGET_HOME}/.local/bin"
BIN_DIR="/usr/local/bin"

say() { printf '%s\n' "$*"; }
ok() { printf '  ✅ %s\n' "$*"; }
warn() { printf '  ⚠️  %s\n' "$*" >&2; }
die() { printf '❌ %s\n' "$*" >&2; exit 1; }

# The CLIs are installed for the dev user; a phase that must inspect them asks as that user.
as_user() {
    if [[ $EUID -eq 0 ]]; then
        runuser -u "${TARGET_USER}" -- env HOME="${TARGET_HOME}" \
            XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/${TARGET_UID}}" "$@"
    else
        "$@"
    fi
}

have() { command -v "$1" >/dev/null 2>&1; }

case "$(uname -m)" in
    x86_64|amd64) ARCH="amd64" ;;
    aarch64|arm64) ARCH="arm64" ;;
    *) die "Unsupported architecture: $(uname -m)" ;;
esac

[[ -n "${TARGET_HOME}" ]] || die "No home directory for user '${TARGET_USER}'."

# ══ verify ════════════════════════════════════════════════════════════════════
# A tool counts as present only if a shell with nothing inherited from this session finds it.
# A check run in the caller's environment would report the tools that made the caller work —
# `ssh host 'bash blong-host.sh --check'` would then say everything is fine on an empty host.
# The probe keeps a distro-ish PATH, adds ~/.local/bin (where the two CLIs go), and sources
# nvm, which is a shell function rather than a binary.
probe() {
    local script="$1"
    local -a env_args=(
        -i
        "HOME=${TARGET_HOME}"
        "USER=${TARGET_USER}"
        TERM=dumb
        "PATH=${LOCAL_BIN}:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
        "XDG_RUNTIME_DIR=/run/user/${TARGET_UID}"
    )
    local runner=(env "${env_args[@]}" bash --noprofile --norc -c
        "cd \"\$HOME\" 2>/dev/null || true; . \"\$HOME/.nvm/nvm.sh\" >/dev/null 2>&1 || true; ${script}")
    if [[ $EUID -eq 0 && "$(id -un)" != "${TARGET_USER}" ]]; then
        runuser -u "${TARGET_USER}" -- "${runner[@]}" 2>/dev/null
    else
        "${runner[@]}" 2>/dev/null
    fi
}

# The same, through a login shell: what `ssh host` and `bash -lc` give a person. It reads
# ~/.profile, which is where the block that wires PATH, nvm and DOCKER_HOST lives.
login_probe() {
    local script="cd \"\$HOME\"; $1"
    if [[ $EUID -eq 0 && "$(id -un)" != "${TARGET_USER}" ]]; then
        runuser -u "${TARGET_USER}" -- env -i "HOME=${TARGET_HOME}" "USER=${TARGET_USER}" TERM=dumb \
            PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
            bash -lc "${script}" 2>/dev/null
    else
        env -i "HOME=${TARGET_HOME}" "USER=${TARGET_USER}" TERM=dumb \
            PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
            bash -lc "${script}" 2>/dev/null
    fi
}

# One table, readable by a person and by a script. The root-only rows say so, because a missing
# one is the host's business rather than the dev user's.
verify() {
    local missing=0
    say ""
    say "Dependency                 State"
    say "-------------------------  ---------------------------------------------"

    report() {
        local name="$1" detail="$2" state="$3"
        printf '%-25s  %s\n' "${name}" "${state}${detail:+ — ${detail}}"
        [[ "${state}" == "OK" ]] || missing=1
    }

    # A row that informs without failing the check: shell wiring is a convenience, and a host
    # driven only through `bash -lc` (which reads the block in ~/.profile) is provisioned fine.
    note() { printf '%-25s  %s\n' "$1" "$2"; }

    # The first meaningful line of a command's output, read in bash rather than through `head`:
    # a tool that does not handle SIGPIPE (rush does not) loses everything written into a
    # closed pipe, which reads exactly like a tool that is not installed. The leading blank line
    # is what rush prints before its banner, so it is stripped before the first line is taken.
    first_line() {
        local text
        text="$(probe "$1" || true)"
        text="${text#"${text%%[![:space:]]*}"}"
        printf '%s' "${text%%$'\n'*}"
    }

    local value
    value="$(first_line 'podman --version')"
    if [[ -n "${value}" ]]; then
        report "podman (root only)" "${value}, rootless=$(first_line 'podman info --format "{{.Host.Security.Rootless}}"'), logs=$(first_line 'podman info --format "{{.Host.LogDriver}}"')" "OK"
    else
        report "podman (root only)" "sudo bash $0" "MISSING"
    fi

    if [[ -S "/run/user/${TARGET_UID}/podman/podman.sock" ]]; then
        report "podman socket" "/run/user/${TARGET_UID}/podman/podman.sock" "OK"
    else
        report "podman socket (root only)" "systemctl --user enable --now podman.socket" "MISSING"
    fi

    local spec name cmd
    for spec in "k3d:k3d version" "kubectl:kubectl version --client" "gh:gh --version"; do
        name="${spec%%:*}" cmd="${spec#*:}"
        value="$(first_line "${cmd}")"
        if [[ -n "${value}" ]]; then
            report "${name}" "${value}" "OK"
        else
            report "${name}" "" "MISSING"
        fi
    done

    value="$(first_line 'nvm --version')"
    if [[ -n "${value}" ]]; then
        report "nvm" "v${value}" "OK"
    else
        report "nvm" "" "MISSING"
    fi

    value="$(first_line 'node --version')"
    if [[ -n "${value}" ]]; then
        report "node ${NODE_MAJOR}" "${value}" "OK"
    else
        report "node ${NODE_MAJOR}" "" "MISSING"
    fi

    # `rush --version` prints its banner and then exits non-zero, so the status says nothing
    # about whether rush is there — the output does.
    value="$(first_line 'cd "$HOME" && rush --version 2>&1')"
    if [[ -n "${value}" ]]; then
        report "rush (global npm)" "${value}" "OK"
    else
        report "rush (global npm)" "" "MISSING"
    fi

    if [[ -f /usr/lib/x86_64-linux-gnu/libgtk-3.so.0 ]]; then
        report "playwright libs (root only)" "libgtk-3 present" "OK"
    else
        report "playwright libs (root only)" "--with-playwright" "MISSING"
    fi

    # Tested the way a person meets it: a login shell that inherits nothing from this session.
    # `probe` above sources nvm itself, so it cannot see a block that was never written.
    local wiring
    wiring="$(login_probe 'command -v node >/dev/null && command -v k3d >/dev/null && echo ok' || true)"
    if [[ "${wiring}" == "ok" ]]; then
        note "login shell" "OK — node and k3d resolve in bash -lc"
    else
        note "login shell" "WARN — run the user phase: bash $0 --user-only (or re-open a login shell)"
    fi

    say ""
    if [[ ${missing} -eq 0 ]]; then
        say "✅ every dependency answers."
    else
        say "❌ something is missing — run the phase named beside it."
    fi
    return "${missing}"
}

if [[ "${MODE}" == "check" ]]; then
    verify
    exit $?
fi

# ══ root phase ════════════════════════════════════════════════════════════════
root_phase() {
    say "🔐 Root phase for user '${TARGET_USER}' (uid ${TARGET_UID})"

    # 1. The container runtime. podman is the engine here, never docker: a dev host runs the
    #    k3d cluster as the unprivileged user, and the companions are what make that possible
    #    (uidmap for the id mapping, slirp4netns/passt for the network, fuse-overlayfs for the
    #    storage driver where the kernel's overlayfs refuses a nested mount). catatonit is the
    #    init conmon execs inside every rootless container, and Ubuntu lists it only under
    #    podman's Recommends — which `--no-install-recommends` drops, leaving a podman that
    #    fails at the first start with `lookup init binary: "catatonit": not found`.
    #    netavark/aardvark-dns are the same story and worse when missing: podman silently falls
    #    back to CNI, which has no container-name DNS, so a k3d agent cannot resolve its server
    #    and `k3d cluster create` stalls with a server that is up and an agent that never joins.
    local packages=() p
    for p in podman catatonit netavark aardvark-dns uidmap slirp4netns fuse-overlayfs passt \
             crun conmon ca-certificates build-essential python3 pkg-config; do
        dpkg -s "${p}" >/dev/null 2>&1 || packages+=("${p}")
    done
    # `passt` is not in every release; its absence is not fatal, slirp4netns covers the network.
    if [[ ${#packages[@]} -gt 0 ]]; then
        say "📦 Installing: ${packages[*]}"
        apt-get update -qq
        apt-get install -y -qq --no-install-recommends "${packages[@]}" ||
            { warn "apt install failed for the full set; retrying without optional extras"
              apt-get install -y -qq --no-install-recommends podman uidmap slirp4netns fuse-overlayfs; }
    else
        ok "container runtime packages already present"
    fi
    have podman || die "podman did not install; k3d has no runtime to talk to."

    # 2. Subordinate ids. Rootless podman maps container uids onto a range the user owns; a
    #    system user created by copilot-runtime.sh has none, and without it podman refuses to
    #    start a container. usermod appends, so an existing range is left alone.
    if ! grep -q "^${TARGET_USER}:" /etc/subuid || ! grep -q "^${TARGET_USER}:" /etc/subgid; then
        say "👥 Giving '${TARGET_USER}' subordinate id range ${SUBID_START}-$((SUBID_START + SUBID_COUNT - 1))"
        usermod --add-subuids "${SUBID_START}-$((SUBID_START + SUBID_COUNT - 1))" \
                --add-subgids "${SUBID_START}-$((SUBID_START + SUBID_COUNT - 1))" "${TARGET_USER}"
    else
        ok "subordinate id ranges already assigned ($(grep "^${TARGET_USER}:" /etc/subuid | cut -d: -f2-))"
    fi

    # 3. Lingering. A user manager stops when the last session ends, taking the podman socket
    #    with it; the cluster must survive a logout and start at boot.
    if loginctl show-user "${TARGET_USER}" --property=Linger 2>/dev/null | grep -qx 'Linger=yes'; then
        ok "lingering already enabled"
    else
        say "🌙 Enabling lingering for '${TARGET_USER}'"
        loginctl enable-linger "${TARGET_USER}"
    fi

    # 4. cgroup delegation. A rootless k3s runs inside the user's own cgroup, and it refuses to
    #    start without the cpuset controller — `failed to find cpuset cgroup (v2)` — while
    #    systemd's default delegate list for user@.service is cpu/memory/pids only. The symptom
    #    is a cluster whose server container reports Up while nothing listens on 6443, and a
    #    `k3d cluster start` that waits forever. It is a drop-in because the vendor unit is not
    #    ours to edit, and the manager has to be restarted for its subtree to gain the
    #    controllers.
    local delegate_dir="/etc/systemd/system/user@.service.d"
    local delegate="${delegate_dir}/delegate.conf"
    local delegate_changed=0
    if ! grep -qs 'cpuset' "${delegate}"; then
        say "🧩 Delegating cpuset/io to the user manager (rootless k3s needs them)"
        mkdir -p "${delegate_dir}"
        printf '[Service]\nDelegate=cpu cpuset io memory pids\n' > "${delegate}"
        delegate_changed=1
        systemctl daemon-reload
    else
        ok "cpuset already delegated to the user manager"
    fi

    # 5. The netlink send buffer. kube-proxy hands the kernel one table per sync, and the dev
    #    cluster's Services (every suite's, two ports each) grew that table past the default
    #    208 KB cap: the write fails with `sendmsg() failed: Message too large`, kube-proxy
    #    retries every 30 s for ever and its rules stay frozen at the last snapshot that fit.
    #    A rollout then leaves every Service DNATting to the pod it replaced — calls between
    #    realms answer `EHOSTUNREACH` (`could not reach http://login…` in blong-agent) — until
    #    something recreates the node's tables. The cap is per network namespace, and a
    #    container's namespace takes the host's value when it is created, so running node
    #    containers pick it up on restart.
    local wmem_conf="/etc/sysctl.d/99-blong-netlink.conf"
    if ! grep -qs '^net.core.wmem_max' "${wmem_conf}"; then
        say "📨 Raising net.core.wmem_max to 2097152 (kube-proxy's table needs the room)"
        printf 'net.core.wmem_max = 2097152\n' > "${wmem_conf}"
    fi
    sysctl -qw net.core.wmem_max=2097152 || warn "net.core.wmem_max did not change"
    if [[ "$(cat /proc/sys/net/core/wmem_max 2>/dev/null || echo 0)" -ge 2097152 ]]; then
        ok "net.core.wmem_max is $(cat /proc/sys/net/core/wmem_max)"
    else
        warn "net.core.wmem_max is $(cat /proc/sys/net/core/wmem_max); kube-proxy's table may not fit"
    fi

    # 6. The socket k3d and DOCKER_HOST reach podman through.
    #
    #    loginctl launches user@<uid>.service, and that manager is what creates /run/user/<uid>
    #    and its private bus. It is asynchronous: asking systemctl --user before the bus exists
    #    fails with "Failed to connect to bus: No such file or directory", which reads like a
    #    broken podman rather than a manager that has not started yet. Wait for the bus, then
    #    fall back to a login session — `su -` goes through PAM, which starts the same manager.
    local runtime_dir="/run/user/${TARGET_UID}"
    if [[ ${delegate_changed} -eq 1 && -S "${runtime_dir}/systemd/private" ]]; then
        # Only the user manager, not the user's sessions: a worker's own unit is a system one,
        # and the podman socket it may be using is re-enabled below.
        say "♻️  Restarting the user manager for '${TARGET_USER}' to pick up the delegation"
        systemctl restart "user@${TARGET_UID}" || warn "user@${TARGET_UID} did not restart cleanly"
        rm -f "${runtime_dir}/systemd/private"
    fi
    local waited=0
    while [[ ! -S "${runtime_dir}/systemd/private" && ${waited} -lt 40 ]]; do
        sleep 0.5
        waited=$((waited + 1))
    done

    say "🔌 Starting the podman user socket for '${TARGET_USER}'"
    if [[ -S "${runtime_dir}/systemd/private" ]]; then
        as_user systemctl --user enable --now podman.socket ||
            die "podman.socket did not start: run 'systemctl --user status podman.socket' as ${TARGET_USER}."
    else
        warn "the user manager for '${TARGET_USER}' is not up after 20s; starting it through a login session"
        su - "${TARGET_USER}" -c 'systemctl --user enable --now podman.socket' ||
            die "the user manager for ${TARGET_USER} will not start: journalctl -u user@${TARGET_UID} -n 30"
    fi

    # The socket lives under the user's runtime dir, which root does not share.
    local sock="${runtime_dir}/podman/podman.sock"
    for _ in $(seq 1 20); do [[ -S "${sock}" ]] && break; sleep 0.5; done
    if [[ ! -S "${sock}" ]]; then
        systemctl status "user@${TARGET_UID}" --no-pager -n 20 >&2 || true
        die "podman socket did not appear at ${sock}"
    fi
    ok "podman socket at ${sock}"

    # Read the delegation back rather than trust the drop-in: the controllers come from the
    # user manager's own subtree, so a manager that did not restart leaves the file in place
    # and the cluster still failing.
    local controllers
    controllers="$(cat "/sys/fs/cgroup/user.slice/user-${TARGET_UID}.slice/cgroup.controllers" 2>/dev/null || true)"
    if [[ "${controllers}" == *cpuset* ]]; then
        ok "user slice delegates: ${controllers}"
    else
        warn "the user slice still delegates only '${controllers}' — rootless k3s will fail with"
        warn "'failed to find cpuset cgroup (v2)'; check ${delegate} and user@${TARGET_UID}"
    fi

    # 7. Playwright's system libraries. Only the browser suites need them, and installing them
    #    is a package list that Playwright maintains, so it is asked rather than copied here.
    if [[ ${WITH_PLAYWRIGHT} -eq 1 ]]; then
        if [[ -z "${BLONG_CLONE}" || ! -d "${BLONG_CLONE}" ]]; then
            warn "--with-playwright needs BLONG_CLONE=<a blong clone>; skipping"
        elif ! as_user bash -lc 'command -v node >/dev/null'; then
            warn "--with-playwright needs Node; run the user phase first, then re-run"
        else
            # The font set is installed from apt unconditionally: `install-deps` is the authority
            # on the library list, but it is also the step that fails quietly when the binary is
            # not resolvable (a pnpm workspace has no playwright at its root, so `npx playwright`
            # there fetches something else and the run can look successful while installing
            # nothing). A browser without these still renders — and every visual baseline then
            # differs by about one percent of its pixels, which is hard to read as "missing font".
            say "🎭 Installing the browser font set"
            apt-get install -y -qq --no-install-recommends \
                fonts-liberation fonts-noto-color-emoji fonts-freefont-ttf fonts-unifont ||
                warn "the font packages did not install; visual snapshots will drift"

            # The rest of the library list comes from Playwright, through the one package that
            # depends on it rather than through the workspace root. It is run with the dev user's
            # node, because the binary's `#!/usr/bin/env node` finds nothing on root's PATH — the
            # same wiring gap that made `npx` "not found" in an earlier version of this step.
            local pw="" node_bin=""
            node_bin="$(as_user bash -lc 'command -v node' 2>/dev/null || true)"
            pw="$(find "${BLONG_CLONE}" -maxdepth 4 -path '*/node_modules/.bin/playwright' -print -quit 2>/dev/null || true)"
            if [[ -n "${pw}" && -n "${node_bin}" ]]; then
                say "🎭 Installing Playwright system libraries ($(dirname "${pw}"))"
                "${node_bin}" "${pw}" install-deps chromium ||
                    warn "playwright install-deps failed; the browser suites will name what is missing"
            else
                warn "playwright deps skipped (node='${node_bin:-none}' binary='${pw:-none}')"
            fi
        fi
    fi

    # 8. Egress to the shared Hindsight server. copilot-runtime.sh's lockdown denies outbound
    #    traffic to the LAN ranges, and a worker wants that everywhere except here: the memory
    #    index is an HTTP service on the same LAN. A deny is matched in rule order, so the
    #    allowance has to sit at the top rather than be appended below it.
    if [[ -n "${HINDSIGHT_URL}" ]]; then
        if ! command -v ufw >/dev/null 2>&1; then
            warn "ufw is not installed; open ${HINDSIGHT_URL} in whatever firewall this host uses"
        else
            local hs_host hs_port hs_ip
            hs_host="${HINDSIGHT_URL#*://}"
            hs_host="${hs_host%%/*}"
            hs_port="${hs_host##*:}"
            hs_host="${hs_host%%:*}"
            [[ "${hs_port}" =~ ^[0-9]+$ ]] || hs_port=8888
            hs_ip="$(getent ahostsv4 "${hs_host}" | awk 'NR == 1 {print $1}')"
            if [[ -z "${hs_ip}" ]]; then
                warn "cannot resolve ${hs_host}; no egress rule written"
            elif ufw status 2>/dev/null | grep -qE "${hs_ip} ${hs_port}/tcp.*ALLOW OUT"; then
                ok "egress to ${hs_ip}:${hs_port} already allowed"
            else
                say "🛡️  Allowing egress to ${hs_host} (${hs_ip}:${hs_port}) for the shared memory index"
                ufw insert 1 allow out to "${hs_ip}" port "${hs_port}" proto tcp
            fi
        fi
    fi

    # 9. Hand over. The user phase is re-executed as the dev user because everything it touches
    #    lives under $HOME, and doing it as root would leave the files unreadable to them.
    if [[ "${TARGET_USER}" != "$(id -un)" ]]; then
        say ""
        say "👤 Running the user phase as '${TARGET_USER}'"
        local forward=(--no-playwright)
        [[ ${WITH_PLAYWRIGHT} -eq 1 ]] && forward=(--with-playwright)
        [[ -n "${HINDSIGHT_URL}" ]] && forward+=(--hindsight "${HINDSIGHT_URL}" --hindsight-bank "${HINDSIGHT_BANK}")
        # The child inherits this shell's cwd, and a sudo run starts in the invoker's home —
        # often unreadable to the dev user, which makes `find` and every tool that calls
        # getcwd() complain. Start the hand-over from the user's own home instead.
        cd "${TARGET_HOME}" 2>/dev/null || cd /
        runuser -u "${TARGET_USER}" -- env \
            XDG_RUNTIME_DIR="/run/user/${TARGET_UID}" \
            BLONG_CLONE="${BLONG_CLONE}" \
            bash "${SELF}" --user-only "${forward[@]}"
    else
        user_phase
    fi
}

# ══ user phase ════════════════════════════════════════════════════════════════
user_phase() {
    export NVM_DIR="${TARGET_HOME}/.nvm"
    mkdir -p "${LOCAL_BIN}"

    # 0. Container runtime configuration for this user, in two keys with two different failure
    #    modes behind them.
    #
    #    `log_driver`: podman defaults to journald, which a `copilot` session cannot read, so
    #    `podman logs` prints nothing — and k3d starts nodes in sequence, waiting for a
    #    "Successfully registered node" line before starting the next, so it waits for ever with
    #    a server that is up and an agent that was never started.
    #
    #    `network_backend`: with CNI, container names do not resolve, so a k3d agent cannot
    #    reach its server by name. netavark and aardvark-dns are only Recommends of podman and
    #    are silently replaced by CNI when absent. The key is `network_backend` — a plain
    #    `backend` is ignored without a word and podman stays on CNI.
    #
    #    The podman service behind the socket reads this file once at startup, so it is
    #    restarted for a change to reach containers created afterwards; running containers keep
    #    running.
    local containers_conf="${TARGET_HOME}/.config/containers/containers.conf"
    mkdir -p "$(dirname "${containers_conf}")"
    touch "${containers_conf}"

    # Add "key = value" under a section header when the key is not already there. Returns 0
    # when it wrote something, 1 when the setting was already present.
    ensure_conf_line() {
        local file="$1" section="$2" line="$3" key="${3%% *}"
        grep -qs "^${key}" "${file}" && return 1
        if grep -qs "^${section}$" "${file}"; then
            awk -v s="${section}" -v l="${line}" '$0 == s && !done {print; print l; done = 1; next} {print}' \
                "${file}" > "${file}.blong-tmp"
            mv "${file}.blong-tmp" "${file}"
        else
            printf '%s\n%s\n' "${section}" "${line}" >> "${file}"
        fi
        return 0
    }

    local conf_changed=0
    ensure_conf_line "${containers_conf}" '[containers]' 'log_driver = "k8s-file"' && conf_changed=1
    if dpkg -s netavark >/dev/null 2>&1; then
        ensure_conf_line "${containers_conf}" '[network]' 'network_backend = "netavark"' && conf_changed=1
    else
        warn "netavark is missing; container names will not resolve (sudo bash $0)"
    fi

    if [[ ${conf_changed} -eq 1 ]]; then
        ok "container runtime configured in ${containers_conf} (file logs, netavark)"
        as_user systemctl --user restart podman.socket >/dev/null 2>&1 ||
            warn "could not restart podman.socket; new containers keep the previous settings"
    else
        ok "container runtime settings already present in ${containers_conf}"
    fi

    # 1. nvm, then the Node major this repo runs on. nvm is the reason a host can hold more
    #    than one major without a distro package deciding which `node` wins.
    if [[ ! -s "${NVM_DIR}/nvm.sh" ]]; then
        say "⬇️  Installing nvm ${NVM_VERSION}"
        curl -fsSL --retry 3 --retry-delay 2 "${NVM_INSTALL_URL}" | PROFILE=/dev/null bash
    else
        ok "nvm already installed at ${NVM_DIR}"
    fi
    # shellcheck disable=SC1091
    . "${NVM_DIR}/nvm.sh"

    if ! nvm ls "${NODE_MAJOR}" 2>/dev/null | grep -q 'v'"${NODE_MAJOR}"'.'; then
        say "⬇️  Installing Node ${NODE_MAJOR} through nvm"
        nvm install "${NODE_MAJOR}"
    else
        ok "Node ${NODE_MAJOR} already installed ($(nvm version "${NODE_MAJOR}"))"
    fi
    nvm alias default "${NODE_MAJOR}" >/dev/null
    nvm use default >/dev/null
    ok "node $(node --version), npm $(npm --version)"

    # 2. rush, globally: the monorepo's own `common/scripts/install-run-rush.js` pins the
    #    version it builds with, and the global copy is what a person types.
    if command -v rush >/dev/null 2>&1 && rush --version 2>/dev/null | grep -q "${RUSH_VERSION%%\.*}"; then
        ok "rush already installed"
    else
        say "⬇️  Installing @microsoft/rush ${RUSH_VERSION} globally"
        npm install -g --silent "@microsoft/rush@${RUSH_VERSION}"
    fi

    # 3. kubectl and k3d, the two host-side halves of the dev cluster. Both are single static
    #    binaries, so they go into ~/.local/bin and are checked against their published digest
    #    rather than trusted because the transfer succeeded.
    local tmp; tmp="$(mktemp -d)"
    trap 'rm -rf "${tmp:-}"' RETURN
    curl -fsSL --retry 3 --retry-delay 2 -o "${tmp}/kubectl" \
        "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${ARCH}/kubectl"
    curl -fsSL --retry 3 --retry-delay 2 -o "${tmp}/kubectl.sha256" \
        "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${ARCH}/kubectl.sha256"
    ( cd "${tmp}" && echo "$(cat kubectl.sha256)  kubectl" | sha256sum --check --status ) ||
        die "kubectl checksum mismatch for ${KUBECTL_VERSION}; nothing was replaced."
    install -m 755 "${tmp}/kubectl" "${LOCAL_BIN}/kubectl"

    curl -fsSL --retry 3 --retry-delay 2 -o "${tmp}/k3d" \
        "https://github.com/k3d-io/k3d/releases/download/${K3D_VERSION}/k3d-linux-${ARCH}"
    curl -fsSL --retry 3 --retry-delay 2 -o "${tmp}/k3d-checksums.txt" \
        "https://github.com/k3d-io/k3d/releases/download/${K3D_VERSION}/checksums.txt"
    # k3d lists its archives under `_dist/`, so the digest is compared rather than handed to
    # `sha256sum --check`, which would look for the path as written and find no such file.
    local k3d_expected k3d_actual
    k3d_expected="$(grep "_dist/k3d-linux-${ARCH}\$" "${tmp}/k3d-checksums.txt" | awk '{print $1}')"
    k3d_actual="$(sha256sum "${tmp}/k3d" | awk '{print $1}')"
    [[ -n "${k3d_expected}" && "${k3d_expected}" == "${k3d_actual}" ]] ||
        die "k3d checksum mismatch for ${K3D_VERSION}; nothing was replaced."
    install -m 755 "${tmp}/k3d" "${LOCAL_BIN}/k3d"
    ok "kubectl $(${LOCAL_BIN}/kubectl version --client 2>/dev/null | head -1 | sed 's/Client Version: //')"
    ok "k3d $(${LOCAL_BIN}/k3d version 2>/dev/null | grep '^k3d version' | awk '{print $3}')"

    # 4. Shell wiring, in one marker block per file so a re-run replaces it rather than
    #    appending a second copy. `~/.bashrc` covers an interactive shell and `~/.profile` a
    #    login shell — `ssh host 'bash -lc "k3d cluster list"'` reads the second, and a worker
    #    host is driven over ssh. PATH comes first because ~/.local/bin holds the CLIs that
    #    shadow a distro copy; DOCKER_HOST because every container tool here talks to podman
    #    through it and nothing else says which engine to use.
    local block
    block="$(cat <<'EOF'
# >>> blong host >>>
# Written by realm/blong-agent/blong-host.sh; re-run it to update this block.
export PATH="$HOME/.local/bin:$PATH"
# nvm is a shell function, not a binary, so nothing finds node or npm until this is sourced —
# the installer ran with PROFILE=/dev/null to keep these files ours to rewrite.
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
[ -s "$NVM_DIR/bash_completion" ] && \. "$NVM_DIR/bash_completion"
# k3d and the container tools ask this socket which engine to use. It is podman here, never
# docker: the dev cluster runs rootless as this user.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DOCKER_HOST="unix://${XDG_RUNTIME_DIR}/podman/podman.sock"
export DOCKER_SOCK="${XDG_RUNTIME_DIR}/podman/podman.sock"
# <<< blong host <<<
EOF
)"
    local rc
    for rc in "${TARGET_HOME}/.bashrc" "${TARGET_HOME}/.profile"; do
        touch "${rc}"
        if grep -qF "${MARKER_BEGIN}" "${rc}"; then
            # Replace the old block: everything between the markers, inclusive.
            awk -v b="${MARKER_BEGIN}" -v e="${MARKER_END}" -v repl="${block}" '
                $0 == b {printing=1; print repl; next}
                $0 == e {printing=0; next}
                !printing {print}
            ' "${rc}" > "${rc}.blong-tmp"
            mv "${rc}.blong-tmp" "${rc}"
            ok "shell block refreshed in $(basename "${rc}")"
        else
            printf '\n%s\n' "${block}" >> "${rc}"
            ok "shell block appended to $(basename "${rc}")"
        fi
    done

    # 5. The repo's own CLIs, when a clone is named. They are TypeScript entry points, so a
    #    symlink is the whole install — and it keeps each clone's copy authoritative.
    if [[ -n "${BLONG_CLONE}" ]]; then
        if [[ ! -f "${BLONG_CLONE}/rush.json" ]]; then
            warn "BLONG_CLONE='${BLONG_CLONE}' has no rush.json; skipping the CLI links"
        else
            local link
            for link in "blong:core/blong-gogo/bin/blong.ts" \
                        "blong-watch:core/blong-gogo/bin/blong-watch.ts" \
                        "blong-dev:tools/blong-dev/bin/blong-dev.ts"; do
                local name="${link%%:*}" rel="${link#*:}"
                if [[ -f "${BLONG_CLONE}/${rel}" ]]; then
                    chmod +x "${BLONG_CLONE}/${rel}" 2>/dev/null || true
                    ln -sfn "${BLONG_CLONE}/${rel}" "${LOCAL_BIN}/${name}"
                else
                    warn "${rel} not found in ${BLONG_CLONE}; ${name} not linked"
                fi
            done
            ok "linked blong, blong-watch and blong-dev from ${BLONG_CLONE}"
        fi
    fi

    # 6. The shared semantic index. `.hindsight_rc` is developer-local and gitignored, and a
    #    hand-written `hindsight:` block wins over this one — the setting is only appended when
    #    the file has none.
    if [[ -n "${HINDSIGHT_URL}" ]]; then
        local devrc="${TARGET_HOME}/.hindsight_rc"
        if [[ -f "${devrc}" ]] && grep -qE '^hindsight:' "${devrc}"; then
            ok "hindsight already configured in ${devrc}"
        else
            {
                printf '\n# Written by realm/blong-agent/blong-host.sh: the derived memory index this host reads.\n'
                printf 'hindsight:\n'
                printf '    url: %s\n' "${HINDSIGHT_URL}"
                printf '    bank: %s\n' "${HINDSIGHT_BANK}"
            } >> "${devrc}"
            ok "hindsight ${HINDSIGHT_URL} (bank ${HINDSIGHT_BANK}) written to ${devrc}"
        fi
        # The rule that lets it through is the root phase's; here the question is only whether
        # the server answers, because a wrong URL looks exactly like a blocked port.
        if ! curl -fsS -o /dev/null --max-time 5 "${HINDSIGHT_URL%/}/health" 2>/dev/null; then
            warn "${HINDSIGHT_URL} does not answer from this host"
            say "   If the firewall is the reason, re-run the root phase, which inserts the"
            say "   egress rule above copilot-runtime.sh's LAN deny:"
            say "     sudo bash ${SELF} --hindsight ${HINDSIGHT_URL}"
        fi
    fi

    export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    export DOCKER_HOST="unix://${XDG_RUNTIME_DIR}/podman/podman.sock"
    verify || true

    say ""
    if [[ ! -S "${DOCKER_HOST#unix://}" ]]; then
        warn "The podman socket is not up yet."
        say "   Finish the root phase on this host:"
        say "     sudo bash ${SELF}"
    else
        say "Next: create this host's own dev cluster (§ its own back ends, same hindsight):"
        say "     bash $(dirname "${SELF}")/k3d-create.sh"
    fi
}

# ══ run ═══════════════════════════════════════════════════════════════════════
if [[ "${PHASE}" == "root" ]]; then
    root_phase
    say ""
    say "✅ blong host provisioned."
else
    user_phase
fi
