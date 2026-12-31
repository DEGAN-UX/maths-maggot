// Pure hall-of-fame logic. Timed games rank by points (desc); stopwatch games by time (asc).

export const HOF_SIZE = 10;

export function hofKey(settings) {
  const key = settings.mode === 'timed' ? `timed-${settings.duration}` : `stopwatch-${settings.target}`;
  return settings.knobel ? key + '-knobel' : key;
}

export function compare(mode, x, y) {
  if (mode === 'timed') return y.score - x.score || x.date - y.date;
  return x.timeMs - y.timeMs || x.date - y.date;
}

export function qualifies(list, mode, result) {
  if (list.length < HOF_SIZE) return true;
  const sorted = [...list].sort((x, y) => compare(mode, x, y));
  return compare(mode, result, sorted[HOF_SIZE - 1]) < 0;
}

// Returns { list, rank } where rank is 1-based (0 if it didn't make it).
export function insert(list, mode, entry) {
  const next = [...list, entry].sort((x, y) => compare(mode, x, y)).slice(0, HOF_SIZE);
  return { list: next, rank: next.indexOf(entry) + 1 };
}

export function sanitiseName(name) {
  return (name || '')
    .toLocaleUpperCase('de-DE')
    .replace(/[^A-Z0-9ÄÖÜẞ \-]/g, '')
    .trim()
    .slice(0, 12);
}
