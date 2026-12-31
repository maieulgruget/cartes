"""Bâtiments : murs de la BD TOPO, toits en pans plans ajustés sur le MNS LiDAR HD, débords de toit sur les côtés libres."""
import numpy as np,pickle,json,shapely
from shapely.geometry import Polygon,LineString,Point
from shapely import STRtree
from scipy import ndimage as nd
from scipy.spatial import Delaunay,cKDTree
CX,CY=1018260.,6280820.;R0=240.;P=.5
mnt,mns=np.load('data/mnt.npy'),np.load('data/mns.npy');N=mnt.shape[0];MX=nd.maximum_filter(mns,3)
gx=-R0+(np.arange(N)+.5)*P;gy=R0-(np.arange(N)+.5)*P;GX,GY=np.meshgrid(gx,gy)
sol=lambda x,y:nd.map_coordinates(mnt,[(R0-np.asarray(y))/P-.5,(np.asarray(x)+R0)/P-.5],order=1,mode='nearest')
G,H,I,_,_=pickle.load(open('data/murs.pkl','rb'));B0=json.load(open('data/bati.json'));rng=np.random.default_rng(3)
POL=[];ATT=[]
for g,h,i in zip(G,H,I):
    c=g.centroid
    if abs(c.x-CX)>225 or abs(c.y-CY)>225 or g.area<5:continue
    q=shapely.affinity.translate(shapely.force_2d(g),-CX,-CY).simplify(.12)
    if q.is_valid and q.geom_type=='Polygon':POL.append(q);ATT.append(B0[i]['properties'])
