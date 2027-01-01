"""Ajustement d'ensemble : deux photos qui voient le même mur doivent y placer les mêmes détails au même endroit.
Les murs (BD TOPO) donnent la distance, la ligne des toits (LiDAR) la position absolue."""
import numpy as np,json,pickle,cv2,shapely
from scipy.optimize import least_squares
from scipy.sparse import coo_matrix
from scipy import ndimage as nd
from shapely import STRtree
import pose as Q
BAT=pickle.load(open('data/bati_3d.pkl','rb'));DL=json.load(open('data/photos.json'));D={d['id']:d for d in DL}
O={o['id']:o for o in json.load(open('data/poses2.json'))};O1={o['id']:o for o in json.load(open('data/poses.json'))}
bon=lambda o:np.isfinite(o['med']) and o['med']<.75 and o['cout']<2.4 and o['n']>=60
ID=[i for i in O];
# correction GPS locale des voisines bien calées
seq={}
for i in ID:seq.setdefault(D[i]['col'],[]).append(i)
P0=np.zeros((len(ID),6));SIG=np.zeros((len(ID),6));K={i:k for k,i in enumerate(ID)}
for col,L in seq.items():
    L.sort(key=lambda i:D[i]['t'])
    for a,i in enumerate(L):
        o=O[i];d=D[i]
        if bon(o):P0[K[i]]=o['p'];SIG[K[i]]=[.35,.35,.08,1.,.8,.8]
        else:
            V=[(abs(a-b),j) for b,j in enumerate(L) if b!=a and bon(O[j]) and abs(a-b)<15 and np.hypot(D[j]['x']-d['x'],D[j]['y']-d['y'])<45];V.sort();V=V[:6]
            m=np.median([[O[j]['p'][0]-D[j]['x'],O[j]['p'][1]-D[j]['y'],(O[j]['p'][3]-D[j]['az']+180)%360-180,O[j]['p'][4]-D[j]['pitch'],O[j]['p'][5]] for _,j in V],0) if V else np.zeros(5)
            P0[K[i]]=[d['x']+m[0],d['y']+m[1],2.0,d['az']+m[2],d['pitch']+m[3],m[4]];SIG[K[i]]=[1.6,1.6,.12,6.,3.,3.]
def solv(x,y):return nd.map_coordinates(Q.mnt,[(Q.R0-y)/Q.P-.5,(x+Q.R0)/Q.P-.5],order=1,mode='nearest')
def rots(p):
    a,b,c=-np.radians(p[:,3]),np.radians(p[:,4]),np.radians(p[:,5]);ca,sa,cb,sb,cc,sc=np.cos(a),np.sin(a),np.cos(b),np.sin(b),np.cos(c),np.sin(c);R=np.empty((len(p),3,3))
    R[:,0,0]=ca*cc-sa*sb*sc;R[:,0,1]=-sa*cb;R[:,0,2]=ca*sc+sa*sb*cc
    R[:,1,0]=sa*cc+ca*sb*sc;R[:,1,1]=ca*cb;R[:,1,2]=sa*sc-ca*sb*cc
    R[:,2,0]=-cb*sc;R[:,2,1]=sb;R[:,2,2]=cb*cc;return R
VOL=[b['pol'].buffer(-.3) for b in BAT if not b.get('auvent')];TV=STRtree(VOL);IM={}
def img(k):
    if k not in IM:IM[k]=cv2.imread(f"sd/{ID[k]}.jpg")
    return IM[k]
