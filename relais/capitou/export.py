"""Export pour le navigateur : volumes, façades en planches, sol, relief lointain, mobilier."""
import numpy as np,pickle,json,cv2,gzip,os,shapely,colorsys,rectpack,facades as F
import textures as TX
import releve as RV
from shapely.geometry import Point
from scipy import ndimage as nd
OUT=os.environ.get('SORTIE','site/donnees');os.makedirs(OUT,exist_ok=True)
import glob
for f_ in glob.glob(OUT+'/f[dp]*.webp'):os.remove(f_)      # pas de planche périmée
X=pickle.load(open('data/facades.pkl','rb'));RD=pickle.load(open('data/rendus.pkl','rb'));S=pickle.load(open('data/sol.pkl','rb'));LIS=S['lis'];ortho=cv2.imread('data/ortho.jpg')
# façades écartées à l'œil : photo décalée, voiture ou passant, enseigne au nom d'une personne, linge aux fenêtres
REJ={(3,2),(4,3),(5,0),(5,2),(6,3),(8,1),(8,2),(9,0),(14,2),(15,1),(18,2),(18,3),(19,0),(19,3),(20,2),(23,4),(27,2),(31,0),(31,1),(31,6),(31,7),(31,8),(33,2),(33,3),(37,2),(41,0),(42,0),(42,4),(43,1),(53,1),(53,2),(54,0),(55,1),(57,1),(59,2),(59,3),(60,2),(62,2),(63,2),(64,2),(67,0),(70,2),(86,12),(98,35),(101,0),(101,1),(101,2),(101,3),(101,4),(101,6),(101,7),(102,34),(102,38),(108,1),(111,7),(112,2),(113,3),(118,5),(119,1),(119,2),(121,3),(122,2),(123,1),(124,2),(124,3),(129,1),(129,3),(131,3),(134,11),(134,12),(134,13),(138,6),(138,7),(139,5),(139,18),(139,19),(139,20),(139,21),(144,4),(144,7),(145,0),(226,0),(227,3),(236,2),(236,3),(236,4),(236,5),(241,1),(241,2),(252,0),(252,13),(252,14),(253,0),(253,1),(253,3),(253,4)}
def corrige(c):
    """BGR 0..255 -> teinte plausible d'enduit"""
    b,g,r=[v/255 for v in c];h,s,v=colorsys.rgb_to_hsv(r,g,b);h*=360
    if 62<h<300:s=min(s*.25,.05);h=38
    elif 300<=h<350 :s*=.55;h=(h+360+14)%360
    elif 48<h<=62:h=46;s*=.9
    r,g,b=colorsys.hsv_to_rgb(h/360,s,v);return np.array([b,g,r],'f4')*255
OK={}
for c,(d,ok,cib,q,dans) in RD.items():
    m=F.BAT[c[0]]['murs'][c[1]]
    if c in REJ or q['ciel']>.10 or q['vert']>.27 or q['ok']<.38 or m['L']<1.6:continue
    OK[c]=(d,ok,cib,q,dans)
print('facades retenues',len(OK),'sur',len(RD))
# couleur par bâtiment
COUL={}
for ib,b in enumerate(F.BAT):
    w=[(q['ok']*m_['L'],corrige(cib)) for (i,im),(d,ok,cib,q,dn) in OK.items() if i==ib for m_ in [b['murs'][im]]]
    if w:COUL[ib]=np.average([x[1] for x in w],axis=0,weights=[x[0] for x in w])
vil=[v for i,v in COUL.items() if F.BAT[i]['h']<12];rng=np.random.default_rng(5);res=np.array([205,218,228],'f4')
for ib,b in enumerate(F.BAT):
    if ib not in COUL:COUL[ib]=vil[rng.integers(len(vil))]*.55+np.array([188,212,226],'f4')*.45 if b['h']<12 else res*rng.uniform(.93,1.03)
# relevé à l'œil : teintes d'enduit notées, murs avec éléments
RR,ELEM=RV.tout();hexa=lambda h:np.array([int(h[4:6],16),int(h[2:4],16),int(h[0:2],16)],'f4');QM={c:hexa(g['Q']) for c,(g,_) in RR.items() if 'Q' in g}
for ib in {c[0] for c in QM}:
    if not any(c[0]==ib for c in OK):COUL[ib]=np.mean([v for c,v in QM.items() if c[0]==ib],0)
