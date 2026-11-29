import { test, expect } from '@playwright/test';

test('real movement, takeoff and wand fire play local effects after an input gesture', async ({ page }) => {
  await page.addInitScript(() => {
    window.gameClips = [];
    const synthesized = new WeakSet();
    const buffer = BaseAudioContext.prototype.createBuffer;
    BaseAudioContext.prototype.createBuffer = function(...args) {
      const clip = buffer.apply(this, args);
      synthesized.add(clip);
      return clip;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (synthesized.has(this.buffer)) window.gameClips.push(Math.round(this.buffer.duration * 1000));
      return start.apply(this, args);
    };
  });
  await page.route('**/api/status', async route => {
    const response = await route.fetch();
    await route.fulfill({response, json: {...await response.json(), inventory: [{
      id: 'audio-wand', name: 'Wand', equipKind: 'wand', sizeClass: 'medium', source: 'espresso',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 16"><path d="M7 7h52v3H7z" fill="#785238"/><path d="M0 8 7 0l8 8-8 8z" fill="#ff984b"/></svg>',
    }]}});
  });
  await page.goto('/');
  await expect(page.locator('#game [data-object-id="audio-wand"]')).toBeVisible();
  await expect(page.locator('#mic')).toHaveAttribute('data-state', 'offline');
  expect(await page.evaluate(() => window.gameClips)).toEqual([]);
  // Microphone mute leaves the game and its synthesized effects audible.
  await page.keyboard.press('m');
  const clips = () => page.evaluate(() => window.gameClips);
  await expect.poll(clips).toContain(760);
  // Jump from the starting bank before moving onto the dropped wand.
  await page.keyboard.press('Space');
  await expect.poll(clips).toContain(220);
  await expect.poll(clips).toContain(170);
  await page.keyboard.down('ArrowRight');
  try { await expect(page.locator('#game')).toHaveAttribute('data-nearby', 'audio-wand'); }
  finally { await page.keyboard.up('ArrowRight'); }
  await expect.poll(clips).toContain(95);
  await page.keyboard.press('e');
  await expect(page.locator('#game')).toHaveAttribute('data-carried', 'audio-wand');
  await page.keyboard.press('f');
  await expect.poll(clips).toContain(330);
  await expect(page.locator('#mic')).toHaveAttribute('data-muted','true');
});
