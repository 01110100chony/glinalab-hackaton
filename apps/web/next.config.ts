import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const standalone = process.env.LAPLACE_BUILD_STANDALONE === "1";
const candidate = process.env.LAPLACE_BUILD_SHA ?? process.env.GITHUB_SHA ?? "";
const config: NextConfig = {
  env: {
    NEXT_PUBLIC_LAPLACE_BUILD_SHA: /^[0-9a-f]{40}$/.test(candidate) ? candidate : "unknown",
  },
  transpilePackages: ["@lapllace/contracts-api"],
  images: { unoptimized: true },
  ...(standalone && {
    output: "standalone",
    outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  }),
};

export default config;
