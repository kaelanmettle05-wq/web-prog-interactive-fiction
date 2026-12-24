// The three states every screen shows: loading, result, error.
// One small helper so every page does it the same way.
export function setStatus(el, message, kind = '') {
  el.textContent = message;
  el.className = `status ${kind}`; // kind: '' (loading), 'ok' or 'error'
}

// Builds an element: el('a', { href: '/' }, 'Home'). Text is added with append(),
// never as HTML, so a story title cannot inject code into the page.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
