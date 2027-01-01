"""Calage retenu des photos de rue : position, direction et inclinaison de chacune, et distance vraie de chaque façade.

  python3 calage.py          remet dans le dossier de travail le calage sur lequel releve.txt a été lu (calage.json.gz)
  python3 calage.py garde    remplace calage.json.gz par le calage du dossier de travail, après un nouveau calcul (pose, pose2, ajuste2, resection, facades, hd, profondeur)

Un nouveau calcul ne redonne pas exactement le même résultat : il faut alors revoir à l'œil releve.txt et les façades montrées en photo."""
import gzip,json,os,pickle,sys,numpy as np
F=os.path.join(os.path.dirname(os.path.abspath(__file__)),'calage.json.gz');cle=lambda m:(round(m['a'][0],2),round(m['a'][1],2),round(m['n'][0],3))
if __name__=='__main__':
    B=pickle.load(open('data/bati_3d.pkl','rb'))
    if sys.argv[1:]==['garde']:
        ID,P,DEG,HZ,DEC,ME,QE=pickle.load(open('data/poses_fin.pkl','rb'));sur=lambda k:(np.isfinite(ME[k]) and ME[k]<.3 and QE[k]>=.5 and HZ[k,0]<1.6) or (not np.isfinite(ME[k]) and HZ[k,0]<.5 and HZ[k,1]>120)
        L=[[i,*[round(float(v),4) for v in P[k]],round(float(HZ[k,0]),3),int(HZ[k,1]),int(DEG[k]),round(float(ME[k]),3) if np.isfinite(ME[k]) else None,round(float(QE[k]),2)] for k,i in enumerate(ID) if sur(k)];M=[[ib,im,round(float(DEC[cle(m)]),2)] for ib,b in enumerate(B) for im,m in enumerate(b['murs']) if cle(m) in DEC and abs(DEC[cle(m)])>.005]
        open(F,'wb').write(gzip.compress(json.dumps(dict(photos=L,murs=M),separators=(',',':')).encode(),9,mtime=0));print('calage gardé :',len(L),'photos,',len(M),'façades,',os.path.getsize(F)//1000,'ko')
    else:
        J=json.loads(gzip.decompress(open(F,'rb').read()));L=J['photos'];pickle.dump(([p[0] for p in L],np.array([p[1:7] for p in L]),np.array([p[9] for p in L]),np.array([p[7:9] for p in L],float),{cle(B[ib]['murs'][im]):d for ib,im,d in J['murs']},np.array([np.nan if p[10] is None else p[10] for p in L],float),np.array([p[11] for p in L])),open('data/poses_fin.pkl','wb'));print('calage repris :',len(L),'photos,',len(J['murs']),'façades')
