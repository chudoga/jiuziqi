'use strict';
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
