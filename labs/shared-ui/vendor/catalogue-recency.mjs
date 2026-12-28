// Data from pinned authored lab source history; coverage and SHAs in tools/catalogue-history-v78.json.
const records=Object.freeze({"SRKit/barn":{"introduced":"2026-12-25T17:35:20Z","updated":"2026-12-25T17:35:20Z","featured":false,"path":"labs/barn.js"},"SRKit/bell":{"introduced":"2026-12-25T17:35:20Z","updated":"2026-12-25T17:40:57Z","featured":false,"path":"labs/bell.js"},"SRKit/bend":{"introduced":"2026-12-25T21:01:08Z","updated":"2026-12-25T21:14:44Z","featured":false,"path":"labs/bend.js"},"SRKit/billiards":{"introduced":"2026-12-25T17:49:13Z","updated":"2026-12-25T17:49:13Z","featured":false,"path":"labs/billiards.js"},"SRKit/clock":{"introduced":"2026-12-25T17:35:20Z","updated":"2026-12-25T17:35:20Z","featured":true,"path":"labs/clock.js"},"SRKit/diagram":{"introduced":"2026-12-25T17:49:13Z","updated":"2026-12-25T17:49:13Z","featured":false,"path":"labs/diagram.js"},"SRKit/flyby":{"introduced":"2026-12-25T17:21:28Z","updated":"2026-12-25T17:21:28Z","featured":true,"path":"labs/flyby.js"},"SRKit/hail":{"introduced":"2026-12-25T17:21:28Z","updated":"2026-12-25T17:27:11Z","featured":false,"path":"labs/hail.js"},"SRKit/horizon":{"introduced":"2026-12-25T17:43:03Z","updated":"2026-12-25T18:20:07Z","featured":false,"path":"labs/horizon.js"},"SRKit/jets":{"introduced":"2026-12-25T17:49:13Z","updated":"2026-12-25T18:11:10Z","featured":false,"path":"labs/jets.js"},"SRKit/laplace":{"introduced":"2026-12-25T21:01:08Z","updated":"2026-12-25T21:01:08Z","featured":false,"path":"labs/laplace.js"},"SRKit/lens":{"introduced":"2026-12-25T21:01:08Z","updated":"2026-12-25T21:01:08Z","featured":false,"path":"labs/lens.js"},"SRKit/muons":{"introduced":"2026-12-25T17:49:13Z","updated":"2026-12-25T17:49:13Z","featured":false,"path":"labs/muons.js"},"SRKit/orbit":{"introduced":"2026-12-25T21:01:08Z","updated":"2026-12-25T21:01:08Z","featured":true,"path":"labs/orbit.js"},"SRKit/orbiter":{"introduced":"2026-12-25T21:01:08Z","updated":"2026-12-25T21:14:44Z","featured":false,"path":"labs/orbiter.js"},"SRKit/radar":{"introduced":"2026-12-25T21:01:08Z","updated":"2026-12-25T21:01:08Z","featured":false,"path":"labs/radar.js"},"SRKit/ring":{"introduced":"2026-12-25T17:49:13Z","updated":"2026-12-25T17:49:13Z","featured":false,"path":"labs/ring.js"},"SRKit/sky":{"introduced":"2026-12-25T17:43:03Z","updated":"2026-12-25T17:43:03Z","featured":true,"path":"labs/sky.js"},"SRKit/speeds":{"introduced":"2026-12-25T17:43:03Z","updated":"2026-12-25T17:43:03Z","featured":false,"path":"labs/speeds.js"},"SRKit/train":{"introduced":"2026-12-25T17:35:20Z","updated":"2026-12-25T17:35:20Z","featured":true,"path":"labs/train.js"},"SRKit/turn":{"introduced":"2026-12-25T17:43:03Z","updated":"2026-12-25T17:43:03Z","featured":false,"path":"labs/turn.js"},"SRKit/twins":{"introduced":"2026-12-25T17:21:28Z","updated":"2026-12-25T17:21:28Z","featured":true,"path":"labs/twins.js"}});

