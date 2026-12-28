// A single non-modal interactive details popover; no reflow or remounts.
// Hover shows it without moving focus; explicit keyboard activation enters
// the links and Escape/Close returns focus to the initiating info control.
export function installCatalogueInfo(){
 const root=document.documentElement;
 const el=(tag,cls,text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
 const pop=el('aside','native-info-popover native-code-popover');pop.id='native-info-popover';pop.hidden=true;pop.setAttribute('role','dialog');pop.setAttribute('aria-labelledby','native-info-title');
 const heading=el('div','native-info-header'),title=el('strong','');title.id='native-info-title';
 const done=el('button','native-info-close','×');done.type='button';done.setAttribute('aria-label','Close showcase details');heading.append(title,done);
 const body=el('p','native-info-text');
 const classification=el('div','learning-classification');
 const pre=el('pre','native-info-code'),code=el('code','');pre.append(code);
 const missing=el('p','native-info-text','No source excerpt supplied for this lab.');
 const footer=el('div','native-info-links'),source=el('a','','Source'),docs=el('a','','Documentation');
 docs.dataset.kitDestination='docs';footer.append(source,docs);pop.append(heading,body,classification,pre,missing,footer);document.body.append(pop);
 let active=null,pinned=false,timer=0,hideTimer=0,suppressHover=false,lastPointer=null;
 const items=new WeakMap();
 function cancel(){clearTimeout(timer);clearTimeout(hideTimer);timer=hideTimer=0}
 function close(restore=false,blockHover=false){
   if(blockHover)suppressHover=true;
   cancel();const old=active;active=null;pinned=false;pop.hidden=true;
   if(old){old.info.setAttribute('aria-expanded','false');if(restore&&old.info.isConnected)old.info.focus({preventScroll:true})}
 }
 function grace(){clearTimeout(hideTimer);hideTimer=setTimeout(()=>{if(!pinned&&!pop.contains(document.activeElement))close()},320)}
 function place(){
   if(!active||pop.hidden)return;
   const r=(pinned?active.info:active.li).getBoundingClientRect();
   if(!pinned&&(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)){close();return}
   const margin=8,gap=6,ww=document.documentElement.clientWidth,hh=document.documentElement.clientHeight||innerHeight;
   pop.style.maxWidth=Math.max(0,ww-2*margin)+'px';
   pop.style.maxHeight=Math.max(80,hh-2*margin)+'px';
   const box=pop.getBoundingClientRect(),w=box.width,h=box.height;
   let x,y;
   if(r.right+gap+w<=ww-margin){x=r.right+gap;y=r.top}
   else if(r.left-gap-w>=margin){x=r.left-gap-w;y=r.top}
   else if(r.bottom+gap+h<=hh-margin){x=r.left;y=r.bottom+gap}
   else if(r.top-gap-h>=margin){x=r.left;y=r.top-gap-h}
   else {x=r.left;y=r.bottom+gap}
   pop.style.left=Math.max(margin,Math.min(x,ww-w-margin))+'px';
   pop.style.top=Math.max(margin,Math.min(y,hh-h-margin))+'px';
 }
 function show(item,sticky=false,focusInside=false){
   cancel();if(active&&active!==item)active.info.setAttribute('aria-expanded','false');
   active=item;pinned=sticky;
   title.textContent=item.title;body.textContent=item.detail.textContent.trim();classification.textContent=item.li.dataset.learningClassification||'';classification.hidden=!classification.textContent;
   code.textContent=item.a.dataset.example||'';pre.hidden=!code.textContent;missing.hidden=!!code.textContent;
   pre.setAttribute('aria-label',(item.a.dataset.exampleLanguage||'Native')+' code excerpt');
   source.href=item.a.dataset.exampleSource||'#';source.hidden=!item.a.dataset.exampleSource;source.setAttribute('aria-label','Source code for '+item.title);
   const guide=document.querySelector('nav a[data-kit-destination="docs"]');
   const fallback=!item.a.dataset.exampleDoc&&guide&&guide.origin===location.origin?guide.href:'';
   docs.href=item.a.dataset.exampleDoc||fallback||'#';docs.hidden=!item.a.dataset.exampleDoc&&!fallback;
   docs.textContent=fallback?'Kit documentation':'Documentation';
   docs.setAttribute('aria-label',fallback?'Kit documentation':'Documentation for '+item.title);
   // Copy the reading choices already resolved by site-nav, including its
   // docs layout and motion vocabulary, before the link can be copied.
   if(guide&&!docs.hidden&&docs.origin===location.origin){
     const target=new URL(docs.href),prefs=new URL(guide.href).searchParams;
     for(const key of ['layout','theme','size','motion'])if(prefs.has(key))target.searchParams.set(key,prefs.get(key));
     docs.href=target.href;
   }
   footer.hidden=source.hidden&&docs.hidden;
   pop.hidden=false;pop.scrollTop=0;item.info.setAttribute('aria-expanded','true');place();
   if(focusInside)(source.hidden?done:source).focus({preventScroll:true});
 }
 function begin(item,e){
   if(e.pointerType==='touch'||pinned||suppressHover||root.dataset.catalogueMenu==='true')return;
   cancel();if(active===item)return;if(active)close();
   timer=setTimeout(()=>show(item),280)
 }
 function bind(li,a,detail,info,name){
   const item={li,a,detail,info,title:name};items.set(li,item);
   info.setAttribute('aria-controls',pop.id);info.setAttribute('aria-haspopup','dialog');
   info.setAttribute('aria-describedby',detail.id);a.removeAttribute('title');
   li.addEventListener('pointerenter',e=>{if(root.dataset.catalogueDescriptions!=='true')begin(item,e)});
   info.addEventListener('pointerenter',e=>{if(root.dataset.catalogueDescriptions==='true')begin(item,e)});
   li.addEventListener('pointerleave',()=>{clearTimeout(timer);timer=0;if(active===item&&!pinned)grace()});
   info.addEventListener('click',e=>{
     cancel();if(active===item&&pinned)close(false,true);
     else show(item,true,e.detail===0)
   });
 }
 done.addEventListener('click',()=>close(true,true));
 // Closing View can send pointerenter to the uncovered card before the
 // dialog's close event. Cancel pending hover and require fresh movement.
 document.addEventListener('close',e=>{
   if(e.target.matches?.('dialog.native-view-menu')&&!pinned)close(false,true);
 },true);
 document.addEventListener('pointermove',e=>{
   if(e.pointerType==='touch')return;
   const point=[e.clientX,e.clientY];
   if(!suppressHover||root.dataset.catalogueMenu==='true'){lastPointer=point;return}
   // Measure from dismissal, so slow movement also enables hover.
   if(lastPointer&&Math.hypot(point[0]-lastPointer[0],point[1]-lastPointer[1])<=3)return;
   lastPointer=point;suppressHover=false;
   const item=items.get(e.target.closest?.('.native-card'));
   if(item&&(root.dataset.catalogueDescriptions!=='true'||e.target.closest('.native-info')))begin(item,e)
 },true);
 pop.addEventListener('pointerenter',()=>clearTimeout(hideTimer));
 pop.addEventListener('pointerleave',()=>{if(!pinned)grace()});
 pop.addEventListener('focusin',()=>{clearTimeout(hideTimer);pinned=true});
 pop.addEventListener('focusout',e=>{if(active&&e.relatedTarget instanceof Node&&!pop.contains(e.relatedTarget)&&!active.li.contains(e.relatedTarget))close(false,true)});
 document.addEventListener('pointerdown',e=>{if(active&&!active.li.contains(e.target)&&!pop.contains(e.target))close(false,true)},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(active||timer)){const inside=pop.contains(document.activeElement);close(inside,true);e.preventDefault()}});
 document.addEventListener('physics-kit-reading-change',()=>{if(active)place()});
 addEventListener('resize',place);
 addEventListener('scroll',e=>{if(e.target===pop||(e.target instanceof Node&&pop.contains(e.target)))return;if(active){if(pinned)place();else close()}},{capture:true,passive:true});
 // A render may hide this body-level overlay while one of its links has
 // keyboard focus. Expose its initiating card before closing the overlay.
 const focusedDisclosure=()=>active&&pop.contains(document.activeElement)?active.info:null;
 return {bind,close,focusedDisclosure};
}
