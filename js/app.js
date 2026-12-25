'use strict';
const LEVELS = ['菜鸟', '学徒', '高手', '专家', '大师'];
const MODES = ['双人对战', ...LEVELS.map(n => '人机·' + n)];
const TRACK_NAMES = ['开局', '交锋', '决胜', '胜利结算', '失败结算', '和棋结算'];
const THEMES = [
  { name: '木纹', background: '#FFF6E5', board: '#E8C48A', line: '#5B3A1E', tray: '#F1E4CC', active: '#FFD98A', text: '#3E2723' },
  { name: '深色', background: '#121212', board: '#263238', line: '#CFD8DC', tray: '#1C2529', active: '#455A64', text: '#ECEFF1' },
  { name: '护眼绿', background: '#E8F5E9', board: '#C5E1A5', line: '#33691E', tray: '#DCEDC8', active: '#FFF59D', text: '#1B5E20' },
];
const DEFAULTS = { mode: 0, campaign: false, unlocked: 1, cleared: false, sound: true, soundVol: 100, music: true,
  musicVol: 35, vibrate: true, theme: 0, bottom: 1, marks: true, coords: true, fly: true, guided: false,
  quietHalf: 50, timeLimit: 0, face: false, bar: true, threatWarn: false };

const memory = {};
const STORE_SCHEMA_VERSION = 2;
const store = {
  migrate() {
    let version = 0;
    try { version = Number(localStorage.getItem('jiuziqi.schemaVersion') || 0); } catch (e) {}
    if (version < 1) {
      for (const [key, value] of Object.entries(DEFAULTS)) {
        try { if (localStorage.getItem('jiuziqi.' + key) === null) localStorage.setItem('jiuziqi.' + key, JSON.stringify(value)); } catch (e) {}
      }
    }
    try { localStorage.setItem('jiuziqi.schemaVersion', String(STORE_SCHEMA_VERSION)); } catch (e) {}
  },
  get(key, fallback = DEFAULTS[key]) {
    let v = memory[key];
    if (v === undefined) {
      try { const raw = localStorage.getItem('jiuziqi.' + key); if (raw !== null) v = JSON.parse(raw); } catch (e) { v = undefined; }
    }
    return v === undefined ? fallback : v;
  },
  set(key, value) {
    memory[key] = value;
    try { localStorage.setItem('jiuziqi.' + key, JSON.stringify(value)); } catch (e) {}
  },
};
store.migrate();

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

class Board {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.game = new Game();
    this.bottomColor = 1;
    this.locked = false;
    this.interactive = opts.interactive !== false;
    this.listener = null;
    this.lastMove = -1; this.winner = 0;
    this.hintFrom = this.hintTo = this.hintRemove = -1;
    this.multiArrows = [];
    this.previewMove = null;
    this.hoverPoint = -1;
    this.anim = null;
    this.captureAnim = null;
    this.shakeUntil = 0;
    this.banner = null; this.bannerUntil = 0;
    this.source = NONE; this.dragging = false;
    this.frame = 0;
    this.editorMode = false;
    this.onEditorTap = null;
    this.onEditorTrayTap = null;
    this.returning = null;