/** Authored source chronology, not release or Site timestamps. */
export const COLLECTIONS=['all','featured','recent','updated'];
export const DISCOVERY_SORTS=['newest','updated','curated'];
export const normalCollection=value=>COLLECTIONS.includes(value)?value:'all';
const keyOf=item=>typeof item==='string'?item:item.key||item.kit+'/'+(item.name||item.id);
export const historyFor=item=>records[keyOf(item)]||{introduced:null,updated:null,featured:false};
export const curated=item=>{const k=keyOf(item),[kit,id]=k.split('/');return Object.hasOwn(records,k)&&(historyFor(item).featured===true||FEATURE_ORDER[kit]?.includes(id)===true)};
export const sortForCollection=value=>({featured:'curated',recent:'newest',updated:'updated'})[value]||null;
export const featuredLabel=id=>id==='featured:yes'?'Featured':'Browse simulations';
export const featuredGroup=item=>curated(item)?'featured:yes':'featured:no';
export function compareDiscovery(a,b,sort){
 if(sort==='curated')return Number(curated(b))-Number(curated(a));
 const field=sort==='newest'?'introduced':sort==='updated'?'updated':null;
 if(!field)return 0;
 const x=historyFor(a)[field],y=historyFor(b)[field];
 if(!x||!y)return Number(Boolean(y))-Number(Boolean(x))||keyOf(a).localeCompare(keyOf(b),'en');
 return y.localeCompare(x)||keyOf(a).localeCompare(keyOf(b),'en');
}
export function collectionKeys(items,collection){
 if(collection==='featured')return new Set(items.filter(curated).map(keyOf));
 const field=collection==='recent'?'introduced':collection==='updated'?'updated':null;
 if(!field)return null;
 const dates=items.map(i=>historyFor(i)[field]).filter(Boolean).sort((a,b)=>b.localeCompare(a));
 const cutoff=dates[Math.min(dates.length,10)-1];
 return new Set(cutoff?items.filter(i=>(historyFor(i)[field]||'')>=cutoff).map(keyOf):[]);
}
export function dateKind(sort,collection){
 return sort==='newest'?'introduced':sort==='updated'?'updated':collection==='recent'?'introduced':collection==='updated'?'updated':null;
}
export const CHRONOLOGY_NOTE="Dates are first/last authored commits to the tracked lab source at the pinned revision (UTC), not release dates. Unknown dates sort last. Pinned What’s new shows recent introductions; Latest updated sorts the remaining catalogue.";
export function createDateLabel(){
 if(!document.querySelector('link[data-source-recency]')){
  const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('./catalogue-recency.css',import.meta.url);link.dataset.sourceRecency='true';document.head.append(link);
 }
 const label=document.createElement('span');label.className='source-date-label';label.hidden=true;return label;
}
const dateFormat=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export function renderDateLabel(label,item,sort,collection){
 if(!label)return;
 const field=dateKind(sort,collection);
 if(!field){label.hidden=true;return}
 const data=historyFor(item),date=data[field];label.hidden=false;
 if(!date){label.textContent='Source date unavailable';label.title='No uniquely attributable authored source date at the pinned revision.';return}
 const time=document.createElement('time');time.dateTime=date;time.textContent=dateFormat.format(new Date(date));
 label.replaceChildren(field==='introduced'?'First source · ':'Latest source · ',time);
 label.title=(data.path||'Authored lab source')+' · '+date+' (UTC)';
}

