'use strict';
const MILLS = [];
for (let r = 0; r < 3; r++)
  for (let k = 0; k < 8; k += 2) MILLS.push([r * 8 + k, r * 8 + k + 1, r * 8 + (k + 2) % 8]);
for (let k = 1; k < 8; k += 2) MILLS.push([k, 8 + k, 16 + k]);

function adjacent(a, b) {
  const ra = a >> 3, ka = a % 8, rb = b >> 3, kb = b % 8;
  if (ra === rb) return (ka + 1) % 8 === kb || (kb + 1) % 8 === ka;
  return ka === kb && ka % 2 === 1 && Math.abs(ra - rb) === 1;
}

class Game {
  constructor() {
    this.board = new Array(24).fill(0);
    this.inHand = [0, 9, 9];
    this.captured = [0, 0, 0]; // -1 表示已吃数量未知
    this.turn = 1; this.winner = 0; this.quiet = 0;
    this.removing = false; this.draw = false; this.repeated = false;
    this.selected = -1;
    this.flyAllowed = true;
    this.endReason = 0;
    this.quietLimit = 100;
    this.timeLimit = 0;
    this.history = [];
    this.positions = [this.key()];
  }
  key() { return '' + this.turn + this.inHand[1] + this.inHand[2] + this.board.join(''); }
  seen(key) { let n = 0; for (const k of this.positions) if (k === key) n++; return n; }
  steps() { return this.history.length; }
  count(p) { let c = 0; for (const v of this.board) if (v === p) c++; return c; }
  inMill(i) {
    const p = this.board[i], b = this.board;
    return p !== 0 && MILLS.some(m => m.includes(i) && b[m[0]] === p && b[m[1]] === p && b[m[2]] === p);
  }
  canRemove(i) {
    const opp = 3 - this.turn;
    if (this.board[i] !== opp) return false;
    if (!this.inMill(i)) return true;
    for (let j = 0; j < 24; j++) if (this.board[j] === opp && !this.inMill(j)) return false;
    return true;
  }
  flying(p) { return this.flyAllowed && this.inHand[p] === 0 && this.count(p) === 3; }
  canMove(from, to) {
    return this.board[from] === this.turn && this.board[to] === 0 && (this.flying(this.turn) || adjacent(from, to));
  }
  over() { return this.winner !== 0 || this.draw; }
  hasMove(p) {
    if (this.inHand[p] > 0 || this.flying(p)) return this.count(0) > 0;
    for (let a = 0; a < 24; a++)
      if (this.board[a] === p)
        for (let b = 0; b < 24; b++) if (this.board[b] === 0 && adjacent(a, b)) return true;
    return false;
  }
  threatPoints(byColor) {
    const threats = new Set();
    if (this.over()) return threats;
    const empty = [];
    for (let i = 0; i < 24; i++) if (this.board[i] === 0) empty.push(i);
    if (this.inHand[byColor] > 0 || this.flying(byColor)) {
      for (const e of empty) {
        this.board[e] = byColor;
        if (this.inMill(e)) threats.add(e);
        this.board[e] = 0;
      }
    } else {
      for (let from = 0; from < 24; from++) {
        if (this.board[from] !== byColor) continue;
        for (const to of empty) {
          if (!adjacent(from, to)) continue;
          this.board[from] = 0; this.board[to] = byColor;
          if (this.inMill(to)) threats.add(to);
          this.board[to] = 0; this.board[from] = byColor;
        }
      }
    }
    return threats;
  }
  tap(i) {
    if (this.over() || i < 0 || i >= 24) return false;
    if (this.removing) {
      if (!this.canRemove(i)) return false;
      this.save(); const victim=this.board[i]; if(this.captured[victim]>=0)this.captured[victim]++; this.board[i]=0;this.removing=false;this.quiet=0;this.endTurn();
      return true;
    }
    if (this.inHand[this.turn] > 0) {
      if (this.board[i] !== 0) return false;
      this.save(); this.board[i] = this.turn; this.inHand[this.turn]--; this.afterPut(i);
      return true;
    }
    if (this.board[i] === this.turn) { this.selected = this.selected === i ? -1 : i; return true; }
    if (this.selected >= 0 && this.canMove(this.selected, i)) {
      this.save(); this.board[this.selected] = 0; this.board[i] = this.turn; this.selected = -1;
      this.quiet++; this.afterPut(i);
      return true;
    }
    return false;
  }
  afterPut(i) {
    if (this.inMill(i) && this.count(3 - this.turn) > 0) this.removing = true;
    else this.endTurn();
  }
  endTurn() {
    const opp = 3 - this.turn;
    if (this.inHand[opp] === 0 && (this.count(opp) < 3 || !this.hasMove(opp))) { this.winner = this.turn; return; }
    this.turn = opp;
    const key = this.key();
    this.positions.push(key);
    if (this.seen(key) >= 3) { this.draw = true; this.repeated = true; }
    if (this.quiet >= this.drawLimit()) this.draw = true;
  }
  threeVsThree() { return this.inHand[1] === 0 && this.inHand[2] === 0 && this.count(1) === 3 && this.count(2) === 3; }
  drawLimit() { return this.threeVsThree() ? 20 : this.quietLimit; }
  pliesLeft() { return this.drawLimit() - this.quiet; }
  drawReason() {
    if (this.endReason === 2) return '双方同意';
    if (this.repeated) return '局面重复 3 次';
    return this.threeVsThree() ? '3 对 3 限步' : '无吃子限步';
  }
  timeout(loser) {
    if (this.over()) return;
    this.save(); this.winner = 3 - loser; this.endReason = 3; this.removing = false; this.selected = -1;
  }
  copyRules(from) { this.flyAllowed = from.flyAllowed; this.quietLimit = from.quietLimit; this.timeLimit = from.timeLimit; }
  resign(loser) {
    if (this.over()) return;
    this.save(); this.winner = 3 - loser; this.endReason = 1; this.removing = false; this.selected = -1;
  }
  agreeDraw() {
    if (this.over()) return;
    this.save(); this.draw = true; this.endReason = 2; this.removing = false; this.selected = -1;
  }
  turnsBy(p) { let n = 0; for (const s of this.history) if (s[26] === p && s[29] === 0) n++; return n; }
  hasHistoryFor(p) { return this.history.some(s => s[26] === p); }
  snapshot() {
    return this.board.concat([this.inHand[1],this.inHand[2],this.turn,this.winner,this.quiet,this.removing?1:0,this.draw?1:0,this.positions.length,this.repeated?1:0,this.captured[1],this.captured[2]]);
  }
  save() { this.history.push(this.snapshot()); }
  restore(s) {
    this.board = s.slice(0, 24);
    this.inHand = [0, s[24], s[25]];
    this.turn = s[26]; this.winner = s[27]; this.quiet = s[28];
    this.removing=s[29]===1;this.draw=s[30]===1;this.repeated=s[32]===1;this.captured=s.length>=35?[0,s[33],s[34]]:[0,-1,-1];this.selected=-1;this.endReason=0;
  }
  undo() {
    if (!this.history.length) return false;
    const s = this.history.pop();
    this.restore(s);
    this.positions.length = Math.min(this.positions.length, s[31]);
    return true;
  }
  frame(i) {
    const g = new Game();
    g.restore(i < this.history.length ? this.history[i] : this.snapshot());
    g.copyRules(this);
    if (i >= this.history.length) g.endReason = this.endReason;
    return g;
  }
  toFEN() {
    const b = this.board.map(v => v === 1 ? 'r' : v === 2 ? 'b' : '.').join('');
    return `${b}_${this.inHand[1]}_${this.inHand[2]}_${this.turn}_${this.removing?1:0}_${this.flyAllowed?1:0}_${this.captured[1]<0?"?":this.captured[1]}_${this.captured[2]<0?"?":this.captured[2]}`;
  }
  static fromFEN(fen) {
    if (typeof fen !== 'string') throw new Error('FEN 必须是文本');
    const clean = fen.trim().replace(/^#?fen=/i, '');
    const parts = clean.split('_');
    if(parts.length!==6&&parts.length!==8)throw new Error('FEN 字段数量错误：应为 6 项或 8 项');
    const [b,h1s,h2s,turns,removingS,flyS,c1s,c2s]=parts;
    if (!/^[rb.]{24}$/.test(b)) throw new Error('棋盘字段必须恰好包含 24 个 r、b 或 .');
    if (!/^[0-9]$/.test(h1s) || !/^[0-9]$/.test(h2s)) throw new Error('备用棋子数量必须是 0 到 9 的整数');
    if (turns !== '1' && turns !== '2') throw new Error('行棋方字段只能是 1 或 2');
    if (removingS !== '0' && removingS !== '1') throw new Error('吃子阶段字段只能是 0 或 1');
    if (flyS !== '0' && flyS !== '1') throw new Error('飞子规则字段只能是 0 或 1');
    const g = new Game();
    for (let i = 0; i < 24; i++) g.board[i] = b[i] === 'r' ? 1 : b[i] === 'b' ? 2 : 0;
    const h1 = Number(h1s), h2 = Number(h2s);
    if (g.count(1) + h1 > 9 || g.count(2) + h2 > 9) throw new Error('棋子总数超过每方 9 枚的上限');
    if(Math.abs(h1-h2)>1)throw new Error('双方待摆棋子数量差距最多只能为 1');g.inHand=[0,h1,h2];
    if(parts.length===8){if(!/^(?:[0-9]|\?)$/.test(c1s)||!/^(?:[0-9]|\?)$/.test(c2s))throw new Error('已被吃棋子数量格式错误');g.captured=[0,c1s==='?'?-1:Number(c1s),c2s==='?'?-1:Number(c2s)];for(const color of [1,2])if(g.captured[color]>=0&&g.count(color)+g.inHand[color]+g.captured[color]!==9)throw new Error('棋子总数不守恒');}
    else g.captured=[0,g.count(1)+h1===9?0:-1,g.count(2)+h2===9?0:-1];
    g.turn=Number(turns);
    g.removing = removingS === '1';
    g.flyAllowed = flyS === '1';
    if (g.removing) {
      if (g.count(3 - g.turn) === 0) throw new Error('吃子阶段没有可吃的对方棋子');
      if (!Array.from({length:24}, (_,i) => i).some(i => g.canRemove(i))) throw new Error('吃子阶段不存在合法吃子目标');
    } else if (g.inHand[g.turn] === 0 && (g.count(g.turn) < 3 || !g.hasMove(g.turn))) {
      g.winner = 3 - g.turn;
    }
    g.positions = [g.key()];
    return g;
  }
  serialize() {
    return this.snapshot().join(',') + '|' + this.positions.join(';') + '|' +
      this.history.map(s => s.join(',')).join(';') + '|' + (this.flyAllowed ? 1 : 0) + ',' + this.endReason + ',' +
      this.quietLimit + ',' + this.timeLimit;
  }
  static deserialize(text) {
    const part = text.split('|'), g = new Game();
    const split = t => {
      const a = t.split(',').map(Number);
      if(![33,35].includes(a.length)||a.some(v=>!Number.isInteger(v)))throw new Error('bad save');
      return a;
    };
    g.restore(split(part[0]));
    g.positions = part[1].split(';').filter(x => x);
    g.history = part[2].split(';').filter(x => x).map(split);
    if (part.length > 3) {
      const extra = part[3].split(',');
      g.flyAllowed = extra[0] !== '0';
      g.endReason = Number(extra[1]);
      if (extra.length > 3) { g.quietLimit = Number(extra[2]); g.timeLimit = Number(extra[3]); }
    }
    return g;
  }
}

// 1.15：统一校验旧版与新版存档，阻止损坏数据进入棋局状态。
const deserializeV110 = Game.deserialize;
Game.deserialize = function(text) {
  if (typeof text !== 'string' || text.length > 2000000) throw new Error('存档为空或超过安全长度');
  const g = deserializeV110.call(this, text);
  const validSide = v => Number.isInteger(v) && v >= 0 && v <= 2;
  if (!Array.isArray(g.board) || g.board.length !== 24 || !g.board.every(validSide)) throw new Error('棋盘数据损坏');
  if(![g.inHand[1],g.inHand[2]].every(v=>Number.isInteger(v)&&v>=0&&v<=9))throw new Error('备用棋子数据损坏');if(![g.captured[1],g.captured[2]].every(v=>Number.isInteger(v)&&v>=-1&&v<=9))throw new Error('已吃棋子数据损坏');
  if (![1,2].includes(g.turn) || !Number.isInteger(g.quiet) || g.quiet < 0) throw new Error('行棋状态数据损坏');
  if (g.history.length > 10000 || g.positions.length > 10000) throw new Error('历史记录超过允许范围');
  // 兼容 1.10：旧版重复局面列表没有登记初始局面；迁移时同步修正快照中的历史长度。
  const first = g.history.length ? g.history[0] : g.snapshot();
  const initialKey = '' + first[26] + first[24] + first[25] + first.slice(0,24).join('');
  if (!g.positions.includes(initialKey)) {
    g.positions.unshift(initialKey);
    for (const snap of g.history) snap[31] = Number(snap[31] || 0) + 1;
  }
  for (const snap of g.history) {
    if(!Array.isArray(snap)||![33,35].includes(snap.length)||!snap.slice(0,24).every(validSide)||
        ![1,2].includes(snap[26]) || !Number.isInteger(snap[24]) || !Number.isInteger(snap[25]) ||
        snap[24]<0||snap[24]>9||snap[25]<0||snap[25]>9||(snap.length>=35&&!snap.slice(33,35).every(v=>Number.isInteger(v)&&v>=-1&&v<=9)))throw new Error('历史快照损坏');
  }
  if (g.positions.some(k => typeof k !== 'string' || !/^\d{3}[012]{24}$/.test(k))) throw new Error('重复局面记录损坏');
  if (!Number.isFinite(g.quietLimit) || g.quietLimit < 1 || g.quietLimit > 1000) g.quietLimit = 100;
  if (!Number.isFinite(g.timeLimit) || g.timeLimit < 0 || g.timeLimit > 86400) g.timeLimit = 0;
  return g;
};

const RING = [[0,0],[1,0],[2,0],[2,1],[2,2],[1,2],[0,2],[0,1]];
function gridOf(i) {
  const r = i >> 3;
  return [r + RING[i % 8][0] * (3 - r), r + RING[i % 8][1] * (3 - r)];
}
function pointName(i) {
  if (i < 0 || i >= 24) return '';
  const [c, row] = gridOf(i);
  return String.fromCharCode(97 + c) + (7 - row);
}
function formatMoveStr(m) {
  if (!m) return '';
  if (m.to < 0 && m.remove >= 0) return 'x' + pointName(m.remove);
  return (m.from >= 0 ? pointName(m.from) + '-' : '') + pointName(m.to) + (m.remove >= 0 ? 'x' + pointName(m.remove) : '');
}
function notation(game) {
  const out = [];
  for (let s = 0; s < game.steps(); s++) {
    const a = game.frame(s), b = game.frame(s + 1), side = a.turn === 1 ? '红' : '黑';
    let from = -1, to = -1, taken = -1;
    for (let i = 0; i < 24; i++) {
      if (a.board[i] === b.board[i]) continue;
      if (b.board[i] === a.turn) to = i;
      else if (a.board[i] === a.turn) from = i;
      else if (a.board[i] !== 0) taken = i;
    }
    if (taken >= 0 && out.length) out[out.length - 1] += ' x' + pointName(taken);
    else if (to >= 0) out.push(side + ' ' + (from >= 0 ? pointName(from) + '-' : '') + pointName(to));
    else if (b.winner) out.push((b.winner === 1 ? '黑' : '红') + (b.endReason === 3 ? ' 超时' : ' 认输'));
    else if (b.draw) out.push('和棋(双方同意)');
  }
  if (game.draw && game.endReason !== 2 && out.length) out.push('和棋(' + game.drawReason() + ')');
  return out;
}

const WIN = 1000000, MAX_PLY = 64, MAX_MOVES = 600, ALL = 0xFFFFFF;
const LINE = MILLS.map(m => (1 << m[0]) | (1 << m[1]) | (1 << m[2]));
const LINE_A = new Int32Array(24), LINE_B = new Int32Array(24), ADJ = new Int32Array(24);
for (let p = 0; p < 24; p++) {
  const at = LINE.filter(l => l & (1 << p));
  LINE_A[p] = at[0]; LINE_B[p] = at[1];
  for (let q = 0; q < 24; q++) if (adjacent(p, q)) ADJ[p] |= 1 << q;
}
function bits(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0F0F0F0F, 0x01010101) >>> 24;
}
const low = x => 31 - Math.clz32(x & -x);
const closes = (mask, p) => (mask & LINE_A[p]) === LINE_A[p] || (mask & LINE_B[p]) === LINE_B[p];
function removable(opp) {
  let used = 0;
  for (let i = 0; i < 16; i++) if ((opp & LINE[i]) === LINE[i]) used |= LINE[i];
  const free = opp & ~used;
  return free !== 0 ? free : opp;
}
const encode = (from, to, remove) => (from + 1) | ((to + 1) << 5) | ((remove + 1) << 10);
const moveFrom = m => (m & 31) - 1;
const moveTo = m => ((m >> 5) & 31) - 1;
const moveRemoved = m => ((m >> 10) & 31) - 1;

