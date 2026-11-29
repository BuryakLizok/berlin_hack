import { demoName } from '../shared/demo-names.js';
import { layout } from './ui/layout.js';
import { drawingQueueView } from './ui/drawing-queue.js';
import { createGameAudio } from './game/game-audio.js';
import { mountGame } from './game/game.js';
import { captureVoice } from './live-voice.js';
import { equipKind } from '../shared/object-properties.js';
import { lightKind } from '../shared/light-kind.js';
import { guideLines } from '../server/guide-lines.mjs';
import './ui/style.css';

document.querySelector('#app').innerHTML = layout();
const el = (id) => document.getElementById(id);
const mic = el('mic');
const caption = el('caption');
const controlsGuide = el('controls-guide');
const playerCaption = el('player-caption');
const enableVoice = el('voice-start');
const queueView = drawingQueueView();
const muteKey = 'hollow-mic-muted';
let muted = false;
try {
  muted = localStorage.getItem(muteKey) === 'true';
} catch {
  /* Storage is optional. */
}
let round, capture, playback, soundContext, turn;
let state = 'loading',
  capturePhase = 'opening',
  inputBlocked = false,
  narrating = false;
let waitForQuiet = false,
  pageAway = false,
  retryTimer,
  retryDelay = 0;
let speechVersion = 0,
  captionTimer,
  worldVersion = 0;
const transcripts = [];
const drawings = [];
const announcements = [];
let announcementTimer;
const activeDrawings = new Map();
const pendingCancellations = new Map();
let nextHintAt = performance.now() + 16000;
const hintCounts = new Map();
const hints = {
  light: ['askLight'],
  cross: ['askBridge', 'askStep'],
  place: ['placeStep', 'pinStep'],
  weapon: ['askWeapon', 'askRock'],
  equip: ['equip', 'equipAgain'],
  unpin: ['unpinWeapon'],
  attack: ['attack'],
  swordAttack: ['swordAttack'],
  flag: ['flag', 'flagAgain'],
};
const gameAudio = createGameAudio();
let hardcore = false;
let game = makeWorld();
const hardcoreToggle = el('hardcore-toggle');
hardcoreToggle.addEventListener('click', event => {
  hardcore = !hardcore;
  hardcoreToggle.setAttribute('aria-checked', String(hardcore));
  el('stage').dataset.hardcore = String(hardcore);
  game.setHardcore(hardcore);
  if (event.detail) el('game').focus({ preventScroll: true });
});

function makeWorld() {
  const world = mountGame(el('game'), {
    onSound: gameAudio.play,
    onResult: outcome,
    onDiscard: discardDrawing,
    onArrival: drawingArrived,
    onActivity(action) {
      if (action === 'selection-changed') cancelRHold();
      if (action === 'warden-near' || action === 'flag-guarded') {
        if (!canComment() || narrating) return false;
        if (state === 'listening') giveHint();
        else void speak(guideLines.guarded, 'guarded');
        return true;
      }
      if (canComment() && action === 'warden-defeated') {
        announce(guideLines.flag, { cue: 'flag', voice: true });
      }
      if (action === 'discard-empty' && canComment())
        subtitle(
          'Click a drawing, then hold R for one second to delete it.',
          3500,
        );
    },
  });
  world.setHardcore(hardcore);
  return world;
}

async function discardDrawing(asset) {
  const current = round;
  try {
    const status = await api('objects/discard', { objectId: asset.id });
    if (round !== current) return false;
    round.inventory = status.inventory;
    removeDrawing(drawings.find(item => item.assetId === asset.id));
    if (canComment()) subtitle('Drawing deleted.', 1800);
    return true;
  } catch (error) {
    if (round === current)
      subtitle(error.message || 'The drawing could not be removed.', 6500);
    return false;
  }
}

function subtitle(text, duration = 0) {
  nextHintAt = performance.now() + 18000;
  clearTimeout(captionTimer);
  if (caption.textContent !== text) caption.textContent = text;
  if (duration)
    captionTimer = setTimeout(() => {
      caption.textContent = '';
    }, duration);
}

