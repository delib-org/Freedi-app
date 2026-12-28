#!/usr/bin/env bash
# ship.sh merge                  the checked branch into dev and main, both pushed together
# ship.sh pending  <surface>...  what is in dev on these surfaces and was never deployed
# ship.sh deployed <surface>...  note that HEAD is what production runs on these surfaces
# Surface: an app's folder name, main, functions or rules. Never forces, never switches a branch.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
stop() { echo "STOP: $*" >&2; exit 1; }
paths_of() {
  case "$1" in
    main) echo "src public index.html packages" ;;
    functions) echo "functions/src packages/shared-types/src" ;;
    rules) echo "firestore.rules storage.rules" ;;
    *) [[ -d "apps/$1" ]] || stop "no surface '$1'"; echo "apps/$1 packages" ;;
  esac
}

case "${1:-}" in
pending)
  shift; [[ $# -gt 0 ]] || stop "name a surface"; git fetch -q origin dev
  for s in "$@"; do
    paths="$(paths_of "$s")"
    if git rev-parse -q --verify "refs/deployed/$s" >/dev/null; then
      out="$(git log --no-merges --format='  %h %ad %s' --date=short "refs/deployed/$s..origin/dev" -- $paths)"
      if [[ -n "$out" ]]; then echo "$s: waiting in dev:"; echo "$out"; else echo "$s: nothing is waiting"; fi
    else
      echo "$s: UNKNOWN, no deploy was noted yet. Newest changes in dev:"
      git log --no-merges -8 --format='  %h %ad %s' --date=short origin/dev -- $paths
    fi
  done ;;
deployed)
  shift; [[ $# -gt 0 ]] || stop "name a surface"
  for s in "$@"; do paths_of "$s" >/dev/null; git update-ref "refs/deployed/$s" HEAD; echo "$s = $(git rev-parse --short HEAD)"; done ;;
merge)
  HEAD_SHA="$(git rev-parse HEAD)"; PASS="$(git rev-parse --absolute-git-dir)/fast-ship-passed"
  [[ -z "$(git status --porcelain)" ]] || stop "uncommitted changes"
  [[ -f "$PASS" && "$(cat "$PASS")" == "$HEAD_SHA" ]] || stop "the tests did not pass on this commit. Run check.sh"
  git fetch -q origin dev main
  for b in origin/dev origin/main dev main; do
    git merge-base --is-ancestor "$b" HEAD || stop "$b has commits this branch lacks. Merge it in (or push it, if it is unpushed work), then check.sh again"
  done
  # This job would deploy every function at once. It is switched off on GitHub, not in the code.
  state="$(gh workflow list --all --json name,state --jq '.[] | select(.name | startswith("Deploy to Firebase")) | .state')" || stop "cannot ask GitHub about its deploy job"
  [[ -z "$state" || "$state" == disabled_* ]] || stop "GitHub's 'Deploy to Firebase' job is ON: a push to main would deploy everything"
  echo "main gets $(git rev-list --count origin/main..HEAD) commits, dev gets $(git rev-list --count origin/dev..HEAD)"
  git push --atomic origin "HEAD:refs/heads/dev" "HEAD:refs/heads/main"
  for b in dev main; do
    wt="$(git worktree list --porcelain | awk -v b="refs/heads/$b" '/^worktree /{w=substr($0,10)} $0=="branch " b{print w}')"
    if [[ -z "$wt" ]]; then git fetch -q . "HEAD:$b" && echo "local $b moved"
    elif git -C "$wt" merge -q --ff-only "$HEAD_SHA" 2>/dev/null; then echo "local $b moved in $wt"
    else echo "NOTE: local $b in $wt has work in the way; it stays behind GitHub"; fi
  done
  echo "MERGED $(git rev-parse --short HEAD) into dev and main" ;;
*) sed -n '2,5p' "$0"; exit 64 ;;
esac
