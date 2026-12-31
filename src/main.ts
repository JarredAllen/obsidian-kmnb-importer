import { App, Modal, Notice, Plugin, Setting, normalizePath } from "obsidian";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import { convertNote, findNoteKey, noteKey } from "./convert";
import { readBackup } from "./kmnb";

interface ImportResult {
  created: number;
  skipped: number;
  problems: string[];
}

async function ensureFolder(app: App, path: string): Promise<void> {
  let current = "";
  for (const part of path.split("/")) {
    current = current ? `${current}/${part}` : part;
    if (!(await app.vault.adapter.exists(current))) await app.vault.createFolder(current);
  }
}

async function importBackup(app: App, data: Uint8Array, destination: string): Promise<ImportResult> {
  const { notes, unsupported } = await readBackup(data, wasm.buffer);
  const result: ImportResult = { created: 0, skipped: 0, problems: [] };
  for (const [label, n] of Object.entries(unsupported)) result.problems.push(`Not imported: ${n} ${label}`);

  const root = normalizePath(destination.trim() || "/");
  const join = (folder: string, name: string) => (folder === "/" ? name : `${folder}/${name}`);
  const deletedFolder = join(root, "Deleted");

  const taken = new Set(app.vault.getAllLoadedFiles().map((f) => f.path.toLowerCase()));
  const imported = new Set<string>();
  for (const file of app.vault.getMarkdownFiles()) {
    if (root !== "/" && !file.path.toLowerCase().startsWith(`${root.toLowerCase()}/`)) continue;
    const key = findNoteKey(await app.vault.cachedRead(file));
    if (key) imported.add(key);
  }

  for (const note of notes) {
    if (imported.has(noteKey(note))) {
      result.skipped++;
      continue;
    }
    try {
      const folder = note.deleted ? deletedFolder : root;
      const pathFor = (name: string) => join(folder, `${name}.md`);
      const { name, content, unknown } = convertNote(note, (n) => taken.has(pathFor(n).toLowerCase()));
      if (folder !== "/") await ensureFolder(app, folder);
      await app.vault.create(pathFor(name), content, { ctime: note.created, mtime: note.modified });
      taken.add(pathFor(name).toLowerCase());
      result.created++;
      if (unknown.length > 0) result.problems.push(`${pathFor(name)}: ignored formatting ${unknown.join(", ")}`);
    } catch (e) {
      result.problems.push(`Failed: note ${note.id} "${note.title}": ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return result;
}

class ImportModal extends Modal {
  private file: File | undefined;
  private destination = "Keep My Notes";

  onOpen(): void {
    this.setTitle("Import Keep My Notes backup");
    new Setting(this.contentEl).setName("Backup file").then((setting) => {
      // No "accept" filter: mobile pickers can grey out extensions they do not know.
      const input = setting.controlEl.createEl("input", { type: "file" });
      input.addEventListener("change", () => (this.file = input.files?.[0]));
    });
    new Setting(this.contentEl)
      .setName("Destination folder")
      .setDesc('Deleted notes go in a "Deleted" subfolder.')
      .addText((text) => text.setValue(this.destination).onChange((value) => (this.destination = value)));
    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Import")
        .setCta()
        .onClick(async () => {
          if (!this.file) {
            new Notice("Choose a .kmnb file first.");
            return;
          }
          button.setDisabled(true).setButtonText("Importing...");
          try {
            const data = new Uint8Array(await this.file.arrayBuffer());
            this.showResult(await importBackup(this.app, data, this.destination));
          } catch (e) {
            console.error("Keep My Notes import failed", e);
            new Notice(`Import failed: ${e instanceof Error ? e.message : String(e)}`, 10000);
            button.setDisabled(false).setButtonText("Import");
          }
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private showResult({ created, skipped, problems }: ImportResult): void {
    this.contentEl.empty();
    this.contentEl.createEl("p", { text: `Created ${created} notes. Skipped ${skipped} already imported.` });
    if (problems.length > 0) {
      const list = this.contentEl.createEl("ul");
      for (const problem of problems) list.createEl("li", { text: problem });
    }
    new Setting(this.contentEl).addButton((b) => b.setButtonText("Done").setCta().onClick(() => this.close()));
  }
}

export default class KmnbImportPlugin extends Plugin {
  onload(): void {
    this.addCommand({
      id: "import-backup",
      name: "Import Keep My Notes backup",
      callback: () => new ImportModal(this.app).open(),
    });
  }
}
