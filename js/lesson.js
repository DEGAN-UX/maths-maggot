import { plan, questions, recommend, progress, topics, topicName } from './practice.js';
import { portrait, portraitLoaded } from './knobel.js';
import { audio } from './audio.js';
import { t, getLang } from './i18n.js';
import { localDay } from './history.js';

const icons = ['+', '−', '×', '÷', '□', 'Aa'];
const german = () => getLang()==='de';
const tr = (en,de) => german()?de:en;
const name = topic => topicName(topic,german());
const countText = n => n+tr(' questions',' Aufgaben');

export function menu(root,store,start) {
  const pick = recommend(store.stats);
  const set = plan(store.stats,pick);
  root.innerHTML = `<h2>${tr('What shall we practise?', 'Was üben wir heute?')}</h2>
    <button class="suggest" data-topic="${pick}"><span><small>${tr('My suggestion','Mein Vorschlag')}</small>
    ${name(pick)}</span><span>${countText(set.count)}　→</span></button>
    <div class="subjects">${topics.map((id,i)=>`<button data-topic="${id}"><i>${icons[i]}</i>
    <span>${name(id)}<small>${countText(plan(store.stats,id).count)}</small></span></button>`).join('')}</div>`;
  root.onclick = e => {
    const btn=e.target.closest('[data-topic]');
    if (btn) start(btn.dataset.topic);
  };
}

export class Lesson {
  constructor(root,store,topic,exit) {
    this.root=root;
    this.store=store;
    this.exit=exit;
    this.set=plan(store.stats,topic);
    this.list=questions(this.set,german());
    this.index=0;
    this.first=0;
    this.elapsed=0;
    this.state='idle';
  }
  start(){
    this.root.innerHTML=`<header><button class="study-pause" aria-label="Pause">Ⅱ</button>
      <strong>${name(this.set.topic)}</strong><span class="study-step"></span></header>
      <div class="desk"><canvas width="540" height="540" aria-hidden="true"></canvas>
      <div class="sheet"><div class="problem"></div><div class="options"></div>
      <div class="prompt" role="status"></div></div></div>`;
    this.root.querySelector('button').onclick=()=>{if(this.pause())document.querySelector('#screen-pause').classList.remove('hidden')};
    audio.startMusic(true);
    this.show();
    portraitLoaded.then(()=>this.animate());
  }
  animate(puzzled=false){
    cancelAnimationFrame(this.frame);
    const canvas=this.root.querySelector('canvas');
    if (!canvas || this.state==='over') return;
    const ctx=canvas.getContext('2d'), start=performance.now();
    const draw=now=>{
      const t=Math.max(0,(now-start)/(puzzled?850:1450));
      ctx.clearRect(0,0,540,540);
      portrait(ctx,0,0,540,t,puzzled);
      if(t<1) this.frame=requestAnimationFrame(draw);
    };
    this.frame=requestAnimationFrame(draw);
  }
  show(){
    this.state='playing';
    this.retry=false;
    this.spent=0;
    this.started=performance.now();
    this.q=this.list[this.index];
    this.root.querySelector('.study-step').textContent=(this.index+1)+' / '+this.list.length;
    const question=this.root.querySelector('.problem');
    question.classList.toggle('story',this.set.topic==='stories');
    question.textContent=this.q.text+(this.q.extended?'':' = ?');
    this.root.querySelector('.prompt').textContent='';
    const options=this.root.querySelector('.options');
    options.replaceChildren();
    for(const n of this.q.choices){
      const btn=document.createElement('button');
      btn.textContent=n;
      btn.onclick=()=>this.answer(n,btn);
      options.append(btn);
    }
    this.speak();
  }
  speak(){
    if(!this.store.settings.voice || !window.speechSynthesis) return;
    const words=t('speak');
    let text=this.q.text.replace('□',tr('what number','welche Zahl')).replace('=',tr('equals','gleich'));
    for(const [symbol,op] of [['+','add'],['−','sub'],['×','mul'],['÷','div']]) text=text.replace(symbol,words[op]);
    const u=new SpeechSynthesisUtterance(text);
    u.lang=t('speechLang');
    u.rate=.92;
    audio.setSpeaking(true);
    u.onend=u.onerror=()=>{if(this.utter===u)audio.setSpeaking(false)};
    this.utter=u;
    speechSynthesis.speak(u);
  }
  silence(){
    if(this.utter) window.speechSynthesis?.cancel();
    this.utter=null;
    audio.setSpeaking(false);
  }
  answer(n,btn){
    if(this.state!=='playing'||btn.disabled)return;
    const ms=Math.round(this.spent+performance.now()-this.started);
    const ok=n===this.q.answer;
    if(!this.retry){
      this.store.recordAnswer(this.q,ok,ms);
      if(ok)this.first++;
    }
    const prompt=this.root.querySelector('.prompt');
    if(!ok){
      this.retry=true;
      btn.disabled=true;
      this.animate(true);
      prompt.textContent=tr('Try this','Versuch es so')+' · '+this.q.hint;
      return;
    }
    this.state='feedback';
    this.elapsed+=ms;
    this.silence();
    btn.classList.add('right');
    this.animate();
    audio.correct();
    prompt.textContent=tr('That’s right!','Genau richtig!');
    this.index++;
    if(this.index===this.list.length)this.complete();
    else this.timer=setTimeout(()=>this.show(),1200);
  }
  complete(){
    audio.stopMusic();
    const stats=this.store.stats;
    const entry={...this.set,date:Date.now(),day:localDay(new Date()),ms:this.elapsed,first:this.first};
    entry.next=progress(stats.lessons,entry);
    stats.lessons.push(entry);
    stats.gamesPlayed++;
    stats.totalSquashed+=this.index;
    this.store.registerPlayDay();
    this.store.save(['stats','progress']);
    this.state='finished';
    this.timer=setTimeout(()=>{
      this.root.querySelector('header').classList.add('hidden');
      this.root.querySelector('.sheet').innerHTML=`<h2>${tr('Well done!','Gut gemacht!')}</h2>
        <p>${tr('You solved all '+this.index+' questions.','Du hast alle '+this.index+' Aufgaben gelöst.')}</p>
        <button class="study-home">${t('home')}</button>`;
      this.root.querySelector('.study-home').onclick=()=>this.quit();
      this.animate();
    },900);
  }
  pause(){
    if(!['playing','feedback'].includes(this.state))return false;
    if(this.state==='playing')this.spent+=performance.now()-this.started;
    clearTimeout(this.timer);
    this.beforePause=this.state;
    this.state='paused';
    this.silence();
    audio.stopMusic();
    return true;
  }
  resume(){
    if(this.state!=='paused')return;
    audio.startMusic(true);
    if(this.beforePause==='feedback')this.show();
    else { this.state='playing';this.started=performance.now();this.speak(); }
  }
  quit(){
    this.state='over';
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    this.silence();
    audio.stopMusic();
    this.root.replaceChildren();
    this.exit();
  }
}
