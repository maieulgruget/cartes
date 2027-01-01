"""Limite de la commune, routes et noms de rues (IGN, Géoplateforme)."""
import json,shapely
from shapely.geometry import shape
from wfs import wfs
CX,CY,R=1018259.75,6280820.25,150.
c=wfs('ADMINEXPRESS-COG.LATEST:commune',"code_insee='06079'")[0];json.dump(c,open('data/commune.json','w'))
r=wfs('BDTOPO_V3:troncon_de_route',"BBOX(geometrie,%f,%f,%f,%f,'EPSG:2154')"%shape(c['geometry']).bounds);json.dump(r,open('data/routes_commune.json','w'))
rues={}
for f in r:
    p=f['properties'];n=p.get('nom_voie_ban_gauche') or p.get('nom_voie_ban_droite') or p.get('nom_collaboratif_gauche') or p.get('nom_collaboratif_droite')
    g=shapely.force_2d(shape(f['geometry']))
    if n and g.intersects(shapely.box(CX-R,CY-R,CX+R,CY+R)):
        for l in shapely.get_parts(g):rues.setdefault(n,[]).append([[round(x-CX,1),round(y-CY,1)] for x,y in l.coords])
json.dump([dict(n=n,l=l) for n,l in rues.items()],open('data/rues.json','w'),ensure_ascii=False,separators=(',',':'));print('routes',len(r),'rues nommées',len(rues))
