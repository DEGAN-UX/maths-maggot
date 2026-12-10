// Unlockable maggot skins (bought with lifetime points – never spent, so progress never goes backwards).
export const SKINS = [
  { id: 'classic', cost: 0, name: { en: 'Classic', de: 'Klassisch' }, base: '#efe3c4', light: '#fffaf0', dark: '#b59f78', gut: '#6b4a2b' },
  { id: 'slime', cost: 300, name: { en: 'Slime', de: 'Schleim' }, base: '#a8e063', light: '#e9ffc8', dark: '#5f9a2a', gut: '#2f5a12' },
  { id: 'bubblegum', cost: 800, name: { en: 'Bubblegum', de: 'Kaugummi' }, base: '#ff9ccf', light: '#ffe3f2', dark: '#c75a94', gut: '#7a2353' },
  { id: 'ice', cost: 1500, name: { en: 'Ice', de: 'Eis' }, base: '#9fd8ff', light: '#f0fbff', dark: '#4f97c9', gut: '#1d4f78' },
  { id: 'zombie', cost: 2500, name: { en: 'Zombie', de: 'Zombie' }, base: '#9bb08a', light: '#d6e4c8', dark: '#5d6f4e', gut: '#3b2a3f', pattern: 'spots', patternColor: '#5c3f5f' },
  { id: 'tiger', cost: 4000, name: { en: 'Tiger', de: 'Tiger' }, base: '#ffab3d', light: '#ffe2b0', dark: '#c2701a', gut: '#5a2d07', pattern: 'stripes', patternColor: '#2b1606' },
  { id: 'rainbow', cost: 6000, name: { en: 'Rainbow', de: 'Regenbogen' }, base: '#ff6b6b', light: '#ffffff', dark: '#8a3a8a', gut: '#40204a', pattern: 'rainbow' },
  { id: 'galaxy', cost: 9000, name: { en: 'Galaxy', de: 'Galaxie' }, base: '#3d2a7a', light: '#9f8cff', dark: '#1a103d', gut: '#0b0620', pattern: 'stars', patternColor: '#ffffff' },
  { id: 'gold', cost: 15000, name: { en: 'Solid Gold', de: 'Pures Gold' }, base: '#f5c542', light: '#fff6c9', dark: '#a6781a', gut: '#6b4a0a', pattern: 'shine' },
];

export const GOLDEN_SKIN = { id: 'golden', base: '#ffd54a', light: '#fffbe0', dark: '#b8860b', gut: '#8a5a00', pattern: 'shine', glow: '#ffd54a' };

