"""Un mur vu de face dans le maillage : couleur, relief par rapport au plan de la façade, et ce qui dépasse."""
import numpy as np, cv2
from scipy import ndimage as nd
PAS = .025


def pose(idx, cle, n):
    """pour chaque case, l'indice du point de plus grande clé"""
    o = np.argsort(cle, kind='stable'); r = np.full(n, -1, 'i8'); r[idx[o]] = o; return r


def bouche(C, D, V, k=2):
    """petits trous entre les points : moyenne des voisins, sur k cases au plus"""
    C = C.astype('f4'); D = D.astype('f4'); v = V.astype('f4')
    for _ in range(k):
        s = cv2.blur(v, (3, 3)); q = (v == 0) & (s > .2)
        if not q.any(): break
        for c in range(3): C[..., c][q] = (cv2.blur(C[..., c] * v, (3, 3)) / np.maximum(s, 1e-6))[q]
        D[q] = (cv2.blur(D * v, (3, 3)) / np.maximum(s, 1e-6))[q]; v[q] = 1
    return C, D, v > 0


def plan(t, z, d, L):
    """droite d = a + b t du nu de la façade : la profondeur la plus fréquente, puis un ajustement serré"""
    g = np.abs(d) < 1.3; t, z, d = t[g], z[g], d[g]
    if len(d) < 60: return None
    k = np.unique(np.stack([np.floor(t / .1), np.floor(z / .1), np.floor(d / .04)], 1).astype('i8'), axis=0, return_index=True)[1]; t, z, d = t[k], z[k], d[k]; h, e = np.histogram(d, np.arange(-1.3, 1.31, .04)); h = np.convolve(h, [.25, .5, 1, .5, .25], 'same'); a, b = e[h.argmax()] + .02, 0.
    for p in (.2, .12, .08, .08):
        q = np.abs(d - a - b * t) < p
        if q.sum() < 40: return None
        if np.ptp(t[q]) > 1.2: b, a = np.polyfit(t[q], d[q], 1); b = float(np.clip(b, -.06, .06)); a = float(np.median(d[q] - b * t[q]))
        else: a, b = float(np.median(d[q])), 0.
    return a, b, float(q.mean())


def face(M, w, pas, couleur=True):
    """points de la bande de mur : t le long du mur, z, d devant le mur (mètres), couleur, orientation"""
    a, u, n, L = w['a'], w['u'], w['n'], w['L']; zb, zt = float(np.min(w['bas'])) - .4, float(np.max(w['haut'])) + .35; Q = np.array([a - u * .1, a + u * (L + .1)]); E = np.concatenate([Q + n * 2.4, Q - n * 1.4])
    def tri(P):
        p = P[..., :2] - a; d, t = p @ n, p @ u; return (d.max(1) > -1.35) & (d.min(1) < 2.35) & (t.max(1) > -.1) & (t.min(1) < L + .1)
    T = []
    for X, C, N in M.morceaux([*E.min(0), zb], [*E.max(0), zt], pas, tri, couleur):
        p = X[:, :2] - a; d, t = (p @ n).astype('f4'), (p @ u).astype('f4'); f = ((N[:, :2] @ n) * M.sens).astype('f4'); g = (t >= 0) & (t < L) & (d > -1.35) & (d < 2.35) & ((f > -.35) | (np.abs(N).sum(1) == 0))
        if g.any(): T.append((t[g], X[g, 2].astype('f4'), d[g], C[g], f[g]))
    return [np.concatenate(v) for v in zip(*T)] if T else None


def nu(M, w):
    """décalage du nu de la façade par rapport au mur du modèle, lu vite et de loin"""
    q = face(M, w, .08, False)
    if q is None or len(q[0]) < 200: return None
    t, z, d, _, f = q; g = (f > .55) | (f == 0); return plan(t[g], z[g], d[g], w['L'])


