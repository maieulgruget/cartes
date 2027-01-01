"""Ajustement d'ensemble des photos 360° : même détail au même endroit du mur (photo contre photo) + toits sur la ligne des toits du LiDAR.
Chaque mur garde une petite liberté en profondeur : même recalés sur le LiDAR, les murs ne sont pas au centimètre."""
import numpy as np,json,pickle,cv2,os,sys
from scipy.optimize import least_squares
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
import pose as Q,ajuste as A
from concurrent.futures import ProcessPoolExecutor
AZ=np.radians(np.arange(0,360,.5));RR=Q.RR;JEU=.12      # liberté d'un mur en profondeur, en mètres
def contour(i):
    im=cv2.resize(cv2.imread(f"sd/{i}.jpg"),(1440,720),interpolation=cv2.INTER_AREA);r,_=Q.contour(im);return r.astype('f4')
def horizon(x,y,z):
    dx=np.sin(AZ)[:,None]*RR;dy=np.cos(AZ)[:,None]*RR;i=((Q.R0-(y+dy))/Q.P).astype('i4').clip(0,Q.mns.shape[0]-1);j=((x+dx+Q.R0)/Q.P).astype('i4').clip(0,Q.mns.shape[1]-1);t=(Q.mns[i,j]-z)/RR;q=t.argmax(1);a=np.arange(len(AZ))
    return np.c_[x+dx[a,q],y+dy[a,q],Q.mns[i,j][a,q]],Q.BAT[i[a,q],j[a,q]]&(RR[q]<150),RR[q]
def lien(ray,p,porte):
    """points de toit prédits, rayon de contour le plus proche et normale au contour (repère caméra)"""
    R=A.rots(p[None])[0];z=float(A.solv(p[0:1],p[1:2])[0])+p[2];X,b,r=horizon(p[0],p[1],z);w=ray@R.T;az=np.degrees(np.arctan2(w[:,0],w[:,1]))%360;el=w[:,2];k=(az*3).astype(int)%1080;o=np.argsort(el);top=np.full(1080,-1);top[k[o]]=o;e=top[top>=0];env=w[e]
    # les points du contour à moins de 0,6° sous l'enveloppe comptent aussi (bords verticaux)
    kt=cKDTree(env);d=X-[p[0],p[1],z];d/=np.linalg.norm(d,axis=1)[:,None];ds,nn=kt.query(d);ok=b&(ds<np.radians(porte))
    if ok.sum()<25:return None
    _,v=kt.query(env[nn[ok]],k=7);V=env[v];V=V-V.mean(1,keepdims=True);_,s,vt=np.linalg.svd(V);t=vt[:,0];c=env[nn[ok]];n=np.cross(c,t);n/=np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-6);lin=s[:,1]<.45*s[:,0]
    return X[ok][lin],ray[e[nn[ok]]][lin],(n@R)[lin],np.sqrt(.006**2+(.28/r[ok][lin])**2)
def resout(P,ref,sig,obs,lw,nw,cont,porte,poidsh):
    N=len(P);i=np.array([o[0] for o in obs]);j=np.array([o[1] for o in obs]);ri=np.array([o[2] for o in obs]);rj=np.array([o[3] for o in obs]);a=np.array([o[4] for o in obs]);u=np.array([o[5] for o in obs]);n=np.array([o[6] for o in obs]);M=len(obs);deg=np.bincount(np.r_[i,j],minlength=N);pw=2.6/np.sqrt(np.maximum(deg[i],deg[j]));pw=np.r_[pw,pw]
    HK,HX,HN,HS=[],[],[],[]
    for k in range(N):
        l=lien(cont[k],P[k],porte)
        if l is None or len(l[0])<20:continue
        HK.append(np.full(len(l[0]),k));HX.append(l[0]);HN.append(l[2]);HS.append(l[3]*np.sqrt(len(l[0]))/poidsh)
    HK,HX,HN,HS=map(np.concatenate,(HK,HX,HN,HS));nh=len(HK)
    def f(q):
        p=ref+q[:N*6].reshape(N,6)*sig;dl=q[N*6:]*JEU;R=A.rots(p);z=A.solv(p[:,0],p[:,1])+p[:,2];C=np.c_[p[:,0],p[:,1],z];ad=a+n*dl[lw][:,None]
        def pr(k,r):
            d=np.einsum('nij,nj->ni',R[k],r);t=((ad-C[k,:2])*n).sum(1)/np.minimum((d[:,:2]*n).sum(1),-.05);X=C[k]+t[:,None]*d;return ((X[:,:2]-a)*u).sum(1),X[:,2]
        s1,z1=pr(i,ri);s2,z2=pr(j,rj);e=np.clip(np.r_[s1-s2,z1-z2]/.07,-300,300);w=np.sign(e)*np.sqrt(3*np.log1p(e*e/3))*pw
        v=HX-C[HK];v/=np.linalg.norm(v,axis=1)[:,None];g=np.einsum('nji,nj->ni',R[HK],v);h=(g*HN).sum(1)/ (HS*poidsh/np.sqrt(np.bincount(HK,minlength=N)[HK]));h=np.sign(h)*np.sqrt(3*np.log1p(h*h/3))*poidsh/np.sqrt(np.bincount(HK,minlength=N)[HK])
        return np.r_[w,h,q]
    ro=np.arange(M);rows,cols=[],[]
    for k in(i,j):
        for c in range(6):rows+=[ro,ro+M];cols+=[k*6+c]*2
    rows+=[ro,ro+M];cols+=[N*6+lw]*2;rh=np.arange(nh)+2*M
    for c in range(6):rows.append(rh);cols.append(HK*6+c)
    T=N*6+nw;rows.append(np.arange(T)+2*M+nh);cols.append(np.arange(T));rows,cols=np.concatenate(rows),np.concatenate(cols);sp=coo_matrix((np.ones(len(rows)),(rows,cols)),shape=(2*M+nh+T,T)).tocsr();q0=np.r_[((P-ref)/sig).ravel(),resout.dl/JEU]
    s=least_squares(f,q0,jac_sparsity=sp,method='trf',tr_solver='lsmr',x_scale='jac',max_nfev=25);q=s.x;p=ref+q[:N*6].reshape(N,6)*sig;resout.dl=q[N*6:]*JEU;return p,deg,nh
