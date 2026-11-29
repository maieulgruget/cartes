"""Données de la carte « Maison de la Baie » (réserve naturelle de la baie de Saint-Brieuc).

  python3 relais/maison_baie.py

Écrit deux fichiers dans maison-baie/ :

  reserve.geojson   les espaces protégés du fond de baie, d'après la BD TOPO de l'IGN (« parc ou réserve », Licence
                    Ouverte) : la réserve naturelle nationale, les sites Natura 2000 « Baie de Saint-Brieuc – Est »
                    (directives Oiseaux et Habitats) et les terrains du Conservatoire du littoral.
                    k = rnn | zps | zsc | cdl.
                    La zone de protection renforcée de la réserve (sud et ouest de l'anse d'Yffiniac, estuaire et vallée
                    du Gouessant, décret 98-324) n'est publiée nulle part en géométrie : la carte la décrit, sans la tracer.

  quietude.geojson  les enjeux pour les oiseaux du GEOCA pour l'OFB (2024, Licence Ouverte), service wxs.ofb.fr :
                    reposoirs et zones d'alimentation des oiseaux nicheurs et non nicheurs, et zones tampons, avec la
                    période de sensibilité, le niveau d'enjeu, les espèces, l'habitat, le lieu et la recommandation.
                    f = rep | ali | nrep | nali | tampon ; n = niveau d'enjeu (1 majeur … 4 potentiel) ;
                    d, e = début et fin de la période sensible en jour de l'année (1 à 366), ou absents (toute l'année).
"""
import datetime, json, os, urllib.parse, urllib.request
from shapely.geometry import shape, mapping, box

ICI = os.path.join(os.path.dirname(__file__), '..', 'maison-baie')
EMPRISE = (-3.05, 48.40, -2.30, 48.75)
UA = {'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}


def lire(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
        return json.load(r)


def arrondir(g, k=5):
    def f(c): return [round(c[0], k), round(c[1], k)] if isinstance(c[0], (int, float)) else [f(x) for x in c]
    m = mapping(g); return {'type': m['type'], 'coordinates': f(m['coordinates'])}


def reserve():
    o, s, e, n = EMPRISE
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BDTOPO_V3:parc_ou_reserve', 'OUTPUTFORMAT': 'application/json',
         'SRSNAME': 'CRS:84', 'COUNT': 200, 'PROPERTYNAME': 'nature,nature_detaillee,toponyme,identifiants_sources,geometrie',
         'CQL_FILTER': f"BBOX(geometrie,{o},{s},{e},{n},'EPSG:4326')"}
    feats = []
    for f in lire('https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(p))['features']:
        pr, g = f['properties'], f.get('geometry')
        if not g: continue
        nat, det, nom = pr.get('nature') or '', pr.get('nature_detaillee') or '', (pr.get('toponyme') or '').strip()
        if nat == 'Réserve naturelle' and 'Saint-Brieuc' in nom: k = 'rnn'
        elif nat == 'Site Natura 2000' and 'Baie de Saint-Brieuc' in nom: k = 'zps' if 'Oiseaux' in det else 'zsc'
        elif nat == 'Terrain du Conservatoire du Littoral': k = 'cdl'
        else: continue
        geo = shape(g).intersection(box(*EMPRISE)).simplify(0.00008)
        if geo.is_empty: continue
        feats.append({'type': 'Feature', 'properties': {'k': k, 'nom': nom.replace('Cote de', 'Côte de').replace('Reserve', 'Réserve')}, 'geometry': arrondir(geo)})
    return feats


def jour(t):
    """'[année]-03-15' → jour de l'année (année bissextile, pour que le 29 février existe)."""
    if not t or t == 'None': return None
    m, d = t.split('-')[-2:]
    return datetime.date(2024, int(m), int(d)).timetuple().tm_yday


def quietude():
    base = 'https://wxs.ofb.fr/geoserver/espece/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=espece:bio_atl_bsbe_cecf_bdl_avif_{}_geoca_ofb_pol_3857_vue'
    couches = {'nich_repo': 'rep', 'nich_ali': 'ali', 'nnich_rep': 'nrep', 'nnich_ali': 'nali', 'tampon': 'tampon'}
    feats = []
    for t, f_ in couches.items():
        for f in lire(base.format(t))['features']:
            g = f.get('geometry')
            if not g: continue
            geo = shape(g)
            if not geo.intersects(box(*EMPRISE)): continue
            pr = f['properties']
            net = lambda v: '' if v in (None, 'None') else str(v).strip()
            q = {'f': f_, 'n': int(pr.get('enj_niv_n') or 4), 'esp': net(pr.get('esp_nom')), 'eff': net(pr.get('esp_eff')), 'hab': net(pr.get('habitat')),
                 'loc': net(pr.get('localite')), 'com': net(pr.get('commune')), 'rec': net(pr.get('recommand'))}
            d, e = jour(net(pr.get('debut'))), jour(net(pr.get('fin')))
            if d and e: q['d'], q['e'] = d, e
            feats.append({'type': 'Feature', 'properties': q, 'geometry': arrondir(geo.simplify(0.00005))})
    return feats


def main():
    os.makedirs(ICI, exist_ok=True)
    r, q = reserve(), quietude()
    print(len(r), 'espaces protégés :', sorted({f['properties']['k'] for f in r}), '·', len(q), 'zones pour les oiseaux')
    if not any(f['properties']['k'] == 'rnn' for f in r) or len(q) < 20:
        raise SystemExit('relevé incomplet : fichiers précédents gardés')
    for nom, feats, src in (('reserve.geojson', r, 'IGN, BD TOPO (Licence Ouverte)'), ('quietude.geojson', q, 'GEOCA pour l\'OFB, 2024 (Licence Ouverte)')):
        with open(os.path.join(ICI, nom), 'w', encoding='utf-8') as s:
            json.dump({'type': 'FeatureCollection', 'source': src, 'features': feats}, s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
