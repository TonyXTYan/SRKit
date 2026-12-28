import { installCatalogue, appearanceChoices } from './catalogue-browser-v50.mjs';
import { selection,save,dress,observeSystemTheme } from './design.mjs';

const layout=appearanceChoices(document.getElementById('catalogueLayout'),'Theme'),theme=appearanceChoices(document.getElementById('catalogueTheme'),'Appearance');
document.documentElement.dataset.previewFont='default';const initial=selection('home');layout.value=initial.layout;theme.value=initial.theme;
function apply(){
 dress(layout.value,theme.value);save(layout.value,theme.value);
 const u=new URL(location.href);u.searchParams.set('layout',layout.value);u.searchParams.set('theme',theme.value);history.replaceState(null,'',u);
 const nativeTheme=document.documentElement.dataset.theme;
 try{localStorage.setItem('qmkit-theme',nativeTheme)}catch{}
 document.documentElement.dataset.sharedCatalogue='true';
 dispatchEvent(new CustomEvent('qmkit-theme',{detail:nativeTheme}));
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',nativeTheme==='dark'?'#000000':'#ffffff');
 for(const a of document.querySelectorAll('a.card[href]')){
  const target=new URL(a.href);target.searchParams.set('layout',layout.value==='plain'?'plain':'workbench');target.searchParams.set('theme',theme.value);a.href=target.href;
 }
}
layout.onchange=apply;theme.onchange=apply;observeSystemTheme(()=>{if(theme.value==='system')apply()});
addEventListener('pageshow',e=>{if(e.persisted){const v=selection('home');layout.value=v.layout;theme.value=v.theme;apply()}});
apply();
installCatalogue();
