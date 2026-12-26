'use strict';
const LEVELS = ['菜鸟', '学徒', '高手', '专家', '大师'];
const MODES = ['双人对战', ...LEVELS.map(n => '人机·' + n)];
const TRACK_NAMES = ['开局', '交锋', '决胜', '胜利结算', '失败结算', '和棋结算'];
const THEMES = [
  { name: '木纹', background: '#FFF6E5', board: '#E8C48A', line: '#5B3A1E', tray: '#F1E4CC', active: '#FFD98A', text: '#3E2723' },
  { name: '深色', background: '#121212', board: '#263238', line: '#CFD8DC', tray: '#1C2529', active: '#455A64', text: '#ECEFF1' },
  { name: '护眼绿', background: '#E8F5E9', board: '#C5E1A5', line: '#33691E', tray: '#DCEDC8', active: '#FFF59D', text: '#1B5E20' },
];
const NONE = -2, FROM_TRAY = -1;

// 离屏生成木纹噪点纹理缓存
const woodPattern = (() => {
  try {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#E8C48A';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const wave = Math.sin(y * 0.25) * 4;
      ctx.fillStyle = y % 3 === 0 ? 'rgba(139, 90, 43, 0.06)' : 'rgba(255, 245, 225, 0.05)';
      ctx.fillRect(0, (y + wave + 128) % 128, 128, 1.5);
    }
    return ctx.createPattern(c, 'repeat');
  } catch (e) { return null; }
})();


const $ = id => document.getElementById(id);
let board, mode = 0, campaign = false, puzzle = -1, aiSide = 0, aiMask = 0;
let playKind='ai',playDifficulty=5,playColor='random',gamePageActive=false,playNotationVisible=true;
let worker = null, hinter = null, thinking = false, generation = 0, hintFor = -1;
let announced = false, recorded = false, assisted = false, unlockNote = '';
let playMillis = 0, lastTick = 0, lastStage = -1, jingleUntil = 0, previewing = false, visible = true;
const timers = new Set();
let clock = [0, 0, 0], evalWorker = null, evalKey = '', clockAt = 0;

let liveAnalyze = false, analysisMode = false, multiWorker = null, multiKey = '';
let reviewData = null;
let reviewTaskId = 0;
let activeStep = -1;
let mainLineSave = null;
let branchOriginStep = -1;
let editorTool=1;
let editorReturnMode=0,editorReturnCampaign=false,editorReturnBottomColor=1,editorReturnPuzzle=-1,editorOriginalSave=null;
let editorWindowOpen=false,editorReturnMainLineSave=null,editorReturnBranchSnapshot=null,editorReturnActiveStep=-1,editorReturnBranchOriginStep=-1,editorReturnLastMove=-1;
let curveTimer=null,reviewWorker=null,reviewAutoKey="";
let branchReturnSnapshot=null;
let researchMode={active:false,phase:"inactive"};
let drawerState=0; // 0: 默认, 1: 半屏, 2: 全展开, 3: 收起


function later(fn, ms) {
  const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
  timers.add(t);
}

