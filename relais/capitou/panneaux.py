"""Panneaux : détections publiques de Panoramax (type et cadre dans l'image), positionnées par croisement des rayons des photos recalées."""
import json,numpy as np,pickle,pose as Q,collections
from scipy.optimize import least_squares
D={d['id']:d for d in json.load(open('data/photos.json'))};ID,P,DEG,HZ,DEC=pickle.load(open('data/ajuste2.pkl','rb'))
R=[]
for k,i in enumerate(ID):
    if HZ[k,0]>1.3:continue
    d=D[i];p=P[k];Ro=Q.rot(*p[3:6]);c=np.array([p[0],p[1],Q.sol(p[0],p[1])+p[2]])
    for a in d['ann']:
        s={t['key']:t['value'] for t in a.get('semantics',[])};typ=s.get('osm|traffic_sign')
        if not typ:continue
        q=np.array(a['shape']['coordinates'][0],float);u,v=q[:,0].min()+q[:,0].max(),q[:,1].min()+q[:,1].max();u/=2;v/=2;lo=(u/d['w']-.5)*2*np.pi;la=(.5-v/(d['w']/2))*np.pi;r=Ro@np.array([np.sin(lo)*np.cos(la),np.cos(lo)*np.cos(la),np.sin(la)]);R.append(dict(k=k,c=c,r=r,t=typ,w=np.ptp(q[:,0])/d['w']*2*np.pi,conf=s.get('classification_confidence[osm|traffic_sign=%s]'%typ),id=i,aid=a['id']))
print('detections',len(R),collections.Counter(r['t'] for r in R).most_common(40))
def crois(L):
    out=[];L=list(L)
    while len(L)>=2:
        c=np.array([l['c'] for l in L]);r=np.array([l['r'] for l in L]);h=np.hypot(r[:,0],r[:,1]);u=r[:,:2]/h[:,None];s=r[:,2]/h;K=np.array([l['k'] for l in L]);best=None
        for a in range(len(L)):
            for b in range(a+1,len(L)):
                if K[a]==K[b]:continue
                de=u[a,0]*u[b,1]-u[a,1]*u[b,0]
                if abs(de)<.12:continue
                d=c[b,:2]-c[a,:2];ta=(d[0]*u[b,1]-d[1]*u[b,0])/de;tb=(d[0]*u[a,1]-d[1]*u[a,0])/de
                if not(1<ta<24 and 1<tb<24):continue
                za,zb=c[a,2]+s[a]*ta,c[b,2]+s[b]*tb
                if abs(za-zb)>.7:continue
                X=c[a,:2]+u[a]*ta;z=(za+zb)/2;e=X-c[:,:2];t=(e*u).sum(1);la=np.abs(e[:,0]*u[:,1]-e[:,1]*u[:,0]);dz=np.abs(c[:,2]+s*t-z);ok=(t>1)&(t<26)&(la<.30+.012*t)&(dz<.35+.012*t);n=len(set(K[ok]))
                sc=n-la[ok].mean()
                if best is None or sc>best[0]:best=(sc,ok,X,z,n)
        if best is None or best[4]<2:break
        ok,X,z=best[1],best[2],best[3]
        def f(q):
            e=q[:2]-c[ok,:2];t=(e*u[ok]).sum(1);return np.r_[(e[:,0]*u[ok,1]-e[:,1]*u[ok,0])/(.15+.01*t),(c[ok,2]+s[ok]*t-q[2])/(.15+.01*t)]
        q=least_squares(f,[*X,z],loss='soft_l1').x;e=q[:2]-c[ok,:2];t=(e*u[ok]).sum(1);la=np.abs(e[:,0]*u[ok,1]-e[:,1]*u[ok,0]);LL=[l for l,o in zip(L,ok) if o];tai=float(np.median([l['w']*np.hypot(d_,l['c'][2]-q[2]) for l,d_ in zip(LL,t)]))
        # orientation : direction moyenne vers les photos qui lisent le panneau
        w=-(u[ok]/t[:,None]).sum(0);out.append(dict(x=float(q[0]),y=float(q[1]),z=float(q[2]),h=float(q[2]-Q.sol(q[0],q[1])),n=int(best[4]),prec=float(np.median(la)),t=collections.Counter(l['t'] for l in LL).most_common(3),taille=tai,face=float(np.degrees(np.arctan2(w[0],w[1]))),photos=[l['id'] for l in sorted(LL,key=lambda l:np.hypot(*(l['c'][:2]-q[:2])))][:3]));L=[l for l,o in zip(L,ok) if not o]
    return out
S=[]
par=collections.defaultdict(list)
for r in R:par[r['t'].split(';')[0].split('[')[0]].append(r)
for t,L in par.items():
    if t=='yes':continue
    S+=crois(L)
S=[s for s in S if s['n']>=2 and .4<s['h']<4.5]
S.sort(key=lambda s:-s['n']);json.dump(S,open('data/panneaux.json','w'));print(len(S))
for s in S:print('%.1f %.1f h%.1f n%d prec %.2f taille %.2f face %d %s'%(s['x'],s['y'],s['h'],s['n'],s['prec'],s['taille'],s['face'],s['t'][0][0]))
