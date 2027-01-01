"""Photos 360° du secteur (Panoramax, licence ouverte, agglomération Cannes Lérins) : poses et téléchargement."""
import json,numpy as np,urllib.request,os,concurrent.futures as cf
from pyproj import Transformer
CX,CY=1018259.75,6280820.25
FIN='2026-12-30'          # les objets relevés à la main citent les photos par leur rang : on s'arrête aux photos du relevé
T=Transformer.from_crs(4326,2154,always_xy=True)
F=json.load(open('data/panoramax_commune.json'));out=[]
for f in F:
    p=f['properties'];io=p.get('pers:interior_orientation')or{}
    if io.get('field_of_view')!=360 or p['license']!='etalab-2.0' or 'dsig' not in p['geovisio:producer'] or p['datetime']>FIN:continue
    x,y=T.transform(*f['geometry']['coordinates']);x-=CX;y-=CY
    if abs(x)<200 and abs(y)<200:
        e=p.get('exif',{});out.append(dict(id=f['id'],x=x,y=y,az=p['view:azimuth'],pitch=p['pers:pitch'],roll=p['pers:roll'],yaw=p['pers:yaw'],t=p['datetime'],col=f['collection'],rang=p['geovisio:rank_in_collection'],sd=f['assets']['sd']['href'],hd=f['assets']['hd']['href'],ann=p.get('annotations')or[],w=io['sensor_array_dimensions'][0],alt=e.get('Exif.GPSInfo.GPSAltitude'),sem=[(s['key'],s['value']) for s in p.get('semantics')or[]]))
out.sort(key=lambda d:(d['col'],d['t']));json.dump(out,open('data/photos.json','w'));print(len(out));
import collections;print(collections.Counter((d['col'][:8],d['t'][:10]) for d in out));print([(d['az'],round(d['pitch'],1),round(d['roll'],1),d['alt'],round(d['x'],1),round(d['y'],1)) for d in out[60:72]]);print(out[60]['sem'])
os.makedirs('sd',exist_ok=True)
def dl(d):
    n=f"sd/{d['id']}.jpg"
    if not os.path.exists(n):
        for k in range(3):
            try:
                b=urllib.request.urlopen(urllib.request.Request(d['sd'],headers={'User-Agent':'maquette-capitou/1.0'}),timeout=60).read();open(n,'wb').write(b);return 1
            except Exception as e:err=e
        print(n,err)
with cf.ThreadPoolExecutor(6) as ex:list(ex.map(dl,out))
