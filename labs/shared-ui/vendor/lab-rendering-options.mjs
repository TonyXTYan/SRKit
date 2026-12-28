import {roleEntries} from './rendering-roles.mjs';

const holder=el=>el.closest('fieldset.choice,label.slide,label.pick');
function findRow(parent,key){
 // Match exactly one native field container; do not guess from label text.
 const found=[...parent.querySelectorAll('[data-param]')].filter(e=>e.dataset.param===key).map(holder).filter(Boolean);
 const rows=[...new Set(found)];
 if(rows.length!==1)return null;
 const row=rows[0];
 return [...row.querySelectorAll('[data-param]')].every(e=>e.dataset.param===key)?row:null;
}
// Native Advanced is a lazy disclosure. If an explicitly reviewed rendering
// field originates there, materialize it once outside layout, move its original
// field, then restore the user's prior Advanced disclosure state.
async function prepareAdvanced(advanced){
 if(advanced.querySelector('.inside'))return ()=>{};
 const was=advanced.open,hidden=advanced.hidden;
 if(!was){advanced.hidden=true;advanced.open=true}
 await new Promise(resolve=>{
  if(advanced.querySelector('.inside'))return resolve();
  const observer=new MutationObserver(()=>{if(advanced.querySelector('.inside')){observer.disconnect();clearTimeout(timer);resolve()}});
  observer.observe(advanced,{childList:true});
  const timer=setTimeout(()=>{observer.disconnect();resolve()},250);
 });
 return ()=>{if(!was)advanced.open=false;advanced.hidden=hidden};
}
export async function installRenderingOptions({view,section,menu,kit,name,entries=roleEntries(kit,name,view.demo)}){
 entries=entries.filter(([key])=>Object.hasOwn(view.demo.params,key)&&key!==view.demo.modes);if(!entries.length)return [];
 const doc=section.ownerDocument,advanced=section.querySelector('details.advanced');
 const advancedKeys=entries.filter(([key])=>view.demo.params[key].advanced&&!view.demo.params[key].group);
 const restore=advancedKeys.length&&advanced?await prepareAdvanced(advanced):()=>{};
 const group=doc.createElement('fieldset');group.className='lab-rendering-fieldset';
 const legend=doc.createElement('legend');legend.textContent='Lab-specific rendering';group.append(legend);
 const content=doc.createElement('div');content.className='controls rendering-controls';group.append(content);
 const empty=doc.createElement('small');empty.className='rendering-empty';empty.textContent='Additional rendering controls appear when the current plot supports them.';group.append(empty);
 const moved=[];
 try{
  for(const [key,role] of entries){
   // Keep native event handlers, value displays, when/off functions, and
   // view.set semantics. Nothing changes in the model or frozen original.
   const from=advancedKeys.some(([k])=>k===key)?advanced:section.querySelector('.beside .panel.column > .controls');
   if(!from)continue;
   const row=findRow(from,key);if(!row)continue;
   row.dataset.renderingRole=role;row.dataset.renderingParam=key;
   content.append(row);moved.push(key);
  }
  if(!moved.length)return [];
  if(name==='quantum-fluid'){
   const nativeTab=[...section.querySelectorAll('.groups [role=tab]')].find(el=>el.textContent.trim()==='View');
   if(nativeTab)nativeTab.textContent='Analysis';
  }
  if(advanced&&advancedKeys.some(([key])=>moved.includes(key))){
   // Native reset includes the moved advanced fields; make the remaining
   // button reset advanced non-rendering settings only.
   const reset=[...advanced.querySelectorAll('button')].find(b=>b.textContent.trim()==='Back to the usual values');
   if(reset){
    const keys=Object.entries(view.demo.params).filter(([key,p])=>p.advanced&&!p.group&&!moved.includes(key));
    if(keys.length){const button=reset.cloneNode(true);button.textContent='Reset advanced settings';button.addEventListener('click',()=>view.set(Object.fromEntries(keys.map(([key,p])=>[key,p.value]))));reset.replaceWith(button)}
    else reset.remove();
   }
  }
  const appearance=menu.querySelector('#pilotTheme');appearance?.after(group);
  const update=()=>{empty.hidden=[...content.children].some(row=>!row.hidden)};
  const observer=new MutationObserver(update);observer.observe(content,{subtree:true,attributes:true,attributeFilter:['hidden']});update();
  return moved;
 }finally{restore()}
}
