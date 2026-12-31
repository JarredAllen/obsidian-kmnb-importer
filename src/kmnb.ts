import initSqlJs, { type Database } from "sql.js";

export interface KmnNote {
  /** Random signed 64-bit integer, kept as text because it does not fit in a JS number. */
  id: string;
  title: string;
  html: string;
  deleted: boolean;
  created: number;
  modified: number;
}

export interface KmnBackup {
  notes: KmnNote[];
  /** Content that exists in the backup but is not imported, by label. */
  unsupported: Record<string, number>;
}

const REQUIRED = ["note_id", "title", "description", "deleted", "locked", "created_date", "modified_date", "folder_id"];

const UNSUPPORTED_TABLES: Record<string, string> = {
  checklist: "checklists",
  attachment: "attachments",
  image: "images",
  handwriting: "handwritten notes",
  voice_recording: "voice recordings",
  reminder: "reminders",
};

function rows(db: Database, sql: string): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  try {
    const out: Record<string, unknown>[] = [];
    while (stmt.step()) out.push(stmt.getAsObject());
    return out;
  } finally {
    stmt.free();
  }
}

export async function readBackup(data: Uint8Array, wasmBinary: ArrayBuffer): Promise<KmnBackup> {
  if (new TextDecoder().decode(data.subarray(0, 15)) !== "SQLite format 3") {
    throw new Error("Not a SQLite database. Is this a Keep My Notes backup?");
  }
  const SQL = await initSqlJs({ wasmBinary });
  const db = new SQL.Database(data);
  try {
    const tables = new Set(rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => String(r.name)));
    const columns = new Set(rows(db, "PRAGMA table_info('note')").map((r) => String(r.name)));
    const missing = REQUIRED.filter((c) => !columns.has(c));
    if (missing.length > 0) {
      throw new Error(`Unrecognized backup format. Missing in "note" table: ${missing.join(", ")}`);
    }

    const unsupported: Record<string, number> = {};
    const count = (label: string, sql: string) => {
      const n = Number(rows(db, sql)[0]?.n ?? 0);
      if (n > 0) unsupported[label] = n;
    };
    for (const [table, label] of Object.entries(UNSUPPORTED_TABLES)) {
      if (tables.has(table)) count(label, `SELECT count(*) AS n FROM "${table}"`);
    }
    count("locked notes", "SELECT count(*) AS n FROM note WHERE locked <> 0");
    count(
      "folder assignments (notes imported without their folder)",
      "SELECT count(*) AS n FROM note WHERE folder_id IS NOT NULL AND locked = 0",
    );

    const notes = rows(
      db,
      `SELECT CAST(note_id AS TEXT) AS note_id, title, description, deleted, created_date, modified_date
       FROM note WHERE locked = 0 ORDER BY created_date, note_id`,
    ).map((r) => ({
      id: String(r.note_id),
      title: String(r.title ?? ""),
      html: String(r.description ?? ""),
      deleted: Number(r.deleted) !== 0,
      created: Number(r.created_date),
      modified: Number(r.modified_date),
    }));
    return { notes, unsupported };
  } finally {
    db.close();
  }
}
