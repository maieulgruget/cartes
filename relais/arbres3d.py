#!/usr/bin/env python3
"""Modèles d'arbres des cartes : python3 relais/arbres3d.py   (demande numpy, pillow, cairocffi)

Écrit deux fichiers, lus par socle/arbres3d.js :
  socle/arbres3d.bin    maillages de chaque type d'arbre, en deux niveaux de détail (près, moyen) ; le niveau lointain
                        est une image que le téléphone fabrique lui-même à partir du premier ;
  socle/arbres3d.webp   planche de feuillages, d'aiguilles, de palmes et d'écorces.

Tout est dessiné par ce programme : aucun modèle ni aucune image de tiers (les bibliothèques d'Esri ne sont utilisables
que dans ArcGIS). La méthode vient des arbres faits pour le jumeau de Mandelieu : une charpente, puis des plans de
feuillage éclairés comme un volume. Un arbre est rangé à la hauteur 1 et au rayon de houppier 1 : la carte lui rend la
hauteur et la largeur mesurées par le LiDAR."""
import io, json, math, os, struct, sys
import numpy as np

ICI = os.path.dirname(os.path.abspath(__file__)); SOCLE = os.path.join(ICI, '..', 'socle')
TAU = 2 * math.pi

# ------------------------------------------------------------------ planche de textures
C = 256                                  # côté d'une case
PL, PH = 1024, 896                       # planche : quatre cases par rang, trois rangs, puis les écorces
CASES = ['large', 'petite', 'lance', 'aiguilles', 'epicea', 'meleze', 'palme', 'ecaille', 'nu', 'nudresse']   # les deux dernières : rameaux sans feuilles, pour l'hiver ; la carte les met à la place du feuillage
ECORCES = {'pin': ('#6e4a38', '#b98a6a', 5, 2.6, .34), 'platane': ('#8f8a72', '#d9d3ba', 7, 6, .42), 'gris': ('#6f6a61', '#a09a8d', 9, 2.0, .28), 'brun': ('#51443a', '#857462', 7, 2.2, .3)}

