import { OPS } from './questions.js';

export function localDay(d) {
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

function offset(d, delta) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 12);
}

const counts = () => ({ n: 0, correct: 0, ms: 0 });
function add(to, from) {
  to.n += from.n;
  to.correct += from.correct;
  to.ms += from.ms;
}

// Keep a compact daily record, including hourly activity for the Today chart.
// Each question contributes only its first answer, as in the original lifetime stats.
export function recordDay(stats, op, correct, ms, now = new Date()) {
  const day = stats.days[localDay(now)] ??= { ops: {}, hours: {} };
  for (const cell of [day.ops[op] ??= counts(), day.hours[now.getHours()] ??= counts()]) {
    cell.n++;
    if (correct) {
      cell.correct++;
      cell.ms += ms;
    }
  }
}

export function summary(stats, period, now = new Date()) {
  const today = localDay(now);
  const keys = Object.keys(stats.days).sort();
  const start = period === 'all' ? keys[0] || today : localDay(offset(now,
    period === 'week' ? -((now.getDay()+6)%7) : period === 'month' ? -29 : 0));
  const ops = Object.fromEntries(OPS.map(op => [op, counts()]));
  const series = new Map();
  const hourly = period === 'today';
  const monthly = period === 'all' && start < localDay(offset(now, -30));
  if (hourly) {
    for (let h=0; h<24; h++) series.set(h, counts());
  } else {
    const cursor = new Date(start + 'T12:00:00');
    if (monthly) cursor.setDate(1);
    while (localDay(cursor) <= today) {
      const key = localDay(cursor);
      series.set(monthly ? key.slice(0,7) : key, counts());
      if (monthly) cursor.setMonth(cursor.getMonth()+1);
      else cursor.setDate(cursor.getDate()+1);
    }
  }
  let dated = 0;
  for (const key of keys) {
    const day = stats.days[key];
    for (const [op, value] of Object.entries(day.ops)) {
      dated += value.n;
      if (key < start || key > today) continue;
      add(ops[op], value);
      if (!hourly) add(series.get(monthly ? key.slice(0,7) : key), value);
    }
    if (hourly && key === today) {
      for (const [h, v] of Object.entries(day.hours)) add(series.get(+h), v);
    }
  }
  const total = counts();
  let lifetime = 0;
  for (const op of OPS) {
    lifetime += stats.ops[op].n;
    if (period === 'all') ops[op] = stats.ops[op];
    add(total, ops[op]);
  }
  return { start, today, total, ops, series, monthly, hourly, undated: lifetime - dated };
}
