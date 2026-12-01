import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const app = join(repo, "apps/web");
const standalone = join(app, ".next/standalone");
const dependencyPath = /(?:^|\/)node_modules\//u;
const excludedPackages = /(?:^|\/)node_modules\/(?:sharp|@img\/sharp[^/]*|next\/dist\/compiled\/@vercel\/og)(?:\/|$)/u;
const copyleft = /\b(?:A?GPL|LGPL|SSPL|MPL|EUPL|CC-BY-SA)-/u;
const noticeName = /^(?:licen[cs]e|notice|copying|copyright)(?:[._-]|$)/iu;

function portable(path) {
  return path.split(sep).join("/");
}

function outside(root, path) {
  const name = relative(root, path);
  return isAbsolute(name) || name === ".." || name.startsWith(`..${sep}`);
}

if (process.argv.length !== 3) {
  throw new Error("Uso: node scripts/stage-web-runtime.mjs <diretório novo>");
}
const destination = resolve(process.argv[2]);
if (!outside(standalone, destination)) throw new Error("Escolha um destino fora do build.");
await stat(join(standalone, "apps/web/server.js"));
if (!(await stat(join(standalone, "apps/web/.next/server/instrumentation.js"))).isFile()) {
  throw new Error("O standalone precisa da entrada Node para admissão privada.");
}
await stat(join(app, ".next/static"));
await mkdir(destination);

await cp(standalone, destination, {
  recursive: true,
  verbatimSymlinks: true,
  filter: (path) => {
    const name = portable(relative(standalone, path));
    return !excludedPackages.test(name)
      && !name.split("/").some((part) => part === ".env" || part.startsWith(".env."))
      && !name.endsWith(".map");
  },
});

await cp(join(repo, "scripts/run-market-admission.mjs"), join(destination, "apps/web/run-market-admission.mjs"));

await cp(join(app, ".next/static"), join(destination, "apps/web/.next/static"), {
  recursive: true,
  filter: (path) => !path.endsWith(".map"),
});
const publicDir = join(app, "public");
const publicExists = await stat(publicDir).then(() => true, (error) => {
  if (error.code === "ENOENT") return false;
  throw error;
});
if (publicExists) await cp(publicDir, join(destination, "apps/web/public"), { recursive: true });

// The standalone trace sees the default condition, while React Server Components
// also need the rejecting entry point. Keep both when the marker is distributed.
for (const marker of ["node_modules/client-only", "node_modules/next/dist/compiled/client-only"]) {
  const installed = join(repo, marker, "error.js");
  const staged = join(destination, marker);
  const manifest = await stat(join(staged, "package.json")).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (manifest?.isFile()) await cp(installed, join(staged, "error.js"), { force: false });
}

const canonicalDestination = await realpath(destination);
const entries = await readdir(destination, { recursive: true, withFileTypes: true });
const packages = [];
const native = [];
for (const entry of entries) {
  const path = join(entry.parentPath, entry.name);
  const name = portable(relative(destination, path));
  if (entry.isSymbolicLink() && outside(canonicalDestination, await realpath(path))) {
    throw new Error(`Link fora do pacote: ${name}`);
  }
  if (excludedPackages.test(name) || /libvips|@vercel\/og/iu.test(name)) {
    throw new Error(`Componente excluído encontrado no pacote: ${name}`);
  }
  if (/\.(?:node|dll|so(?:\.\d+)*|dylib|wasm)$/iu.test(name)) native.push(name);
  if (!entry.isFile() || basename(name) !== "package.json" || !dependencyPath.test(name)) continue;

  const manifest = JSON.parse(await readFile(path, "utf8"));
  if (manifest.license && copyleft.test(manifest.license)) {
    throw new Error(`Licença de runtime requer revisão: ${name} (${manifest.license})`);
  }
  const source = dirname(join(repo, name));
  const notices = (await readdir(source)).filter((file) => noticeName.test(file));
  for (const notice of notices) {
    const original = join(source, notice);
    if ((await stat(original)).isFile()) await cp(original, join(dirname(path), notice));
  }
  packages.push({
    path: name,
    name: manifest.name ?? null,
    version: manifest.version ?? null,
    declaredLicense: manifest.license ?? null,
    notices: (await readdir(dirname(path))).filter((file) => noticeName.test(file)).sort(),
  });
}

const noticesDir = join(destination, "THIRD-PARTY-NOTICES");
await mkdir(join(noticesDir, "q10"), { recursive: true });
await cp(join(repo, "infra/q10/notices"), join(noticesDir, "q10/notices"), { recursive: true });
await cp(join(repo, "infra/q10-notice-sources.md"), join(noticesDir, "SOURCES.md"));
const noticeEntries = await readdir(noticesDir, { recursive: true, withFileTypes: true });
const auditedNoticeFiles = [];
for (const entry of noticeEntries) {
  if (entry.isDirectory()) continue;
  const path = join(entry.parentPath, entry.name);
  const name = portable(relative(destination, path));
  if (!entry.isFile()) throw new Error(`Aviso de licença precisa ser arquivo regular: ${name}`);
  auditedNoticeFiles.push({ path: name, sha256: createHash("sha256").update(await readFile(path)).digest("hex") });
}

packages.sort((a, b) => a.path.localeCompare(b.path, "en"));
auditedNoticeFiles.sort((a, b) => a.path.localeCompare(b.path, "en"));
const inventory = {
  platform: process.platform,
  arch: process.arch,
  buildId: (await readFile(join(app, ".next/BUILD_ID"), "utf8")).trim(),
  packages,
  native: native.sort(),
  auditedNoticeFiles,
  pendingReview: packages.filter(({ declaredLicense, notices }) => !declaredLicense || notices.length === 0)
    .map(({ path }) => path),
};
await writeFile(join(destination, "runtime-inventory.json"), `${JSON.stringify(inventory, null, 2)}\n`);
console.log(`Runtime preparado: ${packages.length} manifests, ${native.length} binários/WASM avulsos, ${inventory.pendingReview.length} avisos para revisar.`);
