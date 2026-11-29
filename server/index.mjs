import { demoArt } from './demo-art.mjs';
import { voiceIntent } from './voice-intent.mjs';
import { equipKind, isTrampoline } from '../shared/object-properties.js';
import { lightKind } from '../shared/light-kind.js';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createAnalytics } from './analytics.mjs';
import { attachStreamProxy } from './voice-stream.mjs';
import { confirmationLine, guideLines } from './guide-lines.mjs';
import {
  costs,
  findPrepared,
  isCommonProp,
  GameError,
  localSpec,
  validatePrompt,
} from './catalog.mjs';
import {
  espresso,
  interpret,
  interpretVoiceTurn,
  providerConfig,
  reaction,
  speak,
  transcribe,
} from './providers.mjs';

const maxEnergy = 10;
const levels = {
  tutorial: { maxObjects: null },
  breakfast: { maxObjects: 2 },
};
const sessionAge = 4 * 60 * 60 * 1000;
const sessions = new Map();
const analytics = createAnalytics();
const ipLimits = new Map();
const guideAudio = new Map();
const confirmationAudio = new Map();

function audioResponse(res, bytes) {
  res.writeHead(200, { 'content-type': 'audio/wav' });
  return res.end(bytes);
}

function cachedSpeech(cache, line) {
  if (!cache.has(line)) {
    const audio = speak(line).catch((error) => {
      if (cache.get(line) === audio) cache.delete(line);
      throw error;
    });
    cache.set(line, audio);
  }
  return cache.get(line);
}

async function speakGuide(session, body) {
  if (body.cue === 'confirm' && Object.hasOwn(body, 'prompt')) {
    if (
      Object.keys(body).some(
        (key) => !['cue', 'prompt', 'prepared'].includes(key),
      )
    )
      throw new GameError(400, 'Use the name and energy from your preview.');
    const key = cacheKey(validatePrompt(body.prompt), preparedMode(body));
    const pending = session.previews.get(key);
    if (!pending) throw new GameError(409, 'Preview this drawing first.');
    const result = await pending;
    checkPlaceable(session, key);
    checkSlots(session, key);
    if (result.spec.interpreter === 'local' && result.spec.category === 'other')
      throw new GameError(
        422,
        'Choose the short confirmation for an unclassified idea.',
      );
    const { cost } = priceFor(session, key, result.cost);
    const line = confirmationLine(result.spec.name, cost);
    if (!confirmationAudio.has(line) && confirmationAudio.size >= 12)
      confirmationAudio.delete(confirmationAudio.keys().next().value);
    return cachedSpeech(confirmationAudio, line);
  }
  if (
    Object.keys(body).length !== 1 ||
    typeof body.cue !== 'string' ||
    !Object.hasOwn(guideLines, body.cue)
  )
    throw new GameError(400, 'Choose one of Vesper’s guide lines.');
  return cachedSpeech(guideAudio, guideLines[body.cue]);
}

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
      'Give it a moment, then try again.',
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
  session.closeVoice?.();
  sessions.delete(session.id);
}

function newRound(
  id,
  groupId = randomUUID(),
  level = 'tutorial',
  playerName = 'Player A',
  artwork = new Map(),
) {
  const session = {
    id,
    roundId: randomUUID(),
    groupId,
    level,
    playerName,
    lastSeen: Date.now(),
    energy: maxEnergy,
    asset: null,
    artwork,
    requests: new Map(),
    previews: new Map(),
    assets: new Map(),
    attempts: new Map(),
    drawings: new Map(),
    rejected: new Map(),
    voiceReplies: new Set(),
    discarded: new Map(),
  };
  sessions.set(id, session);
  return session;
}

function sessionCookie(req) {
  return /(?:^|;\s*)imagine_session=([\w-]+)(?:;|$)/.exec(
    req.headers.cookie || '',
  )?.[1];
}

function sessionFor(req, res) {
  const now = Date.now();
  for (const session of sessions.values())
    if (now - session.lastSeen > sessionAge) closeSession(session);
  const existing = sessions.get(sessionCookie(req));
  if (existing) {
    existing.lastSeen = now;
    return existing;
  }
  if (sessions.size >= 256) closeSession(sessions.values().next().value);
  const id = randomUUID();
  const session = newRound(id);
  res.setHeader(
    'set-cookie',
    `imagine_session=${id}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${sessionAge / 1000}`,
  );
  return session;
}

function status(session) {
  return {
    roundId: session.roundId,
    level: session.level,
    playerName: session.playerName,
    inventory: inventory(session),
    maxObjects: levels[session.level].maxObjects,
    energy: session.energy,
    maxEnergy,
    asset: session.asset,
    providers: providerConfig(),
  };
}
function inventory(session) {
  return [...session.assets.values()].map(({ asset }) => asset);
}

