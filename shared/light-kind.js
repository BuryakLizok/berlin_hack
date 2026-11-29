export const lightKinds = ['none', 'torch', 'flashlight'];

export function lightKind(asset) {
  if (lightKinds.includes(asset.lightKind)) return asset.lightKind;
  // Legacy inventory and offline interpretation only have the object's name.
  const noun = (asset.name || asset.prompt || '').split(/\s+(?:with|featuring|decorated|that)\b/i)[0].trim();
  if (/\b(?:flash[ -]?lights?|(?:LED|electric|battery[- ]powered) torch(?:es)?)$/i.test(noun))
    return 'flashlight';
  if (/\btorch(?:es)?$/i.test(noun))
    return /\b(?:flash[ -]?light|LED|battery[- ]powered|electric)\b/i.test(asset.prompt || '') ? 'flashlight' : 'torch';
  return 'none';
}
