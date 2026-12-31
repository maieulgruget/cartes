"""Ce qui est posé dehors : tout ce qui dépasse du sol de 15 cm à 2,60 m, hors des bâtiments. Chaque volume est mesuré, puis reçoit un nom proposé d'après sa taille, à corriger à l'œil."""
import numpy as np, cv2
from scipy import ndimage as nd
P = .05                           # case de 5 cm
BAS, HAUT = .15, 2.6


def carte(M, relief, emprises, zone, dit=print, dalle=16., marge=3.):
    """hauteur du dessus (sous 2,60 m), hauteur maximale, couleur vue de dessus : trois images de la zone, ligne 0 au nord"""
    x0, y0, x1, y1 = zone; W, H = int(round((x1 - x0) / P)), int(round((y1 - y0) / P)); Z = np.full((H, W), np.nan, 'f4'); TT = np.full((H, W), np.nan, 'f4'); C = np.zeros((H, W, 3), 'u1'); CH = np.zeros((H, W, 3), 'u1'); SOL = np.zeros((H, W), 'f4')
    X, Y = x0 + (np.arange(W) + .5) * P, y1 - (np.arange(H) + .5) * P; bat = np.zeros((H, W), 'u1')
    for e in emprises: cv2.fillPoly(bat, [np.stack([(np.array(e)[:, 0] - x0) / P * 16, (y1 - np.array(e)[:, 1]) / P * 16], 1).round().astype('i4')], 1, shift=4)
    nx, ny = int(np.ceil((x1 - x0) / dalle)), int(np.ceil((y1 - y0) / dalle)); fait = 0
    for a in range(ny):
        for b in range(nx):
            c0, c1, r0, r1 = int(b * dalle / P), min(int((b + 1) * dalle / P), W), int(a * dalle / P), min(int((a + 1) * dalle / P), H)
            if bat[r0:r1, c0:c1].all() or c1 <= c0 or r1 <= r0: continue
            g = relief(*np.meshgrid(X[c0:c1], Y[r0:r1])).astype('f4'); SOL[r0:r1, c0:c1] = g; lo, hi = [x0 + c0 * P, y1 - r1 * P], [x0 + c1 * P, y1 - r0 * P]; zmin, zmax = float(g.min()) - 1., float(g.max()) + 30.; w, h = c1 - c0, r1 - r0; bas = np.full(w * h, -9., 'f4'); top = np.full(w * h, -9., 'f4'); cb = np.zeros((w * h, 3), 'u1'); ch = np.zeros((w * h, 3), 'u1')
            for q, c, _ in M.morceaux([*lo, zmin], [*hi, zmax], P * .8):
                j = ((q[:, 0] - lo[0]) / P).astype(int).clip(0, w - 1); i = ((hi[1] - q[:, 1]) / P).astype(int).clip(0, h - 1); k = i * w + j; z = q[:, 2] - g.ravel()[k]
                for t, coul, f in ((bas, cb, z < HAUT), (top, ch, z > -9)):
                    kk, zz, cc = k[f], z[f], c[f]; o = np.argsort(zz, kind='stable'); kk, zz, cc = kk[o], zz[o], cc[o]; u, d = np.unique(kk[::-1], return_index=True); d = len(kk) - 1 - d; m = zz[d] > t[u]; t[u[m]] = zz[d][m]; coul[u[m]] = cc[d][m]
            f = lambda v: np.where(v > -9, v, np.nan).reshape(h, w); Z[r0:r1, c0:c1] = f(bas); TT[r0:r1, c0:c1] = f(top); C[r0:r1, c0:c1] = cb.reshape(h, w, 3); CH[r0:r1, c0:c1] = ch.reshape(h, w, 3); fait += 1
        dit(f'\r  sol : rangée {a + 1} sur {ny}', end='')
    dit('')
    # le sol du maillage peut s'écarter du relief de référence de quelques décimètres : on corrige par l'écart le plus courant autour de chaque point
    k = int(.5 / P); h_, w_ = H // k, W // k; v = np.where(bat > 0, np.nan, Z)[:h_ * k, :w_ * k].reshape(h_, k, w_, k).transpose(0, 2, 1, 3).reshape(h_, w_, -1)
    with np.errstate(all='ignore'):
        import warnings; warnings.simplefilter('ignore'); m = np.nanpercentile(v, 20, axis=2)
    m = np.where(np.abs(m) < .6, m, np.nan); n = 9; q = np.pad(m, n, constant_values=np.nan); f = np.lib.stride_tricks.sliding_window_view(q, (2 * n + 1, 2 * n + 1)); d = np.nanmedian(f.reshape(h_, w_, -1), axis=2); d = np.nan_to_num(d); d = cv2.resize(cv2.GaussianBlur(d.astype('f4'), (0, 0), 1.5), (W, H), interpolation=cv2.INTER_LINEAR)
    return dict(bas=Z - d, haut=TT - d, couleur=C, vue=CH, bati=bat, x0=x0, y1=y1, sol=SOL + d, ecart=d)


