#!/usr/bin/env bash
# A clean branch from the newest dev, in a worktree that is kept between tasks.
# Usage:  start.sh <branch> <app>[,functions,...]        FAST_WT=<path> for another worktree
set -euo pipefail
BRANCH="${1:?usage: start.sh <branch> <apps>}"; APPS="${2:?name the app, for example join-class,functions}"
ROOT="$(cd "$(git rev-parse --git-common-dir)/.." && pwd -P)"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
WT="${FAST_WT:-$(dirname "$ROOT")/Freedi-app.worktrees/fast-ship}"

git -C "$ROOT" fetch -q origin dev main
if [[ -n "$(git -C "$ROOT" log --oneline origin/dev..dev)" ]]; then
  echo "NOTE: local dev has commits that are not on GitHub. They are not in this branch; ship.sh will refuse until they are pushed."
fi
if [[ -e "$WT/.git" ]]; then
  [[ -z "$(git -C "$WT" status --porcelain)" ]] || { echo "STOP: $WT has uncommitted work. Finish it, or set FAST_WT to another path." >&2; exit 1; }
  git -C "$WT" merge-base --is-ancestor HEAD origin/dev || { echo "STOP: $WT holds a branch that did not ship: $(git -C "$WT" branch --show-current)" >&2; exit 1; }
  OLD="$(git -C "$WT" rev-parse HEAD)"
  git -C "$WT" switch -q --no-track -c "$BRANCH" origin/dev
  # Libraries changed since the last task: install again where they did.
  git -C "$WT" diff --name-only "$OLD" HEAD -- '*package.json' '*package-lock.json' | while read -r f; do dirname "$f"; done | sort -u | while read -r d; do
    if [[ -d "$WT/$d/node_modules" ]]; then echo "==> libraries changed in $d"; (cd "$WT/$d" && npm install --no-audit --no-fund --no-save </dev/null >/dev/null); fi
  done
else
  git -C "$ROOT" worktree add -q --no-track -b "$BRANCH" "$WT" origin/dev
fi
bash "$HERE/../../parallel-work/scripts/prep-worktree.sh" "$WT" --apps="$APPS"
if [[ -d "$WT/functions/node_modules" ]]; then
  rm -rf "$WT/functions/node_modules/@freedi/shared-types"; mkdir -p "$WT/functions/node_modules/@freedi/shared-types"
  tar -xzf "$WT"/functions/freedi-shared-types-*.tgz -C "$WT/functions/node_modules/@freedi/shared-types" --strip-components=1
fi
# npm install may rewrite lock files of apps nobody touched.
git -C "$WT" checkout -q -- . 
echo "READY  $WT  ($BRANCH)"
