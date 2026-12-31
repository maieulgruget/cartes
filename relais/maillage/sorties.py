"""Écrit le relevé sous les formes utiles : texte (format de relais/capitou/releve.txt), tableau du mobilier, modèle 3D GLB, page de contrôle."""
import csv, io, json, os, struct
from collections import defaultdict
import numpy as np

ICI = os.path.dirname(os.path.abspath(__file__))


# ---------------------------------------------------------------- texte et tableau
def nb(v): s = f'{v:.2f}'.rstrip('0').rstrip('.'); return (s.replace('0.', '.', 1) if s.startswith('0.') else s.replace('-0.', '-.', 1) if s.startswith('-0.') else s) or '0'


def texte(R):
    """une ligne par mur, au format de releve.txt ; seuls les éléments retenus y figurent"""
    o = [f"# Façades relevées dans le maillage {R['fichier']}, le {R['fait_le']}. Format : voir l'en-tête de relais/capitou/releve.txt"]
    for m in R['murs']:
        E = []
        for e in m['e']:
            if not e['ok']: continue
            v = [e['t'], nb(e['x']), nb(e['z']), nb(e['l']), nb(e['h'])]
            if e['t'] in 'of': v.append(e['c'] + 'p')
            elif e['t'] in 'pGBS': v.append(e['c'])
            elif e['t'] == 'q': v.append('e9e8e3')
            E.append(' '.join(v))
        o.append(f"{m['n']} | Q{m['q']} | {'; '.join(E)}")
    return '\n'.join(o) + '\n'


def tableau(R, origine):
    """mobilier en CSV lisible par Excel, QGIS et ArcGIS (Lambert-93)"""
    f = io.StringIO(); w = csv.writer(f, delimiter=';', lineterminator='\n'); w.writerow(['genre', 'retenu', 'confiance', 'x_l93', 'y_l93', 'altitude', 'longueur', 'largeur', 'hauteur', 'angle', 'couleur', 'deja_dans_la_maquette']); v = lambda x: f'{x:.2f}'.replace('.', ',')
    for o in R['objets']: w.writerow([o['g'], 'oui' if o['ok'] else 'à vérifier', v(o['n']), v(o['x'] + origine[0]), v(o['y'] + origine[1]), v(o['z']), v(o['l']), v(o['w']), v(o['h']), v(o['a']), '#' + o['c'], o.get('deja', '')])
    return '\ufeff' + f.getvalue()


# ---------------------------------------------------------------- modèle 3D
class Tas:
    """triangles rangés par objet et par couleur"""
    def __init__(s): s.t = defaultdict(list)
    def quad(s, n, c, a, b, d, e): s.t[n, c] += [(a, b, d), (a, d, e)]
    def tri(s, n, c, T): s.t[n, c] += list(T)
    def boite(s, n, c, o, X, Y, Z):
        """o : centre ; X, Y, Z : demi-axes"""
        o, X, Y, Z = (np.asarray(v, float) for v in (o, X, Y, Z)); p = lambda i, j, k: o + i * X + j * Y + k * Z
        for f in (((-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)), ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)), ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)), ((1, 1, -1), (-1, 1, -1), (-1, 1, 1), (1, 1, 1)), ((1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)), ((-1, 1, -1), (-1, -1, -1), (-1, -1, 1), (-1, 1, 1))): s.quad(n, c, *(p(*q) for q in f))


VITRE, CADRE, APPUI = '39434a', 'e9e8e3', 'c9b9a3'


