"""Deterministic, public-only Markdown projection pilot. Native builders untouched."""
from __future__ import annotations
import argparse, fnmatch, hashlib, html as esc, json, os, pathlib, posixpath, re, shutil, subprocess, sys, tempfile
from collections import Counter
from urllib.parse import quote, unquote, urlsplit, urljoin
from lxml import html, etree, __version__ as lxml_version

HERE=pathlib.Path(__file__).resolve().parent
PROFILE=HERE/'profiles.json'
VERSION='kitdocs-pilot/2'
PUBLIC_ALLOWED={'SRKit':'TonyXTYan/SRKit','GRKit':'TonyXTYan/GRKit'}
ENV={**os.environ,'GIT_NO_LAZY_FETCH':'1','GIT_NO_REPLACE_OBJECTS':'1','GIT_TERMINAL_PROMPT':'0','LC_ALL':'C.UTF-8','PYTHONHASHSEED':'0'}
SETTINGS=dict(schema_version=1,renderer=VERSION,proof_policy='No inferred graph joins; exact paths, anchors and revision only. Formal references are not proofs of executable code.')
class BuildError(RuntimeError):pass
def require(cond,msg):
 if not cond: raise BuildError(msg)
def digest(data:bytes)->str:return hashlib.sha256(data).hexdigest()
def dump(path,data):
 path.parent.mkdir(parents=True,exist_ok=True)
 path.write_text(json.dumps(data,ensure_ascii=False,sort_keys=True,indent=2)+'\n',encoding='utf-8')
def run(args,**kw):
 p=subprocess.run(args,capture_output=True,env=ENV,**kw)
 if p.returncode:raise BuildError('Command failed: '+str(args[0])+' '+p.stderr.decode(errors='replace')[:500])
 return p.stdout
def git(root,*args):return run(['git','-C',str(root),*args])
def cleanpath(s):
 require(bool(s) and '\\' not in s and not s.startswith('/') and '\0' not in s,'Not a relative source path: '+s)
 p=posixpath.normpath(s)
 require(p!='.' and not p.startswith('../') and p!='..' and p==s,'Path must be canonical: '+s)
 return p
def safe_under(root,path):
 return root/cleanpath(path)
def source_url(repo,rev,path,kind='blob',frag=''):
 return f'https://github.com/{repo}/{kind}/{rev}/{quote(path,safe="/")}' + ('#'+quote(frag,safe='-_.') if frag else '')
def source_key(repo,rev,path,anchor=''):
 return f"{repo}@{rev}:{quote(path,safe='/-._')}"+('#'+quote(anchor,safe='-_.') if anchor else '')
def relative(from_route,to_route):
 return posixpath.relpath(to_route,posixpath.dirname(from_route) or '.')
def write(path,data):
 path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data)

def get_profile(name,config=None):
 config=json.loads(PROFILE.read_text()) if config is None else config
 require(config.get('schema_version')==1,'Unsupported profile schema')
 p=config.get('profiles',{}).get(name)
 require(p is not None,'Unknown or unapproved kit: '+name)
 require(name in PUBLIC_ALLOWED and p.get('repository')==PUBLIC_ALLOWED[name] and p.get('visibility')=='public','Private/unknown kit denied in public pipeline')
 require(re.fullmatch('[0-9a-f]{40}',p['revision']) is not None,'Require immutable full commit SHA')
 prefix=p['published_prefix']
 require(prefix==f'/{name}/','Prefix must be kit-local, not root or another kit')
 routes=list(p['pages'].values())+[x['route'] for x in p['generated'].values()]
 for x in list(p['pages'])+routes:cleanpath(x)
 require(len(routes)==len(set(routes)),'Duplicate generated human routes')
 for r in routes:
  require(r.startswith('docs/') and r.endswith('.html'),'HTML routes must remain under docs/: '+r)
  require(not any(r==n or (n.endswith('/') and r.startswith(n)) for n in p['preserve_native']),'Reserved native route: '+r)
 for source,spec in p.get('split_chapters',{}).items():
  cleanpath(source);base=spec['route_prefix']
  require(base.startswith('docs/') and base.endswith('/') and cleanpath(base.rstrip('/'))==base.rstrip('/'),'Unsafe chapter route prefix')
  require(spec['levels'] and all(type(x) is int and 2<=x<=6 for x in spec['levels']),'Invalid chapter heading levels')
 for anchor,route in p.get('lab_routes',{}).items():
  require(bool(re.fullmatch(r'[a-zA-Z0-9_-]+',anchor)) and bool(re.fullmatch(r'lab/[a-zA-Z0-9_-]+/index.html',route)) and route in p['native_link_targets'],'Invalid native lab route')
 return p

def normalize_math(md):
 # Pandoc GFM already supports GitHub math fences and $`math`$ syntax.
 # Do not rewrite bytes inside literal code or container blocks.
 return md

def markdown_ast(md):
 p=subprocess.run(['pandoc','-f','gfm+tex_math_dollars','-t','json'],input=md.encode(),capture_output=True,env=ENV)
 require(p.returncode==0 and not p.stderr.strip(),'Markdown parsing failed/warned: '+p.stderr.decode(errors='replace')[:500])
 return json.loads(p.stdout)

