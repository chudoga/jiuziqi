function openMenu() {
  let dialog;
  const item = (label, action) => el('button', { textContent: label, onclick: () => { dialog.close(); action(); } });
  dialog = modal('菜单', el('div', { className: 'grid' },
    item('悔棋', undo),item('提示', hint),
    item('棋谱库', puzzleMenu),
    item('摆棋', () => navigatePage('./editor.html')),
    item('分享局面', () => openFenDialog('share')),
    item('导入局面', () => openFenDialog('import')),
    item('翻转棋盘', swapColors),
    item('限时:' + TIMES.find(t => t[0] === store.get('timeLimit'))[1].replace('每方 ', ''), chooseTime),
    item('认输', resign),
    item('求和', offerDraw),
    item('回放', () => replay()),
    item('导出文本棋谱', showRecord),
    
    item('收藏本局', saveFavorite),
    item('收藏夹', showFavorites),
    item('成就', showAwards)), [['关闭']]);
}

const PAGES = [
  ['1/4 落子', '双方各 9 枚棋子,红方先手,轮流放到空点上。可以点击点位,也可以从备用区拖过去。'],
  ['2/4 成三吃子', '三子沿直线相连即“成三”(金色连线),可以吃掉对方一子。对方成三中的子受保护,除非他的子全在成三中。'],
  ['3/4 走子', '18 枚子落完后,每次把一枚己方棋子沿线移到相邻空点。图中绿圈是可走的位置。'],
  ['4/4 飞子与专业分析', '只剩 3 子时可飞到任意空点。1.16.1 提供实时 Multi-PV 分析、局势评估曲线与棋谱复盘。'],
];
function tutorial(page) {
  const canvas = el('canvas', { className: 'mini' });
  const view = new Board(canvas, { interactive: false });
  const g = view.game;
  view.locked = true;
  const put = (color, points) => points.forEach(p => { g.board[p] = color; });
  if (page === 0) { put(1, [0, 4]); put(2, [9]); g.inHand = [0, 7, 8]; }
  else if (page === 1) { put(1, [0, 1, 2]); put(2, [9, 12]); g.inHand = [0, 6, 7]; g.removing = true; view.lastMove = 2; }
  else if (page === 2) { put(1, [1, 4, 14, 19]); put(2, [9, 6, 12, 21]); g.inHand = [0, 0, 0]; g.selected = 1; view.locked = false; }
  else { put(1, [0, 10, 20]); put(2, [3, 5, 9, 15, 17]); g.inHand = [0, 0, 0]; g.selected = 20; view.locked = false; }
  const buttons = page < 3 ? [['跳过'], ['下一步', () => tutorial(page + 1)]] : [['开始体验']];
  modal(PAGES[page][0], el('div', {}, el('p', { textContent: PAGES[page][1] }), canvas), buttons, { cancelable: false });
  view.invalidate();
}

function rules() {
  modal('规则与功能说明 (v1.16.1)', '1. 红方先手,双方轮流落子,每人 9 枚。三子沿直线相连为“成三”,可吃掉对方非成三保护的一子。\n\n' +
    '2. 子落完后沿线移动一格;只剩 3 子时可飞到任意空位。对方少于 3 子或无路可走即获胜。\n\n' +
    '3. 引擎分析:开启后计算 Top 3 候选着法、评估分数与变例步骤。\n\n4. 分析模式:独立控制是否在棋盘显示候选着法箭头。\n\n' +
    '5. 局势曲线默认在主页面自动生成，每步走棋后自动更新；可在布局面板中显示或隐藏。\n\n' +
    '6. 摆棋窗口使用初始局面，支持红黑交替摆放、棋盘擦除和棋盒擦除；双方待摆差最多为 1。\n\n' +
    '7. 摆棋窗口中的完成会保存局面，取消会恢复原对局；分析箭头、局势曲线和引擎显示可分别控制。\n\n' +
    '8. 新版 FEN 保存已吃统计,兼容旧版 6 字段 FEN;未知吃子数必须手动确认。', [['知道了']]);
}

function showStats() {
  const s = store.get('stats', {}), n = k => s[k] || 0;
  let t = '双人对战:红胜 ' + n('0r') + '  黑胜 ' + n('0b') + '  和 ' + n('0d');
  const line = (i, a) => MODES[i] + ':胜 ' + n(i + 'w' + a) + '  负 ' + n(i + 'l' + a) + '  和 ' + n(i + 'd' + a);
  for (let i = 1; i < MODES.length; i++) t += '\n\n' + line(i, '');
  t += '\n\n用过悔棋或提示的人机对局(单独计):';
  for (let i = 1; i < MODES.length; i++) t += '\n' + line(i, 'a');
  modal('战绩统计', t, [['清零', () => confirmBox('确定清空全部战绩吗?', () => store.set('stats', {}))], ['关闭']]);
}

