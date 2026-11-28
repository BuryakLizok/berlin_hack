import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createAnalytics } from './analytics.mjs';
import {
  costs,
  findPrepared,
  GameError,
  localSpec,
  validatePrompt,
} from './catalog.mjs';
import {
  espresso,
  interpret,
  providerConfig,
  reaction,
  speak,
  transcribe,
} from './providers.mjs';

const maxEnergy = 10;
const sessionAge = 4 * 60 * 60 * 1000;
const sessions = new Map();
const analytics = createAnalytics();
const ipLimits = new Map();

function validId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value))
    throw new GameError(400, 'This request needs a valid ID.');
  return value;
}

function json(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function read(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new GameError(413, 'The upload is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new GameError(415, 'Send a JSON request.');
  const bytes = await read(req, 4096);
  try {
    const parsed = JSON.parse(bytes.toString());
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      return parsed;
  } catch {
    /* Return the same client error for malformed or missing JSON. */
  }
  throw new GameError(400, 'Send a valid JSON object.');
}

function limitWrites(ip) {
  const now = Date.now();
  let window = ipLimits.get(ip);
  if (!window || window.until < now) {
    if (ipLimits.size >= 4096) ipLimits.delete(ipLimits.keys().next().value);
    window = { until: now + 60_000, count: 0 };
    ipLimits.set(ip, window);
  }
  if (++window.count > 90)
    throw new GameError(
      429,
      'Please give the sketchbook a moment and try again.',
    );
}

function cancel(entry, session) {
  if (entry.state !== 'pending') return;
  entry.state = 'cancelled';
  session.energy += entry.reserved;
  entry.reserved = 0;
  entry.controller.abort();
}

function closeSession(session) {
  for (const entry of session.requests.values()) cancel(entry, session);
  sessions.delete(session.id);
}

function sessionFor(req, res) {
  const now = Date.now();
  for (const session of sessions.values())
    if (now - session.lastSeen > sessionAge) closeSession(session);
  const cookie = /(?:^|;\s*)imagine_session=([\w-]+)(?:;|$)/.exec(
    req.headers.cookie || '',
  )?.[1];
  const existing = sessions.get(cookie);
  if (existing) {
    existing.lastSeen = now;
    return existing;
  }
  if (sessions.size >= 256) closeSession(sessions.values().next().value);
  const id = randomUUID();
  const session = {
    id,
    lastSeen: now,
    energy: maxEnergy,
    asset: null,
    requests: new Map(),
    previews: new Map(),
    assets: new Map(),
    attempts: new Map(),
    drawings: new Map(),
    rejected: new Map(),
  };
  sessions.set(id, session);
  res.setHeader(
    'set-cookie',
    `imagine_session=${id}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${sessionAge / 1000}`,
  );
  return session;
}

function status(session) {
  return {
    energy: session.energy,
    maxEnergy,
    asset: session.asset,
    providers: providerConfig(),
  };
}
function preparedMode(body) {
  if ('prepared' in body && typeof body.prepared !== 'boolean')
    throw new GameError(400, 'Choose a valid sketch mode.');
  return body.prepared === true || !providerConfig().espresso;
}
function cacheKey(prompt, prepared) {
  return (prepared ? 'prepared:' : 'espresso:') + prompt.toLowerCase();
}

function checkPlaceable(session, key) {
  if (session.rejected.has(key)) {
    throw new GameError(
      409,
      'This drawing could not be placed. Try another idea or select a different sketch mode.',
    );
  }
}

function preview(session, prompt, prepared) {
  const key = cacheKey(prompt, prepared);
  checkPlaceable(session, key);
  if (session.previews.has(key)) return session.previews.get(key);
  if (session.previews.size >= 40)
    session.previews.delete(session.previews.keys().next().value);
  const task = (async () => {
    const spec =
      !prepared && providerConfig().gemini
        ? await interpret(prompt)
        : localSpec(prompt, prepared);
    return { spec, cost: costs[spec.sizeClass] };
  })().catch((error) => {
    session.previews.delete(key);
    throw error;
  });
  session.previews.set(key, task);
  return task;
}

function event(session, kind, eventId, asset, outcome = '') {
  analytics.record({
    session_id: session.id,
    kind,
    event_id: eventId,
    object_id: asset.id,
    object_name: asset.name,
    source: asset.source,
    outcome,
  });
}

function generate(session, body) {
  const prompt = validatePrompt(body.prompt);
  const id = validId(body.requestId);
  const prepared = preparedMode(body);
  const key = cacheKey(prompt, prepared);
  checkPlaceable(session, key);
  const existing = session.requests.get(id);
  if (existing) {
    if (existing.key !== key)
      throw new GameError(
        409,
        'This request ID already belongs to a different idea.',
      );
    if (existing.state === 'cancelled')
      throw new GameError(409, 'This request was cancelled.');
    return existing.task;
  }
  if (session.requests.size >= 160)
    throw new GameError(429, 'Start a new round to make more requests.');
  if ([...session.requests.values()].some((entry) => entry.state === 'pending'))
    throw new GameError(
      409,
      'An object is being drawn. Cancel it to start another.',
    );
  const entry = {
    key,
    state: 'pending',
    reserved: 0,
    controller: new AbortController(),
  };
  session.requests.set(id, entry);
  entry.task = (async () => {
    const { spec, cost } = await preview(session, prompt, prepared);
    checkPlaceable(session, key);
    entry.controller.signal.throwIfAborted();
    const cached = session.drawings.get(key);
    if (cached) {
      session.asset = cached;
      entry.state = 'ready';
      return { asset: cached, spec, cost: 0, cached: true };
    }
    if (session.energy < cost)
      throw new GameError(
        409,
        'This object costs more ink than you have. Reuse a sketch or start a new round.',
      );
    session.energy -= cost;
    entry.reserved = cost;
    const drawing = prepared
      ? { svg: findPrepared(prompt).svg }
      : await espresso(spec, prompt, entry.controller.signal);
    entry.controller.signal.throwIfAborted();
    const asset = {
      id: randomUUID(),
      name: spec.name,
      sizeClass: spec.sizeClass,
      source: prepared ? 'prepared' : 'espresso',
      prompt,
      ...drawing,
    };
    session.asset = asset;
    session.assets.set(asset.id, { asset, cost, key });
    session.drawings.set(key, asset);
    entry.state = 'ready';
    entry.reserved = 0;
    event(session, 'request', id, asset);
    return { asset, spec, cost, cached: false };
  })().catch((error) => {
    if (entry.state === 'cancelled')
      throw new GameError(409, 'Drawing cancelled. Your ink is back.');
    session.energy += entry.reserved;
    entry.reserved = 0;
    entry.state = 'failed';
    throw error;
  });
  return entry.task;
}

function rejectDrawing(session, objectId) {
  const id = validId(objectId);
  const drawing = session.assets.get(id);
  if (!drawing) {
    if ([...session.rejected.values()].includes(id))
      return { ...status(session), refunded: 0 };
    throw new GameError(
      404,
      'This drawing was not found in the current round.',
    );
  }
  if (
    [...session.attempts.values()].some((attempt) => attempt.objectId === id)
  ) {
    throw new GameError(
      409,
      'This drawing has already been used in a crossing.',
    );
  }
  session.assets.delete(id);
  session.drawings.delete(drawing.key);
  session.rejected.set(drawing.key, id);
  session.energy += drawing.cost;
  for (const entry of session.requests.values()) {
    if (entry.key === drawing.key && entry.state === 'ready') {
      entry.state = 'unplaceable';
      entry.task = null;
    }
  }
  if (session.asset?.id === id)
    session.asset = [...session.assets.values()].at(-1)?.asset ?? null;
  return { ...status(session), refunded: drawing.cost };
}

async function attempt(session, body) {
  const id = validId(body.attemptId);
  const asset = session.assets.get(validId(body.objectId))?.asset;
  if (!asset || !['won', 'fell'].includes(body.outcome))
    throw new GameError(
      400,
      'Select an object from this round and a valid crossing result.',
    );
  const existing = session.attempts.get(id);
  if (existing) {
    if (existing.objectId !== asset.id || existing.outcome !== body.outcome)
      throw new GameError(409, 'This attempt has already been recorded.');
    return { recorded: false, caption: await existing.caption };
  }
  if (session.attempts.size >= 250)
    throw new GameError(429, 'Start a new round to record more attempts.');
  const fallback =
    body.outcome === 'won'
      ? 'Made it! My paws are on solid ground.'
      : 'Whoops! I think that landing needs another sketch.';
  const caption = providerConfig().gemini
    ? reaction(body.outcome, asset.name).catch(() => fallback)
    : Promise.resolve(fallback);
  session.attempts.set(id, {
    objectId: asset.id,
    outcome: body.outcome,
    caption,
  });
  event(session, 'attempt', id, asset, body.outcome);
  return { recorded: true, caption: await caption };
}

export async function handleApi(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const method = req.method;
    if (!['GET', 'HEAD'].includes(method)) {
      let originHost;
      try {
        originHost = req.headers.origin && new URL(req.headers.origin).host;
      } catch {
        throw new GameError(403, 'Invalid request origin.');
      }
      if (
        req.headers['sec-fetch-site'] === 'cross-site' ||
        (originHost && originHost !== req.headers.host)
      )
        throw new GameError(403, 'Open the game to make this request.');
      limitWrites(req.socket.remoteAddress);
    }
    if (method === 'GET' && path === '/api/stats')
      return json(res, 200, await analytics.stats());
    const session = sessionFor(req, res);
    if (method === 'GET' && path === '/api/status')
      return json(res, 200, status(session));
    if (method === 'DELETE' && path.startsWith('/api/objects/')) {
      const entry = session.requests.get(
        validId(path.slice('/api/objects/'.length)),
      );
      if (!entry)
        throw new GameError(404, 'This drawing request was not found.');
      cancel(entry, session);
      return json(res, 200, { state: entry.state, energy: session.energy });
    }
    if (method !== 'POST') throw new GameError(404, 'Route not found.');
    if (path.startsWith('/api/voice/') && !providerConfig().gradium)
      throw new GameError(
        503,
        'Voice is offline. You can type an object and read Milo’s captions.',
      );
    if (path === '/api/voice/transcribe') {
      const type = req.headers['content-type']?.split(';')[0];
      if (!['audio/wav', 'audio/ogg', 'audio/opus'].includes(type))
        throw new GameError(415, 'Unsupported audio format.');
      const audio = await read(req, 2_000_000);
      if (!audio.length) throw new GameError(400, 'Record a suggestion first.');
      return json(res, 200, await transcribe(audio, type));
    }
    const body = await readJson(req);
    if (path === '/api/reset') {
      closeSession(session);
      return json(res, 200, status(sessionFor(req, res)));
    }
    if (path === '/api/preview') {
      const prompt = validatePrompt(body.prompt);
      const prepared = preparedMode(body);
      const result = await preview(session, prompt, prepared);
      const cached = session.drawings.has(cacheKey(prompt, prepared));
      return json(res, 200, {
        ...result,
        cost: cached ? 0 : result.cost,
        cached,
      });
    }
    if (path === '/api/objects')
      return json(res, 200, {
        ...(await generate(session, body)),
        energy: session.energy,
      });
    if (path === '/api/unplaceable')
      return json(res, 200, rejectDrawing(session, body.objectId));
    if (path === '/api/attempts')
      return json(res, 200, await attempt(session, body));
    if (path === '/api/voice/speak') {
      if (typeof body.text !== 'string' || !body.text || body.text.length > 140)
        throw new GameError(400, 'Choose a caption from this round.');
      const captions = await Promise.all(
        [...session.attempts.values()].map((entry) => entry.caption),
      );
      if (!captions.includes(body.text))
        throw new GameError(400, 'Choose a caption from this round.');
      const audio = await speak(body.text);
      res.writeHead(200, { 'content-type': 'audio/wav' });
      return res.end(audio);
    }
    throw new GameError(404, 'Route not found.');
  } catch (error) {
    return json(res, error instanceof GameError ? error.status : 502, {
      error:
        error instanceof GameError
          ? error.message
          : 'The request could not be completed. Try again or pick a prepared sketch.',
    });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.API_PORT || 3001);
  createServer(handleApi).listen(port, '127.0.0.1', () =>
    console.log('Imagine It! API on http://127.0.0.1:' + port),
  );
}