function generate(own, opp, hand, out, canFly) {
  let n = 0, targets = -1;
  const empty = ALL & ~(own | opp);
  const add = (from, to, mill) => {
    if (!mill) { out[n++] = encode(from, to, -1); return; }
    if (targets < 0) targets = removable(opp);
    if (targets === 0) out[n++] = encode(from, to, -1);
    for (let r = targets; r !== 0; r &= r - 1) out[n++] = encode(from, to, low(r));
  };
  if (hand > 0) {
    for (let e = empty; e !== 0; e &= e - 1) {
      const to = low(e);
      add(-1, to, closes(own | (1 << to), to));
    }
    return n;
  }
  const fly = canFly && bits(own) === 3;
  for (let o = own; o !== 0; o &= o - 1) {
    const from = low(o);
    for (let e = fly ? empty : empty & ADJ[from]; e !== 0; e &= e - 1) {
      const to = low(e);
      add(from, to, closes((own ^ (1 << from)) | (1 << to), to));
    }
  }
  return n;
}

const PUZZLES = [
  [76424, 86, 2], [2132292, 24632, 2], [32875, 5308928, 2], [10490018, 57408, 2],
  [2637868, 4227264, 3], [3162528, 8650772, 3], [2361388, 69762, 3], [2108488, 557076, 3],
  [7622656, 525329, 3], [6915, 8519716, 3], [2229888, 5832704, 4], [1122307, 14712832, 4],
  [147457, 262408, 2], [8388680, 8832, 2], [17472, 294913, 2], [10244, 648, 2],
  [8409088, 139280, 2], [7897089, 131144, 2], [3178496, 4195330, 3], [10559760, 1054728, 3],
  [1573376, 4456452, 3], [4729345, 475136, 3], [6834368, 70160, 4], [4998168, 8552576, 4],
  [8414978, 4227208, 4], [1769482, 12599328, 4], [4867208, 2097191, 4], [2130785, 1049610, 4],
  [8396312, 74016, 4], [5515408, 2097249, 4]];

