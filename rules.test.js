// Run with: node --test   (npm test)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { parseId, HttpError } from '../src/http.js';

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
  for (const bad of ['abc', '-1', '0', '1.5', undefined]) {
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
