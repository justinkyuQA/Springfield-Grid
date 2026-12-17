"""Validate a completed city bake before publication."""
import json
import math
import sys
from pathlib import Path

d=Path(sys.argv[1] if len(sys.argv)>1 else 'city-v4')
manifest=json.loads((d/'index.json').read_text())
keys=set(manifest['tiles'])
assert manifest['radius']==8046.72 and manifest['tileSize']==640
assert len(keys)==len(manifest['tiles']) and len(keys)>=300
assert {p.stem for p in d.glob('*.json')}-{'index','overview'}==keys
tally=[0,0]
quadrants=[0,0,0,0]
largest=0
extents=[0,0,0,0]
for k in keys:
    p=d/(k+'.json')
    largest=max(largest,p.stat().st_size)
    tile=json.loads(p.read_text())
    tally[0]+=len(tile['b'])
    tally[1]+=len(tile['r'])
    for _,_,x,z,_,_ in tile['r']:
        extents=[max(extents[0],x),max(extents[1],-x),max(extents[2],z),max(extents[3],-z)]
        quadrants[int(x<0)+2*int(z<0)]+=1
    for _,h,poly in tile['b']:
        assert len(poly)>=3 and math.isfinite(h) and h>0
assert min(extents)>7800 and min(quadrants)>500
assert tally==[manifest['buildings'],manifest['roadSegments']]
assert largest<350_000
print('Verified radial coverage, tile inventory, feature counts, and largest tile bytes:',extents,len(keys),tally,largest)
