// Trusted compiler-owned enhancement. Source Markdown never supplies script.
(() => {
  'use strict';
  const script = document.currentScript;
  const root = new URL('.', script.src);
  const html = document.documentElement;
  const key = 'physics-doc-reading-v1';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const defaults = {layout:'modern', theme:'system', size:'100', motion:'system'};
  const layouts = ['modern','academic','classic'], themes = ['system','light','dark','contrast'];
  const sizes = ['90','100','120','140','160'], motions = ['system','reduce','full'];
  // Keep the established storage key. Valid new size wins over legacy large;
  // a valid URL preference always wins over saved storage.
  const legacySize = value => (value===true||value==='true'||value==='1')?'120':
    (value===false||value==='false'||value==='0')?'100':null;
  let stored = {};
  try {
    const value=JSON.parse(localStorage.getItem(key)||'{}');
    if(value&&typeof value==='object'&&!Array.isArray(value))stored=value;
  } catch {}
  let pref = {...defaults,...stored,
    size:sizes.includes(stored.size)?stored.size:legacySize(stored.large)||defaults.size};
  delete pref.large;
  const query = new URLSearchParams(location.search);
  if (layouts.includes(query.get('layout'))) pref.layout=query.get('layout');
  if (themes.includes(query.get('theme'))) pref.theme=query.get('theme');
  if (sizes.includes(query.get('size'))) pref.size=query.get('size');
  else if(legacySize(query.get('large')))pref.size=legacySize(query.get('large'));
  if(motions.includes(query.get('motion')))pref.motion=query.get('motion');
  if (!layouts.includes(pref.layout)) pref.layout=defaults.layout;
  if (!themes.includes(pref.theme)) pref.theme=defaults.theme;
  if (!sizes.includes(pref.size)) pref.size=defaults.size;
  if (!motions.includes(pref.motion)) pref.motion=defaults.motion;
  function apply() {
    html.dataset.layout=pref.layout;
    html.dataset.theme=pref.theme==='system'?(system.matches?'dark':'light'):pref.theme;
    html.dataset.fontSize=pref.size;
    html.dataset.motion=pref.motion==='system'?(reduced.matches?'reduce':'full'):pref.motion;
    // Trusted future documentation animation/embedding adapters can read
    // initial data attributes and subscribe to effective preference changes.
    // No existing native Kit or TeXCast route gets guessed query parameters.
    document.dispatchEvent(new CustomEvent('physics-doc-reading-change',{detail:{
      layout:pref.layout,theme:pref.theme,size:pref.size,motion:pref.motion,
      resolvedTheme:html.dataset.theme,resolvedMotion:html.dataset.motion
    }}));
  }
  function withPrefs(url) {
    url.searchParams.set('layout',pref.layout);
    url.searchParams.set('theme',pref.theme);
    url.searchParams.set('size',pref.size);
    url.searchParams.set('motion',pref.motion);
    url.searchParams.delete('large');
    return url;
  }
  apply();
  system.addEventListener?.('change',apply);
  reduced.addEventListener?.('change',apply);
  document.addEventListener('DOMContentLoaded',()=>{
  const view=document.querySelector('.view-dialog'), open=document.querySelector('.view-open');
  const header=document.querySelector('.site-header');
  const headerHeight=()=>html.style.setProperty('--header-height',header.getBoundingClientRect().height+'px');
  headerHeight();
  if(typeof ResizeObserver==='function')new ResizeObserver(headerHeight).observe(header);
  else addEventListener('resize',headerHeight);
  function syncView(){
    for(const radio of view.querySelectorAll('input[type=radio]')) radio.checked=radio.value===pref[radio.name];
  }
  function applyLinks(){
    for(const a of document.querySelectorAll('a[href]')){
      if(a.classList.contains('section-link')||a.hasAttribute('data-native-route'))continue;
      const url=new URL(a.href,location.href);
      if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)
         &&(url.pathname.endsWith('.html')||url.pathname===root.pathname)){
        a.href=withPrefs(url).href;
      }
    }
  }
  function readingPosition(){
    const line=Math.max(0,header.getBoundingClientRect().bottom);
    for(const el of document.querySelectorAll('article h1,article h2,article h3,article p,article pre,article table')){
      const rect=el.getBoundingClientRect();if(rect.bottom>line+8)return {el,top:rect.top};
    }
    return null;
  }
  function save(next){
    const pos=('layout' in next||'size' in next)?readingPosition():null;
    pref={...pref,...next};apply();syncView();applyLinks();
    try{localStorage.setItem(key,JSON.stringify(pref));}catch{}
    try{history.replaceState(null,'',withPrefs(new URL(location.href)));}catch{}
    schedule();
    if(pos)requestAnimationFrame(()=>{if(pos.el.isConnected){const dy=pos.el.getBoundingClientRect().top-pos.top;if(Math.abs(dy)>1)window.scrollBy(0,dy);}});
  }
  syncView();applyLinks();open.hidden=false;
  if(query.has('large')) { try{history.replaceState(null,'',withPrefs(new URL(location.href)));}catch{} }
  let active=false,frame=0,native=typeof view.showPopover==='function'&&typeof view.hidePopover==='function';
  if(native)view.setAttribute('popover','manual');
  function fit(){
    if(!active)return;
    const a=open.getBoundingClientRect(),w=document.documentElement.clientWidth,h=innerHeight,margin=8,gap=4;
    const width=Math.min(420,Math.max(1,w-2*margin)),below=Math.max(0,h-a.bottom-margin-gap),above=Math.max(0,a.top-margin-gap);
    const down=below>=Math.min(280,above)||below>=above;
    const styles={width:width+'px',left:Math.max(margin,Math.min(a.right-width,w-width-margin))+'px',
      top:down?Math.max(margin,a.bottom+gap)+'px':'auto',bottom:down?'auto':Math.max(margin,h-a.top+gap)+'px',
      maxHeight:Math.max(1,Math.min(Math.floor(h*.75),down?below:above))+'px'};
    for(const [k,v] of Object.entries(styles))if(view.style[k]!==v)view.style[k]=v;
  }
  function schedule(){if(active&&!frame)frame=requestAnimationFrame(()=>{frame=0;fit()});}
  function closeView(focus=false){
    if(!active)return;active=false;if(frame){cancelAnimationFrame(frame);frame=0;}
    if(native&&view.matches(':popover-open'))view.hidePopover();
    view.hidden=true;open.setAttribute('aria-expanded','false');
    if(focus)open.focus({preventScroll:true});
  }
  function openView(){
    if(active){closeView(true);return;}
    syncView();active=true;view.hidden=false;fit();
    if(native){try{view.showPopover();}catch{native=false;view.removeAttribute('popover');}}
    open.setAttribute('aria-expanded','true');view.querySelector('input:checked')?.focus({preventScroll:true});
  }
  open.addEventListener('click',openView);
  view.querySelector('.view-done').addEventListener('click',()=>closeView(true));
  view.querySelector('form').addEventListener('submit',e=>{e.preventDefault();closeView(true)});
  document.addEventListener('pointerdown',e=>{if(active&&!view.contains(e.target)&&!open.contains(e.target))closeView();},true);
  document.addEventListener('focusin',e=>{if(active&&!view.contains(e.target)&&!open.contains(e.target))closeView();});
  document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){e.preventDefault();e.stopPropagation();closeView(true);}},true);
  addEventListener('resize',schedule);addEventListener('scroll',schedule,{passive:true});
  if(typeof ResizeObserver==='function')new ResizeObserver(schedule).observe(header);
  view.addEventListener('change',e=>{
    const i=e.target;
    if(i.name==='layout'&&layouts.includes(i.value))save({layout:i.value});
    else if(i.name==='theme'&&themes.includes(i.value))save({theme:i.value});
    else if(i.name==='size'&&sizes.includes(i.value))save({size:i.value});
    else if(i.name==='motion'&&motions.includes(i.value))save({motion:i.value});
  });
  view.querySelector('.view-reset').addEventListener('click',()=>save({...defaults}));

  const form = document.querySelector('.docs-search');
  const input = form.querySelector('input');
  const status = form.querySelector('.search-status');
  const results = form.querySelector('.search-results');
  const index = document.querySelector('.index-panel');
  const narrow = matchMedia('(max-width: 800px)');
  if (narrow.matches) index.open = false;
  let data, request = 0, timer;
  const fold = s => s.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase();
  function clear() {
    ++request; clearTimeout(timer); results.replaceChildren(); results.hidden = true;
    status.textContent = ''; document.querySelector('.sidebar nav').hidden = false;
  }
  function load() {
    if (!data) data = fetch(new URL('search-index.json', root)).then(r => {
      if (!r.ok) throw Error('Search index unavailable');
      return r.json();
    }).catch(e => { data = null; throw e; });
    return data;
  }
  function resultLink(row) {
    const url = new URL(row.route, root);
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
    if (row.anchor) url.hash = row.anchor;
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = withPrefs(url).href; a.textContent = row.title; li.append(a);
    if (row.page) { const small = document.createElement('small'); small.textContent = row.page; li.append(small); }
    return li;
  }
  async function search() {
    const q = input.value.trim();
    if (!q) { clear(); return; }
    const ticket = ++request, tokens = fold(q).split(/\s+/).filter(Boolean);
    status.textContent = 'Searching…';
    try {
      const pages = await load();
      if (ticket !== request) return;
      const matches = [];
      const contains = value => tokens.every(t => fold(value).includes(t));
      for (const page of pages) {
        if (contains(page.title)) matches.push({...page, score:3});
        for (const s of page.sections) if (s.title !== page.title && contains(s.title))
          matches.push({route:page.route, anchor:s.anchor, title:s.title, page:page.title, score:2});
        if (!contains(page.title) && contains(page.text))
          matches.push({route:page.route, title:page.title, page:'Full-text match', score:1});
      }
      matches.sort((a,b) => b.score-a.score);
      results.replaceChildren(...matches.slice(0,50).map(resultLink).filter(Boolean));
      results.hidden = false; document.querySelector('.sidebar nav').hidden = true;
      status.textContent = matches.length ? matches.length+' matches'+(matches.length>50?' (first 50)':'') : 'No matches';
    } catch {
      if (ticket !== request) return;
      results.replaceChildren(); results.hidden=true; document.querySelector('.sidebar nav').hidden=false;
      status.textContent='Search unavailable. Browse the index below.';
    }
  }
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(timer); search(); });
  input.addEventListener('input', () => { if (!input.value.trim()) clear(); else { ++request; clearTimeout(timer); timer=setTimeout(search,100); } });
  input.addEventListener('keydown',e => {
    if (e.key==='Escape') { e.preventDefault(); input.value=''; clear(); }
    if(e.key==='ArrowDown' && !results.hidden) { e.preventDefault(); results.querySelector('a')?.focus(); }
  });
  results.addEventListener('click', e => {
    const a=e.target.closest('a');
    if (a && new URL(a.href).pathname===location.pathname) { input.value=''; clear(); }
  });
  results.addEventListener('keydown',e=>{ if(e.key==='Escape') { e.preventDefault(); input.value=''; clear(); input.focus(); } });
  const initialQuery = new URLSearchParams(location.search).get('q');
  if(initialQuery){index.open=true;input.value=initialQuery;search();}
  // One index contains both document links and the current chapter's
  // headings. Use browser hash navigation (including Back/Forward) and
  // update active heading on reading scroll without changing the URL.
  const sectionLinks = [...document.querySelectorAll('.section-link')];
  const headings = sectionLinks.map(a=>({link:a,heading:document.getElementById(decodeURIComponent(new URL(a.href).hash.slice(1)))})).filter(x=>x.heading);
  let headingFrame=0;
  function markHeading(){
    headingFrame=0;
    const line=narrow.matches?18:header.getBoundingClientRect().bottom+25;
    let item=null;
    for(const row of headings)if(row.heading.getBoundingClientRect().top<=line)item=row;
    // A short trailing section may never reach the top of the viewport.
    if(headings.length&&scrollY>0&&scrollY+innerHeight>=document.documentElement.scrollHeight-3)item=headings.at(-1);
    for(const row of headings) {
      if(row===item)row.link.setAttribute('aria-current','location');
      else row.link.removeAttribute('aria-current');
    }
  }
  function markHash(){
    let id='';try{id=decodeURIComponent(location.hash.slice(1));}catch{}
    const item=headings.find(row=>row.heading.id===id);
    if(item){for(const row of headings){if(row===item)row.link.setAttribute('aria-current','location');else row.link.removeAttribute('aria-current');}}
    else markHeading();
  }
  function scheduleHeading(){if(!headingFrame)headingFrame=requestAnimationFrame(markHeading);}
  addEventListener('scroll',scheduleHeading,{passive:true});addEventListener('resize',scheduleHeading);
  addEventListener('hashchange',markHash);
  // Keep keyboard users in the article after a local navigation. On mobile,
  // closing the disclosure otherwise leaves focus on a now-hidden link.
  function focusHeading(heading){
    if(!heading.hasAttribute('tabindex')){
      heading.setAttribute('tabindex','-1');
      heading.addEventListener('blur',()=>heading.removeAttribute('tabindex'),{once:true});
    }
    heading.focus({preventScroll:true});
  }
  for(const {link,heading} of headings)link.addEventListener('click',e=>{
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||(e.button!==undefined&&e.button!==0))return;
    if(narrow.matches)index.open=false;
    requestAnimationFrame(()=>{if(heading.isConnected)focusHeading(heading)});
  });
  markHash();
  // The browser can resolve an initial fragment before the sticky header's
  // measured size (or the selected font) is available. Correct only a target
  // actually hidden immediately behind the header, never a scrolled-away one.
  addEventListener('load',()=>{
    if(narrow.matches||!location.hash)return;
    let target;try{target=document.getElementById(decodeURIComponent(location.hash.slice(1)))}catch{return}
    if(!target)return;
    const r=target.getBoundingClientRect(),line=Math.max(0,header.getBoundingClientRect().bottom);
    if(r.top>=-4&&r.top<line+4&&r.bottom>=0)target.scrollIntoView({block:'start',behavior:'instant'});
  },{once:true});
  // Keep the current page visible inside the independently scrollable rail.
  const current = document.querySelector('.sidebar [aria-current="page"]');
  if(current && !narrow.matches) {
    const side = document.querySelector('.sidebar');
    const a = current.getBoundingClientRect(), b = side.getBoundingClientRect();
    if(a.bottom>b.bottom) side.scrollTop += a.bottom-b.bottom+12;
    else if(a.top<b.top) side.scrollTop -= b.top-a.top+12;
  }
  });
})();
