# IEEE Education Society Kerala Chapter

This project contains the public Next.js website and its CMS in one application. The public site includes the homepage, past and upcoming events, achievements, student branch chapters, gallery, papers, funding records, Execom, and Awards. The CMS runs under the same deployment at `/admin`.

- [Public website](https://edsockc.ieeekerala.org/kerala-edsoc/)
- [CMS sign-in](https://edsockc.ieeekerala.org/kerala-edsoc/admin)
- [Dynamic sitemap](https://edsockc.ieeekerala.org/kerala-edsoc/sitemap.xml)

## Run locally

Install Node.js 22 LTS and npm. From the extracted `edsoc-kerala` directory, run:

```sh
npm ci
cp .env.example .env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Open `.env.local`. Set `CMS_USERNAME` and `CMS_PASSWORD` to local credentials you choose, and paste the generated value into `CMS_SESSION_SECRET`. Leave `EDSOC_DATA_DIR` blank to store local CMS data in `.data/`. Use a local data directory for testing and a separate one on the server.

```sh
npm run dev
```

Open [the local website](http://localhost:3000/) or [the local CMS](http://localhost:3000/admin). To check a production build locally, run `npm run build` and then `npm start`. For CMS sign-in during a local production test over HTTP, set `CMS_ALLOW_HTTP=1` in your local `.env.local` and restart. Leave this variable unset on the HTTPS server.

## Project structure

| Path | Contents |
| --- | --- |
| `app/` | Public routes, components, styles, favicon, sitemap and robots configuration |
| `app/admin/` | CMS pages, section editors, account management and save actions |
| `app/media/[name]/route.js` | Serves CMS uploads referenced by content or accessible to signed-in editors |
| `lib/` | Authentication, file storage, import migrations, validation, dates and URL helpers |
| `public/` | Static brand assets and bundled site imagery |
| `archive-media/` | Original event and award images used by the CMS seed imports |
| `scripts/` | Local startup and cPanel packaging |
| `package-lock.json` | Exact npm dependency versions for reproducible installs |

Navigation and footer links live in `app/site-ui.js`. The homepage hero and About content are CMS-editable. The sitemap reads the event, upcoming event, and achievement collections at request time, alongside the main public pages.

## Use the CMS

1. Sign in with the administrator account configured for the app.
2. Use the homepage editor to change the hero image, title, description, About text, vision and mission. The homepage editor supports a draft preview before publishing. The About, vision and mission fields support Markdown.
3. Use the other section editors to add, change or remove records. Events, upcoming events and achievements support images, Markdown and multiple optional links with labels. Featured entries can be ordered for display. Gallery entries can link to an event or achievement.
4. Under **Users & access**, administrators can add or remove users, assign Editor or Administrator roles, disable accounts and reset passwords. Administrators can manage other accounts; editors only have access to their assigned sections. These CMS sign-ins do not create mailboxes. Removing an account, changing its access or resetting its password invalidates its existing sessions. The primary administrator is configured on the server.

CMS image uploads support JPEG, PNG and WebP up to 6 MB. The original archive images are imported into CMS storage on a fresh install. CMS editors can subsequently replace or remove them.

## Papers and funding

The Papers editor accepts a title, abstract, one author per line, a publication date or year, and a PDF URL or file upload (up to 6 MB). Featured papers float above the archive. The optional featured order is ascending and all other papers are sorted newest first. Imported records retain their verified conference publication year and link to the PDFs on the chapter’s original IEEE archive.

Funding records have a project name, year and amount in USD. The public page calculates subtotals from the published items. The six archive papers and seventeen funding records are seeded when those collections have no saved CMS data.

## Where data lives and how to back it up

See [CMS data and file structure](docs/CMS-DATA.md) for the folder tree, JSON record shapes, upload paths, and account storage.

The project uses JSON files and a media directory on disk. Set `EDSOC_DATA_DIR` to an absolute, writable path outside `public_html` and outside the app release directory in production. Keep that same path across deployments.

| Item in `EDSOC_DATA_DIR` | Contents |
| --- | --- |
| `published.json` and `draft.json` | Published homepage settings and saved drafts |
| `events.json`, `upcoming.json`, `achievements.json`, `sb-chapters.json`, `gallery.json` | CMS collections and import metadata |
| `papers.json` and `fundings-received.json` | Published papers and funding records |
| `execom.json`, `awards.json` and `award-winners.json` | Committee members, award categories, and past winners |
| `accounts.json` | Editor accounts, permissions and password hashes |
| `media/` | Uploaded PDFs and uploaded or imported images |

Back up the entire directory together, including `media/`. Take the backup while editors are signed out or publishing is paused so files and images are captured consistently. Keep the production environment configuration in a separate private backup. To restore, stop the app or pause publishing, restore the entire data directory, confirm the app user can read and write it, and restart. Verify sign-in, a representative event and its image before reopening editing.

The source ZIP includes the bundled starter content and archive media. Live CMS edits, production uploads, account hashes and server credentials are held on the hosting account and require a separate backup.

## Deploy or update on cPanel

Build on Linux with a Node.js version compatible with the hosting runtime, particularly for the native image dependency. Windows users can build with a Linux environment such as WSL.

```sh
npm ci
NEXT_PUBLIC_BASE_PATH=/kerala-edsoc npm run build
bash scripts/package-cpanel.sh "$PWD/../edsoc-dist.zip" edsoc-next
```

1. Back up the current application directory and CMS data. Upload and extract `edsoc-dist.zip` in the cPanel account home, outside `public_html`. The second argument to the packaging script controls the extracted app directory name. For an update, check the app root configured for the existing deployment and use that name or deliberately update the mapping.
2. Configure the Node.js/Passenger application with the extracted app root, `app.js` as its startup file, production mode, and `/kerala-edsoc` as its base URI. When updating the existing deployment, keep that URI and update its build in place. Use the Node.js runtime provided or configured by the hosting account.
3. Set the production variables below through the hosting app configuration. Alternatively, the bundled launcher reads a private `.edsoc-preview.env` file in the directory immediately above the app root. Use one `KEY=value` per line and protect the file with owner-only permissions. The filename is historical and does not control the public URL.
4. Restart the existing application. For Passenger deployments that use a restart marker, create or update `tmp/restart.txt` inside the app root, then request the site again. If the old build still responds, check which app root handles `/kerala-edsoc` and refresh that app rather than creating another public URL.
5. Verify the homepage, CMS sign-in, a CMS image, and `/kerala-edsoc/sitemap.xml`. Confirm that sitemap URLs still use `/kerala-edsoc`.

| Variable | Production value |
| --- | --- |
| `CMS_USERNAME` | Administrator's sign-in email |
| `CMS_PASSWORD_HASH` | `salt:hexDigest`, using a random hexadecimal salt and a 64-byte Node.js scrypt digest of the administrator password |
| `CMS_SESSION_SECRET` | Separate random secret with at least 32 characters |
| `EDSOC_DATA_DIR` | Existing private absolute path for CMS data and uploads |

To generate a hash without putting the password in shell history, run this in Bash on a trusted machine and enter the new password at the prompt:

```bash
read -rs -p 'CMS password: ' cms_password
printf '\n'
printf '%s' "$cms_password" | node --input-type=module -e '
  import { randomBytes, scryptSync } from "node:crypto";
  import { readFileSync } from "node:fs";
  const salt = randomBytes(16).toString("hex");
  const password = readFileSync(0, "utf8");
  if (!password) throw new Error("Password cannot be empty");
  console.log(salt + ":" + scryptSync(password, salt, 64).toString("hex"));
'
unset cms_password
```

## Push the source to Git

To publish the code to a new repository, create an empty private repository first. From the extracted project directory, run:

```sh
git init -b main
git add .
git status --short
git commit -m "Add EdSoc Kerala website and CMS"
git remote add origin <your-repository-url>
git push -u origin main
```

Replace `<your-repository-url>` with the remote URL before running the command. If a repository already exists, use its existing remote instead of adding it again. The supplied `.gitignore` excludes `.env.local`, local CMS data, installed dependencies and Next.js build outputs. Keep generated deployment ZIPs and backups outside the repository.

## Content sources

The seed includes chapter material from the [former EdSoc Kerala event archive](https://r10.ieee.org/kerala-es/recent-events/), the [IEEE Education Society award roll](https://ieee-edusociety.org/award/society-award/ieee-student-leadership-award), and the chapter’s [announcement of Robin Francis’s award](https://www.instagram.com/p/DeZ6i2KBWtc/). Imports run once per stored migration and attach editable media to the corresponding entries.

## Executive committee

The Executive committee CMS section manages members across all years. Each entry has a name, role, year, team and square portrait display. Add a LinkedIn profile for every new member and a personal website where available. Historical entries imported without a verified LinkedIn profile may be published with that field empty.

The 2021–2025 rosters are bundled as starter data. Saving in the CMS writes `execom.json` to the configured data directory. The archive, year routes and individual profiles are included in the dynamic sitemap. Profile metadata uses the CMS links in its structured data.

## Awards and past winners

Use **Awards** to edit award descriptions, add subheadings and enter one bullet per line. Set the button label and a public nomination form URL, then enable the button. Disabled buttons stay visible and cannot be clicked. The archived Google Forms editor URLs are excluded.

Use **Award winners** to add or update a winner's name, award, year, details and photo. The public archive groups winners by year. The CMS stores edits in `awards.json`, `award-winners.json`, and `media/` in the private data directory. The original winner graphics are bundled with the source.

## Automatic deployment with GitHub Actions

[The workflow](.github/workflows/deploy.yml) deploys pushes to `main` and supports **Actions → Deploy cPanel → Run workflow** on `main`. Its concurrency group lets an active deployment finish. It has only `contents: read` permission, uses commit-pinned actions and creates no GitHub Actions artifacts. Deployment uses cPanel's file APIs directly; **cron, SSH and a public deployment endpoint are not required**.

### Configuration

Keep these repository Actions secrets:

| Secret | Value |
| --- | --- |
| `CPANEL_HOST` | `https://s12.my-control-panel.com:2083` |
| `CPANEL_USERNAME` | Existing cPanel account username |
| `CPANEL_API_TOKEN` | Existing account's API token with File Manager access |

These repository Actions variables assert the verified production mapping:

| Variable | Verified value |
| --- | --- |
| `DEPLOY_BASE_PATH` | `/kerala-edsoc` |
| `DEPLOY_HTACCESS` | `public_html/kerala-edsoc/.htaccess` |

When unset, the script searches both historical locations, `/kerala-edsoc` and `/education-society`, and selects the unique Passenger mapping to the existing application directory. An ambiguous mapping or absent/inherited `PassengerBaseURI` requires explicit variables. A variable conflicting with an existing directive fails validation. Use `/` explicitly for a root deployment. The configured public origin remains `https://edsockc.ieeekerala.org`.

The existing installation must retain these paths:

| Item | Location |
| --- | --- |
| Account home | `/home2/edsockcieeekeral` |
| Passenger application | `/home2/edsockcieeekeral/edsoc-next-stable` |
| Passenger Node executable | `/home2/edsockcieeekeral/edsoc-node-runtime/bin/node` |
| Shared CMS records, accounts and media | `/home2/edsockcieeekeral/.edsoc-cms-data` |
| Private environment | `/home2/edsockcieeekeral/.edsoc-preview.env` |
| Private jobs, backups and deployment interlock | `/home2/edsockcieeekeral/.edsoc-deploy` |

Keep the private environment file owner-only (`0600`), with the existing CMS credentials and `EDSOC_DATA_DIR` pointing to the shared directory above. Deployment never replaces this file or the live data directory. Managed paths cannot be symlinks. Ensure enough quota for the staged app, old app, a new full backup and the previous retained backup.

Builds use the project's supported **Node.js 22 on Ubuntu 22.04/Linux x64** and include Sharp's prebuilt Linux x64 dependencies (glibc 2.28 or newer). The API verifies the Passenger executable path, but cannot execute that binary to determine its version before activation. The new `/deployment` health route checks the actual hosting Node 22/Linux x64 runtime and performs a native WebP encode; incompatibility fails verification and triggers rollback. The hosting runtime must therefore support this target. No native dependencies are compiled on the cPanel host.

cPanel must allow File Manager UAPI plus API 2 `mkdir`, `search` and `fileop` operations. Apache rewrite rules must be permitted in the existing `.htaccess`. During backup and the directory swap, the script temporarily returns HTTP 503 from the existing public URL to prevent new requests from changing CMS data. It verifies that maintenance is enforced before proceeding. Expect a maintenance interval while data is copied and checked; larger data directories take longer.

### Deployment sequence

1. Authenticate and inspect the live mapping and shared-data configuration through cPanel before choosing `NEXT_PUBLIC_BASE_PATH`. Install Node 22, run `npm ci`, the deployment tests and the existing production build. There is no separate lint/typecheck script in this repository.
2. Package standalone output, `.next/static`, `public`, `archive-media` and native dependencies. Remove traced `.env*` files and reject embedded CMS data. Record file hashes, sizes and the commit. Smoke-test the actual package locally using disposable CMS data.
3. Upload a unique ZIP into a private `0700` job directory outside `public_html`. Check UAPI status and individual upload results. Extract through API 2, check every result and extraction error output, compare the complete recursive file-size inventory with the manifest, and verify checksums of critical startup/build files. Corrupt or incomplete staging stops before maintenance or activation.
4. Verify the current site's health, acquire the private deployment interlock, and copy the original routing into a dated private backup. Apply and verify maintenance routing. Wait for the existing CMS write lock to drain. Copy all CMS JSON and media, then compare JSON checksums and file inventories before, in and after the copy. Any detected concurrent change aborts the deployment. Copy and verify the existing application and private environment as well. CMS contents and credentials remain on the host; verification reads sensitive text only into process memory and never logs it or saves it as an Actions artifact.
5. Recheck routing, move the old app into the job's `previous/` directory, rename the staged app to **the original `edsoc-next-stable` path**, and update `tmp/restart.txt`. Restore the original application routing byte for byte. Ancestor routing is backed up and checked but is never rewritten, because it may also serve other applications.
6. Verify the homepage, Awards, Achievements, Execom, Gallery, Papers, Funding, CMS sign-in form, sitemap URLs, published CMS media, bundled media and the process's deployed-commit marker. The marker also exercises Sharp on the hosting OS. No automated test signs in or publishes dummy records on the live CMS.
7. If activation or verification fails, reconcile the actual directories, put `previous/` back at the original path, restore routing, restart Passenger and verify the restored application. **Automatic rollback leaves current CMS data, uploaded media, users and private environment configuration in place.**
8. After successful verification, retain one verified API-deployment backup named `backup-YYYY-MM-DD-r-<commit>-<run>-<attempt>`. Delete the old application copy, uploaded ZIP, superseded verified API backups and completed API job directories only within `.edsoc-deploy`. Unknown files and incomplete/interrupted jobs are retained for inspection. Historical backups and legacy cron-worker directories are not deleted automatically.

[API 2 file operations](https://api.docs.cpanel.net/cpanel-api-2/cpanel-api-2-modules-fileman/cpanel-api-2-functions-fileman-fileop) are used for extraction, copy and rename. HTTP 200 alone is never treated as operation success. HTTPS certificate verification is always enabled. API connections allow 120 seconds, reads 300 seconds and mutations 15 minutes. Transient reads retry four times with bounded backoff. An uncertain upload/extraction/copy stops without retry; a rename is accepted only if reconciliation proves the source disappeared and the destination exists. Destructive operations validate their paths and cannot delete the deployment root, live application or CMS directory.

The workflow installs the pinned Python deployment dependency from `scripts/requirements-deploy.txt` before hosting inspection. Each command keeps one `requests.Session` open until it exits, consumes and closes responses, and reuses available HTTPS connections. Snapshot JSON reads are sequential so the session is not shared across threads. A server-closed idle connection is reopened; a lost mutation response still requires reconciliation, never an automatic replay. Adapter retries and redirects are disabled. Linux main-thread deadlines retain the total 300-/900-second operation limits in addition to connection/read timeouts. Authentication remains in memory; `.netrc` and environment proxy settings are ignored so they cannot replace or redirect it. `prepare`, `deploy` and `recover` are separate processes with separate sessions.

### Verification, backups and rollback

A green workflow means build, package and live health checks passed. Independently open the public pages, CMS sign-in and a published upload. Compare `/kerala-edsoc/deployment` with the workflow commit. Use your usual browser session to check authenticated editor functionality; automation only validates the sign-in form.

Public health and maintenance requests allow 120 seconds to connect and 300 seconds per request. Health checks follow at most three redirects for trailing-slash canonicalization on the same HTTPS origin and page; changes to the domain, base path or page are rejected before following. Maintenance checks still require a direct 503 response. The health checker starts no new requests after its ten-minute budget and reports the failed page/check plus the HTTP status, curl exit code or validation reason, without response bodies or private media filenames. A failure before the deployment lock is acquired leaves the current application active.

For a failed API connection, the log reports the API operation, attempt, elapsed seconds and a safe category: connection timeout, response timeout, TLS failure, numeric HTTP status, invalid JSON, interrupted connection/response, or total deadline exceeded. It never prints raw exceptions or response bodies. Public health checks still use curl and report its numeric exit code. Repeated attempts ending near the connection timeout suggest a connection-stage timeout; this alone does not prove a firewall block. Connection reuse and longer timeouts cannot resolve a blocked initial connection. If local access works but Actions repeatedly times out, provide the hosting administrator with the workflow failure timestamps to check network and security logs. Keep HTTPS certificate verification enabled.

Each private backup contains `application/`, `data/` (including accounts and media), `private.env`, numbered `routing-*.htaccess` copies, `backup-manifest.json` and, after verification, `verified.json`. The manifest maps routing paths and records CMS file sizes and JSON hashes. The backup name identifies the deployment **before which** the snapshot was taken. `application/release.json`, if present, identifies the saved application's commit. Download backups privately through File Manager for off-host retention; they contain secrets and password hashes and must not be committed or uploaded as GitHub artifacts.

For an ordinary code rollback, revert the bad commit on `main` and push a fresh deployment. To recover an interrupted deployment:

1. Confirm the old workflow or local deploy process has stopped. Inspect `.edsoc-deploy/active.lock/owner.json` and the matching job's `state.json`. The interlock deliberately prevents another release from guessing whether earlier moves finished.
2. If the original runner and its private `RUNNER_TEMP/edsoc-deployment.json` still exist, run `python3 scripts/deploy-cpanel.py recover` with the same three cPanel environment variables. GitHub also runs this recovery command in an `always()` cleanup step. A hard runner loss or unavailable cPanel connection can prevent automatic recovery; the journal and interlock remain for manual recovery.
3. In File Manager, restore the job's `previous/` directory to `edsoc-next-stable`, first moving the failed current app aside privately. If `previous/` is absent, check the current `.next/BUILD_ID` against the journal's `oldBuild`; do not guess. Alternatively, copy `application/` from the verified backup to a private staging directory, then put it at the original app path.
4. Restore the backed-up application `.htaccess` using the routing map in `backup-manifest.json`. Check ancestor routing separately before changing it. Update `edsoc-next-stable/tmp/restart.txt`, then verify the site, sign-in, media, sitemap and previous marker (legacy releases may lack it).
5. **Do not replace `.edsoc-cms-data` or `.edsoc-preview.env` during code rollback.** Only after confirming recovery, remove the stale deployment interlock and rerun deployment. Never clear an active run's interlock.

Recovering CMS records is a separate disaster-recovery operation: pause requests, privately back up current data, then restore the complete `data/` snapshot and media together. Restore `private.env` only if configuration itself needs recovery. This discards subsequent edits and is never part of automatic rollback.

### Test locally before committing

```sh
python3 -m venv /tmp/edsoc-deploy-venv
/tmp/edsoc-deploy-venv/bin/python -m pip install -r scripts/requirements-deploy.txt
npm ci
node --test scripts/deployment.test.mjs
/tmp/edsoc-deploy-venv/bin/python -m unittest discover -s scripts -p 'test_*.py'
bash -n scripts/package-cpanel.sh
NEXT_PUBLIC_BASE_PATH=/kerala-edsoc npm run build
bash scripts/package-cpanel.sh /tmp/edsoc-test.zip edsoc-test
node scripts/smoke-release.mjs /tmp/edsoc-test.zip
```

Use the verified base path for deployable builds. Tests exercise successful activation, failed extraction/API responses, failed backup and health checks, uncertain rename reconciliation, rollback, maintenance enforcement, the CMS write lock, consistency checks, preservation of later edits/media/accounts, and narrowly scoped cleanup. The smoke test starts the package with disposable CMS records; it does not access production data.

Transport tests start an isolated HTTPS server with a temporary trusted certificate (OpenSSL is required). They count actual accepted connections, exercise server-closed connections, multipart uploads, rejected certificates, total deadlines and lost responses, and prove uncertain writes are not sent twice. On December 3, 2026, a separate local read-only comparison made three account-information calls per transport: curl opened three connections (8.699/4.609/3.071 seconds); the session opened one (1.943/0.435/0.452 seconds). All six calls succeeded. Reuse was confirmed and latency was lower in this small sequential sample; reliability improvement and connectivity from GitHub runners remain unproven. No application or CMS writes were made for that comparison.

For an API staging test, activate the deployment virtual environment (`source /tmp/edsoc-deploy-venv/bin/activate`), supply the three cPanel secrets through the process environment, set a private `RUNNER_TEMP`, `GITHUB_OUTPUT` file, full `GITHUB_SHA`, numeric `GITHUB_RUN_ID` and `GITHUB_RUN_ATTEMPT`, then run `python3 scripts/deploy-cpanel.py prepare`. Package to `$RUNNER_TEMP/release.zip` with the generated release name and run `python3 scripts/deploy-cpanel.py stage`. This uploads, extracts and validates privately **without activation**. Use a fresh run identifier for each test. The `deploy` command stages and activates a fresh release; it is intended for the serialized workflow. Keep credentials out of shell arguments and do not source untrusted shell files to load them.

## Move or restore the cPanel backup

The server backup `edsoc-backup-2026-11-17-v1.0.tar.gz` contains the application release, the Passenger routing files, the private environment file and the live CMS data and media from the release date. This is separate from the source ZIP. The server backup contains account hashes and secrets and should be transferred privately.

1. Download the archive from cPanel's account home using File Manager. Check it locally with `tar -tzf edsoc-backup-2026-11-17-v1.0.tar.gz`. Inside the `edsoc-v1.0-backup/` folder, confirm it contains the release folder, both routing files, `.edsoc-preview.env` and `.edsoc-cms-data/` files including `media/`.
2. To move to another cPanel account, create the destination account and configure its Node.js runtime. Upload the archive outside `public_html` and extract into a private staging folder. Use the destination account’s API hostname, username, home path and token if you transfer by API.
3. Pause edits. Move the extracted CMS data into the destination’s private data directory with owner-only access. Preserve all JSON files and media filenames. If there is already live data at the destination, back it up and explicitly choose which snapshot to restore before replacing it.
4. Put the app release outside the document root. Update `EDSOC_DATA_DIR` in the private environment file, and set its permissions to `0600`. Update the Passenger app root and Node executable paths for the new account. If the host or base path changes, review `lib/seo.js`, rebuild with the desired `NEXT_PUBLIC_BASE_PATH` and update Passenger’s base URI.
5. Verify the public pages, sign-in, editor access, a saved record and several image and PDF links. Resume editing only after verification. Keep the old host available until the move has been tested and DNS points to the intended server.

An app-code rollback restores application files at Passenger’s original release path. Restore a CMS data snapshot only when you need to recover the records themselves, because edits made after that snapshot will be lost.
