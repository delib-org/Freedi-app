#!/usr/bin/env bash
# Every check of everything this branch touches, side by side. When all pass, it notes the
# commit, and ship.sh merges only that commit.
# Usage:  check.sh            run        check.sh --list     only show what would run
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
BASE="$(git merge-base origin/dev HEAD)"; PASS="$(git rev-parse --absolute-git-dir)/fast-ship-passed"
LIST="${1:-}"
[[ "$LIST" == --list || -z "$(git status --porcelain)" ]] || { echo "STOP: commit first; only a commit can be checked." >&2; git status --short >&2; exit 1; }
FILES="$(git diff --name-only "$BASE" HEAD)"
[[ -n "$FILES" ]] || { echo "STOP: this branch changes nothing." >&2; exit 1; }

has() { grep -qE "$1" <<<"$FILES"; }
DIRS="$(grep -oE '^apps/[^/]+' <<<"$FILES" | sort -u)"
has '^functions/' && DIRS+=$'\nfunctions'
has '^(src/|public/|index\.html|vite\.config|package(-lock)?\.json|tsconfig)' && DIRS+=$'\n.'
for p in $(grep -oE '^packages/[^/]+' <<<"$FILES" | sort -u); do
  DIRS+=$'\n'"$p"
  name="$(node -p "require('./$p/package.json').name")"
  # Whoever imports a changed package is checked too, also through another package.
  for d in . functions apps/* packages/*; do
    src="$d/src"; [[ -d "$src" ]] || src="$d/app"
    [[ -d "$src" ]] && grep -rqF --include='*.ts' --include='*.tsx' "$name" "$src" && DIRS+=$'\n'"$d"
  done
done
DIRS="$(sort -u <<<"$DIRS" | sed '/^$/d')"
RULES=no; has '^(firestore\.rules|storage\.rules|database\.rules\.json|tests/rules/)' && RULES=yes

LOGS="$(mktemp -d "${TMPDIR:-/tmp}/fast-ship.XXXXXX")"; JOBS="$LOGS/jobs"; : >"$JOBS"; : >"$LOGS/late"
script() { node -p "(require('./$1/package.json').scripts||{})['$2']||''"; }
while read -r d; do
  [[ -n "$d" ]] || continue
  for s in typecheck lint test; do
    cmd="$(script "$d" $s)"; args=""
    if [[ -z "$cmd" ]]; then
      [[ "$s" == typecheck && -f "$d/tsconfig.json" ]] && echo "$d|typecheck|npx tsc --noEmit" >>"$JOBS"
      continue
    fi
    # Uncapped test workers froze the Mac before.
    [[ "$s" == test && "$cmd" =~ ^(jest|vitest) && "$cmd" != *"&&"* ]] && args=" -- --maxWorkers=3"
    echo "$d|$s|npm run $s$args" >>"$JOBS"
  done
  # Functions are built by their deploy script; building them here would repack shared-types.
  case "$d" in functions|packages/*) continue ;; esac
  late="npm run build"; [[ -n "$(script "$d" perf:gate)" ]] && late+=" && npm run perf:gate"
  echo "$d|build|$late" >>"$LOGS/late"
done <<<"$DIRS"
if [[ $RULES == yes ]]; then
  echo ".|rules|([ -d tests/rules/node_modules ] || npm --prefix tests/rules install --no-package-lock --no-audit --no-fund) && FIRESTORE_EMULATOR_PORT=8101 JAVA_TOOL_OPTIONS=-Xmx4g npx firebase emulators:exec -c firebase.solo.json --project freedi-test --only firestore,database 'npm --prefix tests/rules test'" >>"$LOGS/late"
fi
echo "Touched: ${DIRS//$'\n'/ }  rules: $RULES"
[[ -s "$JOBS" || -s "$LOGS/late" ]] || echo "NOTE: no code is touched, so there is nothing to test."
[[ "$LIST" == --list ]] && { cut -d'|' -f1,2 "$JOBS" "$LOGS/late"; exit 0; }

MISSING="$(while read -r d; do [[ -z "$d" || "$d" == packages/* || -d "$d/node_modules" ]] || echo "$d"; done <<<"$DIRS")"
[[ -z "$MISSING" ]] || { echo "STOP: not installed: $MISSING  (prep-worktree.sh <worktree> --apps=...)" >&2; exit 1; }

export LOGS
one() {
  IFS='|' read -r d name cmd <<<"$1"; log="$LOGS/$(tr '/.' '__' <<<"$d")-$name.log"; from=$(date +%s)
  if (cd "$d" && bash -c "$cmd") >"$log" 2>&1 </dev/null; then echo "PASS  $d $name  $(( $(date +%s) - from ))s"
  else echo "FAIL  $d $name  $log"; echo x >>"$LOGS/failed"; fi
}
export -f one
# Three at a time: more is not faster on ten cores with three test workers each.
for list in "$JOBS" "$LOGS/late"; do tr '\n' '\0' <"$list" | xargs -0 -n1 -P3 bash -c 'one "$1"' _; done

if [[ -e "$LOGS/failed" ]]; then rm -f "$PASS"; echo; echo "RED: $(wc -l <"$LOGS/failed" | tr -d ' ') failed. Nothing may ship."; exit 1; fi
[[ -z "$(git status --porcelain)" ]] || { echo "STOP: the checks changed files:" >&2; git status --short >&2; exit 1; }
git rev-parse HEAD >"$PASS"
echo; echo "GREEN: all passed on $(git rev-parse --short HEAD)"
