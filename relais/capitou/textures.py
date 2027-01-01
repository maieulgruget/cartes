"""Façades : fusion de plusieurs photos par mur (les voitures et passants vus d'un seul endroit s'effacent), puis rendu « dessiné »."""
import numpy as np,cv2,pickle,json,shapely,os,sys,facades as F,pose as Q
from concurrent.futures import ProcessPoolExecutor
from solphoto import valide
VEG=np.where(Q.BAT,Q.mnt,Q.mns)          # ce qui dépasse du sol hors bâtiments
def cache(k,P3,n2):
    """part du rayon photo -> mur qui traverse la végétation ou un muret (LiDAR)"""
    c=F.C[k];t=np.linspace(.04,.96,26)[:,None,None,None];X=c+(P3[None]-c)*t;d=((P3[None,...,:2]-X[...,:2])@n2)*-1;i=((240-X[...,1])/.5).astype(int).clip(0,959);j=((X[...,0]+240)/.5).astype(int).clip(0,959)
    return ((VEG[i,j]>X[...,2]+.15)&(np.abs(d)>.9)).any(0)
def candidats():
    out={};mm=[(ib,im,m) for ib,im,m in F.murs()]
    for ib,im,m in mm:
        n=max(3,int(m['L']/.6));pts=m['a']+(m['c']-m['a'])*((np.arange(n)+.5)/n)[:,None];J,v,dist,co=F.voit(m,pts)
        if len(J)==0 or not v.any():continue
        H=float(np.median(m['haut'])-m['zsol']);
        if H<1.8:continue
        nz=max(2,int(H/.8));z=m['zsol']+.4+(H-.5)*(np.arange(nz)+.5)/nz;P3=np.concatenate([np.repeat(pts[None],nz,0),np.repeat(z[:,None,None],n,1)],-1);L=[]
        for a,k in enumerate(J):
            if v[a].mean()<.12:continue
            oc=cache(k,P3,m['n']);col=v[a]*np.minimum(1,8/dist[a])**.8*np.clip(co[a],.05,1)**.7;L.append((float((col*(1-.8*oc.mean(0))).mean()*F.QUAL[k]),int(k),float(oc.mean())))
        L.sort(reverse=True)
        if L and L[0][0]>.015:out[(ib,im)]=[l for l in L[:6] if l[0]>.18*L[0][0]]
    return out
def ppm_mur(m,k):
    mid=(m['a']+m['c'])/2;d=max(3.,np.hypot(*(F.C[k][:2]-mid)));return float(np.clip(611/d*.75,22,56))
def extrait(a):
    k,murs=a;n=f"hd/{F.O[k]['id']}.jpg"
    if not os.path.exists(n):F.hd(k)
    im=cv2.imread(n)
    if im is None:im=cv2.imread(f"sd/{F.O[k]['id']}.jpg")
    im=cv2.resize(im,(3840,1920),interpolation=cv2.INTER_AREA);R=[]
    for cle,ppm in murs:
        m=F.BAT[cle[0]]['murs'][cle[1]];P3,z0,z1=F.plan(m,ppm,.1);q,v,u=F.redresse(im,k,P3);H,W=q.shape[:2];pas=max(1,int(ppm*.4));lo=P3[::pas,::pas];oc=cv2.resize(cache(k,lo,m['n']).astype('f4'),(W,H));d=P3[0,:,:2]-F.C[k][:2];dist=np.hypot(d[:,0],d[:,1]);co=-(d@m['n'])/dist
        s=shapely.linestrings(np.stack([P3[0,:,:2]+m['n']*.3,np.repeat(F.C[k][None,:2],W,0)],1));bl=np.zeros(W,bool);bl[F.TV.query(s,predicate='intersects')[0]]=True
        w=np.where(bl|(co<.16),0,np.minimum(1,8/dist)**.8*np.clip(co,.01,1)**.7)*F.QUAL[k];w=w[None]*valide(u%1,v)*(1-.8*oc);R.append((cle,k,cv2.imencode('.jpg',q,[1,94])[1],(w*255).clip(0,255).astype('u1'),(oc>.5)))
    return R
