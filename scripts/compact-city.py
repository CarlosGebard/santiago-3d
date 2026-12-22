import json,math,os
p='public/geo/city.json';d=json.load(open(p));chunks={};seen=set()
def roundcoords(x):return [round(v,6) for v in x] if isinstance(x[0],(int,float)) else [roundcoords(v) for v in x]
for f in d['features']:
 g=f['geometry'];props=f['properties'];kind=props['kind']
 if kind=='building': parts=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']];typ='Polygon'
 elif kind=='transportation':parts=g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']];typ='LineString'
 else:continue
 for part in parts:
  a=part[0][0] if typ=='Polygon' else part[0];x,y=a[:2];key=f'{math.floor((x+71)*100)}_{math.floor((y+34)*100)}'
  part=roundcoords(part);signature=json.dumps([typ,part],separators=(',',':'))
  if signature in seen:continue
  seen.add(signature);chunks.setdefault(key,[]).append({'geometry':{'type':typ,'coordinates':part},'properties':props})
os.makedirs('public/geo/chunks',exist_ok=True)
index=[]
for k,features in chunks.items():
 x,y=map(int,k.split('_'));json.dump({'features':features},open(f'public/geo/chunks/{k}.json','w'),separators=(',',':'));index.append({'id':k,'lng':x/100-71+.005,'lat':y/100-34+.005,'count':len(features)})
json.dump(index,open('public/geo/index.json','w'),separators=(',',':'));print('chunks',len(index),'features',len(seen))