# le clocher et la nef sont un seul bâtiment dans la BD TOPO : on les sépare d'après le LiDAR (clocher à 13,4 m, nef à 6 m)
for i_,a_ in enumerate(ATT):
    if a_['cleabs']=='BATIMENT0000002004369037':
        A_,B_=np.array([-129.80,77.30]),np.array([-121.20,78.00]);u_=(B_-A_)/np.linalg.norm(B_-A_);v_=np.array([-u_[1],u_[0]]);T_=Polygon([A_-u_*.6-v_*.6,A_+u_*2.45-v_*.6,A_+u_*2.45+v_*3.1,A_-u_*.6+v_*3.1]);c_=POL[i_].intersection(T_);n_=POL[i_].difference(T_);n_=max(shapely.get_parts(n_),key=lambda g:g.area)
        if c_.geom_type=='Polygon' and c_.area>4:POL[i_]=n_;POL.append(c_);ATT.append(a_);ATT[i_]=dict(a_,_zmax=7.2)
        break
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
for ib,(p,a) in enumerate(zip(POL,ATT)):
    x0,y0,x1,y1=p.bounds;j0,j1=np.searchsorted(gx,[x0,x1]);i0,i1=N-np.searchsorted(gy[::-1],[y1,y0])
    X,Y,Z=GX[i0:i1,j0:j1],GY[i0:i1,j0:j1],mns[i0:i1,j0:j1];q=p.buffer(-.35);m=shapely.contains_xy(q if q.area>2 else p,X,Y);x,y,z=X[m],Y[m],Z[m]
    if len(x)<4:continue
    s=float(sol([p.centroid.x],[p.centroid.y])[0]);k=(z>s+1.4)&(z<s+a.get('_zmax',99))
    if k.mean()<.35:continue          # disparu ou trop bas au moment du vol LiDAR
    x,y,z,mx=x[k],y[k],z[k],MX[i0:i1,j0:j1][m][k];bd=shapely.distance(shapely.points(x,y),p.boundary);g=~((bd<1.15)&(mx-z>.9))      # bords du MNS à cheval entre toit et rue
    if g.mean()>.45 and g.sum()>=4:x,y,z,bd=x[g],y[g],z[g],bd[g]
    C=plans(x,y,z) if len(x)>=14 else np.zeros((0,3))
    if len(C)==0:C=np.array([[0,0,float(np.median(z))]])
    E=np.abs(C@np.stack([x,y,np.ones_like(x)])-z);lab=E.argmin(0);kt=cKDTree(np.c_[x,y])
    # vote local pour lisser les étiquettes
    for _ in range(3):
        d,v=kt.query(np.c_[x,y],k=min(9,len(x)));L=lab[v];cnt=np.stack([(L==i).sum(1) for i in range(len(C))]);lab=np.where(E.min(0)<.12,E.argmin(0),cnt.argmax(0)) if _==0 else cnt.argmax(0)
    # un pan qui n'existe qu'en lisière est un artefact de bord : on le rattache au pan voisin
    if len(C)>1:
        ns=np.bincount(lab,minlength=len(C));mince=np.array([ns[i]==0 or (np.median(bd[lab==i])<.95 and ns[i]<.22*len(x)) for i in range(len(C))])
        if mince.any() and not mince.all():
            k_=~mince[lab];_,v=cKDTree(np.c_[x[k_],y[k_]]).query(np.c_[x,y]);ren=np.cumsum(~mince)-1;lab=ren[lab[k_]][v];C=C[~mince];E=E[~mince]
    # un morceau de pan de moins de 1,5 m de large n'est pas un toit : cheminée, rebord, ou mur plus haut du voisin
    if len(C)>1 and len(x)>=30:
        gi,gj=((R0-y)/P-i0).astype(int),((x+R0)/P-j0).astype(int);L=np.full((X.shape[0]+4,X.shape[1]+4),-1);L[gi+2,gj+2]=lab;dedans=np.zeros(L.shape,bool);dedans[2:-2,2:-2]=shapely.contains_xy(p.buffer(.2),X,Y)
        _,(vi,vj)=nd.distance_transform_edt(L<0,return_indices=True);L=np.where(dedans,L[vi,vj],-1);bon=np.zeros(L.shape,bool)
        for v in range(len(C)):
            M_=L==v;o_=nd.binary_opening(M_,np.ones((3,3)));bon|=M_&nd.binary_dilation(o_,np.ones((3,3)))
        if bon.sum()>.5*dedans.sum():_,(vi,vj)=nd.distance_transform_edt(~bon,return_indices=True);lab=L[vi,vj][gi+2,gj+2]
    def zt(px,py):
        px,py=np.atleast_1d(px),np.atleast_1d(py);d,v=kt.query(np.c_[px,py],k=min(5,len(x)));v=v.reshape(len(px),-1);out=np.empty(len(px))
        for t in range(len(px)):
            b=np.bincount(lab[v[t]],minlength=len(C)).argmax();out[t]=C[b]@[px[t],py[t],1]
        return np.clip(out,z.min()-.6,z.max()+.35)
    autres=[POL[t] for t in tree.query(p.buffer(.6)) if t!=ib];U=shapely.unary_union(autres) if autres else Polygon()
    deb=.38 if (len(C)>1 or np.hypot(*C[0][:2])>.12) else .12
    toit=shapely.make_valid(p.buffer(deb,join_style='mitre',mitre_limit=2).difference(U.buffer(.02)));toit=max(shapely.get_parts(toit),key=lambda t:t.area) if toit.geom_type!='Polygon' else toit
    toit=toit.buffer(-.01).simplify(.03);toit=max(shapely.get_parts(toit),key=lambda t:t.area)
    # points : contour densifié, faîtages et noues exacts, points intérieurs
    ext=shapely.segmentize(toit,1.2);cont=[np.array(ext.exterior.coords)[:-1]]+[np.array(r.coords)[:-1] for r in ext.interiors];pts=[np.c_[c,zt(c[:,0],c[:,1])] for c in cont]
    for u in range(len(C)):
        for w in range(u+1,len(C)):
            d=C[u]-C[w];nn=np.hypot(d[0],d[1])
            if nn<.08:continue
            t0=-d[2]*d[:2]/nn**2;dr=np.array([-d[1],d[0]])/nn;l=LineString([t0-dr*2000,t0+dr*2000]).intersection(toit)
            for g in shapely.get_parts(l):
                if g.geom_type!='LineString' or g.length<.8:continue
                q=np.array([g.interpolate(s).coords[0] for s in np.arange(0,g.length+.01,.6)]);dd,v=kt.query(q,k=min(14,len(x)));la=lab[v.reshape(len(q),-1)];k=((la==u).sum(1)>=2)&((la==w).sum(1)>=2)&(dd.reshape(len(q),-1)[:,0]<1.2)
                if k.sum()>1:pts.append(np.c_[q[k],q[k]@C[u][:2]+C[u][2]])
    g=np.stack(np.meshgrid(np.arange(x0,x1,1.6),np.arange(y0,y1,1.6)),-1).reshape(-1,2);g=g[shapely.contains_xy(toit.buffer(-.5),g[:,0],g[:,1])];nb=len(pts)
    base=np.concatenate(pts)
    if len(g):
        dd,_v=cKDTree(base[:,:2]).query(g);g=g[dd>.7]
        if len(g):base=np.r_[base,np.c_[g,zt(g[:,0],g[:,1])]]
    try:T=Delaunay(base[:,:2]).simplices
    except Exception:continue
    ce=base[T][:,:,:2].mean(1);T=T[shapely.contains_xy(toit.buffer(.01),ce[:,0],ce[:,1])];a_=base[T];_u,_w=a_[:,1,:2]-a_[:,0,:2],a_[:,2,:2]-a_[:,0,:2];ar=_u[:,0]*_w[:,1]-_u[:,1]*_w[:,0];T=np.where(ar[:,None]<0,T[:,::-1],T)[np.abs(ar)>1e-4]
    # murs
    murs=[]
    for ir,r in enumerate([p.exterior,*p.interiors]):
        c=np.array(r.coords)[:,:2]
        aire=(c[:-1,0]*c[1:,1]-c[1:,0]*c[:-1,1]).sum()
        if aire<0:c=c[::-1]
        if ir:c=c[::-1]
        for q0,q1 in zip(c[:-1],c[1:]):
            L=float(np.hypot(*(q1-q0)))
            if L<.15:continue
            u=(q1-q0)/L;n=np.array([u[1],-u[0]]);t=np.linspace(0,1,max(2,int(L/1.2)+2));pp=q0+(q1-q0)*t[:,None];zz=zt(pp[:,0]-n[0]*.1,pp[:,1]-n[1]*.1);zs=sol(pp[:,0]+n[0]*.4,pp[:,1]+n[1]*.4)
            m=(q0+q1)/2+n*.35;lib=not U.contains(Point(m)) if not U.is_empty else True
            murs.append(dict(a=q0,c=q1,L=L,n=n,t=t,haut=zz,bas=zs-.25,zsol=float(np.median(zs)),libre=bool(lib)))
    ZM=np.full(X.shape,np.nan,'f4');mi=shapely.contains_xy(p,X,Y);ZM[mi]=zt(X[mi],Y[mi]);BAT.append(dict(modele=(i0,j0,ZM),zmax=a.get('_zmax',99),id=a['cleabs'],pol=p,sol=s,plans=C,toit=(base,T,[len(q) for q in cont]),murs=murs,attr={k:a.get(k) for k in('usage_1','nature','hauteur','nombre_d_etages','materiaux_des_murs','materiaux_de_la_toiture','date_d_apparition','identifiants_rnb')},h=float(np.percentile(z,60)-s)))
