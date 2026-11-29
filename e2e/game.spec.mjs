import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const drawings = [
  {
    id: 'baguette-fixture',
    name: 'Golden baguette',
    sizeClass: 'long',
    prompt: 'a long golden baguette',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 14"><rect x="1" y="1" width="118" height="12" rx="6" fill="#d79c44"/></svg>',
  },
  {
    id: 'banana-fixture',
    name: 'Curved banana',
    sizeClass: 'small',
    prompt: 'a curved banana',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50"><path d="M3 4 Q33 44 76 8 Q45 77 3 4Z" fill="#fbc752"/></svg>',
  },
].map((asset) => ({ ...asset, source: 'espresso' }));

async function providerStatus(page, providers = { gradium: true, espresso: true }) {
  await page.route('**/api/status', async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({
      response,
      json: {
        ...status,
        providers: { ...status.providers, ...providers },
      },
    });
  });
}

// A controlled microphone feeds real PCM into the game's AudioWorklet. The
// socket fixture supplies Gradium's transcripts only after receiving that PCM.
async function spokenInput(page, { disconnect = false, delayedService = false } = {}) {
  await page.addInitScript(() => {
    const openMicrophone = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.voiceInput = { tracks: [], volume: null };
    navigator.mediaDevices.getUserMedia = async (...args) => {
      const physical = await openMicrophone(...args);
      const context = new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      const output = context.createMediaStreamDestination();
      oscillator.frequency.value = 290;
      volume.gain.value = 0;
      oscillator.connect(volume).connect(output);
      oscillator.start();
      const track = output.stream.getAudioTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        physical.getTracks().forEach(track => track.stop());
        void context.close();
      };
      window.voiceInput.tracks.push(track);
      window.voiceInput.volume = volume.gain;
      return output.stream;
    };
  });
  const sessions = [];
  let utterance;
  await page.routeWebSocket(url => url.pathname === '/api/voice/stream', socket => {
    const session = { ...utterance, sent: '', bytes: 0, ended: false };
    sessions.push(session);
    session.ready = () => socket.send(JSON.stringify({ type: 'ready' }));
    if (!delayedService) session.ready();
    socket.onMessage(message => {
      if (typeof message !== 'string') {
        session.bytes += message.length;
        if (disconnect) return socket.close();
        if (session.sent !== session.partial) {
          session.sent = session.partial;
          socket.send(JSON.stringify({ type: 'partial', text: session.partial }));
        }
      } else if (JSON.parse(message).type === 'end') {
        session.ended = true;
        session.finish = () => {
          // The relay can receive the last word while it drains buffered audio.
          if (session.sent !== session.text)
            socket.send(JSON.stringify({ type: 'partial', text: session.text }));
          socket.send(JSON.stringify({ type: 'final', text: session.text }));
        };
        if (!delayedService) session.finish();
      }
    });
  });
  const mic = page.locator('#mic');
  const setVolume = value => page.evaluate(value => { window.voiceInput.volume.value = value; }, value);
  async function begin(text, partial = text, state = /^(listening|speaking)$/) {
    await expect(mic).toHaveAttribute('data-state', state);
    await expect.poll(() => page.evaluate(() => window.voiceInput.tracks.at(-1)?.readyState)).toBe('live');
    utterance = { text, partial };
    const count = sessions.length;
    await setVolume(.25);
    if (delayedService) await expect.poll(() => sessions.length).toBe(count + 1);
    else await expect.poll(() => sessions[count]?.bytes || 0).toBeGreaterThan(0);
  }
  async function end() {
    const current = sessions.at(-1);
    await setVolume(0);
    if (!disconnect) await expect.poll(() => current.ended).toBe(true);
  }
  return {
    sessions, begin, end,
    partial(text) { sessions.at(-1).partial = text; },
    async say(text) { await begin(text); await end(); },
  };
}

// Serve valid mono PCM so Chromium decodes and plays audio through the game's own audio graph.
function guideWave(seconds) {
  const sampleRate = 8000;
  const samples = sampleRate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    wav.writeInt16LE(Math.round(1000 * Math.sin(2 * Math.PI * 175 * i / sampleRate)), 44 + 2 * i);
  }
  return wav;
}

async function guideAudio(page, seconds, cueLengths = {}) {
  await page.addInitScript(() => {
    window.guideAudio = [];
    const decodedSpeech = new WeakSet();
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (...args) {
      const buffer = await decode.apply(this, args);
      decodedSpeech.add(buffer);
      return buffer;
    };
    const play = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!decodedSpeech.has(this.buffer)) return play.apply(this, args);
      const record = { started: this.context.currentTime, duration: this.buffer.duration, elapsed: null };
      window.guideAudio.push(record);
      this.addEventListener('ended', () => { record.elapsed = this.context.currentTime - record.started; });
      return play.apply(this, args);
    };
  });
  const cues = [];
  await page.route('**/api/voice/guide', route => {
    const cue = route.request().postDataJSON().cue;
    cues.push(cue);
    return route.fulfill({ contentType: 'audio/wav', body: guideWave(cueLengths[cue] ?? seconds) });
  });
  return cues;
}

async function openWorld(page) {
  await page.goto('/');
  await expect(page.locator('#game > svg')).toBeVisible();
  await expect(page.locator('#mic')).not.toHaveAttribute('data-state', 'loading');
}

async function position(page) {
  return page.locator('[data-role="milo"]').evaluate((actor) => {
    const position = actor.transform.baseVal.getItem(0).matrix;
    return [position.e, position.f];
  });
}

async function expectRiftReturn(page) {
  const walker = page.locator('[data-role="milo"]');
  await expect(walker).toHaveAttribute('visibility', 'hidden');
  const feet = async () => (await position(page))[1];
  const sample = { intervals: [12, 16] };
  await expect.poll(feet, sample).toBeLessThan(130);
  await expect(walker).toBeVisible();
  expect(Math.abs((await position(page))[0] - 260)).toBeLessThan(2);
  await expect.poll(async () => {
    const y = await feet();
    return y > 150 && y < 255;
  }, sample).toBe(true);
  await expect.poll(feet, sample).toBeGreaterThan(296);
  expect(Math.abs((await position(page))[0] - 260)).toBeLessThan(3);
}

async function walkUntil(page, key, condition) {
  await page.keyboard.down(key);
  try {
    await expect.poll(condition, { intervals: [15, 20] }).toBe(true);
  } finally {
    await page.keyboard.up(key);
  }
}

async function piecePosition(piece) {
  return piece.evaluate((node) => {
    const transform = node.transform.baseVal.getItem(0).matrix;
    return { x: transform.e, y: transform.f };
  });
}

async function restorePieces(page, assets) {
  await page.route('**/api/status', async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({ response, json: { ...status, inventory: assets } });
  });
}

async function withinViewport(page) {
  const dimensions = await page.evaluate(() => {
    const { width, height } = document
      .getElementById('stage')
      .getBoundingClientRect();
    return [
      width,
      height,
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
      innerWidth,
      innerHeight,
    ];
  });
  expect(dimensions.slice(0, 2)).toEqual(dimensions.slice(4));
  expect(dimensions.slice(2, 4)).toEqual(dimensions.slice(4));
}

test('the full room stays fixed as the small guardian walks and jumps', async ({
  page,
}) => {
  await openWorld(page);
  await withinViewport(page);
  await expect(page.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Controls', exact: true })).toBeVisible();
  await expect(page.locator('textarea, input, form, dialog')).toHaveCount(0);
  const room = page.locator('#game > svg');
  await expect(room).toHaveAttribute('viewBox', '0 0 960 480');
  await expect(room.locator('[data-role="finish-flag"]')).toBeVisible();
  const initialRoom = await room.getAttribute('viewBox');
  const guardianHeight = await page
    .locator('[data-role="milo"]')
    .evaluate(
      (actor) =>
        actor.getBoundingClientRect().height /
        actor.ownerSVGElement.getScreenCTM().d,
    );
  expect(guardianHeight).toBeGreaterThan(10);
  expect(guardianHeight).toBeLessThan(65);
  const [startX] = await position(page);
  await page.keyboard.down('ArrowRight');
  try {
    await expect
      .poll(async () => (await position(page))[0])
      .toBeGreaterThan(startX + 24);
  } finally {
    await page.keyboard.up('ArrowRight');
  }
  const [, ground] = await position(page);
  await page.keyboard.press('Space');
  await expect
    .poll(async () => (await position(page))[1], { intervals: [20, 30] })
    .toBeLessThan(ground - 8);
  await expect(room).toHaveAttribute('viewBox', initialRoom);
});

test('the courier looks at the player when idle and turns toward travel', async ({ page }) => {
  await openWorld(page);
  const face = page.locator('[data-gaze="front"]');
  const profile = page.locator('[data-gaze="profile"]');
  const direction = () => profile.evaluate(node =>
    getComputedStyle(node).display === 'none' ? 0 : Math.sign(node.getScreenCTM().a));
  await expect(face).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await expect.poll(direction).toBe(1);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowLeft');
  await expect.poll(direction, { intervals: [20] }).toBe(-1);
  await page.keyboard.up('ArrowLeft');
  await expect(face).toBeVisible();
});

test('the courier falls completely out of the abyss and drops from the ceiling crack onto the bank', async ({ page }) => {
  await openWorld(page);
  await page.keyboard.down('ArrowRight');
  try {
    await expect.poll(async () => (await position(page))[1], { intervals: [16] }).toBeGreaterThan(520);
  } finally {
    await page.keyboard.up('ArrowRight');
  }
  await expect(page.locator('#game')).toHaveAttribute('data-outcome', 'failure');
  await expectRiftReturn(page);
});

test('the beetle walks slowly across the flag with alternating legs in both directions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await openWorld(page);
  const warden = page.locator('[data-role="gate-warden"]');
  const { x: flag } = await piecePosition(page.locator('[data-role="finish-flag"]'));
  const start = (await piecePosition(warden)).x;
  await page.clock.runFor(1000);
  const distance = Math.abs((await piecePosition(warden)).x - start);
  expect(distance).toBeGreaterThan(15);
  expect(distance).toBeLessThan(33);
  const feet = () => warden.locator('[data-toe]').evaluateAll(toes =>
    toes.map(toe => {
      const box = toe.getBBox();
      return box.y + box.height;
    }));
  const strides = [];
  for (let i = 0; i < 15; i++) {
    strides.push(await feet());
    await page.clock.runFor(65);
  }
  expect(strides[0].length).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < strides[0].length; i++) {
    const heights = strides.map(step => step[i]);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(1);
  }
  // Opposing legs take turns lifting while the supporting foot stays planted.
  const relative = strides.map(step => step[0] - step[1]);
  expect(Math.min(...relative)).toBeLessThan(-2);
  expect(Math.max(...relative)).toBeGreaterThan(2);
  let previous = (await piecePosition(warden)).x;
  let crossedRight = false, crossedLeft = false;
  for (let i = 0; i < 32 && !(crossedRight && crossedLeft); i++) {
    await page.clock.runFor(400);
    const { x } = await piecePosition(warden);
    crossedRight ||= previous < flag && x >= flag;
    crossedLeft ||= previous > flag && x <= flag;
    previous = x;
  }
  expect(crossedRight).toBe(true);
  expect(crossedLeft).toBe(true);
  await expect(warden).toHaveAttribute('data-state', 'patrol');
  expect((await position(page))[0]).toBeLessThan(100);
});

