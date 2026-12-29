import { expect, test } from "@playwright/test";

test.describe("CareDarwaza E2E verification suite", () => {
  test("switches across all 3 modes and updates English + Hindi copy", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Find trusted care closest to you/i }),
    ).toBeVisible();

    // Switch to Find blood
    await page.getByRole("button", { name: /Find blood/i }).click();
    await expect(page).toHaveURL(/mode=blood/);
    await expect(
      page.getByRole("heading", { name: /Locate live blood stock fast/i }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "O-", exact: true })).toBeVisible();

    // Switch to Check a doctor
    await page.getByRole("button", { name: /Check a doctor/i }).click();
    await expect(page).toHaveURL(/mode=doctor/);
    await expect(
      page.getByRole("heading", { name: /Verify a doctor’s registration/i }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Cardiology/i })).toBeVisible();

    // Toggle Hindi-only display mode and verify Devanagari updates
    await page.getByRole("button", { name: "Hindi only" }).click();
    await expect(page).toHaveURL(/lang=hi/);
    await expect(
      page.getByRole("heading", { name: /डॉक्टर का.*पंजीकरण/i }),
    ).toBeVisible();
    await expect(page.getByText(/सक्रिय \/ 1,850 सेल|सक्रिय/)).toBeVisible();

    // Toggle English-only display mode
    await page.getByRole("button", { name: "English only" }).click();
    await expect(page).toHaveURL(/lang=en/);
    await expect(
      page.getByRole("heading", { name: /Verify a doctor’s registration/i }),
    ).toBeVisible();
  });

  test('searches "AIIMS Patna", toggles Emergency + ICU bed, and verifies drawer tags', async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForSelector('#results article');

    const searchInput = page.getByRole("searchbox");
    await searchInput.fill("AIIMS Patna");

    await page.getByRole("button", { name: /Emergency/i }).click();
    await page.getByRole("button", { name: /ICU bed/i }).click();

    await expect(page).toHaveURL(/filters=emergency%2Cicu|filters=emergency,icu/);
    const aiimsPatnaCard = page
      .locator("#results article")
      .filter({ hasText: /AIIMS.*Patna/i })
      .first();
    await expect(aiimsPatnaCard).toBeVisible();

    // Open facility detail drawer
    await aiimsPatnaCard.getByRole("button", { name: /View details/i }).click();

    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(/AIIMS.*Patna/i).first()).toBeVisible();
    await expect(drawer.getByText(/Total beds/i)).toBeVisible();
    await expect(drawer.getByText(/ICU beds/i).first()).toBeVisible();
    await expect(drawer.getByText(/PM-JAY/i).first()).toBeVisible();
    await expect(drawer.getByText(/AIIMS TERTIARY/i)).toBeVisible();
    await expect(
      drawer.locator('a[href="/hospital/aiims-patna"]').first(),
    ).toBeVisible();
  });

  test("picks State + District, reloads, and restores URL-synced filtered state", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForSelector('#results article');

    // Open cascading State + District popover
    await page
      .getByRole("button", { name: /or pick your state and district/i })
      .click();

    const stateOption = page.getByRole("option", { name: /Bihar/i }).first();
    await stateOption.click();

    const districtOption = page.getByRole("option", { name: /^Patna/i }).first();
    await districtOption.click();

    await expect(page).toHaveURL(/state=BR/);
    await expect(page).toHaveURL(/district=Patna/);
    await expect(
      page.locator("#results article").filter({ hasText: "Patna" }).first(),
    ).toBeVisible();

    // Full reload must preserve URL-synced filtered state
    await page.reload();
    await expect(page).toHaveURL(/state=BR/);
    await expect(page).toHaveURL(/district=Patna/);
    await expect(
      page.getByRole("button", { name: /Patna,\s*Bihar/i }),
    ).toBeVisible();
    const cards = page.locator("#results article");
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      await expect(cards.nth(i)).toContainText(/Patna|Bihar/i);
    }
  });

  test("clicks an active dot on the India map canvas and filters directory results", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForSelector("#results article");
    const canvas = page.locator('aside[aria-label*="dot-matrix map"] canvas');
    await expect(canvas).toBeVisible();

    // Wait briefly for live /api/map/grid cells to draw
    await expect(page.getByText(/\d+ hubs \/ 1,?850 cells/)).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;

    // Probe across central-north India area until tooltip shows a populated cell
    let clicked = false;
    for (let fy = 0.25; fy <= 0.72 && !clicked; fy += 0.04) {
      for (let fx = 0.26; fx <= 0.62 && !clicked; fx += 0.04) {
        const x = box.x + box.width * fx;
        const y = box.y + box.height * fy;
        await page.mouse.move(x, y);
        const tooltip = page.getByRole("tooltip");
        if (await tooltip.isVisible().catch(() => false)) {
          const text = await tooltip.innerText();
          if (/Facilities\s+[1-9]/.test(text)) {
            await page.mouse.click(x, y);
            clicked = true;
          }
        }
      }
    }

    expect(clicked, "Expected to find and click an active populated map dot").toBe(
      true,
    );
    await expect(page).toHaveURL(/cell=g25_/);
    await expect(page.getByRole("button", { name: /Map cell:/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Clear$/i })).toBeVisible();
  });

  test("renders mobile 375x812 with zero horizontal overflow and visible island pills", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.waitForSelector("#results article");

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    await expect(page.getByRole("button", { name: "Lakshadweep" })).toBeVisible();
    await expect(page.getByRole("button", { name: "A&N Islands" })).toBeVisible();

    const canvasMetrics = await page.locator("canvas").evaluate((el) => {
      const c = el as HTMLCanvasElement;
      const r = c.getBoundingClientRect();
      return { backingW: c.width, cssW: r.width, dpr: window.devicePixelRatio };
    });
    expect(canvasMetrics.backingW).toBeGreaterThanOrEqual(
      Math.floor(canvasMetrics.cssW * canvasMetrics.dpr) - 2,
    );
  });
});
