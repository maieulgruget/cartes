"""Toits en pans : chaque pan est un polygone aux bords droits, lu dans le LiDAR ; entre deux pans à des hauteurs différentes, un petit mur vertical."""
import numpy as np,shapely,mapbox_earcut as ec
from shapely.geometry import Polygon,box
from shapely.geometry.polygon import orient
from scipy import ndimage as nd
PAS=.25
def etiquettes(b,toit,mns):
    """quel pan à quel endroit : l'écart au LiDAR, lissé, et le goût des grandes plages"""
    C=b['plans'];x0,y0,x1,y1=toit.bounds;x0-=1;y0-=1;nx,ny=int((x1+1-x0)/PAS)+1,int((y1+1-y0)/PAS)+1;gx,gy=x0+(np.arange(nx)+.5)*PAS,y0+(np.arange(ny)+.5)*PAS;X,Y=np.meshgrid(gx,gy)
    Z=nd.map_coordinates(mns,[(240-Y)/.5-.5,(X+240)/.5-.5],order=1,mode='nearest');q=b['pol'].buffer(-.5);q=q if q.area>2 else b['pol'].buffer(-.1);w=(shapely.contains_xy(q,X,Y)&(Z>b['sol']+1.4)&(Z<b['sol']+b.get('zmax',99))).astype('f4')
    if w.sum()<6:return gx,gy,np.zeros(X.shape,int),Z,w
    E=np.minimum(np.abs(C@np.stack([X.ravel(),Y.ravel(),np.ones(X.size)])-Z.ravel()).reshape(len(C),ny,nx),1.)
    g=lambda a,s:nd.gaussian_filter(a,s);n=np.maximum(g(w,1.6),1e-3);U=np.stack([g(e*w,1.6)/n for e in E]);U=np.where(w>0,U,0);L=np.where(w>0,U.argmin(0),-1)
    for k in range(14):
        V=np.stack([nd.uniform_filter(((L==i)&(w>0)).astype('f4'),7) for i in range(len(C))]);t=np.maximum(V.sum(0),1e-3);L=np.where(w>0,(U+.42*(1-V/t)).argmin(0),-1)
    # un pan de moins de 3 m2 ou de 1 m de large est un défaut : cheminée, rebord, arbre
    bon=np.zeros(L.shape,bool)
    for i in range(len(C)):
        o=nd.binary_opening(L==i,np.ones((5,5)));lb,m=nd.label(o)
        for j,a in enumerate(np.bincount(lb.ravel())[1:],1):
            if a*PAS**2>3:bon|=nd.binary_dilation(lb==j,np.ones((3,3)),2)&(L==i)
    if not bon.any():bon=w>0
    _,(i,j)=nd.distance_transform_edt(~bon,return_indices=True);return gx,gy,L[i,j],Z,w
def regions(gx,gy,L):
    """plages d'étiquettes -> polygones jointifs, aux bords redressés ensemble"""
    P,K=[],[]
    for v in np.unique(L):
        B=[]
        for i,l in enumerate(L==v):
            d=np.diff(np.r_[0,l.astype('i1'),0]);B+=[box(a,i,z,i+1) for a,z in zip(np.nonzero(d==1)[0],np.nonzero(d==-1)[0])]      # en cases entières : les bords communs sont alors identiques
        for q in shapely.get_parts(shapely.union_all(B)):P.append(q);K.append(int(v))
    P=shapely.coverage_simplify(np.array(P),1.15/PAS,simplify_boundary=False);return [shapely.transform(q,lambda c:c*PAS+[gx[0]-PAS/2,gy[0]-PAS/2]) for q in P],K