function createPuzzle(index) {
  const g = new Game();
  g.inHand = [0, 0, 0];
  for (let i = 0; i < 24; i++) {
    if ((PUZZLES[index][0] >> i) & 1) g.board[i] = 1;
    if ((PUZZLES[index][1] >> i) & 1) g.board[i] = 2;
  }
  return g;
}

class Solver {
  constructor() { this.memo = new Map(); this.buffer = new Int32Array(MAX_MOVES); }
  moves(own, opp) {
    const n = generate(own, opp, 0, this.buffer, true);
    return this.buffer.slice(0, n);
  }
  static moved(own, m) { return (own & ~(1 << moveFrom(m))) | (1 << moveTo(m)); }
  static taken(opp, m) { const r = moveRemoved(m); return r >= 0 ? opp & ~(1 << r) : opp; }
  wonAfter(own, opp, left) {
    if (bits(opp) < 3) return true;
    const replies = this.moves(opp, own);
    if (!replies.length) return true;
    if (left <= 0) return false;
    for (const r of replies) {
      const defender = Solver.moved(opp, r), attacker = Solver.taken(own, r);
      if (bits(attacker) < 3 || !this.canWin(attacker, defender, left)) return false;
    }
    return true;
  }
  canWin(own, opp, n) {
    if (n <= 0) return false;
    const key = own + ',' + opp + ',' + n;
    let known = this.memo.get(key);
    if (known === undefined) { known = this.winningMove(own, opp, n) >= 0; this.memo.set(key, known); }
    return known;
  }
  winningMove(own, opp, n) {
    const list = this.moves(own, opp);
    for (let pass = 0; pass < 2; pass++)
      for (const m of list)
        if ((moveRemoved(m) >= 0) === (pass === 0) && this.wonAfter(Solver.moved(own, m), Solver.taken(opp, m), n - 1))
          return m;
    return -1;
  }
  winningRemoval(own, opp, left) {
    const targets = removable(opp);
    for (let i = 0; i < 24; i++)
      if ((targets >> i) & 1 && this.wonAfter(own, opp & ~(1 << i), left)) return i;
    return -1;
  }
  defend(defender, attacker, left) {
    let best = -1, bestScore = -1;
    for (const m of this.moves(defender, attacker)) {
      const d = Solver.moved(defender, m), a = Solver.taken(attacker, m);
      let score = 1000;
      if (bits(a) >= 3)
        for (let n = 1; n <= left; n++) if (this.canWin(a, d, n)) { score = n; break; }
      score = score * 10 + (moveRemoved(m) >= 0 ? 1 : 0);
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }
}

const STOP = {};

function shuffle(a, n) {
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1)), t = a[i];
    a[i] = a[j]; a[j] = t;
  }
}

