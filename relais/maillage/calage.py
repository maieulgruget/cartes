"""Remise en place du maillage : comparé au relief LiDAR (toits et sol), il est décalé en plan et en altitude jusqu'à coïncider."""
import numpy as np, cv2


def dessus(M, x0, y0, nx, ny, pas):
    """altitude la plus haute du maillage dans chaque case ; ligne 0 au nord"""
    Z = np.full((ny, nx), -np.inf); sens = [0, 0]
    for i in M.dans([x0, y0, -1e6], [x0 + nx * pas, y0 + ny * pas, 1e6]):
        q = M.lit(i)
        if q is None: continue
        P = q[0]
        if P.shape[1] == 3:
            n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); l = np.linalg.norm(n, axis=1); h = np.abs(n[:, 2]) > .8 * np.maximum(l, 1e-12); sens[0] += l[h & (n[:, 2] > 0)].sum(); sens[1] += l[h & (n[:, 2] < 0)].sum()
            e = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1); m = np.ceil(e / (pas * .7)).clip(1, 200).astype(int); L = []
            for v in np.unique(m):
                ii, jj = np.meshgrid(np.arange(v), np.arange(v), indexing='ij'); g = ii + jj < v; a, b = (ii[g] + 1 / 3) / v, (jj[g] + 1 / 3) / v; L.append(np.einsum('sk,tkd->tsd', np.stack([1 - a - b, a, b], 1), P[m == v]).reshape(-1, 3))
            X = np.concatenate(L)
        else: X = P[:, 0]
        X = X + M.d; c = ((X[:, 0] - x0) / pas).astype(int); r = ((y0 + ny * pas - X[:, 1]) / pas).astype(int); g = (c >= 0) & (c < nx) & (r >= 0) & (r < ny); np.maximum.at(Z, (r[g], c[g]), X[g, 2])
    return np.where(np.isfinite(Z), Z, np.nan), sens


def ecart(A, B, dx, dy, pas):
    """écart de hauteur entre A décalé de (dx, dy) mètres et B : (milieu, dispersion, nombre de cases)"""
    H, W = A.shape; T = np.array([[1, 0, dx / pas], [0, 1, -dy / pas]], 'f4'); q = cv2.warpAffine(np.nan_to_num(A, nan=-9999.).astype('f4'), T, (W, H), flags=1, borderValue=-9999.); v = cv2.warpAffine((~np.isnan(A)).astype('f4'), T, (W, H), flags=1); g = (v > .999) & ~np.isnan(B); r = (q - B)[g]
    if len(r) < 200: return 0., 1e9, len(r)
    m = np.median(r); return float(m), float(np.mean(np.minimum(np.abs(r - m), 1.5))), len(r)


def cale(M, mns, x0, y1, pas, zone, dit=print, portee=6.):
    """cherche le décalage (dx, dy, dz) à ajouter au maillage. mns : hauteurs de référence, coin haut gauche (x0, y1). zone : emprise utile"""
    c0, c1 = int((zone[0] - x0) / pas), int((zone[2] - x0) / pas); r0, r1 = int((y1 - zone[3]) / pas), int((y1 - zone[1]) / pas); H, W = mns.shape; c0, c1, r0, r1 = max(c0, 0), min(c1, W), max(r0, 0), min(r1, H); B = mns[r0:r1, c0:c1].astype('f8'); A, sens = dessus(M, x0 + c0 * pas, y1 - r1 * pas, c1 - c0, r1 - r0, pas); n = int((~np.isnan(A)).sum())
    if n < 400: return None, dict(cases=n)
    b = (0., 0., ecart(A, B, 0, 0, pas)); G = [(b[2][1], 0., 0.)]
    for p, q in ((1., portee), (.5, 1.), (.25, .5), (.1, .2), (.05, .05)):
        cx, cy = b[0], b[1]
        for dx in np.arange(cx - q, cx + q + 1e-6, p):
            for dy in np.arange(cy - q, cy + q + 1e-6, p):
                e = ecart(A, B, dx, dy, pas)
                if e[1] < b[2][1] - 1e-9 and e[2] > .5 * n: b = (float(dx), float(dy), e)
    dx, dy, (dz, disp, k) = b; r = np.abs(ecart_carte(A, B, dx, dy, pas) - dz); r = r[~np.isnan(r)]
    return np.array([dx, dy, -dz]), dict(cases=k, couverture=n / A.size, dispersion=disp, median=float(np.median(r)), bon=float((r < .3).mean()), inverse=sens[1] > 3 * sens[0], avant=G[0][0])


def ecart_carte(A, B, dx, dy, pas):
    H, W = A.shape; T = np.array([[1, 0, dx / pas], [0, 1, -dy / pas]], 'f4'); q = cv2.warpAffine(np.nan_to_num(A, nan=-9999.).astype('f4'), T, (W, H), flags=1, borderValue=-9999.); v = cv2.warpAffine((~np.isnan(A)).astype('f4'), T, (W, H), flags=1)
    return np.where(v > .999, q - B, np.nan)