def aligne(ref,wr,q,w,ppm):
    e=22/ppm;f=lambda a:cv2.resize(a,None,fx=e,fy=e,interpolation=cv2.INTER_AREA);g=lambda a:cv2.GaussianBlur(cv2.cvtColor(f(a),cv2.COLOR_BGR2GRAY).astype('f4'),(0,0),.8)
    gr=lambda a:np.log1p(np.hypot(cv2.Sobel(a,5,1,0),cv2.Sobel(a,5,0,1)));A,B=gr(g(ref)),gr(g(q));M=((f(wr)>8)&(f(w)>8)).astype('u1')
    if M.sum()<200 or min(A.shape)<16:return None
    try:cc,T=cv2.findTransformECC(A,B,np.eye(2,3,dtype='f4'),cv2.MOTION_AFFINE,(3,60,1e-4),M,5)
    except cv2.error:return None
    d=np.abs(T-np.eye(2,3));
    if cc<.33 or d[:,:2].max()>.09 or np.hypot(*T[:,2])/22>.9:return None
    T[:,2]/=e;return T,cc
def platre(im,w,ppm,H,W,z):
    """teinte dominante de l'enduit, à la lumière"""
    I=im.reshape(-1,3).astype('f4')+2;ok=(w.ravel()>10)&(np.repeat(z,W)>.9);I=I[ok]
    if len(I)<300:return None
    c1,c2=np.log(I[:,2]/I[:,1]),np.log(I[:,0]/I[:,1]);vert=(c1<-.02)&(c2<-.12);bleu=c2>.32;L=I.mean(1);g=~vert&~bleu&(L>28)
    if g.sum()<200:return None
    c1,c2,L,I=c1[g],c2[g],L[g],I[g];h,xe,ye=np.histogram2d(c1,c2,bins=(34,42),range=((-.15,.9),(-1.3,.35)),weights=np.sqrt(L));h=cv2.GaussianBlur(h.astype('f4'),(0,0),1.1);i,j=np.unravel_index(h.argmax(),h.shape);a,b=(xe[i]+xe[i+1])/2,(ye[j]+ye[j+1])/2;q=(np.abs(c1-a)<.07)&(np.abs(c2-b)<.1)
    if q.sum()<100:return None
    J=I[q];s=J.mean(1);t=np.percentile(s,72);return np.median(J[np.abs(s-t)<14],0),(a,b)
