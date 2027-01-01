"""Nature du sol lue sur la photo aérienne sans ombres : herbe, enrobé, sol clair (terre, gravier, dalles), sous-bois, eau. Les arbres cachent le sol : dessous, on prolonge ce qui les entoure."""
import numpy as np,cv2,pickle,shapely,toiture as TO
from shapely.geometry import Polygon
from scipy import ndimage as nd
N=4400;P=10.;R=220.          # 10 pixels par mètre, 440 m de côté
HERBE,ENROBE,CLAIR,BOIS,EAU=range(5)
def masque(g,m=0.):
    im=np.zeros((N,N),'u1');f=lambda r:np.round((np.array(r.coords)[:,:2]*[1,-1]+R)*P*16).astype('i4')
    for q in shapely.get_parts(g.buffer(m) if m else g):
        if q.geom_type=='Polygon':cv2.fillPoly(im,[f(q.exterior)]+[f(i) for i in q.interiors],1,shift=4)
    return im>0
# secteur refait entre la photo aérienne (2024) et les photos de rue (décembre 2026)
REFAIT=shapely.Polygon([(-60,131),(-44,131),(-43,105),(-44,97),(-31,93),(-27,66),(18,60),(20,44),(17.5,30),(10,30),(9,-12),(6,-45),(-18,-45),(-14,-25),(-11,-6),(-15,8),(-16,14),(-12,30),(-18,46),(-30,53),(-45,57),(-55,51),(-60,40),(-62,22),(-62,9),(-68,4),(-70,-16),(-90,-20),(-100,-12),(-120,2),(-122,30),(-100,36),(-84,48),(-105,70),(-122,96),(-108,110),(-84,101)])
CIMETIERE=shapely.box(-220,72,-173.5,152)     # ses allées ne sont pas des rues
# exemples choisis à l'œil : x, y, rayon (m)
EX=dict(
 herbe=[(-199.55,-133.25,14),(-131.45,-156.15,4),(-204.65,-65.25,4),(70.25,10.35,2.5),(143.55,-12.25,4),(146.05,22.95,4),(27.45,-70.25,3),(-10.35,-186.25,2),(-118.75,-22.25,2),(47.65,146.55,2),(-5.35,136.45,2),(-38.05,-82.95,1.5),(150.25,-150.25,8),(24.25,-128.25,4),(-104.75,-88.25,2.5),(-149.75,-28.25,1.5)],
 enrobe=[(-48.15,156.75,2),(-154.15,126.35,3),(80.25,179.35,9),(37.55,111.25,1.5),(77.95,98.65,2),(173.85,113.75,2),(193.95,43.15,1.5),(-55.75,-151.15,3),(-126.35,-118.25,1.5),(19.95,-153.65,2),(-196.75,-33.75,3),(-118.75,-62.85,3),(-126.75,44.75,1.5),(-156.75,39.75,2),(-149.75,14.75,1.6),(118.25,59.75,2),(-189.75,20.25,1.4),(-111.75,149.75,2),(37.25,-10.25,2),(-149.75,-170.25,3),(-123.75,20.75,1.2),(151.15,86.05,1.),(42.25,-30.25,4),(20.25,-28.25,2),(75.25,-32.25,2),(-29.75,-15.25,.8),(-29.75,-32.25,.8)],
 clair=[(-39.35,31.75,12),(-.25,204.65,5),(149.85,-42.55,3),(183.85,58.25,2),(138.45,118.75,2.5),(-17.95,-186.45,.7),(170.05,75.95,2),(-113.75,-14.85,1.5),(107.25,-32.25,1.5),(108.25,-100.25,.6),(138.25,1.75,.6),(-112.75,44.75,1.2),(158.25,-96.25,3),(-58.75,179.75,4),(-74.75,59.75,3),(-29.75,-.25,3),(-19.75,-45.25,2),(40.25,-50.25,3),(-99.75,134.75,3),(65.25,87.75,2),(5.25,89.75,3),(-4.75,189.75,3)])
def traits_(T):
    A=cv2.cvtColor(T.astype('f4')/255,cv2.COLOR_BGR2LAB);G=[]
    for s in(.12,.4,1.,2.5):
        b=cv2.GaussianBlur(A,(0,0),s*P/2);G+=[b[...,k] for k in range(3)];G.append(np.hypot(b[...,1],b[...,2]))
        if s<2:G.append(np.sqrt(np.maximum(cv2.GaussianBlur(A[...,0]**2,(0,0),s*P/2)-b[...,0]**2,0)))
    return np.stack(G,-1)
