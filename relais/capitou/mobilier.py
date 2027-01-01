"""Mobilier et arbres du secteur, chacun avec sa source : détection croisée, panneau Panoramax, lecture sur photo, LiDAR."""
import json,os,pickle,numpy as np,shapely,facades as F,pose as Q,toiture as TO
from scipy import ndimage as nd
from scipy.spatial import cKDTree
S=pickle.load(open('data/sol.pkl','rb'));geo=S['geo'];BU=TO.emprise(F.BAT);OBJ=[]
A=lambda t,x,y,src,**kw:OBJ.append(dict(t=t,x=round(float(x),2),y=round(float(y),2),src=src,**kw))
# --- objets relevés un par un : mobilier_releve.txt
SRC=dict(croisement='croisement de photos',lecture='lecture sur photo',aerienne='photo aérienne 2024');lu=SRC['lecture'];ICI=os.path.dirname(os.path.abspath(__file__))
for l in open(os.path.join(ICI,'mobilier_releve.txt'),encoding='utf-8'):
    q=l.split('#')[0].split()
    if not q:continue
    kw={};src='croisement'
    for r in q[3:]:
        k,v=r.split('=')
        if k=='src':src=v
        else:
            try:kw[k]=float(v);kw[k]=int(kw[k]) if kw[k]==int(kw[k]) else kw[k]
            except ValueError:kw[k]=v
    A(q[0],q[1],q[2],SRC[src],**kw)
# --- panneaux Panoramax
PN=json.load(open('data/panneaux.json'));mats=[]
# contrôlés un par un sur les photos : doublons retirés, positions reprises au croisement des rayons
FAUX=[(-88.15,-15.36),(-116.42,22.93),(3.06,41.02),(-4.08,-5.31),(-72.98,-21.79),(-13.31,124.74),(-139.22,-34.1)];REPRIS={(8.67,40.01):(8.11,40.24),(-88.41,-17.28):(-88.26,-17.35),(-117.79,21.23):(-116.8,22.4),(-12.44,15.1):(-14.45,15.45)}
for s in PN:
    if any(np.hypot(s['x']-a,s['y']-b)<.35 for a,b in FAUX):continue
    for (a,b),(c,d) in REPRIS.items():
        if np.hypot(s['x']-a,s['y']-b)<.35:s['x'],s['y']=c,d
    if s['n']<2 or (s['n']==2 and s['h']<1.6) or BU.buffer(-.3).contains(shapely.Point(s['x'],s['y'])):continue
    for m in mats:
        if np.hypot(m['x']-s['x'],m['y']-s['y'])<.7:m['p'].append(s);break
    else:mats.append(dict(x=s['x'],y=s['y'],p=[s]))
for m in mats:
    n=max(s['n'] for s in m['p']);A('panneau',m['x'],m['y'],'détection Panoramax, croisée sur %d photos'%n,mur=bool(BU.distance(shapely.Point(m['x'],m['y']))<.45),pan=[dict(c=s['t'][0][0].replace('FR:','').split(';')[0],h=round(max(1.7,s['h']) if s['h']>1.5 else s['h'],2),a=round(s['face']),ph=s['photos'][0]) for s in sorted(m['p'],key=lambda s:-s['h'])])
# --- arbres : sommets de la végétation LiDAR
mnt,mns=Q.mnt,Q.mns;H=np.where(Q.masque_bati(1.1),0,mns-mnt);Hs=nd.gaussian_filter(H,1.1);R=218
def arbres():
    out=[];pk=(Hs==nd.maximum_filter(Hs,size=7))&(Hs>1.9);i,j=np.nonzero(pk);o=np.argsort(-Hs[i,j]);pris=[]
    for a in o:
        y,x=240-(i[a]+.5)*.5,(j[a]+.5)*.5-240;h=float(H[max(0,i[a]-1):i[a]+2,max(0,j[a]-1):j[a]+2].max())
        if abs(x)>R or abs(y)>R or h>26:continue
        # rayon du houppier : moyenne des distances où la hauteur tombe sous 45 %
        r=[]
        for t in np.linspace(0,2*np.pi,16,endpoint=False):
            for d in np.arange(.5,8,.5):
                u,v=int(i[a]-np.sin(t)*d/.5),int(j[a]+np.cos(t)*d/.5)
                if not(0<=u<960 and 0<=v<960) or Hs[u,v]<.45*Hs[i[a],j[a]] or Hs[u,v]>1.06*Hs[i[a],j[a]]:break
            r.append(d)
        rr=float(np.median(r))
        if rr<.8 and h>4:continue
        if any(np.hypot(x-p[0],y-p[1])<.62*max(rr,p[3])+.35 for p in pris if abs(p[0]-x)<9 and abs(p[1]-y)<9):continue
        pris.append((x,y,h,rr))
    return pris
