#!/usr/bin/env bash
# Open N separate Chrome windows, one per student, against the local Class app.
#
# Every incognito window shares one profile, so they all see the same signed-in
# student. A Chrome started with its own --user-data-dir has its own IndexedDB,
# so each window here signs in as a different anonymous student. The profiles
# persist, so running this again brings back the same students.
#
# Usage:
#   scripts/open-student-browsers.sh [count] [options]
#
#   count            number of students (default 8)
#   --fresh          delete the saved profiles first, so every student is new
#   --path=/xyz      open this path instead of / (e.g. a lesson code link)
#   --port=3017      dev server port (default 3017)
#   --width=420      window width  (default 420)
#   --height=800     window height (default 800)
#
# Examples:
#   npm run students                 # 8 students
#   npm run students -- 4            # 4 students
#   npm run students -- 12 --fresh   # 12 brand-new students
#
# Always uses "localhost": the app only connects to the emulators when the
# hostname is exactly localhost (see isLocalhost in src/lib/firebase.ts).

set -euo pipefail

COUNT=8
FRESH=false
APP_PATH="/"
PORT=3017
WIDTH=420
HEIGHT=800
PROFILES_DIR="$HOME/.class-students"

for arg in "$@"; do
	case "$arg" in
		--fresh) FRESH=true ;;
		--path=*) APP_PATH="${arg#--path=}" ;;
		--port=*) PORT="${arg#--port=}" ;;
		--width=*) WIDTH="${arg#--width=}" ;;
		--height=*) HEIGHT="${arg#--height=}" ;;
		-h|--help) sed -n '2,25p' "$0"; exit 0 ;;
		*)
			if [[ "$arg" =~ ^[0-9]+$ ]] && (( arg > 0 )); then
				COUNT="$arg"
			else
				echo "Unknown argument: $arg (try --help)" >&2
				exit 1
			fi
			;;
	esac
done

[[ "$APP_PATH" == /* ]] || APP_PATH="/$APP_PATH"
URL="http://localhost:${PORT}${APP_PATH}"

if ! curl -s -o /dev/null --max-time 3 "http://localhost:${PORT}/"; then
	echo "Nothing is answering on http://localhost:${PORT}/ - start the Class dev server first." >&2
	exit 1
fi

if [[ "$FRESH" == true ]]; then
	echo "Removing saved student profiles in $PROFILES_DIR"
	rm -rf "$PROFILES_DIR"
fi
mkdir -p "$PROFILES_DIR"

echo "Opening $COUNT student windows at $URL"
for ((i = 1; i <= COUNT; i++)); do
	open -na "Google Chrome" --args \
		--user-data-dir="$PROFILES_DIR/student-$i" \
		--no-first-run \
		--no-default-browser-check \
		--window-size="${WIDTH},${HEIGHT}" \
		--window-position="$(( ((i - 1) % 6) * (WIDTH / 2) )),$(( ((i - 1) / 6) * 60 ))" \
		"$URL"
done

echo "Done. Profiles live in $PROFILES_DIR (use --fresh for new students)."
