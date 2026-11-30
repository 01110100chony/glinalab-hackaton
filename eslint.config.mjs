import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default defineConfig([
  globalIgnores([".local/**", "**/.next/**", "**/next-env.d.ts", "**/out/**", "**/coverage/**", "**/test-results/**", "**/playwright-report/**"]),
  { settings: { next: { rootDir: "apps/web/" } } },
  ...nextVitals,
  ...nextTypeScript,
]);