def tuile_(ib):
    b=F.BAT[ib];q=b['pol'].buffer(-.3);x0,y0,x1,y1=b['pol'].bounds;a=ortho[max(0,int((240-y1)*5)):int((240-y0)*5)+1,max(0,int((x0+240)*5)):int((x1+240)*5)+1];yy,xx=np.mgrid[0:a.shape[0],0:a.shape[1]];ms=shapely.contains_xy(q if not q.is_empty else b['pol'],x0+(xx+.5)/5,y1-(yy+.5)/5);col=np.median(a[ms],0) if ms.sum()>5 else np.array([110,120,150]);pente=max(np.hypot(*c[:2]) for c in b['plans']);r=col[2]/max(col[0],1);return 1 if (pente>.13 and r>1.12) or r>1.45 else 0
TUI=[tuile_(ib) for ib in range(len(F.BAT))]
CMUR={(ib,im):(QM.get((ib,im)) if (ib,im) in QM else corrige(OK[(ib,im)][2]) if (ib,im) in OK else COUL[ib]) for ib,b in enumerate(F.BAT) for im in range(len(b['murs']))}
# planches de photos : la photo de rue redressée, sur les murs qui en ont une bonne
P=rectpack.newPacker(rotation=False,sort_algo=rectpack.SORT_LSIDE);T=2048;pad=3;IM={}
for c,(d,ok,cib,q,dans) in OK.items():
    ppm=X[c][0];raw=X[c][1];m_=F.BAT[c[0]]['murs'][c[1]];z_=float(np.max(m_['haut']))+.1-(np.arange(raw.shape[0])+.5)/ppm-m_['zsol'];pl_=X[c][5];en_=pl_[0] if pl_ is not None else cib;raw=TX.retouche(c,TX.comble(raw,X[c][2],en_,ppm),np.ones(raw.shape[:2],'u1'),np.zeros(raw.shape[:2],'u1'),en_,z_,ppm)[0]
    H,W=d.shape[:2];e=min(1.,(T-2*pad)/W,(T-2*pad)/H);w,h=max(4,int(W*e)),max(4,int(H*e));IM[c]=cv2.resize(raw,(w,h),interpolation=cv2.INTER_AREA);P.add_rect(w+2*pad,h+2*pad,rid=c)
for _ in range(14):P.add_bin(T,T)
P.pack();pages=[np.full((T,T,3),200,'u1') for _ in range(len(P))];UV={}
for ip,x,y,w,h,c in P.rect_list():
    pages[ip][y:y+h,x:x+w]=cv2.copyMakeBorder(IM[c],pad,pad,pad,pad,cv2.BORDER_REPLICATE)
    UV[c]=(ip,(x+pad)/T,(y+pad)/T,(x+w-pad)/T,(y+h-pad)/T)
