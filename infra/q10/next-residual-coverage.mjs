import assert from "node:assert/strict";
import { hash } from "./next-server-preminify.mjs";

const factoryId = /^(?:\(react-server\)\/)?\.\/dist\/[\w.@+/-]+\.m?js$/u;
const exportedKey = (node) => node.type === "Identifier" ? node.name : node.type === "Literal" ? node.value : null;

function walk(node, visit, owner, scope) {
  if (!node?.type) return;
  const currentScope = ["Program", "BlockStatement"].includes(node.type) ? node : scope;
  const next = visit(node, owner, currentScope) ?? owner;
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) walk(child, visit, next, currentScope);
    else if (value?.type) walk(value, visit, next, currentScope);
  }
}

export function emittedFragments(ast, source, before = false) {
  const fragments = [];
  const bootstraps = [];
  const ident = String.raw`([$\w]+)`;
  const template = before
    ? String.raw`^function(__webpack_require__)\(moduleId\)\{varcachedModule=__webpack_module_cache__\[moduleId\];if\(cachedModule!==undefined\)\{returncachedModule\.exports;\}varmodule=\(__webpack_module_cache__\[moduleId\]=\{exports:\{\}\}\);(__webpack_modules__)\[moduleId\]\(module,module\.exports,\1\);returnmodule\.exports;\}$`
    : String.raw`^function${ident}\(${ident}\)\{var${ident}=${ident}\[\2\];if\(void0!==\3\)return\3\.exports;var${ident}=\4\[\2\]=\{exports:\{\}\};return${ident}\[\2\]\(\5,\5\.exports,\1\),\5\.exports\}$`;
  const pattern = new RegExp(template, "u");
  walk(ast, (node, _owner, scope) => {
    if (node.type !== "FunctionDeclaration" || node.params.length !== 1 || node.params[0].type !== "Identifier") return;
    const text = source.slice(node.start, node.end).replace(/\/\/[^\n]*|\s+/gu, "");
    const match = pattern.exec(text);
    if (match) bootstraps.push({ node, scope, requireName: match[1], tableName: match.at(-1) });
  });
  if (bootstraps.length !== 1) return [];
  const [{ node: bootstrap, scope, requireName, tableName }] = bootstraps;
  const tables = [];
  for (const statement of scope.body) for (const declaration of statement.declarations ?? []) {
    if (declaration.id.name === tableName && declaration.init?.type === "ObjectExpression") tables.push(declaration.init);
  }
  if (tables.length !== 1) return [];
  const methods = new Set(tables[0].properties);
  function add(kind, key, start, end) {
    fragments.push({ kind, key: JSON.stringify([kind, key]), start, end });
  }
  add("runtimeWrapper", "requireCache", bootstrap.loc.start, bootstrap.loc.end);
  walk(ast, (node, owner) => {
    if (methods.has(node) && node.method && !node.computed && typeof node.key.value === "string" && factoryId.test(node.key.value)
      && node.value.params.every(({ type }) => type === "Identifier")) {
      const id = node.key.value;
      const header = node.value.body.loc.start;
      const strict = node.value.body.body[0]?.directive === "use strict" ? node.value.body.body[0] : null;
      add("factory", [id, node.value.params.length, Boolean(strict)], node.loc.start, strict?.loc.end ?? { line: header.line, column: header.column + 1 });
      add("factory", [id, "close"], { line: node.loc.end.line, column: node.loc.end.column - 1 }, node.loc.end);
      return { id, method: node.value, requireName: node.value.params[2]?.name };
    }

    if (node !== owner.method && node.params?.some((parameter) => parameter.name === owner.requireName)) {
      return { ...owner, requireName: null };
    }
    const callee = node.callee;
    const [exports, table] = node.arguments ?? [];
    if (node.type === "CallExpression" && !node.optional && callee?.type === "MemberExpression" && !callee.computed && !callee.optional
      && callee.object.type === "Identifier" && callee.property.name === "d" && callee.object.name === owner.requireName
      && node.arguments.length === 2 && exports.type === "Identifier" && table.type === "ObjectExpression") {
      const valid = table.properties.every((item) => item.type === "Property" && !item.computed && !item.method && !item.shorthand
        && item.kind === "init" && typeof exportedKey(item.key) === "string" && item.value.type === "ArrowFunctionExpression"
        && item.value.params.length === 0 && !item.value.async);
      if (valid) {
        const keys = table.properties.map(({ key }) => exportedKey(key)).sort();
        if (new Set(keys).size === keys.length) for (const { key } of table.properties) {
          add("exportKey", [owner.id, keys, exportedKey(key)], key.loc.start, key.loc.end);
        }
      }
    }
    return undefined;
  }, { id: "entry", requireName });
  return fragments;
}

function unique(fragments) {
  const keys = new Map();
  for (const fragment of fragments) keys.set(fragment.key, keys.has(fragment.key) ? null : fragment);
  return keys;
}

export function partitionResiduals(code, intervals, provenCalls, final, captured, input, sourceHints) {
  const lines = code.split("\n");
  const preLines = captured.split("\n");
  const finalByKey = unique(final);
  const inputByKey = unique(input);
  const spans = new Map();
  function insert(line, start, end, proof) {
    if (!spans.has(line)) spans.set(line, []);
    spans.get(line).push({ start, end, proof });
  }
  for (const call of provenCalls) {
    const [line, start, end, digest] = call.final;
    assert.equal(hash(lines[line - 1].slice(start, end)), digest, "Factory call digest differs");
    insert(line, start, end, { category: "factoryRequire", key: [call.owner, call.target], before: call.before });
  }
  for (const fragment of finalByKey.values()) {
    const upstream = fragment && inputByKey.get(fragment.key);
    if (!upstream || fragment.start.line !== fragment.end.line) continue;
    const { start, end } = upstream;
    const original = preLines.slice(start.line - 1, end.line);
    original[original.length - 1] = original.at(-1).slice(0, end.column);
    original[0] = original[0].slice(start.column);
    insert(fragment.start.line, fragment.start.column, fragment.end.column, { category: fragment.kind, key: fragment.key,
      before: [start.line, start.column, end.line, end.column, hash(original.join("\n"))] });
  }

  const result = [];
  let previousLine = 0;
  let previousEnd = 0;
  for (const [line, start, end, digest] of intervals) {
    assert.ok(line > previousLine || (line === previousLine && start >= previousEnd), "Residual intervals overlap or are unordered");
    const text = lines[line - 1];
    assert.ok(start >= 0 && start < end && end <= text.length, "Invalid residual coordinates");
    assert.equal(hash(text.slice(start, end)), digest, "Residual digest differs");
    previousLine = line;
    previousEnd = end;
    let cursor = start;
    function piece(from, to, proof) {
      if (from >= to) return;
      result.push({ span: [line, from, to, hash(text.slice(from, to))],
        ...(proof ?? { category: sourceHints(line, from, to) ? "nearMappedSource" : "minifierOrUnknown", unresolved: true }) });
    }
    const matches = (spans.get(line) ?? []).filter((span) => span.end > start && span.start < end).sort((a, b) => a.start - b.start);
    for (const match of matches) {
      const from = Math.max(start, match.start);
      const to = Math.min(end, match.end);
      assert.ok(from >= cursor, "Proven fragments overlap");
      piece(cursor, from);
      piece(from, to, match.proof);
      cursor = to;
    }
    piece(cursor, end);
  }
  return result;
}