def maille(b,mns):
    """sommets, triangles, bords libres, et nombre de sommets de toit (les suivants sont ceux des petits murs)"""
    base,_,lc=b['toit'];c=np.split(base[:sum(lc),:2],np.cumsum(lc)[:-1]);toit=shapely.make_valid(Polygon(c[0],c[1:]));toit=max(shapely.get_parts(toit),key=lambda g:g.area);C=b['plans']
    gx,gy,L,Z,w=etiquettes(b,toit,mns)
    if len(np.unique(L))>1:P,K=regions(gx,gy,L)
    else:P,K=[box(*toit.buffer(1).bounds)],[int(L.flat[0])]
    G,KK=[],[]
    for q,k in zip(P,K):
        for r in shapely.get_parts(shapely.intersection(q,toit,grid_size=1e-4)):
            if r.geom_type=='Polygon' and r.area>.05:G.append(shapely.remove_repeated_points(r,1e-3));KK.append(k)
    # deux pans voisins partagent les mêmes sommets : ceux qui manquent à l'un sont ajoutés sur son bord
    tous=np.unique(np.round(np.concatenate([np.array(a.coords)[:-1] for r in G for a in[r.exterior,*r.interiors]]),3),axis=0);arb=shapely.STRtree(shapely.points(tous))
    def garnit(a):
        c=np.array(a.coords);out=[]
        for p,q in zip(c[:-1],c[1:]):
            l=shapely.LineString([p,q]);t=sorted((float(np.hypot(*(tous[i]-p))),i) for i in arb.query(l,predicate='dwithin',distance=.012));out.append(p);out+=[tous[i] for d,i in t if .01<d<l.length-.01]
        return out
    G=[orient(Polygon(garnit(r.exterior),[garnit(a) for a in r.interiors])) for r in G]      # sens direct : le bord libre d'un pan a l'extérieur à sa droite
    cle=lambda p:(round(p[0]*200),round(p[1]*200));S={}                          # sommet -> pans qui le touchent
    for r,k in zip(G,KK):
        for a in[r.exterior,*r.interiors]:
            for p in np.array(a.coords)[:-1]:S.setdefault(cle(p),[p,set()])[1].add(k)
    bord=toit.boundary;aire=sum(r.area for r in G);S0={s:p for s,(p,_) in S.items()}
    for jeu in(1.1,.6,.3,0):                                                       # un faîtage ou une noue passe là où deux pans se croisent ; si un sommet déplacé replie un pan, on bouge moins
        for s,(_,ks) in S.items():
            p=S[s][0]=S0[s]
            if len(ks)!=2 or not jeu:continue
            u,v=ks;d=C[u]-C[v];n=np.hypot(*d[:2]);e=float(d@[p[0],p[1],1])
            if n>.08 and abs(e)/n<jeu and abs(e)<.6:
                q=p-d[:2]*e/n**2
                if shapely.Point(p).distance(bord)<.02:
                    l=shapely.LineString([q-np.array([-d[1],d[0]])/n*1.6,q+np.array([-d[1],d[0]])/n*1.6]).intersection(bord);q=min((np.array(g.coords)[0] for g in shapely.get_parts(l) if not g.is_empty),key=lambda t:np.hypot(*(t-p)),default=p)
                S[s][0]=q
        N=[Polygon([S[cle(p)][0] for p in np.array(r.exterior.coords)[:-1]],[[S[cle(p)][0] for p in np.array(a.coords)[:-1]] for a in r.interiors]) for r in G]
        if not jeu or (all(q.is_valid for q in N) and abs(sum(q.area for q in N)-aire)<.25 and abs(shapely.union_all(N).area-aire)<.25):break
    lim={k:(np.percentile(Z[(L==k)&(w>0)],1)-.5,np.percentile(Z[(L==k)&(w>0)],99)+.4) if ((L==k)&(w>0)).any() else (b['sol']+2,1e9) for k in set(KK)};H={}
    for s,(p,ks) in S.items():
        z=sorted((float(np.clip(C[k]@[p[0],p[1],1],*lim[k])),k) for k in ks);grp=[[z[0]]]
        for t in z[1:]:grp[-1].append(t) if t[0]-grp[-1][-1][0]<.32 else grp.append([t])
        for g in grp:
            m=float(np.mean([t[0] for t in g]))
            for _,k in g:H[s,k]=m
    V,T,AR=[],[],{}
    for r,k in zip(G,KK):
        R_=[[cle(p) for p in np.array(a.coords)[:-1]] for a in[r.exterior,*r.interiors]];o=len(V);idx=[s for a in R_ for s in a];P2=np.array([S[s][0] for s in idx]);V+=[(*S[s][0],H[s,k]) for s in idx]
        t=ec.triangulate_float64(P2,np.cumsum([len(a) for a in R_]).astype('u4')).reshape(-1,3).astype(int);u,v=P2[t[:,1]]-P2[t[:,0]],P2[t[:,2]]-P2[t[:,0]];ar=u[:,0]*v[:,1]-u[:,1]*v[:,0];t=np.where(ar[:,None]<0,t[:,::-1],t)[np.abs(ar)>1e-5];T+=[tuple(q) for q in t+o]
        for a in R_:
            for s0,s1 in zip(a,a[1:]+a[:1]):AR[s0,s1]=k
    n=len(V);libres=[]
    for (s0,s1),k in AR.items():
        j=AR.get((s1,s0))
        if j is None:libres.append((np.array([*S[s0][0],H[s0,k]]),np.array([*S[s1][0],H[s1,k]])))
        if j is None or j==k or (s0,s1)>(s1,s0):continue
        a,c_=S[s0][0],S[s1][0];z=(H[s0,k],H[s1,k],H[s1,j],H[s0,j])
        if abs(z[0]-z[3])<.05 and abs(z[1]-z[2])<.05:continue
        o=len(V);V+=[(*a,z[0]),(*c_,z[1]),(*c_,z[2]),(*a,z[3])];T+=[(o,o+1,o+2),(o,o+2,o+3)]
    return np.array(V),np.array(T),libres,n
