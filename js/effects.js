// Particle effects for the overlay canvas (drawn above the HUD).
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const CONFETTI = ['#ff4d6d', '#ffd23f', '#3bceac', '#4cc9f0', '#b388ff', '#ff9f1c', '#80ff72'];

export class Effects {
  constructor() {
    this.parts = [];
    this.texts = [];
  }

  clear() {
    this.parts.length = 0;
    this.texts.length = 0;
  }

  confetti(x, y, count = 60, spread = 1) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const v = rand(150, 520) * spread;
      this.parts.push({
        type: 'confetti', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, g: 700, drag: 1.6,
        life: rand(1, 1.8), t: 0, size: rand(6, 12), rot: rand(0, TAU), vr: rand(-12, 12),
        color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)],
      });
    }
  }

  goo(x, y, color, count = 18) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const v = rand(80, 380);
      this.parts.push({
        type: 'drop', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, drag: 5,
        life: rand(0.35, 0.7), t: 0, size: rand(3, 9), color: Math.random() < 0.5 ? color : 'rgba(210,220,130,0.9)',
      });
    }
  }

  sparkle(x, y, count = 2, color = '#fff3a0') {
    for (let i = 0; i < count; i++) {
      this.parts.push({
        type: 'spark', x: x + rand(-20, 20), y: y + rand(-12, 12), vx: rand(-20, 20), vy: rand(-50, -10), g: 0, drag: 1,
        life: rand(0.4, 0.9), t: 0, size: rand(2, 5), color,
      });
    }
  }

  ring(x, y, color = '#ffffff') {
    this.parts.push({ type: 'ring', x, y, vx: 0, vy: 0, g: 0, drag: 0, life: 0.45, t: 0, size: 10, color });
  }

  text(x, y, str, { color = '#fff', size = 40, life = 1.1, vy = -90 } = {}) {
    this.texts.push({ x, y, str, color, size, life, t: 0, vy });
  }

  update(dt) {
    for (const p of this.parts) {
      p.t += dt;
      p.vx *= 1 - Math.min(1, p.drag * dt);
      p.vy *= 1 - Math.min(1, p.drag * dt);
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const t of this.texts) {
      t.t += dt;
      t.y += t.vy * dt;
      t.vy *= 1 - Math.min(1, 2 * dt);
    }
    this.texts = this.texts.filter((t) => t.t < t.life);
  }

  draw(ctx) {
    for (const p of this.parts) {
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = Math.max(0, Math.min(1, a * 1.5));
      ctx.fillStyle = p.color;
      if (p.type === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.abs(Math.sin(p.rot * 0.7)) + 0.2);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else if (p.type === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10 + (p.t / p.life) * 70, 0, TAU);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.type === 'spark' ? a : 1), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const k = t.t / t.life;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15));
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.font = `700 ${t.size * pop}px Fredoka, sans-serif`;
      ctx.lineWidth = t.size * 0.16;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
}
