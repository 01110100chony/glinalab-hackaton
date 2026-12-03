import { expect, test } from "@playwright/test";

test("exploração e refresh não solicitam admissão; a instância reservada pode negar uma consulta pública permitida", async ({ page }) => {
  const seen: string[] = [];
  const hash = "0x" + "ab".repeat(32);
  const snapshot = { blockNumber: "42", blockHash: hash, manifestHash: hash };
  const decision = { origin: "eth_call", chainId: "11155111", asset: "EURf", recipientRole: "approved",
    amountAtoms: "30000000", snapshot, policyRef: { configHash: hash, activationEpoch: "1" },
    materialResult: { allowed: true }, administrativeResult: { allowed: true } };
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    seen.push(method + " " + path);
    if (path === "/api/public/transfer") {
      await route.fulfill({ json: { ...decision, mode: "public-read" } });
    } else if (path === "/api/demo-sessions" && method === "GET") {
      await route.fulfill({ status: 204 });
    } else if (path === "/api/demo-sessions" && method === "POST") {
      expect(route.request().headers()["x-lapllace-intent"]).toBe("start-transaction");
      await route.fulfill({ status: 201, json: { source: "real", scenario: "transfer", expiresAt: "9999999999" } });
    } else if (path === "/api/preflight") {
      await route.fulfill({ json: { ...decision, requestId: "lease-snapshot", materialResult: { allowed: false,
        primaryReason: "CONCENTRATION_LIMIT" }, administrativeResult: { allowed: false, code: "TRANSFER_RESTRICTED" } } });
    } else { await route.abort(); }
  });
  await page.goto("/?view=transfer");
  await page.reload();
  await expect(page.getByRole("link", { name: "Ver implantação da política" })).toBeVisible();
  expect(seen).toEqual([]);
  await page.getByRole("button", { name: "Consultar regras" }).click();
  await expect(page.getByRole("status").first()).toContainText("Consulta pública");
  expect(seen).toEqual(["GET /api/public/transfer"]);
  await expect(page.getByRole("button", { name: /Confirmar envio/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Iniciar experiência transacional" }).click();
  await expect(page.getByRole("status").first()).toContainText("CONCENTRATION_LIMIT");
  expect(seen.slice(1)).toEqual(["GET /api/demo-sessions", "POST /api/demo-sessions", "POST /api/preflight"]);
  await expect(page.getByRole("button", { name: /Confirmar envio/ })).toHaveCount(0);
});

test("API pública sem referência verificada mantém a evidência acessível e não cria cookies", async ({ page, context }) => {
  await page.goto("/?view=transfer");
  await page.getByRole("button", { name: "Consultar regras" }).click();
  await expect(page.getByRole("status").first()).toContainText("Consulta pública indisponível");
  await expect(page.getByRole("link", { name: /registro de elegibilidade/ })).toBeVisible();
  expect((await context.cookies()).filter(cookie => cookie.name.startsWith("lapllace"))).toEqual([]);
});

test("resposta de envio perdida permite consultar a mesma chave após refresh sem repetir o POST", async ({ page }) => {
  const hash = "0x" + "12".repeat(32);
  let sends = 0;
  let key: string | undefined;
  await page.route("**/api/demo-sessions", route => route.request().method() === "GET" ?
    route.fulfill({ status: 204 }) : route.fulfill({ status: 201, json: { source: "real", scenario: "transfer" } }));
  await page.route("**/api/preflight", route => route.fulfill({ json: {
    requestId: "lease-test", origin: "eth_call", chainId: "11155111", asset: "EURf", recipientRole: "approved",
    amountAtoms: "30000000", materialResult: { allowed: true }, administrativeResult: { allowed: true },
    snapshot: { manifestHash: hash, blockHash: hash, blockNumber: "42" }, policyRef: { configHash: hash, activationEpoch: "1" },
  } }));
  await page.route("**/api/demo-actions", async route => {
    const id = route.request().headers()["idempotency-key"];
    if (route.request().method() === "POST") {
      sends++;
      key = id;
      await route.abort("connectionreset");
    } else {
      expect(id).toBe(key);
      await route.fulfill({ json: { txHash: hash, status: "MINED_SUCCESS",
        receipt: { origin: "receipt", status: "success", blockNumber: "44", blockHash: hash } } });
    }
  });
  await page.goto("/?view=transfer");
  await page.getByRole("button", { name: "Iniciar experiência transacional" }).click();
  await page.getByRole("button", { name: "Confirmar envio de 30 EURf" }).click();
  await expect(page.getByRole("status").first()).toContainText("Não foi possível verificar");
  await page.reload();
  await expect(page.getByRole("button", { name: /Confirmar envio/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Verificar recibo" }).click();
  await expect(page.getByRole("status").first()).toContainText("transferência confirmada");
  expect(key).toBeTruthy();
  expect(sends).toBe(1);
});
