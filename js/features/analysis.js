function setEvalBar(red) {
  $('barred').style.height = (50 + 50 * Math.tanh(red / 250)) + '%';
  $('barlabel').textContent = Math.abs(red) < 80 ? '均势' : red > 0 ? '红方 +' + (red / 100).toFixed(1) : '黑方 +' + (-red / 100).toFixed(1);
}

function updateBar() {
  const g = board.game, show = store.get('bar') && puzzle < 0;
  $('bar').hidden = !show;
  if (!show) return;
  if (g.over()) { evalKey = ''; setEvalBar(g.winner === 1 ? WIN : g.winner === 2 ? -WIN : 0); return; }
  if (liveAnalyze && !board.editorMode) return; // 由实时 Multi-PV 统一驱动
  const key = g.serialize();
  if (key === evalKey || board.locked) return;
  evalKey = key;
  if (evalWorker) evalWorker.cancel();
  evalWorker = compute({ type: 'eval', save: key, depth: 8, millis: 450 }, r => {
    if (key === evalKey && !liveAnalyze) setEvalBar(board.game.turn === 1 ? r.score : -r.score);
  });
}

function formatEvalScore(sc) {
  if (sc > WIN - 100) return '胜' + (WIN - sc);
  if (sc < -(WIN - 100)) return '负' + (WIN + sc);
  const val = (sc / 100).toFixed(2);
  return sc > 0 ? '+' + val : val;
}

function toggleLiveAnalyze(forceState) {
  if (board && board.editorMode && forceState !== false) {
    if (!validateEditorBoard()) return;
    stopAi();
    board.editorMode = false;
    researchMode = { active: true, phase: 'analysis' };
    $('editorPanel').hidden = true;
    updateResearchDisplay();
  }
  liveAnalyze = forceState !== undefined ? forceState : !liveAnalyze;
  const engineSwitchButton = $('engSwitchBtn');
  if (engineSwitchButton) {
    engineSwitchButton.textContent = liveAnalyze ? '运行中 · 暂停' : '引擎已暂停';
    engineSwitchButton.dataset.full = engineSwitchButton.textContent;
    engineSwitchButton.dataset.short = liveAnalyze ? '运行中' : '已暂停';
    engineSwitchButton.className = liveAnalyze ? 'primary' : '';
  }
  if (!liveAnalyze) {
    if (multiWorker) multiWorker.cancel();
    multiKey = '';
    board.multiArrows = [];
    board.previewMove = null;
    board.invalidate();
    $('engMeta').textContent = '引擎已暂停';
    evalKey = '';
    updateBar();
  } else {
    multiKey='';
    runLiveMultiPV();
  }
  updateResearchDisplay();
}

function toggleAnalysisMode(forceState) {
  analysisMode = forceState !== undefined ? !!forceState : !analysisMode;
  $('analysisModeBtn').classList.toggle('primary', analysisMode);
  $('analysisModeBtn').setAttribute('aria-pressed', String(analysisMode));
  if (!analysisMode) { board.multiArrows = []; board.previewMove = null; }
  else if (liveAnalyze && !board.editorMode) { multiKey = ''; runLiveMultiPV(); }
  board.invalidate();
}

function runLiveMultiPV() {
  if (!liveAnalyze || board.editorMode) return;
  const g = board.game;
  if (g.over()) {
    board.multiArrows = [];
    $('engMeta').textContent = '对局已结束';
    return;
  }
  const pvCount = 3;
  const key = g.serialize() + '|pv3';
  if (key === multiKey) return;
  multiKey = key;
  if (multiWorker) multiWorker.cancel();
  $('engMeta').textContent = `深度计算 Top ${pvCount} 候选着法…`;

  multiWorker = compute({ type: 'multipv', save: g.serialize(), depth: 10, millis: 1800, multiPV: pvCount }, list => {
    if (!liveAnalyze || multiKey !== key) return;
    renderMultiPV(list, g.turn);
  }, partial => {
    if (!liveAnalyze || multiKey !== key) return;
    renderMultiPV(partial, g.turn);
  });
}

