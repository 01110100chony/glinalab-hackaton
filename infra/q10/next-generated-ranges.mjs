import { createHash } from "node:crypto";

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function isFactoryHelper(node, factory, name, argc) {
  if (!factory || node.type !== "CallExpression" || node.optional || node.arguments.length !== argc) return false;
  const [exports] = node.arguments;
  const { callee } = node;
  return callee.type === "MemberExpression" && !callee.computed && !callee.optional
    && callee.property.name === name && callee.object.type === "Identifier" && callee.object.name === factory.require
    && exports.type === "Identifier" && exports.name === factory.exports;
}

// Rspack ESMExportInitFragment emits a call on the module factory's require
// argument with the exports parameter and property getters. Match the bindings
// and side-effect-free expressions after minification, rather than names alone.
function isExportGetterCall(node, factory) {
  if (!isFactoryHelper(node, factory, "d", 2)) return false;
  const getters = node.arguments[1];
  return getters.type === "ObjectExpression"
    && getters.properties.length > 0 && getters.properties.every((entry) => {
      if (entry.type !== "Property" || entry.kind !== "init" || entry.computed || entry.method || entry.shorthand) return false;
      const getter = entry.value;
      if (getter.type !== "ArrowFunctionExpression" || getter.async || getter.params.length !== 0) return false;
      const value = getter.body;
      return value.type === "Identifier" || (value.type === "MemberExpression" && !value.computed && !value.optional
        && value.object.type === "Identifier" && value.property.type === "Identifier");
    });
}

export function generatedRanges(code, mappings, tracerConstants, tree, externalRequests) {
  const tracerEntries = new Set([...tracerConstants.matchAll(/^\s*(\w+) = '([\w.]+)',?$/gmu)]
    .map(([, key, value]) => `${key}=${value}`));
  const candidatesByLine = new Map();
  function visit(node, factory) {
    if (!node?.type) return;
    function locate(kind) {
      const { start, end } = node.loc;
      if (start.line !== end.line) return;
      if (!candidatesByLine.has(start.line)) candidatesByLine.set(start.line, []);
      candidatesByLine.get(start.line).push([start.column, end.column, kind]);
    }
    if (node.type === "Property" && node.method && !node.computed && typeof node.key.value === "string"
      && node.key.value.startsWith("./dist/") && node.value.params.length === 3
      && node.value.params.every(({ type }) => type === "Identifier")) {
      const [, exports, require] = node.value.params;
      visit(node.value.body, { exports: exports.name, require: require.name });
      return;
    }
    // An inner function introduces new bindings and cannot inherit the factory's parameters.
    if (["FunctionExpression", "FunctionDeclaration", "ArrowFunctionExpression"].includes(node.type)) factory = undefined;
    if (isExportGetterCall(node, factory)) locate("exportGetters");
    if (isFactoryHelper(node, factory, "r", 1)) locate("moduleNamespaces");
    if (node.type === "AssignmentExpression" && node.operator === "=" && node.left.type === "MemberExpression"
      && !node.left.computed && node.left.object.type === "Identifier" && node.loc.start.line === node.loc.end.line) {
      const { name } = node.left.property;
      const value = node.right;
      let kind;
      if (name === "exports" && value.type === "CallExpression" && value.callee.name === "require"
        && value.arguments.length === 1 && value.arguments[0].type === "Literal"
        && externalRequests.has(value.arguments[0].value)) kind = "commonJs";
      if (value.type === "Literal" && tracerEntries.has(`${name}=${value.value}`)) kind = "traceConstants";
      if (kind) locate(kind);
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach((entry) => visit(entry, factory));
      else visit(child, factory);
    }
  }
  visit(tree);
  const explicit = { ranges: 0, columns: 0 };
  const lineHead = { ranges: 0, columns: 0 };
  const matched = { commonJs: [], traceConstants: [], exportGetters: [], moduleNamespaces: [] };
  const unresolved = [];

  function inspect(line, text, start, end, coverage) {
    if (end <= start) return;
    coverage.ranges++;
    coverage.columns += end - start;
    let previous = start;
    function remaining(from, to) {
      const fragment = text.slice(from, to);
      if (/[^\s]/u.test(fragment)) unresolved.push([line, from, to, sha256(fragment)]);
    }
    for (const [from, to, kind] of candidatesByLine.get(line) ?? []) {
      if (from < previous || to > end) continue;
      remaining(previous, from);
      previous = to;
      matched[kind].push([line, from, to, sha256(text.slice(from, to))]);
    }
    remaining(previous, end);
  }

  for (const [index, text] of code.split("\n").entries()) {
    if (text.startsWith("//# sourceMappingURL=")) continue;
    const segments = mappings[index] ?? [];
    inspect(index + 1, text, 0, segments[0]?.[0] ?? text.length, lineHead);
    for (const [columnIndex, segment] of segments.entries()) {
      if (segment.length === 1) {
        inspect(index + 1, text, segment[0], segments[columnIndex + 1]?.[0] ?? text.length, explicit);
      }
    }
  }
  return { explicit, lineHead, matched, unresolved };
}