test('the moths, rift and standard move in the room and settle under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWorld(page);
  const moth = page.locator('.hollow-moth-flight').first();
  const rift = page.locator('[data-role="ceiling-rift"]');
  const fold = page.locator('[data-cloth] use').last();
  const active = (group) => group.evaluate(node => node.getAnimations({ subtree: true }).length);
  expect(await active(moth)).toBeGreaterThan(0);
  expect(await active(rift)).toBeGreaterThan(0);
  const initial = await fold.getAttribute('transform');
  await expect.poll(() => fold.getAttribute('transform')).not.toBe(initial);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => active(moth)).toBe(0);
  await expect.poll(() => active(rift)).toBe(0);
  await expect(fold).toHaveAttribute('transform', 'matrix(1 0 0 1 0 0)');
});

test('a fall queues a spoken reply after Vesper finishes the greeting with the microphone still open', async ({
  page, context,
}) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page);
  const cues = await guideAudio(page, 5);
  await openWorld(page);
  const game = page.locator('#game');
  const caption = page.locator('#caption');
  await expect(game).toHaveAttribute('data-expression', 'speaking');
  expect(await page.evaluate(() => window.voiceInput.tracks.some(track => track.readyState === 'live'))).toBe(true);
  const greeting = await caption.textContent();
  await page.keyboard.down('ArrowRight');
  try {
    await expect(game).toHaveAttribute('data-outcome', 'failure');
  } finally {
    await page.keyboard.up('ArrowRight');
  }
  await expect(caption).toHaveText(greeting);
  await expect(caption).toContainText('halfway across', { timeout: 7500 });
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(2);
  expect(cues).toEqual(['greeting', 'firstFall']);
  expect(voice.sessions).toHaveLength(0);
});

test('muting the microphone lets Vesper finish a line and still voice the next gameplay event', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  await spokenInput(page);
  const cues = await guideAudio(page, 2);
  await openWorld(page);
  const mic = page.locator('#mic');
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(1);
  await page.keyboard.press('m');
  await expect(mic).toHaveAttribute('data-muted', 'true');
  expect(await page.evaluate(() => window.voiceInput.tracks.every(track => track.readyState === 'ended'))).toBe(true);
  await walkUntil(page, 'ArrowRight', async () => (await page.locator('#game').getAttribute('data-outcome')) === 'failure');
  await expect(page.locator('#caption')).toContainText('halfway across');
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(2);
  expect(await page.evaluate(() => window.guideAudio[0].elapsed)).toBeGreaterThan(1.8);
  expect(cues).toEqual(['greeting', 'firstFall']);
  await expect(mic).toHaveAttribute('data-muted', 'true');
});

test('speech streams partial subtitles and automatically summons two distinct physical drawings', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page);
  const requests = [];
  await page.route('**/api/objects', async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const asset = drawings.find((drawing) => drawing.prompt === body.prompt);
    if (!asset)
      return route.fulfill({ status: 400, json: { error: 'Unknown fixture' } });
    await route.fulfill({ json: { asset, energy: null } });
  });
  await openWorld(page);
  const pieces = page.locator('#game [data-role="object"]');
  await page.locator('[data-role="pieces"]').evaluate(layer => {
    window.riftArrivals = {};
    new MutationObserver(records => {
      for (const record of records) {
        for (const piece of record.addedNodes) {
          const transforms = piece.transform.baseVal;
          const bounds = piece.querySelector('image').getBBox();
          const center = new DOMPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
          const matrix = Array.from(transforms).reduce((m, t) => m.multiply(t.matrix), new DOMMatrix());
          const point = center.matrixTransform(matrix);
          window.riftArrivals[piece.dataset.objectId] = { x: point.x, y: point.y, scale: matrix.a };
        }
      }
    }).observe(layer, { childList: true });
  });
  for (const [index, asset] of drawings.entries()) {
    const utterance = index === 0 ? asset.prompt : 'please ' + asset.prompt;
    const words = utterance.split(' ');
    const player = page.locator('#player-caption');
    await voice.begin(utterance, words[0]);
    await expect(player).toHaveText(words[0]);
    await expect(player).toBeVisible();
    const phrase = words.slice(0, -1).join(' ');
    voice.partial(phrase);
    await expect(player).toHaveText(phrase);
    await expect(page.locator('#mic')).toHaveAttribute(
      'data-state',
      'hearing',
    );
    await expect(page.locator('#game')).toHaveAttribute('data-expression', 'listening');
    expect(requests).toHaveLength(index);
    await voice.end();
    await expect(player).toHaveText(utterance);
    await expect(pieces).toHaveCount(index + 1);
    const piece = page.locator('[data-object-id="' + asset.id + '"]');
    const entry = await page.evaluate(id => window.riftArrivals[id], asset.id);
    expect(Math.abs(entry.x - 260)).toBeLessThan(8);
    expect(Math.abs(entry.y - 40)).toBeLessThan(8);
    expect(entry.scale).toBeLessThan(1);
    await expect
      .poll(async () => (await piecePosition(piece)).y)
      .toBeGreaterThan(entry.y + 60);
    expect(requests[index]).toMatchObject({
      prompt: asset.prompt,
      voice: true,
    });
    expect(voice.sessions[index].bytes).toBeGreaterThan(0);
  }
  expect(new Set(requests.map((body) => body.requestId)).size).toBe(2);
  await expect(page.locator('g[data-light]')).toHaveCount(0);
  for (const [index, drawing] of drawings.entries()) {
    const source = await pieces
      .nth(index)
      .locator('image')
      .evaluate(async (image) =>
        (await fetch(image.getAttribute('href'))).text(),
      );
    expect(source).toBe(drawing.svg);
  }
});

test('the player’s live words and Vesper’s reply remain visible in separate subtitles', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page);
  const cues = await guideAudio(page, 2);
  await openWorld(page);
  const player = page.locator('#player-caption');
  const guide = page.locator('#caption');
  await expect(player).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(1);
  await voice.begin('hello Vesper', 'hello');
  await expect(player).toHaveText('hello');
  await voice.end();
  await expect(guide).toContainText('I’m Vesper');
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(2);
  expect(cues).toEqual(['greeting', 'hello']);
  await expect(player).toHaveText('hello Vesper');
  const [playerBox, guideBox] = await Promise.all([player.boundingBox(), guide.boundingBox()]);
  expect(playerBox && guideBox).toBeTruthy();
  expect(playerBox.y + playerBox.height <= guideBox.y + 1 ||
    guideBox.y + guideBox.height <= playerBox.y + 1).toBe(true);
  await expect(player).toBeHidden({ timeout: 6000 });
});

test('Vesper requests browser speech when the guide audio service is unavailable', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  await spokenInput(page);
  const cues = [];
  await page.route('**/api/voice/guide', route => {
    cues.push(route.request().postDataJSON().cue);
    return route.fulfill({ status: 503, body: '' });
  });
  await page.addInitScript(() => {
    window.browserLines = [];
    const speak = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = line => { window.browserLines.push(line.text); speak(line); };
  });
  await openWorld(page);
  const caption = page.locator('#caption');
  await expect(caption).toContainText('cross this abyss');
  const greeting = await caption.innerText();
  await expect.poll(() => page.evaluate(() => window.browserLines)).toEqual([greeting]);
  expect(cues).toEqual(['greeting']);
});

test('a short utterance shows a late partial while the speech service finishes the stream', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page, { delayedService: true });
  await guideAudio(page, .25);
  let uploads = 0;
  page.on('request', req => {
    if (new URL(req.url()).pathname === '/api/voice/transcribe') uploads++;
  });
  await openWorld(page);
  await expect.poll(() => page.evaluate(() => window.guideAudio[0]?.elapsed ?? 0)).toBeGreaterThan(0);
  await voice.begin('hello Vesper', 'hello');
  const paused = voice.end();
  const mic = page.locator('#mic');
  await expect(mic).toHaveAttribute('data-state', 'transcribing');
  const session = voice.sessions[0];
  session.ready();
  await paused;
  const player = page.locator('#player-caption');
  await expect(player).toHaveText('hello');
  await expect(player).toBeVisible();
  await expect(mic).toHaveAttribute('data-state', 'transcribing');
  session.finish();
  await expect(player).toHaveText('hello Vesper');
  await expect(page.locator('#caption')).toContainText('I’m Vesper');
  expect(session.bytes).toBeGreaterThan(0);
  expect(uploads).toBe(0);
});

