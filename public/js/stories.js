import { api } from './api.js';
import { setStatus, el } from './ui.js';

// Screen 1: the story list.
const list = document.querySelector('#list');
const status = document.querySelector('#status');
const pager = document.querySelector('#pager');
let page = 1;

async function load() {
  setStatus(status, 'Loading stories…');
  const params = new URLSearchParams({ page, perPage: 10 });
  const q = document.querySelector('#q').value.trim();
  const published = document.querySelector('#published').value;
  if (q) params.set('q', q);
  if (published) params.set('published', published);

  try {
    const data = await api(`/stories?${params}`);
    list.replaceChildren(...data.stories.map((story) => el('li', {},
      el('strong', {}, story.title),
      story.published ? el('span', { className: 'tag' }, 'published') : el('span', { className: 'tag' }, 'draft'),
      ` (${story._count.scenes} scenes) — `,
      el('a', { href: `/player.html?story=${story.id}` }, 'Play'),
      ' · ',
      el('a', { href: `/story.html?id=${story.id}` }, 'Edit'),
    )));
    setStatus(status, data.total === 0 ? 'No stories found.' : '');
    showPager(data);
  } catch (err) {
    setStatus(status, `Could not load the stories: ${err.message}`, 'error');
  }
}

function showPager({ page: current, pages }) {
  const prev = el('button', { type: 'button', disabled: current <= 1 }, 'Previous');
  const next = el('button', { type: 'button', disabled: current >= pages }, 'Next');
  prev.addEventListener('click', () => { page -= 1; load(); });
  next.addEventListener('click', () => { page += 1; load(); });
  pager.replaceChildren(prev, ` Page ${current} of ${pages} `, next);
}

document.querySelector('#filters').addEventListener('submit', (event) => {
  event.preventDefault(); // otherwise the browser reloads the page
  page = 1;
  load();
});

const createForm = document.querySelector('#create');
const createStatus = document.querySelector('#createStatus');
createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = createForm.querySelector('button');
  button.disabled = true; // no double clicks while in flight
  setStatus(createStatus, 'Creating…');
  try {
    const story = await api('/stories', {
      method: 'POST',
      body: { title: document.querySelector('#title').value, summary: document.querySelector('#summary').value },
    });
    createForm.reset();
    setStatus(createStatus, `"${story.title}" created.`, 'ok');
    await load();
  } catch (err) {
    setStatus(createStatus, `Could not create: ${err.message}`, 'error');
  } finally {
    button.disabled = false;
  }
});

load();
