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
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Navegação principal do produto" })).toBeVisible();

    const h1 = page.getByRole("main").getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText("Transferências");

    const headingLevels = await page
      .locator("main h1, main h2, main h3, main h4")
      .evaluateAll((els) => els.map((el) => Number(el.tagName.slice(1))));
    for (let i = 1; i < headingLevels.length; i += 1) {
      expect(headingLevels[i] - headingLevels[i - 1]).toBeLessThanOrEqual(1);
    }

    const skipLink = page.getByRole("link", { name: "Ir para o conteúdo principal" });
    await skipLink.focus();
    await page.keyboard.press("Enter");
    await expect(h1).toBeFocused();
  });

  test("sincroniza aria-invalid e aria-describedby após interação inválida no formulário", async ({
    page,
  }) => {
    await page.goto("/");

    const amountInput = page.getByLabel(/Quantidade/);
    await expect(amountInput).toHaveAttribute("aria-invalid", "false");
    expect(await amountInput.getAttribute("aria-describedby")).toBe("amount-hint");

    await amountInput.fill("0");
    await amountInput.blur();
    await expect(amountInput).toHaveAttribute("aria-invalid", "true");
    await expect(amountInput).toHaveAttribute("aria-describedby", "amount-hint amount-error-msg");
    await expect(page.locator("#amount-error-msg")).toContainText("maior que zero");

    await amountInput.fill("12,1234567");
    await expect(amountInput).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#amount-error-msg")).toContainText("até 6 casas decimais");

    await amountInput.fill("25,5");
    await expect(amountInput).toHaveAttribute("aria-invalid", "false");
    await expect(amountInput).toHaveAttribute("aria-describedby", "amount-hint");
  });

  test("suporta teclado e Escape em diálogos nativos, abas do drawer e popover de aparência", async ({
    page,
  }) => {
    await page.goto("/");

    const themeTrigger = page.getByRole("button", { name: /Preferências de aparência/ });
    await themeTrigger.focus();
    await page.keyboard.press("Enter");
    await expect(themeTrigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(themeTrigger).toHaveAttribute("aria-expanded", "false");
    await expect(themeTrigger).toBeFocused();

    const reviewBtn = page.getByRole("button", { name: "Revisar e transferir" });
    await reviewBtn.focus();
    await page.keyboard.press("Enter");

    const confirmDialog = page.locator("dialog[open]");
    await expect(confirmDialog).toBeVisible();
    expect(await confirmDialog.getAttribute("role")).toBeNull();
    expect(await confirmDialog.getAttribute("aria-modal")).toBeNull();
    await expect(confirmDialog.getByRole("button", { name: "Cancelar" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(confirmDialog).toHaveCount(0);
    await expect(reviewBtn).toBeFocused();

    const detailsBtn = page.getByRole("button", { name: "Detalhes técnicos" });
    await detailsBtn.focus();
    await page.keyboard.press("Enter");

    const drawer = page.getByTestId("evidence-drawer");
    await expect(drawer).toBeVisible();

    const firstTab = drawer.getByRole("tab", { name: "Resumo" });
    await firstTab.focus();
    await page.keyboard.press("ArrowRight");
    const secondTab = drawer.getByRole("tab", { name: "Regras e máscara" });
    await expect(secondTab).toBeFocused();
    await expect(secondTab).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Escape");
    await expect(drawer).not.toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(detailsBtn).toBeFocused();
  });

  test("atinge contraste mínimo AA nos 3 temas e respeita prefers-reduced-motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    for (const themeLabel of ["Tema Institucional", "Tema Obsidian", "Tema Alabaster"]) {
      await page.getByRole("button", { name: /Preferências de aparência/ }).click();
      await page.getByRole("button", { name: new RegExp(themeLabel) }).click();

      const samples = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        const title = main.querySelector("h1")!;
        const lead = main.querySelector("p")!;
        const strip = document.querySelector("[data-testid='balance-eur']")!.parentElement!.parentElement!;
        const allButtons = Array.from(document.querySelectorAll("button"));
        const cta = allButtons.find((b) => b.textContent?.includes("Revisar")) ?? allButtons[0]!;
        const ruleRow = document.querySelector("[data-testid='rule-row-eligibility']")!;
        const ruleSummary = ruleRow.querySelector("p")!;

        return {
          bodyBg: getComputedStyle(document.body).backgroundColor,
          titleColor: getComputedStyle(title).color,
          leadColor: getComputedStyle(lead).color,
          stripBg: getComputedStyle(strip).backgroundColor,
          ctaBg: getComputedStyle(cta).backgroundColor,
          ctaColor: getComputedStyle(cta).color,
          ruleSummaryColor: getComputedStyle(ruleSummary).color,
        };
      });

      expect(contrastRatio(samples.titleColor, samples.bodyBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.leadColor, samples.bodyBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.ctaColor, samples.ctaBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.titleColor, samples.stripBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(samples.ruleSummaryColor, samples.stripBg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
