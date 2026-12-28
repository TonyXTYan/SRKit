"""Independent artifact validation, with kit-prefix-aware link resolution."""
from pathlib import Path
from urllib.parse import urlsplit,urljoin,unquote
from lxml import html
from collections import Counter
import argparse, hashlib, json, re, tempfile
from pipeline import get_profile,source_records,source_key,explicit_ids_outside_fences,BuildError,build
def check(c,m):
 if not c:raise AssertionError(m)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def validate(kit,root,out,config=None):
 out=Path(out).resolve();profile=get_profile(kit,config)
 check(not any(p.is_symlink() for p in out.rglob('*')),'symlink in artifact')
 manifest=json.loads((out/'docs/agent-index.json').read_text());prefix=manifest['prefix']
 check(manifest['kit']==kit and manifest['repository']==profile['repository'],'manifest kit/repository identity')
 check(manifest['native_prefix']==profile['published_prefix'] and re.fullmatch(r'/(?:[A-Za-z0-9_-]+/)*'+re.escape(kit)+r'/',prefix),'invalid mount prefix')
 check(manifest['revision']==profile['revision'] and manifest['visibility']=='public','manifest pin/privacy')
 # Rebuild from immutable source into a fresh directory before trusting any
 # manifest-supplied path, digest, source key, edge, or generated input list.
 # This checks the exact inventory (including extras), generator bytes and
 # claim metadata. Structural checks below independently validate links/IDs.
 check(type(manifest['preview_native_links']) is bool,'invalid preview-link mode')
 with tempfile.TemporaryDirectory(prefix='kitdocs-validate-') as tmp:
  expected=Path(tmp)/'site'
  build(kit,Path(root),expected,config,mount_prefix=prefix,preview_native_links=manifest['preview_native_links'])
  actual_files={p.relative_to(out).as_posix():sha(p) for p in out.rglob('*') if p.is_file()}
  expected_files={p.relative_to(expected).as_posix():sha(p) for p in expected.rglob('*') if p.is_file()}
  check(actual_files.keys()==expected_files.keys(),'artifact inventory mismatch')
  for name in sorted(expected_files):
   check(actual_files[name]==expected_files[name],'artifact differs from exact pinned rebuild: '+name)
 meta,read=source_records(Path(root),profile)
 docs={p.relative_to(out).as_posix():html.parse(str(p)) for p in out.rglob('*.html')}
 anchors={k:set(v.xpath('//*[@id]/@id')) for k,v in docs.items()}
 for path,doc in docs.items():check(len(anchors[path])==len(doc.xpath('//*[@id]/@id')),'duplicate id '+path)
 local=external=figures=math=code=edges=0
 deps={d['route'] for d in manifest['native_dependencies']}
 check(deps<=set(profile['native_link_targets']),'unexpected delegated dependencies')
 check((out/'docs/pipeline.css').read_bytes()==(Path(__file__).parent/'pipeline.css').read_bytes() and sha(out/'docs/pipeline.css')==manifest['stylesheet_sha256'],'editable stylesheet drift')
 check(sha(out/'docs/pipeline.js')==manifest['navigation_script_sha256'] and (out/'docs/pipeline.js').read_bytes()==(Path(__file__).parent/'pipeline.js').read_bytes(),'trusted navigation script drift')
 check(sha(out/'docs/search-index.json')==manifest['search_index_sha256'],'search index drift')
 check((out/'docs/documentation-theme.css').read_bytes()==(Path(__file__).parent/'documentation-theme.css').read_bytes() and sha(out/'docs/documentation-theme.css')==manifest['theme_stylesheet_sha256'],'documentation theme stylesheet drift')
 check(len(manifest['text_font_assets'])==10,'reading font bundle inventory')
 for f in manifest['text_font_assets']:
  path=out/f['route'];check(path.is_file() and sha(path)==f['sha256'],'reading font hash drift')
 check(len(manifest['math_font_assets'])==5,'math font bundle inventory')
 for f in manifest['math_font_assets']:
  path=out/f['route'];check(path.is_file() and sha(path)==f['sha256'],'math font hash drift')
 keys=set();page_keys=set()
 for f in manifest['files']:
  p=out/f['route'];check(p.is_file() and sha(p)==f['sha256'],'file hash mismatch '+f['route'])
  if not f['generated']:check(p.read_bytes()==read(f['path']) and f['git_blob']==meta[f['path']][2],'source bytes changed '+f['path'])
 for p in manifest['pages']:
  route=p['human_route'].removeprefix(prefix);raw=p['source_route'].removeprefix(prefix)
  check(route in docs and sha(out/raw)==p['source_sha256'] and sha(out/route)==p['html_sha256'],'page route/source/rendered hash '+route)
  if not p['generated']:check((out/raw).read_bytes()==read(p['source_path']),'canonical markdown changed')
  else:
   for inp in p['generated']['inputs']:
    check(hashlib.sha256(read(inp['path'])).hexdigest()==inp['sha256'],'generated API input changed')
  check(p['mathml_count']==len(docs[route].xpath('//*[local-name()="math"]')),'MathML count drift')
  check(set(p['explicit_anchors'])<=anchors[route],'missing explicit anchor')
  check(set(p['anchors'])==anchors[route],'anchor index drift')
  key=source_key(profile['repository'],profile['revision'],p['source_path'],p.get('source_anchor',''))
  check(key==p['key'] and key not in page_keys,'duplicate or wrong page identity')
  page_keys.add(key);keys.add(key)
  for a in p['anchors']:
   if a not in p.get('anchor_aliases',{}):keys.add(source_key(profile['repository'],profile['revision'],p['source_path'],a))
  for a,target in p.get('anchor_aliases',{}).items():
   target=urlsplit(target);dest=target.path.removeprefix(prefix)
   check(a in anchors[route] and dest!=route and dest in anchors and unquote(target.fragment) in anchors[dest],'unresolved chapter alias '+a)
  for s in p['sections']:
   check(s['key']==source_key(profile['repository'],profile['revision'],p['source_path'],s['anchor']) and s['source_sha256']==p['source_sha256'],'heading identity mismatch')
   check(s['route'].startswith(prefix) and s['anchor'] in anchors[route],'heading route mismatch')
 search=json.loads((out/'docs/search-index.json').read_text());check(len(search)==len(manifest['pages']),'search page inventory')
 for row in search:
  route='docs/'+row['route'];check(route in anchors,'unresolved search route')
  check(all(x['anchor'] in anchors[route] for x in row['sections']),'unresolved search anchor')
 for p in manifest['pages']:
  for link in p['links']:
   if link['kind'] in ('human-document','local-anchor'):
    check(link['target_key'] in keys,'unresolved typed graph edge');edges+=1
  # A link to an external theorem is reference-only, never a claim match.
  check(all(l.get('kind')!='proof-verified' for l in p['links']),'inferred proof join')
 for route,doc in docs.items():
  math+=len(doc.xpath('//*[local-name()="math"]'));code+=len(doc.xpath('//pre'))
  scripts=doc.xpath('//script');check(len(scripts)==1 and scripts[0].get('src') and not scripts[0].text and not doc.xpath('//article//script|//iframe|//object|//embed'),'untrusted authored active content')
  check(urlsplit(urljoin('https://fixture.invalid'+prefix+route,scripts[0].get('src'))).path==prefix+'docs/pipeline.js','unexpected script')
  check(len(doc.xpath('//nav[@aria-label="Documentation"]//a[@aria-current="page"]'))==1,'missing current sidebar page')
  check(not doc.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," page-toc ")]'),'obsolete right rail')
  check(all(a.get('href','').startswith('#') for a in doc.xpath('//nav//a[contains(concat(" ",normalize-space(@class)," ")," section-link ")]')),'current section link outside single rail')
  check(len(doc.xpath('//form[@role="search"]//input[@type="search"]'))==1,'missing documentation search')
  check(len(doc.xpath('//*[@role="dialog" and @aria-label="Documentation view"]'))==1,'missing documentation View')
  check(len(doc.xpath('//button[@aria-expanded="false" and @aria-haspopup="dialog"]'))==1,'missing expanded-state trigger')
  check(set(doc.xpath('//*[@role="dialog"]//input[@name="layout"]/@value'))=={'modern','academic','classic'},'missing layout choices')
  check(set(doc.xpath('//*[@role="dialog"]//input[@name="theme"]/@value'))=={'system','light','dark','contrast'},'missing appearance choices')
  check(set(doc.xpath('//*[@role="dialog"]//input[@name="size" and @type="radio"]/@value'))=={'90','100','120','140','160'},'missing font-size choices')
  check(set(doc.xpath('//*[@role="dialog"]//input[@name="motion" and @type="radio"]/@value'))=={'system','reduce','full'},'missing motion choices')
  check(not doc.xpath('//*[@role="dialog"]//input[@name="large"]'),'obsolete larger-text control')
  check(doc.xpath('//header//a[normalize-space(text())=$label]',label=kit+' showcase') and doc.xpath('//footer//a[normalize-space(text())=$label]',label=kit+' showcase'),'missing kit-specific showcase link')
  check(doc.xpath('//footer//a[@href=$u]',u='https://github.com/'+profile['repository']),'missing repository footer link')
  for el in doc.xpath('//*[@href]|//*[@src]'):
   val=el.get('href') or el.get('src');u=urlsplit(val)
   if u.scheme or u.netloc:
    check(u.scheme in ('http','https','mailto') and el.tag!='img','external runtime asset or scheme')
    external+=1;continue
   local+=1
   target=urlsplit(urljoin('https://fixture.invalid'+prefix+route,val))
   check(target.path.startswith(prefix),'link escapes kit prefix '+val)
   dest=unquote(target.path[len(prefix):]);destfile=out/dest
   if destfile.is_dir():dest+='index.html';destfile=out/dest
   if dest in deps:
    check(el.tag!='img','delegated native image');continue
   check(destfile.is_file(),'missing local '+dest+' from '+route)
   if target.fragment and dest in anchors:
    check(unquote(target.fragment) in anchors[dest],'missing local anchor '+dest+'#'+target.fragment)
   if el.tag=='img':figures+=1
 for preserved in profile['preserve_native']:
  check(not (out/preserved).exists(),'native builder output unexpectedly overwritten')
 special=None
 if kit=='SRKit':
  rd='docs/labs.html';raw=read('docs/labs.md').decode();literal=re.findall(r'\bid=["\']([^"\']+)["\']',raw)
  explicit=explicit_ids_outside_fences(raw);link_targets=[x[3:-1] for x in re.findall(r'\]\(#[^)]+\)',raw)]
  check(len(explicit)==25 and len(literal)==26,'unexpected source anchor contract')
  check(len(link_targets)==26 and len(set(link_targets))==25,'unexpected linked source anchors')
  check(set(link_targets)==set(explicit) and set(explicit)<=anchors[rd],'legacy lab anchor loss')
  check('lab' not in anchors[rd] and any('id="lab"' in x.text_content() for x in docs['docs/labs/use-one.html'].xpath('//pre')),'escaped literal code ID was not preserved')
  special={'unique_linked_lab_anchors':len(set(link_targets)),'linked_lab_anchor_occurrences':len(link_targets),'real_explicit_ids':len(explicit),'textual_ids_including_code':len(literal)}
 print(json.dumps(dict(kit=kit,pages=len(docs),local_links=local,external_links=external,mathml=math,code_blocks=code,figures=figures,typed_local_edges=edges,native_delegated=sorted(deps),lab_anchor_contract=special),sort_keys=True))
 return manifest
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--kit',required=True);a.add_argument('--repo',required=True);a.add_argument('--out',required=True);x=a.parse_args();validate(x.kit,x.repo,x.out)
