import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, relative, sep } from "node:path";

// These are the physical component boundaries of the current pinned bundles.
// The output is evidence for review and does not participate in eligibility.
const components = {
  "next/dist/compiled/@opentelemetry/api": "LICENSE",
  "next/dist/compiled/fast-jwt": "LICENSE",
  "next": "license.md",
  "react": "LICENSE",
  "react-dom": "LICENSE",
  "styled-jsx": "license.md",
};
const componentPaths = Object.keys(components).map((key) => `node_modules/${key}`);

function observed(root, name) {
  const path = join(root, name);
  try {
    if (!lstatSync(path).isFile() || relative(root, realpathSync(path)).split(sep).join("/") !== name) return null;
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function externalNoticeEvidence(root, targets) {
  const owners = {};
  const files = {};
  for (const target of targets) {
    const prefix = componentPaths.find((key) => target.startsWith(`${key}/`));
    // A newly compiled Next component needs its own evidence boundary.
    if (!prefix || (prefix === "node_modules/next" && target.startsWith(`${prefix}/dist/compiled/`))) {
      owners[target] = null;
      continue;
    }
    owners[target] = prefix;
    if (!Object.hasOwn(files, prefix)) {
      const notice = `${prefix}/${components[prefix.slice("node_modules/".length)]}`;
      files[prefix] = { manifestSha256: observed(root, `${prefix}/package.json`), notice, noticeSha256: observed(root, notice) };
    }
  }
  return { owners, files };
}
