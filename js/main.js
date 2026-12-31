import { portrait, portraitLoaded } from './knobel.js';
import { store } from './storage.js';
import { audio } from './audio.js';
import { World, Game } from './game.js';
import { setLang, t, getLang, fmtTime, fmtDuration } from './i18n.js';
import { PRESETS, OPS, SYMBOL, enabledOps } from './questions.js';
import { hofKey, sanitiseName } from './halloffame.js';
import { SKINS, BADGES, skinById, nextLockedSkin } from './rewards.js';
import { drawMaggotBody, previewSpine } from './maggot.js';

const $ = (sel) => document.querySelector(sel);
const S = () => store.settings;
const P = () => store.progress;

const world = new World({ bg: $('#bg-canvas'), crowd: $('#crowd-canvas'), game: $('#game-canvas'), fx: $('#fx-canvas') });
let game = null;
let wakeLock = null;
let demoTimer = null;

// ---------- i18n ----------
function applyI18n() {
  setLang(S().lang, S().knobel);
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  $('#title-text').innerHTML = t('title')
    .split('')
    .map((ch, i) => (ch === ' ' ? '<br>' : `<span style="animation-delay:${(i * 0.09).toFixed(2)}s">${ch}</span>`))
    .join('');
}

function applyAudioSettings() {
  audio.musicOn = S().music;
  audio.sfxOn = S().sfx;
  audio.setMusicVolume(S().musicVolume);
}

// ---------- Screens ----------
function show(id) {
  $(id).classList.remove('hidden');
}
function hide(id) {
  $(id).classList.add('hidden');
}

function modeLabel(settings = S()) {
  return settings.mode === 'timed' ? t('modeTimed', settings.duration) : t('modeStopwatch', settings.target);
}

