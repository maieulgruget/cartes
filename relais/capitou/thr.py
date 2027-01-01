"""Ortho THR des Alpes-Maritimes (Région Sud, 5 cm, prises de vue 2024) sur le secteur : 444 m de côté, un seul fichier."""
import numpy as np,cv2,urllib.request,urllib.parse,time
from concurrent.futures import ThreadPoolExecutor
CX,CY,R,PAS,T=1018259.75,6280820.25,222.,.05,2220;N=int(2*R/PAS)
def carreau(a):
    i,j=a;x0,y1=CX-R+i*PAS,CY+R-j*PAS;q=dict(SERVICE='WMS',VERSION='1.3.0',REQUEST='GetMap',LAYERS='d06',STYLES='',CRS='EPSG:2154',BBOX=f'{x0},{y1-T*PAS},{x0+T*PAS},{y1}',WIDTH=T,HEIGHT=T,FORMAT='image/png')
    for k in range(4):
        try:
            b=urllib.request.urlopen(urllib.request.Request('https://imageries.datasud.fr/orthothr?'+urllib.parse.urlencode(q),headers={'User-Agent':'maquette-capitou/1.0'}),timeout=180).read();im=cv2.imdecode(np.frombuffer(b,'u1'),1);assert im is not None,b[:200];return i,j,im
        except Exception as e:err=e;time.sleep(3)
    raise err
out=np.zeros((N,N,3),'u1')
with ThreadPoolExecutor(3) as ex:
    for i,j,im in ex.map(carreau,[(i,j) for j in range(0,N,T) for i in range(0,N,T)]):out[j:j+T,i:i+T]=im
cv2.imwrite('data/thr.png',out);print('ortho THR',out.shape,'moyenne %.0f'%out.mean())
