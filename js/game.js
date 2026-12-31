import { Cards } from './knobel.js';
import { Maggot, Splat } from './maggot.js';
import { Effects } from './effects.js';
import { drawSoil } from './background.js';
import { makeQuestion, makeChoices, normalise } from './questions.js';
import { GOLDEN_SKIN, skinById } from './rewards.js';
import { audio } from './audio.js';
import { t, fmtTime } from './i18n.js';

const rand = (a, b) => a + Math.random() * (b - a);
const TAP_TOLERANCE = 24;
const CROWD_SHADES = [0.25, 0.36, 0.48];

// The world owns the canvases, maggots and render loop (used by the title screen too).
export class World {
  constructor({ bg, crowd, game, fx }) {
    this.bgCanvas = bg;
    this.crowdCanvas = crowd;
    this.crowdCtx = crowd.getContext('2d');
    this.canvas = game;
    this.fxCanvas = fx;
    this.ctx = game.getContext('2d');
    this.fxCtx = fx.getContext('2d');
    this.maggots = [];
    this.crowd = [];
    this.splats = [];
    this.fx = new Effects();
    this.skin = skinById('classic');
    this.topInset = 0;
    this.paused = false;
    this.onTap = null;
    this.onUpdate = null;
    this.shakeT = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.scatterCrowd(e.clientX, e.clientY);
      this.onTap?.(e.clientX, e.clientY);
    });
    this._frameAvg = 1 / 60;
    this._slowT = 0;
    this._last = performance.now();
    requestAnimationFrame((ts) => this._frame(ts));
  }

  resize() {
    const previous = this.w ? this.bounds : null;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    if (this.topInset && this.hudRoot) this.topInset = this.hudRoot.getBoundingClientRect().height;
    // Preserve the active question and move its targets into the new play area on rotation.
    if (previous && this.maggots.length) {
      const next = this.bounds;
      for (const m of this.maggots) {
        const dx = next.x + (m.head.x - previous.x) * next.w / previous.w - m.head.x;
        const dy = next.y + (m.head.y - previous.y) * next.h / previous.h - m.head.y;
        for (const p of m.pts) { p.x += dx; p.y += dy; }
      }
    }
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.canvas, this.fxCanvas]) {
      c.width = Math.round(this.w * this.dpr);
      c.height = Math.round(this.h * this.dpr);
    }
    if (!this.knobel) drawSoil(this.bgCanvas, this.w, this.h, this.dpr);
    // The crowd sits "deeper in the soil", so a lower resolution is fine and much cheaper.
    this.crowdScale = Math.min(1, this.dpr);
    this.crowdCanvas.width = Math.round(this.w * this.crowdScale);
    this.crowdCanvas.height = Math.round(this.h * this.crowdScale);
    this.maggotLength = Math.max(110, Math.min(190, Math.min(this.w, this.h) * 0.21));
    if (this.knobel) this.crowd = [];
    else this.populateCrowd();
  }

  // Background swarm: small, dim, untappable maggots deeper in the soil.
  // ~150 on a 1280×800 screen, scaled by area.
  populateCrowd() {
    const n = Math.round(Math.max(60, Math.min(200, (150 * this.w * this.h) / (1280 * 800))));
    this.crowd = [];
    for (let i = 0; i < n; i++) {
      const m = new Maggot({ x: rand(0, this.w), y: rand(0, this.h), length: this.maggotLength * rand(0.38, 0.62) });
      m.shade = Math.floor(rand(0, CROWD_SHADES.length));
      this.crowd.push(m);
    }
  }

  scatterCrowd(x, y, radius = 200) {
    for (const m of this.crowd) {
      const c = m.pts[8];
      if (Math.abs(c.x - x) < radius && Math.abs(c.y - y) < radius) m.scare(x, y, rand(0.6, 1.4));
    }
  }

  // If a slow device can't keep up, thin the crowd out rather than judder.
  _adaptCrowd(rawDt) {
    this._frameAvg += (rawDt - this._frameAvg) * 0.05;
    this._slowT = this._frameAvg > 1 / 40 ? this._slowT + rawDt : 0;
    if (this._slowT > 1.5 && this.crowd.length > 30) {
      this.crowd.length = Math.max(30, Math.floor(this.crowd.length * 0.75));
      this._slowT = 0;
      this._frameAvg = 1 / 60;
    }
  }

  // Batched by shade: a handful of strokes for the whole swarm instead of hundreds.
  _drawCrowd() {
    const ctx = this.crowdCtx;
    const s = this.crowdScale;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const R = this.maggotLength * 0.5 * 0.125;
    CROWD_SHADES.forEach((alpha, shade) => {
      ctx.beginPath();
      for (const m of this.crowd) {
        if (m.shade !== shade) continue;
        const p = m.render;
        ctx.moveTo(p[0].x, p[0].y);
        for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
      }
      ctx.lineWidth = R * 1.7;
      ctx.strokeStyle = `rgba(165,145,110,${alpha})`;
      ctx.stroke();
      ctx.lineWidth = R * 0.55;
      ctx.strokeStyle = `rgba(240,228,200,${alpha * 0.55})`;
      ctx.stroke();
    });
  }

  get bounds() {
    const pad = 6;
    return { x: pad, y: this.topInset + pad, w: this.w - pad * 2, h: this.h - this.topInset - pad * 2 };
  }

  populate(count) {
    this.maggots = [];
    this.splats = [];
    this.cards = this.knobel ? new Cards() : null;
    if (this.cards) return;
    const b = this.bounds;
    for (let i = 0; i < count; i++) {
      let x;
      let y;
      let tries = 0;
      do {
        x = rand(b.x + this.maggotLength * 0.6, b.x + b.w - this.maggotLength * 0.6);
        y = rand(b.y + this.maggotLength * 0.4, b.y + b.h - this.maggotLength * 0.4);
      } while (tries++ < 30 && this.maggots.some((m) => Math.hypot(m.head.x - x, m.head.y - y) < this.maggotLength * 0.8));
      this.maggots.push(new Maggot({ x, y, length: this.maggotLength * rand(0.92, 1.08) }));
    }
  }

  spawnFromEdge() {
    if (this.cards) return;
    const b = this.bounds;
    const L = this.maggotLength;
    const edge = Math.floor(Math.random() * 4);
    let x;
    let y;
    if (edge === 0) [x, y] = [b.x - L * 0.3, rand(b.y + L, b.y + b.h - L)];
    else if (edge === 1) [x, y] = [b.x + b.w + L * 0.3, rand(b.y + L, b.y + b.h - L)];
    else if (edge === 2) [x, y] = [rand(b.x + L, b.x + b.w - L), b.y + b.h + L * 0.3];
    else [x, y] = [rand(b.x + L, b.x + b.w - L), b.y - L * 0.3];
    const heading = Math.atan2(b.y + b.h / 2 - y, b.x + b.w / 2 - x);
    const m = new Maggot({ x, y, heading, length: L * rand(0.92, 1.08), entering: true });
    this.maggots.push(m);
    return m;
  }

  hitTest(x, y) {
    if (this.cards) return this.cards.hit(x, y);
    let best = null;
    let bestD = TAP_TOLERANCE;
    for (const m of this.maggots) {
      const d = m.hitDistance(x, y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  shake(t = 0.25) {
    this.shakeT = t;
  }

  _frame(ts) {
    const rawDt = (ts - this._last) / 1000;
    const dt = Math.min(0.05, rawDt);
    this._last = ts;
    if (!this.paused) {
      const b = this.bounds;
      const all = { x: 0, y: 0, w: this.w, h: this.h };
      for (const m of this.crowd) m.update(dt, all, []);
      for (const m of this.maggots) m.update(dt, b, this.maggots);
      if (this.cards) this.cards.time += dt;
      else if (rawDt < 0.5) this._adaptCrowd(rawDt);
      for (const s of this.splats) s.update(dt);
      this.splats = this.splats.filter((s) => !s.done);
      this.fx.update(dt);
      this.onUpdate?.(dt);
      this.shakeT = Math.max(0, this.shakeT - dt);
    }
    this._draw();
    requestAnimationFrame((t2) => this._frame(t2));
  }

  _draw() {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.shakeT > 0) ctx.translate(rand(-6, 6) * this.shakeT * 4, rand(-6, 6) * this.shakeT * 4);
    if (this.cards) this.cards.draw(ctx, this.bounds, this.showNumbers);
    else if (!this.knobel) this._drawCrowd();
    for (const s of this.splats) s.draw(ctx);
    for (const m of this.maggots) {
      m.draw(ctx, m.golden ? GOLDEN_SKIN : this.skin, { showNumber: this.showNumbers !== false });
      if (m.golden && Math.random() < 0.3) {
        const c = m.center;
        this.fx.sparkle(c.x, c.y, 1);
      }
    }
    const f = this.fxCtx;
    f.setTransform(dpr, 0, 0, dpr, 0, 0);
    f.clearRect(0, 0, this.w, this.h);
    this.fx.draw(f);
  }
}

// One play session.
export class Game {
  constructor(world, { settings, store, hud, onEnd, onQuit }) {
    this.world = world;
    this.settings = settings;
    this.store = store;
    this.hud = hud;
    this.onEnd = onEnd;
    this.onQuit = onQuit;
    this.diff = normalise(settings.difficulty);
    this.timed = settings.mode === 'timed';
    this.durationMs = settings.duration * 1000;
    this.target = settings.target;

    this.elapsed = 0;
    this.penaltyMs = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.correct = 0;
    this.wrong = 0;
    this.fastAnswers = 0;
    this.goldens = 0;
    this.recent = [];
    this.q = null;
    this.qWrong = false;
    this.state = 'idle';
    this.lastTick = null;
    this.lastTap = null;
  }

  start() {
    const w = this.world;
    w.hudRoot = this.hud.root;
    w.topInset = this.hud.root.getBoundingClientRect().height;
    w.skin = skinById(this.store.progress.skin);
    w.populate(this.settings.maggots);
    w.showNumbers = false;
    w.fx.clear();
    w.onTap = (x, y) => this._tap(x, y);
    w.onUpdate = (dt) => this._update(dt);
    w.paused = false;
    this._renderHud();
    this.hud.question.textContent = '';
    this.hud.slot.textContent = '';
    this.hud.equals.style.visibility = 'hidden';
    this._countdown();
  }

  _countdown() {
    this.state = 'countdown';
    const token = (this.cdToken = (this.cdToken || 0) + 1);
    const seq = ['3', '2', '1', t('go')];
    seq.forEach((s, i) => {
      setTimeout(() => {
        if (this.state !== 'countdown' || token !== this.cdToken) return;
        this.hud.big(s, i === seq.length - 1 ? 'go' : 'count');
        audio.countdown(i === seq.length - 1);
        if (i === seq.length - 1) {
          audio.startMusic();
          this.world.showNumbers = true;
          this.hud.equals.style.visibility = '';
          this._nextQuestion();
        }
      }, i * 800);
    });
  }

  _update(dt) {
    if (this.state !== 'playing' && this.state !== 'celebrating') return;
    this.elapsed += dt * 1000;
    if (this.timed) {
      const remaining = this.durationMs - this.elapsed;
      const secs = Math.ceil(remaining / 1000);
      if (remaining <= 10000) audio.setIntensity(1);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) {
        this.lastTick = secs;
        audio.tick();
      }
      if (remaining <= 0) {
        this._finish();
        return;
      }
    }
    this._renderClock();
  }

  _renderClock() {
    const h = this.hud;
    if (this.timed) {
      const remaining = Math.max(0, this.durationMs - this.elapsed);
      const s = Math.ceil(remaining / 1000);
      h.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      h.timer.classList.toggle('danger', remaining <= 10000);
      h.bar.style.transform = `scaleX(${remaining / this.durationMs})`;
    } else {
      h.timer.textContent = fmtTime(this.elapsed + this.penaltyMs);
      h.bar.style.transform = `scaleX(${this.correct / this.target})`;
    }
  }

  _renderHud() {
    const h = this.hud;
    h.score.textContent = this.score;
    h.progress.textContent = this.timed ? '' : `${this.settings.knobel ? '✓' : '🐛'} ${this.correct} / ${this.target}`;
    const mult = this._multiplier();
    h.combo.textContent = mult > 1 ? `×${mult} 🔥` : this.combo > 0 ? `${t('combo')} ${this.combo}` : '';
    h.combo.className = `combo m${mult}`;
    this._renderClock();
  }

  _multiplier() {
    const c = this.combo;
    return c >= 10 ? 4 : c >= 6 ? 3 : c >= 3 ? 2 : 1;
  }

  _nextQuestion() {
    const w = this.world;
    const q = makeQuestion(this.diff, { recent: this.recent, missed: this.store.missedList() });
    this.q = q;
    this.qWrong = false;
    this.recent = [q.key, ...this.recent].slice(0, 6);
    if (w.cards) w.cards.deal(makeChoices(q, this.settings.maggots));
    else this._assignMaggots(q);
    this._showQuestion(q);
  }

  _assignMaggots(q) {
    const w = this.world;
    const choices = makeChoices(q, w.maggots.length);

    // Give the answer to a maggot that's fully on-screen and not where the child just tapped
    const b = w.bounds;
    const inside = (m) => m.pts.every((p) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h);
    const settled = w.maggots.filter((m) => !m.entering && inside(m));
    let pool = settled.filter((m) => !this.lastTap || Math.hypot(m.center.x - this.lastTap.x, m.center.y - this.lastTap.y) > 160);
    if (!pool.length) pool = settled;
    if (!pool.length) {
      // Fallback: the maggot whose middle is furthest inside the play area
      const depth = (m) => Math.min(m.center.x - b.x, b.x + b.w - m.center.x, m.center.y - b.y, b.y + b.h - m.center.y);
      pool = [w.maggots.reduce((a, m) => (depth(m) > depth(a) ? m : a))];
    }
    const answerMaggot = pool[Math.floor(Math.random() * pool.length)];
    const others = choices.filter((n) => n !== q.answer);
    for (const m of w.maggots) {
      m.setNumber(m === answerMaggot ? q.answer : others.pop());
      m.golden = false;
    }
    // Occasional golden maggot – random, so it never gives the answer away
    if (Math.random() < 0.25) w.maggots[Math.floor(Math.random() * w.maggots.length)].golden = true;

  }

  _showQuestion(q) {
    this.hud.question.textContent = q.text;
    this.hud.slot.textContent = '?';
    this.hud.slot.classList.remove('filled', 'celebrate');
    this.hud.popEquation();
    this.qStart = this.elapsed;
    this.state = 'playing';
    this._speak(q);
  }

  _speak(q) {
    if (!this.settings.voice || !('speechSynthesis' in window)) return;
    const words = t('speak');
    const u = new SpeechSynthesisUtterance(`${q.a} ${words[q.op]} ${q.b}`);
    u.lang = t('speechLang');
    const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-').startsWith(u.lang.slice(0, 2)));
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onend = u.onerror = () => {
      if (this._utter === u) audio.setSpeaking(false);
    };
    this._utter = u;
    speechSynthesis.cancel();
    audio.setSpeaking(true);
    speechSynthesis.speak(u);
  }

  _tap(x, y) {
    if (this.state !== 'playing') return;
    const w = this.world;
    const m = w.hitTest(x, y);
    if (!m || m.number == null) {
      w.fx.ring(x, y, 'rgba(255,255,255,0.4)');
      return;
    }
    this.lastTap = { x, y };
    if (m.number === this.q.answer) this._correct(m);
    else this._wrong(m, x, y);
  }

  _correct(m) {
    const w = this.world;
    const ms = this.elapsed - this.qStart;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.correct++;
    if (ms < 2000) this.fastAnswers++;
    const speedBonus = ms < 2000 ? 10 : ms < 4000 ? 5 : 0;
    const mult = this._multiplier();
    const golden = m.golden;
    const pts = (10 + speedBonus) * mult * (golden ? 3 : 1);
    this.score += pts;
    if (golden) this.goldens++;
    if (!this.qWrong) this.store.recordAnswer(this.q, true, ms);

    const c = { ...m.center };
    audio.correct(this.combo);
    if (w.cards) w.cards.react(m, true);
    else {
      audio.squish();
      w.splats.push(new Splat(m, golden ? GOLDEN_SKIN : w.skin));
      w.maggots = w.maggots.filter((o) => o !== m);
      w.fx.goo(c.x, c.y, (golden ? GOLDEN_SKIN : w.skin).base);
    }
    w.fx.text(c.x, c.y - 30, `+${pts}`, { color: golden ? '#ffd54a' : '#9dff8a', size: 44 });
    if (golden) {
      audio.golden();
      w.fx.text(c.x, c.y - 80, t('golden'), { color: '#ffd54a', size: 56, life: 1.4 });
      w.fx.confetti(c.x, c.y, 40, 0.7);
    }
    if (this.combo === 10) w.fx.text(w.w / 2, w.h / 2, t('frenzy'), { color: '#ff7b39', size: 90, life: 1.5, vy: -40 });
    for (const o of w.maggots) {
      if (Math.hypot(o.center.x - c.x, o.center.y - c.y) < 220) o.scare(c.x, c.y, rand(0.5, 1));
    }
    this._renderHud();
    this.hud.bumpScore();

    this.state = 'celebrating';
    const number = m.number;
    this.hud.flyNumber(number, c.x, c.y, () => {
      this.hud.slot.textContent = number;
      this.hud.slot.classList.add('filled', 'celebrate');
      audio.celebrate();
      const r = this.hud.slot.getBoundingClientRect();
      w.fx.confetti(r.left + r.width / 2, r.top + r.height / 2, 45, 0.8);
    });

    const done = !this.timed && this.correct >= this.target;
    setTimeout(() => {
      if (this.state !== 'celebrating') return;
      if (done) {
        this._finish();
        return;
      }
      this.world.spawnFromEdge();
      this._nextQuestion();
    }, done ? 700 : 1050);
  }

  _wrong(m, x, y) {
    const w = this.world;
    this.combo = 0;
    this.wrong++;
    if (!this.qWrong) {
      this.qWrong = true;
      this.store.recordAnswer(this.q, false, 0);
    }
    if (w.cards) w.cards.react(m, false);
    else {
      m.makeAngry();
      audio.angry();
      w.shake(0.2);
    }
    for (const o of w.maggots) {
      if (o !== m && Math.hypot(o.center.x - x, o.center.y - y) < 300) o.scare(x, y);
    }
    if (this.settings.penalty) {
      if (this.timed) {
        const loss = Math.min(5, this.score);
        this.score -= loss;
        if (loss) w.fx.text(x, y - 30, `−${loss}`, { color: '#ff6b6b', size: 40 });
      } else {
        this.penaltyMs += 3000;
        w.fx.text(x, y - 30, '+3s', { color: '#ff6b6b', size: 40 });
      }
    }
    this._renderHud();
  }

  pause() {
    if (this.state !== 'playing' && this.state !== 'celebrating' && this.state !== 'countdown') return false;
    this.prevState = this.state === 'countdown' ? 'countdown' : this.state;
    this.state = 'paused';
    this.world.paused = true;
    audio.stopMusic();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    return true;
  }

  resume() {
    if (this.state !== 'paused') return;
    this.world.paused = false;
    if (this.prevState === 'countdown') {
      this._countdown();
      return;
    }
    this.state = this.prevState;
    audio.startMusic();
    if (this.timed && this.durationMs - this.elapsed <= 10000) audio.setIntensity(1);
    if (this.state === 'celebrating') {
      // The celebration timeout may have fired while paused
      setTimeout(() => {
        if (this.state === 'celebrating') {
          if (!this.timed && this.correct >= this.target) this._finish();
          else {
            this.world.spawnFromEdge();
            this._nextQuestion();
          }
        }
      }, 400);
    }
  }

  quit() {
    this.state = 'over';
    this._teardown();
    this.onQuit?.();
  }

  _teardown() {
    audio.stopMusic();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.world.onTap = null;
    this.world.onUpdate = null;
    this.world.paused = false;
  }

  _finish() {
    if (this.state === 'over') return;
    this.state = 'over';
    this._renderClock();
    this._teardown();
    audio.timeUp();
    this.world.showNumbers = false;
    this.hud.big(this.timed ? t('timeUp') : t('finished'), 'end');
    const taps = this.correct + this.wrong;
    const result = {
      mode: this.settings.mode,
      score: this.score,
      timeMs: Math.round(this.elapsed + this.penaltyMs),
      correct: this.correct,
      wrong: this.wrong,
      accuracy: taps ? this.correct / taps : 0,
      bestCombo: this.bestCombo,
      fastAnswers: this.fastAnswers,
      goldens: this.goldens,
      completed: true,
    };
    setTimeout(() => this.onEnd?.(result), 1700);
  }
}
