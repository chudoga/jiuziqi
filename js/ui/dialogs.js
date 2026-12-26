function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children.filter(c => c !== null && c !== undefined));
  return node;
}

function modal(title, body, buttons = [['关闭']], options = {}) {
  const bar = el('div', { className: 'actions' });
  const box = el('div', { className: 'dialog' }, title ? el('h2', { textContent: title }) : null,
    el('div', { className: 'body' }, typeof body === 'string' ? el('p', { textContent: body }) : body), bar);
  const veil = el('div', { className: 'veil' }, box);
  box.setAttribute('role', 'dialog');
  const dialog = {
    close() {
      if (!veil.isConnected) return;
      veil.remove();
      if (options.onClose) options.onClose();
    },
  };
  for (const [label, action, keep] of buttons)
    bar.append(el('button', { textContent: label, onclick: () => { if (!keep) dialog.close(); if (action) action(); } }));
  if (options.cancelable !== false) veil.addEventListener('click', e => { if (e.target === veil) dialog.close(); });
  document.body.append(veil);
  return dialog;
}
const confirmBox = (message, yes) => modal(null, message, [['取消'], ['确定', yes]]);

function choices(title, items, pick, extra = []) {
  let dialog;
  const list = el('div', { className: 'list' }, ...items.map(([label, checked], i) =>
    el('button', { textContent: label, className: checked ? 'checked' : '', onclick: () => { dialog.close(); pick(i); } })));
  dialog = modal(title, list, [...extra, ['取消']]);
}

let toastTimer = 0;
function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2100);
}
