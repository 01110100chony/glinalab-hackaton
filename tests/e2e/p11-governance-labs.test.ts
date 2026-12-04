import { expect, test } from "@playwright/test";

const HASH_A = `0x${"1a".repeat(32)}`;
const HASH_B = `0x${"2b".repeat(32)}`;
const HASH_C = `0x${"3c".repeat(32)}`;
const ADDR_1 = `0x${"11".repeat(20)}`;
const ADDR_2 = `0x${"22".repeat(20)}`;
const ADDR_3 = `0x${"33".repeat(20)}`;

test.describe("LapLlace · Policy Studio, Reserve Monitor, Economics Lab e Evidence Center", () => {
  test("Policy Studio não dispara API ao mover controles e distingue bloqueio de reconsentimento", async ({
    page,
  }) => {
    let policyCalls = 0;

    await page.route("**/api/policy-impact", async (route) => {
      policyCalls += 1;
      const body = route.request().postDataJSON() as {
        candidateConfig: { eur: { capBps: string } };
        cases: Array<{ offerId: string; proposalId: string }>;
      };
      expect(body.candidateConfig.eur.capBps).toBe("1000");
      expect(body.cases.length).toBeGreaterThanOrEqual(2);

      await route.fulfill({
        json: {
          schemaVersion: "1",
          requestId: "p11-test-1",
          origin: "eth_call",
          chainId: "31337",
          snapshot: {
            blockNumber: "148",
            blockHash: HASH_A,
            blockTimestamp: "1796016000",
            manifestHash: HASH_B,
          },
          policyRef: { configHash: HASH_C, activationEpoch: "1" },
          candidateHash: HASH_B,
          cases: [
            {
              offerId: "1",
              proposalId: "1",
              steps: [{ asset: 0, from: ADDR_1, to: ADDR_2, amountAtoms: "5000000" }],
              active: {
                material: {
                  allowed: true,
                  code: null,
                  failedStep: null,
                  availableAtoms: "40000000",
                  requiredAtoms: "5000000",
                  failureMask: "0",
                  primaryFailure: 0,
                  availableAt: "0",
                  maxIncomingAtoms: "40000000",
                },
                administrative: { code: null, requiresReconsent: false },
              },
              candidate: {
                material: {
                  allowed: true,
                  code: null,
                  failedStep: null,
                  availableAtoms: "10000000",
                  requiredAtoms: "5000000",
                  failureMask: "0",
                  primaryFailure: 0,
                  availableAt: "0",
                  maxIncomingAtoms: "10000000",
                },
                administrative: { code: "POLICY_CHANGED", requiresReconsent: true },
              },
              materialChanged: false,
            },
            {
              offerId: "2",
              proposalId: "2",
              steps: [{ asset: 0, from: ADDR_1, to: ADDR_2, amountAtoms: "30000000" }],
              active: {
                material: {
                  allowed: true,
                  code: null,
                  failedStep: null,
                  availableAtoms: "40000000",
                  requiredAtoms: "30000000",
                  failureMask: "0",
                  primaryFailure: 0,
                  availableAt: "0",
                  maxIncomingAtoms: "40000000",
                },
                administrative: { code: null, requiresReconsent: false },
              },
              candidate: {
                material: {
                  allowed: false,
                  code: "TRANSFER_RESTRICTED",
                  failedStep: 0,
                  availableAtoms: "10000000",
                  requiredAtoms: "30000000",
                  failureMask: "64",
                  primaryFailure: 7,
                  availableAt: "0",
                  maxIncomingAtoms: "10000000",
                },
                administrative: { code: "POLICY_CHANGED", requiresReconsent: true },
              },
              materialChanged: true,
            },
          ],
          affectedOfferIds: ["2"],
          reconsentOfferIds: ["1", "2"],
          humanReviewRequired: true,
        },
      });
    });

    await page.goto("/?view=policies");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Políticas");
    await page.getByTestId("policy-mode-manual").click();

    await page.getByTestId("policy-preset-mixed").click();
    expect(policyCalls).toBe(0);

    await page.getByTestId("policy-run-impact-btn").click();
    expect(policyCalls).toBe(1);

    await expect(page.getByTestId("policy-affected-count")).toHaveText("1");
    await expect(page.getByTestId("policy-reconsent-count")).toHaveText("2");
    const smallProposal = page.getByTestId("policy-case-1");
    await expect(smallProposal).toContainText("O consentimento anterior perderia a validade.");
    await expect(smallProposal).not.toContainText("Margem do grupo destinatário");
    const largerProposal = page.getByTestId("policy-case-2");
    await expect(largerProposal).toContainText("Bloqueada");
    await expect(largerProposal).toContainText("Limite de concentração do grupo destinatário excedido");
    await expect(largerProposal.getByText("64", { exact: true })).toBeHidden();
    await largerProposal.locator("summary").click();
    await expect(largerProposal.getByText("64", { exact: true })).toBeVisible();
  });

  test("Reserve Monitor distingue recusa automática de pausa manual e cobre Economics Lab e Evidências", async ({
    page,
  }) => {
    await page.route("**/api/reserve-pilot", (route) =>
      route.fulfill({
        json: {
          origin: "eth_call",
          chainId: "31337",
          target: ADDR_1,
          snapshot: { blockNumber: "212", blockHash: HASH_A, blockTimestamp: "1796017200" },
          custodian: ADDR_2,
          minter: ADDR_3,
          attestation: {
            coverageAtoms: "100000000",
            observedAt: "1796015400",
            validUntil: "1796102400",
            nonce: "1",
          },
          totalSupplyAtoms: "60000000",
          coverageAtoms: "100000000",
          headroomAtoms: "40000000",
          mintCapacityAtoms: "0",
          manualPause: true,
          automaticGuard: "CLEAR",
        },
      }),
    );

    await page.goto("/?view=reserve");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lastro.");
    await expect(page.getByTestId("reserve-pilot-badge")).toContainText("PILOT");
    await expect(page.getByTestId("reserve-mint-capacity")).toContainText("0,00 PILOT");
    await expect(page.getByTestId("reserve-guard-banner")).toContainText("pausa administrativa");

    // Fallback rotulado quando leitor retorna 503
    await page.unroute("**/api/reserve-pilot");
    await page.route("**/api/reserve-pilot", (route) =>
      route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" } }),
    );
    await page.getByTestId("reserve-refresh-btn").click();
    await expect(page.getByTestId("reserve-unavailable")).toBeVisible();
    await page.getByTestId("reserve-preset-insufficient-denied").click();
    await expect(page.getByTestId("reserve-guard-banner")).toContainText("cobertura insuficiente");

    // Economics Lab com vetores E10 exatos
    await page.getByRole("button", { name: "Economia", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Economia.");
    await expect(page.getByTestId("economics-buyer-total")).toContainText("32,3400 USDf");
    await expect(page.getByTestId("economics-seller-net")).toContainText("31,6932 USDf");
    await expect(page.getByTestId("economics-treasury")).toContainText("0,6468 USDf");

    await page.getByTestId("economics-preset-unfavorable-6pct").click();
    await expect(page.getByTestId("economics-seller-net")).toContainText("30,3996 USDf");
    await expect(page.getByTestId("economics-results")).toContainText("0,2904 USDf");

    // Evidence Center e filtros por origem
    await page.getByRole("button", { name: "Evidências", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Evidências.");
    await page.getByTestId("evidence-filter-sepolia").click();
    await expect(page.getByTestId("evidence-card-sepolia-policy-deploy")).toBeVisible();
    await expect(page.getByTestId("evidence-card-anvil-market-settlement")).toHaveCount(0);
    const settlement = page.getByTestId("evidence-card-sepolia-i20-positive");
    await expect(settlement.locator("ol").getByRole("link")).toHaveCount(5);
    await expect(settlement.locator("ol").getByRole("link").last()).toHaveAttribute(
      "href",
      "https://sepolia.etherscan.io/tx/0x6cef8bb258b5bc2abc05a594e9da82634cade56a6378ba6737023b36d04112de",
    );
    await expect(settlement.locator("ul").getByRole("listitem")).toHaveCount(3);
  });
});
