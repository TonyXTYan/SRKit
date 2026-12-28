// One controller for the live TeXCast introductions. The child owns the
// canonical timeline and model; the homepage only grants visible motion.
const TYPE='physics-intro-command', STATE='physics-intro-state';
const system=matchMedia('(prefers-reduced-motion: reduce)');
const resolved=()=>document.documentElement.dataset.motion==='reduce'?'reduce':document.documentElement.dataset.motion==='full'?'full':system.matches?'reduce':'full';
// Preserve the chosen preference, not just today's resolved system value.
// TeXCast decks expose motion=on/off/auto (stored in their native preference);
// the GR standalone reader accepts readingMotion without modifying that store.
const motionPreference=()=>{
 let saved;try{saved=JSON.parse(localStorage.getItem('physics-doc-reading-v1')||'{}')?.motion}catch{}
 const query=new URLSearchParams(location.search);
 return [document.querySelector('[data-kit-reading] input[data-preference="motion"]:checked')?.value,document.querySelector('[data-kit-view] input[name="motion"]:checked')?.value,query.get('readingMotion'),query.get('motion'),saved,'system'].find(v=>['system','reduce','full'].includes(v));
};
for(const box of document.querySelectorAll('[data-live-intro]')){
 const scene=box.querySelector('.intro-stage'),frame=box.querySelector('iframe'),poster=box.querySelector('.intro-poster');
 const toggle=box.querySelector('[data-intro-toggle]'),replay=box.querySelector('[data-intro-replay]'),explore=box.querySelector('[data-intro-explore]'),label=box.querySelector('[data-intro-status]');
 const base=new URL(frame.dataset.src,location.href);
 if(base.origin!==location.origin)continue;
 let motion=resolved(),wanted=motion==='full',seen=false,mounted=false,ready=false,sent=null,time=0,duration=0,tail=false,playing=false,pendingExplore=false,exploreTimer=0;
 const endless=box.dataset.liveIntro==='tail',advancingTail=box.hasAttribute('data-intro-advancing-tail');
 function command(action){if(ready&&frame.contentWindow)frame.contentWindow.postMessage({type:TYPE,action},location.origin)}
 function mount(){if(mounted)return;mounted=true;const u=new URL(base);u.searchParams.set('embed','1');frame.src=u.href}
 function caption(){
  toggle.textContent=wanted?'Pause':tail&&!endless?'Replay':'Play';
  toggle.setAttribute('aria-label',toggle.textContent+' introduction');
  toggle.setAttribute('aria-pressed',String(wanted));
  replay.disabled=!ready;
  const u=new URL(base);const sandboxTime=advancingTail?Math.round(time*1000)/1000:Math.round(Math.min(time,duration||time)*30)/30;u.searchParams.set('t',String(sandboxTime));
  const pref=motionPreference();
  if(explore.hasAttribute('data-intro-sandbox'))u.searchParams.set('motion',({full:'on',reduce:'off',system:'auto'})[pref]);
  else u.searchParams.set('readingMotion',pref);
  explore.href=u.href;
  explore.setAttribute('aria-label',explore.hasAttribute('data-intro-sandbox')?(tail&&endless&&!advancingTail?'Open live sandbox at the final stage':'Open live sandbox at this stage'):(tail&&endless?'Explore the final scene':'Explore the current frame'));
  if(explore.hasAttribute('data-intro-sandbox'))explore.title=explore.getAttribute('aria-label');
  box.dataset.introReady=String(ready);box.dataset.introPlaying=String(playing);
  box.dataset.introTail=String(tail);box.dataset.introTime=String(time);
  label.textContent=ready?(tail&&endless?(advancingTail?(playing?'Live orbit':'Orbit paused'):(playing?'Live finale':'Finale paused')):tail?'Finished':playing?'Live film':'Paused'):'Loading live scene';
 }
 function sync(){
  const active=wanted&&seen&&!document.hidden;
  if(seen&&!document.hidden)mount();
  if(ready&&active!==sent){sent=active;command(active?'play':'pause')}
  caption();
 }
 function changeMotion(){
  const next=resolved();if(next===motion){caption();return;}
  motion=next;wanted=next==='full'&&!(tail&&!endless);sync();
 }
 function restart(){
  wanted=true;sent=true;command('replay');caption();
 }
 toggle.addEventListener('click',()=>{if(!wanted&&tail&&!endless){restart();return}wanted=!wanted;sync()});
 replay.addEventListener('click',restart);
 function openPaused(){if(!pendingExplore)return;pendingExplore=false;clearTimeout(exploreTimer);location.assign(explore.href)}
 explore.addEventListener('click',event=>{
  caption();
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  wanted=false;
  if(ready&&playing){event.preventDefault();pendingExplore=true;exploreTimer=setTimeout(openPaused,600)}
  sync();
 });
 window.addEventListener('message',event=>{
  const d=event.data;
  if(event.origin!==location.origin||event.source!==frame.contentWindow||d?.type!==STATE||d.ready!==true||typeof d.playing!=='boolean'||typeof d.tail!=='boolean'||!Number.isFinite(d.time)||d.time<0||!Number.isFinite(d.duration)||d.duration<=0)return;
  const first=!ready;ready=true;time=d.time;duration=d.duration;tail=d.tail;playing=d.playing;
  if(first){frame.style.visibility='visible';poster.hidden=true;sent=null;sync()}
  else{if(tail&&!endless&&wanted&&!playing){wanted=false;sent=false}caption();if(!playing&&pendingExplore)openPaused()}
 });
 new IntersectionObserver(([e])=>{seen=e.isIntersecting&&e.intersectionRatio>=.2;sync()},{threshold:[0,.2]}).observe(scene);
 document.addEventListener('visibilitychange',sync);
 document.addEventListener('physics-kit-reading-change',changeMotion);
 new MutationObserver(changeMotion).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
 system.addEventListener('change',changeMotion);
 toggle.hidden=replay.hidden=false;caption();
}
