function syncResearchInputs(){updateEditorTurnButtons();updateResearchDisplay();}
function updateResearchDisplay(){
  const editing=researchMode.active&&researchMode.phase==='editing';
  $('researchBanner').hidden=!researchMode.active||editing;
  if(researchMode.active)$('researchSummary').textContent=researchMode.phase==='play'?'研究局对弈中':'研究局分析中';
}
function updateEditorTurnButtons(){
  const red=board.game.turn===1;
  $('edRedFirst').classList.toggle('selected',red);$('edBlackFirst').classList.toggle('selected',!red);
}
function relocateBoardStage(target, before) {
  if (!target || !board) return;
  board.stopAnimation(); board.cancelDrag();
  if (board.resizeObserver) board.resizeObserver.disconnect();
  if (before) target.insertBefore($('stage'), before); else target.append($('stage'));
  requestAnimationFrame(() => {
    if (board.resizeObserver) board.resizeObserver.observe($('board'));
    board.invalidate();
  });
}
function moveEditorWindow(open){
  const panel=$('editorPanel');
  if(open){
    relocateBoardStage($('editorStageSlot'));$('editorPanelSlot').append(panel);panel.hidden=false;
    $('editorVeil').hidden=false;editorWindowOpen=true;
  }else{
    $('editorVeil').hidden=true;panel.hidden=true;
    relocateBoardStage($('mainArea'),$('status2'));$('editorPanelPlaceholder').append(panel);
    editorWindowOpen=false;
  }
}
function updateEditorToolButtons(){
  document.querySelectorAll('#editorTools button').forEach(b=>b.classList.toggle('selected',b.dataset.tool==='auto'?(editorTool===1||editorTool===2):Number(b.dataset.tool)===editorTool));
}
function toggleEditor(open){
  if(open){
    if(editorWindowOpen)return;
    editorReturnMode=mode;editorReturnCampaign=campaign;editorReturnBottomColor=board.bottomColor;editorReturnPuzzle=puzzle;
    editorOriginalSave=board.game.serialize();editorReturnMainLineSave=mainLineSave;editorReturnBranchSnapshot=branchReturnSnapshot;editorReturnActiveStep=activeStep;editorReturnBranchOriginStep=branchOriginStep;editorReturnLastMove=board.lastMove;
    stopAi();board.stopAnimation();if(reviewWorker)reviewWorker.cancel();reviewWorker=null;reviewTaskId++;if(curveTimer)clearTimeout(curveTimer);curveTimer=null;reviewAutoKey='';
    mainLineSave=null;branchReturnSnapshot=null;activeStep=-1;branchOriginStep=-1;$('branchBanner').hidden=true;
    board.game=newGame();board.bottomColor=1;board.editorMode=true;board.locked=false;
    researchMode={active:false,phase:'inactive'};puzzle=-1;
    board.lastMove=-1;board.multiArrows=[];board.previewMove=null;board.clearHint();
    editorTool=1;updateEditorToolButtons();updateEditorTurnButtons();
    $('edValidation').textContent='红方先摆；放置后自动切换黑方。';$('edValidation').style.color='#2E7D32';
    moveEditorWindow(true);refresh();
  }else{
    if(!editorWindowOpen)return;
    board.editorMode=false;
    if(editorOriginalSave)board.game=Game.deserialize(editorOriginalSave);
    mode=editorReturnMode;campaign=editorReturnCampaign;board.bottomColor=editorReturnBottomColor;puzzle=editorReturnPuzzle;
    mainLineSave=editorReturnMainLineSave;branchReturnSnapshot=editorReturnBranchSnapshot;activeStep=editorReturnActiveStep;branchOriginStep=editorReturnBranchOriginStep;board.lastMove=editorReturnLastMove;$('branchBanner').hidden=!mainLineSave;
    researchMode={active:false,phase:'inactive'};editorOriginalSave=null;reviewAutoKey='';
    moveEditorWindow(false);refresh();
    if(document.body.dataset.page==='editor'){saveWorkspaceState();location.href='./analysis.html';}
  }
}
function completeEditor(){
  if(!validateEditorBoard())return;
  const save=board.game.serialize();
  board.editorMode=false;researchMode={active:false,phase:'inactive'};
  mode=editorReturnMode;campaign=editorReturnCampaign;board.bottomColor=editorReturnBottomColor;puzzle=-1;
  editorOriginalSave=null;editorReturnMainLineSave=editorReturnBranchSnapshot=null;editorReturnActiveStep=editorReturnBranchOriginStep=-1;moveEditorWindow(false);
  board.game=Game.deserialize(save);reset();refresh();
  if(document.body.dataset.page==='editor'){saveWorkspaceState();location.href='./analysis.html';}
}
function validateEditorBoard(){
  const g=board.game,msg=$('edValidation');g.history=[];g.positions=[g.key()];g.selected=-1;g.quiet=0;g.winner=0;g.draw=false;g.repeated=false;g.endReason=0;g.removing=false;
  const h1=g.inHand[1],h2=g.inHand[2],c1=g.captured[1],c2=g.captured[2],r=g.count(1),b=g.count(2);
  if(Math.abs(h1-h2)>1){msg.style.color='#D32F2F';msg.textContent='待摆棋子数量差距超过 1，不能完成摆棋。';return false;}
  if(r+h1+c1!==9||b+h2+c2!==9){msg.style.color='#D32F2F';msg.textContent='棋子数量不守恒：棋盘、棋盒和已被吃数量必须合计为每方 9 枚。';return false;}
  if(g.removing&&g.count(3-g.turn)===0){msg.style.color='#D32F2F';msg.textContent='当前吃子阶段没有可吃的对方棋子。';return false;}
  msg.style.color='#2E7D32';msg.textContent='局面合法，可以完成。';return true;
}
function setEditorTurn(color){board.game.turn=color;editorTool=color;updateEditorToolButtons();updateEditorTurnButtons();validateEditorBoard();board.invalidate();refresh();}
function editorEraseTray(color){
  const g=board.game;if(editorTool!==0){toast('请先选择擦除，再点击棋盒中的棋子');return;}
  if(g.inHand[color]<=0)return;
  const next=[0,g.inHand[1],g.inHand[2]];next[color]--;
  if(Math.abs(next[1]-next[2])>1){toast('擦除后双方待摆棋子数量差距不能超过 1');return;}
  g.inHand[color]--;g.captured[color]++;validateEditorBoard();board.invalidate();
}
function editorTapPoint(pt){
  const g=board.game,old=g.board[pt];
  if(editorTool===0){
    if(!old)return;
    const next=[0,g.inHand[1],g.inHand[2]];next[old]++;
    if(Math.abs(next[1]-next[2])>1){toast('擦除后双方待摆棋子数量差距不能超过 1');return;}
    if(next[old]+g.count(old)-1+g.captured[old]>9){toast('该方棋盒已满，无法擦除');return;}
    g.board[pt]=0;g.inHand[old]++;validateEditorBoard();board.invalidate();refresh();return;
  }
  const color=editorTool;
  if(old!==0){toast('该位置已有棋子，请先擦除');return;}
  if(g.inHand[color]<=0){toast((color===1?'红':'黑')+'方棋盒中没有可摆棋子');return;}
  const next=[0,g.inHand[1],g.inHand[2]];next[color]--;
  if(Math.abs(next[1]-next[2])>1){toast('放置后双方待摆棋子数量差距不能超过 1');return;}
  g.inHand[color]--;g.board[pt]=color;editorTool=3-color;g.turn=editorTool;updateEditorToolButtons();updateEditorTurnButtons();validateEditorBoard();board.invalidate();refresh();
}
function clearEditorBoard(){
  const g=board.game,next=[0,g.inHand[1]+g.count(1),g.inHand[2]+g.count(2)];
  if(Math.abs(next[1]-next[2])>1){toast('清空后双方待摆棋子数量差距超过 1，无法清空');return;}
  g.inHand[1]=next[1];g.inHand[2]=next[2];g.board.fill(0);editorTool=1;g.turn=1;updateEditorToolButtons();updateEditorTurnButtons();validateEditorBoard();board.invalidate();
}

