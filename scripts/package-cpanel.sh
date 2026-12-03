#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" != /* ]]; then
  echo 'Provide an absolute path for the deploy ZIP.' >&2
  exit 1
fi
archive="$1"
project="$(cd "$(dirname "$0")/.." && pwd)"
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
release="${2:-edsoc-next}"
[[ "$release" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 1
app="$staging/$release"
mkdir "$app"
cd "$project"
cp -a .next/standalone/. "$app/"
cp -a .next/static "$app/.next/"
cp -a public archive-media "$app/"
mv "$app/server.js" "$app/server.mjs"
node -e 'const fs=require("node:fs"); const f=process.argv[1]; const p=JSON.parse(fs.readFileSync(f)); p.type="commonjs"; fs.writeFileSync(f,JSON.stringify(p));' "$app/package.json"
cat > "$app/app.js" <<'APP'
const fs = require('node:fs');
const path = require('node:path');
const config = path.join(__dirname, '..', '.edsoc-preview.env');
if (fs.existsSync(config)) {
  for (const line of fs.readFileSync(config, 'utf8').trim().split('\n')) {
    const [key, value] = line.split('=');
    if (['CMS_USERNAME', 'CMS_PASSWORD_HASH', 'CMS_SESSION_SECRET', 'EDSOC_DATA_DIR'].includes(key) && value) process.env[key] ||= value;
  }
}
import('./server.mjs').catch(error => {
  console.error(error);
  process.exit(1);
});
APP
cd "$staging"
zip -qr "$staging/release.zip" "$release"
mv "$staging/release.zip" "$archive"
