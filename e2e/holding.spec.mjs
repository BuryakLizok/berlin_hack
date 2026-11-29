import { expect, test } from '@playwright/test';

const drawing = {
  id: 'held-sword', name: 'flaming sword', lightKind: 'torch', sizeClass: 'long', source: 'espresso',
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><path fill="#deac48" d="M0 16 Q55 12 92 0 L100 3 Q73 24 0 19Z"/></svg>',
};

async function readPose(piece) {
  return piece.evaluate((node) => {
    const { a, b } = node.cloneNode().transform.baseVal.consolidate().matrix;
    return { angle: Math.atan2(b, a), scale: Math.hypot(a, b) };
  });
}

test('an equipped sword keeps its original size through turns, drops with Q, and can then be selected for deletion', async ({ page }) => {
  let inventory = [drawing];
  let canDiscard = false;
  let discardRequests = 0;
  const round = { roundId: 'carry-test', providers: {}, energy: null };
  await page.route('**/api/status', (route) => route.fulfill({ json: { ...round, inventory } }));
  await page.route('**/api/objects/discard', async (route) => {
    discardRequests++;
    expect(route.request().headers()['x-imagine-round']).toBe(round.roundId);
    expect(route.request().postDataJSON()).toEqual({ objectId: drawing.id });
    if (!canDiscard) return route.fulfill({ status: 503, json: { error: 'Try again.' } });
    inventory = [];
    await route.fulfill({ json: { ...round, inventory } });
  });
  await page.goto('/');
  const game = page.locator('#game');
  const piece = game.locator('[data-object-id="held-sword"]');
  const outline = piece.locator(':scope > g');
  const light = game.locator('g[data-light="torch"]');
  await expect(piece).toBeVisible();
  await expect.poll(() => piece.evaluate((node) => node.getBBox().width)).toBeLessThan(95);
  await page.keyboard.down('ArrowRight');
  await expect(game).toHaveAttribute('data-nearby', drawing.id);
  await expect(outline).toHaveAttribute('filter', /^url\(/);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('e');
  await expect(piece).toHaveAttribute('data-carried', 'true');
  await expect(outline).toHaveAttribute('filter', 'none');
  const initial = await readPose(piece);
  expect(initial.scale).toBeCloseTo(1, 7);
  expect(Math.abs(Math.sin(initial.angle))).toBeGreaterThan(.85);
  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => game.locator('[data-role="milo"]').getAttribute('transform')).toContain('scale(-1 1)');
  await page.keyboard.up('ArrowLeft');
  await expect(outline).toHaveAttribute('filter', 'none');
  expect(Math.abs(Math.sin((await readPose(piece)).angle))).toBeGreaterThan(.85);
  await page.keyboard.press('q');
  await expect(piece).toHaveAttribute('data-carried', 'false');
  await expect(game).toHaveAttribute('data-nearby', drawing.id);
  await expect(outline).toHaveAttribute('filter', /^url\(/);
  expect(discardRequests).toBe(0);
  await page.keyboard.press('e');
  await expect(piece).toHaveAttribute('data-carried', 'true');
  await expect(outline).toHaveAttribute('filter', 'none');
  expect((await readPose(piece)).scale).toBeCloseTo(initial.scale, 7);
  await page.keyboard.press('q');
  await expect(piece).toHaveAttribute('data-carried', 'false');
  expect(discardRequests).toBe(0);
  // Click a point inside the blade's filled contour, which rotates as it falls.
  await expect(async () => {
    const spot = await piece.locator('image').evaluate(image => {
      const { x, y, width, height } = image.getBBox();
      const p = new DOMPoint(x + width / 2, y + .64 * height).matrixTransform(image.getScreenCTM());
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(spot.x, spot.y);
    await expect(piece).toHaveAttribute('data-selected', 'true', { timeout: 250 });
  }).toPass({ timeout: 4000 });
  await page.keyboard.press('q');
  await expect(page.locator('#caption')).toHaveText('Try again.');
  await expect(piece).toHaveAttribute('data-selected', 'true');
  canDiscard = true;
  // Ukrainian layout produces й at the physical Q position.
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'й', code: 'KeyQ', bubbles: true,
  })));
  await expect(game).toHaveAttribute('data-object-count', '0');
  await expect(piece).toHaveCount(0);
  await expect(light).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#mic')).not.toHaveAttribute('data-state', 'loading');
  await expect(piece).toHaveCount(0);
});