def chaussees(axes,lues,bati):
    """hors du secteur refait, la chaussée suit la photo : l'enrobé vu, s'il se rattache à une rue connue ; parkings compris"""
    n=N//2;p=P/2;c=np.load('data/classes.npz')['c'];d2=lambda g,m=0.:cv2.resize(masque(g,m).astype('u1'),(n,n),interpolation=cv2.INTER_NEAREST)>0;disque=lambda r:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*int(r*p)+1,)*2)
    non=d2(REFAIT)|d2(CIMETIERE)|d2(bati,.3);rue=d2(axes)&~non;coeur=d2(axes,-.7)&~non&(c!=HERBE);vu=(c==ENROBE)&~non;pres=cv2.dilate(vu.astype('u1'),disque(.6))>0;m=(vu|coeur|(rue&(pres|(c==BOIS)))).astype('u1')
    m=cv2.morphologyEx(cv2.morphologyEx(m,cv2.MORPH_CLOSE,disque(1.1)),cv2.MORPH_OPEN,disque(1.15));m&=~non;lb,k=nd.label(m);a=np.bincount(lb.ravel(),minlength=k+1)/p**2;t=np.bincount(lb.ravel(),(rue|d2(lues,1.)).ravel(),minlength=k+1)/p**2;gar=(a>60)&(t>8);gar[0]=False;m=gar[lb].astype('u1')
    L,H=cv2.findContours(m,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE);G,T=[],[];xy=lambda q:Polygon(np.c_[(q[:,0,0]+.5)/p-R,R-(q[:,0,1]+.5)/p])
    for q,h in zip(L,H[0]):
        if len(q)>12:(G if h[3]<0 else T).append(shapely.make_valid(xy(q)))
    # bords : les creux et les bosses de moins de 4 m (houppiers, voitures) s'effacent, sauf là où passe une rue ; une bordure est faite de droites et d'arrondis
    ro=lambda g,r:g.buffer(r,quad_segs=5);g=ro(ro(ro(shapely.unary_union(G),.1),2.2),-2.2);g=shapely.unary_union([ro(ro(g,-1.7),1.7),g.intersection(axes.buffer(.4))]).simplify(.45);g=ro(ro(ro(g,1.4),-2.6),1.2)
    iles=shapely.unary_union([ro(ro(t.simplify(.4),-.7),.7) for t in T if t.area>8]);g=g.difference(iles).difference(REFAIT).simplify(.05)
    # une rue connue ne s'interrompt pas : un passage clair ou un arbre l'a coupée sur la photo
    v=g.buffer(.6);pont=[q for q in shapely.get_parts(axes.buffer(-.25).difference(v).difference(REFAIT)) if 1<q.area<160 and len(shapely.get_parts(q.buffer(.3).intersection(v)))>1];g=ro(ro(shapely.unary_union([g,*[q.buffer(.9) for q in pont]]),.8),-.8)
    return shapely.unary_union([axes.intersection(REFAIT),shapely.unary_union([q for q in shapely.get_parts(g) if q.area>50])])
