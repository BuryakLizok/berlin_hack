import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameAudio } from './game-audio.js';

test('game effects share one ducked output and stay silent before unlocking or while away', () => {
  const played = [];
  const master = {gain: {value: 1, setTargetAtTime(value) { this.value = value; }}, connect() {}};
  const context = {
    state: 'suspended', sampleRate: 24000, currentTime: 0,
    createGain: () => master,
    createBuffer(_channels, frames) {
      const samples = new Float32Array(frames);
      return {getChannelData: () => samples};
    },
    createBufferSource: () => ({
      playbackRate: {value: 1},
      connect(target) { assert.equal(target, master); },
      disconnect() {},
      start() { played.push(this); },
      stop() { this.stopped = true; this.onended(); },
    }),
  };
  const audio = createGameAudio();
  audio.play('step'); audio.unlock(context);
  assert.equal(played.length, 0);
  context.state = 'running';
  audio.duck(true); audio.unlock(context); audio.unlock(context);
  assert.equal(played.length, 1);
  const subdued = master.gain.value;
  audio.duck(false);
  assert.ok(subdued < master.gain.value / 2);
  for (const cue of ['respawn', 'summon', 'step', 'jump', 'land', 'fire', 'swing', 'throw', 'impact']) {
    const count = played.length;
    audio.play(cue);
    assert.equal(played.length, count + 1, cue);
  }
  for (const voice of played) {
    const peak = voice.buffer.getChannelData(0).reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    assert.ok(peak > .005 && peak < .45);
  }
  audio.play('impact');
  assert.equal(played.length, 10, 'simultaneous weapon impacts share a sound');
  audio.setAway(true);
  assert.ok(played.every(s => s.stopped));
  audio.play('step');
  assert.equal(played.length, 10);
  audio.setAway(false); audio.play('step');
  assert.equal(played.length, 11);
  assert.equal(played.at(-1).buffer, played[3].buffer, 'footstep samples are reused');
  assert.notEqual(played.at(-1).playbackRate.value, played[3].playbackRate.value);
});

test('rift bass follows the item deadline, releases at appearance and cancels on hide', () => {
  const audio = createGameAudio();
  const sources = [];
  const param = () => ({
    events: [],
    setValueAtTime(value, at) { this.events.push({type: 'set', value, at}); },
    linearRampToValueAtTime(value, at) { this.events.push({type: 'linear', value, at}); },
    exponentialRampToValueAtTime(value, at) { this.events.push({type: 'exponential', value, at}); },
    cancelAndHoldAtTime(at) { this.events.push({type: 'hold', at}); },
  });
  const context = {
    currentTime: 7, sampleRate: 24000, state: 'running',
    createGain: () => ({gain: param(), connect() {}, disconnect() {}}),
    createBuffer: (_channels, length) => {
      const data = new Float32Array(length);
      return {getChannelData: () => data};
    },
    createBufferSource: () => ({
      playbackRate: param(), connect(gain) { this.output = gain; }, disconnect() {},
      start() { sources.push(this); }, stop(at) { this.stopped = at ?? 'now'; },
    }),
  };
  const item = {requestId: 'rift-a', dropAfter: performance.now() + 805};
  audio.setRiftCountdown(item);
  assert.equal(sources.length, 0);
  audio.unlock(context);
  const first = sources.at(-1);
  assert.equal(first.loop, true);
  const rates = first.playbackRate.events, levels = first.output.gain.events;
  assert.ok(rates[0].value < 1.13 && rates[1].value < rates[0].value);
  assert.ok(levels[2].value > levels[1].value * 4);
  assert.ok(levels[2].at > 7.75 && levels[2].at < 7.82);
  assert.equal(levels[2].at, rates[1].at);
  audio.setRiftCountdown({...item});
  assert.equal(sources.length, 2);
  context.currentTime = 7.9;
  audio.setRiftCountdown(null, item.requestId);
  assert.deepEqual(levels.slice(-2), [{type:'hold',at:7.9},{type:'linear',value:0,at:7.9 + .30}]);
  assert.equal(first.stopped, 7.9 + .30);
  first.onended();
  audio.setRiftCountdown({requestId:'rift-b', dropAfter:performance.now() + 1000});
  const second = sources.at(-1);
  audio.setRiftCountdown(null);
  assert.equal(second.stopped, 7.9 + .06);
  audio.setRiftCountdown({requestId:'rift-c', dropAfter:performance.now() + 1000});
  const third = sources.at(-1);
  audio.setAway(true);
  assert.equal(second.stopped, 'now', 'hiding silences an already fading tail');
  assert.equal(third.stopped, 'now');
  audio.setAway(false); audio.unlock(context);
  assert.equal(sources.length, 4, 'hidden countdown cannot resume after returning');
});