function previewMusic() {
  previewing = true;
  Sound.duck(false);
  const list = el('div', { className: 'list' }, ...TRACK_NAMES.map((n, i) => el('button', {
    textContent: n,
    onclick: e => {
      for (const b of list.children) b.className = '';
      e.target.className = 'checked';
      if (!store.get('music')) toast('请先打开背景音乐');
      Sound.play(i);
    },
  })));
  modal('音乐试听', list, [['关闭']], { onClose: () => { previewing = false; updateStage(); } });
}

function applyTheme() {
  const t = THEMES[store.get('theme')], root = document.documentElement.style;
  const dark = store.get('theme') === 1;
  root.setProperty('--background', t.background);
  root.setProperty('--text', t.text);
  root.setProperty('--panel', dark ? 'rgba(38,50,56,.94)' : store.get('theme') === 2 ? 'rgba(255,255,255,.82)' : 'rgba(255,255,255,.78)');
  root.setProperty('--panel-solid', dark ? '#1C2529' : store.get('theme') === 2 ? '#F1F8E9' : '#FFFDF8');
  root.setProperty('--border', dark ? 'rgba(207,216,220,.28)' : 'rgba(91,58,30,.2)');
  root.setProperty('--accent', dark ? '#80CBC4' : store.get('theme') === 2 ? '#558B2F' : '#D84315');
  root.setProperty('--active', t.active);
  root.setProperty('color-scheme', dark ? 'dark' : 'light');
  board.invalidate();
}

function settings() {
  let dialog;
  const toggle = (label, key, changed) => el('label', {}, el('input', {
    type: 'checkbox', checked: store.get(key),
    onchange: e => { store.set(key, e.target.checked); if (changed) changed(e.target.checked); },
  }), ' ' + label);
  const slider = (key, changed, done) => {
    const input = el('input', { type: 'range', min: 0, max: 100, value: store.get(key) });
    input.oninput = () => { store.set(key, Number(input.value)); if (changed) changed(); };
    if (done) input.onchange = done;
    return input;
  };
  const button = (label, action) => el('button', { textContent: label, onclick: action });
  const theme = button('主题:' + THEMES[store.get('theme')].name + '(点击切换)', () => {
    store.set('theme', (store.get('theme') + 1) % THEMES.length);
    theme.textContent = '主题:' + THEMES[store.get('theme')].name + '(点击切换)';
    applyTheme();
  });
  const body = el('div', { className: 'settings' },
    el('div', { className: 'sound' }, toggle('对局音效', 'sound'), slider('soundVol', null, () => sfx('place'))),
    el('div', { className: 'sound' }, toggle('背景音乐', 'music', applyMusic), slider('musicVol', applyMusic)),
    toggle('震动反馈', 'vibrate', () => vibrate(40)),
    toggle('棋子图案(红三角、黑方块)', 'marks', () => board.invalidate()),
    toggle('棋盘坐标', 'coords', () => board.invalidate()),
    toggle('成三威胁点预警(红圈提示对方下一步成三点)', 'threatWarn', () => board.invalidate()),
    toggle('剩 3 子可以飞子', 'fly', on => {
      if (puzzle < 0 && board.game.steps() === 0) board.game.flyAllowed = on;
      else toast('飞子规则从下一局生效');
    }),
    toggle('顶部引擎评估条', 'bar', () => { evalKey = ''; updateBar(); }),
    toggle('面对面模式(双人竖屏对面显示提示)', 'face', refresh),
    el('label', {}, '无吃子判和:', el('select', {
      onchange: e => {
        store.set('quietHalf', Number(e.target.value));
        if (puzzle < 0 && !board.game.steps()) board.game.quietLimit = store.get('quietHalf') * 2;
        else toast('限步从下一局生效');
      },
    }, ...[30, 50].map(n => el('option', { value: n, textContent: '双方各 ' + n + ' 步', selected: n === store.get('quietHalf') })))),
    button('音乐试听', previewMusic),
    button('战绩统计', showStats),
    theme,
    button('新手引导', () => { dialog.close(); tutorial(0); }),
    button('规则与功能', rules));
  dialog = modal('设置', body);
}

