import { expect, test } from '@playwright/test';

test.describe('FeatherFling 2D browser gameplay', () => {
  test('starts level 1, keeps mouse aiming functional when camera is denied, and supports restart', async ({
    page,
  }) => {
    // Reject camera permission before app loads
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () =>
            Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
        },
      });
    });

    await page.goto('/');
    await expect(page.getByRole('button', { name: /start game/i })).toBeVisible();

    await page.getByRole('button', { name: /start game/i }).click();

    // Gameplay HUD appears with Level 1 title and denied camera fallback
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.getByText(/camera permission denied/i)).toBeVisible();

    // Wait briefly for intro camera pan to settle into aiming phase
    await page.waitForTimeout(1600);

    // Drag backwards across the left side of the canvas to pull the slingshot
    const canvas = page.locator('canvas').first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();

    const startX = box!.x + box!.width * 0.22;
    const startY = box!.y + box!.height * 0.68;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX - 85, startY + 35, { steps: 6 });

    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();

    // Restart resets level cleanly
    await page.getByRole('button', { name: /restart level/i }).click();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
  });

  test('minimizing webcam preview keeps the underlying video element mounted', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /start game/i }).click();

    const video = page.locator('video');
    await expect(video).toHaveCount(1);

    await page.getByRole('button', { name: /hide webcam preview/i }).click();
    await expect(page.getByRole('button', { name: /show webcam preview/i })).toBeVisible();
    await expect(video).toHaveCount(1);
  });

  test('opens level select and filters levels by biome', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^levels$/i }).click();

    await expect(page.getByRole('heading', { name: /select level/i })).toBeVisible();
    await page.getByRole('tab', { name: 'Canyon' }).click();

    await expect(page.getByText('Redrock Span')).toBeVisible();
    await expect(page.getByText('Meadow Outpost')).toHaveCount(0);
  });
});
