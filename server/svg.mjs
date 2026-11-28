import { renderAsync } from '@resvg/resvg-js';
import { SaxesParser } from 'saxes';
import { GameError } from './catalog.mjs';

const tags = new Set(
  'svg g defs linearGradient radialGradient stop clipPath path rect circle ellipse polygon polyline line'.split(
    ' ',
  ),
);
const geometry = new Set(
  'd points x y x1 y1 x2 y2 width height rx ry cx cy r fx fy gradientTransform gradientUnits offset viewBox transform preserveAspectRatio'.split(
    ' ',
  ),
);
const paint = new Set('fill stroke stop-color clip-path'.split(' '));
const presentation = new Set(
  'fill-rule clip-rule fill-opacity stroke-opacity opacity stop-opacity stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-miterlimit'.split(
    ' ',
  ),
);
const escaped = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function attribute(name, value) {
  if (name === 'id' && /^[\w-]+$/.test(value)) return true;
  if (geometry.has(name)) return /^[a-zA-Z\d .,()+%\-\s]+$/.test(value);
  if (presentation.has(name)) return /^[a-zA-Z\d .,%\-]+$/.test(value);
  return (
    paint.has(name) &&
    /^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d., %]+\)|url\(#[\w-]+\))$/i.test(value)
  );
}

function normalizeViewport(values, invalid) {
  const length = (text) => {
    const match = /^([+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?:px)?$/i.exec(
      text ?? '',
    );
    return match ? Number(match[1]) : NaN;
  };
  const box = values.viewBox
    ? values.viewBox
        .trim()
        .split(/[\s,]+/)
        .map(Number)
    : [0, 0, length(values.width), length(values.height)];
  if (
    box.length !== 4 ||
    !box.every(Number.isFinite) ||
    box.slice(2).some((n) => n < 1 || n > 16384) ||
    Math.max(box[2], box[3]) / Math.min(box[2], box[3]) > 96
  )
    throw invalid();
  values.viewBox = box.join(' ');
  values.width = String(box[2]);
  values.height = String(box[3]);
  return box[2] >= box[3] ? 'width' : 'height';
}

// Rebuild the document from drawing primitives. Unknown subtrees contribute no markup.
export async function cleanSvg(input) {
  const invalid = () =>
    new GameError(
      502,
      'Espresso returned an unsupported drawing. Try another object or a prepared sketch.',
    );
  if (typeof input !== 'string' || input.length > 1_200_000) throw invalid();
  const svg = input
    .trim()
    .replace(/^\x60{3}(?:svg|xml)?\s*/i, '')
    .replace(/\s*\x60{3}$/, '');
  const parser = new SaxesParser();
  const stack = [];
  const parts = [];
  let fitAxis;
  let shapes = 0;
  let elements = 0;
  parser.on('doctype', () => {
    throw invalid();
  });
  parser.on('opentag', (node) => {
    if (
      ++elements > 16000 ||
      stack.length > 64 ||
      (!stack.length && node.name !== 'svg')
    )
      throw invalid();
    const root = !stack.length;
    const include = tags.has(node.name) && (root || stack.at(-1));
    stack.push(include);
    if (!include) return;
    const values = { ...node.attributes };
    for (const declaration of (values.style || '').split(';')) {
      const [key, value] = declaration.split(':');
      if (key && value) values[key.trim()] = value.trim();
    }
    if (root) fitAxis = normalizeViewport(values, invalid);
    const attrs = Object.entries(values).filter(([key, value]) =>
      attribute(key, value),
    );
    if (root) attrs.push(['xmlns', 'http://www.w3.org/2000/svg']);
    if (
      [
        'path',
        'rect',
        'circle',
        'ellipse',
        'polygon',
        'polyline',
        'line',
      ].includes(node.name)
    )
      shapes++;
    parts.push(
      '<' +
        node.name +
        attrs
          .map(([key, value]) => ' ' + key + '="' + escaped(value) + '"')
          .join('') +
        '>',
    );
  });
  parser.on('closetag', (node) => {
    if (stack.pop()) parts.push('</' + node.name + '>');
  });
  try {
    parser.write(svg).close();
  } catch {
    throw invalid();
  }
  if (!shapes) throw invalid();
  const cleaned = parts.join('');
  try {
    const rendered = await renderAsync(cleaned, {
      fitTo: { mode: fitAxis, value: 192 },
      font: { loadSystemFonts: false },
    });
    if (rendered.width > 192 || rendered.height > 192) throw invalid();
    const pixels = rendered.pixels;
    let visible = 0;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] >= 85 && ++visible >= 4) return cleaned;
    }
  } catch {
    throw invalid();
  }
  throw invalid();
}