function validLevel(level) {
  if (typeof level !== 'string' || !Object.hasOwn(levels, level))
    throw new GameError(400, 'Choose the tutorial or the breakfast challenge.');
  return level;
}

function validPlayerName(value) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > 32 ||
    /[\u0000-\u001f<>]/u.test(value)
  )
    throw new GameError(400, 'Use a player name of 1–32 characters.');
  return value.trim();
}
function preparedMode(body, demo) {
  if ('prepared' in body && typeof body.prepared !== 'boolean')
    throw new GameError(400, 'Choose a valid sketch mode.');
  if ('voice' in body && typeof body.voice !== 'boolean')
    throw new GameError(400, 'Choose a valid input mode.');
  if (body.voice) {
    if (body.prepared)
      throw new GameError(400, 'Sketchbook mode is unavailable for spoken requests.');
    if (!demo && !providerConfig().espresso)
      throw new GameError(
        503,
        'F13 drawing is offline. Try the microphone again later.',
      );
    return false;
  }
  return body.prepared === true || !providerConfig().espresso;
}
function cacheKey(prompt, prepared) {
  if (prepared) prompt = findPrepared(prompt)?.name ?? prompt;
  return (prepared ? 'prepared:' : 'espresso:') + prompt.toLowerCase();
}

// Keep only sanitized F13 results in this player's short-lived session.
function artworkKey(prompt) {
  return prompt.toLowerCase().replace(/^(?:an?|the)\s+/, '');
}

function rememberArtwork(cache, key, spec, drawing) {
  const bytes = Buffer.byteLength(drawing.svg);
  if (bytes > 512_000) return;
  cache.delete(key);
  let total = bytes;
  for (const item of cache.values()) total += item.bytes;
  while (cache.size >= 16 || total > 512_000) {
    const oldest = cache.keys().next().value;
    total -= cache.get(oldest).bytes;
    cache.delete(oldest);
  }
  cache.set(key, { drawing, spec, bytes });
}

function priceFor(session, key, cost) {
  const cached = session.drawings.has(key);
  return { cached, cost: cached ? 0 : cost };
}

function checkPlaceable(session, key) {
  if (session.rejected.has(key)) {
    throw new GameError(
      409,
      'This drawing could not be placed. Try another object.',
    );
  }
}

function preview(session, prompt, prepared, key = cacheKey(prompt, prepared), demo) {
  checkPlaceable(session, key);
  if (session.previews.has(key)) return session.previews.get(key);
  if (session.previews.size >= 40)
    session.previews.delete(session.previews.keys().next().value);
  const task = (async () => {
    const noun = prompt.replace(/^(?:an?|the)\s+/i, '');
    const catalogMatch = findPrepared(noun);
    const exactCatalogName = catalogMatch?.pattern.exec(noun)?.[0].toLowerCase() === noun.toLowerCase();
    const classifyLocally = () => {
      const spec = localSpec(prompt, prepared, session.level === 'breakfast');
      if (prepared) return spec;
      // Keep the player's complete description for F13 and infer gameplay properties
      // even if the optional classifier is unavailable.
      return { ...spec, name: prompt, equipKind: equipKind({ name: prompt }),
        lightKind: lightKind({ name: prompt }), spring: isTrampoline({ name: prompt }) };
    };
    const previousSpec = prepared ? undefined : session.artwork.get(artworkKey(prompt))?.spec;
    const needsInterpretation = !prepared && !exactCatalogName && !isCommonProp(noun) && providerConfig().gemini;
    const spec = demo?.spec ?? previousSpec ?? (needsInterpretation ? await interpret(prompt).catch(classifyLocally) : classifyLocally());
    if (session.level === 'breakfast' && spec.category !== 'food')
      throw new GameError(
        422,
        'Breakfast is food only. Try a baguette or a banana.',
      );
    const source = prepared
      ? (findPrepared(prompt).provenance?.source ?? 'prepared')
      : demo?.source ?? 'espresso';
    return { spec, cost: costs[spec.sizeClass], source };
  })().catch((error) => {
    session.previews.delete(key);
    throw error;
  });
  session.previews.set(key, task);
  return task;
}

function checkSlots(session, key) {
  const { maxObjects } = levels[session.level];
  if (
    maxObjects !== null &&
    session.assets.size >= maxObjects &&
    !session.drawings.has(key)
  )
    throw new GameError(
      409,
      'Both food slots are full. Use one of the objects already in the cave.',
    );
}

