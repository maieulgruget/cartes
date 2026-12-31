"""Potelets : toutes les photos de rue regardent chaque point du sol à la fois.

Pour chaque case de 8 cm, on suppose un piquet d'un mètre et on regarde, dans chaque photo qui voit la case, si une bande étroite se détache des deux côtés, du pied à la tête, et s'arrête là.
Un vrai potelet est vu par toutes les photos dégagées ; un fantôme, né du croisement de deux lignes de visée, par deux ou trois seulement. Le tri se fait là-dessus, puis chaque position est réglée sur le maximum commun.

  python3 potelets.py            écrit data/potelets.json et des planches de contrôle dans controle/ ; les bons sont reportés à la main dans mobilier_releve.txt

À lancer depuis le dossier de travail (celui de faire.py), avec relais/capitou dans PYTHONPATH."""
import os,json,numpy as np,cv2,shapely
from scipy import ndimage as nd
import facades as F,pose as Q
P=.08;X0,Y0,X1,Y1=-150,-90,60,130;W,H=int((X1-X0)/P),int((Y1-Y0)/P);PORTEE=13.
HAUT=np.concatenate([[-.3,-.17],np.linspace(.1,.92,9),[1.3,1.5]])          # sous le pied, sur le piquet, au-dessus de la tête
PHOTOS=[k for k in range(len(F.O)) if X0-5<F.C[k][0]<X1+5 and Y0-5<F.C[k][1]<Y1+5]
def image(k):
    im=cv2.imread(F.hd(k));return im if im is None or im.shape[1]==5760 else cv2.resize(im,(5760,2880),interpolation=cv2.INTER_AREA)
def prend(im,k,P3):
    """couleurs de l'image k (Lab, clarté réduite) en une liste de points, par tranches"""
    a,n=P3.shape[:2];w=4096;m=int(np.ceil(n/w))*w;q=np.concatenate([P3,np.repeat(P3[:,-1:],m-n,1)],1).reshape(-1,w,3);c=F.redresse(im,k,q)[0].reshape(a,m,3)[:,:n];return cv2.cvtColor(c.astype('u1'),cv2.COLOR_BGR2LAB).astype('f4')*np.array([.55,1,1],'f4')
def degage(k,X,Y,maille=0.):
    """pas de bâtiment entre la photo et le point"""
    p=np.stack([X,Y],1);inv=None
    if maille:p,inv=np.unique((p/maille).round()*maille,axis=0,return_inverse=True)
    s=shapely.linestrings(np.stack([p,np.repeat(F.C[k][None,:2],len(p),0)],1));h=np.zeros(len(p),bool);h[F.TV.query(s,predicate='intersects')[0]]=True;return ~(h if inv is None else h[np.asarray(inv).reshape(-1)])
def note(im,k,X,Y):
    """contraste du piquet supposé avec ses deux côtés, moins ce qui se prolonge sous le pied ou au-dessus de la tête"""
    c=F.C[k];d=np.hypot(X-c[0],Y-c[1]);z=Q.sol(X,Y);n=np.stack([(Y-c[1]),-(X-c[0])],1)/d[:,None];S=[]
    for o in(-.125,-.03,0,.03,.125):
        A=np.empty((len(HAUT),len(X),3));A[...,0]=X+n[:,0]*o;A[...,1]=Y+n[:,1]*o;A[...,2]=z+HAUT[:,None];S.append(prend(im,k,A))
    I=(S[1]+S[2]+S[3])/3;q=np.minimum(np.linalg.norm(I-S[0],axis=-1),np.linalg.norm(I-S[4],axis=-1)).clip(0,38);uni=I[2:-2,:,0].std(0);return np.sort(q[2:-2],0)[1:].mean(0)-.55*q[:2].mean(0)-.55*q[-2:].mean(0)-.35*np.maximum(uni-7,0)
