import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const standalone = process.env.LAPLACE_BUILD_STANDALONE === "1";
const config: NextConfig = {
  transpilePackages: ["@lapllace/contracts-api"],
  images: { unoptimized: true },
  ...(standalone && {
    output: "standalone",
    outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  }),
};

export default config;
