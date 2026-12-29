#!/usr/bin/env python3
"""Ce que le canyon de Nazaré fait à la houle : la table de grossissement de la carte « Vagues – Nazaré ».

  python3 relais/nazare_houle.py <dossier de travail de nazare_fonds.py> [table]      # cinq minutes ; table : sans refaire les rayons

Le moteur des vagues (socle/vagues-calcul.js) suit la première crête arrivée en chaque point. Devant Praia do Norte cela ne
suffit pas : la houle longue qui longe le canyon ne peut pas y entrer de biais, elle rebondit sur son bord nord et se croise
avec celle du plateau (Hope et al. 2026, « Focusing of Swell at the Nazaré Submarine Canyon », egusphere-2026-2778). Il faut
donc additionner plusieurs arrivées. C'est ce que fait ce calcul, par la méthode classique des rayons remontés : de chaque
point, on repart dans toutes les directions, on suit le chemin de la vague à l'envers sur le vrai fond jusqu'au large, et l'on
regarde combien d'énergie la houle du large y envoyait. Le long d'un rayon, E(f, θ) · c · cg se conserve.

Table : √Q, où K² = Q · cg(large) / cg(ici) est le carré du rapport des hauteurs ; pour des périodes et des directions rondes.
Écrit nazare/houle.webp (une vignette par état de mer, 100 = 1,00) et nazare/houle.json.
Pas de diffraction, de courant, de frottement ni de vent : c'est un ordre de grandeur, bon à quelques dixièmes. """
import json, math, os, sys, time
import numpy as np, cv2
from numba import njit, prange
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI)
import nazare_fonds as N, vagues_fonds as V
g = 9.81
PERIODES = [8, 10, 12, 14, 16, 18, 20]; DIRS = list(range(240, 345, 10))
CIBLE = (-9.200, 39.540, -9.048, 39.690)      # la table : 13 km sur 17, à 59 m
FIN = (-9.135, 39.592, -9.080, 39.645)        # devant Praia do Norte, tous les points sont calculés ; ailleurs un sur quatre, le reste par interpolation
NIVEAU = 0.3
ZONES = {'norte': (-9.100, 39.6055, -9.086, 39.622), 'baie': (-9.0835, 39.592, -9.073, 39.6015)}      # où lire « devant la plage » : entre 8 et 24 m de fond


def celerites(d, T):
    L0 = g * T * T / 2 / math.pi; k = 2 * math.pi / (L0 * np.tanh((2 * math.pi * d / L0) ** .75) ** (2 / 3)); c = 2 * math.pi / T / k; kh = np.minimum(k * d, 20); return c, .5 * c * (1 + 2 * kh / np.sinh(2 * kh))