def nodes(value):
 if isinstance(value,dict):
  yield value
  for v in value.values():yield from nodes(v)
 elif isinstance(value,list):
  for v in value:yield from nodes(v)

def raw_ids(ast):
 ids=[]
 for n in nodes(ast):
  if n.get('t') not in ('RawInline','RawBlock') or n['c'][0]!='html':continue
  fragment=html.fragment_fromstring(n['c'][1],create_parent='div')
  for el in fragment.xpath('.//*[@id]|.//a[@name]'):
   ids.append(el.get('id') or el.get('name'))
 return ids

def explicit_ids_outside_fences(md):
 # Historical API name: actual authored HTML IDs from Markdown AST, excluding
 # literal inline/indented/fenced code and quoted code blocks.
 return raw_ids(markdown_ast(md))

def render(md):
 ast=markdown_ast(md);explicit=raw_ids(ast)
 require(len(explicit)==len(set(explicit)),'Duplicate anchor in authored HTML')
 have=set(explicit)|{n['c'][1][0] for n in nodes(ast) if n.get('t')=='Header'}
 used=set(explicit)
 for n in nodes(ast):
  if n.get('t')!='Header':continue
  ident=n['c'][1][0]
  if ident in used:
   i=2;new=ident+'-'+str(i)
   while new in have:i+=1;new=ident+'-'+str(i)
   n['c'][1][0]=new;have.add(new);used.add(new)
  else:used.add(ident)
 p=subprocess.run(['pandoc','-f','json','-t','html5','--mathml','--wrap=none','--no-highlight'],input=json.dumps(ast).encode(),capture_output=True,env=ENV)
 require(p.returncode==0,'Markdown rendering failed: '+p.stderr.decode(errors='replace')[:500])
 require(not p.stderr.strip(),'Math/Markdown rendering warning: '+p.stderr.decode(errors='replace')[:500])
 doc=html.fragment_fromstring(p.stdout.decode(),create_parent='div')
 expected=sum(1 for n in nodes(ast) if n.get('t')=='Math')
 require(len(doc.xpath('.//*[local-name()="math"]'))>=expected,'A parsed LaTeX expression failed to render as MathML')
 return doc

def plain(el):
 # Native MathML carries both the typeset expression and a TeX annotation.
 # Index visible text once; retain the annotation in the article itself.
 clone=html.fromstring(html.tostring(el,encoding='unicode'),parser=html.HTMLParser())
 for a in clone.xpath('.//*[local-name()="annotation"]'):a.drop_tree()
 return ' '.join(clone.text_content().split())
HTML_TAGS=set('div p span a img h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code em strong b i s del ins u sub sup small mark kbd samp var br hr table thead tbody tfoot tr th td caption colgroup col details summary section figure figcaption abbr q cite time'.split())
MATH_TAGS=set('math semantics mrow mi mn mo mtext mspace msup msub msubsup mfrac msqrt mroot munder mover munderover mtable mtr mtd menclose mfenced mstyle mpadded mphantom mmultiscripts mprescripts none merror annotation'.split())
GLOBAL_ATTRS=set('id class title role lang dir tabindex'.split())
HTML_ATTRS={'a':{'href','name'},'img':{'src','alt','width','height'},'ol':{'start','type'},'li':{'value'},'td':{'colspan','rowspan','headers'},'th':{'colspan','rowspan','headers','scope'},'col':{'span'},'colgroup':{'span'},'details':{'open'},'time':{'datetime'}}
MATH_ATTRS=set('xmlns display encoding mathvariant mathsize mathcolor mathbackground scriptlevel displaystyle stretchiness stretchy fence separator accent accentunder movablelimits form lspace rspace minsize maxsize largeop columnalign rowalign columnspacing rowspacing columnlines rowlines equalrows equalcolumns align width height depth voffset notation linethickness bevelled open close separators'.split())
def sanitize(doc):
 # Remove known active containers, then fail closed on unsupported elements
 # and attributes. URL-bearing attributes are limited to a.href / img.src.
 for el in list(doc.xpath('.//script|.//iframe|.//object|.//embed|.//style|.//form|.//base|.//link|.//meta')):
  el.drop_tree()
 for el in doc.iter():
  if not isinstance(el.tag,str):continue
  require(el.tag in HTML_TAGS|MATH_TAGS,'Unsupported active or unknown HTML element: '+el.tag)
  for k in list(el.attrib):
   if k.lower().startswith('on') or k.lower() in ('srcdoc','style'):el.attrib.pop(k);continue
   allowed=GLOBAL_ATTRS|(MATH_ATTRS if el.tag in MATH_TAGS else HTML_ATTRS.get(el.tag,set()))
   require(k in allowed or k.startswith('aria-'),'Unsupported HTML attribute: '+el.tag+'.'+k)
  if el.tag=='a' and el.get('name') and not el.get('id'):el.set('id',el.get('name'))