test('M cancels an utterance, releases the microphone, and rearms hands-free capture', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page);
  const routed = [];
  page.on('request', req => {
    if (new URL(req.url()).pathname === '/api/voice/intent') routed.push(req.postDataJSON().text);
  });
  await openWorld(page);
  const mic = page.locator('#mic');
  await expect(page.locator('button#mic')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.voiceInput.tracks.length)).toBe(1);
  await voice.begin('please a telescope');
  const player = page.locator('#player-caption');
  await expect(player).toHaveText('please a telescope');
  await page.keyboard.press('m');
  await expect(player).toBeHidden();
  await expect(mic).toHaveAttribute('data-muted', 'true');
  await expect(mic).toBeVisible();
  expect(await page.evaluate(() => window.voiceInput.tracks[0].readyState)).toBe('ended');
  await page.keyboard.press('m');
  await expect(mic).toHaveAttribute('data-state', 'listening');
  await voice.say('hello Vesper');
  await expect(page.locator('#caption')).toContainText(/hello/i);
  expect(routed).toEqual(['hello Vesper']);
  await expect(page.locator('[data-role="object"]')).toHaveCount(0);
  await page.keyboard.press('m');
  await expect(mic).toHaveAttribute('data-muted', 'true');
  await page.reload();
  await expect(mic).toHaveAttribute('data-state', 'muted');
  expect(await page.evaluate(() => window.voiceInput.tracks.length)).toBe(0);
});

test('Vesper ignores background conversation, answers help, and clears the cave on a spoken restart', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const asset = drawings[1];
  const voice = await spokenInput(page);
  const prompts = [];
  await page.route('**/api/objects', route => {
    prompts.push(route.request().postDataJSON().prompt);
    return route.fulfill({ json: { asset, energy: null } });
  });
  await page.route('**/api/reset', async route => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({ response, json: {
      ...status, providers: { ...status.providers, gradium: true, espresso: true },
    } });
  });
  await openWorld(page);
  const opening = await page.locator('#caption').innerText();
  const [ignored] = await Promise.all([
    page.waitForResponse(resp => new URL(resp.url()).pathname === '/api/voice/intent'),
    voice.say('It is raining outside today'),
  ]);
  expect(await ignored.json()).toMatchObject({ intent: 'ignore' });
  expect(prompts).toEqual([]);
  await voice.say('Vesper, how do I play?');
  await expect(page.locator('#caption')).toContainText(/draw|summon|banana/i);
  expect(prompts).toEqual([]);
  await voice.say('please ' + asset.prompt);
  const pieces = page.locator('[data-role="object"]');
  await expect(pieces).toHaveCount(1);
  const [reset] = await Promise.all([
    page.waitForResponse(resp => new URL(resp.url()).pathname === '/api/reset'),
    voice.say('new round'),
  ]);
  expect(reset.ok()).toBeTruthy();
  await expect(page.locator('#caption')).toHaveText(opening);
  await expect(pieces).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.voiceInput.tracks.at(-1)?.readyState)).toBe('live');
  expect(prompts).toEqual([asset.prompt]);
});

async function pendingDrawings(page, context) {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page);
  const requests = [];
  await page.route('**/api/objects', route => {
    requests.push({ route, ...route.request().postDataJSON() });
  });
  await openWorld(page);
  const queue = page.locator('#drawing-queue');
  const names = queue.locator('li [data-role="queue-name"]');
  const arrive = (index, id) => requests[index].route.fulfill({
    json: { asset: {
      ...drawings[1], id, name: requests[index].prompt, prompt: requests[index].prompt,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 30"><ellipse cx="25" cy="15" rx="24" ry="14" fill="#edc95d"/></svg>',
    }, energy: null },
  });
  return { voice, requests, queue, names, arrive };
}

async function watchRiftChanges(page) {
  await page.locator('[data-role="ceiling-rift"]').evaluate(rift => {
    window.riftChanges = [];
    const reflection = rift.querySelector('[data-rift-reflection]');
    new MutationObserver(records => {
      records.forEach((record, index) => {
        const next = index + 1 < records.length ? records[index + 1].oldValue : rift.dataset.anticipating;
        if (next === record.oldValue) return;
        const change = {
          active: next === 'true',
          visibleDrawing: !!document.querySelector('[data-role="object"][visibility="visible"]'),
          at: performance.now(),
          light: [],
        };
        window.riftChanges.push(change);
        function sample() {
          if (window.riftChanges.at(-1) !== change) return;
          const elapsed = performance.now() - change.at;
          change.light.push({ elapsed, level: Number(getComputedStyle(reflection).opacity) });
          if (elapsed < 1150) requestAnimationFrame(sample);
        }
        sample();
      });
    }).observe(rift, { attributes: true, attributeFilter: ['data-anticipating'], attributeOldValue: true });
  });
}

