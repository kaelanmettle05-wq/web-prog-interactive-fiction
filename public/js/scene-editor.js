import { api } from './api.js';
import { setStatus } from './ui.js';
import { renderChoiceEditor } from './choice-editor.js';

// Screen 3: the scene editor. The choices part is Partner B's choice editor.
const sceneId = new URLSearchParams(location.search).get('id');
const status = document.querySelector('#status');
const form = document.querySelector('#details');
let storyId = null;

async function load() {
  setStatus(status, 'Loading…');
  try {
    const scene = await api(`/scenes/${encodeURIComponent(sceneId)}`);
    storyId = scene.storyId;
    document.querySelector('#heading').textContent = scene.title;
    document.querySelector('#back').href = `/story.html?id=${scene.storyId}`;
    document.querySelector('#back').textContent = `← Back to "${scene.story.title}"`;
    document.querySelector('#title').value = scene.title;
    document.querySelector('#body').value = scene.body;
    document.querySelector('#isEnding').checked = scene.isEnding;
    form.hidden = false;
    setStatus(status, '');
    return true;
  } catch (err) {
    setStatus(status, `Could not load the scene: ${err.message}`, 'error');
    return false;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus(status, 'Saving…');
  try {
    await api(`/scenes/${sceneId}`, {
      method: 'PATCH',
      body: {
        title: document.querySelector('#title').value,
        body: document.querySelector('#body').value,
        isEnding: document.querySelector('#isEnding').checked,
      },
    });
    await load();
    setStatus(status, 'Saved.', 'ok');
  } catch (err) {
    setStatus(status, `Could not save: ${err.message}`, 'error');
  }
});

document.querySelector('#delete').addEventListener('click', async () => {
  if (!confirm('Delete this scene? Every choice leading to it or leaving it is deleted too.')) return;
  setStatus(status, 'Deleting…');
  try {
    await api(`/scenes/${sceneId}`, { method: 'DELETE' });
    location.href = `/story.html?id=${storyId}`;
  } catch (err) {
    setStatus(status, `Could not delete: ${err.message}`, 'error');
  }
});

if (await load()) renderChoiceEditor(document.querySelector('#choices'), sceneId);
