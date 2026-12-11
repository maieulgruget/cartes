"""Couches facultatives de la carte Globice : profondeurs autour de La Réunion et Réserve naturelle marine.

  python3 relais/globice_couches.py

Écrit, dans globice/ :
  profondeurs.json   surfaces plus profondes que 0, 100, 500, 1 000, 2 000 et 3 000 m (emboîtées : la carte les empile) et
                     isobathes de 100, 500, 1 000, 2 000 et 3 000 m, d'après le MNT de façade HOMONIM de La Réunion
                     (Shom, maille de 100 m). Le Shom ne sert ce modèle qu'en image colorée : la profondeur est relue
                     sur la palette « MNT HOMONIM insulaire 100 m » de sa légende, comme le fait socle/fonds.js pour la
                     Méditerranée. Entre deux teintes repères la relecture est interpolée : quelques dizaines de mètres
                     d'erreur au large, ce qui ne déplace pas une isobathe de plus d'une maille.
  reserve.json       périmètre de la Réserve naturelle nationale marine de La Réunion (BD TOPO de l'IGN, d'après le
                     MNHN, identifiant FR3600164).

Ce script sert au dépôt, pas à Globice : les deux fichiers sont fixes, la carte les lit tels quels.
Dépendances : numpy, scipy, matplotlib, shapely, Pillow.
"""
import io, json, math, os, urllib.request
import numpy as np
from PIL import Image
from scipy import ndimage
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString, mapping, shape
from shapely.ops import unary_union

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, '..', 'globice')
R = 20037508.342789244
EMPRISE = (54.95, -21.75, 56.05, -20.60)   # ouest, sud, est, nord
LARGEUR = 1300                              # points ; environ une maille du modèle (100 m)

WMS = ('https://services.data.shom.fr/INSPIRE/wms/r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&FORMAT=image/png'
       '&TRANSPARENT=true&CRS=EPSG:3857&LAYERS=MNT_REU100m_HOMONIM_PBMA_PYR_PNG_3857_WMSR')
# Palette « MNT HOMONIM insulaire 100 m » : altitude (m) et teinte, relevées sur la légende du Shom.
PALETTE = [(0, 128, 128, 64), (-10, 229, 229, 229), (-20, 221, 220, 200), (-40, 169, 170, 128), (-100, 155, 46, 30),
           (-500, 248, 214, 22), (-1500, 0, 128, 64), (-2000, 97, 224, 186), (-2500, 49, 208, 242), (-3500, 9, 63, 206),
           (-4000, 71, 52, 150)]
BANDES = [0, 100, 500, 1000, 2000, 3000, 6000]
ISOBATHES = [100, 500, 1000, 2000, 3000]
WFS_RESERVE = ('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:parc_ou_reserve'
               '&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&FEATUREID=parc_ou_reserve.8120')


def merc(lon, lat):
    return lon * R / 180, math.log(math.tan(math.pi / 4 + lat * math.pi / 360)) * R / math.pi


def geo(x, y):
    return x * 180 / R, (2 * math.atan(math.exp(y * math.pi / R)) - math.pi / 2) * 180 / math.pi


def profondeurs():
    """Grille de profondeurs (m, positives sous l'eau ; NaN à terre et hors du modèle), en Mercator."""
    x0, y0 = merc(EMPRISE[0], EMPRISE[1]); x1, y1 = merc(EMPRISE[2], EMPRISE[3])
    w = LARGEUR; h = round(w * (y1 - y0) / (x1 - x0))
    url = f'{WMS}&BBOX={x0},{y0},{x1},{y1}&WIDTH={w}&HEIGHT={h}'
    im = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=180).read())).convert('RGBA')).astype(float)
    rgb, opaque = im[..., :3].reshape(-1, 3), im[..., 3].reshape(-1) > 200
    # Point le plus proche sur la ligne brisée de la palette, pour chaque teinte distincte.
    teintes, inverse = np.unique(rgb[opaque], axis=0, return_inverse=True)
    meilleure, valeur = np.full(len(teintes), np.inf), np.zeros(len(teintes))
    for a, c in zip(PALETTE, PALETTE[1:]):
        A, C = np.array(a[1:], float), np.array(c[1:], float); V = C - A
        t = np.clip(((teintes - A) @ V) / (V @ V), 0, 1)
        e = np.linalg.norm(A + t[:, None] * V - teintes, axis=1)
        mieux = e < meilleure; meilleure[mieux] = e[mieux]; valeur[mieux] = (a[0] + t * (c[0] - a[0]))[mieux]
    z = np.full(rgb.shape[0], np.nan); z[np.flatnonzero(opaque)] = -valeur[inverse.ravel()]
    z = z.reshape(h, w)
    z[z <= 0] = np.nan
    # Lissage léger (une maille et demie) pour que les isobathes ne suivent pas le bruit de relecture.
    eau = ~np.isnan(z); zz = np.where(eau, z, 0.0)
    num = ndimage.gaussian_filter(zz, 1.5); den = ndimage.gaussian_filter(eau.astype(float), 1.5)
    lisse = np.where(eau, num / np.maximum(den, 1e-6), np.nan)
    xs = np.linspace(x0, x1, w); ys = np.linspace(y1, y0, h)   # l'image va du nord au sud
    return xs, ys, lisse


