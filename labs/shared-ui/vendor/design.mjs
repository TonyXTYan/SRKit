// Two coherent experiences: Kit gallery for browsing, Instrument workbench
// for its labs, and Academic HTML for both surfaces. Retired URLs are aliases.
export const layouts = [['native','Modern'],['plain','Academic'],['workbench','Modern']];
export const homeLayouts=layouts.filter(([id])=>id!=='workbench');
export const labLayouts=[layouts[2],layouts[1]];
const legacyLayouts=['editorial','blueprint'];
export const appearanceThemes=['system','light','dark','contrast'];
export const systemTheme=()=>typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
export function observeSystemTheme(callback){if(typeof matchMedia!=='function')return;const query=matchMedia('(prefers-color-scheme: dark)');if(query.addEventListener)query.addEventListener('change',callback);else query.addListener?.(callback)}
export const normalizeLayout=(value,context='home')=>value==='plain'?'plain':context==='lab'?'workbench':'native';
export const normalizeTheme=(value,layout)=>layout==='editorial'?'light':layout==='blueprint'?'dark':appearanceThemes.includes(value)?value:'system';

export const themeValue = (layout, theme) => layout==='editorial' ? 'light' : layout==='blueprint' ? 'dark' : theme==='system'?systemTheme():theme==='light'?'light':'dark';
// Scientific line/rule is deliberately stronger than the page separator. Preserve native phase/spectral palettes.
const PAPER=Object.freeze({called:'Paper',paper:'#f8f6ef',ink:'#242722',strong:'#181b17',soft:'#50584e',bar:'#667563',rule:'#70786e',line:'#838a7e',well:'#eeeee5',text:'#343b33',panel:'#f0eee5',code:'#e8e8dd',mid:'#8e9788',trough:'#d5d7cc'});
const ATLAS=Object.freeze({called:'Technical atlas',paper:'#0e1b29',ink:'#e8f1f5',strong:'#f5fafb',soft:'#a1bccb',bar:'#7197aa',rule:'#7f9caf',line:'#7895a4',well:'#162a3a',text:'#dae4ea',panel:'#162a3a',code:'#20394a',mid:'#718e9f',trough:'#324d5f'});
const CONTRAST=Object.freeze({called:'High contrast',paper:'#000000',ink:'#ffffff',strong:'#ffffff',soft:'#eeeeee',bar:'#cccccc',rule:'#aaaaaa',line:'#888888',well:'#111111',text:'#ffffff',panel:'#111111',code:'#202020',mid:'#aaaaaa',trough:'#777777'});
export const palette = (layout, theme) => layout==='editorial'?PAPER:layout==='blueprint'?ATLAS:theme==='contrast'?CONTRAST:themeValue(layout,theme);
// The page and the scientific image have independent appearance policies.
// Only rendered observational skies use the dark default; schematic diagrams follow the page.
export const srSkyScenes = Object.freeze(['sky','lens']);
export const isSkyScene=(kit,name)=>kit==='SRKit'&&srSkyScenes.includes(name);
export const canvasPalette = (kit,layout,theme,choice='kit',name) => {
 if(choice==='dark'||choice==='light')return choice;
 if(choice==='match')return palette(layout,theme);
 if(isSkyScene(kit,name))return theme==='contrast'&&!['editorial','blueprint'].includes(layout)?CONTRAST:'dark';
 return palette(layout,theme);
};
export const canvasThemeName = p => typeof p==='string'?p:p.paper==='#000000'?'contrast':'custom';
export function canvasSelection(){
 const value=new URLSearchParams(location.search).get('canvas');
 if(['kit','match','dark','light'].includes(value))return value;
 try{const saved=localStorage.getItem('physics-ui-sr-canvas');if(['kit','match','dark','light'].includes(saved))return saved}catch{}
 return 'kit';
}
export function selection(context='home'){
 const q = new URLSearchParams(location.search);
 let layout='native',theme='system';try{layout=localStorage.getItem('physics-ui-layout')||layout;theme=localStorage.getItem('physics-ui-theme')||theme}catch{}
 if(layouts.some(x=>x[0]===q.get('layout'))||legacyLayouts.includes(q.get('layout')))layout=q.get('layout');
 if(appearanceThemes.includes(q.get('theme')))theme=q.get('theme');
 return {layout:normalizeLayout(layout,context),theme:normalizeTheme(theme,layout)};
}
export function save(layout,theme){
 try{localStorage.setItem('physics-ui-layout',normalizeLayout(layout,'home'));localStorage.setItem('physics-ui-theme',theme)}catch{}
}
export const debugEnabled=search=>new URLSearchParams(search).get("debug")==="1";
export function radioGroup(field){return {get value(){return field.querySelector('input:checked')?.value},set value(value){for(const i of field.querySelectorAll('input[type=radio]'))i.checked=i.value===value},set onchange(fn){field.onchange=fn}}}
export function fillLayouts(select,context='home'){select.replaceChildren(...(context==='lab'?labLayouts:homeLayouts).map(([value,label])=>Object.assign(document.createElement('option'),{value,textContent:label})))}
export function dress(layout,theme){
 document.documentElement.dataset.layout=layout;
 document.documentElement.dataset.theme=themeValue(layout,theme);
 document.documentElement.dataset.contrast=String(theme==='contrast'&& !['editorial','blueprint'].includes(layout));
}
