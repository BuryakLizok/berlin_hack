import { test, expect } from '@playwright/test';

async function chooseBaguette(page) {
  await page.locator('[data-pick="Baguette"]').click();
  await page.locator('#create').click();
  await expect(page.locator('#create')).toContainText(/create/i);
  const created = page.waitForResponse(
    (res) =>
      res.url().endsWith('/api/objects') && res.request().method() === 'POST',
  );
  await page.locator('#create').click();
  const response = await created;
  expect(response.ok()).toBeTruthy();
  await expect(page.locator('#run')).toBeEnabled();
}

test('a player creates a bridge, crosses the gap, and the server counts the attempt', async ({
  page,
}) => {
  const exceptions = [];
  page.on('pageerror', (e) => exceptions.push(e.message));
  await page.goto('/');
  await chooseBaguette(page);
  const energy = await page.locator('#energy').textContent();
  const failed = page.waitForResponse(
    (r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST',
  );
  await page.locator('#run').click();
  expect((await failed).request().postDataJSON().outcome).toBe('fell');
  await page.locator('#retry').click();
  const scene = await page.locator('#game svg').first().boundingBox();
  const handle = await page
    .locator('#game [data-role="object"] rect')
    .first()
    .boundingBox();
  // The hit area extends seven world units below the visible silhouette.
  const scale = scene.width / 960;
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  const targetX = scene.x + 484 * scale;
  const targetY = scene.y + (291 + 7) * scale - handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(targetX, targetY, { steps: 14 });
  await page.mouse.up();
  await expect(page.locator('#energy')).toHaveText(energy);
  const recorded = page.waitForResponse(
    (r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST',
  );
  await page.locator('#run').click();
  const result = await recorded;
  expect(result.ok()).toBeTruthy();
  expect(result.request().postDataJSON().outcome).toBe('won');
  await expect(page.locator('#retry')).toBeVisible();
  await page.locator('#retry').click();
  await expect(page.locator('#run')).toBeEnabled();
  const stats = await (await page.request.get('/api/stats')).json();
  expect(stats.wins).toBeGreaterThan(0);
  expect(exceptions).toEqual([]);
});

test('mobile layout accepts a typed object and supports a replay', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#idea')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.locator('#idea').fill('banana');
  await page.locator('#create').click();
  await expect(page.locator('#create')).toContainText(/create/i);
  await page.locator('#create').click();
  await expect(page.locator('#run')).toBeEnabled();
  const recorded = page.waitForResponse(
    (r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST',
  );
  await page.locator('#run').click();
  expect((await recorded).request().postDataJSON().outcome).toBe('fell');
  await expect(page.locator('#retry')).toBeVisible({ timeout: 20_000 });
  await page.locator('#retry').click();
  await expect(page.locator('#run')).toBeEnabled();
});

test('an unsupported prepared idea explains recovery and the field guide works by keyboard', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('#help').click();
  await expect(page.locator('#panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).not.toBeVisible();
  await page.locator('#idea').fill('a purple windmill');
  await page.locator('#create').click();
  await expect(page.locator('#feedback')).toContainText(/prepared|sketchbook/i);
  await chooseBaguette(page);
  await expect(page.locator('#placed')).toContainText(/baguette/i);
  await page.locator('#stats-button').click();
  await expect(page.locator('#panel')).toBeVisible();
});

test('microphone audio becomes a reviewable idea with a simulated transcription provider', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['microphone']);
  await page.route('**/api/status', async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    status.providers.gradium = true;
    await route.fulfill({ response, json: status });
  });
  let wav;
  await page.route('**/api/voice/transcribe', async (route) => {
    wav = route.request().postDataBuffer();
    await route.fulfill({ json: { text: 'a long baguette' } });
  });
  await page.goto('/');
  await expect(page.locator('#energy')).toContainText('10');
  await page.locator('#mic').click();
  await expect(page.locator('#mic')).toHaveAccessibleName('Stop recording');
  // Record a short segment from Chromium’s synthetic microphone.
  await page.waitForTimeout(650);
  await page.locator('#mic').click();
  await expect(page.locator('#idea')).toHaveValue('a long baguette');
  expect(wav.subarray(0, 4).toString()).toBe('RIFF');
  expect(wav.subarray(8, 12).toString()).toBe('WAVE');
});

test('a drawing completed while the player cancels is recovered without a second charge', async ({
  page,
}) => {
  let releaseDrawing;
  const pause = new Promise((resolve) => {
    releaseDrawing = resolve;
  });
  let signalReady;
  const ready = new Promise((resolve) => {
    signalReady = resolve;
  });
  await page.route('**/api/objects', async (route) => {
    const response = await route.fetch();
    signalReady();
    await pause;
    await route.fulfill({ response });
  });
  await page.goto('/');
  await page.locator('[data-pick="Baguette"]').click();
  await page.locator('#create').click();
  await expect(page.locator('#create')).toContainText(/create/i);
  await page.locator('#create').click();
  await ready;
  await page.locator('#cancel').click();
  await expect(page.locator('#run')).toBeEnabled();
  releaseDrawing();
  await expect(page.locator('#placed')).toContainText('Baguette');
  await expect(page.locator('#energy')).toHaveText('7 / 10');
  await page.reload();
  await expect(page.locator('#run')).toBeEnabled();
  await expect(page.locator('#placed')).toContainText('Baguette');
});

test('the player can replace a saved object when its drawing cannot be decoded', async ({
  page,
}) => {
  await page.goto('/');
  await chooseBaguette(page);
  await page.route('**/api/status', async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    status.asset.svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"></svg>';
    await route.fulfill({ response, json: status });
  });
  await page.reload();
  await expect(page.locator('#feedback')).toContainText(
    /choose another object/i,
  );
  await expect(page.locator('#energy')).toHaveText('10 / 10');
  await page.locator('[data-pick="Guitar"]').click();
  await page.locator('#create').click();
  await expect(page.locator('#create')).toContainText(/create/i);
  await page.locator('#create').click();
  await expect(page.locator('#placed')).toContainText('Guitar');
});

test.describe('touch controls', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('a player can drag a bridge and reach the flag on a touch viewport', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await chooseBaguette(page);
    const board = page.locator('#game svg').first();
    await board.scrollIntoViewIfNeeded();
    const box = await board.boundingBox();
    const screen = (x, y) => ({
      x: box.x + (x * box.width) / 960,
      y: box.y + (y * box.height) / 480,
    });
    const device = await context.newCDPSession(page);
    await device.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [screen(240, 175)],
    });
    for (let step = 1; step <= 12; step++) {
      const fraction = step / 12;
      await device.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [screen(240 + 244 * fraction, 175 + 89 * fraction)],
      });
    }
    await device.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    const result = page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/attempts') && r.request().method() === 'POST',
    );
    await page.locator('#run').tap();
    expect((await result).request().postDataJSON().outcome).toBe('won');
  });
});
