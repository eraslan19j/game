/* EMİR DRIVE - procedural WebAudio sound (engine, skid, impact, pickup, UI) */
(function (G) {
  'use strict';

  const Sound = {
    ctx: null,
    ready: false,
    muted: false,
    _nodes: null,

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);
      this.master = master;

      // --- engine: two detuned saws through a lowpass -----------------------
      const eng = ctx.createGain(); eng.gain.value = 0.0;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = 620; lp.Q.value = 3.2;
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 52;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 78;
      const g2 = ctx.createGain(); g2.gain.value = 0.35;
      o1.connect(lp); o2.connect(g2); g2.connect(lp);
      lp.connect(eng); eng.connect(master);

      // --- tyre skid: filtered noise ---------------------------------------
      const len = 2 * ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 2100; bp.Q.value = 1.1;
      const skid = ctx.createGain(); skid.gain.value = 0.0;
      noise.connect(bp); bp.connect(skid); skid.connect(master);

      o1.start(); o2.start(); noise.start();

      this._nodes = { eng, lp, o1, o2, skid, bp, buf };
      this.ready = true;
    },

    resume() {
      if (!this.ctx) this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    /* continuous layer ------------------------------------------------ */
    engine(speed, throttle, boosting, active) {
      if (!this.ready) return;
      const n = this._nodes, t = this.ctx.currentTime;
      const kmh = Math.abs(speed) * 3.6;
      const rev = Math.min(1, kmh / 240);
      const base = 44 + rev * 96 + (boosting ? 26 : 0);
      n.o1.frequency.setTargetAtTime(base, t, 0.08);
      n.o2.frequency.setTargetAtTime(base * 1.52, t, 0.08);
      n.lp.frequency.setTargetAtTime(420 + rev * 1500 + (boosting ? 900 : 0), t, 0.1);
      const vol = active ? (0.10 + rev * 0.16 + (throttle ? 0.03 : 0) + (boosting ? 0.05 : 0)) : 0.0;
      n.eng.gain.setTargetAtTime(this.muted ? 0 : vol, t, 0.12);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.2);
    },

    skid(amount) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      this._nodes.skid.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.20, amount * 0.22), t, 0.05);
      this._nodes.bp.frequency.setTargetAtTime(1700 + amount * 1400, t, 0.1);
    },

    /* one-shots -------------------------------------------------------- */
    _burst(dur, freq, type, vol, slideTo) {
      if (!this.ready || this.muted) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this._nodes.buf;
      src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type || 'bandpass';
      f.frequency.value = freq; f.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.02);
    },

    _tone(freq, dur, type, vol, slideTo) {
      if (!this.ready || this.muted) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },

    impact(strength) {
      const k = Math.max(0.25, Math.min(1, strength));
      this._burst(0.34 * k + 0.12, 240 * k, 'lowpass', 0.55 * k, 90);
      this._tone(72, 0.22, 'sine', 0.35 * k, 38);
      this._burst(0.18, 3200, 'highpass', 0.20 * k);
    },
    pickup() { this._tone(660, 0.10, 'triangle', 0.16, 990); },
    repair() { this._tone(520, 0.12, 'sine', 0.16, 780); this._tone(780, 0.16, 'sine', 0.10, 1040); },
    nitro() { this._burst(0.55, 500, 'bandpass', 0.22, 2600); },
    ui() { this._tone(880, 0.06, 'square', 0.06, 1180); },
    start() { this._tone(330, 0.12, 'sawtooth', 0.14, 660); this._tone(495, 0.22, 'sawtooth', 0.10, 990); },
    gameOver() { this._tone(220, 0.5, 'sawtooth', 0.16, 70); },

    setMuted(m) {
      this.muted = !!m;
      if (this.ready) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    },

    toggleMute() { this.setMuted(!this.muted); return this.muted; }
  };

  G.Sound = Sound;
})(window.G = window.G || {});