# cheminées : petits volumes (0,25 à 4 m²) qui dépassent du toit modélisé de 0,5 à 3 m dans le LiDAR, sans tenir à un volume plus haut
ZG=np.full(mns.shape,np.nan,'f4');IB=np.full(mns.shape,-1)
for ib,b in enumerate(BAT):
    i0,j0,Z_=b.pop('modele');v=ZG[i0:i0+Z_.shape[0],j0:j0+Z_.shape[1]];w=IB[i0:i0+Z_.shape[0],j0:j0+Z_.shape[1]];m=~np.isnan(Z_);v[m]=Z_[m];w[m]=ib;b['chem']=[]
r_=mns-ZG;ec=np.nan_to_num(r_,nan=0.);lb,nl=nd.label((ec>.5)&(ec<3.2),np.ones((3,3)));nch=0
for t,sl in enumerate(nd.find_objects(lb),1):
    M_=lb[sl]==t;n_=int(M_.sum())
    if n_>16:continue
    ii,jj=np.where(M_);ii+=sl[0].start;jj+=sl[1].start;h_=float(np.percentile(ec[ii,jj],80));zz=float(np.percentile(mns[ii,jj],60));ib=int(np.bincount(IB[ii,jj]).argmax());b=BAT[ib]
    if (n_==1 and h_<.8) or b['h']<2.2 or b['zmax']<50:continue
    a0,b0_=max(0,ii.min()-12),max(0,jj.min()-12);W_=mns[a0:ii.max()+13,b0_:jj.max()+13];q_,_=nd.label(W_>zz-.4,np.ones((3,3)));k_=q_[ii-a0,jj-b0_];k_=k_[k_>0]
    if len(k_)==0 or (q_==np.bincount(k_).argmax()).sum()>n_+7:continue          # tient à un mur ou à un arbre plus haut
    f_=ec[ii,jj]>.55*h_;f_=f_ if f_.any() else np.ones(n_,bool);ii,jj=ii[f_],jj[f_]          # emprise à mi-hauteur : la maille de 50 cm étale les bords
    w_=ec[ii,jj];cx,cy=float((gx[jj]*w_).sum()/w_.sum()),float((gy[ii]*w_).sum()/w_.sum());m0=max(b['murs'],key=lambda m:m['L']);u_=(np.array(m0['c'])-np.array(m0['a']))/m0['L'];du=(gx[jj]-cx)*u_[0]+(gy[ii]-cy)*u_[1];dv=-(gx[jj]-cx)*u_[1]+(gy[ii]-cy)*u_[0]
    if any(m['libre'] and m['L']>1.5 and abs((cx-m['a'][0])*m['n'][0]+(cy-m['a'][1])*m['n'][1])<.95 and -.3<np.dot([cx-m['a'][0],cy-m['a'][1]],(np.array(m['c'])-m['a'])/m['L'])<m['L']+.3 for m in b['murs']):continue      # au bord de la rue : arbre, enseigne ou gouttière
    b['chem'].append(dict(x=cx,y=cy,z=float(ZG[ii,jj].min()),h=min(2.4,max(.6,h_)),a=float(np.clip(np.ptp(du)+.35,.45,1.9)),b=float(np.clip(np.ptp(dv)+.35,.45,1.2)),u=[float(u_[0]),float(u_[1])]));nch+=1
