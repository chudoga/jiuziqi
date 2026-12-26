const RESEARCH_ARCHIVES_KEY = 'researchArchives';
const RESEARCH_BRANCHES_KEY = 'researchBranches';

function readResearchList(key) {
  const value = store.get(key, []);
  return Array.isArray(value) ? value.filter(x => x && typeof x === 'object') : [];
}
function currentCompleteSave() {
  const session = SessionState.snapshot();
  return {
    format: 'jiuziqi-complete-save',
    formatVersion: 3,
    appVersion: '1.16.1',
    savedAt: new Date().toISOString(),
    ...session, bottomColor: board.bottomColor,
    researchMode: { ...researchMode },
    game: board.game.serialize(),
    mainLineSave, activeStep, branchOriginStep,
    playMillis, clock: Array.isArray(clock) ? clock.slice(0,3) : [0,0,0],
    assisted, recorded
  };
}
function applyCompleteSave(data) {
  if (!data || typeof data !== 'object' || data.format !== 'jiuziqi-complete-save' ||
      ![1,2,3].includes(Number(data.formatVersion)) || typeof data.game !== 'string') {
    throw new Error('完整存档格式或版本不受支持');
  }
  const restored = Game.deserialize(data.game);
  let restoredMain = null;
  if (typeof data.mainLineSave === 'string' && data.mainLineSave) {
    Game.deserialize(data.mainLineSave);
    restoredMain = data.mainLineSave;
  }
  stopAi();
  if(board.editorMode||researchMode.active)toggleEditor(false);puzzle=-1;board.game=restored;
  researchMode=data.researchMode&&data.researchMode.active&&['editing','analysis','play'].includes(data.researchMode.phase)?{active:true,phase:data.researchMode.phase}:{active:false,phase:'inactive'};
  board.editorMode=researchMode.active&&researchMode.phase==='editing';$('editorPanel').hidden=!researchMode.active;
  mode = Math.max(0, Math.min(MODES.length - 1, Number(data.mode) || 0));
  campaign = !!data.campaign && mode > 0;
  board.bottomColor = Number(data.bottomColor) === 2 ? 2 : 1;
  store.set('mode', mode); store.set('campaign', campaign); store.set('bottom', board.bottomColor);
  board.lastMove = -1;
  reset();
  mainLineSave = restoredMain;
  activeStep = Number.isInteger(data.activeStep) ? data.activeStep : -1;
  branchOriginStep = Number.isInteger(data.branchOriginStep) ? data.branchOriginStep : -1;
  playMillis = Number.isFinite(data.playMillis) && data.playMillis >= 0 ? data.playMillis : 0;
  clock = Array.isArray(data.clock) && data.clock.length >= 3 ? data.clock.slice(0,3).map(v => Math.max(0,Number(v)||0)) : [0,0,0];
  assisted=!!data.assisted;recorded=!!data.recorded;announced=restored.over();if(researchMode.active)syncResearchInputs();updateResearchDisplay();refresh();
}
function saveResearchArchive(name) {
  const list = readResearchList(RESEARCH_ARCHIVES_KEY);
  list.unshift({ id: 'a' + Date.now().toString(36), name: (name || '未命名研究局').trim().slice(0,60),
    savedAt: new Date().toISOString(), payload: currentCompleteSave() });
  store.set(RESEARCH_ARCHIVES_KEY, list.slice(0,20));
  toast('研究存档已保存');
}
function promptSaveResearchArchive() {
  const field = el('input', { type:'text', value:'研究局 ' + new Date().toLocaleString(), placeholder:'输入存档名称' });
  modal('保存研究存档', el('div', {}, el('p',{textContent:'保存当前棋局、完整历史、规则状态与研究主线信息。'}),field), [
    ['保存', () => saveResearchArchive(field.value), true], ['取消']
  ]);
}
function loadResearchArchive(record) {
  try { applyCompleteSave(record.payload); toast('研究存档已加载'); }
  catch (e) { toast('存档无法加载：' + e.message); }
}
function openArchiveManager() {
  const list = readResearchList(RESEARCH_ARCHIVES_KEY);
  const rows = list.length ? list.map((r,i) => el('button', {
    textContent: (i+1) + '. ' + (r.name || '未命名') + ' · ' + (r.savedAt || ''),
    onclick: () => modal(r.name || '研究存档', '选择对该存档执行的操作。', [
      ['加载', () => loadResearchArchive(r), true],
      ['删除', () => confirmBox('确定删除该研究存档吗？', () => {
        const now = readResearchList(RESEARCH_ARCHIVES_KEY); now.splice(i,1); store.set(RESEARCH_ARCHIVES_KEY,now); openArchiveManager();
      })],
      ['取消']
    ])
  })) : [el('p',{textContent:'还没有研究存档。可以先保存当前棋局。'})];
  modal('研究存档管理', el('div',{className:'list'}, ...rows), [
    ['保存当前局', promptSaveResearchArchive, true],
    ['导出完整存档', exportFullSave],
    ['导入完整存档', importFullSave],
    ['关闭']
  ]);
}
function exportFullSave() {
  const data = JSON.stringify(currentCompleteSave(), null, 2);
  const area = el('textarea',{value:data,rows:12,readOnly:true});
  const download = () => {
    try {
      const blob = new Blob([data],{type:'application/json;charset=utf-8'});
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'jiuziqi-1.16.1-save-' + new Date().toISOString().slice(0,10) + '.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
      toast('完整存档文件已导出');
    } catch (e) { toast('当前浏览器不支持文件下载，请复制存档文本'); }
  };
  modal('导出完整存档', el('div',{},el('p',{textContent:'该文件包含当前局面、历史记录、模式与研究主线。请妥善保存。'}),area), [
    ['复制文本', () => {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(data).then(() => toast('已复制完整存档'), () => { area.select(); document.execCommand('copy'); toast('已尝试复制'); });
      else { area.select(); document.execCommand('copy'); toast('已尝试复制'); }
    }, true],
    ['下载 JSON', download], ['关闭']
  ]);
}
function importFullSave() {
  const area = el('textarea',{rows:12,placeholder:'粘贴 jiuziqi-complete-save JSON 存档文本…'});
  modal('导入完整存档', el('div',{},el('p',{textContent:'导入会替换当前对局。建议先导出当前存档作为备份。'}),area), [
    ['验证并导入', () => {
      try { applyCompleteSave(JSON.parse(area.value)); toast('完整存档导入成功'); }
      catch (e) { toast('导入失败：' + (e && e.message ? e.message : '存档数据无效')); }
    }, true], ['取消']
  ]);
}
function saveResearchBranch() {
  const list = readResearchList(RESEARCH_BRANCHES_KEY);
  const field = el('input',{type:'text',value:'分支 ' + (list.length+1),placeholder:'输入分支名称'});
  modal('保存当前研究分支',el('div',{},el('p',{textContent:'保存当前推演局面，并保留其主线锚点（如有）。'}),field),[
    ['保存分支',() => {
      list.unshift({id:'b'+Date.now().toString(36),name:(field.value||'未命名分支').trim().slice(0,60),
        savedAt:new Date().toISOString(),save:board.game.serialize(),parentSave:mainLineSave,
        researchMode:{...researchMode},originStep:branchOriginStep,activeStep});
      store.set(RESEARCH_BRANCHES_KEY,list.slice(0,30));
      toast('研究分支已保存');
    },true],['取消']
  ]);
}
function manageResearchBranches() {
  const list = readResearchList(RESEARCH_BRANCHES_KEY);
  if (!list.length) { toast('尚无已保存的研究分支'); return; }
  const rows = list.map((r,i) => el('button',{textContent:(i+1)+'. '+(r.name||'未命名分支')+' · '+(r.savedAt||''),onclick:() => {
    modal(r.name||'研究分支','选择加载或删除该分支。',[
      ['加载',() => {
        try {
          const restored=Game.deserialize(r.save);
          if (r.parentSave) Game.deserialize(r.parentSave);
          stopAi(); board.game=restored; mainLineSave=r.parentSave||null;
          branchOriginStep=Number.isInteger(r.originStep)?r.originStep:-1;
          activeStep=Number.isInteger(r.activeStep)?r.activeStep:-1;
          puzzle=-1;researchMode=r.researchMode&&r.researchMode.active&&['editing','analysis','play'].includes(r.researchMode.phase)?{active:true,phase:r.researchMode.phase}:{active:false,phase:'inactive'};board.editorMode=researchMode.active&&researchMode.phase==='editing';$('editorPanel').hidden=!researchMode.active;if(researchMode.active)syncResearchInputs();updateResearchDisplay();announced=restored.over();
          board.lastMove=-1; refresh(); toast('研究分支已加载');
        } catch(e) { toast('该分支数据损坏'); }
      },true],
      ['删除',() => confirmBox('确定删除该研究分支吗？',() => {
        const now=readResearchList(RESEARCH_BRANCHES_KEY); now.splice(i,1); store.set(RESEARCH_BRANCHES_KEY,now); manageResearchBranches();
      })],['取消']
    ]);
  }}));
  modal('研究分支管理',el('div',{className:'list'},...rows),[['关闭']]);
}
