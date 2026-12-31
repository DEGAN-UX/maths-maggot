// The portrait and hand share an atlas. Draw the sleeve between the two pivots.
const sprite = new Image();
sprite.src = new URL('../assets/knobel.webp', import.meta.url).href;
export const portraitLoaded = sprite.decode().catch(() => {});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const sleeve = new Path2D('M879 855 Q886 844 931 810 L1016 743 Q1040 740 1090 825 L979 945 Q921 993 877 945 Q841 902 879 855');
const cuff = new Path2D('M974 776 Q986 838 1049 866 L1054 860 Q994 836 979 772Z');
function pivot(ctx, x, y, degrees) {
  ctx.translate(x, y);
  ctx.rotate(degrees * Math.PI / 180);
  ctx.translate(-x, -y);
}

export function portrait(ctx, x, y, size, time, puzzled = false) {
  if (!sprite.naturalWidth) return;
  const t = reduced.matches ? 1 : Math.min(time, 1);
  const lift = Math.sin(Math.PI * t) ** 2;
  const wave = lift * Math.sin(5 * Math.PI * t);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 1200, size / 1200);
  ctx.translate(-100, 0);
  if (puzzled) pivot(ctx, 610, 1000, -7 * lift);
  else ctx.translate(0, -38 * lift);
  ctx.drawImage(sprite, 0, 0, 500, 600, 0, 0, 1000, 1200);
  pivot(ctx, 924, 895, puzzled ? 12 * lift : -36 * lift + 9 * wave);
  ctx.fillStyle = '#ffedcd';
  ctx.fill(sleeve);
  ctx.fillStyle = '#ddb68c';
  ctx.fill(cuff);
  pivot(ctx, 1050, 780, puzzled ? 0 : -13 * lift + 15 * wave);
  ctx.drawImage(sprite, 500, 0, 156, 600, 1000, 0, 312, 1200);
  ctx.restore();
}

export class Cards {
  constructor() {
    this.items = [];
    this.time = 0;
  }
  deal(numbers) {
    const bonus = Math.random() < .25 ? Math.floor(Math.random() * numbers.length) : -1;
    this.items = numbers.map((number, i) => ({ number, golden: i === bonus }));
    this.selected = null;
  }
  react(item, correct) {
    this.time = 0;
    this.selected = item;
    this.correct = correct;
  }
  hit(x, y) {
    return this.items.find(m => m.center && Math.abs(m.center.x - x) <= this.width / 2 &&
      Math.abs(m.center.y - y) <= this.height / 2);
  }
  draw(ctx, b, visible) {
    const portraitMode = b.w < b.h || b.w < 500;
    const size = portraitMode ? Math.min(b.w * .46, b.h * .29, Math.max(62, b.h - 260)) : Math.min(b.w * .32, b.h * .88);
    portrait(ctx, portraitMode ? (b.w-size)/2 : 0, portraitMode ? b.y : b.y + (b.h-size)/2,
      size, this.time, this.selected && !this.correct);
    if (!visible || !this.items.length) return;
    const n = this.items.length;
    const cols = portraitMode ? (n <= 12 ? 3 : 4) : (n <= 9 ? 3 : n <= 16 ? 4 : 5);
    const rows = Math.ceil(n / cols);
    const left = b.x + (portraitMode ? 0 : size + b.w * .015);
    const top = b.y + (portraitMode ? size : 0);
    const available = b.y + b.h - top;
    const dx = (b.x + b.w - left) / cols, dy = available * .94 / rows;
    this.width = Math.min(dx * .91, dy * 1.4);
    this.height = Math.min(dy * .84, dx * .83);
    const w = this.width, h = this.height;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + Math.min(h * .54, w * .36) + 'px Fredoka, sans-serif';
    this.items.forEach((m, i) => {
      const row = Math.floor(i / cols);
      const offset = (cols - Math.min(cols, n - row * cols)) / 2;
      const x = left + (offset + i % cols + .5) * dx;
      const y = top + available * .03 + (row + .5) * dy;
      m.center = { x, y };
      const active = m === this.selected && (this.correct || this.time < .65);
      ctx.fillStyle = active ? (this.correct ? '#acff94' : '#ffad97') : m.golden ? '#ffd54a' : '#fff5da';
      ctx.shadowColor = '#043340';
      ctx.shadowOffsetY = Math.min(7, h * .08);
      ctx.beginPath();
      ctx.roundRect(x - w/2, y - h/2, w, h, h * .19);
      ctx.fill();
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#11354a';
      ctx.fillText(m.number, x, y + h * .03, w * .85);
    });
    ctx.restore();
  }
}
