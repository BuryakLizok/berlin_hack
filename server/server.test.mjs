import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { handleApi } from './index.mjs';
import { equipKind } from '../shared/object-properties.js';
import { cleanSvg } from './svg.mjs';
import { confirmationLine, guideLines } from './guide-lines.mjs';

const envNames = [
  'IMAGINE_IT_DEMO',
  'ESPRESSO_API_KEY',
  'GEMINI_API_KEY',
  'GRADIUM_API_KEY',
  'GRADIUM_VOICE_ID',
  'CLICKHOUSE_URL',
  'GEMINI_MODEL',
];
const previous = Object.fromEntries(
  envNames.map((key) => [key, process.env[key]]),
);
const originalFetch = globalThis.fetch;
beforeEach(() => {
  for (const key of envNames) delete process.env[key];
  process.env.IMAGINE_IT_DEMO = '1';
  globalThis.fetch = () => {
    throw Error('Unexpected outgoing request during offline test');
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

let clientNumber = 0;
function client() {
  const address = '127.0.0.' + ++clientNumber;
  let cookie;
  return async function call(
    path,
    body,
    method = body === undefined ? 'GET' : 'POST',
    extraHeaders = {},
  ) {
    const req = Readable.from(
      body === undefined
        ? []
        : [Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body))],
    );
    Object.assign(req, {
      method,
      url: '/api' + path,
      socket: { remoteAddress: address },
      headers: {
        host: 'localhost',
        'content-type': 'application/json',
        ...(cookie && { cookie }),
        ...extraHeaders,
      },
    });
    const result = {};
    const res = {
      setHeader(name, value) {
        if (name === 'set-cookie') {
          cookie = value.split(';')[0];
          result.setCookie = cookie;
        }
      },
      writeHead(status, headers) {
        Object.assign(result, { status, headers });
      },
      end(value) {
        result.data = typeof value === 'string' ? JSON.parse(value) : value;
      },
    };
    await handleApi(req, res);
    return result;
  };
}

test('prepared art, preview, reservations, retries and attempt events agree', async () => {
  const api = client();
  const baseline = (await api('/stats')).data;
  assert.deepEqual((await api('/status')).data.providers, {
    espresso: false,
    gemini: false,
    gradium: false,
    clickhouse: false,
  });
  const result = await api('/preview', { prompt: 'baguette' });
  assert.equal(result.data.cost, 0);
  assert.equal(result.data.source, 'espresso-archive');
  const body = { prompt: 'baguette', requestId: 'first', cost: 0, energy: 100 };
  const first = await api('/objects', body);
  assert.equal(first.data.asset.source, 'espresso-archive');
  assert.equal(first.data.asset.prompt, 'baguette');
  assert.match(
    first.data.asset.originalPrompt,
    /five diagonal toasted scoring marks/,
  );
  assert.ok(
    first.data.asset.generationPrompt.includes(first.data.asset.originalPrompt),
  );
  assert.equal(first.data.energy, null);
  assert.equal(
    (await api('/objects', body)).data.asset.id,
    first.data.asset.id,
  );
  assert.equal((await api('/status')).data.asset.id, first.data.asset.id);
  assert.equal(
    (await api('/objects', { ...body, prompt: 'guitar' })).status,
    409,
  );
  assert.equal(
    (await api('/objects', { ...body, requestId: 'another' })).data.cost,
    0,
  );
  assert.equal((await api('/preview', { prompt: 'baguette' })).data.cost, 0);
  assert.equal(
    (
      await api('/objects', {
        prompt: 'a flower pot',
        requestId: 'unavailable',
      })
    ).status,
    422,
  );
  assert.equal((await api('/status')).data.energy, null);
  const run = {
    objectId: first.data.asset.id,
    attemptId: 'run-1',
    outcome: 'won',
  };
  assert.equal((await api('/attempts', run)).data.recorded, true);
  assert.equal((await api('/attempts', run)).data.recorded, false);
  assert.equal(
    (await api('/attempts', { ...run, outcome: 'fell' })).status,
    409,
  );
  const stats = (await api('/stats')).data;
  assert.equal(stats.attempts, baseline.attempts + 1);
  assert.equal(stats.wins, baseline.wins + 1);
  assert.equal(stats.source, 'local');
  assert.equal((await api('/reset', {})).data.energy, null);
  assert.equal((await api('/attempts', run)).status, 400);
});

test('summoning past the former energy limit works and writes require an allowed origin', async () => {
  const api = client();
  assert.equal((await api('/preview', { prompt: '  ' })).status, 400);
  assert.equal(
    (await api('/reset', {}, 'POST', { origin: 'https://elsewhere.test' }))
      .status,
    403,
  );
  for (const prompt of ['baguette', 'guitar', 'pencil']) {
    assert.equal(
      (await api('/objects', { prompt, requestId: prompt })).status,
      200,
    );
  }
  assert.equal(
    (await api('/objects', { prompt: 'banana', requestId: 'fourth' })).status,
    200,
  );
  assert.equal((await api('/status')).data.energy, null);
  assert.equal((await api('/voice/transcribe', {})).status, 503);
});

test('Gemini classifications reach the Espresso request and the returned validated art reaches play', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  process.env.GEMINI_API_KEY = 'test-only';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    if (String(url).includes('/interactions')) {
      assert.equal(body.model, 'gemini-4-hydrogen');
      assert.equal(body.store, false);
      return Response.json({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  name: 'Copper ruler',
                  category: 'tool',
                  material: 'metal',
                  sizeClass: 'long',
                  lightKind: 'none',
                  spring: false,
                  equipKind: 'none',
                }),
              },
            ],
          },
        ],
      });
    }
    assert.match(String(url), /chat\/completions$/);
    assert.equal(body.labels, false);
    assert.equal(body.photo, false);
    assert.match(body.messages[0].content, /Copper ruler, material metal/);
    return Response.json({
      choices: [
        {
          message: {
            content:
              '<svg viewBox="0 0 80 8"><title>Ruler</title><path fill="#ad642f" d="M0 0H80V8H0Z"/></svg>',
          },
        },
      ],
    });
  };
  const api = client();
  assert.equal(
    (await api('/preview', { prompt: 'a copper measuring stick' })).data.spec
      .interpreter,
    'gemini-4-hydrogen',
  );
  const result = await api('/objects', {
    prompt: 'a copper measuring stick',
    requestId: 'ruler',
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.asset.source, 'espresso');
  assert.equal(result.data.cost, 0);
  assert.match(result.data.asset.svg, /<path fill="#ad642f"/);
  const committed = await api('/objects/ruler', undefined, 'DELETE');
  assert.equal(committed.data.asset.id, result.data.asset.id);
  assert.doesNotMatch(result.data.asset.svg, /<title/);
  assert.equal(calls.length, 2);
});