    if (this.interactive) {
      canvas.addEventListener('pointerdown', e => this.down(e));
      canvas.addEventListener('pointermove', e => this.move(e));
      canvas.addEventListener('pointerup', e => this.up(e));
      canvas.addEventListener('pointercancel', () => this.cancelDrag());
      canvas.addEventListener('pointerleave', () => { this.hoverPoint = -1; this.invalidate(); });
    }
    if (window.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(() => this.invalidate());
      this.resizeObserver.observe(canvas);
    } else {
      this.resizeFallback = () => this.invalidate();
      window.addEventListener('resize', this.resizeFallback);
    }
  }

  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
  }

  layout(){const w=this.canvas.clientWidth,h=this.canvas.clientHeight;this.wide=w>h*1.05;const rail=store.get('bar')&&!editorWindowOpen?22:0,availableW=Math.max(1,w-rail),scale=editorWindowOpen?1:.92,align=store.get('boardAlign','center');if(this.wide){const c=this.cell=Math.min(availableW/9.2,h/7)*scale,free=Math.max(0,availableW-c*9.2),x0=rail+free*(align==='left'?0:align==='right'?1:.5);this.left=x0+c*1.6;this.top=(h-c*6)/2;this.bottomTray=x0+c*.5;this.topTray=x0+c*8.7;}else{const c=this.cell=Math.min(availableW/7,h/9.2)*scale,y0=(h-c*9.2)/2,freeX=Math.max(0,availableW-c*7);this.left=rail+c/2+freeX*(align==='left'?0:align==='right'?1:.5);this.topTray=y0+c*.5;this.top=y0+c*1.6;this.bottomTray=y0+c*8.7;}}
  x(i) { return this.left + this.cell * gridOf(i)[0]; }
  y(i) { return this.top + this.cell * gridOf(i)[1]; }
  trayLine(color) { return color === this.bottomColor ? this.bottomTray : this.topTray; }
  trayX(color, k) { return this.wide ? this.trayLine(color) : this.left - this.cell / 2 + this.cell * 7 / 9 * (k + .5); }
  trayY(color, k) { return this.wide ? this.top - this.cell / 2 + this.cell * 7 / 9 * (k + .5) : this.trayLine(color); }
  trayRect(color) { const t=this.trayLine(color),c=this.cell;return this.wide?[t-c/2,this.top-c/2,c,c*7]:[this.left-c/2,t-c/2,c*7,c]; }
  traySlotAt(px,py){const c=this.cell;for(let color=1;color<=2;color++)for(let k=0;k<this.game.inHand[color];k++){const x=this.trayX(color,k),y=this.trayY(color,k);if(Math.hypot(px-x,py-y)<=c*.42)return color;}return 0;}
  returnPiecesToTray(done){this.layout();const counts=[0,this.game.inHand[1],this.game.inHand[2]],items=[];for(let color=1;color<=2;color++)for(let i=0;i<24;i++)if(this.game.board[i]===color){const k=counts[color]++;items.push({color,x:this.x(i),y:this.y(i),tx:this.trayX(color,k),ty:this.trayY(color,k)});}if(!items.length){done();return;}this.returning={items,start:performance.now(),duration:480,done};this.invalidate();}

  animateMove(from, to) { this.anim = { from, to, start: performance.now() }; this.invalidate(); }
  animateCapture(idx, color) {
    this.captureAnim = { idx, color, start: performance.now() };
    this.shakeUntil = performance.now() + 85;
    this.invalidate();
  }
  stopAnimation() { const done=this.returning&&this.returning.done;this.anim=null;this.captureAnim=null;this.returning=null;this.shakeUntil=0;this.invalidate();if(done)done(); }
  clearHint() { this.hintFrom = this.hintTo = this.hintRemove = -1; this.invalidate(); }
  showBanner(text) { this.banner = text; this.bannerUntil = performance.now() + 1500; this.invalidate(); }

  rounded(rect, r, fill) {
    const g = this.g, [x, y, w, h] = rect;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.fillStyle = fill; g.fill();
  }
  dot(x, y, r, color) {
    const g = this.g;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = color; g.fill();
  }
  ring(x, y, r, color, width) {
    const g = this.g;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.strokeStyle = color; g.lineWidth = width; g.stroke();
  }
  line(x1, y1, x2, y2, color, width) {
    const g = this.g;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.stroke();
  }
  text(t, x, y, size, color) {
    const g = this.g;
    g.font = '600 ' + size + 'px sans-serif'; g.textAlign = 'center'; g.fillStyle = color; g.fillText(t, x, y);
  }
  piece(px, py, color, alpha = 1, scale = 1) {
    const g = this.g, c = this.cell, r = c * .35 * scale;
    g.save();
    g.globalAlpha = alpha;
    this.dot(px + c / 28, py + c / 16, r, 'rgba(0,0,0,.28)');
    const grad = g.createRadialGradient(px - r * .3, py - r * .3, r * .1, px, py, r);
    if (color === 1) { grad.addColorStop(0, '#FF5252'); grad.addColorStop(1, '#B71C1C'); }
    else { grad.addColorStop(0, '#666666'); grad.addColorStop(1, '#111111'); }
    g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fillStyle = grad; g.fill();

    const light = color === 1 ? '#FFCDD2' : '#BDBDBD';
    this.ring(px, py, r * .92, light, c / 24);
    if (!store.get('marks')) { this.ring(px, py, r * .6, light, c / 24); g.restore(); return; }
    g.fillStyle = 'rgba(255,255,255,0.92)';
    if (color === 1) {
      g.beginPath();
      g.moveTo(px, py - r * .52); g.lineTo(px + r * .46, py + r * .32); g.lineTo(px - r * .46, py + r * .32);
      g.closePath(); g.fill();
    } else g.fillRect(px - r * .35, py - r * .35, r * .7, r * .7);
    g.restore();
  }

  arrow(sx, sy, ex, ey, color = 'rgba(142,36,170,.88)', widthFactor = 11) {
    const c = this.cell, a = Math.atan2(ey - sy, ex - sx);
    const tx = ex - Math.cos(a) * c * .42, ty = ey - Math.sin(a) * c * .42;
    this.line(sx, sy, tx, ty, color, c / widthFactor);
    for (const side of [-1, 1])
      this.line(tx, ty, tx - Math.cos(a + side * .52) * c * .28, ty - Math.sin(a + side * .52) * c * .28, color, c / widthFactor);
  }
  label(px, py, t, bg = '#8E24AA') {
    const c = this.cell, bx = px + c * .32, by = py - c * .32;
    this.dot(bx, by, c * .19, bg);
    this.text(t, bx, by + c * .09, c * .24, '#FFF');
  }

  draw() {
    const cv = this.canvas, w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const ratio = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * ratio) || cv.height !== Math.round(h * ratio)) {
      cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio);
    }
    const g = this.g = cv.getContext('2d');
    g.save();
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    this.layout();
    const game = this.game, c = this.cell, themeIdx = store.get('theme'), theme = THEMES[themeIdx], now = performance.now();
    let again = false;

    if (now < this.shakeUntil) {
      g.translate((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
      again = true;
    }

    const boardFill = (themeIdx === 0 && woodPattern) ? woodPattern : theme.board;
    this.rounded([this.left - c / 2, this.top - c / 2, c * 7, c * 7], c / 4, boardFill);
    if(!editorWindowOpen){g.save();g.textAlign='center';g.textBaseline='middle';g.font='600 '+Math.max(12,c*.34)+'px system-ui,sans-serif';g.shadowColor='rgba(255,255,255,.42)';g.shadowBlur=1;g.shadowOffsetX=-1;g.shadowOffsetY=-1;g.fillStyle=themeIdx===1?'rgba(207,216,220,.12)':'rgba(91,58,30,.20)';g.fillText('九 子 棋',this.left+c*3,this.top+c*3);g.restore();}
    const bar=document.getElementById('bar');if(bar){const showBar=!editorWindowOpen&&store.get('bar')&&puzzle<0;bar.hidden=!showBar;if(showBar){bar.style.left=Math.max(0,this.left-c/2-13)+'px';bar.style.top=(this.top-c/2)+'px';bar.style.height=(c*7)+'px';}}

    for (let color = 1; color <= 2; color++) {
      this.rounded(this.trayRect(color), c / 4, game.turn === color && !game.over() ? theme.active : theme.tray);
      let n = game.inHand[color];
      if (this.dragging && this.source === FROM_TRAY && color === game.turn) n--;
      for (let k = 0; k < n; k++) this.piece(this.trayX(color, k), this.trayY(color, k), color);
    }

    for (const m of MILLS) this.line(this.x(m[0]), this.y(m[0]), this.x(m[2]), this.y(m[2]), theme.line, c / 18);
    for (let i = 0; i < 24; i++) this.dot(this.x(i), this.y(i), c * .1, theme.line);
    if (store.get('coords'))
      for (let k = 0; k < 7; k++) {
        this.text('abcdefg'[k], this.left + c * k, this.top + c * 6.42, c * .2, theme.line);
        this.text(String(7 - k), this.left - c * .42, this.top + c * k + c * .07, c * .2, theme.line);
      }

    // 对方成三威胁点预警
    if (store.get('threatWarn') && !game.over() && !game.removing && !this.editorMode) {
      const threats = game.threatPoints(3 - game.turn);
      for (const pt of threats) {
        this.ring(this.x(pt), this.y(pt), c * .26, 'rgba(211, 47, 47, 0.55)', c / 15);
      }
    }

    if (game.removing) {
      g.globalAlpha = (120 + 135 * Math.abs(Math.sin(Date.now() / 220))) / 255;
      for (const m of MILLS)
        if (m.every(p => game.board[p] === game.turn) && (this.lastMove < 0 || m.includes(this.lastMove)))
          this.line(this.x(m[0]), this.y(m[0]), this.x(m[2]), this.y(m[2]), '#FFC107', c / 4);
      g.globalAlpha = 1;
      again = true;
    }

    const flying = this.anim && now - this.anim.start < 280 ? this.anim : (this.anim = null);
    for (let i = 0; i < 24; i++) {
      const x = this.x(i), y = this.y(i);
      if (!this.returning && game.board[i] && !(this.dragging && this.source === i) && !(flying && flying.to === i))
        this.piece(x, y, game.board[i]);
      if (i === this.lastMove && game.board[i]) this.ring(x, y, c * .11, '#FFEB3B', c / 13);
      if (this.locked || game.over() || this.editorMode) continue;
      if (game.removing && game.canRemove(i)) this.ring(x, y, c * .43, '#FF5252', c / 11);
      else if (game.selected === i) this.ring(x, y, c * .43, '#FF8F00', c / 11);
      else if (game.selected >= 0 && game.canMove(game.selected, i)) this.ring(x, y, c * .28, '#2E7D32', c / 12);
    }

    if(this.returning){const t=Math.min(1,(now-this.returning.start)/this.returning.duration),ease=1-Math.pow(1-t,3);for(const item of this.returning.items)this.piece(item.x+(item.tx-item.x)*ease,item.y+(item.ty-item.y)*ease,item.color,1,1-.18*ease);if(t<1)again=true;else{const done=this.returning.done;this.returning=null;requestAnimationFrame(()=>done());}}
    if (this.hoverPoint >= 0 && !this.locked && !game.over() && !this.dragging && !this.editorMode) {
      const hp = this.hoverPoint;
      if (!game.removing && game.board[hp] === 0 && (game.inHand[game.turn] > 0 || (game.selected >= 0 && game.canMove(game.selected, hp)))) {
        this.piece(this.x(hp), this.y(hp), game.turn, 0.36);
      }
    }

    if (this.captureAnim) {
      const dt = (now - this.captureAnim.start) / 260;
      if (dt < 1) {
        this.piece(this.x(this.captureAnim.idx), this.y(this.captureAnim.idx) - dt * c * .35, this.captureAnim.color, 1 - dt, 1 - dt * .4);
        again = true;
      } else this.captureAnim = null;
    }

    if (analysisMode && this.multiArrows.length && !game.over() && !this.editorMode) {
      const palette = [
        { line: 'rgba(142, 36, 170, 0.90)', badge: '#8E24AA', w: 10 },
        { line: 'rgba(0, 137, 123, 0.72)', badge: '#00897B', w: 14 },
        { line: 'rgba(117, 117, 117, 0.62)', badge: '#616161', w: 16 }
      ];
      for (let idx = this.multiArrows.length - 1; idx >= 0; idx--) {
        const item = this.multiArrows[idx], st = palette[idx] || palette[2];
        if (item.to >= 0) {
          const sx = item.from >= 0 ? this.x(item.from) : this.trayX(game.turn, 0);
          const sy = item.from >= 0 ? this.y(item.from) : this.trayY(game.turn, 0);
          this.arrow(sx, sy, this.x(item.to), this.y(item.to), st.line, st.w);
          this.label(this.x(item.to), this.y(item.to), String(idx + 1), st.badge);
        }
        if (item.remove >= 0) {
          const r = c * .22, hx = this.x(item.remove), hy = this.y(item.remove);
          this.line(hx - r, hy - r, hx + r, hy + r, st.badge, c / 11);
          this.line(hx - r, hy + r, hx + r, hy - r, st.badge, c / 11);
        }
      }
    }

    if (analysisMode && this.previewMove && !game.over()) {
      const pm = this.previewMove;
      if (pm.from >= 0) this.ring(this.x(pm.from), this.y(pm.from), c * .45, '#8E24AA', c / 10);
      if (pm.to >= 0) this.piece(this.x(pm.to), this.y(pm.to), game.turn, 0.58);
      if (pm.remove >= 0) this.ring(this.x(pm.remove), this.y(pm.remove), c * .46, '#D32F2F', c / 9);
    }

    const purple = '#8E24AA';
    if (this.hintFrom >= 0) this.ring(this.x(this.hintFrom), this.y(this.hintFrom), c * .46, purple, c / 14);
    if (this.hintTo >= 0) {
      this.ring(this.x(this.hintTo), this.y(this.hintTo), c * .46, purple, c / 14);
      if (!game.over()) {
        const sx = this.hintFrom >= 0 ? this.x(this.hintFrom) : this.trayX(game.turn, 0);
        const sy = this.hintFrom >= 0 ? this.y(this.hintFrom) : this.trayY(game.turn, 0);
        this.arrow(sx, sy, this.x(this.hintTo), this.y(this.hintTo));
        this.label(this.x(this.hintTo), this.y(this.hintTo), '1');
      }
    }
    if (this.hintRemove >= 0) {
      const r = c * .25, hx = this.x(this.hintRemove), hy = this.y(this.hintRemove);
      this.label(hx, hy - c * .02, this.hintTo >= 0 ? '2' : '1');
      this.line(hx - r, hy - r, hx + r, hy + r, purple, c / 10);
      this.line(hx - r, hy + r, hx + r, hy - r, purple, c / 10);
    }

    if (this.winner) {
      if (Math.floor(Date.now() / 350) % 2 === 0)
        for (let i = 0; i < 24; i++)
          if (game.board[i] === this.winner) this.ring(this.x(i), this.y(i), c * .42, '#FFC107', c / 9);
      again = true;
    }
    if (flying && game.board[flying.to]) {
      const color = game.board[flying.to], t = Math.min(1, (now - flying.start) / 280);
      const sx = flying.from >= 0 ? this.x(flying.from) : this.trayX(color, game.inHand[color]);
      const sy = flying.from >= 0 ? this.y(flying.from) : this.trayY(color, game.inHand[color]);
      this.piece(sx + (this.x(flying.to) - sx) * t, sy + (this.y(flying.to) - sy) * t, color);
      again = true;
    }
    if (this.banner) {
      if (now < this.bannerUntil) {
        const cx = this.left + c * 3, cy = this.top + c * 3;
        this.rounded([cx - c * 1.5, cy - c * .6, c * 3, c * 1.2], c * .3, 'rgba(33,33,33,.87)');
        this.text(this.banner, cx, cy + c * .25, c * .7, '#FFD54F');
        again = true;
      } else this.banner = null;
    }
    if (this.dragging) this.piece(this.dragX, this.dragY - c * .3, game.turn);
    g.restore();
    if (again && cv.isConnected) this.invalidate();
  }

  pointAt(px, py) {
    let best = NONE, dist = this.cell * .65;
    for (let i = 0; i < 24; i++) {
      const d = Math.hypot(px - this.x(i), py - this.y(i));
      if (d < dist) { dist = d; best = i; }
    }
    return best;
  }
  dragSource(px, py) {
    const game = this.game;
    if (game.removing || this.editorMode) return NONE;
    if (game.inHand[game.turn] > 0) {
      const [x, y, w, h] = this.trayRect(game.turn);
      return px >= x && px <= x + w && py >= y && py <= y + h ? FROM_TRAY : NONE;
    }
    const i = this.pointAt(px, py);
    return i >= 0 && game.board[i] === game.turn ? i : NONE;
  }
  cancelDrag() { this.dragging = false; this.pressed = false; this.source = NONE; this.invalidate(); }
  where(e) { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(e) {
    if (e.button > 0 || this.pressed) return;
    this.layout();
    const [px, py] = this.where(e);
    if(this.editorMode){const trayColor=this.traySlotAt(px,py);if(trayColor&&this.onEditorTrayTap){this.onEditorTrayTap(trayColor);return;}const pt=this.pointAt(px,py);if(pt>=0&&this.onEditorTap)this.onEditorTap(pt);return;}
    if(this.returning)return;
    if (this.locked || this.game.over()) return;
    this.pressed = true; this.pointer = e.pointerId;
    this.downX = px; this.downY = py; this.dragging = false;
    this.source = this.dragSource(px, py);
    try { this.canvas.setPointerCapture(e.pointerId); } catch (x) {}
  }
  move(e) {
    const [px, py] = this.where(e);
    this.layout();
    const pt = this.pointAt(px, py);
    if (pt !== this.hoverPoint) {
      this.hoverPoint = pt;
      this.canvas.style.cursor = pt >= 0 ? 'pointer' : 'default';
      this.invalidate();
    }
    if (!this.pressed || e.pointerId !== this.pointer) return;
    if (this.source !== NONE && !this.dragging && Math.hypot(px - this.downX, py - this.downY) > 8) {
      this.dragging = true;
      if (this.source >= 0) this.game.selected = this.source;
    }
    if (this.dragging) { this.dragX = px; this.dragY = py; this.invalidate(); }
  }
  up(e) {
    if (!this.pressed || e.pointerId !== this.pointer) return;
    const [px, py] = this.where(e), was = this.dragging;
    this.cancelDrag();
    if (this.locked || this.game.over()) return;
    const i = this.pointAt(px, was ? py - this.cell * .3 : py);
    if (i >= 0 && !(was && this.game.selected === i)) this.play(i, was);
  }
  play(i, dragged) {
    const game = this.game, wasRemoving = game.removing, color = game.turn, filled = game.count(color);
    const targetColor = game.board[i];
    const from = !wasRemoving && game.inHand[color] === 0 ? game.selected : -1;
    if (!game.tap(i)) return;
    if (wasRemoving && targetColor) this.animateCapture(i, targetColor);
    const placed = !wasRemoving && game.board[i] === color &&
      (game.count(color) > filled || (from >= 0 && game.board[from] === 0));
    if (placed) {
      this.lastMove = i;
      if (!dragged) this.animateMove(from, i);
    }
    this.invalidate();
    if (this.listener) this.listener(placed, wasRemoving);
  }
}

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

let workerURL = null;
function compute(job, done, progress) {
  let dead = false, worker = null;
  const local = () => setTimeout(() => { if (!dead) done(runJob(job)); }, 40);
  try {
    if (!workerURL) {
      const source = document.getElementById('core').textContent +
        '\nonmessage = e => postMessage({ result: runJob(e.data, p => postMessage({ progress: p })) });';
      workerURL = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    }
    worker = new Worker(workerURL);
    worker.onmessage = e => {
      if ('progress' in e.data) { if (!dead && progress) progress(e.data.progress); return; }
      worker.terminate();
      if (!dead) done(e.data.result);
    };
    worker.onerror = e => { e.preventDefault(); worker.terminate(); if (!dead) local(); };
    worker.postMessage(job);
  } catch (e) { local(); }
  return { cancel() { dead = true; if (worker) worker.terminate(); } };
}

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

const SessionState = {
  snapshot() {
    return { mode, campaign, puzzle, aiSide, aiMask, activeStep, mainLineSave, branchOriginStep,
      researchMode: { ...researchMode }, gamePageActive, editorWindowOpen };
  },
  commit(patch = {}) {
    for (const key of ['mode','campaign','puzzle','aiSide','aiMask','activeStep','mainLineSave','branchOriginStep','researchMode','gamePageActive','editorWindowOpen']) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        if (key === 'researchMode') researchMode = { ...patch[key] };
        else if (key === 'gamePageActive' || key === 'editorWindowOpen' || key === 'campaign') {
          if (key === 'campaign') campaign = !!patch[key];
          else if (key === 'gamePageActive') gamePageActive = !!patch[key];
          else editorWindowOpen = !!patch[key];
        } else if (key === 'mode') mode = patch[key];
        else if (key === 'puzzle') puzzle = patch[key];
        else if (key === 'aiSide') aiSide = patch[key];
        else if (key === 'aiMask') aiMask = patch[key];
        else if (key === 'activeStep') activeStep = patch[key];
        else if (key === 'mainLineSave') mainLineSave = patch[key];
        else if (key === 'branchOriginStep') branchOriginStep = patch[key];
      }
    }
    store.set('mode', mode); store.set('campaign', campaign);
    return this.snapshot();
  }
};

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
  if (location.hash.startsWith('#fen=')) {
    try {
      const fen = decodeURIComponent(location.hash.slice(5));
      board.game = Game.fromFEN(fen);
      mode = 0;
      campaign = false;
      toast('已从分享链接加载局面');
      history.replaceState(null, '', location.pathname + location.search);
      return;
    } catch (e) {
      toast('分享链接中的 FEN 格式无效');
    }
  }
  assisted = store.get('assisted', false);
  playMillis = store.get('playMillis', 0);
  const text = store.get('game', null);
  if (!text) return;
  try {
    board.game = Game.deserialize(text);
    board.lastMove = store.get('lastMove', -1);
    recorded = store.get('recorded', false);
    clock = store.get('clock', [0, 0, 0]);
    announced = board.game.over();
  } catch (e) { board.game = newGame(); }
}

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
  }
}
function completeEditor(){
  if(!validateEditorBoard())return;
  const save=board.game.serialize();
  board.editorMode=false;researchMode={active:false,phase:'inactive'};
  mode=editorReturnMode;campaign=editorReturnCampaign;board.bottomColor=editorReturnBottomColor;puzzle=-1;
  editorOriginalSave=null;editorReturnMainLineSave=editorReturnBranchSnapshot=null;editorReturnActiveStep=editorReturnBranchOriginStep=-1;moveEditorWindow(false);
  board.game=Game.deserialize(save);reset();refresh();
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

function applyLayoutSettings(){const align=store.get('boardAlign','center'),showChart=store.get('showChart',true),showEngine=store.get('showEngine',true),showNotation=store.get('showNotation',true);setPanelSwitch('layoutEngineToggle',showEngine);setPanelSwitch('layoutChartToggle',showChart);setPanelSwitch('layoutNotationToggle',showNotation);document.querySelectorAll('[data-board-align]').forEach(b=>b.classList.toggle('selected',b.dataset.boardAlign===align));$('chartSection').hidden=!showChart;$('notationSection').hidden=!showNotation;$('pane-engine').hidden=!showEngine;if(!showEngine&&liveAnalyze)toggleLiveAnalyze(false);if(board)board.invalidate();drawEvalChart();}
function setPanelSwitch(id,on){const b=$(id);if(!b)return;b.setAttribute('aria-checked',String(!!on));b.title=on?'点击关闭':'点击开启';}
function togglePanel(key){store.set(key,!store.get(key,true));applyLayoutSettings();}
function switchTab(tabName){$('panelWrap').classList.remove('collapsed');$('analysisPanelBtn').classList.toggle('active',tabName==='analysis'||tabName==='control');drawEvalChart();}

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

  $('status').textContent=s;if(gamePageActive)$('playStatus').textContent=s;updateResearchDisplay();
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
    $('status').textContent = side(g.turn) + '成三!';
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
    $('status').textContent = '解题中…';
    const removing = g.removing;
    const job = { type: 'puzzle', kind: removing ? 'removal' : 'move', ...masks(), left: PUZZLES[puzzle][2] - g.turnsBy(1) };
    hinter = compute(job, found => {
      if (gen !== generation) return;
      board.clearHint();
      if (found < 0) { toast('这样下去无法按步数取胜,请点“重开”'); refresh(); return; }
      if (removing) board.hintRemove = found;
      else { board.hintFrom = moveFrom(found); board.hintTo = moveTo(found); board.hintRemove = moveRemoved(found); }
      board.invalidate();
      $('status').textContent = removing ? '提示:吃掉打叉的子' : '提示:按箭头走' + (board.hintRemove >= 0 ? ',再吃掉打叉的子' : '');
    });
    return;
  }
  if (mode !== 0 && !mainLineSave) assisted = true;
  $('status').textContent = '大师引擎分析中…';
  const removing = g.removing, flying = g.flying(g.turn);
  hinter = compute({ type: 'ai', save: g.serialize(), level: 4, timeScale: .6 }, m => {
    if (gen !== generation) return;
    board.clearHint();
    if (!m) return;
    board.hintFrom = m.from; board.hintTo = m.to; board.hintRemove = m.remove;
    board.invalidate();
    $('status').textContent = removing ? '提示:吃掉打叉的子'
      : '提示:① ' + (m.from < 0 ? '落子到箭头处' : flying ? '沿箭头飞子' : '沿箭头走子') +
        (m.remove >= 0 ? ' ② 成三,吃掉打叉的子' : '');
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

const PUZZLE_ORDER = PUZZLES.map((p, i) => i).sort((a, b) => PUZZLES[a][2] - PUZZLES[b][2] || a - b);
const puzzleNo = i => PUZZLE_ORDER.indexOf(i) + 1;

function puzzleMenu() {
  if (board.editorMode) toggleEditor(false);
  let dialog;
  const list = el('div', { className: 'list' });
  for (const [title, steps] of [['初级 · 2 步', 2], ['中级 · 3 步', 3], ['高级 · 4 步', 4]]) {
    list.append(el('h3', { textContent: title }));
    PUZZLES.forEach((p, i) => {
      if (p[2] !== steps) return;
      list.append(el('button', {
        textContent: '第 ' + puzzleNo(i) + ' 题' + (store.get('puzzle' + i, false) ? ' ✓' : ''),
        className: i === puzzle ? 'checked' : '',
        onclick: () => { dialog.close(); startPuzzle(i); },
      }));
    });
  }
  dialog = modal('题库 · 残局挑战(红方先走)', list, [...(puzzle >= 0 ? [['退出残局', exitPuzzle]] : []), ['取消']]);
}


function drawPuzzlePreview(canvas,index){
 const g=canvas.getContext('2d'),w=canvas.width=240,h=190;g.clearRect(0,0,w,h);g.strokeStyle='#8D6E63';g.lineWidth=2;
 const pts=[];for(let r=0;r<3;r++)for(let k=0;k<8;k++){const a=k*Math.PI/4-Math.PI/2,rad=[.44,.29,.14][r];pts.push([w/2+Math.cos(a)*w*rad,h/2+Math.sin(a)*h*rad]);}
 for(let r=0;r<3;r++){const q=pts.slice(r*8,r*8+8);g.beginPath();g.moveTo(...q[0]);for(let i=1;i<8;i++)g.lineTo(...q[i]);g.closePath();g.stroke();}
 for(let k=1;k<8;k+=2){g.beginPath();g.moveTo(...pts[k]);g.lineTo(...pts[8+k]);g.lineTo(...pts[16+k]);g.stroke();}
 const p=PUZZLES[index];for(let i=0;i<24;i++){const c=(p[0]>>i)&1?1:(p[1]>>i)&1?2:0;if(!c)continue;const [x,y]=pts[i];g.beginPath();g.arc(x,y,8,0,Math.PI*2);g.fillStyle=c===1?'#C62828':'#292929';g.fill();g.strokeStyle='#fff9';g.lineWidth=1.4;g.stroke();}
}
function openPuzzlePage(){
 if(board.editorMode)toggleEditor(false);$('app').hidden=true;$('playPage').hidden=true;$('puzzlePage').hidden=false;
 const host=$('puzzleCards');host.innerHTML='';
 for(const [label,steps] of [['初级 · 2 步',2],['中级 · 3 步',3],['高级 · 4 步',4]]){
  const section=document.createElement('section');section.className='puzzle-level';const heading=document.createElement('h2');heading.textContent=label;section.append(heading);
  const grid=document.createElement('div');grid.className='puzzle-level-grid';
  PUZZLES.forEach((p,i)=>{if(p[2]!==steps)return;const card=document.createElement('article');card.className='puzzle-card';const title=document.createElement('b');title.textContent='第 '+puzzleNo(i)+' 题'+(store.get('puzzle'+i,false)?' ✓':'');const canvas=document.createElement('canvas');canvas.className='puzzle-preview';const info=document.createElement('span');info.textContent='红方先走 · '+steps+' 步取胜';const start=document.createElement('button');start.textContent='开始挑战';start.onclick=()=>{$('puzzlePage').hidden=true;$('app').hidden=false;startPuzzle(i);};card.append(title,canvas,info,start);grid.append(card);drawPuzzlePreview(canvas,i);});
  section.append(grid);host.append(section);
 }
 $('puzzleProgress').textContent=PUZZLES.reduce((n,_,i)=>n+(store.get('puzzle'+i,false)?1:0),0)+' / '+PUZZLES.length+' 已完成';
}

function startPuzzle(index) {
  if (!Number.isInteger(index) || index < 0 || index >= PUZZLES.length) { toast('题目编号无效'); return; }
  if (puzzle < 0) saveGame();
  stopAi();
  SessionState.commit({ puzzle: index, mode: 0, campaign: false, aiSide: 0, aiMask: 0, activeStep: -1, mainLineSave: null, branchOriginStep: -1 });
  board.game = createPuzzle(index);
  board.bottomColor = 1;
  reset();
  refresh();
}

function exitPuzzle() {
  stopAi();
  SessionState.commit({ puzzle: -1 });
  board.bottomColor = store.get('bottom');
  board.game = newGame();
  reset();
  loadGame();
  refresh();
}

function askRestart(){if(puzzle>=0)restart();else confirmBox('确定开始新局吗？',restart);}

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

const TIMES = [[0, '不限时'], [300, '每方 5 分钟'], [600, '每方 10 分钟']];
function chooseTime() {
  choices('限时对局(超时判负)', TIMES.map(([v, n]) => [n, v === store.get('timeLimit')]), i => {
    store.set('timeLimit', TIMES[i][0]);
    if (puzzle < 0 && !board.game.steps()) { board.game.timeLimit = TIMES[i][0]; refresh(); }
    else toast('限时从下一局生效');
  });
}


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
    appVersion: '1.16',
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
      a.href = url; a.download = 'jiuziqi-1.16-save-' + new Date().toISOString().slice(0,10) + '.json';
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

function openMenu() {
  let dialog;
  const item = (label, action) => el('button', { textContent: label, onclick: () => { dialog.close(); action(); } });
  dialog = modal('菜单', el('div', { className: 'grid' },
    item('悔棋', undo),item('提示', hint),
    item('棋谱库', puzzleMenu),
    item('摆棋', () => toggleEditor(true)),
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
  ['4/4 飞子与专业分析', '只剩 3 子时可飞到任意空点。1.16 提供实时 Multi-PV 分析、局势评估曲线与棋谱复盘。'],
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
  modal('规则与功能说明 (v1.16)', '1. 红方先手,双方轮流落子,每人 9 枚。三子沿直线相连为“成三”,可吃掉对方非成三保护的一子。\n\n' +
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
function openPlayPage(){$('playPage').hidden=false;$('playSetup').hidden=false;$('playGame').hidden=true;selectPlayKind('ai');}
function selectPlayKind(kind){playKind=kind;$('playKindAI').classList.toggle('selected',kind==='ai');$('playKindLocal').classList.toggle('selected',kind==='local');$('aiSetupOptions').hidden=kind!=='ai';$('localSetupOptions').hidden=kind!=='local';}
function startPlayGame(){stopAi();SessionState.commit({puzzle:-1,campaign:false,mainLineSave:null,activeStep:-1,branchOriginStep:-1});board.game=newGame();board.lastMove=-1;board.bottomColor=1;if(playKind==='ai'){mode=playDifficulty;const human=playColor==='random'?(Math.random()<.5?1:2):playColor==='red'?1:2;aiSide=3-human;aiMask=1<<(aiSide-1);board.bottomColor=human;$('playTitle').textContent='人机对弈 · '+LEVELS[mode-1];}else{mode=0;aiSide=0;aiMask=0;board.bottomColor=1;$('playTitle').textContent='本地双人';}SessionState.commit({mode,campaign:false,aiSide,aiMask,gamePageActive:true});store.set('bottom',board.bottomColor);reset();$('playSetup').hidden=true;$('playGame').hidden=false;relocateBoardStage($('playBoardSlot'));$('playNotationSlot').append($('notationSection'));$('notationSection').hidden=false;$('playNotationPanel').hidden=false;playNotationVisible=true;$('playNotationToggle').textContent='隐藏';$('playPage').hidden=false;$('openingOverlay').hidden=false;setTimeout(()=>{$('openingOverlay').hidden=true;board.invalidate();refresh();},1450);}
function returnHomeFromPlay(){if(mainLineSave)exitBranch();if(gamePageActive){stopAi();SessionState.commit({gamePageActive:false,mode:0,aiSide:0,aiMask:0,campaign:false});relocateBoardStage($('mainArea'),$('status2'));$('analysisSide').insertBefore($('notationSection'),$('chartSection'));board.invalidate();applyLayoutSettings();}$('playPage').hidden=true;$('openingOverlay').hidden=true;$('analysisPanelBtn').classList.add('active');refresh();}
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

  $('puzzlePageBack').onclick=()=>{$('puzzlePage').hidden=true;$('app').hidden=false;};
  $('analysisPanelBtn').onclick=()=>{returnHomeFromPlay();$('puzzlePage').hidden=true;$('app').hidden=false;$('analysisPanelBtn').classList.add('active');};$('modeBtn').onclick=openPlayPage;$('puzzleBtn').onclick=openPuzzlePage;$('pendingBtn').onclick=openMenu;$('settingsBtn').onclick=settings;$('aiRedBtn').onclick=()=>setMasterAiColor(1);$('aiBlackBtn').onclick=()=>setMasterAiColor(2);$('flipBtn').onclick=swapColors;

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

  $('openEditorBtn').onclick=()=>{if(!gamePageActive)toggleEditor(true);else toast('请先返回分析主页再摆局');};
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
      saveGame();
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
  window.addEventListener('pagehide', () => { tick(); saveGame(); });
  loadGame();
  if((location.protocol==='https:'||location.protocol==='http:')&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
  setInterval(runClock, 200);
  applyTheme();
  applyMusic();
  toggleLiveAnalyze(true);
  refresh();
  const requestedView = new URLSearchParams(location.search).get('view');
  if (requestedView === 'play') openPlayPage();
  else if (requestedView === 'puzzles') openPuzzlePage();
  else if (requestedView === 'editor') toggleEditor(true);
  else if (requestedView === 'analysis') toggleAnalysisMode(true);
  if (false && !store.get('guided')) {
    store.set('guided', true);
    tutorial(0);
  }
}

boot();
