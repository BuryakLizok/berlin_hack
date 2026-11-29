import { test, expect } from '@playwright/test';

test('production serves the game and a working prepared-object API on one origin', async ({
  request,
}) => {
  const root = await request.get('/');
  expect(root.ok()).toBeTruthy();
  expect(root.headers()['content-type']).toContain('text/html');
  expect(await root.text()).toContain('Dream Knight');
  const status = await request.get('/api/status');
  expect(status.ok()).toBeTruthy();
  const initial = await status.json();
  expect(initial.energy).toBeNull();
  expect(initial.maxEnergy).toBeNull();
  const id = 'e2e-idempotent';
  const body = { prompt: 'long baguette', requestId: id, prepared: true };
  const result = await request.post('/api/objects', { data: body });
  expect(result.ok()).toBeTruthy();
  const first = await result.json();
  expect(first.asset.source).toBe('espresso-archive');
  expect(first.asset.generationPrompt).toContain('scoring marks');
  expect(first.asset.svg).toContain('<svg');
  const replay = await request.post('/api/objects', { data: body });
  expect(replay.ok()).toBeTruthy();
  expect((await replay.json()).asset.id).toBe(first.asset.id);
  const current = await (await request.get('/api/status')).json();
  expect(first.cost).toBe(0);
  expect(current.energy).toBeNull();
});

test('served build excludes local credentials and private event materials', async ({
  request,
}) => {
  for (const path of [
    '/.env.local',
    '/server/index.mjs',
    '/private-event-materials/imagine-it/Imagine_It_Project_Brief.md',
  ]) {
    expect((await request.get(path)).status()).toBe(404);
  }
});
