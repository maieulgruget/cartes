"""Recalage des photos 360° : la ligne d'horizon des toits vue sur la photo est comparée à celle calculée sur le MNS LiDAR HD."""
import numpy as np,cv2,json,pickle,shapely,shapely.affinity,sys,os
from scipy.optimize import least_squares
from scipy import ndimage as nd
from concurrent.futures import ProcessPoolExecutor
CX,CY=1018259.75,6280820.25;P=.5;R0=240.
mnt,mns=np.load('data/mnt.npy'),np.load('data/mns.npy')
G,H,I,W,vis=pickle.load(open('data/murs.pkl','rb'))
BT=pickle.load(open('data/bati_3d.pkl','rb')) if os.path.exists('data/bati_3d.pkl') else []
def masque_bati(buf):
    """bâtiments à leur vraie place dans le secteur, ceux de la BD TOPO autour"""
    m=np.zeros(mnt.shape,'u1');f=lambda r:np.c_[(r[:,0]-CX+R0)/P-.5,(R0-(r[:,1]-CY))/P-.5]
    autour=lambda g:max(abs(g.centroid.x-CX),abs(g.centroid.y-CY))
    for g in [shapely.affinity.translate(b['pol'],CX,CY) for b in BT]+[g for g in G if not BT or autour(g)>222]:
        if autour(g)<R0+30:
            for q in shapely.get_parts(g.buffer(buf)):cv2.fillPoly(m,[(f(np.array(q.exterior.coords))*16).round().astype('i4')],1,shift=4)
    return m>0
BAT=masque_bati(.9)
AZ=np.radians(np.arange(0,360,1.));NA=len(AZ);RR=np.concatenate([np.arange(1.,40,.4),np.arange(40,200,.8)]).astype('f4')
def sol(x,y):
    return nd.map_coordinates(mnt,[[(R0-y)/P-.5],[(x+R0)/P-.5]],order=1,mode='nearest')[0]
def horizon(xs,ys,z):
    """hauteur h, distance r et nature (bâti ?) du point qui fait l'horizon, pour chaque position et azimut"""
    dx=(np.sin(AZ)[:,None]*RR).astype('f4');dy=(np.cos(AZ)[:,None]*RR).astype('f4');h=np.empty((len(xs),NA),'f4');r=h.copy();b=np.empty((len(xs),NA),bool)
    for k,(x,y) in enumerate(zip(xs,ys)):
        i=((R0-(y+dy))/P).astype('i4').clip(0,mns.shape[0]-1);j=((x+dx+R0)/P).astype('i4').clip(0,mns.shape[1]-1)
        s=mns[i,j];t=(s-z)/RR;q=t.argmax(1);a=np.arange(NA);h[k]=s[a,q];r[k]=RR[q];b[k]=BAT[i[a,q],j[a,q]]
    return h,r,b
def ciel(im):
    """masque du ciel relié au haut de l'image"""
    I_=im.astype('f4');b,g,r=I_[...,0],I_[...,1],I_[...,2];mn=I_.min(2)
    c=((b>r+14)&(b>g-2)&(b>95))|(mn>222)
    L=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype('f4');gr=np.hypot(cv2.Sobel(L,cv2.CV_32F,1,0),cv2.Sobel(L,cv2.CV_32F,0,1));c&=gr<130
    n,l=cv2.connectedComponents(c.astype('u1'),connectivity=4);t=np.unique(l[2,:]);t=t[t>0];return np.isin(l,t)
def rot(az,p,ro):
    a,b,c=-np.radians(az),np.radians(p),np.radians(ro);Z=np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1]]);X=np.array([[1,0,0],[0,np.cos(b),-np.sin(b)],[0,np.sin(b),np.cos(b)]]);Y=np.array([[np.cos(c),0,np.sin(c)],[0,1,0],[-np.sin(c),0,np.cos(c)]]);return Z@X@Y
def rayons(u,v,w,h):
    lo=(u/w-.5)*2*np.pi;la=(.5-v/h)*np.pi;return np.stack([np.sin(lo)*np.cos(la),np.cos(lo)*np.cos(la),np.sin(la)],-1)
def contour(im):
    """points de la limite ciel / pas ciel, en rayons de la caméra"""
    s=ciel(im);h,w=s.shape;ns=nd.binary_opening(~s,iterations=1);ns=nd.binary_closing(ns,iterations=1);l,n=nd.label(ns);
    e=ns&~nd.binary_erosion(ns);e[int(h*.79):]=0;v,u=np.nonzero(e);return rayons(u+.5,v+.5,w,h),s
