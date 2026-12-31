import { localDay, recordDay } from './history.js';
// Persistence in IndexedDB. State is loaded once at startup and kept in memory;
// every save() writes the changed sections back. Falls back to memory-only if IndexedDB is unavailable.
import { PRESETS } from './questions.js';
import * as hof from './halloffame.js';

const DB_NAME = 'maths-maggots';
const DB_VERSION = 1;
const STORE = 'state';
const SECTIONS = ['settings', 'hof', 'progress', 'stats'];

function defaultSettings() {
  const de = (navigator.language || '').toLowerCase().startsWith('de');
  return {
    lang: de ? 'de' : 'en',
    mode: 'timed',
    duration: 60,
    target: 15,
    maggots: 12,
    knobel: false,
    preset: 'easy',
    difficulty: structuredClone(PRESETS.easy),
    penalty: true,
    voice: true,
    music: true,
    sfx: true,
    musicVolume: 0.35,
  };
}

function defaultState() {
  return {
    settings: defaultSettings(),
    hof: {},
    progress: {
      lifetimePoints: 0,
      skin: 'classic',
      badges: {},
      lastName: '',
      lastPlayDay: null,
      dayStreak: 0,
      bestDayStreak: 0,
      personalBest: {},
    },
    stats: {
      lessons: [],
      days: {},
      gamesPlayed: 0,
      totalSquashed: 0,
      ops: {
        add: { n: 0, correct: 0, ms: 0 },
        sub: { n: 0, correct: 0, ms: 0 },
        mul: { n: 0, correct: 0, ms: 0 },
        div: { n: 0, correct: 0, ms: 0 },
      },
      missed: {},
      recent: [],
    },
  };
}

// Deep-merge saved data over defaults so new fields added in later versions get defaults.
function merge(base, saved) {
  if (saved === undefined || saved === null) return base;
  if (typeof saved !== 'object' || Array.isArray(saved) || typeof base !== 'object' || base === null || Array.isArray(base)) return saved;
  const out = { ...base };
  for (const k of Object.keys(saved)) out[k] = k in base ? merge(base[k], saved[k]) : saved[k];
  return out;
}

const reqP = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

class Store {
  constructor() {
    this.state = defaultState();
    this.db = null;
    this._pending = Promise.resolve();
  }

  async load() {
    try {
      this.db = await openDb();
      const tx = this.db.transaction(STORE, 'readonly');
      const os = tx.objectStore(STORE);
      const values = await Promise.all(SECTIONS.map((s) => reqP(os.get(s))));
      const base = defaultState();
      SECTIONS.forEach((s, i) => (this.state[s] = merge(base[s], values[i])));
      // Ask the browser not to evict our data under storage pressure
      navigator.storage?.persist?.().catch(() => {});
    } catch (e) {
      console.warn('IndexedDB not available, progress will not be saved', e);
      this.db = null;
    }
    return this;
  }

  // Writes are serialised so a later save never lands before an earlier one.
  save(sections = SECTIONS) {
    if (!this.db) return Promise.resolve();
    const snapshot = sections.map((s) => [s, structuredClone(this.state[s])]);
    this._pending = this._pending
      .then(
        () =>
          new Promise((resolve) => {
            const tx = this.db.transaction(STORE, 'readwrite');
            const os = tx.objectStore(STORE);
            for (const [k, v] of snapshot) os.put(v, k);
            tx.oncomplete = resolve;
            tx.onerror = tx.onabort = () => {
              console.warn('Saving failed', tx.error);
              resolve();
            };
          })
      )
      .catch(() => {});
    return this._pending;
  }

  whenSaved() {
    return this._pending;
  }

  get settings() {
    return this.state.settings;
  }
  get progress() {
    return this.state.progress;
  }
  get stats() {
    return this.state.stats;
  }

  // ----- Hall of fame -----
  hofList(settings = this.settings) {
    return this.state.hof[hof.hofKey(settings)] || [];
  }
  hofQualifies(result, settings = this.settings) {
    return hof.qualifies(this.hofList(settings), settings.mode, result);
  }
  hofInsert(entry, settings = this.settings) {
    const key = hof.hofKey(settings);
    const { list, rank } = hof.insert(this.hofList(settings), settings.mode, entry);
    this.state.hof[key] = list;
    this.save(['hof']);
    return rank;
  }
  clearHof() {
    this.state.hof = {};
    this.save(['hof']);
  }
  resetAll() {
    const settings = this.state.settings;
    this.state = defaultState();
    this.state.settings = settings;
    this.save();
  }

  // ----- Per-question stats & spaced practice of missed facts -----
  recordAnswer(q, correct, ms) {
    recordDay(this.stats, q.op, correct, ms);
    const o = this.stats.ops[q.op];
    o.n++;
    if (correct) {
      o.correct++;
      o.ms += ms;
    }
    if (q.extended) return this.save(['stats']);
    const m = this.stats.missed[q.key];
    if (!correct) {
      this.stats.missed[q.key] = {
        op: q.op, a: q.a, b: q.b, text: q.text,
        weight: Math.min((m?.weight || 0) + 2, 8),
        misses: (m?.misses || 0) + 1,
      };
    } else if (m) {
      m.weight -= 1;
      if (m.weight <= 0) delete this.stats.missed[q.key];
    }
    this.save(['stats']);
  }
  missedList() {
    return Object.values(this.stats.missed);
  }

  registerPlayDay(now = new Date()) {
    const day = localDay(now);
    const p = this.progress;
    if (p.lastPlayDay !== day) {
      p.dayStreak = p.lastPlayDay === localDay(new Date(now.getTime() - 86400000)) ? p.dayStreak + 1 : 1;
      p.lastPlayDay = day;
      p.bestDayStreak = Math.max(p.bestDayStreak, p.dayStreak);
    }
    return p.dayStreak;
  }

  currentDayStreak(now = new Date()) {
    const p = this.progress;
    return p.lastPlayDay === localDay(now) || p.lastPlayDay === localDay(new Date(now.getTime() - 86400000)) ? p.dayStreak : 0;
  }
}

export const store = new Store();
