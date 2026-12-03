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

[The deployment workflow](.github/workflows/deploy.yml) runs on pushes to `main` and on **Actions → Deploy cPanel → Run workflow** (select `main`). Its concurrency group allows an active deployment to finish. New runs cannot activate simultaneously, including a runner that disconnects while the host is still working. The workflow has only `contents: read` permission, uses commit-pinned actions, and does not upload Actions artifacts or cache CMS data.

### Configuration and hosting prerequisites

The existing repository secrets are sufficient for authentication:

| Secret | Value |
| --- | --- |
| `CPANEL_HOST` | `https://s12.my-control-panel.com:2083` |
| `CPANEL_USERNAME` | Existing cPanel account username |
| `CPANEL_API_TOKEN` | Existing account's API token |

Secrets are supplied only to the transport steps through the workflow environment. The client sends the authorization header to curl through stdin; it never prints the header, raw API responses, configuration files or exception tracebacks. All API and public health requests verify HTTPS certificates. Connections have a 60-second timeout; API operations allow 15 minutes. Transient reads retry four times with bounded backoff. Mutations are never blindly replayed after an uncertain response.

The hosting account must permit **File Manager UAPI/API 2 and Cron API 2**, run cron every minute, have `curl` available, and allow outbound HTTPS requests to its own public website. A temporary cron entry runs a private Node worker because cPanel's file APIs cannot hold the CMS lock or complete a transaction after a runner disconnects. The workflow removes only its own cron entry afterward. No SSH secret or public deployment endpoint is needed. API 2 is used for operations without a UAPI equivalent: [file operations](https://api.docs.cpanel.net/cpanel-api-2/cpanel-api-2-modules-fileman/cpanel-api-2-functions-fileman-fileop) and [cron scheduling](https://api.docs.cpanel.net/cpanel-api-2/cpanel-api-2-modules-cron/cpanel-api-2-functions-cron-add_line).

The deployment intentionally supports this existing installation:

| Item | Required location |
| --- | --- |
| Account home | `/home2/edsockcieeekeral` |
| Original Passenger application directory | `/home2/edsockcieeekeral/edsoc-next-stable` |
| Node executable | `/home2/edsockcieeekeral/edsoc-node-runtime/bin/node` |
| Shared CMS records, accounts and media | `/home2/edsockcieeekeral/.edsoc-cms-data` |
| Private application configuration | `/home2/edsockcieeekeral/.edsoc-preview.env` |
| Private deployment jobs and backups | `/home2/edsockcieeekeral/.edsoc-deploy` |

The worker verifies Linux x64 with glibc and **Node.js 22**, then Actions installs that exact Node patch version before `npm ci`. The Ubuntu 22.04 build includes Sharp's installed native packages and their dependencies. Before activation, the worker actually loads Sharp and encodes an image on the hosting machine; an incompatible native dependency stops deployment. If the host is not Node 22/Linux x64/glibc, update the hosting runtime and review the build target before deploying.

Keep `.edsoc-preview.env` owner-only (`0600`) with `CMS_USERNAME`, `CMS_PASSWORD_HASH`, `CMS_SESSION_SECRET` and the exact shared `EDSOC_DATA_DIR` above. The automation never writes this file or replaces the live data directory. A conflicting Passenger `EDSOC_DATA_DIR` causes the new launcher to refuse startup. The account needs sufficient disk quota for the staged application, a complete new backup, the retained backup, and the old application until verification succeeds. Managed paths must be real directories/files, not symlinks.

### Public URL discovery and required variables when ambiguous

Before building, the worker reads Passenger configuration in both historical locations, `public_html/kerala-edsoc/.htaccess` and `public_html/education-society/.htaccess`. It selects the unique mapping to `edsoc-next-stable`, checks the Node executable and startup file, and uses its `PassengerBaseURI` for `NEXT_PUBLIC_BASE_PATH`. It rechecks the routing and private configuration after the build and backup. Routing is preserved byte for byte; the workflow does not create or switch the public URL.

