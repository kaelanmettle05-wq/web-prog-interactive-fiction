import { api } from './api.js';

// Call from A's scene editor:
//   renderChoiceEditor(document.querySelector('#choices'), scene.id, story.scenes)
// `scenes` = [{ id, title }] of the same story (the server enforces rule 1 anyway).
export async function renderChoiceEditor(container, sceneId, scenes) {
  const status = Object.assign(document.createElement('p'), { role: 'status' });
  const list = document.createElement('ul');
  const form = document.createElement('form');

  const text = Object.assign(document.createElement('input'), { required: true, maxLength: 200, placeholder: 'What the player reads' });
  text.setAttribute('aria-label', 'Choice text');
  const target = document.createElement('select');
  target.setAttribute('aria-label', 'Leads to scene');
  for (const s of scenes) target.append(new Option(s.title, s.id));
  const add = Object.assign(document.createElement('button'), { type: 'submit', textContent: 'Add choice' });
  form.append(text, target, add);

  container.replaceChildren(status, list, form);

  async function refresh() {
    status.textContent = 'Loading choices…';
    try {
      const choices = await api(`/scenes/${sceneId}/choices`);
      status.textContent = choices.length ? '' : 'No choices yet. Add one below.';
      list.replaceChildren(...choices.map(row));
    } catch (err) {
      status.textContent = `Could not load choices: ${err.message}`;
    }
  }

  function row(choice) {
    const li = document.createElement('li');
    const del = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Delete' });
    del.addEventListener('click', async () => {
      del.disabled = true;
      try { await api(`/choices/${choice.id}`, { method: 'DELETE' }); await refresh(); }
      catch (err) { status.textContent = err.message; del.disabled = false; }
    });
    li.append(`${choice.text} → ${choice.toScene.title} `, del);
    return li;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    add.disabled = true;
    status.textContent = 'Saving…';
    try {
      await api(`/scenes/${sceneId}/choices`, {
        method: 'POST',
        body: { text: text.value, toSceneId: Number(target.value) },
      });
      text.value = '';
      await refresh();
    } catch (err) {
      status.textContent = err.message; // e.g. the rule 1 message
    } finally {
      add.disabled = false;
    }
  });

  await refresh();
}