class Engine {
  constructor(maxDepth, flying) {
    this.maxDepth = maxDepth || MAX_PLY - 9;
    this.flying = flying;
    const slots = 1 << (this.maxDepth < 10 ? 16 : 20);
    this.tt = new Int32Array(slots * 4);
    this.ttMeta = new Uint8Array(slots);
    this.ttMove = new Uint32Array(slots);
    this.mask = slots - 1;
    this.moves = []; this.ranks = []; this.killers = [];
    for (let i = 0; i < MAX_PLY; i++) {
      this.moves.push(new Int32Array(MAX_MOVES)); this.ranks.push(new Float64Array(MAX_MOVES));
      this.killers.push([0, 0]);
    }
    this.history = new Float64Array(1 << 10);
    this.pathLo = new Int32Array(MAX_PLY); this.pathHi = new Int32Array(MAX_PLY);
    this.nodes = 0; this.depthReached = 0;
  }

  evaluate(own, opp, oh, ph) {
    const mine = bits(own) + oh, theirs = bits(opp) + ph;
    let score = 120 * (mine - theirs);
    const placing = oh > 0 || ph > 0;
    const millValue = placing ? 10 : 22, twoValue = placing ? 8 : 12;
    const empty = ALL & ~(own | opp);
    let myTwo = 0, opTwo = 0, myFork = 0, opFork = 0, myReady = 0, opReady = 0, myMills = 0, opMills = 0;
    const myFly = this.flying && oh === 0 && mine === 3, opFly = this.flying && ph === 0 && theirs === 3;
    for (let i = 0; i < 16; i++) {
      const l = LINE[i], a = own & l, b = opp & l;
      if (a === l) { score += millValue; myMills |= l; }
      else if (b === l) { score -= millValue; opMills |= l; }
      else if (b === 0 && bits(a) === 2) {
        const gap = l & empty;
        if (myTwo & gap) myFork++;
        myTwo |= gap;
        const p = low(gap);
        if (oh > 0 || myFly || (ADJ[p] & own & ~l)) myReady++;
        score += twoValue;
      } else if (a === 0 && bits(b) === 2) {
        const gap = l & empty;
        if (opTwo & gap) opFork++;
        opTwo |= gap;
        const p = low(gap);
        if (ph > 0 || opFly || (ADJ[p] & opp & ~l)) opReady++;
        score -= twoValue;
      }
    }
    score += 30 * Math.min(1, myReady) + 8 * Math.max(0, myReady - 1);
    score -= 14 * Math.min(1, opReady) + 26 * Math.max(0, opReady - 1);
    score += 20 * myFork - 20 * opFork;
    if (!placing) {
      let myMob = 0, opMob = 0, myStuck = 0, opStuck = 0;
      for (let o = own; o !== 0; o &= o - 1) { const c = bits(ADJ[low(o)] & empty); myMob += c; if (!c) myStuck++; }
      for (let o = opp; o !== 0; o &= o - 1) { const c = bits(ADJ[low(o)] & empty); opMob += c; if (!c) opStuck++; }
      if (!myFly) score += 6 * myMob - 9 * myStuck;
      if (!opFly) score -= 6 * opMob - 9 * opStuck;
      for (let o = own & myMills; o !== 0; o &= o - 1) if (ADJ[low(o)] & empty) score += 7;
      for (let o = opp & opMills; o !== 0; o &= o - 1) if (ADJ[low(o)] & empty) score -= 7;
    } else {
      for (let o = own; o !== 0; o &= o - 1) score += 12 * bits(ADJ[low(o)] & empty);
      for (let o = opp; o !== 0; o &= o - 1) score -= 12 * bits(ADJ[low(o)] & empty);
    }
    return score;
  }

