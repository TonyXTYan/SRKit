// Scroll keys are contained only when the desktop scroll region itself has
// focus. Native form controls retain their own keyboard interaction.
export function panelScrollTarget(key,top,visible,total){
 const max=Math.max(0,total-visible);
 if(!max)return null;
 const change={ArrowUp:-40,ArrowDown:40,PageUp:-visible*.9,PageDown:visible*.9};
 if(key==='Home')return 0;
 if(key==='End')return max;
 if(Object.hasOwn(change,key))return Math.max(0,Math.min(max,top+change[key]));
 return null;
}
export function installPanelScroll(side,wide){
 const doc=side.ownerDocument,parent=side.parentNode;
 const sync=()=>{
  if(wide.matches&&side.ownerDocument===doc&&side.parentNode===parent){side.tabIndex=0;side.setAttribute('role','region');side.setAttribute('aria-label','Parameters and readings')}
  else{side.removeAttribute('tabindex');side.removeAttribute('role');side.removeAttribute('aria-label')}
 };
 sync();wide.addEventListener('change',sync);
 // Native popout adopts the existing element into another document; its
 // own document scroll should not inherit the opener's extra tab stop.
 new MutationObserver(sync).observe(parent,{childList:true});
 side.addEventListener('keydown',event=>{
  if(event.target!==side||!wide.matches||side.ownerDocument!==doc||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  const next=panelScrollTarget(event.key,side.scrollTop,side.clientHeight,side.scrollHeight);
  if(next===null)return;
  event.preventDefault();event.stopPropagation();side.scrollTop=next;
 });
}
