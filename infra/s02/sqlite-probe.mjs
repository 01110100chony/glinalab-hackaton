import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, openSync, closeSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [mode, directory, runId, ...extra] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

try {
  if (!["write", "verify"].includes(mode) || !directory || !isAbsolute(directory) ||
      !uuid.test(runId) || extra.length) {
    throw new Error("Uso: sqlite-probe.mjs write|verify <raiz-absoluta-do-volume> <UUID-v4>");
  }
  const root = realpathSync(directory);
  const folder = join(root, `lapllace-s02-probe-${runId}`);
  const file = join(folder, "probe.sqlite");
  const marker = `S02_SYNTHETIC_${runId}`;

  if (mode === "write") {
    mkdirSync(folder, { mode: 0o700 });
    closeSync(openSync(file, "wx", 0o600));
  }
  const info = lstatSync(file);
  if (realpathSync(folder) !== folder || !info.isFile() || info.isSymbolicLink() || info.nlink !== 1) {
    throw new Error("Caminho do probe inesperado.");
  }

  const db = new DatabaseSync(file, { readOnly: mode === "verify" });
  try {
    if (mode === "write") {
      db.exec("PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;");
      db.exec("CREATE TABLE s02_probe (id INTEGER PRIMARY KEY CHECK (id = 1), marker TEXT NOT NULL)");
      db.prepare("INSERT INTO s02_probe VALUES (1, ?)").run(marker);
    } else {
      const row = db.prepare("SELECT marker FROM s02_probe WHERE id = 1").get();
      if (row?.marker !== marker) throw new Error("Marcador sintético divergente.");
    }
  } finally {
    db.close();
  }
  console.log(JSON.stringify({
    mode, runId, markerSha256: createHash("sha256").update(marker).digest("hex"),
    node: process.versions.node, observedAt: new Date().toISOString(),
  }));
} catch (error) {
  console.error(`Probe SQLite falhou (${error.code ?? "dados ou argumentos inválidos"}).`);
  process.exitCode = 1;
}
