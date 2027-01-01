"""Toits d'après l'ortho THR (5 cm) : couleurs débarrassées des ombres, planche de photos des toits, fenêtres de toit et panneaux solaires."""
import numpy as np,pickle,cv2,shapely,rectpack,json
from scipy import ndimage as nd
R,K=222.,20                       # demi-emprise de la photo (m), pixels par mètre
THR=cv2.imread('data/thr.png');B=pickle.load(open('data/bati_3d.pkl','rb'));mns=np.load('data/mns.npy')
for i,b in enumerate(B):b['i']=i
def fen(b,marge=.3):
    """fenêtre de la photo autour d'un bâtiment, coordonnées des pixels, masque du toit"""
    x0,y0,x1,y1=b['contour'].bounds;j0,j1,i0,i1=int((x0-marge+R)*K),int((x1+marge+R)*K),int((R-y1-marge)*K),int((R-y0+marge)*K);j0,i0=max(j0,0),max(i0,0);j1,i1=min(j1,THR.shape[1]),min(i1,THR.shape[0])
    yy,xx=np.mgrid[i0:i1,j0:j1];X,Y=(xx+.5)/K-R,R-(yy+.5)/K;m=np.zeros(X.shape,'u1');p=np.array(b['contour'].exterior.coords);cv2.fillPoly(m,[np.c_[(p[:,0]+R)*K-j0,(R-p[:,1])*K-i0].round().astype('i4')],1)
    for r in b['contour'].interiors:q=np.array(r.coords);cv2.fillPoly(m,[np.c_[(q[:,0]+R)*K-j0,(R-q[:,1])*K-i0].round().astype('i4')],0)
    return i0,j0,X,Y,m>0
def pans(b,X,Y):
    """numéro du pan de toit sous chaque pixel"""
    C=b['plans']
    if len(C)==1:return np.zeros(X.shape,'i4')
    z=mns[((240-Y)/.5).astype(int).clip(0,959),((X+240)/.5).astype(int).clip(0,959)];l=np.abs(X[...,None]*C[:,0]+Y[...,None]*C[:,1]+C[:,2]-z[...,None]).argmin(-1);return nd.median_filter(l,9)
def eclaire(b):
    """photo du toit sans ses ombres : chaque pan ramené à sa clarté courante, sans toucher au détail des tuiles"""
    i0,j0,X,Y,m=fen(b);a=THR[i0:i0+X.shape[0],j0:j0+X.shape[1]].astype('f4');lab=cv2.cvtColor(a/255,cv2.COLOR_BGR2LAB);l=pans(b,X,Y);o=lab.copy();w=m.astype('f4');s=9.
    fl=lambda v,sg:cv2.GaussianBlur(v*w,(0,0),sg)/np.maximum(cv2.GaussianBlur(w,(0,0),sg),1e-3)
    bas=fl(lab[...,0],s);ref=np.percentile(bas[m],70) if m.any() else 50.
    for k in range(len(b['plans'])):
        q=m&(l==k)
        if q.sum()<200:continue
        L=np.percentile(bas[q],62);L=ref+(L-ref)*.45;g=np.clip(L/np.maximum(bas[q],3),.62,3.4);g=np.where(g>1,g,1+(g-1)*.5);o[...,0][q]=lab[...,0][q]*g
        cl=bas[q]>np.percentile(bas[q],55)
        for c in(1,2):
            t=np.median(lab[...,c][q][cl]);f=np.clip((L-bas[q])/22,0,1);o[...,c][q]=lab[...,c][q]*(1-f)+(lab[...,c][q]*.45+t*.7)*f
    o[...,0]=o[...,0].clip(0,100);r=(cv2.cvtColor(o,cv2.COLOR_LAB2BGR)*255).clip(0,255);return i0,j0,X,Y,m,l,a,r,lab,bas
