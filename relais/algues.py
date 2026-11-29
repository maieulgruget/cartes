"""Algues vertes de la baie de Saint-Brieuc, pour le thème « Algues vertes » de la carte « baie ».

  python3 relais/algues.py

Écrit baie/algues.geojson. Source : CEVA (Centre d'étude et de valorisation des algues), couches publiées par GéoSAS
(geosas.fr, espace « greenseas »), Licence Ouverte, sans clé. Trois couches, réduites à l'emprise de la carte :

  site    : sites de prolifération (prolif_AV_site). Pour chaque année de 2002 à 2022, la surface d'échouage d'ulves
            mesurée sur les photos des survols, additionnée sur les survols de l'année (cumul_AAAA), et sa moyenne ;
  commune : enquête communale (enquete_communale_AV_bretagne). Volume d'algues ramassées déclaré par la commune,
            par an de 1997 à 2022 (VOL_AAAA), en m³ ; « signal » est l'année du premier signalement ;
  bassin  : périmètre du dernier contrat de baie (programmes_algues_vertes) : les terres dont les rivières se jettent
            dans la baie, et dont l'azote nourrit les ulves.

Ce sont des bilans annuels, arrêtés en 2022 dans ces couches : rien n'y est en direct. Les mesures d'hydrogène sulfuré
d'Air Breizh, l'été, sont publiées en bulletins hebdomadaires, pas en données ouvertes.
"""
import json, os, urllib.parse, urllib.request
from shapely.geometry import shape, mapping, box

WFS = 'https://geosas.fr/geoserver/greenseas/ows'
EMPRISE = (-3.05, 48.27, -2.42, 48.70)   # la même que relais/baie.py
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'baie', 'algues.geojson')
ANS_SITES, ANS_COMMUNES = range(2002, 2023), range(1997, 2023)
# Les couches écrivent les noms en capitales sans accents.
NOMS = {'Binic / Etables-sur-Mer': 'Binic / Étables-sur-Mer', 'Rosaires': 'Les Rosaires', 'Val Andre': 'Le Val-André', 'Plerin': 'Plérin',
        'Treveneuc': 'Tréveneuc', 'Pleneuf-Val-Andre': 'Pléneuf-Val-André', 'Etables-sur-Mer': 'Étables-sur-Mer'}


def lire(couche):
    p = {'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature', 'typeNames': 'greenseas:' + couche,
         'outputFormat': 'application/json', 'srsName': 'EPSG:4326'}
    req = urllib.request.Request(WFS + '?' + urllib.parse.urlencode(p), headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.load(r)['features']


def arrondir(g, k=5):
    def f(c): return [round(c[0], k), round(c[1], k)] if isinstance(c[0], (int, float)) else [f(x) for x in c]
    m = mapping(g); return {'type': m['type'], 'coordinates': f(m['coordinates'])}


def propre(n):
    n = n.replace('-Sur-', '-sur-')
    return NOMS.get(n, n)


def nombre(v, k=1):
    return None if v is None else round(float(v), k)


def main():
    cadre, feats = box(*EMPRISE), []
    for f in lire('prolif_AV_site'):
        g = f.get('geometry') and shape(f['geometry'])
        if not g or not g.intersects(cadre): continue
        p = f['properties']
        pr = {'k': 'site', 'nom': propre(p['site'].title().replace('/', ' / ')), 'type': p.get('typologie') or '',
              'moy': nombre(p.get('moy_cumul'))}
        for a in ANS_SITES: pr[f'a{a}'] = nombre(p.get(f'cumul_{a}'))
        c = g.representative_point(); pr['pt'] = [round(c.x, 5), round(c.y, 5)]   # où poser le cercle du site, toujours dans son emprise
        feats.append({'type': 'Feature', 'properties': pr, 'geometry': arrondir(g.simplify(0.0002))})
    for f in lire('enquete_communale_AV_bretagne'):
        g = f.get('geometry') and shape(f['geometry'])
        if not g or not g.intersects(cadre): continue
        p = f['properties']
        pr = {'k': 'commune', 'nom': propre(p['NomCom'].title()), 'signal': p.get('signal'),
              'obs': (p.get('obs') or '').strip()[:400]}
        for a in ANS_COMMUNES: pr[f'v{a}'] = p.get(f'VOL_{a}')
        feats.append({'type': 'Feature', 'properties': pr, 'geometry': arrondir(g.simplify(0.0005), 4)})
    contrats = [f for f in lire('programmes_algues_vertes') if (f['properties'].get('Zone') or '') == 'Baie de Saint Brieuc' and f.get('geometry')]
    if contrats:
        f = max(contrats, key=lambda f: f['properties'].get('Debut') or '')
        p = f['properties']
        feats.append({'type': 'Feature', 'properties': {'k': 'bassin', 'nom': p['Contrat'], 'debut': (p.get('Debut') or '')[:4], 'fin': (p.get('Fin') or '')[:4],
                                                        'porteurs': p.get('Porteurs') or '', 'url': p.get('URL') or ''},
                      'geometry': arrondir(shape(f['geometry']).simplify(0.001), 4)})
    compte = {k: sum(1 for f in feats if f['properties']['k'] == k) for k in ('site', 'commune', 'bassin')}
    print(compte)
    if compte['site'] < 3:
        raise SystemExit('relevé presque vide : fichier précédent gardé')
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump({'type': 'FeatureCollection', 'source': 'CEVA, via GéoSAS (Licence Ouverte)', 'features': feats}, s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
