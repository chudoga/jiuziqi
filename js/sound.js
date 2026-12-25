'use strict';
const Sound = (() => {
  const R = 22050, TAU = Math.PI * 2;
  const rand = () => Math.random() * 2 - 1;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function tones(dur, notes, decay, harm) {
    const s = new Float32Array(R * dur | 0);
    for (const [t, f, a] of notes) {
      const st = R * t | 0;
      for (let i = 0; i < s.length - st; i++) {
        const env = Math.min(1, i / (R * .008)) * Math.exp(-i / (R * decay)) * Math.min(1, (s.length - st - i) / (R * .05));
        let v = 0;
        for (let k = 0; k < harm.length; k++) v += harm[k] * Math.sin(TAU * f * (k + 1) * i / R);
        s[st + i] += a * env * v;
      }
    }
    return s;
  }
  const make = (sec, fn) => {
    const s = new Float32Array(R * sec | 0);
    for (let i = 0; i < s.length; i++) s[i] = fn(i);
    return s;
  };
  const effects = {
    place: () => make(.12, i => Math.exp(-i / (R * .018)) * (.6 * Math.sin(TAU * 720 * i / R) + .3 * Math.sin(TAU * 1850 * i / R))
      + Math.exp(-i / (R * .003)) * rand() * .4),
    capture: () => make(.35, i => Math.exp(-i / (R * .09)) * .6 * Math.sin(TAU * (420 * i / R - 420 * (i / R) ** 2))
      + Math.exp(-i / (R * .03)) * rand() * .5),
    mill: () => {
      const s = new Float32Array(R * .7 | 0);
      [659, 831, 1047].forEach((f, k) => {
        const st = R * .11 * k | 0;
        for (let i = 0; i < s.length - st; i++)
          s[st + i] += .28 * Math.min(1, i / (R * .005)) * Math.exp(-i / (R * .16))
            * (Math.sin(TAU * f * i / R) + .25 * Math.sin(TAU * 2 * f * i / R));
      });
      return s;
    },
    win: () => tones(1.6, [[0,523,.18],[.14,659,.18],[.28,784,.18],[.45,1047,.22],[.45,784,.12],[.45,659,.1]], .45, [1,.4,.2]),
    lose: () => tones(1.6, [[0,392,.25],[.25,370,.25],[.5,330,.25],[.8,262,.3],[.8,131,.2]], .35, [1,.3]),
    end: () => tones(1.1, [[0,587,.25],[.3,440,.28]], .4, [1,.2,.1]),
  };

  function track(seconds, compose) {
    const b = new Float32Array(R * seconds | 0), n = b.length;
    const add = (t, len, fn) => { const st = R * t | 0; for (let i = 0; i < len; i++) b[(st + i) % n] += fn(i); };
    const tone = (t, midi, dur, amp, harm = [1, .2], decay = .4, attack = .02) => {
      const f = hz(midi), len = R * dur | 0;
      add(t, len, i => {
        let v = 0;
        for (let k = 0; k < harm.length; k++) v += harm[k] * Math.sin(TAU * f * (k + 1) * i / R);
        return amp * Math.min(1, i / (R * attack)) * Math.exp(-i / (R * decay)) * Math.min(1, (len - i) / (R * .03)) * v;
      });
    };
    const kick = (t, amp) => add(t, R * .18 | 0, i => amp * Math.exp(-i / (R * .06)) * Math.sin(TAU * (110 * i / R - 220 * (i / R) ** 2)));
    const tick = (t, amp) => add(t, R * .05 | 0, i => amp * Math.exp(-i / (R * .012)) * rand());
    compose(tone, kick, tick);
    let peak = 0;
    for (const v of b) peak = Math.max(peak, Math.abs(v));
    if (peak > .8) for (let i = 0; i < n; i++) b[i] *= .8 / peak;
    return b;
  }
  const tracks = [
    () => track(16, tone => {
      [72,74,76,79,81,79,76,74, 72,76,79,81,84,81,79,76, 74,76,74,72,69,72,74,76, 79,76,74,72,69,67,69,72]
        .forEach((m, k) => tone(k * .5, m, 1.2, .22));
      [48,48,53,53,50,50,55,48].forEach((m, k) => tone(k * 2, m, 2.4, .2, [1,.2], .9));
    }),
    () => track(12.8, (tone, kick, tick) => {
      [76,0,79,81,79,76,74,0, 72,74,76,79,76,74,72,0, 76,79,81,84,81,79,76,79, 81,79,76,74,72,74,76,0].forEach((m, k) => {
        if (m) tone(k * .4, m, .42, .2, [1,.35,.1], .25);
        tone(k * .4, [45,45,41,43][k >> 3] + (k % 2 ? 12 : 0), .3, .16, [1,.4], .2);
        if (k % 2 === 0) kick(k * .4, .4); else tick(k * .4, .16);
      });
    }),
    () => track(9.6, (tone, kick, tick) => {
      for (let k = 0; k < 64; k++) {
        tone(k * .15, [38,38,39,37][k >> 4], .14, k % 4 === 0 ? .3 : .18, [1,.5,.3], .1);
        if (k % 8 === 0) kick(k * .15, .55);
        if (k % 2 === 1) tick(k * .15, .12);
      }
      [62,65,69,68, 62,65,70,69].forEach((m, k) => tone(k * 1.2, m, 1.15, .14, [1,.4,.25], 1.2, .25));
    }),
    () => track(9.6, (tone, kick, tick) => {
      [72,72,76,79, 84,79,81,83, 84,0,79,76, 77,79,72,0].forEach((m, k) => { if (m) tone(k * .6, m, .7, .2, [1,.55,.35,.15], .5); });
      [[48,55,64],[53,60,69],[55,62,71],[48,55,64]].forEach((ch, k) => ch.forEach(m => tone(k * 2.4, m, 2.4, .09, [1,.4,.2], 1.6, .06)));
      for (let k = 0; k < 16; k++) tick(k * .6, .08);
    }),
    () => track(16, tone => {
      [69,67,65,64, 62,64,65,64, 60,62,64,57, 59,56,57,0].forEach((m, k) => { if (m) tone(k, m, 1.5, .2, [1,.15], .8, .08); });
      [[45,52,60],[41,48,57],[38,45,53],[40,47,56]].forEach((ch, k) => ch.forEach(m => tone(k * 4, m, 4.2, .08, [1,.2], 3, .5)));
    }),
    () => track(12, tone => {
      [79,76,72,74, 76,79,81,76, 77,74,71,72].forEach((m, k) => tone(k, m, 1.8, .2, [1,0,.25,0,.1], .55, .005));
      [48,45,41,43].forEach((m, k) => tone(k * 3, m, 3.2, .14, [1,.2], 2, .2));
    }),
  ];

  let ctx = null, musicBus = null, current = null, want = -1;
  let musicOn = true, musicVol = .35, ducked = false;
  const cache = {};

  function buffer(key, gen) {
    if (!cache[key]) {
      const data = gen(), b = ctx.createBuffer(1, data.length, R);
      b.getChannelData(0).set(data);
      cache[key] = b;
    }
    return cache[key];
  }
  const level = () => musicOn ? musicVol * (ducked ? .2 : 1) : 0;
  function setBus() { if (musicBus) musicBus.gain.setTargetAtTime(level(), ctx.currentTime, .05); }
  function fadeOut(node) {
    const t = ctx.currentTime;
    node.gain.gain.cancelScheduledValues(t);
    node.gain.gain.setValueAtTime(node.gain.gain.value, t);
    node.gain.gain.linearRampToValueAtTime(0, t + 1);
    node.source.stop(t + 1.05);
  }
  function start() {
    if (!ctx || !musicOn || want < 0 || (current && current.track === want)) return;
    if (current) fadeOut(current);
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer('t' + want, tracks[want]);
    source.loop = true;
    source.connect(gain); gain.connect(musicBus);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 1);
    source.start();
    current = { track: want, source, gain };
  }

  return {
    unlock() {
      try {
        if (!ctx) {
          ctx = new (window.AudioContext || window.webkitAudioContext)();
          musicBus = ctx.createGain();
          musicBus.gain.value = level();
          musicBus.connect(ctx.destination);
        }
        if (ctx.state !== 'running' && !document.hidden) ctx.resume();
        start();
      } catch (e) { ctx = null; }
    },
    effect(name, volume) {
      if (!ctx || ctx.state !== 'running') return;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer(name, effects[name]);
      gain.gain.value = volume;
      source.connect(gain); gain.connect(ctx.destination);
      source.start();
    },
    play(n) { want = n; start(); },
    setMusic(on, volume) {
      musicOn = on; musicVol = volume;
      if (!on && current) { fadeOut(current); current = null; }
      setBus(); start();
    },
    duck(on) { ducked = on; setBus(); },
    suspend() { if (ctx) ctx.suspend(); },
    resume() { if (ctx) ctx.resume(); },
  };
})();