def fusion(a):
    cle,C,ppm=a;m=F.BAT[cle[0]]['murs'][cle[1]];C=sorted(C,key=lambda c:-float(c[3].astype('f4').mean()));im=[cv2.imdecode(c[2],1) for c in C];w=[c[3].astype('f4') for c in C];oc=[c[4] for c in C];ref,wr=im[0],w[0];H,W=ref.shape[:2];z1=float(np.max(m['haut']))+.1;z=z1-(np.arange(H)+.5)/ppm-m['zsol'];Is,Ws,Os=[ref.astype('f4')],[wr],[oc[0]];ks=[C[0][1]]
    for q,ww,o,c in zip(im[1:],w[1:],oc[1:],C[1:]):
        T=aligne(ref,wr,q,ww,ppm)
        if T is None:
            if (wr<8).mean()<.35:continue
            T=(np.eye(2,3,dtype='f4'),0)
        q2=cv2.warpAffine(q,T[0],(W,H),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP).astype('f4');w2=cv2.warpAffine(ww,T[0],(W,H),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP);o2=cv2.warpAffine(o.astype('f4'),T[0],(W,H),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP)>.5;M=(w2>8)&(wr>8)&(q2.min(2)>6)&(Is[0].min(2)>6)
        if M.sum()>400:g=np.exp(np.median(np.log(Is[0][M]+4)-np.log(q2[M]+4),0));q2=np.clip(q2*np.clip(g,.35,2.8),0,255)
        Is.append(q2);Ws.append(w2);Os.append(o2);ks.append(c[1])
    S=np.stack(Is);Wt=np.stack(Ws)/255;pl=platre(ref,wr,ppm,H,W,z);K=len(S)
    if K>1:
        B=np.stack([cv2.GaussianBlur(s,(0,0),ppm*.03) for s in S]);V=np.where(Wt[...,None]>.02,B,np.nan)
        if K>=3:
            with np.errstate(all='ignore'):med=np.nanmedian(V,0)
            n=(Wt>.02).sum(0);dv=np.abs(B-med).max(-1);dv=np.stack([cv2.GaussianBlur(np.nan_to_num(d).astype('f4'),(0,0),ppm*.05) for d in dv]);Wt=np.where((n>=3)&(dv>30),Wt*.06,Wt)
        if pl is not None:
            # près du sol, entre deux versions en désaccord, on garde celle qui ressemble à l'enduit
            e=np.stack([np.abs(np.log(b+3)-np.log(pl[0]+3)).mean(-1) for b in B]);best=np.nanmin(np.where(Wt>.02,e,np.nan),0) if 1 else 0;bas=(z<1.9)[:,None];mal=(e>best+.35)&bas;Wt=np.where(mal,Wt*.12,Wt)
    Wt[0]=Wt[0]*1.4      # la meilleure photo garde la main : moins de raccords
    P=(Wt/np.maximum(Wt.max(0),1e-6))**9;s=P.sum(0);out=(S*P[...,None]).sum(0)/np.maximum(s,1e-9)[...,None];vu=Wt.max(0)>.03;ocm=np.take_along_axis(np.stack(Os),Wt.argmax(0)[None],0)[0]
    return cle,ppm,out.clip(0,255).astype('u1'),vu,ocm,[F.O[k]['id'] for k in ks],pl
def soleil(iso):
    """azimut et hauteur du soleil à Mandelieu"""
    import datetime as dt
    d=dt.datetime.fromisoformat(iso.replace('Z','+00:00')).astimezone(dt.timezone.utc);n=(d-dt.datetime(2000,1,1,12,tzinfo=dt.timezone.utc)).total_seconds()/86400;g=np.radians(357.529+.98560028*n);q=280.459+.98564736*n;l=np.radians(q+1.915*np.sin(g)+.02*np.sin(2*g));e=np.radians(23.439);ra=np.arctan2(np.cos(e)*np.sin(l),np.cos(l));de=np.arcsin(np.sin(e)*np.sin(l));gm=(18.697374558+24.06570982441908*n)%24;H=np.radians(gm*15+6.9388)-ra;la=np.radians(43.555);h=np.arcsin(np.sin(la)*np.sin(de)+np.cos(la)*np.cos(de)*np.cos(H));az=np.arctan2(-np.sin(H),np.tan(de)*np.cos(la)-np.sin(la)*np.cos(H));return np.degrees(az)%360,np.degrees(h)
def teinte(ref,eclaire):
    """couleur de l'enduit ramenée à une lumière neutre"""
    r=ref.astype('f4').copy()
    if not eclaire:r*=np.array([.90,.985,1.06],'f4')
    mx,mn=r.max(),r.min();sat=(mx-mn)/max(mx,1);cible=228-75*np.clip(sat-.12,0,.55);return np.clip(r*np.clip(cible/mx,.75,2.6),0,246)
