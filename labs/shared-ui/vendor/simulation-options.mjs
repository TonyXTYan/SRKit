// Numerical accuracy is separate from presentation quality; the keys here
// are reviewed for the current pinned pilot definitions, not guessed from UI labels.
export const solverFields=(kit,name,demo)=>{
 const keys=['backend','grid','steps'];
 if(kit==='GRKit'&&name==='merger')keys.push('detail');
 return keys.filter(k=>Object.hasOwn(demo.params,k)&&demo.params[k].advanced&&!demo.params[k].group);
};
const rowFor=(form,k)=>{
 const rows=[...new Set([...form.querySelectorAll('[data-param]')].filter(e=>e.dataset.param===k).map(e=>e.closest('fieldset.choice,label.slide,label.pick')).filter(Boolean))];
 return rows.length===1?rows[0]:null;
};
export function installSimulationOptions({view,section,kit,name,solverKeys=solverFields(kit,name,view.demo)}){
 const details=section.querySelector('details.advanced');if(!details)return;
 details.querySelector(':scope > summary').textContent='Advanced parameters';
 const keys=solverKeys.filter(k=>Object.hasOwn(view.demo.params,k)&&view.demo.params[k].advanced&&!view.demo.params[k].group);
 function decorate(){
  const inside=details.querySelector(':scope > .inside');if(!inside||inside.dataset.simulationOptions)return;
  inside.dataset.simulationOptions='true';
  const text=[...inside.children].find(e=>e.querySelector(':scope > h3')?.textContent.trim()==='Settings as text');
  if(text&&section.ownerDocument.documentElement.dataset.embedded!=='true')text.remove();
  const readings=[...inside.children].find(e=>e.querySelector(':scope > h3')?.textContent.trim()==='Readings');
  if(readings){readings.querySelector(':scope > h3').textContent='Readings';readings.querySelector(':scope > small')?.remove()}
  const own=[...inside.children].find(e=>e.querySelector(':scope > h3')?.textContent.trim()==="This lab's own");
  if(!own)return;
  const heading=own.querySelector(':scope > h3'),form=own.querySelector(':scope > form.controls');
  if(!form)return;
  const rows=keys.map(k=>rowFor(form,k)).filter(Boolean);
  const modelRows=[...form.querySelectorAll('[data-param]')].filter(e=>!keys.includes(e.dataset.param));
  if(rows.length&&modelRows.length){
   heading.textContent='Model parameters';
   const s=section.ownerDocument.createElement('fieldset');s.className='solver-options';
   const legend=section.ownerDocument.createElement('legend');legend.textContent='Solver & numerical accuracy';s.append(legend);
   for(const row of rows)s.append(row);
   form.append(s);
  }else heading.textContent=rows.length?'Solver & numerical accuracy':'Model parameters';
  const reset=[...own.querySelectorAll('button')].find(b=>['Back to the usual values','Reset advanced settings'].includes(b.textContent.trim()));
  if(reset)reset.textContent='Reset advanced parameters';
 }
 decorate();
 details.addEventListener('toggle',decorate);
}