test('the rift rumble grows deeper and louder before a saved drawing, then fades or cancels', async ({page, context}) => {
  const {voice, requests, arrive} = await pendingDrawings(page, context);
  await page.keyboard.press('Shift');
  await page.evaluate(() => {
    window.rumbleRuns = [];
    const stops = new WeakMap();
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function(at) {
      const trace = stops.get(this);
      if (trace) trace.release = at - this.context.currentTime;
      return stop.apply(this, arguments);
    };
    const connect = AudioBufferSourceNode.prototype.connect;
    AudioBufferSourceNode.prototype.connect = function(destination, ...args) {
      const connected = connect.call(this, destination, ...args);
      if (!this.loop || !(destination instanceof GainNode)) return connected;
      const trace = {samples: [], ended: false};
      window.rumbleRuns.push(trace);
      stops.set(this, trace);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      destination.connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const started = this.context.currentTime;
      const sample = () => {
        if (trace.ended) return;
        analyser.getFloatTimeDomainData(data);
        const rms = Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
        trace.samples.push({elapsed: this.context.currentTime - started, rate: this.playbackRate.value, rms});
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      this.addEventListener('ended', () => { trace.ended = true; analyser.disconnect(); });
      return connected;
    };
  });
  await voice.say('spawn banana');
  await expect.poll(() => requests.length).toBe(1);
  const samples = await page.evaluate(() => window.rumbleRuns[0].samples);
  function average(start, end, field) {
    const interval = samples.filter(s => s.elapsed >= start && s.elapsed < end);
    expect(interval.length).toBeGreaterThan(0);
    return interval.reduce((sum, s) => sum + s[field], 0) / interval.length;
  }
  expect(average(.8, 1, 'rms')).toBeGreaterThan(3 * average(.1, .3, 'rms'));
  expect(average(.8, 1, 'rate')).toBeLessThan(.8 * average(.1, .3, 'rate'));
  await arrive(0, 'rumbling-banana');
  await expect(page.locator('[data-object-id="rumbling-banana"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.rumbleRuns[0].ended)).toBe(true);
  expect(await page.evaluate(() => window.rumbleRuns[0].release)).toBeCloseTo(.30, 2);
  await Promise.all([
    voice.say('spawn rock'),
    (async () => {
      await page.waitForFunction(() => window.rumbleRuns.length === 2);
      await page.keyboard.press('m');
    })(),
  ]);
  await expect.poll(() => page.evaluate(() => window.rumbleRuns[1].ended)).toBe(true);
  expect(await page.evaluate(() => window.rumbleRuns[1].samples.at(-1)?.elapsed ?? 0)).toBeLessThan(1);
  expect(await page.evaluate(() => window.rumbleRuns[1].release)).toBeCloseTo(.06, 2);
  expect(requests).toHaveLength(1);
});

for (const motion of ['no-preference', 'reduce']) {
  test('a spoken saved drawing lights the rift until emergence with motion set to ' + motion, async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const { voice, requests, queue, arrive } = await pendingDrawings(page, context);
    const rift = page.locator('[data-role="ceiling-rift"]');
    const glow = rift.locator('[data-rift-anticipation]');
    const leak = rift.locator('[data-rift-leak]');
    await expect(rift).toHaveAttribute('data-anticipating', 'false');
    const resting = motion === 'reduce' ? await page.screenshot({ scale: 'css' }) : null;
    await watchRiftChanges(page);
    await voice.say('spawn banana');
    await expect(rift).toHaveAttribute('data-anticipating', 'true');
    await expect(page.locator('#rift-status')).toHaveText('The rift is opening for banana.');
    await expect(queue).toBeHidden();
    await expect(page.locator('[data-role="object"]')).toHaveCount(0);
    const opacity = () => glow.evaluate(node => Number(getComputedStyle(node).opacity));
    await expect.poll(opacity).toBeGreaterThan(.45);
    if (motion === 'reduce') {
      const brightness = await screenshotBrightnessChange(page, resting, '[data-role="ceiling-rift"]', {
        seam: [250, 52], ceiling: [196, 50], wallArch: [276, 106], air: [245, 127],
      });
      expect(brightness.seam).toBeGreaterThan(2);
      expect(brightness.ceiling).toBeGreaterThan(4);
      expect(brightness.wallArch).toBeGreaterThan(3);
      expect(Math.abs(brightness.air)).toBeLessThan(1);
      await expect(leak).toBeHidden();
      expect(await glow.evaluate(node => node.getAnimations({ subtree: true }).length)).toBe(0);
      await expect(rift.locator('[data-rift-mouth]')).toHaveCSS('transform', 'none');
    } else {
      await expect(leak).toBeVisible();
      const fall = await leak.evaluate(node => {
        const animation = node.getAnimations({ subtree: true }).find(a => a.playState === 'running');
        if (!animation) return 0;
        const { delay, duration } = animation.effect.getTiming();
        const heightAt = progress => {
          animation.currentTime = delay + progress * duration;
          return new DOMMatrixReadOnly(getComputedStyle(animation.effect.target).transform).f;
        };
        return heightAt(.75) - heightAt(.2);
      });
      expect(fall).toBeGreaterThan(4);
    }
    await expect.poll(() => requests.length).toBe(1);
    await expect(rift).toHaveAttribute('data-anticipating', 'true');
    if (motion === 'no-preference') {
      const levels = await page.evaluate(() => window.riftChanges[0].light);
      const at = ms => levels.find(s => s.elapsed >= ms)?.level;
      expect(at(100)).toBeLessThan(.2);
      expect(at(500)).toBeGreaterThan(.35);
      expect(at(500)).toBeLessThan(.7);
      expect(at(900)).toBeGreaterThan(.9);
    }
    await arrive(0, 'summoned-banana');
    await expect(page.locator('[data-object-id="summoned-banana"]')).toBeVisible();
    await expect(rift).toHaveAttribute('data-anticipating', 'false');
    await expect(page.locator('#rift-status')).toBeEmpty();
    expect(await page.evaluate(() => window.riftChanges.map(({ active, visibleDrawing }) => [active, visibleDrawing])))
      .toEqual([[true, false], [false, true]]);
    await expect.poll(opacity).toBe(0);
    await expect(rift.locator('[data-rift-reflection]')).toHaveCSS('opacity', '0');
    if (motion === 'no-preference') {
      const after = await page.evaluate(() => window.riftChanges[1].light);
      expect(after[0].level).toBeGreaterThan(.9);
      const fading = after.find(s => s.elapsed >= 360)?.level;
      expect(fading).toBeGreaterThan(.12);
      expect(fading).toBeLessThan(.7);
    }
    if (motion === 'reduce') {
      await expect(rift.locator('[data-rift-ejecta]').first()).toBeHidden();
      expect(await rift.locator('[data-rift-ejecta]').evaluateAll(nodes =>
        nodes.some(node => node.getAnimations().length > 0))).toBe(false);
    }
  });
}

test('saved drawings get separate one-second rift openings while an earlier custom drawing is still generating', async ({ page, context }) => {
  const { voice, requests, queue, names, arrive } = await pendingDrawings(page, context);
  const rift = page.locator('[data-role="ceiling-rift"]');
  const status = page.locator('#rift-status');
  await watchRiftChanges(page);
  await voice.say('spawn striped marble');
  await expect.poll(() => requests.map(request => request.prompt)).toEqual(['striped marble']);
  await expect(names).toHaveText(['striped marble']);
  await expect(rift).toHaveAttribute('data-anticipating', 'false');
  await voice.say('spawn a banana');
  await expect(status).toContainText('banana');
  await voice.say('spawn a rock');
  for (const [index, name] of [[1, 'banana'], [2, 'rock']]) {
    await expect(status).toContainText(name);
    await expect(rift).toHaveAttribute('data-anticipating', 'true');
    await expect.poll(() => requests.length).toBe(index + 1);
    expect(requests[index].prompt).toContain(name);
    await expect(names).toHaveText(['striped marble']);
    await expect(page.locator('[data-role="object"]')).toHaveCount(index - 1);
    await arrive(index, name);
    await expect(page.locator('[data-object-id="' + name + '"]')).toBeVisible();
  }
  await expect(queue).toBeVisible();
  await expect(names).toHaveText(['striped marble']);
  await expect(status).toBeEmpty();
  await expect(rift).toHaveAttribute('data-anticipating', 'false');
  const changes = await page.evaluate(() => window.riftChanges);
  expect(changes.map(change => change.active)).toEqual([true, false, true, false]);
  for (const start of [0, 2]) expect(changes[start + 1].at - changes[start].at).toBeGreaterThanOrEqual(1000);
  const secondCharge = changes[2].light.map(sample => sample.level);
  expect(secondCharge[0]).toBeGreaterThan(.8);
  expect(Math.min(...secondCharge)).toBeLessThan(.65);
  expect(secondCharge.at(-1)).toBeGreaterThan(.95);
  await arrive(0, 'marble');
  await expect(page.locator('[data-object-id="marble"]')).toBeVisible();
  await expect(queue).toBeHidden();
  await expect(page.locator('[data-role="object"]')).toHaveCount(3);
});

test('muting during a saved drawing’s one-second wait clears the rift before any drop', async ({ page, context }) => {
  const { voice, requests, queue } = await pendingDrawings(page, context);
  const rift = page.locator('[data-role="ceiling-rift"]');
  await watchRiftChanges(page);
  await Promise.all([
    voice.say('spawn rock'),
    (async () => {
      await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-rift-reflection]')).opacity) > .1);
      await page.keyboard.press('m');
    })(),
  ]);
  await expect(page.locator('#mic')).toHaveAttribute('data-muted', 'true');
  await expect(rift).toHaveAttribute('data-anticipating', 'false');
  await expect(rift.locator('[data-rift-anticipation]')).toHaveCSS('opacity', '0');
  const changes = await page.evaluate(() => window.riftChanges);
  expect(changes.map(change => change.active)).toEqual([true, false]);
  expect(changes[1].at - changes[0].at).toBeLessThan(1000);
  expect(changes[1].light[0].level).toBeGreaterThan(.08);
  expect(changes[1].light.at(-1).level).toBeLessThan(.01);
  await expect.poll(() => page.evaluate(() => performance.now() - window.riftChanges[0].at)).toBeGreaterThan(1100);
  await expect(queue).toBeHidden();
  await expect(page.locator('[data-role="object"]')).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test('spawn banana interrupts Vesper’s playing audio, ignores his echo and summons one saved drawing', async ({ page, context }) => {
  const cues = await guideAudio(page, 12);
  const intents = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/voice/intent') intents.push(request.postDataJSON().text);
  });
  const { voice, requests, names, arrive } = await pendingDrawings(page, context);
  const mic = page.locator('#mic');
  const player = page.locator('#player-caption');
  await expect(mic).toHaveAttribute('data-state', 'speaking');
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(1);
  const greeting = await page.locator('#caption').innerText();
  const echo = greeting.split(/\s+/).slice(0, 7).join(' ');
  const originalTracks = await page.evaluate(() => window.voiceInput.tracks.length);
  await voice.begin(greeting, greeting, 'speaking');
  await voice.end();
  // A leaked guide line finishes on the mic before the player begins speaking.
  await expect.poll(() => page.evaluate(() => window.voiceInput.tracks.length)).toBeGreaterThan(originalTracks);
  await expect(player).toBeHidden();
  expect(await page.evaluate(() => window.guideAudio[0].elapsed)).toBeNull();
  expect(intents).toEqual([]);
  const mixed = echo + ' spawn banana';
  await voice.begin(mixed, echo, 'speaking');
  voice.partial(mixed);
  await expect(player).toHaveText('spawn banana');
  await expect.poll(() => page.evaluate(() => window.guideAudio[0].elapsed)).not.toBeNull();
  const first = await page.evaluate(() => window.guideAudio[0]);
  expect(first.elapsed).toBeLessThan(first.duration - 1);
  await voice.end();
  await expect(names).toHaveCount(0);
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].prompt).toBe('banana');
  expect(intents).toEqual(['spawn banana']);
  await arrive(0, 'barge-banana');
  await expect(page.locator('[data-object-id="barge-banana"]')).toBeVisible();
  await expect(page.locator('#caption')).toContainText('A banana!');
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(2);
  expect(cues).toEqual(['greeting', 'bananaReady']);
});

