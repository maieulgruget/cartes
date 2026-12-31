"""Deuxième passe : les photos mal calées repartent de la correction GPS de leurs voisines bien calées dans la même séquence."""
import json,numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy.optimize import minimize
import cv2,pose as Q
D={d['id']:d for d in json.load(open('data/photos.json'))}
def bon(o):return o['med']<.62 and o['cout']<1.7 and o['n']>70
def affine(a):
    d,inits=a
    im=cv2.resize(cv2.imread(f"sd/{d['id']}.jpg"),(1440,720),interpolation=cv2.INTER_AREA);ray,_=Q.contour(im);S=[]
    def res(p):
        R=Q.rot(p[3],p[4],p[5]);z=Q.sol(p[0],p[1])+p[2];o=Q.observe(ray,R);h,r,b=Q.horizon([p[0]],[p[1]],z);e2=np.stack([np.degrees(np.arctan2(np.roll(h[0],k)-z,np.roll(r[0],k)))-o for k in(0,1,-1)]);e2=np.where(np.isfinite(e2),e2,99);e=np.take_along_axis(e2,np.abs(e2).argmin(0)[None],0)[0];return np.clip(e,-8,8),b[0]&(np.abs(e)<50)
    ech=np.array([.7,.7,.1,2.,1.5,1.5])
    for i in inits:
        p0=np.array(i,float)
        def cout(q):
            p=p0+q*ech;e,m=res(p);return 9 if m.sum()<40 else (np.sqrt(1+(e[m]/.4)**2)-1).mean()*.8+.05*((p[0]-inits[0][0])**2+(p[1]-inits[0][1])**2)+((p[2]-2.)/.2)**2*.05
        m=minimize(cout,np.zeros(6),method='Nelder-Mead',options=dict(initial_simplex=np.vstack([np.zeros(6),np.eye(6)]),maxiter=300,xatol=.01,fatol=1e-4));p=p0+m.x*ech;e,mm=res(p);S.append(dict(id=d['id'],p=p.tolist(),cout=float(m.fun),med=float(np.median(np.abs(e[mm]))) if mm.any() else 9,n=int(mm.sum()),part=float((np.abs(e[mm])<1).mean()) if mm.any() else 0))
    return min(S,key=lambda s:s['cout'])
if __name__=='__main__':
    O=json.load(open('data/poses.json'))
    for tour in range(2):
        by={}
        for o in O:by.setdefault(D[o['id']]['col'],[]).append(o)
        T=[];idx={o['id']:i for i,o in enumerate(O)}
        for col,L in by.items():
            L.sort(key=lambda o:D[o['id']]['t'])
            for i,o in enumerate(L):
                d=D[o['id']];V=[]
                for j in range(max(0,i-9),min(len(L),i+10)):
                    q=L[j];e=D[q['id']]
                    if j!=i and bon(q) and np.hypot(e['x']-d['x'],e['y']-d['y'])<35:V.append((abs(j-i),q['p'][0]-e['x'],q['p'][1]-e['y'],(q['p'][3]-e['az']+180)%360-180,q['p'][4]-e['pitch'],q['p'][5]))
                if len(V)<2:continue
                V=np.array(sorted(V)[:6]);mdx=np.median(V[:,1:],0)
                ec=np.hypot(o['p'][0]-d['x']-mdx[0],o['p'][1]-d['y']-mdx[1])
                if bon(o) and ec<1.8:continue
                x,y=d['x']+mdx[0],d['y']+mdx[1];T.append((d,[[x,y,2.,d['az']+mdx[2],d['pitch']+mdx[3],mdx[4]],[x,y,2.,d['az'],d['pitch'],0.],[x,y,2.,d['az']+6,d['pitch'],0.],[x,y,2.,d['az']-6,d['pitch'],0.]]))
        print('a reprendre',len(T),flush=True)
        with ProcessPoolExecutor(2) as ex:
            for s in ex.map(affine,T,chunksize=2):
                a=O[idx[s['id']]];s['passe']=tour+2;O[idx[s['id']]]=s
        print('bonnes',sum(map(bon,O)),flush=True)
    json.dump(O,open('data/poses2.json','w'))
