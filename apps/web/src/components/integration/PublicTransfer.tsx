"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import type { Asset, RecipientRole } from "@lapllace/contracts-api";
import styles from "./PublicTransfer.module.css";

const recipientLabels: Record<RecipientRole, string> = {
  approved: "Participante aprovado", "not-approved": "Participante sem aprovação",
  "blocked-jurisdiction": "Jurisdição bloqueada", "concentration-target": "Grupo próximo do limite",
};
const journalKey = "lapllace-i10-public-attempt-v1";
type Attempt = { id: string; txHash?: string };
const hashPattern = /^0x[\da-f]{64}$/i;

function journalSnapshot() {
  try { return sessionStorage.getItem(journalKey) ?? ""; }
  catch { return null; }
}
function subscribeJournal(notify: () => void) {
  window.addEventListener("lapllace-attempt", notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener("lapllace-attempt", notify);
    window.removeEventListener("storage", notify);
  };
}
function remember(value: Attempt | null) {
  if (value) sessionStorage.setItem(journalKey, JSON.stringify(value));
  else sessionStorage.removeItem(journalKey);
  window.dispatchEvent(new Event("lapllace-attempt"));
}
function savedHash(raw: string | null) {
  if (!raw) return null;
  try {
    const { txHash } = JSON.parse(raw);
    return typeof txHash === "string" && hashPattern.test(txHash) ? txHash : null;
  } catch { return null; }
}

