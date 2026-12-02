import { expect, test } from "@playwright/test";

const HASH_A = `0x${"1a".repeat(32)}`;
const HASH_B = `0x${"2b".repeat(32)}`;
const HASH_C = `0x${"3c".repeat(32)}`;
const ADDR_1 = `0x${"11".repeat(20)}`;
const ADDR_2 = `0x${"22".repeat(20)}`;


test.describe("LapLlace v2 · Cursores em todas as abas, Inspetor, Liquidação Visual e Policy Inteligente", () => {
  test("montagem de Transferir interrompe ao interagir e respeita reduced motion", async ({
    page,
    context,
  }) => {
    const apiCalls: string[] = [];
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      apiCalls.push(`${route.request().method()} ${path}`);
      if (path === "/api/offers") {
        await route.fulfill({ status: 401, json: { code: "NOT_AUTHORIZED" } });
        return;
      }
      if (path === "/api/reserve-pilot") {
        await route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" } });
        return;
      }
      await route.abort();
    });

    await page.goto("/?view=transfer");
    // Navegação possui ícones em todas as seções
    for (const sec of ["home", "transfer", "market", "activity", "policies", "reserve", "economics", "evidence"]) {
      await expect(page.locator(`[data-nav-section="${sec}"] svg`)).toHaveCount(1);
    }

    // Replay voluntário em Transferir + interrupção imediata ao interagir com controle real
    await page.getByTestId("replay-workspace-assembly-btn").click();
    await expect(page.getByTestId("assembly-skip")).toBeVisible();
    await expect(page.getByTestId("rule-verdict")).toHaveAttribute("data-build-layer", "frame");
    await expect(page.getByTestId("lifecycle-stepper")).toHaveAttribute("data-build-layer", "frame");
    await page.getByTestId("asset-USDf").click();
    await expect(page.getByTestId("assembly-skip")).toHaveCount(0);
    await expect(page.locator("[data-swarm-hide]")).toHaveCount(0);
    await expect(page.locator("[data-swarm-building]")).toHaveCount(0);
    await expect(page.getByTestId("asset-USDf")).toHaveAttribute("aria-pressed", "true");

    // Atividade não monta cursores construtores
    await page.getByRole("button", { name: "Atividade" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Atividade.");
    await expect(page.locator("canvas[data-assembly-section]")).toHaveCount(0);
    await expect(page.getByTestId("replay-workspace-assembly-btn")).toHaveCount(0);

    // Revisitar Transferir não dispara nova montagem automática (once per session)
    await page.getByRole("button", { name: "Transferir", exact: true }).click();
    await page.waitForTimeout(160);
    await expect(page.getByTestId("assembly-skip")).toHaveCount(0);

    // Inspetor de fluxo em Transferir
    await page.getByTestId("preflight-submit-btn").click();
    await page.getByTestId("open-inspector-btn").click();
    const inspector = page.getByTestId("execution-inspector-drawer");
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText("Avaliação das quatro regras");
    await inspector.getByTestId("close-inspector-btn").click();
    await expect(inspector).toHaveCount(0);

    // Mercado exibe SettlementVisualizer histórico da Sepolia sem cursores construtores
    await page.getByRole("button", { name: "Mercado", exact: true }).click();
    await expect(page.locator("canvas[data-assembly-section]")).toHaveCount(0);
    await expect(page.getByTestId("settlement-visualizer")).toBeVisible();
    await expect(page.getByTestId("settlement-atomic-legs")).toContainText("30,00 EURf");
    await expect(page.getByTestId("settlement-atomic-legs")).toContainText("31,6932 USDf");
    await expect(page.getByTestId("settlement-atomic-legs")).toContainText("0,6468 USDf");

    expect(await context.cookies()).toHaveLength(0);

    // Economia e demais abas sem cursores construtores
    await page.getByRole("button", { name: "Economia", exact: true }).click();
    await expect(page.locator("canvas[data-assembly-section]")).toHaveCount(0);
    await expect(page.getByTestId("economics-synthesis")).toContainText("Comprador economiza");

    // Reduced motion em Transferir: nunca entra em estado assembling
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "Transferir", exact: true }).click();
    await page.getByTestId("replay-workspace-assembly-btn").click();
    await expect(page.getByTestId("assembly-skip")).toHaveCount(0);
  });

  test("Policy Studio modo Inteligente consome POST /api/policy-intent com revisão humana, edição stale e erros", async ({
    page,
  }) => {
    let phase: "ok" | "429-busy" | "503" = "ok";

    await page.route("**/api/policy-intent", async (route) => {
      const headers = route.request().headers();
      expect(headers["authorization"]).toBeUndefined();
      expect(headers["x-lapllace-intent"]).toBe("policy-advisory");
      const body = route.request().postDataJSON() as {
        action: string;
        candidateConfig?: { eur: { capBps: string } };
      };

      if (phase === "429-busy") {
        await route.fulfill({
          status: 429,
          json: { code: "NOT_AUTHORIZED", message: "Já há uma análise em andamento.", details: { reason: "ADVISORY_BUSY" } },
        });
        return;
      }
      if (phase === "503") {
        await route.fulfill({
          status: 503,
          json: { code: "SNAPSHOT_UNAVAILABLE", message: "Policy Studio desabilitado." },
        });
        return;
      }

      const reference = {
        origin: "eth_call",
        chainId: "31337",
        snapshot: { blockNumber: "148", blockHash: HASH_A, blockTimestamp: "1796016000", manifestHash: HASH_B },
        policyRef: { configHash: HASH_C, activationEpoch: "1" },
      };

      if (body.action === "analyze") {
        await route.fulfill({
          json: {
            schemaVersion: "1",
            reference,
            intent: {
              version: "1",
              analysisId: "22222222-2222-4222-8222-222222222222",
              revision: 0,
              baseline: { formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "604800" }, usd: { capBps: "2500", lockDurationSeconds: "604800" }, pairsMask: "1632" },
              humanReviewRequired: true,
              stage: "analysis",
              generation: { status: "needs_review", provenance: { provider: "azure-openai-policy-draft", requested_model: "luna-deployment", returned_model: "gpt-6-luna", source_mode: "live" } },
              assessment: { status: "assessed", route: "no_flag", provenance: { provider: "azure-microsoft-decision", requested_model: "Decision-1.1", returned_model: null, source_mode: "live" } },
              candidate: {
                config: { formatVersion: "1", eur: { capBps: "1000", lockDurationSeconds: "604800" }, usd: { capBps: "2500", lockDurationSeconds: "604800" }, pairsMask: "1632" },
                source: "suggested",
                fingerprint: "fp-10",
                diff: [{ field: "eur.capBps", before: "2500", after: "1000" }],
                directions: [],
              },
              alerts: [],
            },
          },
        });
        return;
      }

      if (body.action === "review") {
        await route.fulfill({
          json: {
            schemaVersion: "1",
            reference,
            intent: {
              version: "1",
              analysisId: "22222222-2222-4222-8222-222222222222",
              revision: 1,
              baseline: { formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "604800" }, usd: { capBps: "2500", lockDurationSeconds: "604800" }, pairsMask: "1632" },
              humanReviewRequired: true,
              stage: "reviewed",
              generation: { status: "needs_review", provenance: { provider: "azure-openai-policy-draft", requested_model: "gpt-6-luna", returned_model: null, source_mode: "live" } },
              assessment: { status: "assessed", route: "no_flag", provenance: { provider: "azure-microsoft-decision", requested_model: "Decision-1.1", returned_model: null, source_mode: "live" } },
              candidate: {
                config: body.candidateConfig,
                source: "manual",
                fingerprint: "fp-edited",
                diff: [],
                directions: [],
              },
              alerts: [{ code: "ASSESSMENT_NOT_FOR_EDIT" }],
            },
          },
        });
        return;
      }

      if (body.action === "compare") {
        await route.fulfill({
          json: {
            ...reference,
            schemaVersion: "1",
            candidateHash: HASH_A,
            humanReviewRequired: true,
            cases: [
              {
                offerId: "2",
                proposalId: "2",
                steps: [{ asset: 0, from: ADDR_1, to: ADDR_2, amountAtoms: "30000000" }],
                active: {
                  material: { allowed: true, code: null, failedStep: null, availableAtoms: "40000000", requiredAtoms: "30000000", failureMask: "0", primaryFailure: 0, availableAt: "0", maxIncomingAtoms: "40000000" },
                  administrative: { code: null, requiresReconsent: false },
                },
                candidate: {
                  material: { allowed: false, code: "TRANSFER_RESTRICTED", failedStep: 0, availableAtoms: "10000000", requiredAtoms: "30000000", failureMask: "64", primaryFailure: 6, availableAt: "0", maxIncomingAtoms: "10000000" },
                  administrative: { code: "POLICY_CHANGED", requiresReconsent: true },
                },
                materialChanged: true,
              },
            ],
            affectedOfferIds: ["2"],
            reconsentOfferIds: ["2"],
          },
        });
        return;
      }

      await route.fulfill({
        json: {
          schemaVersion: "1",
          studies: [
            {
              reference,
              intent: {
                version: "1",
                analysisId: "22222222-2222-4222-8222-222222222222",
                revision: 1,
                baseline: { formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "604800" }, usd: { capBps: "2500", lockDurationSeconds: "604800" }, pairsMask: "1632" },
                humanReviewRequired: true,
                stage: "reviewed",
                candidate: null,
                alerts: [],
              },
            },
          ],
        },
      });
    });

    await page.goto("/?view=policies");
    await page.getByTestId("policy-mode-intelligent").click();
    await expect(page.getByTestId("policy-intelligent-panel")).toBeVisible();

    await expect(page.getByTestId("policy-intent-token")).toHaveCount(0);
    await page.getByTestId("policy-intent-example-0").click();
    await page.getByTestId("policy-intent-analyze-btn").click();
    await page.getByTestId("policy-intent-study-meta").locator("summary").click();
    await expect(page.getByTestId("policy-intent-study-meta")).toContainText("gpt-6-luna");
    await expect(page.getByTestId("policy-intent-study-meta")).toContainText("Decision-1.1");

    await page.getByTestId("policy-review-expand").click();
    await page.getByTestId("policy-eur-cap-slider").fill("12");
    await expect(page.getByTestId("policy-intent-stale-warning")).toBeVisible();
    await expect(page.getByTestId("policy-intent-compare-btn")).toHaveCount(0);

    // Revisão humana explícita libera comparação
    await page.getByTestId("policy-intent-review-btn").click();
    await expect(page.getByTestId("policy-intent-stale-warning")).toHaveCount(0);
    await expect(page.getByTestId("policy-intent-compare-btn")).toBeEnabled();

    await page.getByTestId("policy-intent-compare-btn").click();
    await expect(page.getByTestId("policy-affected-count")).toHaveText("1");

    await page.getByTestId("policy-intent-history-btn").click();
    const historyList = page.getByTestId("policy-intent-history-list");
    await expect(historyList).toBeVisible();

    // 429 e 503 mostram feedback claro mantendo modo Manual operável
    phase = "429-busy";
    await page.getByRole("button", { name: "Analisar outra mudança" }).click();
    await page.getByTestId("policy-intent-analyze-btn").click();
    await expect(page.getByTestId("policy-intent-error")).toContainText("análise em andamento");

    phase = "503";
    await page.getByTestId("policy-intent-analyze-btn").click();
    await expect(page.getByTestId("policy-intent-error")).toContainText("desabilitado");
    await page.getByTestId("policy-mode-manual").click();
    await expect(page.getByTestId("policy-run-impact-btn")).toBeEnabled();
  });

  test("preserva identidade do destinatário em 320px e zero overflow em 320px, 390px, 1440px e 1680px", async ({
    page,
  }) => {
    await page.goto("/?view=transfer");
    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
      { width: 1680, height: 960 },
    ]) {
      await page.setViewportSize(vp);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(metrics.scrollWidth, `viewport ${vp.width}`).toBeLessThanOrEqual(metrics.innerWidth);
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.getByTestId("recipient-detail")).toContainText("Bruno");
    await expect(page.getByTestId("recipient-detail")).toContainText("G-02");
  });
});

