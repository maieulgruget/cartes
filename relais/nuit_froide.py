"""Nuit du 3 au 4 janvier 2025 dans quatorze trous à froid : refait nuit-froide/donnees/lieux.json et nuit-froide/fond.webp.
   Demande numpy, scipy, Pillow. Entrée : nuit-froide/donnees/export_infoclimat.csv (heures UTC). Sources et limites : nuit-froide/LISEZMOI.md.
   Avec --stations : refait seulement nuit-froide/analyse/stations.json."""
import datetime as dt,json,math,os,urllib.request
import numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw
import air_froid as a
ICI=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'nuit-froide')
CADRE=(1.75,43.72,8.25,50.22)   # ouest, sud, est, nord
MASSIFS=(('Vosges',48.30,6.62),('Jura',46.98,5.72),('Vercors',44.80,5.12),('Massif central',45.42,3.98))
# identifiant : nom court, massif, lat, lon et altitude publiées par Infoclimat, propriétaire, licence, point du fond (lat, lon) si la cuvette est fermée, place de la station
L={'000WK':('Fossé Noyon','Amiens',49.883,2.311,42,'babarskaja','CC BY',None,''),
'STATIC0184':('Cessières','Aisne',49.545,3.511,69,'babarskaja','CC BY',None,''),
'000OA':('Obersteinbach','Vosges du Nord',49.035,7.698,241,'Matt67','CC BY-NC',None,''),
'STATIC0331':('Grafenweiher','Vosges du Nord',49.025,7.599,229,'SYCOPARC','CC BY-NC',None,''),
'STATIC0076':('Baerenthal','Vosges du Nord',48.982,7.517,211,'Matt67','CC BY-NC',None,''),
'000XG':('Liézey','Hautes Vosges',48.082,6.782,585,'Météo des Vallées','CC BY-NC',None,''),
'000ZE':('Les Pontets','Haut-Jura',46.719,6.173,1008,'oak25','CC BY-NC',None,''),
'STATIC0015':('Reculfoz','Haut-Jura',46.707,6.154,1010,'oak25','CC BY-NC',(46.70714,6.15239),'dans la cuvette'),
'000FD':('La Chaumoz','Chapelle-des-Bois, Haut-Jura',46.592783,6.090816,1072,'Infoclimat','CC BY',(46.60124,6.08161),'au bord de la cuvette'),
'STATIC0305':('Solaison','Bornes',46.029,6.424,1479,'Ced30','CC BY-NC',(46.02826,6.42282),'au fond'),
'STATIC0213':('Darbounouse','Vercors',44.968,5.477,1282,'Richard Gastinel','CC BY-NC',(44.96884,5.47678),'au fond'),
'000UF':('L\'Oscence','Vercors',44.972,5.384,975,'Ced30','CC BY-NC',(44.95528,5.38262),'au fond'),
'000VE':('Mas-Saint-Chély','causse Méjean',44.267,3.396,923,'Ced30','CC BY-NC',None,''),
'000ZW':('La Lèque','Gard',44.189,4.360,255,'Ced30','CC BY-NC',None,'')}
def releves():
    S={}
    for l in open(ICI+'/donnees/export_infoclimat.csv',encoding='utf-8'):
        p=l.rstrip('\n').split(';')
        if l[0]=='#' or p[0]=='station_id' or len(p)<5 or p[2]=='': continue
        m=round((dt.datetime.strptime(p[1],'%Y-%m-%d %H:%M:%S')-dt.datetime(2025,1,3,16)).total_seconds()/60)   # minutes depuis 17 h, heure locale
        if 0<=m<=1440: S.setdefault(p[0],[]).append([m,float(p[2])])
    return S
def cuvette(la,lo,demi=4500,L_=3000):
    """Cuvette fermée autour d'un point du fond, et coupe dans son sens le plus étroit."""
    C=math.cos(math.radians(la)); a.C=C; a.PAS=5/C; dx=demi/(111320*C); dy=demi/111132
    a.W0,a.S0,a.E0,a.N0=lo-dx,la-dy,lo+dx,la+dy
    z,_,x0,y1=a.analyse(); z=np.where(np.isnan(z),np.nanmax(z)+100,z); f,_=a.comble(z); X,Y=a.merc(lo,la); l,c=int((y1-Y)/a.PAS),int((X-x0)/a.PAS)
    lab,_=nd.label(f-z>.05,np.ones((3,3))); k=np.bincount(lab[l-12:l+13,c-12:c+13].ravel())[1:].argmax()+1; m=lab==k
    fl,fc=np.unravel_index(np.where(m,f-z,0).argmax(),z.shape); bord=float(f[m].max()); assert not(m[0].any()or m[-1].any()or m[:,0].any()or m[:,-1].any())
    best=None
    for az in range(0,180,6):
        s=np.arange(-L_/2,L_/2+1,15); li=fl-s*math.cos(math.radians(az))/5; ci=fc+s*math.sin(math.radians(az))/5
        p=nd.map_coordinates(z,[li,ci],order=1); d=nd.map_coordinates(m.astype(float),[li,ci],order=0)>0; i0=len(s)//2; g=i0; 
        while g>0 and d[g-1]: g-=1
        h=i0
        while h<len(s)-1 and d[h+1]: h+=1
        if best is None or h-g<best[0]: best=(h-g,az,s,p,d)
    _,az,s,p,d=best
    return {'fond':round(float(z[m].min()),1),'bord':round(bord,1),'creux':round(float((f-z)[m].max())),'ha':round(float(m.sum()*25/1e4)),'azimut':az,'coupe':[round(float(v-z[m].min()),1) for v in p],'dedans':''.join('1' if v else '0' for v in d)}
