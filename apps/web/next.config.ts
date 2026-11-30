import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@lapllace/contracts-api"],
  images: { unoptimized: true },
};

export default config;
