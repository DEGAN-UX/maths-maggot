// Audio engine: CC0 squish samples + Web-Audio-synthesised effects and "nervous" music.

const SQUISH_FILES = [
  'assets/sfx/squish_01_0.mp3',
  'assets/sfx/squish_02.mp3',
  'assets/sfx/squish_03.mp3',
  'assets/sfx/squish_04.mp3',
  'assets/sfx/squishpop.mp3',
  'assets/sfx/squishsplat_impact.mp3',
];

const rand = (a, b) => a + Math.random() * (b - a);
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Music stays well under the effects and speech: even at 100 % on the
// slider it peaks at roughly half the level of a squish.
const MUSIC_HEADROOM = 0.45;
const SPEECH_DUCK = 0.25;
const SFX_DUCK = 0.4;

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = [];
    this.musicOn = true;
    this.sfxOn = true;
    this.musicVolume = 0.35;
    this.music = null;
    this._noise = null;
  }

  get sampleCount() {
    return SQUISH_FILES.length;
  }

  // Must be called from a user gesture (tap) to satisfy autoplay policies.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(comp);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      // Music bypasses the compressor so it can never pump the squishes down,
      // and runs through a ducker that dips it under speech and key effects.
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicVolume * MUSIC_HEADROOM;
      this.duckBus = this.ctx.createGain();
      this.musicBus.connect(this.duckBus).connect(this.ctx.destination);
      this._loading = this._loadSamples();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  async _loadSamples() {
    const results = await Promise.all(
      SQUISH_FILES.map(async (url) => {
        try {
          const res = await fetch(url);
          return await this.ctx.decodeAudioData(await res.arrayBuffer());
        } catch {
          return null;
        }
      })
    );
    this.buffers = results;
  }

  setMusicVolume(v) {
    this.musicVolume = v;
    if (this.musicBus) this.musicBus.gain.value = v * MUSIC_HEADROOM;
  }

  _applyDuck() {
    if (!this.duckBus) return;
    const g = this.duckBus.gain;
    const t = this.ctx.currentTime;
    const target = this._speaking ? SPEECH_DUCK : t < this._duckUntil ? SFX_DUCK : 1;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
    else {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
    }
    g.setTargetAtTime(target, t, target < 1 ? 0.03 : 0.25);
  }

  // Briefly dip the music so an important effect cuts through.
  duck(sec = 0.6) {
    if (!this.ctx) return;
    this._duckUntil = Math.max(this._duckUntil || 0, this.ctx.currentTime + sec);
    this._applyDuck();
    clearTimeout(this._duckTimer);
    this._duckTimer = setTimeout(() => this._applyDuck(), (this._duckUntil - this.ctx.currentTime) * 1000 + 20);
  }

  // Hold the music down while the sum is being read aloud.
  setSpeaking(on) {
    this._speaking = on;
    clearTimeout(this._speechTimer);
    if (on) this._speechTimer = setTimeout(() => this.setSpeaking(false), 5000);
    this._applyDuck();
  }

  get noiseBuffer() {
    if (!this._noise) {
      const len = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    }
    return this._noise;
  }

  _ok() {
    return this.ctx && this.sfxOn;
  }

  _env(gainNode, t, a, peak, d) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(peak, t + a);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  _tone({ freq, type = 'sine', t = 0, dur = 0.2, vol = 0.3, attack = 0.005, glideTo = null }) {
    const c = this.ctx;
    const start = c.currentTime + t;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, start + dur);
    this._env(g, start, attack, vol, dur);
    o.connect(g).connect(this.sfxBus);
    o.start(start);
    o.stop(start + attack + dur + 0.05);
  }

  // ---------- Sample-based ----------

  // index = null → random sample with random pitch (in-game variety)
  playSquishSample(index = null) {
    if (!this._ok()) return;
    const loaded = this.buffers.filter(Boolean);
    if (!loaded.length) return;
    const buf = index == null ? loaded[Math.floor(Math.random() * loaded.length)] : this.buffers[index];
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = index == null ? rand(0.88, 1.15) : 1;
    src.connect(this.sfxBus);
    src.start();
  }

  // In-game squish = random sample + a low "splort" thump for body.
  squish() {
    if (!this._ok()) return;
    this.duck(0.7);
    this.playSquishSample();
    const c = this.ctx;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.18);
    const g = c.createGain();
    this._env(g, t, 0.004, 0.35, 0.18);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, rand(0, 0.5));
    src.stop(t + 0.25);
  }

  // ---------- Synthesised ----------

  // Grumpy maggot: buzzy growl with "grrr" flutter and falling pitch.
  angry() {
    if (!this._ok()) return;
    this.duck(0.7);
    const c = this.ctx;
    const t = c.currentTime;
    const base = rand(150, 210);
    const dur = 0.55;
    const out = c.createGain();
    this._env(out, t, 0.02, 0.5, dur);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.linearRampToValueAtTime(500, t + dur);
    bp.Q.value = 2.5;
    const flutter = c.createGain();
    flutter.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 28;
    const lfoAmt = c.createGain();
    lfoAmt.gain.value = 0.5;
    lfo.connect(lfoAmt).connect(flutter.gain);
    for (const det of [0, 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * 1.25, t);
      o.frequency.linearRampToValueAtTime(base, t + 0.08);
      o.frequency.exponentialRampToValueAtTime(base * 0.6, t + dur);
      o.detune.value = det * 3;
      o.connect(flutter);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    flutter.connect(bp).connect(out).connect(this.sfxBus);
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }

  // Rising ding; pitch climbs with the combo streak.
  correct(combo = 0) {
    if (!this._ok()) return;
    const step = Math.min(combo, 12);
    const root = 72 + [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21][step];
    this._tone({ freq: midiHz(root), type: 'triangle', dur: 0.18, vol: 0.22 });
    this._tone({ freq: midiHz(root + 7), type: 'sine', t: 0.07, dur: 0.25, vol: 0.18 });
  }

  // Sparkly chime when the number lands after the "=".
  celebrate() {
    if (!this._ok()) return;
    [84, 88, 91, 96].forEach((m, i) =>
      this._tone({ freq: midiHz(m), type: 'sine', t: i * 0.05, dur: 0.35, vol: 0.12 })
    );
  }

  golden() {
    if (!this._ok()) return;
    [79, 83, 86, 91, 95, 98].forEach((m, i) =>
      this._tone({ freq: midiHz(m), type: 'triangle', t: i * 0.06, dur: 0.4, vol: 0.14 })
    );
  }

  countdown(final = false) {
    if (!this._ok()) return;
    this._tone({ freq: final ? 880 : 440, type: 'square', dur: final ? 0.4 : 0.15, vol: 0.12 });
  }

  tick() {
    if (!this._ok()) return;
    this._tone({ freq: 1500, type: 'square', dur: 0.03, vol: 0.06 });
  }

  timeUp() {
    if (!this._ok()) return;
    this._tone({ freq: 220, type: 'sawtooth', dur: 0.6, vol: 0.18, glideTo: 110 });
    this._tone({ freq: 233, type: 'sawtooth', dur: 0.6, vol: 0.12, glideTo: 116 });
  }

  fanfare() {
    if (!this._ok()) return;
    const seq = [[67, 0], [72, 0.12], [76, 0.24], [79, 0.36], [76, 0.52], [79, 0.62]];
    seq.forEach(([m, t], i) =>
      this._tone({ freq: midiHz(m), type: 'square', t, dur: i === seq.length - 1 ? 0.6 : 0.14, vol: 0.09 })
    );
    seq.forEach(([m, t]) => this._tone({ freq: midiHz(m - 12), type: 'triangle', t, dur: 0.2, vol: 0.12 }));
  }

  badge() {
    if (!this._ok()) return;
    [76, 81, 85, 88].forEach((m, i) =>
      this._tone({ freq: midiHz(m), type: 'triangle', t: i * 0.09, dur: 0.5, vol: 0.13 })
    );
  }

  click() {
    if (!this._ok()) return;
    this._tone({ freq: 660, type: 'sine', dur: 0.05, vol: 0.12, glideTo: 990 });
  }

  // ---------- Music ----------

  startMusic(study = false) {
    if (!this.ctx || !this.musicOn) return;
    this.stopMusic();
    this.music = study ? new StudyMusic(this.ctx, this.musicBus) : new NervousMusic(this.ctx, this.musicBus, this.noiseBuffer);
    this.music.start();
  }

  // 0 = normal, 1 = final-seconds panic (faster, busier)
  setIntensity(v) {
    if (this.music) this.music.intensity = v;
  }

  stopMusic() {
    if (this._speaking) this.setSpeaking(false);
    if (this.music) {
      this.music.stop();
      this.music = null;
    }
  }
}

