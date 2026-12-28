#!/usr/bin/env bash
# After a change in packages/shared-types: build it, pack it into functions/, and set only the
# integrity line of functions/package-lock.json. Commit the result. Run inside the worktree.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
(cd packages/shared-types && npm run build >/dev/null && npm pack --silent >/dev/null)
TGZ="$(basename "$(ls packages/shared-types/freedi-shared-types-*.tgz)")"
mv "packages/shared-types/$TGZ" functions/
rm -rf functions/node_modules/@freedi/shared-types; mkdir -p functions/node_modules/@freedi/shared-types
tar -xzf "functions/$TGZ" -C functions/node_modules/@freedi/shared-types --strip-components=1
git checkout -q -- functions/package-lock.json
python3 -I - "$TGZ" "sha512-$(openssl dgst -sha512 -binary "functions/$TGZ" | base64 | tr -d '\n')" <<'PY'
import re, sys
path = 'functions/package-lock.json'
text = open(path).read()
text, n = re.subn(r'("resolved": "file:' + re.escape(sys.argv[1]) + r'",\s*"integrity": ")[^"]*', lambda m: m.group(1) + sys.argv[2], text)
if n != 1: sys.exit(f'expected one integrity line, found {n}')
open(path, 'w').write(text)
PY
echo "packed functions/$TGZ"
