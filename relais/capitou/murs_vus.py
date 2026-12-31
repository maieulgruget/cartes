"""Pour chaque mur extérieur de la BD TOPO : combien de photos 360° en licence ouverte le voient (moins de 30 m, assez de face, sans bâtiment entre les deux)."""
import json,numpy as np,shapely,pickle,os,collections
from shapely.geometry import shape
from shapely import STRtree,contains_xy
from scipy.spatial import cKDTree
from pyproj import Transformer
from wfs import wfs
com=shape(json.load(open('data/commune.json'))['geometry']);b=com.bounds
if not os.path.exists('data/bati.json'):json.dump(wfs('BDTOPO_V3:batiment',"BBOX(geometrie,%f,%f,%f,%f,'EPSG:2154')"%b),open('data/bati.json','w'))
B=json.load(open('data/bati.json'));print('batiments',len(B),list(B[0]['properties'].items()))
G=[];H=[];I=[]
for k,f in enumerate(B):
    for p in shapely.get_parts(shapely.force_2d(shape(f['geometry']))):
        c=p.centroid
        if contains_xy(com,c.x,c.y):G.append(shapely.orient_polygons(p) if hasattr(shapely,'orient_polygons') else p);H.append(f['properties']['hauteur'] or 4);I.append(k)
tree=STRtree(G);tin=STRtree([g.buffer(-.4) for g in G])
F=json.load(open('data/panoramax_commune.json'));T=Transformer.from_crs(4326,2154,always_xy=True);X=np.array([f['geometry']['coordinates'] for f in F]);P=np.c_[T.transform(X[:,0],X[:,1])]
ok=np.array([(f['properties'].get('pers:interior_orientation')or{}).get('field_of_view')==360 and f['properties']['license']=='etalab-2.0' for f in F]);ids=np.where(ok)[0];kt=cKDTree(P[ok])
W=[]
for g,h,k in zip(G,H,range(len(G))):
    r=np.array(g.exterior.coords)[:,:2]
    s=1 if g.exterior.is_ccw else -1
    for a,c in zip(r[:-1],r[1:]):
        L=np.hypot(*(c-a))
        if L<2:continue
        u=(c-a)/L;n=np.array([u[1],-u[0]])*s;m=(a+c)/2
        W.append((k,*a,*c,*n,L,h,*m))
W=np.array(W);q=shapely.points(W[:,9]+W[:,5]*.6,W[:,10]+W[:,6]*.6);hit=tree.query(q,predicate='within')[0];mit=np.zeros(len(W),bool);mit[hit]=True;W=W[~mit]
vis=[]
for w in W:
    m=w[9:11]+w[5:7]*.5;J=np.array(kt.query_ball_point(m,30),int)
    if len(J)==0:vis.append([]);continue
    d=kt.data[J]-m;D=np.hypot(*d.T);co=d@w[5:7]/np.maximum(D,.1);g=(co>.35)&(D>2.5);J,D,co=J[g],D[g],co[g]
    if len(J)==0:vis.append([]);continue
    o=np.argsort(D/co)[:10];J=J[o];seg=shapely.linestrings(np.stack([np.repeat(m[None],len(J),0),kt.data[J]],1));bad=np.zeros(len(J),bool);bad[tin.query(seg,predicate='intersects')[0]]=True;vis.append([int(ids[j]) for j in J[~bad]])
A=W[:,7]*W[:,8];v=np.array([len(x)>0 for x in vis])
nb=len({int(k) for k in W[:,0]});nv=len({int(k) for k in W[v,0]})
print('murs ext >2 m',len(W),'vus',v.sum(),'%.1f %%'%(100*v.mean()),'surface %.1f %%'%(100*A[v].sum()/A.sum()),'batiments avec au moins un mur vu',nv,'/',nb)
pickle.dump((G,H,I,W,vis),open('data/murs.pkl','wb'))
c=collections.Counter()
for w,x in zip(W,v):
    if x and w[8]>5:c[(int(w[9]//100),int(w[10]//100))]+=w[7]*w[8]
S={}
for (i,j) in list(c):
    S[(i,j)]=sum(c.get((i+a,j+b_),0) for a in range(-1,2) for b_ in range(-1,2))
Ti=Transformer.from_crs(2154,4326,always_xy=True)
for (i,j),n in sorted(S.items(),key=lambda t:-t[1])[:25]:
    x,y=i*100+50,j*100+50;lo,la=Ti.transform(x,y);print(x,y,'%.5f,%.5f'%(la,lo),int(n))
