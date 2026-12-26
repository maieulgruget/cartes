"""Le froid coule (Chapelle-des-Bois) : refait air-froid/donnees/ (cuvettes, débordements, coupe) et, avec « --relief », air-froid/relief/.
   Demande numpy, scipy, Pillow. Les sources et les limites sont dans air-froid/LISEZMOI.md.
   Tout part du relief : une cuvette est ce qu'on remplirait d'eau jusqu'au point le plus bas de son bord."""
import concurrent.futures as cf,heapq,json,math,os,sys,urllib.request
import numpy as np
from scipy import ndimage as nd
from PIL import Image
ICI=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'air-froid')
R=20037508.342789244
def bil(l,bb,w,h):
    u=f"https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS={l}&STYLES=&CRS=EPSG:3857&BBOX={','.join(map(str,bb))}&WIDTH={w}&HEIGHT={h}&FORMAT=image/x-bil;bits=32"
    for k in range(4):
        try:
            b=urllib.request.urlopen(u,timeout=90).read(); a=np.frombuffer(b,'<f4').reshape(h,w).astype('f8'); a[(a<50)|(a>5000)]=np.nan; return a
        except Exception as e: err=e
    print('échec',l,bb,err); return np.full((h,w),np.nan)
def altitude(bb,w,h):
    """LiDAR HD ; à défaut RGE ALTI ; en Suisse, SRTM (30 à 90 m), recalé sur la frontière."""
    a=bil('IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93',bb,w,h)
    if np.isnan(a).any(): b=bil('ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',bb,w,h); a=np.where(np.isnan(a),b,a)
    vide=np.isnan(a)
    if vide.any():
        c=bil('ELEVATION.ELEVATIONGRIDCOVERAGE.SRTM3',bb,w,h); a=np.where(vide,c,a)
    return a,vide
def merc(lon,lat): return lon*R/180, math.log(math.tan(math.pi/4+math.radians(lat)/2))*R/math.pi
def geo(x,y): return x*180/R, math.degrees(2*math.atan(math.exp(y*math.pi/R))-math.pi/2)
LAT=46.6; C=math.cos(math.radians(LAT)); PAS=5/C        # 5 m au sol
W0,S0,E0,N0=6.030,46.535,6.165,46.655
def analyse():
    x0,y0=merc(W0,S0); x1,y1=merc(E0,N0); w=int((x1-x0)/PAS); h=int((y1-y0)/PAS); x1=x0+w*PAS; y0=y1-h*PAS
    z=np.empty((h,w)); hors=np.empty((h,w),bool); n=1000
    def f(t):
        i,j=t; ww=min(n,w-i); hh=min(n,h-j); return i,j,altitude((x0+i*PAS,y1-(j+hh)*PAS,x0+(i+ww)*PAS,y1-j*PAS),ww,hh)
    with cf.ThreadPoolExecutor(6) as p:
        for i,j,(a,v) in p.map(f,[(i,j) for i in range(0,w,n) for j in range(0,h,n)]): z[j:j+a.shape[0],i:i+a.shape[1]]=a; hors[j:j+a.shape[0],i:i+a.shape[1]]=v
    np.savez_compressed('/tmp/air_froid.npz',z=z,hors=hors,cadre=[x0,y0,x1,y1]); return z,hors,x0,y1
def comble(z):
    """Remplissage par le bord (priority-flood) : niveau de débordement de chaque point et voisin par lequel il se vide."""
    h,w=z.shape; plein=z.ravel().copy(); parent=np.full(h*w,-1,'i4'); vu=np.zeros(h*w,bool); tas=[]
    for k in list(range(w))+list(range((h-1)*w,h*w))+list(range(0,h*w,w))+list(range(w-1,h*w,w)):
        if not vu[k]: vu[k]=True; tas.append((plein[k],k))
    heapq.heapify(tas); P=plein.tolist(); V=vu.tolist(); Q=parent.tolist()
    while tas:
        a,k=heapq.heappop(tas); l,c=divmod(k,w)
        for dl,dc in ((-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)):
            m,n=l+dl,c+dc
            if 0<=m<h and 0<=n<w:
                q=m*w+n
                if not V[q]:
                    V[q]=True; Q[q]=k
                    if P[q]<a: P[q]=a
                    heapq.heappush(tas,(P[q],q))
    return np.array(P).reshape(h,w),np.array(Q,'i4')