let playerCaptionTimer;
function showPlayerWords(text, final = false) {
  clearTimeout(playerCaptionTimer);
  playerCaption.textContent = text;
  playerCaption.hidden = !text;
  if (text) playerCaption.scrollTop = playerCaption.scrollHeight;
  if (final) playerCaptionTimer = setTimeout(() => showPlayerWords(''), 3200);
}

function canComment() {
  return !drawings.length && !transcripts.length && !turn &&
    ['listening', 'muted', 'offline', 'blocked', 'speaking'].includes(state);
}

const micLabels = {
  loading: 'Opening the cave',
  opening: 'Opening microphone',
  listening: 'Listening for speech',
  hearing: 'Hearing your words',
  transcribing: 'Finishing transcription',
  thinking: 'Vesper is thinking',
  speaking: 'Vesper is speaking',
  muted: 'Microphone muted. Press M to enable.',
  blocked: 'Microphone needs permission or a gesture',
  offline: 'Voice is offline',
  reconnecting: 'Reconnecting microphone',
  paused: 'Microphone paused',
};

function refreshVoice() {
  state = !round
    ? 'loading'
    : muted
      ? 'muted'
      : !round.providers?.gradium
        ? 'offline'
        : document.hidden || pageAway
          ? 'paused'
          : inputBlocked || capturePhase === 'blocked'
            ? 'blocked'
            : narrating
              ? 'speaking'
              : turn?.resetSent
                ? turn.phase
                : retryTimer
                  ? 'reconnecting'
                  : capturePhase;
  gameAudio.duck(Boolean(narrating || playback || state === 'hearing'));
  mic.dataset.state = state;
  mic.dataset.muted = String(muted);
  el('touch-mute').setAttribute('aria-pressed', String(muted));
  el('touch-mute').setAttribute('aria-label', muted ? 'Unmute microphone' : 'Mute microphone');
  mic.setAttribute('aria-label', micLabels[state]);
  mic.title = micLabels[state];
  if (enableVoice) enableVoice.hidden = state !== 'blocked';
  game.setExpression(
    playback ? 'speaking' : state === 'hearing' ? 'listening' : 'idle',
  );
}

async function api(path, body, options = {}) {
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    ...(body === undefined
      ? {}
      : {
          headers: {
            'Content-Type': 'application/json',
            'X-Imagine-Round': round.roundId,
          },
          body: JSON.stringify(body),
        }),
    ...options,
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || 'The cave could not load. Try again.');
  return data;
}

function ensureAudio() {
  if (!window.AudioContext)
    throw Error('This browser cannot capture microphone audio.');
  // The worklet and Gradium both consume mono 24 kHz PCM.
  if (!soundContext) {
    soundContext = new AudioContext({ sampleRate: 24000 });
    soundContext.addEventListener('statechange', replayDeferred);
  }
  return soundContext;
}

function stopCapture() {
  duckGuide(false);
  const previous = capture;
  capture = null;
  previous?.cancel();
  clearTimeout(retryTimer);
  retryTimer = null;
  capturePhase = 'opening';
}

