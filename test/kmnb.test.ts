import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import initSqlJs from "sql.js";
import { readBackup } from "../src/kmnb";

const wasm = new Uint8Array(readFileSync(createRequire(import.meta.url).resolve("sql.js/dist/sql-wasm.wasm"))).buffer;

async function makeDb(sql: string): Promise<Uint8Array> {
  const SQL = await initSqlJs({ wasmBinary: wasm });
  const db = new SQL.Database();
  db.run(sql);
  return db.export();
}

const SCHEMA = `CREATE TABLE note (note_id INTEGER PRIMARY KEY, title TEXT, description TEXT, deleted INTEGER,
  locked INTEGER, created_date INTEGER, modified_date INTEGER, folder_id INTEGER);
  CREATE TABLE checklist (checklist_id INTEGER PRIMARY KEY);`;

test("reads notes and counts what it cannot import", async () => {
  const data = await makeDb(`${SCHEMA}
    INSERT INTO note VALUES (-9190852034848201376, NULL, '<p>x</p>', 0, 0, 1767000000000, 1767000000001, NULL),
      (2, 'gone', NULL, 1, 0, 1767000000002, 1767000000003, 5), (3, 'secret', 'zz', 0, 1, 1, 1, NULL);
    INSERT INTO checklist VALUES (1);`);
  const { notes, unsupported } = await readBackup(data, wasm);
  assert.deepEqual(notes, [
    { id: "-9190852034848201376", title: "", html: "<p>x</p>", deleted: false, created: 1767000000000, modified: 1767000000001 },
    { id: "2", title: "gone", html: "", deleted: true, created: 1767000000002, modified: 1767000000003 },
  ]);
  assert.deepEqual(unsupported, {
    checklists: 1,
    "locked notes": 1,
    "folder assignments (notes imported without their folder)": 1,
  });
});

test("rejects other files", async () => {
  await assert.rejects(readBackup(new TextEncoder().encode("hello"), wasm), /Not a SQLite/);
  await assert.rejects(readBackup(await makeDb("CREATE TABLE t (a)"), wasm), /Unrecognized backup/);
});
