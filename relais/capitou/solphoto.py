"""Sol vu par les photos 360° : chaque point du sol prend la photo la plus proche qui le voit."""
import numpy as np,cv2,json,facades as F,pose as Q
from scipy import ndimage as nd
X0,X1,Y0,Y1=-150.,70.,-100.,130.;PPM=20
w,h=int((X1-X0)*PPM),int((Y1-Y0)*PPM)
def valide(u,v):
    """hors casque, gilet et logo (repère image 0..1)"""
    return (v<.70)&~((u>.68)&(v>.665))&~((u<.09)&(v>.69))
if __name__=='__main__':
    best=np.full((h,w),99.,'f4');out=np.zeros((h,w,3),'f4');wt=np.zeros((h,w),'f4')
    for k,o in enumerate(F.O):
        cx,cy,cz=F.C[k]
        if not(X0-6<cx<X1+6 and Y0-6<cy<Y1+6):continue
        r=7.;i0,i1=int(max(0,(Y1-cy-r)*PPM)),int(min(h,(Y1-cy+r)*PPM));j0,j1=int(max(0,(cx-r-X0)*PPM)),int(min(w,(cx+r-X0)*PPM))
        if i1<=i0 or j1<=j0:continue
        x=X0+(np.arange(j0,j1)+.5)/PPM;y=Y1-(np.arange(i0,i1)+.5)/PPM;GX,GY=np.meshgrid(x,y);GZ=nd.map_coordinates(Q.mnt,[(240-GY)/.5-.5,(GX+240)/.5-.5],order=1,mode='nearest')
        im=cv2.imread(f"sd/{o['id']}.jpg");q,v,u=F.redresse(im,k,np.stack([GX,GY,GZ],-1));d=np.hypot(GX-cx,GY-cy);ok=valide(u%1,v)&(d<r)&(d>1.0);c=d+(1-F.QUAL[k])*2.2
        W=np.where(ok,np.exp(-(c/1.6)**2*1.2)+1e-6,0).astype('f4');s=np.s_[i0:i1,j0:j1];out[s]+=q*W[...,None];wt[s]+=W;best[s]=np.where(ok&(c<best[s]),c,best[s])
    m=wt>0;out[m]/=wt[m][:,None];cv2.imwrite('data/sol_photo.png',out.clip(0,255).astype('u1'));np.save('data/sol_best.npy',best);print('part couverte %.2f'%m.mean())
    cv2.imwrite('controle/s.jpg',cv2.resize(out.clip(0,255).astype('u1'),(1760,1840),interpolation=cv2.INTER_AREA))
