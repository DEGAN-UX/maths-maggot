import { OPS, SYMBOL } from './questions.js';

export const topics = [...OPS, 'missing', 'stories'];
export function topicName(topic, de) {
  const i = topics.indexOf(topic);
  return (de ? ['Addition','Subtraktion','Multiplikation','Division','Fehlende Zahl','Textaufgaben']
    : ['Addition','Subtraction','Multiplication','Division','Missing numbers','Word problems'])[i];
}

// Give each topic its own ladder. Only completed sets change the stage.
export function plan(stats, topic) {
  const records = stats.lessons || [];
  const previous = records.findLast(r => r.topic === topic);
  let stage = previous?.next || 1;
  const old = stats.ops[topic];
  if (!previous && old?.n >= 15 && old.correct/old.n >= .85) stage = 2;
  const complex = topic === 'missing' || topic === 'stories';
  const count = !records.length ? 10 : topic === 'stories' && stage >= 3 ? 6 :
    complex || stage === 4 ? 8 : 10;
  return {topic, stage, count};
}

export function progress(records, set) {
  const {topic, stage, first, count} = set;
  const last = records.findLast(r => r.topic === topic);
  if (first/count < .6) return Math.max(1, stage-1);
  if (first/count >= .85 && last?.stage === stage && last.first/last.count >= .85)
    return Math.min(4, stage+1);
  return stage;
}

export function recommend(stats) {
  const records = stats.lessons || [];
  const priority = topic => {
    const index = records.findLastIndex(r => r.topic === topic);
    const last = records[index];
    const old = stats.ops[topic];
    const accuracy = last ? last.first/last.count : old?.n >= 5 ? old.correct/old.n : .75;
    // Rotate through untried topics and return to weaker ones more often.
    return 1-accuracy + (last ? Math.min(.6,(records.length-index-1)*.12) : .18)
      - (records.length && index === records.length-1 ? .75 : 0);
  };
  return [...topics].sort((a,b)=>priority(b)-priority(a))[0];
}

const rand = (a,b) => a + Math.floor(Math.random()*(b-a+1));
function create(topic, stage, i, de) {
  const story = topic === 'stories', missing = topic === 'missing';
  let op = topic;
  if (missing) op = OPS[i % (stage < 3 ? 2 : 4)];
  if (story) op = stage <= 2 ? ['sub','add'][i%2] : ['sub','add','mul'][i%3];
  const max = [0,10,20,100,1000][stage];
  let a,b;
  if (op === 'mul' || op === 'div') {
    const factor = stage === 1 ? [2,5,10][i%3] : rand(2,10);
    const other = rand(2, [0,5,10,10,24][stage]);
    const x = stage === 3 ? other*10 : stage === 4 ? other+10 : other;
    [a,b] = op === 'mul' ? [x,factor] : [x*factor,factor];
  } else {
    const sum = rand([0,4,11,30,140][stage],max);
    const piece = rand(1,sum-1);
    [a,b] = op === 'add' ? [sum-piece,piece] : [sum,piece];
  }
  const result = {add:a+b,sub:a-b,mul:a*b,div:a/b}[op];
  let answer = result, text = a+' '+SYMBOL[op]+' '+b;
  let hint = text+' = ?';
  if (missing) {
    const left = stage === 1 ? false : i%3 !== 1;
    answer = left ? a : b;
    text = (left?'□':a)+' '+SYMBOL[op]+' '+(left?b:'□')+' = '+result;
    const inverse = {add:'−',sub:'+',mul:'÷',div:'×'}[op];
    hint = !left && ['sub','div'].includes(op) ? a+' '+SYMBOL[op]+' '+result : result+' '+inverse+' '+(left?b:a);
  } else if (story) {
    const name = ['Mia','Noah','Lina','Max','Ava','Leo'][i%6];
    const tail = de ? 'Wie viele Karten hat '+name+' jetzt?' : 'How many cards does '+name+' have now?';
    if (stage === 1) {
      text = de ? `${name} hat ${a} Karten und ${op==='add'?'bekommt':'verschenkt'} ${b}. ${tail}` :
        `${name} has ${a} cards and ${op==='add'?'gets '+b+' more':'gives away '+b}. ${tail}`;
    } else if (stage === 2) {
      text = de ? `Sam hat ${a} Karten. Das sind ${b} ${op==='add'?'weniger':'mehr'} als ${name} hat. Wie viele Karten hat ${name}?` :
        `Sam has ${a} cards. That is ${b} ${op==='add'?'fewer':'more'} than ${name} has. How many cards does ${name} have?`;
    } else {
      const packs = rand(2,stage===3?5:9), per = rand(3,stage===3?9:18), extra = rand(2,5);
      const give = op === 'sub';
      answer = packs*per + (give ? -extra : extra);
      op = 'mul'; a = packs; b = per;
      text = de ? `${name} öffnet ${packs} Päckchen mit je ${per} Karten. Dann ${give?'verschenkt':'bekommt'} ${name} ${extra} Karten. ${tail}` :
        `${name} opens ${packs} packs of ${per} cards each, then ${give?'gives away '+extra:'gets '+extra+' more'}. ${tail}`;
      hint = packs+' × '+per+' '+(give?'−':'+')+' '+extra;
    }
    if (stage===1 && i%4>=2) {
      text = de ? (op==='add' ? `Im Bus sitzen ${a} Kinder. An der Schule steigen ${b} Kinder ein. Wie viele Kinder sind jetzt im Bus?` :
        `Auf einem Ast sitzen ${a} Vögel. ${b} fliegen weg. Wie viele bleiben auf dem Ast?`) :
        (op==='add' ? `There are ${a} children on a bus. At school, ${b} more get on. How many children are on the bus now?` :
        `There are ${a} birds on a branch. ${b} fly away. How many birds are left?`);
    }
    if (stage===2 && i%4>=2) {
      text = de ? `Nach dem Spiel hat ${name} ${a} Murmeln. Beim Spiel hat ${name} ${b} Murmeln ${op==='add'?'verloren':'gewonnen'}. Wie viele waren es vorher?` :
        `${name} has ${a} marbles after a game. During the game, ${name} ${op==='add'?'lost':'won'} ${b} marbles. How many were there at the start?`;
    }
  } else {
    hint = op==='add' ? a+' + '+Math.floor(b/2)+' + '+Math.ceil(b/2) :
      op==='sub' ? b+' + □ = '+a : op==='div' ? b+' × □ = '+a : a+' × '+(b-1)+' + '+a;
  }
  const options = new Set([answer]);
  const gap = answer > 100 ? 20 : answer > 20 ? 8 : 3;
  if (answer>10 && Math.random()<.5) options.add(answer-10);
  if (answer>20 && Math.random()<.5) options.add(answer+10);
  while (options.size < 4) options.add(Math.max(1,answer+rand(-gap,gap)));
  const choices = [...options];
  for (let j=3;j>0;j--) {
    const k=rand(0,j);
    [choices[j],choices[k]]=[choices[k],choices[j]];
  }
  return {op,a,b,answer,text,hint,choices,key:a+op+b,extended:missing||story};
}

export function questions(set, de) {
  const seen = new Set();
  return Array.from({length:set.count},(_,i)=>{
    let q, tries=0;
    do { q=create(set.topic,set.stage,i,de); } while (seen.has(q.text) && ++tries<60);
    seen.add(q.text);
    return q;
  });
}
