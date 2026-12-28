import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {front} from '../tools/pages.mjs';
import {siteNav,pilotPage} from '../tools/shared_ui.mjs';
import {demos} from '../all.js';
import {pinnedRows,historyFor} from '../shared-ui/vendor/catalogue-recency.mjs';
import {taxonomyFor} from '../shared-ui/vendor/learning-taxonomy.mjs';
import {readBrowse,selectItems,groupItems} from '../shared-ui/vendor/catalogue-model-v76.mjs';

const template=readFileSync(new URL('../../site/index.html',import.meta.url),'utf8');
const evidence=JSON.parse(readFileSync(new URL('../shared-ui/card-evidence.json',import.meta.url),'utf8'));
test('one native home composes all native cards, exact evidence, library and live intro',()=>{
 const home=front(template);
 assert.equal((home.match(/class="card"/g)||[]).length,demos.length);
 assert.equal((home.match(/data-example-source=/g)||[]).length,demos.length);
 assert.equal((home.match(/data-example-doc=/g)||[]).length,demos.length);
 assert.equal((home.match(/id="catalogue"/g)||[]).length,1);
 assert.equal((home.match(/id="library"/g)||[]).length,1);
 assert.match(home,/class="native-static-topic-heading"/);assert.match(home,/class="native-static-topic-description"/);
 assert.match(home,/data-live-intro="tail"/);assert.match(home,/src="media\/intro-live.jpg"/);
 assert.match(home,/data-src="media\/intro-live.html"/);
 assert.match(home,/id="dest"/);assert.match(home,/SRKit\.plan\.line/);
 assert.ok(!home.includes('/review/')&&!home.includes('ThermoKit')&&!home.includes('chatgpt.site'));
 for(const id of ['library','clips','built-with','try','does','exact-time','speed','checked','use','diagrams','navigator-moved','labs','gravity','games','catalogue'])assert.match(home,new RegExp('id="'+id+'"'));
 for(const d of demos){
  const e=evidence[d.name];assert.ok(e&&e.code&&e.documentation.startsWith('docs/'));
  assert.ok(e.source.startsWith('https://github.com/TonyXTYan/SRKit/blob/cf5f17bf69ea5d7f83f508d5b213444b08fb1a8c/'));
  assert.ok(home.includes('href="lab/'+d.name+'/"'));
  assert.ok(home.includes('data-example-doc="'+e.documentation+'"'));
  assert.ok(home.includes('data-lab="'+d.name+'"'));
  assert.ok(historyFor('SRKit/'+d.name).introduced);
  assert.notEqual(taxonomyFor('SRKit/'+d.name).level,'unclassified');
 }
 assert.match(home,/data-lab="sky" data-preview-theme="dark"/);
 assert.doesNotMatch(home,/sky-light\.svg/);
});
test('static nav directly targets unified home anchors and current docs for each lab',()=>{
 const home=siteNav('./','showcase'),lab=siteNav('../../','lab');
 assert.match(home,/href="#catalogue"[^>]*>Simulations/);
 assert.match(home,/href="#library"[^>]*>Library/);
 assert.match(lab,/href="\.\.\/\.\.\/#catalogue"/);
 assert.match(lab,/href="\.\.\/\.\.\/docs\/index\.html"/);
 assert.doesNotMatch(home,/data-kit-view|href="\.\/showcase\//);
 const guide=pilotPage(demos.find(d=>d.name==='twins'),'?v=fixture','fixture');
 assert.match(guide,/class="related-labs"/);assert.match(guide,/href="\.\.\/clock\//);assert.match(guide,/https:\/\/tonyxtyan.github.io\/QMKit\/demo\/reference-frames\//);
 assert.match(guide,/id="pilotHome"[^>]*href="\.\.\/\.\.\/#catalogue"/);
 assert.equal((guide.match(/id="pilotHome"/g)||[]).length,1);assert.doesNotMatch(guide,/>All experiments</);
});
test('source-backed Featured/New/Browse share one native inventory, with 1–22 actual-track capacity',()=>{
 const items=demos.map((d,index)=>({key:'SRKit/'+d.name,id:d.name,kit:'SRKit',name:d.name,index,title:d.title,description:evidence[d.name].description,topic:'relativity',topicLabel:'Special relativity'}));
 for(let cap=1;cap<=22;cap++){
  const p=pinnedRows(items,false,cap);
  assert.equal(new Set([...p.featured,...p.recent,...p.remaining].map(i=>i.id)).size,22);
  assert.equal([...p.featured,...p.recent,...p.remaining].length,22);
  assert.ok(p.featured.length<=cap&&p.recent.length<=cap&&p.remaining.length>0);
 }
 const state=readBrowse(new URLSearchParams('q=clock&view=list&theme=light'),{},['relativity']);
 assert.ok(selectItems(items,state,new Set()).some(d=>d.id==='clock'));
 assert.ok(groupItems(items,'level',['relativity']).length>0);
});
