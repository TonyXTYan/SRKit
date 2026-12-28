import {installLabReading,refreshKitLinks} from './site-nav.mjs';
import {selection,save,canvasPalette,canvasThemeName,canvasSelection,dress,radioGroup,normalizeLayout,appearanceThemes,observeSystemTheme,debugEnabled} from './design.mjs';
import {dedupeViewControl} from './view-controls.mjs';
import {installLabView} from './lab-view.mjs';
import {installLabExport} from './lab-export.mjs';
import {readSettings} from './share-settings.mjs';
import {installLabPopovers} from './lab-popovers.mjs';
import {installReadingRoles} from './reading-roles.mjs';
import {installRenderingOptions} from './lab-rendering-options.mjs';
import {installSimulationOptions} from './simulation-options.mjs';
import {installDebugPanel} from './lab-debug.mjs';
import {installPanelScroll} from './panel-scroll.mjs';
// The native page supplies kit-specific routing; this module only adapts the existing mounted simulator.
const name=document.body.dataset.demo,pilot={kit:document.body.dataset.kit,version:document.body.dataset.nativeVersion},$=s=>document.querySelector(s),root=document.documentElement;
const nativeBase=new URL('../',location.href);
const moduleURL=path=>new URL(path+pilot.version,nativeBase).href;
const layout=radioGroup($('#pilotLayout')),theme=radioGroup($('#pilotTheme')),which=$('#pilotLab'),home=$('#pilotHome');
const embedded=new URLSearchParams(location.search).get('embed')==='1';
if(embedded)root.dataset.embedded='true';
// Explicit navigation to the unchanged native layout uses its legacy two-colour key.
// Keep modifiers, keyboard activation and middle-click navigation native.
function syncOriginalAppearance(event){
 if((event.type==='click'&&event.button!==0)||(event.type==='auxclick'&&event.button!==1))return;
 const link=event.target?.closest?.('a[href]');
 if(!link)return;
 const target=new URL(link.href,location.href),original=new URL('original.html',location.href);
 if(target.origin!==original.origin||target.pathname!==original.pathname)return;
 try{localStorage.setItem('qmkit-theme',root.dataset.theme==='light'?'light':'dark')}catch{}
}
if(!embedded){
 document.addEventListener('click',syncOriginalAppearance,true);
 document.addEventListener('auxclick',syncOriginalAppearance,true);
}
root.dataset.previewFont='default';
const debug=debugEnabled(location.search);$('.preview-debug-bar').hidden=!debug||embedded;
let current=selection('lab'),view=null,active=true,wasPlaying=null,groupsControl=null,groupsOverride=null,labView=null;
const isSR=pilot.kit==='SRKit';let canvasChoice=isSR?canvasSelection():'kit',canvasSelect=null;
layout.value=current.layout;theme.value=current.theme;
which.value=name;
if(isSR){
 const label=document.createElement('label');label.textContent='Canvas ';
 canvasSelect=document.createElement('select');canvasSelect.id='pilotCanvas';canvasSelect.setAttribute('aria-label','Simulation canvas appearance');
 for(const [value,text] of [['kit','Scene default'],['match','Match page colour mode'],['dark','Black'],['light','White']])canvasSelect.append(Object.assign(document.createElement('option'),{value,textContent:text}));
 canvasSelect.value=canvasChoice;if(!embedded&&new URLSearchParams(location.search).has('canvas'))try{localStorage.setItem('physics-ui-sr-canvas',canvasChoice)}catch{}label.append(canvasSelect);$('.lab-view-panel').insertBefore(label,$('#closeLabView'));
 canvasSelect.onchange=()=>{canvasChoice=canvasSelect.value;try{localStorage.setItem('physics-ui-sr-canvas',canvasChoice)}catch{}refresh()};
}
function measure(){
 const head=$('.head'),intro=$('.pilot-intro');
 const value=Math.ceil(head.getBoundingClientRect().height)+'px';if(root.style.getPropertyValue('--head')!==value)root.style.setProperty('--head',value);
 // The initial figure must fit below its real introduction, not just the
 // navigation height. Use document coordinates so scrolling cannot resize it.
 const introBottom=intro.getBoundingClientRect().bottom+scrollY;
 const fit=Math.max(320,Math.floor(innerHeight-introBottom-16))+'px';
 if(root.style.getPropertyValue('--stage-fit')!==fit)root.style.setProperty('--stage-fit',fit);
}
const chromeSize=new ResizeObserver(measure);chromeSize.observe($('.head'));chromeSize.observe($('.pilot-intro'));addEventListener('resize',measure);measure();
let priorPalette=null;
function refresh(){
 current={layout:layout.value,theme:theme.value};dress(current.layout,current.theme);if(!embedded)save(current.layout,current.theme);

 const homeURL=new URL('../../',location.href);homeURL.searchParams.set('layout',normalizeLayout(current.layout,'home'));homeURL.searchParams.set('theme',current.theme);if(debug)homeURL.searchParams.set('debug','1');homeURL.searchParams.set('topic','all');homeURL.searchParams.set('q','');homeURL.searchParams.set('saved','0');homeURL.hash='catalogue';home.href=homeURL.href;
 const p=canvasPalette(pilot.kit,current.layout,current.theme,canvasChoice,name);root.dataset.canvasTheme=canvasThemeName(p);if(view&&priorPalette!==p){view.theme=p;priorPalette=p;}
 if(groupsControl)groupsControl.sync();
 if(labView)labView.sync();
 const url=new URL(location.href);url.searchParams.set('layout',current.layout);url.searchParams.set('theme',current.theme);if(isSR)url.searchParams.set('canvas',canvasChoice);history.replaceState(null,'',url);
 if(!embedded)refreshKitLinks();
 measure();
}
layout.onchange=refresh;theme.onchange=refresh;observeSystemTheme(()=>{if(theme.value==='system')refresh()});
which.onchange=()=>{const next=new URL('../'+encodeURIComponent(which.value)+'/',location.href);next.searchParams.set('layout',current.layout);next.searchParams.set('theme',current.theme);if(debug)next.searchParams.set('debug','1');if(isSR)next.searchParams.set('canvas',canvasChoice);const q=new URLSearchParams(location.search);for(const [key,choices] of [['readingSize',['90','100','120','140','160']],['readingMotion',['system','reduce','full']]]){const value=q.get(key);if(choices.includes(value))next.searchParams.set(key,value)}location.href=next.href};
function setActive(on){
 if(active===on&&view&&wasPlaying===null)return;
 active=on;if(!view)return;
 if(!on){if(wasPlaying===null)wasPlaying=view.playing;view.pause()}
 else if(wasPlaying!==null){if(wasPlaying)view.play();wasPlaying=null}
}
refresh();
if(embedded)addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==parent)return;
 if(e.data?.type==='physics-theme'&&appearanceThemes.includes(e.data.theme)){theme.value=e.data.theme;refresh()}
 if(isSR&&e.data?.type==='physics-canvas'&&['kit','match','dark','light'].includes(e.data.canvas)){canvasChoice=e.data.canvas;canvasSelect.value=canvasChoice;refresh()}
 if(e.data?.type==='physics-active'&&typeof e.data.active==='boolean')setActive(e.data.active);
});
function note(text){const p=document.createElement('p');p.className='pilot-export-note';p.textContent=text;return p}
function installGroupControl(){
 const form=$('.panel.column>.controls'),tabs=form?.querySelector('.groups');if(!tabs)return null;
 const buttons=[...tabs.querySelectorAll('[role=tab]')],panels=buttons.map(b=>document.getElementById(b.getAttribute('aria-controls')));
 if(!panels.length||panels.some(p=>!p))return null;
 const headings=panels.map((p,i)=>{const h=document.createElement('h3');h.id=p.id+'-expanded-heading';h.className='group-heading-inline';h.textContent=buttons[i].textContent;h.hidden=true;p.prepend(h);return h});
 const toggle=document.createElement('button');toggle.type='button';toggle.className='group-controls-toggle';toggle.setAttribute('aria-label','Show all control groups');tabs.before(toggle);
 let expanded=false;
 function state(next){
  if(next!==expanded){
   expanded=next;tabs.hidden=expanded;form.classList.toggle('groups-expanded',expanded);
   for(let i=0;i<panels.length;i++){
    panels[i].hidden=!expanded&&buttons[i].getAttribute('aria-selected')!=='true';
    headings[i].hidden=!expanded;
    panels[i].setAttribute('role',expanded?'region':'tabpanel');
    panels[i].setAttribute('aria-labelledby',expanded?headings[i].id:buttons[i].id);
   }
  }
  toggle.textContent=expanded?'Show tabs':'Show all groups';toggle.setAttribute('aria-pressed',String(expanded));
 }
 const desktop=matchMedia('(min-width:1000px) and (pointer:fine)');
 function sync(){state(groupsOverride??(current.layout==='plain'&&desktop.matches))}
 toggle.onclick=()=>{groupsOverride=!expanded;sync();view.resize()};
 desktop.addEventListener('change',sync);
 return {sync};
}

