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
const safe=text=>String(text).replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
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
<script type="module" src="${path}pilot.mjs"></script>
</head><body class="pilot" data-kit="SRKit" data-demo="${safe(demo.name)}" data-native-version="${mark}" data-rendering-roles="${safe(JSON.stringify(renderingRoles[demo.name]??{}))}"${demo.name==='hail'?' data-settings-note="Game score and progress are not included."':''}>
<a class="skip" href="#demo">Skip to lab</a>
<header class="head"><div class="preview-debug-bar" aria-label="Developer diagnostics" hidden><span class="debug-label">Developer diagnostics</span></div><div class="lab-toolbar" aria-label="Lab toolbar"><nav class="pilot-nav" aria-label="Lab navigation">
<a id="pilotHome" href="../../#labs">SRKit labs</a><label>Lab <select id="pilotLab" aria-label="Lab">${options}</select></label>
</nav></div></header>
<div class="pilot-intro"><h1>${safe(demo.title)}</h1><p class="lead">${safe(lineOf(demo))}</p>
<div class="figure-toolbar"><p class="figure-legend"><strong>Reading the figure:</strong> ${safe(pilotLabs[demo.name])}</p>
<div class="lab-actions" aria-label="Lab view and export controls"><details class="pilot-options lab-view-options"><summary>View</summary><div class="lab-view-panel">
${choices('pilotLayout','Theme',[['workbench','Modern'],['plain','Academic']])}
${choices('pilotTheme','Appearance',[['system','System'],['light','Light'],['dark','Dark'],['contrast','High contrast']])}
<button id="closeLabView" type="button">Done</button></div></details></div></div></div>
<main id="demo" tabindex="-1"><p class="pilot-loading" role="status">Loading the simulator…</p><section class="demo"></section>
<p class="use failed" role="alert" hidden>This lab did not load. Try the original or reload.</p>
<p class="use">Read how it works in the documentation: <a href="../../docs/labs.html#${safe(demo.name)}">${safe(demo.title)}</a><br>
<a href="../../docs/labs.html#use-one">Put this lab in your own page or slides</a> · <a href="original.html">Original layout</a></p>
<section class="notes"><h2>What is computed, and what is drawn</h2><div class="columns">
${demo.notes.map(([title,text])=>`<div><h3>${safe(title)}</h3><p>${safe(text)}</p></div>`).join('\n')}
</div></section></main>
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
 const home=join(out,'index.html');
 let html=readFileSync(home,'utf8');
 html=html.replace('</head>',`<link rel="stylesheet" href="shared-ui/${asset}/typography.css"><link rel="stylesheet" href="shared-ui/${asset}/catalogue.css"><script type="module" src="shared-ui/${asset}/catalogue.mjs"></script></head>`);
 html=html.replace('<!-- shared-ui: controls -->',`<div class="shared-ui-choices"><label>Theme <select id="catalogueLayout"><option value="native">Modern</option><option value="plain">Academic</option></select></label> <label>Appearance <select id="catalogueTheme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option><option value="contrast">High contrast</option></select></label></div><p class="shared-ui-scope">Shared interface review: all ${demos.length} labs use the new interface; the original layout remains available in each lab.</p>`);

 writeFileSync(home,html);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))writeSharedUI(process.argv[2]);
