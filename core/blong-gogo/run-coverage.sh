#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CORE_DIR="$(dirname "$SCRIPT_DIR")"
REPO_DIR="$(dirname "$CORE_DIR")"

cd "$REPO_DIR"

# --- Contributor check (can run before c8 is needed) -----------------------
# A package whose .tap/coverage JSON references blong-gogo/src is a gogo
# contributor; every such package must be in the merge set or its hits silently
# disappear from the merged report.
COVER_PKGS=()
if [ -n "${COVERAGE_PACKAGES:-}" ]; then
    read -r -a COVER_PKGS <<< "$COVERAGE_PACKAGES"
else
    COVER_PKGS=(blong-gogo framework blong-int-adapter blong-marine blong-suite blong-cli blong-kukum blong-eip blong-generate handler-test-poc blong-dev blong-kopi blong-party blong-realm blong-access blong-gateway blong-commander blong-core blong-int-sql blong-int-runtime blong-sim-api blong-sim-tcp blong-int-kustomize blong-agent blong-kustomize blong-chat config-hot-reload blong-sport blong-chain blong-lib blong-cucumber blong-blob blong-feedback blong-ticket blong-viewer blong-ci-report blong-log blong-ttk blong-allure blong-asset blong-fn blong-mle blong-mock blong-template blong-analytics blong-fs lukaot)
fi

# Map a coverage package name to its path relative to the repo root.
pkg_path() {
    case "$1" in
        blong-gogo)        echo "core/blong-gogo" ;;
        framework)         echo "test/framework" ;;
        blong-int-adapter) echo "test/blong-int-adapter" ;;
        blong-marine)      echo "demo/blong-marine" ;;
        blong-suite)       echo "suite/blong-suite" ;;
        blong-cli)         echo "demo/blong-cli" ;;
        blong-eip)         echo "demo/blong-eip" ;;
        blong-generate)    echo "demo/blong-generate" ;;
        handler-test-poc)  echo "demo/handler-test-poc" ;;
        blong-dev)         echo "tools/blong-dev" ;;
        blong-kukum)       echo "core/blong-kukum" ;;
        blong-kopi)        echo "core/blong-kopi" ;;
        blong-realm)       echo "core/blong-realm" ;;
        blong-party)       echo "realm/blong-party" ;;
        blong-access)      echo "realm/blong-access" ;;
        blong-gateway)     echo "realm/blong-gateway" ;;
        blong-commander)   echo "realm/blong-commander" ;;
        blong-core)        echo "realm/blong-core" ;;
        blong-int-sql)     echo "test/blong-int-sql" ;;
        blong-int-runtime) echo "test/blong-int-runtime" ;;
        blong-sim-api)     echo "test/blong-sim-api" ;;
        blong-sim-tcp)     echo "test/blong-sim-tcp" ;;
        blong-int-kustomize) echo "test/blong-int-kustomize" ;;
        blong-agent)       echo "realm/blong-agent" ;;
        blong-kustomize)   echo "realm/blong-kustomize" ;;
        blong-chat)        echo "realm/blong-chat" ;;
        config-hot-reload) echo "core/config-hot-reload" ;;
        blong-sport)       echo "realm/blong-sport" ;;
        blong-chain)       echo "core/blong-chain" ;;
        blong-lib)         echo "core/blong-lib" ;;
        blong-cucumber)    echo "core/blong-cucumber" ;;
        blong-blob)        echo "realm/blong-blob" ;;
        blong-feedback)    echo "realm/blong-feedback" ;;
        blong-ticket)      echo "realm/blong-ticket" ;;
        blong-viewer)      echo "realm/blong-viewer" ;;
        blong-ci-report)   echo "test/blong-ci-report" ;;
        blong-log)         echo "tools/blong-log" ;;
        blong-ttk)         echo "tools/blong-ttk" ;;
        blong-allure)      echo "core/blong-allure" ;;
        blong-asset)       echo "core/blong-asset" ;;
        blong-fn)          echo "core/blong-fn" ;;
        blong-mle)         echo "core/blong-mle" ;;
        blong-mock)        echo "core/blong-mock" ;;
        blong-template)    echo "core/blong-template" ;;
        blong-analytics)   echo "realm/blong-analytics" ;;
        blong-fs)          echo "realm/blong-fs" ;;
        lukaot)            echo "core/lukaot" ;;
        *)                 echo "" ;;
    esac
}

