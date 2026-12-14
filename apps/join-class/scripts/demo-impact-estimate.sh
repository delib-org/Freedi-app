#!/usr/bin/env bash
# Live demo of the impact estimate on Class proposals: "a simulation with 5 students".
#
# Seeds a FRESH lesson on this worktree's own emulator suite (solo ports), with
# five students at one table, ready to write at Proposals, the feature on with
# the cost-of-living pack and the question "איך מתמודדים עם יוקר המחיה בישראל?".
# Then opens six separate Chrome windows: one per student (already signed in
# and seated) and one with the teacher's console.
#
# Before running (repo root, each in its own terminal):
#   npm run emulators:solo
#   cd apps/join-class && npx vite --port 3037 --strictPort
#       (apps/join-class/.env.development.local must hold the solo ports:
#        VITE_EMULATOR_AUTH_PORT=9119  VITE_EMULATOR_FIRESTORE_PORT=8101
#        VITE_EMULATOR_FUNCTIONS_PORT=5021)
#
# Usage:
#   bash apps/join-class/scripts/demo-impact-estimate.sh               seed + open the windows
#   bash apps/join-class/scripts/demo-impact-estimate.sh --classmates  the class also sees the estimates while rating
#   bash apps/join-class/scripts/demo-impact-estimate.sh --no-windows  seed and print the links only
#   bash apps/join-class/scripts/demo-impact-estimate.sh --verify      dry run (one real model call), then closes
#   bash apps/join-class/scripts/demo-impact-estimate.sh --close       close the demo windows, delete their profiles
#
# Options by environment: DEMO_PORT (default 3037, the Class dev server),
# DEMO_PROFILES_DIR (default ~/.class-students-impact-demo; the saved
# ~/.class-students profiles are never touched), DEMO_SCREEN_WIDTH.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"

set -a
# shellcheck source=../../../env/ports.solo.sh
source "$ROOT/env/ports.solo.sh"
set +a

# "localhost", never 127.0.0.1: the app talks to the emulators only on that hostname.
export JOIN_CLASS_URL="http://localhost:${DEMO_PORT:-3037}"
export E2E_FUNCTIONS_PORT="${VITE_EMULATOR_FUNCTIONS_PORT}"
export GCLOUD_PROJECT="${AGORA_PROJECT_ID}"

cd "$HERE/.."
exec node scripts/demo-impact-estimate.mjs "$@"
