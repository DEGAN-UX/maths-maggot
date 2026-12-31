import test from 'node:test';
import assert from 'node:assert/strict';
import { topics, questions, progress, plan, recommend } from '../js/practice.js';

test('question sets offer one valid answer and an exact inverse in both languages',()=>{
  for(const topic of topics)for(const stage of [1,2,3,4])for(const de of [true,false]){
    for(const q of questions({topic,stage,count:10},de)){
      assert.equal(new Set(q.choices).size,4);
      assert(q.choices.includes(q.answer));
      assert(q.choices.every(n=>Number.isInteger(n)&&n>0));
      const v={add:q.a+q.b,sub:q.a-q.b,mul:q.a*q.b,div:q.a/q.b}[q.op];
      if(topic==='missing'){
        const [a,op,b,eq,c]=q.text.replace('□',q.answer).split(' ');
        assert.deepEqual([+a,+b,+c],[q.a,q.b,v]);
      } else if(topic==='stories'&&stage>=3){
        const [a,b,c]=q.text.match(/\d+/g).map(Number);
        assert.equal(q.answer,a*b+(/verschenkt|gives away/.test(q.text)?-c:c));
      } else assert.equal(v,q.answer);
    }
  }
});
test('accuracy drives progression separately for each topic, independent of pace',()=>{
  const a={topic:'stories',stage:2,first:7,count:8,ms:990000};
  assert.equal(progress([],a),2);
  assert.equal(progress([a],{...a,ms:5000}),3);
  assert.equal(progress([a],{...a,topic:'missing'}),2);
  assert.equal(progress([a],{...a,first:4}),1);
  const stats={ops:{},lessons:[]};
  assert.equal(plan(stats,'stories').count,10);
  stats.lessons.push({...a,next:3});
  assert.equal(plan(stats,'stories').count,6);
  assert.equal(plan(stats,'missing').count,8);
  assert.equal(plan(stats,'add').count,10);
  assert.notEqual(recommend(stats),'stories');
});