def dessine(im,vu,oc,pl,ppm,eclaire=True,z=None,m=None,baie=()):
    """enduit aplati, ombres effacées, menuiseries nettes, bas de voitures retirés"""
    H,W=im.shape[:2];I=im.astype('f4')+2;ref=pl[0].astype('f4');a,b=pl[1];cib=teinte(ref,eclaire);c1,c2=np.log(I[...,2]/I[...,1]),np.log(I[...,0]/I[...,1]);L=I.mean(-1);u=np.array([-.42,.907]);p1,p2=c1-a,c2-b;t=p1*u[0]+p2*u[1];o=np.abs(p1*u[1]-p2*u[0]);r=L/ref.mean()
    mur=(o<.08)&(((r>=.74)&(r<1.35)&(np.abs(t)<.2))|((r<.74)&(r>.13)&(t>.07)&(t<.62))|((r>=1.2)&(r<4)&(t<.05)&(t>-.6)))
    mur|=(r>=1.35)&(r<4)&(o<.26)&(t<.05)&(t>-.6)&(I.max(-1)>235)
    vert=(c1<-.03)&(c2<-.1);ciel=(c2>.30)&(L>120)&(o>.05);lg=np.log(I);fl=cv2.GaussianBlur(lg,(0,0),ppm*.12);det=(lg-fl).mean(-1);mur&=np.abs(det)<.16
    if z is not None and m is not None:
        top=np.interp((np.arange(W)+.5)/W,m['t'],m['haut'])-m['zsol'];haut=z[:,None]>top[None]-.35
        s0=(((c2>.09)&(L>95))|(I.min(-1)>228))&(np.abs(det)<.10);s0=cv2.morphologyEx(s0.astype('u1'),cv2.MORPH_OPEN,np.ones((max(3,int(.12*ppm)),)*2,'u1'));n,l,s,_=cv2.connectedComponentsWithStats(s0);tch=np.bincount(l[haut&(s0>0)],minlength=n);g=np.zeros(n,bool);g[1:]=(tch[1:]>.02*ppm*ppm)&(s[1:,4]>.05*ppm*ppm);bl=np.bincount(l.ravel(),(c2>.09).ravel(),minlength=n)/np.maximum(s[:,4],1);g&=bl>.25;ciel|=cv2.dilate(g[l].astype('u1'),np.ones((max(3,int(.14*ppm)),)*2,'u1'))>0
    k=lambda r:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*max(1,int(r*ppm))+1,)*2);x=(~mur).astype('u1');x=cv2.morphologyEx(x,cv2.MORPH_OPEN,k(.03));x=cv2.morphologyEx(x,cv2.MORPH_CLOSE,k(.06));n,l,s,_=cv2.connectedComponentsWithStats(x);pt=(s[:,4]<.05*ppm*ppm)|((np.minimum(s[:,2],s[:,3])<.07*ppm));pt[0]=False;x[pt[l]]=0
    # trous dans les menuiseries : une fenêtre reste entière
    inv=(1-x).astype('u1');n,l,s,_=cv2.connectedComponentsWithStats(inv,connectivity=4);bd=np.unique(np.r_[l[0],l[-1],l[:,0],l[:,-1]]);tr=(s[:,4]<1.2*ppm*ppm);tr[bd]=False;x[tr[l]&(inv>0)]=1
    for a_,b_,z0,z1 in baie:x[np.ix_((z>z0-.5)&(z<z1),((np.arange(W)+.5)/W>a_)&((np.arange(W)+.5)/W<b_))]=1
    mur=x==0
    obst=np.zeros((H,W),bool)
    if z is not None:
        y0=int(np.argmin(np.abs(z-.12)));xv=cv2.morphologyEx(x,cv2.MORPH_CLOSE,np.ones((max(3,int(.3*ppm)),max(3,int(.12*ppm))),'u1'));nx=xv==0;col=np.zeros(W)
        for c in range(W):
            q=np.where(nx[:y0,c][::-1])[0];run=q[0] if len(q) else y0
            # il faut un vrai morceau de mur au-dessus
            col[c]=run/ppm if run>.1*ppm and nx[max(0,y0-run-int(.3*ppm)):y0-run,c].mean()>.8 else 0
        cm=cv2.morphologyEx(((col>.15)&(col<1.72)).astype('u1')[None],cv2.MORPH_CLOSE,np.ones((1,max(3,int(.3*ppm))),'u1'));n,l,s,_=cv2.connectedComponentsWithStats(cm)
        for q in range(1,n):
            c0,c1_=s[q,0],s[q,0]+s[q,2];v=col[c0:c1_];v=v[v>.1]
            if s[q,2]<1.1*ppm or len(v)<5:continue
            if s[q,2]>.45*W and np.percentile(v,85)-np.percentile(v,15)<.22:continue      # soubassement
            hb=slice(max(0,y0-int(2.05*ppm)),max(1,y0-int(1.8*ppm)))
            if x[hb,c0:c1_].size and x[hb,c0:c1_].mean()>.42:continue                         # porte ou garage
            top=int(y0-min(1.75,np.percentile(v,92)+.12)*ppm);c0,c1_=max(0,c0-int(.12*ppm)),min(W,c1_+int(.12*ppm));obst[max(0,top):,c0:c1_]=True
    for a_,b_,z0,z1 in baie:obst[np.ix_((z>z0-.5)&(z<z1),((np.arange(W)+.5)/W>a_)&((np.arange(W)+.5)/W<b_))]=False
    M=(mur&vu&~obst).astype('f4');g=np.log(cib+2)-lg;G1=lambda s:(cv2.GaussianBlur(g*M[...,None],(0,0),ppm*s),cv2.GaussianBlur(M,(0,0),ppm*s));(n1,d1),(n2,d2)=G1(.28),G1(1.3);G=(n1+.02*n2)/(d1+.02*d2+1e-4)[...,None];G=np.clip(G,-.45,1.35)
    dp=np.clip(det,-.12,.10)[...,None]*.5;pla=np.clip(np.exp(np.log(cib+2)+dp)-2,0,255);ob=np.clip(np.exp(lg+G*.92)-2,0,255);xf=cv2.GaussianBlur(x.astype('f4'),(0,0),.8)[...,None];out=(ob*xf+pla*(1-xf)).clip(0,255).astype('u1');out=cv2.pyrMeanShiftFiltering(out,max(3,int(ppm*.07)),13,maxLevel=1);y=cv2.cvtColor(out,cv2.COLOR_BGR2GRAY).astype('f4');tr=cv2.GaussianBlur(y,(0,0),.8)-cv2.GaussianBlur(y,(0,0),max(1.6,ppm*.045));tr=np.clip(-tr/26,0,1)[...,None]*.5;out=out*(1-tr)+out*.45*tr
    ca=(~vu|((vert|(L<26))&oc)|ciel|obst).astype('u1')
    for a_,b_,z0,z1 in baie:q_=np.ix_((z>z0-.5)&(z<z1),((np.arange(W)+.5)/W>a_)&((np.arange(W)+.5)/W<b_));ca[q_]=(~vu)[q_]
    ca=cv2.morphologyEx(ca,cv2.MORPH_CLOSE,k(.12));ca=cv2.morphologyEx(ca,cv2.MORPH_OPEN,k(.06));cf=cv2.GaussianBlur(ca.astype('f4'),(0,0),ppm*.04)[...,None];out=out*(1-cf)+cib*cf;return out.clip(0,255).astype('u1'),1-ca,x&(1-ca),cib