def planche(T=4096,pad=4,dm=.05,dg=.115):
    """planche unique des toits, sans ombres et légèrement peints ; renvoie l'image et, par bâtiment, (x gauche, y haut, pas, colonne, ligne)"""
    IM={}
    for ib,b in enumerate(B):
        i0,j0,X,Y,m,l,a,r,lab,bas=eclaire(b);r=r.clip(0,255).astype('u1');e=cv2.erode(m.astype('u1'),np.ones((5,5)))>0
        if e.sum()<100:e=m
        if not e.any():continue
        _,(vi,vj)=nd.distance_transform_edt(~e,return_indices=True);IM[ib]=(cv2.bilateralFilter(r[vi,vj],5,26,2.2),i0,j0,dm if b['h']<13 and max(X.shape)<34*K else dg)          # au-delà du toit, on prolonge ses bords : pas de rue dans les débords
    for f in 1+.03*np.arange(20):          # un peu moins fin si tout ne tient pas
        P=rectpack.newPacker(rotation=False);G={};taille={}
        for ib,(r,i0,j0,d) in IM.items():w,h=max(4,int(r.shape[1]/K/d/f)),max(4,int(r.shape[0]/K/d/f));taille[ib]=(w,h);G[ib]=(j0/K-R,R-i0/K,r.shape[1]/K/w,r.shape[0]/K/h);P.add_rect(w+2*pad,h+2*pad,rid=ib)
        P.add_bin(T,T);P.pack()
        if len(P) and len(P[0])==len(IM):break
    S=np.full((T,T,3),(110,130,170),'u1');O={}
    for r in P[0]:
        im=cv2.resize(IM[r.rid][0],taille[r.rid],interpolation=cv2.INTER_AREA);S[r.y:r.y+r.height,r.x:r.x+r.width]=cv2.copyMakeBorder(im,pad,pad,pad,pad,cv2.BORDER_REPLICATE);O[r.rid]=(*G[r.rid],r.x+pad,r.y+pad)
    print('toits placés',len(O),'/',len(B),'· pixel de %.1f cm'%(dm*f*100));return S,O
def fenetres(b):
    """fenêtres de toit et panneaux solaires : taches rectangulaires grises, bleues ou blanches sur un toit de tuiles"""
    i0,j0,X,Y,m,l,a,r,lab,bas=eclaire(b);C=b['plans']
    if m.sum()<2000:return [],a,m
    tuile=np.median(lab[...,1][m])>4 and np.median(lab[...,2][m])>8
    if not tuile:return [],a,m
    q=cv2.erode(m.astype('u1'),np.ones((5,5)))>0;L=cv2.GaussianBlur(lab,(0,0),1.1);ch=np.zeros(m.shape,'f4')
    for k in range(len(C)):
        z=q&(l==k)
        if z.sum()<400:continue
        c=[np.median(L[...,1][z]),np.median(L[...,2][z])];n=np.hypot(*c)
        ch[z]=((L[...,1][z]*c[0]+L[...,2][z]*c[1])/n)/n          # saturation rapportée à celle des tuiles du pan : 1 = tuile, 0 = gris
    cand=q&(ch<.42);cand&=~((L[...,0]<16)&(ch>-.25));cand=nd.binary_closing(nd.binary_opening(cand,np.ones((5,5))),np.ones((5,5)));lb,n=nd.label(cand);o=[]
    for t,sl in enumerate(nd.find_objects(lb),1):
        M=lb[sl]==t;A=M.sum()/K**2
        if A<.28 or A>60:continue
        ys,xs=np.where(M);(cx,cy),(w,h),an=cv2.minAreaRect(np.c_[xs,ys].astype('f4'));w=(w+1)/K;h=(h+1)/K;rem=A/(w*h)
        if rem<.76 or min(w,h)<.42 or max(w,h)/min(w,h)>3.2:continue
        i,j=int(ys.mean())+sl[0].start,int(xs.mean())+sl[1].start;x,y=X[i,j]+(cx-xs.mean())/K,Y[i,j]-(cy-ys.mean())/K;k=int(np.bincount(l[sl][M]).argmax());g=C[k][:2]
        if any(np.hypot(c['x']-x,c['y']-y)<.75 for c in b['chem']):continue
        # orientation : selon la pente du pan ; écarté si la tache n'est pas alignée
        pente=np.hypot(*g);u=g/pente if pente>.08 else None
        rad=np.radians(an);d1=np.array([np.cos(rad),-np.sin(rad)]);d2=np.array([-d1[1],d1[0]])
        if u is not None:
            c1,c2=abs(d1@u),abs(d2@u)
            if max(c1,c2)<.94:continue
            lo,la=(w,h) if c1>c2 else (h,w)
        else:u=d1;lo,la=w,h
        dv=np.where(cv2.dilate(M.astype('u1'),np.ones((9,9)))>0)
        cl=np.median(lab[sl][M],0);bruit=lab[sl][M][:,0].std();typ='s' if A>1.9 and cl[0]<42 and cl[2]<3 else 'v'
        if typ=='v' and (A>2.6 or max(lo,la)>2.1):continue
        o.append(dict(x=float(x),y=float(y),lo=float(lo),la=float(la),u=[float(v) for v in u],pan=[float(v) for v in C[k]],t=typ,L=float(cl[0]),rem=float(rem)))
    return o,a,m
