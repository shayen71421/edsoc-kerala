# CMS data and file structure

EdSoc uses a file-backed CMS. Next.js server actions read and write JSON and store uploaded images and PDFs as files. There is no SQL database or separate database service to provision. Local development defaults to `.data/` in the checkout. Production points `EDSOC_DATA_DIR` at the private cPanel path `/home2/edsockcieeekeral/.edsoc-cms-data`.

```text
edsoc-kerala/                  Source checkout
├── app/                       Public routes, CMS, and media handler
├── lib/                       Storage, authentication, CMS rules, and seed data
├── public/images/             Bundled logos, roster portraits, and winner graphics
├── archive-media/             Seed assets copied into CMS media by imports
├── scripts/                   Local startup and cPanel packaging
└── .data/                     Local runtime data, created on demand

/home2/edsockcieeekeral/
├── edsoc-next-stable/         Running application release
├── edsoc-node-runtime/        Node.js executable used by Passenger
├── .edsoc-preview.env         Private server settings
├── .edsoc-cms-data/           Shared production data
│   ├── published.json         Published homepage fields
│   ├── draft.json             Saved homepage fields
│   ├── accounts.json          Additional CMS accounts
│   ├── events.json
│   ├── upcoming.json
│   ├── achievements.json
│   ├── sb-chapters.json
│   ├── gallery.json
│   ├── papers.json
│   ├── fundings-received.json
│   ├── execom.json
│   ├── awards.json
│   ├── award-winners.json
│   └── media/                 Uploaded and imported files
├── public_html/
│   ├── .htaccess              Site routing and legacy URL handling
│   └── kerala-edsoc/
│       └── .htaccess          Passenger mapping
└── edsoc-backup-2026-11-17-v1.0.tar.gz
```

Files are created on the first relevant save or seed migration. A section can render its bundled default content before its JSON file exists. Preserve any stored migration flags when moving or restoring a collection.

## Collection record shapes

A collection is a JSON object with an `entries` array and a `revision` string. Seed migrations may add metadata next to those fields. Entries use a unique `slug` and a `title`. The CMS checks the revision before saving to detect edits by another editor.

| File | Entry fields beyond slug and title |
| --- | --- |
| `events.json`, `upcoming.json`, `achievements.json` | `date`, `order`, `featured`, `poster`, `posterTitle`, `posterAlt`, `description`, `markdown`, `period`, `programme`, `theme`, `links` (objects with `label` and `url`) |
| `sb-chapters.json` | `date` |
| `gallery.json` | `image`, `alt`, `related` (for example `events:archive-udaan`, or an empty string) |
| `papers.json` | `authors` array, `abstract`, `date`, `year`, `order`, `featured`, `pdf` |
| `fundings-received.json` | `year`, `amountCents` (integer USD cents) |
| `execom.json` | `year`, `team`, `position`, `affiliation`, `image`, `linkedin`, `website` |
| `awards.json` | `description`, `groups` (objects with `heading` and `points` array), `nominationEnabled`, `nominationLabel`, `nominationUrl` |
| `award-winners.json` | `year`, `award`, `description`, `image`, `alt` |

Dates use `YYYY-MM-DD` when known. Optional display order is a positive integer or null. Use the CMS editors for validation instead of editing live JSON directly.

The homepage files are standalone objects. Their editable fields include `revision`, `headline`, `intro`, `aboutBody`, `vision`, `mission`, `heroImage`, and `heroAlt`. The public site merges the published file with defaults in `lib/content.js`. Draft saves update `draft.json`. Publishing updates both files.

`accounts.json` is an array of additional accounts. Each account stores `email`, `role`, `permissions`, `enabled`, `hash`, and `revision`. The primary administrator and session secret come from the private environment settings. Password hashes and the session secret must stay private.

## Media and backups

- `/images/…` references bundled assets in `public/images/`. `/media/…` references files under `EDSOC_DATA_DIR/media/`. Keep those paths in records relative to the app. The URL helper applies the production base path when rendering.
- Image uploads are stored as WebP. Papers can use uploaded PDFs or external URLs. The media route checks whether a file is referenced by published content or whether the visitor has editor access.
- The application uses a write lock, temporary JSON files, and atomic renames for normal CMS saves. Keep the data directory on a persistent writable filesystem shared by releases.
- Back up the full private data directory with its media subfolder. The server backup also captures the running app, routing, and private environment settings. The source ZIP contains code, bundled assets, and seed records. Live edits, account hashes, server secrets, and uploaded media belong in the private backup.
- See [README.md](../README.md) for development, cPanel API deployment, and step-by-step backup transfer and restore.