def second(im,vu,pl,z):
    """soubassement d'une autre teinte : (hauteur de séparation, teinte) ou None"""
    I=im.astype('f4')+2;c1,c2=np.log(I[...,2]/I[...,1]),np.log(I[...,0]/I[...,1]);L=I.mean(-1);a,b=pl[1];m1=(np.abs(c1-a)<.08)&(np.abs(c2-b)<.12)&(L>.55*pl[0].mean())&(L<1.5*pl[0].mean());bande=(z>.15)&(z<2.3);R=(vu&~m1)[bande];J=I[bande][R]
    if len(J)<400 or R.mean()<.35:return None
    d1,d2,l=c1[bande][R],c2[bande][R],L[bande][R];g=(l>45)&~((d1<-.03)&(d2<-.1));
    if g.sum()<300:return None
    d1,d2,l,J=d1[g],d2[g],l[g],J[g];h,xe,ye=np.histogram2d(d1,d2,bins=(34,42),range=((-.15,.9),(-1.3,.35)));h=cv2.GaussianBlur(h.astype('f4'),(0,0),1.1);i,j=np.unravel_index(h.argmax(),h.shape);A,B=(xe[i]+xe[i+1])/2,(ye[j]+ye[j+1])/2;q=(np.abs(d1-A)<.07)&(np.abs(d2-B)<.1);s=l[q]
    if q.sum()<200:return None
    t=np.percentile(s,68);r=np.median(J[q][np.abs(s-t)<16],0);m2=(np.abs(c1-A)<.08)&(np.abs(c2-B)<.12)&(L>.6*r.mean())&(L<1.5*r.mean())
    if m2[bande].mean()<.27:return None
    dif=(m1.sum(1).astype('f4')-m2.sum(1))*((z>.15)&(z<4.2));cum=np.cumsum(dif)-(dif.sum()-np.cumsum(dif));y=int(np.argmax(cum));zs=float(z[y])
    return (zs,(r,(A,B))) if .35<zs<3.9 else None
