#!/usr/bin/env python3
"""L'horizon vu d'un village de montagne : la hauteur de la crête, tous les 3 degrés, pour savoir quand le soleil l'atteint.

    python3 relais/horizon.py 6.7368 45.5923          (écrit la liste à coller dans la page ; demande numpy, pyproj)

Une crête retarde le lever et avance le coucher de plusieurs heures en hiver. Elle ne bouge pas : l'horizon est relevé ici une fois,
sur le modèle de terrain de l'IGN (25 m jusqu'à 4 km, 100 m jusqu'à 40 km, rotondité de la Terre comprise), et la page d'entrée n'a
plus qu'à le comparer au soleil du jour. Ni les arbres ni les maisons n'y sont ; l'œil est à 1,6 m du sol."""
import sys
import numpy as np
from plages import ALTI, MNT, VERS_L93, altitudes, lisible

lon, lat = float(sys.argv[1]), float(sys.argv[2]); x, y = VERS_L93(lon, lat)
# Le nord de la grille (Lambert 93) n'est pas le nord géographique : l'écart, au point.
xn, yn = VERS_L93(lon, lat + 0.01); derive = np.degrees(np.arctan2(xn - x, yn - y))
pres = altitudes(ALTI, x - 4000, y - 4000, x + 4000, y + 4000, 25); loin = altitudes(ALTI, x - 40000, y - 40000, x + 40000, y + 40000, 100)
oeil = float(lisible(pres, np.array([x]), np.array([y]))[0]) + 1.6
h = []
for az in range(0, 360, 3):
    a = np.radians(az + derive); m = -1.0
    for g, d in ((pres, np.arange(60, 3900, 20.0)), (loin, np.arange(3900, 39000, 80.0))):
        z = lisible(g, x + d * np.sin(a), y + d * np.cos(a)); z = z - d ** 2 * 0.87 / (2 * 6371000); k = np.isfinite(z)
        if k.any(): m = max(m, float(np.degrees(np.arctan2(z[k] - oeil, d[k])).max()))
    h.append(round(max(0, m), 1))
print(f'altitude {oeil - 1.6:.0f} m'); print('[' + ', '.join(f'{v:g}' for v in h) + ']')
