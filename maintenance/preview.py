"""Create a double-click preview of the 3D app for a local, unpacked ZIP."""
from pathlib import Path
import json,base64,mimetypes,re
folder=Path(__file__).resolve().parent.parent
site=folder/'site'
def b64(data,mime='text/javascript'):
 return f'data:{mime};base64,'+base64.b64encode(data).decode()
def asset(p):
 return b64(p.read_bytes(),mimetypes.guess_type(p.name)[0])
def filelinks(h):
 def sub(m):
  path=m[1]
  if path.endswith('/'): path+='index.html'
  return 'href="site/'+path+'"'
 return re.sub(r'href="((?:en|zh|gallery|generation|uav|assets)/[^"]*)"',sub,h)
def inlineimages(src):
 return re.sub('src="(img/[^"]+)"',lambda m:'src="'+asset(site/m[1])+'"',src)
index=(site/'index.html').read_text()
index=filelinks(inlineimages(index))
index=index.replace('<link rel="stylesheet" href="generate.css">', '<style>'+(site/'generate.css').read_text()+'</style>')
index=index.replace('<script src="generate.js"></script>', '<script>'+(site/'generate.js').read_text()+'</script>')
index=index.replace("url(vendor/schibsted-grotesk-latin-wght-normal.woff2)","url("+asset(site/'vendor/schibsted-grotesk-latin-wght-normal.woff2')+")")
# Each ES module has an import-map name, including the relative imports in the Three add-ons.
imports={}
def module(src,file):
 def resolve(m):
  token=m[1]
  if token=='three':return m[0]
  full=(file.parent/token).resolve().relative_to(site.resolve()).as_posix()
  return "from 'dt/"+full+"'"
 return re.sub(r"from '([^']+)'",resolve,src)
for filename in ['vendor/three.module.min.js','vendor/OrbitControls.js','vendor/lines/LineSegmentsGeometry.js','vendor/lines/LineSegments2.js','vendor/lines/LineMaterial.js','intro.js','globe.js']:
 path=site/filename
 code=path.read_text()
 if filename=='globe.js':
  code=code.replace("'img/land.png'",json.dumps(asset(site/'img/land.png')))
 if filename!='vendor/three.module.min.js': code=module(code,path)
 imports['three' if 'three.module' in filename else 'dt/'+filename]=b64(code.encode())
code=module((site/'app.js').read_text(),site/'app.js')
packed={}
for d in ('etoile','munich','florence'):
 for p in sorted((site/'data'/d).iterdir()):
  packed[p.relative_to(site).as_posix()]=json.loads(p.read_text()) if p.suffix=='.json' else asset(p)
for im in sorted((site/'img').glob('*.webp')):packed['img/'+im.name]=asset(im)
code=filelinks(code)
code=code.replace("href='uav/index.html?condition='","href='site/uav/index.html?condition='")
code=code.replace('const getJ=f=>fetch(f).then(r=>{if(!r.ok)throw Error(f);return r.json()});','const getJ=async f=>packed[f];')
code=code.replace('tl.loadAsync(' + chr(96)+'data/'+chr(36)+'{k}/cover-'+chr(36)+'{s}.png'+chr(96)+')','tl.loadAsync(packed['+chr(96)+'data/'+chr(36)+'{k}/cover-'+chr(36)+'{s}.png'+chr(96)+'])')
code=code.replace('src="img/map-'+chr(36)+'{k}.webp"','src="'+chr(36)+'{packed["img/map-"+k+".webp"]}"')
code=code.replace('src="img/'+chr(36)+'{c.k}.webp"','src="'+chr(36)+'{packed["img/"+c.k+".webp"]}"')
code=code.replace('src='+chr(96)+'img/'+chr(36)+'{c.k}.webp'+chr(96),'src=packed["img/"+c.k+".webp"]')
code=code.replace("im.src='img/p45.webp'","im.src=packed['img/p45.webp']")
code=code.replace("const r=await fetch('tools/deeptelecom_generate.txt');if(!r.ok)throw Error('script');", "const r={text:async()=>"+json.dumps((site/'tools/deeptelecom_generate.txt').read_text())+"};")
assert "fetch(" not in code and 'tl.loadAsync(packed[' in code
assert '</script' not in code and 'href="site/uav/index.html"' in code
index=re.sub('<script type="importmap">.*?</script>',lambda m:'<script type="importmap">'+json.dumps({'imports':imports})+'</script>',index)
before=index[:index.index('<script src="zip.js"')]
data=json.dumps(packed,separators=(',',':')).replace('<',r'\u003c')
preview=before+'<script>'+ (site/'zip.js').read_text() +'</script><script type="module">\nconst packed='+data+';\n'+code+'\n</script>\n</body></html>'
(folder/'Open-DeepTelecom.html').write_text(preview)
print('Main offline app:',len(preview),'bytes,',len(imports),'bundled modules,',len(packed),'resources.')