// Tense, sneaky minor-key loop: ticking hats, staccato bass, pizzicato line, tremolo strings.
class NervousMusic {
  constructor(ctx, dest, noise) {
    this.ctx = ctx;
    this.noise = noise;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    this.intensity = 0;
    this.step = 0;
    this.timer = null;
  }

  start() {
    const t = this.ctx.currentTime;
    this.out.gain.setValueAtTime(0, t);
    this.out.gain.linearRampToValueAtTime(1, t + 0.6);
    this.nextTime = t + 0.05;
    this.timer = setInterval(() => this._schedule(), 25);
  }

  stop() {
    clearInterval(this.timer);
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.3);
    setTimeout(() => this.out.disconnect(), 500);
  }

  get bpm() {
    return 128 + this.intensity * 32;
  }

  _schedule() {
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this._playStep(this.step, this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      this.step = (this.step + 1) % 64;
    }
  }

  _playStep(step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const roots = [0, 0, -4, -5]; // Am | Am | F | E
    const root = 45 + roots[bar];
    const hi = this.intensity;

    if (s === 0 || s === 8 || (hi > 0.5 && (s === 3 || s === 11))) this._kick(t, s % 8 === 0 ? 0.5 : 0.3);
    if (s % 2 === 0 || hi > 0.5) this._hat(t, s % 4 === 2 ? 0.12 : 0.05);

    const bassPat = [0, null, 0, 1, 0, null, 12, null, 0, null, 0, 1, 3, null, 1, null];
    const b = bassPat[s];
    if (b !== null) this._pluck(midiHz(root + b), t, 0.13, 'sawtooth', 0.16, 700 + hi * 900);

    const third = roots[bar] === -5 ? 4 : 3;
    const mel = [12, null, 12 + third, null, 19, null, 12 + third, 13, 12, null, 24, null, 19, 18, 19, null];
    const m = mel[s];
    if (m !== null && (s % 4 !== 2 || hi > 0.3)) this._pluck(midiHz(root + 12 + m), t, 0.09, 'triangle', 0.07, 4000);

    if (s === 0) this._tremolo(midiHz(root + 24), t, (60 / this.bpm) * 4, 0.035 + hi * 0.03);
  }

  _kick(t, vol) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.2);
  }

  _hat(t, vol) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.05);
  }

  _pluck(freq, t, dur, type, vol, cutoff) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.3, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _tremolo(freq, t, dur, vol) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.15);
    g.gain.setValueAtTime(vol, t + dur - 0.15);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const trem = c.createGain();
    trem.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = 9 + this.intensity * 4;
    const lfoAmt = c.createGain();
    lfoAmt.gain.value = 0.5;
    lfo.connect(lfoAmt).connect(trem.gain);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2200;
    for (const [mult, det] of [[1, -6], [1, 6], [Math.pow(2, 1 / 12), 0]]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq * mult;
      o.detune.value = det;
      o.connect(trem);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    trem.connect(f).connect(g).connect(this.out);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
}