print('cheminees',nch,'sur',sum(bool(b['chem']) for b in BAT),'batiments')
pickle.dump(BAT,open('data/bati_3d.pkl','wb'))
print('batiments',len(BAT),'sur',len(POL),'triangles toit',sum(len(b['toit'][1]) for b in BAT),'murs libres',sum(m['libre'] for b in BAT for m in b['murs']))
import collections;print(collections.Counter(b['attr']['date_d_apparition'] and b['attr']['date_d_apparition'][:4] for b in BAT).most_common(12));print(collections.Counter(b['attr']['materiaux_des_murs'] for b in BAT).most_common(8));print(collections.Counter(b['attr']['materiaux_de_la_toiture'] for b in BAT).most_common(8));print(collections.Counter(len(b['plans']) for b in BAT))
# controle : ecart toit modelise / MNS
E=[]
for b in BAT:
    base,T,_=b['toit'];from matplotlib.tri import Triangulation,LinearTriInterpolator
    x0,y0,x1,y1=b['pol'].bounds;m=(GX>x0)&(GX<x1)&(GY>y0)&(GY<y1);m&=shapely.contains_xy(b['pol'].buffer(-.6),GX,GY)
    if m.sum()<8:continue
    f=LinearTriInterpolator(Triangulation(base[:,0],base[:,1],T),base[:,2]);e=np.abs(f(GX[m],GY[m]).filled(np.nan)-mns[m]);E.append(np.nanmedian(e))
print('ecart median par batiment: median %.2f p90 %.2f'%(np.median(E),np.percentile(E,90)))
