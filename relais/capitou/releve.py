"""Relevé des façades : lit releve.txt, complète par des règles les murs sans photo, écrit site/donnees/facades.json (modèle paramétrique des façades)."""
import numpy as np,pickle,json,os,re,shapely,facades as F
COD='ofngrpqGAWSBTCJDLEOHMV'
def lire(txt=os.path.join(os.path.dirname(os.path.abspath(__file__)),'releve.txt')):
    R={}
    for l in open(txt,encoding='utf8'):
        l=l.strip()
        if not l or l[0]=='#':continue
        cle,reg,els=[t.strip() for t in l.split('|',2)];c=tuple(map(int,cle.split('.')));g={t[0]:t[1:] for t in reg.split()};E=[]
        for e in els.split(';'):
            t=e.split()
            if not t:continue
            n,pas=1,0.
            if t[0][0]=='*':n,pas=int(t[0][1:].split(',')[0]),float(t[0].split(',')[1]);t=t[1:]
            k=t[0];assert k[0] in COD,(cle,e);num=[];r=[v for v in t[1:] if not re.fullmatch('k[0-9a-f]{6}',v)];kk=[v[1:] for v in t[1:] if re.fullmatch('k[0-9a-f]{6}',v)]
            nb={'D':1,'C':2,'T':3,'J':3,'O':3,'H':3,'L':4 if len(r)>=4 else 2}.get(k[0],4)
            num=[float(v) for v in r[:nb]];r=r[nb:]
            for i in range(n):
                q=list(num)
                if i:q[1]+=pas*i
                E.append((k,q,r,kk[0] if kk else None))
        R[c]=(g,E)
    return R
hx=lambda h:[int(h[i:i+2],16) for i in(0,2,4)]
def volet(s,d='7f8a86p'):
    s=s or d;return s[:6],(s[6:] or 'p')
def elements(c,g,E,m):
    """éléments mis à plat : [type,x,z,l,h,couleur,style]"""
    V=g.get('V');M=g.get('M','e9e8e3');K=g.get('K','');L=m['L'];o=[]
    K0=K
    for k,q,r,kk in E:
        t=k[0];K=kk or K0
        if t in'of':
            col,st=volet(r[0] if r else V);x,z,w,h=q;x=min(max(x,.15),L-.15);w=min(w,2*min(x,L-x)+.1);o.append([t,x,z,w,h,col,st,K])
        elif t in'ng':o.append([t,*q,(r[0] if r else M)[:6],'',K])
        elif t=='r':o.append([t,*q,(r[0] if r else 'dcdcd8')[:6],'',K])
        elif t in'pqGAW':o.append([t,*q,(r[0] if r else '6a5a4a')[:6],'',K if t in'pqA' else ''])
        elif t in'SB':o.append([t,*q,(r[0] if r else 'c9c0b2')[:6],'',''])
        elif t=='T':o.append([t,q[0],q[1],q[2],.45,'b0674a','',''])
        elif t=='C':o.append([t,q[0],q[1],.82,.58,'dcdcd6','',''])
        elif t=='J':o.append([t,q[0],q[1],q[2],.4,'56743f','',''])
        elif t=='D':o.append([t,q[0],0,.09,0,'9a8f86','',''])
        elif t=='L':x0,x1=(q[2],q[3]) if len(q)>2 else(0,L);x0,x1=max(x0,0),min(x1,L);o.append([t,(x0+x1)/2,q[0],x1-x0,q[1]-q[0],(r[0] if r else 'c9b9a0')[:6],'p' if len(k)>1 else '',''])
        elif t=='O':o.append([t,q[0],q[1],q[2],q[2],'5a5048','',K])
        elif t=='H':o.append([t,q[0],q[1],q[2],q[2],'f4f1e8','',''])
        elif t=='M':o.append([t,*q,'c9c2b4','',''])
        elif t=='V':o.append([t,q[0],q[1],q[2],q[3],r[2],r[0].replace('_',' '),r[1],int(round(float(k[1:] or 1.3)*100))])
        elif t=='E':o.append([t,*q,(r[2] if len(r)>2 and len(r[2])==6 else 'efe9dc'),r[0].replace('_',' ') if r[0]!='-' else '',r[1] if len(r)>1 else '3a3a3a'])
    return o
