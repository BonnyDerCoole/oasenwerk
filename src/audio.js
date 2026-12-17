// WebAudio-Klangmotor: synthetisierte Umgebungsgeräusche und Klick-/Spielgeräusche (abschaltbar)

export class AudioEngine {
  constructor(settings = {}) {
    this.enabled = settings.soundOn !== false;
    this.volume = Math.min(1, Math.max(0, Number(settings.volume ?? 0.65)));
    this.ctx = null;
    this.master = null;
    this.nodes = null;
    this.ready = false;
    this.ambient = { weather: 'clear', night: false, active: false, scene: 'start' };
    this._birdAt = 0;
    this._lastPlay = {};
  }

  unlock() {
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(ctx.destination);

      // Rauschpuffer (2 Sekunden)
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noiseBuf = buf;

      const mkNoise = (type, freq, q, gain) => {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = gain;
        src.connect(filter).connect(g).connect(this.master);
        src.start();
        return { src, filter, gain: g };
      };

      const wind = mkNoise('lowpass', 360, 0.6, 0.045);
      const rain = mkNoise('bandpass', 1100, 0.5, 0);
      const storm = mkNoise('bandpass', 240, 0.7, 0);
      const hiss = mkNoise('highpass', 3400, 0.4, 0.004);

      // sanfte Windböen
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.018;
      lfo.connect(lfoGain).connect(wind.gain.gain);
      lfo.start();

      // Nachtklang
      const padGain = ctx.createGain();
      padGain.gain.value = 0.005;
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 420;
      padFilter.connect(padGain).connect(this.master);
      for (const f of [98, 146.8, 196.2]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = 0.3;
        o.connect(og).connect(padFilter);
        o.start();
      }

      this.nodes = { noiseBuf, wind, rain, storm, hiss, padGain };
      this.ready = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      this._applyAmbient(true);
    } catch {
      this.ctx = null;
      this.ready = false;
    }
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.04);
    }
  }

  setVolume(v) {
    this.volume = Math.min(1, Math.max(0, Number(v) || 0));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.04);
    }
  }

  updateAmbient(info) {
    this.ambient = { ...this.ambient, ...info };
    if (!this.ready) return;
    this._applyAmbient(false);
  }

  _applyAmbient(immediate = false) {
    if (!this.nodes || !this.ctx) return;
    const { active, weather, night, scene } = this.ambient;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const set = (node, v) => node.gain.setTargetAtTime(v, t, immediate ? 0.01 : 0.5);
    const baseWind = scene === 'start' ? 0.04 : active ? 0.035 : 0.022;
    set(this.nodes.wind.gain, weather === 'sandstorm' ? 0.085 : baseWind);
    set(this.nodes.storm.gain, weather === 'sandstorm' ? 0.11 : 0);
    set(this.nodes.rain.gain, weather === 'rain' ? 0.075 : 0);
    set(this.nodes.hiss.gain, weather === 'sandstorm' ? 0.03 : weather === 'heatwave' ? 0.012 : 0.004);
    set(this.nodes.padGain.gain, night ? 0.02 : 0.004);
  }

  // Wird einmal pro Sekunde vom Hauptloop aufgerufen: Vögel zwitschern lassen
  tickBirds() {
    if (!this.ready || !this.enabled || !this.ctx) return;
    if (this.ambient.night || this.ambient.weather === 'sandstorm' || this.ambient.weather === 'rain') return;
    const now = this.ctx.currentTime;
    if (now < this._birdAt) return;
    this._birdAt = now + 1.4 + Math.random() * 3.4;
    const base = 1900 + Math.random() * 1100;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      this._tone({ freq: base + Math.random() * 300, to: base + 700 + Math.random() * 500, dur: 0.07 + Math.random() * 0.05, type: 'sine', vol: 0.028, delay: i * 0.09, attack: 0.008 });
    }
  }

  _tone({ freq, to, dur = 0.12, type = 'sine', vol = 0.1, delay = 0, attack = 0.008 }) {
    if (!this.ready || !this.enabled || !this.ctx) return;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (to && to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.03);
    } catch { /* Ton ist optional */ }
  }

  _noise({ dur = 0.15, vol = 0.08, freq = 800, q = 0.7, type = 'lowpass', delay = 0 }) {
    if (!this.ready || !this.enabled || !this.ctx || !this.nodes) return;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.nodes.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.05);
    } catch { /* ignore */ }
  }

  play(kind) {
    if (!this.enabled) return;
    if (!this.ready) return;
    // Schutz vor Doppelauslösung im selben Frame
    const now = performance.now();
    if (this._lastPlay[kind] && now - this._lastPlay[kind] < 25) return;
    this._lastPlay[kind] = now;
    switch (kind) {
      case 'click':
        this._tone({ freq: 520, to: 660, dur: 0.045, type: 'triangle', vol: 0.055 });
        break;
      case 'select':
        this._tone({ freq: 440, dur: 0.06, type: 'triangle', vol: 0.06 });
        this._tone({ freq: 660, dur: 0.07, type: 'triangle', vol: 0.05, delay: 0.05 });
        break;
      case 'place':
        this._tone({ freq: 150, to: 85, dur: 0.14, type: 'triangle', vol: 0.17 });
        this._noise({ dur: 0.12, vol: 0.07, freq: 420, type: 'lowpass' });
        break;
      case 'error':
        this._tone({ freq: 170, to: 125, dur: 0.13, type: 'square', vol: 0.035 });
        break;
      case 'complete':
        this._tone({ freq: 523.3, dur: 0.16, type: 'triangle', vol: 0.07 });
        this._tone({ freq: 784, dur: 0.22, type: 'triangle', vol: 0.065, delay: 0.09 });
        break;
      case 'coin':
        this._tone({ freq: 1175, dur: 0.11, type: 'sine', vol: 0.07 });
        this._tone({ freq: 1568, dur: 0.16, type: 'sine', vol: 0.055, delay: 0.055 });
        break;
      case 'goal':
        [523.3, 659.3, 784, 1046.5].forEach((f, i) => this._tone({ freq: f, dur: 0.24, type: 'triangle', vol: 0.075, delay: i * 0.09 }));
        this._noise({ dur: 0.3, vol: 0.035, freq: 2600, type: 'bandpass', delay: 0.02 });
        break;
      case 'achievement':
        [659.3, 830.6, 987.8, 1318.5].forEach((f, i) => this._tone({ freq: f, dur: 0.3, type: 'sine', vol: 0.06, delay: i * 0.07 }));
        break;
      case 'tech':
        this._tone({ freq: 392, dur: 0.16, type: 'triangle', vol: 0.075 });
        this._tone({ freq: 523.3, dur: 0.16, type: 'triangle', vol: 0.07, delay: 0.1 });
        this._tone({ freq: 784, dur: 0.26, type: 'triangle', vol: 0.065, delay: 0.2 });
        break;
      case 'pop':
        this._tone({ freq: 659.3, dur: 0.1, type: 'triangle', vol: 0.065 });
        this._tone({ freq: 880, dur: 0.16, type: 'triangle', vol: 0.06, delay: 0.09 });
        break;
      case 'weather':
        this._noise({ dur: 0.7, vol: 0.07, freq: 520, type: 'bandpass' });
        this._tone({ freq: 196, to: 146.8, dur: 0.5, type: 'sine', vol: 0.06 });
        break;
      case 'weatherEnd':
        this._tone({ freq: 392, to: 523.3, dur: 0.3, type: 'sine', vol: 0.055 });
        break;
      case 'caravanBell':
        this._tone({ freq: 1175, dur: 0.3, type: 'sine', vol: 0.05 });
        this._tone({ freq: 1568, dur: 0.3, type: 'sine', vol: 0.035, delay: 0.14 });
        break;
      case 'caravanArrived':
        [880, 1175, 1568].forEach((f, i) => this._tone({ freq: f, dur: 0.4, type: 'sine', vol: 0.06, delay: i * 0.16 }));
        this._tone({ freq: 440, dur: 0.25, type: 'triangle', vol: 0.03, delay: 0.05 });
        break;
      case 'caravanLeft':
        this._tone({ freq: 1175, dur: 0.25, type: 'sine', vol: 0.04 });
        this._tone({ freq: 880, dur: 0.3, type: 'sine', vol: 0.035, delay: 0.2 });
        break;
      case 'season':
        [392, 493.9, 587.3].forEach((f, i) => this._tone({ freq: f, dur: 0.4, type: 'sine', vol: 0.055, delay: i * 0.12 }));
        break;
      case 'demolish':
        this._tone({ freq: 120, to: 60, dur: 0.22, type: 'triangle', vol: 0.15 });
        this._noise({ dur: 0.25, vol: 0.08, freq: 300, type: 'lowpass' });
        break;
      case 'day':
        this._tone({ freq: 587.3, dur: 0.2, type: 'sine', vol: 0.035 });
        break;
      default:
        this._tone({ freq: 520, to: 620, dur: 0.05, type: 'triangle', vol: 0.05 });
    }
  }
}

export const FEED_SOUND = {
  complete: 'complete', goal: 'goal', achievement: 'achievement', tech: 'tech', pop: 'pop', 'pop-left': 'error',
  'weather-start': 'weather', 'weather-end': 'weatherEnd', season: 'season', day: 'day',
  'caravan-approach': 'caravanBell', 'caravan-arrived': 'caravanArrived', 'caravan-left': 'caravanLeft',
  trade: 'coin', demolish: 'demolish', tutorial: 'click',
};
