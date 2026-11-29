// The first name in each group is the name of its bundled drawing.
export const demoNames = [
  ['bridge', 'plank', 'wooden bridge', 'wooden plank'],
  ['fire wand', 'firewand', 'wand', 'magic wand'],
  ['trampoline'], ['torch'], ['flashlight', 'flash light'],
  ['sword'], ['rock', 'stone'], ['banana'],
];

const aliases = new Map(demoNames.flatMap(([name, ...alternates]) =>
  [name, ...alternates].map(alias => [alias, name])
));

const normalize = prompt => prompt.trim().toLowerCase().replace(/[-\s]+/g, ' ').replace(/^(?:an?|the) /, '');
const misheard = new Map([['trampling', 'trampoline'], ['fire one', 'fire wand']]);

// Minimum edits, including an adjacent letter swap. The catalog words are short.
function distance(a, b) {
  let prior;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], prior[j - 2] + 1);
    }
    prior = row;
    row = next;
  }
  return row[b.length];
}

function plausibleShortMatch(heard, target) {
  const collapse = word => word.replace(/(.)\1+/g, '$1');
  if (collapse(heard) === collapse(target) || heard === target + 's') return true;
  const consonants = word => word.replace(/[aeiou]/g, '');
  if (consonants(target).length >= 3 && consonants(heard) === consonants(target)) return true;
  const swappedAt = [...target].findIndex((letter, i) => letter !== heard[i]);
  return swappedAt >= 0 && heard === target.slice(0, swappedAt) +
    target.charAt(swappedAt + 1) + target[swappedAt] + target.slice(swappedAt + 2);
}

export function correctedDemoName(prompt) {
  const words = normalize(prompt);
  if (aliases.has(words)) return undefined;
  if (misheard.has(words)) return misheard.get(words);
  const joined = words.replaceAll(' ', '');
  if (joined.length > 16 || !/^[a-z]+$/.test(joined)) return undefined;
  let best = Infinity, result;
  for (const [alias, name] of aliases) {
    const target = alias.replaceAll(' ', '');
    if (target === joined) return name;
    // Keep extra descriptions and short, unrelated words available for custom art.
    if (alias.split(' ').length !== words.split(' ').length || target[0] !== joined[0]) continue;
    const limit = target.length >= 8 ? 2 : target.length >= 5 ? 1 : 0;
    if (!limit || Math.abs(target.length - joined.length) > limit) continue;
    if (target.length < 8 && !plausibleShortMatch(joined, target)) continue;
    const score = distance(joined, target);
    if (score > limit) continue;
    if (score < best) { best = score; result = name; }
    else if (score === best && result !== name) result = undefined;
  }
  return result;
}

export function demoName(prompt) {
  return aliases.get(normalize(prompt)) ?? correctedDemoName(prompt);
}