function renderHof(listEl, settings = S(), highlight = null) {
  const list = store.hofList(settings);
  if (!list.length) {
    listEl.innerHTML = `<li class="empty">${t('noScores')}</li>`;
    return;
  }
  listEl.innerHTML = list
    .map((e) => {
      const val = settings.mode === 'timed' ? e.score : fmtTime(e.timeMs);
      const cls = highlight && e.date === highlight.date && e.name === highlight.name ? 'me' : '';
      const diff = e.preset ? ` <small style="opacity:.5">${t('presetName')[e.preset] || ''}</small>` : '';
      return `<li class="${cls}"><span class="n">${escapeHtml(e.name)}${diff}</span><span class="s">${val}</span></li>`;
    })
    .join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderUnlock(el) {
  const pts = P().lifetimePoints;
  const next = nextLockedSkin(pts);
  if (!next) {
    el.innerHTML = t('allUnlocked');
    return;
  }
  const prevCost = [...SKINS].reverse().find((s) => s.cost <= pts)?.cost ?? 0;
  const pct = Math.max(0, Math.min(100, ((pts - prevCost) / (next.cost - prevCost)) * 100));
  el.innerHTML = `${t('nextUnlock', next.cost - pts, next.name[getLang()])}<div class="bar"><div style="width:${pct}%"></div></div>`;
}

function renderTitle() {
  $('#chip-mode').textContent = `⏱ ${modeLabel()}`;
  const ops = enabledOps(S().difficulty).map((o) => SYMBOL[o]).join(' ');
  $('#chip-diff').textContent = `${t('presetName')[S().preset]} · ${ops}`;
  $('#points-total').textContent = `⭐ ${P().lifetimePoints.toLocaleString()} ${t('coins')}`;
  const streak = store.currentDayStreak();
  $('#day-streak').textContent = streak > 0 ? `🔥 ${t('dayStreak', streak)}` : '';
  $('#hof-subtitle').textContent = modeLabel();
  renderHof($('#hof-list'));
  renderUnlock($('#unlock-progress'));
}

let previewFrame;
function startDemo() {
  const knobel = S().knobel;
  document.body.classList.toggle('knobel', knobel);
  $('#classic-btn').setAttribute('aria-pressed', String(!knobel));
  $('#knobel-btn').setAttribute('aria-pressed', String(knobel));
  clearInterval(demoTimer);
  cancelAnimationFrame(previewFrame);
  world.knobel = knobel;
  world.resize();
  if (knobel) {
    world.populate(0);
    world.cards = null;
    world.onTap = null;
    const ctx = $('#knobel-preview').getContext('2d');
    portraitLoaded.then(() => portrait(ctx, 0, 0, 480, 1));
    const start = performance.now();
    function greet(now) {
      ctx.clearRect(0, 0, 480, 480);
      portrait(ctx, 0, 0, 480, (now - start) / 2000);
      if (now - start < 2100) previewFrame = requestAnimationFrame(greet);
    }
    previewFrame = requestAnimationFrame(greet);
    return;
  }
  world.topInset = 0;
  world.skin = skinById(P().skin);
  world.populate(Math.min(10, S().maggots));
  world.showNumbers = true;
  const shuffleNumbers = () => world.maggots.forEach((m) => m.setNumber(1 + Math.floor(Math.random() * 100)));
  shuffleNumbers();
  clearInterval(demoTimer);
  demoTimer = setInterval(shuffleNumbers, 4000);
  world.onTap = (x, y) => {
    const m = world.hitTest(x, y);
    if (!m) return;
    m.makeAngry();
    audio.angry();
    world.maggots.forEach((o) => o !== m && o.scare(x, y));
  };
}

for (const [id, knobel] of [['#classic-btn', false], ['#knobel-btn', true]]) {
  $(id).addEventListener('click', () => {
    if (S().knobel === knobel) return;
    S().knobel = knobel;
    store.save(['settings']);
    applyI18n();
    renderTitle();
    startDemo();
  });
}

function goHome() {
  ['#screen-results', '#screen-pause', '#screen-name', '#hud'].forEach(hide);
  show('#screen-title');
  releaseWakeLock();
  renderTitle();
  startDemo();
}

// ---------- HUD bridge used by Game ----------
const hud = {
  root: $('#hud'),
  score: $('#score'),
  combo: $('#combo'),
  timer: $('#timer'),
  progress: $('#progress'),
  bar: $('#time-bar-fill'),
  question: $('#eq-q'),
  slot: $('#eq-a'),
  equals: $('#eq-equals'),
  big(text, cls) {
    const el = $('#big-text');
    el.textContent = text;
    el.className = '';
    void el.offsetWidth;
    el.className = `show ${cls}`;
  },
  popEquation() {
    const el = $('#equation');
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  },
  bumpScore() {
    const el = this.score;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  },
  flyNumber(n, x, y, onLand) {
    const el = document.createElement('div');
    el.className = 'fly-number';
    el.textContent = n;
    const target = this.slot.getBoundingClientRect();
    const fontSize = parseFloat(getComputedStyle(this.slot).fontSize);
    el.style.fontSize = `${fontSize}px`;
    document.body.appendChild(el);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const tx = target.left + target.width / 2 - w / 2;
    const ty = target.top + target.height / 2 - h / 2;
    const sx = x - w / 2;
    const sy = y - h / 2;
    const mx = (sx + tx) / 2 + (Math.random() < 0.5 ? -1 : 1) * 120;
    const my = Math.min(sy, ty) - 40;
    const anim = el.animate(
      [
        { transform: `translate(${sx}px, ${sy}px) scale(0.35) rotate(0deg)` },
        { transform: `translate(${mx}px, ${my}px) scale(1.25) rotate(200deg)`, offset: 0.55 },
        { transform: `translate(${tx}px, ${ty}px) scale(1) rotate(360deg)` },
      ],
      { duration: 600, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'forwards' }
    );
    anim.onfinish = () => {
      el.remove();
      onLand();
    };
  },
};

// ---------- Play ----------
async function play() {
  if (!enabledOps(S().difficulty).length) return;
  audio.unlock();
  applyAudioSettings();
  clearInterval(demoTimer);
  cancelAnimationFrame(previewFrame);
  hide('#screen-title');
  show('#hud');
  await enterFullscreen();
  requestWakeLock();
  game = new Game(world, {
    settings: structuredClone(S()),
    store,
    hud,
    onEnd: endGame,
    onQuit: goHome,
  });
  // Let the layout settle (fullscreen changes the viewport) before measuring the HUD
  setTimeout(() => game.start(), 150);
}

async function enterFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen && !matchMedia('(display-mode: standalone)').matches) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
    await screen.orientation?.lock?.('landscape');
  } catch {
    /* not supported – fine */
  }
}

async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
  } catch {
    wakeLock = null;
  }
}
function releaseWakeLock() {
  wakeLock?.release?.();
  wakeLock = null;
}

