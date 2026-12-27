import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {front,FEATURED_PAIRS} from '../tools/pages.mjs';
import {siteNav,pilotPage} from '../tools/shared_ui.mjs';
import {demos} from '../all.js';
import {legacyShowcaseURL,legacyLibraryURL} from '../shared-ui/vendor/home-routes.mjs';

const template=name=>readFileSync(new URL('../../site/'+name,import.meta.url),'utf8');
test('compact home pairs four native showcases with actual backends; full catalogue and library remain distinct',()=>{
 const home=front(template('index.html'));
 const showcase=front(template('showcase.html'),'../');
 const library=front(template('library.html'),'../');
 assert.deepEqual(FEATURED_PAIRS.map(p=>p.name), ['train','clock','twins','sky']);
 assert.equal((home.match(/class="paired-item"/g)||[]).length,4);
 assert.equal((home.match(/class="pair-media"/g)||[]).length,4);
 assert.equal((home.match(/class="pair-links"/g)||[]).length,4);
 assert.equal((home.match(/<a class="pair-lab-link"/g)||[]).length,4);
 assert.equal((home.match(/data-kit-destination="lab"/g)||[]).length,4);
 assert.doesNotMatch(home,/<a class="pair-media"/);
 assert.match(home,/data-lab="sky" data-preview-theme="dark"><img class="observational-sky" src="lab\/stills\/sky-dark.svg"/);
 assert.doesNotMatch(home,/sky-light\.svg/);
 assert.doesNotMatch(showcase,/data-preview-theme=/);
 const preview=readFileSync(new URL('../front.js',import.meta.url),'utf8');
 assert.equal((preview.match(/card.dataset.previewTheme === "dark"/g)||[]).length,2);
 for(const pair of FEATURED_PAIRS){
  assert.ok(demos.some(d=>d.name===pair.name));
  assert.ok(home.includes('data-kit-destination="lab" href="lab/'+pair.name+'/'));
  assert.ok(home.includes('data-kit-destination="docs" href="'+pair.api[0]+'"'));
  assert.ok(home.includes('https://github.com/TonyXTYan/SRKit/blob/d61fdfde8b04a72e0b4e622c7e81fa6505450a6b/'+pair.source[0]));
  assert.ok(home.includes('data-lab="'+pair.name+'"'));
 }
 assert.doesNotMatch(showcase,/class="compact-description"/);
 assert.equal((showcase.match(/class="card"/g)||[]).length,22);
 assert.equal((library.match(/class="card"/g)||[]).length,0);
 assert.equal((home.match(/class="paired-grid"/g)||[]).length,1);
 assert.doesNotMatch(home,/class="compact-grid compact-backends"/);
 assert.doesNotMatch(home,/SRKit\.plan\.line\(|<video|<table|id="dest"/);
 assert.match(library,/SRKit\.plan\.line\(/);
 assert.match(library,/id="dest"/);assert.match(library,/id="g"/);
 assert.match(library,/src="\.\.\/srkit\.js"/);
 assert.doesNotMatch(library,/lab\/front\.js/);
 assert.doesNotMatch(showcase,/id="dest"|SRKit\.plan\.line\(/);
 for(const id of ['library','clips','built-with','try','does','exact-time','speed','checked','use','diagrams','navigator-moved'])assert.match(library,new RegExp('id="'+id+'"'));
 for(const id of ['library','clips','built-with','try','does','exact-time','speed','checked','use','diagrams','labs','gravity','games','catalogue'])assert.match(home,new RegExp('id="'+id+'"'));
 assert.match(showcase,/id="catalogue"/);assert.match(showcase,/id="labs"/);
 assert.match(showcase,/href="\.\.\/lab\/twins\//);assert.match(showcase,/src="\.\.\/lab\/stills\/twins-light\.svg"/);
 assert.match(showcase,/href="\.\.\/lab\/style\.css"/);
});
test('route-relative static nav keeps working without JavaScript and uniquely owns home View',()=>{
 const home=siteNav('./','home'),showcase=siteNav('../','showcase'),library=siteNav('../','library'),lab=siteNav('../../','lab');
 assert.match(home,/href="\.\/" aria-current="page">Home/);
 assert.match(home,/data-kit-view/);assert.match(library,/data-kit-view/);assert.match(library,/href="\.\.\/" aria-current="location">Home/);
 assert.match(showcase,/href="\.\.\/showcase\/" aria-current="page">Showcase/);
 assert.doesNotMatch(showcase,/data-kit-view/);
 assert.match(lab,/href="\.\.\/\.\.\/docs\/index\.html">Documentation/);
 assert.doesNotMatch(lab,/data-kit-view/);
 assert.match(template('library.html'),/data-kit-destination="docs" href="\.\.\/docs\/examples\/06-exact-clocks\.html"/);
 assert.match(template('index.html'),/data-kit-destination="library" href="library\/#library"/);
 assert.match(template('showcase.html'),/data-kit-destination="home" href="\.\.\/">Home/);
 assert.match(template('showcase.html'),/data-kit-destination="docs" href="\.\.\/docs\/index\.html">Documentation/);
 const guide=pilotPage(demos.find(d=>d.name==='twins'),'?v=fixture','fixture');
 assert.match(guide,/data-kit-destination="docs" href="\.\.\/\.\.\/docs\/labs\.html#twins"/);
});
test('legacy browsing and library anchors migrate to separate same-origin routes preserving query and hash',()=>{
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

test('legacy detailed homepage URLs resolve to the native library with unchanged reading preferences',()=>{
 const base='https://example.invalid/SRKit/';
 for(const hash of ['library','clips','built-with','try','does','exact-time','speed','checked','use','diagrams','navigator-moved']){
  assert.equal(legacyLibraryURL(base+'?layout=plain&theme=light&size=140&motion=reduce#'+hash)?.href,base+'library/?layout=plain&theme=light&size=140&motion=reduce#'+hash);
 }
 assert.equal(legacyLibraryURL(base+'?q=clock#gravity'),null);
 assert.equal(legacyLibraryURL(base+'?layout=plain&theme=light'),null);
 const app=readFileSync(new URL('../shared-ui/vendor/home.mjs',import.meta.url),'utf8');
 assert.match(app,/dataset.kitPage!=='home'/);
});
