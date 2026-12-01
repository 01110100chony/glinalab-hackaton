import { hash } from "./next-server-preminify.mjs";

function visit(node, fn, parent) {
  if (!node?.type) return;
  fn(node, parent);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => visit(child, fn, node));
    else if (value?.type) visit(value, fn, node);
  }
}

function sourcePath(name) {
  const path = name.match(/(?:^|\/)(src\/(?:[\w.-]+\/)*[\w.-]+\.ts)$/u)?.[1];
  return path && !path.split("/").some((part) => part === "." || part === "..") ? path : null;
}

export function originalEnums(ts, finalMap, beforeMap, readSource) {
  const available = new Map();
  for (const [i, name] of beforeMap.sources.entries()) {
    const path = sourcePath(name);
    if (!path) continue;
    const content = beforeMap.sourcesContent[i];
    available.set(path, available.has(path) && available.get(path) !== content ? null : content);
  }
  const results = [];
  for (const [index, name] of finalMap.sources.entries()) {
    const path = sourcePath(name);
    const content = finalMap.sourcesContent[index];
    if (!path || typeof content !== "string" || content !== available.get(path) || !/\benum\s+\w+/u.test(content)) continue;
    if (content !== readSource(path)) continue;
    const file = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, false);
    ts.forEachChild(file, (node) => {
      if (!ts.isEnumDeclaration(node)) return;
      const members = [];
      for (const { name, initializer } of node.members) {
        if (!ts.isIdentifier(name) || !initializer || !(ts.isNumericLiteral(initializer) || ts.isStringLiteral(initializer))) return;
        members.push([name.text, ts.isNumericLiteral(initializer) ? Number(initializer.text) : initializer.text]);
      }
      if (members.length >= 2) results.push({ path, hash: hash(content), name: node.name.text, members });
    });
  }
  return results;
}

function memberProperty(node) {
  if (node?.type !== "MemberExpression" || node.optional || node.object.type !== "Identifier") return null;
  const key = node.computed ? node.property.value : node.property.name;
  return typeof key === "string" ? [node.object.name, key] : null;
}

function assignment(node) {
  if (node?.type !== "AssignmentExpression" || node.operator !== "=" || node.right.type !== "Literal" || typeof node.right.value !== "string") return null;
  const direct = memberProperty(node.left);
  if (direct) return { receiver: direct[0], key: direct[1], value: node.right.value, node };
  const inner = node.left.property;
  if (node.left.type !== "MemberExpression" || !node.left.computed || node.left.object.type !== "Identifier"
    || inner?.type !== "AssignmentExpression" || inner.operator !== "=" || inner.right.type !== "Literal" || typeof inner.right.value !== "number") return null;
  const numeric = memberProperty(inner.left);
  if (!numeric || numeric[0] !== node.left.object.name || numeric[1] !== node.right.value) return null;
  return { receiver: numeric[0], key: numeric[1], value: inner.right.value, node };
}

export function enumFragments(tree, origins, before) {
  const fragments = [];
  const serialize = (rows) => JSON.stringify(rows);
  visit(tree, (node, parent) => {
    const initializer = before && node.type === "BlockStatement" && parent?.type === "FunctionExpression"
      && parent.params.length === 1 && parent.params[0].type === "Identifier" ? parent.params[0].name : null;
    const expressions = initializer ? node.body.map((statement) => statement.expression)
      : !before && node.type === "SequenceExpression" ? node.expressions : [];
    const rows = expressions.map(assignment);
    for (let start = 0; start < rows.length; start++) {
      const first = rows[start];
      if (!first) continue;
      let end = start + 1;
      while (rows[end]?.receiver === first.receiver) end++;
      const group = rows.slice(start, end);
      start = end - 1;
      if (group.length < 2) continue;
      const signature = serialize(group.map(({ key, value }) => [key, value]));
      const matches = origins.filter(({ name, members }) => before ? name === initializer && name === first.receiver && serialize(members) === signature
        : members.some((_, offset) => serialize(members.slice(offset, offset + group.length)) === signature));
      if (matches.length !== 1) continue;
      const [origin] = matches;
      for (const { key, value, node: item } of group) fragments.push({ kind: "transformedEnum",
        key: serialize([origin.path, origin.hash, origin.name, key, value]), start: item.loc.start, end: item.loc.end });
    }
  });
  return fragments;
}
