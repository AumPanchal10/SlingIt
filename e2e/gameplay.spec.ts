import { expect, test } from '@playwright/test';

const PROGRESS_STORAGE_KEY = 'featherfling2d_progress_v1';

async function mockCameraDenied(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () =>
          Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
      },
    });
  });
}

async function mockCameraStream(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const stream = canvas.captureStream(10);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => Promise.resolve(stream),
      },
    });
  });
}

async function waitForAimingAndDrag(
  page: import('@playwright/test').Page,
  expectedBird: string,
  pullDx = -85,
  pullDy = 30,
) {
  await expect(page.locator('span', { hasText: new RegExp(`^${expectedBird}$`) })).toBeVisible({
    timeout: 6000,
  });
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // Slingshot anchor sits near (14.5%, 64.5%) of the viewport in 1280x720 framing
  const startX = box!.x + box!.width * 0.145;
  const startY = box!.y + box!.height * 0.645;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + pullDx, startY + pullDy, { steps: 6 });
}

test.describe('FeatherFling 2D browser gameplay', () => {
  test('starts level 1, keeps mouse aiming functional when camera is denied, and supports restart', async ({
    page,
  }) => {
    await mockCameraDenied(page);

    await page.goto('/');
    await expect(page.getByRole('button', { name: /start game/i })).toBeVisible();

    await page.getByRole('button', { name: /start game/i }).click();

    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.getByText(/camera permission denied/i)).toBeVisible();

    await waitForAimingAndDrag(page, 'Crimson', -85, 35);

    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();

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

    await expect(page.getByRole('heading', { name: /campaign map/i })).toBeVisible();
    await page.getByRole('tab', { name: 'Canyon' }).click();

    await expect(page.getByText('Redrock Span')).toBeVisible();
    await expect(page.getByText('Meadow Outpost')).toHaveCount(0);
  });

  test('customizes flock order in character select and launches with the chosen bird', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.goto('/');

    await page.getByRole('button', { name: /flock/i }).click();
    await expect(page.getByRole('heading', { name: /choose your flock/i })).toBeVisible();

    await page.getByRole('button', { name: /Cinder Demolitionist/i }).click();
    await page.getByRole('button', { name: /assign cinder to slot #1/i }).click();
    await expect(page.getByRole('button', { name: /select slot 1: cinder/i })).toBeVisible();

    await page.getByRole('button', { name: /launch level/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.locator('span', { hasText: /^Cinder$/ })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Shockwave blast')).toBeVisible();
  });

  test('reflects saved progress on menu & level select and launches unlocked level 2 cleanly', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.addInitScript((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          '1': { stars: 2, bestScore: 14500, completed: true },
        }),
      );
    }, PROGRESS_STORAGE_KEY);

    await page.goto('/');
    await expect(page.getByRole('button', { name: /continue · lv 2/i })).toBeVisible();
    await expect(page.getByText(/2 \/ 30/)).toBeVisible();

    // Open Level Select and verify saved Level 1 score and unlocked Level 2 card
    await page.getByRole('button', { name: /^levels$/i }).click();
    await expect(page.getByText('14,500')).toBeVisible();
    const level2Card = page.getByRole('button', { name: /sky island perch/i });
    await expect(level2Card).toBeEnabled();

    // Launch Level 2 through Character Select and verify fresh Level 2 initialization
    await level2Card.click();
    await expect(page.getByRole('heading', { name: /choose your flock/i })).toBeVisible();
    await page.getByRole('button', { name: /launch level/i }).click();

    await expect(page.getByText(/Lv 2/)).toBeVisible();
    await expect(page.getByText(/Sky Island Perch/)).toBeVisible();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
    await expect(page.getByText(/4\/4/)).toBeVisible();
  });

  test('launches a bird, triggers its special ability mid-air, and restarts cleanly', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.goto('/');

    // Swap Zip into slot 1 so we have an unmistakable mid-air dash ability
    await page.getByRole('button', { name: /flock/i }).click();
    await page.getByRole('button', { name: /Zip Speedster/i }).click();
    await page.getByRole('button', { name: /swap zip/i }).click();
    await page.getByRole('button', { name: /launch level/i }).click();

    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await waitForAimingAndDrag(page, 'Zip', -95, 25);
    await page.mouse.up();

    // Wait for Zip's mid-air ability button to become visible, then trigger via Space
    const dashBtn = page.getByRole('button', { name: /superspeed dash/i });
    await expect(dashBtn).toBeVisible();
    await page.keyboard.press('Space');
    await expect(dashBtn).toHaveCount(0);

    // Restart level and verify Zip + score reset
    await page.getByRole('button', { name: /restart level/i }).click();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
    await expect(page.getByText(/3\/3/)).toBeVisible();
    await expect(page.locator('span', { hasText: /^Zip$/ })).toBeVisible({ timeout: 6000 });
  });

  test('enabling then disabling the camera leaves mouse slingshot controls functional', async ({
    page,
  }) => {
    await mockCameraStream(page);
    await page.goto('/');

    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();

    // Explicitly verify the active hand-tracking state before turning the camera off
    const turnOffBtn = page.getByRole('button', { name: /^turn off camera$/i });
    await expect(turnOffBtn).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText('No hand seen', { exact: true })).toBeVisible();
    await turnOffBtn.click();

    await expect(page.getByText('Camera off', { exact: true })).toBeVisible();
    await waitForAimingAndDrag(page, 'Crimson', -80, 30);

    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();
  });

  test('survives browser resize across desktop, mobile landscape, and portrait during gameplay', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    // Flock dock only renders once the intro pan finishes and gameplay enters aiming
    await expect(page.locator('span', { hasText: /^Crimson$/ })).toBeVisible({ timeout: 6000 });

    const canvas = page.locator('canvas').first();

    // Mobile landscape
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    await expect(page.getByRole('button', { name: /restart level/i })).toBeVisible();
    const landBox = await canvas.boundingBox();
    expect(landBox?.width).toBeGreaterThan(700);
    expect(landBox?.height).toBeGreaterThan(300);

    // Mobile portrait
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    const portBox = await canvas.boundingBox();
    expect(portBox?.width).toBeGreaterThan(300);
    expect(portBox?.height).toBeGreaterThan(700);

    // Back to desktop & verify mouse slingshot aiming still responds
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitForAimingAndDrag(page, 'Crimson', -80, 25);
    await expect(page.getByText(/Power \d+%/i)).toBeVisible();
    await page.mouse.up();
  });

  test('enters and exits fullscreen cleanly from menu and active gameplay', async ({ page }) => {
    await page.addInitScript(() => {
      let currentFullscreen: Element | null = null;
      Object.defineProperty(Document.prototype, 'fullscreenElement', {
        configurable: true,
        get: () => currentFullscreen,
      });
      Object.defineProperty(Element.prototype, 'requestFullscreen', {
        configurable: true,
        value: function (this: Element) {
          // oxlint-disable-next-line typescript/no-this-alias -- DOM polyfill records target element
          currentFullscreen = this;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        },
      });
      Object.defineProperty(Document.prototype, 'exitFullscreen', {
        configurable: true,
        value: () => {
          currentFullscreen = null;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        },
      });
    });

    await mockCameraDenied(page);
    await page.goto('/');

    await page.getByRole('button', { name: /enter fullscreen/i }).click();
    await expect(page.getByRole('button', { name: /exit fullscreen/i })).toBeVisible();

    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByRole('button', { name: /exit fullscreen/i })).toBeVisible();

    await page.getByRole('button', { name: /exit fullscreen/i }).click();
    await expect(page.getByRole('button', { name: /enter fullscreen/i })).toBeVisible();
  });

  test('has no horizontal overflow in portrait or landscape and persists settings choices', async ({
    page,
  }) => {
    await mockCameraDenied(page);

    // Portrait menu check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const portraitOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(portraitOverflow).toBeLessThanOrEqual(1);

    // Open Settings, enable Reduced Motion & Low quality, verify persistence across reload
    await page.getByRole('button', { name: /open settings/i }).click();
    await expect(page.getByRole('dialog', { name: /settings/i })).toBeVisible();
    await page.getByRole('checkbox', { name: /reduced motion/i }).click();
    await page
      .getByRole('radiogroup', { name: /graphics quality/i })
      .getByRole('radio', { name: 'Low' })
      .click();
    await page.getByRole('button', { name: /^done$/i }).click();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    // Landscape active gameplay overflow check
    await page.setViewportSize({ width: 844, height: 390 });
    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Lv 1/)).toBeVisible();
    const landscapeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(landscapeOverflow).toBeLessThanOrEqual(1);
  });

  test('opens bird guide, filters categories, selects a character, closes via Escape and button, and restores focus', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.goto('/');

    const guideBtn = page.getByRole('button', { name: /open bird ability guide/i });
    await guideBtn.click();

    const dialog = page.getByRole('dialog', { name: /flock ability guide/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('tab', { name: /^All \(\d+\)$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Filter by category and verify auto-selected bird updates
    await dialog.getByRole('tab', { name: 'Glass' }).click();
    await expect(dialog.getByRole('heading', { name: 'Frost Trio' })).toBeVisible();

    // Return to All and select a specific bird
    await dialog.getByRole('tab', { name: /^All \(\d+\)$/ }).click();
    await dialog.getByRole('button', { name: /Cinder/i }).click();
    await expect(dialog.getByRole('heading', { name: 'Cinder' })).toBeVisible();
    await expect(dialog.getByText(/shockwave/i).first()).toBeVisible();

    // Open side-by-side comparison mode and swap the second bird
    await dialog.getByRole('button', { name: /compare/i }).click();
    await expect(dialog.getByText('Side-by-Side Comparison')).toBeVisible();
    await dialog.getByLabel('Compare second bird').selectOption('blues');
    await expect(dialog.getByRole('img', { name: /frost trio ability preview/i })).toBeVisible();

    // Escape closes the modal and restores focus to the opener button
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(guideBtn).toBeFocused();

    // Reopen and close via Got it button
    await guideBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /got it/i }).click();
    await expect(dialog).toHaveCount(0);
    await expect(guideBtn).toBeFocused();
  });

  test('completes first-time tutorial via real ability use, persists across reload, and supports replay and skip', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.goto('/');

    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.getByText(/Step 1\/3/i)).toBeVisible({ timeout: 6000 });

    // Step 1 -> Step 2 (aim backward)
    await waitForAimingAndDrag(page, 'Crimson', -90, 30);
    await expect(page.getByText(/Step 2\/3/i)).toBeVisible();

    // Step 2 -> Step 3 (release to launch)
    await page.mouse.up();
    await expect(page.getByText(/Step 3\/3/i)).toBeVisible();

    // Wait for Crimson's mid-air ability button, trigger it, and wait for completion
    const abilityBtn = page.getByRole('button', { name: /battle cry/i });
    await expect(abilityBtn).toBeVisible();
    await page.keyboard.press('Space');

    await expect(page.getByText(/You’re ready!/i)).toBeVisible({ timeout: 6000 });
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem('featherfling2d_tutorial_v1')))
      .toBe('done');

    // Reload: tutorial stays hidden
    await page.reload();
    await page.getByRole('button', { name: /start game/i }).click();
    await expect(page.locator('span', { hasText: /^Crimson$/ })).toBeVisible({ timeout: 6000 });
    await expect(page.getByText(/Step 1\/3/i)).toHaveCount(0);

    // Replay from Settings resets completion and shows Step 1/3 again
    await page.getByRole('button', { name: /open settings/i }).click();
    await page.getByRole('button', { name: /replay first-time tutorial/i }).click();
    await expect(page.getByText(/Step 1\/3/i)).toBeVisible({ timeout: 6000 });
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem('featherfling2d_tutorial_v1')))
      .toBeNull();

    // Skip tutorial persists completion again
    await page.getByRole('button', { name: /skip tutorial/i }).click();
    await expect(page.getByText(/Step 1\/3/i)).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem('featherfling2d_tutorial_v1')))
      .toBe('done');
  });

  test('launches explosive level 2 with zero runtime errors, fires ability, and resets cleanly on restart', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await mockCameraDenied(page);
    await page.addInitScript((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          '1': { stars: 2, bestScore: 14500, completed: true },
        }),
      );
      window.localStorage.setItem('featherfling2d_tutorial_v1', 'done');
    }, PROGRESS_STORAGE_KEY);

    await page.goto('/');
    await page.getByRole('button', { name: /continue · lv 2/i }).click();
    await expect(page.getByText(/Lv 2/)).toBeVisible();
    await expect(page.getByText(/Sky Island Perch/)).toBeVisible();

    await waitForAimingAndDrag(page, 'Zip', -105, 32);
    await page.mouse.up();
    await page.waitForTimeout(350);
    await page.keyboard.press('Space');
    await page.waitForTimeout(1200);

    await page.getByRole('button', { name: /restart level/i }).click();
    await expect(page.getByText(/Score\s*0/)).toBeVisible();
    await expect(page.getByText(/4\/4/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('navigates Campaign Map chapters, toggles Map/Grid view, and launches a Time Trial challenge', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('featherfling2d_tutorial_v1', 'done');
    });

    await page.goto('/');
    await page.getByRole('button', { name: /^levels$/i }).click();

    // Default Map view shows the 3 biome chapters
    await expect(page.getByRole('heading', { name: /campaign map/i })).toBeVisible();
    await expect(page.getByText('Sunlit Meadow')).toBeVisible();
    await expect(page.getByText('Redrock Canyon')).toBeVisible();
    await expect(page.getByText('Frostspire Peaks')).toBeVisible();

    // Toggle to Grid view and back to Map
    await page.getByRole('button', { name: /^grid$/i }).click();
    await expect(page.getByRole('heading', { name: /select level/i })).toBeVisible();
    await page.getByRole('button', { name: /^map$/i }).click();
    await expect(page.getByRole('heading', { name: /campaign map/i })).toBeVisible();

    // Open Level 1 Character Select -> Challenge -> Time Trial
    await page.getByRole('button', { name: /meadow outpost/i }).click();
    await page.getByRole('button', { name: /^challenge$/i }).click();
    await expect(page.getByRole('radiogroup', { name: /challenge variants/i })).toBeVisible();
    await page.getByRole('radio', { name: /time trial/i }).click();
    await page.getByRole('button', { name: /launch challenge/i }).click();

    // Countdown timer should appear in HUD during active Time Trial
    await expect(page.getByText(/s left/i)).toBeVisible({ timeout: 6000 });
  });

  test('opens Progress Hub tabs, equips unlocked cosmetic trail, restores focus, and persists across reload', async ({
    page,
  }) => {
    await mockCameraDenied(page);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'featherfling2d_save_v2',
        JSON.stringify({
          version: 2,
          levels: {
            '1': { stars: 3, bestScore: 20000, completed: true, rank: 'S' },
            '2': { stars: 3, bestScore: 24000, completed: true, rank: 'S' },
            '3': { stars: 3, bestScore: 23000, completed: true, rank: 'S' },
            '4': { stars: 3, bestScore: 22000, completed: true, rank: 'S' },
          },
          mastery: {
            red: {
              launches: 5,
              abilitiesUsed: 2,
              blocksDestroyed: 8,
              pigsEliminated: 3,
              bestScoreContribution: 9000,
            },
          },
          achievements: { meadow_conqueror: { unlockedAt: 1000 } },
          stats: {
            totalLaunches: 5,
            totalAbilities: 2,
            totalBlocksDestroyed: 8,
            totalPigsEliminated: 3,
            totalBlasts: 1,
            bestSingleRunCombo: 2,
          },
          selectedCosmetic: 'classic',
          unlockedCosmetics: ['classic', 'meadow_gold'],
        }),
      );
    });

    await page.goto('/');
    const progressBtn = page.getByRole('button', { name: /open campaign progress/i });
    await progressBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Crimson')).toBeVisible();
    await expect(dialog.getByText('9,000')).toBeVisible();

    await dialog.getByRole('tab', { name: /achievements/i }).click();
    await expect(dialog.getByText('Meadow Conqueror')).toBeVisible();

    await dialog.getByRole('tab', { name: /rewards/i }).click();
    await dialog.getByRole('button', { name: /equip trail/i }).click();
    await expect(dialog.getByRole('button', { name: /equipped/i })).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(progressBtn).toBeFocused();

    // Verify cosmetic selection survives reload
    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem('featherfling2d_save_v2');
          return raw ? (JSON.parse(raw) as { selectedCosmetic?: string }).selectedCosmetic : null;
        }),
      )
      .toBe('meadow_gold');
  });
});


