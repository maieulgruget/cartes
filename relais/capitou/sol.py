"""Sol dessiné : chaussées, trottoirs, place, jardins. Limites lues sur la mosaïque des photos de rue ; ailleurs, BD TOPO et cadastre."""
import numpy as np,json,pickle,os,shapely
from shapely.geometry import Polygon,LineString,shape,box,Point
from shapely import affinity
from scipy import ndimage as nd
from scipy.spatial import Delaunay
from wfs import wfs
CX,CY=1018260.,6280820.;R=218.;SECT=box(-R,-R,R,R)
mnt=np.load('data/mnt.npy');BAT=pickle.load(open('data/bati_3d.pkl','rb'))
if not os.path.exists('data/parcelles.json'):json.dump(wfs('CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle',f"BBOX(geom,{CX-R},{CY-R},{CX+R},{CY+R},'EPSG:2154')"),open('data/parcelles.json','w'))
loc=lambda g:affinity.translate(shapely.force_2d(shape(g)),-CX,-CY)
PAR=shapely.make_valid(shapely.unary_union([shapely.make_valid(loc(f['geometry'])) for f in json.load(open('data/parcelles.json'))]))
BATU=shapely.unary_union([b['pol'] for b in BAT])
def bande(P,w=None):
    """axe (x,y[,largeur]) -> surface"""
    P=np.array(P,float);L=[]
    for a,b in zip(P[:-1],P[1:]):L.append(shapely.unary_union([Point(a[:2]).buffer((a[2] if w is None else w)/2),Point(b[:2]).buffer((b[2] if w is None else w)/2)]).convex_hull)
    return shapely.unary_union(L)
