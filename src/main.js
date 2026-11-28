import { mountGame } from './game/game.js';
import { toWav } from './voice-wav.js';
import { layout } from './ui/layout.js';
import { icon } from './ui/icons.js';
import './ui/style.css';

document.querySelector('#app').innerHTML = layout();
const $ = (id) => document.getElementById(id);
let status,
  spec,
  active,
  request,
  attempt,
  audio,
  recorder,
  pick = '';
let generation = 0,
  voiceSession = 0,
  phase = 'build',
  busy = false,
  muted = false;
try {
  muted = localStorage.getItem('imagine-muted') === 'true';
} catch {
  /* Sound still works without storage. */
}
const game = mountGame($('game'), { onResult });
const initialCaption = 'I can see the flag! Any ideas for a bridge?';
const uuid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
const note = (msg = '') => {
  $('feedback').textContent = msg;
};
const say = (text) => {
  $('caption').textContent = '“' + text + '”';
};
const setText = (el, value) => {
  el.textContent = value;
};
function scene(label, running = false) {
  $('scene-state').classList.toggle('running', running);
  $('scene-state').replaceChildren(
    document.createElement('i'),
    document.createTextNode(label),
  );
}
function paintEnergy(energy, max = status?.maxEnergy || 10) {
  if (typeof energy !== 'number') return;
  if (status) status.energy = energy;
  $('energy').textContent = energy + ' / ' + max;
  $('meter').replaceChildren(
    ...Array.from({ length: max }, (_, i) => {
      const segment = document.createElement('i');
      if (i >= energy) segment.className = 'empty';
      return segment;
    }),
  );
}
async function api(path, body, opts = {}) {
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
    ...opts,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      data.error || 'The lab could not finish that request. Please try again.',
    );
  return data;
}
function drawButtons() {
  $('run').disabled = phase !== 'build' || busy || !active;
  $('retry').disabled = busy || !active;
  $('retry').lastChild.textContent =
    phase === 'result' ? ' Try again' : ' Reset';
  $('turn-left').disabled = $('turn-right').disabled =
    phase !== 'build' || !active || busy;
  $('create').disabled = busy || phase !== 'build' || !status;
  $('idea').disabled = busy || phase !== 'build';
  $('mic').disabled = busy || phase !== 'build';
  $('cancel').hidden = !busy || !request;
  for (const button of document.querySelectorAll('[data-pick]')) {
    button.disabled = busy || phase !== 'build';
    button.setAttribute('aria-pressed', String(button.dataset.pick === pick));
  }
  setText(
    $('create').querySelector('span'),
    busy
      ? request
        ? 'Drawing your object…'
        : 'Reading your idea…'
      : spec
        ? 'Create object'
        : 'Imagine it!',
  );
}
async function placeDrawing(asset) {
  try {
    await game.place(asset);
  } catch (error) {
    const round = await api('unplaceable', { objectId: asset.id });
    paintEnergy(round.energy);
    if (
      round.asset &&
      round.asset.id !== active?.id &&
      round.asset.id !== asset.id
    ) {
      if (await game.place(round.asset)) showActive(round.asset);
    }
    throw new Error(error.message + ' Choose a different object.');
  }
  showActive(asset);
}

function showActive(asset) {
  active = asset;
  const provenance =
    asset.source === 'prepared'
      ? 'Prepared illustration'
      : 'F13 Espresso drawing';
  $('active-name').textContent = asset.name + ' · ' + provenance;
  $('active-prompt').textContent = 'Player idea: ' + asset.prompt;
  $('active-geometry').textContent =
    'Collision shape: ' + $('game').dataset.geometry;
  $('show-outline').checked = false;
  game.setColliderVisible(false);
  $('placed').hidden = false;
}
$('show-outline').onchange = (event) =>
  game.setColliderVisible(event.target.checked);