// Stable pins are selected from runnable catalogue records only, independently of sort.
// Fill one actual grid row, using round-robin curated picks across kits.
// Original source-backed home picks come first; additional editor-selected
// labs broaden the row on dense/wide displays without changing source dates.
const FEATURE_ORDER={SRKit:['twins','flyby','train','clock','sky','orbit','bend','ring','muons']};
export function pinnedRows(items,active=false,capacity=1){
 if(active||items.length<3)return {featured:[],recent:[],remaining:[...items]};
 const kits=[...new Set(items.map(i=>keyOf(i).split('/')[0]))];
 const rank=i=>{const [kit,id]=keyOf(i).split('/');const n=FEATURE_ORDER[kit]?.indexOf(id)??-1;return n<0?Infinity:n};
 const compareFeatured=(a,b)=>rank(a)-rank(b)||keyOf(a).localeCompare(keyOf(b),'en');
 // Reserve at least a third of a small scope for the normal catalogue.
 const cap=Math.min(Math.max(1,Number.isFinite(capacity)?Math.floor(capacity):1),Math.floor(items.length/3));
 const queues=kits.sort((a,b)=>Object.keys(FEATURE_ORDER).indexOf(a)-Object.keys(FEATURE_ORDER).indexOf(b)).map(k=>items.filter(i=>keyOf(i).startsWith(k+'/')&&curated(i)).sort(compareFeatured));
 const featured=[];
 while(featured.length<cap&&queues.some(q=>q.length)){
  for(const queue of queues){if(featured.length===cap)break;if(queue.length)featured.push(queue.shift())}
 }
 const used=new Set(featured.map(keyOf));
 const recent=items.filter(i=>!used.has(keyOf(i))&&historyFor(i).introduced).sort((a,b)=>compareDiscovery(a,b,'newest')).slice(0,cap);
 recent.forEach(i=>used.add(keyOf(i)));
 return {featured,recent,remaining:items.filter(i=>!used.has(keyOf(i)))};
}
export const pinsFiltered=s=>Boolean(s.q?.trim()||s.topic&&s.topic!=='all'||s.savedOnly||s.pilots||s.filters?.length);
export const legacyCollectionAnchor=value=>({featured:'featured-labs',recent:'new-labs'})[value]||null;
export const chronologicalSort=sort=>sort==='updated'||sort==='newest';

// Count resolved CSS grid tracks, including collapsed auto-fit tracks (0px).
// A list has one column; if the first render has no grid yet, measure after it.
// No viewport breakpoints are duplicated here.
export function resolvedColumnCapacity(style){
 if(!style||style.display!=='grid'&&style.display!=='inline-grid')return 1;
 const tracks=String(style.gridTemplateColumns||'').trim().split(/\s+/);
 return tracks.length&&tracks.every(x=>/^(?:\d+\.?\d*|\.\d+)px$/.test(x))?tracks.length:1;
}
// Queue one read per frame; rerender only when the resolved track count changes.
// A resize caused solely by the reparented cards changing height cannot loop.
export function pinCapacityController(measure,rerender,queue){
 let last=1,queued=false;
 function read(){last=measure();return last}
 function schedule(){if(queued)return;queued=true;queue(()=>{queued=false;const next=measure();if(next!==last){last=next;rerender()}})}
 return {read,schedule};
}
export function observePinCapacity(container,gridSelector,rerender){
 const root=document.documentElement;
 const controller=pinCapacityController(()=>resolvedColumnCapacity(container.querySelector(gridSelector)?getComputedStyle(container.querySelector(gridSelector)):null),rerender,requestAnimationFrame);
 if(typeof ResizeObserver==='function'){const resize=new ResizeObserver(controller.schedule);resize.observe(container)}
 // Theme and font size can change track count without changing the outer width.
 const attributes=['data-layout','data-catalogue-view','data-catalogue-density','data-reading-size','data-size','style'];
 if(typeof MutationObserver==='function'){new MutationObserver(controller.schedule).observe(root,{attributes:true,attributeFilter:attributes})}
 document.addEventListener('physics-kit-reading-change',controller.schedule);
 addEventListener('resize',controller.schedule,{passive:true});
 for(const query of ['(pointer:coarse)','(any-pointer:coarse)'])matchMedia(query).addEventListener?.('change',controller.schedule);
 return controller;
}
