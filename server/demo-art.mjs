import { demoName, demoNames } from '../shared/demo-names.js';
import { readFileSync } from 'node:fs';
import { localSpec } from './catalog.mjs';
import { equipKind, isTrampoline } from '../shared/object-properties.js';
import { lightKind } from '../shared/light-kind.js';

// Match the whole object label so descriptions such as "a blue banana" get new art.
const names = new Map();
const illustratedLocally = new Set(['bridge', 'torch', 'flashlight']);
for (const [name] of demoNames) {
  const filename = name.replaceAll(' ', '-') + '.svg';
  const svg = readFileSync(new URL('./demo-art/' + filename, import.meta.url), 'utf8').trim();
  const spec = { ...localSpec(name, false), name, equipKind: equipKind({ name }),
    spring: isTrampoline({ name }), lightKind: lightKind({ name }) };
  const local = illustratedLocally.has(name);
  const asset = { spec, source: local ? 'prepared-demo' : 'espresso-demo', drawing: { svg, model: local ? null : 'espresso' } };
  names.set(name, asset);
}

export function demoArt(prompt) {
  return names.get(demoName(prompt));
}
