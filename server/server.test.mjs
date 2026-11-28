import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { handleApi } from './index.mjs';
import { cleanSvg } from './svg.mjs';

const envNames = [
  'IMAGINE_IT_DEMO',
  'ESPRESSO_API_KEY',
  'GEMINI_API_KEY',
  'GRADIUM_API_KEY',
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

function client() {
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
      socket: { remoteAddress: '127.0.0.1' },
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
        if (name === 'set-cookie') cookie = value.split(';')[0];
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
  assert.equal(result.data.cost, 3);
  const body = { prompt: 'baguette', requestId: 'first', cost: 0, energy: 100 };
  const first = await api('/objects', body);
  assert.equal(first.data.asset.source, 'prepared');
  assert.equal(first.data.energy, 7);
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
  assert.equal((await api('/status')).data.energy, 7);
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
  assert.equal((await api('/reset', {})).data.energy, 10);
  assert.equal((await api('/attempts', run)).status, 400);
});

test('budget is enforced and writes require an allowed origin', async () => {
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
    409,
  );
  assert.equal((await api('/status')).data.energy, 1);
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
  assert.equal(result.data.cost, 3);
  assert.match(result.data.asset.svg, /<path fill="#ad642f"/);
  assert.doesNotMatch(result.data.asset.svg, /<title/);
  assert.equal(calls.length, 2);
});

test('cancellation refunds immediately and a late generation cannot restore itself', async () => {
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
  assert.equal((await api('/status')).data.energy, 7);
  assert.equal(
    (await api('/objects/slow', undefined, 'DELETE')).data.energy,
    10,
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
    10,
  );
  assert.equal(
    (await api('/objects', { prompt: 'plank', requestId: 'slow' })).status,
    409,
  );
});

test('a failed generation releases ink and a new request can recover', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.ESPRESSO_API_KEY = 'test-only';
  globalThis.fetch = async () =>
    new Response('temporarily unavailable', { status: 503 });
  const api = client();
  assert.equal(
    (await api('/objects', { prompt: 'pencil', requestId: 'failed' })).status,
    502,
  );
  assert.equal((await api('/status')).data.energy, 10);
  assert.equal(
    (
      await api('/objects', {
        prompt: 'pencil',
        requestId: 'new',
        prepared: true,
      })
    ).data.energy,
    7,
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
    assert.deepEqual(JSON.parse(options.body).only_audio, true);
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

test('ClickHouse adapter records request and attempt events and reads database totals', async () => {
  delete process.env.IMAGINE_IT_DEMO;
  process.env.CLICKHOUSE_URL = 'https://example.test:8443';
  const writes = [];
  globalThis.fetch = async (url, options) => {
    const query = new URL(url).searchParams.get('query');
    if (query.startsWith('CREATE')) return new Response('');
    if (query.startsWith('INSERT')) {
      writes.push(...options.body.split('\n').map(JSON.parse));
      return new Response('');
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
});

test('unplaceable drawing refunds its original purchase once and restores the previous usable drawing', async () => {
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
  assert.equal(recovery.energy, 10);
  assert.equal(recovery.asset, null);
  assert.equal(
    (await api('/preview', { prompt: 'plank', prepared: true })).data.cost,
    3,
  );
  const prepared = (
    await api('/objects', {
      prompt: 'plank',
      requestId: 'prepared',
      prepared: true,
    })
  ).data;
  assert.equal(prepared.asset.source, 'prepared');
  assert.equal(prepared.energy, 7);
  assert.equal(
    (await api('/unplaceable', { objectId: live.asset.id })).data.energy,
    7,
  );
});