test('the upright sword stays outside the cavern wall while walking and changing hands', async ({ page }) => {
  const bar = { ...drawing, id: 'bar', name: 'iron sword',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 10"><rect width="100" height="10"/></svg>' };
  await page.route('**/api/status', (route) => route.fulfill({ json: {
    roundId: 'wall-test', providers: {}, energy: null, inventory: [bar],
  } }));
  await page.goto('/');
  const game = page.locator('#game');
  const piece = game.locator('[data-object-id="bar"]');
  const leftEdge = () => piece.locator('image').evaluate((image) => {
    const { x, y, width, height } = image.getBBox();
    const world = image.ownerSVGElement.getScreenCTM().inverse().multiply(image.getScreenCTM());
    return Math.min(...[[x, y], [x + width, y], [x, y + height], [x + width, y + height]]
      .map(([x, y]) => new DOMPoint(x, y).matrixTransform(world).x));
  });
  await expect(piece).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await expect(game).toHaveAttribute('data-nearby', bar.id);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('e');
  await expect(piece).toHaveAttribute('data-carried', 'true');
  await page.keyboard.down('ArrowLeft');
  await expect.poll(leftEdge).toBeLessThan(22);
  expect(Math.abs(Math.sin((await readPose(piece)).angle))).toBeGreaterThan(.85);
  await page.keyboard.up('ArrowLeft');
  // The rendered vector and its 192-pixel collision sample differ by a subpixel.
  expect(await leftEdge()).toBeGreaterThanOrEqual(18.5);
  await expect(piece).toHaveAttribute('data-carried', 'true');
  await page.keyboard.down('ArrowRight');
  await expect.poll(leftEdge).toBeGreaterThan(45);
  await page.keyboard.up('ArrowRight');
  expect(Math.abs(Math.sin((await readPose(piece)).angle))).toBeGreaterThan(.85);
  await page.keyboard.press('q');
  await expect(piece).toHaveAttribute('data-carried', 'false');
});

test('the mouse moves ordinary drawings without a selection popup', async ({ page }) => {
  const block = { id: 'brick', name: 'brick', source: 'espresso', sizeClass: 'small',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70"><rect width="100" height="70"/></svg>' };
  const round = { roundId: 'edit-test', providers: {}, inventory: [block] };
  await page.route('**/api/status', route => route.fulfill({ json: round }));
  await page.route('**/api/objects/discard', route => route.fulfill({ json: { ...round, inventory: [] } }));
  await page.goto('/');
  const game = page.locator('#game');
  const piece = game.locator('[data-object-id="brick"]');
  const countdown = page.getByRole('progressbar', { includeHidden: true });
  const geometry = () => piece.locator('image').evaluate(node => {
    const box = node.getBBox();
    const matrix = node.ownerSVGElement.getScreenCTM().inverse().multiply(node.getScreenCTM());
    const top = new DOMPoint(box.x, box.y).matrixTransform(matrix);
    const bottom = new DOMPoint(box.x, box.y + box.height).matrixTransform(matrix);
    return { top: top.y, bottom: bottom.y, x: top.x, width: box.width * Math.hypot(matrix.a, matrix.b) };
  });
  await expect.poll(async () => (await geometry()).bottom).toBeGreaterThan(298);
  const box = await piece.locator('image').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 75, y - 90, { steps: 8 });
  await expect(countdown).toBeHidden();
  await expect.poll(async () => (await geometry()).top).toBeLessThan(238);
  await expect.poll(async () => (await piece.locator('image').boundingBox()).y + box.height / 2)
    .toBeCloseTo(y - 90, -1);
  await page.mouse.up();
  // A quick selection click lets the airborne brick keep falling.
  await page.mouse.click(x - 75, y - 90);
  await expect.poll(async () => (await geometry()).bottom).toBeGreaterThan(298);
  await expect(piece).toHaveAttribute('data-selected', 'true');
  await page.keyboard.down('e');
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => game.locator('[data-role="milo"]').evaluate(node =>
    node.transform.baseVal.getItem(0).matrix.e)).toBeGreaterThan(150);
  await page.keyboard.up('ArrowRight');
  await expect(game).toHaveAttribute('data-carried', '');
  await page.keyboard.up('e');
  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => game.locator('[data-role="milo"]').evaluate(node =>
    node.transform.baseVal.getItem(0).matrix.e)).toBeLessThan(95);
  await page.keyboard.up('ArrowLeft');
  const original = await geometry();
  await expect(piece).toHaveAttribute('data-selected', 'true');
  const outlineScale = await piece.evaluate(node => {
    const outline = node.querySelector('g[filter]');
    const m = node.ownerSVGElement.getScreenCTM().inverse().multiply(outline.getScreenCTM());
    return Math.hypot(m.a, m.b);
  });
  expect(outlineScale).toBeCloseTo(1, 5);
  await expect(page.getByRole('toolbar')).toHaveCount(0);
  await expect(countdown).toBeHidden();
  await page.keyboard.press(']');
  await page.keyboard.press('[');
  expect((await geometry()).width).toBeCloseTo(original.width, 5);
  await page.keyboard.press('q');
  await expect(piece).toHaveCount(0);
  await expect(countdown).toBeHidden();
});

