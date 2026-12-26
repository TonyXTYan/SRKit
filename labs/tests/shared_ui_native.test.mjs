// Exercise the actual shared relocation adapter on SRKit's own native
// controls and model mount using the inherited test-page DOM fixture. This
// tests event/parameter identity and visibility, not browser layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { $, parse, run as pass } from './page.mjs';
import { demos } from '../all.js';
import { mount } from '../index.js';
import { panel } from '../kit/panel.js';
import { renderingRoles } from '../shared-ui/registry.mjs';
import { installRenderingOptions } from '../shared-ui/vendor/lab-rendering-options.mjs';

const proto=Object.getPrototypeOf(document.createElement('div'));
const closest=proto.closest;
proto.closest=function(selector){
  if(selector.includes(',')){
    for(let el=this;el;el=el.parentElement)if(selector.split(',').some(s=>el.is(s)))return el;
    return null;
  }
  return closest.call(this,selector);
};
globalThis.MutationObserver=class{observe(){}disconnect(){}};

for(const demo of demos){
 test(demo.name+' real native parameters retain exactly one control group and handlers after shared relocation',async()=>{
  parse('<body><section id="demo"><div id="picture"></div><div id="beside" class="beside"></div></section><div id="view"><div id="pilotTheme"></div></div></body>');
  const section=$('demo');section.ownerDocument=document;
  const menu=$('view'),menuQuery=menu.querySelector.bind(menu);menu.querySelector=s=>s==='#pilotTheme'?$('pilotTheme'):menuQuery(s);
  const view=mount($('picture'),demo.name,{seed:1,buttons:true,caption:true});
  const native=panel(view,$('beside'),{heading:'h1',column:true});
  const form=native.querySelector('.controls');
  const query=section.querySelector.bind(section);
  // The inherited minimal DOM fixture does not support child selectors or
  // multiple classes. We supply only that exact native form lookup.
  section.querySelector=selector=>selector==='.beside .panel.column > .controls'?form:query(selector);
  const entries=Object.entries(renderingRoles[demo.name]??{});
  const inputs=form.querySelectorAll('[data-param]');
  const original=new Map(Object.entries(demo.params).filter(([,p])=>!p.advanced).map(([key])=>[key,inputs.filter(e=>e.dataset.param===key)]));
  for(const [key,controls] of original)assert.ok(controls.length,key+' native control missing');
  const moved=await installRenderingOptions({view,section,menu,kit:'SRKit',name:demo.name,entries});
  assert.deepEqual(moved,entries.map(([key])=>key));
  const all=[...form.querySelectorAll('[data-param]'),...$('view').querySelectorAll('[data-param]')];
  for(const [key,controls] of original){
   const after=all.filter(e=>e.dataset.param===key);
   assert.deepEqual(after,controls,key+' must retain precisely the original native input instances');
   const inView=$('view').querySelectorAll('[data-param]').filter(e=>e.dataset.param===key);
   assert.equal(inView.length,entries.some(([k])=>k===key)?controls.length:0);
  }
  for(const [key] of entries){
   const p=demo.params[key],controls=original.get(key);
   const row=controls[0].closest('fieldset.choice,label.slide,label.pick');
   assert.ok(row);
   if(row.hidden||row.disabled)continue;
   const selected=controls.find(e=>e.value!==String(view.params[key]));
   assert.ok(selected,key+' should have another reachable option');
   selected.fire('input');
   assert.equal(String(view.params[key]),selected.value,key+' native input handler after reparenting');
  }
  if(demo.name==='orbit'){
   const row=original.get('also')[0].closest('fieldset.choice');
   view.set({which:'pulsar'});await pass(2);assert.ok(row.hidden);
   view.set({which:'own'});await pass(2);assert.equal(row.hidden,false);
  }
  view.destroy();
 });
}
