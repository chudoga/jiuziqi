function showRecord() {
  const list = notation(board.game);
  if (!list.length) { toast('还没有走棋'); return; }
  const text = list.map((s, i) => (i + 1) + '. ' + s).join('\n');
  const area = el('textarea', { value: text, readOnly: true, rows: 12 });
  const copy = () => {
    const fallback = () => {
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      toast(ok ? '已复制' : '请长按文字手动复制');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('已复制'), fallback);
    else fallback();
  };
  modal('棋谱(x 表示吃子)', area, [['复制', copy, true], ['关闭']]);
}

function replay(source = board.game) {
  if (!source.steps()) { toast('还没有走棋'); return; }
  const snapshot = Game.deserialize(source.serialize()), total = snapshot.steps();
  const canvas = el('canvas', { className: 'mini' }), label = el('p', { className: 'center' });
  const view = new Board(canvas, { interactive: false });
  view.locked = true;
  view.bottomColor = board.bottomColor;
  let at = 0, timer = 0;
  const show = () => {
    const g = snapshot.frame(at);
    g.removing = false;
    view.lastMove = -1;
    if (at > 0) {
      const before = snapshot.frame(at - 1);
      for (let i = 0; i < 24; i++) if (g.board[i] && before.board[i] !== g.board[i]) view.lastMove = i;
    }
    view.game = g;
    view.invalidate();
    label.textContent = '第 ' + at + ' / ' + total + ' 步';
  };
  const stop = () => clearInterval(timer);
  const step = to => () => { stop(); at = Math.max(0, Math.min(total, to())); show(); };
  const play = () => {
    stop();
    if (at >= total) at = 0;
    show();
    timer = setInterval(() => { if (at >= total) stop(); else { at++; show(); } }, 700);
  };
  const bar = el('div', { className: 'row' }, ...[['开头', step(() => 0)], ['上一步', step(() => at - 1)],
    ['下一步', step(() => at + 1)], ['播放', play]].map(([t, f]) => el('button', { textContent: t, onclick: f })));
  let dialog;
  const resume = () => {
    const g = Game.deserialize(snapshot.serialize());
    while (g.steps() > at && g.undo()) {}
    if (g.over()) { toast('这一步已经分出结果,请往前退'); return; }
    confirmBox('从第 ' + at + ' 步接着下?当前对局会被替换,本局按辅助对局计。', () => {
      dialog.close();
      continueFrom(g);
    });
  };
  dialog = modal('对局回放', el('div', {}, label, canvas, bar),
    [['从这一步接着下', resume, true], ['关闭']], { onClose: stop });
  show();
}

function continueFrom(g) {
  stopAi();
  puzzle = -1;
  campaign = false;
  store.set('campaign', false);
  board.bottomColor = store.get('bottom');
  board.game = g;
  reset();
  assisted = true;
  refresh();
}

function saveFavorite() {
  const g = board.game;
  if (puzzle >= 0 || board.editorMode || mainLineSave) { toast('当前模式不用收藏'); return; }
  if (!g.steps()) { toast('还没有走棋'); return; }
  const list = store.get('favorites', []);
  if (list.some(f => f.save === g.serialize())) { toast('这局已经收藏过'); return; }
  if (list.length >= 30) { toast('最多收藏 30 局,请先删除一些'); return; }
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  list.unshift({ save: g.serialize(), name: (d.getMonth() + 1) + '-' + d.getDate() + ' ' + pad(d.getHours()) + ':' +
    pad(d.getMinutes()) + ' · ' + MODES[mode] + ' · ' + g.steps() + ' 步' });
  store.set('favorites', list);
  toast('已收藏');
}
function showFavorites() {
  const list = store.get('favorites', []);
  if (!list.length) { toast('收藏夹是空的'); return; }
  choices('收藏夹', list.map(f => [f.name, false]), i => {
    const f = list[i];
    modal(f.name, '', [['删除', () => confirmBox('删除这局收藏吗?', () => {
      list.splice(i, 1);
      store.set('favorites', list);
    })], ['取消'], ['回放', () => {
      try { replay(Game.deserialize(f.save)); } catch (e) { toast('这条记录已损坏'); }
    }]]);
  });
}