test('center pulls stay level and a held material point pivots under gravity', async ({ page }) => {
  const plank = { id: 'plank', name: 'short plank', source: 'espresso', sizeClass: 'medium',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 18"><rect width="100" height="18"/></svg>' };
  await page.route('**/api/status', route => route.fulfill({ json: {
    roundId: 'pivot-test', providers: {}, inventory: [plank],
  } }));
  await page.goto('/');
  const piece = page.locator('[data-object-id="plank"]');
  const mark = page.locator('[data-role="drag-pivot"]');
  const material = u => piece.locator('image').evaluate((image, u) => {
    const box = image.getBBox();
    const p = new DOMPoint(box.x + box.width * u, box.y + box.height / 2).matrixTransform(image.getScreenCTM());
    return { x: p.x, y: p.y };
  }, u);
  const error = async (u, pointer) => {
    const p = await material(u);
    return Math.hypot(p.x - pointer.x, p.y - pointer.y);
  };
  await expect.poll(() => piece.evaluate(node => node.transform.baseVal.getItem(0).matrix.f)).toBeGreaterThan(291);
  const center = await material(.5);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  const raised = { x: center.x + 80, y: center.y - 210 };
  await page.mouse.move(raised.x, raised.y, { steps: 18 });
  await expect.poll(() => error(.5, raised)).toBeLessThan(3);
  expect(Math.abs((await readPose(piece)).angle)).toBeLessThan(.08);
  await page.mouse.up();
  const tip = await material(.12);
  await page.mouse.move(tip.x, tip.y);
  await page.mouse.down();
  // The pointer stays still. Gravity swings the other end beneath the pin.
  await expect(mark).toBeVisible();
  await expect.poll(async () => Math.abs(Math.sin((await readPose(piece)).angle))).toBeGreaterThan(.8);
  await expect.poll(() => error(.12, tip)).toBeLessThan(5);
  // Regrab a different point on the rotated plank.
  await page.mouse.up();
  const other = await material(.79);
  await page.mouse.move(other.x, other.y);
  await page.mouse.down();
  const moved = { x: other.x + 70, y: other.y - 65 };
  await page.mouse.move(moved.x, moved.y, { steps: 14 });
  await expect.poll(() => error(.79, moved)).toBeLessThan(6);
  await page.mouse.up();
  await expect(mark).toHaveCount(0);
});

test('a fast lift by one end settles the plank beneath the pointer', async ({ page }) => {
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
  const plank = { id: 'swing-plank', name: 'short plank', source: 'espresso', sizeClass: 'medium',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 18"><rect width="100" height="18"/></svg>' };
  await page.route('**/api/status', route => route.fulfill({ json: {
    roundId: 'swing-test', providers: {}, inventory: [plank],
  } }));
  await page.goto('/');
  const piece = page.locator('[data-object-id="swing-plank"]');
  await expect(piece).toBeVisible();
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'));
  await page.clock.runFor(1800);
  const tip = () => piece.locator('image').evaluate(image => {
    const b = image.getBBox();
    const m = image.getScreenCTM();
    const grip = new DOMPoint(b.x + b.width * .12, b.y + b.height / 2).matrixTransform(m);
    return { x: grip.x, y: grip.y, scale: Math.hypot(m.a, m.b) };
  });
  const start = await tip();
  const target = { x: start.x + start.scale * 100, y: start.y - start.scale * 155 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y);
  // The SVG rotation retains full turns, so 450 degrees is distinguishable from 90.
  const angle = () => piece.evaluate(node => node.transform.baseVal.getItem(1).angle);
  await page.clock.runFor(350);
  expect(await angle()).toBeGreaterThan(40);
  expect(await angle()).toBeLessThan(125);
  await page.clock.runFor(1950);
  expect(Math.abs(await angle() - 90)).toBeLessThan(7);
  const grip = await tip();
  expect(Math.hypot(grip.x - target.x, grip.y - target.y)).toBeLessThan(3);
  await page.mouse.up();
});

test('sustained pointer pulls stop at the cavern wall and ceiling', async ({ page }) => {
  const brick = { id: 'solid-brick', name: 'brick', source: 'espresso', sizeClass: 'medium',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60"/></svg>' };
  await page.route('**/api/status', route => route.fulfill({ json: {
    roundId: 'drag-wall', providers: {}, inventory: [brick],
  } }));
  await page.goto('/');
  const piece = page.locator('[data-object-id="solid-brick"]');
  const room = page.locator('#game > svg');
  const point = (x, y) => room.evaluate((svg, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [x, y]);
  const bounds = () => piece.locator('image').evaluate(image => {
    const box = image.getBBox();
    const m = image.ownerSVGElement.getScreenCTM().inverse().multiply(image.getScreenCTM());
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) =>
      new DOMPoint(box.x + u * box.width, box.y + v * box.height).matrixTransform(m));
    return { left: Math.min(...corners.map(p => p.x)), top: Math.min(...corners.map(p => p.y)) };
  });
  await expect.poll(async () => (await bounds()).top).toBeGreaterThan(264);
  const art = await piece.locator('image').boundingBox();
  await page.mouse.move(art.x + art.width / 2, art.y + art.height / 2);
  await page.mouse.down();
  for (const [x, y] of [[260, 130], [3, 130]]) {
    const p = await point(x, y);
    await page.mouse.move(p.x, p.y, { steps: 18 });
  }
  await expect.poll(async () => (await bounds()).left).toBeLessThan(22);
  await page.waitForTimeout(450);
  expect((await bounds()).left).toBeGreaterThan(17.5);
  const ceiling = await point(150, 4);
  await page.mouse.move(ceiling.x, ceiling.y, { steps: 18 });
  await expect.poll(async () => (await bounds()).top).toBeLessThan(49);
  await page.waitForTimeout(450);
  expect((await bounds()).top).toBeGreaterThan(43.5);
  await page.mouse.up();
});

async function openPinDrawing(page) {
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
  const brick = { id: 'pin-brick', name: 'brick', sizeClass: 'small', source: 'espresso',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 30"><rect width="50" height="30"/></svg>' };
  await page.route('**/api/status', route => route.fulfill({ json: {
    roundId: 'pin-test', providers: {}, inventory: [brick],
  } }));
  await page.goto('/');
  const piece = page.locator('[data-object-id="pin-brick"]');
  await expect(piece).toBeVisible();
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'));
  await page.clock.runFor(1800);
  return piece;
}

test('the countdown appears only while holding H to pin or release', async ({ page }) => {
  const piece = await openPinDrawing(page);
  const box = await piece.locator('image').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y - 100);
  await page.clock.runFor(600);
  const countdown = page.getByRole('progressbar', { includeHidden: true });
  await expect(countdown).toBeHidden();
  await page.keyboard.down('h');
  await page.clock.runFor(500);
  await expect(countdown).toBeEmpty();
  expect(Number(await countdown.getAttribute('aria-valuenow'))).toBeGreaterThan(30);
  await expect(countdown).toBeVisible();
  await page.clock.runFor(450);
  await page.keyboard.up('h');
  await expect(countdown).toBeHidden();
  await expect(piece).toHaveAttribute('data-fixed', 'false');
  await page.keyboard.down('h');
  await page.clock.runFor(1000);
  await expect(piece).toHaveAttribute('data-fixed', 'true');
  const frozen = await piece.getAttribute('transform');
  const outline = piece.locator(':scope > g');
  await page.mouse.up();
  await page.clock.runFor(1100);
  await page.keyboard.up('h');
  expect(await piece.getAttribute('transform')).toBe(frozen);
  await expect(outline).toHaveAttribute('filter', /^url\(/);
  await page.mouse.move(x + 160, y - 170);
  await expect(outline).toHaveAttribute('filter', 'none');
  await expect(piece).toHaveAttribute('data-selected', 'true');
  await page.mouse.move(x + 60, y - 100);
  await expect(outline).toHaveAttribute('filter', /^url\(/);
  await page.mouse.move(-10, -10);
  await expect(outline).toHaveAttribute('filter', 'none');
  await expect(countdown).toBeHidden();
  await page.keyboard.down('h');
  await page.clock.runFor(950);
  await expect(piece).toHaveAttribute('data-fixed', 'true');
  await page.clock.runFor(50);
  await page.keyboard.up('h');
  await expect(piece).toHaveAttribute('data-fixed', 'false');
  await expect(outline).toHaveAttribute('filter', /^url\(/);
  await expect(countdown).toBeHidden();
  await page.clock.runFor(900);
  expect((await piece.locator('image').boundingBox()).y).toBeGreaterThan(y - box.height);
});

test.describe('pinning with touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('lifting a finger clears the pinned outline and keeps the drawing selected', async ({ page, context }) => {
    const piece = await openPinDrawing(page);
    const outline = piece.locator(':scope > g');
    const pin = page.locator('#touch-pin');
    const finger = await context.newCDPSession(page);
    const start = async locator => {
      const b = await locator.boundingBox();
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: b.x + b.width / 2, y: b.y + b.height / 2 },
      ] });
    };
    const end = () => finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await start(piece.locator('image'));
    await end();
    await expect(pin).toBeEnabled();
    await start(pin);
    await page.clock.runFor(1000);
    await end();
    await expect(piece).toHaveAttribute('data-fixed', 'true');
    await expect(outline).toHaveAttribute('filter', 'none');
    await start(piece.locator('image'));
    await expect(outline).toHaveAttribute('filter', /^url\(/);
    await end();
    await expect(outline).toHaveAttribute('filter', 'none');
    await expect(piece).toHaveAttribute('data-selected', 'true');
    await start(pin);
    await page.clock.runFor(1000);
    await end();
    await expect(piece).toHaveAttribute('data-fixed', 'false');
  });
});