test('cancellation prevents late generation from restoring the object', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  let start, finish;
  const started = new Promise((resolve) => {
    start = resolve;
  });
  globalThis.fetch = () => {
    start();
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  const api = client();
  await api('/status');
  const pending = api('/objects', { prompt: 'plank', requestId: 'slow' });
  await started;
  assert.equal((await api('/status')).data.energy, null);
  const rock = await api('/objects', { prompt: 'rock', voice: true, requestId: 'rock' });
  assert.equal(rock.status, 200);
  assert.equal(rock.data.energy, null);
  assert.equal(
    (await api('/objects/slow', undefined, 'DELETE')).data.energy,
    null,
  );
  finish(
    Response.json({
      choices: [
        { message: { content: '<svg><rect width="60" height="4"/></svg>' } },
      ],
    }),
  );
  assert.equal((await pending).status, 409);
  assert.equal(
    (await api('/objects/slow', undefined, 'DELETE')).data.energy,
    null,
  );
  assert.deepEqual((await api('/status')).data.inventory.map(asset => asset.id), [rock.data.asset.id]);
  assert.equal(
    (await api('/objects', { prompt: 'plank', requestId: 'slow' })).status,
    409,
  );
});

test('tutorial bundled summons finish during a live request without a spending limit', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  const started = Promise.withResolvers();
  const rendered = Promise.withResolvers();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    started.resolve();
    await rendered.promise;
    return Response.json({ choices: [{ message: { content: '<svg viewBox="0 0 60 8"><rect width="60" height="8"/></svg>' } }] });
  };
  const api = client();
  await api('/status');
  const summon = (prompt, requestId) => api('/objects', { prompt, requestId, voice: true });
  const firstBundle = summon('rock', 'rock');
  const live = summon('a copper footbridge', 'live');
  try {
    assert.equal((await firstBundle).status, 200);
    await started.promise;
    assert.equal((await api('/status')).data.energy, null);
    assert.equal((await summon('a violet feather', 'second-live')).status, 409);
    const [fast, replay] = await Promise.all([
      summon('bridge', 'bridge'),
      summon('bridge', 'bridge'),
    ]);
    assert.equal(fast.status, 200);
    assert.equal(fast.data.asset.id, replay.data.asset.id);
    assert.equal(fast.data.energy, null);
    assert.equal((await summon('banana', 'banana')).data.energy, null);
    assert.equal((await summon('sword', 'sword')).status, 200);
    assert.equal((await api('/status')).data.inventory.length, 4);
  } finally {
    rendered.resolve();
  }
  const result = await live;
  assert.equal(result.status, 200);
  assert.equal(result.data.energy, null);
  assert.equal(result.data.inventory.length, 5);
  assert.equal(calls, 1);
});