def mur3d(T, nom, w, enduit, E):
    """un mur percé de ses ouvertures, avec embrasures, menuiseries, volets, balcons et stores"""
    a, c = np.array(w['a']), np.array(w['c']); L = float(np.hypot(*(c - a))); u = (c - a) / L; n = np.array([u[1], -u[0]]); zs = w['s']; t = np.array(w['t']) * L; ht = lambda x: float(np.interp(x, t, w['h'])) - zs; bs = lambda x: float(np.interp(x, t, w['b'])) - zs
    P = lambda x, z, d=0.: np.array([*(a + u * x + n * d), zs + z]); U, N, H = np.array([*u, 0.]), np.array([*n, 0.]), np.array([0, 0, 1.]); B = []
    for e in E:
        if e['t'] in 'BS': continue
        l = e['l'] / 2; x0, x1, z0 = max(e['x'] - l, .02), min(e['x'] + l, L - .02), e['z']; z1 = min(e['z'] + e['h'], ht(x0) - .06, ht(x1) - .06)
        if x1 - x0 > .15 and z1 - z0 > .15: B.append((x0, x1, z0, z1, e))
    X = sorted({0., L, *[float(v) for v in t if 0 < v < L], *[v for b in B for v in b[:2]]})
    for x0, x1 in zip(X[:-1], X[1:]):
        if x1 - x0 < 1e-4: continue
        m = (x0 + x1) / 2; Z = sorted((b[2], b[3]) for b in B if b[0] < m < b[1]); b0, b1 = bs(x0) - .3, bs(x1) - .3
        for z0, z1 in Z:
            if z0 > min(b0, b1) + .01: T.quad(nom, enduit, P(x0, b0), P(x1, b1), P(x1, z0), P(x0, z0))
            b0 = b1 = max(b0, b1, z1)
        if min(ht(x0), ht(x1)) > max(b0, b1): T.quad(nom, enduit, P(x0, b0), P(x1, b1), P(x1, ht(x1)), P(x0, ht(x0)))
    for x0, x1, z0, z1, e in B:
        k = e['t']; r = .03 if k == 'f' else .15; q = lambda x, z, d: P(x, z, -d); col = e['c'] if k in 'pGf' else VITRE; l, h = x1 - x0, z1 - z0
        for v in (((x0, z0), (x0, z1)), ((x1, z1), (x1, z0)), ((x0, z1), (x1, z1)), ((x1, z0), (x0, z0))): T.quad(nom, enduit, q(*v[0], 0), q(*v[0], r), q(*v[1], r), q(*v[1], 0))
        T.quad(nom, col, q(x0, z0, r), q(x1, z0, r), q(x1, z1, r), q(x0, z1, r)); bar = lambda x, z, dl, dh: T.boite(nom, CADRE, P(x, z, -r + .02), U * dl / 2, N * .025, H * dh / 2)
        if k in 'onqW':
            bar((x0 + x1) / 2, z0 + .035, l, .07); bar((x0 + x1) / 2, z1 - .03, l, .06); v = 1 if l < .66 else 2 if l < 1.75 else int(l / 1.1 + .5)
            for i in range(v + 1): bar(x0 + .03 + (l - .06) * i / v, (z0 + z1) / 2, .055, h)
        if k == 'o':
            d = min(l / 2, .62)
            for s in (-1, 1): T.boite(nom, e['c'], P((x0 + x1) / 2 + s * (l / 2 + d / 2 + .02), (z0 + z1) / 2, .045), U * d / 2, N * .02, H * h / 2)
        if k in 'ofn' and z0 > .4: T.boite(nom, APPUI, P((x0 + x1) / 2, z0 - .03, .05), U * (l / 2 + .07), N * .06, H * .03)
    for e in E:
        x, z, l, d = e['x'], e['z'], e['l'], e['h']
        if e['t'] == 'S': i = .4; p = d / np.cos(i); T.boite(nom, e['c'], P(x, z - np.sin(i) * p / 2, d / 2), U * l / 2, (N * np.cos(i) - H * np.sin(i)) * p / 2, (N * np.sin(i) + H * np.cos(i)) * .015); T.boite(nom, e['c'], P(x, z - np.tan(i) * d - .1, d), U * l / 2, N * .01, H * .1)
        elif e['t'] == 'B':
            d = max(d, .08)
            if d > .3: T.boite(nom, enduit, P(x, z - .08, d / 2), U * l / 2, N * d / 2, H * .08)
            T.boite(nom, e['c'], P(x, z + 1., d - .03), U * l / 2, N * .025, H * .02); k = max(1, int(l / .22))
            for i in range(k + 1): T.boite(nom, e['c'], P(x - l / 2 + .02 + (l - .04) * i / k, z + .5, d - .03), U * .01, N * .01, H * .5)
            if d > .3:
                for s in (-1, 1): T.boite(nom, e['c'], P(x + s * (l / 2 - .02), z + 1., d / 2), U * .02, N * d / 2, H * .02); T.boite(nom, e['c'], P(x + s * (l / 2 - .02), z + .5, d / 2), U * .008, N * d / 2, H * .012)