  extractPV(own, opp, oh, ph, maxLen = 6) {
    const pv = [];
    let co = own, cp = opp, coh = oh, cph = ph;
    const seen = new Set();
    const legalBuf = new Int32Array(MAX_MOVES);
    for (let step = 0; step < maxLen; step++) {
      if (coh === 0 && bits(co) < 3) break;
      const lo = co | (coh << 24), hi = cp | (cph << 24);
      const k = lo + ',' + hi;
      if (seen.has(k)) break;
      seen.add(k);
      let h = Math.imul(lo, 0x9E3779B1) ^ Math.imul(hi, 0x85EBCA77);
      h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 13;
      const slot = (h & this.mask) * 4;
      if (this.tt[slot] !== lo || this.tt[slot + 1] !== hi || this.ttMeta[slot >> 2] === 0) break;
      const m = this.ttMove[slot >> 2];
      if (!m) break;
      // 校验 TT 着法是否在当前盘面合法，避免哈希槽冲突产生非法变例
      const nLegal = generate(co, cp, coh, legalBuf, this.flying);
      let isLegal = false;
      for (let i = 0; i < nLegal; i++) if (legalBuf[i] === m) { isLegal = true; break; }
      if (!isLegal) break;
      const f = moveFrom(m), t = moveTo(m), r = moveRemoved(m);
      pv.push({ from: f, to: t, remove: r });
      if (f >= 0) co &= ~(1 << f); else coh--;
      if (t >= 0) co |= 1 << t;
      if (r >= 0) cp &= ~(1 << r);
      [co, cp] = [cp, co];
      [coh, cph] = [cph, coh];
    }
    return pv;
  }

  think(own, opp, oh, ph, removing, past, millis, quiet = 0, limit = 100) {
    const res = this.thinkMulti(own, opp, oh, ph, removing, past, millis, quiet, limit, 1);
    return res.length ? encode(res[0].from, res[0].to, res[0].remove) : -1;
  }

  thinkMulti(own, opp, oh, ph, removing, past, millis, quiet = 0, limit = 100, multiPV = 3, onProgress = null) {
    this.limit = limit; this.score = 0;
    this.deadline = Date.now() + millis;
    const startTime = Date.now();
    const root = new Int32Array(MAX_MOVES);
    let n = 0;
    if (removing) {
      for (let r = removable(opp); r !== 0; r &= r - 1) root[n++] = encode(-1, -1, low(r));
    } else n = generate(own, opp, oh, root, this.flying);
    if (n === 0) return [];
    shuffle(root, n);
    for (let i = 0, k = 0; i < n; i++)
      if (moveRemoved(root[i]) >= 0) { const t = root[i]; root[i] = root[k]; root[k++] = t; }

    const kCount = Math.min(multiPV, n);
    let bestList = [];

    try {
      for (let depth = 1; depth <= this.maxDepth; depth++) {
        const currentIter = [];
        const excluded = new Set();

        for (let pvIdx = 0; pvIdx < kCount; pvIdx++) {
          let alpha = -2 * WIN, foundIdx = -1;
          for (let i = 0; i < n; i++) {
            const m = root[i];
            if (excluded.has(m)) continue;
            const f = moveFrom(m), t = moveTo(m), r = moveRemoved(m);
            let no = own, np = opp, nh = oh;
            if (f >= 0) no ^= 1 << f;
            if (t >= 0) { no |= 1 << t; if (f < 0) nh--; }
            if (r >= 0) np &= ~(1 << r);
            this.pathLo[0] = own | (oh << 24); this.pathHi[0] = opp | (ph << 24);
            const q = r >= 0 ? 0 : f >= 0 ? quiet + 1 : quiet;
            let v;
            if (foundIdx === -1) v = -this.search(np, no, ph, nh, depth - 1, -2 * WIN, -alpha, 1, q);
            else {
              v = -this.search(np, no, ph, nh, depth - 1, -alpha - 1, -alpha, 1, q);
              if (v > alpha) v = -this.search(np, no, ph, nh, depth - 1, -2 * WIN, -alpha, 1, q);
            }
            if (f >= 0 && r < 0 && past && v > 0) {
              const times = past(np, no, ph, nh);
              if (times >= 2) v = 0;
              else if (times === 1) v = Math.max(0, v - 90);
            }
            if (v > alpha || foundIdx === -1) { alpha = v; foundIdx = i; }
          }
          if (foundIdx >= 0) {
            const m = root[foundIdx];
            excluded.add(m);
            const f = moveFrom(m), t = moveTo(m), r = moveRemoved(m);
            let no = own, np = opp, nh = oh;
            if (f >= 0) no ^= 1 << f;
            if (t >= 0) { no |= 1 << t; if (f < 0) nh--; }
            if (r >= 0) np &= ~(1 << r);
            const tail = this.extractPV(np, no, ph, nh, 5);
            currentIter.push({
              from: f, to: t, remove: r, score: alpha, depth,
              nodes: this.nodes, elapsed: Math.max(1, Date.now() - startTime),
              pv: [{ from: f, to: t, remove: r }, ...tail]
            });
          }
        }

        let insertPos = 0;
        for (const item of currentIter) {
          const m = encode(item.from, item.to, item.remove);
          const idx = root.indexOf(m);
          if (idx > insertPos) {
            root.copyWithin(insertPos + 1, insertPos, idx);
            root[insertPos] = m;
          }
          insertPos++;
        }

        bestList = currentIter;
        this.depthReached = depth;
        if (bestList.length) this.score = bestList[0].score;
        if (onProgress && bestList.length && depth >= 3) onProgress(bestList);
        if (bestList.length && Math.abs(bestList[0].score) > WIN - MAX_PLY && kCount === 1) break;
        if (n === 1) break;
      }
    } catch (e) {
      if (e !== STOP) throw e;
    }
    return bestList;
  }

