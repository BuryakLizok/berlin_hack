export class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const paper = (width, height, shapes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><g stroke="#332d32" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${shapes}</g></svg>`;

const drawings = [
  {
    name: 'Baguette',
    category: 'food',
    material: 'bread',
    sizeClass: 'long',
    pattern: /\b(baguette|loaf|bread)\b/i,
    svg: paper(
      280,
      48,
      `<path fill="#e8a24c" d="M4 33Q8 13 48 10Q143 2 246 6Q275 7 276 21Q275 34 243 38L40 44Q8 45 4 33Z"/><path fill="#f8cc7c" stroke="none" d="M10 29Q28 13 59 13L241 9Q266 9 270 18Q238 13 197 16L46 22Q22 24 10 29Z"/><path fill="none" stroke="#b76a39" stroke-width="3" d="M54 13q-12 6-16 16m60-18q-14 8-18 17m61-19q-14 8-19 18m62-20q-16 9-20 18m62-18q-15 8-20 17"/> `,
    ),
  },
  {
    name: 'Banana',
    category: 'food',
    material: 'fruit',
    sizeClass: 'medium',
    pattern: /\bbanana\b/i,
    svg: paper(
      212,
      92,
      `<path fill="#ffda53" d="M7 32l8-8q12 14 26 22q66 35 125-8q20-13 29-31l8-4 4 5-5 8q-14 43-46 61Q88 109 34 66Q17 53 7 32Z"/><path fill="none" stroke="#d49335" d="M27 44q71 77 155-8"/><path fill="#89714a" d="m195 8 7-5 4 5-7 10-6-3Z"/><path fill="#77563d" d="m6 30 6-5 4 6-6 5Z"/>`,
    ),
  },
  {
    name: 'Guitar',
    category: 'instrument',
    material: 'wood',
    sizeClass: 'long',
    pattern: /\bguitar\b/i,
    svg: paper(
      256,
      96,
      `<path fill="#d88b4d" d="M4 47Q3 22 24 9Q42-1 58 11Q67 20 78 17Q100 12 107 30L110 38 211 32 222 25 250 23 252 38 229 44 214 43 108 52Q104 65 95 70Q84 75 75 69Q65 65 58 77Q44 99 23 89Q5 82 4 47Z"/><path fill="#74493a" d="m89 40 128-8 2 9-129 10Z"/><ellipse fill="#412f31" cx="65" cy="47" rx="11" ry="13"/><path fill="#533f37" d="m36 41 5-1 2 19-6 1Z"/><path fill="none" stroke="#f8d999" stroke-width="1.5" d="M40 47l182-12M40 51l183-13"/>`,
    ),
  },
  {
    name: 'Plank',
    category: 'tool',
    material: 'wood',
    sizeClass: 'long',
    pattern: /\b(plank|board|beam)\b/i,
    svg: paper(
      240,
      33,
      `<path fill="#cc965e" d="m3 8 230-5 4 21-232 6Z"/><path fill="none" stroke="#9b693f" d="m14 15 81-2m18 6 94-3m-37-6 49-1"/>`,
    ),
  },
  {
    name: 'Pencil',
    category: 'tool',
    material: 'wood',
    sizeClass: 'long',
    pattern: /\bpencil\b/i,
    svg: paper(
      248,
      22,
      `<path fill="#f0b958" d="M3 11l23-9h211q9 0 9 9t-9 9H26Z"/><path fill="#f5dec0" d="m3 11 23-9v18Z"/><path fill="#463b3e" d="m3 11 7-3v6Z"/><path fill="#ea959b" d="M220 2h16q10 0 10 9t-10 9h-16Z"/><path fill="none" stroke="#ca8d3b" d="M31 9h183"/>`,
    ),
  },
];

export const costs = { small: 1, medium: 2, long: 3 };
export const categories = [
  'food',
  'tool',
  'instrument',
  'household',
  'toy',
  'other',
];
export const materials = [
  'bread',
  'fruit',
  'wood',
  'metal',
  'rubber',
  'plastic',
  'fabric',
  'stone',
  'other',
];
export const findPrepared = (prompt) =>
  drawings.find((drawing) => drawing.pattern.test(prompt));

export function localSpec(prompt, prepared) {
  const drawing = findPrepared(prompt);
  if (prepared && !drawing) {
    throw new GameError(
      422,
      'The prepared sketchbook has a baguette, banana, guitar, plank and pencil. Pick one to play.',
    );
  }
  if (drawing) {
    const { name, category, material, sizeClass } = drawing;
    return { name, category, material, sizeClass, interpreter: 'local' };
  }
  return {
    name: prompt,
    category: 'other',
    material: 'other',
    sizeClass: 'medium',
    interpreter: 'local',
  };
}

export function validatePrompt(value) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > 100 ||
    /[\x00-\x1f<>]/.test(value)
  ) {
    throw new GameError(400, 'Describe one object in 1–100 characters.');
  }
  return value.trim().replace(/\s+/g, ' ');
}
