"""Bâtiments : murs de la BD TOPO remis sous leurs toits, toits et cheminées lus dans le LiDAR HD (toits_lidar.json.gz)."""
import numpy as np,pickle,json,shapely,pans,toiture as TO
from shapely.geometry import Polygon,LineString,Point
from shapely import STRtree
from scipy import ndimage as nd
from scipy.spatial import cKDTree
CX,CY=1018259.75,6280820.25;R0=240.;P=.5
mnt,mns=np.load('data/mnt_ign.npy'),np.load('data/mns.npy');N=mnt.shape[0];MX=nd.maximum_filter(mns,3)
gx=-R0+(np.arange(N)+.5)*P;gy=R0-(np.arange(N)+.5)*P;GX,GY=np.meshgrid(gx,gy)
sol=lambda x,y:nd.map_coordinates(mnt,[(R0-np.asarray(y))/P-.5,(np.asarray(x)+R0)/P-.5],order=1,mode='nearest')
G,H,I,_,_=pickle.load(open('data/murs.pkl','rb'));B0=json.load(open('data/bati.json'));rng=np.random.default_rng(3)
# la BD TOPO n'est pas au même endroit que les toits vus par le LiDAR : chaque pâté de maisons est déplacé d'un bloc (toits_lidar.json.gz)
TL=TO.lire();LU={e['id']:e for e in TL['bati']};EGLISE='BATIMENT0000002004369037';D={}
for g,h,i in zip(G,H,I):
    c=g.centroid;a=B0[i]['properties']
    if a['cleabs'] not in LU or abs(c.x-CX)>230 or abs(c.y-CY)>230 or g.area<5:continue
    q=shapely.affinity.translate(shapely.affinity.translate(shapely.force_2d(g),-CX,-CY).simplify(.12),*LU[a['cleabs']]['d'])
    if q.is_valid and q.geom_type=='Polygon' and (a['cleabs'] not in D or q.area>D[a['cleabs']][0].area):D[a['cleabs']]=(q,a)
# le clocher et la nef sont un seul bâtiment dans la BD TOPO : on les sépare d'après le LiDAR (clocher à 13,4 m, nef à 6 m)
p_,a_=D[EGLISE];A_,B_=np.array([-129.80,77.30]),np.array([-121.20,78.00]);u_=(B_-A_)/np.linalg.norm(B_-A_);v_=np.array([-u_[1],u_[0]]);T_=Polygon([A_-u_*.6-v_*.6,A_+u_*2.45-v_*.6,A_+u_*2.45+v_*3.1,A_-u_*.6+v_*3.1]);D[EGLISE+'#2']=(p_.intersection(T_),a_);D[EGLISE]=(max(shapely.get_parts(p_.difference(T_)),key=lambda g:g.area),dict(a_,_zmax=7.2))
# même numéro d'une fois à l'autre : releve.txt et export.py désignent les façades par le numéro du bâtiment
manque=[e['id'] for e in TL['bati'] if e['id'] not in D]
if manque:raise SystemExit('bâtiments disparus de la BD TOPO, numérotation à revoir : '+', '.join(manque))
# un toit-terrasse rangé avec le sol ferait une bosse dans le relief : on la remplace par le plan des alentours
for e in TL['ajouts']:
    if e.get('terrasse'):
        q=Polygon(TO.m2(e['e'])).buffer(.9);d=shapely.distance(q,shapely.points(GX,GY));m=d==0;k=(d>.3)&(d<3);z=mnt[k]
        for _ in range(6):g=np.abs(z-np.median(z))<1.;A=np.c_[GX[k][g],GY[k][g],np.ones(g.sum())];c=np.linalg.lstsq(A,z[g],rcond=None)[0]
        mnt[m]=np.minimum(mnt[m],np.c_[GX[m],GY[m],np.ones(m.sum())]@c)