# (u0,u1) : seule cette part du mur, en largeur, montre la façade ; le reste reprend l'enduit
COUPE={(34,2):(0,.965),(144,5):(.462,1),(134,10):(0,.93),(137,2):(0,.912),(133,0):(0,.926),(68,5):(0,.76),(113,7):(0,.909),(30,2):(.033,1)}
# (u0,u1,z0,z1) : vitrine ou terrasse à garder telle qu'en photo, sans l'aplatir comme un enduit à l'ombre
BAIE={(38,1):[(0,1,0,2.42)],(40,3):[(0,.768,0,2.12)],(56,1):[(.472,1,0,2)]}
# (u0,u1,z0,z1) : voiture, passant, objet ou numéro de téléphone à effacer, z en mètres au-dessus du sol ; on prolonge vers le bas la rangée située juste au-dessus, ou, avec un 1 de plus, on met la teinte de l'enduit
EFFACE={(23,3):[(0,1,0,2.1,1)],(25,0):[(.16,1,0,2.15,1),(0,.16,0,2.75,1)],(28,5):[(.6,.72,0,1.35),(.72,.86,0,1.6),(.86,.93,0,1.65),(.93,1,0,1.6)],(33,1):[(.4,.48,1.5,2.45)],(34,3):[(.42,.76,0,1.3),(.76,.93,0,.85)],(43,0):[(.43,.62,0,1.75),(.62,1,0,.55)],(88,1):[(.46,.62,0,2.05)],(109,0):[(0,1,0,1.15)],(110,2):[(.474,.604,1.9,2.12)],(127,6):[(.31,.66,0,1),(.66,1,0,.95),(0,.31,0,.3)],(134,9):[(0,.5,0,2.42),(.5,.68,0,1.5),(.68,.93,0,.9)],(137,3):[(.62,1,0,.5)],(138,0):[(0,.62,0,2.2),(.62,.7,0,1),(.7,1,0,1.72)],(241,3):[(.28,1,0,1.5),(0,.28,0,.85)],(241,4):[(0,.88,0,1.5)]}
def comble(im,vu,cib,ppm):
    """là où aucune photo ne voit le mur (aux pieds du photographe, aux bouts) : la teinte des alentours, sans détail"""
    w=~vu&(im.max(-1)<9);w=cv2.morphologyEx(w.astype('u1'),cv2.MORPH_OPEN,np.ones((max(3,int(ppm*.12)),)*2,'u1'))
    if not w.any():return im
    w=1-cv2.dilate(w,np.ones((5,5),'u1')).astype('f4');I=im.astype('f4');F_=np.tile(np.asarray(cib,'f4'),(*im.shape[:2],1))
    for s,part in((2.5,.5),(.6,.6)):g=cv2.GaussianBlur(w,(0,0),ppm*s);a=(np.clip(g/.2,0,1)*part)[...,None];F_=F_*(1-a)+a*cv2.GaussianBlur(I*w[...,None],(0,0),ppm*s)/np.maximum(g,1e-3)[...,None]
    k=np.maximum(cv2.GaussianBlur(1-w,(0,0),max(1,ppm*.04)),1-w)[...,None];return (I*(1-k)+F_*k).clip(0,255).astype('u1')