def vers_geo(coords):
    return [tuple(round(v, 5) for v in geo(x, y)) for x, y in coords]


def anneaux_en_polygones(anneaux):
    """Anneaux d'un contour matplotlib -> polygones : les anneaux d'un sens sont des contours, ceux de l'autre des trous."""
    def aire(c): x, y = c[:, 0], c[:, 1]; return 0.5 * (np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))
    anneaux = [a for a in anneaux if len(a) >= 4]
    if not anneaux: return []
    sens = np.sign(aire(max(anneaux, key=lambda a: abs(aire(a)))))
    exterieurs = [Polygon(a).buffer(0) for a in anneaux if np.sign(aire(a)) == sens]
    trous = [Polygon(a).buffer(0) for a in anneaux if np.sign(aire(a)) != sens]
    geom = unary_union(exterieurs)
    if trous: geom = geom.difference(unary_union(trous))
    return [g for g in getattr(geom, 'geoms', [geom]) if not g.is_empty]


def bandes_et_lignes(xs, ys, z):
    """Pour chaque seuil, la surface plus profonde que lui (les surfaces s'emboîtent : la carte les empile, de la moins
    profonde à la plus profonde), puis les isobathes."""
    plein = np.where(np.isnan(z), -1.0, z)   # la terre sous zéro : hors de toute surface
    fig = plt.figure(); feats = []
    for k, seuil in enumerate(BANDES[:-1]):
        cs = plt.contourf(xs, ys, plein, levels=[max(seuil, 0.01), 1e9])
        anneaux = [a for p in cs.get_paths() for a in p.to_polygons(closed_only=True)]
        out = []
        for p in anneaux_en_polygones(anneaux):
            p = p.simplify(120).buffer(0)
            for q in getattr(p, 'geoms', [p]):
                if q.area < 4e5: continue   # moins de 0,4 km² : bruit de relecture
                out.append(Polygon(vers_geo(q.exterior.coords), [vers_geo(i.coords) for i in q.interiors if Polygon(i).area > 4e5]))
        if out:
            feats.append({'type': 'Feature', 'properties': {'type': 'bande', 'de': seuil},
                          'geometry': mapping(MultiPolygon(out))})
    cl = plt.contour(xs, ys, plein, levels=ISOBATHES)
    for k, chemins in enumerate(cl.allsegs):
        lignes = [LineString(c).simplify(120) for c in chemins if len(c) > 1]
        lignes = [l for l in lignes if l.length > 3000]
        if lignes:
            feats.append({'type': 'Feature', 'properties': {'type': 'isobathe', 'profondeur': ISOBATHES[k]},
                          'geometry': mapping(MultiLineString([vers_geo(l.coords) for l in lignes]))})
    plt.close(fig)
    return feats


def reserve():
    d = json.load(urllib.request.urlopen(WFS_RESERVE, timeout=120))
    f = d['features'][0]
    gj = mapping(shape(f['geometry']).simplify(0.00005))
    gj = json.loads(json.dumps(gj), parse_float=lambda s: round(float(s), 5))
    return {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {
        'nom': f['properties']['toponyme'], 'source': f['properties'].get('sources', ''),
        'identifiant': f['properties'].get('identifiants_sources', '')}, 'geometry': gj}]}


def ecrire(nom, obj):
    with open(os.path.join(SORTIE, nom), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    print(nom, os.path.getsize(os.path.join(SORTIE, nom)) // 1024, 'ko')


if __name__ == '__main__':
    xs, ys, z = profondeurs()
    print('profondeur max relue :', int(np.nanmax(z)), 'm')
    ecrire('profondeurs.json', {'type': 'FeatureCollection', 'features': bandes_et_lignes(xs, ys, z)})
    ecrire('reserve.json', reserve())