SVG_NS='http://www.w3.org/2000/svg'
SVG_TAGS=set('svg g title desc style path rect circle ellipse line polyline polygon text tspan defs clipPath mask linearGradient radialGradient stop symbol use pattern marker'.split())
SVG_ATTRS=set('id class viewBox width height x y x1 y1 x2 y2 cx cy r rx ry d points transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity text-anchor font-family font-size font-weight font-style dominant-baseline role aria-label aria-labelledby aria-describedby preserveAspectRatio gradientUnits gradientTransform offset stop-color stop-opacity clip-path mask marker-start marker-mid marker-end href patternUnits patternTransform markerWidth markerHeight refX refY orient clipPathUnits'.split())
def passive_svg(data):
 require(not re.search(br'<!DOCTYPE|<!ENTITY|<\?xml-stylesheet',data,re.I),'SVG document type or external stylesheet denied')
 try:root=etree.fromstring(data,parser=etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
 except etree.XMLSyntaxError as e:raise BuildError('Invalid SVG: '+str(e)) from e
 require(root.tag=='{'+SVG_NS+'}svg' and not root.getroottree().docinfo.doctype and not root.getroottree().xpath('//processing-instruction()'),'Not a passive standalone SVG')
 for el in root.iter():
  if isinstance(el,etree._Comment):continue
  require(isinstance(el.tag,str) and el.tag.startswith('{'+SVG_NS+'}') and etree.QName(el).localname in SVG_TAGS,'Unsupported active/unknown SVG element')
  for key,val in el.attrib.items():
   k=key.removeprefix('{http://www.w3.org/1999/xlink}')
   require(k in SVG_ATTRS,'Unsupported SVG attribute: '+k)
   if k=='href':require(bool(re.fullmatch(r'#[A-Za-z0-9_.:-]+',val)),'Nonlocal SVG reference')
   if re.search(r'url\s*\(',val,re.I):require(bool(re.fullmatch(r'url\(#[A-Za-z0-9_.:-]+\)',val)),'Nonlocal SVG reference')
   require('\\' not in val,'SVG attribute escapes denied')
  if etree.QName(el).localname=='style':
   css=el.text or ''
   css_body=re.sub(r'@media\s*\(prefers-color-scheme\s*:\s*(?:light|dark)\)', '', css, flags=re.I)
   require(not re.search(r'\\|/\*|[()@]',css_body),'Unsupported SVG CSS resource reference')
 return data
def source_records(root,profile):
 rev=profile['revision'];origin=git(root,'config','--get','remote.origin.url').decode().strip()
 require(re.search(r'github\.com[:/]'+re.escape(profile['repository'])+r'(?:\.git)?$',origin,re.I) is not None,'Source clone remote does not match profile')
 require(git(root,'rev-parse',rev+'^{commit}').decode().strip()==rev,'Pinned source commit missing')
 tree=git(root,'ls-tree','-r','-z','--full-tree',rev).decode().split('\0')
 meta={}
 for item in tree:
  if not item:continue
  left,path=item.split('\t',1);mode,typ,sha=left.split()
  meta[path]=(mode,typ,sha)
 def read(path):
  cleanpath(path);require(path in meta and meta[path][1]=='blob' and meta[path][0] in ('100644','100755'),'Missing/nonregular pinned source file: '+path)
  return git(root,'cat-file','blob',meta[path][2])
 return meta,read

def _build(name,root,out,config=None,mount_prefix=None,preview_native_links=False):
 p=get_profile(name,config);root=root.resolve();out=out.resolve();repo=p['repository'];rev=p['revision'];native_prefix=p['published_prefix'];prefix=mount_prefix or native_prefix
 require(re.fullmatch(r'/(?:[A-Za-z0-9_-]+/)*'+re.escape(name)+r'/',prefix) is not None,'Unsafe preview mount prefix')
 require(not out.is_relative_to(root),'Output must not touch source clone')
 require(not out.exists() or (out.is_dir() and not any(out.iterdir())),'Output must be empty; build into a fresh staging directory')
 out.mkdir(parents=True,exist_ok=True)
 meta,read=source_records(root,p)
 pages=[];files={};dependencies={};source_routes={}
 def copy_raw(path,data=None,generated=False):
  if data is None:data=read(path)
  rel='docs/source/'+path;write(safe_under(out,rel),data)
  record=dict(path=path,route=rel,sha256=digest(data),generated=generated)
  if not generated:record['git_blob']=meta[path][2]
  files[rel]=record;return rel
 def register(path,route,data,generated=None):
  try:md=data.decode('utf-8')
  except UnicodeDecodeError:raise BuildError('Canonical Markdown is not UTF-8: '+path)
  doc=render(md);sanitize(doc)
  ids=doc.xpath('.//*[@id]/@id')
  # Pandoc auto-generated headings may shadow an explicit legacy ID; never drop
  # the explicit anchor. Rename only generated duplicate headings deterministically.
  for dup,n in Counter(ids).items():
   if n<=1:continue
   elements=doc.xpath('.//*[@id=$id]',id=dup)
   explicit=[x for x in elements if x.tag not in ('h1','h2','h3','h4','h5','h6')]
   require(len(explicit)==1,'Duplicate anchor '+dup+' in '+path)
   have=set(ids)
   for el in elements:
    if el is explicit[0]:continue
    i=2;new=dup+'-'+str(i)
    while new in have:i+=1;new=dup+'-'+str(i)
    el.set('id',new);have.add(new)
  anchors=set(doc.xpath('.//*[@id]/@id')); require(len(anchors)==len(doc.xpath('.//*[@id]/@id')),'Duplicate IDs remain')
  explicit=explicit_ids_outside_fences(md)
  require(len(explicit)==len(set(explicit)) and set(explicit)<=anchors,'Explicit anchor disappeared or duplicated in '+path)
  titles=doc.xpath('.//h1');title=plain(titles[0]) if titles else ('Lensing comparison tables' if path=='docs/lensing-vs-patch/tables.md' else path)
  entry=dict(path=path,route=route,raw=copy_raw(path,data,generated is not None),data=data,doc=doc,anchors=anchors,explicit=explicit,title=title,generated=generated)
  source_routes[path]=entry;pages.append(entry)
 for path,route in p['pages'].items():register(path,route,read(path))
 for key,g in sorted(p['generated'].items()):
  # Generate from exact pinned inputs in a temporary isolated copy; no writes
  # to the checkout and no use of dirty working-tree data.
  sources=sorted(k for k in meta if fnmatch.fnmatch(k,g['source_glob']))
  require(sources,'No generator input stubs')
  inputs=[g['generator'],*sources];inp=[]
  with tempfile.TemporaryDirectory(dir=out) as tmp:
   t=pathlib.Path(tmp)
   for path in inputs:
    data=read(path);write(t/path,data);inp.append(dict(path=path,sha256=digest(data),git_blob=meta[path][2]))
    copy_raw(path,data)
   data=run([sys.executable,'-I',str(t/g['generator'])])
  register('generated/'+key+'.md',g['route'],data,dict(kind='native-generator',generator=g['generator'],inputs=inp))
 # Split only explicitly profiled canonical Markdown. Partition the already
 # parsed/sanitized blocks; no duplicate authored paragraph, equation or code.
 # The old document stays a useful linked index, with compatibility aliases
 # for both the original explicit IDs and Pandoc-generated heading IDs.
 anchor_owner={}
 for path,spec in p.get('split_chapters',{}).items():
  if path not in source_routes:continue
  e=source_routes[path];doc=e['doc'];blocks=list(doc)
  boundaries=[]
  for i,el in enumerate(blocks):
   if el.tag not in ('h'+str(n) for n in spec['levels']):continue
   start=i;anchor=el.get('id')
   if i and blocks[i-1].tag=='p' and not plain(blocks[i-1]) and len(blocks[i-1])==1 and blocks[i-1][0].tag=='a' and blocks[i-1][0].get('id'):
    start=i-1;anchor=blocks[start][0].get('id')
   require(bool(anchor) and re.fullmatch(r'[a-zA-Z0-9_-]+',anchor),'Unsafe chapter anchor: '+str(anchor))
   boundaries.append((start,i,anchor))
  require(boundaries and len({x[2] for x in boundaries})==len(boundaries),'No/duplicate chapter anchors: '+path)
  chapters=[];all_anchors=set(e['anchors'])
  for k,(start,i,anchor) in enumerate(boundaries):
   end=boundaries[k+1][0] if k+1<len(boundaries) else len(blocks)
   fragment=html.Element('div');heading=blocks[i];level=int(heading.tag[1]);title=plain(heading)
   for block in blocks[start:end]:fragment.append(block)
   heading.tag='h1'
   ids=set(fragment.xpath('.//*[@id]/@id'))
   route=spec['route_prefix']+anchor+'.html'
   require(not any(route==pg['route'] for pg in pages+chapters) and not any(route==n or (n.endswith('/') and route.startswith(n)) for n in p['preserve_native']),'Chapter route collision: '+route)
   chapter={**e,'route':route,'doc':fragment,'anchors':ids,'explicit':[a for a in e['explicit'] if a in ids],'title':title,'source_anchor':anchor,'source_heading_level':level,'parent_route':e['route']}
   chapters.append(chapter)
   for a in ids:
    require((path,a) not in anchor_owner,'Chapter anchor has multiple owners: '+a);anchor_owner[path,a]=chapter
  # Keep the actual authored index links (SRKit); for a source with no index,
  # add one. Search text excludes the chapter list labels so full-text matches
  # resolve to the chapter with the actual prose, not the compatibility index.
  e['search_text']=' '.join(plain(x) for x in doc if x.tag!='ul')
  listing=next((x for x in doc.xpath('./ul') if any(a.get('href','').startswith('#') and (path,a.get('href','')[1:]) in anchor_owner for a in x.xpath('.//a[@href]'))),None)
  if listing is None:listing=html.Element('ul');doc.append(listing)
  e['anchor_aliases']={}
  for ch in chapters:
   matches=listing.xpath('.//a[@href=$link]',link='#'+ch['source_anchor'])
   if matches:li=matches[0].xpath('ancestor::li[1]')[0]
   else:
    li=html.Element('li');a=html.Element('a',href='#'+ch['source_anchor']);a.text=ch['title'];li.append(a);listing.append(li)
   for alias in sorted(ch['anchors']):
    span=html.Element('span',id=alias,attrib={'class':'chapter-alias','aria-hidden':'true'});li.insert(0,span)
    e['anchor_aliases'][alias]=ch['route']+'#'+quote(alias,safe='-_.')
  require(set(doc.xpath('.//*[@id]/@id'))==all_anchors,'Legacy chapter alias loss')
  # The legacy page owns only its intro; alias IDs remain addressable but
  # their source identities belong to the actual chapter, not to duplicate text.
  e['chapters']=chapters;e['anchors']=all_anchors
  pages[pages.index(e)+1:pages.index(e)+1]=chapters
 by_route={e['route']:e for e in pages}

 def source_exists(path):
  if path in meta:return 'blob' if meta[path][1]=='blob' else 'tree'
  if any(k.startswith(path.rstrip('/')+'/') for k in meta):return 'tree'
  return None
 figure_ext={'.svg','.png','.jpg','.jpeg','.gif','.webp','.csv'}
 def local_ref(e,href,is_img=False):
  u=urlsplit(href);frag=unquote(u.fragment)
  if u.scheme or u.netloc:
   require(u.scheme in ('http','https','mailto'),'Unapproved link scheme in '+e['path']+': '+href)
   require(not is_img,'External image would make run-time network access: '+href)
   # A mutable main URL into this same repository has a reliable pinned
   # counterpart only when its source-tree path/type exists at this revision.
   match=re.fullmatch(r'/([^/]+/[^/]+)/(blob|tree)/main(?:/(.*))?',unquote(u.path)) if u.scheme in ('https','http') and u.netloc.lower()=='github.com' else None
   if match and match[1].lower()==repo.lower():
    dest=match[3] or '';kind=match[2]
    if (dest and source_exists(dest)==kind) or (not dest and kind=='tree'):
     rew=(source_url(repo,rev,dest,kind) if dest else f'https://github.com/{repo}/tree/{rev}')+('?' + u.query if u.query else '')+('#'+quote(frag,safe='-_.') if frag else '')
     return rew,dict(kind='pinned-source',href=href,target_key=source_key(repo,rev,dest,frag))
    return href,dict(kind='live-source',href=href,verified='not-fetched',target_key=None)
   match=re.fullmatch(r'/([^/]+/[^/]+)/(?:blob|tree)/([0-9a-f]{40})/(.+)',u.path) if u.scheme=='https' and u.netloc.lower()=='github.com' else None
   return href,dict(kind='pinned-external-source' if match else 'external',href=href,verified='not-fetched',target_key=(source_key(match[1],match[2],unquote(match[3]),frag) if match else None))
  if not u.path:
   owner=anchor_owner.get((e['path'],frag),source_routes[e['path']])
   require(not frag or frag in owner['anchors'],'Missing fragment '+href+' in '+e['path'])
   rew=href if owner is e else relative(e['route'],owner['route'])+('?' + u.query if u.query else '')+('#'+quote(frag,safe='-_.') if frag else '')
   return rew,dict(kind='local-anchor' if owner is e else 'human-document',href=href,target_key=source_key(repo,rev,e['path'],frag))
  require(not u.path.startswith('/') and '\\' not in u.path,'Root-relative or backslash source link rejected: '+href)
  # Generated Python docs use the native docs directory, not generated/ as base.
  source_base=posixpath.dirname(e['route'] if e['generated'] else e['path'])
  dest=posixpath.normpath(posixpath.join(source_base,unquote(u.path)))
  require(dest!='..' and not dest.startswith('../'),'Link leaves repository: '+href)
  alt=dest[:-5]+'.md' if dest.endswith('.html') else None
  hit=source_routes.get(dest) or (source_routes.get(alt) if alt else None) or by_route.get(dest)
  if hit:
   hit=anchor_owner.get((hit['path'],frag),hit)
   require(not frag or frag in hit['anchors'],'Missing selected anchor '+href+' from '+e['path'])
   route=hit['route'];rew=relative(e['route'],route)+('?' + u.query if u.query else '')+('#'+quote(frag,safe='-_.') if frag else '')
   return rew,dict(kind='human-document',href=href,target_key=source_key(repo,rev,hit['path'],frag))
  if dest in p['native_link_targets']:
   require(not is_img,'Native image cannot be delegated: '+href)
   # Keep native route for overlay, even if not built in this package.
   public_url='https://tonyxtyan.github.io'+native_prefix+dest
   rew=(public_url if preview_native_links else relative(e['route'],dest))+('?' + u.query if u.query else '')+('#'+quote(frag,safe='-_.') if frag else '')
   dependencies[dest]=dict(route=dest,kind='native-builder',status='delegated-not-generated',public_url=public_url,preview_link='external-live' if preview_native_links else 'native-relative')
   return rew,dict(kind='native-delegated',href=href,target_route=dest)
  k=source_exists(dest)
  if is_img or (k=='blob' and pathlib.PurePosixPath(dest).suffix.lower() in figure_ext and dest.startswith('docs/')):
   require(k=='blob' and pathlib.PurePosixPath(dest).suffix.lower() in figure_ext,'Unsupported or missing figure '+href)
   data=read(dest);
   if dest.lower().endswith('.svg'):passive_svg(data)
   rel=dest if dest.startswith('docs/') else 'docs/source/'+dest
   require(rel not in by_route and not any(rel==n or (n.endswith('/') and rel.startswith(n)) for n in p['preserve_native']),'Figure collides with route')
   write(safe_under(out,rel),data);files[rel]=dict(path=dest,route=rel,sha256=digest(data),git_blob=meta[dest][2],generated=False)
   return relative(e['route'],rel)+('?' + u.query if u.query else '')+('#'+quote(frag,safe='-_.') if frag else ''),dict(kind='local-asset',href=href,target_key=source_key(repo,rev,dest,frag))
  require(k is not None,'Missing relative source path '+href+' from '+e['path']+' (resolved '+dest+')')
  require(not is_img,'Unexpected image source')
  return source_url(repo,rev,dest,k)+('?' + u.query if u.query else '')+('#'+quote(frag,safe='-_.') if frag else ''),dict(kind='pinned-source',href=href,target_key=source_key(repo,rev,dest,frag))
 entries=[];search=[]
 def link(e,route,label,**attrs):
  href=relative(e['route'],route)
  return '<a href="'+esc.escape(href,quote=True)+'"'+''.join(' '+k.replace('_','-')+'="'+esc.escape(v,quote=True)+'"' for k,v in attrs.items())+'>'+esc.escape(label)+'</a>'
 def native(e,route,label):
  require(route in p['native_link_targets'],'Unexpected shell native route')
  public_url='https://tonyxtyan.github.io'+native_prefix+route
  dependencies[route]=dict(route=route,kind='native-builder',status='delegated-not-generated',public_url=public_url,preview_link='external-live' if preview_native_links else 'native-relative')
  return '<a data-native-route="true" href="'+esc.escape(public_url if preview_native_links else relative(e['route'],route),quote=True)+'">'+esc.escape(label)+'</a>'
 def shell(e,body):
  labels={'docs/index.html':'Overview','docs/reference/repository.html':'Repository README','docs/python.html':'Python API','docs/reference/site-build.html':'Site build','docs/demo-lensing/tables.html':'Demo lensing comparison tables','docs/labs.html':'Lab index','docs/performance.html':'Performance'}
  def taxonomy(x):
   r=x['route']
   if r=='docs/index.html':return 'Overview'
   if r.startswith('docs/labs'):return 'Labs'
   if '/examples/' in r:return 'Worked examples'
   if '/evidence/' in r:return 'Verification & evidence'
   if 'site-build' in r or r.endswith('/performance.html'):return 'Developer'
   if '/reference/' in r or r.endswith('/python.html'):return 'API reference'
   return 'Concepts & conventions'
  def page_item(x):
   local=[]
   if x is e:
    for el in e['doc'].xpath('.//h2|.//h3|.//h4|.//h5|.//h6'):
     local.append('<li class="level-'+el.tag[1]+'"><a class="section-link" href="#'+quote(el.get('id'),safe='-_.')+'">'+esc.escape(plain(el))+'</a></li>')
   return '<li class="nav-page">'+link(e,x['route'],labels.get(x['route'],x['title']),**({'aria_current':'page'} if x is e else {}))+('<ul class="current-sections" aria-label="Sections of '+esc.escape(x['title'],quote=True)+'">'+''.join(local)+'</ul>' if local else '')+'</li>'
  groups={}
  for x in pages:
   if x.get('source_anchor'):continue
   groups.setdefault(taxonomy(x),[]).append(x)
  native_api=''.join('<li>'+native(e,r,l)+'</li>' for r,l in [('docs/rust/srkit_core/index.html','Rust API'),('docs/js/index.html','JavaScript API')] if r in p['native_link_targets'])
  nav=''
  for group in ('Overview','Concepts & conventions','Worked examples','Labs','API reference','Verification & evidence','Developer'):
   if group not in groups and not (group=='API reference' and native_api):continue
   expanded=taxonomy(e)==group
   nav+='<details class="nav-disclosure"'+(' open' if expanded else '')+'><summary class="nav-group">'+esc.escape(group)+'</summary><ul>'
   for x in groups.get(group,[]):
    nav+=page_item(x)
    if x.get('chapters'):
     expanded=e is x or e.get('parent_route')==x['route']
     nav+='<li><details class="chapter-branch"'+(' open' if expanded else '')+'><summary>Lab chapters ('+str(len(x['chapters']))+')</summary><ul class="chapter-list">'+''.join(page_item(ch) for ch in x['chapters'])+'</ul></details></li>'
   if group=='API reference':nav+=native_api
   nav+='</ul></details>'
  doclink=source_url(repo,rev,e['generated']['generator'] if e['generated'] else e['path'],frag=e.get('source_anchor',''))
  github='https://github.com/'+repo
  lab_route=p.get('lab_routes',{}).get(e.get('source_anchor'))
  if lab_route:
   lab_id=lab_route.split('/')[1]
   require('labs/'+lab_id+'.js' in meta,'Native lab mapping missing pinned source')
  chapter_links=('<p class="chapter-breadcrumb">'+link(e,e['parent_route'],'All labs')+(' · '+native(e,lab_route,'Open lab') if lab_route else '')+'</p>') if e.get('parent_route') else ''
  if chapter_links:
   body=body.replace('</h1>', '</h1>'+chapter_links,1)
   chapter_links=''
  kit_home=native(e,'index.html',name+' showcase') if 'index.html' in p['native_link_targets'] else link(e,'docs/index.html',name+' showcase')
  return ('<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc.escape(e['title'])+' · '+name+'</title><script src="'+relative(e['route'],'docs/pipeline.js')+'"></script><link rel="stylesheet" href="'+relative(e['route'],'docs/pipeline.css')+'"><link rel="stylesheet" href="'+relative(e['route'],'docs/documentation-theme.css')+'"></head>'
   '<body data-kit="'+name+'" data-source-sha="'+digest(e['data'])+'"><header class="site-header"><div class="brand">'+link(e,'docs/index.html',name+' documentation')+'</div><div class="header-links">'+kit_home+'<a href="'+github+'">GitHub</a><button type="button" class="view-open" aria-haspopup="dialog" aria-expanded="false" hidden>View</button></div></header>'
   '<div class="docs-layout"><aside class="sidebar"><details class="index-panel" open><summary>Documentation index</summary><form class="docs-search" role="search" action="'+relative(e['route'],'docs/index.html')+'"><label>Search documentation<input type="search" name="q" placeholder="Search docs" autocomplete="off"></label><button type="submit">Search</button><p class="search-status" aria-live="polite"></p><ol class="search-results" hidden></ol></form><nav aria-label="Documentation">'+nav+'</nav></details></aside>'
   '<main><article>'+chapter_links+body+'</article><footer><div class="footer-links">'+kit_home+'<a href="'+github+'">GitHub repository</a><a href="'+github+'/issues">Issues</a><a href="'+github+'/tree/'+rev+'">Pinned revision</a></div><div class="footer-links"><a href="'+relative(e['route'],e['raw'])+'">Markdown source</a><a href="'+doclink+'">Pinned source</a><a href="'+relative(e['route'],'docs/agent-index.json')+'">Agent index</a><a href="'+relative(e['route'],'docs/fonts/lm-math/GUST-FONT-LICENSE.txt')+'">Math font license</a></div><p class="revision">Source revision <code>'+rev+'</code></p></footer></main></div><div class="view-dialog view-popover" role="dialog" aria-label="Documentation view" hidden><form><h2>View</h2><fieldset><legend>Layout</legend><label><input type="radio" name="layout" value="modern"> Modern</label><label><input type="radio" name="layout" value="academic"> Academic</label><label><input type="radio" name="layout" value="classic"> Classic</label></fieldset><fieldset><legend>Appearance</legend><label><input type="radio" name="theme" value="system"> Follow system</label><label><input type="radio" name="theme" value="light"> Light</label><label><input type="radio" name="theme" value="dark"> Dark</label><label><input type="radio" name="theme" value="contrast"> High contrast</label></fieldset><fieldset><legend>Font size</legend><label><input type="radio" name="size" value="90"> 90%</label><label><input type="radio" name="size" value="100"> 100%</label><label><input type="radio" name="size" value="120"> 120%</label><label><input type="radio" name="size" value="140"> 140%</label><label><input type="radio" name="size" value="160"> 160%</label></fieldset><fieldset><legend>Motion</legend><label><input type="radio" name="motion" value="system"> Follow system</label><label><input type="radio" name="motion" value="reduce"> Reduce motion</label><label><input type="radio" name="motion" value="full"> Full motion</label></fieldset><div class="view-actions"><button type="button" class="view-reset">Reset view</button><button type="button" class="view-done">Done</button></div></form></div></body></html>\n')
 for e in pages:
  doc=e['doc'];links=[]
  for el in doc.xpath('.//a[@href]|.//img[@src]'):
   a='src' if el.tag=='img' else 'href';value=el.get(a);rew,record=local_ref(e,value,el.tag=='img');el.set(a,rew);record['rendered']=rew;links.append(record)
   if record['kind']=='live-source':el.set('title','Live repository source; target not verified at this pinned revision and may differ')
   if record['kind']=='native-delegated':
    el.set('data-native-route','true')
    if preview_native_links:el.set('title','Native generated reference; live version may differ from this pinned source')
  for table in list(doc.xpath('.//table')):
   wrap=html.Element('div',{'class':'table-scroll','role':'region','aria-label':'Scrollable table','tabindex':'0'});table.getparent().replace(table,wrap);wrap.append(table)
  for m in doc.xpath('.//*[local-name()="math"]'):
   if m.get('display')=='block':m.getparent().set('class','equation')
   else:
    # An inline MathML atom is a separate box in Chromium. Keep immediately
    # following punctuation with it so a full stop never starts a new line.
    match=re.match(r'^[.,;:!?]+',m.tail or '')
    if match:
     mark=match.group();tail=m.tail[len(mark):];m.tail=None
     wrap=html.Element('span',{'class':'math-tail'})
     m.getparent().replace(m,wrap);wrap.append(m);m.tail=mark;wrap.tail=tail
  sections=[]
  for el in doc.xpath('.//h1|.//h2|.//h3|.//h4|.//h5|.//h6'):
   a=el.get('id');require(bool(a),'Missing heading identifier in '+e['path'])
   sections.append(dict(key=source_key(repo,rev,e['path'],a),anchor=a,heading=plain(el),level=int(el.tag[1]),source_level=e.get('source_heading_level',int(el.tag[1])) if el.tag=='h1' else int(el.tag[1]),route=prefix+e['route']+'#'+quote(a,safe='-_.'),source_path=e['path'],source_sha256=digest(e['data'])))
  math_count=len(doc.xpath('.//*[local-name()="math"]'))
  entry=dict(mathml_count=math_count,key=source_key(repo,rev,e['path'],e.get('source_anchor','')),source_path=e['path'],source_anchor=e.get('source_anchor',''),anchor_aliases={a:prefix+r for a,r in e.get('anchor_aliases',{}).items()},source_sha256=digest(e['data']),source_blob=(meta[e['path']][2] if not e['generated'] else None),source_route=prefix+e['raw'],human_route=prefix+e['route'],title=e['title'],generated=e['generated'],anchors=sorted(e['anchors']),explicit_anchors=e['explicit'],sections=sections,links=links)
  body=(doc.text or '')+''.join(html.tostring(x,encoding='unicode',method='html') for x in doc)
  search.append(dict(title=e['title'],route=e['route'].removeprefix('docs/'),text=e.get('search_text',plain(doc)),sections=[dict(title=x['heading'],anchor=x['anchor']) for x in sections]))
  artifact=shell(e,body).encode();write(safe_under(out,e['route']),artifact);entry['html_sha256']=digest(artifact);entries.append(entry)
 font_assets=[]
 for file in sorted((HERE/'fonts/lm-math').iterdir()):
  require(file.is_file() and not file.is_symlink(),'Unexpected math font asset')
  route='docs/fonts/lm-math/'+file.name;data=file.read_bytes();write(safe_under(out,route),data);font_assets.append(dict(route=route,sha256=digest(data)))
 text_font_assets=[]
 for family in ('cmu','cmu-sans'):
  for file in sorted((HERE/'fonts'/family).iterdir()):
   require(file.is_file() and not file.is_symlink(),'Unexpected reading font asset')
   route='docs/fonts/'+family+'/'+file.name;data=file.read_bytes();write(safe_under(out,route),data);text_font_assets.append(dict(route=route,sha256=digest(data)))
 write(out/'docs/documentation-theme.css',(HERE/'documentation-theme.css').read_bytes())
 write(out/'docs/pipeline.css',(HERE/'pipeline.css').read_bytes())
 write(out/'docs/pipeline.js',(HERE/'pipeline.js').read_bytes())
 dump(out/'docs/search-index.json',search)
 dump(out/'docs/agent-index.json',dict(**SETTINGS,kit=name,repository=repo,revision=rev,branch_context=p['branch_context'],visibility='public',prefix=prefix,native_prefix=native_prefix,preview_native_links=preview_native_links,pages=entries,files=[files[k] for k in sorted(files)],native_dependencies=[dependencies[k] for k in sorted(dependencies)],stylesheet_sha256=digest((HERE/'pipeline.css').read_bytes()),navigation_script_sha256=digest((HERE/'pipeline.js').read_bytes()),search_index_sha256=digest((out/'docs/search-index.json').read_bytes()),math_font_assets=font_assets,text_font_assets=text_font_assets,theme_stylesheet_sha256=digest((HERE/'documentation-theme.css').read_bytes()),render_tools=dict(lxml=lxml_version,pandoc=run(['pandoc','--version']).decode().splitlines()[0],python='.'.join(map(str,sys.version_info[:3])))))
 print(f'{name}: {len(pages)} pages; {sum(len(x["sections"]) for x in entries)} headings; {sum(len(x["links"]) for x in entries)} links; {len(dependencies)} delegated native routes')
 return out

def build(name,root,out,config=None,mount_prefix=None,preview_native_links=False):
 # Build atomically: a refused or interrupted build cannot leave a misleading
 # complete output. Native checkout and existing nonempty output remain intact.
 root=root.resolve();out=out.resolve()
 require(not out.is_relative_to(root),'Output must not touch source clone')
 require(not out.exists() or (out.is_dir() and not any(out.iterdir())),'Output must be empty; build into a fresh staging directory')
 out.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='.kitdocs-',dir=out.parent) as temp:
  stage=pathlib.Path(temp)/'site'
  _build(name,root,stage,config,mount_prefix,preview_native_links)
  if out.exists():
   require(out.is_dir() and not any(out.iterdir()),'Output changed while building')
   out.rmdir()
  stage.rename(out)
 return out

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--kit',required=True);ap.add_argument('--repo',type=pathlib.Path,required=True);ap.add_argument('--out',type=pathlib.Path,required=True);ap.add_argument('--mount-prefix');ap.add_argument('--preview-native-links',action='store_true')
 a=ap.parse_args()
 try:build(a.kit,a.repo,a.out,mount_prefix=a.mount_prefix,preview_native_links=a.preview_native_links)
 except BuildError as e:sys.exit('Build refused: '+str(e))
if __name__=='__main__':main()
