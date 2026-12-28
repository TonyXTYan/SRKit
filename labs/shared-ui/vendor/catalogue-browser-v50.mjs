import {featuredLabel,createDateLabel,renderDateLabel,pinnedRows,pinsFiltered,legacyCollectionAnchor,chronologicalSort,observePinCapacity} from './catalogue-recency.mjs';
import {LEVELS,taxonomyText,installTaxonomyFilters} from './learning-taxonomy.mjs';
import {installCatalogueInfo} from './catalogue-info-v50.mjs';
import {defaults,readBrowse,writeBrowse,selectItems,groupItems,ungroupedNotes,activeFilterCount} from './catalogue-model-v76.mjs';
import {catalogueAdapter as adapter} from './catalogue-adapter.mjs';
const $=(s,root=document)=>root.querySelector(s);
const node=(tag,cls,text)=>Object.assign(document.createElement(tag),{className:cls||'',textContent:text||''});
const getStored=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback))}catch{return fallback}};
const persist=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const icon=(d)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p);return svg};
// Upgrade the native HTML select to a real radio group, preserving one control
// surface per choice and the existing theme adapter's value/change interface.
export function appearanceChoices(select,legend){
 if(!select)return null;
 const field=node('fieldset','catalogue-appearance');field.id=select.id;
 field.append(node('legend','',legend));
 const options=[...select.options],initial=select.value;
 for(const opt of options){
  const label=node('label','',''),input=node('input','','');input.type='radio';input.name=select.id;input.value=opt.value;input.checked=opt.value===initial;label.append(input,' '+opt.textContent);field.append(label);
 }
 (select.closest('label')||select).replaceWith(field);
 return {get value(){return field.querySelector('input:checked')?.value},set value(value){for(const input of field.querySelectorAll('input'))input.checked=input.value===value},set onchange(fn){field.onchange=fn}};
}
export function installCatalogue(){
 const root=document.documentElement;
 const nativeCards=[...document.querySelectorAll('li>a.card[href]')];
 if(!nativeCards.length)return;
 const infoLayer=installCatalogueInfo();
 const firstList=nativeCards[0].closest('ul'),anchor=firstList.closest('section');
 const nativeSections=[...new Set(nativeCards.map(a=>a.closest('section')))];
 const nativeLists=[...new Set(nativeCards.map(a=>a.closest('ul')))];
 const choices=$('.shared-ui-choices');
 const topics=adapter.topics;
 const topicById=new Map(topics.map(t=>[t.id,t]));
 const topicIds=topics.map(t=>t.id);
 const storeKey='physics-ui-browse-'+adapter.kit;
 const savedKey='physics-ui-saved';
 const storedSaved=getStored(savedKey,[]);
 let saved=new Set(Array.isArray(storedSaved)?storedSaved.filter(v=>typeof v==='string'):[]);
 const legacyAnchor=legacyCollectionAnchor(new URLSearchParams(location.search).get('collection'));
 let state=readBrowse(new URLSearchParams(location.search),getStored(storeKey,{}),topicIds,matchMedia('(prefers-reduced-motion: reduce)').matches);
 const toolbar=node('div','native-browse');toolbar.id='catalogue';
 toolbar.innerHTML=`<div class="native-find"><label for="nativeLabSearch">Find a simulation</label><input id="nativeLabSearch" type="search" placeholder="Name, topic, or phenomenon" autocomplete="off"><button type="button" id="nativeViewOpen" aria-haspopup="dialog" aria-expanded="false">View <span class="native-filter-badge" hidden aria-hidden="true"></span></button><span class="native-count" role="status" aria-live="polite"></span></div>`;
 const dialog=node('dialog','native-view-menu');
 dialog.setAttribute('aria-labelledby','nativeViewTitle');
 dialog.innerHTML=`<h2 id="nativeViewTitle">View</h2><fieldset class="native-topic-filter"><legend>Filter</legend><label>Topic <select id="nativeTopic"><option value="all">All topics</option></select></label><label><input type="checkbox" id="nativeSavedOnly"> Saved only</label></fieldset><fieldset><legend>Layout</legend><label><input type="radio" name="nativeView" value="grid"> Grid</label><label><input type="radio" name="nativeView" value="list"> List</label></fieldset><fieldset><legend>Density</legend><label><input type="radio" name="nativeDensity" value="compact"> Compact</label><label><input type="radio" name="nativeDensity" value="normal"> Normal</label><label><input type="radio" name="nativeDensity" value="spacious"> Spacious</label></fieldset><fieldset><legend>Group by</legend><label><input type="radio" name="nativeGroup" value="level"> Learning level</label><label><input type="radio" name="nativeGroup" value="topic"> Topic</label><label><input type="radio" name="nativeGroup" value="none"> None</label></fieldset><fieldset><legend>Sort</legend><label><input type="radio" name="nativeSort" value="recommended"> Learning order</label><label><input type="radio" name="nativeSort" value="newest"> Newest</label><label><input type="radio" name="nativeSort" value="updated"> Latest updated</label><label><input type="radio" name="nativeSort" value="native"> Native order</label><label><input type="radio" name="nativeSort" value="title"> A–Z</label><label><input type="radio" name="nativeSort" value="title-desc"> Z–A</label><p class="catalogue-recency-note">Latest updated and Newest sort the remaining labs by source commit dates (UTC), irrespective of grouping. Unknown dates last.</p></fieldset><fieldset><legend>Previews</legend><label><input type="checkbox" id="nativeDescriptions"> Show descriptions</label><label><input type="checkbox" id="nativeMotion"> Animated previews</label></fieldset><div class="native-view-actions"><button type="button" id="nativeReset">Reset browsing</button><button type="button" id="nativeDone">Done</button></div>`;
 if(choices)dialog.insertBefore(choices,dialog.querySelector('fieldset'));
 document.body.append(dialog);
 const results=node('div','native-catalogue-results');
 const oldAnchorNode=document.getElementById("catalogue");
 if(oldAnchorNode)oldAnchorNode.replaceWith(toolbar);else firstList.before(toolbar);
 firstList.before(results);
 const stash=node('div','native-card-stash');stash.hidden=true;results.after(stash);
 const status=$('.native-count',toolbar),search=$('#nativeLabSearch',toolbar),topic=$('#nativeTopic',dialog),savedOnly=$('#nativeSavedOnly',dialog),open=$('#nativeViewOpen',toolbar),badge=$('.native-filter-badge',toolbar);
 for(const t of topics)topic.append(new Option(t.label,t.id));
 const controls={view:'nativeView',density:'nativeDensity',group:'nativeGroup',sort:'nativeSort'};
 const descriptions=$('#nativeDescriptions',dialog),motion=$('#nativeMotion',dialog);
 function sync(){taxonomyUI.sync(cards,state.filters);search.value=state.q;topic.value=state.topic;savedOnly.checked=state.savedOnly;descriptions.checked=state.descriptions;motion.checked=state.motion;for(const [k,name] of Object.entries(controls))for(const i of dialog.querySelectorAll(`input[name="${name}"]`))i.checked=i.value===state[k]}
 function motionState(){const readingMotion=[root.dataset.motion,new URLSearchParams(location.search).get('readingMotion'),getStored('physics-doc-reading-v1',{}).motion,'system'].find(v=>['system','reduce','full'].includes(v));const reduce=readingMotion==='reduce'||(readingMotion==='system'&&matchMedia('(prefers-reduced-motion: reduce)').matches);const moving=state.motion&&!reduce&&root.dataset.catalogueMenu!=='true';root.dataset.catalogueMotion=String(moving);dispatchEvent(new CustomEvent('physics-catalogue-motion',{detail:moving}));}
 document.addEventListener('physics-kit-reading-change',motionState);
 function updateURL(){const url=new URL(location.href);writeBrowse(url.searchParams,state);try{history.replaceState(history.state,'',url)}catch{} persist(storeKey,state)}
 function setSaved(i){i.star.setAttribute('aria-pressed',String(saved.has(i.key)));i.star.setAttribute('aria-label',`${saved.has(i.key)?'Remove saved experiment: ':'Save experiment: '}${i.title}`);i.star.title=saved.has(i.key)?'Remove from saved':'Save this experiment';}
 const cards=nativeCards.map((a,index)=>{
  const li=a.parentElement, id=new URL(a.href).pathname.split('/').filter(Boolean).at(-1);
  const header=$('h3,b',a), detail=[...a.children].find(el=>el.matches('p,span:not(.picture,.pilot-tag)'));
  const category=adapter.topic(id,a.closest('section')?.id);
  const categoryLabel=topicById.get(category)?.label||category;
  const title=header?.textContent.trim()||id, description=detail?.textContent.trim()||'';
  const row={id,index,key:adapter.kit+'/'+id,topic:category,topicLabel:categoryLabel,title,description:description+" "+(a.dataset.example||""),li,a};
  li.classList.add('native-card');a.classList.add('native-card-link');li.dataset.learningClassification=taxonomyText(row);
  if(header){row.sourceDateLabel=createDateLabel();header.append(row.sourceDateLabel)}
  if(detail){detail.classList.add('native-card-description');detail.id='native-description-'+id;a.setAttribute('aria-describedby',detail.id);}
  const actions=node('div','native-card-actions');
  const badge=$('.pilot-tag',a);if(badge){actions.append(badge);if(badge.textContent.trim()==='Original interface')badge.classList.add('original-interface');}
  const buttons=node('div','native-card-buttons');actions.append(buttons);
  if(detail){const info=node('button','native-info');info.type='button';info.textContent='ⓘ';info.setAttribute('aria-label','More about '+title);info.setAttribute('aria-expanded','false');infoLayer.bind(li,a,detail,info,title);buttons.append(info)}
  const star=node('button','native-save');star.type='button';star.append(icon('M12 2.5 15 8.7 22 9.7 17 14.5 18.2 21.5 12 18.2 5.8 21.5 7 14.5 2 9.7 9 8.7Z'));row.star=star;setSaved(row);star.onclick=()=>{saved.has(row.key)?saved.delete(row.key):saved.add(row.key);persist(savedKey,[...saved]);setSaved(row);if(state.savedOnly){render();open.focus()}};buttons.append(star);li.append(actions);return row;
 });
 // Native pages remain complete without JS. With JS, move existing nodes (do not
 // recreate videos or scenes); nonmatching nodes remain connected in the stash.
 for(const list of nativeLists)list.hidden=true;
 for(const section of nativeSections)if(section&&section!==anchor)section.hidden=true;
 const taxonomyUI=installTaxonomyFilters(dialog.querySelector('input[name=nativeView]').closest('fieldset'),next=>{state={...state,filters:next};render()});
 const pinCapacity=observePinCapacity(results,'.native-topic-bin:not(.pinned-row)>.native-lab-grid',()=>{if(!pinsFiltered(state))render()});
 const binCache=new Map();
 function bin(id){if(binCache.has(id))return binCache.get(id);const box=node('section','native-topic-bin');const pin=id==='featured-labs'||id==='new-labs';if(pin){box.id=id;box.classList.add('pinned-row')}const label=node('h3','native-topic-heading',(id==='featured-labs'?'Featured':id==='new-labs'?'What’s new':id.startsWith('featured:')?featuredLabel(id):id.startsWith('level:')?LEVELS[id.slice(6)]:topicById.get(id)?.label)||'Simulations');const disclaimer=topicById.get(id)?.description;const notes=node('div','native-ungrouped-notes');if(id!=='all'){box.append(label);if(disclaimer)box.append(node('p','native-topic-note',disclaimer));box.append(notes);}else box.append(label,notes);const ul=node('ul','native-lab-grid '+(adapter.kit==='SRKit'?'grid':'labs')); box.append(ul);const item={box,ul,notes,label};binCache.set(id,item);return item;}
 function render(){
  const focused=infoLayer.focusedDisclosure()||document.activeElement,focusedCard=cards.find(row=>row.li.contains(focused));
  taxonomyUI.sync(cards,state.filters);infoLayer.close();
  root.dataset.catalogueView=state.view;root.dataset.catalogueDensity=state.density;root.dataset.catalogueDescriptions=String(state.descriptions);
  const visible=selectItems(cards,state,saved),pins=pinnedRows(visible,pinsFiltered(state),pinCapacity.read()),pinned=[{id:'featured-labs',items:pins.featured},{id:'new-labs',items:pins.recent}].filter(g=>g.items.length),groups=[...pinned,...groupItems(pins.remaining,chronologicalSort(state.sort)?'none':state.group,topicIds)],shown=new Set(visible);
  const recent=new Set(pins.recent),featured=new Set(pins.featured);for(const row of cards)renderDateLabel(row.sourceDateLabel,row,recent.has(row)?'newest':featured.has(row)?'recommended':state.sort,'all');
  for(const i of cards)if(!shown.has(i)&&i.li.parentNode!==stash)stash.append(i.li);
  const keep=new Set(groups.map(g=>g.id));
  for(const [id,b] of binCache)if(!keep.has(id))b.box.remove();
  for(const [position,g] of groups.entries()){const b=bin(g.id);if(g.id==='all'){b.label.textContent=pinned.length?'Browse simulations':'Simulations';b.label.hidden=!pinned.length;}if(g.id==='all'||g.id==='featured-labs'||g.id==='new-labs'||(g.id.startsWith('level:')||g.id.startsWith('featured:')))b.notes.replaceChildren(...ungroupedNotes(g.items,'none',topics).map(n=>node('p','native-topic-note',n)));for(const [n,i] of g.items.entries())if(b.ul.children[n]!==i.li)b.ul.insertBefore(i.li,b.ul.children[n]||null);if(results.children[position]!==b.box)results.insertBefore(b.box,results.children[position]||null);}
  let no= $('.native-no-match',results);
  if(!visible.length){if(!no){no=node('p','native-no-match','No matching simulations. Try another search or clear the filters.');results.append(no)}}else no?.remove();
  status.textContent=`${visible.length} of ${cards.length} simulations`;
  const count=activeFilterCount(state);badge.hidden=count===0;badge.textContent=String(count);open.setAttribute('aria-label',count?'View, '+count+' active filter'+(count===1?'':'s'):'View');
  if(focusedCard){
   // Retained cards keep keyboard focus through a changed pin capacity; a
   // removed card (e.g. unsaved in another tab) returns to visible search.
   const visible=e=>e?.isConnected&&e.getClientRects().length&&!e.closest('[hidden]');
   const target=shown.has(focusedCard)?(visible(focused)?focused:focusedCard.a):search;
   if(visible(target)){
    if(document.activeElement!==target)target.focus({preventScroll:true});
    const r=target.getBoundingClientRect();
    if(r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth)target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
   }
  }
  updateURL();motionState();pinCapacity.schedule();
 }
 function refresh(key,value){state={...state,[key]:value};render();}
 search.oninput=()=>refresh('q',search.value);topic.onchange=()=>refresh('topic',topic.value);savedOnly.onchange=()=>refresh('savedOnly',savedOnly.checked);
 for(const[k,name]of Object.entries(controls))for(const input of dialog.querySelectorAll(`input[name="${name}"]`))input.onchange=()=>{if(input.checked)refresh(k,input.value)};
 descriptions.onchange=()=>refresh('descriptions',descriptions.checked);motion.onchange=()=>refresh('motion',motion.checked);
 $('#nativeDone',dialog).onclick=()=>dialog.close();$('#nativeReset',dialog).onclick=()=>{state={...defaults,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches};sync();render()};
 function place(){
  const r=open.getBoundingClientRect(),w=root.clientWidth,h=innerHeight,margin=8,gap=6;
  const width=Math.min(390,w-2*margin),below=Math.max(0,h-r.bottom-gap-margin),above=Math.max(0,r.top-gap-margin);
  const down=below>=Math.min(240,above);
  Object.assign(dialog.style,{
   maxWidth:width+'px',left:Math.max(margin,Math.min(r.right-width,w-width-margin))+'px',
   top:down?Math.max(margin,r.bottom+gap)+'px':'auto',
   bottom:down?'auto':Math.max(margin,h-r.top+gap)+'px',
   maxHeight:Math.min(h-2*margin,down?below:above)+'px'
  });
 }
 open.onclick=()=>{infoLayer.close();place();root.dataset.catalogueMenu='true';motionState();dialog.showModal();dialog.scrollTop=0;open.setAttribute('aria-expanded','true');$('.native-view-menu input:checked',document)?.focus({preventScroll:true})};
 dialog.addEventListener('close',()=>{open.setAttribute('aria-expanded','false');open.focus({preventScroll:true});requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!dialog.open){root.dataset.catalogueMenu='false';motionState()}}))});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
 addEventListener('resize',()=>{if(dialog.open)place()});
 const nativeMotion=document.querySelector(adapter.motionSelector);if(nativeMotion)nativeMotion.classList.add('native-motion-fallback');
 // Existing topic anchors continue to work, including older deep links.
 function oldAnchor(){if(location.hash==='#catalogue'){toolbar.scrollIntoView({block:'start'});return}const key=adapter.anchors?.[location.hash.slice(1)];if(key){state={...state,topic:key,group:'topic'};sync();render();toolbar.scrollIntoView({block:'start'})}}
 addEventListener('hashchange',oldAnchor);
 for(const link of document.querySelectorAll('a[href^="#"]'))if(adapter.anchors?.[link.getAttribute('href').slice(1)])link.addEventListener('click',e=>{e.preventDefault();const hash=link.getAttribute('href');history.pushState(history.state,'',hash);oldAnchor()});
 addEventListener('pageshow',e=>{if(!e.persisted)return;const freshSaved=getStored(savedKey,[]);saved=new Set(Array.isArray(freshSaved)?freshSaved:[]);cards.forEach(setSaved);render()});
 addEventListener('storage',e=>{if(e.key===savedKey){const next=getStored(savedKey,[]);saved=new Set(Array.isArray(next)?next:[]);cards.forEach(setSaved);render()}});
 sync();render();oldAnchor();
 const pinAnchor=['#featured-labs','#new-labs'].includes(location.hash)?location.hash.slice(1):(!location.hash||location.hash==='#catalogue')?legacyAnchor:null;if(pinAnchor&&document.getElementById(pinAnchor)){const u=new URL(location.href);u.hash=pinAnchor;history.replaceState(history.state,'',u);requestAnimationFrame(()=>document.getElementById(pinAnchor)?.scrollIntoView({block:'start'}));}
}
