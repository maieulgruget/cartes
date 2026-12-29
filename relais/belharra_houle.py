#!/usr/bin/env python3
"""Ce que le haut-fond de Belharra fait à la houle, selon sa période et sa direction (carte « Vagues », thème Belharra).

  python3 relais/belharra_houle.py            # une minute ; lit vagues/relief/, écrit vagues/belharra.json

Même calcul que pour Nazaré (relais/nazare_houle.py) : de chaque point du sommet, les chemins de la houle sont remontés vers le
large et leur énergie additionnée. Pour chaque état de mer, on garde le point où la vague est le plus près de casser : le plus
grand rapport entre la hauteur et le fond. Une houle de 12 s y grossit à peine, une houle de 20 s y double presque : la table
évite de prendre pour toutes les heures à venir la concentration de la houle du moment. """
import json, math, os, sys
import numpy as np, cv2
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI); sys.argv = sys.argv[:1]
import nazare_houle as H, vagues_fonds as V
PERIODES, DIRS = [8, 10, 12, 14, 16, 18, 20, 22], list(range(260, 341, 10))
BELHARRA, RAYON = (-1.7172, 43.4105), 450
Z = 11


def relief():
    """Les tuiles du zoom 11 (28 m) d'un seul tenant."""
    d = os.path.join(ICI, '..', 'vagues', 'relief', str(Z)); xs = sorted(int(x) for x in os.listdir(d)); ys = sorted({int(f[:-5]) for x in xs for f in os.listdir(os.path.join(d, str(x)))}); out = np.zeros((512 * len(ys), 512 * len(xs)), np.float32)
    for x in xs:
        for y in ys:
            f = os.path.join(d, str(x), f'{y}.webp')
            if os.path.exists(f): a = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); out[(y - ys[0]) * 512:(y - ys[0] + 1) * 512, (x - xs[0]) * 512:(x - xs[0] + 1) * 512] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    c = 2 * V.R / (1 << Z); return out, xs[0] * c - V.R, V.R - ys[0] * c, c / 512


def main():
    z, x0, y1, pasM = relief(); pas = pasM * math.cos(math.radians(BELHARRA[1])); N = .4; d = N - z; sec = d < .8; p = (~sec).astype(np.float32)
    ds = np.maximum(cv2.GaussianBlur(np.where(sec, 0, d).astype(np.float32), (0, 0), 70 / pas) / np.maximum(cv2.GaussianBlur(p, (0, 0), 70 / pas), .05), .8)
    X, Y = V.merc(*BELHARRA); i, j = (X - x0) / pasM - .5, (y1 - Y) / pasM - .5; J, I = np.mgrid[:z.shape[0], :z.shape[1]]; m = (np.hypot(I - i, J - j) * pas < RAYON) & (d < 24); print('maille', pas, 'points', m.sum(), 'sommet', d[m].min() - N)
    px, py = I[m].astype(np.float64), J[m].astype(np.float64); nb = 180; mil = (np.arange(nb) + .5) * 360 / nb; M = []
    for T in PERIODES:
        c, cg = H.celerites(ds, T); cel = (c / (H.g * T / 2 / math.pi)).astype(np.float32); gy, gx = np.gradient(cel); M.append(H.remonter(np.ascontiguousarray(np.dstack([cel, gx, -gy]).astype(np.float32)), sec, px, py, 1440, nb) / cel[m][:, None])
    Q, F = [], []
    for b, T in enumerate(PERIODES):
        l = [(n, w) for n, w in ((b - 1, .22), (b, .56), (b + 1, .22)) if 0 <= n < len(PERIODES)]; Mt = sum(M[n] * w for n, w in l) / sum(w for _, w in l); sig = float(np.interp(T, [8, 14, 20], [27, 18, 14])); q1, f1 = [], []
        for D in DIRS:
            s = np.exp(-.5 * (((mil - D + 180) % 360 - 180) / sig) ** 2); s /= s.sum() * math.radians(360 / nb); q = Mt @ s.astype(np.float32); h = d[m]; K = np.sqrt(q * H.g * T / 4 / math.pi / H.celerites(h, T)[1]); k = int(np.argmax(K / h)); q1.append(round(float(math.sqrt(q[k])), 3)); f1.append(round(float(h[k] - N), 1))
        Q.append(q1); F.append(f1); print(f'{T:3d} s', *[f'{a:5.2f}' for a in q1], '| fond', *f1)
    json.dump({'periodes': PERIODES, 'directions': DIRS, 'q': Q, 'fond': F}, open(os.path.join(ICI, '..', 'vagues', 'belharra.json'), 'w'), separators=(',', ':'))


if __name__ == '__main__': main()