def releve(M, w):
    """w : mur du modèle (a, u, n, L, t, haut, bas, zsol). Renvoie None si le maillage n'a rien ici."""
    L = w['L']; q = face(M, w, PAS * .85)
    if q is None or len(q[0]) < 200: return None
    t, z, d, C, f = q; g = (f > .55) | (f == 0); o = plan(t[g], z[g], d[g], L)
    if o is None: return None
    zb, zt = float(np.min(w['bas'])) - .4, float(np.max(w['haut'])) + .35; d = d - o[0] - o[1] * t; top = zt - w['zsol']; W, H = max(1, int(round(L / PAS))), int(round((zt - zb) / PAS)); j = (t / PAS).astype(int).clip(0, W - 1); i = ((zt - z) / PAS).astype(int).clip(0, H - 1); k = i * W + j
    def couche(s):
        r = pose(k[s], d[s], H * W); v = r >= 0; c_, d_ = np.zeros((H * W, 3), 'u1'), np.zeros(H * W, 'f4'); c_[v] = C[s][r[v]]; d_[v] = d[s][r[v]]; return bouche(c_.reshape(H, W, 3), d_.reshape(H, W), v.reshape(H, W))
    Cm, Dm, Vm = couche((d > -.75) & (d <= .3)); Ca, Da, Va = couche(d > .3)
    x = (np.arange(W) + .5) * PAS / L; hz = np.interp(x, w['t'], w['haut']) - w['zsol']; bz = np.interp(x, w['t'], w['bas']) - w['zsol']; zz = top - (np.arange(H) + .5) * PAS; dans = (zz[:, None] < hz[None] - .02) & (zz[:, None] > bz[None] - .05)
    return dict(couleur=Cm, relief=Dm, vu=Vm, avant=Ca, saillie=np.where(Va, Da, 0), devant=Va, dans=dans, top=top, L=L, decal=(o[0], o[1]), net=o[2], couverture=float((Vm & dans).sum() / max(1, dans.sum())), z=zz, sol=bz, haut=hz)


def saillies(R):
    """ce qui dépasse de plus de 30 cm : balcons, stores, débords de toit, plantes, le reste"""
    S = R['saillie'] * R['devant']; V = R['devant'] & R['dans']; H, W = V.shape; z = R['z']; O = []; V = nd.binary_opening(V, np.ones((3, 5))); lb, n = nd.label(V)
    for k, s in enumerate(nd.find_objects(lb), 1):
        m = lb[s] == k; l, h = m.any(0).sum() * PAS, m.any(1).sum() * PAS
        if l < .45 or h < .1 or m.sum() * PAS * PAS < .08: continue
        d = S[s]; j0, j1 = s[1].start, s[1].stop; z1, z0 = z[s[0].start] + PAS / 2, z[s[0].stop - 1] - PAS / 2; c = R['avant'][s][m]; prof = float(np.percentile(d[m], 90)); r = np.array([np.median(d[i][m[i]]) if m[i].sum() > 3 else np.nan for i in range(m.shape[0])]); ok = ~np.isnan(r); pente = float(np.polyfit(np.arange(len(r))[ok] * PAS, r[ok], 1)[0]) if ok.sum() > 6 else 0.
        v = r[ok]; tete = float(np.median(v[:max(2, int(.1 / PAS))]) / max(prof, .01)) if len(v) > 8 else 1.     # un store part du mur et s'en éloigne en descendant ; un balcon s'en détache d'un coup
        coin = float(R['haut'][j0:j1].max() - z1); bas = float(z0 - R['sol'][j0:j1].min()); vert = float(((c[:, 1] > c[:, 0] * 1.04) & (c[:, 1] > c[:, 2] * 1.04)).mean()); plein = float(m.mean()); t0, t1 = j0 * PAS, j1 * PAS; coul = np.median(c, 0)
        if coin < .25 and h < .9: g = 'toit'
        elif vert > .5: g = 'plante'
        elif bas < 1.2: g = 'sol'
        elif bas > 1.7 and h < 1.6 and l > .9 and tete < .74 and pente > .05: g = 'store'
        elif l >= .8 and .35 < prof < 2.3 and h < 2.2: g = 'balcon'
        else: g = 'autre'
        O.append(dict(genre=g, t0=t0, t1=t1, z0=z0, z1=z1, prof=prof, pente=pente, tete=tete, plein=plein, couleur=coul, masque=(s, m)))
    return O
