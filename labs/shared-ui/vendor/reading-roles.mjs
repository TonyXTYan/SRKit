// Display-only adapter for the native readout strings: numbers stay fixed
// width, descriptive/status fields are not forced into numeric typography.
export function readingRole(text){
 const t=String(text??'').trim();
 if(/^[<>≤≥≈~±+−-]?\s*(?:[\d.,]|∞|\[[\d+−-])/.test(t)||/^[–—]$/.test(t))return 'number';
 return t.length>38||t.split(/\s+/).length>6?'prose':'status';
}
export function installReadingRoles(section){
 const list=section.querySelector('.numbers dl');if(!list)return;
 const classify=dd=>{const kind=readingRole(dd.textContent);if(dd.dataset.readingRole!==kind){dd.dataset.readingRole=kind;dd.parentElement.dataset.readingRole=kind}};
 const scan=node=>{if(node.nodeType===1){if(node.matches('dd'))classify(node);else for(const dd of node.querySelectorAll('dd'))classify(dd)}};
 scan(list);
 const observer=new MutationObserver(records=>{
  const changed=new Set();
  for(const r of records){
   let el=r.target.nodeType===1?r.target:r.target.parentElement;
   const dd=el?.closest('dd');if(dd)changed.add(dd);
   else if(r.type==='childList')for(const node of r.addedNodes)scan(node);
  }
  for(const dd of changed)if(dd.isConnected)classify(dd);
 });
 observer.observe(list,{subtree:true,childList:true,characterData:true});
 return observer;
}
