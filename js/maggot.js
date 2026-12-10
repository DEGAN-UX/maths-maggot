// Maggot simulation + detailed procedural rendering on canvas.

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const SEGMENTS = 16;
const MAX_BEND = 0.42;
const LIGHT = { x: -0.45, y: -0.55 }; // highlight offset direction (light from top-left)

// Per-state motion parameters
const STATE = {
  crawl: { speed: 1, wave: 0.22, waveFreq: 1, swing: 0.28, peri: 1 },
  probe: { speed: 0.06, wave: 0.15, waveFreq: 0.8, swing: 0.25, peri: 0.4, sweep: 0.9 },
  thrash: { speed: 0.12, wave: 1.05, waveFreq: 2.4, swing: 0.4, peri: 0.6, curl: 0.7 },
  flee: { speed: 3.4, wave: 0.45, waveFreq: 2.4, swing: 0.4, peri: 2.4 },
  angry: { speed: 0, wave: 0.85, waveFreq: 4.5, swing: 0.5, peri: 2, curl: 0.5 },
};

function profile(u) {
  // u = 0 at the (pointed) head, 1 at the (blunt) tail
  if (u < 0.28) return 0.42 + 0.58 * Math.sin((u / 0.28) * (Math.PI / 2));
  if (u > 0.78) return 1 - 0.26 * Math.pow((u - 0.78) / 0.22, 2);
  return 1;
}

export class Maggot {
  constructor({ x, y, heading = rand(0, TAU), length = 150, entering = false }) {
    this.len = length;
    this.R = length * 0.125;
    this.segLen = length / (SEGMENTS - 1);
    this.heading = heading;
    this.pts = [];
    for (let i = 0; i < SEGMENTS; i++) {
      this.pts.push({ x: x - Math.cos(heading) * this.segLen * i, y: y - Math.sin(heading) * this.segLen * i });
    }
    this.render = this.pts.map((p) => ({ ...p }));
    this.phase = rand(0, TAU);
    this.freq = rand(1.2, 1.8);
    this.wPhase = rand(0, TAU);
    this.wFreq = rand(0.7, 1.2);
    this.baseSpeed = rand(30, 48) * (length / 150);
    this.wander = 0;
    this.turn = 0;
    this.state = 'crawl';
    this.stateT = rand(1, 4);
    this.fleeT = 0;
    this.fleeDir = 0;
    this.angryT = 0;
    this.entering = entering;
    // Smoothed animation amounts
    this.amp = { wave: 0.2, waveFreq: 1, swing: 0.28, sweep: 0, curl: 0, speed: 1, peri: 1 };
    this.number = null;
    this.numberAge = 99;
    this.golden = false;
    this.time = rand(0, 100);
    this.contract = new Array(SEGMENTS).fill(0);
    this.seed = Math.random() * 1000;
  }

  setNumber(n) {
    this.number = n;
    this.numberAge = 0;
  }

  get center() {
    return this.render[Math.floor(SEGMENTS * 0.45)];
  }

  get head() {
    return this.pts[0];
  }

  makeAngry() {
    this.angryT = 0.9;
  }

  scare(fromX, fromY, duration = rand(1, 2)) {
    const c = this.pts[Math.floor(SEGMENTS / 2)];
    this.fleeDir = Math.atan2(c.y - fromY, c.x - fromX) + rand(-0.4, 0.4);
    this.fleeT = duration;
  }

  _currentState() {
    if (this.angryT > 0) return 'angry';
    if (this.fleeT > 0) return 'flee';
    return this.state;
  }

