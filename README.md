# Keep My Notes Import

An Obsidian plugin that imports text notes from `.kmnb` backups made by the Android app Keep My Notes. Each note becomes one Markdown file.

> [!WARNING]
> **All of the code in this repository was written by AI** (Claude, via Claude Code), as was this README. It has had little real-world testing: automated checks against one real backup, and one import on a phone that appeared to work. Back up your vault, or try the plugin in a test vault first.

This project is not affiliated with Keep My Notes or Obsidian.

## Install

The plugin is not in Obsidian's community plugin list. Install it from the [latest release](https://github.com/JarredAllen/obsidian-kmnb-importer/releases/latest) in one of two ways.

**With [BRAT](https://github.com/TfTHacker/obsidian42-brat)** (easiest on a phone):

1. Install and enable BRAT from Obsidian's community plugins.
2. In BRAT's settings, choose the option to add a beta plugin.
3. Enter `https://github.com/JarredAllen/obsidian-kmnb-importer`.

**Manually:**

1. Download `main.js` and `manifest.json` from the release.
2. Put both in `<vault>/.obsidian/plugins/kmnb-import/`. `.obsidian` is a hidden folder.
3. Restart Obsidian and enable "Keep My Notes Import" under Settings > Community plugins.

The plugin also runs on mobile, though it has only been tried on one phone.

## Use

1. In Keep My Notes, create a backup and copy the `.kmnb` file to the device running Obsidian.
2. In Obsidian, run "Import Keep My Notes backup" from the command palette.
3. Choose the file and a destination folder (default: `Keep My Notes`).

## What it does

- Names files after the note title, falling back to the first line of text. Duplicate names get a number.
- Stores `created`, `modified` and `kmnb_id` in the frontmatter, plus `title` if the filename had to differ from it.
- Puts notes marked as deleted in the backup in a `Deleted` subfolder.
- Escapes characters that Obsidian would treat as formatting, but keeps typed lists as lists.
- Skips notes already in the destination folder, matched by `kmnb_id`. It never overwrites files.
- Reads the backup locally. It makes no network requests and does not modify the backup.

## Limitations

- Checklists, attachments, images, handwriting, voice recordings, reminders and locked notes are not imported. The result screen shows how many were left out.
- Folders are not recreated. Notes in folders are imported into the destination folder.
- Rich text formatting is removed, but its text is kept. The result screen lists affected notes.
- If you move imported notes out of the destination folder, importing again recreates them.
- Later edits in Keep My Notes do not update notes that were already imported.
- The backup format is undocumented. This was built from a single backup (database version 79), so other versions may not work.

## Development

Requires a recent version of Node.js.

```bash
npm install
npm test        # unit tests, using synthetic databases
npm run build   # type check and bundle
npm run dev     # rebuild on change
```

- `src/kmnb.ts` reads the SQLite backup using [sql.js](https://github.com/sql-js/sql.js).
- `src/convert.ts` converts note HTML to Markdown and builds filenames and frontmatter.
- `src/main.ts` contains the Obsidian command, dialog and file creation.

### Releasing

1. Set the new version in both `manifest.json` and `package.json`, then push to the default branch.
2. Run the "Release" workflow from the repository's Actions tab.

The workflow runs the tests, builds the plugin, and publishes a release with `main.js` and `manifest.json` attached. It stops if a test fails or the version is already tagged.
