// Match the classified object itself, so a bag with a trampoline print stays a bag.
export function isTrampoline(asset) {
  if (typeof asset.spring === 'boolean') return asset.spring;
  const noun = (asset.name || asset.prompt || '').split(/\s+(?:with|featuring|decorated|that)\b/i)[0].trim();
  return /\b(?:trampolines?|springboards?|bounce pads?|spring boards?)$/i.test(noun);
}

export const equipKinds = ['none', 'sword', 'throwable', 'wand'];

export function equipKind(asset) {
  if (equipKinds.includes(asset.equipKind)) return asset.equipKind;
  const noun = (asset.name || asset.prompt || '').split(/\s+(?:with|featuring|decorated|that)\b/i)[0].trim();
  if (/\b(?:swords?|longswords?|shortswords?|sab(?:er|re)s?|rapiers?|blades?)$/i.test(noun)) return 'sword';
  if (/\b(?:wands?|magic staff|wizard(?:’s|'s)? staff)$/i.test(noun)) return 'wand';
  if (/\b(?:rocks?|pebbles?|stone|stones|snowballs?|throwing balls?)$/i.test(noun)) return 'throwable';
  return 'none';
}
