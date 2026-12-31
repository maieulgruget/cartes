"""Rendu dessiné de toutes les façades, mesures de qualité, planches de contrôle."""
import pickle,numpy as np,cv2,facades as F,textures as T
from concurrent.futures import ProcessPoolExecutor
X=pickle.load(open('data/facades.pkl','rb'))
def f(c):
    r=T.rendu(c,X[c])
    if r is None:return c,None
    ppm,im,vu,oc,ids,pl=X[c];m=F.BAT[c[0]]['murs'][c[1]];H,W=im.shape[:2];z1=float(np.max(m['haut']))+.1;z=z1-(np.arange(H)+.5)/ppm;top=np.interp((np.arange(W)+.5)/W,m['t'],m['haut']);dans=(z[:,None]<top[None]-.12)&(z[:,None]>m['zsol']+.05);I=im.astype('f4')+2;c1,c2=np.log(I[...,2]/I[...,1]),np.log(I[...,0]/I[...,1]);L=I.mean(-1);vert=((c1<-.03)&(c2<-.1))|((L<24));ciel=(c2>.28)&(L>105);d,ok,x,cib=r;n=max(1,dans.sum())
    q=dict(vert=float((vert&dans).sum()/n),ciel=float((ciel&dans&(z[:,None]>m['zsol']+2)).sum()/n),ok=float((ok[dans]>0).mean()),baies=float((x[dans]>0).mean()));return c,(d,ok,cib,q,dans)
if __name__=='__main__':
    with ProcessPoolExecutor(2) as ex:R=dict(ex.map(f,list(X),chunksize=6))
    R={c:r for c,r in R.items() if r is not None};pickle.dump(R,open('data/rendus.pkl','wb'));print(len(R))
    L=sorted(R,key=lambda c:c);rows=[];cur=[];w=0;WW=1980;pg=0;B=[]
    for c in L:
        d,ok,cib,q,dans=R[c];e=11/X[c][0];a=d.copy();a[~dans]=(a[~dans]*.25).astype('u1');v=cv2.resize(a,None,fx=e,fy=e,interpolation=cv2.INTER_AREA)[:200,:500];
        if v.shape[1]<34:v=cv2.copyMakeBorder(v,0,0,0,34-v.shape[1],cv2.BORDER_CONSTANT)
        v=cv2.copyMakeBorder(v,11,0,0,0,cv2.BORDER_CONSTANT,value=(20,20,20));cv2.putText(v,'%d.%d'%c,(0,9),0,.34,(0,255,255) if q['ciel']<.1 and q['vert']<.25 and q['ok']>.4 else (80,80,255),1)
        if w+v.shape[1]>WW:rows.append(cur);cur=[];w=0
        cur.append(v);w+=v.shape[1]+4
    rows.append(cur);o=[]
    for r in rows:
        h=max(q.shape[0] for q in r);a=np.full((h+3,WW,3),60,'u1');x=0
        for q in r:a[:q.shape[0],x:x+q.shape[1]]=q;x+=q.shape[1]+4
        o.append(a)
    A=np.vstack(o);print(A.shape);k=A.shape[0]//2+1;cv2.imwrite('controle/r1.jpg',A[:k]);cv2.imwrite('controle/r2.jpg',A[k:])