function endGame(result) {
  const settings = game.settings;
  game = null;
  const prevPoints = P().lifetimePoints;
  P().lifetimePoints += result.score;
  store.stats.gamesPlayed++;
  store.stats.totalSquashed += result.correct;
  store.registerPlayDay();
  store.stats.recent = [
    { date: Date.now(), key: hofKey(settings), mode: settings.mode, score: result.score, timeMs: result.timeMs, correct: result.correct, accuracy: result.accuracy, preset: settings.preset },
    ...store.stats.recent,
  ].slice(0, 20);

  const key = hofKey(settings);
  const pb = P().personalBest[key];
  const better = settings.mode === 'timed' ? pb == null || result.score > pb : pb == null || result.timeMs < pb;
  const newBest = better && result.correct > 0 && pb != null;
  if (better && result.correct > 0) P().personalBest[key] = settings.mode === 'timed' ? result.score : result.timeMs;
  store.save();

  const eligible = settings.mode === 'timed' ? result.score > 0 : result.correct >= settings.target;
  const entryBase = { score: result.score, timeMs: result.timeMs, date: Date.now(), preset: settings.preset };
  const finish = (rank, entry) => {
    const ctx = { game: result, progress: P(), stats: store.stats, settings, hofRank: rank };
    const newBadges = BADGES.filter((b) => !P().badges[b.id] && b.check(ctx));
    newBadges.forEach((b) => (P().badges[b.id] = Date.now()));
    store.save();
    showResults(result, settings, { rank, entry, newBadges, prevPoints, newBest });
  };

  if (eligible && store.hofQualifies(entryBase, settings)) {
    askName(settings, store.hofList(settings), entryBase, (name) => {
      const entry = { ...entryBase, name };
      P().lastName = name;
      const rank = store.hofInsert(entry, settings);
      finish(rank, entry);
    });
  } else {
    finish(0, null);
  }
}

function askName(settings, list, entry, cb) {
  const better = list.filter((e) => (settings.mode === 'timed' ? e.score >= entry.score : e.timeMs <= entry.timeMs)).length;
  $('#name-rank').textContent = t('rank', better + 1);
  const input = $('#name-input');
  input.value = P().lastName || '';
  show('#screen-name');
  audio.fanfare();
  setTimeout(() => input.focus(), 300);
  const form = $('#name-form');
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = sanitiseName(input.value) || '???';
    input.blur();
    hide('#screen-name');
    cb(name);
  };
}

input('#name-input', (e) => {
  const el = e.target;
  const pos = el.selectionStart;
  el.value = el.value.toLocaleUpperCase('de-DE');
  el.setSelectionRange(pos, pos);
});

function input(sel, fn) {
  $(sel).addEventListener('input', fn);
}