test('speech queues repeated custom drawings in order and continues after a failed drawing', async ({ page, context }) => {
  const { voice, requests, queue, names, arrive } = await pendingDrawings(page, context);
  await expect(queue).toBeHidden();
  await watchRiftChanges(page);
  // Capture the actual cave contents when the sidebar removes each row.
  await queue.evaluate(list => {
    window.queueDepartures = [];
    let length = 0;
    new MutationObserver(() => {
      const next = list.querySelectorAll('li').length;
      if (next < length) {
        const visible = document.querySelectorAll('[data-role="object"][visibility="visible"]');
        window.queueDepartures.push(Array.from(visible, node => node.dataset.objectId));
      }
      length = next;
    }).observe(list, { childList: true, subtree: true });
  });
  await voice.say('spawn striped marble');
  await expect(names).toHaveText(['striped marble']);
  await expect(queue).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
  await voice.say('summon a ladder');
  await voice.say('please draw striped marble');
  await expect(names).toHaveText(['striped marble', 'a ladder', 'striped marble']);
  expect(requests.map(req => req.prompt)).toEqual(['striped marble']);
  await arrive(0, 'marble-one');
  await expect(page.locator('[data-object-id="marble-one"]')).toBeVisible();
  await expect(names).toHaveText(['a ladder', 'striped marble']);
  await expect.poll(() => requests.length).toBe(2);
  await requests[1].route.fulfill({ status: 503, json: { error: 'The ladder could not be drawn.' } });
  await expect(names).toHaveText(['striped marble']);
  await expect.poll(() => requests.length).toBe(3);
  // Hold the first drawing in the rift so the next one has to wait for real space.
  const first = page.locator('[data-object-id="marble-one"]');
  await expect.poll(async () => (await piecePosition(first)).y).toBeGreaterThan(275);
  await waitForLanding(first);
  const start = await first.evaluate(node => {
    const point = new DOMPoint(0, 0).matrixTransform(node.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  const rift = await page.locator('#game > svg').evaluate(svg => {
    const point = new DOMPoint(260, 65).matrixTransform(svg.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const second = page.locator('[data-object-id="marble-two"]');
  try {
    await page.mouse.move(rift.x, rift.y, { steps: 14 });
    await expect.poll(async () => Math.abs((await piecePosition(first)).y - 65)).toBeLessThan(3);
    await arrive(2, 'marble-two');
    await expect(second).toBeAttached();
    await expect(second).toHaveAttribute('visibility', 'hidden');
    await expect(names).toHaveText(['striped marble']);
  } finally {
    await page.mouse.up();
  }
  await expect(second).toBeVisible();
  await expect(queue).toBeHidden();
  await expect(names).toHaveCount(0);
  expect(requests.map(req => req.prompt)).toEqual(['striped marble', 'a ladder', 'striped marble']);
  expect(new Set(requests.map(req => req.requestId)).size).toBe(3);
  expect(await page.evaluate(() => window.queueDepartures)).toEqual([
    ['marble-one'], ['marble-one'], ['marble-one', 'marble-two'],
  ]);
  expect(await page.evaluate(() => window.riftChanges)).toEqual([]);
});

test('muting clears active and queued drawings and a late result stays out of the cave', async ({ page, context }) => {
  const { voice, requests, queue, names, arrive } = await pendingDrawings(page, context);
  const cancellations = [];
  await page.route('**/api/objects/*', route => {
    if (route.request().method() !== 'DELETE') return route.continue();
    cancellations.push(new URL(route.request().url()).pathname.split('/').at(-1));
    return route.fulfill({ json: { cancelled: true } });
  });
  await voice.say('spawn striped marble');
  await expect.poll(() => requests.length).toBe(1);
  await voice.say('a ladder');
  await expect(names).toHaveText(['striped marble', 'a ladder']);
  await page.keyboard.press('m');
  await expect(queue).toBeHidden();
  await expect(names).toHaveCount(0);
  await expect.poll(() => cancellations).toContain(requests[0].requestId);
  await arrive(0, 'stale-marble');
  await page.keyboard.press('m');
  await voice.say('spawn amber bead');
  await expect(names).toHaveText(['amber bead']);
  await expect.poll(() => requests.length).toBe(2);
  await arrive(1, 'fresh-bead');
  await expect(page.locator('[data-object-id="fresh-bead"]')).toBeVisible();
  await expect(queue).toBeHidden();
  await expect(page.locator('[data-role="object"]')).toHaveCount(1);
  expect(requests.map(req => req.prompt)).toEqual(['striped marble', 'amber bead']);
});

test('E equips one nearby drawing on a fresh press and Q drops it intact', async ({ page }) => {
  const pieces = drawings.map((asset, index) => ({
    ...asset, sizeClass: 'small', name: index ? 'Rock' : 'Sword',
  }));
  await restorePieces(page, pieces);
  await openWorld(page);
  const game = page.locator('#game');
  for (const asset of pieces) {
    const piece = game.locator('[data-object-id="' + asset.id + '"]');
    await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(240);
    await waitForLanding(piece);
  }
  // Walking into range while E stays down, including auto-repeat, cannot equip.
  await page.keyboard.down('e');
  try {
    await walkUntil(page, 'ArrowRight', async () => Boolean(await game.getAttribute('data-nearby')));
    await page.keyboard.down('e');
    await expect(game).toHaveAttribute('data-carried', '');
  } finally {
    await page.keyboard.up('e');
  }
  const nearest = await game.getAttribute('data-nearby');
  const held = game.locator('[data-object-id="' + nearest + '"]');
  const other = game.locator('[data-object-id]:not([data-object-id="' + nearest + '"])');
  await page.keyboard.press('e');
  await expect(game).toHaveAttribute('data-carried', nearest);
  await expect(other).toHaveAttribute('data-carried', 'false');
  const initial = await piecePosition(held);
  await walkUntil(page, 'ArrowRight', async () => (await piecePosition(held)).x > initial.x + 26);
  await page.keyboard.press('e');
  await expect(held).toHaveAttribute('data-carried', 'true');
  await page.keyboard.press('q');
  await expect(game).toHaveAttribute('data-carried', '');
  await expect(held).toHaveAttribute('data-carried', 'false');
  await expect(held).toBeVisible();
});

test('a stream disconnect uploads captured WAV and a generation error leaves the mic available', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page, { disconnect: true });
  let wav;
  await page.route('**/api/voice/transcribe', async (route) => {
    wav = route.request().postDataBuffer();
    await route.fulfill({ json: { text: 'please a wooden ladder' } });
  });
  await page.route('**/api/objects', (route) =>
    route.fulfill({
      status: 503,
      json: { error: 'Drawing service unavailable. Try another object.' },
    }),
  );
  await openWorld(page);
  await voice.say('please a wooden ladder');
  await expect(page.locator('#player-caption')).toHaveText('please a wooden ladder');
  await expect(page.locator('#caption')).toContainText(
    'Drawing service unavailable',
  );
  expect(wav.subarray(0, 4).toString()).toBe('RIFF');
  expect(wav.readUInt32LE(24)).toBe(24000);
  expect(wav.length).toBeGreaterThan(44);
  await expect(page.locator('#mic')).toHaveAttribute('data-state', 'listening');
  await expect(page.locator('[data-role="object"]')).toHaveCount(0);
});

test('denied microphone permission explains recovery and makes no drawing request', async ({
  page,
}) => {
  await providerStatus(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Permission denied', 'NotAllowedError');
    };
  });
  let drawingsRequested = 0;
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/objects') drawingsRequested++;
  });
  await openWorld(page);
  await expect(page.locator('#caption')).toContainText(/microphone/i);
  await expect(page.locator('#voice-start')).toBeVisible();
  expect(drawingsRequested).toBe(0);
});

test('an offline microphone explains its availability without leaving the world', async ({
  page,
}) => {
  await openWorld(page);
  await expect(page.locator('#mic')).toHaveAttribute('data-state', 'offline');
  await expect(page.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Controls', exact: true })).toBeVisible();
});

test('the compact controls guide opens on demand and dismisses with Escape', async ({ page }) => {
  await openWorld(page);
  const guide = page.getByRole('complementary', { name: 'Game controls', includeHidden: true });
  await expect(guide).toBeHidden();
  await expect(page.locator('#hint, .drawing-controls')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Controls', exact: true });
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(guide).toBeVisible();
  await expect(guide.getByText('Delete drawing')).toBeVisible();
  await expect(guide.locator('.item-effects dd')).toHaveCount(8);
  await expect(guide.getByText('Cast fireballs', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
});

test('reading Controls isolates game shortcuts and Escape preserves the selected drawing', async ({ page }) => {
  const brick = { ...drawings[0], id: 'controls-brick', name: 'Brick', sizeClass: 'small',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 30"><rect width="50" height="30"/></svg>' };
  await restorePieces(page, [brick]);
  const mutations = [];
  page.on('request', request => {
    if (/\/api\/(reset|objects\/discard)$/.test(request.url())) mutations.push(request.url());
  });
  await openWorld(page);
  const piece = page.locator('[data-object-id="controls-brick"]');
  await waitForLanding(piece);
  const toggle = page.getByRole('button', { name: 'Controls', exact: true });
  const guide = page.locator('#controls-guide');
  await toggle.click();
  await expect(guide).toBeVisible();
  await page.keyboard.down('r');
  await expect(page.locator('#restart-ring')).not.toHaveClass(/is-holding/);
  await page.waitForTimeout(2100);
  await page.keyboard.up('r');
  await page.keyboard.press('Escape');

  const paper = await piece.locator('image').boundingBox();
  await page.mouse.click(paper.x + paper.width / 2, paper.y + paper.height / 2);
  await expect(piece).toHaveAttribute('data-selected', 'true');
  // Opening the guide also cancels a deletion started just before the click.
  await page.keyboard.down('r');
  await expect(page.locator('#restart-ring')).toHaveClass(/is-holding/);
  await toggle.click();
  await expect(guide).toBeVisible();
  await expect(page.locator('#restart-ring')).not.toHaveClass(/is-holding/);
  await page.keyboard.up('r');
  const before = await position(page);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('r');
  await page.keyboard.down('h');
  await page.keyboard.press('m');
  await page.keyboard.press('q');
  await page.waitForTimeout(1150);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('r');
  await page.keyboard.up('h');
  expect((await position(page))[0]).toBeCloseTo(before[0], 1);
  await expect(page.locator('#mic')).toHaveAttribute('data-muted', 'false');
  await expect(piece).toHaveAttribute('data-fixed', 'false');
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(piece).toHaveAttribute('data-selected', 'true');
  expect(mutations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(piece).toHaveAttribute('data-selected', 'false');
});

test.describe('phone movement', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test('the touch M key mutes and unmutes voice input', async ({ page }) => {
    await openWorld(page);
    await page.getByRole('button', { name: 'Mute microphone', exact: true }).tap();
    await expect(page.locator('#mic')).toHaveAttribute('data-muted', 'true');
    await page.getByRole('button', { name: 'Unmute microphone' }).tap();
    await expect(page.locator('#mic')).toHaveAttribute('data-muted', 'false');
  });

  test('touch controls move and jump in a viewport without scrolling', async ({
    page,
    context,
  }) => {
    await openWorld(page);
    await withinViewport(page);
    const room = page.locator('#game > svg');
    await expect(room).toHaveAttribute('viewBox', '0 0 960 480');
    await expect(room.locator('[data-role="finish-flag"]')).toBeInViewport();
    const [startX] = await position(page);
    const right = await page
      .getByRole('button', { name: 'Move right' })
      .boundingBox();
    const device = await context.newCDPSession(page);
    await device.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: right.x + right.width / 2, y: right.y + right.height / 2 },
      ],
    });
    try {
      await expect
        .poll(async () => (await position(page))[0])
        .toBeGreaterThan(startX + 12);
    } finally {
      await device.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    }
    const [, ground] = await position(page);
    await page.getByRole('button', { name: 'Jump' }).tap();
    await expect
      .poll(async () => (await position(page))[1], { intervals: [20, 30] })
      .toBeLessThan(ground - 8);
  });
  test('a second finger pins a lifted drawing and the countdown clears on completion', async ({ page, context }) => {
    const plank = { ...drawings[0], name: 'Short wooden slat', sizeClass: 'medium' };
    await restorePieces(page, [plank]);
    await openWorld(page);
    const piece = page.locator(`[data-object-id="${plank.id}"]`);
    await waitForLanding(piece);
    const pin = page.getByRole('button', {name: 'Hold to pin drawing'});
    await expect(pin).toBeDisabled();
    const art = await piece.locator('image').boundingBox();
    const first = {id: 1, x: art.x + art.width / 2, y: art.y + art.height / 2};
    const device = await context.newCDPSession(page);
    const touch = (type, touchPoints) => device.send('Input.dispatchTouchEvent', {type, touchPoints});
    await touch('touchStart', [first]);
    first.y -= 40;
    await touch('touchMove', [first]);
    await expect(pin).toBeEnabled();
    const box = await pin.boundingBox();
    const second = {id: 2, x: box.x + box.width / 2, y: box.y + box.height / 2};
    await touch('touchStart', [first, second]);
    await expect(page.getByRole('progressbar')).toBeVisible();
    await expect(piece).toHaveAttribute('data-fixed', 'true');
    await expect(page.getByRole('progressbar')).toBeHidden();
    await touch('touchEnd', []);
  });

  test('a finger can lift one end and let the drawing pivot beneath it', async ({ page, context }) => {
    const plank = { ...drawings[0], name: 'Short wooden slat', sizeClass: 'medium' };
    await restorePieces(page, [plank]);
    await openWorld(page);
    const piece = page.locator(`[data-object-id="${plank.id}"]`);
    await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(290);
    await waitForLanding(piece);
    const grip = await piece.locator('image').evaluate(image => {
      const box = image.getBBox();
      const local = new DOMPoint(box.x + box.width * .16, box.y + box.height * .5);
      const screen = local.matrixTransform(image.getScreenCTM());
      return { local: [local.x, local.y], x: screen.x, y: screen.y };
    });
    const finger = await context.newCDPSession(page);
    const target = { x: grip.x, y: grip.y - 64 };
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x:grip.x, y:grip.y}] });
    try {
      await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [target] });
      await expect.poll(() => piece.locator('image').evaluate((image, { local, target }) => {
        const matrix = image.getScreenCTM();
        const point = new DOMPoint(...local).matrixTransform(matrix);
        const tilt = Math.abs(matrix.b) / Math.hypot(matrix.a, matrix.b);
        return tilt > .6 && Math.hypot(point.x - target.x, point.y - target.y) < 5;
      }, {local:grip.local, target})).toBe(true);
    } finally {
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  });

  test('a tap equips the weapon for walking and a second tap drops it', async ({ page, context }) => {
    const asset = { ...drawings[0], name: 'Sword', sizeClass: 'small' };
    await restorePieces(page, [asset]);
    await openWorld(page);
    const game = page.locator('#game');
    const piece = game.locator('[data-object-id="' + asset.id + '"]');
    await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(240);
    await waitForLanding(piece);
    const hand = page.locator('#grab');
    const right = await page.locator('#move-right').boundingBox();
    const finger = await context.newCDPSession(page);
    const startWalking = () => finger.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: right.x + right.width / 2, y: right.y + right.height / 2 }],
    });
    const stopWalking = () => finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await startWalking();
    try {
      await expect(game).toHaveAttribute('data-nearby', asset.id);
    } finally {
      await stopWalking();
    }
    await hand.tap();
    await expect(game).toHaveAttribute('data-carried', asset.id);
    const before = await piecePosition(piece);
    await startWalking();
    try {
      await expect.poll(async () => (await piecePosition(piece)).x).toBeGreaterThan(before.x + 14);
    } finally {
      await stopWalking();
    }
    await expect(piece).toHaveAttribute('data-carried', 'true');
    const action = page.locator('.movement [data-role="equipment-action"]');
    await expect(action).toBeVisible();
    await action.tap();
    await expect(game.locator('[data-role="sword-swing"]')).toBeAttached();
    await hand.tap();
    await expect(game).toHaveAttribute('data-carried', '');
    await expect(piece).toHaveAttribute('data-carried', 'false');
    await expect(action).toBeHidden();
    await expect(piece).toBeVisible();
  });

});

