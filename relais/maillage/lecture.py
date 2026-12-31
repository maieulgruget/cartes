"""Lecture d'une façade vue de face : le réseau propose des ouvertures, le relief du maillage les confirme ou non, les couleurs sont mesurées dans l'image."""
import os, sys, numpy as np, cv2
import murs as U
TYPES = 'ofnqpGW'                 # o volets ouverts, f volets fermés, n fenêtre, q porte-fenêtre ou porte vitrée, p porte, G garage, W vitrine
PX = .05; C = .2                  # taille d'un pixel lu par le réseau, et d'une case de sa réponse, en mètres


class Reseau:
    def __init__(s, chemin=None):
        chemin = chemin or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'facades.onnx')
        try: import onnxruntime as o
        except ImportError: sys.exit('Il manque le module onnxruntime. À lancer une fois :\n  python -m pip install onnxruntime')
        o.set_default_logger_severity(3); q = o.InferenceSession(chemin, providers=['CPUExecutionProvider']); s.f = lambda x: q.run(None, {'image': x})[0]
    def __call__(s, img, V):
        """image RVB à 5 cm, zone lisible -> cartes (centres 3, types 7, distances 12, matières 4), moyenne avec l'image retournée"""
        H, W = img.shape[:2]; h, w = max(256, (H + 63) // 32 * 32), max(256, (W + 63) // 32 * 32); a = np.full((h, w, 3), 128, 'f4'); a[16:16 + H, 16:16 + W] = np.where(V[..., None], img, 128); x = (a / 255).astype('f4').transpose(2, 0, 1)[None]
        u = s.f(x)[0]; v = s.f(x[..., ::-1].copy())[0][..., ::-1]; v = v[[0, 1, 2, *range(3, 10), *[10 + k for k in (1, 0, 2, 3, 5, 4, 6, 7, 9, 8, 10, 11)], *range(22, 26)]]; return (u + v) / 2


def propose(S, top, seuil=.12):
    """boîtes (genre 0 baie, 1 balcon, 2 store ; note ; x0, x1, z0, z1 ; probabilités de type)"""
    p = 1 / (1 + np.exp(-S[:3])); t = S[3:10]; b = S[10:22]; H, W = p.shape[1:]; o = []
    for k in range(3):
        q = p[k]; m = np.pad(q, 1); pic = np.ones_like(q, bool)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                if di or dj: pic &= q >= m[1 + di:H + 1 + di, 1 + dj:W + 1 + dj]
        for i, j in zip(*np.where(pic & (q > seuil))):
            l, r, ba, h = b[k * 4:k * 4 + 4, i, j]; x, z = -.8 + (j + .5) * C, top + .8 - (i + .5) * C; e = np.exp(t[:, i, j] - t[:, i, j].max()); o.append(dict(k=k, note=float(q[i, j]), x0=float(x - l), x1=float(x + r), z0=float(z - ba), z1=float(z + h), types=e / e.sum()))
    return o


def garde(L, nms=.3):
    """un seul candidat par ouverture"""
    G = []
    for v in sorted(L, key=lambda v: -v['note']):
        ok = True
        for u in G:
            if u['k'] != v['k']: continue
            w = min(u['x1'], v['x1']) - max(u['x0'], v['x0']); h = min(u['z1'], v['z1']) - max(u['z0'], v['z0'])
            if w > 0 and h > 0:
                i = w * h; a, b = ((q['x1'] - q['x0']) * (q['z1'] - q['z0']) for q in (u, v))
                if i / (a + b - i) > nms or i / min(a, b) > .7: ok = False; break
        if ok: G.append(v)
    return G


def reduit(R):
    """image à 5 cm et zone lisible, en laissant de côté ce qui dépasse du mur"""
    V = (R['vu'] & R['dans']).astype('f4'); W, H = max(1, round(R['L'] / PX)), max(1, round(len(R['z']) * U.PAS / PX)); p = cv2.resize(V, (W, H), interpolation=cv2.INTER_AREA); q = cv2.resize(R['couleur'] * V[..., None], (W, H), interpolation=cv2.INTER_AREA) / np.maximum(p, 1e-3)[..., None]; return q, p > .4


def reduit2(R):
    """la même image, mais telle qu'on la verrait de face : balcons et stores devant le mur"""
    V = ((R['vu'] | R['devant']) & R['dans']).astype('f4'); A = np.where(R['devant'][..., None], R['avant'], R['couleur']); W, H = max(1, round(R['L'] / PX)), max(1, round(len(R['z']) * U.PAS / PX)); p = cv2.resize(V, (W, H), interpolation=cv2.INTER_AREA); q = cv2.resize(A * V[..., None], (W, H), interpolation=cv2.INTER_AREA) / np.maximum(p, 1e-3)[..., None]; return q, p > .4


def recul(R, b):
    """creux d'une baie : relief médian au milieu, moins celui de son tour (mètres, négatif si la baie est en retrait)"""
    D = R['relief']; M = R['vu'] & R['dans'] & ~R['devant']; H, W = D.shape; j0, j1, i0, i1 = max(int(b['x0'] / U.PAS), 0), min(int(b['x1'] / U.PAS), W), max(int((R['top'] - b['z1']) / U.PAS), 0), min(int((R['top'] - b['z0']) / U.PAS), H)
    if j1 - j0 < 8 or i1 - i0 < 8: return 0.
    a, c = (j1 - j0) // 5, (i1 - i0) // 5; x = D[i0 + c:i1 - c, j0 + a:j1 - a][M[i0 + c:i1 - c, j0 + a:j1 - a]]; m, e = int(.3 / U.PAS), int(.08 / U.PAS); s = (slice(max(0, i0 - m), i1 + m), slice(max(0, j0 - m), j1 + m)); t = M[s].copy(); y0, x0 = s[0].start, s[1].start; t[max(0, i0 - e - y0):i1 + e - y0, max(0, j0 - e - x0):j1 + e - x0] = 0; y = D[s][t]
    return float(np.median(x) - np.median(y)) if len(x) > 20 and len(y) > 20 else 0.


# ---------------------------------------------------------------- couleurs
def hexa(c): return '%02x%02x%02x' % tuple(int(v) for v in np.clip(np.round(c), 0, 255))


def lab(c): return cv2.cvtColor(np.asarray(c, 'f4').reshape(1, -1, 3) / 255, cv2.COLOR_RGB2LAB)[0]


def dominante(P, n=4):
    """teinte qui domine dans un lot de pixels : centre du plus gros groupe"""
    P = np.asarray(P, 'f4').reshape(-1, 3)
    if len(P) < 30: return np.median(P, 0) if len(P) else None
    P = P[np.random.default_rng(0).choice(len(P), min(len(P), 5000), replace=False)]; L = lab(P) * np.array([.5, 1, 1], 'f4'); _, l, _ = cv2.kmeans(L, min(n, len(P) // 8), None, (3, 20, .5), 1, cv2.KMEANS_PP_CENTERS); l = l.ravel(); k = np.bincount(l).argmax(); return np.median(P[l == k], 0)


def eclaircit(c):
    """facteur qui ramène un enduit photographié à une clarté courante : 228 pour un enduit clair, moins pour une teinte vive"""
    m = max(float(np.max(c)), 1.); s = (m - float(np.min(c))) / m; return float(np.clip((228 - 75 * np.clip(s - .12, 0, .55)) / m, .75, 2.6))


# ---------------------------------------------------------------- du réseau et du relief aux éléments du relevé
SUR, DOUTE = .45, .28


def aligne(L, cles, tol):
    """ouvertures d'un même étage : appuis, linteaux et tailles presque égaux ramenés à la même valeur"""
    for c in cles:
        v = sorted(L, key=lambda e: e[c]); i = 0
        while i < len(v):
            j = i + 1
            while j < len(v) and v[j][c] - v[j - 1][c] < tol * .5 and v[j][c] - v[i][c] < tol: j += 1
            if j - i > 1:
                m = float(np.average([e[c] for e in v[i:j]], weights=[e['note'] for e in v[i:j]]))
                for e in v[i:j]: e[c] = m
            i = j


def elements(R, N):
    """lecture complète d'un mur : liste d'éléments {t, x, z, l, h, coul, note, creux, sur} et teinte de l'enduit"""
    im, v = reduit(R); im2, v2 = reduit2(R); L = garde(propose(N(im, v), R['top']) + propose(N(im2, v2), R['top'])); S = U.saillies(R); sol = lambda x: float(R['sol'][int(np.clip(x / U.PAS, 0, len(R['sol']) - 1))]); O = []; larg = R['L']
    # ---- balcons et stores : le relief d'abord, le réseau pour départager
    B = [o for o in L if o['k'] > 0]; pris = set()
    def commun(a, b):
        w = min(a['t1'], b['x1']) - max(a['t0'], b['x0']); h = min(a['z1'], b['z1']) - max(a['z0'], b['z0']); return max(w, 0) * max(h, 0) / max((a['t1'] - a['t0']) * (a['z1'] - a['z0']), 1e-6)
    for s in S:
        s['prof'] = float(s['prof']); q = max(((commun(s, b) * b['note'], i) for i, b in enumerate(B)), default=(0, -1)); g = s['genre']
        if q[0] > .12:
            pris.add(q[1])
            if g in ('balcon', 'store', 'autre') and B[q[1]]['note'] > .3 and s['prof'] > .35: g = 'balcon' if B[q[1]]['k'] == 1 else 'store'
        s['genre'] = g
        if g == 'balcon': O.append(dict(t='B', x=(s['t0'] + s['t1']) / 2, z=max(s['z0'] + .18, s['z1'] - 1.05), l=s['t1'] - s['t0'], h=min(s['prof'], 2.4), brut=s['couleur'], note=min(1., .6 + q[0]), creux=s['prof']))
        elif g == 'store': O.append(dict(t='S', x=(s['t0'] + s['t1']) / 2, z=s['z1'] + .05, l=s['t1'] - s['t0'], h=min(max(s['prof'], .4), 3.), brut=s['couleur'], note=min(1., .55 + q[0]), creux=s['prof']))
    for i, b in enumerate(B):               # garde-corps au nu du mur : vu par le réseau seulement
        if i not in pris and b['k'] == 1 and b['note'] > .45: O.append(dict(t='B', x=(b['x0'] + b['x1']) / 2, z=b['z0'] + .12, l=b['x1'] - b['x0'], h=.1, brut=None, note=b['note'] - .1, creux=0.))
    # ---- ouvertures
    for o in L:
        if o['k']: continue
        r = recul(R, o); n = o['note'] + (.25 if -.6 < r < -.045 else 0) - (.12 if abs(r) < .02 else 0); x0, x1, z0, z1 = max(o['x0'], .02), min(o['x1'], larg - .02), o['z0'], o['z1']; l, h, x = x1 - x0, z1 - z0, (x0 + x1) / 2
        if n < DOUTE or l < .28 or h < .28: continue
        y = z0 - sol(x); p = o['types'].copy()                                          # hauteur du bas au-dessus du trottoir
        for t, k in (('p', 1.0), ('G', .9), ('W', 1.3)): p[TYPES.index(t)] *= .05 if y > k else 1.
        if y > .55: p[TYPES.index('q')] *= .5 if h > 1.7 else .1
        if h < 1.5:
            for t in 'pqG': p[TYPES.index(t)] *= .1
        if l > 1.7: p[TYPES.index('p')] *= .2
        if l < 1.5: p[TYPES.index('G')] *= .2; p[TYPES.index('W')] *= .3
        t = TYPES[int(p.argmax())]
        if t in 'pqGW' and abs(y) < .5: z0 = sol(x); h = z1 - z0
        O.append(dict(t=t, x=x, z=z0, l=l / 2 if t == 'o' else l, h=h, note=float(min(1., n)), creux=float(r), brut=None))
    # ---- couleurs : l'enduit, puis chaque élément
    libre = v & v2; xx = (np.arange(im.shape[1]) + .5) * PX; zz = R['top'] - (np.arange(im.shape[0]) + .5) * PX
    def zone(x0, x1, z0, z1): return np.ix_((zz > z0) & (zz < z1), (xx > x0) & (xx < x1))
    for e in O:
        d = e['l'] if e['t'] == 'o' else e['l'] / 2; libre[zone(e['x'] - d - .12, e['x'] + d + .12, e['z'] - .15 if e['t'] != 'S' else e['z'] - 1.2, e['z'] + e['h'] + .12 if e['t'] not in 'BS' else e['z'] + 1.1)] = 0
    P = im[libre]; enduit = dominante(P) if len(P) > 150 else dominante(im[v]) if v.sum() > 50 else np.array([215., 205., 190.])
    for e in O:
        x, z, l, h, t = e['x'], e['z'], e['l'], e['h'], e['t']
        if e['brut'] is not None: c = e['brut']
        elif t == 'o':
            q = [im[zone(a, b, z + .1 * h, z + .9 * h)].reshape(-1, 3) for a, b in ((x - l * .95, x - l * .58), (x + l * .58, x + l * .95))]; c = dominante(np.concatenate(q))
        else: c = dominante(im[zone(x - l * .4, x + l * .4, z + .12 * h, z + .88 * h)])
        e['brut'] = [round(float(q), 1) for q in (c if c is not None else (130, 130, 130))]
    for a in ('ofn', 'pqGW'):
        for G in (sorted([e for e in O if e['t'] in a], key=lambda e: e['z']),):
            aligne(G, ('z',), .22)
            for z in {e['z'] for e in G}: q = [e for e in G if e['z'] == z]; aligne(q, ('h',), .3); [aligne([e for e in q if e['t'] == t], ('l',), .22) for t in 'ofnqpGW']
    for e in O:
        for c in ('x', 'z', 'l', 'h', 'note', 'creux'): e[c] = round(float(e[c]), 2)
        e['sur'] = bool(e['note'] >= SUR)
    return dict(elements=sorted(O, key=lambda e: (e['t'] in 'BS', round(e['z']), e['x'])), brut=[round(float(c), 1) for c in enduit])


lin = lambda c: np.where(np.asarray(c, float) > 10.3, ((np.asarray(c, float) / 255 + .055) / 1.055) ** 2.4, np.asarray(c, float) / 3294.6)
srgb = lambda c: 255 * np.where(c > .0031308, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055, 12.92 * c)


def balance(L, type_enduit):
    """Rend les couleurs comparables d'un mur à l'autre. L : murs {az : orientation en degrés, aire, brut, elements}.
    Un mur à l'ombre est photographié bleuté et sombre. La teinte moyenne des enduits, elle, ne dépend pas de l'orientation : l'écart entre
    les murs d'une même orientation et l'enduit courant du quartier donne donc la couleur de l'éclairage, qu'on retire. La clarté est réglée mur par mur."""
    if not L: return
    B = np.log(np.maximum(lin([w['brut'] for w in L]), 1e-3)); B -= B.mean(1, keepdims=True); T = np.log(lin(type_enduit)); T -= T.mean(); az = np.radians([w['az'] for w in L]); aire = np.array([min(w['aire'], 60.) for w in L]); tous = np.median(B, 0)
    for i, w in enumerate(L):
        p = aire * np.exp(4 * (np.cos(az - az[i]) - 1)); c = np.zeros(3)
        for k in range(3): o = np.argsort(B[:, k]); q = np.cumsum(p[o]); c[k] = B[o, k][np.searchsorted(q, q[-1] / 2)]
        a = min(1., p.sum() / 250.); g = np.exp(np.clip(T - (a * c + (1 - a) * tous), -.6, .6)); enduit = srgb(lin(w['brut']) * g); k = eclaircit(enduit); f = lambda v: hexa(np.clip(srgb(np.clip(lin(v) * g, 0, 1)) * k, 0, 246)); w['enduit'] = f(w['brut'])
        for e in w['elements']: e['coul'] = f(e.pop('brut'))
