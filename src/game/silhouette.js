import Matter from 'matter-js';
import decomp from 'poly-decomp';

const { Body, Vertices } = Matter;
const RASTER_SIZE = 192;
const MAX_EDGES = 5500;
const MIN_ALPHA = 85;
const MAX_RECTANGLES = 550;

function svgRasterSize(root) {
  const box = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  const width =
    box?.length === 4 ? box[2] : parseFloat(root.getAttribute('width'));
  const height =
    box?.length === 4 ? box[3] : parseFloat(root.getAttribute('height'));
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) {
    throw new Error('This drawing has no usable dimensions.');
  }
  const ratio = RASTER_SIZE / Math.max(width, height);
  return [
    Math.max(2, Math.round(width * ratio)),
    Math.max(2, Math.round(height * ratio)),
  ];
}

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const factor = Math.min(
    1,
    Math.max(
      0,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(p[0] - a[0] - factor * dx, p[1] - a[1] - factor * dy);
}

// Reduce a pixel staircase to its visible corners before convex decomposition.
function simplify(points) {
  if (points.length < 3) return points;
  let max = 0.9,
    split = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distanceToSegment(points[i], points[0], points.at(-1));
    if (distance > max) {
      max = distance;
      split = i;
    }
  }
  if (!split) return [points[0], points.at(-1)];
  return [
    ...simplify(points.slice(0, split + 1)).slice(0, -1),
    ...simplify(points.slice(split)),
  ];
}

function signedArea(loop) {
  let area = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i],
      b = loop[(i + 1) % loop.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function trace(mask, w, h) {
  const stride = w + 1;
  const next = new Map();
  function edge(x1, y1, x2, y2) {
    const start = y1 * stride + x1;
    if (!next.has(start)) next.set(start, []);
    next.get(start).push(y2 * stride + x2);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      if (y === 0 || !mask[i - w]) edge(x, y, x + 1, y);
      if (x === w - 1 || !mask[i + 1]) edge(x + 1, y, x + 1, y + 1);
      if (y === h - 1 || !mask[i + w]) edge(x + 1, y + 1, x, y + 1);
      if (x === 0 || !mask[i - 1]) edge(x, y + 1, x, y);
    }
  }
  if (next.size > MAX_EDGES) return null;
  const chunks = [];
  while (next.size) {
    const start = next.keys().next().value;
    let cursor = start;
    const loop = [];
    do {
      loop.push([cursor % stride, Math.floor(cursor / stride)]);
      const adjacent = next.get(cursor);
      // A diagonal pixel junction or an open contour needs the raster fallback.
      if (adjacent?.length !== 1) return null;
      next.delete(cursor);
      cursor = adjacent[0];
    } while (cursor !== start);
    const area = signedArea(loop);
    // Decomposition cannot represent holes. Scanline strips retain these openings.
    if (area < -3) return null;
    if (area <= 2) continue;
    const simple = simplify([...loop, loop[0]]).slice(0, -1);
    if (simple.length < 3) continue;
    if (simple.length > 120 || !decomp.isSimple(simple)) return null;
    decomp.makeCCW(simple);
    chunks.push(...decomp.quickDecomp(simple));
    if (chunks.length > 96) return null;
  }
  return chunks;
}

// Run lengths share rectangles across columns, preserving transparent cutouts.
function rasterRectangles(mask, w, h) {
  const rectangles = [];
  let active = new Map();
  for (let x = 0; x < w; x++) {
    const current = new Map();
    for (let y = 0; y < h; y++) {
      if (!mask[y * w + x]) continue;
      const top = y;
      while (y + 1 < h && mask[(y + 1) * w + x]) y++;
      const key = top * (h + 1) + y;
      const rect = active.get(key) || { x, top, right: x, bottom: y + 1 };
      rect.right = x + 1;
      if (!active.has(key)) {
        rectangles.push(rect);
        if (rectangles.length > MAX_RECTANGLES) return null;
      }
      current.set(key, rect);
    }
    active = current;
  }
  return rectangles.map((r) => [
    [r.x, r.top],
    [r.right, r.top],
    [r.right, r.bottom],
    [r.x, r.bottom],
  ]);
}

