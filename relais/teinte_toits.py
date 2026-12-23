#!/usr/bin/env python3
"""La vraie couleur de chaque toit, lue sur la photo aérienne, pour les bâtiments en LoD2 sur les fonds dessinés.

    python3 relais/teinte_toits.py baie [tarentaise …]        (demande numpy, scipy, pillow)

Pour chaque dalle de <carte>/lod2/, une couleur par bâtiment : la médiane de la photo de la dalle sous ses pans, prise sur
la moitié la plus claire des points (l'ombre d'une cheminée ou d'un pan au nord n'est pas la couleur du toit). Elle s'ajoute
à la fin du fichier .bin, trois octets (rouge, vert, bleu) par sommet de toit : le format ne change pas, un module plus
ancien l'ignore. Compressée, la dalle grossit de quelques Ko, au lieu des 500 Ko de la photo. Relançable : la teinte déjà
posée est remplacée. relais/lod2.py l'appelle à la fin de son travail."""
import datetime, gzip, io, json, os, struct, sys, urllib.parse, urllib.request
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

DEPOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PAS, MARGE = 0.025, 300.0


def photo(dalle, chemin):
    """Une carte sans photos de dalles (la Tarentaise) : la photo est demandée à l'IGN le temps du calcul."""
    if os.path.exists(chemin): return chemin
    q = {'SERVICE': 'WMS', 'VERSION': '1.3.0', 'REQUEST': 'GetMap', 'LAYERS': 'ORTHOIMAGERY.ORTHOPHOTOS', 'STYLES': '', 'CRS': 'EPSG:2154', 'BBOX': f"{dalle['x0']},{dalle['y0']},{dalle['x0'] + 1000},{dalle['y0'] + 1000}", 'WIDTH': 2048, 'HEIGHT': 2048, 'FORMAT': 'image/jpeg'}
    with urllib.request.urlopen('https://data.geopf.fr/wms-r/wms?' + urllib.parse.urlencode(q), timeout=180) as r: return io.BytesIO(r.read())


def teinter(bin_p, photo_p):
    d = gzip.decompress(open(bin_p, 'rb').read()); ver, nvt, nit, nvm, nim = struct.unpack('<5I', d[:20]); assert ver == 4, bin_p
    base = 20 + nvt * 10 + nit * 4 + nvm * 12 + nim * 4; v = np.frombuffer(d, np.uint8, nvt * 10, 20).reshape(-1, 10); u16 = v[:, :8].copy().view('<u2'); x, y, sol = u16[:, 0] * PAS - MARGE, u16[:, 1] * PAS - MARGE, u16[:, 3]
    tri = np.frombuffer(d, '<u4', nit, 20 + nvt * 10).reshape(-1, 3).astype(np.int64)
    if not nvt: return 0
    # Un bâtiment : des pans qui se touchent (mêmes points en plan) sur un même sol.
    cle = (u16[:, 0].astype(np.int64) << 32) | (u16[:, 1].astype(np.int64) << 16) | sol; _, noeud = np.unique(cle, return_inverse=True); n = noeud.max() + 1; t = noeud[tri]
    _, comp = connected_components(coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (n, n)), directed=False); bat = comp[noeud]
    im = np.asarray(Image.open(photo_p).convert('RGB')); H, W = im.shape[:2]
    # Points semés dans chaque pan, en nombre proportionné à sa surface (un tous les 1,5 m² environ).
    a, b, c = (np.stack([x[tri[:, k]], y[tri[:, k]]], 1) for k in range(3)); e, f = b - a, c - a; aire = np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]) / 2; m = np.clip(np.ceil(aire / 1.5), 1, 60).astype(int)
    q = np.repeat(np.arange(len(tri)), m); rng = np.random.default_rng(3); r1, r2 = np.sqrt(rng.random(len(q))), rng.random(len(q)); p = a[q] * (1 - r1)[:, None] + b[q] * (r1 * (1 - r2))[:, None] + c[q] * (r1 * r2)[:, None]
    i, j = np.clip((p[:, 0] / 1000 * W).astype(int), 0, W - 1), np.clip(((1 - p[:, 1] / 1000) * H).astype(int), 0, H - 1); px = im[j, i].astype(np.float32); lum = px @ np.float32([.3, .59, .11]); g = bat[tri[q, 0]]
    ordre = np.lexsort((lum, g)); g, px = g[ordre], px[ordre]; deb = np.flatnonzero(np.r_[True, g[1:] != g[:-1]]); fin = np.r_[deb[1:], len(g)]; coul = np.full((bat.max() + 1, 3), 128, np.uint8)
    for s, t2 in zip(deb, fin): coul[g[s]] = np.median(px[s + (t2 - s) // 2:t2], axis=0)
    with open(bin_p, 'wb') as o: o.write(gzip.compress(d[:base] + coul[bat].tobytes(), 9, mtime=0))
    return bat.max() + 1


def carte(nom):
    dos = os.path.join(DEPOT, nom, 'lod2'); ix = os.path.join(dos, 'index.json'); index = json.load(open(ix)); av = ap = nb = 0
    for d in index['dalles']:
        b, p = os.path.join(dos, d + '.bin'), os.path.join(dos, d + '.webp')
        if os.path.exists(b): av += os.path.getsize(b); nb += teinter(b, photo(index['dalles'][d], p)); ap += os.path.getsize(b)
    index['fait'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M'); json.dump(index, open(ix, 'w'), separators=(',', ':'))
    print(nom, len(index['dalles']), 'dalles,', nb, 'groupes de toits ;', av // 1024, '→', ap // 1024, 'ko')


if __name__ == '__main__':
    for n in sys.argv[1:] or ['baie']: carte(n)
