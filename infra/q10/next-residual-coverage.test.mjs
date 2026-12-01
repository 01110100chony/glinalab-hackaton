import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { emittedFragments, partitionResiduals } from "./next-residual-coverage.mjs";
import { hash } from "./next-server-preminify.mjs";

const { parse } = createRequire(import.meta.url)("acorn");
const ast = (text) => parse(text, { ecmaVersion: "latest", locations: true });
const before = `var __webpack_modules__={"./dist/a.js"(m,e,__webpack_require__){"use strict"; __webpack_require__.d(e,{hello:()=>hello});}};
var __webpack_module_cache__={};
function __webpack_require__(moduleId){
var cachedModule=__webpack_module_cache__[moduleId];
if(cachedModule!==undefined){return cachedModule.exports;}
var module=(__webpack_module_cache__[moduleId]={exports:{}});
__webpack_modules__[moduleId](module,module.exports,__webpack_require__);
return module.exports;
}`;
const final = 'var r={"./dist/a.js"(m,e,s){"use strict";s.d(e,{hello:()=>h})}},n={};function s(e){var t=n[e];if(void 0!==t)return t.exports;var i=n[e]={exports:{}};return r[e](i,i.exports,s),i.exports}';

test("partitions residuals by their verified fragments without claiming neighboring content", () => {
  const observe = (input) => partitionResiduals(final, [[1, 0, final.length, hash(final)]], [], emittedFragments(ast(final), final),
    input, emittedFragments(ast(input), input, true), () => true);
  const result = observe(before);
  const categories = new Set(result.map(({ category }) => category));
  assert.deepEqual(categories, new Set(["nearMappedSource", "factory", "exportKey", "runtimeWrapper"]));
  for (let i = 1; i < result.length; i++) assert.equal(result[i - 1].span[2], result[i].span[1]);
  const wrapper = result.find(({ category }) => category === "runtimeWrapper");
  assert.equal(wrapper.before.at(-1), hash(before.slice(before.indexOf("function"))));
  const changedExport = observe(before.replace("hello:", "other:"));
  assert.ok(!changedExport.some(({ category }) => category === "exportKey"));
  const changedWrapper = observe(before.replace("module.exports,__webpack_require__", "module.exports,external"));
  assert.ok(!changedWrapper.some(({ category }) => category === "runtimeWrapper"));
});

test("rejects overlapping or changed interval evidence", () => {
  const text = "abcdefgh";
  const span = (from, to) => [1, from, to, hash(text.slice(from, to))];
  const observe = (intervals, calls = []) => partitionResiduals(text, intervals, calls, [], "", [], () => false);
  assert.throws(() => observe([span(0, 4), span(3, 6)]), /overlap/);
  assert.throws(() => observe([[1, 0, 2, hash("other")]]), /Residual digest/);
  assert.throws(() => observe([span(0, 8)], [{ final: span(0, 4) }, { final: span(3, 6) }]), /Proven fragments overlap/);
  assert.throws(() => observe([span(0, 8)], [{ final: [1, 0, 4, hash("other")] }]), /Factory call digest/);
});

test("recognizes emitted imports and immediate default-export compatibility once per binding", () => {
  const insert = (text, next) => text.replace("{\"use strict\";", "{\"use strict\";" + next);
  const captured = insert(before, '/* import */ var dep = __webpack_require__("./dist/dep.js"); /* import */ var shim = __webpack_require__.n(dep);');
  const output = insert(final, 'var d=s("./dist/dep.js"),c=s.n(d);');
  const find = (text, pre) => emittedFragments(ast(text), text, pre, true).filter(({ request }) => request);
  assert.deepEqual(find(output, false).map(({ key }) => key), find(captured, true).map(({ key }) => key));
  assert.deepEqual(find(output.replace("c=s.n(d)", "c=s.n(e)"), false).map(({ kind }) => kind), ["concatenatedImport"]);
  assert.deepEqual(find(output.replace(",c=s.n(d);", ";d=foreign;var c=s.n(d);"), false).map(({ kind }) => kind), ["concatenatedImport"]);
  assert.equal(find(captured.replaceAll("/* import */", ""), true).length, 0);
});