  search(own, opp, oh, ph, depth, alpha, beta, ply, q) {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) throw STOP;
    if (oh === 0 && bits(own) < 3) return -(WIN - ply);
    let lo = own | (oh << 24), hi = opp | (ph << 24);
    if (oh === 0 && ph === 0)
      for (let i = ply - 2; i >= 0; i -= 2) if (this.pathLo[i] === lo && this.pathHi[i] === hi) return 0;
    this.pathLo[ply] = lo; this.pathHi[ply] = hi;
    const limit = oh === 0 && ph === 0 && bits(own) === 3 && bits(opp) === 3 ? 20 : this.limit, left = limit - q;
    if (left <= 0) return generate(own, opp, oh, this.moves[ply], this.flying) ? 0 : -(WIN - ply);
    if (left <= 20) { lo |= (q & 15) << 28; hi |= ((q >> 4) & 7) << 28; }

    const quiet = depth <= 0;
    let stand = 0;
    if (quiet) {
      stand = this.evaluate(own, opp, oh, ph);
      if (left < 20) stand = (stand * (left + 4) / 24) | 0;
      if (stand >= beta || depth <= -4 || ply >= MAX_PLY - 2) return stand;
      if (stand > alpha) alpha = stand;
    }

    let h = Math.imul(lo, 0x9E3779B1) ^ Math.imul(hi, 0x85EBCA77);
    h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 13;
    const slot = (h & this.mask) * 4, tt = this.tt;
    let ttMove = 0;
    if (tt[slot] === lo && tt[slot + 1] === hi && this.ttMeta[slot >> 2] !== 0) {
      const meta = this.ttMeta[slot >> 2];
      ttMove = this.ttMove[slot >> 2];
      const d = (meta & 63) - 16, flag = (meta >>> 6) & 3;
      let v = tt[slot + 2];
      if (v > WIN - MAX_PLY) v -= ply;
      else if (v < -(WIN - MAX_PLY)) v += ply;
      if (!quiet && d >= depth && (flag === 0 || (flag === 1 && v >= beta) || (flag === 2 && v <= alpha))) return v;
    }

    const list = this.moves[ply], rank = this.ranks[ply];
    let n = generate(own, opp, oh, list, this.flying);
    if (n === 0) return -(WIN - ply);
    if (quiet) {
      let k = 0;
      for (let i = 0; i < n; i++) if (moveRemoved(list[i]) >= 0) list[k++] = list[i];
      n = k;
      if (n === 0) return stand;
    }
    const killers = this.killers[ply];
    for (let i = 0; i < n; i++) {
      const m = list[i], t = moveTo(m);
      let s = this.history[m & 1023];
      if (m === ttMove) s = 1 << 30;
      else if (moveRemoved(m) >= 0) s = (1 << 28) + s;
      else if (closes(opp | (1 << t), t)) s = (1 << 26) + s;
      else if (m === killers[0] || m === killers[1]) s = (1 << 24) + s;
      rank[i] = s;
    }

    const start = alpha;
    let best = quiet ? stand : -2 * WIN, bestMove = 0;
    for (let i = 0; i < n; i++) {
      let pick = i;
      for (let j = i + 1; j < n; j++) if (rank[j] > rank[pick]) pick = j;
      const m = list[pick];
      list[pick] = list[i]; rank[pick] = rank[i]; list[i] = m;

      const f = moveFrom(m), t = moveTo(m), r = moveRemoved(m);
      let no = own | (1 << t), np = opp, nh = oh;
      if (f >= 0) no &= ~(1 << f); else nh--;
      if (r >= 0) np &= ~(1 << r);
      const nq = r >= 0 ? 0 : f >= 0 ? q + 1 : q;
      let v;
      if (i === 0) v = -this.search(np, no, ph, nh, depth - 1, -beta, -alpha, ply + 1, nq);
      else {
        v = -this.search(np, no, ph, nh, depth - 1, -alpha - 1, -alpha, ply + 1, nq);
        if (v > alpha && v < beta) v = -this.search(np, no, ph, nh, depth - 1, -beta, -alpha, ply + 1, nq);
      }
      if (v > best) { best = v; bestMove = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (r < 0) {
          if (killers[0] !== m) { killers[1] = killers[0]; killers[0] = m; }
          this.history[m & 1023] += Math.max(1, depth * depth);
          if (this.history[m & 1023] > 1 << 20)
            for (let k = 0; k < this.history.length; k++) this.history[k] /= 2;
        }
        break;
      }
    }
    if (!quiet) {
      let stored = best;
      if (stored > WIN - MAX_PLY) stored += ply;
      else if (stored < -(WIN - MAX_PLY)) stored -= ply;
      const flag = best >= beta ? 1 : best <= start ? 2 : 0;
      tt[slot] = lo; tt[slot + 1] = hi; tt[slot + 2] = stored;
      this.ttMeta[slot >> 2] = ((depth + 16) & 63) | ((flag & 3) << 6);
      this.ttMove[slot >> 2] = bestMove >>> 0;
    }
    return best;
  }
}