TR=arbres();import cv2;o=cv2.imread('data/ortho.jpg');hsv=cv2.cvtColor(cv2.GaussianBlur(o,(5,5),0),cv2.COLOR_BGR2HSV);lab=cv2.cvtColor(cv2.GaussianBlur(o,(5,5),0),cv2.COLOR_BGR2LAB);pl=shapely.Point(-38,33).buffer(1);place=geo['place'].buffer(7);n=0
# la photo THR (hiver 2024) écarte les faux arbres : balcons et bords de toit que le LiDAR prend pour de la végétation
THR=cv2.imread('data/thr.png');LT=cv2.cvtColor(THR.astype('f4')/255,cv2.COLOR_BGR2LAB);TB=shapely.STRtree([b['pol'] for b in F.BAT]);faux=0;NUS=set()
def vert_hiver(x,y,r):
    r=max(.8,r*.72);v=LT[max(0,int((222-y-r)*20)):int((222-y+r)*20),max(0,int((x-r+222)*20)):int((x+r+222)*20)];yy,xx=np.mgrid[0:v.shape[0],0:v.shape[1]];w=v[np.hypot(yy-v.shape[0]/2,xx-v.shape[1]/2)<r*20];return (float(((w[:,1]<-3)&(w[:,2]>2)).mean()),float(np.median(w[:,0]))) if len(w)>50 else (1.,50.)
def faux_arbre(x,y,h,r):
    v,L=vert_hiver(x,y,r);p=shapely.Point(x,y);b=F.BAT[int(TB.nearest(p))];d=shapely.distance(p,b['pol']);top=float(Q.sol(x,y))+h
    if v<.2 and L>30 and d>4:NUS.add((round(x,2),round(y,2)))
    # au ras d'un mur, un petit houppier est le plus souvent un balcon, un store ou un bord de toit ; on ne le garde que bien vert
    if d<2.65 and r<2.9 and v<(.87 if b['h']>9 else .63) and not(h<2.6 and v>.45):return True
    return v<.30 and ((d<3.2 and r<3.2 and top>b['h']+b['sol']-2.8) or (d<4. and r<1.9 and b['h']>9) or (d<1.8 and r<1.7))
LUS=np.array([(o_['x'],o_['y'],o_['r']) for o_ in OBJ if o_['t']=='arbre']);PARTIS=[(-8.6,49.3),(-196.8,90.2),(69.8,37.2)]          # parti avec les travaux, puis une tombe et un toit de pavillon
RUE=geo['chaussee'].buffer(-.7);shapely.prepare(RUE);vehicules=0
for x,y,h,r in TR:
    if h<4.5 and RUE.contains(shapely.Point(x,y)) and vert_hiver(x,y,r)[0]<.35:vehicules+=1;continue          # bas, sur l'enrobé, et pas vert
    if faux_arbre(x,y,h,r):faux+=1;continue
    if any(np.hypot(x-a,y-b)<1.5 for a,b in PARTIS):continue
    if h<7 and (np.hypot(LUS[:,0]-x,LUS[:,1]-y)<LUS[:,2]+.6*r+.4).any():continue                       # déjà lu, mieux, sur la photo
    a,b=int((240-y)*5),int((x+240)*5);c=o[max(0,a-3):a+4,max(0,b-3):b+4].reshape(-1,3).mean(0);g=c[1]-.5*(c[0]+c[2])
    if g<3 and h<3.4 and not (place.contains(shapely.Point(x,y)) and not geo['place'].buffer(-2.6).contains(shapely.Point(x,y))):continue   # ni vert ni haut : véhicule, mobilier, muret
    pt=shapely.Point(x,y);dans=place.contains(pt);esp='if' if dans and h<4.6 and r<2.3 and geo['place'].buffer(-2.2).contains(pt)==False else 'platane' if dans and h>=4.6 else 'buisson' if h<2.6 else 'sombre' if c.mean()<72 and h>6 else 'feuillu';OBJ.append(dict(t='arbre',x=round(x,2),y=round(y,2),h=round(h,1),r=round(max(.7,r),1),e=esp,src='LiDAR HD 2022',**(dict(nu=1) if (round(x,2),round(y,2)) in NUS else {})));n+=1
