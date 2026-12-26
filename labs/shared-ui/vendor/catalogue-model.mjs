const collator = new Intl.Collator('en',{sensitivity:'base',numeric:true});
export const defaults = Object.freeze({q:'',topic:'all',savedOnly:false,descriptions:false,sort:'recommended',group:'topic',view:'grid',density:'normal',motion:true});
const choices = {sort:['recommended','title','title-desc'],group:['topic','none'],view:['grid','list'],density:['compact','normal','spacious']};
const boolean = value => value==='1'||value===true;
export function readBrowse(query,stored,topics,reduced=false){
 const s={...defaults,motion:!reduced};
 for(const key of Object.keys(s)){
  const param=key==='savedOnly'?'saved':key;
  const raw=query.has(param)?query.get(param):stored?.[key];
  if(raw==null)continue;
  if(choices[key]){if(choices[key].includes(raw))s[key]=raw;}
  else if(key==='topic'){if(raw==='all'||topics.includes(raw))s[key]=raw;}
  else if(key==='q'&&typeof raw==='string')s[key]=raw;
  else if(typeof s[key]==='boolean')s[key]=boolean(raw);
 }
 return s;
}
export function writeBrowse(query,state){
 for(const [key,value] of Object.entries(state))query.set(key==='savedOnly'?'saved':key,typeof value==='boolean'?Number(value):value);
 return query;
}
export function selectItems(items,state,saved){
 const words=state.q.trim().toLocaleLowerCase('en').split(/\s+/).filter(Boolean);
 const selected=items.filter(i=>(state.topic==='all'||i.topic===state.topic)&&(!state.savedOnly||saved.has(i.key))&&words.every(w=>[i.title,i.id,i.description,i.topicLabel].join(' ').toLocaleLowerCase('en').includes(w)));
 return selected.sort(state.sort==='title'?(a,b)=>collator.compare(a.title,b.title):state.sort==='title-desc'?(a,b)=>collator.compare(b.title,a.title):(a,b)=>a.index-b.index);
}
export function groupItems(items,mode,topicOrder){
 if(mode==='none')return [{id:'all',items}];
 return topicOrder.map(id=>({id,items:items.filter(i=>i.topic===id)})).filter(g=>g.items.length);
}

// Grouping is presentation. Required scientific caveats must remain visible
// whenever a result from that topic appears, even without its section heading.
export function ungroupedNotes(items,mode,topics){
 if(mode!=='none')return [];
 const shown=new Set(items.map(i=>i.topic));
 return topics.filter(t=>shown.has(t.id)&&t.ungroupedDescription).map(t=>t.ungroupedDescription);
}

// The visible search and the hidden View filters contribute to one status badge.
export const activeFilterCount=state=>Number(Boolean(state.q.trim()))+Number(state.topic!=='all')+Number(state.savedOnly);
