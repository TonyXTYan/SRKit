import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { demos } from '../all.js';
import { settle } from '../kit/define.js';
import { pilotLabs } from '../shared-ui/registry.mjs';
import { pilotPage } from '../tools/shared_ui.mjs';
import { canvasPalette,normalizeLayout,normalizeTheme } from '../shared-ui/vendor/design.mjs';
import { settingsDelta,settingsURL,readSettings,parseSettingsText } from '../shared-ui/vendor/share-settings.mjs';
import { roleEntries } from '../shared-ui/vendor/rendering-roles.mjs';
import { popupPlacement } from '../shared-ui/vendor/lab-popovers.mjs';

for(const name of Object.keys(pilotLabs)){
 const demo=demos.find(d=>d.name===name);
 test(name+' shell preserves native route, links, model and notes',()=>{
  const page=pilotPage(demo,'?v=deadbeef','feedbeef');
  assert.match(page,/data-native-version="\?v=deadbeef"/);
  assert.match(page,/\.\.\/\.\.\/shared-ui\/feedbeef\/pilot\.mjs/);
  assert.ok(page.includes('../../docs/labs.html#'+name));
  assert.ok(page.includes('original.html'));
  assert.ok(page.includes('class="demo"'));
  assert.equal((page.match(/class="demo"/g)||[]).length,1);
  assert.match(page,/id="pilotLayout"/);assert.match(page,/id="pilotTheme"/);
  assert.equal((page.match(/<option value=/g)||[]).length,demos.length);
  assert.equal((page.match(/<h3>/g)||[]).length,demo.notes.length);
  const roles=roleEntries('SRKit',name,demo);assert.ok(roles.length>0);
  for(const [key] of roles)assert.notEqual(key,demo.modes);
 });
 test(name+' state export restores exact model values from defaults, not stored settings',()=>{
  const base=Object.fromEntries(Object.entries(demo.params).map(([k,p])=>[k,p.value]));
  const params=settle(demo,demo.thumb.params??{},base);
  const delta=settingsDelta(demo,params,settle);
  const url=settingsURL('https://example.test/SRKit/lab/'+name+'/?layout=plain&theme=light&debug=1&panel=hidden&dock=right#x',delta);
  assert.deepEqual(readSettings(url,demo,settle),params);
  assert.deepEqual(parseSettingsText(Object.entries(params).map(([k,v])=>k+'='+v).join(', '),demo,settle).params,params);
  assert.equal(new URL(url).searchParams.get('debug'),null);assert.equal(new URL(url).searchParams.get('dock'),'right');assert.equal(new URL(url).hash,'');
  assert.throws(()=>readSettings(url+'&state=1',demo,settle),/duplicate/);
  const key=Object.keys(demo.params)[0];assert.throws(()=>parseSettingsText(key+'=1,'+key+'=1',demo,settle),/duplicate/);
 });
}
test('Academic and Modern route normalisation and scientific canvas policy',()=>{
 assert.equal(normalizeLayout('plain','lab'),'plain');assert.equal(normalizeLayout('native','lab'),'workbench');
 assert.equal(normalizeTheme('invalid','plain'),'system');
 assert.equal(canvasPalette('SRKit','plain','light','kit','lens'),'dark');
 assert.equal(canvasPalette('SRKit','plain','light','match','lens'),'light');
 assert.equal(canvasPalette('SRKit','plain','light','kit','twins'),'light');
});
test('shared popovers keep narrow view within viewport',()=>{
 const p=popupPlacement({left:290,right:385,top:80,bottom:115},{width:390,height:650},530);
 assert.ok(p.left>=8&&p.left+p.width<=382&&p.maxHeight<=650);
});
test('only redistributable selected font families are self-hosted',()=>{
 const at=new URL('../shared-ui/vendor/',import.meta.url);
 const css=readFileSync(new URL('typography.css',at),'utf8');
 assert.match(css,/--preview-font:Optima,"Optima Nova","CMU Sans Serif"/);
 for(const [,url] of css.matchAll(/url\((\.\/fonts\/[^)]+)\)/g))assert.ok(readFileSync(new URL(url,at)).length>0);
 assert.deepEqual(readdirSync(new URL('fonts/',at)).sort(),['cmu-sans','lm-math']);
 assert.ok(readFileSync(new URL('fonts/cmu-sans/LICENSE.txt',at),'utf8').length>200);
 assert.ok(readFileSync(new URL('fonts/lm-math/GUST-FONT-LICENSE.txt',at),'utf8').length>200);
});

test('SR catalogue intro is text-led with a compact native scientific strip and no empty hero slot',()=>{
 const source=readFileSync(new URL('../../site/index.html',import.meta.url),'utf8');
 const header=source.match(/<header class="top sr-intro"[\s\S]*?<\/header>/)[0];
 assert.match(header,/data-intro-artwork="none"/);
 assert.match(header,/<!-- labs: colours -->/);
 assert.match(header,/<!-- shared-ui: controls -->/);
 assert.match(header,/class="motion"/);
 assert.doesNotMatch(header,/<(?:canvas|svg|img|video)\b/);
 const css=readFileSync(new URL('../shared-ui/vendor/catalogue.css',import.meta.url),'utf8');
 assert.match(css,/grid-template-areas:"title description" "controls motion" "scope scope"/);
 assert.match(css,/@media\(max-width:700px\)/);
 assert.match(css,/grid-template-areas:"title" "description" "controls" "motion" "scope"/);
 assert.match(css,/min-height:0/);
});

test('catalogue tiles retain preview, title and touch-readable description',()=>{
 const css=readFileSync(new URL('../shared-ui/vendor/catalogue.css',import.meta.url),'utf8');
 const tiles=readFileSync(new URL('../shared-ui/vendor/catalogue-tiles.css',import.meta.url),'utf8');
 assert.match(css,/@import url\("\.\/catalogue-tiles\.css"\)/);
 assert.match(tiles,/:hover,:focus-visible/);
 assert.match(tiles,/@media\(pointer:coarse\)/);
 assert.match(tiles,/position:static;order:3;opacity:1/);
 assert.match(tiles,/\.card>\.picture/);
});