function listen() {
  if (
    !round?.providers?.gradium ||
    muted ||
    document.hidden ||
    pageAway ||
    turn?.resetSent ||
    inputBlocked ||
    retryTimer ||
    capture
  ) {
    refreshVoice();
    return;
  }
  let context;
  try {
    context = ensureAudio();
  } catch (error) {
    inputBlocked = true;
    refreshVoice();
    subtitle(error.message, 7000);
    return;
  }
  capturePhase = 'opening';
  let echo = '', audibleWords = 0, playerSpeaking = false;
  const interrupt = () => {
    if (playerSpeaking) return;
    playerSpeaking = true;
    cancelOpening();
    const clearGuide = narrating || Boolean(echo);
    clearAnnouncements();
    silence();
    if (clearGuide) subtitle('');
    refreshVoice();
  };
  const input = captureVoice({
    context,
    roundId: round.roundId,
    waitForQuiet,
    onListening() {
      if (capture !== input) return;
      capturePhase = 'listening';
      refreshVoice();
      flushAnnouncements();
    },
    onGestureRequired() {
      if (capture !== input) return;
      capturePhase = 'blocked';
      refreshVoice();
    },
    onSpeech() {
      if (capture !== input) return;
      capturePhase = 'hearing';
      echo = performance.now() < echoUntil ? lastSpoken : '';
      if (echo) {
        const progress = (performance.now() - guideStartedAt) / guideDuration;
        audibleWords = Math.ceil(progress * echo.split(/\s+/).length) + 2;
      }
      if (!echo) interrupt();
      else duckGuide(true);
      waitForQuiet = false;
      nextHintAt = performance.now() + 18000;
      showPlayerWords('');
      refreshVoice();
    },
    onPartial(text) {
      if (capture !== input) return;
      const words = playerWords(text, echo, audibleWords);
      if (words) {
        interrupt();
        showPlayerWords(words);
      } else duckGuide(false);
    },
    onStopping() {
      if (capture !== input) return;
      capturePhase = 'transcribing';
      refreshVoice();
    },
    onFinish(text, info) {
      if (capture !== input) return;
      capture = null;
      retryDelay = 0;
      waitForQuiet = info.limited;
      const words = playerWords(text, echo, audibleWords);
      if (words) {
        interrupt();
        showPlayerWords(words, true);
        transcripts.push(words);
        void processNextUtterance();
      } else duckGuide(false);
      listen();
    },
    onError(message, kind) {
      if (capture !== input) return;
      capture = null;
      duckGuide(false);
      showPlayerWords('');
      if (kind === 'blocked') {
        inputBlocked = true;
      }
      if (kind !== 'empty') subtitle(message, 7000);
      if (!inputBlocked) {
        retryDelay =
          kind === 'empty'
            ? 160
            : Math.min(12000, Math.max(700, retryDelay * 2));
        retryTimer = setTimeout(() => {
          retryTimer = null;
          listen();
        }, retryDelay);
      }
      refreshVoice();
    },
  });
  capture = input;
  refreshVoice();
}

// Acoustic echo cancellation handles speaker bleed before ASR. Some devices
// still transcribe Vesper, so remove matching words only during his own audio.
let lastSpoken = '', echoUntil = 0, deferredLine, guideGain;
let guideStartedAt = 0, guideDuration = 1;
function markGuidePlayback(text, durationMs) {
  lastSpoken = text;
  guideStartedAt = performance.now();
  guideDuration = Math.max(1, durationMs);
  echoUntil = Infinity;
}
function duckGuide(duck) {
  if (guideGain) guideGain.gain.setTargetAtTime(duck ? 0.22 : 1, soundContext.currentTime, 0.025);
}
function playerWords(text, echo, audibleWords) {
  if (!echo) return text;
  const tokens = value => [...value.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)];
  const input = tokens(text);
  const reference = tokens(echo);
  let overlap = 0;
  for (let start = 0; start < reference.length; start++) {
    let count = 0;
    while (count < input.length && input[count][0] === reference[start + count]?.[0]) count++;
    // A player can answer "a plank" before Vesper reaches those words in his
    // question. Longer matching phrases are strong evidence of speaker bleed.
    if (count <= 3 && start + count > audibleWords) continue;
    overlap = Math.max(overlap, count);
  }
  if (overlap === input.length) return '';
  return overlap >= 2 ? text.slice(input[overlap].index) : text;
}

// A user gesture can unlock playback after the first line was displayed.
function replayDeferred() {
  if (!deferredLine || soundContext?.state !== 'running' ||
      document.hidden || pageAway) return;
  const { text, cue } = deferredLine;
  deferredLine = null;
  void speak(text, cue);
}
let narration = Promise.resolve(),
  narrationController = new AbortController(),
  latestCue = 0;
let pendingSynthesis;
function silence() {
  speechVersion++;
  latestCue++;
  deferredLine = null;
  if (echoUntil === Infinity) echoUntil = performance.now() + 400;
  narrationController.abort();
  narrationController = new AbortController();
  narration = Promise.resolve();
  pendingSynthesis?.abort();
  if (playback) {
    playback.stop();
    playback = null;
  }
  narrating = false;
}

