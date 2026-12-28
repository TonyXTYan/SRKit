// Build the native lab shell after the original SRKit generator runs.
// Keep the model, native embeds, renderer, text, and documentation untouched.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demos } from '../all.js';
import { lineOf } from './pages.mjs';
import { pilotLabs, renderingRoles } from '../shared-ui/registry.mjs';

const source=fileURLToPath(new URL('../shared-ui/',import.meta.url));
const vendor=join(source,'vendor');
const related=JSON.parse(readFileSync(join(source,'related-evidence.json'),'utf8'));
const relatedNav=name=>{const entries=related[name];if(!entries?.length)throw Error('Missing native related links for '+name);return `<nav class="related-labs" aria-label="Related labs"><h2>Related labs</h2><ul>${entries.map(e=>`<li><a data-kit-destination="lab" href="${safe(e.href)}"><span>${safe(e.title)}</span><span class="related-kit">${safe(e.kit)}</span></a></li>`).join('')}</ul></nav>`;};
const safe=text=>String(text).replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const navChoices=(name,label,opts)=>`<fieldset><legend>${label}</legend>${opts.map(([v,t])=>`<label><input type="radio" name="${name}" value="${v}"> ${t}</label>`).join('')}</fieldset>`;
export function siteNav(at,page) {
 const onHome=page==='showcase';
 const anchor=(id,label,cls='')=>`<a${page==='lab'&&id==='catalogue'?' id="pilotHome"':''}${cls?' class="'+cls+'"':''}${onHome?'':' data-kit-destination="showcase"'} href="${onHome?'':at}#${id}">${label}</a>`;
 return `<nav class="kit-site-nav" aria-label="Kit navigation">${anchor('main','SRKit','kit-nav-name')}${anchor('catalogue','Simulations')}${anchor('library','Library')}<a data-kit-destination="docs" href="${at}docs/index.html">Documentation</a><a href="https://github.com/TonyXTYan/SRKit">GitHub</a></nav>`;
}
const choices=(id,legend,values)=>`<fieldset id="${id}"><legend>${legend}</legend><div class="lab-view-choices">${values.map(([value,label])=>`<label><input type="radio" name="${id}" value="${value}"> ${label}</label>`).join('')}</div></fieldset>`;
export function pilotPage(demo,mark,asset){
 const path='../../shared-ui/'+asset+'/';
 const options=demos.map(d=>`<option value="${safe(d.name)}"${d.name===demo.name?' selected':''}>${safe(d.title)}${Object.hasOwn(pilotLabs,d.name)?'':' (original)'}</option>`).join('');
 return `<!doctype html>
<html lang="en" data-theme="dark" data-layout="workbench"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safe(demo.title)} · SRKit labs</title>
<meta name="description" content="${safe(lineOf(demo))}">
<link rel="stylesheet" href="../style.css${mark}">
<link rel="stylesheet" href="${path}themes.css">
<link rel="stylesheet" href="${path}density.css">
<link rel="stylesheet" href="${path}typography.css">
<link rel="stylesheet" href="${path}site-nav.css">
<link rel="stylesheet" href="${path}home.css">
<link rel="stylesheet" href="${path}related-labs.css">
<script type="module" src="${path}site-nav.mjs"></script>
<script type="module" src="${path}pilot.mjs"></script>
</head><body class="pilot" data-kit-page="lab" data-kit="SRKit" data-demo="${safe(demo.name)}" data-native-version="${mark}" data-rendering-roles="${safe(JSON.stringify(renderingRoles[demo.name]??{}))}"${demo.name==='hail'?' data-settings-note="Game score and progress are not included."':''}>
<a class="skip" href="#demo">Skip to lab</a>
<header class="head">${siteNav("../../","lab")}<div class="preview-debug-bar" aria-label="Developer diagnostics" hidden><span class="debug-label">Developer diagnostics</span></div><div class="lab-toolbar" aria-label="Lab toolbar"><nav class="pilot-nav" aria-label="Lab navigation">
<label>Lab <select id="pilotLab" aria-label="Lab">${options}</select></label>
</nav></div></header>
<div class="pilot-intro"><h1>${safe(demo.title)}</h1><p class="lead">${safe(lineOf(demo))}</p>
<div class="figure-toolbar"><p class="figure-legend"><strong>Reading the figure:</strong> ${safe(pilotLabs[demo.name])}</p>
<div class="lab-actions" aria-label="Lab view and export controls"><details class="pilot-options lab-view-options"><summary>View</summary><div class="lab-view-panel">
${choices('pilotLayout','Theme',[['workbench','Modern'],['plain','Academic']])}
${choices('pilotTheme','Appearance',[['system','System'],['light','Light'],['dark','Dark'],['contrast','High contrast']])}
<button id="closeLabView" type="button">Done</button></div></details></div></div></div>
<main id="demo" tabindex="-1"><p class="pilot-loading" role="status">Loading the simulator…</p><section class="demo"></section>
<p class="use failed" role="alert" hidden>This lab did not load. Try the original or reload.</p>
<p class="use">Read how it works in the documentation: <a data-kit-destination="docs" href="../../docs/labs.html#${safe(demo.name)}">${safe(demo.title)}</a><br>
<a data-kit-destination="docs" href="../../docs/labs.html#use-one">Put this lab in your own page or slides</a> · <a data-kit-destination="lab" href="original.html">Original layout</a></p>
<section class="notes"><h2>What is computed, and what is drawn</h2><div class="columns">
${demo.notes.map(([title,text])=>`<div><h3>${safe(title)}</h3><p>${safe(text)}</p></div>`).join('\n')}
</div></section></main>
${relatedNav(demo.name)}
<noscript><p>${safe(demo.title)}: ${safe(lineOf(demo))} It is worked out in your browser, so it needs JavaScript.</p></noscript>
</body></html>\n`;
}
export function writeSharedUI(out){
 const cssPath=join(out,'lab',Object.keys(pilotLabs)[0],'index.html');
 const mark=readFileSync(cssPath,'utf8').match(/\.\.\/style\.css(\?v=[0-9a-f]+)"/)?.[1];
 if(!mark)throw Error('Shared UI must follow the native lab build');
 const hash=createHash('sha256');
 for(const name of readdirSync(vendor,{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).map(d=>join(d.parentPath??d.path,d.name)).sort())hash.update(name.slice(vendor.length)).update(readFileSync(name));
 const asset=hash.digest('hex').slice(0,12);
 const dest=join(out,'shared-ui',asset);
 mkdirSync(dest,{recursive:true});cpSync(vendor,dest,{recursive:true});
 for(const demo of demos.filter(d=>Object.hasOwn(pilotLabs,d.name))){
  const where=join(out,'lab',demo.name);
  const original=readFileSync(join(where,'index.html'),'utf8');
  writeFileSync(join(where,'original.html'),original.replace('<head>','<head>\n<meta name="robots" content="noindex">'));
  writeFileSync(join(where,'index.html'),pilotPage(demo,mark,asset));
 }
 const file=join(out,'index.html');
 let html=readFileSync(file,'utf8');
 const path='./shared-ui/'+asset+'/';
 const prepaint=`<script>(()=>{const u=new URL(location.href),q=u.searchParams,root=document.documentElement;
 if(['system','reduce','full'].includes(q.get('motion'))){if(!q.has('readingMotion'))q.set('readingMotion',q.get('motion'));q.delete('motion')}
 let t="system",l="native",saved={};try{t=localStorage.getItem("physics-ui-theme")||t;l=localStorage.getItem("physics-ui-layout")||l;saved=JSON.parse(localStorage.getItem("physics-ui-browse-SRKit")||"{}")||{}}catch{};const requested=q.get("theme");if(["system","light","dark","contrast"].includes(requested))t=requested;if(!["system","light","dark","contrast"].includes(t))t="system";root.dataset.layout=["plain","academic"].includes(q.get("layout")||l)?"plain":"native";root.dataset.theme=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t==="light"?"light":"dark";root.dataset.contrast=String(t==="contrast");
 if(!q.has("view")&&!["grid","list"].includes(saved.view))q.set("view","list");
 if(!q.has("density")&&!["compact","normal","spacious"].includes(saved.density))q.set("density","compact");
 if(u.href!==location.href)history.replaceState(history.state,"",u);
 })()</script>`;
 const styles=['typography.css','site-nav.css','home.css','catalogue.css','compact-home.css','paired-home.css','reading.css','live-intro.css','showcase-info.css','unified-kit.css'];
 const scripts=['catalogue-v50.mjs','site-nav.mjs','live-intro.mjs','unified-kit.mjs'];
 html=html.replace('</head>',prepaint+styles.map(n=>`<link rel="stylesheet" href="${path}${n}">`).join('')+scripts.map(n=>`<script type="module" src="${path}${n}"></script>`).join('')+'</head>');
 html=html.replace('data-kit-unified="SRKit"',`data-kit-unified="SRKit" data-native-version="${mark}"`);
 html=html.replace('<!-- shared-ui: navigation -->',siteNav('./','showcase'));
 html=html.replace('<!-- shared-ui: controls -->',`<div class="shared-ui-choices"><label>Theme <select id="catalogueLayout"><option value="native">Modern</option><option value="plain">Academic</option></select></label> <label>Appearance <select id="catalogueTheme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option><option value="contrast">High contrast</option></select></label></div><p class="shared-ui-scope">All ${demos.length} experiments; the original layout remains available in each lab.</p>`);
 writeFileSync(file,html);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))writeSharedUI(process.argv[2]);
