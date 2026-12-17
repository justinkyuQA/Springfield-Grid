"""Bake local 3D source data from a public OSM API XML extract."""
import json, math, sys, xml.etree.ElementTree as ET
from pathlib import Path
root=ET.parse(sys.argv[1]).getroot()
lat,lon=37.2089226,-93.2920382
def project(a,b):
    return [round((b-lon)*111195*math.cos(math.radians(lat)),2),round((lat-a)*111195,2)]
nodes={n.get('id'):project(float(n.get('lat')),float(n.get('lon'))) for n in root.findall('node')}
def tags(w): return {t.get('k'):t.get('v') for t in w.findall('tag')}
def number(v):
    try: return float(v.split()[0])
    except (ValueError,AttributeError): return None
result=dict(center=[lat,lon],buildings=[],ways=[],plaza=[],fountain=[0,0])
for w in root.findall('way'):
    key=w.get('id'); t=tags(w)
    refs=[n.get('ref') for n in w.findall('nd')]
    if not all(n in nodes for n in refs): continue
    xy=[nodes[n] for n in refs]
    if not any(abs(x)<142 and abs(z)<135 for x,z in xy): continue
    if key=='298458667': result['plaza']=xy
    if t.get('building') not in (None,'no') and refs[0]==refs[-1] and len(xy)>=4:
        h=number(t.get('height')); levels=number(t.get('building:levels'))
        if t.get('height','').endswith('ft') and h: h*=.3048
        est=h is None
        area=abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(xy,xy[1:])))/2
        h=h or (levels*3.3+1.2 if levels else (7 if area<160 else 11 if area<650 else 14))
        result['buildings'].append(dict(id=key,polygon=xy[:-1],height=round(max(3,min(65,h)),2),estimate=est,name=t.get('name',''),levels=levels))
    if t.get('highway') in ('primary','secondary','tertiary','residential','unclassified','service','pedestrian','footway','path','living_street','steps','primary_link','secondary_link'):
        if t.get('area')!='yes' and len(xy)>=2: result['ways'].append(dict(path=xy,kind=t['highway'],name=t.get('name','')))
Path('park-central.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print(f"{len(result['buildings'])} buildings, {len(result['ways'])} ways, {len(result['plaza'])} plaza vertices")