def balaye():
    B=np.full((8,H,W),-99.,'f4');N=np.zeros((H,W),'u1')
    for k in PHOTOS:
        c=F.C[k];j0,j1=max(int((c[0]-PORTEE-X0)/P),0),min(int((c[0]+PORTEE-X0)/P),W);i0,i1=max(int((Y1-c[1]-PORTEE)/P),0),min(int((Y1-c[1]+PORTEE)/P),H)
        if j1-j0<5 or i1-i0<5:continue
        X,Y=np.meshgrid(X0+(np.arange(j0,j1)+.5)*P,Y1-(np.arange(i0,i1)+.5)*P);d=np.hypot(X-c[0],Y-c[1]);i,j=np.where((d>2.1)&(d<PORTEE));x,y=X[i,j],Y[i,j];v=degage(k,x,y,.8);i,j,x,y=i[v]+i0,j[v]+j0,x[v],y[v]
        im=image(k) if len(x) else None
        if im is None:continue
        s=note(im,k,x,y).astype('f4');b=B[:,i,j];p=b.argmin(0);g=s>b[p,np.arange(len(i))];B[p[g],i[g],j[g]]=s[g];N[i,j]=np.minimum(N[i,j]+1,250)
    n=np.maximum(3,np.ceil(N*.5)).clip(3,8).astype(int);T=np.sort(B,0)[::-1];M=np.take_along_axis(np.cumsum(np.maximum(T,-5),0),(n-1)[None],0)[0]/n;M[N<3]=-9;G=nd.gaussian_filter(M.clip(-3,40),.8);r=int(.85/P)*2+1;pic=(G==nd.maximum_filter(G,footprint=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(r,r)).astype(bool)))&(G>7.5);i,j=np.where(pic);return np.stack([X0+(j+.5)*P,Y1-(i+.5)*P],1)[np.argsort(-G[i,j])]
g_=np.arange(-9,10)*.055;PAS=np.array([(a,b) for a in g_ for b in g_])
def mesures(XY,dmax=11.):
    """pour chaque candidat et chaque photo, la note de toutes les positions à moins de 50 cm"""
    N={}
    for k in PHOTOS:
        c=F.C[k];d=np.hypot(XY[:,0]-c[0],XY[:,1]-c[1]);J=np.where((d>2.1)&(d<dmax))[0]
        J=J[degage(k,XY[J,0],XY[J,1])] if len(J) else J;im=image(k) if len(J) else None
        if im is None:continue
        q=(XY[J][:,None]+PAS[None]).reshape(-1,2);s=note(im,k,q[:,0],q[:,1]).reshape(len(J),-1)
        for a,j in enumerate(J):N.setdefault(int(j),{})[k]=(s[a],float(d[j]))
    return N
def regle(XY,on,N,tours=4):
    """chaque piquet va au maximum commun des photos où aucun autre piquet ne le masque ; renvoie positions, part de photos où il est vu, nombre de photos, note"""
    D=np.zeros_like(XY)
    for _ in range(tours):
        A=XY+D;R=[]
        for j in range(len(XY)):
            V,w=[],[]
            for k,(s,d) in N.get(j,{}).items():
                c=F.C[k][:2];a=np.arctan2(*(A[j]-c));dj=np.hypot(*(A[j]-c));masque=False
                for i in range(len(XY)):
                    if i==j or not on[i]:continue
                    di=np.hypot(*(A[i]-c))
                    if (di<dj-.15 or not on[j]) and abs((a-np.arctan2(*(A[i]-c))+np.pi)%(2*np.pi)-np.pi)<.075*(1/dj+1/di):masque=True;break
                if not masque:V.append(np.clip(s,-3,22));w.append(1/(1+(d/6)**2))
            if len(V)<2:R.append((0.,0,-9.));continue
            V,w=np.array(V),np.array(w);T=(V*w[:,None]).sum(0)/w.sum()-.9*np.hypot(*PAS.T);i=int(T.argmax());D[j]=PAS[i];z=V[:,np.hypot(*(PAS-PAS[i]).T)<.08].max(1);R.append((float((z>7).mean()),len(V),float(T[i])))
    return XY+D,R
def trie(XY):
    on=np.ones(len(XY),bool);N=mesures(XY)
    for _ in range(4):
        A,R=regle(XY,on,N);q,n,m=(np.array([r[i] for r in R]) for i in range(3));d=np.hypot(A[:,None,0]-A[None,:,0],A[:,None,1]-A[None,:,1])
        for a in range(len(XY)):
            for b in range(len(XY)):
                if a!=b and on[a] and on[b] and d[a,b]<.8 and m[a]<=m[b]:on[a]=False
        on&=(q>=.55)&(n>=2)&(m>7.5)
    A,R=regle(XY,on,N);return [dict(x=round(float(A[a,0]),2),y=round(float(A[a,1]),2),vu=round(R[a][0],2),photos=R[a][1],note=round(R[a][2],1)) for a in np.where(on)[0]]
if __name__=='__main__':
    import pointe
    C=balaye();print('candidats',len(C));L=trie(C);json.dump(L,open('data/potelets.json','w'));print('retenus',len(L))
    for a in range(0,len(L),48):pointe.controle([(str(a+i),o['x'],o['y']) for i,o in enumerate(L[a:a+48])],f'controle/potelets_{a//48}.jpg')
