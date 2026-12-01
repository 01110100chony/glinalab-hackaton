import { createHash } from "node:crypto";

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
export function generatedRanges(code, mappings, tracerConstants, tree, externalRequests) {
  const tracerEntries = new Set([...tracerConstants.matchAll(/^\s*(\w+) = '([\w.]+)',?$/gmu)]
    .map(([, key, value]) => `${key}=${value}`));
  const candidatesByLine = new Map();
  function visit(node) {
    if (!node?.type) return;
    if (node.type === "AssignmentExpression" && node.operator === "=" && node.left.type === "MemberExpression"
      && !node.left.computed && node.left.object.type === "Identifier" && node.loc.start.line === node.loc.end.line) {
      const { name } = node.left.property;
      const value = node.right;
      let kind;
      if (name === "exports" && value.type === "CallExpression" && value.callee.name === "require"
        && value.arguments.length === 1 && value.arguments[0].type === "Literal"
        && externalRequests.has(value.arguments[0].value)) kind = "commonJs";
      if (value.type === "Literal" && tracerEntries.has(`${name}=${value.value}`)) kind = "traceConstants";
      if (kind) {
        const { start, end } = node.loc;
        if (!candidatesByLine.has(start.line)) candidatesByLine.set(start.line, []);
        candidatesByLine.get(start.line).push([start.column, end.column, kind]);
      }
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  }
  visit(tree);
  const explicit = { ranges: 0, columns: 0 };
  const lineHead = { ranges: 0, columns: 0 };
  const matched = { commonJs: [], traceConstants: [] };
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
