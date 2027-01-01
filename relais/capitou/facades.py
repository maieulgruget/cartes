"""Façades : choix des photos par mur, redressement dans le plan du mur."""
import numpy as np,json,pickle,cv2,shapely,os,urllib.request,concurrent.futures as cf
from shapely import STRtree
import pose as Q
BAT=pickle.load(open('data/bati_3d.pkl','rb'));D={d['id']:d for d in json.load(open('data/photos.json'))}
ID,PP,DEG,HZ,DEC,ME,QE=pickle.load(open('data/poses_fin.pkl','rb'))
def decal(m):return DEC.get((round(m['a'][0],2),round(m['a'][1],2),round(m['n'][0],3)),0.)
O=[dict(id=i,p=PP[k].tolist(),med=float(HZ[k,0]),n=int(HZ[k,1]),liens=int(DEG[k]),acc=float(ME[k])) for k,i in enumerate(ID) if (np.isfinite(ME[k]) and ME[k]<.3 and QE[k]>=.5 and HZ[k,0]<1.6) or (not np.isfinite(ME[k]) and HZ[k,0]<.5 and HZ[k,1]>120)]
C=np.array([[o['p'][0],o['p'][1],Q.sol(o['p'][0],o['p'][1])+o['p'][2]] for o in O])
RO=[Q.rot(*o['p'][3:6]) for o in O];QUAL=np.array([1/(1+(o['med']/.7)**2)*(1/(1+(o['acc']/.2)**2) if np.isfinite(o['acc']) else .4) for o in O])
VOL=[b['pol'].buffer(-.25) for b in BAT if not b.get('auvent')];TV=STRtree(VOL)
def murs():
    for ib,b in enumerate(BAT):
        for im,m in enumerate(b['murs']):
            if m['libre'] and m['L']>1.2:yield ib,im,m
def voit(m,pts):
    """matrice photo x point : visible ?, distance, cosinus"""
    mid=(m['a']+m['c'])/2;J=np.where(np.hypot(C[:,0]-mid[0],C[:,1]-mid[1])<26+m['L']/2)[0]
    if len(J)==0:return J,None,None,None
    d=C[J,None,:2]-pts[None];dist=np.hypot(d[...,0],d[...,1]);co=(d@m['n'])/dist;ok=(co>.3)&(dist>1.6)&(dist<26)
    s=shapely.linestrings(np.stack([np.repeat(pts[None]+m['n']*.3,len(J),0).reshape(-1,2),np.repeat(C[J,None,:2],len(pts),1).reshape(-1,2)],1));h=TV.query(s,predicate='intersects')[0];bl=np.zeros(len(s),bool);bl[h]=True
    return J,ok&~bl.reshape(len(J),-1),dist,co
def hd(k):
    d=D[O[k]['id']];n=f"hd/{d['id']}.jpg";os.makedirs('hd',exist_ok=True)
    if not os.path.exists(n):
        for _ in range(4):
            try:b=urllib.request.urlopen(urllib.request.Request(d['hd'],headers={'User-Agent':'maquette-capitou/1.0'}),timeout=120).read();open(n,'wb').write(b);break
            except Exception as e:err=e
    return n
def redresse(img,k,P3):
    """couleur de l'image k aux points 3D P3 (h,w,3)"""
    h,w=img.shape[:2];v=(P3-C[k])@RO[k];r=np.linalg.norm(v,axis=-1);u=(np.arctan2(v[...,0],v[...,1])/(2*np.pi)+.5)*w-.5;y=(.5-np.arcsin((v[...,2]/r).clip(-1,1))/np.pi)*h-.5
    return cv2.remap(img,(u%w).astype('f4'),y.astype('f4'),cv2.INTER_AREA if 0 else cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP),y/h,u/w
def plan(m,ppm,marge=.45):
    z0=m['zsol']-.35;z1=float(np.max(m['haut']))+marge;W=max(2,int(round(m['L']*ppm)));H=max(2,int(round((z1-z0)*ppm)));s=(np.arange(W)+.5)/W;z=z1-(np.arange(H)+.5)/H*(z1-z0);p=m['a']+m['n']*decal(m)+(m['c']-m['a'])*s[:,None];return np.concatenate([np.repeat(p[None],H,0),np.repeat(z[:,None,None],W,1)],-1),z0,z1
if __name__=='__main__':
    print('photos retenues',len(O));R=[];core=lambda m:abs((m['a'][0]+m['c'][0])/2+40)<105 and abs((m['a'][1]+m['c'][1])/2-20)<105
    for ib,im,m in murs():
        if not core(m):continue
        n=max(3,int(m['L']/.6));pts=m['a']+(m['c']-m['a'])*((np.arange(n)+.5)/n)[:,None];J,v,dist,co=voit(m,pts)
        if len(J)==0 or not v.any():continue
        s=(v*np.minimum(1,7/dist)*np.sqrt(np.clip(co,0,1))).mean(1)*QUAL[J];o=np.argsort(-s)[:4]
        R.append(dict(ib=ib,im=im,L=m['L'],h=float(np.median(m['haut'])-m['zsol']),cand=[(int(J[i]),float(s[i]),float(v[i].mean()),float(dist[i].mean())) for i in o if s[i]>0],couv=float(v.any(0).mean())))
    json.dump(R,open('data/cand.json','w'));A=lambda r:r['L']*r['h'];ca=[m for _,_,m in murs() if core(m)];tot=sum(m['L']*(np.median(m['haut'])-m['zsol']) for m in ca)
    print('murs libres du coeur',len(ca),'vus',len(R),'surface vue %.0f / %.0f m2'%(sum(A(r)*r['couv'] for r in R),tot),'photos utiles',len({c[0] for r in R for c in r['cand'][:2]}))
    # planche de controle
    S=sorted([r for r in R if r['L']>4 and r['h']>3],key=lambda r:-r['cand'][0][1]);T=[]
    for r in S[:200:12]:
        m=BAT[r['ib']]['murs'][r['im']]
        for c in r['cand'][:2]:
            P3,z0,z1=plan(m,40);im=cv2.imread(f"sd/{O[c[0]]['id']}.jpg");q,_,_=redresse(im,c[0],P3);H_,W_=q.shape[:2]
            t=np.linspace(0,W_-1,len(m['haut']));y=(z1-np.interp(np.arange(W_),t,m['haut']))/(z1-z0)*H_
            for x_ in range(0,W_,3):cv2.circle(q,(x_,int(y[x_])),1,(0,0,255),-1)
            cv2.line(q,(0,int((z1-m['zsol'])/(z1-z0)*H_)),(W_,int((z1-m['zsol'])/(z1-z0)*H_)),(0,255,0),1);cv2.putText(q,'%d.%d %.2f'%(r['ib'],r['im'],c[1]),(3,14),0,.45,(255,0,255),1);T.append(q)
    w=1800;rows=[];cur=[];x=0
    for q in T:
        q=q[:420];
        if x+q.shape[1]>w and cur:rows.append(cur);cur=[];x=0
        cur.append(q[:,:w]);x+=q.shape[1]+6
    rows.append(cur);out=[]
    for r in rows:
        h=max(q.shape[0] for q in r);a=np.full((h+6,w,3),40,'u1');x=0
        for q in r:a[:q.shape[0],x:x+q.shape[1]]=q[:,:w-x];x+=q.shape[1]+6
        out.append(a)
    cv2.imwrite('controle/f.jpg',np.vstack(out)[:3400])
