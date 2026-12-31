"""Photos en désaccord avec leurs voisines : chacune est recalée seule, les autres étant tenues fixes (détails des murs + ligne des toits)."""
import numpy as np,json,pickle,ajuste as A,ajuste2 as B
from scipy.optimize import least_squares
ID,P,DEG,HZ,DEC=pickle.load(open('data/ajuste2.pkl','rb'));cont=pickle.load(open('data/cont.pkl','rb'));P=P.copy();N=len(P)
obs=A.apparie(P,portee=24);i=np.array([o[0] for o in obs]);j=np.array([o[1] for o in obs]);ri=np.array([o[2] for o in obs]);rj=np.array([o[3] for o in obs]);a=np.array([o[4] for o in obs]);u=np.array([o[5] for o in obs]);n=np.array([o[6] for o in obs]);dl=np.array([DEC.get((round(o[4][0],2),round(o[4][1],2),round(o[6][0],3)),0.) for o in obs]);a2=a+n*dl[:,None]
def proj(p,k,r,s):
    R=A.rots(p);C=np.c_[p[:,0],p[:,1],A.solv(p[:,0],p[:,1])+p[:,2]];d=np.einsum('nij,nj->ni',R[k],r);t=((a2[s]-C[k,:2])*n[s]).sum(1)/np.minimum((d[:,:2]*n[s]).sum(1),-.05);X=C[k]+t[:,None]*d;return np.c_[((X[:,:2]-a[s])*u[s]).sum(1),X[:,2]]
def etat(P):
    e=np.hypot(*(proj(P,i,ri,slice(None))-proj(P,j,rj,slice(None))).T);m=np.full(N,np.nan);q=np.zeros((N,));
    for k in range(N):
        s=(i==k)|(j==k)
        if s.sum()>=12:
            # médiane des médianes par voisine : une voisine fautive ne pèse pas seule
            o=np.where(i[s]==k,j[s],i[s]);M=[np.median(e[s][o==v]) for v in np.unique(o)];m[k]=np.median(M);q[k]=np.mean(np.array(M)<.3)
    return e,m,q
e,m,q=etat(P);print('avant : photo/voisines mediane %.3f, >0,35 m : %d, sans lien %d'%(np.nanmedian(m),(m>.35).sum(),np.isnan(m).sum()),flush=True)
for tour in range(4):
    bad=[k for k in np.argsort(-np.nan_to_num(m)) if np.isfinite(m[k]) and (m[k]>.3 or q[k]<.5)];chg=0;good=np.isfinite(m)&(m<.3)&(q>=.5)
    for k in bad:
        s1=np.where((i==k)&good[j])[0];s2=np.where((j==k)&good[i])[0]
        if len(s1)+len(s2)<14:continue
        s=np.r_[s1,s2];ry=np.r_[ri[s1],rj[s2]];T=np.r_[proj(P,j[s1],rj[s1],s1),proj(P,i[s2],ri[s2],s2)];v=np.r_[j[s1],i[s2]];pw=1/np.sqrt(np.bincount(v,minlength=N)[v]);pw=pw/np.sqrt(len(np.unique(v)))*9;best=None
        def res(p,porte,avec=True):
            p=p[None];X=proj(np.repeat(p,1,0),np.zeros(len(s),int),ry,s);w=np.clip((X-T)/.08,-200,200);w=np.sign(w)*np.sqrt(3*np.log1p(w*w/3))*pw[:,None];r=[w.ravel()]
            if avec and res.h is not None:
                HX,rr,HN,HS=res.h;R=A.rots(p)[0];c=np.array([p[0,0],p[0,1],A.solv(p[0,:1],p[0,1:2])[0]+p[0,2]]);g=HX-c;g/=np.linalg.norm(g,axis=1)[:,None];h=((g@R)*HN).sum(1)/HS;r.append(np.sign(h)*np.sqrt(3*np.log1p(h*h/3))*9/np.sqrt(len(h)))
            r.append(np.array([(p[0,2]-2)/.12,(p[0,5]-P[k,5])/6.]));return np.concatenate(r)
        for dx in(0,-2.5,2.5):
            for dy in(0,-2.5,2.5):
                for ya in(0,-8,8):
                    p0=P[k]+[dx,dy,0,ya,0,0];res.h=None;r0=least_squares(res,p0,args=(0,False),x_scale=[1,1,.1,4,3,3],max_nfev=14)
                    if best is None or r0.cost<best.cost:best=r0
        p=best.x
        for porte in(4.,2.5,1.8):
            l=B.lien(cont[k],p,porte);res.h=l if l is not None and len(l[0])>25 else None;p=least_squares(res,p,args=(porte,),x_scale=[1,1,.1,4,3,3],max_nfev=20).x
        Pn=P.copy();Pn[k]=p;X=proj(Pn,np.full(len(s),k),ry,s);ee=np.hypot(*(X-T).T);mn=np.median([np.median(ee[v==t]) for t in np.unique(v)])
        if mn<m[k]*.75:P[k]=p;chg+=1
    e,m,q=etat(P);print('tour',tour,'reprises',len(bad),'changees',chg,'| mediane %.3f, >0,35 m : %d, ecart p80 %.2f'%(np.nanmedian(m),(m>.35).sum(),np.percentile(e,80)),flush=True)
    if chg<3:break
h=B.horiz_med(P,cont);print('toits : med %.2f, <0,8 : %d'%(np.median(h[:,0]),(h[:,0]<.8).sum()));pickle.dump((ID,P,DEG,h,DEC,m,q),open('data/poses_fin.pkl','wb'))
print('photos sures (accord <0,3 m avec les voisines) :',(np.isfinite(m)&(m<.3)&(q>=.5)).sum(),'; seules mais calees sur les toits :',(np.isnan(m)&(h[:,0]<.5)).sum())
