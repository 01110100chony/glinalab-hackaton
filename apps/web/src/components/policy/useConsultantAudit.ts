"use client";

import { useEffect, useRef, useState } from "react";
import { sealConsultantRecord } from "@lapllace/contracts-api/consultant-xml";
import type { AuditLink, SealedRecord } from "@lapllace/contracts-api/consultant-record";
import { version } from "../../../package.json";
import type { AuditEvent } from "./consultantAudit";

const storageKey = "lapllace-consultant-audit-v1";
const limit = 32;
const retention = 24 * 60 * 60_000;

async function readStored() {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(saved)) return [];
    const verified = await Promise.all((saved.slice(0, limit) as SealedRecord[]).map(async (record) => {
      try {
        if (Date.now() - Date.parse(record.payload.timestampUtc) >= retention) return null;
        const verified = await sealConsultantRecord(record.payload);
        return verified.digest === record.digest ? verified : null;
      } catch { return null; }
    }));
    return verified.filter((item) => item !== null);
  } catch { return []; }
}

export function useConsultantAudit() {
  const [records, setRecords] = useState<SealedRecord[]>([]);
  const [auditFailed, setAuditFailed] = useState(false);
  const archive = useRef<SealedRecord[] | null>(null);
  const opening = useRef<Promise<SealedRecord[]> | null>(null);

  useEffect(() => {
    opening.current ??= readStored();
    void opening.current.then((saved) => {
      if (archive.current === null) {
        archive.current = saved;
        setRecords(saved);
      }
    });
  }, []);

  async function record(snapshot: AuditEvent | Promise<AuditEvent>) {
    try {
      opening.current ??= readStored();
      const persisted = await opening.current;
      const event = await snapshot;
      const previous = (archive.current ?? persisted).find(({ payload }) =>
        event.analysisId && payload.analysisId === event.analysisId && Number(payload.revision) <= Number(event.revision));
      const parent: AuditLink | undefined = previous ? { recordId: previous.payload.recordId, digest: previous.digest } :
        event.import?.recordId && event.import.semanticSha256
          ? { recordId: event.import.recordId, digest: event.import.semanticSha256 } : undefined;
      const next = await sealConsultantRecord({
        ...event, schemaVersion: "1", recordId: crypto.randomUUID(),
        timestampUtc: new Date().toISOString(),
        app: { version, sha: process.env.NEXT_PUBLIC_LAPLACE_BUILD_SHA ?? "unknown" },
        ...(parent && { parent }), execution: { state: "not-executed" },
      });
      const records = [next, ...(archive.current ?? persisted).filter(({ payload }) =>
        Date.now() - Date.parse(payload.timestampUtc) < retention)].slice(0, limit);
      archive.current = records;
      setRecords(records);
      try { sessionStorage.setItem(storageKey, JSON.stringify(records)); } catch { /* Current tab still has its in-memory records. */ }
      return next;
    } catch {
      setAuditFailed(true);
      return null;
    }
  }
  return { records, record, auditFailed };
}