function newGame() {
  const g = new Game();
  g.flyAllowed = store.get('fly');
  g.quietLimit = store.get('quietHalf') * 2;
  g.timeLimit = store.get('timeLimit');
  return g;
}
const vibrate = ms => { try { if (store.get('vibrate') && navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };
const sfx = name => { if (store.get('sound')) Sound.effect(name, store.get('soundVol') / 100); };
function effect(placed, captured) {
  if (captured) vibrate(60); else if (placed && board.game.removing) vibrate(90);
  if (captured) sfx('capture'); else if (placed) sfx('place');
  if (placed && board.game.removing) sfx('mill');
}
const applyMusic = () => Sound.setMusic(store.get('music'), store.get('musicVol') / 100);
const aiColor = () => puzzle >= 0 ? 2 : (aiMask & (1 << (board.game.turn - 1))) ? board.game.turn : 0;

function stopAi() {
  generation++;
  thinking = false;
  if (worker) worker.cancel();
  if (hinter) hinter.cancel();
  if (multiWorker) multiWorker.cancel();
  worker = hinter = multiWorker = null;
  timers.forEach(clearTimeout);
  timers.clear();
}

function reset() {
  if(curveTimer){clearTimeout(curveTimer);curveTimer=null;}
  if(reviewWorker){reviewWorker.cancel();reviewWorker=null;}
  reviewAutoKey="";branchReturnSnapshot=null;
  announced = recorded = assisted = false;
  playMillis = 0;
  clock = [0, 0, 0];
  evalKey = multiKey = '';
  lastStage = -1;
  reviewData = null;
  activeStep = -1;
  mainLineSave = null;
  branchOriginStep = -1;
  $('branchBanner').hidden = true;
  board.lastMove = -1;
  board.multiArrows = [];
  board.previewMove = null;
  board.stopAnimation();
  board.clearHint();
  board.cancelDrag();
  drawEvalChart();
}

function restart() {
  if(editorWindowOpen){toggleEditor(false);return;}
  if(puzzle>=0){startPuzzle(puzzle);return;}
  stopAi();board.locked=true;
  board.returnPiecesToTray(()=>{board.game=newGame();board.locked=false;reset();refresh();});
}

function loadGame() {
  if(location.hash.startsWith('#fen=')){try{const fen=decodeURIComponent(location.hash.slice(5));board.game=Game.fromFEN(fen);mode=0;campaign=false;toast('已从分享链接加载局面');history.replaceState(null,'',location.pathname+location.search);return;}catch(e){toast('分享链接中的 FEN 格式无效');}}
  const saved=store.get('workspaceState',null);
  if(saved&&saved.version===1&&typeof saved.game==='string'){try{
    board.game=Game.deserialize(saved.game);board.lastMove=Number.isInteger(saved.lastMove)?saved.lastMove:-1;
    mode=Math.max(0,Math.min(MODES.length-1,Number(saved.mode)||0));campaign=!!saved.campaign&&mode>0;
    puzzle=Number.isInteger(saved.puzzle)&&saved.puzzle>=0&&saved.puzzle<PUZZLES.length?saved.puzzle:-1;
    aiSide=saved.aiSide===1||saved.aiSide===2?saved.aiSide:0;aiMask=Number(saved.aiMask)&3;gamePageActive=!!saved.gamePageActive;board.bottomColor=saved.bottomColor===2?2:1;
    mainLineSave=typeof saved.mainLineSave==='string'?saved.mainLineSave:null;if(mainLineSave)Game.deserialize(mainLineSave);
    branchReturnSnapshot=typeof saved.branchReturnSnapshot==='string'?saved.branchReturnSnapshot:null;
    activeStep=Number.isInteger(saved.activeStep)?saved.activeStep:-1;branchOriginStep=Number.isInteger(saved.branchOriginStep)?saved.branchOriginStep:-1;
    researchMode=saved.researchMode&&saved.researchMode.active&&['editing','analysis','play'].includes(saved.researchMode.phase)?{active:true,phase:saved.researchMode.phase}:{active:false,phase:'inactive'};
    board.editorMode=false;assisted=!!saved.assisted;recorded=!!saved.recorded;playMillis=Number.isFinite(saved.playMillis)?Math.max(0,saved.playMillis):0;
    clock=Array.isArray(saved.clock)&&saved.clock.length>=3?saved.clock.slice(0,3).map(v=>Math.max(0,Number(v)||0)):[0,0,0];announced=board.game.over();return;
  }catch(e){store.set('workspaceState',null);}}
  assisted=store.get('assisted',false);playMillis=store.get('playMillis',0);const text=store.get('game',null);if(!text)return;
  try{board.game=Game.deserialize(text);board.lastMove=store.get('lastMove',-1);recorded=store.get('recorded',false);clock=store.get('clock',[0,0,0]);announced=board.game.over();}catch(e){board.game=newGame();}
}
function saveWorkspaceState(){if(!board)return;store.set('workspaceState',{version:1,savedAt:new Date().toISOString(),game:board.game.serialize(),lastMove:board.lastMove,mode,campaign,puzzle,aiSide,aiMask,gamePageActive,bottomColor:board.bottomColor,mainLineSave,branchReturnSnapshot,activeStep,branchOriginStep,researchMode:{...researchMode},playMillis,clock:clock.slice(0,3),assisted,recorded});saveGame();}
function navigatePage(path){saveWorkspaceState();location.href=path;}

function saveGame() {
  if (puzzle >= 0 || mainLineSave || board.editorMode) return;
  store.set('playMillis', playMillis);
  store.set('assisted', assisted);
  store.set('game', board.game.serialize());
  store.set('lastMove', board.lastMove);
  store.set('recorded', recorded);
  store.set('clock', clock);
}

function tick() {
  const now = performance.now();
  if (lastTick > 0) playMillis += now - lastTick;
  lastTick = visible && !board.game.over() ? now : 0;
}

function side(color) {
  const s = color === 1 ? '红方' : '黑方';
  if (puzzle >= 0) return s + (color === 1 ? '(你)' : '(守方)');
  if (aiMask === 3) return s + '(大师)';
  if (aiMask) return color === aiSide ? s + '(大师)' : s + '(你)';
  return s;
}

function puzzleFailed() {
  const g = board.game;
  if (puzzle < 0) return false;
  if (g.over()) return g.winner !== 1;
  return g.turn === 2 && !g.removing && g.turnsBy(1) >= PUZZLES[puzzle][2];
}

function outcome() {
  const g = board.game;
  if (puzzleFailed()) return -1;
  if (g.draw) return 0;
  if (puzzle >= 0) return 1;
  if (aiMask === 3) return 0;
  if (aiMask) return g.winner === 3-aiSide ? 1 : -1;
  return 1;
}
function result() {
  if (board.game.draw) return '平分秋色';
  if (puzzle >= 0) return '解题成功!';
  if (mode === 0) return '恭喜获胜方!';
  return outcome() > 0 ? '你赢了!' : '这局输了,再试一次。';
}

function stage() {
  const g = board.game;
  if (puzzleFailed()) return 4;
  if (g.over()) { const o = outcome(); return o > 0 ? 3 : o < 0 ? 4 : 5; }
  const red = g.count(1) + g.inHand[1], blue = g.count(2) + g.inHand[2];
  if (Math.min(red, blue) <= 3) return 2;
  return red < 9 || blue < 9 ? 1 : 0;
}
function updateStage() {
  if (previewing || performance.now() < jingleUntil) return;
  const next = stage();
  if (lastStage >= 0 && next > lastStage && board.game.steps() > 0) {
    if (next === 1) board.showBanner('交锋');
    else if (next === 2) board.showBanner('决胜');
  }
  lastStage = next;
  Sound.play(next);
}

function endEffect() {
  vibrate(250);
  if (!store.get('sound')) return;
  jingleUntil = performance.now() + 1900;
  const o = outcome();
  Sound.duck(true);
  setTimeout(() => sfx(o > 0 ? 'win' : o < 0 ? 'lose' : 'end'), 350);
  setTimeout(() => { Sound.duck(false); updateStage(); }, 2000);
}

function record() {
  if (mainLineSave || board.editorMode) return;
  const g = board.game;
  unlockNote = '';
  recorded = true;
  if (puzzle >= 0) {
    if (g.winner === 1) { store.set('puzzle' + puzzle, true); checkPuzzleAwards(); }
    return;
  }
  if (campaign && !assisted && !g.draw && g.winner === 3-aiSide) {
    if (mode === store.get('unlocked') && mode < LEVELS.length) {
      store.set('unlocked', mode + 1);
      unlockNote = '\n\n已解锁第 ' + (mode + 1) + ' 关:' + LEVELS[mode];
    } else if (mode === LEVELS.length) {
      store.set('cleared', true);
      unlockNote = '\n\n恭喜通关!';
    }
  }
  const stats = store.get('stats', {});
  const key = mode === 0 ? (g.draw ? '0d' : g.winner === 1 ? '0r' : '0b')
    : mode + (g.draw ? 'd' : g.winner === 3-aiSide ? 'w' : 'l') + (assisted ? 'a' : '');
  stats[key] = (stats[key] || 0) + 1;
  store.set('stats', stats);
  checkGameAwards(g);
}

const AWARDS = [
  ['first', '首战告捷', '赢下一局人机对战'],
  ['master', '战胜大师', '击败大师级电脑'],
  ['triple', '三连成三', '一局里成三 3 次以上并获胜'],
  ['clean', '毫发无伤', '一子未失赢下电脑'],
  ['comeback', '绝地反击', '只剩 3 子时赢下电脑'],
  ['quick', '速战速决', '15 回合内赢下电脑'],
  ['campaign', '闯关通关', '不悔棋、不提示打通全部 5 关'],
  ['puzzle5', '残局新手', '解出 5 道残局'],
  ['puzzle30', '残局大师', '解出全部残局'],
  ['review', '知错能改', '完成一次全盘曲线复盘'],
];
function award(id) {
  const done = store.get('awards', {});
  if (done[id]) return;
  done[id] = true;
  store.set('awards', done);
  const name = AWARDS.find(a => a[0] === id)[1];
  setTimeout(() => toast('达成成就:' + name), 300);
}
function checkPuzzleAwards() {
  const n = PUZZLES.filter((p, i) => store.get('puzzle' + i, false)).length;
  if (n >= 5) award('puzzle5');
  if (n >= PUZZLES.length) award('puzzle30');
}
function checkGameAwards(g) {
  const me = 3-aiSide;
  if (mode === 0 || assisted || g.winner !== me) return;
  const removals = p => g.history.filter(s => s[29] === 1 && s[26] === p && s[27] === 0).length;
  const lost = 9 - g.inHand[me] - g.count(me);
  award('first');
  if (mode === LEVELS.length) award('master');
  if (g.endReason === 0) {
    if (removals(me) >= 3) award('triple');
    if (lost === 0) award('clean');
    if (g.inHand[me] === 0 && g.count(me) === 3) award('comeback');
    if (g.turnsBy(me) <= 15) award('quick');
  }
  if (campaign && store.get('cleared')) award('campaign');
}
function showAwards() {
  const done = store.get('awards', {});
  const list = el('div', { className: 'list' }, ...AWARDS.map(([id, name, how]) =>
    el('p', { className: done[id] ? '' : 'dim', textContent: (done[id] ? '★ ' : '☆ ') + name + ' — ' + how })));
  modal('成就(' + AWARDS.filter(a => done[a[0]]).length + '/' + AWARDS.length + ')', list);
}

function modeName() {
  if (board.editorMode) return '摆棋';
  if (mainLineSave) return '棋谱查看';
  return puzzle >= 0 ? '残局 ' + puzzleNo(puzzle) : campaign ? '闯关·' + LEVELS[mode - 1] : MODES[mode];
}

function warning() {
  const g = board.game;
  if (g.over() || puzzle >= 0 || board.editorMode) return '';
  const list = [], left = g.pliesLeft();
  if (g.seen(g.key()) === 2) list.push('该局面已出现 2 次,再出现一次判和');
  if (g.threeVsThree()) list.push('3 对 3:再走 ' + left + ' 步无胜负判和');
  else if (left <= 10) list.push('再走 ' + left + ' 步无吃子判和');
  return list.join(' · ');
}

const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function showInfo() {
  const g = board.game;
  let t = modeName();
  if (g.timeLimit && puzzle < 0 && !board.editorMode && !mainLineSave)
    t += ' · 红 ' + mmss(g.timeLimit * 1000 - clock[1]) + ' · 黑 ' + mmss(g.timeLimit * 1000 - clock[2]);
  $('info').textContent = t;
}

function runClock() {
  const now = performance.now(), dt = clockAt ? now - clockAt : 0, g = board.game;
  clockAt = now;
  if (!g.timeLimit || puzzle >= 0 || board.editorMode || mainLineSave || !visible || g.over() || !g.steps() || document.querySelector('.veil')) return;
  clock[g.turn] += dt;
  if (clock[g.turn] >= g.timeLimit * 1000) {
    stopAi();
    board.cancelDrag();
    board.clearHint();
    g.timeout(g.turn);
    refresh();
  } else showInfo();
}

function applyLayoutSettings(){const align=store.get('boardAlign','center'),showChart=store.get('showChart',true),showEngine=store.get('showEngine',true),showNotation=store.get('showNotation',true);setPanelSwitch('layoutEngineToggle',showEngine);setPanelSwitch('layoutChartToggle',showChart);setPanelSwitch('layoutNotationToggle',showNotation);document.querySelectorAll('[data-board-align]').forEach(b=>b.classList.toggle('selected',b.dataset.boardAlign===align));$('chartSection').hidden=!showChart;$('notationSection').hidden=!showNotation;$('pane-engine').hidden=!showEngine;if(!showEngine&&liveAnalyze)toggleLiveAnalyze(false);if(board)board.invalidate();drawEvalChart();}
function setPanelSwitch(id,on){const b=$(id);if(!b)return;b.setAttribute('aria-checked',String(!!on));b.title=on?'点击关闭':'点击开启';}
function togglePanel(key){store.set(key,!store.get(key,true));applyLayoutSettings();}
function switchTab(tabName){$('panelWrap').classList.remove('collapsed');$('analysisPanelBtn').classList.toggle('active',tabName==='analysis'||tabName==='control');drawEvalChart();}

function setStatusText(text) {
  $('status').textContent = text;
  if (gamePageActive) $('playStatus').textContent = text;
}

function refresh() {
  const g = board.game;
  const failed = puzzleFailed();
  board.locked = !board.editorMode && !g.over() && g.turn === aiColor();
  const who = side(g.turn);
  let s;
  if(editorWindowOpen)s='摆棋编辑中 · 点击棋盘或棋盒编辑局面';
  else if(researchMode.active&&researchMode.phase==='editing')s='摆棋研究模式 · 点击棋盘交点增删棋子';
  else if(researchMode.active&&researchMode.phase==='analysis')s='研究局面 · 实时分析';
  else if(researchMode.active&&researchMode.phase==='play')s='研究局面对弈中';
  else if (failed) s = '步数用完,挑战失败';
  else if (g.draw) s = '和棋(' + g.drawReason() + ')';
  else if (g.winner) s = (g.endReason ? side(3 - g.winner) + (g.endReason === 3 ? '超时,' : '认输,') : '') + side(g.winner) + '获胜!';
  else if (board.locked) s = who + '思考中…';
  else if (g.removing) s = who + '成三!请吃掉对方一子';
  else if (g.inHand[g.turn] > 0) s = who + '落子';
  else if (g.flying(g.turn)) s = who + '飞子';
  else s = who + '走子';
  if (puzzle >= 0 && !g.over() && !failed)
    s += ' · 还剩 ' + (PUZZLES[puzzle][2] - g.turnsBy(1) + (g.removing ? 1 : 0)) + ' 步';

  setStatusText(s);updateResearchDisplay();
  $('notice').textContent=warning();
  $('status2').hidden = !(store.get('face') && mode === 0 && puzzle < 0 && !board.editorMode && !mainLineSave);
  $('status2').textContent = s + (warning() ? ' · ' + warning() : '');
  showInfo();
  board.winner = g.winner;
  board.invalidate();
  tick();
  if (g.over() && !recorded && !board.editorMode && !mainLineSave) record();
  saveGame();
  updateNotationTable();
  scheduleCurveReview();

  if (failed && !announced) {
    announced = true;
    stopAi();
    endEffect();
    modal(s, '', [['看看棋盘'], ['重试', restart]]);
  } else if (g.over() && !announced && !board.editorMode && !mainLineSave) {
    announced = true;
    endEffect();
    const sec = Math.floor(playMillis / 1000);
    const nextStage = unlockNote.startsWith('\n\n已解锁');
    const nextPuzzle = puzzle >= 0 && g.winner === 1 && puzzleNo(puzzle) < PUZZLES.length;
    modal(s, result() + '\n\n步数:' + g.steps() + '\n用时:' + Math.floor(sec / 60) + ' 分 ' + sec % 60 + ' 秒' + unlockNote,
      [...(puzzle >= 0 ? [] : [['曲线复盘', runCurveReview]]), ['看看棋盘'], [nextStage ? '下一关' : nextPuzzle ? '下一题' : '再来一局', () => {
        if (nextStage) setMode(mode + 1, true);
        else if (nextPuzzle) startPuzzle(PUZZLE_ORDER[puzzleNo(puzzle)]);
        else restart();
      }]]);
  }
  updateStage();
  updateBar();
  if (liveAnalyze && !board.editorMode) runLiveMultiPV();
  if (board.locked && !failed && !thinking && visible) think();
}

function masks() {
  const g = board.game;
  let own = 0, opp = 0;
  for (let i = 0; i < 24; i++) {
    if (g.board[i] === g.turn) own |= 1 << i;
    else if (g.board[i] !== 0) opp |= 1 << i;
  }
  return { own, opp };
}

function think() {
  thinking = true;
  const gen = generation, g = board.game, start = performance.now(), removing = g.removing;
  const after = fn => later(() => { if (gen === generation) fn(); }, Math.max(0, 500 - (performance.now() - start)));
  if (puzzle >= 0) {
    const job = { type: 'puzzle', kind: 'defend', ...masks(), left: PUZZLES[puzzle][2] - g.turnsBy(1) };
    worker = compute(job, m => {
      if (gen !== generation) return;
      after(() => {
        if (removing) removeByAi(-1);
        else if (m >= 0) moveByAi({ from: moveFrom(m), to: moveTo(m), remove: moveRemoved(m) });
      });
    });
    return;
  }
  worker = compute({ type: 'ai', save: g.serialize(), level: mode - 1 }, m => {
    if (gen !== generation) return;
    after(() => {
      if (removing) { removeByAi(m ? m.remove : -1); return; }
      if (m && m.to >= 0) { moveByAi(m); return; }
      thinking = false;
      if (typeof g.hasMove === 'function' && !g.hasMove(g.turn)) g.winner = 3 - g.turn;
      refresh();
    });
  });
}

function moveByAi(m) {
  const g = board.game;
  if (m.from >= 0) g.selected = m.from;
  g.tap(m.to);
  board.lastMove = m.to;
  board.animateMove(m.from, m.to);
  effect(true, false);
  if (g.removing) {
    board.invalidate();
    setStatusText(side(g.turn) + '成三!');
    saveGame();
    const gen = generation;
    later(() => { if (gen === generation) removeByAi(m.remove); }, 650);
  } else {
    thinking = false;
    refresh();
  }
}

function removeByAi(target) {
  const g = board.game;
  if (target < 0 || !g.canRemove(target))
    for (let i = 0; i < 24; i++) if (g.canRemove(i)) { target = i; break; }
  const victimColor = g.board[target];
  g.tap(target);
  if (victimColor) board.animateCapture(target, victimColor);
  effect(false, true);
  thinking = false;
  refresh();
}

function hint() {
  const g = board.game;
  if (g.over() || board.locked || hintFor === generation || board.editorMode) return;
  const gen = generation;
  hintFor = gen;
  if (puzzle >= 0) {
    setStatusText('解题中…');
    const removing = g.removing;
    const job = { type: 'puzzle', kind: removing ? 'removal' : 'move', ...masks(), left: PUZZLES[puzzle][2] - g.turnsBy(1) };
    hinter = compute(job, found => {
      if (gen !== generation) return;
      board.clearHint();
      if (found < 0) { toast('这样下去无法按步数取胜,请点“重开”'); refresh(); return; }
      if (removing) board.hintRemove = found;
      else { board.hintFrom = moveFrom(found); board.hintTo = moveTo(found); board.hintRemove = moveRemoved(found); }
      board.invalidate();
      setStatusText(removing ? '提示:吃掉打叉的子' : '提示:按箭头走' + (board.hintRemove >= 0 ? ',再吃掉打叉的子' : ''));
    });
    return;
  }
  if (mode !== 0 && !mainLineSave) assisted = true;
  setStatusText('大师引擎分析中…');
  const removing = g.removing, flying = g.flying(g.turn);
  hinter = compute({ type: 'ai', save: g.serialize(), level: 4, timeScale: .6 }, m => {
    if (gen !== generation) return;
    board.clearHint();
    if (!m) return;
    board.hintFrom = m.from; board.hintTo = m.to; board.hintRemove = m.remove;
    board.invalidate();
    setStatusText(removing ? '提示:吃掉打叉的子'
      : '提示:① ' + (m.from < 0 ? '落子到箭头处' : flying ? '沿箭头飞子' : '沿箭头走子') +
        (m.remove >= 0 ? ' ② 成三,吃掉打叉的子' : ''));
  });
}

function undo() {
  const g = board.game;
  if (board.editorMode) { toast('编辑模式下请直接点击交点修改'); return; }
  if (puzzle >= 0) { toast('残局中请用“重开”'); return; }
  if (!g.history.length) return;
  stopAi();
  const human = 3-aiSide;
  const before = g.steps();
  let changed = false;
  if (aiMask && aiMask !== 3 && !mainLineSave) {
    // 人机模式：撤销 AI 应答以及此前玩家的完整着法（成三与吃子作为同一回合）。
    assisted = true;
    while (g.steps() > 0) {
      if (!g.undo()) break;
      changed = true;
      if (g.turn === human && !g.removing) break;
    }
  } else {
    // 双人对战：撤销最近一方的完整着法及其附属吃子动作。
    const mover = g.over() ? g.turn : 3 - g.turn;
    while (g.steps() > 0) {
      if (!g.undo()) break;
      changed = true;
      if (g.turn === mover && !g.removing) break;
    }
  }
  if (!changed || g.steps() === before) return;
  g.selected = -1;
  board.lastMove = -1;
  board.stopAnimation();
  board.clearHint();
  board.cancelDrag();
  announced = false;
  refresh();
}

const started = () => board.game.inHand[1] + board.game.inHand[2] < 18 && !board.game.over();

function setMode(which, asCampaign) {
  if (board.editorMode) toggleEditor(false);
  SessionState.commit({ mode: which, campaign: asCampaign });
  restart();
}

function setMasterAiColor(color){if(puzzle>=0)exitPuzzle();stopAi();aiMask^=(1<<(color-1));mode=aiMask?LEVELS.length:0;aiSide=aiMask===1?1:aiMask===2?2:0;campaign=false;SessionState.commit({mode,campaign,aiSide,aiMask});$('aiRedBtn').classList.toggle('selected',!!(aiMask&1));$('aiBlackBtn').classList.toggle('selected',!!(aiMask&2));$('aiRedBtn').setAttribute('aria-pressed',String(!!(aiMask&1)));$('aiBlackBtn').setAttribute('aria-pressed',String(!!(aiMask&2)));refresh();toast(aiMask===3?'大师 AI 对战大师 AI':aiMask===1?'大师 AI 执红；黑方由你执棋':aiMask===2?'大师 AI 执黑；红方由你执棋':'已切换为本地双人；当前局面保留');}
function chooseColor(then) {
  choices('选择先后手', [['执红(先手)', board.bottomColor === 1], ['执黑(后手)', board.bottomColor === 2]], i => {
    board.bottomColor = i + 1;
    store.set('bottom', board.bottomColor);
    then();
  });
}

function chooseMode() {
  if (puzzle >= 0) exitPuzzle();
  const items = [...MODES, '闯关模式'].map((n, i) => [n, campaign ? i === MODES.length : i === mode]);
  choices('选择模式(切换后重新开局)', items, i => {
    if (i === MODES.length) chooseStage();
    else if (i === 0) setMode(0, false);
    else chooseColor(() => setMode(i, false));
  });
}

function chooseStage() {
  const unlocked = store.get('unlocked'), cleared = store.get('cleared');
  choices('闯关:赢了解锁下一关(悔棋或提示后不计)', LEVELS.map((n, i) =>
    ['第 ' + (i + 1) + ' 关 ' + n + (i + 1 > unlocked ? '(未解锁)' : '') + (i + 1 < unlocked || cleared ? ' ✓' : ''), false]),
  i => { if (i + 1 > unlocked) toast('先通过上一关'); else chooseColor(() => setMode(i + 1, true)); });
}

function swapColors(){if(puzzle>=0){toast('残局中不能翻转');return;}board.bottomColor=3-board.bottomColor;store.set('bottom',board.bottomColor);board.invalidate();toast('棋盘方向已翻转，当前局面不变');}

function resign() {
  if (puzzle >= 0 || board.editorMode || mainLineSave) { toast('当前模式不支持认输'); return; }
  const g = board.game;
  if (g.over()) return;
  const loser = mode !== 0 ? 3-aiSide : g.turn;
  confirmBox(side(loser) + '确定认输吗?', () => {
    if (g !== board.game || g.over()) return;
    stopAi();
    board.stopAnimation();
    board.clearHint();
    g.resign(loser);
    refresh();
  });
}

function offerDraw() {
  if (puzzle >= 0 || board.editorMode || mainLineSave) { toast('当前模式不能求和'); return; }
  const g = board.game;
  if (g.over()) return;
  const agree = () => {
    if (g !== board.game) return;
    stopAi();
    g.agreeDraw();
    refresh();
  };
  if (mode === 0) confirmBox('双方都同意和棋吗?', agree);
  else if (g.turn === aiColor()) toast('请在轮到你时提议');
  else if (g.inHand[1] + g.inHand[2] > 0) toast('棋子落完后才能向电脑求和');
  else {
    const gen = generation;
    toast(LEVELS[mode - 1] + '正在分析局面…');
    compute({ type: 'eval', save: g.serialize(), depth: 12, millis: 1000 }, r => {
      if (gen !== generation || g !== board.game || g.over()) return;
      if (-r.score > 60) toast(LEVELS[mode - 1] + '认为自己占优,不同意和棋');
      else confirmBox(LEVELS[mode - 1] + '同意和棋,确定结束本局吗?', agree);
    });
  }
}

const TIMES = [[0, '不限时'], [300, '每方 5 分钟'], [600, '每方 10 分钟']];
function chooseTime() {
  choices('限时对局(超时判负)', TIMES.map(([v, n]) => [n, v === store.get('timeLimit')]), i => {
    store.set('timeLimit', TIMES[i][0]);
    if (puzzle < 0 && !board.game.steps()) { board.game.timeLimit = TIMES[i][0]; refresh(); }
    else toast('限时从下一局生效');
  });
}


function setActivePage(name){for(const [key,id] of [['analysis','analysisPanelBtn'],['play','modeBtn'],['puzzles','puzzleBtn']]){const button=$(id);if(button)button.classList.toggle('active',key===name);}}
function openPlayPage(){
  setActivePage('play');
  $('playPage').hidden=false;
  if(gamePageActive){$('playSetup').hidden=true;$('playGame').hidden=false;relocateBoardStage($('playBoardSlot'));$('playNotationSlot').append($('notationSection'));$('notationSection').hidden=false;$('playNotationPanel').hidden=false;playNotationVisible=true;$('playNotationToggle').textContent='隐藏';$('openingOverlay').hidden=true;board.invalidate();refresh();}
  else{$('playSetup').hidden=false;$('playGame').hidden=true;selectPlayKind('ai');}
}
function selectPlayKind(kind){playKind=kind;$('playKindAI').classList.toggle('selected',kind==='ai');$('playKindLocal').classList.toggle('selected',kind==='local');$('aiSetupOptions').hidden=kind!=='ai';$('localSetupOptions').hidden=kind!=='local';}
function startPlayGame(){stopAi();SessionState.commit({puzzle:-1,campaign:false,mainLineSave:null,activeStep:-1,branchOriginStep:-1});board.game=newGame();board.lastMove=-1;board.bottomColor=1;if(playKind==='ai'){mode=playDifficulty;const human=playColor==='random'?(Math.random()<.5?1:2):playColor==='red'?1:2;aiSide=3-human;aiMask=1<<(aiSide-1);board.bottomColor=human;$('playTitle').textContent='人机对弈 · '+LEVELS[mode-1];}else{mode=0;aiSide=0;aiMask=0;board.bottomColor=1;$('playTitle').textContent='本地双人';}SessionState.commit({mode,campaign:false,aiSide,aiMask,gamePageActive:true});store.set('bottom',board.bottomColor);reset();$('playSetup').hidden=true;$('playGame').hidden=false;relocateBoardStage($('playBoardSlot'));$('playNotationSlot').append($('notationSection'));$('notationSection').hidden=false;$('playNotationPanel').hidden=false;playNotationVisible=true;$('playNotationToggle').textContent='隐藏';$('playPage').hidden=false;$('openingOverlay').hidden=false;setTimeout(()=>{$('openingOverlay').hidden=true;board.invalidate();refresh();},1450);}
function returnHomeFromPlay(){navigatePage('./analysis.html');}
function showPlayOptions(){const body=el('div',{className:'grid'},el('button',{textContent:'重新开始本局',onclick:()=>{stopAi();board.game=newGame();reset();refresh();}}),el('button',{textContent:'切换棋谱显示',onclick:()=>{$('playNotationToggle').click();}}),el('button',{textContent:'返回对弈设置',onclick:()=>{stopAi();gamePageActive=false;relocateBoardStage($('mainArea'),$('status2'));$('analysisSide').insertBefore($('notationSection'),$('chartSection'));$('playGame').hidden=true;$('playSetup').hidden=false;}}),el('button',{textContent:'返回分析主页',onclick:returnHomeFromPlay}));modal('对弈选项',body,[['关闭']]);}

function boot() {
  const clickGuard = new WeakMap();
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button');
    if (!b || b.disabled) return;
    const now = performance.now(), last = clickGuard.get(b) || 0;
    if (now - last < 160) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    clickGuard.set(b, now);
  }, true);
  document.querySelectorAll('button').forEach(decorateButton);
  const buttonObserver=new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType!==1)return;if(n.matches&&n.matches('button'))decorateButton(n);if(n.querySelectorAll)n.querySelectorAll('button').forEach(decorateButton);} )));
  buttonObserver.observe(document.body,{childList:true,subtree:true});
  board = new Board($('board'));
  store.set('boardAlign','center');
  board.bottomColor = store.get('bottom');
  mode = 0;aiSide=0;aiMask=0;campaign=false;store.set('mode',0);store.set('campaign',false);
  campaign = store.get('campaign') && mode > 0;
  board.game = newGame();
  researchMode = { active: false, phase: 'inactive' };
  board.editorMode = false;
  $('editorPanel').hidden = true;
  $('researchBanner').hidden = true;

  board.listener = (placed, captured) => {
    generation++;
    if (hinter) hinter.cancel();
    board.clearHint();
    if (activeStep >= 0) {
      activeStep = -1;
      $('branchLabel').innerHTML = `<b>分支试走中</b> · 偏离第 ${branchOriginStep} 步`;
      $('branchBanner').hidden = false;
    }
    effect(placed, captured);
    refresh();
  };

  board.onEditorTap=editorTapPoint;
  board.onEditorTrayTap=editorEraseTray;

  const actions = { restart: askRestart };
  for (const [id, action] of Object.entries(actions)) $(id).onclick = action;

  $('puzzlePageBack').onclick=()=>navigatePage('./analysis.html');
  $('analysisPanelBtn').onclick=()=>navigatePage('./analysis.html');$('modeBtn').onclick=()=>navigatePage('./play.html');$('puzzleBtn').onclick=()=>navigatePage('./puzzles.html');$('pendingBtn').onclick=openMenu;$('settingsBtn').onclick=settings;$('aiRedBtn').onclick=()=>setMasterAiColor(1);$('aiBlackBtn').onclick=()=>setMasterAiColor(2);$('flipBtn').onclick=swapColors;

  $('analysisModeBtn').onclick = () => toggleAnalysisMode();
  $('shareUrlBtn').onclick=()=>openFenDialog('share');
  $('importFenBtn').onclick=()=>openFenDialog('import');
  $('exitBranchBtn').onclick=exitBranch;

  const chartCv = $('evalChart');
  const chartTip = $('chartTip');
  chartCv.addEventListener('pointermove', e => {
    if (!reviewData || !reviewData.curve || reviewData.curve.length < 2) return;
    const rect = chartCv.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (reviewData.curve.length - 1));
    const pt = reviewData.curve[idx];
    const sc = pt.redScore;
    const scoreTxt = Math.abs(sc) < 50 ? '均势' : sc > 0 ? '红 +' + (sc / 100).toFixed(2) : '黑 +' + (-sc / 100).toFixed(2);
    chartTip.textContent = `${pt.label} · ${scoreTxt}${pt.tag && pt.tag !== '最佳' ? ' [' + pt.tag + ']' : ''}`;
    chartTip.style.display = 'block';
    drawEvalChart(idx);
  });
  chartCv.addEventListener('pointerleave', () => {
    chartTip.style.display = 'none';
    drawEvalChart(-1);
  });
  chartCv.addEventListener('click', e => {
    if (!reviewData || !reviewData.curve || reviewData.curve.length < 2) return;
    const rect = chartCv.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (reviewData.curve.length - 1));
    jumpToStep(reviewData.curve[idx].step);
  });

  $('openEditorBtn').onclick=()=>{if(!gamePageActive)navigatePage('./editor.html');else toast('请先返回分析主页再摆局');};
  $('closeEditorBtn').onclick=()=>toggleEditor(false);
  $('edComplete').onclick=completeEditor;
  $('edRedFirst').onclick=()=>setEditorTurn(1);
  $('edBlackFirst').onclick=()=>setEditorTurn(2);
  $('edMirrorBtn').onclick=()=>{
    const b=board.game.board.slice(),map=[2,1,0,7,6,5,4,3];
    for(let r=0;r<3;r++)for(let k=0;k<8;k++)board.game.board[r*8+k]=b[r*8+map[k]];
    validateEditorBoard();board.invalidate();
  };
  document.querySelectorAll('#editorTools button').forEach(btn=>btn.onclick=()=>{
    const t=btn.dataset.tool;
    if(t==='auto'){editorTool=board.game.turn;updateEditorToolButtons();return;}
    if(t==='clear'){clearEditorBoard();return;}
    editorTool=Number(t);updateEditorToolButtons();
  });
  $('layoutToggleBtn').onclick=e=>{e.stopPropagation();const p=$('layoutPanel');p.hidden=!p.hidden;$('layoutToggleBtn').setAttribute('aria-expanded',String(!p.hidden));};document.addEventListener('click',e=>{if(!$('layoutPanel').hidden&&!e.target.closest('#layoutPanel')&&!e.target.closest('#layoutToggleBtn')){$('layoutPanel').hidden=true;$('layoutToggleBtn').setAttribute('aria-expanded','false');}});
  $('layoutResetBtn').onclick=()=>{store.set('boardAlign','center');store.set('showChart',true);store.set('showEngine',true);store.set('showNotation',true);applyLayoutSettings();};
  document.querySelectorAll('[data-board-align]').forEach(btn=>btn.onclick=()=>{store.set('boardAlign',btn.dataset.boardAlign);applyLayoutSettings();});
  $('layoutEngineToggle').onclick=()=>togglePanel('showEngine');$('layoutChartToggle').onclick=()=>togglePanel('showChart');$('layoutNotationToggle').onclick=()=>togglePanel('showNotation');
  applyLayoutSettings();$('analysisPanelBtn').dataset.icon='▤';$('modeBtn').dataset.icon='⚖';$('puzzleBtn').dataset.icon='▦';$('pendingBtn').dataset.icon='☰';$('settingsBtn').dataset.icon='⚙';$('playKindAI').onclick=()=>selectPlayKind('ai');$('playKindLocal').onclick=()=>selectPlayKind('local');document.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{playDifficulty=Number(b.dataset.level);document.querySelectorAll('[data-level]').forEach(x=>x.classList.toggle('selected',x===b));});document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{playColor=b.dataset.color;document.querySelectorAll('[data-color]').forEach(x=>x.classList.toggle('selected',x===b));});$('playStartBtn').onclick=startPlayGame;$('playSetupBack').onclick=returnHomeFromPlay;$('playBackBtn').onclick=returnHomeFromPlay;$('playOptionsBtn').onclick=showPlayOptions;$('playUndoBtn').onclick=undo;$('playHintBtn').onclick=hint;$('playResignBtn').onclick=resign;$('playNotationToggle').onclick=()=>{playNotationVisible=!playNotationVisible;$('playNotationPanel').hidden=!playNotationVisible;$('playNotationToggle').textContent=playNotationVisible?'隐藏':'显示';};

  document.addEventListener('keydown', e => {
    if (document.querySelector('.veil') || editorWindowOpen && e.key!=='Escape' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if(e.key==='Escape'&&editorWindowOpen){toggleEditor(false);return;}
    if (e.code === 'Space') { e.preventDefault(); toggleAnalysisMode(); }
    else if (e.key === 'h' || e.key === 'H') hint();
    else if (e.key === 'z' || e.key === 'Z') undo();
    else if (e.key === 'e' || e.key === 'E') toggleEditor(!board.editorMode);
    else if (e.key === 'Escape' && mainLineSave) exitBranch();
    else if (e.key === 'ArrowLeft') {
      const base = mainLineSave ? Game.deserialize(mainLineSave) : board.game;
      const cur = activeStep >= 0 ? activeStep : (mainLineSave ? branchOriginStep : base.steps());
      if (cur > 0) jumpToStep(cur - 1);
    } else if (e.key === 'ArrowRight') {
      const base = mainLineSave ? Game.deserialize(mainLineSave) : board.game;
      const cur = activeStep >= 0 ? activeStep : (mainLineSave ? branchOriginStep : base.steps());
      if (cur < base.steps()) jumpToStep(cur + 1);
    }
  });

  window.addEventListener('resize',()=>{if(board)board.invalidate();});
  const unlock = () => Sound.unlock();
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('click', unlock, true);
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      tick();
      visible = false;
      lastTick = 0;
      stopAi();
      board.stopAnimation();
      board.clearHint();
      board.cancelDrag();
      saveWorkspaceState();
      Sound.suspend();
    } else {
      visible = true;
      lastTick = 0;
      clockAt = 0;
      evalKey = multiKey = '';
      Sound.resume();
      refresh();
    }
  });
  window.addEventListener('pagehide', () => { tick(); saveWorkspaceState(); });
  loadGame();
  if((location.protocol==='https:'||location.protocol==='http:')&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
  setInterval(runClock, 200);
  applyTheme();
  applyMusic();
  toggleLiveAnalyze(true);
  refresh();
  const requestedView = new URLSearchParams(location.search).get('view') || document.body.dataset.page || 'analysis';
  if (requestedView === 'play') openPlayPage();
  else if (requestedView === 'puzzles') { gamePageActive=false; openPuzzlePage(); }
  else if (requestedView === 'editor') { gamePageActive=false; setActivePage('analysis'); toggleEditor(true); }
  else { gamePageActive=false; setActivePage('analysis'); toggleAnalysisMode(true); }
  if (false && !store.get('guided')) {
    store.set('guided', true);
    tutorial(0);
  }
}

window.JiuziqiPersistence.restore(store).then(()=>{store.migrate();boot();},()=>{store.migrate();boot();});
