"""Position d'un objet, pointé à l'œil dans plusieurs photos de rue.

  python3 pointe.py voir banc -58 33 [largeur 8] [hauteur 1.6]     quatre vues graduées autour de ce point : controle/banc.jpg
  python3 pointe.py banc 0:212,161 2:144,176 3:356                 pied de l'objet en pixels dans les vues 0 et 2, colonne seule dans la vue 3 : position au croisement des rayons, et désaccord entre eux

À lancer depuis le dossier de travail (celui de faire.py), avec relais/capitou dans PYTHONPATH."""
import sys,json,numpy as np,cv2,shapely
import facades as F,pose as Q
def choix(x,y,n=4,dmin=2.2,dmax=17.,ecart=25):
    """photos proches, dégagées, prises de côtés différents"""
    d=np.hypot(F.C[:,0]-x,F.C[:,1]-y);J=np.where((d>dmin)&(d<dmax))[0]
    if not len(J):return []
    h=set(F.TV.query(shapely.linestrings(np.stack([np.repeat([[x,y]],len(J),0),F.C[J,:2]],1)),predicate='intersects')[0]);J=sorted([j for i,j in enumerate(J) if i not in h],key=lambda j:abs(d[j]-6.5)/4-1.6*F.QUAL[j]);S,az=[],[]
    for e in(ecart,8,0):
        for j in J:
            a=np.degrees(np.arctan2(F.C[j,0]-x,F.C[j,1]-y))
            if j not in S and all(abs((a-b+180)%360-180)>=e for b in az):S.append(int(j));az.append(a)
            if len(S)>=n:return S
    return S
def cadre(k,x,y,z,haut,demi):
    c=F.C[k];v=np.array([x,y,z+haut/2])-c;d=np.linalg.norm(v);f=v/d;r=np.cross(f,[0,0,1.]);r/=np.linalg.norm(r);return c,d,f,r,np.cross(r,f),demi/d
def vue(k,x,y,z,haut,demi,T):
    """perspective centrée sur le point, et fonction qui y place un point du terrain"""
    c,d,f,r,u,t=cadre(k,x,y,z,haut,demi);g=((np.arange(T)+.5)/T*2-1)*t;X,Y=np.meshgrid(g,-g);im=cv2.imread(F.hd(k));q=F.redresse(im,k,c+(f+r*X[...,None]+u*Y[...,None])*d)[0]
    def px(p):
        w=np.asarray(p,float)-c;a=w@f;return (int(((w@r)/a/t+1)/2*T),int((1-(w@u)/a/t)/2*T)) if a>.1 else (-99,-99)
    return q,px,d
def voir(nom,x,y,large=8.,haut=1.6,T=460):
    z=float(Q.sol(x,y));I,G=[],[]
    for a,k in enumerate(choix(x,y)):
        q,px,d=vue(k,x,y,z,haut,large/2,T);G.append((k,x,y,z,haut,large/2,T))
        for v in range(0,T,20):
            l=9 if v%100==0 else 5;cv2.line(q,(v,0),(v,l),(255,255,255),1);cv2.line(q,(0,v),(l,v),(255,255,255),1)
            if v and v%100==0:cv2.putText(q,str(v),(v-11,21),0,.4,(255,255,255),1);cv2.putText(q,str(v),(11,v+4),0,.4,(255,255,255),1)
        cv2.circle(q,px([x,y,z]),4,(255,0,255),1);cv2.putText(q,f'{a} : {d:.0f} m',(4,T-6),0,.5,(255,255,255),1);I.append(cv2.copyMakeBorder(q,1,1,1,1,0))
    if not I:sys.exit('aucune photo ne voit ce point')
    cv2.imwrite(f'controle/{nom}.jpg',np.hstack(I));json.dump(G,open(f'controle/{nom}.json','w'))
def croise(nom,P):
    A,B,R=np.zeros((2,2)),np.zeros(2),[];G=json.load(open(f'controle/{nom}.json'))
    for a,(u,v) in P.items():
        k,x,y,z,haut,demi,T=G[a];c,d,f,r,w,t=cadre(k,x,y,z,haut,demi);D=f+r*((u+.5)/T*2-1)*t-w*((v+.5)/T*2-1 if v is not None else 0)*t;D/=np.linalg.norm(D);h=D[:2]/np.linalg.norm(D[:2]);n=np.array([-h[1],h[0]]);g=None
        if v is not None and D[2]<-.02:
            g=c[:2]
            for _ in range(12):g=c[:2]+D[:2]*np.clip((float(Q.sol(*g))-c[2])/D[2],.5,40)
        l=np.hypot(*((g if g is not None else c[:2]+h*8)-c[:2]));p=1/(.05+.012*l)**2;A+=p*np.outer(n,n);B+=p*n*(n@c[:2]);R.append((c,n))
        if g is not None:p=1/(.12+.035*l)**2;A+=p*np.outer(h,h);B+=p*h*(h@g)
    p=np.linalg.solve(A,B);print(nom,p.round(2),'désaccord entre rayons, en mètres :',[round(float(abs(n@(p-c[:2]))),2) for c,n in R]);return p
def controle(L,f,n=3,T=165,col=4):
    """planche : chaque objet sous trois angles, repères au pied et à un mètre"""
    I=[]
    for nom,x,y in L:
        z=float(Q.sol(x,y));V=[]
        for k in choix(x,y,n,dmax=11.,ecart=35):
            q,px,_=vue(k,x,y,z,1.,1.6,T)
            for p in(px([x,y,z]),px([x,y,z+1.05])):
                for s in(-1,1):cv2.line(q,(p[0]+3*s,p[1]),(p[0]+8*s,p[1]),(255,0,255),1)
            V.append(q)
        while len(V)<n:V.append(np.zeros((T,T,3),'u1'))
        r=np.hstack(V);cv2.putText(r,nom,(3,13),0,.45,(255,255,255),1);I.append(cv2.copyMakeBorder(r,1,1,1,5,0))
    while len(I)%col:I.append(np.zeros_like(I[0]))
    cv2.imwrite(f,np.vstack([np.hstack(I[i:i+col]) for i in range(0,len(I),col)]),[1,87])
if __name__=='__main__':
    a=sys.argv[1:]
    if len(a)<2:sys.exit(__doc__)
    if a[0]=='voir':voir(a[1],*[float(v) for v in a[2:]])
    else:croise(a[0],{int(q.split(':')[0]):(lambda c:(float(c[0]),float(c[1]) if len(c)>1 else None))(q.split(':')[1].split(',')) for q in a[1:]})
