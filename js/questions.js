// Pure question/answer generation (no DOM) so it can be unit-tested with node --test.

export const OPS = ['add', 'sub', 'mul', 'div'];
export const SYMBOL = { add: '+', sub: '−', mul: '×', div: '÷' };
export const MIN_ANSWER = 1;
export const MAX_ANSWER = 100;

export const PRESETS = {
  easy: {
    ops: { add: true, sub: true, mul: false, div: false },
    add: { max: 10 },
    sub: { max: 10 },
    mul: { tables: [2, 5, 10], maxFactor: 5 },
    div: { tables: [2, 5, 10], maxQuotient: 5 },
  },
  medium: {
    ops: { add: true, sub: true, mul: true, div: false },
    add: { max: 20 },
    sub: { max: 20 },
    mul: { tables: [2, 3, 4, 5, 10], maxFactor: 10 },
    div: { tables: [2, 5, 10], maxQuotient: 10 },
  },
  hard: {
    ops: { add: true, sub: true, mul: true, div: true },
    add: { max: 100 },
    sub: { max: 100 },
    mul: { tables: [2, 3, 4, 5, 6, 7, 8, 9, 10], maxFactor: 10 },
    div: { tables: [2, 3, 4, 5, 6, 7, 8, 9, 10], maxQuotient: 10 },
  },
};

const randInt = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function keyOf(q) {
  return `${q.a}${q.op}${q.b}`;
}

function build(op, a, b) {
  const answer = op === 'add' ? a + b : op === 'sub' ? a - b : op === 'mul' ? a * b : a / b;
  return { op, a, b, answer, text: `${a} ${SYMBOL[op]} ${b}`, key: `${a}${op}${b}` };
}

// Normalised, safe copy of a difficulty config.
export function normalise(diff) {
  const d = structuredClone(diff);
  d.add.max = clamp(Math.round(d.add.max), 2, MAX_ANSWER);
  d.sub.max = clamp(Math.round(d.sub.max), 2, MAX_ANSWER);
  d.mul.tables = (d.mul.tables || []).filter((n) => n >= 1 && n <= 10);
  d.div.tables = (d.div.tables || []).filter((n) => n >= 1 && n <= 10);
  if (!d.mul.tables.length) d.mul.tables = [2];
  if (!d.div.tables.length) d.div.tables = [2];
  d.mul.maxFactor = clamp(Math.round(d.mul.maxFactor), 1, 10);
  d.div.maxQuotient = clamp(Math.round(d.div.maxQuotient), 1, 10);
  return d;
}

export function enabledOps(diff) {
  return OPS.filter((op) => diff.ops[op]);
}

// Does a previously-seen fact still fit the current settings?
export function isAllowed(q, diff) {
  if (!diff.ops[q.op]) return false;
  switch (q.op) {
    case 'add':
      return q.a >= 1 && q.b >= 1 && q.a + q.b <= diff.add.max;
    case 'sub':
      return q.a <= diff.sub.max && q.a - q.b >= MIN_ANSWER && q.b >= 1;
    case 'mul': {
      const ok = (t, f) => diff.mul.tables.includes(t) && f >= 1 && f <= diff.mul.maxFactor;
      return ok(q.a, q.b) || ok(q.b, q.a);
    }
    case 'div':
      return diff.div.tables.includes(q.b) && q.a % q.b === 0 && q.a / q.b >= 1 && q.a / q.b <= diff.div.maxQuotient;
    default:
      return false;
  }
}

function generateFor(op, diff, rng) {
  switch (op) {
    case 'add': {
      const answer = randInt(rng, 2, diff.add.max);
      const a = randInt(rng, 1, answer - 1);
      return build('add', a, answer - a);
    }
    case 'sub': {
      const a = randInt(rng, 2, diff.sub.max);
      const b = randInt(rng, 1, a - 1);
      return build('sub', a, b);
    }
    case 'mul': {
      const tbl = pick(rng, diff.mul.tables);
      // ×1 is boring – make it rare unless it's the only option
      const lo = diff.mul.maxFactor >= 2 && rng() < 0.9 ? 2 : 1;
      const f = randInt(rng, lo, diff.mul.maxFactor);
      return rng() < 0.5 ? build('mul', tbl, f) : build('mul', f, tbl);
    }
    case 'div': {
      const tbl = pick(rng, diff.div.tables);
      const lo = diff.div.maxQuotient >= 2 && rng() < 0.9 ? 2 : 1;
      const q = randInt(rng, lo, diff.div.maxQuotient);
      return build('div', tbl * q, tbl);
    }
  }
  throw new Error(`Unknown op ${op}`);
}

/**
 * Make the next question.
 * @param diff difficulty config
 * @param opts.rng random fn, opts.recent array of recent keys to avoid,
 *        opts.missed array of {op,a,b,weight} facts the child got wrong (spaced practice)
 */
export function makeQuestion(diff, { rng = Math.random, recent = [], missed = [] } = {}) {
  const ops = enabledOps(diff);
  if (!ops.length) throw new Error('No operations enabled');

  const candidates = missed.filter((m) => isAllowed(m, diff) && !recent.includes(`${m.a}${m.op}${m.b}`));
  if (candidates.length && rng() < 0.3) {
    const total = candidates.reduce((s, m) => s + (m.weight || 1), 0);
    let r = rng() * total;
    for (const m of candidates) {
      r -= m.weight || 1;
      if (r <= 0) return build(m.op, m.a, m.b);
    }
  }

  let q;
  for (let tries = 0; tries < 20; tries++) {
    q = generateFor(pick(rng, ops), diff, rng);
    if (!recent.includes(q.key)) break;
  }
  return q;
}

/**
 * Pick `count` unique numbers in 1..100, exactly one of which is the answer.
 * Roughly half are "plausible" mistakes (off-by-one, wrong operation, digit swaps).
 */
export function makeChoices(q, count, rng = Math.random) {
  const ans = q.answer;
  const set = new Set([ans]);
  const ok = (n) => Number.isInteger(n) && n >= MIN_ANSWER && n <= MAX_ANSWER && !set.has(n);

  const plausible = [ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10];
  const { a, b } = q;
  plausible.push(a + b, Math.abs(a - b), a * b, b !== 0 ? a / b : NaN, a, b);
  if (q.op === 'mul') plausible.push(ans + a, ans - a, ans + b, ans - b);
  if (ans >= 10 && ans % 10 !== 0) plausible.push(Number(String(ans).split('').reverse().join('')));

  const shuffled = plausible.sort(() => rng() - 0.5);
  const wantPlausible = Math.ceil((count - 1) / 2);
  for (const n of shuffled) {
    if (set.size > wantPlausible) break;
    if (ok(n)) set.add(n);
  }

  // Fill the rest from a band around the answer, then anywhere in range
  const lo = Math.max(MIN_ANSWER, Math.floor(ans * 0.5) - 5);
  const hi = Math.min(MAX_ANSWER, Math.ceil(ans * 1.5) + 10);
  let guard = 0;
  while (set.size < count && guard++ < 500) {
    const n = guard < 200 ? randInt(rng, lo, hi) : randInt(rng, MIN_ANSWER, MAX_ANSWER);
    if (ok(n)) set.add(n);
  }
  const arr = [...set];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
