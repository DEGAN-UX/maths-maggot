import { topicName } from './practice.js';
import { OPS, SYMBOL } from './questions.js';
import { getLang, t, fmtTime } from './i18n.js';
import { summary } from './history.js';

const labels = {
  en: {
    today:'Today', week:'This week', month:'Last 30 days', all:'All time',
    tried:'Attempted', right:'Correct first try', accuracy:'Accuracy', speed:'Avg. correct time',
    activity:'Questions attempted', empty:'No questions recorded for this period.',
    earlier:'Earlier answers without dates appear only in all-time totals.',
    detail:'By operation', saved:'Saved on this device only',
    memory:'Storage unavailable. This session will not be saved.',
    streak:'Best streak', days:'days', solved:'Solved', points:'Points',
  },
  de: {
    today:'Heute', week:'Diese Woche', month:'Letzte 30 Tage', all:'Gesamt',
    tried:'Versucht', right:'Sofort richtig', accuracy:'Trefferquote', speed:'Ø Zeit bei richtig',
    activity:'Versuchte Aufgaben', empty:'Keine Aufgaben in diesem Zeitraum erfasst.',
    earlier:'Ältere Antworten ohne Datum zählen nur zur Gesamtstatistik.',
    detail:'Nach Rechenart', saved:'Nur auf diesem Gerät gespeichert',
    memory:'Speicher nicht verfügbar. Diese Sitzung wird nicht gespeichert.',
    streak:'Beste Serie', days:'Tage', solved:'Gelöst', points:'Punkte',
  },
};

function extras(store, l, locale) {
  const tricky = store.missedList().sort((a,b) => b.misses-a.misses).slice(0,16)
    .map(m => '<span>' + m.text + ' = ' + ({add:m.a+m.b,sub:m.a-m.b,mul:m.a*m.b,div:m.a/m.b})[m.op] + ' (' + m.misses + '×)</span>').join('');
  const games = store.stats.recent.map(g => {
    const date = new Date(g.date).toLocaleString(locale, {dateStyle:'short',timeStyle:'short'});
    const value = g.mode === 'timed' ? g.score + ' ' + t('coins') : fmtTime(g.timeMs);
    return `<li><span>${date} · ${t('presetName')[g.preset]}</span><b>${value} · ${Math.round(g.accuracy*100)}%</b></li>`;
  }).join('');
  return `<div class="history-extra">
    <p>${t('gamesPlayed')} · ${store.stats.gamesPlayed} &nbsp; ${l.solved} · ${store.stats.totalSquashed}
    &nbsp; ${l.points} · ${store.progress.lifetimePoints} &nbsp; ${l.streak} · ${store.progress.bestDayStreak} ${l.days}</p>
    <details><summary>${t('trickySums')}</summary><div class="tricky">${tricky || t('noTricky')}</div></details>
    ${games ? '<details><summary>'+t('recentGames')+'</summary><ul>'+games+'</ul></details>' : ''}</div>`;
}

let chosen = 'today';
export function showProgress(root, store) {
  const l = labels[getLang()];
  const locale = getLang() === 'de' ? 'de-CH' : 'en-GB';
  const count = n => n.toLocaleString(locale);
  const pct = c => c.n ? Math.round(c.correct*100/c.n)+'%' : '–';
  const avg = c => c.correct ? (c.ms/c.correct/1000).toFixed(1)+' s' : '–';
  const date = (key, options) => new Date(key+'T12:00:00').toLocaleDateString(locale,options);
  const periods = ['today','week','month','all'];
  root.innerHTML = '<div class="periods">'+periods.map(p => '<button data-period="'+p+'">'+l[p]+'</button>').join('')+'</div><div class="report"></div>';
  const report = root.querySelector('.report');
  function render() {
    root.scrollTop = 0;
    root.querySelectorAll('[data-period]').forEach(btn => btn.setAttribute('aria-pressed',String(btn.dataset.period === chosen)));
    const {start,today,total,ops,series,monthly,hourly,undated} = summary(store.stats, chosen);
    const range = chosen === 'all' ? l.all : (start === today ? '' : date(start,{month:'short',day:'numeric'})+' – ')+date(today,{dateStyle:'medium'});
    const values = [...series];
    const max = Math.max(1,...values.map(([,v]) => v.n));
    const stamp = (key,short) => hourly ? String(key).padStart(2,'0')+':00' :
      monthly ? date(key+'-01',{month:'short',year:'2-digit'}) :
      date(key,short && chosen === 'week' ? {weekday:'short'} : {day:'numeric',month:'short'});
    const bars = values.map(([key,v],i) => {
      const tick = i % Math.ceil(values.length / (chosen === 'week' ? 7 : 5)) === 0;
      const label = stamp(key,false)+' · '+v.n+' '+l.tried+' · '+v.correct+' '+l.right;
      return `<button aria-label="${label}" data-index="${i}"><i style="height:${v.n ? Math.max(4,100*v.n/max) : 0}%"></i><small>${tick ? stamp(key,true) : ''}</small></button>`;
    }).join('');
    const de = getLang()==='de';
    const sessions = store.stats.lessons.filter(s=>chosen==='all'||(s.day>=start && s.day<=today)).slice().reverse();
    const lessonRows = sessions.map(s=>{
      const time = Math.round(s.ms/1000);
      const duration = Math.floor(time/60)+':'+String(time%60).padStart(2,'0');
      const when = new Date(s.date).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'});
      return `<li><div><b>${topicName(s.topic,de)} · ${de?'Stufe':'Level'} ${s.stage}</b>
      <small>${when} · ${s.first}/${s.count} ${l.right}</small></div>
      <strong>${s.count} ${de?'Aufgaben':'questions'} · ${duration}</strong></li>`;
    }).join('');
    const rows = OPS.map(op => {
      const v = ops[op];
      return `<li><span class="op-mark">${SYMBOL[op]}</span><div><b>${t(op)}</b><small>${count(v.correct)} / ${count(v.n)} · ${avg(v)}</small></div>
      <strong>${pct(v)}</strong></li>`;
    }).join('');
    report.innerHTML = `<div class="period-caption">${range}</div>
      <div class="measures">${[[l.tried,count(total.n)],[l.right,count(total.correct)],[l.accuracy,pct(total)],[l.speed,avg(total)]].map(([name,val])=>'<div>'+name+'<b>'+val+'</b></div>').join('')}</div>
      <div class="report-grid"><section><h3>${l.activity}</h3>
        ${values.some(([,v])=>v.n) ? '<div class="activity-bars">'+bars+'</div><output></output>' : '<p>'+l.empty+'</p>'}
      </section><section><h3>${l.detail}</h3><ul>${rows}</ul></section></div>
      ${sessions.length ? `<section class="session-log"><h3>Professor Knobel · ${de?'Übungszeit':'Active solving time'}</h3><ul>${lessonRows}</ul></section>` : ''}
      ${undated > 0 ? '<p>'+l.earlier+'</p>' : ''}
      ${chosen === 'all' ? extras(store,l,locale) : ''}
      <p>${store.db ? l.saved : l.memory}</p>`;
    const buttons = report.querySelectorAll('[data-index]');
    function select(i) {
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      report.querySelector('output').textContent = buttons[i].getAttribute('aria-label');
    }
    buttons.forEach((b,i)=>b.onclick=()=>select(i));
    if (buttons.length) {
      let latest = values.length - 1;
      while (latest > 0 && !values[latest][1].n) latest--;
      select(latest);
    }
  }
  root.querySelectorAll('[data-period]').forEach(btn=>btn.onclick=()=>{chosen=btn.dataset.period;render();});
  render();
}
