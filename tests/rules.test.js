import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { parseId, HttpError } from '../src/errors.js';

let server, base;
let storyA, storyB, a1, a2, b1, go, back, foreign;

async function api(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;

  storyA = await prisma.story.create({
    data: { title: 'test A', scenes: { create: [{ title: 'a1' }, { title: 'a2', isEnding: true }] } },
    include: { scenes: true },
  });
  storyB = await prisma.story.create({
    data: { title: 'test B', scenes: { create: [{ title: 'b1' }] } },
    include: { scenes: true },
  });
  a1 = storyA.scenes.find((s) => s.title === 'a1');
  a2 = storyA.scenes.find((s) => s.title === 'a2');
  b1 = storyB.scenes[0];
  await prisma.story.update({ where: { id: storyA.id }, data: { startSceneId: a1.id } });
  go = await prisma.choice.create({ data: { text: 'go', fromSceneId: a1.id, toSceneId: a2.id } });
  back = await prisma.choice.create({ data: { text: 'back', fromSceneId: a2.id, toSceneId: a1.id } });
  foreign = await prisma.choice.create({ data: { text: 'foreign', fromSceneId: b1.id, toSceneId: b1.id } });
});

after(async () => {
  await prisma.story.deleteMany({ where: { id: { in: [storyA.id, storyB.id] } } }); // cascades
  await prisma.$disconnect();
  server.close();
});

test('unit: parseId converts strings and rejects junk', () => {
  assert.equal(parseId('42'), 42);
  for (const bad of ['abc', '-1', '0', '1.5', '', null, true, undefined]) {
    assert.throws(() => parseId(bad), HttpError);
  }
});

test('rule 1: a choice targeting a scene of another story -> 400', async () => {
  const r = await api('POST', `/api/scenes/${a1.id}/choices`, { text: 'leak', toSceneId: b1.id });
  assert.equal(r.status, 400);
  assert.equal(await prisma.choice.count({ where: { fromSceneId: a1.id } }), 1); // nothing created
});

test('rule 2: a choice from another scene -> 409 and the play does not move', async () => {
  const play = (await api('POST', '/api/plays', { storyId: storyA.id })).body;
  assert.equal(play.scene.id, a1.id);
  const r = await api('POST', `/api/plays/${play.id}/choices`, { choiceId: back.id }); // leaves a2, not a1
  assert.equal(r.status, 409);
  const after = await api('GET', `/api/plays/${play.id}`);
  assert.equal(after.body.scene.id, a1.id);
});

test('rule 2: a choice from another story -> 409', async () => {
  const play = (await api('POST', '/api/plays', { storyId: storyA.id })).body;
  const r = await api('POST', `/api/plays/${play.id}/choices`, { choiceId: foreign.id });
  assert.equal(r.status, 409);
});

test('a legal move advances the play (and reaches the ending)', async () => {
  const play = (await api('POST', '/api/plays', { storyId: storyA.id })).body;
  const r = await api('POST', `/api/plays/${play.id}/choices`, { choiceId: go.id });
  assert.equal(r.status, 200);
  assert.equal(r.body.scene.id, a2.id);
  assert.equal(r.body.scene.isEnding, true);
});

test('rule 1 also holds when an existing choice is changed', async () => {
  const r = await api('PATCH', `/api/choices/${go.id}`, { toSceneId: b1.id });
  assert.equal(r.status, 400);
  assert.equal((await prisma.choice.findUnique({ where: { id: go.id } })).toSceneId, a2.id);
});

test('choices: create 201, update 200, delete 204 without a body, then 404', async () => {
  const made = await api('POST', `/api/scenes/${a1.id}/choices`, { text: ' new ', toSceneId: a2.id });
  assert.equal(made.status, 201);
  assert.equal(made.body.text, 'new');
  const url = `/api/choices/${made.body.id}`;
  assert.equal((await api('PATCH', url, { text: 'changed' })).body.text, 'changed');
  const del = await api('DELETE', url);
  assert.equal(del.status, 204);
  assert.equal(del.body, null);
  assert.equal((await api('DELETE', url)).status, 404);
});

test('invalid input is 400, missing records are 404', async () => {
  assert.equal((await api('POST', `/api/scenes/${a1.id}/choices`, { text: ' ', toSceneId: a2.id })).status, 400);
  assert.equal((await api('GET', '/api/plays/abc')).status, 400);
  assert.equal((await api('GET', '/api/plays/999999')).status, 404);
  assert.equal((await api('GET', '/api/scenes/999999/choices')).status, 404);
});

test('two identical clicks at the same time: only one counts', async () => {
  const play = (await api('POST', '/api/plays', { storyId: storyA.id })).body;
  const click = () => api('POST', `/api/plays/${play.id}/choices`, { choiceId: go.id });
  const results = await Promise.all([click(), click()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});

test('a story without a start scene cannot be played -> 409', async () => {
  assert.equal((await api('POST', '/api/plays', { storyId: storyB.id })).status, 409);
});

test('deleting a scene also deletes the choices around it and the plays on it', async () => {
  const s = await prisma.scene.create({ data: { title: 'temp', storyId: storyA.id } });
  const c = await prisma.choice.create({ data: { text: 'in', fromSceneId: a1.id, toSceneId: s.id } });
  const p = await prisma.playthrough.create({ data: { storyId: storyA.id, currentSceneId: s.id } });
  await prisma.scene.delete({ where: { id: s.id } });
  assert.equal(await prisma.choice.findUnique({ where: { id: c.id } }), null);
  assert.equal((await api('GET', `/api/plays/${p.id}`)).status, 404);
});