# ---- règles pour les murs sans photo
VOLS=['7f9d8cp','6f86a0p','6b4a38p','a3b0a5p','dedcd4l','42566cp']
def regles(ib,im,m,b,rng):
    L=m['L'];H=float(np.median(m['haut'])-m['zsol']);pign=np.ptp(m['haut'])>.9;o=[];sous=lambda x,l:float(np.interp(np.linspace(x-l/2,x+l/2,9)/L,m['t'],m['haut']).min()-m['zsol'])          # haut du mur au-dessus d'une ouverture
    if not m['libre'] or H<1.9 or L<1.7 or b.get('ajout') is not None:return o          # volume ajouté : pas d'ouverture inventée
    rb=np.random.default_rng(ib*7+3);V=VOLS[rb.integers(len(VOLS))];grand=H>11.5
    if grand:H=float(np.percentile(m['haut'],85)-m['zsol'])
    nst=max(1,int(H/2.75+.2));hs=H/nst
    if grand:
        nb=max(1,int((L-.4)/3.3));bw=L/nb;bal=rb.random(200)>.38;solo=rb.random()<.5
        for k in range(nb):
            x=(k+.5)*bw;B=bal[(k+im*5)%200] and bw>2.4
            for s in range(nst):
                z=s*hs
                if z+2.5>sous(x,bw*.92 if B else 1.3):continue
                if B:
                    o.append(['n',x,z+.12,min(bw*.62,2.6),2.1,'e9e8e3','','']);
                    if s:o.append(['B',x,z+.02,bw*.92,1.15,'d9d2c6' if solo else 'cfc8bd','',''])
                else:o.append(['n',x,z+.95,1.2,1.2,'e9e8e3','',''])
        return o
    nb=max(1,int((L-.4)/2.9));bw=L/nb;ph=.42 if pign else .86;pc=rb.random()<.3
    for k in range(nb):
        x=(k+.5)*bw;ouvert=rng.random()<.72
        for s in range(nst):
            z=s*hs;r=rng.random();lim=np.interp(x/L,m['t'],m['haut'])-m['zsol']
            if s==0:
                if not pign and r<.30:o.append(['p',x,0,.95,2.12,['6b4a30','4d5f5a','8a8176','5a3a2a'][rng.integers(4)],'',''])
                elif not pign and r<.46 and bw>2.7:o.append(['G',x,0,2.3,2.15,['dcdad3','8a8d88','5f5147'][rng.integers(3)],'',''])
                elif r<(.8 if not pign else .35):o.append(['g' if r<.62 else 'n',x,1.05,.75,.95,'e9e8e3','',''])
                continue
            if r>ph or hs<2.1 or z+.86+1.3>lim-.25:continue
            col,st=volet(V);o.append(['o' if ouvert and bw>1.95 else 'f',x,z+.86,.9,1.3,col,st,''])
    return o
def tout(ECH=None):
    R=lire();rng=np.random.default_rng(11);out=[]
    for ib,b in enumerate(F.BAT):
        for im,m in enumerate(b['murs']):
            c=(ib,im);lu=c in R
            if lu:e=elements(c,*R[c],m)
            else:e=regles(ib,im,m,b,rng)
            if e:out.append((c,lu,e))
    return R,out
