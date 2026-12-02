import { expect, test } from "@playwright/test";

function parseRgb(color: string): [number, number, number] {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(parseRgb(fg));
  const l2 = relativeLuminance(parseRgb(bg));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test.describe("LapLlace · Acessibilidade WCAG 2.2 AA", () => {
  test("mantém landmarks semânticos, hierarquia de headings e skip link funcional", async ({
    page,
  }) => {
    await page.goto("/?view=transfer");

    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Navegação principal do produto" })).toBeVisible();

    const h1 = page.getByRole("main").getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText("Transferir.");

    const headingLevels = await page
      .locator("main h1, main h2, main h3, main h4")
      .evaluateAll((els) => els.map((el) => Number(el.tagName.slice(1))));
    for (let i = 1; i < headingLevels.length; i += 1) {
      expect(headingLevels[i] - headingLevels[i - 1]).toBeLessThanOrEqual(1);
    }

    const skipLink = page.getByRole("link", { name: "Ir para o conteúdo principal" });
    await skipLink.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#conteudo-principal")).toBeFocused();
  });

  test("sincroniza aria-invalid e aria-describedby após entrada inválida no valor", async ({
    page,
  }) => {
    await page.goto("/?view=transfer");

    const amountInput = page.getByTestId("amount-input");
    await expect(amountInput).toHaveAttribute("aria-invalid", "false");
    await expect(amountInput).toHaveAttribute("aria-describedby", "transfer-amount-help");

    await amountInput.fill("0");
    await expect(amountInput).toHaveAttribute("aria-invalid", "true");
    await expect(amountInput).toHaveAttribute("aria-describedby", "transfer-amount-error");
    await expect(page.locator("#transfer-amount-error")).toContainText("maior que zero");

    await amountInput.fill("12,1234567");
    await expect(amountInput).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#transfer-amount-error")).toContainText("até 6 casas decimais");

    await amountInput.fill("25,5");
    await expect(amountInput).toHaveAttribute("aria-invalid", "false");
    await expect(amountInput).toHaveAttribute("aria-describedby", "transfer-amount-help");
  });

  test("suporta teclado, Escape e retorno de foco em diálogos, evidência e aparência", async ({
    page,
  }) => {
    await page.goto("/?view=transfer");

    const themeTrigger = page.getByRole("button", { name: /Preferências de aparência/ });
    await themeTrigger.focus();
    await page.keyboard.press("Enter");
    await expect(themeTrigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(themeTrigger).toHaveAttribute("aria-expanded", "false");
    await expect(themeTrigger).toBeFocused();

    const reviewBtn = page.getByTestId("review-transfer-btn");
    await reviewBtn.focus();
    await page.keyboard.press("Enter");

    const confirmDialog = page.getByTestId("confirm-transfer-dialog");
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog.getByTestId("confirm-cancel-btn")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(confirmDialog).not.toBeVisible();
    await expect(reviewBtn).toBeFocused();

    const evidenceBtn = page.getByTestId("open-evidence-btn");
    await evidenceBtn.focus();
    await page.keyboard.press("Enter");

    const drawer = page.getByTestId("evidence-drawer");
    await expect(drawer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).not.toBeVisible();
    await expect(evidenceBtn).toBeFocused();
  });

  test("preserva o novo destino de foco depois de fechar a confirmação", async ({ page }) => {
    await page.goto("/?view=transfer");
    await page.getByTestId("review-transfer-btn").press("Enter");

    const confirmDialog = page.getByTestId("confirm-transfer-dialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.evaluate((dialog) => {
      dialog.addEventListener("close", () => {
        document.querySelector<HTMLElement>("[data-testid='open-evidence-btn']")?.focus();
      }, { once: true });
      (dialog as HTMLDialogElement).close();
    });
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));

    await expect(page.getByTestId("open-evidence-btn")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("evidence-drawer")).toBeVisible();
  });

  test("atinge contraste AA nos 3 temas e respeita prefers-reduced-motion no LapLaceAssembly", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    // Com reduced-motion, o swarm fica imediatamente settled sem exibir skip nem iniciar animação
    await expect(page.getByTestId("assembly-skip")).toHaveCount(0);
    await page.getByTestId("opening-replay-btn").click();
    await expect(page.getByTestId("assembly-skip")).toHaveCount(0);

    await page.getByTestId("opening-enter-btn").click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Entenda o projeto.");
    await expect(page.locator('canvas[data-assembly-phase="assembling"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Transferir", exact: true }).click();
    await expect(page.getByTestId("review-transfer-btn")).toBeVisible();

    for (const themeLabel of ["Tema Grafite & Jade", "Tema Obsidian", "Tema Alabaster"]) {
      await page.getByRole("button", { name: /Preferências de aparência/ }).click();
      await page.getByRole("button", { name: new RegExp(themeLabel) }).click();

      const samples = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        const title = main.querySelector("h1")!;
        const verdictTitle = document.querySelector("[data-testid='verdict-title']")!;
        const verdictDesc = document.querySelector("[data-testid='verdict-description']")!;
        const verdictSurface = document.querySelector("[data-testid='rule-verdict']")!;
        const cta = document.querySelector("[data-testid='review-transfer-btn']")!;

        return {
          bodyBg: getComputedStyle(document.body).backgroundColor,
          titleColor: getComputedStyle(title).color,
          verdictBg: getComputedStyle(verdictSurface).backgroundColor,
          verdictTitleColor: getComputedStyle(verdictTitle).color,
          verdictDescColor: getComputedStyle(verdictDesc).color,
          ctaBg: getComputedStyle(cta).backgroundColor,
          ctaColor: getComputedStyle(cta).color,
        };
      });

      expect(contrastRatio(samples.titleColor, samples.bodyBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.verdictTitleColor, samples.verdictBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.verdictDescColor, samples.verdictBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.ctaColor, samples.ctaBg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
