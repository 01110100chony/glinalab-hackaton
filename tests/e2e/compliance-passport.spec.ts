import { expect, test, type Page } from "@playwright/test";
import {
  G1_PASSPORT_HASH, G2_PASSPORT_HASH, passportHref,
} from "../../apps/web/src/components/passport/passportLinks";
import snapshot from "../../apps/web/src/components/passport/passport-0712.snapshot.json" with { type: "json" };

const publicRpc = "https://ethereum-sepolia-rpc.publicnode.com/**";
const transactionExplorer = "https://sepolia.etherscan.io/tx/";
const rawG2 = snapshot.receipts.g2;
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const open = (page: Page, href: string) => page.goto(href, { waitUntil: "domcontentloaded" });

test("anonymous 1440px G2 inspects values, actual events and five receipts without action requests", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 810 });
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.method() + " " + request.url());
  });
  await open(page, "/?view=passport");
  const passport = page.getByTestId("compliance-passport");
  await expect(passport).toHaveAttribute("data-passport", "g2-0712");
  await expect(page.getByRole("heading", { name: "Compliance Passport" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Recibo confirmado", exact: true })).toHaveAttribute("href", transactionExplorer + G2_PASSPORT_HASH);
  const flow = page.getByRole("region", { name: "Mapa da liquidação" });
  await expect(flow.getByRole("button", { name: "Total da operação" })).toHaveAttribute("aria-pressed", "true");
  await expect(flow.getByText("31,6932 + 0,6468 USDf")).toBeVisible();
  await flow.getByRole("button", { name: "Pagamento ao vendedor" }).click();
  await expect(flow.getByRole("button", { name: "Pagamento ao vendedor" })).toHaveAttribute("aria-pressed", "true");
  await expect(flow.getByText("31,6932 USDf", { exact: true }).last()).toBeVisible();
  await expect(flow.locator("[data-flow='base'][data-lit='false']")).toHaveCount(1);
  await flow.getByRole("link", { name: "Transfer #13" }).click();
  await expect(page.locator("#passport-log-13")).toBeFocused();
  await expect(page.locator("#passport-log-13")).toContainText("31693200 atoms · USDf");
  await page.locator("#passport-log-13").getByText("Emissor, tópicos e dados").click();
  await expect(page.locator("#passport-log-13")).toContainText(rawG2.logs[1].topics[0]);
  await page.getByRole("tab", { name: "Execução" }).click();
  const receiptLinks = page.getByRole("tabpanel", { name: "Execução" }).getByRole("link");
  await expect(receiptLinks).toHaveCount(5);
  await expect(receiptLinks.last()).toHaveAttribute("href", transactionExplorer + G2_PASSPORT_HASH);
  await expect(receiptLinks.last()).toHaveAttribute("target", "_blank");
  expect(apiRequests).toEqual([]);
  expect(await page.context().cookies()).toEqual([]);
});

test("the market history links to batch 0712 alongside its separate I20 receipts", async ({ page }) => {
  await page.route("**/api/offers", (route) => route.fulfill({
    status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" },
  }));
  await open(page, "/mercado");
  await expect(page.getByTestId("settlement-visualizer").getByRole("link")).toHaveCount(5);
  await page.getByRole("link", { name: "Inspecionar a liquidação do lote 0712" }).click();
  await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g2-0712");
});

test("G1 opens from Evidence Center, retains the direct link, and shows the observed positions", async ({ page }) => {
  await open(page, "/?view=evidence");
  await page.getByRole("link", { name: "G1 · Comprovante de transferência" }).click();
  await expect(page).toHaveURL(/view=passport&operation=g1-0712/);
  await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g1-0712");
  await page.getByRole("tab", { name: "Liquidação" }).click();
  await expect(page.getByRole("row", { name: "Remetente 150 120" })).toBeVisible();
  await expect(page.getByRole("row", { name: "Destinatário 100 130" })).toBeVisible();
  await expect(page.getByRole("row", { name: "Oferta emitida 1.000 1.000" })).toBeVisible();
  const receipt = page.getByRole("link", { name: "Recibo confirmado", exact: true });
  await expect(receipt).toHaveAttribute("target", "_blank");
  await expect(receipt).toHaveAttribute("href", transactionExplorer + G1_PASSPORT_HASH);
  await page.getByRole("navigation", { name: "Selecionar operação histórica" }).getByRole("link", { name: "G2 · Liquidação" }).click();
  await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g2-0712");
  await page.goBack();
  await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g1-0712");
  await page.getByRole("navigation", { name: "Navegação principal do produto" }).getByRole("button", { name: "Evidências" }).click();
  await expect(page.getByTestId("evidence-center-section")).toBeVisible();
});

test("at 390px the dark Passport supports keyboard inspection and switches to English and Alabaster", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, passportHref("g1-0712"));
  const intent = page.getByRole("tab", { name: "Intenção" });
  await intent.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Política" })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Política" })).toContainText("Leitura histórica");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Prova" })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(intent).toBeFocused();
  await page.getByRole("button", { name: /Preferências de aparência/ }).click();
  await page.getByRole("button", { name: /Tema Alabaster/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "alabaster-mono");
  await page.getByRole("button", { name: /English/i }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Proof journey" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Transfer map" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Confirmed receipt", exact: true })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
});