try{
 const [module,page,definition,advancedAPI]=await Promise.all([import(moduleURL('open.js')),import(moduleURL('page.js')),import(moduleURL('kit/define.js')),import(moduleURL('kit/advanced.js'))]);
 view=page.place(await module.open(name),$('.demo'));
 let menus;
 if(!embedded)installLabReading($('#pilotTheme').nextElementSibling,(size,motion)=>{
  // Stop autoplay before the first asynchronous rendering setup. Once paused,
  // a deliberate Play survives changes to size, layout, theme and panel.
  const previous=root.dataset.motion;
  if(motion==='reduce'&&previous!=='reduce')view.pause();
  if(!previous&&motion==='full'&&!view.playing)view.play();
  root.dataset.fontSize=size;root.dataset.motion=motion;
  root.style.setProperty('--kit-text-size',size+'%');
  labView?.sync();measure();menus?.schedule();
 });
 try{const wanted=readSettings(location.href,view.demo,definition.settle);if(wanted){view.set(wanted);view.reset({seed:null});root.dataset.settingsRestored='true'}}catch(e){const n=note('Settings link could not be restored: '+e.message);n.setAttribute('role','alert');$('.pilot-intro').append(n);root.dataset.settingsRestored='false'}
 const audit=dedupeViewControl(view,$('.demo'));root.dataset.viewControlAudit=audit.status;
 const roles=document.body.dataset.renderingRoles===undefined?undefined:Object.entries(JSON.parse(document.body.dataset.renderingRoles));
 const moved=embedded?[]:await installRenderingOptions({view,section:$('.demo'),menu:$('.lab-view-panel'),kit:pilot.kit,name,entries:roles});root.dataset.renderingOptions=moved.join(',');
 const solverKeys=document.body.dataset.solverKeys===undefined?undefined:JSON.parse(document.body.dataset.solverKeys);
 installSimulationOptions({view,section:$('.demo'),kit:pilot.kit,name,solverKeys});
 groupsControl=installGroupControl();
 installReadingRoles($('.demo'));
 // The independent desktop parameter scroll region also needs an explicit
 // keyboard focus target; narrow or detached layouts keep their own document
 // scroll. Native parameter controls and popout ownership are unchanged.
 if(!embedded){
  installPanelScroll($('.demo > .beside'),matchMedia('(min-width:1000px) and (min-height:600px) and (pointer:fine)'));
 }
 if(name==='merger'){const scope=note('Sky: approximate photon paths. “Exact Kerr” identifies the instantaneous remnant metric, not the entire backward ray path.');scope.className='merger-scope-note';scope.setAttribute('role','note');$('.demo>.stage').append(scope)}
 labView=installLabView({root,section:$('.demo'),menu:$('.lab-view-panel'),before:$('#closeLabView'),view,embedded});
 refresh();
 if(!active){wasPlaying=view.playing;view.pause()}
 // Relay the native exporter, preserving all native export handlers.
 installLabExport({view,saving:$('details.saving'),actions:$('.lab-actions'),settle:definition.settle,layout,kit:pilot.kit,name,embedded,advancedAPI,settingsNote:document.body.dataset.settingsNote});
 menus=installLabPopovers(document);
 if(debug&&!embedded)installDebugPanel(view,$('.preview-debug-bar'));
 $('.pilot-loading').hidden=true;root.dataset.pilotReady='true';
 if(embedded)parent.postMessage({type:'physics-ready'},location.origin)
}catch(err){$('.pilot-loading').hidden=true;$('.failed').hidden=false;root.dataset.pilotReady='false';console.error(err)}