function speak(text, cue) {
  if (!text || document.hidden || pageAway) return Promise.resolve();
  const readingTime = Math.max(3200, text.split(/\s+/).length * 320);
  if (
    !soundContext ||
    soundContext.state !== 'running'
  ) {
    deferredLine = { text, cue };
    subtitle(text, readingTime);
    return Promise.resolve();
  }
  const signal = narrationController.signal;
  const ticket = ++latestCue;
  pendingSynthesis?.abort();
  deferredLine = null;
  narrating = true;
  refreshVoice();
  narration = narration
    .then(async () => {
      if (signal.aborted || ticket !== latestCue || document.hidden)
        return;
      subtitle(text);
      const shownAt = performance.now();
      const request = new AbortController();
      pendingSynthesis = request;
      let node, gain;
      try {
        const res = await fetch('/api/voice/' + (cue ? 'guide' : 'speak'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Imagine-Round': round.roundId,
          },
          body: JSON.stringify(cue ? { cue } : { text }),
          signal: AbortSignal.any([
            signal,
            request.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!res.ok) throw Error('Speech audio unavailable');
        const buffer = await soundContext.decodeAudioData(
          await res.arrayBuffer(),
        );
        if (signal.aborted || ticket !== latestCue || document.hidden)
          return;
        node = soundContext.createBufferSource();
        node.buffer = buffer;
        gain = soundContext.createGain();
        guideGain = gain;
        node.connect(gain).connect(soundContext.destination);
        playback = node;
        markGuidePlayback(text, buffer.duration * 1000);
        pendingSynthesis = null;
        await new Promise((resolve) => {
          node.onended = resolve;
          node.start();
          refreshVoice();
        });
      } catch {
        if (!signal.aborted && !request.signal.aborted && ticket === latestCue &&
            !document.hidden && window.speechSynthesis && window.SpeechSynthesisUtterance) {
          const line = new SpeechSynthesisUtterance(text);
          line.lang = 'en-US';
          const voice = window.speechSynthesis.getVoices().find(voice =>
            /^en/i.test(voice.lang) && /\b(Alex|Daniel|Aaron|David|Guy)\b/i.test(voice.name));
          if (voice) line.voice = voice;
          line.pitch = 1.1;
          await new Promise(resolve => {
            const native = { stop() { window.speechSynthesis.cancel(); done(); } };
            const done = () => {
              clearTimeout(timer);
              if (playback === native) playback = null;
              resolve();
            };
            const timer = setTimeout(() => native.stop(), Math.max(6500, readingTime * 2));
            line.onend = line.onerror = done;
            playback = native;
            markGuidePlayback(text, readingTime);
            refreshVoice();
            window.speechSynthesis.speak(line);
          });
        }
      } finally {
        if (!signal.aborted && echoUntil === Infinity) echoUntil = performance.now() + 400;
        node?.disconnect();
        gain?.disconnect();
        if (guideGain === gain) guideGain = null;
        if (playback === node) playback = null;
        if (pendingSynthesis === request) pendingSynthesis = null;
        if (
          !signal.aborted &&
          ticket === latestCue &&
          caption.textContent === text
        )
          subtitle(
            text,
            Math.max(650, readingTime - (performance.now() - shownAt)),
          );
      }
    })
    .finally(() => {
      if (ticket !== latestCue) return;
      narrating = false;
      listen();
    });
  return narration;
}

let fullscreenAttempted = false;
function activate(event) {
  if (
    !controlsGuide.matches(':popover-open') &&
    !event?.target?.closest?.('#controls-toggle, #controls-guide, #hardcore-toggle') &&
    !fullscreenAttempted &&
    document.fullscreenEnabled &&
    !document.fullscreenElement
  ) {
    fullscreenAttempted = true;
    void document.documentElement.requestFullscreen().catch(() => {
      fullscreenAttempted = false;
    });
  }
  try {
    const context = ensureAudio();
    const ready = () => {
      if (event?.isTrusted && !document.hidden && !pageAway) gameAudio.unlock(context);
      replayDeferred();
    };
    if (context.state !== 'running') void context.resume().then(ready).catch(() => {});
    else ready();
  } catch {
    /* listen() presents the actionable microphone status. */
  }
}
document.addEventListener('pointerup', activate);
document.addEventListener('keydown', activate);
function giveHint() {
  const goal = game.companionGoal();
  if (!goal) return;
  const options = hints[goal];
  const count = hintCounts.get(goal) || 0;
  const cue = options[count % options.length];
  hintCounts.set(goal, count + 1);
  void speak(guideLines[cue], cue);
}

window.setInterval(() => {
  if (document.hidden || pageAway || muted || state !== 'listening' ||
      !soundContext || soundContext.state !== 'running' || turn || drawings.length ||
      transcripts.length || announcements.length || narrating || performance.now() < nextHintAt) return;
  nextHintAt = performance.now() + 18000;
  giveHint();
}, 1000);
async function addDrawing(asset, owner = round) {
  try {
    await game.place(asset);
  } catch {
    if (round !== owner) return;
    await api('unplaceable', { objectId: asset.id });
    throw Error(
      'That shape could not be placed. Try another object.',
    );
  }
}

function announce(text, { cue, voice = false, arrival = false } = {}) {
  if (!text || document.hidden || pageAway) return;
  announcements.push({ text, cue, voice, arrival });
  flushAnnouncements();
}

function flushAnnouncements() {
  if (
    announcementTimer ||
    narrating ||
    turn ||
    transcripts.length ||
    !announcements.length ||
    document.hidden ||
    pageAway ||
    ['hearing', 'transcribing'].includes(capturePhase)
  )
    return;
  const notice = announcements.shift();
  // The arrival animation already gives feedback. Keep listening when the
  // player has started another batch before this cue could be spoken.
  if (notice.arrival && drawings.length) return flushAnnouncements();
  if (notice.voice) {
    void speak(notice.text, notice.cue).finally(flushAnnouncements);
  } else {
    subtitle(notice.text, 7000);
    announcementTimer = setTimeout(() => {
      announcementTimer = null;
      flushAnnouncements();
    }, 3200);
  }
}

function renderDrawings(arrivedId) {
  const saved = drawings.find(item => item.dropAfter);
  const anticipating = !muted && !document.hidden && !pageAway ? saved : null;
  game.setRiftAnticipation(Boolean(anticipating));
  gameAudio.setRiftCountdown(anticipating ?? null, arrivedId);
  const status = saved ? `The rift is opening for ${saved.prompt}.` : '';
  const riftStatus = el('rift-status');
  if (riftStatus.textContent !== status) riftStatus.textContent = status;
  queueView.render(drawings.filter(item => !item.saved).map(item => item.prompt));
}

function removeDrawing(item, arrivedId) {
  const index = drawings.indexOf(item);
  if (index < 0) return;
  drawings.splice(index, 1);
  renderDrawings(arrivedId);
}

function drawingArrived(asset) {
  const item = drawings.find((candidate) => candidate.assetId === asset.id);
  if (!item || item.roundId !== round?.roundId) return;
  removeDrawing(item, item.requestId);
  void processNextDrawing();
  if (!drawings.length)
    announce(guideLines[item.cue], {
      cue: item.cue,
      voice: true,
      arrival: true,
    });
}

function enqueueDrawing(prompt) {
  drawings.push({
    prompt,
    requestId: crypto.randomUUID(),
    saved: Boolean(demoName(prompt)),
    dropAfter: 0,
    roundId: round.roundId,
    phase: 'queued',
  });
  renderDrawings();
  void processNextDrawing();
}

// Saved drawings share the rift with each other. Custom drawings share the F13
// connection. Neither has to wait for the other to finish a request.
function processNextDrawing() {
  if (turn?.resetSent || muted || document.hidden || pageAway) return;
  const first = drawings.find(item => item.phase === 'queued');
  if (!first || (round.level === 'breakfast' && activeDrawings.size)) return;
  for (const saved of round.level === 'breakfast' ? [first.saved] : [true, false]) {
    if (activeDrawings.has(saved)) continue;
    if (saved && drawings.some(item => item.saved && item.phase === 'arriving')) continue;
    const item = drawings.find(candidate => candidate.saved === saved && candidate.phase === 'queued');
    if (item) void processDrawing(item);
  }
}

async function processDrawing(item) {
  const owner = round;
  item.controller = new AbortController();
  activeDrawings.set(item.saved, item);
  const current = () => !item.controller.signal.aborted && round === owner;
  try {
    if (owner.level === 'breakfast') await Promise.all(pendingCancellations.values());
    else await pendingCancellations.get(item.saved);
    if (!current()) return;
    if (item.saved) {
      item.dropAfter = performance.now() + 1000;
      renderDrawings();
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (!current()) return;
    item.phase = 'requesting';
    const result = await api(
      'objects',
      {
        prompt: item.prompt,
        voice: true,
        requestId: item.requestId,
      },
      { signal: item.controller.signal },
    );
    if (!current()) return;
    item.phase = 'arriving';
    item.assetId = result.asset.id;
    const light = lightKind(result.asset);
    item.cue = light === 'none' ? 'ready' : light;
    if (/\bbanana\b/i.test(result.asset.name)) item.cue = 'bananaReady';
    if (equipKind(result.asset) !== 'none') item.cue = 'equip';
    await addDrawing(result.asset, owner);
  } catch (error) {
    if (current()) {
      removeDrawing(item);
      const reason = error.message || 'The drawing did not arrive.';
      announce(item.prompt + ' — ' + reason);
    }
  } finally {
    if (activeDrawings.get(item.saved) === item) {
      activeDrawings.delete(item.saved);
      void processNextDrawing();
    }
  }
}

function clearDrawings(keepCommitted = false) {
  // Already committed objects still enter this world while its mic is muted.
  // Retain their rows until the rift announces the matching inventory ID.
  for (let i = drawings.length - 1; i >= 0; i--) {
    if (!keepCommitted || drawings[i].phase !== 'arriving')
      drawings.splice(i, 1);
  }
  renderDrawings();
  for (const [saved, item] of activeDrawings) {
    if (keepCommitted && item.phase === 'arriving') continue;
    activeDrawings.delete(saved);
    item.controller.abort();
    if (item.phase === 'requesting') {
      const owner = round;
      const cancelled = fetch('/api/objects/' + encodeURIComponent(item.requestId), {
        method: 'DELETE',
        headers: { 'X-Imagine-Round': item.roundId },
        keepalive: true,
        signal: AbortSignal.timeout(8000),
      }).then(async response => {
        if (!keepCommitted || !response.ok) return;
        const { asset } = await response.json();
        if (asset && owner === round && !turn?.resetSent) await addDrawing(asset, owner);
      }).catch(() => {});
      pendingCancellations.set(saved, cancelled);
    }
  }
}

function clearAnnouncements() {
  clearTimeout(announcementTimer);
  announcementTimer = null;
  announcements.length = 0;
}

async function processNextUtterance() {
  if (
    muted ||
    turn ||
    document.hidden ||
    pageAway ||
    !round ||
    !transcripts.length
  )
    return;
  const text = transcripts.shift();
  const job = {
    phase: 'thinking',
    controller: new AbortController(),
    roundId: round.roundId,
  };
  turn = job;
  refreshVoice();
  const current = () =>
    turn === job &&
    !job.controller.signal.aborted &&
    !muted &&
    !document.hidden &&
    !pageAway &&
    round.roundId === job.roundId;
  try {
    const decision = await api(
      'voice/intent',
      { text },
      { signal: job.controller.signal },
    );
    if (!current()) return;
    if (decision.intent === 'reply') {
      if (decision.cue === 'help' && game.companionGoal()) {
        const cue = hints[game.companionGoal()][0];
        announce(guideLines[cue], { cue, voice: true });
      } else announce(decision.reply, { cue: decision.cue, voice: true });
    } else if (decision.intent === 'restart') {
      await restartRound(job);
    } else if (decision.intent === 'summon' && decision.prompt?.trim()) {
      enqueueDrawing(decision.prompt.trim());
    }
  } catch (error) {
    if (current())
      announce(error.message || 'I couldn’t finish that. Please try again.');
  } finally {
    if (turn === job) turn = null;
    void processNextUtterance();
    listen();
    flushAnnouncements();
  }
}

async function restartRound(job) {
  cancelOpening();
  subtitle('');
  cancelRHold();
  job.resetSent = true;
  transcripts.length = 0;
  showPlayerWords('');
  stopCapture();
  clearAnnouncements();
  clearDrawings();
  silence();
  refreshVoice();
  const stage = el('stage');
  stage.classList.add('is-restarting');
  try {
    const fadeMs = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
    const [next] = await Promise.all([
      api('reset', { level: 'tutorial' }),
      new Promise(resolve => setTimeout(resolve, fadeMs)),
    ]);
    if (round.roundId !== job.roundId) return;
    round = next;
    worldVersion++;
    hintCounts.clear();
    game.destroy();
    game = makeWorld();
  } finally {
    stage.classList.remove('is-restarting');
    el('restart-ring').classList.remove('is-holding');
  }
  openingTimer = setTimeout(playOpening, 2000);
}

async function restartWithKey() {
  if (!round || turn?.resetSent) return;
  suspendVoice();
  const job = { phase: 'thinking', controller: new AbortController(), roundId: round.roundId };
  turn = job;
  refreshVoice();
  try {
    await restartRound(job);
  } catch (error) {
    subtitle(error.message || 'Could not restart the round.', 4500);
  } finally {
    if (turn === job) turn = null;
    listen();
  }
}

let rHoldTimer, rHoldFrame;
function cancelRHold() {
  clearTimeout(rHoldTimer);
  cancelAnimationFrame(rHoldFrame);
  if (!turn?.resetSent) el('restart-ring').classList.remove('is-holding');
  rHoldTimer = undefined;
}
const isRKey = event => event.code === 'KeyR' || event.key.toLowerCase() === 'r';
document.addEventListener('keydown', event => {
  if (controlsGuide.matches(':popover-open') || !isRKey(event) || event.repeat || event.defaultPrevented || rHoldTimer !== undefined ||
      event.metaKey || event.ctrlKey || event.altKey || !round || turn?.resetSent || document.hidden ||
      event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),dialog')) return;
  event.preventDefault();
  const target = game.selectedDrawing();
  const duration = target ? 1000 : 2000;
  const owner = game;
  const ring = el('restart-ring');
  ring.dataset.action = target ? 'delete' : 'restart';
  ring.querySelector('kbd').textContent = target ? '×' : 'R';
  const started = performance.now();
  const arc = el('restart-arc');
  function drawProgress() {
    const progress = Math.min(1, (performance.now() - started) / duration);
    arc.setAttribute('stroke-dashoffset', String(100 * (1 - progress)));
    if (progress < 1) rHoldFrame = requestAnimationFrame(drawProgress);
  }
  el('restart-ring').classList.add('is-holding');
  drawProgress();
  rHoldTimer = setTimeout(() => {
    cancelAnimationFrame(rHoldFrame);
    arc.setAttribute('stroke-dashoffset', '0');
    if (game !== owner || game.selectedDrawing() !== target) return;
    if (target) {
      ring.classList.remove('is-holding');
      void game.discardSelected();
    } else void restartWithKey();
  }, duration);
});
document.addEventListener('keyup', event => { if (isRKey(event)) cancelRHold(); });
controlsGuide.addEventListener('beforetoggle', event => {
  if (event.newState === 'open') cancelRHold();
});
window.addEventListener('blur', cancelRHold);
window.addEventListener('pagehide', cancelRHold);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelRHold(); });

function abortTurn() {
  if (!turn) return;
  const job = turn;
  job.controller.abort();
  if (job.resetSent) return;
  turn = null;
}
function suspendVoice() {
  transcripts.length = 0;
  showPlayerWords('');
  clearAnnouncements();
  clearDrawings(true);
  stopCapture();
  abortTurn();
  silence();
  subtitle('');
  refreshVoice();
}
function setMuted(next, persist = true) {
  muted = next;
  if (persist) {
    try {
      localStorage.setItem(muteKey, String(next));
    } catch {
      /* In-memory mute still works. */
    }
  }
  if (muted) {
    transcripts.length = 0;
    showPlayerWords('');
    clearDrawings(true);
    stopCapture();
    abortTurn();
    refreshVoice();
    flushAnnouncements();
  } else {
    inputBlocked = false;
    waitForQuiet = false;
    retryDelay = 0;
    listen();
  }
}
document.addEventListener('keydown', (event) => {
  if (
    controlsGuide.matches(':popover-open') ||
    event.repeat ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.defaultPrevented ||
    event.target.closest?.(
      'input,textarea,select,[contenteditable]:not([contenteditable=false])',
    )
  )
    return;
  if (event.code !== 'KeyM' && event.key.toLowerCase() !== 'm') return;
  event.preventDefault();
  setMuted(!muted);
  if (!muted) activate();
});
el('touch-mute').onclick = () => {
  setMuted(!muted);
  if (!muted) activate();
};
enableVoice?.addEventListener('click', () => {
  inputBlocked = false;
  activate();
  listen();
});
window.addEventListener('storage', (event) => {
  if (event.key === muteKey) setMuted(event.newValue === 'true', false);
});

let latestOutcome = 0;
async function outcome({ success, caught, objectId, reason, hasDrawings }) {
  if (!round || document.hidden) return;
  const ticket = ++latestOutcome;
  const version = speechVersion;
  const world = worldVersion;
  const cue = success
    ? 'victory'
    : objectId
      ? 'slipped'
      : hasDrawings
        ? 'missed'
        : 'firstFall';
  const idleAtOutcome = canComment();
  const canReact = () =>
    idleAtOutcome &&
    ticket === latestOutcome &&
    world === worldVersion &&
    version === speechVersion &&
    canComment() &&
    !document.hidden;
  const react = (caption) => {
    if (!canReact()) return;
    if (caught) void speak(guideLines.caught, 'caught');
    else if (caption) void speak(caption);
    else void speak(guideLines[cue], cue);
  };
  if (!objectId) {
    react();
    return;
  }
  // Keep recording the attempt even if a provider is slow. Play exactly one
  // reaction for the landing, using an authored cue if the reply is late.
  let timer;
  try {
    const attempt = api('attempts', {
      attemptId: crypto.randomUUID(),
      objectId,
      outcome: success ? 'won' : 'fell',
      reason,
    });
    const reply = await Promise.race([
      attempt,
      new Promise((resolve) => {
        timer = setTimeout(resolve, 1800);
      }),
    ]);
    react(reply?.caption);
  } catch {
    react();
  } finally {
    clearTimeout(timer);
  }
}

function bindHold(id, setHeld) {
  const control = el(id);
  let pointerId = null;
  control.onpointerdown = (event) => {
    if (pointerId !== null || event.button !== 0) return;
    event.preventDefault();
    pointerId = event.pointerId;
    control.setPointerCapture(pointerId);
    setHeld(true);
  };
  function release() {
    if (pointerId === null) return;
    pointerId = null;
    setHeld(false);
  }
  control.onpointerup =
    control.onpointercancel =
    control.onlostpointercapture =
      (event) => {
        if (event.pointerId === pointerId) release();
      };
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
}
for (const direction of ['left', 'right']) {
  bindHold('move-' + direction, (held) => game.setMove(direction, held));
}
el('grab').onclick = () => game.toggleEquipment();
el('jump').onpointerdown = (event) => {
  event.preventDefault();
  game.jump();
};
document.addEventListener('visibilitychange', () => {
  gameAudio.setAway(document.hidden || pageAway);
  if (document.hidden) suspendVoice();
  else resumeVoice();
});
window.addEventListener('pagehide', () => {
  pageAway = true;
  gameAudio.setAway(true);
  suspendVoice();
});
window.addEventListener('pageshow', () => {
  pageAway = false;
  gameAudio.setAway(document.hidden);
  resumeVoice();
});

let openingPending = false, openingTimer;
function cancelOpening() {
  clearTimeout(openingTimer);
  openingPending = false;
}
function resumeVoice() {
  listen();
  if (openingPending) playOpening();
}

function playOpening() {
  openingPending = document.hidden || pageAway;
  if (openingPending) return;
  try { ensureAudio(); } catch { /* The caption remains available. */ }
  const cue = !hardcore ? 'greeting' : round?.inventory?.some(asset => lightKind(asset) !== 'none') ? 'litGreeting' : 'darkGreeting';
  void speak(guideLines[cue], cue);
}

async function initialize() {
  try {
    round = await api('status');
    const restoringRound = round;
    let restorationError;
    for (const asset of round.inventory || []) {
      if (round !== restoringRound) return;
      if (!['espresso', 'espresso-demo', 'prepared-demo'].includes(asset.source)) continue;
      try {
        await addDrawing(asset);
      } catch (error) {
        restorationError = error.message;
      }
    }
    if (round !== restoringRound) return;
    listen();
    if (restorationError) subtitle(restorationError, 9000);
    else playOpening();
  } catch (error) {
    subtitle(error.message || 'The cave is offline. Refresh to reconnect.');
  }
}
refreshVoice();
void initialize();
