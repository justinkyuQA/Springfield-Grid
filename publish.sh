#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
gh auth status >/dev/null
active="$(gh api user --jq .login)"
owner="${GITHUB_OWNER:-$active}"
repo=Springfield-Grid
if gh repo view "$owner/$repo" --json name >/dev/null 2>&1; then
 printf 'Refusing to overwrite the existing repository %s/%s\n' "$owner" "$repo" >&2
 exit 1
fi
if [ -e .git ]; then
 printf 'Refusing to reinitialize an existing checkout. Deploy this checkout manually.\n' >&2
 exit 1
fi
git init -b main
git add .nojekyll index.html style.css app.js park-central.json three.module.js THREE-LICENSE.txt README.md build-map.py make-standalone.py publish.sh traversal.mjs traversal.test.mjs build-city.py test-city.py city-v4 V2/index.html controller.js compat-physics.js canvas-compat.js build-compat.cjs
git commit -m "Build Springfield Grid keyboard map"
gh repo create "$owner/$repo" --public --source=. --remote=origin --push
gh api --method POST "repos/$owner/$repo/pages" --input - <<'JSON'
{"source":{"branch":"main","path":"/"}}
JSON
printf '\nPages build requested. Check the live site after deployment:\nhttps://%s.github.io/%s/\n' "${owner,,}" "$repo"
