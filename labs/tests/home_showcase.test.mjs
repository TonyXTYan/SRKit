import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {front} from '../tools/pages.mjs';
import {siteNav,pilotPage} from '../tools/shared_ui.mjs';
import {demos} from '../all.js';
import {legacyShowcaseURL} from '../shared-ui/vendor/home-routes.mjs';

const template=name=>readFileSync(new URL('../../site/'+name,import.meta.url),'utf8');
test('native home is curated, while showcase contains the complete original experiment inventory',()=>{
 const home=front(template('index.html'));
 const showcase=front(template('showcase.html'),'../');
 assert.equal((home.match(/class="card"/g)||[]).length,3);
 assert.equal((showcase.match(/class="card"/g)||[]).length,22);
 assert.match(home,/SRKit\.plan\.line\(/);
 assert.match(home,/id="dest"/);assert.match(home,/id="g"/);
 assert.doesNotMatch(showcase,/id="dest"|SRKit\.plan\.line\(/);
 for(const id of ['library','clips','built-with','try','does','exact-time','speed','checked','use','diagrams','labs','gravity','games','catalogue'])assert.match(home,new RegExp('id="'+id+'"'));
 assert.match(showcase,/id="catalogue"/);assert.match(showcase,/id="labs"/);
 assert.match(showcase,/href="\.\.\/lab\/twins\//);assert.match(showcase,/src="\.\.\/lab\/stills\/twins-light\.svg"/);
 assert.match(showcase,/href="\.\.\/lab\/style\.css"/);
});
test('route-relative static nav keeps working without JavaScript and uniquely owns home View',()=>{
 const home=siteNav('./','home'),showcase=siteNav('../','showcase'),lab=siteNav('../../','lab');
 assert.match(home,/href="\.\/" aria-current="page">Home/);
 assert.match(home,/data-kit-view/);
 assert.match(showcase,/href="\.\.\/showcase\/" aria-current="page">Showcase/);
 assert.doesNotMatch(showcase,/data-kit-view/);
 assert.match(lab,/href="\.\.\/\.\.\/docs\/index\.html">Documentation/);
 assert.doesNotMatch(lab,/data-kit-view/);
 assert.match(template('index.html'),/data-kit-destination="docs" href="docs\/examples\/06-exact-clocks\.html"/);
 assert.match(template('showcase.html'),/data-kit-destination="home" href="\.\.\/">Home/);
 assert.match(template('showcase.html'),/data-kit-destination="docs" href="\.\.\/docs\/index\.html">Documentation/);
 const guide=pilotPage(demos.find(d=>d.name==='twins'),'?v=fixture','fixture');
 assert.match(guide,/data-kit-destination="docs" href="\.\.\/\.\.\/docs\/labs\.html#twins"/);
});
test('legacy browsing migrates to same-origin showcase preserving query and fragment, not home chapters',()=>{
 const base='https://example.invalid/SRKit/';
 for(const hash of ['labs','gravity','games','catalogue']){
  const input=base+'?q=clock&view=list&theme=light#'+hash;
  assert.equal(legacyShowcaseURL(input)?.href,base+'showcase/?q=clock&view=list&theme=light#'+hash);
 }
 assert.equal(legacyShowcaseURL(base+'index.html?q=a')?.href,base+'showcase/?q=a#catalogue');
 assert.equal(legacyShowcaseURL(base+'?motion=0')?.href,base+'showcase/?motion=0#catalogue');
 assert.equal(legacyShowcaseURL(base+'?motion=reduce#labs')?.href,base+'showcase/?readingMotion=reduce#labs');
 for(const hash of ['library','clips','built-with','try','does','speed'])assert.equal(legacyShowcaseURL(base+'?q=a#'+hash),null);
 assert.equal(legacyShowcaseURL(base+'?layout=plain&theme=light&motion=reduce'),null);
});
