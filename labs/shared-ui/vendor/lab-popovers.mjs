// Shared menu controller. Opening and closing is a
// presentation-only operation: no view refresh, no model or canvas resize.
export function popupPlacement(anchor,viewport,requestedWidth,ratio=.68,align="end"){
 const {width,height}=viewport,margin=8,gap=4;
 const w=Math.min(requestedWidth,Math.max(1,width-2*margin));
 const below=Math.max(0,height-anchor.bottom-margin-gap),above=Math.max(0,anchor.top-margin-gap);
 const down=below>=Math.min(280,above)||below>=above;
 return {width:w,left:Math.max(margin,Math.min(align==="start"?anchor.left:anchor.right-w,width-w-margin)),
  top:down?Math.max(margin,anchor.bottom+gap):null,
  bottom:down?null:Math.max(margin,height-anchor.top+gap),
  maxHeight:Math.max(1,Math.min(Math.floor(height*ratio),down?below:above))};
}
export function installPopovers(doc,{details,panelSelector,width,closeSelector,onOpen=()=>{},onClose=()=>{},suppressSelector='.stage',align='end'}){
 const entries=[...details].map(detail=>{
  const trigger=detail.querySelector(':scope > summary'),panel=detail.querySelector(panelSelector);
  const native=typeof panel.showPopover==='function'&&typeof panel.hidePopover==='function';
  if(native)panel.setAttribute('popover','manual');
  panel.classList.add('floating-lab-panel');
  return {detail,trigger,panel,native,requestedWidth:typeof width==='function'?width(detail):width};
 });
 let active=null,queued=0,suppressStageClick=false;
 const setStyle=(el,k,v)=>{if(el.style[k]!==v)el.style[k]=v};
 function fit(entry=active){
  if(!entry)return;
  const a=entry.trigger.getBoundingClientRect(),p=popupPlacement(a,{width:doc.documentElement.clientWidth,height:innerHeight},entry.requestedWidth,.68,align);
  for(const k of ['width','left','top','bottom','maxHeight'])setStyle(entry.panel,k,p[k]===null?'auto':p[k]+'px');
 }
 function schedule(){if(active&&!queued)queued=requestAnimationFrame(()=>{queued=0;fit()})}
 function close(focus=false){
  if(!active)return;
  const e=active;active=null;
  if(queued){cancelAnimationFrame(queued);queued=0}
  // Hide the top-layer surface immediately, before updating disclosure state.
  if(e.native&&e.panel.matches(':popover-open'))e.panel.hidePopover();
  e.detail.open=false;
  e.detail.querySelector(':scope > .lab-export-panel .saving')?.removeAttribute('open');
  onClose(e);
  if(focus)e.trigger.focus({preventScroll:true});
 }
 function open(e){
  if(active===e)return;
  close();active=e;onOpen(e);e.detail.open=true;fit(e);
  if(e.native&&!e.panel.matches(':popover-open'))e.panel.showPopover();
  const saving=e.detail.querySelector(':scope > .lab-export-panel .saving');if(saving)saving.open=true;
 }
 for(const e of entries){
  e.trigger.addEventListener('click',event=>{event.preventDefault();if(active===e)close(true);else open(e)});
  e.detail.addEventListener('toggle',()=>{if(e.detail.open&&active!==e)open(e);else if(!e.detail.open&&active===e)close()});
  e.detail.querySelector(closeSelector)?.addEventListener('click',()=>close(true));
 }
 doc.addEventListener('pointerdown',e=>{
  suppressStageClick=false;
  if(active&&!active.detail.contains(e.target)){
   // Dismissing over a live plotting surface must not also drag/steer it.
   suppressStageClick=Boolean(suppressSelector&&e.target.closest?.(suppressSelector));
   close();
   if(suppressStageClick){e.preventDefault();e.stopImmediatePropagation()}
  }
 },true);
 doc.addEventListener('pointerup',e=>{if(suppressStageClick&&e.target.closest?.(suppressSelector)){e.preventDefault();e.stopImmediatePropagation()}},true);
 doc.addEventListener('click',e=>{if(suppressStageClick){suppressStageClick=false;if(e.target.closest?.(suppressSelector)){e.preventDefault();e.stopImmediatePropagation()}}},true);
 doc.addEventListener('focusin',e=>{if(active&&!active.detail.contains(e.target))close()});
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&active){e.preventDefault();close(true)}});
 addEventListener('resize',schedule);addEventListener('scroll',schedule,{passive:true});
 return {close,fit,schedule,isOpen:()=>Boolean(active)};
}

export function installLabPopovers(doc){
 return installPopovers(doc,{details:doc.querySelectorAll('.lab-actions > details'),panelSelector:':scope > .lab-view-panel,:scope > .lab-export-panel',width:d=>d.classList.contains('lab-export-options')?530:d.querySelector('.lab-rendering-fieldset')?410:340,closeSelector:'#closeLabView,.export-done'});
}
