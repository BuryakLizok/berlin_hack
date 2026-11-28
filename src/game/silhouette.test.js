import assert from 'node:assert/strict';
import test from 'node:test';
import Matter from 'matter-js';
import { collisionShapes } from './silhouette.js';

function shapeFromPixels(size, paint) {
  const mask = Uint8Array.from({ length: size * size }, (_, i) =>
    paint(i % size, Math.floor(i / size)) ? 1 : 0,
  );
  const result = collisionShapes(mask, size, size);
  const parts = result.shapes.map((points) =>
    points.map(([x, y]) => ({ x, y })),
  );
  return {
    ...result,
    solidAt: (x, y) =>
      parts.some((part) => Matter.Vertices.contains(part, { x, y })),
  };
}

test('concave colliders leave the space above a curved bowl open', () => {
  const bowl = shapeFromPixels(80, (x, y) => {
    const radius = Math.hypot(x - 40, y - 26);
    return y >= 26 && radius <= 34 && radius >= 23;
  });
  assert.equal(bowl.geometry, 'decomposed silhouette');
  assert.ok(bowl.shapes.length > 1);
  assert.ok(bowl.solidAt(40.5, 54.5));
  assert.ok(!bowl.solidAt(40.5, 35.5));
});

test('a fully enclosed transparent opening remains passable', () => {
  const ring = shapeFromPixels(80, (x, y) => {
    const radius = Math.hypot(x - 40, y - 40);
    return radius <= 34 && radius >= 23;
  });
  assert.equal(ring.geometry, 'raster silhouette');
  assert.ok(ring.solidAt(68.5, 40.5));
  assert.ok(!ring.solidAt(40.5, 40.5));
});

test('an intricate silhouette uses bounded, labeled approximation and keeps large holes', () => {
  const grid = shapeFromPixels(192, (x, y) => {
    if (x > 60 && x < 130 && y > 60 && y < 130) return false;
    return (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0;
  });
  assert.match(grid.geometry, /approximate raster silhouette/);
  assert.ok(grid.shapes.length <= 550);
  assert.ok(grid.solidAt(28.5, 90.5));
  assert.ok(!grid.solidAt(95.5, 95.5));
});
