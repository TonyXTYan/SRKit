// Shared Kit navigation. Static links continue to work without JavaScript.
// The catalogue/lab and documentation retain their native View controllers.
const choices={
  layout:[['native','Modern'],['plain','Academic']],
  theme:[['system','System'],['light','Light'],['dark','Dark'],['contrast','High contrast']],
  size:[['90','90%'],['100','100%'],['120','120%'],['140','140%'],['160','160%']],
  motion:[['system','System'],['reduce','Reduce'],['full','Full']]
};
const allowed=(key,value)=>choices[key]?.some(([v])=>v===value);
const validLayouts=['native','modern','workbench','plain','academic','classic'];
const layoutOf=value=>['plain','academic'].includes(value)?'plain':'native';
const kitStore='physics-ui-layout', themeStore='physics-ui-theme', readingStore='physics-doc-reading-v1';
const storage=(key)=>{try{return localStorage.getItem(key)}catch{return null}};
const docStore=()=>{try{const value=JSON.parse(storage(readingStore)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}catch{return {}}};
const query=()=>new URLSearchParams(location.search);
function prefs(){
 const q=query(),doc=docStore(),page=document.body.dataset.kitPage||(document.body.dataset.demo?'lab':''),docPage=page==='docs';
 const layout=[q.get('layout'),docPage?doc.layout:storage(kitStore),storage(kitStore),doc.layout,'native'].find(v=>validLayouts.includes(v));
 return {layout:layoutOf(layout),docLayout:docPage&&layout==='classic'?'classic':null,theme:[q.get('theme'),docPage?doc.theme:storage(themeStore),storage(themeStore),doc.theme,'system'].find(v=>allowed('theme',v)),size:[q.get(page==='lab'?'readingSize':'size'),q.get('large')==='1'?'120':q.get('large')==='0'?'100':null,doc.size,'100'].find(v=>allowed('size',v)),motion:[q.get(page==='showcase'||page==='lab'?'readingMotion':'motion'),doc.motion,'system'].find(v=>allowed('motion',v))};
}
function persist(p,field){
 try {
  localStorage.setItem(kitStore,p.layout);localStorage.setItem(themeStore,p.theme);
  const d=docStore();
  // The documentation-only Classic layout is retained until choosing a different shared layout.
  localStorage.setItem(readingStore,JSON.stringify({...d,layout:d.layout==='classic'&&field!=='layout'?'classic':p.layout==='plain'?'academic':'modern',theme:p.theme,size:p.size,motion:p.motion}));
 }catch{}
}
function withPrefs(anchor,p){
 const url=new URL(anchor.getAttribute('href'),location.href);
 if(url.origin!==location.origin)return;
 const role=anchor.dataset.kitDestination; if(!role)return;
 const layout=role==='docs'?(p.docLayout|| (p.layout==='plain'?'academic':'modern')):role==='lab'?(p.layout==='plain'?'plain':'workbench'):p.layout;
 url.searchParams.set('layout',layout);
 url.searchParams.set('theme',p.theme);
 // Reading preferences stay separate from model parameters and the catalogue's animation switch.
 url.searchParams.set(role==='lab'?'readingSize':'size',p.size);
 url.searchParams.set(role==='showcase'||role==='lab'?'readingMotion':'motion',p.motion);
 anchor.href=url.href;
}
function refresh(p=prefs()){document.querySelectorAll('a[data-kit-destination]').forEach(a=>withPrefs(a,p))}
function homeApply(p){
 const root=document.documentElement;
 const dark=p.theme==='system'?matchMedia('(prefers-color-scheme: dark)').matches:p.theme!=='light';
 root.dataset.layout=p.layout;root.dataset.theme=dark?'dark':'light';root.dataset.contrast=String(p.theme==='contrast');
 root.dataset.fontSize=p.size;root.dataset.motion=p.motion==='system'?(matchMedia('(prefers-reduced-motion: reduce)').matches?'reduce':'full'):p.motion;
 root.dataset.kitHome='true';
 root.style.setProperty('--kit-text-size',p.size+'%');
 document.querySelectorAll('[data-kit-view] input[type=radio]').forEach(i=>i.checked=i.value===p[i.name]);
 refresh(p);
 document.dispatchEvent(new CustomEvent('physics-kit-reading-change',{detail:{...p,resolvedTheme:root.dataset.theme,resolvedMotion:root.dataset.motion}}));
}
// Catalogue browsing has a long-standing motion=0/1 URL option. Keep it
// separate from the shared accessibility preference (readingMotion).
function showcaseApply(p){
 const root=document.documentElement;
 root.dataset.kitShowcase='true';root.dataset.fontSize=p.size;
 root.style.setProperty('--kit-text-size',p.size+'%');
 root.dataset.motion=p.motion==='system'?(matchMedia('(prefers-reduced-motion: reduce)').matches?'reduce':'full'):p.motion;
 for(const i of document.querySelectorAll('[data-kit-reading] input'))i.checked=i.value===p[i.dataset.preference];
 refresh(p);
 document.dispatchEvent(new CustomEvent('physics-kit-reading-change',{detail:{...p,resolvedMotion:root.dataset.motion}}));
}
function readingControls(actions,change){
 if(!actions||document.querySelector('[data-kit-reading]'))return;
 const wrapper=document.createElement('div');wrapper.dataset.kitReading='';
 for(const [key,legend] of [['size','Text size'],['motion','Motion preference']]){
  const f=document.createElement('fieldset'),l=document.createElement('legend');l.textContent=legend;f.append(l);
  for(const [value,label] of choices[key]){
   const i=document.createElement('input');i.type='radio';i.name='kit-reading-'+key;i.value=value;i.dataset.preference=key;
   const row=document.createElement('label');row.append(i,' '+label);f.append(row);
  }
  wrapper.append(f);
 }
 actions.before(wrapper);
 wrapper.addEventListener('change',e=>{
  const {preference:key}=e.target.dataset,value=e.target.value;
  if(allowed(key,value))change(key,value);
 });
 return wrapper;
}
function showcaseControls(){
 readingControls(document.querySelector('.native-view-actions'),(key,value)=>{
  const next={...prefs(),[key]:value};persist(next,key);
  const u=new URL(location.href);u.searchParams.set(key==='motion'?'readingMotion':key,value);
  history.replaceState(history.state,'',u);showcaseApply(next);
 });
}
// Labs have a separate query vocabulary. A unique explicit size wins over
// legacy binary links. Explicit choices are portable even with storage blocked.
export function installLabReading(before,apply){
 const q=query(),d=docStore(),media=matchMedia('(prefers-reduced-motion: reduce)');
 const single=k=>q.getAll(k).length===1?q.get(k):null;
 const legacy=v=>v==='1'?'120':v==='0'?'100':null;
 let size=[single('readingSize'),legacy(single('largeText')),legacy(single('large')),d.size,legacy(storage('physics-ui-lab-largeText')),'100'].find(v=>allowed('size',v));
 let motion=[single('readingMotion'),d.motion,'system'].find(v=>allowed('motion',v));
 const controls=readingControls(before,(key,value)=>{
  if(key==='size')size=value;else motion=value;
  try{
   const old=docStore();
   localStorage.setItem(readingStore,JSON.stringify({...old,[key]:value}));
   if(key==='size')localStorage.setItem('physics-ui-lab-largeText',Number(size)>=120?'1':'0');
  }catch{}
  sync();
 });
 for(const field of controls.querySelectorAll('fieldset')){
  const row=document.createElement('div');row.className='lab-view-choices';
  row.append(...field.querySelectorAll('label'));field.append(row);
 }
 const hint=document.createElement('p');hint.className='panel-hint';
 hint.textContent='Reduce pauses automatic playback. You can still press Play.';controls.append(hint);
 function sync(){
  const u=new URL(location.href);
  u.searchParams.set('readingSize',size);u.searchParams.set('readingMotion',motion);
  u.searchParams.set('largeText',Number(size)>=120?'1':'0');
  history.replaceState(history.state,'',u);
  for(const input of controls.querySelectorAll('input'))input.checked=input.value===(input.dataset.preference==='size'?size:motion);
  const resolved=motion==='system'?(media.matches?'reduce':'full'):motion;
  apply(size,resolved);
  refresh();
 }
 media.addEventListener?.('change',()=>{if(motion==='system')sync()});
 sync();
}
export {refresh as refreshKitLinks};
function init(){
 const panel=document.querySelector('[data-kit-view]');
 let p=prefs();
 if(panel){
  homeApply(p);
  panel.addEventListener('change',e=>{const field=e.target;if(!allowed(field.name,field.value))return;p={...prefs(),[field.name]:field.value};persist(p,field.name);homeApply(p);const u=new URL(location.href);for(const key of ['layout','theme','size','motion'])u.searchParams.set(key,p[key]);history.replaceState(null,'',u)});
  for(const media of ['(prefers-color-scheme: dark)','(prefers-reduced-motion: reduce)'])matchMedia(media).addEventListener?.('change',()=>homeApply(p));
  const summary=panel.querySelector('summary'),body=panel.querySelector('.kit-view-body');
  let native=!!body&&typeof body.showPopover==='function'&&typeof body.hidePopover==='function';
  if(native)body.setAttribute('popover','manual');
  const fit=()=>{
   if(!panel.open||!body||!summary)return;
   const r=summary.getBoundingClientRect(),w=document.documentElement.clientWidth,h=innerHeight,margin=8,gap=4;
   const width=Math.min(368,w-2*margin),below=Math.max(0,h-r.bottom-gap-margin),above=Math.max(0,r.top-gap-margin);
   const down=below>=Math.min(240,above)||below>=above;
   Object.assign(body.style,{position:'fixed',width:width+'px',left:Math.max(margin,Math.min(r.right-width,w-width-margin))+'px',right:'auto',top:down?Math.max(margin,r.bottom+gap)+'px':'auto',bottom:down?'auto':Math.max(margin,h-r.top+gap)+'px',maxHeight:Math.max(1,Math.min(h*.8,down?below:above))+'px'});
  };
  const close=(focus=true)=>{if(native&&body?.matches(':popover-open'))body.hidePopover();panel.open=false;if(focus)summary?.focus({preventScroll:true})};
  panel.addEventListener('toggle',()=>{if(panel.open){fit();if(native&&!body.matches(':popover-open')){try{body.showPopover()}catch{native=false;body.removeAttribute('popover')}}}else if(native&&body.matches(':popover-open'))body.hidePopover()});
  panel.querySelector('[data-kit-view-done]')?.addEventListener('click',()=>close(true));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.open){e.preventDefault();close(true)}});
  document.addEventListener('pointerdown',e=>{if(panel.open&&!panel.contains(e.target)){const inside=panel.contains(document.activeElement);close(false);if(inside&&document.activeElement===document.body)summary?.focus({preventScroll:true})}});
  document.addEventListener('focusin',e=>{if(panel.open&&!panel.contains(e.target))close(false)});
  addEventListener('resize',fit);addEventListener('scroll',fit,{passive:true});

 }else if(document.body.dataset.kitPage==='showcase'){showcaseControls();showcaseApply(p);matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',()=>showcaseApply(prefs()))}else refresh();
 // Existing native controllers rewrite their query on selection. Read current state
 // after the change event rather than racing the owner of the surface.
 document.addEventListener('change',()=>queueMicrotask(()=>refresh()));
 document.addEventListener('physics-doc-reading-change',e=>{const d=e.detail;if(!d)return;const p={layout:layoutOf(d.layout),docLayout:d.layout==='classic'?'classic':null,theme:d.theme,size:d.size,motion:d.motion};refresh(p);try{localStorage.setItem(kitStore,p.layout);localStorage.setItem(themeStore,p.theme)}catch{}});
 addEventListener('pageshow',()=>{if(panel){p=prefs();homeApply(p)}else if(document.body.dataset.kitPage==='showcase'){showcaseApply(prefs())}else refresh()});
 // Read at activation as well, including keyboard, so bfcache and cross-tab
 // navigation doesn't use obsolete preferences.
 document.addEventListener('click',e=>{const a=e.target.closest?.('a[data-kit-destination]');if(a)withPrefs(a,prefs())},true);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
