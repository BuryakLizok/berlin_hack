import test from 'node:test';
import assert from 'node:assert/strict';
import { demoName } from './demo-names.js';
import { voiceIntent } from '../server/voice-intent.mjs';

test('spoken near matches resolve to the saved item before generation', async () => {
  for (const [heard, name] of [['trampling','trampoline'], ['bananna','banana'], ['flashligt','flashlight'], ['brigde','bridge']]) {
    assert.equal(demoName(heard), name);
    for (const phrase of [heard, 'spawn a ' + heard])
      assert.deepEqual(await voiceIntent(phrase), { intent: 'summon', prompt: name });
  }
  for (const name of ['blue trampoline','purple watering can','clock','fork','rocket','banana peel','plane','plant','stove','touch','bride'])
    assert.equal(demoName(name), undefined);
  assert.deepEqual(await voiceIntent("don't spawn trampling"), { intent: 'ignore' });
});