if __name__=='__main__':
    from sklearn.ensemble import RandomForestClassifier
    T=cv2.resize(cv2.imread('data/thr_clair.png'),(N//2,N//2),interpolation=cv2.INTER_AREA);X=traits_(T);n=N//2;yy,xx=np.mgrid[0:n,0:n];gx,gy=(xx+.5)/(P/2)-R,R-(yy+.5)/(P/2)
    F_,Y=[],[];rng=np.random.default_rng(1)
    for k,(c,l) in enumerate(EX.items()):
        for x,y,r in l:
            m=np.argwhere(np.hypot(gx-x,gy-y)<r);m=m[rng.permutation(len(m))[:260]];F_.append(X[m[:,0],m[:,1]]);Y+=[k]*len(m)
    f=RandomForestClassifier(140,min_samples_leaf=6,class_weight='balanced',n_jobs=2,random_state=0).fit(np.concatenate(F_),Y)
    p=np.concatenate([f.predict_proba(q) for q in np.array_split(X.reshape(-1,X.shape[-1]),30)]).reshape(n,n,3).astype('f4')
    # herbe : il faut du vert, pas seulement une teinte voisine
    A=cv2.cvtColor(cv2.GaussianBlur(T,(0,0),.5*P/2).astype('f4')/255,cv2.COLOR_BGR2LAB);vert=1/(1+np.exp((A[...,1]+2.2)/1.));q=p[...,0]*vert;p[...,1:]+=(p[...,0]-q)[...,None]*np.array([.3,.7],'f4');p[...,0]=q
    d2=lambda a:cv2.resize(a.astype('u1'),(n,n),interpolation=cv2.INTER_AREA)>0
    BAT=pickle.load(open('data/bati_3d.pkl','rb'));bat=d2(masque(TO.emprise(BAT)));mns,mnt=np.load('data/mns.npy'),np.load('data/mnt.npy');h=cv2.resize((mns-mnt)[40:920,40:920],(n,n),interpolation=cv2.INTER_LINEAR)
    # sous les arbres et au pied des murs, la photo ne montre pas le sol : on y croit peu, et on prolonge les alentours
    arbre=cv2.morphologyEx(((h>1.8)&~(cv2.dilate(bat.astype('u1'),np.ones((15,15)))>0)).astype('u1'),cv2.MORPH_OPEN,np.ones((7,7)))>0;pied=cv2.dilate(bat.astype('u1'),np.ones((9,9)))>0;w=np.where(arbre,.03,1.)*np.where(pied,.12,1.)*np.where((h>1.8)&~arbre,.12,1.);w[bat]=0;w=w.astype('f4')
    def pro(sg):d=cv2.GaussianBlur(w,(0,0),sg*P/2);return cv2.GaussianBlur(p*w[...,None],(0,0),sg*P/2)/np.maximum(d,1e-5)[...,None],d
    r=np.zeros_like(p);reste=np.ones((n,n),'f4')
    for sg,se in((.22,.55),(.7,.42),(1.8,.34),(3.4,.30)):
        q,d=pro(sg);k=np.clip((d-se)/.12,0,1);r+=q*(k*reste)[...,None];reste=reste*(1-k)
    r=np.dstack([r,np.where(bat|(pied&~arbre),0,reste)])                                     # 3 : sous-bois, trop loin d'un sol visible
    q,d=pro(1.5);m=(bat|(pied&~arbre))&(r.sum(2)<.5);r[m,:3]=q[m]                          # le long des murs, au plus proche
    eau=(A[...,2]<-10)&(A[...,1]<-7)&(A[...,0]>66)&~bat;r=np.dstack([r,eau*9.])             # 4 : bassins
    c=r.argmax(2).astype('u1');c[cv2.dilate(((A[...,2]>21)&(A[...,0]>48)&(A[...,1]<9)&(A[...,1]>-6)&~bat&~arbre&(cv2.blur((c==ENROBE).astype('f4'),(61,61))>.25)).astype('u1'),np.ones((5,5)))>0]=ENROBE      # peinture jaune : c'est la rue
    def taches(c,de,vers,aire,part):
        """les petites taches d'une nature, entourées surtout d'une autre, la prennent"""
        lb,k=nd.label(c==de);a=np.bincount(lb.ravel(),minlength=k+1)/(P/2)**2;ob=nd.find_objects(lb)
        for i in range(k):
            if a[i+1]>aire:continue
            s=tuple(slice(max(0,o.start-2),o.stop+2) for o in ob[i]);m=lb[s]==i+1;b=nd.binary_dilation(m,iterations=2)&~m;v=c[s][b]
            if len(v) and (v==vers).mean()>part:c[s][m]=vers
    for _ in range(2):taches(c,2,1,16,.62);taches(c,0,1,5,.7);taches(c,1,0,4,.7);taches(c,2,0,3,.75);taches(c,1,2,5,.7);taches(c,0,2,2.5,.7);taches(c,4,2,6,.0);taches(c,4,1,6,.0);taches(c,3,1,20,.6);taches(c,3,0,20,.5)
    c=cv2.medianBlur(c,5);c[d2(masque(REFAIT))&(c==ENROBE)]=CLAIR      # au centre, l'enrobé de 2024 a disparu : la chaussée y est relevée à part
    np.savez_compressed('data/classes.npz',c=c)
    D=np.array([[60,150,70],[120,110,110],[150,205,235],[70,105,120],[240,180,60]],'u1')[c];D[bat]=(90,100,190);D=cv2.addWeighted(D,.8,T,.2,0);cv2.imwrite('controle/classes.jpg',cv2.resize(D,(1744,1744),interpolation=cv2.INTER_AREA),[1,84])
    print('part herbe, enrobé, clair, sous-bois, eau, hors bâti',[round(float((c[~bat]==k).mean()),4) for k in range(5)])
