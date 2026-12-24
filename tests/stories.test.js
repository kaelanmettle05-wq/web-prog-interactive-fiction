import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { checkStory } from '../src/graph.js';

let server, base;
const made = []; // story ids to clean up at the end

async function api(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function newStory(title = 'test story') {
  const r = await api('POST', '/api/stories', { title });
  made.push(r.body.id);
  return r.body;
}

before(async () => {
  server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await prisma.story.deleteMany({ where: { id: { in: made } } });
  await prisma.$disconnect();
  server.close();
});

// ---- unit tests: rule 3 without a database ----

test('unit: a story whose scenes all connect has no problems', () => {
  const result = checkStory({
    startSceneId: 1,
    scenes: [{ id: 1, title: 'a' }, { id: 2, title: 'b', isEnding: true }],
    choices: [{ fromSceneId: 1, toSceneId: 2 }],
  });
  assert.deepEqual(result, { noStart: false, unreachable: [], deadEnds: [] });
});

test('unit: finds unreachable scenes and dead ends', () => {
  const result = checkStory({
    startSceneId: 1,
    scenes: [
      { id: 1, title: 'start' },
      { id: 2, title: 'stuck' },              // reachable, but no way out
      { id: 3, title: 'attic', isEnding: true }, // nobody leads here
      { id: 4, title: 'island' },             // leads to 3, but nobody leads to it
    ],
    choices: [{ fromSceneId: 1, toSceneId: 2 }, { fromSceneId: 4, toSceneId: 3 }],
  });
  assert.deepEqual(result.unreachable.map((s) => s.id), [3, 4]);
  assert.deepEqual(result.deadEnds.map((s) => s.id), [2]);
});

test('unit: a loop does not make the walk run forever', () => {
  const result = checkStory({
    startSceneId: 1,
    scenes: [{ id: 1, title: 'a' }, { id: 2, title: 'b' }],
    choices: [{ fromSceneId: 1, toSceneId: 2 }, { fromSceneId: 2, toSceneId: 1 }],
  });
  assert.deepEqual(result.unreachable, []);
});

test('unit: no start scene is reported', () => {
  assert.equal(checkStory({ startSceneId: null, scenes: [], choices: [] }).noStart, true);
});

// ---- rule 3 over HTTP ----

test('rule 3: a broken story is refused with 409 and the scenes named, then publishes once fixed', async () => {
  const story = await newStory();
  const start = (await api('POST', `/api/stories/${story.id}/scenes`, { title: 'Start' })).body;
  const attic = (await api('POST', `/api/stories/${story.id}/scenes`, { title: 'The attic', isEnding: true })).body;

  const refused = await api('POST', `/api/stories/${story.id}/publish`);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'this story cannot be published');
  assert.deepEqual(refused.body.details.unreachable, [{ id: attic.id, title: 'The attic' }]);
  assert.deepEqual(refused.body.details.deadEnds, [{ id: start.id, title: 'Start' }]);
  assert.equal((await prisma.story.findUnique({ where: { id: story.id } })).published, false);

  // Fix it: one choice from Start to the attic.
  await api('POST', `/api/scenes/${start.id}/choices`, { text: 'Climb', toSceneId: attic.id });
  const ok = await api('POST', `/api/stories/${story.id}/publish`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.published, true);
});

test('rule 3: a story without a start scene is refused', async () => {
  const story = await newStory();
  const r = await api('POST', `/api/stories/${story.id}/publish`);
  assert.equal(r.status, 409);
  assert.equal(r.body.details.noStartScene, true);
});

// ---- CRUD and status codes ----

test('stories: create 201, read, update, delete 204 without a body, then 404', async () => {
  const story = await newStory('  Draft  ');
  assert.equal(story.title, 'Draft');
  assert.equal(story.published, false);
  const url = `/api/stories/${story.id}`;
  assert.equal((await api('GET', url)).status, 200);
  assert.equal((await api('PATCH', url, { title: 'Renamed' })).body.title, 'Renamed');
  const del = await api('DELETE', url);
  assert.equal(del.status, 204);
  assert.equal(del.body, null);
  assert.equal((await api('GET', url)).status, 404);
});

test('creating a story cannot skip rule 3 by sending published: true', async () => {
  const r = await api('POST', '/api/stories', { title: 'cheat', published: true });
  made.push(r.body.id);
  assert.equal(r.body.published, false);
});

test('invalid input is 400 and missing records are 404', async () => {
  assert.equal((await api('POST', '/api/stories', { title: '   ' })).status, 400);
  assert.equal((await api('GET', '/api/stories/abc')).status, 400);
  assert.equal((await api('GET', '/api/stories/999999')).status, 404);
  assert.equal((await api('PATCH', '/api/scenes/999999', { title: 'x' })).status, 404);
  assert.equal((await api('POST', '/api/stories/999999/scenes', { title: 'x' })).status, 404);
  const story = await newStory();
  assert.equal((await api('POST', `/api/stories/${story.id}/scenes`, { title: 'x', isEnding: 'yes' })).status, 400);
});

test('the start scene must belong to the same story -> 400', async () => {
  const mine = await newStory();
  const other = await newStory();
  const foreign = (await api('POST', `/api/stories/${other.id}/scenes`, { title: 'foreign' })).body;
  const r = await api('PATCH', `/api/stories/${mine.id}`, { startSceneId: foreign.id });
  assert.equal(r.status, 400);
});

test('deleting the start scene empties startSceneId instead of failing', async () => {
  const story = await newStory();
  const scene = (await api('POST', `/api/stories/${story.id}/scenes`, { title: 'only' })).body;
  assert.equal((await api('GET', `/api/stories/${story.id}`)).body.startSceneId, scene.id);
  assert.equal((await api('DELETE', `/api/scenes/${scene.id}`)).status, 204);
  assert.equal((await api('GET', `/api/stories/${story.id}`)).body.startSceneId, null);
});

// ---- pagination ----

test('the list is paginated and perPage has an upper bound', async () => {
  const r = await api('GET', '/api/stories?page=1&perPage=2');
  assert.equal(r.status, 200);
  assert.ok(r.body.stories.length <= 2);
  assert.equal(r.body.perPage, 2);
  assert.equal((await api('GET', '/api/stories?perPage=1000')).status, 400);
  assert.equal((await api('GET', '/api/stories?page=zero')).status, 400);
  assert.equal((await api('GET', '/api/stories?published=maybe')).status, 400);
});

test('the list can be filtered by published and by title', async () => {
  const story = await newStory('Zebra unique title');
  const found = await api('GET', '/api/stories?q=Zebra unique&published=false');
  assert.ok(found.body.stories.some((s) => s.id === story.id));
  const none = await api('GET', '/api/stories?q=Zebra unique&published=true');
  assert.equal(none.body.stories.length, 0);
});