test('breakfast keeps the second food slot reserved while a live drawing finishes', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  const started = Promise.withResolvers();
  const rendered = Promise.withResolvers();
  globalThis.fetch = async () => {
    started.resolve();
    await rendered.promise;
    return Response.json({ choices: [{ message: { content: '<svg viewBox="0 0 60 8"><rect width="60" height="8"/></svg>' } }] });
  };
  const api = client();
  await api('/reset', { level: 'breakfast' });
  const summon = (prompt, requestId) => api('/objects', { prompt, requestId, voice: true });
  assert.equal((await summon('banana', 'one')).status, 200);
  const live = summon('baguette', 'two');
  try {
    await started.promise;
    assert.equal((await summon('banana', 'three')).status, 409);
  } finally {
    rendered.resolve();
  }
  assert.equal((await live).status, 200);
  assert.equal((await summon('banana', 'three')).status, 409);
  assert.equal((await api('/status')).data.inventory.length, 2);
});

test('cold voice previews and summons identify each saved drawing’s source and gameplay properties', async () => {
  let calls = 0;
  globalThis.fetch = () => { calls++; throw Error('Unexpected provider call'); };
  const defaults = [
    ['bridge', ['plank', 'wooden plank', 'wooden bridge']],
    ['fire wand', ['wand', 'magic wand', 'firewand'], { equipKind: 'wand' }],
    ['torch', [], { lightKind: 'torch' }],
    ['flashlight', ['flash light'], { lightKind: 'flashlight' }],
    ['trampoline', [], { spring: true }],
    ['rock', ['stone'], { equipKind: 'throwable' }],
    ['sword', [], { equipKind: 'sword' }],
    ['banana', []],
  ];
  for (const [name, aliases, properties = {}] of defaults) {
    const locallyPrepared = ['bridge', 'torch', 'flashlight'].includes(name);
    const source = locallyPrepared ? 'prepared-demo' : 'espresso-demo';
    const filename = name.replaceAll(' ', '-') + '.svg';
    const originalArt = (
      await readFile(new URL('./demo-art/' + filename, import.meta.url), 'utf8')
    ).trim();
    for (const prompt of [name, ...aliases]) {
      const api = client();
      const idea = { prompt, voice: true };
      const preview = await api('/preview', idea);
      assert.equal(preview.status, 200, prompt);
      assert.equal(preview.data.source, source, prompt);
      assert.equal(preview.data.cost, 0);
      assert.equal((await api('/status')).data.energy, null);
      const result = await api('/objects', { ...idea, requestId: 'first' });
      assert.equal(result.status, 200, prompt);
      const { asset, energy } = result.data;
      assert.equal(asset.source, source);
      assert.equal(asset.model, locallyPrepared ? null : 'espresso');
      assert.match(asset.svg, /<svg\b/);
      assert.equal(asset.svg, originalArt, prompt);
      assert.equal(energy, null);
      for (const [key, value] of Object.entries(properties))
        assert.equal(asset[key], value, prompt);
      if (prompt === 'banana') {
        const legacyPreview = await api('/preview', { prompt });
        assert.equal(legacyPreview.data.source, 'prepared');
        const legacy = await api('/objects', { prompt, requestId: 'prepared-banana' });
        assert.equal(legacy.data.asset.source, 'prepared');
        assert.notEqual(legacy.data.asset.svg, originalArt);
      }
    }
  }
  assert.equal(calls, 0);
});

test('saved art can be summoned repeatedly, preserves retry identity and survives a new round', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.GEMINI_API_KEY = process.env.ESPRESSO_API_KEY = 'test-only';
  let calls = 0;
  globalThis.fetch = () => { calls++; throw Error('Unnecessary generation'); };
  const api = client();
  const idea = { voice: true, prompt: 'a bridge' };
  const summon = async requestId => {
    const response = await api('/objects', { ...idea, requestId });
    assert.equal(response.status, 200);
    return response.data;
  };
  const first = await summon('first');
  const retry = await summon('first');
  assert.equal(retry.asset.id, first.asset.id);
  assert.equal(retry.energy, null);
  const second = await summon('second');
  assert.notEqual(second.asset.id, first.asset.id);
  assert.equal(second.energy, null);
  assert.equal(second.asset.svg, first.asset.svg);
  assert.equal((await api('/preview', idea)).data.cost, 0);
  for (let i = 0; i < 18; i++) {
    const drawing = await summon('repeat-' + i);
    assert.equal(drawing.cost, 0);
  }
  assert.equal((await api('/status')).data.inventory.length, 20);
  assert.equal((await api('/status')).data.energy, null);
  const freshRound = await api('/reset', {});
  assert.equal(freshRound.data.energy, null);
  assert.equal(freshRound.data.inventory.length, 0);
  const reset = await summon('first');
  assert.notEqual(reset.asset.id, first.asset.id);
  assert.equal(reset.asset.svg, first.asset.svg);
  assert.equal(reset.energy, null);
  assert.equal(calls, 0);
});

