import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const lock = JSON.parse(await readFile(new URL("package-lock.json", root), "utf8"));
const packages = Object.entries(lock.packages).filter(([path, entry]) => path.includes("node_modules/") && !entry.link);
if (!packages.length) throw new Error("Lockfile sem dependências resolvidas.");

const issues = [];
for (const [path, entry] of packages) {
  const { version, license, dev } = entry;
  console.log([path, version, license ?? "MISSING", dev ? "dev" : "runtime"].join("\t"));
  if (!license) issues.push(path + ": licença ausente no lockfile");
  if (!dev && /\b(?:A?GPL|LGPL|SSPL|MPL|EUPL|CC-BY-SA)-/u.test(license ?? "")) {
    issues.push(path + ": licença de runtime requer revisão");
  }
}
if (issues.length) {
  console.error(issues.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Inventário npm: " + packages.length + " entradas, incluindo opcionais de outras plataformas.");
}
