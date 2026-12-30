#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cp "$project_root/worker/index.js" "$dist_root/server/index.js"
node -e "const fs=require('node:fs');fs.appendFileSync('dist/server/index.js','\\nconst ARCHIVE_JS='+JSON.stringify(fs.readFileSync('archive.js','utf8'))+';')"
node page.mjs
if [[ -f "$project_root/.openai/hosting.json" ]]; then
  cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"
else
  echo '{"d1":"DB"}' > "$dist_root/.openai/hosting.json"
fi
cp -R "$project_root/drizzle" "$dist_root/drizzle"

echo "Built $dist_root"
