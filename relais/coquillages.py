"""Bouchots de la baie de Saint-Brieuc, pour la carte « baie ».

  python3 relais/coquillages.py

Écrit baie/bouchots.geojson. Source : BD TOPO de l'IGN, zones d'activité de nature « Aquaculture » (détail « Pêcherie »),
lues auprès de la Géoplateforme, sans clé (Licence Ouverte). Dans la baie, ces zones recouvrent les champs de bouchots
d'Hillion, de Morieux et de Jospinet : sur la photo aérienne, ce sont les files de pieux à moules. La vérification a été
faite à l'œil, zone par zone, sur l'orthophoto. Ailleurs, la même classe désigne aussi des parcs à huîtres ou d'anciennes
pêcheries de pierre : elle n'est gardée que dans l'emprise de la baie.

Il n'existe pas de cadastre conchylicole publié pour les Côtes-d'Armor (le Finistère, l'Ille-et-Vilaine et la Manche en
publient un) : les concessions, leurs titulaires et l'espèce élevée parcelle par parcelle ne sont pas connus ici.
"""
import json, os, urllib.parse, urllib.request

WFS = 'https://data.geopf.fr/wfs/ows'
EMPRISE = (-2.72, 48.52, -2.55, 48.60)   # fond de baie : d'Hillion à Jospinet
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'baie', 'bouchots.geojson')


def main():
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BDTOPO_V3:zone_d_activite_ou_d_interet',
         'OUTPUTFORMAT': 'application/json', 'SRSNAME': 'CRS:84', 'COUNT': 500, 'PROPERTYNAME': 'nature,nature_detaillee,geometrie',
         'CQL_FILTER': f"nature='Aquaculture' AND BBOX(geometrie,{EMPRISE[0]},{EMPRISE[1]},{EMPRISE[2]},{EMPRISE[3]},'EPSG:4326')"}
    req = urllib.request.Request(WFS + '?' + urllib.parse.urlencode(p), headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'})
    with urllib.request.urlopen(req, timeout=120) as r:
        lot = json.load(r)['features']
    arr = lambda c: [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], (int, float)) else [arr(x) for x in c]
    sortie = [{'type': 'Feature', 'properties': {'k': 'bouchots'}, 'geometry': {'type': f['geometry']['type'], 'coordinates': arr(f['geometry']['coordinates'])}}
              for f in lot if (f['properties'].get('nature_detaillee') or '') == 'Pêcherie']
    print(len(sortie), 'zones de bouchots')
    if not sortie:
        raise SystemExit('aucune zone : fichier précédent gardé')
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump({'type': 'FeatureCollection', 'source': 'IGN, BD TOPO (Licence Ouverte)', 'features': sortie}, s, separators=(',', ':'))


if __name__ == '__main__':
    main()
