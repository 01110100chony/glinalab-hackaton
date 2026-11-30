import { runCli, runLinks } from "./g1-register-groups.mjs";

if (import.meta.main) await runCli(runLinks, /^1[2-9]$/, "12..19");
