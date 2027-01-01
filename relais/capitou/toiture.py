"""Toits et décalages lus dans toits_lidar.json.gz : pour chaque bâtiment, de combien déplacer son emprise BD TOPO, et ses pans de toit.

Le calcul est fait à part, sur les points du LiDAR HD, avec Roofer (TU Delft, https://github.com/3DBAG/roofer) ; seul son résultat est ici.
Longueurs en centimètres, dans le repère du modèle :
  id   identifiant BD TOPO ; l'ordre de la liste fixe le numéro du bâtiment, dont dépendent releve.txt et export.py
  d    déplacement de l'emprise, en mètres (est, nord) ; deb : débord du toit ; c : contour du toit
  t    pans, m : petits murs entre deux pans, chacun en anneaux x, y, z
  o    cheminées et édicules : x, y, direction (millièmes), longueur, largeur, bas, haut
  x    morceaux de l'emprise BD TOPO où le LiDAR ne voit pas de toit, mais le sol
  f    fronton plus haut que le toit, lu sur une photo de rue : numéro du mur, profil p (place le long du mur, hauteur au-dessus du sol), croix
  e    emprise des murs, quand celle de la BD TOPO ne convient pas
  ajouts : volumes absents de la BD TOPO ou du modèle de surface, avec leur nom n ; auvent : posé sur des poteaux, sans murs ;
           terrasse : toit que le LiDAR range avec le sol, à retirer du relief
"""
import numpy as np,json,gzip,os,shapely,mapbox_earcut as ec
from shapely.geometry import Polygon,LineString,Point
ICI=os.path.dirname(os.path.abspath(__file__))
def lire():return json.loads(gzip.decompress(open(os.path.join(ICI,'toits_lidar.json.gz'),'rb').read()))
m2=lambda r:np.array(r,float).reshape(-1,2)/100
m3=lambda r:np.array(r,float).reshape(-1,3)/100
def contour(e):
    p=shapely.make_valid(Polygon(m2(e['c'][0]),[m2(r) for r in e['c'][1:]]));return max(shapely.get_parts(p),key=lambda g:g.area)
def plan(r):
    """z = a x + b y + c, par la normale de l'anneau"""
    o=r.mean(0);q=r-o;n=np.cross(q,np.roll(q,-1,0)).sum(0)
    return np.array([0,0,r[:,2].max()]) if abs(n[2])<1e-9 else np.array([-n[0]/n[2],-n[1]/n[2],o[2]+(n[0]*o[0]+n[1]*o[1])/n[2]])
def propre(r):
    k=np.hypot(*(r[:,:2]-np.roll(r[:,:2],1,0)).T)>.004;return r[k] if k.sum()>2 else r
def maille(e,marge=.06):
    """sommets, triangles, bords libres (l'extérieur à droite), nombre de sommets de toit (les suivants sont ceux des petits murs)"""
    plein=couvert(e);bord=plein.boundary;shapely.prepare(plein);V,T,L=[],[],[];serre=e['deb']<.1
    for f in e['t']:
        R=[propre(m3(r)) for r in f];R=[r for r in R if len(r)>2]
        if not R:continue
        aire=lambda r:float((r[:,0]*np.roll(r[:,1],-1)-np.roll(r[:,0],-1)*r[:,1]).sum()/2)
        R=[r if (aire(r)>0)==(k==0) else r[::-1] for k,r in enumerate(R)]
        if abs(aire(R[0]))<.02:continue
        C=plan(R[0]);S=[]
        for r in R:
            n=len(r);lib=np.zeros(n,bool)
            for i in range(n):
                a,b=r[i],r[(i+1)%n];l=np.hypot(*(b-a)[:2]);lib[i]=l>.01 and all(bord.distance(Point(q))<.04 for q in(a[:2],b[:2],(a[:2]+b[:2])/2)) and not plein.contains(Point((a[:2]+b[:2])/2+np.array([(b-a)[1],-(b-a)[0]])/l*.06))          # le côté intérieur d'un pan très mince n'est pas un bord
            if serre:
                # toit sans débord : on le fait dépasser à peine, sinon la rive et le mur se confondent
                q=r.copy();nn=np.array([[(r[(i+1)%n]-r[i])[1],-(r[(i+1)%n]-r[i])[0]] for i in range(n)]);nn/=np.maximum(np.hypot(*nn.T)[:,None],1e-9)
                for i in range(n):
                    w=[nn[j] for j in(i-1,i) if lib[j]]
                    if w:s=np.sum(w,0);s/=max(np.hypot(*s),1e-6);q[i,:2]+=s*marge/max(.5,float(s@w[0]));q[i,2]=C@[*q[i,:2],1]
                r=q
            S.append(r);L+=[(r[i].copy(),r[(i+1)%n].copy()) for i in range(n) if lib[i]]
        P=np.concatenate(S);t=ec.triangulate_float64(P[:,:2],np.cumsum([len(r) for r in S]).astype('u4')).reshape(-1,3).astype(int);u,v=P[t[:,1],:2]-P[t[:,0],:2],P[t[:,2],:2]-P[t[:,0],:2];ar=u[:,0]*v[:,1]-u[:,1]*v[:,0];t=np.where(ar[:,None]<0,t[:,::-1],t)[np.abs(ar)>1e-5];o=sum(map(len,V));V.append(P);T.append(t+o)
    n=sum(map(len,V));vus=set()
    for f in e.get('m',[]):
        r=m3(f[0])
        if len(r)<3:continue
        d=r[:,:2]-r[0,:2];k=int(np.hypot(*d.T).argmax());l=np.hypot(*d[k])
        if l<.03 or np.ptp(r[:,2])<.05:continue
        u=d[k]/l;cle=tuple(sorted({tuple(np.round(q*20).astype(int)) for q in r}))
        if cle in vus:continue
        vus.add(cle);P=np.c_[d@u,r[:,2]];t=ec.triangulate_float64(P,np.array([len(P)],'u4')).reshape(-1,3).astype(int);a,b=P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]];t=t[np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0])>1e-4];o=sum(map(len,V));V.append(r);T.append(t+o)
    return np.concatenate(V),np.concatenate(T),L,n
