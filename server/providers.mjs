import { setTimeout as delay } from 'node:timers/promises';
import {
  categories,
  costs,
  GameError,
  materials,
  validatePrompt,
} from './catalog.mjs';
import { cleanSvg } from './svg.mjs';

export function providerConfig(env = process.env) {
  const local = env.IMAGINE_IT_DEMO === '1';
  return {
    espresso: !local && Boolean(env.ESPRESSO_API_KEY),
    gemini: !local && Boolean(env.GEMINI_API_KEY),
    gradium: !local && Boolean(env.GRADIUM_API_KEY),
    clickhouse: !local && Boolean(env.CLICKHOUSE_URL),
  };
}

export async function boundedBody(response, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit)
      throw new GameError(502, 'The partner response was too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function callPartner(name, url, options) {
  try {
    const response = await fetch(url, { ...options, redirect: 'error' });
    if (response.ok) return response;
    await response.body?.cancel();
    throw new GameError(
      response.status === 429 ? 429 : 502,
      `${name} could not complete this request (HTTP ${response.status}).`,
    );
  } catch (error) {
    if (error instanceof GameError) throw error;
    throw new GameError(
      502,
      `${name} could not be reached. Try again or use a prepared sketch.`,
    );
  }
}

const objectSchema = {
  type: 'object',
  required: ['name', 'category', 'material', 'sizeClass'],
  properties: {
    name: { type: 'string' },
    category: { type: 'string', enum: categories },
    material: { type: 'string', enum: materials },
    sizeClass: { type: 'string', enum: Object.keys(costs) },
  },
};

async function gemini(input, instruction, schema) {
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
  const response = await callPartner(
    'Gemini',
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY,
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model,
        store: false,
        input,
        system_instruction: instruction,
        ...(schema && {
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        }),
      }),
    },
  );
  const result = JSON.parse((await boundedBody(response, 256_000)).toString());
  const step = result.steps?.findLast((item) => item.type === 'model_output');
  const text = step?.content
    ?.filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('');
  if (!text) throw new GameError(502, 'Gemini returned an empty answer.');
  return { text, model };
}

export async function interpret(prompt) {
  const { text, model } = await gemini(
    prompt,
    'Extract a single everyday drawable object from the suggestion. Preserve its distinctive color and shape in a plain object name of up to 70 characters. A long rigid object can bridge a gap. Return the classification only.',
    objectSchema,
  );
  const value = JSON.parse(text);
  if (
    !categories.includes(value.category) ||
    !materials.includes(value.material) ||
    !Object.hasOwn(costs, value.sizeClass)
  ) {
    throw new GameError(
      502,
      'Gemini returned an unsupported object specification.',
    );
  }
  return {
    name: validatePrompt(value.name),
    category: value.category,
    material: value.material,
    sizeClass: value.sizeClass,
    interpreter: model,
  };
}

export async function reaction(outcome, name) {
  const { text } = await gemini(
    JSON.stringify({ outcome, object: name }),
    'You are Milo, a tiny friendly explorer in a crossing game. Give a playful first-person caption in 12 words or fewer. The outcome is either won (crossed the gap) or fell. Only describe what these facts support.',
  );
  return text.replace(/\s+/g, ' ').trim().slice(0, 140);
}

let generationQueue = Promise.resolve();
let queued = 0;
let lastStart = 0;

export function espresso(spec, prompt, signal) {
  if (queued >= 4)
    throw new GameError(
      429,
      'The drawing queue is full. Try a prepared sketch while you wait.',
    );
  queued++;
  const task = generationQueue
    .then(async () => {
      signal.throwIfAborted();
      await delay(Math.max(0, 510 - (Date.now() - lastStart)), undefined, {
        signal,
      });
      lastStart = Date.now();
      const description = `Draw one ${spec.name}, material ${spec.material}. Player description: ${prompt}. One isolated rigid object in horizontal side view. Flat illustrated cutout with a continuous silhouette, bold outline, transparent background, no shadows, labels, lettering or surrounding scenery. Fit the whole object tightly in the viewBox.`;
      const response = await callPartner(
        'Espresso',
        'https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions',
        {
          method: 'POST',
          signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]),
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer ' + process.env.ESPRESSO_API_KEY,
          },
          body: JSON.stringify({
            model: 'espresso',
            messages: [{ role: 'user', content: description }],
            labels: false,
            photo: false,
          }),
        },
      );
      const raw = JSON.parse(
        (await boundedBody(response, 1_800_000)).toString(),
      );
      return {
        svg: await cleanSvg(raw.choices?.[0]?.message?.content),
        model: 'espresso',
        generationPrompt: description,
      };
    })
    .finally(() => {
      queued--;
    });
  generationQueue = task.catch(() => {});
  return task;
}

export async function transcribe(audio, type) {
  const url = new URL('https://api.gradium.ai/api/speech/asr');
  url.searchParams.set('json_config', JSON.stringify({ language: 'en' }));
  const response = await callPartner('Gradium', url, {
    method: 'POST',
    headers: { 'x-api-key': process.env.GRADIUM_API_KEY, 'content-type': type },
    body: audio,
    signal: AbortSignal.timeout(20_000),
  });
  const lines = (await boundedBody(response, 240_000))
    .toString()
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(JSON.parse);
  if (lines.some((line) => line.type === 'error'))
    throw new GameError(502, 'Gradium could not transcribe this recording.');
  const text = lines
    .filter((line) => line.type === 'text')
    .map((line) => line.text)
    .join(' ')
    .trim();
  if (!text)
    throw new GameError(
      422,
      'No words were heard. Record again or type your idea.',
    );
  return { text };
}

export async function speak(text) {
  const response = await callPartner(
    'Gradium',
    'https://api.gradium.ai/api/speech/tts',
    {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.GRADIUM_API_KEY,
      },
      body: JSON.stringify({
        text,
        voice_id: process.env.GRADIUM_VOICE_ID || 'Bla6SbVMczYnOhfK',
        output_format: 'wav',
        only_audio: true,
      }),
    },
  );
  return boundedBody(response, 2_500_000);
}
