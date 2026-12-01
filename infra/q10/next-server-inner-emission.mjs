import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join } from "node:path";
import { hash } from "./next-server-preminify.mjs";

const sources = {
  "concatenate.rs": "cb849691c6e64d63411d04d7da7177199d7ff4ec73f9d4bad856bb4122cfc590",
  "esm-compat.rs": "c64df16669568280bd11615e4c730df17fa494eb34c4e176e7e6b10ce94e9c95",
  "esm-export.rs": "0c7f0cbbb53e6c000e1b14cf43ea84cef12445dbb786dcba7c51982e78c72e6d",
  "init-fragment.rs": "64e611698929d64cf503958bfaaa441ee7308d11d0d9598b597cda126bb7709b",
  "runtime-template.rs": "841fc2f24894dc9be2631fc680879941562c4264a9ca9507e83c6fadf9ccb925",
  "rspack-minimizer.rs": "471182bd2610f41fde2c988e7f50ee39ce46a6620433342956bfb52f68a04a34",
  "compiler-minify.rs": "f069688c6542f12617ac77796d3118c0eae780888723bb4d670e5d1af83df693",
  "compiler-stringify.rs": "e9ff778a1addab69236f39f3a3c6c841a5976c28af135187d8f61eb04496eef5",
  "rspack-Cargo.lock": "ad02094abcdd5a2ddeb6f70e77bfc092f5c40a55d122694c8bf63382406e7932",
  "swc_ecma_minifier-35.0.0.crate": "4b5638de009f031fa1b8cd554fdfa49cba9b15308935c9f78bc6ff0d93d8640b",
  "taskfile-swc.js": "0207d6d78c24996c4cdef2e3519885e6f1ae6f899f7a630b28b51f711391d05b",
  "next-swc-mod.rs": "067266ba66a333767a935916949e875fafba441c06be6af8d2a7fd9d05323267",
};

export function verifyInnerEmitterSources(directory) {
  for (const [name, expected] of Object.entries(sources)) {
    assert.equal(hash(readFileSync(join(directory, name))), expected, `Inner emitter source does not match: ${name}`);
  }
  const catalogue = readFileSync(join(directory, "next-swc-mod.rs"), "utf8");
  const body = /define_helpers!\(Helpers \{([\s\S]*?)\}\);/u.exec(catalogue)?.[1];
  assert.ok(body, "Missing pinned SWC helper catalogue");
  const helpers = new Set([...body.matchAll(/^    ([a-z_]+): \(/gmu)].map((match) => "_" + match[1]));
  assert.equal(helpers.size, 103);
  return { sourcePins: sources, helpers };
}

export function assertNextSeedSwcHelpers(path, code, parse, helpers) {
  assert.ok(!code.includes("@swc/helpers"), `Potential external SWC helper in Next seed: ${path}`);
  const isHelperBinding = (name) => typeof name === "string" && (helpers.has(name) || helpers.has(name.replace(/\d+$/u, "")));
  const tree = parse(code, { ecmaVersion: "latest", sourceType: "module" });
  for (const declaration of tree.body) {
    const names = declaration.type === "VariableDeclaration" ? declaration.declarations.map(({ id: binding }) => binding.name) : [declaration.id?.name];
    assert.ok(!names.some(isHelperBinding), `Potential inline SWC helper in Next seed: ${path}`);
  }
}

function visit(node, fn, parent) {
  if (!node?.type) return;
  fn(node, parent);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) visit(child, fn, node);
    else if (value?.type) visit(value, fn, node);
  }
}

const requireId = "__webpack_require__";
const id = (node) => node?.type === "Identifier" ? node.name : null;
const literal = (node) => node?.type === "Literal" ? node.value : null;
const method = (node) => node?.type === "MemberExpression" && id(node.object) === requireId
  && !node.optional && !node.computed ? id(node.property) : null;
