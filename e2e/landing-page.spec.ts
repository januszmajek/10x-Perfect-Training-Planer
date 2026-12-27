import { expect, test } from "@playwright/test";

// 1023 px is the widest single-column layout, where the screenshots are largest.
for (const viewport of [
  { width: 360, height: 720 },
  { width: 1023, height: 800 },
  { width: 1280, height: 720 },
]) {
  test(`the landing page loads sharp screenshots at ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");

    const screenshots = page.locator('img[src*="landing"]');
    await expect(screenshots).toHaveCount(6);

    for (const screenshot of await screenshots.all()) {
      await screenshot.scrollIntoViewIfNeeded();
      await expect
        .poll(() => screenshot.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0))
        .toBe(true);

      const image = await screenshot.evaluate(async (element: HTMLImageElement) => {
        // For an image from srcset, naturalWidth depends on `sizes`. A separate copy gives the real width of the file.
        const file = new Image();
        file.src = element.currentSrc;
        await file.decode();
        return { fileWidth: file.naturalWidth, shownWidth: element.offsetWidth, url: element.currentSrc };
      });
      expect(image.fileWidth).toBeGreaterThanOrEqual(image.shownWidth);
      // The app must send ready-made files. /_image would use the Cloudflare IMAGES binding on each request.
      expect(new URL(image.url).pathname).not.toBe("/_image");
      // The browser needs both values to keep the space free before the file arrives.
      await expect(screenshot).toHaveAttribute("width", /^\d+$/u);
      await expect(screenshot).toHaveAttribute("height", /^\d+$/u);
    }

    // The first three are visible on the first screen, so they must not wait for lazy loading.
    for (const index of [0, 1, 2]) await expect(screenshots.nth(index)).not.toHaveAttribute("loading", "lazy");
  });
}