def fond():
    W,S,E,N=CADRE; x0,y0=a.merc(W,S); x1,y1=a.merc(E,N); w=1000; h=round(w*(y1-y0)/(x1-x0)); z=np.empty((h,w)); n=500
    for i in range(0,w,n):
        for j in range(0,h,n):
            ww,hh=min(n,w-i),min(n,h-j); k=(x1-x0)/w; z[j:j+hh,i:i+ww]=np.nan_to_num(a.bil('ELEVATION.ELEVATIONGRIDCOVERAGE.SRTM3',(x0+i*k,y1-(j+hh)*k,x0+(i+ww)*k,y1-j*k),ww,hh))
    r=json.load(urllib.request.urlopen('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ADMINEXPRESS-COG-CARTO-PE.LATEST:region&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326',timeout=120))
    m=Image.new('L',(w*2,h*2),0); D=ImageDraw.Draw(m)
    for q in r['features']:
        g=q['geometry']
        for poly in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
            D.polygon([((a.merc(*p[:2])[0]-x0)/(x1-x0)*w*2,(y1-a.merc(*p[:2])[1])/(y1-y0)*h*2) for p in poly[0]],fill=255)
    F=np.asarray(m.filter(__import__('PIL.ImageFilter',fromlist=['x']).MaxFilter(3)).resize((w,h),Image.LANCZOS))/255.
    gy,gx=np.gradient(nd.gaussian_filter(z,.7)); k=(x1-x0)/w*math.cos(math.radians(47)); ex=4.5; nx,ny=-gx*ex/k,gy*ex/k; nn=np.sqrt(nx*nx+ny*ny+1); az,al=math.radians(315),math.radians(48)
    o=(nx*math.sin(az)*math.cos(al)+ny*math.cos(az)*math.cos(al)+math.sin(al))/nn; o=np.clip(.5+(o-math.sin(al))*.62,0,1)
    haut=np.clip(z/2600,0,1)[...,None]; base=np.array([226,233,239.])*(1-haut)+np.array([252,253,254.])*haut; c=base*(.62+.76*o[...,None]); c=np.clip(c,0,255)
    dehors=c*.28+np.array([242,246,249.])*.72; mer=z<=0; dehors[mer]=(214,226,235); f3=F[...,None]; im=c*f3+dehors*(1-f3)
    b=nd.gaussian_gradient_magnitude(F,1.0); b=np.clip(b/b.max()*1.2,0,1)[...,None]*.55; im=im*(1-b)+np.array([83,100,122.])*b
    Image.fromarray(im.astype('u1')).save(ICI+'/fond.webp',quality=86,method=6); return w,h
def stations():
    """Fiche des stations pour analyse/ : position, propriétaire, licence, cuvette (reprise de lieux.json)."""
    C={q['id']:q.get('cuvette') for q in json.load(open(ICI+'/donnees/lieux.json',encoding='utf-8'))['lieux']}
    R=[dict({'id':k,'nom':n,'ou':ou,'lat':la,'lon':lo,'alt':alt,'qui':qui,'licence':lic},**({'cuvette':{i:C[k][i] for i in('creux','ha','place')}} if C.get(k) else {})) for k,(n,ou,la,lo,alt,qui,lic,f,p) in L.items()]
    open(ICI+'/analyse/stations.json','w',encoding='utf-8').write('[\n'+',\n'.join(json.dumps(q,ensure_ascii=False) for q in R)+'\n]\n'); print(len(R),'stations')
if __name__=='__main__' and '--stations' in __import__('sys').argv: stations()
elif __name__=='__main__':
    S=releves(); w,h=fond(); W,s,E,N=CADRE; x0,y0=a.merc(W,s); x1,y1=a.merc(E,N); R=[]
    for k,(nom,ou,la,lo,alt,qui,lic,f,place) in L.items():
        X,Y=a.merc(lo,la); q={'id':k,'nom':nom,'ou':ou,'alt':alt,'x':round((X-x0)/(x1-x0),4),'y':round((y1-Y)/(y1-y0),4),'qui':qui,'licence':lic,'t':S[k]}
        if f: q['cuvette']=dict(cuvette(*f),place=place); print(nom,{i:v for i,v in q['cuvette'].items() if i not in('coupe','dedans')})
        R.append(q)
    json.dump({'fond':[w,h],'massifs':[{'nom':n,'x':round((a.merc(lo,la)[0]-x0)/(x1-x0),4),'y':round((y1-a.merc(lo,la)[1])/(y1-y0),4)} for n,la,lo in MASSIFS],'pas_coupe':15,'lieux':R},open(ICI+'/donnees/lieux.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':')); print(w,h,len(R),'lieux',sum(len(q['t']) for q in R),'relevés')