def ecarts(P,obs,lw):
    R=A.rots(P);C=np.c_[P[:,0],P[:,1],A.solv(P[:,0],P[:,1])+P[:,2]];out=[]
    for w,(i,j,ri,rj,a,u,n) in zip(lw,obs):
        X=[];a2=a+n*resout.dl[w]
        for k,r in((i,ri),(j,rj)):d=R[k]@r;t=((a2-C[k,:2])@n)/min(d[:2]@n,-.05);X.append(C[k]+t*d)
        out.append(np.linalg.norm(X[0]-X[1]))
    return np.array(out)
def horiz_med(P,cont):
    out=[]
    for k in range(len(P)):
        l=lien(cont[k],P[k],4.)
        if l is None:out.append((9,0));continue
        X,ry,n,s=l;p=P[k];R=A.rots(p[None])[0];z=float(A.solv(p[0:1],p[1:2])[0])+p[2];v=X-[p[0],p[1],z];v/=np.linalg.norm(v,axis=1)[:,None];out.append((np.degrees(np.median(np.abs(((v@R)*n).sum(1)))),len(X)))
    return np.array(out)
if __name__=='__main__':
    ID=A.ID
    if os.path.exists('data/cont.pkl'):cont=pickle.load(open('data/cont.pkl','rb'))
    else:
        with ProcessPoolExecutor(2) as ex:cont=list(ex.map(contour,ID,chunksize=8))
        pickle.dump(cont,open('data/cont.pkl','wb'))
    B=np.array([A.bon(A.O[i]) for i in ID]);ref=A.P0.copy();P=ref.copy();sig=np.where(B[:,None],[[.8,.8,.10,2.5,2.,2.]],[[2.2,2.2,.12,8.,3.5,3.5]]);h=horiz_med(P,cont);print('depart : ecart aux toits median %.2f deg'%np.median(h[:,0]),'< 0,5 deg :',(h[:,0]<.5).sum(),flush=True)
    for t,(portee,porte,ph) in enumerate([(18,5.,14.),(20,3.,16.),(22,2.,18.)]):
        obs=A.apparie(P,portee=portee);cle={};lw=np.array([cle.setdefault((round(o[4][0],2),round(o[4][1],2),round(o[6][0],3)),len(cle)) for o in obs]);resout.dl=np.zeros(len(cle))
        for it in range(3):
            P,deg,nh=resout(P,ref,sig,obs,lw,len(cle),cont,porte*(1-.2*it),ph);e=ecarts(P,obs,lw);h=horiz_med(P,cont);print(t,it,'photo/photo med %.3f p80 %.3f m'%(np.median(e),np.percentile(e,80)),'| toits med %.2f deg, <0,5 : %d, <0,8 : %d'%(np.median(h[:,0]),(h[:,0]<.5).sum(),(h[:,0]<.8).sum()),'| murs decales med %.2f'%np.median(np.abs(resout.dl)),flush=True)
        pickle.dump((ID,P,deg,h,{k:float(resout.dl[v]) for k,v in cle.items()}),open('data/ajuste2.pkl','wb'))
