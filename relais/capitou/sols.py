"""Matière du sol, inspirée de la photo aérienne : nuances de l'enrobé et marquages, sans voitures ni ombres. Là où le quartier a été refait depuis 2024, les marquages viennent des photos de rue de 2026."""
import numpy as np,cv2,pickle,shapely
from scipy import ndimage as nd
N=4400;P=10.;R=220.          # 10 pixels par mètre, 440 m de côté
S=pickle.load(open('data/sol.pkl','rb'))['geo']
def masque(g,m=0.):
    im=np.zeros((N,N),'u1');f=lambda r:np.round((np.array(r.coords)[:,:2]*[1,-1]+R)*P*16).astype('i4')
    for q in shapely.get_parts(g.buffer(m) if m else g):
        if q.geom_type=='Polygon':cv2.fillPoly(im,[f(q.exterior)]+[f(i) for i in q.interiors],1,shift=4)
    return im>0
# secteur refait entre la photo aérienne (2024) et les photos de rue (décembre 2026)
REFAIT=shapely.Polygon([(-60,131),(-44,131),(-43,105),(-44,97),(-31,93),(-27,66),(18,60),(20,44),(17.5,30),(10,30),(9,-12),(6,-45),(-18,-45),(-14,-25),(-11,-6),(-15,8),(-16,14),(-12,30),(-18,46),(-30,53),(-45,57),(-55,51),(-60,40),(-62,22),(-62,9),(-68,4),(-70,-16),(-90,-20),(-100,-12),(-120,2),(-122,30),(-100,36),(-84,48),(-105,70),(-122,96),(-108,110),(-84,101)])
def flou(a,w,s):
    """moyenne locale des seuls pixels sûrs"""
    k=(0,0);d=cv2.GaussianBlur(w,k,s*P);return cv2.GaussianBlur(a*w,k,s*P)/np.maximum(d,1e-4),d
def traits(L,b,ok,larg=.7,haut=9.):
    """marquages : bandes claires ou jaunes plus étroites que « larg », assez longues, sur fond d'enrobé"""
    n=int(larg*P)|1;E=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(n,n));Ls=cv2.GaussianBlur(L,(0,0),.6);th=Ls-cv2.morphologyEx(Ls,cv2.MORPH_OPEN,E);bs=cv2.GaussianBlur(b,(0,0),.6);tb=bs-cv2.morphologyEx(bs,cv2.MORPH_OPEN,E);jaune=(tb>7)&(bs>14)&ok;blanc=(th>haut)&(np.abs(bs)<13)&~jaune&ok;O=[]
    for m in(blanc,jaune):
        m=nd.binary_closing(m,np.ones((3,3)));lb,k=nd.label(m,np.ones((3,3)));ob=nd.find_objects(lb);a=nd.sum(m,lb,np.arange(1,k+1));gar=np.zeros(k+1,bool)
        for i,s in enumerate(ob):
            if a[i]<9:continue
            q=np.argwhere(lb[s]==i+1).astype('f4');c=q-q.mean(0);w=np.sqrt(np.linalg.eigvalsh(np.cov(c.T)+np.eye(2)*.08)*12)/P;gar[i+1]=(w[1]>1. and w[0]<.75 and w[1]/w[0]>2.2 and a[i]/(w[0]*w[1]*P*P)>.5) or (w[1]>2.5 and w[1]/w[0]>4)
        O.append(gar[lb])
    return O
if __name__=='__main__':
    T=cv2.imread('data/thr_clair.png');A=cv2.cvtColor(T.astype('f4')/255,cv2.COLOR_BGR2LAB);L,a,b=A[...,0],A[...,1],A[...,2];ch=masque(S['chaussee']);bord=masque(S['chaussee'],-.35);ref=masque(REFAIT);ch_l=masque(S['chaussee'],1.)
    # enrobé sûr : gris, ni trop clair ni trop sombre par rapport au voisinage
    chro=np.hypot(a,b);w=(ch&(chro<9)&(L>30)).astype('f4');m0,_=flou(L,w,4.)
    for _ in range(3):w=(ch&(chro<9)&(np.abs(L-m0)<9)&(L>30)).astype('f4');m0,d0=flou(L,w,3.)
    w=nd.binary_erosion(nd.binary_opening(w>0,np.ones((5,5))),np.ones((3,3))).astype('f4');fin,d1=flou(L,w,.3);moy,d2=flou(L,w,1.6);large,_=flou(L,w,9.);fin=np.where(d1>.25,fin,moy);t=np.where(d2>.03,fin/np.maximum(large,1),1.);t=cv2.bilateralFilter(t.astype('f4'),9,.06,4);t=np.where(ch_l,t,1.).clip(.8,1.25)
    # voitures et autres masses : pas de marquage à leur contact
    gros=nd.binary_opening(ch&((np.abs(L-m0)>11)|(chro>13)),np.ones((9,9)));loin=~nd.binary_dilation(gros,np.ones((7,7)))
    bl,ja=traits(L,b,bord&~ref&(m0>38)&loin)
    # secteur refait : photos de rue
    M=cv2.imread('data/sol_photo.png');best=np.load('data/sol_best.npy');q=np.zeros((N,N,3),'f4');h,wd=M.shape[:2];x0,y1=-150.,130.;j0,i0=int((x0+R)*P),int((R-y1)*P);m=cv2.resize(M,(wd//2,h//2),interpolation=cv2.INTER_AREA);bb=cv2.resize(best,(wd//2,h//2));q[i0:i0+h//2,j0:j0+wd//2]=m;Bq=np.full((N,N),99.,'f4');Bq[i0:i0+h//2,j0:j0+wd//2]=bb;A2=cv2.cvtColor(q/255,cv2.COLOR_BGR2LAB);L2,a2,b2=A2[...,0],A2[...,1],A2[...,2];enr=masque(S['enrobe'],-.3);vu=(Bq<5.6)&(q.sum(-1)>40);mo,_=flou(L2,(vu&enr).astype('f4'),1.2)
    bl2,ja2=traits(L2,b2,nd.binary_erosion(vu,np.ones((5,5)))&enr&ref,haut=11.);z=masque(shapely.unary_union([shapely.box(*c) for c in((6.5,41,11,48.5),(-12.5,-33.5,-9,-28.5),(3,-32.5,7.2,-27),(-1.5,-6,6,-2),(-18.5,6.5,-15,12.5))]));bl2&=~z;ja2&=~z
    np.savez_compressed('data/sols.npz',t=(t*100).round().astype('u1'),bl=bl|bl2,ja=ja|ja2);D=np.full((N,N,3),235,'u1');D[ch]=np.clip(95*t[ch][:,None],0,255);D[bl|bl2]=(255,255,255);D[ja|ja2]=(0,170,235);D[ref&~ch]=(215,225,235);cv2.imwrite('controle/sols.png',D);print('blanc %.0f m2, jaune %.0f m2'%((bl|bl2).sum()/P**2,(ja|ja2).sum()/P**2),'nuances',np.percentile(t[ch],[2,25,50,75,98]).round(2))
