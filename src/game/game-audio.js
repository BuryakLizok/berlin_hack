// All clips are synthesized into short mono buffers. The warm brass tones and
// filtered noise share the existing speech context, but never its capture graph.
const sounds = {
  wake: { duration: .76, tones: [[0, .32, 262, 294, .075], [.14, .49, 392, 394, .08], [.28, .46, 523, 524, .045]] },
  respawn: { duration: .65, tones: [[0, .28, 165, 262, .075], [.12, .48, 330, 392, .085]], noise: [[0, .32, 480, .045]] },
  summon: { duration: .42, tones: [[0, .26, 440, 620, .072], [.08, .32, 660, 550, .058]], noise: [[0, .21, 1500, .065]] },
  step: { duration: .095, tones: [[0, .056, 140, 79, .07]], noise: [[0, .08, 1900, .13], [.026, .053, 720, .065]] },
  jump: { duration: .22, tones: [[.01, .17, 195, 380, .055]], noise: [[0, .18, 1250, .12]] },
  land: { duration: .17, tones: [[0, .14, 160, 63, .11]], noise: [[.005, .115, 1100, .14]] },
  fire: { duration: .33, tones: [[0, .13, 780, 270, .1], [.035, .23, 255, 87, .095]], noise: [[.012, .27, 2650, .18]] },
  swing: { duration: .17, noise: [[0, .14, 3100, .25], [.04, .12, 1000, .16]] },
  throw: { duration: .18, tones: [[.01, .11, 260, 130, .05]], noise: [[0, .15, 1800, .16]] },
  impact: { duration: .25, tones: [[0, .17, 205, 82, .11], [.004, .1, 720, 510, .045]], noise: [[0, .14, 2500, .17]] },
};

function synthesize(context, sound) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * sound.duration), rate);
  const samples = buffer.getChannelData(0);
  function layer(start, length, volume, sample) {
    const offset = Math.round(start * rate);
    const frames = Math.min(samples.length - offset, Math.round(length * rate));
    for (let i = 0; i < frames; i++) {
      const t = i / frames;
      const attack = Math.min(1, i / (rate * .007));
      samples[offset + i] += volume * attack * (1 - t) ** 2 * sample(t);
    }
  }
  for (const [start, length, low, high, volume] of sound.tones ?? []) {
    let phase = 0;
    layer(start, length, volume, t => {
      phase += 2 * Math.PI * (low + (high - low) * t) / rate;
      return Math.sin(phase) + .12 * Math.sin(2 * phase);
    });
  }
  for (const [start, length, cutoff, volume] of sound.noise ?? []) {
    let filtered = 0;
    const mix = 1 - Math.exp(-2 * Math.PI * cutoff / rate);
    layer(start, length, volume, () => {
      filtered += mix * (Math.random() * 2 - 1 - filtered);
      return filtered;
    });
  }
  return buffer;
}

// A one-second periodic waveform can sustain while the emerging drawing clears
// the rift. Upper partials preserve the impression of bass on small speakers.
function riftWave(context) {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const phase = 2 * Math.PI * i / samples.length;
    const pulse = .77 + .15 * Math.sin(phase * 7) + .08 * Math.cos(phase * 11);
    samples[i] = pulse * (.51 * Math.sin(phase * 109) + .23 * Math.sin(phase * 163)
      + .16 * Math.sin(phase * 218) + .10 * Math.sin(phase * 327));
  }
  return buffer;
}

export function createGameAudio() {
  const clips = new Map(), playing = new Set();
  let context, output, quiet = false, away = false, foot = 0, lastImpact = -1;
  let countdown = null, rumble = null, wave;
  function beginRumble() {
    if (!countdown || rumble || !output || away || context.state !== 'running') return;
    const now = context.currentTime;
    const remaining = Math.min(1, Math.max(0, (countdown.dropAfter - performance.now()) / 1000));
    const progress = 1 - remaining;
    const source = context.createBufferSource();
    source.buffer = wave ??= riftWave(context);
    source.loop = true;
    const level = context.createGain();
    const startGain = .022 * 9 ** progress;
    const peakGain = .198;
    const attack = Math.min(.012, remaining);
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(startGain, now + (attack || .012));
    if (remaining > attack) level.gain.exponentialRampToValueAtTime(peakGain, now + remaining);
    source.playbackRate.setValueAtTime(1.13 - .57 * progress, now);
    source.playbackRate.linearRampToValueAtTime(.56, now + remaining);
    source.connect(level);
    level.connect(output);
    playing.add(source);
    source.onended = () => { playing.delete(source); source.disconnect(); level.disconnect(); };
    rumble = {source, level, started: now, remaining, startGain};
    source.start();
  }

  function releaseRumble(tailSeconds) {
    if (!rumble) return;
    const {source, level, started, remaining, startGain} = rumble;
    rumble = null;
    const now = context.currentTime;
    const elapsed = Math.max(0, now - started);
    // Preserve the current envelope when emergence or cancellation interrupts a ramp.
    if (level.gain.cancelAndHoldAtTime) level.gain.cancelAndHoldAtTime(now);
    else {
      const attack = Math.min(.012, remaining) || .012;
      const value = elapsed < attack ? startGain * elapsed / attack
        : startGain * (.198 / startGain) ** Math.min(1, (elapsed - attack) / Math.max(.001, remaining - attack));
      level.gain.cancelScheduledValues(now);
      level.gain.setValueAtTime(value, now);
    }
    level.gain.linearRampToValueAtTime(0, now + tailSeconds);
    source.stop(now + tailSeconds);
  }
  function setRiftCountdown(item, arrivedRequestId) {
    const next = away ? null : item || null;
    if (next?.requestId === countdown?.requestId && next?.dropAfter === countdown?.dropAfter) return;
    releaseRumble(arrivedRequestId && arrivedRequestId === countdown?.requestId ? .30 : .06);
    countdown = next && {requestId: next.requestId, dropAfter: next.dropAfter};
    beginRumble();
  }

  function play(name) {
    const sound = sounds[name];
    if (!sound || !output || away || context.state !== 'running') return;
    // A sword sweep can contact multiple bodies in the same physics step.
    if (name === 'impact') {
      if (context.currentTime - lastImpact < .06) return;
      lastImpact = context.currentTime;
    }
    if (!clips.has(name)) clips.set(name, synthesize(context, sound));
    const source = context.createBufferSource();
    source.buffer = clips.get(name);
    if (name === 'step') source.playbackRate.value = ++foot % 2 ? .94 : 1.08;
    source.connect(output);
    playing.add(source);
    source.onended = () => { playing.delete(source); source.disconnect(); };
    source.start();
  }
  return {
    play, setRiftCountdown,
    unlock(runningContext) {
      if (away || runningContext.state !== 'running') return;
      if (output) { beginRumble(); return; }
      context = runningContext;
      output = context.createGain();
      output.gain.value = quiet ? .30 : .70;
      output.connect(context.destination);
      play('wake');
      beginRumble();
    },
    duck(value) {
      if (quiet === value) return;
      quiet = value;
      if (output) output.gain.setTargetAtTime(quiet ? .30 : .70, context.currentTime, .035);
    },
    setAway(value) {
      away = value;
      if (away) {
        countdown = null;
        rumble = null;
        for (const source of playing) source.stop();
      }
    },
  };
}