function renderMultiPV(list, turn) {
  const pvBox = $('pvList');
  pvBox.innerHTML = '';
  if (!list || !list.length) return;
  const top = list[0];
  const knps = Math.round(top.nodes / Math.max(1, top.elapsed));
  $('engMeta').textContent = `深度 D${top.depth} · ${(top.nodes / 1000).toFixed(1)}k 节点 (${knps} kN/s)`;

  board.multiArrows = analysisMode ? list.map((item, idx) => ({
    from: item.from, to: item.to, remove: item.remove, rank: idx + 1, scoreText: formatEvalScore(item.score)
  })) : [];
  board.invalidate();

  const redScore = turn === 1 ? top.score : -top.score;
  setEvalBar(redScore);

  const badgeColors = ['#8E24AA', '#00897B', '#616161'];
  list.forEach((item, idx) => {
    const moveLabel = formatMoveStr(item);
    const pvLine = el('div', { className:'pv-seq' }, document.createTextNode('变例：'));
    item.pv.forEach((mv, ply) => {
      if (ply) pvLine.append(document.createTextNode(' → '));
      pvLine.append(el('span', { className:((turn + ply) % 2 === 1 ? 'pv-red' : 'pv-black'), textContent:formatMoveStr(mv) }));
    });
    const card = el('div', {
      className: 'pv-item',
      onmouseenter: () => { board.previewMove = analysisMode ? item : null; board.invalidate(); },
      onmouseleave: () => { board.previewMove = null; board.invalidate(); },
      onclick: () => {
        if (!board.locked && !board.game.over()) {
          if (item.to < 0 && item.remove >= 0 && board.game.removing) {
            board.play(item.remove, false);
            return;
          }
          if (item.from >= 0) board.game.selected = item.from;
          board.play(item.to, false);
          if (item.remove >= 0 && board.game.removing) {
            setTimeout(() => board.play(item.remove, false), 220);
          }
        }
      }
    },
      el('div', { className: 'pv-top' },
        el('span', { textContent: `#${idx + 1}  ${moveLabel}` }),
        el('span', { className: 'pv-badge', style: `background:${badgeColors[idx] || '#616161'}`, textContent: formatEvalScore(item.score) })
      ),
      pvLine
    );
    pvBox.append(card);
  });
}

function updateNotationTable() {
  const table = $('moveTable');
  table.innerHTML = '';
  const g = mainLineSave ? Game.deserialize(mainLineSave) : board.game;
  const turns = turnsOf(g);
  const currentStep = activeStep >= 0 ? activeStep : (mainLineSave ? branchOriginStep : g.steps());

  for (let i = 0; i < turns.length; i += 2) {
    const round = (i >> 1) + 1;
    table.append(el('div', { className: 'move-num', textContent: round + '.' }));

    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const t = turns[i + sideIdx];
      if (!t) { table.append(el('div')); continue; }
      const rev = reviewData && reviewData.items[i + sideIdx];
      let badge = '';
      let cls = 'move-cell ' + (t.turn === 1 ? 'side-r' : 'side-b');
      if (currentStep === t.afterStep) cls += ' current';

      if (rev && rev.tag) {
        if (rev.tag === '严重失误' || rev.tag === '错过胜机') badge = '<span class="tag-err">??</span>';
        else if (rev.tag === '失误') badge = '<span class="tag-err">?</span>';
        else if (rev.tag === '欠佳') badge = '<span class="tag-warn">?!</span>';
        else if (rev.tag === '最佳') badge = '<span class="tag-good">✓</span>';
      }

      const cell = el('div', {
        className: cls,
        innerHTML: `<span>${formatMoveStr(t)}</span>${badge}`,
        onclick: () => jumpToStep(t.afterStep)
      });
      table.append(cell);
    }
  }
  drawEvalChart();
}

function jumpToStep(stepIdx) {
  const base = mainLineSave ? Game.deserialize(mainLineSave) : board.game;
  if (stepIdx < 0 || stepIdx > base.steps()) return;
  stopAi();
  if (!mainLineSave) {
    mainLineSave = base.serialize();
    branchReturnSnapshot = mainLineSave;
  }
  SessionState.commit({ activeStep: stepIdx, branchOriginStep: stepIdx });
  board.game = base.frame(stepIdx);
  board.clearHint();
  board.multiArrows = [];
  board.previewMove = null;
  if (reviewData && reviewData.items) {
    const nextItem = reviewData.items.find(it => it.step === stepIdx);
    if (nextItem && nextItem.best && nextItem.tag !== '最佳') {
      board.hintFrom = nextItem.best.from;
      board.hintTo = nextItem.best.to;
      board.hintRemove = nextItem.best.remove;
    }
  }
  $('branchLabel').innerHTML = `<b>棋谱定位</b> · 第 ${stepIdx} 步`;
  $('branchBanner').hidden = true;
  const backToLive = $('notationReturnBtn'); if (backToLive) backToLive.hidden = false;
  updateNotationTable();
  board.invalidate();
  if (liveAnalyze) { multiKey = ''; runLiveMultiPV(); }
}

