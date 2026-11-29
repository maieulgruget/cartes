"""Repères de la côte pour une carte de plongée : caps, pointes, îles, rochers, bancs, anses, passes.

  python3 relais/plongee_reperes.py [dossier]        (par défaut : plongee)

Écrit <dossier>/reperes.json : [[lon, lat, nom], …], d'après la BD TOPO de l'IGN (détails orographiques et
hydrographiques nommés, Licence Ouverte), dans l'emprise du relief du dossier. La carte s'en sert pour dire où se
trouve un sec ou un tombant qu'elle a repéré seule dans le relief (« Sec à 5 m · pointe Bacon ») : ce n'est pas le nom
du site, seulement le repère nommé le plus proche.
"""
import json, os, sys, urllib.parse, urllib.request

DOSSIER = os.path.join(os.path.dirname(__file__), '..', sys.argv[1] if len(sys.argv) > 1 else 'plongee')
NATURES = {'BDTOPO_V3:detail_orographique': ('Cap', 'Île', 'Rochers', 'Isthme', 'Récif'),
           'BDTOPO_V3:detail_hydrographique': ('Banc', 'Baie', 'Espace maritime')}


def lire(couche, emprise):
    o, s, e, n = emprise
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': couche, 'OUTPUTFORMAT': 'application/json', 'SRSNAME': 'CRS:84',
         'COUNT': 2000, 'CQL_FILTER': f"BBOX(geometrie,{o},{s},{e},{n},'EPSG:4326')"}
    req = urllib.request.Request('https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(p), headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)['features']


def main():
    emprise = json.load(open(os.path.join(DOSSIER, 'relief', 'index.json')))['emprise']
    vus, sortie = set(), []
    for couche, natures in NATURES.items():
        for f in lire(couche, emprise):
            p, g = f['properties'], f.get('geometry')
            nom = (p.get('toponyme') or '').strip()
            if not nom or not g or g['type'] != 'Point' or p.get('nature') not in natures or nom in vus or nom.startswith('Golfe'): continue
            vus.add(nom); sortie.append([round(g['coordinates'][0], 5), round(g['coordinates'][1], 5), nom, p['nature']])
    sortie.sort(key=lambda x: x[2])
    print(len(sortie), 'repères :', ', '.join(f'{x[2]} ({x[3]})' for x in sortie))
    if len(sortie) < 3: raise SystemExit('presque rien : fichier précédent gardé')
    with open(os.path.join(DOSSIER, 'reperes.json'), 'w', encoding='utf-8') as s:
        json.dump([x[:3] for x in sortie], s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
