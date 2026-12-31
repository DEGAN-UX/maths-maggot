import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordDay, summary } from '../js/history.js';
import { OPS } from '../js/questions.js';

function fixture() {
  const ops = Object.fromEntries(OPS.map(op => [op, {n:0, correct:0, ms:0}]));
  const stats = {ops, days:{}};
  for (const [d,op,ok] of [[30,'div',true],[29,'sub',true],[1,'add',false],[0,'mul',true],[0,'sub',false]]) {
    const ms = ok ? 2500 : 0;
    recordDay(stats,op,ok,ms,new Date(2026,2,30-d,20,30));
    ops[op].n++;
    if (ok) {ops[op].correct++;ops[op].ms+=ms;}
  }
  return stats;
}

test('local Monday after clock change, hourly and inclusive last 30 days',()=>{
  const stats=fixture(), now=new Date(2026,2,30,21);
  const today=summary(stats,'today',now);
  assert.deepEqual(today.series.get(20), {n:2,correct:1,ms:2500});
  assert.equal(summary(stats,'week',now).total.n,2);
  assert.equal(summary(stats,'week',new Date(2026,2,29,23)).start,'2026-03-23');
  const month=summary(stats,'month',now);
  assert.equal(month.series.size,30);
  assert.deepEqual(month.total,{n:4,correct:2,ms:5000});
  assert.equal(month.ops.div.n,0);
  assert.equal(summary(stats,'all',now).total.n,5);
});

test('undated legacy counts never appear in dated activity',()=>{
  const stats=fixture();
  stats.ops.add.n+=4;
  const all=summary(stats,'all',new Date(2027,0,3));
  assert.equal(all.undated,4);
  assert.equal(all.total.n,9);
  assert.equal(all.series.get('2026-03').n,4);
  assert.equal(summary(stats,'week',new Date(2027,0,3)).total.n,0);
});