  update(dt, bounds, others) {
    this.time += dt;
    this.numberAge += dt;
    this.angryT = Math.max(0, this.angryT - dt);
    this.fleeT = Math.max(0, this.fleeT - dt);

    // Behaviour state machine
    this.stateT -= dt;
    if (this.stateT <= 0) {
      if (this.state === 'crawl') {
        const r = Math.random();
        if (r < 0.22) this._setState('probe', rand(0.7, 1.6));
        else if (r < 0.32) this._setState('thrash', rand(0.5, 1.0));
        else {
          if (r < 0.5) this.wander += rand(-1.6, 1.6); // sudden change of mind
          this._setState('crawl', rand(1.5, 4.5));
        }
      } else {
        this._setState('crawl', rand(1.5, 4.5));
      }
    }

    const st = STATE[this._currentState()];
    const k = Math.min(1, dt * 5);
    for (const key of Object.keys(this.amp)) this.amp[key] = lerp(this.amp[key], st[key] ?? (key === 'waveFreq' || key === 'peri' ? 1 : 0), k);
    const a = this.amp;

    this.phase += TAU * this.freq * a.peri * dt;
    this.wPhase += TAU * this.wFreq * a.waveFreq * dt;

    this._steer(dt, bounds, others);

    // Peristaltic pulse: maggots surge forward in waves, then briefly anchor
    const pulse = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(this.phase), 2);
    const v = this.baseSpeed * a.speed * pulse;
    const headAng = this.heading + a.swing * Math.sin(this.wPhase);
    const h = this.pts[0];
    h.x += Math.cos(headAng) * v * dt;
    h.y += Math.sin(headAng) * v * dt;

    if (this.entering) {
      if (h.x > bounds.x + this.R * 2 && h.x < bounds.x + bounds.w - this.R * 2 && h.y > bounds.y + this.R * 2 && h.y < bounds.y + bounds.h - this.R * 2) {
        this.entering = false;
      }
    } else {
      h.x = Math.max(bounds.x + this.R, Math.min(bounds.x + bounds.w - this.R, h.x));
      h.y = Math.max(bounds.y + this.R, Math.min(bounds.y + bounds.h - this.R, h.y));
    }

    // Follow-the-leader body with a travelling contraction wave (tail → head)
    let prevAng = null;
    for (let i = 1; i < SEGMENTS; i++) {
      const c = Math.sin(this.phase + i * 0.75);
      this.contract[i] = c;
      const L = this.segLen * (1 + 0.13 * c);
      const p = this.pts[i];
      const q = this.pts[i - 1];
      let ang = Math.atan2(p.y - q.y, p.x - q.x);
      if (prevAng !== null) ang = prevAng + Math.max(-MAX_BEND, Math.min(MAX_BEND, wrap(ang - prevAng)));
      p.x = q.x + Math.cos(ang) * L;
      p.y = q.y + Math.sin(ang) * L;
      prevAng = ang;
    }
    this.contract[0] = this.contract[1];

