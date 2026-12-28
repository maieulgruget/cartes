#!/usr/bin/env python3
"""Relevés de pression pour onde-tonga/ : le passage de l'onde du Hunga Tonga sur la France, 15 et 16 janvier 2022.

   python3 relais/onde_tonga.py choisir LISTE.geojson [NOMBRE]     stations bien réparties et adresses d'export
   python3 relais/onde_tonga.py relever LISTE.geojson EXPORT.csv…  écrit onde-tonga/donnees/stations.json
   python3 relais/onde_tonga.py fictif                             relevés inventés, signalés comme tels dans la page

Sources et méthode : onde-tonga/LISEZMOI.md. Demande numpy."""
import datetime as dt, json, math, os, sys
import numpy as np
ICI=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','onde-tonga','donnees','stations.json')
VOLCAN=(-20.545,-175.393); EXPLOSION=4.25          # heure UTC du 15 janvier
R=6371.0088; T0=dt.datetime(2022,1,15,12); PAS=10; N=18*6+1     # grille : du 15 à 12 h au 16 à 6 h UTC
def distance(la,lo):
    a,b,c,e=map(math.radians,(*VOLCAN,la,lo)); return R*math.acos(math.sin(a)*math.sin(c)+math.cos(a)*math.cos(c)*math.cos(e-b))
def ecart(p):
    """Ce qui reste quand on retire la météo : la pression moins sa médiane glissante sur trois heures, elle-même lissée."""
    n=len(p); m=np.array([np.nanmedian(p[max(0,i-9):i+10]) if np.isfinite(p[max(0,i-9):i+10]).sum()>=10 else np.nan for i in range(n)])
    k=np.ones(7)/7; l=np.convolve(np.pad(m,3,mode='edge'),k,'valid'); return p-l