def lidar_absent(x0,y1,w,h):
    a=np.empty((h//4+1,w//4+1),bool); H,W=a.shape; n=600
    for i in range(0,W,n):
        for j in range(0,H,n):
            ww=min(n,W-i); hh=min(n,H-j); b=bil('IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93',(x0+i*4*PAS,y1-(j+hh)*4*PAS,x0+(i+ww)*4*PAS,y1-j*4*PAS),ww,hh); a[j:j+hh,i:i+ww]=np.isnan(b)
    return np.kron(a,np.ones((4,4),bool))[:h,:w]
def donnees():
    os.makedirs(ICI+'/donnees',exist_ok=True); cache='/tmp/air_froid_%s.npz'
    if os.path.exists(cache%'z') and '--neuf' not in sys.argv: d=np.load(cache%'z'); z,x0,y1=d['z'],*d['o']; f,par,sans=d['f'],d['par'],d['sans']
    else:
        z,_,x0,y1=analyse(); f,par=comble(z); sans=lidar_absent(x0,y1,z.shape[1],z.shape[0]); np.savez(cache%'z',z=z,o=[x0,y1],f=f,par=par,sans=sans)
    h,w=z.shape; pt=lambda k:geo(x0+(k%w+.5)*PAS,y1-(k//w+.5)*PAS); cel=lambda lo,la:(int((y1-merc(lo,la)[1])/PAS),int((merc(lo,la)[0]-x0)/PAS))
    creux=f-z; lab,n=nd.label(creux>.05,np.ones((3,3))); idx=np.arange(1,n+1)
    A=nd.sum(np.ones_like(z),lab,idx)*25; D=nd.maximum(creux,lab,idx); V=nd.sum(creux,lab,idx)*25; F=nd.maximum(f,lab,idx); S=nd.maximum(sans,lab,idx)
    garde=(D>=3)&(A>=1e4)&(S<1); g=int(np.argmax(np.where(garde,A,0))); fond=nd.maximum_position(creux,lab,g+1)
    # la combe de Chapelle-des-Bois : la grande cuvette et ses voisines de même bord (à 60 cm près, à moins de 2 km)
    combe=[i for i in np.where(garde)[0] if abs(F[i]-F[g])<.6 and math.hypot(*(np.array(nd.maximum_position(creux,lab,i+1))-fond))*5<2000]
    genre=np.zeros(n+1,'u1'); genre[1:][garde]=2; genre[1:][combe]=1; prof=np.zeros(n+1); prof[1:]=D
    ga=genre[lab]; img=np.dstack([np.clip(np.where(ga>0,creux,0)*4,0,255),np.clip(np.where(ga>0,prof[lab],0)*4,0,255),ga*100])
    # le voile : au-dessus du bord de la combe, jusqu'à 12 m, de proche en proche et à moins de 450 m
    dans=np.isin(lab,[i+1 for i in combe]); haut=z-F[g]; loin=nd.distance_transform_edt(~dans)*5; m,_=nd.label((dans|((haut<12)&(loin<450)))); voile=(m==m[fond])&~dans&(ga==0)&(haut<12)&~sans
    force=np.clip((1-np.clip(haut,0,12)/12)*np.clip(1.6-loin/280,0,1),0,1); img[voile]=np.dstack([force*255,np.zeros_like(z),np.full_like(z,250.)])[voile]
    img=img.round().astype('u1')[:h//2*2:2,:w//2*2:2]
    Image.fromarray(img).save(ICI+'/donnees/creux.png',optimize=True)
    # débordement : du bord le plus bas jusqu'en bas de la pente
    ch=[]; k=fond[0]*w+fond[1]
    while k>=0: ch.append(int(k)); k=par[k]
    L=lab.ravel(); s=max(j for j in range(len(ch)) if L[ch[j]]==g+1)+1
    lisser=lambda c,e:list(zip(nd.gaussian_filter1d([p[0] for p in c],e,mode='nearest').round(5).tolist(),nd.gaussian_filter1d([p[1] for p in c],e,mode='nearest').round(5).tolist()))
    debord=lisser([pt(k) for k in ch[s-6:s+1160]],9)[::6]
    # versants : ce qui se vide dans la grande cuvette, et quelques chemins de descente
    etat=np.full(h*w,-1,'i1'); etat[L==g+1]=1; P=par.tolist(); E=etat.tolist()
    for k in range(h*w):
        t=[]
        while k>=0 and E[k]<0: t.append(k); k=P[k]
        e=0 if k<0 else E[k]
        for q in t: E[q]=e
    bv=np.array(E,'i1')==1; rng=np.random.default_rng(7); occ=np.zeros((h//22+2,w//22+2),bool); filets=[]
    for k in rng.permutation(np.where(bv&(L!=g+1))[0][::40]):
        c=[]; q=int(k); u=None
        while q>=0 and L[q]!=g+1 and len(c)<800:
            v=(q//w//22,q%w//22)
            if v!=u and occ[v]: break
            c.append(q); u=v; q=P[q]
        if len(c)<90: continue
        for q in c: occ[q//w//22,q%w//22]=True
        filets.append(lisser([pt(q) for q in c],11)[::9])
        if len(filets)>=150: break
    # coupe du mont Noir au Risoux, par le fond de la cuvette et le village
    ligne=[(6.0560,46.6060),pt(fond[0]*w+fond[1]),(6.1057,46.6030),(6.1153,46.6000),(6.1440,46.5945)]; coupe=[]; d=0
    for a,b in zip(ligne,ligne[1:]):
        lg=math.hypot((b[0]-a[0])*111320*C,(b[1]-a[1])*111132); m=int(lg/15)
        for i in range(m):
            u=i/m; lo,la=a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u; l,c=cel(lo,la); G=ga[l,c]==1
            coupe.append([round(d+lg*u),round(float(z[l,c]),1)]+([round(float(prof[lab[l,c]]),1)] if G else []))
        d+=lg
    reste={'pas':PAS*2,'cadre':[*geo(x0,y1),*geo(x0+w//2*2*PAS,y1-h//2*2*PAS)],'grande':{'fond':[round(v,5) for v in pt(fond[0]*w+fond[1])],'alt_fond':round(float(z[fond]),1),'bord':round(float(F[g]),1),'creux':round(float(D[g]),1),'surface_ha':round(A[g]/1e4),'volume_Mm3':round(V[g]/1e6,1),'versants_km2':round(float(bv.sum()*25/1e6),1),'seuil':[round(v,5) for v in pt(ch[s])]},
        'nombre':int(garde.sum()),'coupe':coupe,'coupe_ligne':[[round(v,5) for v in p] for p in ligne],'debord':debord,'filets':filets}
    json.dump(reste,open(ICI+'/donnees/cuvettes.json','w'),separators=(',',':')); print({k:v for k,v in reste.items() if k in('grande','nombre','cadre')},len(filets),'filets',len(coupe),'points de coupe',img.shape,'combe',[(round(A[i]/1e4),round(F[i],1)) for i in combe])
def relief():
    D=ICI+'/relief'; Z={9:(5.6,46.3,6.6,46.9,2),10:(5.6,46.3,6.6,46.9,2),11:(5.8,46.42,6.4,46.8,1),12:(5.9,46.48,6.3,46.74,1),13:(5.99,46.51,6.21,46.69,.5),14:(6.035,46.54,6.16,46.65,.25)}
    def de(lon,lat,z): n=2**z; return int((lon+180)/360*n),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n)
    job=[]
    for z,(W,S,E,N,q) in Z.items():
        a,b=de(W,N,z); c,d=de(E,S,z); job+=[(z,x,y,q) for x in range(a,c+1) for y in range(b,d+1)]
    def f(j):
        z,x,y,q=j; s=2*R/2**z; a,_=altitude((-R+x*s,R-(y+1)*s,-R+(x+1)*s,R-y*s),256,256); n=np.isnan(a).sum(); v=np.round(np.nan_to_num(a,nan=600.)/q)*q+32768
        os.makedirs(f'{D}/{z}/{x}',exist_ok=True); Image.fromarray(np.dstack([v//256,v%256,(v%1)*256]).astype('u1')).save(f'{D}/{z}/{x}/{y}.png',compress_level=9); return n
    with cf.ThreadPoolExecutor(8) as p: r=list(p.map(f,job))
    print(len(job),'tuiles, pixels sans valeur',sum(r)); json.dump([f'{z}/{x}/{y}' for z,x,y,q in job],open(D+'/liste.json','w'),separators=(',',':'))
if __name__=='__main__': relief() if '--relief' in sys.argv else donnees()