test('holding R deletes only the selected drawing after one second and needs a fresh press to restart', async ({ page }) => {
  const status = await (await page.request.get('/api/status')).json();
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const response = await page.request.post('/api/objects', {
      headers: { 'X-Imagine-Round': status.roundId },
      data: { prompt: 'rock', voice: true, requestId: crypto.randomUUID() },
    });
    expect(response.ok()).toBe(true);
    ids.push((await response.json()).asset.id);
  }
  expect(ids[0]).not.toBe(ids[1]);
  const discards = [], resets = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path === '/api/objects/discard') discards.push(req.postDataJSON().objectId);
    if (path === '/api/reset') resets.push(req);
  });

  const start = new Date('2030-01-10T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 100));
  await page.goto('/');
  const game = page.locator('#game');
  const rocks = ids.map(id => game.locator('[data-object-id="' + id + '"]'));
  await expect(game.locator('[data-role="object"]')).toHaveCount(2);
  await page.clock.runFor(2500);
  async function select(rock) {
    const point = await rock.evaluate(node => {
      const p = new DOMPoint(0, 0).matrixTransform(node.getScreenCTM());
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(point.x, point.y);
    await expect(rock).toHaveAttribute('data-selected', 'true');
  }

  await select(rocks[0]);
  await page.keyboard.down('r');
  await page.clock.runFor(900);
  await page.keyboard.up('r');
  await page.clock.runFor(300);
  expect(discards).toEqual([]);
  await expect(rocks[0]).toBeVisible();

  await page.keyboard.down('r');
  await page.clock.runFor(500);
  await select(rocks[1]);
  await page.clock.runFor(2200);
  await page.keyboard.up('r');
  expect(discards).toEqual([]);
  expect(resets).toHaveLength(0);

  await page.keyboard.down('r');
  await page.clock.runFor(950);
  expect(discards).toEqual([]);
  const [discarded] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/objects/discard'),
    page.clock.runFor(100),
  ]);
  expect(discarded.ok()).toBe(true);
  expect(discarded.request().headers()['x-imagine-round']).toBe(status.roundId);
  await expect(rocks[1]).toHaveCount(0);
  // Auto-repeat and enough time for a restart cannot turn this press into a second action.
  await page.keyboard.down('r');
  await page.clock.runFor(2300);
  await page.keyboard.up('r');
  expect(discards).toEqual([ids[1]]);
  expect(resets).toHaveLength(0);

  await page.reload();
  await expect(rocks[0]).toBeVisible();
  await expect(rocks[1]).toHaveCount(0);
  await expect(game.locator('[data-selected="true"]')).toHaveCount(0);
  await page.keyboard.down('r');
  await page.clock.runFor(1900);
  expect(resets).toHaveLength(0);
  const [reset] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/reset'),
    page.clock.runFor(200),
  ]);
  await page.keyboard.up('r');
  expect(reset.ok()).toBe(true);
  expect(resets).toHaveLength(1);
  expect(discards).toEqual([ids[1]]);
});
