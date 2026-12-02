import { readFile } from "node:fs/promises";
import { parseConsultantXml, xmlUtf8 } from "@lapllace/contracts-api/consultant-xml";

const file = process.argv[2];
if (!file || process.argv.length !== 3) {
  console.error("Usage: node scripts/verify-consultant-xml.mjs <file.xml>");
  process.exitCode = 2;
} else {
  try {
    const parsed = await parseConsultantXml(xmlUtf8(await readFile(file)));
    console.log(JSON.stringify({
      kind: parsed.kind,
      schemaVersion: parsed.payload.schemaVersion,
      ...(parsed.kind === "record" && { recordId: parsed.payload.recordId, revision: parsed.payload.revision }),
      fileSha256: parsed.fileSha256,
      semanticSha256: parsed.semanticSha256 ?? null,
      digest: parsed.semanticSha256 ? "verified" : "not-declared",
      origin: "unauthenticated",
    }, null, 2));
  } catch (error) {
    console.error("Rejected:", error.code ?? error.name);
    process.exitCode = 1;
  }
}