np.save('data/mnt.npy',mnt)
ENT=TL['bati']+TL['ajouts'];POL=[D[e['id']][0] for e in TL['bati']]+[Polygon(TO.m2(e['e'])) for e in TL['ajouts']];ATT=[D[e['id']][1] for e in TL['bati']]+[dict(cleabs=e['id'],_ajout=e.get('n','')) for e in TL['ajouts']]
tree=STRtree(POL)
def plans(x,y,z):
    A=np.c_[x,y,np.ones_like(x)];rest=np.ones(len(x),bool);out=[];mini=max(10,int(.06*len(x)))
    for _ in range(9):
        idx=np.where(rest)[0]
        if len(idx)<mini:break
        best=(0,None);kt=cKDTree(np.c_[x[idx],y[idx]])
        for e_ in range(150):
            s=idx[rng.integers(len(idx))];v=idx[kt.query_ball_point([x[s],y[s]],(2.2,1.5,1.05)[e_%3])]      # petits voisinages : terrasses en creux dans un toit
            if len(v)<6:continue
            c,*_=np.linalg.lstsq(A[v],z[v],rcond=None)
            if np.hypot(c[0],c[1])>1.1:continue
            n=np.clip(1-np.abs(A[idx]@c-z[idx])/.2,0,None).sum()      # note douce : un plan exact l'emporte sur un plan penché qui frôle
            if n>best[0]:best=(n,c)
        if best[1] is None or (np.abs(A[idx]@best[1]-z[idx])<.17).sum()<mini:break
        c=best[1]
        for _ in range(3):
            k=idx[np.abs(A[idx]@c-z[idx])<.2];c,*_=np.linalg.lstsq(A[k],z[k],rcond=None)
        out.append(c);rest&=~((np.abs(A@c-z)<.3))
    return np.array(out)
BAT=[]
def grille(p):
    """points de contrôle dans l'emprise : mailles de 50 cm du modèle de surface"""
    x0,y0,x1,y1=p.bounds;j0,j1=np.searchsorted(gx,[x0,x1]);i0,i1=N-np.searchsorted(gy[::-1],[y1,y0]);return GX[i0:i1,j0:j1],GY[i0:i1,j0:j1],(i0,i1,j0,j1)
def depuis_surface(p,a,s,e):
    """toit ajusté ici, sur le modèle de surface : pour les bâtiments où c'est meilleur que le calcul sur les points"""
    X,Y,(i0,i1,j0,j1)=grille(p);Z=mns[i0:i1,j0:j1];q=p.buffer(-.35);m=shapely.contains_xy(q if q.area>2 else p,X,Y);x,y,z=X[m],Y[m],Z[m];k=(z>s+1.4)&(z<s+a.get('_zmax',99))
    if k.sum()<4:raise SystemExit('pas de toit pour '+a['cleabs'])
    x,y,z,mx=x[k],y[k],z[k],MX[i0:i1,j0:j1][m][k];bd=shapely.distance(shapely.points(x,y),p.boundary);g=~((bd<1.15)&(mx-z>.9))      # bords du MNS à cheval entre toit et rue
    if g.mean()>.45 and g.sum()>=4:x,y,z=x[g],y[g],z[g]
    C=plans(x,y,z) if len(x)>=14 else np.zeros((0,3))
    if len(C)==0:C=np.array([[0,0,float(np.median(z))]])
    c=TO.contour(e);r=[np.array(t.coords)[:-1] for t in(c.exterior,*c.interiors)]
    b=dict(pol=p,sol=s,zmax=a.get('_zmax',99),plans=C,toit=(np.c_[np.concatenate(r),np.zeros(sum(map(len,r)))],None,[len(t) for t in r]));return pans.maille(b,mns.astype('f8')),C
# murs ramenés au bord des toits ; l'ordre des murs ne change pas, releve.txt en dépend
ARE=[]
for ib,(p,e) in enumerate(zip(POL,ENT)):
    if 'e' in e:POL[ib]=Polygon(TO.m2(e['e']))
    elif 'x' in e:POL[ib]=TO.recoupe(p,e['x'])
    ARE.append([] if e.get('auvent') else TO.associe(p,POL[ib]))
