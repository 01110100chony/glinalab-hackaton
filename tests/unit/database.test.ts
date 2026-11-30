import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../../packages/server/src/database.ts";

test("reopens persistent SQLite data after closing the connection", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "lapllace-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const path = join(temp, "volume", "test.sqlite");
  {
    using database = openDatabase(path);
    database.exec("CREATE TABLE fixture (name TEXT NOT NULL); INSERT INTO fixture VALUES ('demo');");
  }
  using database = openDatabase(path);
  assert.equal(database.prepare("SELECT name FROM fixture").get()?.name, "demo");
});