def hexa(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
def teinte(c, k): return np.clip(c + (1 - c) * k if k > 0 else c * (1 + k), 0, 1)

def feuille(ctx, x, y, a, L, W, col, forme):
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.move_to(0, 0)
    if forme == 'lobe':                  # platane, érable : cinq pointes
        for px, py in ((.08, -.48), (.34, -.62), (.40, -.36), (.68, -.46), (.70, -.18), (1, 0), (.70, .18), (.68, .46), (.40, .36), (.34, .62), (.08, .48)): ctx.line_to(px * L, py * W)
    else:
        k = .62 if forme == 'ovale' else .55
        ctx.curve_to(L * .25, -W * k, L * .7, -W * k * .9, L, 0); ctx.curve_to(L * .7, W * k * .9, L * .25, W * k, 0, 0)
    ctx.close_path(); ctx.set_source_rgb(*col); ctx.fill()
    ctx.set_source_rgb(*teinte(col, .18)); ctx.set_line_width(max(.7, W * .07)); ctx.move_to(L * .08, 0); ctx.line_to(L * .9, 0); ctx.stroke(); ctx.restore()

def dessiner(nom, rng, S=512):
    """Une case de la planche, dessinée à 512 points puis réduite."""
    import cairocffi as cairo
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); ctx = cairo.Context(s); ctx.set_line_cap(cairo.LINE_CAP_ROUND); m = S / 2
    bois = hexa('#5d4c3c')
    def rameaux(n, pas, L, ratio, angle, forme, teintes, rmax=226, bord=.10):
        base = [hexa(t) for t in teintes]; fs = []
        for k in range(n):
            a = TAU * (k + rng.uniform(-.35, .35)) / n; r = rng.uniform(.74, 1) * rmax; x, y = m + rng.normal(0, 22), m + rng.normal(0, 22); da = rng.uniform(-.05, .05)
            ctx.move_to(x, y)
            for _ in range(int(r / pas)):
                a += da + rng.normal(0, .07); x += pas * math.cos(a); y += pas * math.sin(a); ctx.line_to(x, y)
                for c in (-1, 1): fs.append((x, y, a + c * rng.uniform(*angle), L * rng.uniform(.7, 1.15)))
            fs.append((x, y, a, L)); ctx.set_source_rgb(*bois); ctx.set_line_width(4); ctx.stroke()
        rng.shuffle(fs)
        for i, (x, y, a, l) in enumerate(fs):
            u = i / len(fs); feuille(ctx, x, y, a, l, l * ratio, teinte(base[rng.integers(len(base))], rng.uniform(-.42, .0) * (1 - u) + rng.uniform(-.06, .16) * u), forme)
    if nom == 'large': rameaux(15, 23, 60, .82, (.5, 1.25), 'lobe', ['#7d9a4e', '#8cab5a', '#6d8a42', '#9ab866'])
    elif nom == 'petite': rameaux(25, 14, 37, .60, (.5, 1.3), 'ovale', ['#6f8a4a', '#7e9a56', '#5f7a3e', '#8fab66'])
    elif nom == 'lance': rameaux(22, 14, 58, .24, (.35, .95), 'lance', ['#93a07c', '#a3b08d', '#808d6a', '#b4bf9f'])
    elif nom == 'aiguilles':             # touffes d'aiguilles en étoile
        base = [hexa(t) for t in ('#70904f', '#7f9f5c', '#5f7e42', '#90ad6c')]; T = 118
        for k in range(T):
            r = 208 * math.sqrt(rng.uniform()); th = rng.uniform(0, TAU); x, y = m + r * math.cos(th), m + r * math.sin(th); u = k / T
            col = teinte(base[rng.integers(4)], rng.uniform(-.45, -.05) * (1 - u) + rng.uniform(-.05, .14) * u); ctx.set_line_width(3.1)
            for _ in range(28):
                a = rng.uniform(0, TAU); l = rng.uniform(24, 48); ctx.set_source_rgb(*teinte(col, rng.uniform(-.12, .16))); ctx.move_to(x, y); ctx.line_to(x + l * math.cos(a), y + l * math.sin(a)); ctx.stroke()
    elif nom in ('epicea', 'meleze'):    # une branche vue de dessus, attache en bas : rameaux en arête, garnis d'aiguilles
        clair = nom == 'meleze'; base = [hexa(t) for t in (('#93ad5c', '#a3bc6b', '#82994e') if clair else ('#5d7a55', '#6c8a62', '#4e6a48'))]
        ctx.set_source_rgb(*bois); ctx.set_line_width(7); ctx.move_to(m, 510); ctx.line_to(m, 40); ctx.stroke()
        for y in np.linspace(488, 34, 19 if clair else 27):
            q = (510 - y) / 484; port = 226 * (min(1, .45 + 1.9 * q) if q < .29 else max(0, (1 - q) / .71) ** .8)
            for c in (-1, 1):
                a = c * rng.uniform(.95, 1.2); l = port * rng.uniform(.8, 1.05); x1, y1 = m + l * math.sin(a), y - l * math.cos(a) * .8
                ctx.set_source_rgb(*teinte(bois, .1)); ctx.set_line_width(3); ctx.move_to(m, y); ctx.line_to(x1, y1); ctx.stroke()
                col = teinte(base[rng.integers(3)], rng.uniform(-.3, .12)); N = max(4, int(l / (13 if clair else 6)))
                for i in range(N + 1):
                    px, py = m + (x1 - m) * i / N, y + (y1 - y) * i / N
                    if clair:
                        ctx.set_line_width(2.6)
                        for _ in range(15): b = rng.uniform(0, TAU); d = rng.uniform(10, 21); ctx.set_source_rgb(*teinte(col, rng.uniform(-.14, .16))); ctx.move_to(px, py); ctx.line_to(px + d * math.cos(b), py + d * math.sin(b)); ctx.stroke()
                    else:
                        ctx.set_line_width(3.4); dirb = math.atan2(y1 - y, x1 - m)
                        for e in (-1, 1): b = dirb + e * rng.uniform(.55, 1.0); d = rng.uniform(15, 25); ctx.set_source_rgb(*teinte(col, rng.uniform(-.16, .18))); ctx.move_to(px, py); ctx.line_to(px + d * math.cos(b), py + d * math.sin(b)); ctx.stroke()
    elif nom == 'palme':                 # une palme pennée, attache en bas
        ctx.set_source_rgb(*hexa('#a59a5e')); ctx.set_line_width(9); ctx.move_to(m, 511); ctx.line_to(m, 30); ctx.stroke()
        for y in np.linspace(440, 14, 60):
            q = (511 - y) / 500; l = 158 * min(1, .35 + 3 * q) * (max(0, 1 - q) ** .55 if q > .3 else .82) + 8
            for c in (-1, 1):
                a = c * (1.05 - .5 * q) + rng.uniform(-.06, .06); col = teinte(hexa(('#7f9a52', '#8fa963', '#6d8745')[rng.integers(3)]), rng.uniform(-.22, .15)); feuille(ctx, m, y, -math.pi / 2 + a, l * rng.uniform(.9, 1.05), 13, col, 'lance')
    elif nom in ('nu', 'nudresse'):      # rameaux d'hiver : une ramure fine qui se divise
        def pousse(x, y, a, l, ep, n):
            for _ in range(3):
                a += rng.normal(0, .13); nx, ny = x + l / 3 * math.cos(a), y + l / 3 * math.sin(a); ctx.set_source_rgb(*teinte(hexa('#8f8880'), rng.uniform(-.28, .22))); ctx.set_line_width(ep); ctx.move_to(x, y); ctx.line_to(nx, ny); ctx.stroke(); x, y = nx, ny
                if n and rng.uniform() < .62: pousse(x, y, a + rng.choice([-1, 1]) * rng.uniform(.35, .85), l * rng.uniform(.5, .8), ep * .66, n - 1)
            if n: pousse(x, y, a + rng.normal(0, .3), l * .6, ep * .7, n - 1)
        if nom == 'nu':
            for k in range(8): pousse(m + rng.normal(0, 26), m + rng.normal(0, 26), TAU * (k + rng.uniform(-.35, .35)) / 8, rng.uniform(95, 140), 8, 3)
        else:
            for k in range(12): pousse(m + rng.normal(0, 66), 505 - rng.uniform(0, 190), -math.pi / 2 + rng.normal(0, .2), rng.uniform(110, 165), 7.5, 3)
    elif nom == 'ecaille':               # cyprès : flammèches serrées, dressées
        base = [hexa(t) for t in ('#56724a', '#648055', '#48623e', '#73905f')]
        for k in range(230):
            u = k / 230; x = m + rng.normal(0, 1) * 78; y = 505 - rng.uniform(0, 1) * 330; l = rng.uniform(70, 140); a = -math.pi / 2 + (x - m) / 260 + rng.uniform(-.22, .22)
            if abs(x - m) > 196: continue
            col = teinte(base[rng.integers(4)], rng.uniform(-.45, 0) * (1 - u) + rng.uniform(-.05, .15) * u); ctx.set_source_rgb(*col); ctx.set_line_width(7); px, py = x, y
            for i in range(9):
                nx, ny = px + l / 9 * math.cos(a), py + l / 9 * math.sin(a)
                for e in (-1, 1): ctx.move_to(px, py); ctx.line_to(px + 17 * (1 - i / 12) * math.cos(a + e * .7), py + 17 * (1 - i / 12) * math.sin(a + e * .7)); ctx.stroke()
                ctx.move_to(px, py); ctx.line_to(nx, ny); ctx.stroke(); px, py = nx, ny
    s.flush(); a = np.frombuffer(bytes(s.get_data()), np.uint8).reshape(S, S, 4)[..., [2, 1, 0, 3]].astype(float)
    return a / 255                       # couleurs déjà multipliées par l'opacité