async function dragDrawing(page, piece, x, y) {
  const target = await page.locator('#game > svg').evaluate((svg, [x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return { x: point.x, y: point.y };
  }, [x, y]);
  // Grab near the center of mass to transport the prop level.
  const grip = await piece.evaluate(node => {
    const center = new DOMPoint(0, 0).matrixTransform(node.getScreenCTM());
    return { x: center.x, y: center.y };
  });
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  try {
    await page.mouse.move(grip.x, target.y, { steps: 8 });
    await expect.poll(async () => Math.abs((await piecePosition(piece)).y - y)).toBeLessThan(9);
    await page.mouse.move(target.x, target.y, { steps: 24 });
    // Release after the material settles at the cursor. Releasing on its first
    // pass through the target is a throw and can slide a weapon off the bridge.
    await expect.poll(() => piece.evaluate(async (node, x) => {
      for (let i = 0; i < 8; i++) {
        await new Promise(requestAnimationFrame);
        if (Math.abs(node.transform.baseVal.getItem(0).matrix.e - x) > 2) return false;
      }
      return true;
    }, x)).toBe(true);
  } finally {
    await page.mouse.up();
  }
}

async function waitForLanding(piece) {
  let restingPose = '';
  await expect.poll(async () => {
    const pose = await piece.evaluate(node => {
      const m = node.transform.baseVal.getItem(0).matrix;
      const angle = node.transform.baseVal.getItem(1).angle;
      return [m.e.toFixed(0), m.f.toFixed(0), angle.toFixed(0)].join('/');
    });
    const settled = pose === restingPose;
    restingPose = pose;
    return settled;
  }, { intervals: [100, 150] }).toBe(true);
}

async function crossPreparedBridge(page, destination = 620) {
  await walkUntil(page, 'ArrowRight', async () => (await position(page))[0] >= 247);
  await jumpRightPast(page, destination);
}

async function jumpRightPast(page, destination) {
  await page.keyboard.down('ArrowRight');
  try {
    await page.keyboard.press('Space');
    await expect.poll(async () => (await position(page))[0], { intervals: [12, 16] }).toBeGreaterThan(destination);
  } finally {
    await page.keyboard.up('ArrowRight');
  }
}

// Record the last live position since a weapon can connect partway through a lunge.
async function watchRecoil(warden, direction) {
  return warden.evaluateHandle((node, direction) => {
    let liveX = node.transform.baseVal.getItem(0).matrix.e;
    const reaction = { distance: 0, tilt: 0, flinches: [] };
    let previousState = node.dataset.state;
    const pose = node.querySelector('[data-pose]');
    const observer = new MutationObserver(() => {
      const x = node.transform.baseVal.getItem(0).matrix.e;
      const angle = Math.abs(pose.transform.baseVal.getItem(1).angle);
      if (node.dataset.state === 'hurt') {
        if (previousState !== 'hurt') reaction.flinches.push({ tilt: 0, flash: false });
        const flinch = reaction.flinches.at(-1);
        flinch.tilt = Math.max(flinch.tilt, angle);
        flinch.flash ||= Number(pose.style.filter.match(/brightness\(([\d.]+)\)/)?.[1]) > 1.1;
      }
      previousState = node.dataset.state;
      if (node.dataset.state !== 'defeated') liveX = x;
      else if (node.getAttribute('visibility') === 'hidden') observer.disconnect();
      else {
        reaction.distance = Math.max(reaction.distance, direction * (x - liveX));
        reaction.tilt = Math.max(reaction.tilt, angle);
      }
    });
    observer.observe(node, { attributes: true, attributeFilter: ['transform', 'visibility'] });
    return reaction;
  }, direction);
}

const combatDrawings = [
  { id: 'combat-sword', name: 'Bronze sword', sizeClass: 'long', equipKind: 'sword',
    art: '<path fill="#dec591" d="M0 4h12V1h5v3h70l13 3-13 3H17v3h-5v-3H0Z"/>' },
  { id: 'combat-wand', name: 'Rowan wand', sizeClass: 'medium', equipKind: 'wand',
    art: '<rect width="100" height="12" fill="#deb78e" rx="4"/>' },
  { id: 'combat-stone', name: 'River stone', sizeClass: 'small', equipKind: 'throwable',
    art: '<ellipse cx="50" cy="40" rx="45" ry="35" fill="#819391"/>' },
].map(({ art, ...asset }) => ({ ...asset, source: 'espresso',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 ${asset.equipKind === 'throwable' ? 80 : 14}">${art}</svg>` }));

for (const weapon of combatDrawings) {
  test(`a mouse-placed bridge and an equipped ${weapon.equipKind} unlock the flag and record the win`, async ({ page, context }) => {
    test.setTimeout(65_000);
    await context.grantPermissions(['microphone']);
    await providerStatus(page);
    const voice = await spokenInput(page);
    await page.route('**/api/objects', async (route) => {
      const body = route.request().postDataJSON();
      if (body.prompt === weapon.name) return route.fulfill({ json: { asset: weapon, energy: null } });
      const response = await route.fetch({ postData: { ...body, voice: false, prepared: true } });
      await route.fulfill({ response });
    });
    await openWorld(page);
    const room = page.locator('#game > svg');
    const game = page.locator('#game');
    const warden = game.locator('[data-role="gate-warden"]');
    await expect(game).toHaveAttribute('data-warden-hp', '3');
    const wins = [];
    page.on('request', request => {
      if (request.url().endsWith('/api/attempts') && request.postDataJSON()?.outcome === 'won') wins.push(request);
    });
    await voice.say('please a long baguette');
    const piece = game.locator('[data-role="object"]').first();
    await expect(piece).toBeVisible();
    await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(240);
    await waitForLanding(piece);
    await dragDrawing(page, piece, 483, 246);
    await expect.poll(async () => (await piecePosition(piece)).x).toBeGreaterThan(450);
    if (weapon.equipKind === 'sword') {
      await crossPreparedBridge(page);
      await jumpRightPast(page, 812);
      await expect.poll(async () => (await position(page))[1]).toBeGreaterThan(278);
      const [flagX] = await position(page);
      expect(flagX).toBeGreaterThan(805);
      expect(flagX).toBeLessThan(839);
      await expect(game).toHaveAttribute('data-carried', '');
      await expect(game).toHaveAttribute('data-warden', 'alive');
      await expect(game).not.toHaveAttribute('data-outcome', 'success');
      expect(wins).toHaveLength(0);
      // The unarmed courier stays beside the standard until the next lunge catches him.
      await expectRiftReturn(page);
      // Leave the rift's landing spot clear for the sword.
      await walkUntil(page, 'ArrowLeft', async () => (await position(page))[0] < 170);
    }
    await voice.say('draw ' + weapon.name);
    const tool = game.locator(`[data-object-id="${weapon.id}"]`);
    await expect.poll(async () => (await piecePosition(tool)).y).toBeGreaterThan(215);
    await waitForLanding(tool);
    const melee = weapon.equipKind === 'sword';
    const fromRight = !melee;
    if (melee) {
      // Equip the blade on the bridge before the Warden winds up.
      await crossPreparedBridge(page, 510);
    } else {
      await crossPreparedBridge(page);
      await jumpRightPast(page, 912);
      await walkUntil(page, 'ArrowLeft', async () => (await position(page))[0] < 899);
      await dragDrawing(page, tool, 868, 185);
      await waitForLanding(tool);
    }
    const approach = fromRight ? 'ArrowLeft' : 'ArrowRight';
    if (melee) {
      const [courierX, feet] = await position(page);
      await dragDrawing(page, tool, courierX + 45, feet - 40);
    }
    if ((await game.getAttribute('data-nearby')) !== weapon.id) {
      await walkUntil(page, approach, async () => (await game.getAttribute('data-nearby')) === weapon.id);
    }
    await page.keyboard.press('e');
    await expect(game).toHaveAttribute('data-carried', weapon.id);
    await walkUntil(page, approach, async () => {
      const [x] = await position(page);
      return fromRight ? x <= 895 : x >= 696;
    });
    // Clear the raised bridge deck so the weapon reaches the ground-level beetle.
    await expect.poll(async () => (await position(page))[1], { intervals: [12, 16] }).toBeGreaterThan(290);
    await expect(game).toHaveAttribute('data-warden', 'alive');
    const recoil = await watchRecoil(warden, fromRight ? -1 : 1);
    for (const hp of [2, 1, 0]) {
      if (fromRight) {
        const target = await warden.evaluate(node => {
          const point = new DOMPoint(0, -17).matrixTransform(node.getScreenCTM());
          return { x: point.x, y: point.y };
        });
        await page.mouse.move(target.x, target.y);
      }
      await page.keyboard.press('f');
      await page.waitForFunction(hp => document.querySelector('#game').dataset.wardenHp === String(hp), hp, { timeout: 5000 });
      if (!hp) break;
      await expect.poll(() => recoil.evaluate(reaction => reaction.flinches.length), { intervals: [16, 24] }).toBe(3 - hp);
      await expect(game).toHaveAttribute('data-warden', 'alive');
      await expect(game).not.toHaveAttribute('data-outcome', 'success');
      expect(wins).toHaveLength(0);
      // Let one complete swing, cast or throw finish. It can spend only one HP.
      await page.waitForFunction(() => document.querySelector('[data-role="gate-warden"]').dataset.state !== 'hurt');
      await expect(game).toHaveAttribute('data-warden-hp', String(hp));
      const flinch = await recoil.evaluate(reaction => reaction.flinches.at(-1));
      expect(flinch.flash).toBe(true);
      expect(flinch.tilt).toBeGreaterThan(1);
      if (hp === 1 && weapon.equipKind === 'wand') {
        await walkUntil(page, 'ArrowLeft', async () => (await position(page))[0] <= 822);
        const [x, feet] = await position(page);
        expect(x).toBeGreaterThan(803);
        expect(feet).toBeGreaterThan(290);
        await expect(game).not.toHaveAttribute('data-outcome', 'success');
        expect(wins).toHaveLength(0);
      }
      if (weapon.equipKind === 'throwable') {
        await expect(game).toHaveAttribute('data-carried', '');
        await waitForLanding(tool);
        const [courierX] = await position(page);
        await dragDrawing(page, tool, courierX - 25, 246);
        await expect(game).toHaveAttribute('data-nearby', weapon.id);
        await page.keyboard.press('e');
        await expect(game).toHaveAttribute('data-carried', weapon.id);
      }
    }
    await expect(game).toHaveAttribute('data-warden', 'defeated');
    await expect(game).toHaveAttribute('data-carried', weapon.equipKind === 'throwable' ? '' : weapon.id);
    await expect.poll(() => recoil.evaluate(reaction => reaction.distance)).toBeGreaterThan(24);
    await expect.poll(() => recoil.evaluate(reaction => reaction.tilt)).toBeGreaterThan(18);
    await recoil.dispose();
    await walkUntil(page, approach, async () => (await game.getAttribute('data-outcome')) === 'success');
    const completion = page.getByText('Level complete', { exact: true });
    await expect(completion).toBeHidden();
    await expect(completion).toHaveCSS('opacity', '0');
    await expect(completion).toHaveCSS('transition-delay', /^1s(?:, 1s)?$/);
    await expect.poll(() => completion.evaluate(node => {
      const opacity = Number(getComputedStyle(node).opacity);
      return opacity > 0 && opacity < 1;
    }), { intervals: [25] }).toBe(true);
    await expect(completion).toBeVisible();
    await expect(completion).toHaveCSS('opacity', '1');
    await expect.poll(() => wins.length).toBe(1);
    const response = await wins[0].response();
    expect(response.ok()).toBeTruthy();
    expect(wins[0].postDataJSON()).toMatchObject({
      outcome: 'won', objectId: await piece.getAttribute('data-object-id'),
    });
    await expect(room).toHaveAttribute('viewBox', '0 0 960 480');
  });
}

// Sample small patches of the actual Chromium screenshot in SVG coordinates.
// Averaging a patch avoids depending on antialiasing at a single pixel.
async function screenshotBrightnessChange(page, unlit, selector, patches) {
  const current = await page.screenshot({ scale: 'css' });
  return page.locator(selector).evaluate(
    async (node, { before, after, patches }) => {
      const matrix = node.getScreenCTM();
      async function pixels(encoded) {
        const image = new Image();
        image.src = 'data:image/png;base64,' + encoded;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height);
      }
      const [first, second] = await Promise.all([
        pixels(before),
        pixels(after),
      ]);
      if (first.width !== second.width || first.height !== second.height)
        throw Error('Viewport changed between screenshots');
      return Object.fromEntries(
        Object.entries(patches).map(([name, [x, y]]) => {
          let total = 0,
            count = 0;
          for (let dx = -6; dx <= 6; dx += 2) {
            for (let dy = -6; dy <= 6; dy += 2) {
              const p = new DOMPoint(x + dx, y + dy).matrixTransform(matrix);
              const px = Math.round(p.x),
                py = Math.round(p.y);
              if (px < 0 || py < 0 || px >= second.width || py >= second.height)
                throw Error('Light sample outside the viewport: ' + name);
              const i = 4 * (py * second.width + px);
              total +=
                0.2126 * (second.data[i] - first.data[i]) +
                0.7152 * (second.data[i + 1] - first.data[i + 1]) +
                0.0722 * (second.data[i + 2] - first.data[i + 2]);
              count++;
            }
          }
          return [name, total / count];
        }),
      );
    },
    {
      before: unlit.toString('base64'),
      after: current.toString('base64'),
      patches,
    },
  );
}

for (const kind of ['torch', 'flashlight']) {
  test(`a voice-summoned ${kind} lights the dark cave and stays lit after dragging and release`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 960, height: 540 });
    await context.grantPermissions(['microphone']);
    await providerStatus(page);
    const prompt = 'a small ' + kind;
    const voice = await spokenInput(page);
    const asset = {
      id: kind + '-fixture',
      source: 'espresso',
      name: kind,
      prompt,
      sizeClass: 'small',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 12"><rect width="100" height="12" rx="4" fill="#837768"/></svg>',
    };
    await page.route('**/api/objects', async (route) => {
      expect(route.request().postDataJSON()).toMatchObject({
        voice: true,
        prompt,
      });
      await route.fulfill({ json: { asset, energy: null } });
    });
    await openWorld(page);
    await page.locator('#game').click({ position: { x: 70, y: 80 } });
    const room = '#game > svg';
    await expect(page.locator('[data-role="cave-darkness"]')).toBeAttached();
    await expect(page.locator('g[data-light]')).toHaveCount(0);
    const mode = page.getByRole('switch', { name: 'Hardcore' });
    await expect(mode).not.toBeChecked();
    const normal = await page.screenshot({ scale: 'css' });
    await mode.click();
    await expect(mode).toBeChecked();
    const change = await screenshotBrightnessChange(page, normal, room, { flag: [824, 245], poster: [492, 72] });
    expect(change.flag).toBeLessThan(-4);
    expect(change.poster).toBeLessThan(-4);
    const withoutDarkness = await page.screenshot({
      scale: 'css',
      style: '[data-role="cave-darkness"] { visibility:hidden !important; }',
    });
    const darkening = await screenshotBrightnessChange(
      page,
      withoutDarkness,
      room,
      { wall: [180, 150], cave: [740, 160] },
    );
    expect(Math.min(darkening.wall, darkening.cave)).toBeLessThan(-4);
    const unlit = await page.screenshot({ scale: 'css' });
    await voice.say('please ' + prompt);
    const piece = page.locator('[data-object-id="' + asset.id + '"]');
    await expect(page.locator('#caption')).toContainText(kind === 'torch' ? 'A torch!' : 'A flashlight!');
    const lightSelector = 'g[data-light="' + kind + '"]';
    const emitter = lightSelector + ' > g';
    const light = page.locator(lightSelector);
    await expect(light).toBeVisible();
    await expect
      .poll(async () => (await piecePosition(piece)).y)
      .toBeGreaterThan(285);
    const lit = await screenshotBrightnessChange(page, unlit, emitter, {
      ahead: [85, 0],
      side: [0, -65],
      behind: [-65, -42],
      beyond: [205, 0],
    });
    expect(lit.ahead).toBeGreaterThan(4);
    if (kind === 'torch') {
      expect(lit.side).toBeGreaterThan(4);
      expect(lit.behind).toBeGreaterThan(4);
      expect(lit.ahead).toBeGreaterThan(lit.beyond + 3);
    } else {
      expect(lit.ahead).toBeGreaterThan(lit.side + 4);
      expect(lit.ahead).toBeGreaterThan(lit.behind + 4);
    }

    await mode.click();
    await expect(mode).not.toBeChecked();
    await expect(piece).toBeVisible();
    await mode.click();
    await expect(light).toBeVisible();
    await dragDrawing(page, piece, 323, 252);
    await expect.poll(async () => (await piecePosition(light)).x).toBeGreaterThan(307);
    await page.mouse.click(20, 20);
    await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(280);
    const dropped = await screenshotBrightnessChange(page, unlit, emitter, {
      ahead: [64, 0],
    });
    expect(dropped.ahead).toBeGreaterThan(4);
  });
}