def glb(R, ref, meta, sol=None):
    """modèle léger : un objet par bâtiment, un par volume posé au sol, le terrain. Mètres, axe y vers le haut comme le veut le format."""
    T = Tas(); lus = {m['n']: m for m in R['murs']}; col = ['%02x%02x%02x' % tuple(int(v) for v in c) for c in ref['toit_c']]; base = {}
    for m in R['murs']: base.setdefault(m['n'].split('.')[0], m['q'])
    for w in meta['murs']:
        ib = w['n'].split('.')[0]; m = lus.get(w['n']); mur3d(T, f'batiment_{ib}', w, m['q'] if m else base.get(ib, 'ddd0bb'), [e for e in m['e'] if e['ok']] if m else [])
    p = ref['toit_p'] / 100.; tr = np.cumsum(ref['toit_i'], 0); b = ref['toit_b'][tr[:, 0]]
    for k in np.unique(b): T.tri(f'batiment_{k}', col[k], p[tr[b == k]])
    for i, o in enumerate(R['objets']):
        if not o['ok'] or o.get('deja'): continue
        an = np.radians(o['a']); X = np.array([np.cos(an), np.sin(an), 0]); T.boite(f"{o['g']}_{i}", o['c'], [o['x'], o['y'], o['z'] + o['h'] / 2], X * o['l'] / 2, np.array([-X[1], X[0], 0]) * o['w'] / 2, [0, 0, o['h'] / 2])
    if sol is not None:
        g = np.arange(-160, 161, 4.); X, Y = np.meshgrid(g, g); Z = sol(X, Y); G = np.stack([X, Y, Z], -1); A, B, C, D = G[:-1, :-1], G[:-1, 1:], G[1:, 1:], G[1:, :-1]; T.tri('terrain', 'b9b4a8', np.concatenate([np.stack([A, B, C], 2).reshape(-1, 3, 3), np.stack([A, C, D], 2).reshape(-1, 3, 3)]))
    lin = lambda h: [round(((v / 255 + .055) / 1.055) ** 2.4 if v > 10 else v / 255 / 12.92, 4) for v in (int(h[i:i + 2], 16) for i in (0, 2, 4))]; mats = {}; M, N, A, V, buf = [], [], [], [], bytearray(); objets = defaultdict(list)
    proche = lambda h: h if h == VITRE else ''.join('%02x' % min(250, round(int(h[i:i + 2], 16) / 12) * 12) for i in (0, 2, 4)); G = defaultdict(list)         # teintes voisines réunies : moins de matières à gérer
    for (n, c), t in T.t.items(): G[n, proche(c)] += t
    for (n, c), t in G.items(): objets[n].append((c, np.asarray(t, 'f8')))
    for n, L in objets.items():
        prim = []
        for c, t in L:
            q = np.stack([t[..., 0], t[..., 2], -t[..., 1]], -1).reshape(-1, 3).astype('<f4'); f = q.reshape(-1, 3, 3); k = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]); k /= np.maximum(np.linalg.norm(k, axis=1), 1e-9)[:, None]; k = np.repeat(k, 3, 0).astype('<f4')
            for d, x in ((q, 1), (k, 0)):
                V.append(dict(buffer=0, byteOffset=len(buf), byteLength=d.nbytes, target=34962)); buf += d.tobytes(); a = dict(bufferView=len(V) - 1, componentType=5126, count=len(d), type='VEC3')
                if x: a.update(min=[float(v) for v in d.min(0)], max=[float(v) for v in d.max(0)])
                A.append(a)
            if c not in mats: mats[c] = len(mats)
            prim.append(dict(attributes=dict(POSITION=len(A) - 2, NORMAL=len(A) - 1), material=mats[c]))
        M.append(dict(name=n, primitives=prim)); N.append(dict(name=n, mesh=len(M) - 1))
    J = dict(asset=dict(version='2.0', generator='relais/maillage', extras=dict(origine_lambert93=meta['origine'], altitudes='IGN69', source=R['fichier'])), scene=0, scenes=[dict(nodes=list(range(len(N))))], nodes=N, meshes=M, accessors=A, bufferViews=V, buffers=[dict(byteLength=len(buf))], materials=[dict(name='#' + c, doubleSided=True, pbrMetallicRoughness=dict(baseColorFactor=[*lin(c), 1.], metallicFactor=0., roughnessFactor=.25 if c == VITRE else .9)) for c in mats])
    j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); buf += b'\0' * (-len(buf) % 4); return struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf)


# ---------------------------------------------------------------- page de contrôle
def controle(R, images, plan, meta):
    """page unique, sans rien aller chercher ailleurs ; images : mur -> jpeg en base64 ; plan : vue de dessus du mobilier"""
    s = open(os.path.join(ICI, 'controle.html'), encoding='utf-8').read(); d = json.dumps(dict(releve=R, images=images, plan=plan, emprises=meta['emprises']), ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/'); return s.replace('/*DONNEES*/null', d)
