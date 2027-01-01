"""Photo aérienne sans ses ombres : les ombres sont situées par le relief LiDAR et la hauteur du soleil, précisées sur l'image, puis éclaircies teinte par teinte."""
import numpy as np,cv2,pickle,shapely
from scipy import ndimage as nd
N=4400;P=10.;R=220.
def portee(mns,az,el,pas=.5):
    """ombre portée du relief : hauteur du bord d'ombre au-dessus de chaque case (positif = à l'ombre)"""
    t=np.tan(np.radians(el));dx,dy=np.sin(np.radians(az)),np.cos(np.radians(az));H,W=mns.shape;m=np.full((H,W),-99.,'f4')
    for k in np.arange(1.,90.,1.):
        M=np.array([[1,0,-dx*k],[0,1,dy*k]],'f4');q=cv2.warpAffine(mns,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE);m=np.maximum(m,q-k*pas*t-mns)
    return m
if __name__=='__main__':
    T=cv2.resize(cv2.imread('data/thr_440.png'),(N,N),interpolation=cv2.INTER_AREA);mns=np.load('data/mns.npy').astype('f4');L=cv2.cvtColor(T.astype('f4')/255,cv2.COLOR_BGR2LAB)[...,0];l=cv2.resize(L,(880,880),interpolation=cv2.INTER_AREA);best=(-9,)
    # soleil : la direction qui rend l'ombre calculée la plus sombre sur l'image
    for az in range(170,226,4):
        for el in range(28,58,3):
            m=portee(mns[::2,::2],az,el,1.)[20:460,20:460];m=cv2.resize(m,(880,880));o=m>.8;c=m<-.6;s=float(l[c].mean()-l[o].mean()) if o.sum()>5e3 else -9;v=s*np.sqrt(o.mean()*c.mean())
            if v>best[0]:best=(v,az,el,s)
    # relief sans les arbres, nus sur la photo : bâtiments seuls
    B=np.zeros((960,960),'u1');BAT=pickle.load(open('data/bati_3d.pkl','rb'))
    for b in BAT:
        e=np.array(b['contour'].exterior.coords);cv2.fillPoly(B,[np.stack([(e[:,0]+240)*2-.5,(240-e[:,1])*2-.5],1).round().astype('i4')],1)
    mnt=np.load('data/mnt.npy').astype('f4');mns=np.where(cv2.dilate(B,np.ones((3,3)))>0,mns,mnt)
    print('soleil azimut %d hauteur %d écart de clarté %.1f'%best[1:]);_,az,el,_=best;m=portee(mns,az,el)[40:920,40:920];m=cv2.resize(m,(N,N),interpolation=cv2.INTER_LINEAR);np.save('data/ombre_portee.npy',m.astype('f2'))
    # sur l'image, une ombre se reconnaît à deux choses : plus sombre que ses voisines éclairées, et nettement plus bleue (elle ne reçoit que le ciel)
    lin=lambda a:np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4);I=lin(T.astype('f4')/255)+.002;F=cv2.GaussianBlur(np.log(I),(0,0),1.3);g=F@np.array([.12,.58,.30],'f4');rb=F[...,2]-F[...,0];k=(0,0)
    G0,Q0=np.percentile(g[m<-1.],60),float(np.median(rb[m<-1.]));cl=((m<-.8)&(g>G0-1.)).astype('f4')
    def loc(a,w,sg,defaut):d=cv2.GaussianBlur(w,k,sg*P);return np.where(d>.04,cv2.GaussianBlur(a*w,k,sg*P)/np.maximum(d,1e-3),defaut)
    gl=np.minimum(loc(g,cl,5.,G0),G0+.4);ql=loc(rb,cl,5.,Q0);S1=1/(1+np.exp(((rb-ql)+.40)/.09))*1/(1+np.exp((g-gl+.75)/.13));bat=1/(1+np.exp(-m/.3));S2=bat*1/(1+np.exp((g-gl+.75)/.13))*1/(1+np.exp(((rb-ql)+.22)/.07));s=np.maximum(S1,S2)
    s=nd.binary_opening(s>.5,np.ones((3,3)))*s;s=cv2.GaussianBlur(s.astype('f4'),k,.9)
    K=[];w1,w2=((s<.02)&(m<-.8)).astype('f4'),((s>.98)&(m>.5)).astype('f4')
    for c in range(3):
        d1,d2=cv2.GaussianBlur(w1,k,10),cv2.GaussianBlur(w2,k,10);q=(d1>.2)&(d2>.2);r=(cv2.GaussianBlur(F[...,c]*w1,k,10)/np.maximum(d1,1e-3)-cv2.GaussianBlur(F[...,c]*w2,k,10)/np.maximum(d2,1e-3))[q];K.append(float(np.exp(np.median(r))))
    print('rapport clair/ombre B %.2f V %.2f R %.2f'%tuple(K),'part à l\'ombre %.2f'%(s>.5).mean());K=np.array(K,'f4')
    # au bord, une part du soleil arrive : le gain suit la part reçue, sinon le bord vire à l'orange
    J=I/((s[...,None]/K)+(1-s[...,None]));J=np.minimum(J,1);out=np.where(J<=.0031308,J*12.92,1.055*np.maximum(J,1e-6)**(1/2.4)-.055);out=(out*255).clip(0,255).astype('u1')
    li=cv2.bilateralFilter(cv2.medianBlur(out,5),9,30,4);out=np.where(s[...,None]>.35,li,out);cv2.imwrite('data/thr_clair.png',out);cv2.imwrite('data/thr_ombre.png',(s*255).astype('u1'))
