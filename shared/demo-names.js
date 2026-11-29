// Only exact object names and these aliases use bundled artwork.
export const demoNames = [
  ['bridge', 'plank', 'wooden bridge', 'wooden plank'],
  ['fire wand', 'firewand', 'wand', 'magic wand'],
  ['trampoline'], ['torch'], ['flashlight', 'flash light'],
  ['sword'], ['rock', 'stone'], ['banana'],
];

const aliases = new Map(demoNames.flatMap(([name, ...alternates]) =>
  [name, ...alternates].map(alias => [alias, name])
));

export function demoName(prompt) {
  return aliases.get(prompt.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(?:an?|the) /, ''));
}