function chooseStrong(g, level, timeScale) {
  const me = g.turn;
  let own = 0, opp = 0;
  for (let i = 0; i < 24; i++) {
    if (g.board[i] === me) own |= 1 << i;
    else if (g.board[i] !== 0) opp |= 1 << i;
  }
  const engine = new Engine(level === 3 ? 5 : 0, g.flyAllowed);
  const past = (nextOwn, nextOpp, nextOwnHand, nextOppHand) => {
    let key = '' + (3 - me) + (me === 1 ? nextOppHand : nextOwnHand) + (me === 1 ? nextOwnHand : nextOppHand);
    for (let i = 0; i < 24; i++) key += (nextOwn >> i) & 1 ? 3 - me : (nextOpp >> i) & 1 ? me : 0;
    return g.seen(key);
  };
  const millis = (level >= 4 ? 4500 : 1100) * timeScale;
  const m = engine.think(own, opp, g.inHand[me], g.inHand[3 - me], g.removing, past, millis, g.quiet, g.quietLimit);
  return m < 0 ? null : { from: moveFrom(m), to: moveTo(m), remove: moveRemoved(m), depth: engine.depthReached };
}

function chooseSimple(g, level) {
  const b = g.board.slice(), hand = g.inHand.slice(), flyAllowed = g.flyAllowed;
  let deadline = 0;
  const count = p => { let c = 0; for (const v of b) if (v === p) c++; return c; };
  const inMill = i => MILLS.some(m => m.includes(i) && b[m[0]] === b[i] && b[m[1]] === b[i] && b[m[2]] === b[i]);
  const add = (list, from, to, p) => {
    if (from >= 0) b[from] = 0;
    b[to] = p;
    let any = false;
    if (inMill(to)) {
      const o = 3 - p;
      let free = false;
      for (let i = 0; i < 24; i++) if (b[i] === o && !inMill(i)) free = true;
      for (let i = 0; i < 24; i++)
        if (b[i] === o && (!free || !inMill(i))) { list.push({ from, to, remove: i }); any = true; }
    }
    if (!any) list.push({ from, to, remove: -1 });
    b[to] = 0;
    if (from >= 0) b[from] = p;
  };
  const gen = p => {
    const list = [];
    if (hand[p] > 0) {
      for (let to = 0; to < 24; to++) if (b[to] === 0) add(list, -1, to, p);
    } else {
      const fly = flyAllowed && count(p) === 3;
      for (let from = 0; from < 24; from++) {
        if (b[from] !== p) continue;
        for (let to = 0; to < 24; to++) if (b[to] === 0 && (fly || adjacent(from, to))) add(list, from, to, p);
      }
    }
    return list;
  };
  const make = (m, p) => {
    if (m.from >= 0) b[m.from] = 0; else hand[p]--;
    b[m.to] = p;
    if (m.remove >= 0) b[m.remove] = 0;
  };
  const unmake = (m, p) => {
    if (m.remove >= 0) b[m.remove] = 3 - p;
    b[m.to] = 0;
    if (m.from >= 0) b[m.from] = p; else hand[p]++;
  };
  const order = list => list.sort((x, y) => (y.remove >= 0 ? 1 : 0) - (x.remove >= 0 ? 1 : 0));
  const evaluate = (p, myMoves) => {
    const o = 3 - p;
    let score = 100 * (count(p) + hand[p] - count(o) - hand[o]);
    for (const m of MILLS) {
      let mine = 0, theirs = 0;
      for (const i of m) { if (b[i] === p) mine++; else if (b[i] === o) theirs++; }
      if (theirs === 0) score += mine === 3 ? 25 : mine === 2 ? 14 : 0;
      if (mine === 0) score -= theirs === 3 ? 25 : theirs === 2 ? 14 : 0;
    }
    return score + 3 * (myMoves - gen(o).length);
  };
  const search = (p, depth, alpha, beta, ply, q) => {
    if (Date.now() > deadline) throw STOP;
    if (hand[p] === 0 && count(p) < 3) return -(WIN - ply);
    const moves = gen(p);
    if (!moves.length) return -(WIN - ply);
    const three = hand[1] === 0 && hand[2] === 0 && count(1) === 3 && count(2) === 3;
    if (q >= (three ? 20 : g.quietLimit)) return 0;
    if (depth <= 0) return evaluate(p, moves.length);
    for (const m of order(moves)) {
      make(m, p);
      let v;
      const nq = m.remove >= 0 ? 0 : m.from >= 0 ? q + 1 : q;
      try { v = -search(3 - p, depth - 1, -beta, -alpha, ply + 1, nq); } finally { unmake(m, p); }
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };

  if (g.removing) {
    deadline = Date.now() + 5000;
    let best = -1, bestScore = -3 * WIN;
    const opp = 3 - g.turn;
    for (let i = 0; i < 24; i++) {
      if (!g.canRemove(i)) continue;
      b[i] = 0;
      const v = -search(opp, 2, -2 * WIN, 2 * WIN, 1, 0);
      b[i] = opp;
      if (v > bestScore) { bestScore = v; best = i; }
    }
    return { from: -1, to: -1, remove: best };
  }
  const moves = gen(g.turn);
  if (!moves.length) return null;
  shuffle(moves, moves.length);
  if (level === 0) {
    if (Math.random() < 0.5) { const take = moves.find(m => m.remove >= 0); if (take) return take; }
    return moves[Math.floor(Math.random() * moves.length)];
  }
  order(moves);
  deadline = Date.now() + (level === 1 ? 1000 : 2500);
  const maxDepth = level === 1 ? 3 : 12;
  let best = moves[0];
  try {
    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -2 * WIN, found = null;
      for (const m of moves) {
        make(m, g.turn);
        let v;
        try {
          let times = 0;
          if (m.from >= 0 && m.remove < 0) times = g.seen('' + (3 - g.turn) + hand[1] + hand[2] + b.join(''));
          v = -search(3 - g.turn, depth - 1, -2 * WIN, -alpha, 1, m.remove >= 0 ? 0 : m.from >= 0 ? g.quiet + 1 : g.quiet);
          if (v > 0 && times > 0) v = times >= 2 ? 0 : Math.max(0, v - 80);
        } finally { unmake(m, g.turn); }
        if (v > alpha) { alpha = v; found = m; }
      }
      best = found;
      moves.splice(moves.indexOf(found), 1);
      moves.unshift(found);
      if (Math.abs(alpha) > WIN / 2) break;
    }
  } catch (e) {
    if (e !== STOP) throw e;
  }
  return best;
}