test('custom spoken ideas require live F13 art, create distinct objects and deduplicate repeated submissions', async () => {
  const api = client();
  const idea = { prompt: 'a purple spiral banana', voice: true };
  assert.equal((await api('/preview', idea)).status, 503);
  assert.equal(
    (await api('/objects', { ...idea, requestId: 'no-f13' })).status,
    503,
  );
  assert.equal((await api('/status')).data.energy, null);
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  assert.equal(
    (await api('/preview', { ...idea, prepared: true })).status,
    400,
  );
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /espresso/);
    assert.match(JSON.parse(options.body).messages[0].content, /purple spiral banana/);
    calls++;
    return Response.json({
      choices: [
        {
          message: {
            content:
              '<svg viewBox="0 0 60 8"><rect width="60" height="8"/></svg>',
          },
        },
      ],
    });
  };
  // An exact demo noun inside a custom description must retain its modifiers.
  const request = { ...idea, requestId: 'first' };
  const first = (await api('/objects', request)).data;
  assert.equal(first.asset.source, 'espresso');
  assert.equal(first.cost, 0);
  assert.equal((await api('/objects', request)).data.asset.id, first.asset.id);
  assert.equal((await api('/preview', idea)).data.cached, false);
  const next = (await api('/objects', { ...idea, requestId: 'second' })).data;
  assert.notEqual(next.asset.id, first.asset.id);
  assert.equal(next.energy, null);
  assert.equal(next.asset.svg, first.asset.svg);
  assert.equal(calls, 1);
});

test('a repeat summon after a reset reuses F13 artwork, while rejected art and new players get a fresh drawing', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.GEMINI_API_KEY = process.env.ESPRESSO_API_KEY = 'test-only';
  let renders = 0;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /espresso/);
    renders++;
    return Response.json({ choices: [{ message: { content: '<svg viewBox="0 0 60 8"><rect width="60" height="8"/></svg>' } }] });
  };
  const api = client();
  const summon = async (call, prompt, requestId) => {
    const result = await call('/objects', { voice: true, prompt, requestId });
    assert.equal(result.status, 200);
    return result.data;
  };
  const first = await summon(api, 'a pencil', 'first');
  await api('/reset', {});
  const second = await summon(api, 'pencil', 'second');
  assert.equal(renders, 1);
  assert.notEqual(second.asset.id, first.asset.id);
  assert.equal(second.energy, first.energy);
  await api('/unplaceable', { objectId: second.asset.id });
  await summon(api, 'pencil', 'third');
  await summon(client(), 'pencil', 'another-player');
  assert.equal(renders, 3);
});

test('a new request can recover after a failed generation', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  globalThis.fetch = async () =>
    new Response('temporarily unavailable', { status: 503 });
  const api = client();
  assert.equal(
    (await api('/objects', { prompt: 'pencil', requestId: 'failed' })).status,
    502,
  );
  assert.equal((await api('/status')).data.energy, null);
  assert.equal(
    (
      await api('/objects', {
        prompt: 'pencil',
        requestId: 'new',
        prepared: true,
      })
    ).data.energy,
    null,
  );
});

test('drawing parser rejects invalid documents and keeps only supported attributes', async () => {
  await assert.rejects(() => cleanSvg('<svg><path></svg>'));
  await assert.rejects(() =>
    cleanSvg('<svg viewBox="0 0 10 10"><title>Empty</title></svg>'),
  );
  await assert.rejects(() =>
    cleanSvg('<svg><rect width="10" height="8"/></svg>'),
  );
  assert.match(
    await cleanSvg(
      '<svg width="60px" height="6"><rect width="60" height="6"/></svg>',
    ),
    /viewBox="0 0 60 6"/,
  );
  await assert.rejects(() =>
    cleanSvg(
      '<svg viewBox="0 0 90 90"><circle fill="none" cx="50" cy="50" r="25"/></svg>',
    ),
  );
  await assert.rejects(() =>
    cleanSvg(
      '<svg viewBox="0 0 90 900000"><circle cx="50" cy="50" r="25"/></svg>',
    ),
  );
  const svg = await cleanSvg(
    '<svg viewBox="0 0 30 8"><g><rect width="30" height="8" style="fill: #cf8; opacity: 0.9" data-purpose="extra"/></g></svg>',
  );
  assert.match(svg, /fill="#cf8"/);
  assert.doesNotMatch(svg, /data-purpose|style=/);
});

