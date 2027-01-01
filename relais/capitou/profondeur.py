"""Distance vraie de chaque façade, avec les photos de rue seules : on redresse le mur à plusieurs profondeurs et on garde celle où les photos se ressemblent le plus.
Remplace les écarts estimés pendant le calage ; là où la mesure n'est pas nette, la façade reste dans le plan du mur."""
import numpy as np,cv2,pickle,os,facades as F,textures as T
from concurrent.futures import ProcessPoolExecutor
D=np.arange(-1.,1.01,.04);IM={}
def image(k):
    if k not in IM:
        n='hd/%s.jpg'%F.O[k]['id'];i=cv2.imread(n) if os.path.exists(n) else None;IM[k]=cv2.resize(i if i is not None else cv2.imread('sd/%s.jpg'%F.O[k]['id']),(3840,1920),interpolation=cv2.INTER_AREA)
    return IM[k]
def profondeur(c,n=5,z0=.8,ppm=30):
    """(distance au plan du mur, netteté, nombre de photos)"""
    m=F.BAT[c[0]]['murs'][c[1]];L=m['L'];d=F.C[:,:2]-(m['a']+m['c'])/2;ds=np.hypot(*d.T);co=(d@m['n'])/ds;G=[]
    for k in np.argsort(ds/np.maximum(co,.05)):
        if co[k]>.35 and 2.5<ds[k]<18 and all(np.hypot(*(F.C[k,:2]-F.C[j,:2]))>1.5 for j in G):G.append(k)
        if len(G)==n:break
    h=min(6.5,np.median(m['haut'])-m['zsol']-.3)
    if len(G)<2 or h<z0+.8:return None
    u=(m['c']-m['a'])/L;s=(np.arange(int((L+.8)*ppm))+.5)/ppm-.4;z=m['zsol']+h-(np.arange(int((h-z0)*ppm))+.5)/ppm;S=[]
    for p in D:
        P3=np.empty((len(z),len(s),3));P3[...,:2]=(m['a']+m['n']*p+u*s[:,None])[None];P3[...,2]=z[:,None];g=[]
        for k in G:q=cv2.GaussianBlur(cv2.cvtColor(F.redresse(image(k),k,P3)[0],cv2.COLOR_BGR2GRAY).astype('f4'),(0,0),1.3);mu=cv2.blur(q,(ppm,ppm));g.append((q-mu)/np.sqrt(np.maximum(cv2.blur(q*q,(ppm,ppm))-mu*mu,9)))
        S.append(np.mean(sorted(np.median(cv2.blur(g[a]*g[b],(ppm,ppm))) for a in range(len(g)) for b in range(a))[-3:]))
    i=int(np.argmax(S));return float(D[i]),float(S[i]-np.median(S)),len(G)
def f(c):return c,profondeur(c)
if __name__=='__main__':
    P=list(pickle.load(open('data/poses_fin.pkl','rb')));K=sorted(T.candidats())
    with ProcessPoolExecutor(2) as ex:R={c:r for c,r in ex.map(f,K,chunksize=6) if r}
    net={c:r[0] for c,r in R.items() if r[1]>.15 and abs(r[0])<.7};cle=lambda m:(round(m['a'][0],2),round(m['a'][1],2),round(m['n'][0],3));P[4]={cle(F.BAT[c[0]]['murs'][c[1]]):d for c,d in net.items()};pickle.dump(tuple(P),open('data/poses_fin.pkl','wb'))
    d=np.abs(list(net.values()));print('façades',len(K),'mesurées',len(R),'nettes',len(net),'| écart entre le mur et la façade : %.2f m en médiane, 8 sur 10 sous %.2f'%(np.median(d),np.percentile(d,80)))
