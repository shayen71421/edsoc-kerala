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

## Deploy through the cPanel API

| Setting | Existing account |
| --- | --- |
| cPanel URL | `https://s12.my-control-panel.com:2083/` |
| cPanel username | `edsockcieeekeral` |
| Account home | `/home2/edsockcieeekeral` |
| Public URI | `/kerala-edsoc` |
| Passenger config | `public_html/kerala-edsoc/.htaccess` |
| CMS data directory | `/home2/edsockcieeekeral/.edsoc-cms-data` |
| Private app configuration | `/home2/edsockcieeekeral/.edsoc-preview.env` |

Create an API token in **cPanel → Manage API Tokens** and use Bash on a trusted machine. Keep the shell open during the workflow. Use a unique directory name for each deployment. The token entered at the prompt stays out of the source archive and shell history.

```bash
release=edsoc-next-v1-0
panel=https://s12.my-control-panel.com:2083
account=edsockcieeekeral
account_home=/home2/edsockcieeekeral
archive="$PWD/../${release}.zip"
NEXT_PUBLIC_BASE_PATH=/kerala-edsoc npm run build
bash scripts/package-cpanel.sh "$archive" "$release"

read -rs -p 'cPanel API token: ' edsoc_token
printf '\n'
cpanel_api() {
  printf 'header = "Authorization: cpanel %s:%s"\n' "$account" "$edsoc_token" |
    curl --config - --fail-with-body --silent --show-error \
      --connect-timeout 60 --max-time 180 "$@"
}

cpanel_api "$panel/execute/Variables/get_user_information"
cpanel_api "$panel/execute/Fileman/upload_files" \
  --form "dir=$account_home" --form "file-1=@$archive"

fileop() {
  cpanel_api --get "$panel/json-api/cpanel" \
    --data-urlencode "cpanel_jsonapi_user=$account" \
    --data 'cpanel_jsonapi_apiversion=2' \
    --data 'cpanel_jsonapi_module=Fileman' \
    --data 'cpanel_jsonapi_func=fileop' \
    --data 'doubledecode=0' "$@"
}

fileop --data 'op=extract' \
  --data-urlencode "sourcefiles=$account_home/${release}.zip" \
  --data-urlencode "destfiles=$account_home/tmp"
fileop --data 'op=move' \
  --data-urlencode "sourcefiles=$account_home/tmp/$release" \
  --data-urlencode "destfiles=$account_home/$release"
cpanel_api --get "$panel/execute/Fileman/list_files" \
  --data-urlencode "dir=$account_home/$release" --data 'show_hidden=1'
```

Check the JSON response after each call. A successful HTTP status alone is insufficient. UAPI reports status in `status` and API 2 file operations report it in `cpanelresult.data[].result`. For extraction, also check the output for errors and confirm that the new folder contains `app.js`, `server.mjs`, `.next`, `public` and `node_modules`.

Download or copy the current `public_html/kerala-edsoc/.htaccess` privately. Edit only the `PassengerAppRoot` line to point to the newly verified application directory. Leave the base URI, runtime path and other directives in place. Upload the edited file using the API or File Manager. For example, with the edited file saved locally as `./routing.htaccess`:

```bash
cpanel_api "$panel/execute/Fileman/upload_files" \
  --form "dir=$account_home/public_html/kerala-edsoc" \
  --form 'overwrite=1' --form 'file-1=@./routing.htaccess;filename=.htaccess'
unset edsoc_token
```

Check the new public pages, CMS sign-in and authenticated editors, winner and gallery photos, and the sitemap. If a check fails, restore the previous `.htaccess` and keep serving the previous release until the issue is resolved. Keep the same private data directory during routine releases. If the host still serves the old process after a routing change, restore the original routing, rename the old app directory to a rollback name, move the staged release into that original path, and update its `tmp/restart.txt` marker. On this host, that path is `/home2/edsockcieeekeral/edsoc-next-stable`. If checks fail, move the previous release back and update the restart marker again. Retire the rollback folder only after you have checked the new build and its backup.

## Move or restore the cPanel backup

The server backup `edsoc-backup-2026-11-17-v1.0.tar.gz` contains the application release, the Passenger routing files, the private environment file and the live CMS data and media from the release date. This is separate from the source ZIP. The server backup contains account hashes and secrets and should be transferred privately.

1. Download the archive from cPanel's account home using File Manager. Check it locally with `tar -tzf edsoc-backup-2026-11-17-v1.0.tar.gz`. Inside the `edsoc-v1.0-backup/` folder, confirm it contains the release folder, both routing files, `.edsoc-preview.env` and `.edsoc-cms-data/` files including `media/`.
2. To move to another cPanel account, create the destination account and configure its Node.js runtime. Upload the archive outside `public_html` and extract into a private staging folder. Use the destination account’s API hostname, username, home path and token if you transfer by API.
3. Pause edits. Move the extracted CMS data into the destination’s private data directory with owner-only access. Preserve all JSON files and media filenames. If there is already live data at the destination, back it up and explicitly choose which snapshot to restore before replacing it.
4. Put the app release outside the document root. Update `EDSOC_DATA_DIR` in the private environment file, and set its permissions to `0600`. Update the Passenger app root and Node executable paths for the new account. If the host or base path changes, review `lib/seo.js`, rebuild with the desired `NEXT_PUBLIC_BASE_PATH` and update Passenger’s base URI.
5. Verify the public pages, sign-in, editor access, a saved record and several image and PDF links. Resume editing only after verification. Keep the old host available until the move has been tested and DNS points to the intended server.

An app-code rollback changes Passenger’s release path. Restore a CMS data snapshot only when you need to recover the records themselves, because edits made after that snapshot will be lost.