function showResults(result, settings, { rank, entry, newBadges, prevPoints, newBest }) {
  const stars = result.correct === 0 ? 0 : result.accuracy >= 0.9 ? 3 : result.accuracy >= 0.7 ? 2 : 1;
  $('#res-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.25}s">⭐</span>`).join('');
  $('#res-main').textContent = settings.mode === 'timed' ? `${result.score} ${t('coins')}` : fmtTime(result.timeMs);
  $('#res-best').classList.toggle('hidden', !newBest);
  const cells = [
    [t('correctLabel'), result.correct],
    [t('accuracy'), `${Math.round(result.accuracy * 100)}%`],
    [t('bestCombo'), result.bestCombo],
  ];
  if (settings.mode !== 'timed') cells.push([t('score'), result.score]);
  $('#res-grid').innerHTML = cells.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');

  const unlocked = SKINS.filter((s) => s.cost > prevPoints && s.cost <= P().lifetimePoints);
  let badgeHtml = newBadges.map((b) => badgeCard(b, true)).join('');
  badgeHtml += unlocked.map((s) => `<div class="badge"><div class="icon">🐛</div><div class="name">${s.name[getLang()]}</div><div class="desc unlock">🔓</div></div>`).join('');
  $('#res-badges').innerHTML = badgeHtml ? `<div style="width:100%;color:var(--gold);font-size:22px">${t('newBadges')}</div>${badgeHtml}` : '';
  renderUnlock($('#res-unlock'));
  $('#res-hof-sub').textContent = modeLabel(settings);
  renderHof($('#res-hof-list'), settings, entry);
  show('#screen-results');
  audio.fanfare();
  if (newBadges.length || unlocked.length) setTimeout(() => audio.badge(), 900);
  if (stars === 3 || rank === 1) world.fx.confetti(world.w / 2, world.h * 0.3, 120, 1.4);
}

function badgeCard(b, earned) {
  const l = getLang();
  return `<div class="badge ${earned ? '' : 'locked'}"><div class="icon">${b.icon}</div><div class="name">${b.name[l]}</div><div class="desc">${b.desc[l]}</div></div>`;
}

// ---------- Skins & badges ----------
function renderSkins() {
  const grid = $('#skins-grid');
  grid.innerHTML = '';
  const pts = P().lifetimePoints;
  for (const s of SKINS) {
    const locked = s.cost > pts;
    const div = document.createElement('button');
    div.className = `skin ${locked ? 'locked' : ''} ${P().skin === s.id ? 'selected' : ''}`;
    const c = document.createElement('canvas');
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = 170 * dpr;
    c.height = 70 * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    drawMaggotBody(ctx, previewSpine(85, 35, 130, s.cost), 130 * 0.125, s, { time: 1, seed: 3 });
    div.appendChild(c);
    div.insertAdjacentHTML(
      'beforeend',
      `<div>${s.name[getLang()]}</div><div class="cost">${locked ? `🔒 ${s.cost.toLocaleString()} ⭐` : P().skin === s.id ? `✔ ${t('selected')}` : t('select')}</div>`
    );
    div.onclick = () => {
      if (locked) return;
      audio.click();
      P().skin = s.id;
      store.save();
      world.skin = s;
      renderSkins();
    };
    grid.appendChild(div);
  }
}

function renderBadges() {
  $('#badges-grid').innerHTML = BADGES.map((b) => badgeCard(b, !!P().badges[b.id])).join('');
}

// ---------- Parent gate ----------
function openGate() {
  const a = 12 + Math.floor(Math.random() * 8);
  const b = 3 + Math.floor(Math.random() * 7);
  let entry = '';
  $('#gate-question').textContent = t('gateQuestion', a, b);
  const disp = $('#gate-display');
  disp.textContent = '';
  const pad = $('#gate-keypad');
  pad.innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✔'].map((k) => `<button data-k="${k}">${k}</button>`).join('');
  pad.onclick = (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    if (k === '⌫') entry = entry.slice(0, -1);
    else if (k === '✔') {
      if (Number(entry) === a * b) {
        hide('#screen-gate');
        openParent();
        return;
      }
      disp.classList.remove('wrong');
      void disp.offsetWidth;
      disp.classList.add('wrong');
      entry = '';
    } else if (entry.length < 4) entry += k;
    disp.textContent = entry;
  };
  show('#screen-gate');
}

// ---------- Parent area ----------
function openParent() {
  show('#screen-parent');
  switchTab('settings');
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  $('#tab-settings').classList.toggle('hidden', name !== 'settings');
  $('#tab-stats').classList.toggle('hidden', name !== 'stats');
  if (name === 'settings') renderSettings();
  else renderStats();
}

function seg(name, options, current, multi = false) {
  return `<div class="seg" data-seg="${name}" ${multi ? 'data-multi' : ''}>${options
    .map(([v, label]) => `<button data-v="${v}" class="${(multi ? current.includes(v) : current === v) ? 'on' : ''}">${label}</button>`)
    .join('')}</div>`;
}

function toggle(name, label, on) {
  return `<div class="toggle"><span>${label}</span><button class="switch ${on ? 'on' : ''}" data-toggle="${name}" aria-label="${label}"></button></div>`;
}

function range(name, min, max, step, value) {
  return `<div class="range-row"><input type="range" data-range="${name}" min="${min}" max="${max}" step="${step}" value="${value}"><output>${value}</output></div>`;
}

function renderSettings() {
  const s = S();
  const d = s.difficulty;
  const tables = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, n]);
  const opBlock = (op) => {
    let body = '';
    if (op === 'add') body = `<div class="op-row">${t('addMax')}</div>${range('add.max', 5, 100, 5, d.add.max)}`;
    if (op === 'sub') body = `<div class="op-row">${t('subMax')}</div>${range('sub.max', 5, 100, 5, d.sub.max)}`;
    if (op === 'mul') body = `<div class="op-row">${t('tables')}</div>${seg('mul.tables', tables, d.mul.tables, true)}<div class="op-row">${t('maxFactor')}</div>${range('mul.maxFactor', 1, 10, 1, d.mul.maxFactor)}`;
    if (op === 'div') body = `<div class="op-row">${t('tables')}</div>${seg('div.tables', tables, d.div.tables, true)}<div class="op-row">${t('maxQuotient')}</div>${range('div.maxQuotient', 1, 10, 1, d.div.maxQuotient)}`;
    return `<div class="op-block ${d.ops[op] ? '' : 'off'}"><div class="op-title"><button class="switch ${d.ops[op] ? 'on' : ''}" data-toggle="op.${op}"></button>${SYMBOL[op]} ${t(op)}</div>${body}</div>`;
  };
  const noOps = !enabledOps(d).length;

  $('#tab-settings').innerHTML = `
    <div class="settings-grid">
      <div class="field"><span class="lbl">${t('language')}</span>${seg('lang', [['en', 'English'], ['de', 'Deutsch']], s.lang)}</div>
      <div class="field"><span class="lbl">${t('gameMode')}</span>${seg('mode', [['timed', `⏱ ${t('timed')}`], ['stopwatch', `🏁 ${t('stopwatch')}`]], s.mode)}
        <div style="margin-top:10px">${
          s.mode === 'timed'
            ? `<span class="lbl">${t('duration')}</span>${seg('duration', [30, 60, 120, 180, 300].map((v) => [v, fmtDuration(v)]), s.duration)}`
            : `<span class="lbl">${t('target')}</span>${seg('target', [10, 15, 20].map((v) => [v, v]), s.target)}`
        }</div></div>
      <div class="field full"><span class="lbl">${t('difficulty')}</span>${seg('preset', ['easy', 'medium', 'hard', 'custom'].map((p) => [p, t('presetName')[p]]), s.preset)}
        ${noOps ? `<p class="warn-text">${t('noOps')}</p>` : ''}
        <div class="ops-grid">${OPS.map(opBlock).join('')}</div></div>
      <div class="field"><span class="lbl">${t('maggotCount')}</span>${range('maggots', 8, 20, 1, s.maggots)}</div>
      <div class="field">${toggle('penalty', t('penalty'), s.penalty)}${toggle('voice', t('voice'), s.voice)}</div>
      <div class="field">${toggle('music', t('music'), s.music)}${toggle('sfx', t('sfx'), s.sfx)}
        <span class="lbl" style="margin-top:8px">${t('musicVolume')}</span>${range('musicVolume', 0, 1, 0.05, s.musicVolume)}
        <a href="sound-test.html" target="_blank" class="btn-secondary" style="display:inline-block;margin-top:8px;font-size:18px;padding:8px 16px;text-decoration:none">🔊 ${t('soundTest')}</a></div>
      <div class="field" style="display:flex;flex-direction:column;gap:10px;align-items:flex-start">
        <button class="danger-btn" data-danger="hof">${t('resetHof')}</button>
        <button class="danger-btn" data-danger="all">${t('resetAll')}</button>
      </div>
    </div>`;
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts[parts.length - 1]] = value;
}