export function PublicTransfer({ operational }: { operational: boolean }) {
  const [asset, setAsset] = useState<Asset>("EURf");
  const [role, setRole] = useState<RecipientRole>("approved");
  const [message, setMessage] = useState("");
  const [lease, setLease] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const attempt = useSyncExternalStore(subscribeJournal, journalSnapshot, () => null);
  const txHash = savedHash(attempt);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const action = { action: "TRANSFER", args: { asset, recipientRole: role, amountAtoms: "30000000" } };

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { await work(); }
    catch { setMessage("Não foi possível verificar a resposta. Consulte o estado antes de prosseguir."); }
    finally { lock.current = false; setBusy(false); }
  }

  function resetDecision() { setConfirmation(false); setMessage(""); }

  async function consult(ownLease: boolean) {
    setConfirmation(false);
    const response = ownLease ? await fetch("/api/preflight", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action),
    }) : await fetch("/api/public/transfer?" + new URLSearchParams({ asset, recipientRole: role }), { credentials: "omit" });
    if (!response.ok) {
      setMessage(ownLease ? "Consulta da sessão indisponível ou expirada." : "Consulta pública indisponível. Os recibos publicados continuam acessíveis.");
      return;
    }
    const result = await response.json();
    if (result.origin !== "eth_call" || result.chainId !== "11155111" || result.asset !== asset ||
      result.recipientRole !== role || result.amountAtoms !== action.args.amountAtoms ||
      !hashPattern.test(result.snapshot?.blockHash) || !hashPattern.test(result.snapshot?.manifestHash) ||
      !hashPattern.test(result.policyRef?.configHash) || typeof result.materialResult?.allowed !== "boolean" ||
      typeof result.administrativeResult?.allowed !== "boolean" ||
      (ownLease ? result.mode !== undefined || !result.requestId : result.mode !== "public-read")) throw new Error("Resposta inválida");
    const allowed = result.materialResult.allowed && result.administrativeResult.allowed;
    const reason = result.materialResult.primaryReason ?? result.administrativeResult.code;
    setMessage(`${ownLease ? "Sessão reservada" : "Consulta pública"} · Simulação de 30 ${asset} ${allowed ? "permitida" : "bloqueada (" + reason + ")"} no bloco ${result.snapshot.blockNumber}. Política na época ${result.policyRef.activationEpoch}.`);
    setConfirmation(ownLease && allowed);
  }

  async function acquire() {
    resetDecision();
    // The challenge does not allocate an instance. Acquisition is a separate, deliberate POST.
    const challenge = await fetch("/api/demo-sessions", { cache: "no-store" });
    if (!challenge.ok) { setMessage("Admissão de sessões indisponível."); return; }
    const response = await fetch("/api/demo-sessions", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Lapllace-Intent": "start-transaction" },
      body: JSON.stringify({ scenario: "transfer" }),
    });
    if (!response.ok) {
      setMessage(response.status === 429 ? "Limite de admissões atingido. Continue explorando em modo de leitura." :
        "Nenhuma sessão disponível. As consultas públicas continuam acessíveis.");
      return;
    }
    const session = await response.json();
    if (session.source !== "real" || session.scenario !== "transfer") { setMessage("Sessão real indisponível."); return; }
    setLease(true);
    await consult(true);
  }

  async function start() {
    // Serialize first-time challenges in two tabs of the same browser.
    if (navigator.locks) await navigator.locks.request("lapllace-g1-admission", acquire);
    else await acquire();
  }

  async function submit() {
    if (!lease || !confirmation || journalSnapshot() !== "") return;
    setConfirmation(false);
    const saved: Attempt = { id: crypto.randomUUID() };
    remember(saved);
    const response = await fetch("/api/demo-actions", {
      method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": saved.id }, body: JSON.stringify(action),
    });
    const data = await response.json();
    if (response.status === 422) {
      remember(null);
      setMessage("Operação negada na revalidação do envio. Consulte a sessão novamente.");
      return;
    }
    const hash = data.txHash ?? data.details?.txHash;
    if (typeof hash === "string" && hashPattern.test(hash)) {
      saved.txHash = hash;
      remember(saved);
      setMessage("Tentativa registrada. Consulte o recibo para verificar o resultado.");
    } else { setMessage("Tentativa sem hash confirmado. A reconciliação da sessão está pendente."); }
  }

  async function receipt() {
    if (!attempt) return;
    const { id } = JSON.parse(attempt) as Attempt;
    const response = txHash ? await fetch("/api/transactions/" + txHash, { cache: "no-store" }) :
      await fetch("/api/demo-actions", { cache: "no-store", headers: { "Idempotency-Key": id } });
    if (!response.ok) { setMessage("Recibo indisponível para esta sessão."); return; }
    const result = await response.json();
    const mined = result.receipt;
    if (!txHash && typeof result.txHash === "string" && hashPattern.test(result.txHash)) remember({ id, txHash: result.txHash });
    if (!hashPattern.test(result.txHash) || (txHash && result.txHash !== txHash) || !mined || mined.origin !== "receipt" || !hashPattern.test(mined.blockHash) ||
      !["success", "reverted"].includes(mined.status)) { setMessage("Aguardando recibo canônico."); return; }
    setMessage(`Recibo no bloco ${mined.blockNumber} · ${mined.status === "success" ? "transferência confirmada" : "transferência revertida"}.`);
  }

  function onQuery(event: FormEvent) { event.preventDefault(); void run(() => consult(lease)); }
  return <main className={styles.panel}>
    <h1>Transferências na Sepolia</h1>
    <section>
      <h2>Política e evidência pública</h2>
      <p>No bloco 12.242.515, a política inicial fixava o limite por grupo em 25% e a carência em sete dias para EURf e USDf.</p>
      <a href="https://sepolia.etherscan.io/tx/0xfe49e9407dd5304a0b7152658e125a1ce094a21c39488344fe96838742f73b96">Ver implantação da política</a>
      <a href="https://sepolia.etherscan.io/tx/0xbfa4b3c567c9677f25270402a8a080112e63e220df0bb737457b7751e233fe97">Ver implantação do registro de elegibilidade</a>
    </section>
    <section>
      <h2>{lease ? "Consultar minha sessão" : "Consultar a instância de referência"}</h2>
      <p>A simulação verifica uma transferência de 30 unidades. Você pode consultar sem consumir uma vaga.</p>
      <form action="/api/public/transfer" method="get" onSubmit={onQuery}>
        <label>Moeda <select name="asset" value={asset} disabled={busy} onChange={e => { setAsset(e.target.value as Asset); resetDecision(); }}>
          <option>EURf</option><option>USDf</option>
        </select></label>
        <label>Destinatário <select name="recipientRole" value={role} disabled={busy} onChange={e => { setRole(e.target.value as RecipientRole); resetDecision(); }}>
          {Object.entries(recipientLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button type="submit" disabled={busy}>Consultar regras</button>
      </form>
    </section>
    <section>
      <h2>Experiência transacional</h2>
      {!lease && !attempt && (operational ? <>
        <p>Ao iniciar, você ocupa uma instância exclusiva por cinco minutos. O envio exige uma confirmação separada.</p>
        <button type="button" disabled={busy || attempt === null} onClick={() => void run(start)}>Iniciar experiência transacional</button>
      </> : <p>Aguardando ativação das sessões na Sepolia.</p>)}
      {lease && !attempt && <p>Sessão reservada. Consulte a operação para confirmar o envio.</p>}
      {confirmation && !attempt && <button type="button" disabled={busy} onClick={() => void run(submit)}>Confirmar envio de 30 {asset}</button>}
      {attempt && <>{txHash ? <a href={"https://sepolia.etherscan.io/tx/" + txHash}>Ver tentativa na Sepolia</a> :
        <p>Tentativa pendente de reconciliação.</p>}
        <button type="button" disabled={busy} onClick={() => void run(receipt)}>Verificar recibo</button></>}
    </section>
    <p role="status">{busy ? "Consultando…" : message}</p>
  </main>;
}