// Reduce resolution only if the full mask exceeds the simulation budget. Measure
// coverage from the original pixels on every pass to preserve narrow openings.
function approximateRaster(mask, width, height) {
  // A 192px image has at most 144 cells on the final 16px pass.
  for (let cell = 2; cell <= 16; cell *= 2) {
    const cols = Math.ceil(width / cell),
      rows = Math.ceil(height / cell);
    const coverage = new Float32Array(cols * rows);
    let maximum = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x1 = col * cell,
          y1 = row * cell;
        const x2 = Math.min(width, x1 + cell),
          y2 = Math.min(height, y1 + cell);
        let count = 0;
        for (let y = y1; y < y2; y++) {
          for (let x = x1; x < x2; x++) count += mask[y * width + x];
        }
        const fraction = count / ((x2 - x1) * (y2 - y1));
        coverage[row * cols + col] = fraction;
        maximum = Math.max(maximum, fraction);
      }
    }
    const threshold = Math.min(0.5, maximum);
    const coarse = Uint8Array.from(coverage, (value) =>
      value > 0 && value + 1e-7 >= threshold ? 1 : 0,
    );
    const rectangles = rasterRectangles(coarse, cols, rows);
    if (rectangles?.length)
      return {
        shapes: rectangles.map((shape) =>
          shape.map(([x, y]) => [
            Math.min(x * cell, width),
            Math.min(y * cell, height),
          ]),
        ),
        geometry: 'approximate raster silhouette (' + cell + ' px cells)',
      };
  }
  throw new Error('The drawing has no visible silhouette.');
}

export function collisionShapes(mask, width, height) {
  const outline = trace(mask, width, height);
  if (outline?.length)
    return { shapes: outline, geometry: 'decomposed silhouette' };
  const rectangles = rasterRectangles(mask, width, height);
  if (rectangles?.length)
    return { shapes: rectangles, geometry: 'raster silhouette' };
  return approximateRaster(mask, width, height);
}

export async function makeModule(asset) {
  const root = new DOMParser().parseFromString(
    asset.svg,
    'image/svg+xml',
  ).documentElement;
  if (root.localName !== 'svg')
    throw new Error('This drawing could not be read.');
  const [w, h] = svgRasterSize(root);
  root.setAttribute('width', String(w));
  root.setAttribute('height', String(h));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(root)], {
      type: 'image/svg+xml',
    }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const mask = new Uint8Array(w * h);
    let left = w,
      top = h,
      right = -1,
      bottom = -1;
    for (let i = 0; i < mask.length; i++) {
      if (data[4 * i + 3] < MIN_ALPHA) continue;
      mask[i] = 1;
      const x = i % w,
        y = Math.floor(i / w);
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
    if (right <= left || bottom <= top)
      throw new Error('The drawing has no visible silhouette.');
    const { shapes, geometry } = collisionShapes(mask, w, h);
    const target =
      { small: 150, medium: 272, long: 355 }[asset.sizeClass] || 272;
    const scale = Math.min(target / (right - left), 164 / (bottom - top));
    const options = {
      density: 0.0038,
      friction: 0.83,
      frictionStatic: 1.4,
      frictionAir: 0.008,
      restitution: 0.01,
    };
    const parts = shapes.map((shape) => {
      const vertices = shape.map(([x, y]) => ({ x: x * scale, y: y * scale }));
      return Body.create({
        ...options,
        vertices,
        position: Vertices.centre(vertices),
      });
    });
    const body =
      parts.length === 1 ? parts[0] : Body.create({ ...options, parts });
    const origin = { ...body.position };
    return {
      body,
      url,
      width: w * scale,
      height: h * scale,
      origin,
      geometry,
      bounds: {
        x: left * scale - origin.x,
        y: top * scale - origin.y,
        width: (right - left) * scale,
        height: (bottom - top) * scale,
      },
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}
