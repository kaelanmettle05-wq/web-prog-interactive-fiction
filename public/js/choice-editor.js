import { api } from './api.js';

// Shows the choices leaving one scene, and a form to add one.
// Partner A's scene editor can call: renderChoiceEditor(someDiv, scene.id)
export async function renderChoiceEditor(container, sceneId) {
  container.innerHTML = `
    <h2></h2>
    <p role="status"></p>
    <ul></ul>
    <form hidden>
      <input required maxlength="200" placeholder="What the player reads" aria-label="Choice text">
      <select aria-label="Leads to scene"></select>
      <button>Add choice</button>
    </form>`;
  const heading = container.querySelector('h2');
  const status = container.querySelector('p');
  const list = container.querySelector('ul');
  const form = container.querySelector('form');
  const textInput = container.querySelector('input');
  const select = container.querySelector('select');
  const addButton = form.querySelector('button');

  async function refresh() {
    status.textContent = 'Loading choices…';
    try {
      const { scene, choices, targets } = await api(`/scenes/${encodeURIComponent(sceneId)}/choices`);
      heading.textContent = `Choices leaving "${scene.title}"`;
      list.replaceChildren(...choices.map(makeRow));
      const selected = select.value;
      select.replaceChildren(...targets.map((t) => new Option(t.title, t.id)));
      if (selected) select.value = selected;
      form.hidden = false;
      status.textContent = choices.length ? '' : 'No choices yet. Add one below.';
    } catch (err) {
      status.textContent = `Could not load the choices: ${err.message}`;
    }
  }

  function makeRow(choice) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = 'Delete';
    button.addEventListener('click', async () => {
      button.disabled = true;
      status.textContent = 'Deleting…';
      try {
        await api(`/choices/${choice.id}`, { method: 'DELETE' });
        await refresh();
      } catch (err) {
        status.textContent = `Could not delete: ${err.message}`;
        button.disabled = false;
      }
    });
    // append() inserts text, not HTML: a choice text cannot inject code.
    li.append(`${choice.text} → ${choice.toScene.title} `, button);
    return li;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault(); // otherwise the browser reloads the page
    addButton.disabled = true;
    status.textContent = 'Saving…';
    try {
      await api(`/scenes/${encodeURIComponent(sceneId)}/choices`, {
        method: 'POST',
        body: { text: textInput.value, toSceneId: Number(select.value) },
      });
      textInput.value = '';
      await refresh();
    } catch (err) {
      status.textContent = `Could not save: ${err.message}`;
    } finally {
      addButton.disabled = false;
    }
  });

  await refresh();
}
