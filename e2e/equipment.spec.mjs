import { test, expect } from '@playwright/test';

const drawing = (id, name, equipKind, sizeClass, viewBox, art) => ({
  id,
  name,
  equipKind,
  sizeClass,
  source: 'espresso',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${art}</svg>`,
});
const sword = drawing(
  'blade',
  'Bronze sword',
  'sword',
  'long',
  '0 0 100 16',
  '<path d="M0 7h12V1h4v5h70l13 3-13 3H16v4h-4v-5H0Z" fill="#daa963"/>',
);
const stone = drawing(
  'rock',
  'River stone',
  'throwable',
  'small',
  '0 0 38 30',
  '<path d="M1 19 10 5l13-3 12 8 2 14-14 5-19-3Z" fill="#859597"/>',
);
const wand = drawing(
  'rod',
  'Wand',
  'wand',
  'medium',
  '0 0 60 16',
  '<path d="M7 7h52v3H7z" fill="#785238"/><path d="M0 8 7 0l8 8-8 8z" fill="#ff984b"/>',
);
const crate = drawing(
  'box',
  'Crate',
  'none',
  'small',
  '0 0 40 40',
  '<rect width="40" height="40" fill="#a27858"/>',
);

async function openWith(page, inventory) {
  await page.route('**/api/status', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), inventory },
    });
  });
  await page.clock.install();
  await page.goto('/');
  await expect(page.locator('#mic')).not.toHaveAttribute('data-state', 'loading');
  await page.clock.runFor(1650);
  for (const asset of inventory) {
    const drawing = piece(page, asset);
    for (let i = 0; i < 40 && (await location(drawing)).y < 235; i++)
      await page.clock.runFor(80);
    expect((await location(drawing)).y).toBeGreaterThan(235);
  }
  await page.clock.runFor(200);
}

function piece(page, asset) {
  return page.locator(`[data-object-id="${asset.id}"]`);
}
function location(node) {
  return node.evaluate((el) => {
    const m = el.transform.baseVal.getItem(0).matrix;
    return { x: m.e, y: m.f };
  });
}
async function equip(page, asset) {
  await page.keyboard.down('ArrowRight');
  for (let i = 0; i < 95; i++) {
    if (await page.locator('#game').getAttribute('data-nearby') === asset.id) break;
    await page.clock.runFor(16);
  }
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('e');
  await expect(piece(page, asset)).toHaveAttribute('data-carried', 'true');
  await page.clock.runFor(120);
}

async function impact(page, kind) {
  const mark = page.locator(
    `[data-role="equipment-impact"][data-hit="${kind}"]`,
  );
  for (let i = 0; i < 135 && !(await mark.count()); i++)
    await page.clock.runFor(16);
  await expect(mark.first()).toBeAttached();
}

test('F swings the equipped sword around the grip and returns it to rest', async ({
  page,
}) => {
  await openWith(page, [sword]);
  await equip(page, sword);
  await expect(page.locator('[data-role="equipment-action"]')).toBeHidden();
  const art = piece(page, sword).locator('image');
  await page.keyboard.press('f');
  await page.clock.runFor(95);
  await expect(art).toHaveAttribute('transform', /^rotate\(-?\d/);
  const windup = await art.getAttribute('transform');
  await page.clock.runFor(120);
  expect(await art.getAttribute('transform')).not.toEqual(windup);
  await impact(page, 'terrain');
  const strike = await location(
    page.locator('[data-role="equipment-impact"]').first(),
  );
  expect(strike.y).toBeCloseTo(299, 0);
  await page.clock.runFor(350);
  expect(await art.getAttribute('transform')).toBeNull();
  await expect(piece(page, sword)).toHaveAttribute('data-carried', 'true');
  await page.keyboard.press('f');
  await expect(page.locator('[data-role="sword-swing"]')).toBeAttached();
  await page.keyboard.press('q');
  await page.clock.runFor(35);
  await expect(page.locator('[data-role="equipment-action"]')).toBeHidden();
});

test('throwing releases the stone and gravity brings it down after its arc', async ({
  page,
}) => {
  await openWith(page, [stone]);
  await equip(page, stone);
  await page.keyboard.down('ArrowLeft');
  await page.clock.runFor(90);
  await page.keyboard.up('ArrowLeft');
  const rock = piece(page, stone),
    start = await location(rock);
  await page.keyboard.press('f');
  await expect(rock).toHaveAttribute('data-carried', 'false');
  await page.clock.runFor(200);
  const up = await location(rock);
  expect(up.x).toBeLessThan(start.x - 25);
  expect(up.y).toBeLessThan(start.y - 15);
  let down = up;
  for (let i = 0; i < 16 && down.y <= up.y + 25; i++) {
    await page.clock.runFor(55);
    down = await location(rock);
  }
  expect(down.y).toBeGreaterThan(up.y + 25);
  expect(down.x).toBeLessThan(start.x);
  await expect(page.locator('#game')).toHaveAttribute('data-carried', '');
  await page.clock.runFor(800);
  await page.keyboard.down('ArrowLeft');
  for (let i = 0; i < 95; i++) {
    if (await page.locator('#game').getAttribute('data-nearby') === stone.id) break;
    await page.clock.runFor(16);
  }
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('e');
  await expect(rock).toHaveAttribute('data-carried', 'true');
  await page.keyboard.press('f');
  await expect(rock).toHaveAttribute('data-carried', 'false');
});

test('the upright wand switches hands and casts from its tip in either direction', async ({ page }) => {
  await openWith(page, [wand]);
  await equip(page, wand);
  for (const direction of [-1, 1]) {
    const key = direction < 0 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(key);
    await page.clock.runFor(100);
    await page.keyboard.up(key);
    // This fixture has the enchanted crystal on the LEFT of the source SVG.
    const ends = await piece(page, wand).locator('image').evaluate(image => {
      const box = image.getBBox();
      const transform = image.ownerSVGElement.getScreenCTM().inverse().multiply(image.getScreenCTM());
      const point = x => new DOMPoint(box.x + x * box.width, box.y + box.height / 2).matrixTransform(transform);
      const gem = point(.025), handle = point(.95);
      return { x: handle.x, gemY: gem.y, handleY: handle.y };
    });
    expect(ends.gemY).toBeLessThan(ends.handleY - 25);
    const actor = await location(page.locator('[data-role="milo"]'));
    expect((ends.x - actor.x) * direction).toBeGreaterThan(3);
    await page.evaluate(() => {
      window.launchPoint = null;
      const observer = new MutationObserver(() => {
        const shot = document.querySelector('[data-role="fireball"]');
        if (!shot) return;
        const image = document.querySelector('[data-object-id="rod"] image');
        const box = image.getBBox();
        const transform = image.ownerSVGElement.getScreenCTM().inverse().multiply(image.getScreenCTM());
        const gem = new DOMPoint(box.x, box.y + box.height / 2).matrixTransform(transform);
        const matrix = shot.transform.baseVal.getItem(0).matrix;
        window.launchPoint = { x: matrix.e, y: matrix.f, gemX: gem.x, gemY: gem.y, tilt: image.transform.baseVal.getItem(0).angle };
        observer.disconnect();
      });
      observer.observe(document.querySelector('#game'), { subtree: true, childList: true });
    });
    await page.keyboard.press('f');
    const shot = page.locator('[data-role="fireball"]').last();
    for (let i = 0; i < 14 && !(await shot.count()); i++) await page.clock.runFor(16);
    await expect(shot).toBeAttached();
    const from = await page.evaluate(() => window.launchPoint);
    expect(from.tilt * direction).toBeCloseTo(10, 1);
    expect(Math.hypot(from.x - from.gemX, from.y - from.gemY)).toBeLessThan(9);
    await page.clock.runFor(92);
    const next = await location(shot);
    expect((next.x - from.x) * direction).toBeGreaterThan(16);
    const risePerUnit = (from.y - next.y) / Math.abs(next.x - from.x);
    expect(risePerUnit).toBeCloseTo(Math.tan(4 * Math.PI / 180), 3);
    for (let i = 0; i < 140 && (await shot.count()); i++) await page.clock.runFor(20);
    await expect(shot).toHaveCount(0);
    await page.clock.runFor(360);
    await expect(piece(page, wand)).toHaveAttribute('data-carried', 'true');
  }
});

test('the wand’s glowing crystal and embers follow the drawing on the ground, in hand and after a cast', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWith(page, [wand]);
  const held = piece(page, wand);
  const tip = page.locator('[data-light="wand"] [data-role="wand-tip"]');
  const embers = page.locator('[data-role="wand-embers"]');
  async function crystalDistance() {
    return held.locator('image').evaluate(image => {
      const root = image.ownerSVGElement.getScreenCTM().inverse();
      const box = image.getBBox();
      const gem = new DOMPoint(box.x + .05 * box.width, box.y + box.height / 2)
        .matrixTransform(root.multiply(image.getScreenCTM()));
      const glow = document.querySelector('[data-light="wand"] [data-role="wand-tip"]');
      const point = new DOMPoint(0, 0).matrixTransform(root.multiply(glow.getScreenCTM()));
      return Math.hypot(point.x - gem.x, point.y - gem.y);
    });
  }
  await expect(tip).toBeVisible();
  expect(await crystalDistance()).toBeLessThan(9);
  await expect(embers).toBeVisible();
  const emberTravel = await embers.evaluate(node => {
    const animation = node.getAnimations({ subtree: true }).find(a => a.playState === 'running');
    if (!animation) return 0;
    const { delay, duration } = animation.effect.getTiming();
    const positionAt = progress => {
      animation.currentTime = delay + progress * duration;
      return new DOMMatrixReadOnly(getComputedStyle(animation.effect.target).transform);
    };
    const start = positionAt(.2), end = positionAt(.75);
    return Math.hypot(end.e - start.e, end.f - start.f);
  });
  expect(emberTravel).toBeGreaterThan(2);
  await equip(page, wand);
  for (const key of ['ArrowRight', 'ArrowLeft']) {
    await page.keyboard.down(key);
    await page.clock.runFor(160);
    await page.keyboard.up(key);
    expect(await crystalDistance()).toBeLessThan(9);
  }
  await page.keyboard.press('f');
  const shot = page.locator('[data-role="fireball"]');
  for (let i = 0; i < 15 && !(await shot.count()); i++) await page.clock.runFor(16);
  await expect(shot.locator('[data-role="fireball-glow"]')).toBeVisible();
  expect(await crystalDistance()).toBeLessThan(9);
  const origin = await location(shot);
  await page.clock.runFor(100);
  const bolt = await location(shot);
  const trail = page.locator('[data-role="particles"] use[data-kind="ember"]');
  const marks = await trail.evaluateAll(nodes => nodes.map(node => {
    const matrix = node.transform.baseVal.getItem(0).matrix;
    return { x: matrix.e, y: matrix.f };
  }));
  const flight = Math.hypot(bolt.x - origin.x, bolt.y - origin.y);
  expect(flight).toBeGreaterThan(12);
  expect(marks.some(mark => Math.hypot(mark.x - origin.x, mark.y - origin.y) +
    Math.hypot(mark.x - bolt.x, mark.y - bolt.y) < flight + 6)).toBe(true);
  await page.clock.runFor(400);
  await page.keyboard.press('q');
  await page.clock.runFor(320);
  await expect(held).toHaveAttribute('data-carried', 'false');
  expect(await crystalDistance()).toBeLessThan(9);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(120);
  await expect(tip).toBeVisible();
  await expect(embers).toBeHidden();
});

test('the grip stays below a small cyan crystal even when the wooden handle is wider', async ({ page }) => {
  const staff = drawing('wide-grip', 'Sapphire wand', 'wand', 'medium', '0 0 100 20',
    '<path fill="#6d452a" d="M0 1h22v7h71v5H22v6H0Z"/><path fill="#4efaff" d="m89 10 6-6 5 6-5 6z"/>');
  await openWith(page, [staff]);
  await equip(page, staff);
  const height = await piece(page, staff).locator('image').evaluate(image => {
    const box = image.getBBox(), m = image.getScreenCTM();
    const at = u => new DOMPoint(box.x + u * box.width, box.y + box.height / 2).matrixTransform(m).y;
    return at(.08) - at(.95);
  });
  expect(height).toBeGreaterThan(25);
});

test('a fireball collides with and moves a drawn object', async ({ page }) => {
  await openWith(page, [wand, crate]);
  const box = piece(page, crate),
    initial = await location(box);
  const world = (x, y) =>
    page.locator('#game > svg').evaluate(
      (svg, pt) => {
        const p = new DOMPoint(...pt).matrixTransform(svg.getScreenCTM());
        return { x: p.x, y: p.y };
      },
      [x, y],
    );
  const take = await world(initial.x, initial.y),
    up = await world(initial.x, 200),
    over = await world(305, 200),
    place = await world(305, 265);
  await page.mouse.move(take.x, take.y);
  await page.mouse.down();
  for (const p of [up, over, place]) {
    await page.mouse.move(p.x, p.y, { steps: 8 });
    await page.clock.runFor(400);
  }
  // Set the crate down only after the grab point has stopped moving.
  for (let i = 0; i < 25; i++) {
    const a = await location(box);
    await page.clock.runFor(80);
    const b = await location(box);
    if (Math.abs(b.x - 305) < 2 && Math.hypot(b.x - a.x, b.y - a.y) < .3) break;
  }
  await page.mouse.up();
  await page.clock.runFor(750);
  await equip(page, wand);
  const before = await location(box);
  expect(before.x).toBeGreaterThan(275);
  expect(before.x).toBeLessThan(340);
  expect(before.y).toBeLessThan(299);
  await page.keyboard.press('f');
  await impact(page, 'drawing');
  await page.clock.runFor(130);
  expect((await location(box)).x).toBeGreaterThan(before.x + 2);
});

for (const asset of [wand, stone]) {
  test(`F aims the ${asset.equipKind} at a point above and behind Vesper`, async ({ page }) => {
    await openWith(page, [asset]);
    await equip(page, asset);
    const held = piece(page, asset);
    const origin = await location(held);
    const aim = { x: Math.max(45, origin.x - 86), y: origin.y - 95 };
    const screen = await page.locator('#game > svg').evaluate((root, p) => {
      const pt = new DOMPoint(p.x, p.y).matrixTransform(root.getScreenCTM());
      return { x: pt.x, y: pt.y };
    }, aim);
    await page.mouse.move(screen.x, screen.y);
    await page.keyboard.press('f');
    const projectile = asset === wand ? page.locator('[data-role="fireball"]') : held;
    let closest = Infinity;
    for (let i = 0; i < 55; i++) {
      await page.clock.runFor(16);
      if (!(await projectile.count())) continue;
      const pos = await location(projectile);
      closest = Math.min(closest, Math.hypot(pos.x - aim.x, pos.y - aim.y));
      if (closest < 7) break;
    }
    expect(closest).toBeLessThan(10);
  });
}
