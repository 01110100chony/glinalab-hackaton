import assert from "node:assert/strict";
import { hash } from "./next-server-preminify.mjs";

const factoryId = /^(?:\(react-server\)\/)?\.\/dist\/[\w.@+/-]+\.m?js$/u;
const functionTypes = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

function children(node, visit) {
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value?.type) visit(value);
  }
}

export function factoryRequires(tree, beforeMinify = false) {
  const factories = new Map();
  function visit(node) {
    if (!node?.type) return;
    if (node.type === "Property" && !node.computed && typeof node.key.value === "string" && factoryId.test(node.key.value)
      && functionTypes.has(node.value.type)) {
      const id = node.key.value;
      assert.ok(!factories.has(id), `Duplicate factory: ${id}`);
      factories.set(id, node.value);
    }
    children(node, visit);
  }
  visit(tree);

  const result = [];
  for (const [owner, factory] of factories) {
    if (factory.params.length !== 3 || !factory.params.every(({ type }) => type === "Identifier")) continue;
    const requireName = factory.params[2].name;
    if (beforeMinify && requireName !== "__webpack_require__") continue;
    const matches = [];
    let reassigned = false;
    function scan(node) {
      if (!node?.type || functionTypes.has(node.type) || (node !== factory.body && node.type === "BlockStatement")) return;
      const target = node.type === "AssignmentExpression" ? node.left : node.type === "UpdateExpression" ? node.argument
        : node.type === "VariableDeclarator" ? node.id : null;
      if (target && (target.type !== "Identifier" || target.name === requireName)) reassigned = true;
      if (node.type === "CallExpression" && !node.optional && node.callee.type === "Identifier" && node.callee.name === requireName
        && node.arguments.length === 1 && node.arguments[0].type === "Literal" && factories.has(node.arguments[0].value)) {
        matches.push({ owner, target: node.arguments[0].value, start: node.loc.start, end: node.loc.end });
      }
      children(node, scan);
    }
    scan(factory.body);
    if (!reassigned) result.push(...matches);
  }
  return result;
}

export function correlateFactoryRequires(finalText, final, beforeText, before, pending) {
  const key = ({ owner, target }) => JSON.stringify([owner, target]);
  const counts = new Map();
  for (const call of final) counts.set(key(call), (counts.get(key(call)) ?? 0) + 1);
  const inputs = new Map();
  for (const call of before) inputs.set(key(call), inputs.has(key(call)) ? null : call);
  const lines = finalText.split("\n");
  const inputLines = beforeText.split("\n");
  const cited = [];
  for (const call of final) {
    const { line, column } = call.start;
    if (line !== call.end.line || counts.get(key(call)) !== 1) continue;
    const interval = pending.find(([l, from, to]) => l === line && from <= column && call.end.column <= to);
    const input = inputs.get(key(call));
    if (!interval || !input || input.start.line !== input.end.line) continue;
    const [l, from, to, intervalHash] = interval;
    assert.equal(hash(lines[l - 1].slice(from, to)), intervalHash, "Wrong unresolved interval digest");
    const proof = (source, start, end) => [start.line, start.column, end.column, hash(source[start.line - 1].slice(start.column, end.column))];
    cited.push({ owner: call.owner, target: call.target, interval, final: proof(lines, call.start, call.end),
      before: proof(inputLines, input.start, input.end) });
  }
  return cited;
}
