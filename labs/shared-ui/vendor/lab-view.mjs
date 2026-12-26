// Presentation only: native controls and the simulation remain a single instance.
export const panelChoices=[['auto','Theme default'],['left','Left'],['right','Right'],['hidden','Hidden']];
export const normalizePanel=v=>panelChoices.some(([id])=>id===v)?v:'auto';
export function storedView(key,fallback,valid,embedded=false){
 if(embedded)return fallback;
 try{const q=new URLSearchParams(location.search),v=q.has(key)?q.get(key):localStorage.getItem('physics-ui-lab-'+key);return valid(v)?v:fallback}catch{return fallback}
}
export function installLabView({root,section,menu,before,view,embedded=false}){
 const doc=root.ownerDocument,side=section.querySelector(':scope > .beside'),native=side?.querySelector('.out');
 if(!side||!native)return null;
 const panelKey='panel',accessKey='largeText';
 let position=storedView(panelKey,'auto',v=>panelChoices.some(([id])=>id===v),embedded);
 let lastDock=position==='hidden'?storedView('dock','auto',v=>['auto','left','right'].includes(v),embedded):position;
 let largeText=storedView(accessKey,'0',v=>['0','1'].includes(v),embedded)==='1';
 let popup=null,toolbar=null,returnFromPopup=null,wasDetached=false,priorGeometry='';
 const make=(tag,text,parent)=>{const e=doc.createElement(tag);if(text)e.textContent=text;parent?.append(e);return e};
 const field=make('fieldset','',null),legend=make('legend','Parameters and readings',field),row=make('div','',field);row.className='lab-view-choices';
 const choices=new Map();
 for(const [id,label] of panelChoices){
  const l=make('label','',row),input=make('input','',l);input.type='radio';input.name='labPanel';input.value=id;l.append(' '+label);choices.set(id,input);
  input.onchange=()=>{if(input.checked){if(popup)native.click();position=id;if(id!=='hidden')lastDock=id;apply();persist()}};
 }
 const note=make('small','Left and right use a stacked layout on narrow screens.',field);note.className='panel-hint';
 const pop=make('button','Pop out into new window',field);pop.type='button';pop.disabled=embedded;
 const message=make('p','',field);message.className='lab-panel-status';message.setAttribute('role','status');
 menu.insertBefore(field,before);
 const access=make('fieldset','',null);make('legend','Accessibility',access);
 const label=make('label','',access),check=make('input','',label);check.type='checkbox';check.checked=largeText;label.append(' Larger text and controls');
 check.onchange=()=>{largeText=check.checked;apply();persist()};
 const hint=make('small','High contrast is under Appearance. Reduced-motion system preferences are respected for interface transitions.',access);hint.className='panel-hint';
 menu.insertBefore(access,before);
 const restore=make('button','Show parameters',null);restore.type='button';restore.className='restore-parameters';restore.hidden=true;
 doc.querySelector('.lab-actions').append(restore);
 restore.onclick=()=>{if(popup)native.click();position=lastDock;apply();persist()};
 function persist(){
  if(embedded)return;
  try{localStorage.setItem('physics-ui-lab-'+panelKey,position);localStorage.setItem('physics-ui-lab-'+accessKey,largeText?'1':'0');localStorage.setItem('physics-ui-lab-dock',lastDock)}catch{}
  const u=new URL(location.href);u.searchParams.set(panelKey,position);u.searchParams.set(accessKey,largeText?'1':'0');if(position==='hidden')u.searchParams.set('dock',lastDock);else u.searchParams.delete('dock');history.replaceState(null,'',u)
 }
 function copyAppearance(){
  if(!popup||popup.closed)return;
  const r=popup.document.documentElement;
  for(const key of ['layout','theme','contrast','previewFont','largeText']){if(root.dataset[key]===undefined)delete r.dataset[key];else r.dataset[key]=root.dataset[key]}
 }
 function detect(){
  const attached=side.ownerDocument===doc;
  if(!attached){
   const next=side.ownerDocument.defaultView;
   if(next&&!next.closed&&next!==popup){
    popup=next;wasDetached=true;
    popup.document.body.classList.add('pilot','detached-panel');
    const pdoc=popup.document;
    toolbar=pdoc.createElement('div');toolbar.className='detached-toolbar';
    const heading=pdoc.createElement('strong');heading.textContent='Parameters and readings';toolbar.append(heading);
    returnFromPopup=pdoc.createElement('button');returnFromPopup.type='button';returnFromPopup.textContent='Return to lab';returnFromPopup.onclick=()=>native.click();
    toolbar.append(returnFromPopup);pdoc.body.prepend(toolbar);
   }
  }else if(wasDetached){
   popup=null;toolbar=null;returnFromPopup=null;wasDetached=false;
   requestAnimationFrame(()=>doc.querySelector('.lab-view-options summary')?.focus({preventScroll:true}));
  }
  apply();
 }
 function apply(){
  const mode=popup?'popout':position,geometry=mode+'|'+largeText;
  if(root.dataset.panel!==mode)root.dataset.panel=mode;if(root.dataset.largeText!==String(largeText))root.dataset.largeText=String(largeText);
  side.hidden=!popup&&position==='hidden';
  for(const [id,input] of choices)input.checked=!popup&&id===position;
  pop.textContent=popup?'Return panel to lab':'Pop out into new window';
  restore.hidden=!popup&&position!=='hidden';
  restore.textContent=popup?'Return parameters':'Show parameters';
  copyAppearance();
  if(priorGeometry!==geometry){priorGeometry=geometry;view.resize()}
 }
 pop.onclick=()=>{
  if(embedded)return;
  // A direct user gesture invokes the original kit's window-management path.
  if(popup){native.click();detect();persist();return}
  const previous=position;
  if(position==='hidden'){position=lastDock;apply()}
  native.click();
  detect();
  if(!popup){position=previous;apply();message.textContent='Could not open the separate window. Allow pop-ups and try again.'}
  else message.textContent='';
  persist()
 };
 const observer=new MutationObserver(()=>detect());observer.observe(section,{childList:true,attributes:true,attributeFilter:['class']});
 apply();persist();
 return {sync:apply,position:()=>position,largeText:()=>largeText};
}