print('planches',len(pages),'placees',len(UV),'/',len(OK));t=0
for i,im in enumerate(pages):
    for s,q in((T,80),(T//2,78)):
        fn=f"{OUT}/fp{i}_{s}.webp";cv2.imwrite(fn,cv2.resize(im,(s,s),interpolation=cv2.INTER_AREA) if s!=T else im,[cv2.IMWRITE_WEBP_QUALITY,q]);t+=os.path.getsize(fn)
print('poids planches %.1f Mo'%(t/1e6))
import toiture as TO
TOIT=[b['maille'] for b in F.BAT]
z_toit=lambda ib,x,y:TO.hauteur(TOIT[ib],x,y)
def haut_mur(ib,m):
    """Haut du mur, lu sur le toit : positions (0 à 1), hauteurs, bas ; deux points au même endroit pour un ressaut vertical."""
    if m['L']<.4 or 'fronton' in m:return list(m['t']),list(m['haut']),list(m['bas'])
    n=m['n'];f=lambda t:z_toit(ib,m['a'][0]+(m['c'][0]-m['a'][0])*t-n[0]*.06,m['a'][1]+(m['c'][1]-m['a'][1])*t-n[1]*.06)
    t=np.linspace(0,1,max(3,int(m['L']/.35)+2));t[0],t[-1]=min(.02,.04/m['L']),1-min(.02,.04/m['L']);z=f(t);r=np.interp(t,m['t'],m['haut']);z=np.where(np.isfinite(z),z,r);bas=lambda q:float(np.interp(q,m['t'],m['bas']))
    P_=[(0.,z[0])]
    for k in range(1,len(t)):
        if abs(z[k]-z[k-1])>.45:
            a_,b_,za,zb=t[k-1],t[k],z[k-1],z[k]
            for _ in range(8):
                c_=(a_+b_)/2;zc=float(f(np.array([c_]))[0]);zc=zc if np.isfinite(zc) else za
                if abs(zc-za)<abs(zc-zb):a_,za=c_,zc
                else:b_,zb=c_,zc
            if abs(zb-za)>.3:P_+=[(a_,za),(b_,zb)]
        P_.append((t[k],z[k]))
    P_[-1]=(1.,z[-1]);P_=np.array(P_);g=np.ones(len(P_),bool)
    # points inutiles : alignés à 2 cm près
    d=0
    for k in range(1,len(P_)-1):
        A,B_=P_[d],P_[k+1];w=(P_[d+1:k+1,0]-A[0])/max(B_[0]-A[0],1e-9)
        if np.abs(A[1]+(B_[1]-A[1])*w-P_[d+1:k+1,1]).max()<.02:g[k]=False
        else:d=k
    P_=P_[g];bt=np.array([bas(q) for q in P_[:,0]]);return list(P_[:,0]),list(P_[:,1]),list(bt)
# géométrie des murs, gardée à part pour un relevé automatique : [bâtiment, mur, x, y, direction, longueur, sol, hauteur, libre, page, u0, v0, u1, v1, bas et haut de la photo]
json.dump(dict(origine=[F.Q.CX,F.Q.CY],murs=[[ib,im,*[round(float(v),3) for v in m['a']],*[round(float(v),5) for v in (m['c']-m['a'])/m['L']],round(m['L'],3),round(m['zsol'],2),round(float(np.max(m['haut'])-m['zsol']),2),int(m['libre']),*([UV[(ib,im)][0],*[round(float(v),5) for v in UV[(ib,im)][1:]]] if (ib,im) in UV else [-1,0,0,0,0]),round(m['zsol']-.35,2),round(float(np.max(m['haut']))+.1,2)] for ib,b in enumerate(F.BAT) for im,m in enumerate(b['murs']) if m['L']>.6],emprises=[[[round(float(v),2) for v in p] for p in np.array(b['pol'].exterior.coords)[:-1]] for b in F.BAT]),open('murs.json','w'),separators=(',',':'))
BIN=bytearray();IDX={}
def met(nom,a,typ):
    a=np.ascontiguousarray(np.asarray(a).astype(typ))
    while len(BIN)%4:BIN.append(0)
    IDX[nom]=dict(o=len(BIN),n=int(a.size),t=typ,c=int(a.shape[1]) if a.ndim>1 else 1);BIN.extend(a.tobytes())
cm=lambda v:np.round(np.asarray(v,'f8')*100).clip(-32767,32767)
# murs
G={};INF=[]
for ib,b in enumerate(F.BAT):
    H=float(b['h']);vus=0;ph=set();tot=0;lu=0
    for im,m in enumerate(b['murs']):
        c=(ib,im);uv=UV.get(c);pg=uv[0] if uv else -1;g=G.setdefault(pg,dict(p=[],u=[],a=[],c=[],t=[],i=[],h=[],n=0));col=CMUR[c];hm=float(np.median(m['haut'])-m['zsol']);z0,z1=m['zsol']-.35,float(np.max(m['haut']))+.1;tt,hh_,bb_=haut_mur(ib,m)
        n=len(tt);grand=1 if hm>11.5 else 0
        pignon=(np.ptp(m['haut'])>.9);typ=0 if (not m['libre'] or hm<1.9 or m['L']<1.7) else 3 if grand else 1 if pignon else 2;sd=(ib*37+im*11)%97;typ+=20*int(m['libre'] and TUI[ib] and np.ptp(m['haut'])<.9 and 2.6<hm<11.5 and m['L']>1.6 and ib not in(252,256))+40*int(c in RR)
        if m['libre']:tot+=m['L']*hm
        if uv:lu+=m['L']*hm*OK[c][3]['ok'];ph.update(X[c][4]);vus+=1
        for k in range(n):
            t=float(tt[k]);q=m['a']+(m['c']-m['a'])*t
            for z in(float(bb_[k]) if bb_[k]<hh_[k]-.05 else float(hh_[k])-.05,float(hh_[k])):
                g['h'].append(float(hh_[k])-z)
                g['p'].append((*q,z));g['u'].append((t*m['L'],z-m['zsol']));g['a'].append((m['L'],hm,sd,typ));g['c'].append((col[2],col[1],col[0],255*min(1,OK[c][3]['ok']) if c in OK else 0));g['t'].append((uv[1]+(uv[3]-uv[1])*t,uv[2]+(uv[4]-uv[2])*(z1-z)/(z1-z0)) if uv else (0,0))
        for k in range(n-1):
            o=g['n']+2*k;g['i']+=[o,o+2,o+3,o,o+3,o+1]
        g['n']+=2*n
        g.setdefault('b',[]).extend([ib]*(2*n))
    at=b['attr'];INF.append(dict(h=round(H,1),rnb=(at.get('identifiants_rnb') or '')[:12],lu=round(lu/max(tot,.1),2),n=len(ph),ph=sorted(ph,key=lambda i:F.D[i]['t'])[-1:] ,d=max([F.D[i]['t'][:10] for i in ph],default=''),et=at.get('nombre_d_etages'),an=(at.get('date_d_apparition') or '')[:4]))
for pg,g in G.items():
    k='m%d'%pg if pg>=0 else 'mr';met(k+'_p',cm(g['p']),'<i2');met(k+'_u',np.round(np.array(g['u'])*100),'<i2');met(k+'_a',np.round(np.array(g['a'])*np.array([10,10,1,1])),'<i2');met(k+'_c',np.clip(g['c'],0,255),'<u1');met(k+'_t',np.round(np.array(g['t'])*65535).clip(0,65535),'<u2');met(k+'_i',g['i'],'<u4');met(k+'_b',g['b'],'<u2');met(k+'_h',np.round(np.array(g['h'])*100).clip(0,65535),'<u2')
# façades en volume : modèle paramétrique, et bandes d'une autre teinte découpées sous la ligne du toit
MD,BD=RV.modele(ELEM,CMUR,F.BAT,set(UV));json.dump(MD,open(OUT+'/facades.json','w',encoding='utf8'),separators=(',',':'),ensure_ascii=False);print('facades.json %.0f ko'%(os.path.getsize(OUT+'/facades.json')/1e3),'murs',len(MD['murs']),'bandes',BD['n']//4)
for k_,t_,f_ in(('p','<i2',lambda a:cm(a)),('u','<i2',lambda a:np.round(np.array(a)*100)),('a','<i2',lambda a:np.round(np.array(a)*np.array([10,10,1,1]))),('c','<u1',lambda a:np.clip(a,0,255)),('i','<u4',lambda a:a),('h','<u2',lambda a:np.round(np.array(a)*100).clip(0,65535))):met('b_'+k_,f_(BD[k_]),t_)
# toits, rives et sous-faces
p,cc,ix,bb,n=[],[],[],[],0;rp,ri,rc,rn=[],[],[],0
TT=json.load(open('data/toits.json'));tt=[]
def uv_toit(ib,P):
    x0,y1,dx,dy,c,l=TT[str(ib)];return np.c_[(c+(P[:,0]-x0)/dx)/4096,1-(l+(y1-P[:,1])/dy)/4096].clip(1/65535,1)
for ib,b in enumerate(F.BAT):
    q=b['pol'].buffer(-.3);x0,y0,x1,y1=b['pol'].bounds;a=ortho[max(0,int((240-y1)*5)):int((240-y0)*5)+1,max(0,int((x0+240)*5)):int((x1+240)*5)+1];yy,xx=np.mgrid[0:a.shape[0],0:a.shape[1]];ms=shapely.contains_xy(q if not q.is_empty else b['pol'],x0+(xx+.5)/5,y1-(yy+.5)/5);col=np.median(a[ms],0) if ms.sum()>5 else np.array([110,120,150]);pente=max(np.hypot(*c[:2]) for c in b['plans']);r=col[2]/max(col[0],1);tuile=1 if (pente>.13 and r>1.12) or r>1.45 else 0
    if tuile:col=col*.55+np.array([92,124,186])*.45
    base,Tt,bords,nv=TOIT[ib]
    p.append(base);kc=np.tile([col[2],col[1],col[0],255*tuile],(len(base),1)).astype('f8');kc[nv:]=[COUL[ib][2]*.96,COUL[ib][1]*.96,COUL[ib][0]*.96,0];cc.append(kc);u_=uv_toit(ib,base);u_[nv:]=0;tt.append(u_);ix.append(Tt+n);bb+= [ib]*len(base);n+=len(base);mur=COUL[ib]
    for A,B_ in bords:
        d=B_[:2]-A[:2];L=np.hypot(*d)
        if L<.03:continue
        nn=np.array([d[1],-d[0]])/L;e=.14 if tuile else .22;sf=max(.42,b['deb']+.12);I0=(*(A[:2]-nn*sf),A[2]-e);I1=(*(B_[:2]-nn*sf),B_[2]-e);V=[(*A[:2],A[2]-e),(*B_[:2],B_[2]-e),tuple(B_),tuple(A),I0,I1];rp+=V;co=[col[2]*.82,col[1]*.8,col[0]*.8] if tuile else [mur[2]*.94,mur[1]*.94,mur[0]*.94];so=[mur[2]*.9,mur[1]*.88,mur[0]*.86];rc+=[co]*4+[so]*2;ri+=[rn,rn+1,rn+2,rn,rn+2,rn+3,rn+4,rn+5,rn+1,rn+4,rn+1,rn];rn+=6
# cheminées et édicules, relevés dans le LiDAR
CH=0
for ib,b in enumerate(F.BAT):
    mur=np.clip(COUL[ib]*.96,0,255)
    for c in b.get('chem',[]):
        u=np.array(c['u']);v=np.array([-u[1],u[0]]);o=np.array([c['x'],c['y']]);z0,z1=c['z']-.6,c['z']+c['h'];P0=[];I0=[]
        def boite(a_,b_,za,zb,coul,al):
            q=[o+u*a_*s_+v*b_*t_ for s_,t_ in((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))];V=[];I=[]
            for k in range(4):
                A,B_=q[k],q[(k+1)%4];w=len(V);V+=[(*A,za),(*B_,za),(*B_,zb),(*A,zb)];I+=[(w,w+1,w+2),(w,w+2,w+3)]
            w=len(V);V+=[(*A,zb) for A in q];I+=[(w,w+1,w+2),(w,w+2,w+3)];return np.array(V),np.array(I),np.tile([coul[2],coul[1],coul[0],al],(len(V),1))
        for V,I,K_ in(boite(c['a'],c['b'],z0,z1,mur,0),boite(c['a']+.12,c['b']+.12,z1,z1+.09,(96,122,178) if TUI[ib] else mur*.9,0)):p.append(V);cc.append(K_);tt.append(np.zeros((len(V),2)));ix.append(I+n);bb+=[ib]*len(V);n+=len(V)
        CH+=1
    for m in b['murs']:          # fronton : son épaisseur et son dos, et la croix
        if 'fronton' not in m:continue
        u=(m['c']-m['a'])/m['L'];e_=-.3*m['n'];Q_=[(m['a']+u*m['L']*t,h) for t,h in zip(m['t'],m['haut'])];V,I,K_=[],[],[]
        def quad(q,c):
            w=len(V);V.extend(q);I.extend([(w,w+1,w+2),(w,w+2,w+3)]);K_.extend([[c[2],c[1],c[0],0]]*4)
        for (A,za),(B_,zb) in zip(Q_[:-1],Q_[1:]):
            quad([(*A,za),(*B_,zb),(*(B_+e_),zb),(*(A+e_),za)],mur)
            if np.hypot(*(B_-A))>.01:quad([(*(B_+e_),zb),(*(A+e_),za),(*(A+e_),m['zsol']+3.5),(*(B_+e_),m['zsol']+3.5)],mur)
        if m['fronton']:
            x_,h_=m['fronton'];o=m['a']+u*x_+e_/2;z_=m['zsol']+h_-.05
            for l_,z0,z1 in((.07,z_,z_+.8),(.46,z_+.5,z_+.57)):
                q=[o+u*l_/2*s_+m['n']*.035*t_ for s_,t_ in((-1,1),(1,1),(1,-1),(-1,-1))]
                for k in range(4):A,B_=q[k],q[(k+1)%4];quad([(*A,z0),(*B_,z0),(*B_,z1),(*A,z1)],(74,72,70))
                quad([(*A,z1) for A in q],(74,72,70))
        p.append(np.array(V));cc.append(np.array(K_,'f8'));tt.append(np.zeros((len(V),2)));ix.append(np.array(I)+n);bb+=[ib]*len(V);n+=len(V)
print('cheminées',CH)
met('t_p',cm(np.concatenate(p)),'<i2');met('t_c',np.concatenate(cc),'<u1');met('t_t',np.round(np.concatenate(tt)*65535).clip(0,65535),'<u2');met('t_i',np.concatenate(ix),'<u4');met('t_b',bb,'<u2');met('r_p',cm(rp),'<i2');met('r_c',np.clip(rc,0,255),'<u1');met('r_i',ri,'<u4')
# sol
for k in('pave','enrobe','trottoir','place','jardin','bordure','passages'):
    v,f=S['M'][k];met('s_%s_p'%k,cm(v),'<i2');met('s_%s_i'%k,f,'<u4')
met('s_passages_c',S['M']['passages_c'],'<u1')
# hauteurs de marche (1 m) et obstacles (0,25 m)
R=218;gx=np.arange(-R,R+1);h=nd.map_coordinates(LIS,[(240-gx[:,None]*np.ones(len(gx)))/.5-.5,(gx[None]*np.ones((len(gx),1))+240)/.5-.5],order=1);met('h',cm(h),'<i2');IDX['h']['w']=len(gx);IDX['h']['x0']=-R
ch=S['geo']['chaussee'];w=R*8;ob=np.zeros((w,w),'u1');tc=np.zeros((w,w),'u1')
def rem(M,g,v):
    for q in shapely.get_parts(g):
        if q.geom_type!='Polygon':continue
        f=lambda r:np.c_[(np.array(r.coords)[:,0]+R)*4,(np.array(r.coords)[:,1]+R)*4].round().astype('i4');cv2.fillPoly(M,[f(q.exterior)]+[f(r) for r in q.interiors],v)
rem(ob,TO.emprise(F.BAT,.28),1);rem(tc,ch,1);met('ob',np.packbits(ob|0,axis=1),'<u1');IDX['ob']['w']=w;met('ch',np.packbits(tc,axis=1),'<u1');IDX['ch']['w']=w
# lointain : relief 3 km et volumes simples
ml=np.load('data/mnt_loin.npy');s=ml[::4,::4].copy();met('l',cm(np.maximum(s,-1)/ 1.6),'<i2');IDX['l'].update(w=int(s.shape[1]),pas=20.,x0=-1500+2.5,y0=1500-2.5,k=1.6)
ol=cv2.imread('data/ortho_loin.jpg');cv2.imwrite(OUT+'/loin.webp',cv2.resize(cv2.bilateralFilter(ol,7,40,5),(2048,2048),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,72]);
# sol : une image de couleurs, tirée de la photo sans ses ombres et lissée nature par nature (voitures, ombres et houppiers écartés) ; une image des natures ; marquages et pavage neuf
import sols as SO,classes as CL
Z_=np.load('data/sols.npz');MT=SO.masque(S['geo']['trottoir']);RF=SO.masque(SO.REFAIT);CH=SO.masque(S['geo']['chaussee'],.34);NEUF=MT&RF;q5=lambda a:cv2.resize(a.astype('f4'),(2200,2200),interpolation=cv2.INTER_AREA);r2=lambda a:q5(a)[...,None]
C_=np.load('data/classes.npz')['c'];TC=cv2.resize(cv2.imread('data/thr_clair.png'),(2200,2200),interpolation=cv2.INTER_AREA).astype('f4');LB=cv2.cvtColor(TC/255,cv2.COLOR_BGR2LAB)
hv=cv2.resize((np.load('data/mns.npy')-np.load('data/mnt.npy'))[40:920,40:920],(2200,2200),interpolation=cv2.INTER_LINEAR);BA=q5(SO.masque(TO.emprise(F.BAT),.15))>.1;libre=(hv<1.6)&~BA
g_=lambda a,s_:cv2.GaussianBlur(a,(0,0),s_*5);moy_=lambda w,s_:(g_(TC*w[...,None],s_)/np.maximum(g_(w,s_),1e-4)[...,None],g_(w,s_))
def nappe(k,ecart,fins):
    """couleur d'une nature de sol : moyenne locale des pixels qui lui ressemblent, de la plus fine à la plus large"""
    w=((C_==k)&libre).astype('f4');w=cv2.erode(w,np.ones((3,3)))
    for s_ in(5.,2.5):
        m,_=moy_(w,s_);w=w*((np.abs(LB-cv2.cvtColor(np.clip(m,0,255)/255,cv2.COLOR_BGR2LAB))/np.array([1.,.55,.7])<ecart).all(-1));w=cv2.morphologyEx(w,cv2.MORPH_OPEN,np.ones((3,3)))
    out=np.zeros_like(TC);r=np.ones(w.shape,'f4')
    for s_ in fins:
        m,d=moy_(w,s_);a=np.clip((d-.25)/.2,0,1)*r if s_!=fins[-1] else r;out+=m*a[...,None];r=r-a
    return out+r[...,None]*(TC[w>0].mean(0) if (w>0).any() else 128)*(d<1e-3)[...,None]
bois=np.array([88,117,125],'f4')+0*TC;gris=lambda c:np.array([87,85,86],'f4')*((cv2.cvtColor(np.clip(c,0,255)/255,cv2.COLOR_BGR2LAB)[...,:1]/45).clip(.9,1.5)**.8);clair=nappe(CL.CLAIR,11,(.3,1.,3.,12.));rf_=g_(q5(RF),.5)[...,None]*.7;clair=clair*(1-rf_)+rf_*np.array([163,178,188],'f4');NAP=[nappe(CL.HERBE,13,(.35,1.,3.,12.)),gris(nappe(CL.ENROBE,9,(.35,1.,3.,12.))),clair,bois,nappe(CL.EAU,14,(.6,2.,20.))]
UN=[g_((C_==k).astype('f4'),.12) for k in range(5)];st_=np.maximum(sum(UN),1e-4);sm=sum(n*(u/st_)[...,None] for n,u in zip(NAP,UN))
# place de terre battue : ses nuances, sans la terrasse, les tables ni l'ombre des branches
PL=q5(SO.masque(S['geo']['place'],.6))>0;lb_=LB;md=np.median(lb_[PL],0)
for r_ in(14.,9.,7.):ok_=PL&(np.abs(lb_-md)/np.array([1.,.55,.8])<r_).all(-1);md=np.median(lb_[ok_],0)
ok_=nd.binary_erosion(nd.binary_opening(ok_,np.ones((3,3))),np.ones((3,3))).astype('f4');fl_=lambda s_:(cv2.GaussianBlur(TC*ok_[...,None],(0,0),s_),cv2.GaussianBlur(ok_,(0,0),s_));f1,g1=fl_(1.6);f2,g2=fl_(12);ps=np.where((g1>.5)[...,None],f1/np.maximum(g1,1e-3)[...,None],f2/np.maximum(g2,1e-3)[...,None]);sm=np.where(PL[...,None],cv2.GaussianBlur(ps.astype('f4'),(0,0),1.),sm)
a_=r2(NEUF);sm=sm*(1-a_)+a_*np.array([184,191,196],'f4');a_=r2(CH);sm=sm*(1-a_)+a_*np.array([87,85,86],'f4')*(Z_['t'].astype('f4')/100)[1::2,1::2,None];cv2.imwrite(OUT+'/ortho_d.webp',sm.clip(0,255).astype('u1'),[cv2.IMWRITE_WEBP_QUALITY,80])
from PIL import Image
NA=np.dstack([g_((C_==k).astype('f4'),.3) for k in(CL.HERBE,CL.ENROBE,CL.BOIS)]);NA[...,0]*=1-r2(NEUF)[...,0];NA=(np.round(cv2.resize(NA,(2048,2048),interpolation=cv2.INTER_AREA)*7)*36.4).clip(0,255).astype('u1');Image.fromarray(NA).save(OUT+'/nature.webp',lossless=True,quality=100,method=5);print('nature du sol %.2f Mo'%(os.path.getsize(OUT+'/nature.webp')/1e6))
q_=lambda a:(np.round(cv2.GaussianBlur(a.astype('f4'),(0,0),.55)*15)*17).clip(0,255).astype('u1');mq=np.dstack([NEUF.astype('u1')*255,q_(Z_['ja']),q_(Z_['bl'])])
for t_ in(4096,2048):Image.fromarray((np.round(cv2.resize(mq,(t_,t_),interpolation=cv2.INTER_AREA)/17.)*17).astype('u1')[:,:,::-1]).save(f'{OUT}/marques_{t_}.webp',lossless=True,quality=100,method=5);print('marques',t_,'%.2f Mo'%(os.path.getsize(f'{OUT}/marques_{t_}.webp')/1e6),'sol %.2f Mo'%(os.path.getsize(OUT+'/ortho_d.webp')/1e6))
S_=cv2.imread('data/toits.png');G_=cv2.imread('data/thr_440.png')
for n_,im_,t_,q_ in(('toits',S_,4096,80),('toits',S_,2048,80),('photo',G_,4096,72),('photo',G_,2560,74)):fn=f'{OUT}/{n_}_{t_}.webp';cv2.imwrite(fn,im_ if im_.shape[0]==t_ else cv2.resize(im_,(t_,t_),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,q_]);print(n_,t_,'%.2f Mo'%(os.path.getsize(fn)/1e6))
if os.path.exists(OUT+'/ortho.webp'):os.remove(OUT+'/ortho.webp')
GG,HH,_,_,_=pickle.load(open('data/murs.pkl','rb'));vp,vi,vc,k=[],[],[],0;import mapbox_earcut as ec
for g,hh in zip(GG,HH):
    q=shapely.affinity.translate(shapely.force_2d(g),-F.Q.CX,-F.Q.CY);c=q.centroid
    if max(abs(c.x),abs(c.y))<221 or max(abs(c.x),abs(c.y))>1150 or q.area<30:continue
    q=q.simplify(.6);r=np.array(q.exterior.coords)[:-1]
    if len(r)<3:continue
    if not q.exterior.is_ccw:r=r[::-1]
    z=float(ml[int(np.clip((1500-c.y)/5,0,599)),int(np.clip((c.x+1500)/5,0,599))]);a=ol[int(1500-c.y),int(c.x+1500)];tu=a[2]>a[0]*1.12;ct=(172,112,84) if tu else (176,170,162);cm_=np.array([226,212,188])*rng.uniform(.88,1.04)
    for A,B_ in zip(r,np.roll(r,-1,0)):
        vp+=[(*A,z-3),(*B_,z-3),(*B_,z+hh),(*A,z+hh)];vc+=[cm_]*4;vi+=[k,k+1,k+2,k,k+2,k+3];k+=4
    tr=ec.triangulate_float64(r,np.array([len(r)],'u4')).reshape(-1,3);vp+=[(*A,z+hh) for A in r];vc+=[ct]*len(r)
    for t in tr:
        a_,b_,c_=r[t];s_=(b_[0]-a_[0])*(c_[1]-a_[1])-(b_[1]-a_[1])*(c_[0]-a_[0]);t=t if s_>0 else t[::-1];vi+=[k+int(t[0]),k+int(t[1]),k+int(t[2])]
    k+=len(r)
met('v_p',np.round(np.array(vp)*20),'<i2');met('v_c',np.clip(vc,0,255),'<u1');met('v_i',vi,'<u4')
z=gzip.compress(bytes(BIN),9,mtime=0);open(OUT+'/scene.bin','wb').write(z);print('scene %.2f Mo brut, %.2f compresse'%(len(BIN)/1e6,len(z)/1e6))
NR=0
for c,lu_,E_ in ELEM:
    if lu_:k_=sum(q[0]!='L' for q in E_);INF[c[0]]['rel']=INF[c[0]].get('rel',0)+k_;NR+=k_
PHO={i for c in set(UV)|set(RR) if c in X for i in X[c][4]}
for c in RR:
    b_=INF[c[0]]
    if c in X and not b_['ph']:b_['ph']=sorted(X[c][4],key=lambda i:F.D[i]['t'])[-1:]
# marque des murs : un relevé fait sur d'autres murs (relais/maillage) ne se pose pas sur ceux-ci
import hashlib;MODELE=hashlib.md5(json.dumps([[round(float(v),2)+0. for q in(m['a'],m['c']) for v in q] for b in F.BAT for m in b['murs'] if m['L']>.6]).encode()).hexdigest()[:8]
mob=json.load(open('data/mobilier.json'));json.dump(dict(modele=MODELE,index=IDX,pages=len(pages),bati=INF,mobilier=mob,origine=dict(x=F.Q.CX,y=F.Q.CY,epsg=2154),stats=dict(facades=len(UV),releves=sum(1 for c,l,_ in ELEM if l),elements=NR,photos=len(PHO),batiments=len(F.BAT))),open(OUT+'/scene.json','w'),ensure_ascii=False,separators=(',',':'))
print('json %.0f ko'%(os.path.getsize(OUT+'/scene.json')/1e3),'photos utilisees',len({i for c in UV for i in X[c][4]}));tl=sum(m['L']*(np.median(m['haut'])-m['zsol']) for b in F.BAT for m in b['murs'] if m['libre'] and np.median(m['haut'])-m['zsol']>1.9)
print('part de surface lue sur tout le secteur : %.1f %%'%(100*sum(F.BAT[c[0]]['murs'][c[1]]['L']*(np.median(F.BAT[c[0]]['murs'][c[1]]['haut'])-F.BAT[c[0]]['murs'][c[1]]['zsol'])*OK[c][3]['ok'] for c in UV)/tl))
