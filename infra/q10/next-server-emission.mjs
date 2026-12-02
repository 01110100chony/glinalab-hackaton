import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hash } from "./next-server-preminify.mjs";
import attribution from "./next-server-attribution-evidence.json" with { type: "json" };

const requireId = "__webpack_require__";
const moduleTable = "__webpack_modules__";
const moduleCache = "__webpack_module_cache__";
const exportId = "__webpack_exports__";
const bootstrapPins = {
  "main.rs": "91a14e0346a0c9472adc3898a6337b3d8b7acab3582153f1d8a64db40a6bf0dd",
  "runtime.rs": "076384479cd736d2a3efa7cb9e191c4bf204adc2de797b2a821b3172e1b2b22e",
  "assign-library.rs": "a0fd5df76dd38b25b85f8c744fe8bc2aa7e898ff274356c37e1f278b9d900c5e",
  "library.rs": "3223ae66543f50394a7ce63a4cb725c1c841d9f3efd72be1cd4c624eb944c11a",
};
const runtimeGlobals = {
  COMPAT_GET_DEFAULT_EXPORT: requireId + ".n",
  CREATE_FAKE_NAMESPACE_OBJECT: requireId + ".t",
  DEFINE_PROPERTY_GETTERS: requireId + ".d",
  HAS_OWN_PROPERTY: requireId + ".o",
  MAKE_NAMESPACE_OBJECT: requireId + ".r",
};

export function renderRuntimeTemplate(template) {
  const result = template.replace(/<%- (.*?) %>/gu, (_, command) => {
    if (Object.hasOwn(runtimeGlobals, command)) return runtimeGlobals[command];
    const basic = /^basicFunction\("([^"]*)"\)$/u.exec(command);
    if (basic) return `(${basic[1]}) =>`;
    const returning = /^returningFunction\("([^"]+)", "([^"]*)"\)$/u.exec(command);
    assert.ok(returning, `Unknown Rspack template operand: ${command}`);
    return `(${returning[2]}) => (${returning[1]})`;
  });
  assert.ok(!result.includes("<%"), "Unexpected Rspack template syntax");
  return result;
}

function literal(block, pattern) {
  const matches = [...block.matchAll(pattern)];
  assert.equal(matches.length, 1, `Missing or ambiguous upstream literal: ${pattern.source}`);
  return matches[0][1];
}

function rustFormat(format, ...arguments_) {
  let index = 0;
  const result = format.replace(/\{\{|\}\}|\{\}/gu, (token) => token === "{}" ? arguments_[index++] : token[0]);
  assert.equal(index, arguments_.length, "Rspack runtime format arity differs");
  return result;
}

function bootstrapHeader(main) {
  const header = (start) => literal(main, new RegExp(`r#"(${start}[^#]+)"#`, "gu"));
  const jsString = (expression) => JSON.parse(literal(main, expression));
  return [
    rustFormat(header("// The module cache"), moduleCache),
    rustFormat(header("// The require function"), requireId),
    rustFormat(header("// Check if module is in cache"), moduleCache),
    rustFormat(header("return cachedModule\\.exports;"), moduleCache),
    jsString(/sources\.push\(("exports: \{\}")\.into\(\)\);/gu),
    jsString(/sources\.push\(("\}\);\\n\/\/ Execute the module function")\.into\(\)\);/gu),
    rustFormat(jsString(/("\{\}\[moduleId\]\(module, module\.exports, \{\}\);\\n"),/gu), moduleTable, requireId),
    jsString(/sources\.push\(("\/\/ Return the exports of the module\\nreturn module\.exports;")\.into\(\)\);/gu),
    "\n}\n",
  ].join("\n") + "\n";
}

export function loadGeneratorSources(directory) {
  const pins = { ...bootstrapPins, ...Object.fromEntries(attribution.rspack.templates.map(({ file, sha256 }) => [file, sha256])) };
  const source = {};
  for (const [file, expected] of Object.entries(pins)) {
    const bytes = readFileSync(join(directory, file));
    assert.equal(hash(bytes), expected, `Unrecognized Rspack source: ${file}`);
    source[file] = bytes.toString("utf8");
  }
  return {
    bootstrap: bootstrapHeader(source["main.rs"]),
    helpers: Object.fromEntries(attribution.rspack.templates.map(({ file }) =>
      ["webpack/runtime/" + file.slice(0, -4), renderRuntimeTemplate(source[file])])),
    sourcePins: pins,
  };
}

function scopedIife(expression) {
  assert.ok(expression?.type === "CallExpression" && !expression.optional && expression.arguments.length === 0
    && expression.callee.type === "ArrowFunctionExpression" && expression.callee.params.length === 0
    && !expression.callee.async && expression.callee.body.type === "BlockStatement", "Expected a plain Rspack IIFE");
  return expression.callee.body;
}

export function emissionScaffold(text, tree, generator, runtimeSources) {
  assert.equal(tree.body.length, 1, "Unexpected code outside the main Rspack IIFE");
  const body = scopedIife(tree.body[0].expression).body;
  const helperNames = Object.keys(generator.helpers);
  assert.equal(body.length, 6 + helperNames.length, "Unexpected top-level Rspack emission");
  const declaration = body[0].declarations;
  const table = declaration?.[0]?.init;
  assert.ok(declaration?.length === 1 && declaration[0].id.name === moduleTable
    && table?.type === "ObjectExpression", "Expected the factory table in the Rspack IIFE");
  const entry = scopedIife(body.at(-2).expression);
  const directive = entry.body[0];
  assert.equal(directive?.directive, "use strict", "Unexpected entry prologue");
  assert.deepEqual([...runtimeSources.keys()].sort(), helperNames.toSorted(), "Unexpected runtime helper source set");
  const rows = [];
  let cursor = 0;
  function add(kind, end, expected) {
    assert.ok(end > cursor && end <= text.length, `Invalid bounds: ${kind}`);
    const content = text.slice(cursor, end);
    if (expected !== undefined) assert.equal(content, expected, `Unexpected bytes: ${kind}`);
    rows.push({ kind, start: cursor, end, bytes: Buffer.byteLength(content), sha256: hash(content) });
    cursor = end;
  }
  function exact(kind, expected) {
    add(kind, cursor + expected.length, expected);
  }

  exact("outer-iife-and-factory-open", `(() => {\nvar ${moduleTable} = ({`);
  assert.equal(cursor, table.start + 1);
  add("factory-table-payload", table.end - 1);
  exact("factory-close-and-bootstrap", "});\n" + generator.bootstrap);
  for (const name of helperNames) {
    const content = generator.helpers[name];
    assert.equal(content, runtimeSources.get(name), `Runtime source differs from rendered upstream template: ${name}`);
    exact(name, `// ${name}\n(() => {\n${content}\n})();\n`);
  }
  const startup = `var ${exportId} = {};\n// This entry needs to be wrapped in an IIFE because it needs to be in strict mode.\n(() => {\n"use strict";\n`;
  exact("entry-iife-open", startup);
  assert.equal(cursor, directive.end + 1);
  add("entry-payload", entry.end - 2);
  const footer = `\n})();\n\nmodule.exports = ${exportId};\n})()\n;`;
  add("entry-iife-close-and-commonjs-export", text.length, footer);

  const scaffoldBytes = rows.filter(({ kind }) => !kind.endsWith("-payload")).reduce((bytes, row) => bytes + row.bytes, 0);
  return { coordinateUnit: "UTF-16 code units, half-open", scaffoldBytes, rows };
}
