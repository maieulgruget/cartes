#!/usr/bin/env python3
"""Îlots que l'on rejoint à pied à marée basse, pour le thème « Passage » de La baie (baie/passages.json).

    python3 relais/passages.py          (écrit baie/passages.json ; une minute ; demande numpy, scipy, scikit-image, pyproj)

Ce qui décide de l'heure, c'est le point le plus bas du meilleur chemin : tant que la mer est sous lui, on passe à pied sec ;
dès qu'elle l'atteint, l'îlot est coupé de la côte. Ce « seuil » ne change pas d'un jour à l'autre. Il est relevé ici une fois
pour toutes, et la page n'a plus qu'à le comparer à la marée.

 1. Relief de l'estran : RGE ALTI de l'IGN (il intègre le relevé Litto3D), au pas de 2 m. Chaque maille prend la hauteur la plus
    basse de ses voisines : un passage doit avoir six mètres de large, une crête d'un seul caillou ne compte pas.
 2. Départ : le haut de la plage par où l'on arrive. Arrivée : l'îlot, c'est-à-dire ce que la mer n'atteint jamais (au-dessus de 7 m)
    autour du point donné. Au-dessus de 6 m, on ne passe pas par les pentes de plus de 40 degrés : une falaise n'est pas un chemin.
 3. Le seuil est la plus haute altitude à laquelle les deux restent reliés, cherchée par dichotomie, au centimètre.
 4. Le chemin : à ce niveau, le plus court du départ à l'îlot, simplifié à 4 m.
Limites : le relief est celui du jour du relevé. Un sillon de galets bouge d'un hiver à l'autre, et un creux de moins de deux mètres
n'y figure pas : la page garde 50 cm de marge et le dit."""
import json, math, os
import numpy as np
from scipy import ndimage
from skimage.graph import MCP_Geometric
from shapely.geometry import LineString
from plages import ALTI, DEPOT, VERS_GEO, VERS_L93, altitudes

SEC, PAS = 7.0, 2.0
# nom, commune, point sur l'îlot, départ sur la plage, demi-côté du carré lu (m), ce qu'il faut savoir avant d'y aller
LIEUX = [
    ('Île de la Comtesse', 'Saint-Quay-Portrieux', (-2.82518, 48.65359), (-2.8268, 48.6505), 700, 'Depuis la plage de la Comtesse.'),
    ('Îlot du Verdelet', 'Pléneuf-Val-André', (-2.5572, 48.6043), (-2.5560, 48.5978), 1300, 'Par le sillon de galets, depuis le port de Piégu. Réserve d\'oiseaux : accès limité pendant les nids, au printemps.'),
    ('Îlot Saint-Michel', 'Erquy', (-2.42539, 48.65583), (-2.4270, 48.6494), 1000, 'Par le cordon de galets, depuis la plage Saint-Michel. De gros blocs au milieu du passage.'),
]


def relief(p, r):
    x, y = VERS_L93(*p); x, y = round(x / PAS) * PAS, round(y / PAS) * PAS
    g = altitudes(ALTI, x - r, y - r, x + r, y + r, PAS)
    z = g['z'].copy(); z[~np.isfinite(z)] = -99
    return g, ndimage.minimum_filter(z, size=3), z


def morceau(masque, j, i, rayon=60):
    """L'étiquette du morceau le plus proche de la maille (j, i)."""
    lab, n = ndimage.label(masque, structure=np.ones((3, 3)))
    jj, ii = np.nonzero(lab); d = (jj - j) ** 2 + (ii - i) ** 2; k = d.argmin()
    if d[k] > (rayon / PAS) ** 2: raise SystemExit(f'rien de sec à moins de {rayon} m du point')
    return lab, lab[jj[k], ii[k]]


def un(nom, commune, p, depart, r, note):
    g, z, brut = relief(p, r); n = int(r / PAS)
    sec, k = morceau(brut >= SEC, n, n); B = sec == k
    # Là où le relevé s'arrête (la mer), la pente se lit sur la maille connue la plus proche : le bord du relevé n'est pas une falaise.
    vide = brut < -90; plein = brut[tuple(ndimage.distance_transform_edt(vide, return_distances=False, return_indices=True))]
    gy, gx = np.gradient(ndimage.gaussian_filter(plein, 1), PAS); passant = ((np.hypot(gx, gy) < 0.84) | (brut < 6)) & ~vide
    but = ndimage.binary_dilation(B, iterations=4)   # autour de l'îlot, on s'arrête à son pied : sa bordure raide compte comme arrivée
    lab, _ = ndimage.label(passant | but, structure=np.ones((3, 3))); uni = lab == lab[but].max()
    # Le départ : la maille passante au-dessus de 3 m la plus proche du point donné (le haut de la plage).
    x, y = VERS_L93(*depart); j, i = (g['y1'] - y) / PAS, (x - g['x0']) / PAS
    jj, ii = np.nonzero(uni & passant & (z >= 3) & ~but); d = np.hypot(jj - j, ii - i); q = d.argmin(); dep = (jj[q], ii[q]); print(f'  départ à {d[q] * PAS:.0f} m du point, à {brut[dep]:.1f} m')
    def relies(h):
        lab, _ = ndimage.label(((z >= h) & passant) | but, structure=np.ones((3, 3))); return lab[dep] == lab[but].max()
    bas, haut = -8.0, 3.5
    if not relies(bas): raise SystemExit(nom + ' : aucun passage')
    if relies(haut): raise SystemExit(nom + ' : relié à la côte même à pleine mer')
    while haut - bas > 0.01:
        m = (bas + haut) / 2
        if relies(m): bas = m
        else: haut = m
    # Le plus court chemin qui reste au-dessus du seuil.
    cout = np.where(((z >= bas - 0.02) & passant) | but, 1.0, -1); mcp = MCP_Geometric(cout); c, _ = mcp.find_costs([dep])
    f = min(map(tuple, np.argwhere(but & ~ndimage.binary_erosion(but))), key=lambda q: c[q]); ch = mcp.traceback(f)
    l = LineString([(g['x0'] + (i + .5) * PAS, g['y1'] - (j + .5) * PAS) for j, i in ch]); s = l.simplify(4)
    pt = min(ch, key=lambda q: z[q]); k = VERS_GEO(g['x0'] + (pt[1] + .5) * PAS, g['y1'] - (pt[0] + .5) * PAS)
    print(f'{nom} : seuil {bas:+.2f} m, {l.length:.0f} m à pied, îlot de {tailles_ilot(B)} ha, point bas {k[0]:.5f},{k[1]:.5f}')
    return dict(nom=nom, commune=commune, note=note, seuil=round(math.floor(bas * 20) / 20, 2), long=round(l.length / 10) * 10, bas=[round(v, 5) for v in k],
                trace=[[round(v, 5) for v in VERS_GEO(*q)] for q in s.coords])


def tailles_ilot(B): return round(B.sum() * PAS * PAS / 1e4, 2)


if __name__ == '__main__':
    out = [un(*l) for l in LIEUX]; f = os.path.join(DEPOT, 'baie', 'passages.json')
    json.dump(out, open(f, 'w'), ensure_ascii=False, separators=(',', ':')); print(os.path.getsize(f), 'octets')