def retouche(c,d,ok,x,cib,z,ppm):
    H,W=d.shape[:2];g=np.zeros((H,W),'f4');u=(np.arange(W)+.5)/W;F_=np.tile(np.asarray(cib,'f4'),(H,W,1))
    if c in COUPE:a,b=COUPE[c];g[:,(u<a)|(u>b)]=1
    for a,b,z0,z1,*uni in EFFACE.get(c,()):
        l=np.where((z>(z0 if z0>0 else -.5))&(z<z1))[0];k=np.where((u>a)&(u<b))[0]
        if uni:g[np.ix_(l,k)]=1
        elif len(l) and len(k):h=max(0,l[0]-max(2,int(.10*ppm)));F_[np.ix_(l,k)]=cv2.GaussianBlur(np.median(d[h:l[0]+1,k].astype('f4'),0)[None],(0,0),max(1,ppm*.045))[0][None];g[np.ix_(l,k)]=1
    if not g.any():return d,ok,x
    k=cv2.GaussianBlur(g,(0,0),max(1,ppm*.03))[...,None];return (d*(1-k)+F_*k).clip(0,255).astype('u1'),ok&(g<.5),x&(g<.5)
def rendu(c,x):
    ppm,im,vu,oc,ids,pl=x;m=F.BAT[c[0]]['murs'][c[1]];z1=float(np.max(m['haut']))+.1;z=z1-(np.arange(im.shape[0])+.5)/ppm-m['zsol']
    if pl is None:return None
    az,h=soleil(F.D[ids[0]]['t']);s=np.array([np.sin(np.radians(az)),np.cos(np.radians(az))]);ec=bool(m['n']@s>.12 and h>3);d,ok,xx,cib=dessine(im,vu,oc,pl,ppm,ec,z,m,BAIE.get(c,()));q=second(im,vu,pl,z)
    if q is not None:
        zs,p2=q;e,ok2,x2,_=dessine(im,vu,oc,p2,ppm,ec,z,m,BAIE.get(c,()));w=np.clip((zs-z)*ppm/2+.5,0,1)[:,None,None];d=(d*(1-w)+e*w).clip(0,255).astype('u1');k=(z<zs)[:,None];ok=np.where(k,ok2,ok);xx=np.where(k,x2,xx)
    d,ok,xx=retouche(c,d,ok,xx,cib,z,ppm);return d,ok,xx,cib
if __name__=='__main__':
    C=candidats();print('murs avec photo',len(C),flush=True);pp={c:ppm_mur(F.BAT[c[0]]['murs'][c[1]],l[0][1]) for c,l in C.items()};par={}
    for c,l in C.items():
        for s,k,o in l:par.setdefault(k,[]).append((c,pp[c]))
    E={}
    with ProcessPoolExecutor(2) as ex:
        for i,R in enumerate(ex.map(extrait,par.items(),chunksize=1)):
            for r in R:E.setdefault(r[0],[]).append(r)
            if i%40==0:print(i,'/',len(par),flush=True)
        T=[(c,l,pp[c]) for c,l in E.items()];X={}
        for r in ex.map(fusion,T,chunksize=4):X[r[0]]=r[1:]
    pickle.dump(X,open('data/facades.pkl','wb'));print('fusion',len(X),'sans enduit lisible',sum(x[5] is None for x in X.values()))