function exitBranch() {
  const restore=branchReturnSnapshot||mainLineSave;
  if(!restore){activeStep=-1;branchOriginStep=-1;$('branchBanner').hidden=true;refresh();return;}
  stopAi();
  board.game=Game.deserialize(restore);
  mainLineSave=null;
  branchReturnSnapshot=null;
  activeStep = -1;
  branchOriginStep = -1;
  $('branchBanner').hidden = true;
  const backToLive = $('notationReturnBtn'); if (backToLive) backToLive.hidden = true;
  board.clearHint();
  board.previewMove = null;
  refresh();
}

function runCurveReview(silent=false){
  const g=mainLineSave?Game.deserialize(mainLineSave):board.game;
  if(puzzle>=0||!g.steps()){if(!silent)toast(puzzle>=0?'残局不支持全盘曲线复盘':'走棋后将自动生成局势曲线');return;}
  const taskId=++reviewTaskId,gameGeneration=generation,sourceSave=g.serialize();
  if(reviewWorker)reviewWorker.cancel();
  $('reviewSummary').textContent='正在自动生成局势曲线…';
  reviewWorker=compute({type:'review',save:sourceSave},res=>{
    const current=mainLineSave?mainLineSave:board.game.serialize();
    if(taskId!==reviewTaskId||gameGeneration!==generation||current!==sourceSave)return;
    reviewWorker=null;reviewData=res;
    const errCount=res.items.filter(m=>m.tag==='严重失误'||m.tag==='失误'||m.tag==='错过胜机').length;
    $('reviewSummary').textContent='共 '+res.turns+' 回合 · '+errCount+' 处关键失误';
    updateNotationTable();
  },pct=>{if(taskId===reviewTaskId&&gameGeneration===generation)$('reviewSummary').textContent='正在自动生成局势曲线… '+pct+'%';});
}
function scheduleCurveReview(){
  if(board.editorMode||puzzle>=0)return;
  const source=mainLineSave||board.game.serialize();
  if(!board.game.steps()||source===reviewAutoKey)return;
  reviewAutoKey=source;
  if(curveTimer)clearTimeout(curveTimer);
  curveTimer=setTimeout(()=>{curveTimer=null;runCurveReview(true);},220);
}

function drawEvalChart(hoverIdx = -1) {
  const cv = $('evalChart');
  if (!cv || !cv.clientWidth) return;
  const ratio = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio);
  const g = cv.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);

  const mid = h / 2;
  g.strokeStyle = 'rgba(120,120,120,0.35)';
  g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();

  if (!reviewData || !reviewData.curve || reviewData.curve.length < 2) {
    g.fillStyle = 'rgba(120,120,120,0.65)';
    g.font = '11px sans-serif';
    g.textAlign = 'center';
    g.fillText('每一步自动生成局势曲线', w / 2, mid + 4);
    return;
  }

  const pts = reviewData.curve;
  const dx = w / (pts.length - 1);
  const toY = sc => mid - (mid - 7) * Math.tanh(sc / 260);

  g.beginPath();
  g.moveTo(0, mid);
  pts.forEach((p, i) => g.lineTo(i * dx, toY(p.redScore)));
  g.lineTo((pts.length - 1) * dx, mid);
  g.closePath();
  g.fillStyle = 'rgba(211, 47, 47, 0.20)';
  g.fill();

  g.beginPath();
  pts.forEach((p, i) => {
    const x = i * dx, y = toY(p.redScore);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  });
  g.strokeStyle = '#D84315';
  g.lineWidth = 2;
  g.stroke();

  const curStep = activeStep >= 0 ? activeStep : (mainLineSave ? branchOriginStep : board.game.steps());
  pts.forEach((p, i) => {
    const x = i * dx, y = toY(p.redScore);
    if (p.tag === '严重失误' || p.tag === '错过胜机') {
      g.fillStyle = '#D32F2F';
      g.beginPath(); g.arc(x, y, 3.6, 0, Math.PI * 2); g.fill();
    } else if (p.tag === '失误') {
      g.fillStyle = '#EF6C00';
      g.beginPath(); g.arc(x, y, 3.1, 0, Math.PI * 2); g.fill();
    }
    if (p.step === curStep) {
      g.strokeStyle = '#8E24AA';
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    if (i === hoverIdx) {
      g.strokeStyle = 'rgba(33,33,33,0.45)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
      g.fillStyle = '#212121';
      g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    }
  });
}
