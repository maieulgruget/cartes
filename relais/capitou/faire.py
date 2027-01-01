"""Refait les données de la maquette du Capitou, du téléchargement à l'export.

  python3 relais/capitou/faire.py DOSSIER                tout refaire dans DOSSIER (hors du dépôt : environ 1,5 Go), puis copier dans capitou/donnees/
  python3 relais/capitou/faire.py DOSSIER export         seulement l'export, après une correction de releve.txt (façades)
  python3 relais/capitou/faire.py DOSSIER mobilier export  après une correction de mobilier_releve.txt
  python3 relais/capitou/faire.py DOSSIER toits export   seulement ces étapes
  python3 relais/capitou/faire.py DOSSIER pose pose2 ajuste2 resection facades hd profondeur   recalculer le calage des photos, au lieu de reprendre celui de calage.json.gz

Demande numpy, scipy, opencv-python, shapely, pyproj, rectpack, mapbox-earcut, scikit-learn et matplotlib. Méthode et limites : LISEZMOI.md.
"""
import os,shutil,subprocess,sys,time
ICI=os.path.dirname(os.path.abspath(__file__));SITE=os.path.join(ICI,'..','..','capitou','donnees')
ETAPES=[('prendre','commune, routes, noms de rues'),('relief','relief LiDAR HD, photo aérienne de l\'IGN'),('thr','photo aérienne à 5 cm'),('couverture','inventaire des photos de rue'),('photos','photos de rue du secteur'),
 ('murs','bâtiments, et murs vus par une photo'),('bati','murs sous leurs toits, toits, cheminées'),('calage','calage retenu des photos de rue'),
 ('pose','calage des photos sur la ligne des toits'),('pose2','calage, deuxième passe'),('ajuste2','calage d\'ensemble'),('resection','calage des photos en désaccord'),
 ('facades','choix des photos par mur'),('hd','photos en pleine définition'),('profondeur','distance vraie des façades'),('solphoto','sol vu par les photos'),('textures','façades redressées et fondues'),('rendre','qualité des photos et teinte des enduits'),
 ('toits','toits d\'après la photo à 5 cm'),('ombre','photo aérienne sans ses ombres'),('classes','nature du sol : herbe, enrobé, terre'),('sol','chaussées, trottoirs, place'),
 ('panneaux','panneaux, par croisement des détections'),('mobilier','mobilier et arbres'),('sols','enrobé et marquages'),('export','fichiers de la page')]
RECALCUL={'pose','pose2','ajuste2','resection','profondeur'}      # seulement si on les demande : voir calage.py
SCRIPT=dict(murs='murs_vus.py');ARG=dict(toits=['planche'])
def main():
    if len(sys.argv)<2:sys.exit(__doc__)
    T=os.path.abspath(sys.argv[1]);choix=sys.argv[2:] or [e for e,_ in ETAPES if e not in RECALCUL];inconnu=set(choix)-{e for e,_ in ETAPES}
    if inconnu:sys.exit('étapes inconnues : '+', '.join(sorted(inconnu))+'\nétapes : '+', '.join(e for e,_ in ETAPES))
    for d in('data','sd','hd','controle','site/donnees'):os.makedirs(os.path.join(T,d),exist_ok=True)
    for e,quoi in ETAPES:
        if e not in choix:continue
        t=time.time();print(f'— {e} : {quoi}',flush=True);r=subprocess.run([sys.executable,'-W','ignore',os.path.join(ICI,SCRIPT.get(e,e+'.py')),*ARG.get(e,[])],cwd=T,env=dict(os.environ,PYTHONPATH=ICI,PYTHONDONTWRITEBYTECODE='1'))
        if r.returncode:sys.exit(f'arrêt à l\'étape {e}')
        print(f'  {time.time()-t:.0f} s',flush=True)
    if 'export' in choix:
        shutil.copy(os.path.join(T,'data','rues.json'),os.path.join(T,'site','donnees','rues.json'))
        for f in os.listdir(SITE):os.remove(os.path.join(SITE,f))
        for f in os.listdir(os.path.join(T,'site','donnees')):shutil.copy(os.path.join(T,'site','donnees',f),SITE)
        print('copié dans',os.path.normpath(SITE))
if __name__=='__main__':main()
