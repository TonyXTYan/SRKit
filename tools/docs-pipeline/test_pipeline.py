"""Determinism, prefix serving, safety gates and route contracts."""
from pathlib import Path
from copy import deepcopy
from functools import partial
import hashlib,http.server,json,os,subprocess,threading,tempfile,urllib.request,unittest
from pipeline import build,get_profile,BuildError,normalize_math,render,source_key,sanitize,explicit_ids_outside_fences
from validate import validate

HERE=Path(__file__).resolve().parent
CLONES=Path(os.environ.get('KITDOCS_SOURCE_ROOT',str(HERE.parent/'docs-audit'))).resolve()
CONFIG=json.loads((HERE/'profiles.json').read_text())
def snapshot(d):
 return {p.relative_to(d).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(d.rglob('*')) if p.is_file()}
class QuietServer(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
class Gates(unittest.TestCase):
 def test_privacy_and_unknown(self):
  c=deepcopy(CONFIG);p=deepcopy(c['profiles']['SRKit']);p.update(repository='TonyXTYan/ThermoKit',visibility='private');c['profiles']['ThermoKit']=p
  with self.assertRaisesRegex(BuildError,'Private/unknown'):get_profile('ThermoKit',c)
  with self.assertRaisesRegex(BuildError,'Unknown'):get_profile('NoSuchKit',c)
 def test_pin_prefix_and_paths(self):
  for k,v,why in [('revision','main','immutable'),('published_prefix','/','kit-local'),('repository','Elsewhere/SRKit','Private/unknown')]:
   c=deepcopy(CONFIG);c['profiles']['SRKit'][k]=v
   with self.assertRaisesRegex(BuildError,why):get_profile('SRKit',c)
  for path,route,why in [('docs/x.md','docs/index.html','Duplicate'),('docs/x.md','docs/rust/fake.html','Reserved'),('../secret.md','docs/fake.html','canonical')]:
   c=deepcopy(CONFIG);c['profiles']['SRKit']['pages'][path]=route
   with self.assertRaisesRegex(BuildError,why):get_profile('SRKit',c)
 def test_code_math_and_raw_html(self):
  md='# Test\n\n<a id="legacy"></a>\n\n```html\n<div id="literal"></div>\n<script>bad()</script>\n```\n\n```math\nE = m c^2\n```\n\n<script>bad()</script>\n'
  self.assertEqual(explicit_ids_outside_fences(md),['legacy'])
  doc=render(md);sanitize(doc)
  self.assertTrue(doc.xpath('.//*[@id="legacy"]'));self.assertFalse(doc.xpath('.//*[@id="literal"]'));self.assertIn('id="literal"',doc.xpath('.//pre')[0].text_content());self.assertTrue(doc.xpath('.//*[local-name()="math"]'));self.assertFalse(doc.xpath('.//script'))
 def test_exact_graph_keys(self):
  a=source_key('TonyXTYan/SRKit','a'*40,'docs/a.md','same')
  self.assertNotEqual(a,source_key('TonyXTYan/SRKit','a'*40,'docs/b.md','same'))
  self.assertNotEqual(a,source_key('TonyXTYan/SRKit','b'*40,'docs/a.md','same'))
  self.assertNotEqual(a,source_key('TonyXTYan/GRKit','a'*40,'docs/a.md','same'))
 def test_atomic_and_protected_checkout(self):
  with tempfile.TemporaryDirectory(dir=HERE) as t:
   out=Path(t)/'bad'
   c=deepcopy(CONFIG);c['profiles']['SRKit']['pages']['docs/nonexistent.md']='docs/nonexistent.html'
   with self.assertRaisesRegex(BuildError,'Missing/nonregular pinned source'):build('SRKit',CLONES/'SRKit',out,c)
   self.assertFalse(out.exists())
   out.mkdir();(out/'sentinel').write_text('unchanged')
   with self.assertRaisesRegex(BuildError,'Output must be empty'):build('SRKit',CLONES/'SRKit',out)
   self.assertEqual((out/'sentinel').read_text(),'unchanged')
   with self.assertRaisesRegex(BuildError,'must not touch source clone'):build('SRKit',CLONES/'SRKit',CLONES/'SRKit'/'forbidden')
 def test_refuse_broken_local_or_active_references(self):
  with tempfile.TemporaryDirectory(dir=HERE) as tmp:
   d=Path(tmp);src=d/'source';src.mkdir()
   def git(*args):return subprocess.check_output(['git','-C',str(src),*args],stderr=subprocess.DEVNULL).decode().strip()
   git('init','-q');git('config','user.email','test@example.invalid');git('config','user.name','Fixture');git('remote','add','origin','https://github.com/TonyXTYan/SRKit.git');(src/'docs').mkdir()
   cases=[('[broken](#missing)','Missing fragment'),('[broken](absent.md)','Missing relative source path'),('![external](https://example.invalid/a.png)','External image'),('[unsafe](javascript:bad)','Unapproved link scheme'),('<a id="same"></a>\n\n<a id="same"></a>','Duplicate anchor')]
   for i,(body,why) in enumerate(cases):
    (src/'docs'/'index.md').write_text('# Fixture\n\n'+body+'\n');git('add','docs/index.md');git('commit','-qm',str(i));c=deepcopy(CONFIG);p=c['profiles']['SRKit'];p['revision']=git('rev-parse','HEAD');p['pages']={'docs/index.md':'docs/index.html'};p['generated']={}
    out=d/f'bad-{i}'
    with self.assertRaisesRegex(BuildError,why):build('SRKit',src,out,c)
    self.assertFalse(out.exists())
 def fixture(self,tmp,body,svg=None):
  d=Path(tmp);src=d/'source';src.mkdir()
  def git(*args):return subprocess.check_output(['git','-C',str(src),*args],stderr=subprocess.DEVNULL).decode().strip()
  git('init','-q');git('config','user.email','test@example.invalid');git('config','user.name','Fixture');git('remote','add','origin','https://github.com/TonyXTYan/GRKit.git');(src/'docs').mkdir()
  (src/'README.md').write_text('# Fixture\n\n'+body+'\n');(src/'index.html').write_text('<html>Native</html>')
  if svg is not None:(src/'docs/a.svg').write_text(svg)
  git('add','.');git('commit','-qm','fixture')
  c=deepcopy(CONFIG);p=c['profiles']['GRKit'];p['revision']=git('rev-parse','HEAD');p['pages']={'README.md':'docs/index.html'};p['generated']={}
  return src,d/'out',c
 def test_literal_ids_and_nested_math(self):
  md='''Literal `<a id="inline"></a>` and literal ``$`x^2`$``.

    <a id="indented"></a>

> ```html
> <a id="quoted"></a>
> ```

<h2 id="same">Explicit</h2>

## Same

- item

  ```math
  E = m c^2
  ```
'''
  self.assertEqual(explicit_ids_outside_fences(md),['same'])
  doc=render(md);sanitize(doc)
  self.assertEqual(doc.xpath('.//h2/@id'),['same','same-2'])
  self.assertIn('$`x^2`$',doc.xpath('.//p/code')[1].text_content())
  self.assertTrue(doc.xpath('.//li//*[local-name()="math"]'))
  self.assertTrue(any('id="quoted"' in x.text_content() for x in doc.xpath('.//pre')))
 def test_remote_resource_variants_and_svg(self):
  safe='<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'
  cases=[
   ('<img src="docs/a.svg" srcset="https://example.invalid/a.png 2x">',safe,'Unsupported HTML attribute'),
   ('<video poster="https://example.invalid/a.png"></video>',safe,'Unsupported active'),
   ('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.invalid/a.png"/></svg>',safe,'Unsupported active'),
   ('![figure](docs/a.svg)','<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.invalid/a.png"/></svg>','Unsupported active'),
   ('[figure](docs/a.svg)','<svg xmlns="http://www.w3.org/2000/svg"><style>@import "https://example.invalid/x";</style></svg>','Unsupported SVG CSS'),
  ]
  for md,svg,error in cases:
   with self.subTest(md=md,svg=svg),tempfile.TemporaryDirectory() as tmp:
    src,out,c=self.fixture(tmp,md,svg)
    with self.assertRaisesRegex(BuildError,error):build('GRKit',src,out,c)
    self.assertFalse(out.exists())
 def test_query_retention_and_exact_provenance(self):
  with tempfile.TemporaryDirectory() as tmp:
   src,out,c=self.fixture(tmp,'[native](index.html?mode=demo#nav) and ![figure](docs/a.svg?size=2)','<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')
   build('GRKit',src,out,c);validate('GRKit',src,out,c)
   body=(out/'docs/index.html').read_text()
   self.assertIn('../index.html?mode=demo#nav',body);self.assertIn('a.svg?size=2',body)
   m=out/'docs/agent-index.json';original=m.read_bytes()
   corrupting=[
    lambda d:d.update(repository='Elsewhere/Unrelated'),
    lambda d:d['pages'][0].update(source_blob='deadbeef'),
    lambda d:d['pages'][0]['sections'][0].update(heading='Not actual',route='/GRKit/fake#fixture'),
    lambda d:d.update(files=[]),
    lambda d:d['pages'][0].update(links=[]),
   ]
   for corrupt in corrupting:
    d=json.loads(original);corrupt(d);m.write_text(json.dumps(d))
    with self.assertRaises(AssertionError):validate('GRKit',src,out,c)
   m.write_bytes(original);(out/'unlisted.html').write_text('extra')
   with self.assertRaisesRegex(AssertionError,'inventory'):validate('GRKit',src,out,c)
 def test_mutable_repo_links_and_agent_index(self):
  with tempfile.TemporaryDirectory() as tmp:
   src,out,c=self.fixture(tmp,'[self](https://github.com/tonyxtyan/grkit/blob/main/README.md?plain=1#fixture) [missing](https://github.com/TonyXTYan/GRKit/blob/main/not-present.md) [tree](https://github.com/TonyXTYan/GRKit/tree/main/docs)', '<svg xmlns="http://www.w3.org/2000/svg"/>')
   build('GRKit',src,out,c);validate('GRKit',src,out,c)
   rev=c['profiles']['GRKit']['revision'];b=(out/'docs/index.html').read_text()
   self.assertIn('/blob/'+rev+'/README.md?plain=1#fixture',b)
   self.assertIn('/tree/'+rev+'/docs',b)
   self.assertIn('target not verified at this pinned revision',b)
   self.assertIn('href="agent-index.json">Agent index</a>',b)
 def test_documentation_shell_and_search(self):
  with tempfile.TemporaryDirectory() as tmp:
   src,out,c=self.fixture(tmp,'## Searchable heading\n\nUnique corpus phrase and `literal code`.\n\n<script>bad()</script>')
   build('GRKit',src,out,c);validate('GRKit',src,out,c)
   from lxml import html
   doc=html.parse(str(out/'docs/index.html'))
   self.assertEqual(doc.xpath('//nav//a[@aria-current="page"]/text()'),['Overview'])
   self.assertTrue(doc.xpath('//form[@role="search"]//input[@type="search"]'))
   self.assertEqual(doc.xpath('//script/@src'),['pipeline.js'])
   self.assertFalse(doc.xpath('//article//script'))
   self.assertTrue(doc.xpath('//footer//a[@href="https://github.com/TonyXTYan/GRKit/issues"]'))
   self.assertTrue(doc.xpath('//header//a[text()="GRKit showcase"]'))
   self.assertTrue(doc.xpath('//footer//a[text()="GRKit showcase"]'))
   self.assertEqual(set(doc.xpath('//*[@role="dialog"]//input[@name="layout"]/@value')),{'modern','academic','classic'})
   self.assertEqual(set(doc.xpath('//*[@role="dialog"]//input[@name="theme"]/@value')),{'system','light','dark','contrast'})
   self.assertEqual(set(doc.xpath('//*[@role="dialog"]//input[@name="size"]/@value')),{'90','100','120','140','160'})
   self.assertEqual(set(doc.xpath('//*[@role="dialog"]//input[@name="motion"]/@value')),{'system','reduce','full'})
   self.assertFalse(doc.xpath('//*[@role="dialog"]//input[@name="large"]'))
   rows=json.loads((out/'docs/search-index.json').read_text())
   self.assertEqual(rows[0]['route'],'index.html')
   self.assertIn('Unique corpus phrase',rows[0]['text'])
   self.assertTrue(any(x['anchor']=='searchable-heading' for x in rows[0]['sections']))
   (out/'docs/pipeline.js').write_text('alert(1)')
   with self.assertRaisesRegex(AssertionError,'artifact differs'):validate('GRKit',src,out,c)
 def test_reading_preference_migration_and_motion(self):
  # Execute the actual compiler-owned browser script in Node with a deliberately
  # minimal DOM/event harness (no runtime libraries, external pages or writes).
  # Browser visual/popover geometry remains a separate manual test.
  script=r"""
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(process.argv[1],'utf8');
function make(saved,query,osReduced=false){
  const events=[],handlers={},media={},writes=[],rewrites=[],frames=[];
  function element(extra={}){
    const obj={events:{},style:{setProperty(){}},hidden:false,classList:{contains(){return false}},getBoundingClientRect(){return {top:0,bottom:50,right:500}},addEventListener(k,f){this.events[k]=f},querySelector(){return null},querySelectorAll(){return []},setAttribute(){},removeAttribute(){},hasAttribute(){return false},...extra};
    return obj;
  }
  const radios=[];
  for(const [name,vals] of Object.entries({layout:['modern','academic','classic'],theme:['system','light','dark','contrast'],size:['90','100','120','140','160'],motion:['system','reduce','full']}))
    for(const value of vals)radios.push(element({name,value,checked:false}));
  const done=element(),reset=element(),vf=element(),input=element({value:''}),status=element(),results=element(),index=element(),sidebar=element();
  const view=element({querySelectorAll(){return radios},querySelector(name){return {'.view-done':done,'.view-reset':reset,form:vf}[name]||null}});
  const form=element({querySelector(name){return {input,'.search-status':status,'.search-results':results}[name]||null}});
  const open=element(),header=element();
  const heading=element({id:'intro',isConnected:true,focused:false,focus(){this.focused=true}});
  const same=element({href:'https://example.invalid/SRKit/docs/labs.html?large=1&mode=test#twins'});
  const section=element({href:'https://example.invalid/SRKit/docs/index.html#intro',classList:{contains(c){return c==='section-link'}}});
  const native=element({href:'https://example.invalid/SRKit/docs/rust/index.html?native=1',hasAttribute(name){return name==='data-native-route'}});
  const lab=element({href:'https://example.invalid/SRKit/lab/twins/index.html'});
  const cross=element({href:'https://example.invalid/GRKit/docs/index.html'});
  const html=element({dataset:{},clientWidth:1200,scrollHeight:1500});
  const document={currentScript:{src:'https://example.invalid/SRKit/docs/pipeline.js'},documentElement:html,
    addEventListener(k,f){handlers[k]=f},dispatchEvent(e){events.push(e)},
    querySelector(name){return ({'.view-dialog':view,'.view-open':open,'.site-header':header,'.docs-search':form,'.index-panel':index,'.sidebar nav':sidebar})[name]||null},
    querySelectorAll(name){return name==='a[href]'?[same,section,native,lab,cross]:name==='.section-link'?[section]:[]},getElementById(id){return id==='intro'?heading:null}};
  const context={URL,URLSearchParams,document,location:new URL('https://example.invalid/SRKit/docs/index.html'+query),innerHeight:900,scrollY:0,
    localStorage:{getItem(k){assert.equal(k,'physics-doc-reading-v1');return JSON.stringify(saved)},setItem(k,v){assert.equal(k,'physics-doc-reading-v1');writes.push(JSON.parse(v))}},
    history:{replaceState(_a,_b,url){context.location=new URL(url);rewrites.push(context.location)}},
    matchMedia(q){return media[q]={matches:q.includes('reduced-motion')&&osReduced,addEventListener(k,f){this.change=f}}},
    CustomEvent:class {constructor(type,o){this.type=type;this.detail=o.detail}},addEventListener(){},requestAnimationFrame(f){frames.push(f);return 1},cancelAnimationFrame(){},setTimeout,clearTimeout};
  vm.runInNewContext(code,context);handlers.DOMContentLoaded();
  const change=(name,value)=>view.events.change({target:{name,value}});
  return {html,media,events,writes,rewrites,same,section,native,lab,cross,radios,reset,change,heading,index,frames};
}
let f=make({layout:'academic',theme:'dark',large:true,other:'keep'},'?large=1&unrelated=ok#intro',true);
assert.deepEqual({...f.html.dataset},{layout:'academic',theme:'dark',fontSize:'120',motion:'reduce'});
let u=new URL(f.same.href);assert.equal(u.searchParams.get('size'),'120');assert.equal(u.searchParams.get('motion'),'system');assert.equal(u.searchParams.has('large'),false);assert.equal(u.searchParams.get('mode'),'test');assert.equal(u.hash,'#twins');
assert.equal(f.rewrites.at(-1).searchParams.get('unrelated'),'ok');assert.equal(f.rewrites.at(-1).hash,'#intro');
assert.equal(f.section.href,'https://example.invalid/SRKit/docs/index.html#intro');
assert.equal(f.native.href,'https://example.invalid/SRKit/docs/rust/index.html?native=1');
assert.equal(f.lab.href,'https://example.invalid/SRKit/lab/twins/index.html');
assert.equal(f.cross.href,'https://example.invalid/GRKit/docs/index.html');
assert.equal(f.radios.find(r=>r.name==='size'&&r.checked).value,'120');
f.media['(max-width: 800px)'].matches=true;f.index.open=true;
f.section.events.click({button:0,metaKey:true});assert.equal(f.index.open,true);assert.equal(f.heading.focused,false);
f.section.events.click({button:0});assert.equal(f.index.open,false);f.frames.splice(0).forEach(fn=>fn());assert.equal(f.heading.focused,true);

f.change('size','140');assert.equal(f.html.dataset.fontSize,'140');assert.equal(f.writes.at(-1).size,'140');assert.equal(f.writes.at(-1).other,'keep');assert.equal('large'in f.writes.at(-1),false);
f.change('motion','full');assert.equal(f.html.dataset.motion,'full');assert.equal(f.writes.at(-1).motion,'full');
f.media['(prefers-reduced-motion: reduce)'].matches=false;f.media['(prefers-reduced-motion: reduce)'].change();assert.equal(f.html.dataset.motion,'full');
f.change('motion','system');assert.equal(f.html.dataset.motion,'full');
f.media['(prefers-reduced-motion: reduce)'].matches=true;f.media['(prefers-reduced-motion: reduce)'].change();assert.equal(f.html.dataset.motion,'reduce');assert.equal(f.events.at(-1).detail.resolvedMotion,'reduce');
f.reset.events.click();assert.deepEqual({...f.html.dataset},{layout:'modern',theme:'light',fontSize:'100',motion:'reduce'});assert.equal(f.writes.at(-1).motion,'system');
f=make({size:'90',large:true,motion:'reduce'},'?size=160&large=0&motion=full',true);assert.equal(f.html.dataset.fontSize,'160');assert.equal(f.html.dataset.motion,'full');
f=make({size:'140',motion:'reduce'},'?large=0');assert.equal(f.html.dataset.fontSize,'100');assert.equal(f.html.dataset.motion,'reduce');
f=make({size:'bad',large:false,motion:'bogus',layout:'bad',theme:'bad'},'?size=99&motion=bad');assert.deepEqual({...f.html.dataset},{layout:'modern',theme:'light',fontSize:'100',motion:'full'});
for(const size of ['90','100','120','140','160']){f.change('size',size);assert.equal(f.html.dataset.fontSize,size)}
console.log('validated migration, all font sizes, system motion, override/reset, same-kit links and native exclusions');
"""
  result=subprocess.run(['node','-e',script,str(HERE/'pipeline.js')],capture_output=True,text=True)
  self.assertEqual(result.returncode,0,result.stderr)
  self.assertIn('validated migration',result.stdout)
 def test_shared_theme_rail_contract(self):
  # Guard the exact specificity collision that made the Academic sticky header
  # transparent. Header surfaces must not share the ID-bearing reset rule.
  import re
  css=(HERE/'documentation-theme.css').read_text()
  reset=re.search(r'html\[data-layout=academic\]\s*:is\(([^{}]+)\)\s*\{\s*background:transparent;box-shadow:none;border-radius:0',css)
  self.assertIsNotNone(reset)
  self.assertNotIn('header',reset.group(1).split(','))
  self.assertNotIn('.site-header',reset.group(1).split(','))
  self.assertIn('html[data-layout=academic] :is(.site-header,header){background:var(--doc-paper)',css)
  self.assertIn('padding-inline:var(--doc-rail-inset)',css)
  self.assertIn('outline-offset:-2px',css)
  self.assertIn('padding-inline:var(--doc-link-start,.3em) .3em',css)
  self.assertIn('.side .page-sections .h3{--doc-link-start:.95em}',css)
  self.assertIn('.side .page-sections .h4{--doc-link-start:1.6em}',css)
  self.assertIn('min(32vw,360px,max(195px,calc(235px * var(--doc-scale))))',css)
  self.assertIn('min(32vw,360px,max(210px,calc(280px * var(--doc-scale))))',css)
  self.assertIn('html:is([data-layout=academic],[data-layout=modern]):has(.layout .side){scroll-padding-top',css)
 def test_latex_typesetting_and_local_font(self):
  with tempfile.TemporaryDirectory() as tmp:
   body=r"""## Dispersion and $x^2$

Inline $\frac{\alpha}{\beta}$, with $\omega^2$.

$$
\gamma=\frac{1}{\sqrt{1-v^2/c^2}}
$$

```math
\begin{pmatrix}1&2\\3&4\end{pmatrix}
```

Literal `$not_math$`.
"""
   src,out,c=self.fixture(tmp,body);build('GRKit',src,out,c);m=validate('GRKit',src,out,c)
   from lxml import html
   doc=html.parse(str(out/'docs/index.html'))
   self.assertEqual(m['pages'][0]['mathml_count'],5)
   self.assertEqual(len(doc.xpath('//math')),5)
   self.assertEqual(len(doc.xpath('//mfrac')),2)
   self.assertTrue(doc.xpath('//mtable'))
   self.assertTrue(doc.xpath('//annotation[@encoding="application/x-tex"]'))
   self.assertTrue(any(x.xpath('./math') and x.text_content().endswith((',', '.')) for x in doc.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," math-tail ")]')))
   self.assertNotIn('x^2', next(s['heading'] for s in m['pages'][0]['sections'] if 'Dispersion' in s['heading']))
   self.assertIn('$not_math$',doc.xpath('//article//code')[0].text_content())
   self.assertEqual(len(m['text_font_assets']),10)
   self.assertTrue((out/'docs/fonts/cmu/cmu-serif-latin-500-normal.woff2').is_file())
   self.assertTrue((out/'docs/fonts/cmu-sans/cmu-sans-serif-latin-500-normal.woff2').is_file())
   self.assertIn('--doc-paper:#ffffff',(out/'docs/documentation-theme.css').read_text())
   self.assertEqual(len(m['math_font_assets']),5)
   self.assertTrue((out/'docs/fonts/lm-math/latinmodern-math.otf').is_file())
   self.assertIn('url("fonts/lm-math/latinmodern-math.otf")',(out/'docs/pipeline.css').read_text())
 def test_standalone_private_subprefix(self):
  with tempfile.TemporaryDirectory(dir=HERE) as tmp:
   d=Path(tmp)/'SRKit'
   build('SRKit',CLONES/'SRKit',d,mount_prefix='/docs-pipeline/SRKit/',preview_native_links=True)
   m=validate('SRKit',CLONES/'SRKit',d)
   self.assertEqual(m['prefix'],'/docs-pipeline/SRKit/')
   self.assertTrue(all(p['human_route'].startswith(m['prefix']) for p in m['pages']))
   self.assertTrue(all(x['preview_link']=='external-live' for x in m['native_dependencies']))
   self.assertIn('https://tonyxtyan.github.io/SRKit/docs/js/index.html',(d/'docs/index.html').read_text())
 def test_exact_clean_builds_and_prefixes(self):
  with tempfile.TemporaryDirectory(dir=HERE) as tmp:
   t=Path(tmp);a=t/'a';b=t/'b'
   for kit in ('SRKit','GRKit'):
    build(kit,CLONES/kit,a/kit);build(kit,CLONES/kit,b/kit)
    self.assertEqual(snapshot(a/kit),snapshot(b/kit),kit+' not deterministic')
    manifest=validate(kit,CLONES/kit,a/kit)
    from lxml import html
    entries=[p for p in manifest['pages'] if p['source_path']=='docs/labs.md']
    index=next(p for p in entries if not p['source_anchor'])
    chapters=[p for p in entries if p['source_anchor']]
    self.assertEqual(len(chapters),25 if kit=='SRKit' else 9)
    self.assertEqual(len(index['anchor_aliases']),sum(len(p['anchors']) for p in chapters))
    self.assertEqual(len({p['key'] for p in entries}),len(entries))
    raw=a/kit/index['source_route'].removeprefix(manifest['prefix'])
    original=render(raw.read_text());sanitize(original)
    self.assertEqual(sum(p['mathml_count'] for p in entries),len(original.xpath('.//math')))
    # Original code blocks and every scientific formula remain exactly once.
    def tree(p):return html.parse(str(a/kit/p['human_route'].removeprefix(manifest['prefix'])))
    self.assertEqual(sorted(x.text_content() for p in entries for x in tree(p).xpath('//article//pre')),sorted(x.text_content() for x in original.xpath('.//pre')))
    self.assertEqual(sorted(x.text_content() for p in entries for x in tree(p).xpath('//article//math/semantics/annotation')),sorted(x.text_content() for x in original.xpath('.//math/semantics/annotation')))
    legacy=tree(index)
    self.assertTrue(set(index['anchor_aliases'])<=set(legacy.xpath('//article//*[@id]/@id')))
    self.assertTrue(all(legacy.xpath('//article//a[contains(@href,$route)]',route=p['source_anchor']+'.html') for p in chapters))
    self.assertEqual(sum(bool(tree(p).xpath('//article//a[text()="Open lab"]')) for p in chapters),22 if kit=='SRKit' else 6)
    search=json.loads((a/kit/'docs/search-index.json').read_text())
    self.assertTrue(all(any(r['route']==p['human_route'].removeprefix(manifest['prefix']+'docs/') and r['title']==p['title'] for r in search) for p in chapters))
    for p in chapters:
     doc=tree(p)
     self.assertEqual(len(doc.xpath('//article/h1')),1)
     self.assertEqual(len(doc.xpath('//nav//a[@aria-current="page"]')),1)
     self.assertTrue(doc.xpath('//nav//details[@open and contains(@class,"chapter-branch")]'))
   # HTTP through actual prefixed entry point; no hosted/production server.
   server=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(a)))
   worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
   try:
    for kit in ('SRKit','GRKit'):
     prefix=f'http://127.0.0.1:{server.server_address[1]}/{kit}/'
     for name in ('docs/index.html','docs/labs.html','docs/agent-index.json', 'docs/labs/twins.html' if kit=='SRKit' else 'docs/labs/black-hole-orbits.html'):
      with urllib.request.urlopen(prefix+name,timeout=8) as resp:
       self.assertEqual(resp.status,200);self.assertGreater(len(resp.read()),100)
    print('actual HTTP entry points: /SRKit/docs/ and /GRKit/docs/, lab guide and manifest OK')
   finally:server.shutdown();server.server_close();worker.join()
if __name__=='__main__':unittest.main(verbosity=2)