@njit(fastmath=True)
def bil(A, x, y):
    i, j = int(x), int(y); u, v = np.float32(x - i), np.float32(y - j); a, b, c, d = (1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v; P, Q, R, S = A[j, i], A[j, i + 1], A[j + 1, i], A[j + 1, i + 1]
    return P[0] * a + Q[0] * b + R[0] * c + S[0] * d, P[1] * a + Q[1] * b + R[1] * c + S[1] * d, P[2] * a + Q[2] * b + R[2] * c + S[2] * d


@njit(parallel=True, fastmath=True)
def remonter(A, sec, px, py, nt, nb):
    """Pour chaque point, la part d'énergie venue de chaque secteur du large (nb secteurs de 360 / nb degrés, d'où vient la houle).
    A : célérité et ses deux pentes ; le pas s'allonge là où elle ne change pas."""
    h, w = sec.shape; n = len(px); out = np.zeros((n, nb), np.float32); dt = 2 * math.pi / nt
    for q in prange(n):
        for a in range(nt):
            th = (a + .5) * dt; x, y = px[q], py[q]; ok = False      # th : vers où l'on remonte (0 est, sens trigonométrique, y vers le nord)
            for s in range(4000):
                c, cx, cy = bil(A, x, y); u = .05 * c / (abs(cx) + abs(cy) + 1e-9); u = min(5., max(.3, u)); cs, sn = math.cos(th), math.sin(th)
                tm = th + .5 * u / c * (sn * cx - cs * cy); xm = x + .5 * u * math.cos(tm); ym = y - .5 * u * math.sin(tm)
                if xm < 1 or ym < 1 or xm > w - 3 or ym > h - 3: ok = True; break
                c, cx, cy = bil(A, xm, ym); cs, sn = math.cos(tm), math.sin(tm); th += u / c * (sn * cx - cs * cy); x += u * cs; y -= u * sn
                if x < 1 or y < 1 or x > w - 3 or y > h - 3: ok = True; break
                if sec[int(y + .5), int(x + .5)]: break
            if ok: out[q, int(((90 - math.degrees(th)) % 360) / 360 * nb) % nb] += dt          # le rayon remonté pointe d'où vient la houle
    return out


def profondeur(): z = np.load(N.f_('grand.npy')); return (z[::2, ::2] + z[1::2, ::2] + z[::2, 1::2] + z[1::2, 1::2]) / 4


def main():
    z = profondeur(); G = N.GL; pasM = G.pas * 2; pas = pasM * math.cos(math.radians(39.6)); d = NIVEAU - z; sec = d < .8
    # Une vague ne sent pas les bosses bien plus courtes qu'elle : fond adouci sur 90 m (et les escaliers du relevé avec).
    p = (~sec).astype(np.float32); ds = cv2.GaussianBlur(np.where(sec, 0, np.minimum(d, 900)).astype(np.float32), (0, 0), 90 / pas) / np.maximum(cv2.GaussianBlur(p, (0, 0), 90 / pas), .05); ds = np.maximum(ds, .8)
    (x0, y0), (x1, y1) = V.merc(*CIBLE[:2]), V.merc(*CIBLE[2:]); i0, i1 = int((x0 - G.x0) / pasM), int((x1 - G.x0) / pasM); j0, j1 = int((G.y1 - y1) / pasM), int((G.y1 - y0) / pasM); I, J = np.meshgrid(np.arange(i0, i1), np.arange(j0, j1)); m = ~sec[J, I]
    (a0, b0), (a1, b1) = V.merc(*FIN[:2]), V.merc(*FIN[2:]); X, Y = G.x0 + (I + .5) * pasM, G.y1 - (J + .5) * pasM; k = m & (((I % 2 == 0) & (J % 2 == 0)) | ((X > a0) & (X < a1) & (Y > b0) & (Y < b1))); print('maille', pas, 'points', k.sum(), I.shape)
    px, py = I[k].astype(np.float64), J[k].astype(np.float64); nb = 120; M = []
    for T in PERIODES:
        t = time.time(); c, cg = celerites(ds, T); c0 = g * T / 2 / math.pi; cel = (c / c0).astype(np.float32); gy, gx = np.gradient(cel); r = remonter(np.ascontiguousarray(np.dstack([cel, gx, -gy]).astype(np.float32)), sec, px, py, 360, nb)
        r = r / cel[J[k], I[k]][:, None]; M.append(r); print(T, 's', f'{time.time() - t:.0f} s', flush=True)          # E(θ) = E0(θ0) · c0 cg0 / (c cg) ; le facteur cg0 / cg est rendu par la page
    np.savez(N.f_('houle.npz'), M=np.array(M), m=m, k=k, i0=i0, j0=j0)
    tabler(np.array(M), m, k, i0, j0, pasM)


def tabler(M, m, k, i0, j0, pasM):
    G = N.GL; nb = M.shape[2]; mil = (np.arange(nb) + .5) * 360 / nb; H, W = m.shape; tuiles = []
    for b, T in enumerate(PERIODES):
        # Une houle du large n'a jamais une seule période : les voisines comptent aussi.
        l = [(n, w) for n, w in ((b - 1, .22), (b, .56), (b + 1, .22)) if 0 <= n < len(PERIODES)]; Mt = sum(M[n] * w for n, w in l) / sum(w for _, w in l)
        sig = float(np.interp(T, [8, 14, 20], [27, 18, 14]))                   # étalement en direction, plus serré pour une houle venue de loin
        for D in DIRS:
            e = (mil - D + 180) % 360 - 180; s = np.exp(-.5 * (e / sig) ** 2); s /= s.sum() * math.radians(360 / nb); q = Mt @ s.astype(np.float32); a = np.zeros((H, W), np.float32); a[k] = q
            # Les points sautés se lisent dans leurs voisins ; et la diffraction efface de toute façon ce qui est plus fin qu'une fraction de longueur d'onde.
            p = k.astype(np.float32); gros = cv2.GaussianBlur(a, (0, 0), 1.3) / np.maximum(cv2.GaussianBlur(p, (0, 0), 1.3), 1e-3); a = np.where(k, a, gros); p = m.astype(np.float32); a = cv2.GaussianBlur(a * p, (0, 0), 1.0) / np.maximum(cv2.GaussianBlur(p, (0, 0), 1.0), 1e-3)
            tuiles.append(np.clip(np.sqrt(np.maximum(a, .004)) * 100, 0, 255).round().astype(np.uint8))
    T_ = np.array(tuiles); atlas = np.vstack([np.hstack(list(T_[b * len(DIRS):(b + 1) * len(DIRS)])) for b in range(len(PERIODES))]); f = os.path.join(ICI, '..', 'nazare', 'houle.webp'); Image.fromarray(np.dstack([atlas] * 3), 'RGB').save(f, lossless=True, method=6)
    z = profondeur(); X, Y = G.x0 + (i0 + np.arange(W) + .5) * pasM, G.y1 - (j0 + np.arange(H) + .5) * pasM; zones = {}
    for nom, b in ZONES.items():
        (a0, b0), (a1, b1) = V.merc(*b[:2]), V.merc(*b[2:]); q = z[j0:j0 + H, i0:i0 + W]; w = (X > a0) & (X < a1); h = (Y > b0) & (Y < b1); w = w[None] & h[:, None] & (q < -8) & (q > -24); zones[nom] = [[int(c), round(float(-q.ravel()[c]), 1)] for c in np.flatnonzero(w)]
    json.dump({'periodes': PERIODES, 'directions': DIRS, 'w': W, 'h': H, 'x0': G.x0 + i0 * pasM, 'y1': G.y1 - j0 * pasM, 'pasM': pasM, 'zones': zones}, open(f.replace('.webp', '.json'), 'w'), separators=(',', ':')); print('table', atlas.shape, os.path.getsize(f) / 1e3, 'ko'); np.save(N.f_('table.npy'), T_)


if __name__ == '__main__':
    if 'table' in sys.argv[2:]: r = np.load(N.f_('houle.npz')); tabler(r['M'], r['m'], r['k'], int(r['i0']), int(r['j0']), N.GL.pas * 2)      # la table seule, sans refaire les rayons
    else: main()
