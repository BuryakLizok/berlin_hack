import { equipKind, isTrampoline } from '../../shared/object-properties.js';
import { lightKind } from '../../shared/light-kind.js';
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

// Read the staff's long axis and compare its two ends in the actual vector raster.
// The gem or flame usually has a broader silhouette or brighter chromatic detail.
function wandGrip(mask, rgba, width, scale, origin) {
  const pixels = [];
  let xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = (i % width + .5) * scale - origin.x;
    const y = (Math.floor(i / width) + .5) * scale - origin.y;
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
    const high = Math.max(r, g, b), low = Math.min(r, g, b);
    const color = (high - low) * high / 65025;
    pixels.push({ x, y, color, r, g, b });
    xx += x * x;
    xy += x * y;
    yy += y * y;
  }
  const angle = .5 * Math.atan2(2 * xy, xx - yy);
  let ax = Math.cos(angle), ay = Math.sin(angle);
  // Symmetric art follows the generator convention: tip right, or up for vertical art.
  if (Math.abs(ay) > Math.abs(ax) && ay > 0) { ax = -ax; ay = -ay; }
  let min = Infinity, max = -Infinity;
  for (const p of pixels) {
    p.along = ax * p.x + ay * p.y;
    min = Math.min(min, p.along);
    max = Math.max(max, p.along);
  }
  const ends = [[], []], shaft = [];
  for (const p of pixels) {
    p.u = (p.along - min) / (max - min || 1);
    if (p.u < .3 || p.u > .7) ends[Number(p.u > .5)].push(p);
    else if (p.u > .35 && p.u < .65) shaft.push(p);
  }
  // A small crystal can be much narrower than a wrapped wooden grip. Compare
  // its palette to the middle of the shaft before using end thickness.
  function percentile(values, fraction) {
    values.sort((a, b) => a - b);
    return values[Math.floor((values.length - 1) * fraction)] || 0;
  }
  const wood = ['r', 'g', 'b'].map(k => percentile(shaft.map(p => p[k]), .55));
  const contrast = ends.map(end => percentile(end.map(p => {
    const dr = p.r - wood[0], dg = p.g - wood[1], db = p.b - wood[2];
    const hue = Math.max(dr, dg, db) - Math.min(dr, dg, db);
    return hue + .5 * Math.max(0, .21 * dr + .72 * dg + .07 * db);
  }), .85));
  const area = ends.map(end => end.reduce((sum, p) => sum + 1 + 3 * p.color, 0));
  const distinctColor = shaft.length && Math.max(...contrast) > 60 && Math.abs(contrast[0] - contrast[1]) > 36;
  const reversed = distinctColor ? contrast[0] > contrast[1] : area[0] > area[1] * 1.18;
  function pointAt(u) {
    const target = reversed ? 1 - u : u;
    const band = pixels.filter(p => Math.abs(p.u - target) <= .025);
    const samples = band.length ? band : pixels;
    const mid = samples.reduce((sum, p) => sum + (-ay * p.x + ax * p.y), 0) / samples.length;
    let closest, best = Infinity;
    for (const p of samples) {
      const distance = ((p.u - target) * (max - min)) ** 2 + (-ay * p.x + ax * p.y - mid) ** 2;
      if (distance < best) { best = distance; closest = p; }
    }
    return { x: closest.x, y: closest.y };
  }
  return { hilt: pointAt(.08), tip: pointAt(1) };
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
  // Only the collision sampler needs a small viewport. The stage keeps the
  // supplied artwork at its native vector resolution, including fine strokes.
  const sampleUrl = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(root)], {
      type: 'image/svg+xml',
    }),
  );
  try {
    const image = new Image();
    image.src = sampleUrl;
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
    const equipment = equipKind(asset);
    const weaponSpan = { sword: 80, wand: 65 }[equipment];
    const width = right - left, height = bottom - top;
    // Long, flat drawings reach both banks of the 248-unit gap with room to land.
    const bridge = asset.sizeClass === 'long' && equipment === 'none' && lightKind(asset) === 'none' &&
      !isTrampoline(asset) && width >= height * 3.2;
    const target = bridge ? 336 : weaponSpan ?? ({ small: 42, medium: 54, long: 70 }[asset.sizeClass] ?? 54);
    const scale = Math.min(target / width, (bridge ? 105 : weaponSpan ?? 46) / height);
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
    if (parts.length > 1) {
      // Matter sums moments about each strip's own center. Transfer them to
      // the shared center so a finely divided bridge balances like one object.
      const parallelAxis = parts.reduce((sum, part) => {
        const dx = part.position.x - body.position.x;
        const dy = part.position.y - body.position.y;
        return sum + part.mass * (dx * dx + dy * dy);
      }, 0);
      Body.setInertia(body, body.inertia + 4 * parallelAxis);
    }
    const origin = { ...body.position };
    return {
      body,
      url: URL.createObjectURL(
        new Blob([asset.svg], { type: 'image/svg+xml' }),
      ),
      width: w * scale,
      height: h * scale,
      origin,
      wandGrip: equipKind(asset) === 'wand' ? wandGrip(mask, data, w, scale, origin) : null,
      geometry,
      bounds: {
        x: left * scale - origin.x,
        y: top * scale - origin.y,
        width: (right - left) * scale,
        height: (bottom - top) * scale,
      },
    };
  } finally {
    URL.revokeObjectURL(sampleUrl);
  }
}