const call = (node, expected) => node?.type === "CallExpression" && !node.optional && method(node.callee) === expected;
const canonicalPath = (path) => path.replace(/^\(react-server\)\//u, "").replace(/^\.\//u, "");

function getterKind(node) {
  if (id(node)) return "binding";
  if (node?.type === "MemberExpression" && !node.optional && id(node.object)
    && (node.computed ? typeof literal(node.property) === "string" : id(node.property))) return "property";
  if (node?.type === "LogicalExpression" && node.operator === "||" && id(node.left) && node.right.type === "AssignmentExpression"
    && node.right.operator === "=" && id(node.left) === id(node.right.left) && call(node.right.right, "t")) {
    const [binding, mode] = node.right.right.arguments;
    if (node.right.right.arguments.length === 2 && id(binding) && literal(mode) === 2
      && id(node.left) === id(binding) + "_namespace_cache") return "namespace-cache";
  }
  return null;
}

export function auditInnerEmission(text, tree, comments, scopes, physicalInputs, factoryIds) {
  const counts = { exportTables: 0, getters: { binding: 0, property: 0, "namespace-cache": 0 },
    namespaceMarks: 0, exportMarks: 0, compatibilityMarks: 0, namespaceFlags: 0, defaultInterop: 0, asyncNamespace: 0 };
  const statements = new Map();
  const observedNamespaceCaches = new Set();
  const observedNamespaceCalls = new Set();
  const namespaceOwners = new Set();
  const knownInputs = new Set(physicalInputs);
  const factories = new Set(factoryIds);
  const inPayload = (position) => scopes.some(({ start, end, kind }) => start <= position && position < end && kind.endsWith("-payload"));

  visit(tree, (node, parent) => {
    if (!inPayload(node.start)) return;
    if (node.type === "VariableDeclaration" || node.type === "ExpressionStatement") statements.set(node.start, node);
    if (node.type !== "MemberExpression" || id(node.object) !== requireId) return;
    const property = method(node);
    const directCall = parent.type === "CallExpression" && !parent.optional && parent.callee === node;
    if (property === "t" && parent.type === "MemberExpression" && parent.object === node
      && !parent.computed && !parent.optional && id(parent.property) === "bind") return;
    assert.ok(directCall && ["d", "n", "r", "t"].includes(property), `Unexpected Rspack helper at ${node.start}`);
    const [first, second] = parent.arguments;
    assert.ok(id(first), `Non-binding Rspack helper operand at ${node.start}`);
    if (property === "r" || property === "n") {
      assert.equal(parent.arguments.length, 1);
      if (property === "r") counts.namespaceFlags++;
      else counts.defaultInterop++;
      return;
    }
    if (property === "t") {
      observedNamespaceCalls.add(parent.start);
      return;
    }
    assert.ok(parent.arguments.length === 2 && second?.type === "ObjectExpression", "Unexpected export table");
    counts.exportTables++;
    for (const entry of second.properties) {
      const read = entry.value;
      assert.ok(entry.type === "Property" && entry.kind === "init" && !entry.computed && !entry.method && !entry.shorthand
        && read.type === "ArrowFunctionExpression" && !read.async && read.params.length === 0, "Unexpected export getter");
      const kind = getterKind(read.body);
      assert.ok(kind, `Unrecognized export getter at ${entry.start}`);
      counts.getters[kind]++;
      if (kind === "namespace-cache") observedNamespaceCaches.add(read.body.right.right.start);
    }
  });
  visit(tree, (node, parent) => {
    if (!inPayload(node.start) || node.type !== "MemberExpression" || method(node.object) !== "t") return;
    assert.ok(!node.computed && id(node.property) === "bind" && parent.type === "CallExpression"
      && parent.callee === node && !parent.optional, "Unexpected async namespace helper");
    const [receiver, target, mode] = parent.arguments;
    assert.ok(parent.arguments.length === 3 && id(receiver) === requireId && typeof literal(target) === "string"
      && factories.has(literal(target)) && literal(mode) === 23, "Unknown async namespace operands");
    counts.asyncNamespace++;
  });
  assert.deepEqual(observedNamespaceCalls, observedNamespaceCaches, "Unpaired namespace cache");

  function statementFollowing(after) {
    const index = after + /^\s*/u.exec(text.slice(after))[0].length;
    return statements.get(index);
  }
  function nextStatement(after) {
    const statement = statementFollowing(after);
    assert.ok(statement, `Missing statement at emission marker ${after}`);
    return statement;
  }
  for (const marker of comments) {
    if (!inPayload(marker.start) || marker.type !== "Line") continue;
    const owner = /^ NAMESPACE OBJECT: (.+)$/u.exec(marker.value)?.[1];
    if (owner) {
      assert.ok(knownInputs.has(canonicalPath(owner)), `Unknown namespace owner: ${owner}`);
      const declaration = nextStatement(marker.end);
      const variable = declaration.declarations?.[0];
      assert.ok(declaration.kind === "var" && declaration.declarations.length === 1 && id(variable.id)
        && variable.init?.type === "ObjectExpression" && variable.init.properties.length === 0, "Unexpected namespace creation");
      const flag = nextStatement(declaration.end);
      assert.ok(call(flag.expression, "r") && id(flag.expression.arguments[0]) === id(variable.id), "Wrong namespace binding");
      const getters = statementFollowing(flag.end)?.expression;
      if (call(getters, "d")) assert.equal(id(getters.arguments[0]), id(variable.id), "Wrong namespace export binding");
      namespaceOwners.add(canonicalPath(owner));
      counts.namespaceMarks++;
    } else if (marker.value === " ESM COMPAT FLAG" || marker.value === " EXPORTS") {
      const compat = marker.value === " ESM COMPAT FLAG";
      const statement = nextStatement(marker.end);
      assert.ok(call(statement.expression, compat ? "r" : "d") && id(statement.expression.arguments[0]) === "__webpack_exports__",
        "Unexpected export or compatibility marker");
      counts[compat ? "compatibilityMarks" : "exportMarks"]++;
    }
  }
  return { ...counts, namespaceOwners: [...namespaceOwners].sort() };
}

export function classifyNativeExternals(labels, knownExternals) {
  return labels.map((label) => {
    const match = /^external (?:commonjs2?|node-commonjs) ("[^"\r\n]+")$/u.exec(label);
    assert.ok(match, `Unclassified native module: ${label}`);
    const request = JSON.parse(match[1]);
    if (isBuiltin(request)) return { request, kind: "node-builtin" };
    assert.ok(knownExternals.has(request), `Unreviewed native external: ${request}`);
    return { request, kind: "physical-resolution-required" };
  });
}
