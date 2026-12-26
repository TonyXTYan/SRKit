import {test} from 'node:test';import assert from 'node:assert/strict';
import {readBrowse,writeBrowse,selectItems,groupItems,ungroupedNotes,activeFilterCount} from '../shared-ui/vendor/catalogue-model.mjs';
const topics=['sr','gr'];const cards=[{key:'kit/b',id:'b',title:'Beta',description:'Light and clocks',topic:'sr',topicLabel:'Special relativity',index:0},{key:'kit/a',id:'a',title:'Alpha',description:'Orbits and rays',topic:'gr',topicLabel:'Gravity',index:1},{key:'kit/c',id:'c',title:'Clock',description:'Exact time',topic:'sr',topicLabel:'Special relativity',index:2}];
test('default, reduced motion, invalid choices and explicit URL priority',()=>{let s=readBrowse(new URLSearchParams('view=list&motion=1&topic=oops&saved=1'),{view:'grid',motion:false},topics,true);assert.equal(s.view,'list');assert.equal(s.motion,true);assert.equal(s.topic,'all');assert.equal(s.savedOnly,true);assert.equal(s.descriptions,false);assert.equal(readBrowse(new URLSearchParams(),{},topics,true).motion,false);let q=writeBrowse(new URLSearchParams('layout=plain'),s);assert.equal(q.get('layout'),'plain');assert.deepEqual(readBrowse(q,{},topics),s)});
test('search uses all words plus native title, topic and text; saved-only and order',()=>{let s=readBrowse(new URLSearchParams('q=light+clocks&topic=sr'),{},topics);assert.deepEqual(selectItems(cards,s,new Set()).map(i=>i.id),['b']);s={...s,q:'',topic:'all',savedOnly:true,sort:'title'};assert.deepEqual(selectItems(cards,s,new Set(['kit/b','kit/a'])).map(i=>i.id),['a','b']);s={...s,sort:'title-desc'};assert.deepEqual(selectItems(cards,s,new Set(['kit/b','kit/a'])).map(i=>i.id),['b','a'])});
test('grouping preserves ordered results and native topic order; empty groups omitted',()=>{assert.deepEqual(groupItems(cards,'topic',topics).map(g=>[g.id,g.items.map(i=>i.id)]),[['sr',['b','c']],['gr',['a']]]);assert.deepEqual(groupItems([cards[1]],'topic',topics).map(g=>g.id),['gr']);assert.equal(groupItems(cards,'none',topics)[0].items.length,3)});

test('scientific caveat follows visible items in ungrouped results',()=>{
 const declared=[{id:'sr'},{id:'gr',ungroupedDescription:'A model limitation.'}];
 assert.deepEqual(ungroupedNotes(cards,'none',declared),['A model limitation.']);
 assert.deepEqual(ungroupedNotes([cards[0]],'none',declared),[]);
 assert.deepEqual(ungroupedNotes(cards,'topic',declared),[]);
});

test('filter badge includes search, topic and saved only independently',()=>{
 const s=readBrowse(new URLSearchParams(),{},topics);
 assert.equal(activeFilterCount(s),0);
 assert.equal(activeFilterCount({...s,q:'clock'}),1);
 assert.equal(activeFilterCount({...s,q:' ',topic:'sr',savedOnly:true}),2);
 assert.equal(activeFilterCount({...s,q:'clock',topic:'sr',savedOnly:true}),3);
});