def ecrire(S,fictif,V=None):
    o=[]
    for s in sorted(S,key=lambda s:distance(s['la'],s['lo'])):
        r=ecart(s['p']); nn=lambda v,k:[None if not np.isfinite(x) else int(round(x*k)) for x in v]
        o.append({k:s[k] for k in('id','nom','la','lo','alt','qui','lic') if k in s}|{'d':round(distance(s['la'],s['lo']),1),'p':nn(s['p'],10),'r':nn(r,100)})
    j={'fictif':fictif,**({'v1':round(V['aller'],1),'v2':round(V['retour'],1)} if V else {}),'debut':T0.isoformat()+'Z','pas':PAS,'stations':o}; json.dump(j,open(ICI,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':')); print(len(o),'stations,',os.path.getsize(ICI)//1024,'Ko')
def liste(chemin):
    """Stations de la liste d'Infoclimat (data.gouv.fr), ouvertes avant l'éruption d'après leur identifiant : cinq caractères, jusqu'à 000ZF."""
    L={}
    for f in json.load(open(chemin,encoding='utf-8'))['features']:
        q=f['properties']; x,y=f['geometry']['coordinates'][:2]
        if -5.3<x<9.7 and 41.3<y<51.2 and q['country']=='FR' and len(q['id'])==5 and q['id']<='000ZF': L[q['id']]=dict(id=q['id'],nom=q['name'].strip(),la=round(y,4),lo=round(x,4),alt=q['elevation'],qui=q['license']['source'],lic={1:'CC BY',2:'CC BY-NC'}.get(q['license']['code'],q['license']['license']))
    return L
REPERES=('000SR','000W2','000AE','000V4','000MT','000QB','000M4')     # stations dont les heures de passage ont été publiées en 2022
def choisir(chemin,n=240,lot=120):
    """La plus éloignée de toutes les autres d'abord : les stations se répartissent d'elles-mêmes."""
    L=liste(chemin); xy=lambda k:(L[k]['lo']*.69,L[k]['la']); pris=[k for k in REPERES if k in L]; d={k:min(math.dist(xy(k),xy(a)) for a in pris) for k in L}
    while len(pris)<min(n,len(L)):
        k=max(d,key=d.get); pris.append(k); q=xy(k); d={a:min(v,math.dist(xy(a),q)) for a,v in d.items()}
    print(len(L),'stations possibles,',len(pris),'choisies, la plus proche voisine à',round(min(math.dist(xy(a),xy(b)) for i,a in enumerate(pris) for b in pris[:i])*111),'km au moins\n')
    for i in range(0,len(pris),lot): print('https://www.infoclimat.fr/opendata/?method=get&format=csv'+''.join('&stations[]='+k for k in pris[i:i+lot])+'&start=2022-01-15&end=2022-01-16&token=\n')
    return pris
def lire(fichiers,L):
    """Pression de chaque station sur la grille de dix minutes, trait droit entre deux relevés, vide au-delà de quarante minutes."""
    B={}
    for f in fichiers:
        col=None
        for l in open(f,encoding='utf-8',errors='replace'):
            p=l.rstrip('\r\n').split(';')
            if p[0]=='station_id': col=col or p; continue
            if l[0]=='#' or not col or len(p)<4: continue
            v=p[col.index('pression')]
            if v: B.setdefault(p[0],{})[(dt.datetime.strptime(p[1][:16],'%Y-%m-%d %H:%M')-T0).total_seconds()/60]=float(v)
    S=[]; rejet={}
    for k,q in B.items():
        if k not in L: rejet[k]='hors liste'; continue
        t=np.array(sorted(q)); v=np.array([q[a] for a in t]); g=np.arange(N)*PAS
        ok=(t>=-60)&(t<=g[-1]+60)&(v>940)&(v<1060); t,v=t[ok],v[ok]
        if len(t)<40: rejet[k]=f'{len(t)} relevés'; continue
        p=np.interp(g,t,v,left=np.nan,right=np.nan); i=np.searchsorted(t,g); a=t[np.clip(i-1,0,len(t)-1)]; b=t[np.clip(i,0,len(t)-1)]; p[(b-a>40)&(b!=g)]=np.nan
        r=ecart(p); f=np.isfinite(r)
        if f.mean()<.8: rejet[k]='trop de trous'; continue
        d=np.diff(p[np.isfinite(p)]); calme=1.4826*np.median(np.abs(r[f]-np.median(r[f])))
        if (d==0).mean()>.8: rejet[k]='pression figée'; continue
        if np.abs(d).max()>4 or calme>.35: rejet[k]=f'signal instable ({np.abs(d).max():.1f} hPa en 10 min, bruit {calme:.2f})'; continue
        S.append({**L[k],'p':p,'r':r,'pas_reel':float(np.median(np.diff(t)))})
    return S,rejet
def passage(s,sens):
    """Heure (UTC) où la montée atteint la moitié de son sommet, et ce sommet ; None si rien ne dépasse le bruit."""
    D=distance(s['la'],s['lo']); D=D if sens>0 else 2*math.pi*R-D; t=np.arange(N)*PAS/60+12; a=EXPLOSION+D/3.6/315; w=np.where((t>a-1.0)&(t<a+1.2))[0]; r=s['r'][w]
    if not np.isfinite(r).all(): return None
    k=int(np.argmax(r)); m=r[k]; bruit=1.4826*np.nanmedian(np.abs(s['r'])); 
    if k==0 or m<max(.35,3*bruit): return None
    j=k
    while j>0 and r[j]>m/2: j-=1
    if r[j]>m/2: return None
    return t[w[j]]+(m/2-r[j])/(r[j+1]-r[j])*PAS/60,m,D
def droite(P):
    """Vitesse moyenne depuis le volcan, et vitesse locale lue sur la pente (Theil-Sen), en m/s."""
    t=np.array([p[0] for p in P]); D=np.array([p[2] for p in P]); v=np.median(D/3.6/(t-EXPLOSION)); g=[(D[j]-D[i])/3.6/(t[j]-t[i]) for i in range(len(P)) for j in range(i) if abs(D[i]-D[j])>250 and abs(t[i]-t[j])>.02]
    pr=EXPLOSION+D/3.6/v; return float(v),float(np.median(g)) if g else float('nan'),float(np.median(np.abs(t-pr))*60)
def relever(chemin,*fichiers):
    L=liste(chemin); S,rejet=lire(fichiers,L); print(len(S),'stations gardées,',len(rejet),'écartées'); 
    for k,v in sorted(rejet.items(),key=lambda x:x[1]): print('  ',k,L.get(k,{}).get('nom','?'),':',v)
    V={}
    for n,sens in (('aller',1),('retour',-1)):
        P=[q for q in (passage(s,sens) for s in S) if q]; v,loc,e=droite(P); V[n]=v
        print(f'{n} : {len(P)} stations, vitesse moyenne depuis le volcan {v:.0f} m/s ({v*3.6:.0f} km/h), pente sur la France {loc:.0f} m/s, écart médian à la ligne {e:.0f} min, sommet médian {np.median([p[1] for p in P]):.2f} hPa')
        for s in S:
            if s['id'] in REPERES:
                q=passage(s,sens); print('   ',s['nom'],'—' if not q else f'{int(q[0]+1)%24:02d} h {int(q[0]%1*60):02d}, sommet {q[1]:.1f} hPa')
    print('pas de mesure :',{k:sum(1 for s in S if s['pas_reel']==k) for k in sorted({s['pas_reel'] for s in S})}); ecrire(S,False,V)
def fictif(n=170):
    """Points tirés au hasard dans la France, onde idéale à 318 puis 312 m/s, météo et bruit inventés. Aucun chiffre n'est une mesure."""
    h=np.random.default_rng(20220115); C=json.load(open(os.path.join(os.path.dirname(ICI),'cotes.json')))['france']['coordinates']
    def dedans(x,y):
        o=False
        for p in C:
            r=p[0]
            for (x1,y1),(x2,y2) in zip(r,r[1:]):
                if (y1>y)!=(y2>y) and x<(x2-x1)*(y-y1)/(y2-y1)+x1: o=not o
        return o
    P=[]; e=.72
    while len(P)<n:
        x,y=h.uniform(-5,9.6),h.uniform(41.3,51.1); e*=.99995
        if dedans(x,y) and all(math.hypot((x-a)*.69,y-b)>e for a,b in P): P.append((x,y))
    t=np.arange(N)*PAS/60+12; S=[]
    def pouls(u): return 1.25*np.exp(-((u-.22)/.16)**2)-.75*np.exp(-((u-.72)/.2)**2)+.25*np.exp(-((u-1.2)/.2)**2)     # u en heures après l'arrivée
    for i,(x,y) in enumerate(P):
        D=distance(y,x); a=EXPLOSION+D/3.6/318; b=EXPLOSION+(2*math.pi*R-D)/3.6/312; f=h.uniform(.75,1.2)
        p=1027+1.6*math.sin(x/4)+.25*(y-46)+.05*(t-12)*math.cos(y)+.35*np.sin(2*math.pi*(t+x/3)/12)+f*(pouls(t-a)+.62*pouls(t-b))+np.cumsum(h.normal(0,.025,N))+h.normal(0,.05,N)
        p=np.round(p,1); p[h.random(N)<.015]=np.nan; S.append(dict(id=f'F{i:03}',nom=f'Point fictif {i+1}',la=round(y,4),lo=round(x,4),alt=None,qui='',lic='',p=p))
    ecrire(S,True)
if __name__=='__main__':
    if len(sys.argv)<2: sys.exit(__doc__)
    if sys.argv[1]=='fictif': fictif()
    elif sys.argv[1]=='choisir': choisir(sys.argv[2],*map(int,sys.argv[3:4]))
    elif sys.argv[1]=='relever': relever(*sys.argv[2:])