included_paths=()
missing_contributors=()
for name in "${COVER_PKGS[@]}"; do
    rel="$(pkg_path "$name")"
    if [ -z "$rel" ]; then
        echo "run-coverage.sh: WARNING unknown coverage package '$name', skipping" >&2
        continue
    fi
    if [ ! -d "$REPO_DIR/$rel" ]; then
        echo "run-coverage.sh: WARNING package $rel not found, skipping" >&2
        continue
    fi
    included_paths+=("$rel")
done

check_contributors() {
    local dir rel
    for dir in core realm test demo suite tools; do
        [ -d "$REPO_DIR/$dir" ] || continue
        for rel in "$REPO_DIR/$dir"/*; do
            [ -d "$rel" ] || continue
            [ -d "$rel/.tap/coverage" ] || continue
            if grep -q 'blong-gogo/src' "$rel"/.tap/coverage/*.json 2>/dev/null; then
                rel="${rel#"$REPO_DIR/"}"
                local found=0 p
                for p in "${included_paths[@]}"; do
                    [ "$p" = "$rel" ] && found=1 && break
                done
                if [ "$found" -eq 0 ]; then
                    missing_contributors+=("$rel")
                fi
            fi
        done
    done
    if [ "${#missing_contributors[@]}" -gt 0 ]; then
        if [ "${COVERAGE_ALLOW_UNMERGED_CONTRIBUTORS:-0}" = "1" ]; then
            echo "run-coverage.sh: WARNING packages reference blong-gogo/src but are not merged: ${missing_contributors[*]}" >&2
        else
            echo "run-coverage.sh: ERROR package(s) reference core/blong-gogo/src but are not in the merge set: ${missing_contributors[*]}" >&2
            echo "Add them to COVER_PKGS/pkg_path or override with COVERAGE_ALLOW_UNMERGED_CONTRIBUTORS=1" >&2
            return 1
        fi
    fi
    return 0
}

check_contributors || exit 1
if [ "${COVERAGE_CHECK_ONLY:-0}" = "1" ]; then
    exit 0
fi

# --- Locate c8 (hoisted into the pnpm store by the tap toolchain) ----------
C8=""
for candidate in \
    "$REPO_DIR/common/temp/node_modules/.pnpm/node_modules/.bin/c8" \
    "$CORE_DIR/blong-gogo/node_modules/.bin/c8" \
    "$REPO_DIR/node_modules/.bin/c8"; do
    if [ -x "$candidate" ]; then
        C8="$candidate"
        break
    fi
done
if [ -z "$C8" ]; then
    echo "run-coverage.sh: ERROR: c8 binary not found (expected in common/temp pnpm store)" >&2
    exit 1
fi

# --- Staging dir: raw V8 (tap/Playwright) + istanbul (vitest) coverage JSON --
# Coverage is merged from every package that produced any. The dir is rebuilt
# on each run so stale files can never distort the aggregated report.
STAGE="$CORE_DIR/blong-gogo/.tap/coverage-merge"
rm -rf "$STAGE"
mkdir -p "$STAGE"

merged=0
for name in "${COVER_PKGS[@]}"; do
    rel="$(pkg_path "$name")"
    [ -n "$rel" ] || continue
    pkg="$REPO_DIR/$rel"
    [ -d "$pkg" ] || continue
    pkg_files=0
    pkg_gogo=0
    if [ -d "$pkg/.tap/coverage" ]; then
        while IFS= read -r f; do
            cp -f "$f" "$STAGE/$name-$(basename "$f")"
            merged=$((merged + 1))
            pkg_files=$((pkg_files + 1))
            if grep -q 'blong-gogo/src' "$f" 2>/dev/null; then
                pkg_gogo=$((pkg_gogo + 1))
            fi
        done < <(find "$pkg/.tap/coverage" -maxdepth 1 -type f -name '*.json' 2>/dev/null | sort)
    fi
    if [ "$pkg_files" -gt 0 ]; then
        echo "run-coverage.sh: $name ($rel): $pkg_files file(s), $pkg_gogo referencing blong-gogo/src"
    fi
done

echo "run-coverage.sh: merged $merged V8 coverage file(s) from ${#COVER_PKGS[@]} package(s)"
if [ "$merged" -eq 0 ]; then
    echo "run-coverage.sh: ERROR: no coverage JSON found in any package — did ci-test run before ci-coverage?" >&2
    exit 1
fi

gogo_refs=$(grep -l 'blong-gogo/src' "$STAGE"/*.json 2>/dev/null | wc -l)
echo "run-coverage.sh: $gogo_refs merged file(s) reference blong-gogo/src"

# 1) Convert the server V8 coverage into an istanbul coverage map.
SERVER_MAP="$CORE_DIR/blong-gogo/.tap/coverage-map"
rm -rf "$SERVER_MAP"
mkdir -p "$SERVER_MAP"
INCLUDE_ARGS=()
for rel in "${included_paths[@]}"; do
    if [ "$rel" = "core/blong-gogo" ]; then
        INCLUDE_ARGS+=(--include "core/blong-gogo/src/**/*.ts")
    else
        INCLUDE_ARGS+=(--include "$rel/**/*.ts")
    fi
done
"$C8" report \
    --all \
    --temp-directory "$STAGE" \
    "${INCLUDE_ARGS[@]}" \
    --exclude "**/*.test.*" "**/*.d.ts" \
    --reporter json \
    -o "$SERVER_MAP"
if [ ! -f "$SERVER_MAP/coverage-final.json" ]; then
    echo "run-coverage.sh: ERROR: c8 did not produce coverage-final.json" >&2
    exit 1
fi

# 2) blong-browser coverage (vitest) is already an istanbul map with real hits.
BROWSER_JSON="$REPO_DIR/core/blong-browser/coverage/coverage-final.json"

# 3) Merge and render the unified lcov + HTML report with istanbul. c8's report
#    cannot read istanbul maps (it reports vitest coverage as 0%), so we unify
#    the server map (c8 --reporter json) and the browser map (vitest) here.
COVER_ARGS=("$REPO_DIR/coverage" "$SERVER_MAP/coverage-final.json")
if [ -f "$BROWSER_JSON" ]; then
    COVER_ARGS+=("$BROWSER_JSON")
    echo "run-coverage.sh: including vitest coverage for blong-browser"
fi
C8_BIN_DIR="$(dirname "$C8")" REPO_DIR="$REPO_DIR" node \
    "$CORE_DIR/blong-gogo/mergeCoverage.mjs" "${COVER_ARGS[@]}"

# 4) Guard: never silently ship a report without framework coverage.
gogo_sf=$(grep -c 'core/blong-gogo/src' coverage/lcov.info 2>/dev/null || true)
echo "run-coverage.sh: lcov.info reports $gogo_sf blong-gogo source file(s)"
if [ "$gogo_sf" -eq 0 ] && [ "${COVERAGE_ALLOW_NO_GOGO:-0}" != "1" ]; then
    echo "run-coverage.sh: ERROR: aggregated report contains no core/blong-gogo coverage (merged $merged JSON(s), $gogo_refs referencing gogo). Set COVERAGE_ALLOW_NO_GOGO=1 to ignore." >&2
    exit 1
fi

# Leave the tree tidy: staging + server-map dirs are transient.
rm -rf "$STAGE" "$SERVER_MAP"