function openFenDialog(action='both'){
  const fen=board.game.toFEN(),url=location.origin+location.pathname+'#fen='+encodeURIComponent(fen);
  const fenInput=el('input',{type:'text',value:fen}),linkInput=el('input',{type:'text',value:url,readOnly:true});
  const box=el('div',{style:'display:flex;flex-direction:column;gap:8px;font-size:13px;'},
    el('div',{textContent:'当前局面 FEN 字符串（新版保存已吃统计，兼容旧版格式）：'}),fenInput,
    el('div',{textContent:'可直接分享的局面链接：'}),linkInput);
  const actions=[];
  if(action!=='import')actions.push(['复制链接',()=>{
    if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>toast('已复制局面链接'),()=>{linkInput.select();document.execCommand('copy');toast('已复制');});
    else{linkInput.select();document.execCommand('copy');toast('已复制');}
  },true]);
  if(action!=='share')actions.push(['加载 FEN',()=>{
    try{
      const loaded=Game.fromFEN(fenInput.value),keepResearch=researchMode.active,wasEditing=board.editorMode;
      stopAi();if(liveAnalyze)toggleLiveAnalyze(false);puzzle=-1;campaign=false;mode=0;board.game=loaded;
      if(keepResearch){researchMode.phase=wasEditing?'editing':'analysis';board.editorMode=wasEditing;$('editorPanel').hidden=false;syncResearchInputs();}
      else if(wasEditing)toggleEditor(false);
      reset();refresh();toast('已成功加载 FEN 局面');
    }catch(e){toast('FEN 格式错误或子力超限');}
  }]);
  actions.push(['关闭']);
  modal(action==='share'?'分享当前局面':action==='import'?'导入局面':'FEN 导入与分享',box,actions);
}