def flou(z, sy, sx):
    f = lambda n, s: np.exp(-.5 * (np.fft.fftfreq(n) * TAU * s) ** 2); return np.fft.ifft2(np.fft.fft2(z) * f(z.shape[0], sy)[:, None] * f(z.shape[1], sx)[None]).real

def planche():
    from PIL import Image
    P = np.zeros((PH, PL, 4))
    for k, nom in enumerate(CASES):
        a = dessiner(nom, np.random.default_rng(10 + k)); b = a.reshape(C, 2, C, 2, 4).mean((1, 3)); i, j = k % 4, k // 4
        g = 3; b[:g] = 0; b[:, :g] = 0; b[:, -g:] = 0                      # un bord vide, sauf en bas où s'attachent branches et palmes
        if nom not in ('epicea', 'meleze', 'palme'): b[-g:] = 0
        P[j * C:(j + 1) * C, i * C:(i + 1) * C] = b
    for k, (n, (c1, c2, sy, sx, ct)) in enumerate(ECORCES.items()):
        rng = np.random.default_rng(40 + k); z = flou(rng.normal(size=(128, C)), sy * .8, sx * 1.2); z2 = flou(rng.normal(size=(128, C)), sy * .3, sx * .4); z = np.clip(.5 + ct * (z / z.std() + .5 * z2 / z2.std()), 0, 1)
        if n == 'platane': z = np.round(z * 3) / 3 * .8 + z * .2            # écorce en plaques
        P[768:896, k * C:(k + 1) * C, :3] = hexa(c1) * (1 - z[..., None]) + hexa(c2) * z[..., None]; P[768:896, k * C:(k + 1) * C, 3] = 1
    al = P[..., 3:]; rgb = np.where(al > .004, P[..., :3] / np.maximum(al, .004), 0)
    im = Image.fromarray((np.dstack([np.clip(rgb, 0, 1), al[..., 0]]) * 255 + .5).astype(np.uint8), 'RGBA'); im.save(os.path.join(SOCLE, 'arbres3d.webp'), quality=82, alpha_quality=88, method=6)
    print('planche', os.path.getsize(os.path.join(SOCLE, 'arbres3d.webp')) // 1024, 'ko')

# ------------------------------------------------------------------ maillage
def nrm(v): return v / (np.linalg.norm(v) + 1e-9)
def uvcase(nom, m=2):
    k = CASES.index(nom); i, j = k % 4, k // 4; return ((i * C + m) / PL, (j * C + m) / PH, ((i + 1) * C - m) / PL, ((j + 1) * C - (0 if nom in ('epicea', 'meleze', 'palme') else m)) / PH)
def uvecorce(nom): k = list(ECORCES).index(nom); return ((k * C + 6) / PL, 774 / PH, ((k + 1) * C - 6) / PL, 890 / PH)

class Maille:
    """Sommets : position, normale d'éclairage, texture, lumière reçue (0 à 1), feuillage (1) ou bois (0). z est la hauteur."""
    def __init__(s): s.v = []; s.i = []; s.n = 0
    def poser(s, p, n, t, lum, feu, idx):
        p = np.asarray(p, float); n = np.asarray(n, float); n = n / (np.linalg.norm(n, axis=1)[:, None] + 1e-9); k = len(p)
        s.v.append(np.c_[p, n, np.asarray(t, float), np.broadcast_to(lum, k), np.full(k, feu)]); s.i.append(np.asarray(idx) + s.n); s.n += k
    def carte(s, c, ax, ay, w, h, nor, lum, case, ancre=.5, lum2=None, dos=0.):
        """Un plan de feuillage. nor : normale d'éclairage, celle du volume du houppier et non celle du plan."""
        u0, v0, u1, v1 = uvcase(case); b, t = c - ay * h * ancre, c + ay * h * (1 - ancre); g = ax * w / 2; l2 = lum if lum2 is None else lum2
        s.poser([b - g, b + g, t + g, t - g], [nor] * 4, [(u0, v1), (u1, v1), (u1, v0), (u0, v0)], [lum, lum, l2, l2], 1, [0, 1, 2, 0, 2, 3])
    def tube(s, pts, r, cotes, ecorce, lum=(.62, .95)):
        pts = np.asarray(pts, float); n = len(pts); T = np.gradient(pts, axis=0); u = nrm(np.cross(nrm(T[0]), [.31, .93, .2])); u0, v0, u1, v1 = uvecorce(ecorce); V, N, UV, LU = [], [], [], []
        for k in range(n):
            t = nrm(T[k]); u = nrm(u - t * (u @ t)); w = np.cross(t, u)
            for j in range(cotes + 1):
                a = TAU * j / cotes; d = u * math.cos(a) + w * math.sin(a); V.append(pts[k] + d * r[k]); N.append(d); UV.append((u0 + (u1 - u0) * j / cotes, v1 + (v0 - v1) * (k / (n - 1)))); LU.append(lum[1] + (lum[0] - lum[1]) * k / (n - 1))
        I = []
        for k in range(n - 1):
            for j in range(cotes): a = k * (cotes + 1) + j; b = a + cotes + 1; I += [a, a + 1, b, a + 1, b + 1, b]
        while len(V) % 4: V.append(V[-1]); N.append(N[-1]); UV.append(UV[-1]); LU.append(LU[-1])   # par quatre, comme les plans de feuillage : la carte compte dessus pour éclaircir la ramure en hiver
        s.poser(V, N, UV, LU, 0, I)
    def fin(s, H, R):
        v = np.vstack(s.v); v[:, 2] /= H; v[:, :2] /= R; v[:, 3:5] *= H / R; v[:, 3:6] /= np.linalg.norm(v[:, 3:6], axis=1)[:, None]; return v, np.concatenate(s.i)

def base_plan(n, rng): a = nrm(np.cross(n, nrm(rng.normal(size=3)))); return a, np.cross(n, a)
def repartir(n, rng):                    # n directions bien réparties sur la sphère
    k = np.arange(n) + .5; z = 1 - 2 * k / n; a = 2.39996 * k + rng.uniform(0, TAU); r = np.sqrt(1 - z * z); return np.c_[r * np.cos(a), r * np.sin(a), z]
def branche(p, q, rng, cambre=.12, n=4):
    s = np.linspace(0, 1, n); d = q - p; L = np.linalg.norm(d); c = np.outer(np.sin(math.pi * s), np.array([rng.normal(0, .35), rng.normal(0, .35), -1])) * cambre * L; return p + np.outer(s, d) + c

def touffu(sp, rng, nl):
    """Feuillus, pins, cèdres : un tronc, des branches maîtresses, et au bout de chacune une masse de feuillage (un lobe).
    Les masses se lisent parce que chacune a son dessus éclairé et son dessous sombre."""
    m = Maille(); H, R = sp['H'], sp['R']; L = sp['lobes'](rng); L = np.array(L, float)     # x, y, z, rayon, aplatissement
    prox = nl == 0; hb = sp['tronc']; penche = np.array([sp.get('penche', .03) * H, sp.get('penche', .03) * .4 * H]); z0, z1 = -.10 * H, max(hb, L[:, 2].max() * sp.get('axe', .55))
    ax = lambda z: np.array([penche[0] * (max(z, 0) / z1) ** 1.6, penche[1] * (max(z, 0) / z1) ** 1.2, z])
    zs = np.r_[z0, np.linspace(.02 * H, z1, 6 if prox else 3)]; rt = sp['rt']; rr = lambda z: rt * (1.28 if z < .04 * H else 1) * (1 - .62 * max(0, z) / z1)
    m.tube([ax(z) for z in zs], [rr(z) for z in zs], 7 if prox else 4, sp['ecorce'])
    if prox:
        for x, y, z, r, k in L[np.argsort(-L[:, 3])][:sp.get('maitresses', 9)]:
            q = np.array([x, y, z - r * k * .3]); hd = np.hypot(x, y); zd = np.clip(q[2] - hd * sp.get('montee', .8), hb * .72, z1 * .97); p = ax(zd)
            if np.linalg.norm(q - p) > .5 * r: b = branche(p, q, rng, sp.get('cambre', .1)); m.tube(b, np.linspace(rr(zd) * .55, rt * .10, len(b)), 4, sp['ecorce'], (.5, .7))
    centre = np.array([*ax(z1)[:2], np.percentile(L[:, 2], 30) - .1 * H]); zlo, zhi = (L[:, 2] - L[:, 3] * L[:, 4]).min(), (L[:, 2] + L[:, 3] * L[:, 4]).max(); N = sp['cartes'][nl]; part = L[:, 3] ** 2; part = part / part.sum(); case = sp['case']
    for (x, y, z, r, k), pa in zip(L, part):
        c = np.array([x, y, z]); n = max(3 if prox else 2, int(round(N * pa)))
        for d in repartir(n, rng):
            if d[2] < -.55 and rng.uniform() < .6: d = d * [1, 1, -.4]                       # peu de feuilles sous une masse : on y voit les branches
            pos = c + d * np.array([r, r, r * k]) * rng.uniform(.52, .84); ext = nrm((pos - centre) / np.array([R, R, .5 * H])); dn = nrm(d * [1, 1, 1 / max(k, .35)])
            nor = nrm((.62 * dn + .55 * ext if prox else .30 * dn + .80 * ext) + [0, 0, .22]); face = nrm(dn + rng.normal(0, .42, 3) + [0, 0, sp.get('plat', .25)]); a, b = base_plan(face, rng); t = r * sp['taille'][nl] * rng.uniform(.85, 1.15)
            haut = (pos[2] - zlo) / (zhi - zlo); rad = min(1, np.hypot(*(pos - centre)[:2]) / R); lum = (.40 + .60 * np.clip(.5 + .5 * d[2], 0, 1)) * (.55 + .45 * min(1, .55 * haut + .6 * rad)) * (rng.uniform(.92, 1.06) if prox else rng.uniform(.97, 1.03))
            if not prox: lum = .3 * lum + .7 * (.42 + .42 * haut)       # peu de grands plans : trop contrastés, ils feraient un damier
            m.carte(pos, a, b, t, t * rng.uniform(.85, 1), nor, np.clip(lum * 1.12, .2, 1), case)
    return m.fin(H, R)

def fleche(sp, rng, nl):
    """Cyprès, peuplier : une flamme de feuillage dressée autour d'un axe."""
    m = Maille(); H, R = sp['H'], sp['R']; prox = nl == 0; z0 = sp['tronc']; prof = sp['prof']
    m.tube([[0, 0, -.08 * H], [0, 0, z0 * .6], [0, 0, H * .5]], [sp['rt'] * 1.2, sp['rt'], sp['rt'] * .4], 6 if prox else 4, sp['ecorce'])
    et, par = sp['etages'][nl]; a0 = rng.uniform(0, TAU)
    for e in range(et):
        u = (e + .35) / et; z = z0 + (H - z0) * u ** .92; r = R * prof(u); n = max(3, int(round(par * (.45 + .55 * prof(u)))))
        for k in range(n):
            a = a0 + TAU * (k + .5 * (e % 2) + rng.uniform(-.2, .2)) / n; o = np.array([math.cos(a), math.sin(a), 0]); t = np.array([-o[1], o[0], 0]); w = (TAU * r / n * 1.55 + .22 * R) * rng.uniform(.9, 1.1); h = (H - z0) / et * sp['recouvre'][nl] * rng.uniform(.9, 1.1)
            incl = sp.get('incl', .14); haut = nrm(np.array([-o[0] * incl, -o[1] * incl, 1])); p = o * r * rng.uniform(.62, .80); p[2] = min(z, H - h * .66)
            m.carte(p, t, haut, w, h, nrm(o + [0, 0, .35 + .5 * u]), .58 + .34 * u + rng.uniform(-.07, .05), sp['case'], ancre=.34, lum2=min(1, .74 + .28 * u))
    for k in range(2 if prox else 2): a = a0 + k * math.pi / 2; h = H * .20; m.carte(np.array([0, 0, H - h]), np.array([math.cos(a), math.sin(a), 0]), np.array([0, 0, 1.]), R * .75, h, np.array([0, 0, 1.]), .85, sp['case'], ancre=0, lum2=1)
    return m.fin(H, R)

def etages(sp, rng, nl):
    """Épicéa, sapin, mélèze : des couronnes de branches, larges en bas, qui retombent un peu."""
    m = Maille(); H, R = sp['H'], sp['R']; prox = nl == 0; z0 = sp['tronc']
    m.tube([[0, 0, -.07 * H], [0, 0, .25 * H], [0, 0, .97 * H]], [sp['rt'] * 1.2, sp['rt'] * .8, .02], 6 if prox else 3, sp['ecorce'], (.45, .8))
    et, par = sp['etages'][nl]; a = rng.uniform(0, TAU)
    for e in range(et):
        u = 1 - (1 - (e + .1) / et) ** 1.35; z = z0 + sp['pend'] * R + (H * .965 - z0 - sp['pend'] * R) * u; l = R * (sp['prof'](u)) * 1.03; n = max(4, int(round(par * (1 - .35 * u))))
        for k in range(n):
            a += TAU / n; b = a + rng.uniform(-.18, .18); L = l * rng.uniform(.84, 1.06); mont = sp['montee'](u) + rng.uniform(-.08, .08); o = np.array([math.cos(b), math.sin(b), mont]); o = nrm(o); t = np.array([-math.sin(b), math.cos(b), 0]); w = L * sp['large'] + .16 * R
            t = nrm(t + np.array([0, 0, rng.uniform(-.14, .14)])); s = L / max(.25, math.hypot(o[0], o[1])); p = np.array([0, 0, z + rng.uniform(-.3, .3) * H / et * .6]); ex = np.array([math.cos(b), math.sin(b), 0])
            m.carte(p + ex * .02 * R, t, o, w, s, nrm(ex * .8 + [0, 0, .7]), .22 + .22 * u, sp['case'], ancre=0, lum2=.90 + .10 * u)
            if prox and sp.get('rideau') and u < .86:    # rameaux pendants : l'étage se lit aussi de côté
                q = p + o * s * .62; m.carte(q, t, np.array([0, 0, -1.]) + ex * .15, w * .82, H / et * 1.35, nrm(ex + [0, 0, .25]), .70 + .1 * u, sp['case'], ancre=.12, lum2=.42)
    for k in range(3 if prox else 2): c = k * math.pi / (3 if prox else 2); h = H * .13; m.carte(np.array([0, 0, H - h]), np.array([math.cos(c), math.sin(c), 0]), np.array([0, 0, 1.]), R * .42, h, np.array([math.cos(c + 1.57) * .4, math.sin(c + 1.57) * .4, 1.]), .9, sp['case'], ancre=0, lum2=1)
    return m.fin(H, R)

def palmier(sp, rng, nl):
    m = Maille(); H, R = sp['H'], sp['R']; prox = nl == 0; zc = sp['tronc']; pen = sp.get('penche', .02) * H; zs = np.linspace(-.05 * H, zc, 6 if prox else 3); ax = lambda z: np.array([pen * (max(z, 0) / zc) ** 1.7, 0, z])
    m.tube([ax(z) for z in zs], [sp['rt'] * (1.25 if z < .05 * H else 1 if z < zc * .93 else sp.get('bulbe', 1)) for z in zs], 7 if prox else 4, sp['ecorce']); c = ax(zc)
    n, seg = sp['palmes'][nl]; u0, v0, u1, v1 = uvcase('palme')
    for k in range(n):
        q = (k + .5) / n; a = 2.39996 * k + rng.uniform(-.15, .15); inc = sp['ouvre'][0] + (sp['ouvre'][1] - sp['ouvre'][0]) * q ** .8; L = R * 1.16 * rng.uniform(.9, 1.06); o = np.array([math.cos(a), math.sin(a), 0]); t = np.array([-o[1], o[0], 0]); p = c.copy(); P = [p]; th = inc
        for j in range(seg): p = p + (o * math.cos(th) + np.array([0, 0, math.sin(th)])) * L / seg; P.append(p); th -= sp['courbe'] / seg * (1 + .5 * j / seg)
        w = L * sp.get('largeur', .34); V, N, UV, LU, I = [], [], [], [], []
        for j, p in enumerate(P):
            f = j / seg; creux = np.array([0, 0, -.16 * w])
            for e in (-1, 0, 1): V.append(p + t * e * w / 2 + (creux if e else 0)); N.append(nrm(o * (.35 + .5 * f) + [0, 0, .9 - .5 * q] + t * e * .35)); UV.append((u0 + (u1 - u0) * (e + 1) / 2, v1 + (v0 - v1) * f)); LU.append((.50 + .50 * f) * (1.05 - .45 * q))
        for j in range(seg):
            for e in range(2): g = j * 3 + e; I += [g, g + 1, g + 4, g, g + 4, g + 3]
        m.poser(V, N, UV, np.clip(LU, .2, 1), 1, I)
    return m.fin(H, R)

# ------------------------------------------------------------------ types d'arbres (mètres, pour un arbre adulte courant)
def couronne(n, z, rad, r, k, rng, jz=.0, jr=.12): a0 = rng.uniform(0, TAU); return [(rad * math.cos(a) * rng.uniform(1 - jr, 1 + jr), rad * math.sin(a) * rng.uniform(1 - jr, 1 + jr), z + rng.uniform(-jz, jz), r * rng.uniform(.88, 1.12), k) for a in a0 + np.arange(n) * TAU / n + rng.uniform(-.2, .2, n)]
TYPES = {
 'feuillu': dict(f=touffu, nom='feuillu', H=13, R=5.0, tronc=3.2, rt=.30, ecorce='gris', case='petite', teinte='#6c8f4c', cartes=(230, 84), taille=(1.05, 1.9),
    lobes=lambda g: couronne(6, 6.0, 3.1, 2.2, .85, g, .5) + couronne(5, 8.8, 2.4, 2.2, .85, g, .5) + couronne(3, 10.9, 1.0, 1.9, .85, g, .2)),
 'hetre': dict(f=touffu, nom='hêtre, grand feuillu', H=24, R=5.4, tronc=7, rt=.36, ecorce='gris', case='petite', teinte='#6c9a48', cartes=(240, 86), taille=(1.05, 1.85), axe=.75,
    lobes=lambda g: couronne(5, 10.0, 3.0, 2.4, 1.0, g, .8) + couronne(6, 14.2, 3.1, 2.6, 1.05, g, .8) + couronne(5, 18.2, 2.3, 2.5, 1.05, g, .7) + couronne(2, 21.4, .8, 2.1, 1.0, g, .3)),
 'chene': dict(f=touffu, nom='chêne', H=14, R=6.2, tronc=2.8, rt=.42, ecorce='brun', case='petite', teinte='#738d40', cartes=(260, 92), taille=(1.05, 1.9), montee=.5, maitresses=10,
    lobes=lambda g: couronne(7, 6.4, 4.2, 2.3, .78, g, .8, .16) + couronne(5, 9.2, 2.9, 2.5, .8, g, .6, .16) + couronne(3, 11.5, 1.2, 2.2, .8, g, .3)),
 'chenevert': dict(f=touffu, nom='chêne vert', H=9, R=4.0, tronc=1.5, rt=.30, ecorce='brun', case='petite', teinte='#4f6d35', cartes=(230, 84), taille=(1.05, 1.9), maitresses=6,
    lobes=lambda g: couronne(7, 3.9, 2.4, 1.8, .85, g, .3) + couronne(5, 6.0, 1.8, 1.8, .85, g, .3) + couronne(2, 7.4, .6, 1.5, .85, g, .1)),
 'platane': dict(f=touffu, nom='platane', H=18, R=7.0, tronc=4.6, rt=.48, ecorce='platane', case='large', teinte='#789a50', cartes=(250, 88), taille=(1.05, 1.9), axe=.5, montee=1.1, maitresses=10,
    lobes=lambda g: couronne(7, 8.0, 4.6, 2.7, .9, g, .9) + couronne(6, 11.8, 3.6, 2.8, .9, g, .9) + couronne(3, 15.0, 1.6, 2.5, .9, g, .4)),
 'olivier': dict(f=touffu, nom='olivier', H=6, R=3.0, tronc=1.5, rt=.27, ecorce='gris', case='lance', teinte='#76866a', cartes=(210, 80), taille=(1.1, 1.9), axe=.3, montee=.6, maitresses=8, penche=.08,
    lobes=lambda g: couronne(5, 3.2, 1.7, 1.15, .82, g, .35, .2) + couronne(4, 4.5, 1.2, 1.15, .8, g, .3, .2) + [(0.1, .1, 5.1, .95, .8)]),
 'pinalep': dict(f=touffu, nom='pin d\'Alep', H=13, R=4.6, tronc=5.0, rt=.25, ecorce='pin', case='aiguilles', teinte='#6a8a50', cartes=(210, 80), taille=(1.15, 1.95), axe=.8, montee=.45, maitresses=12, penche=.10, cambre=.05,
    lobes=lambda g: couronne(5, 7.0, 3.0, 1.55, .62, g, .9, .25) + couronne(5, 9.3, 2.5, 1.65, .62, g, .7, .25) + couronne(4, 11.1, 1.4, 1.6, .62, g, .4, .2) + [(.9, .4, 12.1, 1.3, .6)]),
 'pinparasol': dict(f=touffu, nom='pin parasol', H=14, R=6.0, tronc=8.6, rt=.33, ecorce='pin', case='aiguilles', teinte='#5f7d43', cartes=(240, 86), taille=(1.1, 1.8), axe=.72, montee=.75, maitresses=13, penche=.04, cambre=-.06, plat=.55,
    lobes=lambda g: couronne(9, 11.0, 4.5, 1.75, .56, g, .25, .08) + couronne(6, 12.1, 2.6, 1.9, .58, g, .2, .1) + [(.2, 0, 12.8, 2.0, .55)]),
 'pinsylvestre': dict(f=touffu, nom='pin sylvestre ou maritime', H=20, R=4.0, tronc=11, rt=.27, ecorce='pin', case='aiguilles', teinte='#6d8a55', cartes=(200, 76), taille=(1.15, 1.95), axe=.88, montee=.25, maitresses=11, penche=.03, cambre=.06,
    lobes=lambda g: couronne(4, 12.6, 2.6, 1.45, .62, g, .7, .25) + couronne(5, 15.0, 2.5, 1.6, .65, g, .6, .2) + couronne(4, 17.2, 1.6, 1.6, .68, g, .5, .2) + [(.1, 0, 18.7, 1.4, .8)]),
 'cedre': dict(f=touffu, nom='cèdre', H=17, R=7.0, tronc=3, rt=.52, ecorce='gris', case='aiguilles', teinte='#5f7d58', cartes=(270, 74), taille=(1.05, 1.7), axe=.92, montee=.08, maitresses=16, cambre=-.03, plat=.9,
    lobes=lambda g: couronne(6, 5.0, 4.8, 2.0, .28, g, .4, .16) + couronne(6, 7.8, 4.3, 2.0, .28, g, .4, .16) + couronne(5, 10.5, 3.3, 1.9, .28, g, .3, .16) + couronne(4, 13.0, 2.1, 1.8, .3, g, .3, .16) + [(0, 0, 15.4, 1.8, .55), (0, 0, 9, 1.8, .5)]),
 'cypres': dict(f=fleche, nom='cyprès', H=13, R=1.35, tronc=.7, rt=.17, ecorce='gris', case='ecaille', teinte='#4c6a40', etages=((9, 7), (4, 5)), recouvre=(2.0, 1.75), prof=lambda u: min(1, .74 + u * 1.7) * (1 - u ** 2.6) ** .8 + .04),
 'peuplier': dict(f=fleche, nom='peuplier', H=24, R=2.5, tronc=1.8, rt=.32, ecorce='gris', case='petite', teinte='#7c9c4c', etages=((10, 8), (5, 5)), recouvre=(1.75, 1.6), incl=.2, prof=lambda u: min(1, .62 + u * 1.6) * (1 - u ** 2.4) ** .8 + .05),
 'epicea': dict(f=etages, nom='épicéa, sapin', H=24, R=3.9, tronc=1.8, rt=.32, ecorce='brun', case='epicea', teinte='#567a50', etages=((14, 9), (8, 6)), pend=.75, large=1.0, rideau=False, prof=lambda u: (1 - u) ** .92 * .95 + .05, montee=lambda u: -.85 + .75 * u),
 'meleze': dict(f=etages, nom='mélèze', H=22, R=3.7, tronc=3, rt=.30, ecorce='brun', case='meleze', teinte='#8aa650', etages=((13, 7), (7, 5)), pend=.35, large=.86, rideau=False, prof=lambda u: (1 - u) ** .85 * .94 + .06, montee=lambda u: -.55 + .75 * u),
 'palmier': dict(f=palmier, nom='palmier', H=10, R=3.5, tronc=6.9, rt=.36, bulbe=1.45, ecorce='brun', teinte='#7d9a52', palmes=((40, 4), (16, 3)), ouvre=(1.35, -.62), courbe=1.35, largeur=.27),
 'cocotier': dict(f=palmier, nom='palmier élancé', H=14, R=3.3, tronc=11.2, rt=.16, bulbe=1.3, ecorce='gris', teinte='#86a452', palmes=((26, 4), (12, 3)), ouvre=(1.25, -.5), courbe=1.6, largeur=.36, penche=.10),
 'tropical': dict(f=touffu, nom='grand arbre tropical', H=12, R=6.2, tronc=4.0, rt=.36, ecorce='gris', case='petite', teinte='#649046', cartes=(240, 86), taille=(1.1, 1.85), axe=.45, montee=.8, maitresses=11, plat=.45,
    lobes=lambda g: couronne(8, 7.9, 4.4, 2.0, .6, g, .5, .15) + couronne(6, 9.7, 2.7, 2.1, .62, g, .4, .15) + couronne(2, 10.7, .9, 1.9, .6, g, .1)),
 'arbuste': dict(f=touffu, nom='arbuste', H=3.6, R=1.75, tronc=.35, rt=.09, ecorce='brun', case='petite', teinte='#66823f', cartes=(120, 34), taille=(1.15, 1.95), maitresses=0, axe=.3,
    lobes=lambda g: couronne(5, 1.35, .98, .82, .95, g, .12, .15) + couronne(3, 2.35, .6, .85, .95, g, .12, .15)),
}

CADUCS = {'feuillu': 1, 'hetre': 1, 'chene': 1, 'platane': 1, 'arbuste': 1, 'meleze': 1, 'peuplier': 2}   # perdent leurs feuilles ; 2 : ramure dressée

def fabriquer():
    table, sommets, indices, ns, ni = [], [], [], 0, 0
    for cle, sp in TYPES.items():
        t = dict(cle=cle, nom=sp['nom'], h=sp['H'], r=sp['R'], teinte=sp['teinte'], lod=[])
        if cle in CADUCS: t['caduc'] = CADUCS[cle]
        for nl in (0, 1):
            v, i = sp['f'](sp, np.random.default_rng(sum(map(ord, cle))), nl)
            t['lod'].append([ns, len(v), ni, len(i)]); sommets.append(v); indices.append(i); ns += len(v); ni += len(i)
            if nl == 0: hors = np.abs(v[:, :2]).max(); t['zmax'] = round(float(v[:, 2].max()), 3); t['rmax'] = round(float(hors), 3)
        table.append(t); print('%-13s près %4d triangles, moyen %3d   haut %.2f large %.2f' % (cle, t['lod'][0][3] // 3, t['lod'][1][3] // 3, t['zmax'], t['rmax']))
    v = np.vstack(sommets); assert np.abs(v[:, :3]).max() < 1.9 and max(l[1] for t in table for l in t['lod']) < 65536
    a = np.zeros(len(v), np.dtype([('p', '<i2', 3), ('f', '<i2'), ('n', 'i1', 3), ('l', 'i1'), ('t', '<u2', 2)]))
    a['p'] = np.round(v[:, :3] * 16384); a['f'] = v[:, 9]; a['n'] = np.round(v[:, 3:6] * 127); a['l'] = np.round(np.clip(v[:, 8], 0, 1) * 254 - 127); a['t'] = np.round(np.clip(v[:, 6:8], 0, 1) * 65535)
    idx = np.concatenate(indices).astype('<u2'); idx = np.append(idx, np.zeros(len(idx) % 2, '<u2')); j = json.dumps(dict(sommets=ns, indices=len(idx), types=table), ensure_ascii=False, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    b = b'ARB1' + struct.pack('<I', len(j)) + j + a.tobytes() + idx.tobytes(); open(os.path.join(SOCLE, 'arbres3d.bin'), 'wb').write(b); print('maillages', len(b) // 1024, 'ko,', len(TYPES), 'types')

if __name__ == '__main__':
    if '--mailles' not in sys.argv: planche()
    fabriquer()
