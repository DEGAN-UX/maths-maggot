// Static dark-soil background, rendered once per resize.
export function drawSoil(canvas, w, h, dpr) {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const g = ctx.createRadialGradient(w * 0.5, h * 0.55, 0, w * 0.5, h * 0.55, Math.max(w, h) * 0.75);
  g.addColorStop(0, '#2a1d13');
  g.addColorStop(0.6, '#1a120b');
  g.addColorStop(1, '#090604');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  // Clumps of darker/lighter earth
  for (let i = 0; i < 60; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 40 + rnd() * 140;
    const cg = ctx.createRadialGradient(x, y, 0, x, y, r);
    const light = rnd() < 0.5;
    cg.addColorStop(0, light ? 'rgba(70, 48, 30, 0.22)' : 'rgba(5, 3, 2, 0.3)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Grain
  const grains = Math.floor((w * h) / 90);
  for (let i = 0; i < grains; i++) {
    const v = rnd();
    ctx.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.2 + rnd() * 0.3})` : `rgba(${110 + rnd() * 60}, ${80 + rnd() * 40}, ${50 + rnd() * 30}, ${0.08 + rnd() * 0.18})`;
    const s = 0.6 + rnd() * 1.8;
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }

  // Pebbles
  for (let i = 0; i < Math.floor((w * h) / 45000); i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const rx = 4 + rnd() * 14;
    const ry = rx * (0.55 + rnd() * 0.35);
    const rot = rnd() * Math.PI;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.25, ry * 0.35, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    const pg = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, 0, 0, 0, rx);
    const tone = 60 + rnd() * 50;
    pg.addColorStop(0, `rgb(${tone + 40}, ${tone + 30}, ${tone + 20})`);
    pg.addColorStop(1, `rgb(${tone * 0.45}, ${tone * 0.38}, ${tone * 0.3})`);
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // A few dark leaf & twig silhouettes
  for (let i = 0; i < 7; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const s = 25 + rnd() * 35;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * Math.PI * 2);
    ctx.fillStyle = `rgba(${30 + rnd() * 20}, ${20 + rnd() * 15}, 8, 0.55)`;
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.quadraticCurveTo(0, -s * 0.55, s, 0);
    ctx.quadraticCurveTo(0, s * 0.55, -s, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-s * 1.15, 0);
    ctx.lineTo(s, 0);
    ctx.stroke();
    ctx.restore();
  }
  for (let i = 0; i < 6; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const l = 40 + rnd() * 80;
    const a = rnd() * Math.PI;
    ctx.strokeStyle = 'rgba(45, 30, 18, 0.6)';
    ctx.lineWidth = 2 + rnd() * 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 8, y + Math.sin(a) * l * 0.5 - 6, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }

  // Vignette
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.65)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}