# Rue principale : bordures relevées sur la mosaïque des photos de décembre 2026, calées sur le pied des potelets (la bordure est à 50 cm devant eux).
PAVE=[Polygon([(-53.6,131),(-53.2,118),(-53,108),(-53.2,101),(-53.5,97.5),(-53.8,96.2),(-54.5,94.9),(-55.5,93.9),(-56.6,93.4),(-58.6,93.2),(-60,91.5),(-58.8,89.8),(-57.5,89.45),(-56.4,88.9),(-55.85,88.1),(-55.78,87),(-55.9,85.8),(-56.2,84.9),(-56.45,83.6),(-56.75,82),(-57.15,80.3),(-57.5,78.9),(-57.85,77.8),(-58.3,76.3),(-59,75.4),(-59.9,75),(-61.8,75),(-64.6,75.9),(-64.6,73.3),(-61,72.3),(-59.87,71.74),(-59.4,71.1),(-59.45,70),(-59.75,68.5),(-60.15,67.1),(-60.5,65.6),(-60.95,63.7),(-61.3,62.3),(-61.65,60.9),(-62,59.35),(-62.4,58.5),(-63.1,57.95),(-65.5,57.6),(-66.2,55.4),(-66.4,53.5),(-67.2,51.4),(-68.3,49.1),(-68.8,47.2),(-69.15,44.9),(-69.5,43.3),(-69.65,41.95),(-70.1,41.35),(-70.9,41),(-72.4,41.4),(-72.4,38.2),(-71.4,38.05),(-70.6,37.4),(-71,36.8),(-71.5,35.8),(-71.8,34.2),(-72.15,32.2),(-72.5,30.4),(-72.95,28.3),(-73.6,26.4),(-74,25),(-74.6,23.5),(-76.4,23.6),(-76.4,20.3),(-75.75,19.4),(-75.8,18),(-76.2,16.1),(-76.7,14.25),(-77.3,12.4),(-77.95,10.5),(-78.55,8.6),(-79.2,6.75),(-79.8,4.9),(-80.4,3),(-80.75,1.4),(-80.9,-2),(-82.5,-9),(-86,-13),(-79,-17),(-76,-9),(-74.2,-4),(-73.15,-.3),(-72.45,1.5),(-71.6,3.2),(-70.7,4.3),(-70.6,9.6),(-69.35,11.4),(-69.9,12.2),(-70.3,13.3),(-70.4,14.9),(-70.2,16.75),(-69.75,18.6),(-69.55,20.2),(-69.1,22.1),(-68.5,24),(-68,25.9),(-67.5,27.7),(-67.05,29.95),(-66.4,31.6),(-66.05,33.4),(-65.65,35.6),(-65.05,37.3),(-64.6,39.2),(-64.3,41.3),(-63.55,43.7),(-62.95,45.6),(-62.05,47.4),(-61.15,48.9),(-60,50.4),(-58.7,51.85),(-56.1,54.5),(-54,56.15),(-52.75,56.95),(-51.35,57.85),(-49.7,58.5),(-47.96,59.05),(-46.3,59.4),(-44.6,59.6),(-42.75,59.65),(-40.7,59.6),(-39.1,59.4),(-37.5,59),(-36.7,58.7),(-36.2,62.4),(-38.3,63.2),(-40.25,63.75),(-41.1,63.95),(-42.65,64.3),(-44.6,64.85),(-46.1,65.25),(-47.5,65.7),(-48.5,66.1),(-49,66.75),(-49.5,67.6),(-50.3,68.75),(-51.15,70),(-51.7,71),(-52.1,72.3),(-52.3,73.6),(-52.3,74.9),(-51.95,76.8),(-51.55,78.5),(-51.1,80.45),(-50.7,82.4),(-50.2,84.4),(-49.7,86.4),(-49.3,88.35),(-48.95,90.3),(-48.7,92),(-47.6,94.5),(-46.2,102),(-46.4,110),(-47.2,120),(-47.8,131)]),
 bande([(-55,91.4),(-70,94),(-80,96.2),(-90,98.6),(-100,102.2),(-106,104),(-111.5,100.5),(-117,94)],3.5),bande([(-60,73.62,2.55),(-64.6,74.6,2.55),(-70,76.4,3.2),(-78,78.4,3.3),(-88,80.5,3.3),(-96,81.5,3.3)]),bande([(-66,56.6),(-72,58.7),(-80,61.6),(-90,63.3),(-101,65.8)],3.6),bande([(-70,39.6),(-75,40.6),(-80,42.2),(-90,45.3)],3.4),bande([(-75,21.9),(-80,22.6),(-90,26.5),(-100,29),(-110,29.7),(-119,27.5)],4.2),bande([(-94,85),(-100,77),(-104,67),(-108,58)],5.5),bande([(-9.5,-30.85),(-14,-30.9),(-30,-31.4),(-48,-31.9),(-63,-32.8)],3.6),bande([(-42,-64.5),(-50,-60.3),(-60,-57.6),(-73,-57)],4)]