test('landing on a summoned trampoline launches the courier above a regular jump', async ({ page }) => {
  const trampoline = { ...drawings[0], id: 'spring-fixture', name: 'Round trampoline', sizeClass: 'small' };
  await restorePieces(page, [trampoline]);
  await openWorld(page);
  const spring = page.locator('[data-object-id="spring-fixture"]');
  await expect.poll(async () => (await piecePosition(spring)).y).toBeGreaterThan(287);
  await walkUntil(page, 'ArrowRight', async () => (await position(page))[0] > 180);
  await page.keyboard.down('ArrowRight');
  try {
    await page.keyboard.press('Space');
    await expect.poll(async () => (await position(page))[0], { intervals: [10] }).toBeGreaterThan(256);
  } finally {
    await page.keyboard.up('ArrowRight');
  }
  await expect.poll(async () => (await position(page))[1], { intervals: [35] }).toBeLessThan(140);
});

const libraryDrawings = [
  ['bridge', 'bridge'], ['banana', 'banana'], ['fire wand', 'fire-wand'], ['trampoline', 'trampoline'],
  ['torch', 'torch'], ['flashlight', 'flashlight'], ['sword', 'sword'], ['rock', 'rock'],
];

// Compare the displayed ink and transparency with the checked-in library drawing.
async function compareLibraryArt(piece, path) {
  const saved = await readFile(new URL('../server/demo-art/' + path + '.svg', import.meta.url), 'utf8');
  const result = await piece.locator('image').evaluate(async (node, saved) => {
    async function pixels(url) {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 192;
      canvas.height = 128;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    }
    const expectedUrl = URL.createObjectURL(new Blob([saved], { type: 'image/svg+xml' }));
    try {
      const [actual, expected] = await Promise.all([pixels(node.getAttribute('href')), pixels(expectedUrl)]);
      let ink = 0, clear = 0, different = 0;
      for (let i = 0; i < actual.length; i += 4) {
        if (actual[i + 3] > 128) ink++;
        if (actual[i + 3] === 0) clear++;
        if ([0, 1, 2, 3].some(channel => Math.abs(actual[i + channel] - expected[i + channel]) > 2)) different++;
      }
      return { ink, clear, different };
    } finally { URL.revokeObjectURL(expectedUrl); }
  }, saved);
  expect(result.ink).toBeGreaterThan(100);
  expect(result.clear).toBeGreaterThan(30);
  expect(result.different).toBe(0);
}