test('Gradium adapters submit WAV input and synthesize the caption the game actually issued', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.GRADIUM_API_KEY = 'test-only';
  const wav = Buffer.from('RIFF-fixture-audio');
  const api = client();
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('/asr')) {
      assert.equal(
        new URL(url).searchParams.get('json_config'),
        '{"language":"en"}',
      );
      assert.equal(options.headers['content-type'], 'audio/wav');
      assert.deepEqual(options.body, wav);
      return new Response(
        '{"type":"text","text":"a"}\n{"type":"text","text":"banana"}\n{"type":"end_text"}',
      );
    }
    assert.equal(String(url), 'https://api.gradium.ai/api/speech/tts');
    const request = JSON.parse(options.body);
    assert.equal(request.only_audio, true);
    assert.equal(request.voice_id, 'hOhCtzjR-cRG4T5T');
    return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
  };
  assert.equal(
    (
      await api('/voice/transcribe', wav, 'POST', {
        'content-type': 'audio/wav',
      })
    ).data.text,
    'a banana',
  );
  const drawing = (
    await api('/objects', { prompt: 'banana', requestId: 'banana' })
  ).data;
  const { caption } = (
    await api('/attempts', {
      attemptId: 'fall',
      objectId: drawing.asset.id,
      outcome: 'fell',
    })
  ).data;
  assert.equal(
    (await api('/voice/speak', { text: 'unknown caption' })).status,
    400,
  );
  const spoken = await api('/voice/speak', { text: caption });
  assert.equal(spoken.headers['content-type'], 'audio/wav');
  assert.deepEqual(spoken.data, wav);
});

test('guide cues share in-flight audio, retry failures and synthesize only authored captions', async () => {
  const api = client();
  assert.equal((await api('/voice/guide', { cue: 'greeting' })).status, 503);
  delete process.env.IMAGINE_IT_DEMO;
  process.env.GRADIUM_API_KEY = 'test-only';
  for (const invalid of [
    { cue: 'constructor' },
    { cue: 'greeting', text: 'custom speech' },
    { text: 'custom speech' },
  ])
    assert.equal((await api('/voice/guide', invalid)).status, 400);

  const wav = Buffer.from('RIFF-guide-test');
  const requests = [];
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'https://api.gradium.ai/api/speech/tts');
    const { text } = JSON.parse(options.body);
    requests.push(text);
    if (text === guideLines.greeting) {
      started.resolve();
      await release.promise;
    }
    if (
      text === guideLines.confirm &&
      requests.filter((line) => line === text).length === 1
    )
      return new Response('', { status: 502 });
    return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
  };
  const first = api('/voice/guide', { cue: 'greeting' });
  await started.promise;
  const second = api('/voice/guide', { cue: 'greeting' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests, [guideLines.greeting]);
  release.resolve();
  for (const response of await Promise.all([
    first,
    second,
    api('/voice/guide', { cue: 'greeting' }),
  ])) {
    assert.equal(response.headers['content-type'], 'audio/wav');
    assert.deepEqual(response.data, wav);
  }
  assert.deepEqual(requests, [guideLines.greeting]);
  assert.equal((await api('/voice/guide', { cue: 'confirm' })).status, 502);
  for (const cue of ['confirm', 'ready', 'listening', 'breakfast', 'torch', 'flashlight', 'restart'])
    assert.equal((await api('/voice/guide', { cue })).status, 200);
  assert.deepEqual(requests.slice(1), [
    guideLines.confirm,
    guideLines.confirm,
    guideLines.ready,
    guideLines.listening,
    guideLines.breakfast,
    guideLines.torch,
    guideLines.flashlight,
    guideLines.restart,
  ]);
});