GENRES = dict(voiture='voiture', deux_roues='deux-roues', banc='banc', jardiniere='jardinière ou bac', muret='muret', corbeille='corbeille ou poubelle', conteneur='conteneur', potelet='potelet ou borne', poteau='poteau, mât ou tronc', haie='haie ou massif', table='table ou terrasse', autre='à préciser')


def nomme(l, w, h, plein, vert, monte, rugueux=1.):
    """nom proposé d'après les dimensions (mètres), le remplissage du rectangle, la part de vert, le dessus lisse ou non (mètres), et la présence d'un fût au-dessus de 2,60 m"""
    if monte > .25 and l < 1.1: return 'poteau', .7
    if vert > .45 and l * w > .5 and rugueux > .035: return 'haie', .6
    if 3.2 < l < 5.8 and 1.35 < w < 2.4 and 1.1 < h < 2.3: return 'voiture', .85
    if l < .45 and w < .4 and .45 < h < 1.35: return 'potelet', .6 if l < .3 else .45
    if l > 2. and w < .75 and .25 < h < 1.6 and plein > .55 and l / w > 3.2: return 'muret', .65
    if .85 < l < 2.1 and .7 < w < 1.45 and .95 < h < 1.9 and plein > .7: return 'conteneur', .6
    if .3 < l < .95 and .3 < w < .85 and .65 < h < 1.4 and plein > .6: return 'corbeille', .5
    if 1.1 < l < 2.6 and .3 < w < .95 and .28 < h < 1.05 and l / w > 1.7: return 'banc', .55 if h < .62 or plein < .8 else .4
    if .4 < l < 3.2 and .35 < w < 1.8 and .25 < h < 1.05 and plein > .6: return 'jardiniere', .5
    if 1.4 < l < 2.4 and .3 < w < 1. and .7 < h < 1.4: return 'deux_roues', .4
    return 'autre', .2


def trouve(K, connus=(), mini=.03):
    """liste des volumes posés au sol"""
    Z, H_, bat = K['bas'], K['haut'], K['bati']; dist = cv2.distanceTransform((1 - bat).astype('u1'), 2, 5) * P; m = np.nan_to_num(Z, nan=0.) > BAS; m &= dist > .35; m = cv2.morphologyEx(m.astype('u1'), 3, np.ones((3, 3), 'u1')); lb, n = nd.label(m, np.ones((3, 3))); O = []
    for k, s in enumerate(nd.find_objects(lb), 1):
        f = lb[s] == k; a = f.sum() * P * P
        if a < mini or a > 60: continue
        z = Z[s][f]; z = z[~np.isnan(z)]
        if len(z) < 6: continue
        h = float(np.percentile(z, 92))
        if h < .22: continue
        i, j = np.where(f); c, (l, w), an = cv2.minAreaRect(np.stack([j, i], 1).astype('f4')); l, w = (l + 1) * P, (w + 1) * P
        if w > l: l, w, an = w, l, an + 90
        t = K['couleur'][s][f & (np.nan_to_num(Z[s], nan=0.) > .5 * h)].astype('f4'); col = np.median(t, 0) if len(t) else np.array([128.] * 3); vert = float(((t[:, 1] > t[:, 0] * 1.05) & (t[:, 1] > t[:, 2] * 1.08)).mean()) if len(t) else 0.; plein = float(min(1., a / max(l * w, 1e-6))); monte = float((np.nan_to_num(H_[s][f], nan=0.) > HAUT + .3).mean())
        r = Z[s][cv2.erode(f.astype('u1'), np.ones((3, 3), 'u1')) > 0]; r = r[r > .7 * h]; rugueux = float(np.std(r)) if len(r) > 12 else 0.
        g, note = nomme(l, w, h, plein, vert, monte, rugueux); x, y = K['x0'] + (s[1].start + c[0] + .5) * P, K['y1'] - (s[0].start + c[1] + .5) * P; o = dict(genre=g, note=note, x=x, y=y, z=float(K['sol'][min(int(s[0].start + c[1]), Z.shape[0] - 1), min(int(s[1].start + c[0]), Z.shape[1] - 1)]), l=l, w=w, h=h, angle=float(-an % 180), aire=a, plein=plein, vert=vert, monte=monte, rugueux=rugueux, coul='%02x%02x%02x' % tuple(int(v) for v in col))
        d = min(((np.hypot(x - q['x'], y - q['y']), q['t']) for q in connus), default=(9e9, '')); o['maquette'] = d[1] if d[0] < max(.8, l / 2) else ''
        O.append(o)
    return O