sift=cv2.SIFT_create(700,contrastThreshold=.02)
def apparie(P,ppm=34,portee=20):
    R=rots(P);C=np.c_[P[:,0],P[:,1],solv(P[:,0],P[:,1])+P[:,2]];out=[];npair=0
    for ib,b in enumerate(BAT):
        for im_,m in enumerate(b['murs']):
            if not m['libre'] or m['L']<2.2:continue
            mid=(m['a']+m['c'])/2;d=C[:,:2]-mid;ds=np.hypot(*d.T);co=(d@m['n'])/np.maximum(ds,.1);J=np.where((ds<portee+m['L']/3)&(co>.22)&(ds>1.5))[0]
            if len(J)<2:continue
            seg=shapely.linestrings(np.stack([np.repeat((mid+m['n']*.4)[None],len(J),0),C[J,:2]],1));h=TV.query(seg,predicate='intersects')[0];J=np.delete(J,np.unique(h));
            if len(J)<2:continue
            s=co[J]/ds[J];J=J[np.argsort(-s)[:7]];z0,z1=m['zsol']-.2,min(float(np.max(m['haut']))+.3,m['zsol']+13);W=int((m['L']+2.4)*ppm);H=int((z1-z0)*ppm);u=(m['c']-m['a'])/m['L']
            S=(np.arange(W)+.5)/ppm-1.2;Z=z1-(np.arange(H)+.5)/ppm;F=[]
            for k in J:
                X=np.empty((H,W,3));X[...,:2]=(m['a']+u*S[:,None])[None];X[...,2]=Z[:,None];v=(X-C[k])@R[k];r=np.linalg.norm(v,axis=-1);im=img(k);h_,w_=im.shape[:2];uu=(np.arctan2(v[...,0],v[...,1])/(2*np.pi)+.5)*w_-.5;vv=(.5-np.arcsin((v[...,2]/r).clip(-1,1))/np.pi)*h_-.5
                q=cv2.remap(im,(uu%w_).astype('f4'),vv.astype('f4'),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP);g=cv2.cvtColor(q,cv2.COLOR_BGR2GRAY);ma=((vv<h_*.70)*255).astype('u1');kp,de=sift.detectAndCompute(g,ma)
                if de is None or len(kp)<12:F.append(None);continue
                pt=np.array([a.pt for a in kp]);ii=pt.round().astype(int);ry=(v/r[...,None])[ii[:,1].clip(0,H-1),ii[:,0].clip(0,W-1)]
                # rayon exact au point sous-pixel
                Xp=np.c_[m['a']+u*((pt[:,0]+.5)/ppm-1.2)[:,None],z1-(pt[:,1]+.5)/ppm];vp=(Xp-C[k])@R[k];vp/=np.linalg.norm(vp,axis=1)[:,None];de=np.sqrt(de/np.maximum(de.sum(1,keepdims=True),1e-6));F.append((pt,de,vp))
            for x in range(len(J)):
                for y in range(x+1,len(J)):
                    if F[x] is None or F[y] is None:continue
                    if np.hypot(*(C[J[x],:2]-C[J[y],:2]))<.6:continue
                    M=cv2.BFMatcher().knnMatch(F[x][1].astype('f4'),F[y][1].astype('f4'),k=2);g=[a for a,*r in M if r and a.distance<.8*r[0].distance]
                    if len(g)<10:continue
                    A=F[x][0][[a.queryIdx for a in g]];B=F[y][0][[a.trainIdx for a in g]];T,inl=cv2.findHomography(A.astype('f4'),B.astype('f4'),cv2.RANSAC,4.)
                    if T is None or inl.sum()<10 or inl.mean()<.25:continue
                    dt=np.median(np.linalg.norm(A-B,axis=1)[inl.ravel()>0])/ppm
                    if dt>4.5:continue
                    npair+=1;idx=np.where(inl.ravel()>0)[0];idx=idx[np.linspace(0,len(idx)-1,min(len(idx),30)).astype(int)]
                    for t in np.unique(idx):out.append((J[x],J[y],F[x][2][g[t].queryIdx],F[y][2][g[t].trainIdx],m['a'],u,m['n']))
    print('paires',npair,'points',len(out),flush=True);return out
def ajuste(P,obs,sig,ref):
    i=np.array([o[0] for o in obs]);j=np.array([o[1] for o in obs]);ri=np.array([o[2] for o in obs]);rj=np.array([o[3] for o in obs]);a=np.array([o[4] for o in obs]);u=np.array([o[5] for o in obs]);n=np.array([o[6] for o in obs]);n3=np.c_[n,np.zeros(len(n))];N=len(P)
    def proj(p,R,z,k,r):
        c=np.c_[p[k,0],p[k,1],z[k]];d=np.einsum('nij,nj->ni',R[k],r);t=((a-c[:,:2])*n).sum(1)/np.minimum((d*n3).sum(1),-.05);X=c+t[:,None]*d;return ((X[:,:2]-a)*u).sum(1),X[:,2]
    def f(q):
        p=ref+q.reshape(N,6)*sig;R=rots(p);z=solv(p[:,0],p[:,1])+p[:,2];s1,z1=proj(p,R,z,i,ri);s2,z2=proj(p,R,z,j,rj);e=np.clip(np.r_[s1-s2,z1-z2]/.06,-200,200);w=np.sqrt(np.log1p(e**2/4)*4)*np.sign(e)*POI;return np.r_[w,q*1.0]
    M=len(obs);deg=np.bincount(np.r_[i,j],minlength=N);POI=np.r_[1/np.sqrt(np.maximum(deg[i],deg[j])),1/np.sqrt(np.maximum(deg[i],deg[j]))]*3.2
    ro=np.arange(M);rows=[];cols=[]
    for k in(i,j):
        for c in range(6):rows+=[ro,ro+M];cols+=[k*6+c,k*6+c]
    rows.append(np.arange(N*6)+2*M);cols.append(np.arange(N*6));rows,cols=np.concatenate(rows),np.concatenate(cols);sp=coo_matrix((np.ones(len(rows)),(rows,cols)),shape=(2*M+N*6,N*6)).tocsr()
    s=least_squares(f,((P-ref)/sig).ravel(),jac_sparsity=sp,method='trf',tr_solver='lsmr',x_scale='jac',max_nfev=40);p=ref+s.x.reshape(N,6)*sig;R=rots(p);z=solv(p[:,0],p[:,1])+p[:,2];s1,z1=proj(p,R,z,i,ri);s2,z2=proj(p,R,z,j,rj);e=np.hypot(s1-s2,z1-z2);print('cout %.0f -> %.0f'%(np.sum(f(((P-ref)/sig).ravel())**2)/2,s.cost),'ecart median %.3f m, p80 %.3f'%(np.median(e),np.percentile(e,80)),'liees',(deg>0).sum(),flush=True);return p,deg
if __name__=='__main__':
    P=P0.copy()
    for t in range(3):
        obs=apparie(P,portee=[18,20,22][t]);P,deg=ajuste(P,obs,SIG,P0)
    json.dump([dict(id=i,p=P[k].tolist(),liens=int(deg[k]),initial=P0[k].tolist(),sig=SIG[k].tolist()) for k,i in enumerate(ID)],open('data/poses3.json','w'));d=np.hypot(*(P-P0)[:,:2].T);print('deplacement median',np.median(d).round(2),'p90',np.percentile(d,90).round(2))
