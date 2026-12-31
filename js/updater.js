import { getLang } from './i18n.js';

const labels = {
  en: { idle: 'Check for updates', checking: 'Checking…', downloading: 'Downloading…',
    current: 'Up to date', ready: 'Update now', applying: 'Updating…', offline: 'Offline · Retry',
    error: 'Check failed · Retry', reload: 'Reload update' },
  de: { idle: 'Updates suchen', checking: 'Suche läuft…', downloading: 'Lade Update…',
    current: 'Aktuell', ready: 'Jetzt aktualisieren', applying: 'Aktualisiere…', offline: 'Offline · Erneut',
    error: 'Fehler · Erneut', reload: 'Update laden' },
};

export function setupUpdates(button, home, whenSaved) {
  const sw = navigator.serviceWorker;
  let reg, version = '', status = 'idle', timer, applying = false, reloadNeeded = false;
  const observed = new WeakSet();
  const render = () => {
    button.textContent = '↻  ' + labels[getLang()][status] + (version ? ' · ' + version : '');
    button.disabled = ['checking', 'downloading', 'applying'].includes(status);
    button.dataset.ready = String(status === 'ready' || status === 'reload');
  };
  function set(next) {
    clearTimeout(timer);
    status = next;
    render();
    if (next === 'current') timer = setTimeout(() => set('idle'), 3000);
  }
  function failed() {
    applying = false;
    home.inert = false;
    set(navigator.onLine === false ? 'offline' : 'error');
  }
  function observe(worker) {
    if (!worker || observed.has(worker)) return;
    observed.add(worker);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') set(reg.active ? 'ready' : 'idle');
      if (worker.state === 'redundant' && !applying) reg.waiting ? set('ready') : failed();
    });
  }
  function sync(fallback) {
    if (applying) return;
    if (reg.waiting) return set('ready');
    if (reloadNeeded) return set('reload');
    if (reg.installing) {
      observe(reg.installing);
      return set(reg.active ? 'downloading' : 'idle');
    }
    set(fallback);
  }
  async function check(manual) {
    if (applying) return;
    if (reg?.waiting || reloadNeeded || reg?.installing) return sync('idle');
    if (manual) set('checking');
    try {
      if (!reg) {
        reg = await sw.register('sw.js', { updateViaCache: 'none' });
        reg.addEventListener('updatefound', () => sync('idle'));
        reg.active?.postMessage('VERSION');
      }
      if (manual && !reg.waiting && !reg.installing) await reg.update();
      sync(manual ? 'current' : 'idle');
    } catch {
      if (reg?.waiting) sync('idle');
      else if (manual) failed();
      else set('idle');
    }
  }
  let controller = sw.controller;
  sw.addEventListener('controllerchange', () => {
    const previous = controller;
    controller = sw.controller;
    if (applying) { clearTimeout(timer); return location.reload(); }
    if (previous) {
      // Another tab updated. Never restart this tab during a lesson.
      reloadNeeded = true;
      set('reload');
    } else controller?.postMessage('VERSION');
  });
  sw.addEventListener('message', e => {
    if (e.source === sw.controller && e.data?.type === 'MM_VERSION') {
      version = e.data.version.replace(/^mm-/, '');
      render();
    }
  });
  button.onclick = async () => {
    if (button.disabled || home.classList.contains('hidden')) return;
    if (!reg?.waiting && !reloadNeeded) return check(true);
    applying = true;
    home.inert = true;
    set('applying');
    try {
      await whenSaved();
      if (!reg?.waiting) return location.reload();
      timer = setTimeout(failed, 12000);
      reg.waiting.postMessage('APPLY_UPDATE');
    } catch { failed(); }
  };
  button.classList.remove('hidden');
  render();
  check(false);
  return render;
}