test('spoken offers use an existing classified preview, its canonical name and reuse status', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.GRADIUM_API_KEY = 'test-only';
  process.env.ESPRESSO_API_KEY = 'test-only';
  const spoken = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'https://api.gradium.ai/api/speech/tts');
    spoken.push(JSON.parse(options.body).text);
    return new Response('RIFF-guide', {
      headers: { 'content-type': 'audio/wav' },
    });
  };
  const api = client();
  const requested = { prompt: 'long yellow banana', prepared: true };
  const cue = { cue: 'confirm', ...requested };
  assert.equal((await api('/voice/guide', cue)).status, 409);
  const { spec, cost } = (await api('/preview', requested)).data;
  assert.equal((await client()('/voice/guide', cue)).status, 409);
  assert.equal((await api('/voice/guide', { ...cue, cost: 1 })).status, 400);
  assert.equal(
    (await api('/voice/guide', { ...cue, text: 'other' })).status,
    400,
  );
  assert.equal(
    (await api('/voice/guide', { ...cue, prepared: false })).status,
    409,
  );
  assert.equal((await api('/voice/guide', cue)).status, 200);
  assert.equal((await api('/voice/guide', cue)).status, 200);
  assert.equal(spec.name, 'Banana');
  assert.equal(cost, 0);
  assert.deepEqual(spoken, [confirmationLine(spec.name, false)]);
  assert.match(spoken[0], /draw the Banana/);
  const purchase = await api('/objects', { ...requested, requestId: 'one' });
  assert.equal((await api('/voice/guide', cue)).status, 200);
  assert.equal(spoken[1], confirmationLine(spec.name, true));
  assert.match(spoken[1], /bring back the Banana/);
  await api('/unplaceable', { objectId: purchase.data.asset.id });
  assert.equal((await api('/voice/guide', cue)).status, 409);
  const freeText = { prompt: 'say anything', prepared: false };
  await api('/preview', freeText);
  assert.equal(
    (await api('/voice/guide', { cue: 'confirm', ...freeText })).status,
    422,
  );
  assert.equal(spoken.length, 2);
});

test('ClickHouse adapter records request and attempt events and reads database totals', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.CLICKHOUSE_URL = 'https://example.test:8443';
  const writes = [];
  globalThis.fetch = async (url, options) => {
    const query = new URL(url).searchParams.get('query');
    if (query.startsWith('CREATE') || query.startsWith('ALTER'))
      return new Response('');
    if (query.startsWith('INSERT')) {
      writes.push(...options.body.split('\n').map(JSON.parse));
      return new Response('');
    }
    if (query.includes('GROUP BY session_id, event_id')) {
      const params = new URL(url).searchParams;
      assert.equal(params.get('param_groupId'), writes[1].group_id);
      assert.equal(params.get('param_roundLevel'), 'tutorial');
      return Response.json({
        playerName: 'Player A',
        objectName: 'Plank',
        result: 'won',
        energySpent: 3,
      });
    }
    assert.match(query, /uniqExact/);
    return Response.json({ attempts: '12', wins: '4', objectTypes: '3' });
  };
  const api = client();
  // Judges can open the statistics panel several times before playing.
  await api('/stats');
  await api('/stats');
  const drawing = (
    await api('/objects', { prompt: 'plank', requestId: 'drawing' })
  ).data;
  const run = {
    objectId: drawing.asset.id,
    attemptId: 'crossing',
    outcome: 'won',
  };
  await api('/attempts', run);
  await api('/attempts', run);
  assert.deepEqual((await api('/stats')).data, {
    attempts: 12,
    wins: 4,
    objectTypes: 3,
    source: 'clickhouse',
  });
  assert.deepEqual(
    writes.map((row) => row.kind),
    ['request', 'attempt'],
  );
  assert.equal(writes[0].object_id, writes[1].object_id);
  assert.equal(writes[0].session_id, writes[1].session_id);
  assert.equal(writes[1].energy_spent, 0);
  assert.deepEqual((await api('/comparison')).data, {
    source: 'clickhouse',
    attempts: [
      {
        playerName: 'Player A',
        objectName: 'Plank',
        outcome: 'won',
        energySpent: 3,
      },
    ],
  });
});

test('breakfast enforces food and two purchases, with free reuse and private handoffs', async () => {
  const api = client();
  const round = await api('/reset', { level: 'breakfast' });
  assert.equal(round.data.maxObjects, 2);
  assert.equal((await api('/preview', { prompt: 'pencil' })).status, 422);
  assert.equal(
    (await api('/objects', { prompt: 'guitar', requestId: 'g' })).status,
    422,
  );
  const first = (await api('/objects', { prompt: 'loaf', requestId: 'x' }))
    .data;
  const second = (await api('/objects', { prompt: 'banana', requestId: 'y' }))
    .data;
  assert.equal(second.inventory.length, 2);
  assert.equal((await api('/preview', { prompt: 'baguette' })).data.cost, 0);
  assert.equal(
    (await api('/objects', { prompt: 'breadstick', requestId: 'z' })).status,
    409,
  );
  const selected = (await api('/select', { objectId: first.asset.id })).data;
  assert.equal(selected.asset.id, first.asset.id);
  assert.equal(selected.energy, null);
  const run = { attemptId: 'b', objectId: first.asset.id, outcome: 'won' };
  await api('/attempts', run);
  await api('/attempts', run);
  const next = (await api('/reset', { playerName: 'Player B' })).data;
  assert.equal(next.level, 'breakfast');
  assert.deepEqual(next.inventory, []);
  assert.equal(next.energy, null);
  assert.deepEqual((await api('/comparison')).data.attempts, [
    {
      playerName: 'Player A',
      objectName: 'Baguette',
      outcome: 'won',
      energySpent: 0,
    },
  ]);
  assert.deepEqual(
    (await client()('/comparison?level=breakfast')).data.attempts,
    [],
  );
  assert.deepEqual((await api('/comparison?level=tutorial')).data.attempts, []);
});