def plans(e):
    """un plan par orientation de toit, du plus grand au plus petit"""
    C=[]
    for f in e['t']:
        r=m3(f[0]);a=abs((r[:,0]*np.roll(r[:,1],-1)-np.roll(r[:,0],-1)*r[:,1]).sum()/2)
        if a>1.5:C.append((a,plan(r),r[:,:2].mean(0)))
    C.sort(key=lambda t:-t[0]);O=[]
    for a,p,c in C:
        if not any(abs((p-q)@[*c,1])<.12 and np.hypot(*(p-q)[:2])<.05 for q in O):O.append(p)
    return np.array(O[:12])
def couvert(e):
    """ce que les pans couvrent vraiment : le LiDAR voit le sol là où la BD TOPO dessine trop large"""
    return shapely.unary_union([shapely.make_valid(Polygon(m3(f[0])[:,:2],[m3(r)[:,:2] for r in f[1:]])) for f in e['t']]).buffer(.03).buffer(-.03)
def sens(p):
    """arêtes d'une emprise, l'extérieur à droite"""
    for k,r in enumerate([p.exterior,*p.interiors]):
        c=np.array(r.coords)[:,:2];a=(c[:-1,0]*c[1:,1]-c[1:,0]*c[:-1,1]).sum();c=c if (a>0)==(k==0) else c[::-1]
        yield from((a,b) for a,b in zip(c[:-1],c[1:]) if np.hypot(*(b-a))>=.15)
def associe(p,q):
    """arêtes de l'emprise q, rangées dans l'ordre de celles de p, dont elles sont les remplaçantes : une arête disparue vaut None, les nouvelles sont à la fin"""
    av,ap=list(sens(p)),list(sens(q));V=[]
    for j,(a,b) in enumerate(ap):
        L=np.hypot(*(b-a));u=(b-a)/L
        for i,(c,d) in enumerate(av):
            l=np.hypot(*(d-c));s=sorted((float((c-a)@u),float((d-a)@u)));com=min(L,s[1])-max(0,s[0]);off=abs(float(((c+d)/2-(a+b)/2)@[u[1],-u[0]]))
            if u@(d-c)/l>.985 and com>.45*min(L,l) and off<4:V.append((off-.5*com/max(L,l),i,j))
    pris,fait={},set()
    for _,i,j in sorted(V):
        if i not in pris and j not in fait:pris[i]=j;fait.add(j)
    return [ap[pris[i]] if i in pris else None for i in range(len(av))]+[ap[j] for j in range(len(ap)) if j not in fait]
def recoupe(p,X,retrait=.12):
    """murs ramenés au bord du toit là où la BD TOPO dessine trop large (excédents X)"""
    J=dict(join_style='mitre',mitre_limit=3);q=p.difference(shapely.unary_union([Polygon(m2(x)).buffer(retrait,**J) for x in X])).buffer(-.4,**J).buffer(.4,**J).intersection(p);q=max(shapely.get_parts(q),key=lambda g:g.area);return Polygon(q.exterior,[r for r in q.interiors if Polygon(r).area>2]).simplify(.08)
def emprise(BAT,marge=0.):
    """surface au sol des bâtiments ; on passe sous un auvent"""
    return shapely.unary_union([b['pol'] for b in BAT if not b.get('auvent')]).buffer(marge) if marge else shapely.unary_union([b['pol'] for b in BAT if not b.get('auvent')])
def hauteur(M,x,y):
    """hauteur du toit à la verticale d'un point (le pan le plus haut) ; -inf hors du toit"""
    V,T=M[:2];q=V[T];A,B,C=q[:,0],q[:,1],q[:,2];d=(B[:,0]-A[:,0])*(C[:,1]-A[:,1])-(B[:,1]-A[:,1])*(C[:,0]-A[:,0]);k=np.abs(d)>1e-6;A,B,C,d=A[k],B[k],C[k],d[k]
    x,y=np.atleast_1d(x)[:,None],np.atleast_1d(y)[:,None];v=((x-A[:,0])*(C[:,1]-A[:,1])-(y-A[:,1])*(C[:,0]-A[:,0]))/d;w=((B[:,0]-A[:,0])*(y-A[:,1])-(B[:,1]-A[:,1])*(x-A[:,0]))/d;e=1e-3;z=A[:,2]+v*(B[:,2]-A[:,2])+w*(C[:,2]-A[:,2]);return np.where((v>-e)&(w>-e)&(v+w<1+e),z,-np.inf).max(1)
def cheminees(e,M):
    """boîtes posées sur le toit : même forme que celles relevées dans le modèle de surface"""
    O=[]
    for x,y,u,v,a,b,z0,z1 in e.get('o',[]):
        x,y,a,b,z0,z1=[q/100 for q in(x,y,a,b,z0,z1)];z=float(hauteur(M,x,y)[0]);z=z if np.isfinite(z) else z0
        if z1-z>.45:O.append(dict(x=x,y=y,z=z,h=min(3.,z1-z),a=max(.4,a),b=max(.35,b),u=[u/1000,v/1000]))
    return O
