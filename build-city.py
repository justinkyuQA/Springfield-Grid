#!/usr/bin/env python3
"""Bake a five-mile Springfield map from a Geofabrik Missouri OSM PBF (pyosmium)."""
import argparse
import json
import math
from collections import defaultdict
from pathlib import Path

RADIUS=8046.72
SIZE=640
LAT,LON=37.2089226,-93.2920382
XSCALE=111195*math.cos(math.radians(LAT))
ZSCALE=111195
ROAD_GROUPS={
 'motorway':'arterial','trunk':'arterial','primary':'arterial','secondary':'big','tertiary':'big',
 'motorway_link':'big','trunk_link':'big','primary_link':'big','secondary_link':'street','tertiary_link':'street',
 'residential':'street','unclassified':'street','living_street':'street','service':'service',
 'pedestrian':'path','footway':'path','path':'path','steps':'path','cycleway':'path'}
def xy(lat,lon):
    return round((lon-LON)*XSCALE,1),round((LAT-lat)*ZSCALE,1)
def key(x,z): return f'{math.floor(x/SIZE)}_{math.floor(z/SIZE)}'
def distance(a,b): return math.hypot(a[0]-b[0],a[1]-b[1])
def lerp(a,b,t): return tuple(a[i]+(b[i]-a[i])*t for i in (0,1))
def strip_repeats(points):
    out=[]
    for p in points:
        if not out or p!=out[-1]:out.append(p)
    return out
def num(t):
    try: return float(t.split()[0])
    except (AttributeError,ValueError): return None
def area(points): return abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:])))/2
def default_tile(): return {'b':[],'r':[]}
def dump(path,obj):
    path.write_text(json.dumps(obj,separators=(',',':'))+'\n',encoding='utf8')

def bake(source,out,core):
    tiles=defaultdict(default_tile)
    overview=[]
    nums=defaultdict(int)
    nodes={}
    held={str(b['id']) for b in json.loads(core.read_text())['buildings']}
    def way(ident,t,points):
            kind=t.get('highway')
            if kind not in ROAD_GROUPS and t.get('building') in (None,'no'):return
            if kind in ROAD_GROUPS and t.get('area')!='yes':
                name=t.get('name') or ''
                for a,b in zip(points,points[1:]):
                    if a is None or b is None or a==b:continue
                    size=distance(a,b);n=max(1,math.ceil(size/135))
                    for i in range(n):
                        p,q=lerp(a,b,i/n),lerp(a,b,(i+1)/n)
                        x,z=lerp(p,q,.5)
                        if math.hypot(x,z)>RADIUS+80:continue
                        # Keep the authored downtown roads and plaza clear of double lines.
                        if abs(x)<138 and abs(z)<132:continue
                        ids=key(x,z)
                        pts=[round(p[0],1),round(p[1],1),round(q[0],1),round(q[1],1)]
                        tiles[ids]['r'].append([ROAD_GROUPS[kind],name,*pts]);nums['roads']+=1
                        if kind in ('motorway','trunk','primary','secondary','tertiary'):overview.append(pts)
                return
            if t.get('building') in (None,'no') or str(ident) in held or len(points)<4 or points[0]!=points[-1] or None in points:return
            points=strip_repeats(points)
            if len(points)<4:return
            ar=area(points)
            if ar<11 or len(points)>400:return
            p=points[:-1];x=sum(v[0] for v in p)/len(p);z=sum(v[1] for v in p)/len(p)
            if math.hypot(x,z)>RADIUS+25:return
            ht=num(t.get('height'))
            if ht and t.get('height','').endswith('ft'): ht*=.3048
            lv=num(t.get('building:levels'))
            h=round(max(2.4,min(70,ht or (lv*3.25+.9 if lv else (4.2 if ar<130 else 6.6 if ar<500 else 9.8)))),1)
            tiles[key(x,z)]['b'].append([str(ident),h,p]);nums['buildings']+=1
    if source.suffix=='.json':
        snapshot=json.loads(source.read_text())
        if 'remark' in snapshot:raise RuntimeError(snapshot['remark'])
        for element in snapshot['elements']:
            if element.get('geometry'):
                way(element['id'],element.get('tags',{}),[xy(p['lat'],p['lon']) for p in element['geometry']])
    else:
        import osmium
        # Filtering nodes before indexing keeps memory low on a small laptop.
        class Reader(osmium.SimpleHandler):
            def node(self,n):
                a,b=n.location.lat,n.location.lon
                if abs(a-LAT)<.077 and abs(b-LON)<.097:nodes[n.id]=xy(a,b)
            def way(self,w):
                t=w.tags
                if t.get('highway') in ROAD_GROUPS or t.get('building') not in (None,'no'):
                    way(w.id,t,[nodes.get(n.ref) for n in w.nodes])
        Reader().apply_file(str(source))
    if nums['roads']<3000 or nums['buildings']<1500 or len(tiles)<170:
        raise RuntimeError(f'Coverage incomplete: {dict(nums)}, {len(tiles)} tiles')
    out.mkdir(parents=True,exist_ok=False)
    for k,tile in sorted(tiles.items()):dump(out/(k+'.json'),tile)
    dump(out/'index.json',{'version':4,'radius':RADIUS,'tileSize':SIZE,'tiles':sorted(tiles),'buildings':nums['buildings'],'roadSegments':nums['roads']})
    dump(out/'overview.json',overview)
    print(json.dumps({'tileCount':len(tiles),'buildings':nums['buildings'],'roads':nums['roads'],'overview':len(overview),'bytes':sum(p.stat().st_size for p in out.iterdir())}))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('source',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--core',type=Path,default=Path('park-central.json'))
    a=p.parse_args()
    bake(a.source,a.output,a.core)
