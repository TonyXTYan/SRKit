/* One unified document, with the exact original library calculator loaded
   only when visible. The native catalogue still owns taxonomy/filter/view. */
const films=document.getElementById('library-films');
const calculator=document.getElementById('try');
let requested=false;
function loadCalculator(){
 if(requested||!calculator)return;
 requested=true;
 const script=document.createElement('script');
 script.src=new URL('../../srkit.js'+(document.body.dataset.nativeVersion||''),import.meta.url).href;
 // The original script is classic and exposes window.SRKit synchronously.
 // Import the unchanged calculator after it loads, even on failure so the
 // original error explanation remains visible. This is presentation only.
 const ready=()=>import(new URL('../../unified-calculator.js',import.meta.url)).catch(()=>{
  document.getElementById('engine').textContent='The calculator did not load here. Reload the page to try again.';
 });
 script.addEventListener('load',ready,{once:true});
 script.addEventListener('error',ready,{once:true});
 document.head.append(script);
}
if(calculator){
 const observer=new IntersectionObserver(entries=>{
  if(entries.some(e=>e.isIntersecting)){observer.disconnect();loadCalculator()}
 },{rootMargin:'200px'});
 observer.observe(calculator);
 calculator.addEventListener('focusin',loadCalculator,{once:true});
}
function revealHash(){
 if(!location.hash)return;
 let id;
 try{id=decodeURIComponent(location.hash.slice(1))}catch{return}
 const target=document.getElementById(id);
 if(!target)return;
 if(calculator?.contains(target))loadCalculator();
 if(films?.contains(target)){
  films.open=true;
  requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
 }
}
films?.addEventListener('toggle',()=>{
 if(!films.open)for(const video of films.querySelectorAll('video'))video.pause();
});
addEventListener('hashchange',revealHash);
addEventListener('pageshow',revealHash);
revealHash();
