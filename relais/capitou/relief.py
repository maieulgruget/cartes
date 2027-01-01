"""Relief et photo du secteur : MNT, MNS LiDAR HD (0,5 m) et BD ORTHO, depuis la Géoplateforme."""
import numpy as np,urllib.request,urllib.parse,time,cv2
CX,CY=1018259.75,6280820.25      # centre du secteur, choisi pour que ses mailles de 50 cm soient celles de l'IGN : sinon le relief est lu entre deux mailles, et tout se décale de 25 cm
def req(q):
    for k in range(4):
        try:return urllib.request.urlopen(urllib.request.Request('https://data.geopf.fr/wms-r/wms?'+urllib.parse.urlencode(q),headers={'User-Agent':'maquette-capitou/1.0'}),timeout=120).read()
        except Exception as e:err=e;time.sleep(2)
    raise err
def grille(couche,x0,y0,x1,y1,pas):
    w,h=int(round((x1-x0)/pas)),int(round((y1-y0)/pas))
    b=req(dict(SERVICE='WMS',VERSION='1.3.0',REQUEST='GetMap',LAYERS=couche,STYLES='',CRS='EPSG:2154',BBOX=f'{x0},{y0},{x1},{y1}',WIDTH=w,HEIGHT=h,FORMAT='image/x-bil;bits=32'))
    a=np.frombuffer(b,'<f4');assert a.size==w*h,(couche,len(b),b[:300]);return a.reshape(h,w).copy()
def photo(couche,x0,y0,x1,y1,pas,fmt='image/jpeg'):
    w,h=int(round((x1-x0)/pas)),int(round((y1-y0)/pas));out=np.zeros((h,w,3),'u1')
    for i in range(0,w,2048):
        for j in range(0,h,2048):
            ww,hh=min(2048,w-i),min(2048,h-j);b=req(dict(SERVICE='WMS',VERSION='1.3.0',REQUEST='GetMap',LAYERS=couche,STYLES='',CRS='EPSG:2154',BBOX=f'{x0+i*pas},{y1-(j+hh)*pas},{x0+(i+ww)*pas},{y1-j*pas}',WIDTH=ww,HEIGHT=hh,FORMAT=fmt))
            im=cv2.imdecode(np.frombuffer(b,'u1'),1);assert im is not None,b[:300];out[j:j+hh,i:i+ww]=im
    return out
if __name__=='__main__':
    R=240
    for n,c in dict(mnt_ign='IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93',mns='IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93').items():
        a=grille(c,CX-R,CY-R,CX+R,CY+R,.5);np.save(f'data/{n}.npy',a);print(n,a.shape,a[a>-50].min(),a.max(),(a<-50).sum())
    a=grille('IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93',CX-1500,CY-1500,CX+1500,CY+1500,5);np.save('data/mnt_loin.npy',a);print('loin',a.min(),a.max(),(a<-50).sum())
    for n,r,p in[('ortho',240,.2),('ortho_loin',1500,1.)]:
        im=photo('ORTHOIMAGERY.ORTHOPHOTOS',CX-r,CY-r,CX+r,CY+r,p);cv2.imwrite(f'data/{n}.jpg',im);print(n,im.shape)
    try:
        im=photo('THR.ORTHOIMAGERY.ORTHOPHOTOS',CX-240,CY-240,CX+240,CY+240,.05*2);cv2.imwrite('data/thr.jpg',im);print('thr',im.shape,im.mean())
    except Exception as e:print('thr',str(e)[:300])
