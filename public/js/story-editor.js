import { api } from './api.js';
import { setStatus, el } from './ui.js';

// Screen 2: the story editor.
const storyId = new URLSearchParams(location.search).get('id');
const status = document.querySelector('#status');
const form = document.querySelector('#details');
const startSelect = document.querySelector('#start');
const publishResult = document.querySelector('#publishResult');

async function load() {
  setStatus(status, 'Loading…');
  try {
    const story = await api(`/stories/${encodeURIComponent(storyId)}`);
    document.querySelector('#heading').textContent = story.title;
    document.querySelector('#title').value = story.title;
    document.querySelector('#summary').value = story.summary;
    document.querySelector('#play').href = `/player.html?story=${story.id}`;

    startSelect.replaceChildren(
      new Option('— none —', ''),
      ...story.scenes.map((s) => new Option(s.title, s.id)),
    );
    startSelect.value = story.startSceneId ?? '';

    document.querySelector('#scenes').replaceChildren(...story.scenes.map((s) => el('li', {},
      el('a', { href: `/scene.html?id=${s.id}` }, s.title),
      s.id === story.startSceneId ? el('span', { className: 'tag' }, 'start') : '',
      s.isEnding ? el('span', { className: 'tag' }, 'ending') : '',
      ` (${s._count.outgoing} choices)`,
    )));

    form.hidden = false;
    document.querySelector('#scenesBox').hidden = false;
    document.querySelector('#actions').hidden = false;
    setStatus(status, story.published ? 'Published.' : 'Draft (not published yet).');
  } catch (err) {
    setStatus(status, `Could not load the story: ${err.message}`, 'error');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus(status, 'Saving…');
  try {
    await api(`/stories/${storyId}`, {
      method: 'PATCH',
      body: {
        title: document.querySelector('#title').value,
        summary: document.querySelector('#summary').value,
        startSceneId: startSelect.value === '' ? null : Number(startSelect.value),
      },
    });
    await load();
    setStatus(status, 'Saved.', 'ok');
  } catch (err) {
    setStatus(status, `Could not save: ${err.message}`, 'error');
  }
});

const sceneForm = document.querySelector('#newScene');
sceneForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus(status, 'Adding the scene…');
  try {
    await api(`/stories/${storyId}/scenes`, {
      method: 'POST',
      body: { title: document.querySelector('#sceneTitle').value },
    });
    sceneForm.reset();
    await load();
    setStatus(status, 'Scene added.', 'ok');
  } catch (err) {
    setStatus(status, `Could not add the scene: ${err.message}`, 'error');
  }
});

// The refusal must say WHAT is wrong: list the scenes by name.
function showProblems(details) {
  const parts = [el('p', {}, el('strong', {}, 'This story cannot be published:'))];
  if (details.noStartScene) parts.push(el('p', {}, 'No start scene is set.'));
  const listOf = (label, scenes) => {
    if (scenes.length === 0) return;
    parts.push(el('p', {}, label));
    parts.push(el('ul', {}, ...scenes.map((s) =>
      el('li', {}, el('a', { href: `/scene.html?id=${s.id}` }, s.title), ` (scene ${s.id})`))));
  };
  listOf('Unreachable from the start scene:', details.unreachable);
  listOf('Dead ends (no choice, and not an ending):', details.deadEnds);
  publishResult.replaceChildren(el('div', { className: 'problems' }, ...parts));
}

document.querySelector('#publish').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  publishResult.replaceChildren(el('p', { className: 'status' }, 'Checking the story…'));
  try {
    await api(`/stories/${storyId}/publish`, { method: 'POST' });
    publishResult.replaceChildren(el('p', { className: 'status ok' }, 'Published!'));
    await load();
  } catch (err) {
    if (err.details) showProblems(err.details);
    else publishResult.replaceChildren(el('p', { className: 'status error' }, `Could not publish: ${err.message}`));
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#delete').addEventListener('click', async () => {
  if (!confirm('Delete this story, all its scenes and choices?')) return;
  setStatus(status, 'Deleting…');
  try {
    await api(`/stories/${storyId}`, { method: 'DELETE' }); // 204: api() does not parse a body
    location.href = '/';
  } catch (err) {
    setStatus(status, `Could not delete: ${err.message}`, 'error');
  }
});

load();
