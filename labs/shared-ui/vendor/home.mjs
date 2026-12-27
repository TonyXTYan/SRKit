import { legacyShowcaseURL,legacyLibraryURL } from './home-routes.mjs';
const redirect=()=>{if(document.body.dataset.kitPage!=='home')return;const next=legacyLibraryURL(location.href)||legacyShowcaseURL(location.href);if(next)location.replace(next.href)};
redirect();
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
addEventListener('hashchange',redirect);