if __name__=='__main__' and len(__import__('sys').argv)>1 and __import__('sys').argv[1]=='planche':
    S,O=planche();cv2.imwrite('data/toits.png',S);json.dump(O,open('data/toits.json','w'))
    # sol et vue d'ensemble : la photo entière, telle quelle pour le volet de comparaison (440 m de côté)
    z=int((R-220)*K);G=THR[z:z+8800,z:z+8800];cv2.imwrite('data/thr_440.png',cv2.resize(G,(4096,4096),interpolation=cv2.INTER_AREA))
elif __name__=='__main__':
    import sys;V={};o=[]
    for ib,b in enumerate(B):
        if b['h']<2.4:continue
        f,a,m=fenetres(b)
        if f:V[ib]=f
        if f or (len(sys.argv)>1 and str(ib) in sys.argv[1:]):
            i0,j0,_,_,_=fen(b);v=np.where(m[...,None],a,a*.45).astype('u1').copy()
            for q in f:
                u=np.array(q['u']);w=np.array([-u[1],u[0]]);p=np.array([q['x'],q['y']]);c=np.array([p+u*q['lo']/2*s+w*q['la']/2*t for s,t in((-1,-1),(1,-1),(1,1),(-1,1))]);cv2.polylines(v,[np.c_[(c[:,0]+R)*K-j0,(R-c[:,1])*K-i0].round().astype('i4')],True,(255,0,255) if q['t']=='v' else (0,255,255),1)
            e=2 if max(v.shape)<420 else 1 if max(v.shape)<900 else .6;v=cv2.resize(v,None,fx=e,fy=e).copy();cv2.putText(v,str(ib),(5,16),0,.5,(255,255,0),1);o.append(v)
    json.dump({str(k):v for k,v in V.items()},open('data/fenetres_toit.json','w'));print(sum(q['t']=='v' for v in V.values() for q in v),'fenêtres de toit,',sum(q['t']=='s' for v in V.values() for q in v),'panneaux, sur',len(V),'bâtiments')
    P=rectpack.newPacker(rotation=False)
    for i,v in enumerate(o):P.add_rect(v.shape[1]+4,v.shape[0]+4,rid=i)
    for _ in range(6):P.add_bin(1900,2300)
    P.pack()
    for n,bn in enumerate(P):
        S=np.zeros((2300,1900,3),'u1')
        for r in bn:v=o[r.rid];S[r.y:r.y+v.shape[0],r.x:r.x+v.shape[1]]=v
        cv2.imwrite(f'controle/f{n}.jpg',S,[1,90])
    print('planches',len(P))