export function skinById(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

export function nextLockedSkin(points) {
  return SKINS.find((s) => s.cost > points) || null;
}

/**
 * Badges. `check(ctx)` receives { game, progress, stats, settings, hofRank }.
 */
export const BADGES = [
  { id: 'first', icon: '🐛', name: { en: 'First Squash', de: 'Erster Treffer' }, desc: { en: 'Squash your first maggot', de: 'Zerquetsche deine erste Made' }, check: (c) => c.stats.totalSquashed >= 1 },
  { id: 'combo5', icon: '🔥', name: { en: 'Hot Streak', de: 'Heiße Serie' }, desc: { en: '5 right in a row', de: '5 richtig hintereinander' }, check: (c) => c.game.bestCombo >= 5 },
  { id: 'combo10', icon: '💥', name: { en: 'Unstoppable', de: 'Unaufhaltsam' }, desc: { en: '10 right in a row', de: '10 richtig hintereinander' }, check: (c) => c.game.bestCombo >= 10 },
  { id: 'combo20', icon: '🌋', name: { en: 'Maggot Volcano', de: 'Maden-Vulkan' }, desc: { en: '20 right in a row', de: '20 richtig hintereinander' }, check: (c) => c.game.bestCombo >= 20 },
  { id: 'perfect', icon: '🎯', name: { en: 'Perfect Aim', de: 'Volltreffer' }, desc: { en: 'A game with 10+ right and no mistakes', de: 'Ein Spiel mit 10+ richtig ohne Fehler' }, check: (c) => c.game.correct >= 10 && c.game.wrong === 0 },
  { id: 'speedy', icon: '⚡', name: { en: 'Lightning Fingers', de: 'Blitzfinger' }, desc: { en: '5 answers in under 2 seconds in one game', de: '5 Antworten unter 2 Sekunden in einem Spiel' }, check: (c) => c.game.fastAnswers >= 5 },
  { id: 'golden', icon: '👑', name: { en: 'Golden Squash', de: 'Goldener Treffer' }, desc: { en: 'Squash a golden maggot with the right answer', de: 'Zerquetsche eine goldene Made mit der richtigen Antwort' }, check: (c) => c.game.goldens >= 1 },
  { id: 'sq100', icon: '💯', name: { en: 'Hundred Squasher', de: 'Hunderter' }, desc: { en: 'Squash 100 maggots in total', de: 'Insgesamt 100 Maden zerquetschen' }, check: (c) => c.stats.totalSquashed >= 100 },
  { id: 'sq500', icon: '🏭', name: { en: 'Maggot Factory', de: 'Madenfabrik' }, desc: { en: 'Squash 500 maggots in total', de: 'Insgesamt 500 Maden zerquetschen' }, check: (c) => c.stats.totalSquashed >= 500 },
  { id: 'pts1000', icon: '🪙', name: { en: 'Point Collector', de: 'Punktesammler' }, desc: { en: 'Earn 1,000 points in total', de: 'Insgesamt 1.000 Punkte sammeln' }, check: (c) => c.progress.lifetimePoints >= 1000 },
  { id: 'pts10000', icon: '💰', name: { en: 'Maggot Millionaire', de: 'Maden-Millionär' }, desc: { en: 'Earn 10,000 points in total', de: 'Insgesamt 10.000 Punkte sammeln' }, check: (c) => c.progress.lifetimePoints >= 10000 },
  { id: 'allops', icon: '🧮', name: { en: 'All-Rounder', de: 'Allrounder' }, desc: { en: 'Get + − × ÷ right at least once', de: '+ − × ÷ je einmal richtig' }, check: (c) => ['add', 'sub', 'mul', 'div'].every((o) => c.stats.ops[o].correct > 0) },
  { id: 'hof', icon: '🏆', name: { en: 'Famous', de: 'Berühmt' }, desc: { en: 'Get into a Hall of Fame', de: 'Komm in die Ruhmeshalle' }, check: (c) => c.hofRank > 0 },
  { id: 'champ', icon: '🥇', name: { en: 'Champion', de: 'Champion' }, desc: { en: 'Be #1 in a Hall of Fame', de: 'Platz 1 in der Ruhmeshalle' }, check: (c) => c.hofRank === 1 },
  { id: 'days3', icon: '📅', name: { en: 'Regular', de: 'Stammgast' }, desc: { en: 'Play 3 days in a row', de: '3 Tage in Folge spielen' }, check: (c) => c.progress.dayStreak >= 3 },
  { id: 'days7', icon: '🗓️', name: { en: 'Week Warrior', de: 'Wochenkrieger' }, desc: { en: 'Play 7 days in a row', de: '7 Tage in Folge spielen' }, check: (c) => c.progress.dayStreak >= 7 },
  { id: 'marathon', icon: '🏃', name: { en: 'Marathon', de: 'Marathon' }, desc: { en: 'Finish a 5-minute game', de: 'Beende ein 5-Minuten-Spiel' }, check: (c) => c.settings.mode === 'timed' && c.settings.duration >= 300 && c.game.completed },
  { id: 'sprint20', icon: '⏱️', name: { en: 'Sprinter', de: 'Sprinter' }, desc: { en: 'Finish a 20-maggot stopwatch race', de: 'Beende ein 20-Maden-Stoppuhr-Rennen' }, check: (c) => c.settings.mode === 'stopwatch' && c.settings.target >= 20 && c.game.completed },
];