ENR=[Polygon([(-36.2,62.4),(-35.9,63.7),(-35.6,65),(-34.6,65.5),(-31,64.6),(-24,62.6),(-14.7,58.7),(-12.6,57.6),(-12.5,55.7),(-9.5,54.9),(-6.85,53.9),(-4.2,52.9),(-1.6,52.1),(1.05,51.2),(3.15,50.4),(4.9,49.8),(6,48.2),(7.4,47.75),(9.5,47.8),(10.9,48.1),(11.6,49.3),(12.2,51.5),(15,55),(18,49),(16.5,45),(15.5,39.4),(8.8,39.6),(8.4,41.2),(8.15,42.5),(7.6,43.7),(6.3,44.7),(4.7,45.45),(2.9,46.1),(-3,47.4),(-12,50),(-20,53),(-30,55.2),(-34.4,55.9),(-36.1,56.6),(-36.7,58.7)]),
 Polygon([(8.8,41),(8.8,38.3),(8.55,36.7),(7.8,34),(5.9,30),(3.9,20),(2.4,12),(1.95,9),(1.05,6),(0,2.3),(-.8,-1),(-1.05,-2.3),(-1.35,-3.5),(-1.85,-5.4),(-2,-7.1),(-2.9,-8.6),(-4.5,-9.45),(-6,-8.8),(-9,-14),(-8.3,-17),(-7.6,-20),(-7.2,-23),(-6.95,-26.4),(-7.1,-27.1),(-7.6,-27.9),(-8.6,-28.45),(-9.9,-28.95),(-9.9,-32.7),(-9.5,-32.86),(-8.8,-33.3),(-8.5,-34.05),(-8.6,-35.5),(-8.8,-36.4),(-9.5,-38.6),(-10.1,-42),(-12.4,-50),(-14,-60),(-17,-75),(-11,-75),(-7.5,-60),(-5.2,-50),(-3.7,-42),(-3,-39),(-2.5,-37.6),(-1.9,-35.7),(-1.55,-34.5),(-.95,-33.6),(.24,-32.7),(.95,-32.15),(1.9,-31.8),(1.9,-26.8),(1.2,-25.95),(.7,-25.1),(.6,-22.4),(.95,-20),(2.8,-15.6),(4,-10.9),(4.6,-8.3),(5.2,-5),(5.75,-3),(6.3,-1),(7.2,4.1),(8.3,8),(11,18),(12.9,28),(14.2,34),(15.3,38.3),(16.5,45),(12,44)]),
 bande([(-71,7),(-60,6.6),(-45,7.4),(-30,8.4),(-20,9.2),(-14.5,8),(-11.5,3),(-9.5,-5),(-7,-11)],5.6),bande([(1.5,-29.7,4.4),(5,-29.85,4.1),(8,-30,4.2),(18,-31.6,5.2),(45,-35,6.2),(90,-38,6.2)]),Polygon([(-131,74),(-117.5,74),(-117.5,50),(-116.5,34),(-119,25),(-124,18),(-134,14),(-133,40)])]
