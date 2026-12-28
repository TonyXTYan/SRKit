// Share only model parameters; the URL marker makes even an empty delta
// explicit, rather than allowing locally stored settings to leak into it.
const same=(a,b,keys)=>keys.every(k=>a[k]===b[k]);
export function settingsDelta(demo,params,settle){
 const keys=Object.keys(demo.params),base=Object.fromEntries(keys.map(k=>[k,demo.params[k].value]));
 const full=Object.fromEntries(keys.map(k=>[k,params[k]]));
 const apply=delta=>settle(demo,delta,base);
 if(!same(apply(full),full,keys))throw Error('Current parameters cannot be represented as a settings link.');
 const delta={...full};
 // Remove a key only if reconstruction is exactly equal, including
 // preset dependencies and conditional limits. Iterate to a fixed point.
 let removed;
 do{removed=false;for(const k of Object.keys(delta)){
  const trial={...delta};delete trial[k];
  if(same(apply(trial),full,keys)){delete delta[k];removed=true}
 }}while(removed);
 return delta;
}
// View preferences are intentionally portable; debug, test flags, credentials,
// unrelated query data, and old state are not. Only allow known values.
const viewValues=Object.freeze({
 layout:['native','workbench','plain'],theme:['system','light','dark','contrast'],
 canvas:['kit','match','dark','light'],panel:['auto','left','right','hidden'],
 dock:['auto','left','right'],largeText:['0','1'],
 readingSize:['90','100','120','140','160'],readingMotion:['system','reduce','full']
});
export function settingsURL(href,delta){
 const u=new URL(href),prior=new URLSearchParams(u.search);
 u.username='';u.password='';u.hash='';u.search='';
 for(const [key,values] of Object.entries(viewValues)){
  const value=prior.get(key);
  if(prior.getAll(key).length===1&&values.includes(value)&&(key!=='dock'||u.searchParams.get('panel')==='hidden'))u.searchParams.set(key,value);
 }
 u.searchParams.set('state','1');
 for(const [k,v] of Object.entries(delta))u.searchParams.set('p.'+k,String(v));
 return u.toString();
}
export const longSettingsLink=url=>url.length>2000; // advisory, not a browser limit
const defaultParams=demo=>Object.fromEntries(Object.entries(demo.params).map(([k,p])=>[k,p.value]));
const reserved=new Set(['__proto__','constructor','prototype']);
function putSetting(delta,demo,name,value,allowFormer=false){
 if(reserved.has(name)||Object.hasOwn(delta,name)||(!Object.hasOwn(demo.params,name)&&!(allowFormer&&Object.hasOwn(demo.former??{},name))))throw Error('Unknown or duplicate setting: '+name);
 delta[name]=value;
}
export function readSettings(href,demo,settle){
 const q=new URL(href).searchParams;
 if(!q.has('state'))return null;
 if(q.getAll('state').length!==1||q.get('state')!=='1')throw Error('Unsupported or duplicate settings version.');
 const delta=Object.create(null);
 for(const [key,value] of q)if(key.startsWith('p.'))putSetting(delta,demo,key.slice(2),value);
 return settle(demo,delta,defaultParams(demo));
}
// Match the native name=value / name:value text syntax, but fail before
// mutating the view on unknown or repeated names. Native settling retains its
// rounding and physical/preset limits. Omitted values use fresh defaults.
export function parseSettingsText(text,demo,settle){
 const delta=Object.create(null);
 for(const part of String(text).split(/[,;\n]/).map(s=>s.trim()).filter(Boolean)){
  const [,name,value]=/^([\w-]+)\s*[=:]\s*(.+)$/.exec(part)??[];
  if(!name)throw Error('Settings use name=value, separated by commas or new lines.');
  putSetting(delta,demo,name,value.replace(/^−/,'-').replace(/^"(.*)"$/,'$1'),true);
 }
 const params=settle(demo,delta,defaultParams(demo));
 const normalized=Object.keys(delta).filter(k=>Object.hasOwn(demo.params,k)&&demo.params[k].kind==='range'&&Number(delta[k])!==params[k]);
 return {params,normalized};
}
