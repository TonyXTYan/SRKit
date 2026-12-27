import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { demos } from '../all.js';
import { settle } from '../kit/define.js';
import { pilotLabs, renderingRoles, explicitlyKept } from '../shared-ui/registry.mjs';
import { pilotPage } from '../tools/shared_ui.mjs';
import { canvasPalette,normalizeLayout,normalizeTheme } from '../shared-ui/vendor/design.mjs';
import { settingsDelta,settingsURL,readSettings,parseSettingsText } from '../shared-ui/vendor/share-settings.mjs';
import { dedupeViewControl } from '../shared-ui/vendor/view-controls.mjs';
import { solverFields } from '../shared-ui/vendor/simulation-options.mjs';
import { still } from '../kit/still.js';
import { page, embed } from '../tools/pages.mjs';
import { popupPlacement } from '../shared-ui/vendor/lab-popovers.mjs';

test('the reviewed registry covers every native lab exactly once',()=>{assert.deepEqual(Object.keys(pilotLabs).sort(),demos.map(d=>d.name).sort());});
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
  const roles=Object.entries(renderingRoles[name]??{});
  assert.ok(page.includes('data-rendering-roles='));
  for(const [key,role] of roles){
    assert.ok(Object.hasOwn(demo.params,key),key);
    assert.notEqual(key,demo.modes);
    assert.equal(demo.params[key].look,true,key+' is a reviewed native presentation field');
    assert.ok(['overlay','comparison','colour','camera','plot','background'].includes(role));
    assert.equal(Boolean(demo.params[key].advanced),false);
  }
  for(const key of Object.keys(explicitlyKept[name]??{})){
    assert.ok(Object.hasOwn(demo.params,key));assert.ok(!roles.some(([k])=>k===key));
  }
  assert.deepEqual(dedupeViewControl({demo},null),{status:'no-primary-stage-mode',mode:null,removed:0});
  assert.deepEqual(solverFields('SRKit',name,demo),[]);
  assert.ok(page.includes('Original layout'));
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
 test(name+' full schema, presets and all independent page/canvas appearances',()=>{
  const base=Object.fromEntries(Object.entries(demo.params).map(([k,p])=>[k,p.value]));
  const fixtures=[{},demo.thumb.params??{},...Object.values(demo.presets??{})];
  for(const [key,p] of Object.entries(demo.params)){
    const vals=p.kind==='range'? [p.min,p.max] : p.options.map(([value])=>value);
    for(const value of vals)fixtures.push({[key]:value});
  }
  const extra={
    diagram:[{swing:'no',at:-1,ax:2,bt:3,bx:-1}],
    orbit:[{which:'own',size:180,ecc:.8,also:'yes'},{which:'pulsar',also:'yes',size:180}],
    bend:[{star:'own',weight:.08},{star:'sun',weight:.08}],
    horizon:[{engine:'off',stop:1}],
    turn:[{way:'square',push:1.3},{way:'circle',speed:.8}],
    flyby:[{follow:'no',ghost:'turned',paint:'plain'}],
    hail:[{help:'yes',way:'round'}],
  };
  fixtures.push(...(extra[name]??[]));
  for(const fixture of fixtures){
    const params=settle(demo,fixture,base);
    const delta=settingsDelta(demo,params,settle);
    const href=settingsURL('https://example.test/lab/'+name+'/?layout=workbench&theme=contrast',delta);
    assert.deepEqual(readSettings(href,demo,settle),params);
    assert.deepEqual(parseSettingsText(Object.entries(params).map(([k,v])=>k+'='+v).join(', '),demo,settle).params,params);
  }
  for(const layout of ['plain','workbench'])for(const theme of ['system','light','dark','contrast'])for(const choice of ['kit','match','dark','light']){
    const p=canvasPalette('SRKit',layout,theme,choice,name);
    assert.ok(p==='dark'||p==='light'||typeof p==='object');
    if(choice==='kit'&&theme==='light')assert.equal(p,['sky','lens'].includes(name)?'dark':'light');
    if(choice==='match'&&theme==='light')assert.equal(p,'light');
  }
  // These are actual native renderer invocations, not screenshot claims.
  for(const theme of ['light','dark',canvasPalette('SRKit','plain','contrast','match',name)]){
    for(const [width,height] of [[170,110],[960,600]]){
      const svg=still(demo,{params:demo.thumb.params,theme,width,height});
      assert.match(svg,/<svg/);assert.doesNotMatch(svg.replace(/base64,[^"]*/g,''),/NaN|Infinity|undefined/);
    }
  }
  // Original and embed are the unchanged native template functions, not new simulator code.
  assert.match(page(demo),/src="\.\.\/main\.js"/);
  assert.match(embed(demo),/src="\.\.\/\.\.\/lab\/embed\.js"/);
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
 const source=readFileSync(new URL('../../site/showcase.html',import.meta.url),'utf8');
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
 assert.match(tiles,/\.native-info-open \.native-card-description\{position:static/);
 assert.match(tiles,/\.native-card-link>\.picture/);
 const browser=readFileSync(new URL('../shared-ui/vendor/catalogue-browser.mjs',import.meta.url),'utf8');
 assert.match(browser,/aria-expanded/);assert.match(browser,/native-info-open/);
 assert.match(browser,/data-catalogue-menu|catalogueMenu/);
});

test('one compact catalogue View surface owns appearance and hidden filters',()=>{
 const js=readFileSync(new URL('../shared-ui/vendor/catalogue-browser.mjs',import.meta.url),'utf8');
 const toolbar=js.slice(js.indexOf('toolbar.innerHTML='),js.indexOf("const dialog=node("));
 const popup=js.slice(js.indexOf('dialog.innerHTML='),js.indexOf('document.body.append(dialog)'));
 assert.match(toolbar,/nativeLabSearch/);assert.match(toolbar,/nativeViewOpen/);
 assert.match(toolbar,/native-filter-badge/);assert.match(toolbar,/native-count/);
 assert.doesNotMatch(toolbar,/nativeTopic|nativeSavedOnly|catalogueLayout|catalogueTheme/);
 assert.match(popup,/nativeTopic/);assert.match(popup,/nativeSavedOnly/);assert.match(popup,/dialog.insertBefore\(choices/);
 assert.match(js,/input.type='radio'/);assert.match(js,/replaceWith\(field\)/);
 const app=readFileSync(new URL('../shared-ui/vendor/catalogue.mjs',import.meta.url),'utf8');
 assert.match(app,/appearanceChoices\(document.getElementById\('catalogueLayout'\),'Theme'\)/);
 assert.match(app,/appearanceChoices\(document.getElementById\('catalogueTheme'\),'Appearance'\)/);
});

test('Academic native lab rail keeps the V42 inset without changing a detached panel',()=>{
 const css=readFileSync(new URL('../shared-ui/vendor/density.css',import.meta.url),'utf8');
 assert.match(css,/\[data-layout=plain\] \.pilot:not\(\.detached-panel\) \.demo\.split>\.beside\{box-sizing:border-box;padding:10px 12px 16px\}/);
 assert.doesNotMatch(css,/\[data-layout=plain\] \.pilot \.beside\{padding:0\}/);
});
