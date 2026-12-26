// Developer diagnostics only; the actual solver and model remain in Advanced parameters.
export function installDebugPanel(view,bar){
 if(!bar)return;
 const doc=bar.ownerDocument,details=doc.createElement('details');details.className='lab-debug-details';
 const header=doc.createElement('summary');header.textContent='Debug';details.append(header);
 const readings=doc.createElement('output');readings.className='lab-debug-readings';details.append(readings);bar.append(details);
 let last=0;const times=[];
 function show(){
  if(!details.open)return;
  const now=performance.now();
  if(last&&now-last<1000)times.push(now-last);
  if(times.length>30)times.shift();last=now;
  const info=[];
  if(Number.isFinite(view.took))info.push('Simulation '+view.took.toFixed(1)+' ms');
  if(view.using?.backend)info.push('Backend '+view.using.backend);
  if(view.using?.grid)info.push('Grid '+view.using.grid);
  if(view.playing&&times.length>4)info.push(Math.round(1000*times.length/times.reduce((a,b)=>a+b,0))+' model frames/s');
  const value=info.join(' · ')||'No diagnostics yet';
  if(readings.textContent!==value)readings.textContent=value;
 }
 details.addEventListener('toggle',()=>{last=0;times.length=0;show()});view.on('frame',show);
}