test("at 320px reduced motion keeps the diagram, controls, full evidence, and keyboard access", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.context().addCookies([{ name: "lapllace-language", value: "en", url: baseURL }]);
  await open(page, passportHref());
  const flow = page.getByRole("region", { name: "Settlement map" });
  await expect(flow).toBeVisible();
  await expect(flow.locator("g[data-flow='base'] path").nth(1)).toHaveCSS("animation-name", "none");
  const fee = flow.getByRole("button", { name: "Treasury fees" });
  await fee.focus();
  await page.keyboard.press("Space");
  await expect(fee).toHaveAttribute("aria-pressed", "true");
  await flow.getByRole("link", { name: "Transfer #14" }).click();
  await expect(page.locator("#passport-log-14")).toBeFocused();
  await page.locator("#passport-log-14").getByText("Emitter, topics and data").click();
  await expect(page.locator("#passport-log-14")).toContainText(rawG2.logs[2].data);
  expect(await noOverflow(page)).toBe(true);
});

test("a public RPC failure leaves the historical amounts and receipt readable", async ({ page }) => {
  await page.route(publicRpc, async (route) => { await route.abort("failed"); });
  await open(page, passportHref());
  await page.getByText("Evidência técnica", { exact: true }).click();
  await page.getByRole("button", { name: "Revalidar recibo" }).click();
  await expect(page.locator("[data-rpc-state]")).toHaveAttribute("data-rpc-state", "unavailable");
  await expect(page.getByRole("link", { name: "Recibo confirmado", exact: true })).toHaveAttribute("href", transactionExplorer + G2_PASSPORT_HASH);
  await expect(page.getByText("31693200 atoms · USDf")).toBeVisible();
});

test("revalidation calls four enumerated read methods and surfaces disagreement", async ({ page }) => {
  let mismatch = false;
  const calls: string[] = [];
  await page.route(publicRpc, async (route) => {
    const { method, id, params } = route.request().postDataJSON() as { method: string; id: number; params: unknown[] };
    expect(route.request().method()).toBe("POST");
    calls.push(method);
    const receipt = {
      ...rawG2,
      status: mismatch ? "0x0" : "0x1",
      logs: rawG2.logs.map((log) => ({
        ...log, removed: false, blockHash: rawG2.blockHash, blockNumber: rawG2.blockNumber,
        transactionHash: rawG2.transactionHash, transactionIndex: rawG2.transactionIndex,
      })),
    };
    const transactions = Array<string>(Number(BigInt(rawG2.transactionIndex)) + 1).fill("0x");
    transactions[transactions.length - 1] = rawG2.transactionHash;
    const block = {
      hash: rawG2.blockHash, parentHash: rawG2.parentBlockHash, number: rawG2.blockNumber,
      timestamp: "0x" + (Date.parse(rawG2.minedAt) / 1000).toString(16), transactions,
    };
    const results: Record<string, { params: unknown[]; output: unknown }> = {
      eth_chainId: { params: [], output: "0xaa36a7" },
      eth_getTransactionReceipt: { params: [G2_PASSPORT_HASH], output: receipt },
      eth_getBlockByNumber: { params: [rawG2.blockNumber, false], output: block },
      eth_getTransactionByHash: { params: [G2_PASSPORT_HASH], output: { ...rawG2, hash: rawG2.transactionHash } },
    };
    expect(results[method]).toBeDefined();
    expect(params).toEqual(results[method].params);
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: {
      jsonrpc: "2.0", id, result: results[method].output,
    } });
  });

  await open(page, passportHref());
  expect(calls).toHaveLength(0);
  await page.getByText("Evidência técnica", { exact: true }).click();
  await page.getByRole("button", { name: "Revalidar recibo" }).click();
  await expect(page.locator("[data-rpc-state]")).toHaveAttribute("data-rpc-state", "matched");
  expect(calls.sort()).toEqual(["eth_chainId", "eth_getBlockByNumber", "eth_getTransactionByHash", "eth_getTransactionReceipt"]);
  mismatch = true;
  await page.getByRole("button", { name: "Revalidar recibo" }).click();
  await expect(page.locator("[data-rpc-state]")).toHaveAttribute("data-rpc-state", "mismatch");
});

test("the preventive case has simulated evidence and no receipt or revalidation action", async ({ page }) => {
  await open(page, passportHref("blocked-0712"));
  await expect(page.getByRole("heading", { name: "Bloqueio simulado" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Recibo confirmado", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Elegibilidade" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("carteira sem aprovação");
  await page.getByText("Evidência técnica", { exact: true }).click();
  await expect(page.locator("#passport-technical-data")).toContainText("Indisponível · simulação sem envio");
  await expect(page.getByRole("button", { name: "Revalidar recibo" })).toHaveCount(0);
});

test("the policy handoff retains the passport and uses the existing study without starting analysis", async ({ page }) => {
  const policyRequests: unknown[] = [];
  await page.route("**/api/policy-intent", async (route) => {
    policyRequests.push(route.request().postDataJSON());
    await route.fulfill({ status: 503, json: { ok: false } });
  });
  await open(page, passportHref());
  await page.getByRole("tab", { name: "Política" }).click();
  await page.getByRole("link", { name: "Explorar mudança de política" }).click();
  await expect(page).toHaveURL(/view=policies&fromPassport=g2-0712/);
  const context = page.getByTestId("passport-study-context");
  await expect(context).toContainText("A simulação é local e a operação histórica conserva sua política original.");
  await context.getByRole("button", { name: "Usar sugestão de teto de 10%" }).click();
  await expect(page.getByTestId("policy-intent-input")).toHaveValue(
    "Para EURf, proponha limitar a concentração total de cada grupo a 10%, sem modificar as demais regras.",
  );
  expect(policyRequests.length).toBeLessThanOrEqual(1);
  expect(policyRequests.every((value) => !JSON.stringify(value).includes("10%"))).toBe(true);
  await context.getByRole("link", { name: "Voltar ao passaporte" }).click();
  await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g2-0712");
});