If discovery fails, or both locations map to that application, verify the active mapping in cPanel and set these **repository Actions variables**:

| Variable | Example after verification |
| --- | --- |
| `DEPLOY_HTACCESS` | `public_html/kerala-edsoc/.htaccess` |
| `DEPLOY_BASE_PATH` | `/kerala-edsoc` (use `/` explicitly for a root deployment) |

These are assertions, not instructions to change routing. A variable that conflicts with `PassengerBaseURI` is rejected. An omitted/inherited base URI requires an explicit `DEPLOY_BASE_PATH`; there is no silent default to either historical URL. The existing public origin remains `https://edsockc.ieeekerala.org`. If the application root/runtime has changed, deliberately update the deployment script after confirming the new mapping.

### Release sequence and verification

1. Inspect the host, install its Node version, run `npm ci`, the deployment tests, and the production Next.js build with the discovered public path. This repository has no separate lint/typecheck script; `next build` runs its existing build checks.
2. Package standalone output, `.next/static`, `public`, `archive-media`, and runtime dependencies. Exclude traced `.env*` files and reject embedded CMS data. Record SHA-256 hashes for every packaged file and the deployed Git commit. Start the packaged app locally with disposable CMS records and verify the same public routes.
3. Upload a unique archive to a `0700` job directory outside `public_html`. Check UAPI status, individual upload results, API 2 extraction results and extraction error output. Verify the full extracted manifest and native dependency on the host before proceeding.
4. Verify the old site's health and create a private backup. The CMS snapshot takes the application's `proper-lockfile` write lock, including its heartbeat. JSON writes and media uploads use the same lock. Compare the source and copied data hashes under that lock; a changing snapshot aborts activation. For the **first deployment from the older application**, pause uploads while the snapshot runs because its upload handlers did not yet use this lock. Editors may need to retry saves during a large snapshot.
5. Retain the original Passenger directory path: move the old directory into the private job, move the staged directory to `edsoc-next-stable`, and update `tmp/restart.txt`. The brief rename/restart interval may return a transient error.
6. Check the homepage, Awards, Achievements, Execom, Gallery, Papers, Funding, the actual CMS sign-in form, sitemap URLs, a published CMS image/PDF, a bundled image, and `/deployment`. The marker reports the commit loaded at process startup, preventing an old Passenger process from masquerading as a new release. Requests use no login credentials and never publish dummy CMS records.
7. If activation or health checks fail, restore the previous application at the original directory, restore routing, update `tmp/restart.txt`, check the restored site and fail the workflow. **Automatic rollback never restores the CMS snapshot or private environment file**, so edits and uploads made after the snapshot survive.
8. Only after successful verification, retain one verified backup named `backup-YYYY-MM-DD-r-<commit>-<run>-<attempt>`. Remove superseded verified backups and completed job directories only within `.edsoc-deploy`. Unknown files, incomplete backups and interrupted jobs are left for inspection.

A green workflow means both build/package checks and host verification passed. Independently check the public `/deployment` response against the workflow commit, open the listed pages and CMS sign-in, and inspect a published upload. Automated checks validate the sign-in form; use your normal browser session to confirm an authenticated editor operation if needed.

### Backups and rollback

Each private backup contains `application/`, `routing/` (the application and ancestor `.htaccess` files), `private.env`, `data/` (all JSON including accounts and all media), `backup-manifest.json`, and, after successful deployment, `verified.json`. Backups remain on the hosting account and contain secrets and password hashes. Download them privately with cPanel File Manager for off-host retention; they are never GitHub Actions artifacts. The commit in the backup name identifies the deployment **before which** the snapshot was taken; `application/release.json`, when present, identifies the saved application's commit.

For an ordinary code rollback, revert the bad commit on `main` and push, which builds a fresh release while preserving current CMS data. For emergency recovery through cPanel Terminal/File Manager:

1. Disable the workflow temporarily and remove the exact temporary cron entry for the failed job. Check `.edsoc-deploy/<release>/result.json` and `active.lock/owner.json`. Confirm the recorded worker process has exited before moving directories or clearing an interlock.
2. Prefer the failed job's `previous/` application, if present. Otherwise select the retained backup, verify its `backup-manifest.json` hashes (the exported `verifyBackup` function in `scripts/cpanel-worker.mjs` does this), and copy `application/` to a new private staging directory.
3. Move the current `edsoc-next-stable` aside privately, put the saved application back at that exact path, and restore the saved routing files to their original locations. **Leave `.edsoc-cms-data` and `.edsoc-preview.env` in place.** Ensure the restored app can read the existing shared data.
4. Create/update `edsoc-next-stable/tmp/restart.txt`. Verify all public routes, sitemap, sign-in, media and the old commit marker (legacy backups may lack the marker). Only after recovery, remove the stale `.edsoc-deploy/active.lock` and re-enable deployment.

Restoring CMS records is a separate, explicit disaster-recovery operation. Stop the app or pause publishing, privately back up the current data, then restore the complete `data/` snapshot together with its media. Restore `private.env` only when recovering configuration. This discards subsequent edits, so never do it as part of a routine code rollback.

A lost upload/extraction response stops before activation, even if some files appeared remotely. Inspect the isolated job and rerun with a fresh Actions attempt. A runner disconnection after activation starts does not kill the host worker; read its `result.json` before rerunning. A crashed worker leaves its claim/global lock in place rather than guessing whether filesystem moves finished. An incomplete rollback retains the global interlock and requires the recovery procedure above. Do not delete an active job to make a new run proceed.

### Local validation

```sh
npm ci
node --test scripts/deployment.test.mjs
python3 -m unittest discover -s scripts -p 'test_*.py'
bash -n scripts/package-cpanel.sh
NEXT_PUBLIC_BASE_PATH=/kerala-edsoc npm run build
bash scripts/package-cpanel.sh /tmp/edsoc-test.zip edsoc-test
node scripts/smoke-release.mjs /tmp/edsoc-test.zip
```

Use the actual verified base path when building a deployable release. Unit tests cover successful activation, failed extraction/API results, uncertain responses, failed health checks, rollback, the CMS lock, preservation of later edits/media/accounts, path guards and bounded reads. The smoke test starts the packaged server with a disposable private data directory and synthetic local sign-in configuration; it never accesses production CMS data. Keep production credentials out of shell arguments and source. Loading local credentials does not authorize bypassing host preflight checks.

## Move or restore the cPanel backup

The server backup `edsoc-backup-2026-11-17-v1.0.tar.gz` contains the application release, the Passenger routing files, the private environment file and the live CMS data and media from the release date. This is separate from the source ZIP. The server backup contains account hashes and secrets and should be transferred privately.

1. Download the archive from cPanel's account home using File Manager. Check it locally with `tar -tzf edsoc-backup-2026-11-17-v1.0.tar.gz`. Inside the `edsoc-v1.0-backup/` folder, confirm it contains the release folder, both routing files, `.edsoc-preview.env` and `.edsoc-cms-data/` files including `media/`.
2. To move to another cPanel account, create the destination account and configure its Node.js runtime. Upload the archive outside `public_html` and extract into a private staging folder. Use the destination account’s API hostname, username, home path and token if you transfer by API.
3. Pause edits. Move the extracted CMS data into the destination’s private data directory with owner-only access. Preserve all JSON files and media filenames. If there is already live data at the destination, back it up and explicitly choose which snapshot to restore before replacing it.
4. Put the app release outside the document root. Update `EDSOC_DATA_DIR` in the private environment file, and set its permissions to `0600`. Update the Passenger app root and Node executable paths for the new account. If the host or base path changes, review `lib/seo.js`, rebuild with the desired `NEXT_PUBLIC_BASE_PATH` and update Passenger’s base URI.
5. Verify the public pages, sign-in, editor access, a saved record and several image and PDF links. Resume editing only after verification. Keep the old host available until the move has been tested and DNS points to the intended server.

An app-code rollback restores application files at Passenger’s original release path. Restore a CMS data snapshot only when you need to recover the records themselves, because edits made after that snapshot will be lost.