function event(session, kind, eventId, asset, outcome = '') {
  analytics.record({
    session_id: session.roundId,
    group_id: session.groupId,
    level: session.level,
    player_name: session.playerName,
    energy_spent: [...session.assets.values()].reduce((sum, entry) => sum + entry.cost, 0)
      + [...session.discarded.values()].reduce((sum, cost) => sum + cost, 0),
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
  const demo = body.voice && demoArt(prompt);
  const prepared = preparedMode(body, demo);
  const previewKey = body.voice
    ? 'voice-preview:' + prompt.toLowerCase()
    : cacheKey(prompt, prepared);
  const key = body.voice
    ? 'voice-drawing:' + id + ':' + prompt.toLowerCase()
    : previewKey;
  checkPlaceable(session, key);
  const existing = session.requests.get(id);
  if (existing) {
    if (existing.key !== key)
      throw new GameError(
        409,
        'This request ID already belongs to a different idea.',
      );
    if (existing.state === 'discarded') throw new GameError(409, 'This drawing was deleted.');
    if (existing.state === 'cancelled')
      throw new GameError(409, 'This request was cancelled.');
    return existing.task;
  }
  if (session.requests.size >= 160)
    throw new GameError(429, 'Start a new round to make more requests.');
  // Tutorial bundles are already drawn. They can settle independently while
  // one live drawing is pending. Breakfast still serializes its two purchases.
  const tutorialBundle = session.level === 'tutorial' && Boolean(demo);
  if (!tutorialBundle && [...session.requests.values()].some(
    entry => entry.state === 'pending' && !entry.tutorialBundle,
  ))
    throw new GameError(
      409,
      'An object is still being drawn. Wait for it to finish.',
    );
  const entry = {
    key,
    tutorialBundle,
    state: 'pending',
    reserved: 0,
    controller: new AbortController(),
  };
  session.requests.set(id, entry);
  entry.task = (async () => {
    checkSlots(session, key);
    const { spec, cost, source } = await preview(
      session,
      prompt,
      prepared,
      previewKey,
      demo,
    );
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
        `That drawing needs ${cost} energy. You have ${session.energy} left. Say “new round” to refill it.`,
      );
    session.energy -= cost;
    entry.reserved = cost;
    const example = prepared && findPrepared(prompt);
    const artKey = artworkKey(prompt);
    const prior = !prepared && session.artwork.get(artKey);
    const drawing = demo ? demo.drawing : prior ? prior.drawing : example
      ? { svg: example.svg, ...example.provenance }
      : await espresso(spec, prompt, entry.controller.signal);
    entry.controller.signal.throwIfAborted();
    if (!prepared && !demo) rememberArtwork(session.artwork, artKey, spec, drawing);
    const asset = {
      id: randomUUID(),
      name: spec.name,
      lightKind: lightKind({ ...spec, prompt }),
      spring: isTrampoline({ ...spec, prompt }),
      equipKind: equipKind({ ...spec, prompt }),
      category: spec.category,
      material: spec.material,
      sizeClass: spec.sizeClass,
      source,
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
      throw new GameError(409, 'Drawing cancelled. No energy was spent.');
    session.energy += entry.reserved;
    entry.reserved = 0;
    entry.state = 'failed';
    throw error;
  });
  return entry.task;
}

function discardDrawing(session, objectId) {
  const id = validId(objectId);
  const drawing = session.assets.get(id);
  if (!drawing) {
    if (session.discarded.has(id)) return status(session);
    throw new GameError(404, 'This drawing was not found in the current round.');
  }
  session.assets.delete(id);
  session.drawings.delete(drawing.key);
  session.discarded.set(id, drawing.cost);
  for (const entry of session.requests.values()) {
    if (entry.key === drawing.key && entry.state === 'ready') {
      entry.state = 'discarded';
      entry.task = null;
    }
  }
  if (session.asset?.id === id)
    session.asset = [...session.assets.values()].at(-1)?.asset ?? null;
  return status(session);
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
  if (drawing.asset.source === 'espresso') session.artwork.delete(artworkKey(drawing.asset.prompt));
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
  const objectId = validId(body.objectId);
  const existing = session.attempts.get(id);
  if (existing) {
    if (existing.objectId !== objectId || existing.outcome !== body.outcome)
      throw new GameError(409, 'This attempt has already been recorded.');
    return { recorded: false, caption: await existing.caption };
  }
  const asset = session.assets.get(objectId)?.asset;
  if (!asset || !['won', 'fell'].includes(body.outcome))
    throw new GameError(400, 'Select an object from this round and a valid crossing result.');
  if (session.attempts.size >= 250)
    throw new GameError(429, 'Start a new round to record more attempts.');
  const fallback = body.outcome === 'won' ? guideLines.victory : guideLines.slipped;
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
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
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
    const expectedRound = req.headers['x-imagine-round'];
    if (expectedRound !== undefined && expectedRound !== session.roundId)
      throw new GameError(
        409,
        'This round has ended. Refresh to join the current round.',
      );
    if (method === 'GET' && path === '/api/status')
      return json(res, 200, status(session));
    if (method === 'GET' && path === '/api/comparison') {
      const level = validLevel(url.searchParams.get('level') ?? session.level);
      return json(res, 200, await analytics.comparison(session.groupId, level));
    }
    if (method === 'DELETE' && path.startsWith('/api/objects/')) {
      const entry = session.requests.get(
        validId(path.slice('/api/objects/'.length)),
      );
      if (!entry)
        throw new GameError(404, 'This drawing request was not found.');
      cancel(entry, session);
      const asset = entry.state === 'ready' ? (await entry.task).asset : undefined;
      return json(res, 200, { state: entry.state, energy: session.energy, asset });
    }
    if (method !== 'POST') throw new GameError(404, 'Route not found.');
    if (path.startsWith('/api/voice/') && path !== '/api/voice/intent' && !providerConfig().gradium)
      throw new GameError(
        503,
        'Voice is offline. Reconnect Gradium to summon an object.',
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
    // A handoff can finish while another tab is still uploading its request.
    if (sessions.get(session.id) !== session)
      throw new GameError(
        409,
        'This round has ended. Refresh to join the current round.',
      );
    if (path === '/api/reset') {
      const level = validLevel(body.level ?? session.level);
      const name = validPlayerName(body.playerName ?? session.playerName);
      closeSession(session);
      return json(
        res,
        200,
        status(newRound(session.id, session.groupId, level, name,
          level === session.level && name === session.playerName ? session.artwork : new Map())),
      );
    }
    if (path === '/api/preview') {
      const prompt = validatePrompt(body.prompt);
      const demo = body.voice && demoArt(prompt);
      const prepared = preparedMode(body, demo);
      const key = body.voice
        ? 'voice-preview:' + prompt.toLowerCase()
        : cacheKey(prompt, prepared);
      checkSlots(session, key);
      const result = await preview(session, prompt, prepared, key, demo);
      return json(res, 200, {
        ...result,
        ...priceFor(session, key, result.cost),
      });
    }
    if (path === '/api/objects')
      return json(res, 200, {
        ...(await generate(session, body)),
        inventory: inventory(session),
        energy: session.energy,
      });
    if (path === '/api/select') {
      const drawing = session.assets.get(validId(body.objectId));
      if (!drawing)
        throw new GameError(404, 'Choose a drawing from this round.');
      session.asset = drawing.asset;
      return json(res, 200, status(session));
    }
    if (path === '/api/objects/discard')
      return json(res, 200, discardDrawing(session, body.objectId));
    if (path === '/api/unplaceable')
      return json(res, 200, rejectDrawing(session, body.objectId));
    if (path === '/api/attempts')
      return json(res, 200, await attempt(session, body));
    if (path === '/api/voice/intent') {
      const classifier = providerConfig().gemini ? interpretVoiceTurn : null;
      const result = await voiceIntent(body.text, classifier);
      if (result.intent === 'reply' && !result.cue) {
        session.voiceReplies.add(result.reply);
        if (session.voiceReplies.size > 32) session.voiceReplies.delete(session.voiceReplies.values().next().value);
      }
      return json(res, 200, result);
    }
    if (path === '/api/voice/guide')
      return audioResponse(res, await speakGuide(session, body));
    if (path === '/api/voice/speak') {
      if (typeof body.text !== 'string' || !body.text || body.text.length > 140)
        throw new GameError(400, 'Choose a caption from this round.');
      const captions = await Promise.all(
        [...session.attempts.values()].map((entry) => entry.caption),
      );
      if (!session.voiceReplies.has(body.text) && !captions.includes(body.text))
        throw new GameError(400, 'Choose a caption from this round.');
      return audioResponse(res, await speak(body.text));
    }
    throw new GameError(404, 'Route not found.');
  } catch (error) {
    return json(res, error instanceof GameError ? error.status : 502, {
      error:
        error instanceof GameError
          ? error.message
          : 'The request could not be completed. Try again.',
    });
  }
}

export function attachVoiceStream(server) {
  return attachStreamProxy(server, (req, roundId) => {
    limitWrites(req.socket.remoteAddress);
    if (!providerConfig().gradium)
      throw new GameError(503, 'Voice is offline.');
    const session = sessions.get(sessionCookie(req));
    if (
      !session ||
      Date.now() - session.lastSeen > sessionAge ||
      roundId !== session.roundId
    )
      throw new GameError(409, 'Open the current round to start recording.');
    return session;
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.API_PORT || 3001);
  const server = createServer(handleApi);
  attachVoiceStream(server);
  server.listen(port, '127.0.0.1', () =>
    console.log('Dream Knight API on http://127.0.0.1:' + port),
  );
}
