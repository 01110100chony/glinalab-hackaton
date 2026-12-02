import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const curation = JSON.parse(readFileSync(new URL("../docs/ai/project-knowledge.json", import.meta.url), "utf8"));
const destination = new URL("../packages/decision/project-knowledge-index.json", import.meta.url);
const check = process.argv.includes("--check");
const inputRef = process.argv.slice(2).find((argument) => argument !== "--check");
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trimEnd();
const ref = inputRef ?? (check ? JSON.parse(readFileSync(destination, "utf8")).version : "HEAD");
const version = git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
const revisionDate = git("show", "-s", "--format=%cs", version);
const ids = new Set();

const sources = curation.map(({ path, start, section, id, ...entry }) => {
  if (!/^[a-z0-9-]+$/.test(id) || ids.has(id) || !path || !start || !section) {
    throw new Error("Fonte inválida ou duplicada: " + id);
  }
  ids.add(id);
  const lines = git("show", version + ":" + path).split(/\r?\n/);
  const line = lines.findIndex((text) => text.startsWith(start));
  if (line < 0) throw new Error(`Trecho de ${id} ausente em ${path} @ ${version}`);
  const passage = lines.slice(line, line + 6).join("\n").trim();
  const excerpt = passage.length <= 550 ? passage : passage.slice(0, 550).replace(/\s+\S*$/, "") + "…";
  const url = "https://github.com/01110100chony/glinalab-hackaton/blob/" + version + "/" +
    path.split("/").map(encodeURIComponent).join("/") + "#L" + (line + 1);
  return { id, ...entry, excerpt, source: { path, section, url, commit: version, revisionDate } };
});

const output = JSON.stringify({ version, sources }, null, 2) + "\n";
if (check) {
  if (readFileSync(destination, "utf8").replace(/\r\n/g, "\n") !== output) {
    throw new Error("Índice desatualizado. Confira a curadoria e reconstrua no commit revisado.");
  }
} else {
  writeFileSync(destination, output);
}
console.log(`${sources.length} trechos conferidos em ${version}`);
