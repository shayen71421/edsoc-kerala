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
node scripts/release-manifest.mjs dependencies "$app"
mv "$app/server.js" "$app/server.mjs"
node -e 'const fs=require("node:fs"); const f=process.argv[1]; const p=JSON.parse(fs.readFileSync(f)); p.type="commonjs"; fs.writeFileSync(f,JSON.stringify(p));' "$app/package.json"
cat > "$app/app.js" <<'APP'
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const config = path.join(__dirname, '..', '.edsoc-preview.env');
if (fs.existsSync(config)) {
  const values = parseEnv(fs.readFileSync(config, 'utf8'));
  if (process.env.EDSOC_DATA_DIR && process.env.EDSOC_DATA_DIR !== values.EDSOC_DATA_DIR) {
    console.error('CMS data configuration conflicts with the private environment file.');
    process.exit(1);
  }
  for (const key of ['CMS_USERNAME', 'CMS_PASSWORD_HASH', 'CMS_SESSION_SECRET', 'EDSOC_DATA_DIR']) {
    if (values[key]) process.env[key] ||= values[key];
  }
}
process.env.EDSOC_DEPLOY_COMMIT = JSON.parse(fs.readFileSync(path.join(__dirname, 'release.json'), 'utf8')).commit;
import('./server.mjs').catch(() => {
  console.error('Application startup failed.');
  process.exit(1);
});
APP
node scripts/release-manifest.mjs manifest "$app"
cd "$staging"
zip -qr "$staging/release.zip" "$release"
mv "$staging/release.zip" "$archive"