function markCustom() {
  const s = S();
  const match = Object.entries(PRESETS).find(([, p]) => JSON.stringify(p) === JSON.stringify(s.difficulty));
  s.preset = match ? match[0] : 'custom';
}

$('#tab-settings').addEventListener('click', (e) => {
  const s = S();
  const btn = e.target.closest('button');
  if (!btn) return;
  audio.unlock();
  audio.click();
  const segEl = btn.closest('[data-seg]');
  if (segEl) {
    const name = segEl.dataset.seg;
    const raw = btn.dataset.v;
    const v = isNaN(Number(raw)) ? raw : Number(raw);
    if (segEl.hasAttribute('data-multi')) {
      const [op] = name.split('.');
      const list = s.difficulty[op].tables;
      const idx = list.indexOf(v);
      if (idx >= 0) {
        if (list.length > 1) list.splice(idx, 1);
      } else list.push(v);
      list.sort((a, b) => a - b);
      markCustom();
    } else if (name === 'preset') {
      s.preset = v;
      if (PRESETS[v]) s.difficulty = structuredClone(PRESETS[v]);
    } else {
      s[name] = v;
      if (name === 'lang') applyI18n();
    }
  } else if (btn.dataset.toggle) {
    const name = btn.dataset.toggle;
    if (name.startsWith('op.')) {
      const op = name.slice(3);
      s.difficulty.ops[op] = !s.difficulty.ops[op];
      markCustom();
    } else {
      s[name] = !s[name];
      applyAudioSettings();
    }
  } else if (btn.dataset.danger) {
    if (btn.dataset.confirm !== '1') {
      btn.dataset.confirm = '1';
      btn.textContent = t('confirmReset');
      return;
    }
    if (btn.dataset.danger === 'hof') store.clearHof();
    else store.resetAll();
  }
  store.save();
  renderSettings();
});