    this._buildRenderSpine();
  }

  _setState(s, t) {
    this.state = s;
    this.stateT = t;
  }

  _steer(dt, b, others) {
    const h = this.pts[0];
    let desired = null;
    let strength = 0;

    // Wandering: slowly drifting random turn tendency
    this.wander += rand(-1, 1) * 2.2 * dt;
    this.wander = Math.max(-1.1, Math.min(1.1, this.wander)) * (1 - 0.15 * dt);
    let turn = this.wander * 0.9;

    // Stay away from edges
    const m = this.len * 0.75;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const dEdge = Math.min(h.x - b.x, b.x + b.w - h.x, h.y - b.y, b.y + b.h - h.y);
    if (this.entering) {
      desired = Math.atan2(cy - h.y, cx - h.x);
      strength = 2.5;
    } else if (dEdge < m) {
      desired = Math.atan2(cy + rand(-b.h, b.h) * 0.2 - h.y, cx + rand(-b.w, b.w) * 0.2 - h.x);
      strength = 3.2 * (1 - dEdge / m);
    }

    // Avoid other maggots' bodies (keeps numbers readable and tappable)
    let rx = 0;
    let ry = 0;
    const sep = this.R * 3.6;
    for (const o of others) {
      if (o === this) continue;
      for (let i = 0; i < SEGMENTS; i += 3) {
        const p = o.pts[i];
        const dx = h.x - p.x;
        const dy = h.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < sep * sep && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const w = (sep - d) / sep;
          rx += (dx / d) * w;
          ry += (dy / d) * w;
        }
      }
    }
    if (rx || ry) {
      const ang = Math.atan2(ry, rx);
      const mag = Math.min(1.5, Math.hypot(rx, ry));
      turn += wrap(ang - this.heading) * 2.2 * mag;
    }

    if (this.fleeT > 0) {
      desired = this.fleeDir;
      strength = Math.max(strength, 5);
    }
    if (desired !== null) turn += wrap(desired - this.heading) * strength;

    this.turn = lerp(this.turn, turn, Math.min(1, dt * 4));
    this.heading = wrap(this.heading + this.turn * dt);
  }

  // Visual-only deformation layered on top of the physical spine
  _buildRenderSpine() {
    const a = this.amp;
    const n = SEGMENTS;
    const pts = this.pts;
    const pivotF = 4;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = prev.x - next.x;
      let ty = prev.y - next.y;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const nx = -ty;
      const ny = tx;
      const u = i / (n - 1);
      // Travelling lateral wave, stronger toward both ends
      const env = 0.35 + 0.65 * Math.abs(u - 0.5) * 2;
      const w = a.wave * this.R * env * Math.sin(this.wPhase * 1.3 - u * 5.5);
      let x = p.x + nx * w;
      let y = p.y + ny * w;
      if (this.angryT > 0) {
        x += rand(-1.5, 1.5);
        y += rand(-1.5, 1.5);
      }
      this.render[i].x = x;
      this.render[i].y = y;
    }
    // Head probing sweep & body curl: rotate the front (and rear) around pivots
    const sweep = a.sweep * Math.sin(this.wPhase * 0.9) + a.curl * Math.sin(this.wPhase * 1.7);
    if (Math.abs(sweep) > 0.01) this._rotateRange(0, pivotF, sweep);
    if (a.curl > 0.01) this._rotateRange(n - 1, n - 1 - pivotF, a.curl * Math.sin(this.wPhase * 1.7 + 1.5));
  }

  _rotateRange(from, pivotIdx, angle) {
    const pv = this.render[pivotIdx];
    const dir = from < pivotIdx ? 1 : -1;
    for (let i = from; i !== pivotIdx; i += dir) {
      const f = Math.abs(pivotIdx - i) / Math.abs(pivotIdx - from);
      const ang = angle * f;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const r = this.render[i];
      const dx = r.x - pv.x;
      const dy = r.y - pv.y;
      r.x = pv.x + dx * c - dy * s;
      r.y = pv.y + dx * s + dy * c;
    }
  }

  // Distance from point to the body (0 = on spine); used for generous tap detection.
  hitDistance(x, y) {
    let best = Infinity;
    const n = SEGMENTS;
    for (let i = 0; i < n - 1; i++) {
      const p = this.render[i];
      const q = this.render[i + 1];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / l2));
      const d = Math.hypot(x - (p.x + dx * t), y - (p.y + dy * t)) - this.R * profile(i / (n - 1));
      if (d < best) best = d;
    }
    return best;
  }

  draw(ctx, skin, { showNumber = true, highlight = 0 } = {}) {
    drawMaggotBody(ctx, this.render, this.R, skin, {
      contract: this.contract,
      time: this.time,
      seed: this.seed,
      angry: Math.min(1, this.angryT / 0.3),
      golden: this.golden,
      highlight,
    });
    if (showNumber && this.number != null) this._drawNumber(ctx);
  }

  _drawNumber(ctx) {
    const c = this.center;
    const age = this.numberAge;
    // easeOutBack pop when a new number appears
    let s = 1;
    if (age < 0.35) {
      const t = age / 0.35;
      const c1 = 2.2;
      s = 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    if (s <= 0.01) return;
    const size = this.R * 1.5;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(s, s);
    ctx.font = `700 ${size}px Fredoka, "Arial Rounded MT Bold", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = 'rgba(25, 12, 4, 0.9)';
    ctx.strokeText(String(this.number), 0, size * 0.04);
    ctx.fillStyle = this.golden ? '#fff7cc' : '#ffffff';
    ctx.fillText(String(this.number), 0, size * 0.04);
    ctx.restore();
  }
}

// ---------- Rendering ----------

function geometry(sp, R, contract) {
  const n = sp.length;
  const L = [];
  const Rt = [];
  const T = [];
  const N = [];
  const r = [];
  for (let i = 0; i < n; i++) {
    const prev = sp[Math.max(0, i - 1)];
    const next = sp[Math.min(n - 1, i + 1)];
    let tx = prev.x - next.x;
    let ty = prev.y - next.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const nx = -ty;
    const ny = tx;
    const ri = R * profile(i / (n - 1)) * (1 - 0.07 * (contract ? contract[i] : 0));
    T.push({ x: tx, y: ty });
    N.push({ x: nx, y: ny });
    r.push(ri);
    L.push({ x: sp[i].x + nx * ri, y: sp[i].y + ny * ri });
    Rt.push({ x: sp[i].x - nx * ri, y: sp[i].y - ny * ri });
  }
  return { L, Rt, T, N, r, n };
}

function outlinePath(sp, g, scale = 1) {
  const { L, Rt, T, N, r, n } = g;
  const P = (side, i) => {
    const s = side[i];
    if (scale === 1) return s;
    return { x: sp[i].x + (s.x - sp[i].x) * scale, y: sp[i].y + (s.y - sp[i].y) * scale };
  };
  const path = new Path2D();
  const l0 = P(L, 0);
  path.moveTo(l0.x, l0.y);
  for (let i = 1; i < n - 1; i++) {
    const a = P(L, i);
    const b = P(L, i + 1);
    path.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  // Blunt rounded tail
  const tl = sp[n - 1];
  const ta = Math.atan2(N[n - 1].y, N[n - 1].x);
  path.arc(tl.x, tl.y, r[n - 1] * scale, ta, ta + Math.PI, false);
  for (let i = n - 2; i > 0; i--) {
    const a = P(Rt, i);
    const b = P(Rt, i - 1);
    path.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  // Pointed head
  const r0 = P(Rt, 0);
  path.lineTo(r0.x, r0.y);
  const tip = { x: sp[0].x + T[0].x * r[0] * 1.5 * scale, y: sp[0].y + T[0].y * r[0] * 1.5 * scale };
  path.quadraticCurveTo(tip.x + N[0].x * -r[0] * 0.5, tip.y + N[0].y * -r[0] * 0.5, tip.x, tip.y);
  path.quadraticCurveTo(tip.x + N[0].x * r[0] * 0.5, tip.y + N[0].y * r[0] * 0.5, l0.x, l0.y);
  path.closePath();
  return path;
}

function polyline(ctx, pts, from, to, ox = 0, oy = 0) {
  ctx.beginPath();
  ctx.moveTo(pts[from].x + ox, pts[from].y + oy);
  for (let i = from + 1; i < to; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    ctx.quadraticCurveTo(a.x + ox, a.y + oy, (a.x + b.x) / 2 + ox, (a.y + b.y) / 2 + oy);
  }
  ctx.lineTo(pts[to].x + ox, pts[to].y + oy);
}

export function drawMaggotBody(ctx, sp, R, skin, opts = {}) {
  const { contract = null, time = 0, seed = 0, angry = 0, golden = false, highlight = 0, shadow = true } = opts;
  const g = geometry(sp, R, contract);
  const { L, Rt, T, N, r, n } = g;
  const body = outlinePath(sp, g);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft drop shadow
  if (shadow) {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = R * 2.4;
    polyline(ctx, sp, 0, n - 1, R * 0.35, R * 0.55);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = R * 1.7;
    ctx.stroke();
  }

  // Glow for golden / highlighted maggots
  if (golden || highlight > 0) {
    ctx.save();
    ctx.shadowColor = golden ? 'rgba(255, 215, 80, 0.9)' : `rgba(120, 255, 160, ${highlight})`;
    ctx.shadowBlur = R * 1.5;
    ctx.fillStyle = skin.base;
    ctx.fill(body);
    ctx.restore();
  }

  // Base fill
  if (skin.pattern === 'rainbow') {
    const grad = ctx.createLinearGradient(sp[0].x, sp[0].y, sp[n - 1].x, sp[n - 1].y);
    const shift = (time * 40) % 360;
    for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, `hsl(${(shift + i * 55) % 360}, 85%, 66%)`);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = skin.base;
  }
  ctx.fill(body);

  ctx.save();
  ctx.clip(body);

  // Translucent gut contents (maggots are see-through!)
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = skin.gut;
  ctx.lineWidth = R * 0.62;
  polyline(ctx, sp, 3, n - 3, N[n >> 1].x * R * 0.12, N[n >> 1].y * R * 0.12);
  ctx.stroke();
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = R * 0.26;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Dark mouth-hook skeleton visible through the head
  ctx.strokeStyle = 'rgba(30, 15, 5, 0.55)';
  ctx.lineWidth = R * 0.12;
  ctx.beginPath();
  const hb = sp[2];
  ctx.moveTo(hb.x + N[2].x * r[2] * 0.25, hb.y + N[2].y * r[2] * 0.25);
  ctx.lineTo(sp[0].x + T[0].x * r[0] * 0.6, sp[0].y + T[0].y * r[0] * 0.6);
  ctx.lineTo(hb.x - N[2].x * r[2] * 0.25, hb.y - N[2].y * r[2] * 0.25);
  ctx.stroke();

  // Patterns
  if (skin.pattern === 'spots') {
    ctx.fillStyle = skin.patternColor;
    ctx.globalAlpha = 0.55;
    for (let i = 2; i < n - 1; i += 2) {
      const side = Math.sin(seed + i * 2.1) > 0 ? 1 : -1;
      const off = 0.35 + 0.3 * Math.abs(Math.sin(seed * 1.7 + i));
      ctx.beginPath();
      ctx.ellipse(sp[i].x + N[i].x * r[i] * off * side, sp[i].y + N[i].y * r[i] * off * side, r[i] * 0.28, r[i] * 0.2, Math.atan2(T[i].y, T[i].x), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (skin.pattern === 'stripes') {
    ctx.strokeStyle = skin.patternColor;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = R * 0.32;
    ctx.beginPath();
    for (let i = 2; i < n - 1; i += 2) creasePath(ctx, sp, g, i, 0.45);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Cylindrical shading: dark rim, lighter core
  ctx.strokeStyle = skin.dark;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = R * 0.95;
  ctx.stroke(body);
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = R * 0.5;
  ctx.stroke(body);
  ctx.globalAlpha = 1;

  // Segment creases (embossed rings)
  ctx.beginPath();
  for (let i = 1; i < n - 1; i++) creasePath(ctx, sp, g, i, 0.4);
  ctx.strokeStyle = skin.dark;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = Math.max(1, R * 0.08);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(T[n >> 1].x * R * 0.1, T[n >> 1].y * R * 0.1);
  ctx.strokeStyle = skin.light;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;

  // Tiny creeping welts along the underside edges
  ctx.fillStyle = skin.dark;
  ctx.globalAlpha = 0.35;
  for (let i = 2; i < n - 2; i++) {
    for (const side of [1, -1]) {
      const e = side === 1 ? L[i] : Rt[i];
      ctx.beginPath();
      ctx.arc(e.x - N[i].x * side * r[i] * 0.18, e.y - N[i].y * side * r[i] * 0.18, R * 0.055, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Wet highlight (fixed light direction)
  const ox = LIGHT.x * R * 0.55;
  const oy = LIGHT.y * R * 0.55;
  ctx.strokeStyle = skin.light;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = R * 0.6;
  polyline(ctx, sp, 1, n - 2, ox, oy);
  ctx.stroke();
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = R * 0.16;
  polyline(ctx, sp, 2, n - 4, ox * 1.25, oy * 1.25);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (skin.pattern === 'stars') {
    ctx.fillStyle = skin.patternColor;
    for (let i = 1; i < n - 1; i++) {
      for (let k = 0; k < 2; k++) {
        const off = Math.sin(seed + i * 3.7 + k * 9.1) * 0.75;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 2 + i + k * 3));
        ctx.globalAlpha = tw;
        ctx.beginPath();
        ctx.arc(sp[i].x + N[i].x * r[i] * off, sp[i].y + N[i].y * r[i] * off, R * (0.05 + 0.04 * k), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  if (skin.pattern === 'shine' || golden) {
    const idx = Math.floor(((time * 10) % (n * 2.5)));
    if (idx < n) {
      const p = sp[idx];
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R * 1.6);
      grad.addColorStop(0, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - R * 2, p.y - R * 2, R * 4, R * 4);
    }
  }

  // Posterior spiracles (the two little dark "eyes" on a maggot's rear)
  const ti = n - 2;
  for (const side of [1, -1]) {
    const px = sp[ti].x + N[ti].x * r[ti] * 0.32 * side - T[ti].x * r[ti] * 0.5;
    const py = sp[ti].y + N[ti].y * r[ti] * 0.32 * side - T[ti].y * r[ti] * 0.5;
    ctx.fillStyle = 'rgba(90, 50, 15, 0.85)';
    ctx.beginPath();
    ctx.ellipse(px, py, R * 0.16, R * 0.12, Math.atan2(T[ti].y, T[ti].x), 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(30, 12, 2, 0.9)';
    ctx.beginPath();
    ctx.arc(px, py, R * 0.06, 0, TAU);
    ctx.fill();
  }

  if (angry > 0) {
    ctx.fillStyle = `rgba(255, 30, 20, ${0.5 * angry})`;
    ctx.fill(body);
  }
  ctx.restore(); // end clip

  // Outline
  ctx.strokeStyle = skin.dark;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.stroke(body);
  ctx.globalAlpha = 1;

  // Mouth hooks
  const tip = { x: sp[0].x + T[0].x * r[0] * 1.5, y: sp[0].y + T[0].y * r[0] * 1.5 };
  ctx.strokeStyle = 'rgba(20, 8, 2, 0.9)';
  ctx.lineWidth = Math.max(1, R * 0.08);
  for (const side of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(tip.x - T[0].x * R * 0.25 + N[0].x * side * R * 0.06, tip.y - T[0].y * R * 0.25 + N[0].y * side * R * 0.06);
    ctx.quadraticCurveTo(
      tip.x + T[0].x * R * 0.05 + N[0].x * side * R * 0.14,
      tip.y + T[0].y * R * 0.05 + N[0].y * side * R * 0.14,
      tip.x + T[0].x * R * 0.12 + N[0].x * side * R * 0.03,
      tip.y + T[0].y * R * 0.12 + N[0].y * side * R * 0.03
    );
    ctx.stroke();
  }

  if (angry > 0) drawAngryFace(ctx, sp, g, R, angry);
  ctx.restore();
  return g;
}

function creasePath(ctx, sp, g, i, bow) {
  const { L, Rt, T, r } = g;
  ctx.moveTo(L[i].x, L[i].y);
  ctx.quadraticCurveTo(sp[i].x - T[i].x * r[i] * bow, sp[i].y - T[i].y * r[i] * bow, Rt[i].x, Rt[i].y);
}

function drawAngryFace(ctx, sp, g, R, amt) {
  const { T, N, r } = g;
  const i = 2;
  ctx.save();
  ctx.globalAlpha = amt;
  for (const side of [1, -1]) {
    const ex = sp[i].x + N[i].x * r[i] * 0.42 * side + T[i].x * R * 0.1;
    const ey = sp[i].y + N[i].y * r[i] * 0.42 * side + T[i].y * R * 0.1;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, R * 0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(ex + T[i].x * R * 0.06, ey + T[i].y * R * 0.06, R * 0.1, 0, TAU);
    ctx.fill();
    // Angry brow slanting toward the middle
    ctx.strokeStyle = '#2a0a00';
    ctx.lineWidth = R * 0.1;
    ctx.beginPath();
    ctx.moveTo(ex + T[i].x * R * 0.28 + N[i].x * side * R * 0.02, ey + T[i].y * R * 0.28 + N[i].y * side * R * 0.02);
    ctx.lineTo(ex + T[i].x * R * 0.18 + N[i].x * side * R * 0.3, ey + T[i].y * R * 0.18 + N[i].y * side * R * 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Squashed maggot ----------

export class Splat {
  constructor(maggot, skin) {
    this.sp = maggot.render.map((p) => ({ ...p }));
    this.R = maggot.R;
    this.skin = skin;
    this.t = 0;
    this.life = 2;
    const c = maggot.center;
    this.cx = c.x;
    this.cy = c.y;
    this.jitter = this.sp.map(() => rand(0.85, 1.3));
    this.drops = [];
    const count = 12 + Math.floor(Math.random() * 6);
    for (let i = 0; i < count; i++) {
      const base = this.sp[Math.floor(Math.random() * this.sp.length)];
      const ang = rand(0, TAU);
      const dist = rand(this.R * 1.2, this.R * 3.8);
      this.drops.push({ x: base.x + Math.cos(ang) * dist, y: base.y + Math.sin(ang) * dist, r: rand(this.R * 0.1, this.R * 0.42), goo: Math.random() < 0.5 });
    }
  }

  get done() {
    return this.t >= this.life;
  }

  update(dt) {
    this.t += dt;
  }

  draw(ctx) {
    const { sp, R, skin } = this;
    const spread = Math.min(1, this.t / 0.12);
    const alpha = this.t < 1.2 ? 1 : Math.max(0, 1 - (this.t - 1.2) / 0.8);
    const flat = 1 + 0.6 * spread;
    const g = geometry(sp, R * flat, null);
    g.r = g.r.map((r, i) => r * this.jitter[i]);
    for (let i = 0; i < g.n; i++) {
      g.L[i] = { x: sp[i].x + g.N[i].x * g.r[i], y: sp[i].y + g.N[i].y * g.r[i] };
      g.Rt[i] = { x: sp[i].x - g.N[i].x * g.r[i], y: sp[i].y - g.N[i].y * g.r[i] };
    }
    ctx.save();
    ctx.globalAlpha = alpha;

    // Goo puddle
    const puddle = outlinePath(sp, g, 1.45);
    ctx.fillStyle = 'rgba(200, 210, 120, 0.35)';
    ctx.fill(puddle);

    // Droplets
    for (const d of this.drops) {
      const r = d.r * spread;
      ctx.fillStyle = d.goo ? 'rgba(205, 215, 120, 0.8)' : skin.base;
      ctx.beginPath();
      ctx.arc(d.x, d.y, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(d.x - r * 0.3, d.y - r * 0.3, r * 0.3, 0, TAU);
      ctx.fill();
    }

    // Flattened body
    const body = outlinePath(sp, g);
    ctx.fillStyle = skin.base;
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    ctx.strokeStyle = skin.dark;
    ctx.globalAlpha = alpha * 0.5;
    ctx.lineWidth = R * 0.8;
    ctx.stroke(body);
    // Burst guts
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = skin.gut;
    ctx.lineWidth = R * 0.9;
    polyline(ctx, sp, 2, sp.length - 3, 0, 0);
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.4;
    ctx.fillStyle = 'rgba(220, 230, 140, 1)';
    for (let i = 2; i < sp.length - 2; i += 2) {
      ctx.beginPath();
      ctx.ellipse(sp[i].x + g.N[i].x * R * 0.3 * this.jitter[i], sp[i].y + g.N[i].y * R * 0.3, R * 0.35, R * 0.22, i, 0, TAU);
      ctx.fill();
    }
    // Wrinkles
    ctx.globalAlpha = alpha * 0.5;
    ctx.strokeStyle = skin.dark;
    ctx.lineWidth = Math.max(1, R * 0.08);
    ctx.beginPath();
    for (let i = 1; i < sp.length - 1; i++) creasePath(ctx, sp, g, i, 0.7 * this.jitter[i]);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = skin.dark;
    ctx.globalAlpha = alpha * 0.8;
    ctx.lineWidth = Math.max(1, R * 0.08);
    ctx.stroke(body);
    ctx.restore();
  }
}

// Static curled pose for previews (skins screen, title screen)
export function previewSpine(cx, cy, length, wiggle = 0) {
  const pts = [];
  const seg = length / (SEGMENTS - 1);
  let x = cx + length / 2;
  let y = cy;
  let ang = Math.PI;
  for (let i = 0; i < SEGMENTS; i++) {
    pts.push({ x, y });
    ang += 0.12 * Math.sin(i * 0.6 + wiggle);
    x += Math.cos(ang) * seg;
    y += Math.sin(ang) * seg;
  }
  return pts;
}