async function watchSavedArrival(page) {
  await page.evaluate(() => {
    const queue = document.querySelector('#drawing-queue');
    const observed = { shown: !queue.hidden, listed: false, arrivedAt: null };
    window.savedArrival = observed;
    new MutationObserver(records => {
      // oldValue also catches showing and rehiding a panel within one JS task.
      if (!queue.hidden || records.some(record => record.type === 'attributes' && record.oldValue === null)) {
        observed.shown = true;
      }
      if (records.some(record => [...record.addedNodes].some(node => node.nodeType === Node.ELEMENT_NODE &&
        (node.matches('li') || node.querySelector('li'))))) observed.listed = true;
    }).observe(queue, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
    const layer = document.querySelector('[data-role="pieces"]');
    const arrivals = new MutationObserver(() => {
      if (layer.querySelector('[data-role="object"][visibility="visible"]')) {
        observed.arrivedAt = performance.now();
        arrivals.disconnect();
      }
    });
    arrivals.observe(layer, { childList: true, subtree: true, attributes: true, attributeFilter: ['visibility'] });
  });
}

for (const [name, file] of libraryDrawings) {
  test('the demo library summons its ' + name + ' through the rift', async ({ page, context }) => {
    await context.grantPermissions(['microphone']);
    await providerStatus(page, { gradium: true });
    const voice = await spokenInput(page);
    await openWorld(page);
    await watchSavedArrival(page);
    const [response] = await Promise.all([
      page.waitForResponse(resp => new URL(resp.url()).pathname === '/api/objects'),
      voice.say('spawn ' + (name === 'trampoline' ? 'trampling' : name)),
    ]);
    const result = await response.json();
    expect(response.ok(), result.error).toBe(true);
    expect(response.request().postDataJSON()).toMatchObject({ voice: true, prompt: name });
    const locallyPrepared = ['bridge', 'torch', 'flashlight'].includes(name);
    expect(result.asset.source).toBe(locallyPrepared ? 'prepared-demo' : 'espresso-demo');
    const game = page.locator('#game');
    const piece = game.locator('[data-object-id="' + result.asset.id + '"]');
    await expect(piece).toBeVisible();
    await expect(piece).toHaveAttribute('data-arriving', '');
    const timing = await page.evaluate(() => {
      const url = new URL('/api/voice/intent', location.href).href;
      const intent = performance.getEntriesByName(url).at(-1);
      return { ...window.savedArrival, recognizedAt: intent.responseEnd };
    });
    expect(timing.recognizedAt).toBeGreaterThan(0);
    expect(timing.arrivedAt - timing.recognizedAt).toBeGreaterThanOrEqual(1000);
    expect(timing.shown).toBe(false);
    expect(timing.listed).toBe(false);
    await expect(game).toHaveAttribute('data-geometry', /silhouette/);
    expect(Number(await game.getAttribute('data-collider-parts'))).toBeGreaterThan(0);
    await compareLibraryArt(piece, file);
    await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(220);
    await waitForLanding(piece);

    if (name === 'bridge') {
      await dragDrawing(page, piece, 483, 242);
      await crossPreparedBridge(page, 666);
      const [x, feet] = await position(page);
      expect(x).toBeGreaterThan(652);
      expect(feet).toBeLessThan(310);
      await expect(game).not.toHaveAttribute('data-outcome', 'failure');
    } else if (name === 'banana') {
      await page.reload();
      await expect(piece).toBeVisible();
      await compareLibraryArt(piece, file);
    } else if (name === 'torch' || name === 'flashlight') {
      const light = game.locator('g[data-light="' + name + '"]');
      await expect(light).toBeVisible();
      if (name === 'torch') {
        await page.reload();
        await expect(piece).toBeVisible();
        await expect(light).toBeVisible();
      }
    } else if (name === 'trampoline') {
      const center = (await piecePosition(piece)).x;
      await walkUntil(page, 'ArrowRight', async () => (await position(page))[0] > center - 80);
      await jumpRightPast(page, center - 4);
      await expect.poll(async () => (await position(page))[1], { intervals: [20] }).toBeLessThan(140);
    } else {
      await walkUntil(page, 'ArrowRight', async () => (await game.getAttribute('data-nearby')) === result.asset.id);
      await page.keyboard.press('e');
      await expect(game).toHaveAttribute('data-carried', result.asset.id);
      const before = await piecePosition(piece);
      await page.keyboard.press('f');
      if (name === 'rock') {
        await expect(game).toHaveAttribute('data-carried', '');
        await expect.poll(async () => Math.abs((await piecePosition(piece)).x - before.x)).toBeGreaterThan(12);
      } else {
        const effect = name === 'sword' ? 'sword-swing' : 'fireball';
        await expect(game.locator('[data-role="' + effect + '"]')).toBeAttached();
        await expect(game).toHaveAttribute('data-carried', result.asset.id);
      }
    }
  });
}

test('a drawing dropped into the abyss falls past the old waterline and returns through the crack', async ({ page }) => {
  const plank = { ...drawings[0], id: 'plank-fixture', name: 'Short wooden slat', sizeClass: 'small' };
  await restorePieces(page, [plank]);
  await openWorld(page);
  const piece = page.locator('[data-object-id="plank-fixture"]');
  await expect.poll(async () => (await piecePosition(piece)).y).toBeGreaterThan(290);
  await dragDrawing(page, piece, 482, 268);
  await expect.poll(async () => (await piecePosition(piece)).y, { intervals: [20] }).toBeGreaterThan(410);
  await expect.poll(async () => (await piecePosition(piece)).x).toBeLessThan(280);
});

test('R restarts once per two-second hold and short or interrupted holds cancel', async ({ page }) => {
  await page.clock.install();
  await openWorld(page);
  const opening = await page.locator('#caption').innerText();
  let count = 0;
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/reset') count++; });
  await page.keyboard.down('r');
  await page.clock.runFor(1200);
  const ring = page.locator('#restart-ring');
  await expect(ring).toHaveClass(/is-holding/);
  const remaining = Number(await page.locator('#restart-arc').getAttribute('stroke-dashoffset'));
  expect(remaining).toBeGreaterThan(35);
  expect(remaining).toBeLessThan(45);
  await page.keyboard.up('r');
  await expect(ring).not.toHaveClass(/is-holding/);
  await page.clock.runFor(1200);
  await page.keyboard.down('r');
  await page.clock.runFor(1000);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.clock.runFor(1100);
  await page.keyboard.up('r');
  expect(count).toBe(0);
  await page.keyboard.down('r');
  const response = page.waitForResponse(resp => new URL(resp.url()).pathname === '/api/reset');
  await page.clock.runFor(2100);
  expect((await response).ok()).toBeTruthy();
  await expect(page.locator('#stage')).toHaveClass(/is-restarting/);
  await page.clock.runFor(1850);
  await expect(page.locator('#stage')).not.toHaveClass(/is-restarting/);
  await expect(page.locator('#caption')).toBeEmpty();
  await page.clock.runFor(550);
  await page.keyboard.up('r');
  await expect(page.locator('#stage')).not.toHaveClass(/is-restarting/);
  await expect(ring).not.toHaveClass(/is-holding/);
  await expect(page.locator('#caption')).toHaveText(opening);
  expect(count).toBe(1);
});

test('Vesper asks for light during a quiet stretch of play', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await providerStatus(page);
  const voice = await spokenInput(page);
  const cues = await guideAudio(page, .5, { askLight: 12 });
  const prompts = [];
  await page.route('**/api/objects', route => {
    prompts.push(route.request().postDataJSON().prompt);
    return route.fulfill({ json: { asset: { ...drawings[0], id: 'suggested-plank', name: 'Plank' }, energy: null } });
  });
  await openWorld(page);
  await page.getByRole('switch', { name: 'Hardcore' }).click();
  await expect(page.locator('#caption')).toContainText('cross this abyss');
  await expect(page.locator('#mic')).toHaveAttribute('data-state', 'listening');
  await page.clock.install();
  await page.clock.runFor(20000);
  await expect(page.locator('#caption')).toContainText('draw me a torch');
  await expect.poll(() => page.evaluate(() => window.guideAudio.length)).toBe(2);
  expect(cues).toEqual(['greeting', 'askLight']);
  // The player can still interrupt the light hint and summon a plank in the dark.
  await voice.begin('a plank', 'a plank', 'speaking');
  await expect(page.locator('#player-caption')).toHaveText('a plank');
  await voice.end();
  await expect(page.locator('[data-object-id="suggested-plank"]')).toBeVisible();
  expect(prompts).toEqual(['a plank']);
});