if __name__=='__main__':
    # contrôle : écart au LiDAR, et ruptures dessinées sur la photo
    import pickle,cv2
    B=pickle.load(open('data/bati_3d.pkl','rb'));mns=np.load('data/mns.npy').astype('f8');im=cv2.imread('data/thr_440.png');p=im.shape[0]/440;E=[];q=lambda a:tuple(int(v) for v in((a[0]+220)*p,(220-a[1])*p))
    for b in B:
        V,T,L,n=maille(b,mns);t=V[T[T[:,0]<n]];x0,y0,x1,y1=b['pol'].bounds;X,Y=[a.ravel() for a in np.meshgrid(np.arange(x0,x1,.5),np.arange(y0,y1,.5))];m=shapely.contains_xy(b['pol'].buffer(-.7),X,Y);X,Y=X[m],Y[m]
        for a,c in L:cv2.line(im,q(a),q(c),(255,200,0),4)
        for u in T[T[:,0]>=n][::2]:cv2.line(im,q(V[u[0]]),q(V[u[1]]),(0,0,255),5)
        if len(X)<8:continue
        a,b_,c=t[:,0],t[:,1],t[:,2];d=(b_[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b_[:,1]-a[:,1])*(c[:,0]-a[:,0]);v=((X[:,None]-a[:,0])*(c[:,1]-a[:,1])-(Y[:,None]-a[:,1])*(c[:,0]-a[:,0]))/d;w=((b_[:,0]-a[:,0])*(Y[:,None]-a[:,1])-(b_[:,1]-a[:,1])*(X[:,None]-a[:,0]))/d
        z=np.where((v>-1e-6)&(w>-1e-6)&(v+w<1+1e-6),a[:,2]+v*(b_[:,2]-a[:,2])+w*(c[:,2]-a[:,2]),-1e9).max(1);e=np.abs(z-nd.map_coordinates(mns,[(240-Y)/.5-.5,(X+240)/.5-.5],order=1));E.append((np.median(e),np.percentile(e,90)))
    E=np.array(E);print('écart au LiDAR par bâtiment : médiane %.2f m, neuf points sur dix sous %.2f m (médiane des bâtiments)'%(np.median(E[:,0]),np.median(E[:,1])),len(E));cv2.imwrite('controle/pans.jpg',im)
