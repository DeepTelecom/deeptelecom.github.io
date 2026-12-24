"""Build the full site and 2D route planner for a local, unpacked ZIP."""
from pathlib import Path
import json,base64,mimetypes,re,shutil,subprocess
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
index=index.replace('<link rel="stylesheet" href="uav/stations.css">','<style>'+(site/'uav/stations.css').read_text()+'</style>')
index=filelinks(inlineimages(index))
index=index.replace('<link rel="stylesheet" href="generate.css">', '<style>'+(site/'generate.css').read_text()+'</style>')
index=index.replace('<script src="generate.js"></script>', '<script>'+(site/'generate.js').read_text()+'</script>')
index=index.replace('<script src="route-plan.js"></script>', '<script>'+(site/'route-plan.js').read_text()+'</script>')
for mark in ('logo-dfi.webp','dfi.svg','logo-ku.webp','khalifa-university.svg'):
 index=index.replace(f"url(img/{mark})","url("+asset(site/'img'/mark)+")")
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
  code=code.replace("'img/land.png'",json.dumps(asset(site/'img/land.png'))).replace("'img/mosque.webp'",json.dumps(asset(site/'img/mosque.webp')))
 if filename!='vendor/three.module.min.js': code=module(code,path)
 imports['three' if 'three.module' in filename else 'dt/'+filename]=b64(code.encode())
code=module((site/'app.js').read_text(),site/'app.js')
packed={}
for d in ('etoile','munich','florence'):
 for p in sorted((site/'data'/d).iterdir()):
  packed[p.relative_to(site).as_posix()]=json.loads(p.read_text()) if p.suffix=='.json' else asset(p)
for im in sorted((site/'img').glob('*.webp')):packed['img/'+im.name]=asset(im)
code=filelinks(code)
code=code.replace('const getJ=f=>fetch(f).then(r=>{if(!r.ok)throw Error(f);return r.json()});','const getJ=async f=>packed[f];')
code=code.replace('tl.loadAsync(' + chr(96)+'data/'+chr(36)+'{k}/cover-'+chr(36)+'{s}.png'+chr(96)+')','tl.loadAsync(packed['+chr(96)+'data/'+chr(36)+'{k}/cover-'+chr(36)+'{s}.png'+chr(96)+'])')
code=code.replace('src="img/map-'+chr(36)+'{k}.webp"','src="'+chr(36)+'{packed["img/map-"+k+".webp"]}"')
code=code.replace('src="img/'+chr(36)+'{c.k}.webp"','src="'+chr(36)+'{packed["img/"+c.k+".webp"]}"')
code=code.replace('src='+chr(96)+'img/'+chr(36)+'{c.k}.webp'+chr(96),'src=packed["img/"+c.k+".webp"]')
code=code.replace("im.src='img/p45.webp'","im.src=packed['img/p45.webp']")
code=code.replace("const r=await fetch('tools/deeptelecom_generate.txt');if(!r.ok)throw Error('script');", "const r={text:async()=>"+json.dumps((site/'tools/deeptelecom_generate.txt').read_text())+"};")
REF={f:(site/f).read_text() for f in ('reference/config.json','tools/deeptelecom_generate.txt','reference/compare.txt','reference/reference.json','reference/summary.csv')}
code=code.replace("const T=async f=>{const r=await fetch(f);if(!r.ok)throw Error(f);return r.text()};","const T=async f=>("+json.dumps(REF)+")[f];")
assert "fetch(" not in code and 'tl.loadAsync(packed[' in code
assert '</script' not in code and 'href="#uav"' in code
index=re.sub('<script type="importmap">.*?</script>',lambda m:'<script type="importmap">'+json.dumps({'imports':imports})+'</script>',index)
before=index[:index.index('<script src="zip.js"')]
data=json.dumps(packed,separators=(',',':')).replace('<',r'\u003c')
uav='\n'.join((site/f).read_text() for f in ('uav/bundle.js','uav/playback.js','uav/density.js','uav/echo.js','uav/stations.js','uavmode.js'))
assert '</script' not in uav
preview=before+'<script>'+ (site/'zip.js').read_text() +'</script><script>'+uav+'</script><script type="module">\nconst packed='+data+';\nwindow.dtImg=f=>packed[f]||f;\n'+code+'\n</script>\n</body></html>'
# Check the actual JavaScript after inlining, before replacing a working preview.
if shutil.which("node"):
 js=preview.rsplit('<script type="module">',1)[1].split('</script>',1)[0]
 subprocess.run(["node","--input-type=module","--check"],input=js,text=True,check=True)
# Keep the main app and the standalone planner identical apart from the start mode.
tag = '<html lang="en" data-look="day">'
if preview.count(tag) != 1:
 raise ValueError("Expected one main HTML tag before adding the planner entry point")
planner = preview.replace(tag, tag[:-1] + ' data-start="route">', 1)
for filename, page in (("Open-DeepTelecom.html", preview), ("DeepTelecom-stations.html", planner)):
 size = (folder / filename).write_bytes(page.encode("utf-8"))
 print(filename, size, "bytes,", len(imports), "bundled modules,", len(packed), "resources.")
