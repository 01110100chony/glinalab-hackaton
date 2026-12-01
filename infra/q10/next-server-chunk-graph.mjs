import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { hash } from "./next-server-preminify.mjs";

const physicalPath = /^dist\/(?:[\w.@+-]+\/)*[\w.@+-]+\.[cm]?js$/u;
const externalType = /^external [\w-]+ (".*")$/u;
const compare = (left, right) => (left.identifier > right.identifier) - (left.identifier < right.identifier);

function relativeResource(next, resource) {
  if (typeof resource !== "string" || !isAbsolute(resource)) return null;
  const path = relative(next, resource).split(sep).join("/");
  if (!physicalPath.test(path) || path.split("/").some((part) => part === "." || part === "..")) return null;
  return path;
}

export function readChunkGraph(compilation, filename, next, upstream) {
  const chunks = [...compilation.chunks].filter((chunk) => [...chunk.files].includes(filename));
  assert.equal(chunks.length, 1, `Expected a single chunk for ${filename}`);
  const [chunk] = chunks;
  const graph = compilation.chunkGraph;
  const nextRoot = resolve(next);
  const prefix = resolve(upstream).split(sep).join("/") + "/";
  function describe(module) {
    const identifier = module.identifier().replaceAll("\\", "/").replaceAll(prefix, "./");
    assert.ok(identifier.length, "Empty native module identifier");
    const path = relativeResource(nextRoot, module.resource);
    const id = graph.getModuleId(module) ?? null;
    assert.ok(id === null || typeof id === "string" || typeof id === "number");
    return { id, identifier, path, sha256: path ? hash(readFileSync(resolve(nextRoot, path))) : null };
  }
  function describeTop(module) {
    const row = describe(module);
    if (!("rootModule" in module)) return row;
    const root = describe(module.rootModule);
    const members = module.modules.map(describe).sort(compare);
    assert.equal(new Set(members.map(({ identifier }) => identifier)).size, members.length, "Duplicate native member");
    assert.ok(members.some(({ identifier }) => identifier === root.identifier), "Missing native concatenation root");
    return { ...row, root, members };
  }
  const modules = graph.getChunkModulesIterableBySourceType(chunk, "javascript").map(describeTop).sort(compare);
  assert.equal(new Set(modules.map(({ identifier }) => identifier)).size, modules.length, "Duplicate native chunk module");
  const entries = [...graph.getChunkEntryModulesIterable(chunk)].map(describe).sort(compare);
  assert.ok(modules.length > 0 && entries.length === 1 && chunk.id !== null && chunk.id !== undefined);
  return { chunk: String(chunk.id), entries, modules };
}

export function compareGraphWithEmission(graph, inputHashes, externalFactories) {
  const included = new Set();
  const externals = new Set();
  const mismatchedFiles = new Set();
  const unclassifiedNativeModules = new Set();
  function classify({ path, sha256, identifier, id }) {
    if (path) {
      included.add(path);
      if (Object.hasOwn(inputHashes, path) && inputHashes[path] !== sha256) mismatchedFiles.add(path);
      return;
    }
    const match = externalType.exec(identifier);
    if (match) {
      const request = JSON.parse(match[1]);
      if (id !== null && externalFactories[id] === request && Object.hasOwn(externalFactories, id)) {
        externals.add(String(id));
        return;
      }
    }
    unclassifiedNativeModules.add(identifier);
  }
  assert.equal(graph.entries.length, 1);
  for (const entry of graph.entries) {
    assert.ok(graph.modules.some((row) => row.identifier === entry.identifier
      || row.root?.identifier === entry.identifier), "Native entry missing from the chunk module graph");
  }
  for (const row of graph.modules) {
    if (row.members) {
      assert.ok(row.members.some(({ identifier }) => row.root.identifier === identifier), "Native root missing from members");
      row.members.forEach(classify);
    } else classify(row);
  }
  return {
    preMinOnly: Object.keys(inputHashes).filter((path) => !included.has(path)).sort(),
    graphOnly: [...included].filter((path) => !Object.hasOwn(inputHashes, path)).sort(),
    mismatchedFiles: [...mismatchedFiles].sort(),
    unmatchedExternalFactories: Object.keys(externalFactories).filter((id) => !externals.has(id)).sort(),
    unclassifiedNativeModules: [...unclassifiedNativeModules].sort(),
  };
}