function chooseMove(g, level, timeScale) {
  const best = level >= 3 ? chooseStrong(g, level, timeScale || 1) : chooseSimple(g, level);
  return best || chooseSimple(g, 0);
}

function analyzeMulti(g, depth, millis, multiPV = 3, onProgress = null) {
  if (g.over()) {
    const sc = g.winner ? (g.winner === g.turn ? WIN : -WIN) : 0;
    return [{ from: -1, to: -1, remove: -1, score: sc, depth: 0, nodes: 0, elapsed: 1, pv: [] }];
  }
  let own = 0, opp = 0;
  for (let i = 0; i < 24; i++) {
    if (g.board[i] === g.turn) own |= 1 << i;
    else if (g.board[i]) opp |= 1 << i;
  }
  const engine = new Engine(depth, g.flyAllowed);
  return engine.thinkMulti(own, opp, g.inHand[g.turn], g.inHand[3 - g.turn], g.removing, null, millis, g.quiet, g.quietLimit, multiPV, onProgress);
}

function analyze(g, depth, millis) {
  const list = analyzeMulti(g, depth, millis, 1);
  if (!list.length) return { score: 0, best: null };
  return { score: list[0].score, best: list[0].to >= 0 || list[0].remove >= 0 ? list[0] : null };
}

function turnsOf(game) {
  const out = [];
  let i = 0;
  while (i < game.steps()) {
    const before = game.frame(i);
    let j = i + 1;
    while (j < game.steps() && game.frame(j).removing) j++;
    const after = game.frame(j);
    let from = -1, to = -1, remove = -1;
    for (let p = 0; p < 24; p++) {
      if (before.board[p] === after.board[p]) continue;
      if (after.board[p] === before.turn) to = p;
      else if (before.board[p] === before.turn) from = p;
      else remove = p;
    }
    if (to >= 0 && !before.removing && !after.removing)
      out.push({ step: i, afterStep: j, turn: before.turn, before, after, from, to, remove });
    i = j;
  }
  return out;
}

function review(game, report) {
  const turns = turnsOf(game), out = [], curve = [];
  const initEval = analyze(game.frame(0), 7, 260);
  curve.push({ step: 0, redScore: initEval.score, tag: '', turn: 1, label: '开局' });

  turns.forEach((t, n) => {
    if (report) report(Math.round(n / Math.max(1, turns.length) * 100));
    const s = analyze(t.before, 8, 420);
    let played;
    if (t.after.over()) played = t.after.winner ? (t.after.winner === t.turn ? WIN : -WIN) : 0;
    else played = -analyze(t.after, 7, 420).score;
    const b = s.best, same = b && b.from === t.from && b.to === t.to && b.remove === t.remove;
    const loss = same ? 0 : s.score - played;
    let tag = '';
    if (s.score > WIN / 2 && played < WIN / 2 && !same) tag = '错过胜机';
    else if (loss >= 300 || (s.score > -WIN / 2 && played < -WIN / 2 && !same)) tag = '严重失误';
    else if (loss >= 150) tag = '失误';
    else if (loss >= 80) tag = '欠佳';
    else if (same || loss <= 15) tag = '最佳';

    const redScore = t.turn === 1 ? played : -played;
    const moveDesc = (t.turn === 1 ? '红 ' : '黑 ') + formatMoveStr(t);
    curve.push({ step: t.afterStep, redScore, tag, turn: t.turn, number: n + 1, label: moveDesc });
    out.push({
      step: t.step, afterStep: t.afterStep, number: n + 1, turn: t.turn,
      from: t.from, to: t.to, remove: t.remove, best: b, tag, loss, redScore
    });
  });

  if (game.over() && (!curve.length || curve[curve.length - 1].step < game.steps())) {
    const endScore = game.winner === 1 ? WIN : game.winner === 2 ? -WIN : 0;
    curve.push({ step: game.steps(), redScore: endScore, tag: '终局', turn: game.turn, label: '终局' });
  }
  return { turns: turns.length, items: out, curve };
}

function runJob(job, report) {
  if (job.type === 'ai') return chooseMove(Game.deserialize(job.save), job.level, job.timeScale);
  if (job.type === 'eval') return analyze(Game.deserialize(job.save), job.depth, job.millis);
  if (job.type === 'multipv') return analyzeMulti(Game.deserialize(job.save), job.depth, job.millis, job.multiPV || 3, report);
  if (job.type === 'review') return review(Game.deserialize(job.save), report);
  const solver = new Solver();
  if (job.kind === 'defend') return solver.defend(job.own, job.opp, job.left);
  if (job.kind === 'removal') return solver.winningRemoval(job.own, job.opp, job.left);
  return solver.winningMove(job.own, job.opp, job.left);
}

if (typeof module !== 'undefined')
  module.exports = { Game, MILLS, adjacent, notation, pointName, gridOf, PUZZLES, createPuzzle, Solver,
    Engine, chooseMove, runJob, analyze, analyzeMulti, review, turnsOf, generate, moveFrom, moveTo, moveRemoved };