$('#tab-settings').addEventListener('input', (e) => {
  const el = e.target;
  if (!el.dataset.range) return;
  const name = el.dataset.range;
  const v = Number(el.value);
  el.nextElementSibling.textContent = v;
  if (['add.max', 'sub.max', 'mul.maxFactor', 'div.maxQuotient'].includes(name)) {
    setPath(S().difficulty, name, v);
    markCustom();
    document.querySelectorAll('[data-seg="preset"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === S().preset));
  } else {
    S()[name] = v;
    applyAudioSettings();
  }
  store.save();
});

function renderStats() {
  const st = store.stats;
  const rows = OPS.map((op) => {
    const o = st.ops[op];
    const pct = o.n ? Math.round((o.correct / o.n) * 100) : 0;
    const avg = o.correct ? (o.ms / o.correct / 1000).toFixed(1) + t('seconds') : '–';
    return `<tr><td>${SYMBOL[op]} ${t(op)}</td><td>${o.n}</td><td>${o.n ? pct + '%' : '–'}</td><td>${avg}</td></tr>`;
  }).join('');
  const tricky = store
    .missedList()
    .sort((a, b) => b.misses - a.misses)
    .slice(0, 16)
    .map((m) => `<span>${m.text} = ${m.op === 'add' ? m.a + m.b : m.op === 'sub' ? m.a - m.b : m.op === 'mul' ? m.a * m.b : m.a / m.b} <small>(${m.misses}×)</small></span>`)
    .join('');
  const recent = st.recent
    .slice(0, 10)
    .map((g) => {
      const d = new Date(g.date);
      const val = g.mode === 'timed' ? `${g.score} ${t('coins')}` : fmtTime(g.timeMs);
      const label = g.key.startsWith('timed') ? fmtDuration(Number(g.key.split('-')[1])) : `🏁 ${g.key.split('-')[1]}`;
      return `<tr><td>${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td><td>${label}</td><td>${t('presetName')[g.preset] || ''}</td><td>${val}</td><td>${Math.round(g.accuracy * 100)}%</td></tr>`;
    })
    .join('');
  $('#tab-stats').innerHTML = `
    <div class="stat-cards">
      <div>${t('gamesPlayed')}<b>${st.gamesPlayed}</b></div>
      <div>${t('totalSquashed')}<b>${st.totalSquashed}</b></div>
      <div>⭐ ${t('coins')}<b>${P().lifetimePoints.toLocaleString()}</b></div>
      <div>🔥<b>${P().bestDayStreak}</b></div>
    </div>
    <table class="stats"><tr><th>${t('statsOp')}</th><th>${t('statsAnswered')}</th><th>${t('statsCorrect')}</th><th>${t('statsAvg')}</th></tr>${rows}</table>
    <h3>${t('trickySums')}</h3>
    <div class="tricky">${tricky || `<p>${t('noTricky')}</p>`}</div>
    <h3>${t('recentGames')}</h3>
    <table class="stats">${recent}</table>`;
}

// ---------- Wiring ----------
$('#play-btn').addEventListener('click', play);
$('#again-btn').addEventListener('click', () => {
  hide('#screen-results');
  play();
});
$('#home-btn').addEventListener('click', goHome);
$('#pause-btn').addEventListener('click', () => {
  if (game?.pause()) show('#screen-pause');
});
$('#resume-btn').addEventListener('click', () => {
  hide('#screen-pause');
  game?.resume();
});
$('#quit-btn').addEventListener('click', () => {
  hide('#screen-pause');
  const g = game;
  game = null;
  g?.quit();
});
$('#skins-btn').addEventListener('click', () => {
  renderSkins();
  show('#screen-skins');
});
$('#badges-btn').addEventListener('click', () => {
  renderBadges();
  show('#screen-badges');
});
$('#parents-btn').addEventListener('click', openGate);
document.querySelectorAll('[data-close]').forEach((b) =>
  b.addEventListener('click', () => b.closest('.screen').classList.add('hidden'))
);
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
$('#parent-done').addEventListener('click', () => {
  hide('#screen-parent');
  goHome();
});

document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
document.addEventListener('click', (e) => {
  if (e.target.closest('.btn-primary, .btn-secondary, .btn-play')) audio.click();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game?.pause()) show('#screen-pause');
  if (!document.hidden && game && wakeLock === null) requestWakeLock();
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

await store.load();
applyI18n();
applyAudioSettings();
goHome();

// Test hook for automated play-testing; only exposed with ?debug in the URL.
if (new URLSearchParams(location.search).has('debug')) {
  window.__mm = { get game() { return game; }, store };
}
