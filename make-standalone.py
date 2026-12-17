from pathlib import Path
def read(p): return Path(p).read_text()
html=read('index.html')
js=read('app.js').replace("  const resp=await fetch('./park-central.json');if(!resp.ok)throw new Error('Map data missing');\n  data=await resp.json();if(window.sgRenderMode==='canvas2d')return;scene=new T.Scene();", "  data=embeddedMap;scene=new T.Scene();")
assert 'data=embeddedMap' in js
code=read('three.module.js').replace('</script','<\\/script')
# import local vendored code via a Blob URL, independent of file-origin fetch rules
import json
css=read('style.css')
bootstrap='const source = '+json.dumps(code).replace('</','<\\/')+';\n'
bootstrap+="const rendererURL = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));\n"
bootstrap+="const T = await import(rendererURL); URL.revokeObjectURL(rendererURL);\n"
bootstrap+='const embeddedMap = '+read('park-central.json').strip().replace('</','<\\/')+';\n'
js=js.removeprefix("import * as T from './three.module.js';\n")
js=js.split('\n',1)[1] # traversal import; bundled below
bootstrap+=read('traversal.mjs').replace('export function ','function ')+'\n'
html=html.replace('<link rel="stylesheet" href="style.css?v=compat1">','<style>'+css+'</style>').replace('<script type="module" src="app.js?v=compat1"></script>','<script type="module">\n'+bootstrap+js+'</script>')
html=html.replace('<script src="controller.js?v=1"></script>','<script>'+read('controller.js')+'</script>')
html=html.replace('<script src="compat-physics.js?v=1"></script>','<script>'+read('compat-physics.js')+'</script>')
district='<script>window.sgEmbeddedDistrict='+read('park-central.json').strip().replace('</','<\\/')+';</script>'
html=html.replace('<script src="canvas-compat.js?v=1"></script>',district+'<script>'+read('canvas-compat.js')+'</script>')
Path('../Springfield-Grid-Standalone.html').write_text(html)