tree=STRtree(POL);AUV={i for i,e in enumerate(ENT) if e.get('auvent')}
for ib,(p,a,e) in enumerate(zip(POL,ATT,ENT)):
    s=float(sol([p.centroid.x],[p.centroid.y])[0])
    if 't' in e:M=TO.maille(e);C=TO.plans(e)
    else:M,C=depuis_surface(p,a,s,e)
    if len(C)==0:C=np.array([[0,0,float(np.median(M[0][:M[3],2]))]])
    som=cKDTree(M[0][:M[3],:2])
    def zt(px,py):
        """hauteur du toit ; hors du toit, celle de son bord le plus proche"""
        px,py=np.atleast_1d(px),np.atleast_1d(py);z=TO.hauteur(M,px,py);h=~np.isfinite(z)
        if h.any():z[h]=M[0][som.query(np.c_[px[h],py[h]])[1],2]
        return z
    X,Y,_=grille(p);m=shapely.contains_xy(p,X,Y);z=zt(X[m],Y[m]) if m.any() else M[0][:M[3],2]
    autres=[POL[t] for t in tree.query(p.buffer(.6)) if t!=ib and t not in AUV];U=shapely.unary_union(autres) if autres else Polygon()
    murs=[];o_=np.array(p.exterior.coords[0][:2])
    for q in ARE[ib]:
        q0,q1=q if q is not None else (o_,o_+[.02,0]);L=float(np.hypot(*(q1-q0)));u=(q1-q0)/L;n=np.array([u[1],-u[0]]);t=np.linspace(0,1,max(2,int(L/.4)+2));pp=q0+(q1-q0)*t[:,None];zz=zt(pp[:,0]-n[0]*.1,pp[:,1]-n[1]*.1);zs=sol(pp[:,0]+n[0]*.4,pp[:,1]+n[1]*.4)
        m=(q0+q1)/2+n*.35;lib=q is not None and (not U.contains(Point(m)) if not U.is_empty else True)
        murs.append(dict(a=q0,c=q1,L=L,n=n,t=t,haut=zz,bas=zs-.25,zsol=float(np.median(zs)),libre=bool(lib)))
    if 'f' in e:
        m=murs[e['f']['mur']];q=TO.m2(e['f']['p']);t=q[:,0]/m['L'];m.update(t=t,haut=q[:,1]+m['zsol'],bas=np.interp(t,m['t'],m['bas']),fronton=[v/100 for v in e['f'].get('croix',[])])
    chem=TO.cheminees(e,M)
    if ib in AUV:          # poteaux
        u=(np.array(p.exterior.coords[1])-p.exterior.coords[0])[:2];u/=np.hypot(*u);q=np.array(p.buffer(-.12,join_style='mitre').exterior.coords)[:-1];chem=[dict(x=float(x),y=float(y),z=float(sol([x],[y])[0]),h=float(zt(x,y)[0]-sol([x],[y])[0]-.16),a=.13,b=.13,u=[float(v) for v in u]) for x,y in q]
    BAT.append(dict(id=a['cleabs'],pol=p,sol=s,plans=C,maille=M,contour=TO.contour(e),deb=e['deb'],chem=chem,auvent=ib in AUV,murs=murs,ajout=a.get('_ajout'),attr={k:a.get(k) for k in('usage_1','nature','hauteur','nombre_d_etages','materiaux_des_murs','materiaux_de_la_toiture','date_d_apparition','identifiants_rnb')},h=float(np.percentile(z,60)-s)))
pickle.dump(BAT,open('data/bati_3d.pkl','wb'))
print('batiments',len(BAT),'dont ajoutés',sum(b['ajout'] is not None for b in BAT),'· toits calculés sur les points',sum('t' in e for e in ENT),'· triangles',sum(len(b['maille'][1]) for b in BAT),'· murs libres',sum(m['libre'] for b in BAT for m in b['murs']),'· cheminées',sum(len(b['chem']) for b in BAT))
# contrôle : écart au modèle de surface
E=[]
for b in BAT:
    X,Y,(i0,i1,j0,j1)=grille(b['pol']);m=shapely.contains_xy(b['pol'].buffer(-.7),X,Y)
    if m.sum()>7:E.append(np.nanmedian(np.abs(TO.hauteur(b['maille'],X[m],Y[m])-mns[i0:i1,j0:j1][m])))
print('écart au modèle de surface, médiane par bâtiment : %.2f m, un sur dix au-dessus de %.2f'%(np.median(E),np.percentile(E,90)))
