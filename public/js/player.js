import { api } from './api.js';

// Open as /player.html?story=3 (starts a play) or /player.html?play=7 (resumes it).
// The play id is kept in the URL so a refresh resumes: the server holds the state.
const statusEl = document.querySelector('#status');
const sceneEl = document.querySelector('#scene');

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle('error', isError);
}

function render(play) {
  setStatus('');
  const title = Object.assign(document.createElement('h1'), { textContent: play.scene.title, tabIndex: -1 });
  const paragraphs = play.scene.body.split(/\n{2,}/).filter(Boolean)
    .map((t) => Object.assign(document.createElement('p'), { textContent: t }));
  const children = [title, ...paragraphs];

  if (play.choices.length > 0) {
    const box = Object.assign(document.createElement('div'), { className: 'choices' });
    for (const choice of play.choices) {
      const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: choice.text });
      btn.addEventListener('click', () => choose(play.id, box, choice.id));
      box.append(btn);
    }
    children.push(box);
  } else {
    const end = Object.assign(document.createElement('p'), { className: 'end' });
    end.append(play.scene.isEnding ? 'The end. ' : 'This scene has no way forward. ');
    end.append(Object.assign(document.createElement('a'), { href: '/', textContent: 'Back to the story list' }));
    children.push(end);
  }
  sceneEl.replaceChildren(...children);
  title.focus();
}

async function choose(playId, box, choiceId) {
  const buttons = box.querySelectorAll('button');
  buttons.forEach((b) => { b.disabled = true; }); // no double clicks while in flight
  setStatus('One moment…');
  try {
    render(await api(`/plays/${playId}/choices`, { method: 'POST', body: { choiceId } }));
  } catch (err) {
    buttons.forEach((b) => { b.disabled = false; });
    if (err.status === 409) await start(); // out of date (two tabs?): reload the real scene
    setStatus(`Could not make that move: ${err.message}`, true);
  }
}

async function start() {
  const params = new URLSearchParams(location.search);
  try {
    const playId = params.get('play');
    if (playId) return render(await api(`/plays/${encodeURIComponent(playId)}`));
    const storyId = Number(params.get('story'));
    if (!Number.isInteger(storyId) || storyId <= 0) throw new Error('No story selected.');
    const play = await api('/plays', { method: 'POST', body: { storyId } });
    history.replaceState(null, '', `?play=${play.id}`);
    render(play);
  } catch (err) {
    setStatus(`Could not load the story: ${err.message}`, true);
  }
}

start();