$('game').addEventListener('keydown', (event) => {
  if (
    event.key.toLowerCase() === 'c' &&
    !event.repeat &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    $('show-outline').checked = !$('show-outline').checked;
  }
});
function clearPreview() {
  spec = null;
  $('preview').hidden = true;
  note();
}
$('idea').addEventListener('input', () => {
  ++generation;
  pick = '';
  clearPreview();
  drawButtons();
});
for (const button of document.querySelectorAll('[data-pick]'))
  button.onclick = () => {
    ++generation;
    pick = button.dataset.pick;
    $('idea').value = pick;
    clearPreview();
    drawButtons();
    $('idea').focus();
  };
$('idea-form').onsubmit = async (event) => {
  event.preventDefault();
  const prompt = $('idea').value.trim();
  if (!prompt || busy || phase !== 'build' || !status) return;
  if (recorder?.state === 'recording') recorder.stop();
  const ticket = ++generation;
  const prepared = Boolean(pick || !status?.providers?.espresso);
  const creating = Boolean(spec);
  if (creating) request = uuid();
  busy = true;
  note();
  drawButtons();
  try {
    const payload = { prompt, prepared };
    if (!creating) {
      const result = await api('preview', payload);
      if (ticket !== generation) return;
      spec = result.spec;
      $('preview').textContent =
        spec.name +
        ' · ' +
        spec.material +
        ' · ' +
        result.cost +
        ' energy · ' +
        (prepared ? 'Prepared illustration' : 'F13 Espresso');
      $('preview').hidden = false;
      if (status && result.cost > status.energy)
        note('Energy is low. Start a fresh round from Puzzle stats.');
    } else {
      const result = await api('objects', { ...payload, requestId: request });
      if (ticket !== generation) return;
      paintEnergy(result.energy);
      request = null;
      $('cancel').hidden = true;
      await placeDrawing(result.asset);
      if (ticket !== generation) return;
      clearPreview();
      say('Drag it into place. I’ll give it a try!');
    }
  } catch (error) {
    if (ticket === generation) note(error.message);
  } finally {
    if (ticket === generation) {
      busy = false;
      request = null;
      drawButtons();
    }
  }
};
$('cancel').onclick = async () => {
  if (!request) return;
  const id = request;
  ++generation;
  request = null;
  drawButtons();
  try {
    const result = await api('objects/' + encodeURIComponent(id), undefined, {
      method: 'DELETE',
    });
    paintEnergy(result.energy);
    if (result.state === 'ready') {
      await syncRound();
      clearPreview();
      note('The drawing finished before cancellation. It is ready to place.');
    } else {
      note('Drawing cancelled.');
    }
  } catch (error) {
    try {
      await syncRound();
    } catch {
      /* Keep the last known round usable. */
    }
    note(error.message);
  } finally {
    busy = false;
    drawButtons();
  }
};
$('turn-left').onclick = () => game.rotate(-10);
$('turn-right').onclick = () => game.rotate(10);
$('run').onclick = () => {
  if (phase !== 'build' || busy || !active) return;
  stopPlayback();
  playNotes([392, 523]);
  attempt = uuid();
  phase = 'running';
  scene('Running', true);
  drawButtons();
  say('Here I go!');
  $('game').focus({ preventScroll: true });
  game.run();
};
function stopPlayback() {
  audio?.pause();
  audio = null;
  ++voiceSession;
}
function retry() {
  stopPlayback();
  game.reset();
  attempt = null;
  phase = 'build';
  scene('Build mode');
  say(
    active ? 'Same object, fresh start. Where should it go?' : initialCaption,
  );
  drawButtons();
}
$('retry').onclick = retry;
async function onResult({ success, reason }) {
  if (phase !== 'running') return;
  const id = attempt;
  phase = 'result';
  scene(
    reason || (success ? 'Milo reached the flag.' : 'Try another placement.'),
  );
  const fallback = success
    ? 'Made it! That was a brilliant bridge.'
    : 'Splash! Let’s try a different placement.';
  say(fallback);
  playNotes(success ? [523, 659, 784] : [349, 262]);
  drawButtons();
  try {
    const result = await api('attempts', {
      attemptId: id,
      objectId: active.id,
      outcome: success ? 'won' : 'fell',
      reason,
    });
    void updateAttempts();
    if (attempt !== id) return;
    const caption = result.caption || fallback;
    say(caption);
    if (!muted && status?.providers?.gradium) await speak(caption);
  } catch (error) {
    if (attempt === id) note('Round finished. ' + error.message);
  }
}
async function speak(text) {
  const token = ++voiceSession;
  const r = await fetch('/api/voice/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!r.ok) return;
  const blob = await r.blob();
  if (muted || token !== voiceSession) return;
  const url = URL.createObjectURL(blob);
  const player = new Audio(url);
  audio = player;
  const release = () => URL.revokeObjectURL(url);
  player.onended = player.onpause = player.onerror = release;
  try {
    await player.play();
  } catch {
    release();
  }
}
let soundContext;
function playNotes(frequencies) {
  if (muted || !window.AudioContext) return;
  try {
    soundContext ??= new AudioContext();
    void soundContext.resume().catch(() => {});
    const start = soundContext.currentTime;
    frequencies.forEach((frequency, i) => {
      const oscillator = soundContext.createOscillator();
      const envelope = soundContext.createGain();
      const time = start + i * 0.11;
      oscillator.frequency.value = frequency;
      envelope.gain.setValueAtTime(0.001, time);
      envelope.gain.exponentialRampToValueAtTime(0.065, time + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      oscillator.connect(envelope).connect(soundContext.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.17);
    });
  } catch {
    /* Captions remain available when audio is unavailable. */
  }
}
function soundLabel() {
  $('sound').innerHTML =
    icon(muted ? 'mute' : 'sound', 18) +
    '<span>Sound ' +
    (muted ? 'off' : 'on') +
    '</span>';
  $('sound').setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute sound');
  $('sound').setAttribute('aria-pressed', String(!muted));
}
$('sound').onclick = () => {
  muted = !muted;
  if (muted) {
    stopPlayback();
    void soundContext?.suspend();
  } else playNotes([523]);
  try {
    localStorage.setItem('imagine-muted', String(muted));
  } catch {
    /* Tab-only preference. */
  }
  soundLabel();
};
let micPending = false,
  recordTimeout,
  pressedAt = 0,
  heldAndReleased = false;
const mic = $('mic');
mic.onpointerdown = (event) => {
  if (event.button !== 0) return;
  pressedAt = performance.now();
  heldAndReleased = false;
  mic.setPointerCapture(event.pointerId);
  void toggleRecording();
};
mic.onpointerup = () => {
  if (performance.now() - pressedAt < 350) return;
  heldAndReleased = true;
  if (recorder?.state === 'recording') recorder.stop();
};
mic.onpointercancel = () => {
  heldAndReleased = true;
  if (recorder?.state === 'recording') recorder.stop();
};
mic.onclick = (event) => {
  // Keyboard and assistive-device activation has no pointerdown event.
  if (event.detail === 0) {
    heldAndReleased = false;
    void toggleRecording();
  }
};
async function toggleRecording() {
  if (recorder?.state === 'recording') {
    recorder.stop();
    return;
  }
  if (micPending) return;
  if (!status?.providers?.gradium) {
    note(
      'Voice input needs a Gradium connection. Type an idea or choose one below.',
    );
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    note('This browser cannot record audio. Type your idea below.');
    return;
  }
  micPending = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (heldAndReleased || busy || phase !== 'build') {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    recorder = new MediaRecorder(stream);
    const mime = recorder.mimeType;
    const ticket = ++generation;
    const parts = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    recorder.onstop = async () => {
      clearTimeout(recordTimeout);
      stream.getTracks().forEach((track) => track.stop());
      $('mic').classList.remove('recording');
      $('mic').setAttribute('aria-label', 'Record an idea');
      $('mic').title = 'Record an idea';
      if (ticket !== generation || phase !== 'build') return;
      note('Transcribing your idea…');
      try {
        const wav = await toWav(new Blob(parts, { type: mime }));
        const result = await api('voice/transcribe', undefined, {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: wav,
        });
        if (ticket !== generation || phase !== 'build') return;
        $('idea').value = result.text.slice(0, $('idea').maxLength);
        pick = '';
        clearPreview();
        drawButtons();
        $('idea').focus();
      } catch (error) {
        note(error.message);
      }
    };
    recorder.start();
    recordTimeout = setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, 15000);
    $('mic').classList.add('recording');
    $('mic').setAttribute('aria-label', 'Stop recording');
    $('mic').title = 'Stop recording';
    note('Listening… release after speaking, or tap again to finish.');
  } catch (error) {
    stream?.getTracks().forEach((t) => t.stop());
    note(
      error.name === 'NotAllowedError'
        ? 'Microphone access was declined. Type your idea instead.'
        : error.message,
    );
  } finally {
    micPending = false;
  }
}
const panel = $('panel'),
  content = $('panel-inner');
panel.querySelector('.close').onclick = () => panel.close();
panel.addEventListener('click', (e) => {
  if (
    e.target === panel &&
    (e.clientX < panel.getBoundingClientRect().left ||
      e.clientX > panel.getBoundingClientRect().right ||
      e.clientY < panel.getBoundingClientRect().top ||
      e.clientY > panel.getBoundingClientRect().bottom)
  )
    panel.close();
});
function openPanel(title, html) {
  content.innerHTML =
    '<span class="small-label">IMAGINE IT!</span><h2 id="panel-title"></h2>' +
    html;
  $('panel-title').textContent = title;
  panel.setAttribute('aria-labelledby', 'panel-title');
  if (!panel.open) panel.showModal();
}
$('help').onclick = () =>
  openPanel(
    'Field guide',
    '<ol><li><b>Imagine an object.</b> Type a suggestion, record one, or pick from the shelf. Review its energy cost, then create it.</li><li><b>Build a crossing.</b> Drag the drawing across the gap. Use Q and E to rotate it, or use the arrow keys to adjust its position on the board.</li><li><b>Run the puzzle.</b> Milo walks toward the flag. Use the left and right arrows to steer. Reset to move your object and try again.</li></ol>',
  );
$('stats-button').onclick = async () => {
  openPanel(
    'Puzzle stats',
    '<p id="stat-info" role="status">Loading completed attempts…</p><div id="stat-values" class="stats-grid"></div><button class="action run" id="fresh">Start fresh round</button>',
  );
  $('fresh').disabled = busy || phase === 'running';
  $('fresh').onclick = async () => {
    $('fresh').disabled = true;
    try {
      const next = await api('reset', {});
      status = next;
      paintEnergy(next.energy);
      game.destroy();
      // A new session gets an empty inventory and a newly mounted scene.
      location.reload();
    } catch (error) {
      setText($('stat-info'), error.message);
      $('fresh').disabled = false;
    }
  };
  try {
    const stats = await api('stats');
    if (!$('stat-info')) return;
    $('stat-info').textContent =
      stats.source === 'clickhouse'
        ? 'Completed rounds recorded in ClickHouse.'
        : 'Completed rounds recorded locally.';
    for (const [key, label] of [
      ['attempts', 'Attempts'],
      ['wins', 'Crossings'],
      ['objectTypes', 'Types'],
    ]) {
      const cell = document.createElement('div'),
        n = document.createElement('b');
      cell.className = 'stat';
      n.textContent = stats[key];
      cell.append(n, label);
      $('stat-values').append(cell);
    }
  } catch (error) {
    if ($('stat-info')) setText($('stat-info'), error.message);
  }
};
async function updateAttempts() {
  try {
    const { attempts } = await api('stats');
    $('total-attempts').textContent =
      '· ' + attempts + (attempts === 1 ? ' attempt' : ' attempts');
  } catch {
    /* The stats dialog shows retrieval errors when opened. */
  }
}
async function syncRound() {
  status = await api('status');
  paintEnergy(status.energy, status.maxEnergy);
  if (status.asset && status.asset.id !== active?.id) {
    await placeDrawing(status.asset);
    say('Your drawing is ready. Where should it go?');
  }
}

async function initialize() {
  soundLabel();
  drawButtons();
  try {
    await syncRound();
  } catch {
    note(
      status
        ? 'This drawing could not be placed. Choose another object from the shelf.'
        : 'The lab is offline. Refresh to reconnect.',
    );
  } finally {
    drawButtons();
    if (status) void updateAttempts();
  }
}
void initialize();