export const audio = new AudioEngine();

// Slow overlapping voicings for Professor Knobel. The Web Audio clock keeps
// each phrase independent of answering speed, with no ticking or percussion.
class StudyMusic {
  constructor(ctx,bus) {
    this.ctx=ctx;
    this.out=ctx.createGain();
    this.out.gain.value=.65;
    this.out.connect(bus);
  }
  start() {
    const colours=[[50,57,64,66],[47,54,62,69],[43,55,59,66],[45,52,62,64],
      [47,57,62,66],[42,54,61,69],[43,50,59,64],[45,57,61,66]];
    let step=0;
    const phrase=()=>{
      const chord=colours[step++ % colours.length];
      const ctx=this.ctx;
      const note=(pitch,offset,volume,attack,length)=>{
        const o=ctx.createOscillator(), g=ctx.createGain(), at=ctx.currentTime+offset;
        o.frequency.value=midiHz(pitch);
        g.gain.setValueAtTime(0,at);
        g.gain.linearRampToValueAtTime(volume,at+attack);
        g.gain.exponentialRampToValueAtTime(.0001,at+length);
        o.connect(g).connect(this.out);
        o.start(at);
        o.stop(at+length+.02);
      };
      chord.forEach((pitch,i)=>note(pitch,i*.25,.13,1.55,9));
      note(chord[2]+12,1.8,.064,.09,3.8);
      if(step%3!==0)note(chord[3]+12,3.35,.045,.1,3.4);
    };
    phrase();
    this.interval=setInterval(phrase,5300);
  }
  stop() {
    clearInterval(this.interval);
    this.out.gain.setTargetAtTime(0,this.ctx.currentTime,.08);
    setTimeout(()=>this.out.disconnect(),550);
  }
}