RAYE={'d9d4c8','cfc8b8','c4713f','d8cdb8'};BETON={'cbbcae','d3cabb','d9d2c6','c9c6be','e6dcc0','cdb89c','cfc8bd','cbb898'}
def modele(EL,CMUR,BAT,PH=()):
    """facades.json (palette, textes, murs) et bandes peintes prêtes pour l'export. PH : murs qui ont une photo, dont le volume s'efface devant elle"""
    pal=['e9e8e3'];ip={'e9e8e3':0}
    def p(h):
        if h not in ip:ip[h]=len(pal);pal.append(h)
        return ip[h]
    H=lambda bgr:'%02x%02x%02x'%tuple(int(np.clip(round(float(v)),0,255)) for v in bgr[::-1]);murs=[];B=dict(p=[],u=[],a=[],c=[],i=[],h=[],n=0)
    for c,lu,E in EL:
        m=BAT[c[0]]['murs'][c[1]];L=float(m['L']);u=(m['c']-m['a'])/np.hypot(*(m['c']-m['a']));top=lambda x:float(np.interp(np.clip(x/L,0,1),m['t'],m['haut'])-m['zsol']);bandes=[e for e in E if e[0]=='L'];out=[]
        for e in E:
            t,x,z,l,h,col,st,K=e[:8];mi=e[8] if len(e)>8 else -1
            if t=='L':
                xs=sorted({x-l/2,x+l/2,*[float(q*L) for q in m['t'] if x-l/2<q*L<x+l/2]});cc=[int(col[i:i+2],16) for i in(0,2,4)];sd=(c[0]*37+c[1]*11)%97;hm=float(np.median(m['haut'])-m['zsol']);bas=min(z,-.3) if z<=-.9 else z
                for k,q in enumerate(xs):
                    tp=top(q);z1=min(z+h,tp);z0=min(bas,z1)
                    for zz in(z0,z1):
                        w=m['a']+u*q+m['n']*(.03 if st=='p' else .02);B['p'].append((w[0],w[1],m['zsol']+zz));B['u'].append((q,zz));B['a'].append((L,hm,sd,(10 if st=='p' else 0)+40));B['c'].append((*cc,0 if c in PH else 255));B['h'].append(max(0,tp-zz))
                    if k<len(xs)-1:o=B['n']+2*k;B['i']+=[o,o+2,o+3,o,o+3,o+1]
                B['n']+=2*len(xs);continue
            if t!='V' and t in'ofngrpqGAWO':
                tp=min(top(x-l/2),top(x),top(x+l/2))-.10
                if z+h>tp:h=tp-z
                if h<.35:continue
                for b in bandes:
                    if b[1]-b[3]/2<=x<=b[1]+b[3]/2 and b[2]<=z+h*.5<=b[2]+b[4]:mi=p(b[5])
            if t=='B' and z>top(x)-.4:continue
            if t=='D':h=max(0.,top(x)-.12)
            if t=='S' and col in RAYE:st='r'
            if t=='B' and col in BETON and h>.35:st='b'
            ki=p(K) if K else -1;q=[t,round(x*100),round(z*100),round(l*100),round(h*100),p(col),st,ki,mi]
            while q and q[-1] in(-1,'') :q.pop()
            if len(q)<6:q+= [0]*(6-len(q))
            out.append(q)
        if out:murs.append([c[0],int(lu),round(float(m['a'][0]),2),round(float(m['a'][1]),2),round(float(u[0]),4),round(float(u[1]),4),round(float(m['zsol']),2),round(L,2),p(H(CMUR[c])),out]+[1]*(c in PH))
    return dict(pal=pal,murs=murs),B
if __name__=='__main__':
    R,o=tout();import collections
    print('murs relevés',len(R),'murs avec éléments',len(o),'dont relevés',sum(l for _,l,_ in o));n=collections.Counter(e[0] for _,l,E in o for e in E);print(n,sum(n.values()));n=collections.Counter(e[0] for _,l,E in o if l for e in E);print('relevés :',n,sum(n.values()))
    manq=[c for c in R if c[0]>=len(F.BAT) or c[1]>=len(F.BAT[c[0]]['murs'])];print('clés inconnues',manq)
    # contrôle : éléments qui sortent du mur
    for c,(g,E) in R.items():
        m=F.BAT[c[0]]['murs'][c[1]]
        for k,q,r,kk in E:
            if k[0] in'ofngrpqGAW' and (q[0]-q[2]/2<-.35 or q[0]+q[2]/2>m['L']+.35):print('déborde',c,k,q,'L',round(m['L'],1))
            if k[0] in'ofngrpqGAW':
                h=np.interp(np.clip(q[0]/m['L'],0,1),m['t'],m['haut'])-m['zsol']
                if q[1]+q[3]>h+.15:print('trop haut',c,k,q,'haut %.1f'%h)
