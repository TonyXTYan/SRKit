// Confirm the original stage has both native shelf rows before applying the
// shared visual hierarchy. No synthetic navigation or duplicate controls.
function demoShelves(demo,stage){
 return !!demo.shelves&&!!stage.querySelector(':scope > .qmkit-shelf:not(.qmkit-inner)')&&!!stage.querySelector(':scope > .qmkit-shelf.qmkit-inner');
}
// Preview-only adapter. Solvers, native actions, view parameter values and embed behavior remain untouched.
// A duplicate is established by the same native parameter AND the same complete option set.
export function dedupeViewControl(view, section = document.querySelector('.demo')) {
 const mode=view?.demo?.modes, p=mode&&view.demo.params[mode];
 if(!mode||p?.kind!=='choice'||!Array.isArray(p.options))return {status:'no-primary-stage-mode',mode:null,removed:0};
 const stage=section?.querySelector('.stage .qmkit-tools');
 if(!stage)return {status:'panel-only',mode,removed:0}; // buttonless embeds must retain the selector
 const labels=p.options.map(([,label])=>String(label).trim());
 const stageLabels=[...stage.querySelectorAll('button')].map(b=>b.textContent.trim());
 if(new Set(labels).size!==labels.length||!labels.every(label=>stageLabels.filter(x=>x===label).length===1)){
  return {status:'unverified-stage-options',mode,removed:0};
 }
 stage.dataset.canonicalView=mode;
 // A categorized stage selector is two navigation levels, not one flat
 // toolbar. Preserve the native press handlers, hidden states and selection.
 if(demoShelves(view.demo,stage)){
  stage.dataset.modeShelves='true';
  stage.setAttribute('role','group');stage.setAttribute('aria-label','Experiment views');
  const categories=stage.querySelector(':scope > .qmkit-shelf:not(.qmkit-inner)');
  const subviews=stage.querySelector(':scope > .qmkit-shelf.qmkit-inner');
  categories.setAttribute('role','group');categories.setAttribute('aria-label','View category');
  subviews.setAttribute('role','group');subviews.setAttribute('aria-label','Views in selected category');
 }
 // A native compact demo already does this. Otherwise require an exact single fieldset containing every option.
 const wanted=p.options.map(([value])=>String(value)).sort();
 const inputs=[...section.querySelectorAll('.beside .controls input[data-param]')].filter(el=>el.dataset.param===mode);
 if(!inputs.length)return {status:'stage-only',mode,removed:0,options:labels.length};
 const holders=[...new Set(inputs.map(el=>el.closest('fieldset.choice')))];
 if(holders.length!==1||!holders[0]||p.note||p.when||p.off){
  return {status:'manual-review',mode,removed:0};
 }
 const field=holders[0],all=[...field.querySelectorAll('input')];
 const actual=all.map(el=>el.value).sort();
 if(!all.every(el=>el.type==='radio'&&el.dataset.param===mode)||actual.length!==wanted.length||!wanted.every((value,index)=>value===actual[index])){
  return {status:'manual-review',mode,removed:0};
 }
 // Removing only the duplicate field preserves the rest of its group and the native stage/keyboard actions.
 field.remove();
 return {status:'deduplicated',mode,removed:1,options:labels.length};
}