test('breakfast without Gemini requires an unambiguous food for live drawings', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  const api = client();
  await api('/reset', { level: 'breakfast' });
  for (const prompt of [
    'banana-shaped toy',
    'bread knife',
    'a mystery fruit',
  ]) {
    const preview = await api('/preview', { prompt });
    assert.equal(preview.status, 422);
    assert.match(preview.data.error, /choose a prepared example/);
    assert.equal(
      (await api('/objects', { requestId: 'bad-' + prompt.length, prompt }))
        .status,
      422,
    );
  }
  assert.equal((await api('/status')).data.energy, null);
  assert.equal(
    (await api('/preview', { prompt: 'a banana' })).data.source,
    'espresso',
  );
  assert.equal(
    (await api('/preview', { prompt: 'a banana', prepared: true })).data.source,
    'prepared',
  );
  assert.equal(
    (await api('/preview', { prompt: 'loaf', prepared: true })).data.source,
    'espresso-archive',
  );
});

test('handoffs retain the cookie and reject late writes from the previous round', async () => {
  const api = client();
  const before = await api('/status');
  const previous = { 'x-imagine-round': before.data.roundId };
  const drawing = await api(
    '/objects',
    { prompt: 'banana', requestId: 'first' },
    'POST',
    previous,
  );
  const next = await api(
    '/reset',
    { playerName: 'Player B' },
    'POST',
    previous,
  );
  assert.ok(before.setCookie);
  assert.equal(next.setCookie, undefined);
  assert.notEqual(next.data.roundId, before.data.roundId);
  const late = await api(
    '/attempts',
    { objectId: drawing.data.asset.id, attemptId: 'late', outcome: 'won' },
    'POST',
    previous,
  );
  assert.equal(late.status, 409);
  assert.equal((await api('/reset', {}, 'POST', previous)).status, 409);
  assert.equal((await api('/status')).data.roundId, next.data.roundId);
  assert.equal((await api('/status')).data.playerName, 'Player B');
  assert.deepEqual((await api('/comparison')).data.attempts, []);
});

test('unplaceable drawing restores the previous usable drawing', async () => {
  const api = client();
  const previous = (
    await api('/objects', { prompt: 'banana', requestId: 'previous' })
  ).data;
  const body = { prompt: 'pencil', requestId: 'original' };
  const drawing = (await api('/objects', body)).data;
  const report = { objectId: drawing.asset.id };
  await api('/objects', { ...body, requestId: 'reused' });
  assert.equal((await client()('/unplaceable', report)).status, 404);
  const refund = (await api('/unplaceable', report)).data;
  assert.equal(refund.refunded, drawing.cost);
  assert.equal(refund.energy, previous.energy);
  assert.equal(refund.asset.id, previous.asset.id);
  assert.equal((await api('/unplaceable', report)).data.refunded, 0);
  assert.equal((await api('/status')).data.energy, previous.energy);
  for (const requestId of ['original', 'reused', 'new']) {
    assert.equal(
      (await api('/objects', { prompt: '  PENCIL  ', requestId })).status,
      409,
    );
  }
  assert.equal((await api('/preview', { prompt: 'pencil' })).status, 409);
  assert.equal(
    (await api('/attempts', { ...report, attemptId: 'after', outcome: 'won' }))
      .status,
    400,
  );
  await api('/attempts', {
    objectId: previous.asset.id,
    attemptId: 'valid',
    outcome: 'won',
  });
  assert.equal(
    (await api('/unplaceable', { objectId: previous.asset.id })).status,
    409,
  );
  assert.equal((await api('/status')).data.energy, previous.energy);
  await api('/reset', {});
  assert.equal((await api('/objects', body)).status, 200);
});

test('an unplaceable live drawing still permits a prepared sketch of the same object', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  const api = client();
  globalThis.fetch = async () =>
    Response.json({
      choices: [
        {
          message: {
            content:
              '<svg viewBox="0 0 80 8"><rect width="80" height="8"/></svg>',
          },
        },
      ],
    });
  const live = (await api('/objects', { prompt: 'plank', requestId: 'live' }))
    .data;
  const recovery = (await api('/unplaceable', { objectId: live.asset.id }))
    .data;
  assert.equal(recovery.energy, null);
  assert.equal(recovery.asset, null);
  assert.equal(
    (await api('/preview', { prompt: 'plank', prepared: true })).data.cost,
    0,
  );
  const prepared = (
    await api('/objects', {
      prompt: 'plank',
      requestId: 'prepared',
      prepared: true,
    })
  ).data;
  assert.equal(prepared.asset.source, 'prepared');
  assert.equal(prepared.energy, null);
  assert.equal(
    (await api('/unplaceable', { objectId: live.asset.id })).data.energy,
    null,
  );
});