function decorateButton(button){
  if(button.dataset.iconDone==='1')return;
  const label=(button.textContent||'').trim(),key=button.id+' '+label;
  const rules=[
    [/undo|悔棋/,'↶','撤销上一步棋'],[/hint|提示/,'✦','获取当前局面的走棋提示'],[/restart|新局|重开/,'⟳','结束当前对局并开始新局'],[/drawerToggle|面板/,'▤','展开或收起侧边面板'],[/menu|菜单/,'☰','打开更多功能菜单'],
    [/analysisModeBtn|分析模式/,'⌕','显示或隐藏棋盘上的分析箭头'],[/openEditorBtn|摆局/,'♟','打开摆局窗口'],[/layoutToggleBtn|布局/,'▦','设置棋盘位置与显示的面板'],[/aiRedBtn|引擎执红/,'●','设置大师 AI 执红棋'],[/aiBlackBtn|引擎执黑/,'●','设置大师 AI 执黑棋'],[/flipBtn|翻转/,'⇅','翻转棋盘方向'],[/modeBtn|对弈/,'⚖','选择对弈模式'],[/analysisPanelBtn|分析/,'▤','显示分析面板'],
    [/分享/,'↗','复制当前局面的分享链接'],[/导入/,'⇩','导入并加载 FEN 局面'],[/自动交替/,'⇄','放置一枚棋子后自动切换红黑方'],[/完成/,'✓','保存摆棋结果并返回主页面'],[/取消/,'×','放弃本次摆棋并恢复原对局'],
    [/红先/,'●','设置下一枚摆放红棋'],[/黑先/,'●','设置下一枚摆放黑棋'],[/擦除/,'⌫','擦除棋盘或棋盒中的棋子'],[/清空/,'▧','将棋盘上的棋子全部放回棋盒'],
    [/镜像/,'⇋','将当前棋盘左右镜像'],[/返回实战主线/,'↩','退出推演分支并恢复实战主线'],[/引擎|开启|停止/,'⚙','开启或暂停实时引擎分析'],
    [/模式/,'⚖','选择对弈模式'],[/残局|挑战/,'♜','进入残局挑战'],[/执子/,'♟','切换执子颜色'],[/限时|时间/,'◷','设置对局时间限制'],[/导出|棋谱/,'▤','导出当前棋谱'],[/音乐/,'♫','音乐设置或试听'],[/战绩|统计/,'▥','查看对局统计'],[/主题/,'◐','切换界面主题'],[/新手引导/,'❔','查看新手引导'],[/成就/,'★','查看已解锁成就'],[/收藏夹/,'☆','打开收藏夹'],
    [/恢复默认/,'↺','恢复默认布局设置'],[/靠左/,'⇤','将棋盘靠左显示'],[/居中/,'↔','将棋盘居中显示'],[/靠右/,'⇥','将棋盘靠右显示'],
    [/设置/,'⚙','打开设置'],[/规则/,'ⓘ','查看九子棋规则与功能说明'],[/认输/,'⚑','认输并结束本局'],[/求和/,'🤝','向对手提出和棋'],[/回放/,'▶','回放本局棋谱'],[/收藏/,'☆','收藏当前局面'],[/删除/,'⌫','删除此项目'],[/保存/,'▣','保存当前内容'],[/关闭|确定/,'✓','确认并关闭当前窗口']
  ];
  const found=rules.find(([re])=>re.test(key));
  button.dataset.icon=found?found[1]:'•';
  if(!button.title)button.title=found?found[2]:(label?'点击执行：'+label:'操作按钮');
  if(button.id==='openEditorBtn'){button.setAttribute('aria-label','摆局');}
  if(button.id==='analysisModeBtn')button.title='显示或隐藏棋盘上的分析箭头';
  if(button.closest('#buttons')){
    const home={restart:['新局','新局'],aiRedBtn:['引擎执红','引擎执红'],aiBlackBtn:['引擎执黑','引擎执黑'],analysisModeBtn:['分析模式','分析模式'],flipBtn:['翻转','翻转'],importFenBtn:['导入','导入'],shareUrlBtn:['分享','分享'],openEditorBtn:['摆局','摆局'],layoutToggleBtn:['布局','布局']}[button.id];
    button.dataset.full=home?home[1]:label;
    button.dataset.short=home?home[0]:label;
  }
  button.dataset.iconDone='1';
}