print('véhicules retirés',vehicules,'· faux arbres retirés',faux,'· arbres nus sur la photo',len(NUS))
if not any(o['t']=='arbre' and np.hypot(o['x']+65,o['y']-26.6)<2.6 for o in OBJ):A('arbre',-65.0,26.6,lu,h=5.2,r=2.3,e='sombre')
# pas d'arbre dans un objet relevé, ni deux ifs l'un dans l'autre
gros=[o for o in OBJ if o['t'] in('kiosque','presse','monument','abribus','fontaine','bac','jeune_arbre')];OBJ=[o for o in OBJ if not(o['t']=='arbre' and any(np.hypot(o['x']-g['x'],o['y']-g['y'])<2.4 for g in gros))]
LIS=S['lis'];zz=lambda x,y:float(nd.map_coordinates(LIS,[[(240-y)/.5-.5],[(x+240)/.5-.5]],order=1)[0])
for o_ in OBJ:
    if 'z' not in o_:o_['z']=round(zz(o_['x'],o_['y'])+(0 if geo['chaussee'].contains(shapely.Point(o_['x'],o_['y'])) else .13),2)
# teinte de chaque houppier, prise à la photo aérienne : partie éclairée de la couronne, mêlée à la teinte de l'espèce
BASE=dict(feuillu='#7f9a58',platane='#97aa66',sombre='#64804c',buisson='#6b8a48',jeune='#a3a653');BASE['if']='#5f7f47';hx=lambda h:cv2.cvtColor(np.array([[[int(h[5:7],16),int(h[3:5],16),int(h[1:3],16)]]],'f4')/255,cv2.COLOR_BGR2LAB)[0,0];nt=0
for o_ in OBJ:
    if o_['t']!='arbre' or o_.get('nu') or o_['e']=='platane':continue
    r=max(.5,o_['r']*.8);v=LT[max(0,int((222-o_['y']-r)*20)):int((222-o_['y']+r)*20),max(0,int((o_['x']-r+222)*20)):int((o_['x']+r+222)*20)]
    if v.size<300:continue
    yy,xx=np.mgrid[0:v.shape[0],0:v.shape[1]];w=v[np.hypot(yy-v.shape[0]/2,xx-v.shape[1]/2)<r*20];q=np.percentile(w[:,0],[55,92]);w=w[(w[:,0]>=q[0])&(w[:,0]<=q[1])];m=np.median(w,0)
    if m[0]<14 or (m[1]>-2 and m[1]<6 and m[2]<9):continue          # ombre, ou ni vert ni rouge : pas de feuillage lisible
    b=hx(BASE[o_['e']]);k=np.array([b[0]+np.clip(m[0]-42,-14,12)*.55,b[1]*.35+m[1]*1.25*.65,b[2]*.35+m[2]*1.25*.65],'f4') if m[1]<5 else np.array([b[0]-10,m[1]*1.7,m[2]*1.2],'f4');c=(cv2.cvtColor(k[None,None],cv2.COLOR_LAB2BGR)[0,0].clip(0,1)*255).round().astype(int);o_['c']='#%02x%02x%02x'%(c[2],c[1],c[0]);nt+=1
print('houppiers teintés',nt)
json.dump(OBJ,open('data/mobilier.json','w'),ensure_ascii=False);import collections;print(collections.Counter(o['t'] for o in OBJ),collections.Counter(o['e'] for o in OBJ if o['t']=='arbre'));print('panneaux',sum(len(o['pan']) for o in OBJ if o['t']=='panneau'))
im=cv2.imread('controle/sol.jpg');C=dict(potelet=(30,60,170),lampadaire=(0,255,255),applique=(0,200,255),panneau=(255,80,0),arbre=(60,180,60),jeune_arbre=(120,255,120))
for o_ in OBJ:
    p=(int((o_['x']+218)*4),int((218-o_['y'])*4))
    if o_['t']=='arbre':cv2.circle(im,p,int(o_['r']*4),dict(platane=(60,200,90),if_=(0,90,0)).get(o_['e'],(40,150,60) if o_['e']!='if' else (20,80,20)),1)
    else:cv2.circle(im,p,4,C.get(o_['t'],(255,0,255)),-1)
cv2.imwrite('controle/mob.jpg',im[260:1260,180:1180])
