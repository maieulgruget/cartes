#!/usr/bin/env python3
"""Éclairage nocturne estimé d'une zone, pour le thème « Étoiles » (socle/etoiles.js).

    python3 relais/lueur.py reunion          (écrit reunion/lueur.json ; compter une dizaine de minutes)

La lumière des villes n'est pas mesurée ici, elle est estimée d'après le bâti :
 1. l'emprise au sol de chaque bâtiment de la BD TOPO (IGN) est sommée par maille de 500 m ;
 2. la population de l'île est répartie au prorata de cette emprise ;
 3. la lueur ajoutée au ciel en un point suit la loi de Walker (1977) : I = 0,01 x P / d^2,5, avec P en habitants et d en
    kilomètres, I étant un multiple de la clarté naturelle du ciel, à 45 degrés de hauteur du côté de la ville. Les
    contributions s'ajoutent ; la distance est adoucie de 1 km pour ne pas s'envoler sur place.
Limites : relief, nébulosité, extinctions en cœur de nuit, ports, stades et axes routiers éclairés ne sont pas comptés. Les classes
valent les unes par rapport aux autres ; elles ne remplacent pas une mesure au sol (SQM) ni une image satellite (VIIRS).
"""
import base64, json, math, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ZONES = {
    'reunion': dict(bornes=(55.21, -21.40, 55.85, -20.86), population=889679, annee='Insee, 1er janvier 2023'),
}
WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment'
KM = 111.2


def lire(url):
    for essai in range(6):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                return r.read()
        except Exception as e:
            if essai == 5:
                raise
            time.sleep(2 + 3 * essai)


def aire(anneau, cosl):
    s = 0
    x0, y0 = anneau[0][0], anneau[0][1]
    for a, b in zip(anneau, anneau[1:]):
        s += (a[0] - x0) * (b[1] - y0) - (b[0] - x0) * (a[1] - y0)
    return abs(s) / 2 * (KM * 1000) ** 2 * cosl


def main():
    nom = sys.argv[1]
    z = ZONES[nom]
    o, s, e, n = z['bornes']
    cosl = math.cos(math.radians((s + n) / 2))
    boite = f'&BBOX={s},{o},{n},{e},urn:ogc:def:crs:EPSG::4326'
    tete = lire(WFS + boite + '&RESULTTYPE=hits').decode()
    total = int(tete.split('numberMatched="')[1].split('"')[0])
    pas = 0.5
    mailles, vus, relus = {}, set(), 0

    def page(i):
        j = json.loads(lire(WFS + boite + f'&OUTPUTFORMAT=application/json&PROPERTYNAME=cleabs,geometrie&SORTBY=cleabs&COUNT=5000&STARTINDEX={i}'))
        out = []
        for f in j['features']:
            g = f['geometry']
            polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
            a = sum(aire(p[0], cosl) - sum(aire(t, cosl) for t in p[1:]) for p in polys)
            x, y = polys[0][0][0][:2]
            out.append((f['id'], x, y, a))
        return out

    with ThreadPoolExecutor(4) as ex:
        for lot in ex.map(page, range(0, total, 5000)):
            for i, x, y, a in lot:
                if i in vus:
                    relus += 1
                    continue
                vus.add(i)
                k = (int((x - o) * KM * cosl / pas), int((y - s) * KM / pas))
                mailles[k] = mailles.get(k, 0) + a
            print(len(vus), '/', total, flush=True)
    if len(vus) < total * 0.995:
        sys.exit(f'Lecture incomplète : {len(vus)} bâtiments sur {total} ({relus} en double).')
    somme = sum(mailles.values())
    sources = [((i + 0.5) * pas, (j + 0.5) * pas, a / somme * z['population']) for (i, j), a in mailles.items()]
    print('emprise bâtie', round(somme / 1e6, 1), 'km2,', len(sources), 'mailles')

    # Grille de lueur, 400 m de maille, première ligne au nord, codée en logarithme : v = 40 * (log10(I) + 2,5).
    larg, haut = (e - o) * KM * cosl, (n - s) * KM
    w, h = round(larg / 0.4), round(haut / 0.4)
    import numpy as np
    S = np.array(sources)
    grille = np.zeros((h, w))
    xs = (np.arange(w) + 0.5) * larg / w
    for j in range(h):
        y = haut - (j + 0.5) * haut / h
        d2 = (xs[:, None] - S[None, :, 0]) ** 2 + (y - S[None, :, 1]) ** 2 + 1
        grille[j] = (0.01 * S[None, :, 2] * d2 ** -1.25).sum(1)
    code = np.clip(np.round(40 * (np.log10(grille) + 2.5)), 0, 255).astype('uint8')

    # Sources regroupées à 2 km, pour dessiner de quel côté le ciel s'éclaircit vu d'un point.
    gros = {}
    for x, y, p in sources:
        k = (int(x / 2), int(y / 2))
        g = gros.setdefault(k, [0, 0, 0])
        g[0] += x * p; g[1] += y * p; g[2] += p
    villes = [[round(o + g[0] / g[2] / KM / cosl, 3), round(s + g[1] / g[2] / KM, 3), round(g[2])] for g in gros.values() if g[2] >= 20]
    sortie = Path(__file__).resolve().parent.parent / nom / 'lueur.json'
    sortie.write_text(json.dumps(dict(
        source=f"Bâtiments de la BD TOPO (IGN), {len(vus)} lus le {time.strftime('%d/%m/%Y')} ; population {z['population']} ({z['annee']}) ; loi de Walker",
        bornes=[o, s, e, n], w=w, h=h, v=base64.b64encode(code.tobytes()).decode(), villes=villes), ensure_ascii=False, separators=(',', ':')))
    print(sortie, sortie.stat().st_size, 'octets ; I min/médiane/max', grille.min(), np.median(grille), grille.max())


main()
