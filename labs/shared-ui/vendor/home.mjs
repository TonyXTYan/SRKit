import { legacyShowcaseURL } from './home-routes.mjs';
const old=legacyShowcaseURL(location.href);
if(old)location.replace(old.href);
let previousMotion=null;
function followReading(){
 const root=document.documentElement;
 const theme=root.dataset.theme;
 try{localStorage.setItem('qmkit-theme',theme)}catch{}
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='dark'?'#000000':'#ffffff');
 dispatchEvent(new CustomEvent('qmkit-theme',{detail:theme}));
 const motion=root.dataset.motion??(matchMedia('(prefers-reduced-motion: reduce)').matches?'reduce':'full');
 if(motion!==previousMotion){
  previousMotion=motion;root.dataset.catalogueMotion=String(motion!=='reduce');
  dispatchEvent(new CustomEvent('physics-catalogue-motion',{detail:motion!=='reduce'}));
 }
}
document.addEventListener('physics-kit-reading-change',followReading);
followReading();
addEventListener('hashchange',()=>{const next=legacyShowcaseURL(location.href);if(next)location.replace(next.href)});