def observe(ray,R):
    """élévation la plus haute par degré d'azimut"""
    d=ray@R.T;az=np.degrees(np.arctan2(d[:,0],d[:,1]))%360;el=np.degrees(np.arcsin(d[:,2].clip(-1,1)));o=np.full(360,np.nan);k=np.round(az).astype(int)%360;np.fmax.at(o,k,el);return o
def recale(d,ouvert=4.):
    im=cv2.imread(f"sd/{d['id']}.jpg");im=cv2.resize(im,(1440,720),interpolation=cv2.INTER_AREA);ray,s=contour(im)
    z0=sol(d['x'],d['y'])+2.0;best=[]
    g=np.arange(-ouvert,ouvert+.1,1.);xs,ys=[a.ravel() for a in np.meshgrid(d['x']+g,d['y']+g)];h,r,b=horizon(xs,ys,z0);E=np.degrees(np.arctan2(h-z0,r));E[~b]=np.nan
    for dp in (-3,0,3):
        for ro in (-4,0,4):
            o=observe(ray,rot(0,d['pitch']+dp,ro))
            for dy in range(-16,17,2):
                q=np.roll(o,int(round(d['az']+dy)));e=np.abs(E-q);c=np.nanmean(np.minimum(e,6.),1)+.0*0;c=np.where(np.isfinite(E-q).sum(1)>60,c,9);k=c.argmin();best.append((c[k]+.02*(np.hypot(xs[k]-d['x'],ys[k]-d['y'])),xs[k],ys[k],d['az']+dy,d['pitch']+dp,ro))
    best.sort();sols=[]
    def res(p,poids,Hx):
        R=rot(p[3],p[4],p[5]);x,y=p[0],p[1];z=sol(x,y)+p[2];o=observe(ray,R);h,r,b=horizon([x],[y],z);e=np.degrees(np.arctan2(h[0]-z,r[0]))-o
        # tolérance d'un degré d'azimut aux décrochements
        e2=np.stack([e,np.degrees(np.arctan2(np.roll(h[0],1)-z,np.roll(r[0],1)))-o,np.degrees(np.arctan2(np.roll(h[0],-1)-z,np.roll(r[0],-1)))-o]);e2=np.where(np.isfinite(e2),e2,99);e=np.take_along_axis(e2,np.abs(e2).argmin(0)[None],0)[0]
        m=b[0]&(np.abs(e)<50);return np.where(m,np.clip(e,-8,8),0),m
    from scipy.optimize import minimize
    for c in best[:5]:
        p=np.array([c[1],c[2],2.0,c[3],c[4],c[5]]);ech=np.array([1.,1.,.1,2.,1.5,1.5])
        def cout(q):
            p_=p+q*ech;e,m=res(p_,0,0);n=m.sum()
            return 9 if n<50 else (np.sqrt(1+(e[m]/.5)**2)-1).mean()+.004*((p_[0]-d['x'])**2+(p_[1]-d['y'])**2)+((p_[2]-2.0)/.25)**2*.05
        S=np.vstack([np.zeros(6),np.eye(6)*.8]);m=minimize(cout,np.zeros(6),method='Nelder-Mead',options=dict(initial_simplex=S,maxiter=260,xatol=.01,fatol=1e-4));p_=p+m.x*ech;e,mm=res(p_,0,0);sols.append((m.fun,p_,float(np.median(np.abs(e[mm]))),int(mm.sum()),float((np.abs(e[mm])<1).mean())))
    sols.sort(key=lambda t:t[0]);s0=sols[0];return dict(id=d['id'],p=s0[1].tolist(),cout=s0[0],med=s0[2],n=s0[3],part=s0[4],autre=[(s[0],s[1][:4].round(2).tolist()) for s in sols[1:3]])
if __name__=='__main__':
    D=json.load(open('data/photos.json'));D=[d for d in D if -150<d['x']<75 and -95<d['y']<130];print(len(D))
    if len(sys.argv)>1:D=D[::int(sys.argv[1])]
    with ProcessPoolExecutor(2) as ex:O=list(ex.map(recale,D,chunksize=2))
    json.dump(O,open('data/poses.json' if len(sys.argv)<2 else 'controle/poses_essai.json','w'))
    for d,o in list(zip(D,O))[:40]:print('%.1f %.1f -> d %.1f %.1f z %.2f yaw %+.1f pitch %+.1f roll %.1f | med %.2f n %d <1° %.2f cout %.2f / %s'%(d['x'],d['y'],o['p'][0]-d['x'],o['p'][1]-d['y'],o['p'][2],o['p'][3]-d['az'],o['p'][4]-d['pitch'],o['p'][5],o['med'],o['n'],o['part'],o['cout'],o['autre'][0]))