# placette refaite devant les maisons : pavage neuf jusqu'aux façades
PLACETTE=Polygon([(-52.6,72),(-49.5,87),(-48.4,93.5),(-46.8,99),(-43.8,99),(-43.5,86),(-29.5,86),(-28.5,65),(-34.5,65.3),(-40,63.5),(-50,67)])
PLACE=Polygon([(-58.5,28),(-58,43.5),(-53,49.5),(-45,53.5),(-36,54.5),(-26,50),(-18.5,43),(-16.8,30),(-17.3,19),(-22,14.4),(-40,13),(-50,13),(-57,20)]).buffer(1.5).buffer(-1.5)
if __name__=='__main__':
    # autres rues : l'axe et la largeur de la BD TOPO disent où chercher, la photo aérienne donne les bords
    import classes as CL
    lues=shapely.unary_union(PAVE+ENR);autres=[]
    for r in json.load(open('data/routes_commune.json')):
        p=r['properties']
        if p['nature'] in('Sentier','Chemin','Escalier','Bac ou liaison maritime'):continue
        g=loc(r['geometry'])
        if g.intersects(SECT):autres.append(g.buffer(max(3.2,min(p.get('largeur_de_chaussee') or 4.,9))/2,cap_style='round'))
    bruit=BATU.buffer(.4);autres=shapely.unary_union(autres).difference(lues.buffer(5).intersection(CL.REFAIT)).intersection(SECT);autres=shapely.unary_union([g for g in shapely.get_parts(autres) if g.area>40]).difference(Polygon([(-49.5,94),(-49.5,66),(-16,58),(-14,84),(-30,93)]))
    pave=shapely.unary_union(PAVE).difference(bruit);autres=CL.chaussees(autres,lues,BATU).difference(shapely.unary_union([PLACE.buffer(2),PLACETTE]))
    # raccord entre rues relevées à l'œil et rues lues sur la photo aérienne
    tout=shapely.unary_union([autres,lues]);rac=tout.buffer(1.6).buffer(-1.6).difference(tout);rac=shapely.unary_union([g for g in shapely.get_parts(rac) if g.area<160 and g.distance(autres)<.1 and g.distance(lues)<.1])
    enr=shapely.unary_union([*ENR,autres,rac]).buffer(.02).difference(pave).difference(bruit).intersection(SECT);enr=shapely.unary_union([g for g in shapely.get_parts(enr) if g.area>4]);ch=shapely.unary_union([pave,enr])
    pub=SECT.difference(PAR.buffer(-.05)).difference(BATU);place=PLACE.difference(ch).difference(BATU)
    tro=shapely.unary_union([pub,ch.buffer(1.6),PLACE.buffer(5),PLACETTE]).difference(ch).difference(place).difference(BATU.buffer(.02));tro=tro.intersection(shapely.unary_union([ch.buffer(9),PLACE.buffer(9),PLACETTE])).buffer(-.15).buffer(.15)
    jard=SECT.difference(shapely.unary_union([ch,tro,place,BATU]));sous=jard.buffer(.35).difference(shapely.unary_union([ch.buffer(.02),BATU]))
    nd_=lambda x,y,g:nd.map_coordinates(g,[(240-np.asarray(y))/.5-.5,(np.asarray(x)+240)/.5-.5],order=1,mode='nearest');lis=nd.gaussian_filter(mnt,1.6)
    def maille(G,dens,bord,dz):
        V,F=[],[];n0=0
        for g in shapely.get_parts(G):
            if g.geom_type!='Polygon' or g.area<.4:continue
            g=shapely.segmentize(g.simplify(.04),bord);p=[np.array(r.coords)[:-1] for r in [g.exterior,*g.interiors]];b=np.concatenate(p);x0,y0,x1,y1=g.bounds;q=np.stack(np.meshgrid(np.arange(np.floor(x0/dens)*dens,x1,dens),np.arange(np.floor(y0/dens)*dens,y1,dens)),-1).reshape(-1,2);gi=g.buffer(-bord*.45);q=q[shapely.contains_xy(gi,q[:,0],q[:,1])] if gi.area>0 else q[:0];P=np.r_[b,q]
            if len(P)<3:continue
            T=Delaunay(P).simplices;c=P[T].mean(1);T=T[shapely.contains_xy(g.buffer(.003),c[:,0],c[:,1])];u,w=P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]];ar=u[:,0]*w[:,1]-u[:,1]*w[:,0];T=np.where(ar[:,None]<0,T[:,::-1],T)[np.abs(ar)>1e-5];V.append(np.c_[P,nd_(P[:,0],P[:,1],lis)+dz]);F.append(T+n0);n0+=len(P)
        return np.concatenate(V).astype('f4'),np.concatenate(F).astype('u4')
    M=dict(pave=maille(pave,1.6,.8,.0),enrobe=maille(enr,2.,1.,.0),trottoir=maille(tro,1.6,.8,.13),place=maille(place.buffer(.3).difference(shapely.unary_union([ch.buffer(.02),BATU])),2.,1.,.121),jardin=maille(sous,2.5,1.4,.112))
    # bordures : là où la chaussée touche un trottoir
    S=[];tb=tro.buffer(.05)
    for g in shapely.get_parts(ch):
        for r in [g.exterior,*g.interiors]:
            c=np.array(shapely.segmentize(r.simplify(.05),.7).coords)[:,:2];ccw=r.is_ccw
            for a,b in zip(c[:-1],c[1:]):
                L=np.hypot(*(b-a))
                if L<.05:continue
                n=np.array([b[1]-a[1],a[0]-b[0]])/L;n=n if ccw else -n
                if r is not g.exterior and 0:n=-n
                m=(a+b)/2
                if ch.contains(Point(m+n*.12)):n=-n
                if tb.contains(Point(m+n*.2)):S.append((a,b,n))
    V=[];F=[];NV={}
    for a,b,n in S:
        for q in(a,b):NV.setdefault((round(q[0],2),round(q[1],2)),[]).append(n)
    for a,b,n in S:
        k=len(V);za,zb=nd_([a[0]],[a[1]],lis)[0],nd_([b[0]],[b[1]],lis)[0];ea,eb=[(lambda s:s/max(np.linalg.norm(s),1e-6)*.17/max(.6,float((s/max(np.linalg.norm(s),1e-6))@n)))(np.sum(NV[(round(q[0],2),round(q[1],2))],0)) for q in(a,b)]
        V+=[(*a,za-.02),(*b,zb-.02),(*b,zb+.145),(*a,za+.145),(*(b+eb),zb+.145),(*(a+ea),za+.145)];F+=[(k,k+1,k+2),(k,k+2,k+3),(k+3,k+2,k+4),(k+3,k+4,k+5)]
    M['bordure']=(np.array(V,'f4'),np.array(F,'u4'))
    # passages piétons : x0,x1,y0,y1, sens des bandes, couleur
    Z=[(-57.4,-52.1,76.9,80.2,'y','b'),(-58.7,-55.9,89.9,93,'x','b'),(-69.4,-64.4,41.6,44.6,'y','b'),(-70.9,-67.4,4.8,9.6,'x','b'),(-78,-72.4,-.4,3.3,'y','b'),(-41.5,-38.4,59.8,63.6,'x','b'),(-18,-15.4,6.8,12.2,'x','j'),(-.9,5.5,-5.2,-2.4,'y','j'),(-12,-9.55,-32.6,-29.2,'x','j'),(3.45,6.6,-31.8,-27.8,'x','b'),(7.4,10.3,41.6,47.6,'x','j')]
    V=[];F=[];K=[]
    for x0,x1,y0,y1,s,c in Z:
        a0,a1=(x0,x1) if s=='y' else (y0,y1);t=a0+.25
        while t+.5<=a1+.05:
            q=[(t,y0),(t+.5,y0),(t+.5,y1),(t,y1)] if s=='y' else [(x0,t),(x1,t),(x1,t+.5),(x0,t+.5)];k=len(V);n=5
            for i in range(n):
                f=i/(n-1);A=np.array(q[0])*(1-f)+np.array(q[3])*f if s=='y' else np.array(q[0])*(1-f)+np.array(q[1])*f;B=np.array(q[1])*(1-f)+np.array(q[2])*f if s=='y' else np.array(q[3])*(1-f)+np.array(q[2])*f
                for p in(A,B):V.append((*p,float(nd_([p[0]],[p[1]],lis)[0])+.022));K.append(c)
            for i in range(n-1):
                e=k+2*i;t1=(e,e+1,e+3);t2=(e,e+3,e+2);F+=[t1,t2] if s=='y' else [t1[::-1],t2[::-1]]
            t+=1.
    M['passages']=(np.array(V,'f4'),np.array(F,'u4'));M['passages_c']=np.array([c=='j' for c in K],'u1')
    pickle.dump(dict(M=M,geo=dict(pave=pave,enrobe=enr,trottoir=tro,place=place,jardin=jard,chaussee=ch),lis=lis),open('data/sol.pkl','wb'))
    print({k:(len(v[0]),len(v[1])) for k,v in M.items() if isinstance(v,tuple)});import cv2
    im=np.full((1744,1744,3),30,'u1');f=lambda g,c:[cv2.fillPoly(im,[(np.c_[np.array(p.exterior.coords)[:,0]+R,R-np.array(p.exterior.coords)[:,1]]*4).astype('i4')]+[(np.c_[np.array(r.coords)[:,0]+R,R-np.array(r.coords)[:,1]]*4).astype('i4') for r in p.interiors],c) for p in shapely.get_parts(g) if p.geom_type=='Polygon']
    f(jard,(70,110,80));f(tro,(190,195,200));f(place,(140,190,215));f(pave,(80,90,110));f(enr,(75,70,70));f(BATU,(90,120,200))
    for a,b,n in S:cv2.line(im,(int((a[0]+R)*4),int((R-a[1])*4)),(int((b[0]+R)*4),int((R-b[1])*4)),(255,255,255),1)
    cv2.imwrite('controle/sol.jpg',im)