test('discarding a used drawing is persistent and retryable, and allows resummoning', async () => {
  const api = client();
  const request = { prompt: 'baguette', requestId: 'loaf' };
  const { asset, energy } = (await api('/objects', request)).data;
  await api('/attempts', { attemptId: 'crossing', outcome: 'won', objectId: asset.id });
  for (let i = 0; i < 2; i++) {
    const result = await api('/objects/discard', { objectId: asset.id });
    assert.equal(result.status, 200);
    assert.equal(result.data.energy, energy);
    assert.deepEqual(result.data.inventory, []);
  }
  assert.equal((await api('/status')).data.asset, null);
  assert.equal((await api('/attempts', { attemptId: 'crossing', outcome: 'won', objectId: asset.id })).data.recorded, false);
  assert.equal((await api('/objects', request)).status, 409);
  assert.notEqual((await api('/objects', { ...request, requestId: 'new-loaf' })).data.asset.id, asset.id);
});

test('equipment classification handles older drawings and prefers the classified object over its decorations', () => {
  for (const [name, kind] of [
    ['a chipped rock', 'throwable'], ['a sword with a green hilt', 'sword'],
    ['a wand with a crystal', 'wand'], ['a bag with a sword emblem', 'none'],
    ['a bright flashlight', 'none'], ['a wooden bridge', 'none'],
  ]) assert.equal(equipKind({ name }), kind);
  assert.equal(equipKind({ name: 'Mooncaller', equipKind: 'wand' }), 'wand');
  assert.equal(equipKind({ name: 'a rock', equipKind: 'none' }), 'none');
});

test('voice requests preserve object descriptions, and leave unrelated chatter alone', async () => {
  const api = client();
  for (const [text, expected] of [
    ['summon a banana', { intent: 'summon', prompt: 'a banana' }],
    ['banana', { intent: 'summon', prompt: 'banana' }],
    ['spawn firewand', { intent: 'summon', prompt: 'fire wand' }],
    ['what do you need?', { intent: 'reply', cue: 'help', reply: guideLines.help }],
    ['please', { intent: 'ignore' }],
    ['please banana', { intent: 'summon', prompt: 'banana' }],
    ['please a curved banana', { intent: 'summon', prompt: 'a curved banana' }],
    ['Vesper, could you please draw a violet paper crane?', { intent: 'summon', prompt: 'a violet paper crane' }],
    ['Please do not draw a sword', { intent: 'ignore' }],
    ['We had bananas for breakfast.', { intent: 'ignore' }],
    ['I need a break.', { intent: 'ignore' }],
    ['Give me a minute.', { intent: 'ignore' }],
    ['new round', { intent: 'restart' }],
  ]) {
    const reply = await api('/voice/intent', { text });
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.data, expected);
  }
});

test('Gemini failures leave speech requests and live F13 drawings usable', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.GEMINI_API_KEY = process.env.ESPRESSO_API_KEY = 'test-only';
  let drawings = 0;
  globalThis.fetch = async url => {
    if (String(url).includes('/interactions')) return new Response('', { status: 429 });
    assert.match(String(url), /espresso/);
    drawings++;
    return Response.json({ choices: [{ message: { content: '<svg viewBox="0 0 60 8"><rect width="60" height="8"/></svg>' } }] });
  };
  const api = client();
  const intent = text => api('/voice/intent', { text });
  assert.equal((await intent('It is raining outside today')).data.intent, 'ignore');
  assert.equal((await intent('Vesper, are you tired?')).data.intent, 'reply');
  assert.deepEqual((await intent('a blue umbrella')).data, { intent: 'summon', prompt: 'a blue umbrella' });
  assert.equal((await intent('a cat knocked over my cup')).data.intent, 'ignore');
  for (const phrase of ['create a telescope', 'make me a telescope'])
    assert.deepEqual((await intent(phrase)).data, { intent: 'summon', prompt: 'a telescope' });
  const bridge = await api('/preview', { prompt: 'a bridge' });
  assert.equal(bridge.data.spec.sizeClass, 'long');
  const spell = (await intent('spawn firewand')).data;
  assert.equal(spell.prompt, 'fire wand');
  const result = await api('/objects', { prompt: 'a purple fire wand', voice: true, requestId: 'wand-outage' });
  assert.equal(result.status, 200);
  assert.equal(result.data.asset.equipKind, 'wand');
  assert.equal(result.data.asset.source, 'espresso');
  assert.equal(drawings, 1);
});
