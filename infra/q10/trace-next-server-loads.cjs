/* eslint-disable @typescript-eslint/no-require-imports -- Node --require preloads this CommonJS module before the standalone starts. */
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { registerHooks } = require("node:module");
const { dirname, isAbsolute, relative, resolve, sep } = require("node:path");
const { fileURLToPath } = require("node:url");
/* eslint-enable @typescript-eslint/no-require-imports */

const root = resolve(dirname(process.argv[1]), "../..");
const bundleDir = resolve(root, "node_modules/next/dist/compiled/next-server");
const seen = new Set();

// Preload only when launching the extracted apps/web/server.js entry point.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const result = nextResolve(specifier, context);
    if (!result.url.startsWith("file:")) return result;
    const path = fileURLToPath(result.url);
    if (dirname(path) !== bundleDir || !path.endsWith(".runtime.prod.js") || seen.has(path)) return result;

    seen.add(path);
    const parent = context.parentURL?.startsWith("file:")
      ? relative(root, fileURLToPath(context.parentURL)).split(sep).join("/")
      : null;
    console.log(JSON.stringify({
      event: "next-server-resolution",
      bundle: relative(bundleDir, path),
      sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
      parent: parent && !parent.startsWith("../") && !isAbsolute(parent) ? parent : null,
      experimentalReact: Boolean(process.env.__NEXT_EXPERIMENTAL_REACT),
      turbopack: Boolean(process.env.TURBOPACK),
    }));
    return result;
  },
});
