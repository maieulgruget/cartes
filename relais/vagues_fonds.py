#!/usr/bin/env python3
"""Relief terre-mer de la côte basque, de Biarritz à Saint-Sébastien, pour la carte « Vagues » (vagues/).

  python3 relais/vagues_fonds.py <dossier de travail> [etape …]      # étapes : litto3d, espagne, large, terre, assembler, tuiles

Sources, de la plus fine à la plus grossière :
  - Litto3D® Nouvelle-Aquitaine 2020-2022 (Shom, IGN ; Licence Ouverte) : lidar terre et mer, jusqu'à une vingtaine de
    mètres de fond. Au mètre devant Biarritz, à 5 m ailleurs. Les paquets 7z du Shom (700 Mo pièce) sont lus à distance,
    par requêtes partielles : seuls les fichiers utiles sont téléchargés (relais/plongee_litto3d_bzh.py).
  - Côte espagnole : isobathes tous les mètres du sondeur d'AZTI (2009) et modèle de terrain LiDAR à 5 m (Gouvernement
    basque, geoEuskadi).
  - Au large : MNT de façade HOMONIM du Shom (100 m), relu sur sa palette de couleurs, puis raccordé au lidar.
  - À terre, hors du lidar côtier : RGE ALTI de l'IGN.

Tout est en mètres au-dessus du zéro IGN 69. HOMONIM compte ses fonds sous les plus basses mers : 2,17 m sous le zéro IGN 69
à Saint-Jean-de-Luz (Références altimétriques maritimes du Shom). Les isobathes espagnoles sont déjà au zéro terrestre :
0,2 m d'écart médian avec le Litto3D là où les deux se recouvrent, devant Hendaye (vérifié par « assembler »).

Écrit vagues/relief/{z}/{x}/{y}.webp (tuiles « terrarium » de 512 points, sans perte) et vagues/relief/index.json. Les tuiles
fines (zoom 13 et plus) n'existent que près du rivage ; ailleurs la page relit la tuile du zoom 12 (socle/vagues-tuiles.js).
"""
import glob, io, json, math, os, re, sys, time, urllib.request
import concurrent.futures as cf
import numpy as np
import cv2
from PIL import Image
from pyproj import Transformer

ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI)
TRAVAIL = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/vagues'); SORTIE = os.path.join(ICI, '..', 'vagues', 'relief')
R = 20037508.342789244
ZT, ZF = 14, 16                                   # zoom des tuiles de toute la côte, et des tuiles fines de Biarritz (512 points)
EMPRISE = (-2.055, 43.285, -1.475, 43.555)        # ouest, sud, est, nord
FIN = (-1.5775, 43.4690, -1.5385, 43.4985)        # Biarritz, au mètre
PBMA = -2.17                                      # plus basses mers à Saint-Jean-de-Luz, sous le zéro IGN 69
PAQUETS = '0310_6260 0310_6265 0310_6270 0315_6265 0315_6270 0320_6265 0320_6270 0325_6270 0325_6275 0325_6280 0330_6275 0330_6280 0330_6285 0335_6285'.split()
PAQUETS_FINS = '0330_6280 0330_6275 0325_6280 0325_6275'.split()
URL_L3D = 'https://services.data.shom.fr/INSPIRE/telechargement/prepackageGroup/LITTO3D_NAQ_2020_2022_PACK_DL/prepackage/{0}/file/{0}.7z'
URL_ISO = 'https://www.geo.euskadi.eus/cartografia/DatosDescarga/Elevacion/Batimetria/CT_ISOBATAS_1m_ETRS89.zip'
URL_WCS = 'https://www.geo.euskadi.eus/WCS_KARTOGRAFIA?service=wcs&version=1.0.0&request=GetCoverage&coverage=MDT_LIDAR_5M_EGUNERATUENA_MAS_ACTUALIZADA&crs=EPSG:25830&format=GeoTIFF&bbox={0},{1},{2},{3}&width={4}&height={5}'
PALETTE = [[50, 239, 236, 231], [20, 221, 220, 200], [0, 169, 170, 128], [-15, 155, 46, 30], [-30, 248, 214, 22], [-40, 0, 128, 64], [-100, 97, 224, 224],
           [-125, 49, 208, 242], [-150, 3, 151, 222], [-1000, 14, 112, 192], [-3000, 9, 63, 206], [-4000, 0, 0, 176], [-4850, 71, 52, 150]]   # celle de socle/fonds.js

merc = lambda lon, lat: (lon * R / 180, math.log(math.tan((90 + lat) * math.pi / 360)) * R / math.pi)


class Grille:
    """Une grille Mercator alignée sur les tuiles de 512 points du zoom z (bornes arrondies aux tuiles du zoom zb)."""
    def __init__(self, emprise, z, zb):
        c = 2 * R / (1 << zb); (x0, y0), (x1, y1) = merc(*emprise[:2]), merc(*emprise[2:]); f = 1 << (z - zb)
        a, b, d, e = int((x0 + R) // c), int((x1 + R) // c), int((R - y1) // c), int((R - y0) // c)
        self.z, self.tx, self.ty = z, a * f, d * f; self.w, self.h = (b - a + 1) * f * 512, (e - d + 1) * f * 512
        self.pas = 2 * R / ((1 << z) * 512); self.x0 = a * c - R; self.y1 = R - d * c
        self.xs = self.x0 + (np.arange(self.w) + .5) * self.pas; self.ys = self.y1 - (np.arange(self.h) + .5) * self.pas
        self.lon = self.xs * 180 / R; self.lat = np.degrees(np.arctan(np.exp(self.ys * math.pi / R))) * 2 - 90
    def blocs(self, n=1024):
        for j in range(0, self.h, n):
            for i in range(0, self.w, n): yield j, i, min(n, self.h - j), min(n, self.w - i)


G = Grille(EMPRISE, ZT, 13)
f_ = lambda nom: os.path.join(TRAVAIL, nom)


def lire(url, essais=5, t=300):
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}), timeout=t) as r: return r.read()
        except Exception:
            if k == essais - 1: raise
            time.sleep(2 + 3 * k)


# ---------- Litto3D ----------
def litto3d():
    import plongee_litto3d_bzh as P, py7zr
    os.makedirs(f_('l3d'), exist_ok=True)
    def garder(n, motif):
        if not n.endswith('.asc') or f'/MNT{motif}/' not in n: return False
        if motif == '5m': return True
        x, y = map(int, re.search(r'_(\d{4})_(\d{4})_', os.path.basename(n)).groups()); return 329 <= x <= 332 and 6273 <= y <= 6278
    def un(a):
        p, motif = a; fait = f_(f'l3d/{p}_{motif}.fait')
        for e in range(4):
            if os.path.exists(fait): return p, motif
            try:
                z = py7zr.SevenZipFile(P.FichierDistant(URL_L3D.format(p))); c = [n for n in z.getnames() if garder(n, motif)]
                if c: z.extract(path=f_('l3d'), targets=c)
                open(fait, 'w').write('\n'.join(c))
            except Exception as x: print(p, motif, x); time.sleep(5)
        return p, motif
    with cf.ThreadPoolExecutor(4) as ex:
        for r in ex.map(un, [(p, '5m') for p in PAQUETS] + [(p, '1m') for p in PAQUETS_FINS]): print('Litto3D', *r, flush=True)


def lire_asc(f):
    b = open(f, 'rb').read(); h = {}; k = 0
    for l in b[:2000].decode('latin1').splitlines():
        p = l.split()
        if len(p) == 2 and p[0][0].isalpha(): h[p[0].lower()] = float(p[1]); k += 1
        else: break
    a = np.array(b.split(b'\n', k)[k].split(), dtype=np.float32).reshape(int(h['nrows']), int(h['ncols'])); a[a < -900] = np.nan
    return h['xllcenter'], h['yllcenter'], h['cellsize'], a


def mosaique(motif):
    """Toutes les dalles d'un même pas, dans une seule grille Lambert 93 (ligne 0 au nord)."""
    D = [lire_asc(f) for f in sorted(glob.glob(f_(f'l3d/**/MNT{motif}/*.asc'), recursive=True))]; p = D[0][2]
    x0 = min(d[0] for d in D); y0 = min(d[1] for d in D); x1 = max(d[0] + d[3].shape[1] * p for d in D); y1 = max(d[1] + d[3].shape[0] * p for d in D)
    M = np.full((int(round((y1 - y0) / p)), int(round((x1 - x0) / p))), np.nan, np.float32)
    for x, y, _, a in D:
        i = int(round((x - x0) / p)); j = int(round((y1 - y) / p)) - a.shape[0]; s = M[j:j + a.shape[0], i:i + a.shape[1]]; m = np.isfinite(a); s[m] = a[m]
    return x0, y0 + (M.shape[0] - 1) * p, p, M         # centre de la maille nord-ouest


def relire(g, x0, y1, p, M, crs, filtre=0):
    """Ramène une mosaïque projetée sur la grille Mercator g. Les trous restent des trous ; filtre : moyenne sur n mailles avant lecture."""
    t = Transformer.from_crs(4326, crs, always_xy=True); out = np.full((g.h, g.w), np.nan, np.float32)
    bon = np.isfinite(M).astype(np.float32); V = np.where(bon > 0, M, 0)
    if filtre > 1: k = (filtre, filtre); V = cv2.blur(V, k, borderType=cv2.BORDER_CONSTANT); bon = cv2.blur(bon, k, borderType=cv2.BORDER_CONSTANT)
    for j, i, h, w in g.blocs():
        lo, la = np.meshgrid(g.lon[i:i + w:16].tolist() + [g.lon[i + w - 1]], g.lat[j:j + h:16].tolist() + [g.lat[j + h - 1]])
        X, Y = t.transform(lo, la)
        # Projection calculée tous les 16 points, puis interpolée : exacte au centimètre sur ces distances.
        def plein(A):
            gi = np.minimum(np.arange(w), w - 1) / 16; gj = np.arange(h) / 16; A = A.astype(np.float64); i0 = np.minimum(gi.astype(int), A.shape[1] - 2); j0 = np.minimum(gj.astype(int), A.shape[0] - 2)
            di = np.append(np.arange(0, w, 16), w - 1); dj = np.append(np.arange(0, h, 16), h - 1); u = (np.arange(w) - di[i0]) / np.maximum(1, di[i0 + 1] - di[i0]); v = (np.arange(h) - dj[j0]) / np.maximum(1, dj[j0 + 1] - dj[j0]); v = v[:, None]
            return (A[j0][:, i0] * (1 - u) + A[j0][:, i0 + 1] * u) * (1 - v) + (A[j0 + 1][:, i0] * (1 - u) + A[j0 + 1][:, i0 + 1] * u) * v
        mx = ((plein(X) - x0) / p).astype(np.float32); my = ((y1 - plein(Y)) / p).astype(np.float32)
        if mx.max() < 0 or my.max() < 0 or mx.min() > M.shape[1] or my.min() > M.shape[0]: continue
        # cv2.remap ne sait pas lire au-delà de 32 767 mailles : on ne lui donne que la fenêtre utile.
        a, b = max(0, int(my.min()) - 2), min(M.shape[0], int(my.max()) + 3); c, d = max(0, int(mx.min()) - 2), min(M.shape[1], int(mx.max()) + 3)
        v = cv2.remap(V[a:b, c:d], mx - c, my - a, cv2.INTER_LINEAR, borderValue=0); n = cv2.remap(bon[a:b, c:d], mx - c, my - a, cv2.INTER_LINEAR, borderValue=0)
        out[j:j + h, i:i + w] = np.where(n > .45, v / np.maximum(n, 1e-3), np.nan)
    return out


# ---------- Côte espagnole ----------
def espagne():
    import shapefile, zipfile
    from scipy.interpolate import LinearNDInterpolator
    import rasterio
    if not os.path.exists(f_('iso.zip')): open(f_('iso.zip'), 'wb').write(lire(URL_ISO, t=1800))
    zipfile.ZipFile(f_('iso.zip')).extractall(f_('iso')); r = shapefile.Reader(glob.glob(f_('iso/*.shp'))[0])
    u = Transformer.from_crs(4326, 25830, always_xy=True); v = Transformer.from_crs(25830, 3857, always_xy=True)
    x0, y0 = u.transform(EMPRISE[0] - .01, EMPRISE[1]); x1, y1 = u.transform(-1.70, EMPRISE[3]); P, Z = [], []
    for s in r.iterShapeRecords(bbox=[x0, y0, x1, y1]):
        p = np.array(s.shape.points); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; n = max(2, int(d[-1] / 12)); q = np.linspace(0, d[-1], n)
        P.append(np.c_[np.interp(q, d, p[:, 0]), np.interp(q, d, p[:, 1])]); Z.append(np.full(n, float(s.record['CONTOUR'])))
    P = np.concatenate(P); Z = np.concatenate(Z); m = (P[:, 0] > x0) & (P[:, 0] < x1) & (P[:, 1] > y0) & (P[:, 1] < y1); P, Z = P[m], Z[m]; print('isobathes', len(Z), Z.min(), Z.max())
    X, Y = v.transform(P[:, 0], P[:, 1]); it = LinearNDInterpolator(np.c_[X, Y], Z)
    out = np.full((G.h, G.w), np.nan, np.float32); pas = 3                       # un point sur trois (10 m), puis agrandi
    bon = np.zeros((G.h // pas + 1, G.w // pas + 1), np.uint8); bi = ((X - G.x0) / G.pas / pas).astype(int); bj = ((G.y1 - Y) / G.pas / pas).astype(int); k = (bi >= 0) & (bj >= 0) & (bi < bon.shape[1]) & (bj < bon.shape[0]); bon[bj[k], bi[k]] = 1
    bon = cv2.morphologyEx(cv2.dilate(bon, np.ones((5, 5), np.uint8)), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))   # on n'extrapole pas loin des courbes
    gx, gy = np.meshgrid(G.xs[::pas], G.ys[::pas]); z = np.full(gx.shape, np.nan, np.float32); b = bon[:gx.shape[0], :gx.shape[1]] > 0; z[b] = it(gx[b], gy[b])
    np.save(f_('esp_mer.npy'), z)
    # Terre : le modèle de terrain LiDAR à 5 m, par blocs de 5 km.
    X0, Y0, X1, Y1 = int(x0 // 1000 * 1000), int(y0 // 1000 * 1000), int(x1 // 1000 * 1000 + 1000), 4810000; M = np.full(((Y1 - Y0) // 5, (X1 - X0) // 5), np.nan, np.float32)
    for yy in range(Y0, Y1, 5000):
        for xx in range(X0, X1, 5000):
            w, h = min(5000, X1 - xx) // 5, min(5000, Y1 - yy) // 5
            with rasterio.open(io.BytesIO(lire(URL_WCS.format(xx, yy, xx + 5 * w, yy + 5 * h, w, h)))) as src: a = src.read(1).astype(np.float32); nd = src.nodata
            a[~((a > -50) & (a < 2000))] = np.nan
            if nd is not None: a[a == nd] = np.nan
            M[(Y1 - yy) // 5 - h:(Y1 - yy) // 5, (xx - X0) // 5:(xx - X0) // 5 + w] = a
    print('terre espagnole', np.isfinite(M).mean(), np.nanmin(M), np.nanmax(M)); np.savez(f_('esp_terre.npz'), M=M, x0=X0 + 2.5, y1=Y1 - 2.5)


# ---------- Au large, et à terre ----------
def large():
    P = np.array(PALETTE, np.float32); pas = 8; W, H = G.w // pas, G.h // pas; out = np.full((H, W), np.nan, np.float32); n = 1024
    for j in range(0, H, n):
        for i in range(0, W, n):
            h, w = min(n, H - j), min(n, W - i); q = G.pas * pas; b = (G.x0 + i * q, G.y1 - (j + h) * q, G.x0 + (i + w) * q, G.y1 - j * q)
            im = np.asarray(Image.open(io.BytesIO(lire(f'https://services.data.shom.fr/INSPIRE/wms/r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&FORMAT=image/png&TRANSPARENT=true&CRS=EPSG:3857&LAYERS=MNT_ATL100m_HOMONIM_PBMA_3857_WMSR&BBOX={b[0]},{b[1]},{b[2]},{b[3]}&WIDTH={w}&HEIGHT={h}'))).convert('RGBA')).astype(np.float32)
            c = im[..., :3].reshape(-1, 3); mieux = np.full(len(c), np.inf, np.float32); alt = np.full(len(c), np.nan, np.float32)
            for k in range(len(P) - 1):
                a, d = P[k], P[k + 1]; v = d[1:] - a[1:]; t = np.clip(((c - a[1:]) @ v) / (v @ v), 0, 1); e = np.linalg.norm(a[1:] + t[:, None] * v - c, axis=1); m = e < mieux; mieux[m] = e[m]; alt[m] = (a[0] + t * (d[0] - a[0]))[m]
            alt[im[..., 3].reshape(-1) < 200] = np.nan; out[j:j + h, i:i + w] = alt.reshape(h, w)
    print('large', np.isfinite(out).mean(), np.nanmin(out), np.nanmax(out)); np.save(f_('large.npy'), out + PBMA)


def terre():
    pas = 2; W, H = G.w // pas, G.h // pas; out = np.full((H, W), np.nan, np.float32); n = 1024
    def un(a):
        j, i = a; h, w = min(n, H - j), min(n, W - i); la = G.lat[::pas]; lo = G.lon[::pas]; d = (lo[1] - lo[0]) / 2; s, nn, o, e = la[j + h - 1], la[j], lo[i] - d, lo[min(W - 1, i + w - 1)] + d; hh = int(round(w * (nn - s) / (e - o)))
        b = lire(f'https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&FORMAT=image/x-bil;bits=32&CRS=EPSG:4326&BBOX={s},{o},{nn},{e}&WIDTH={w}&HEIGHT={hh}')
        g = np.frombuffer(b, '<f4', w * hh).reshape(hh, w).copy(); g[(g < -500) | (g > 9000)] = np.nan; y = np.clip((nn - la[j:j + h]) / (nn - s) * hh - .5, 0, hh - 1).round().astype(int); return j, i, g[y]
    with cf.ThreadPoolExecutor(4) as ex:
        for j, i, g in ex.map(un, [(j, i) for j in range(0, H, n) for i in range(0, W, n)]): out[j:j + g.shape[0], i:i + g.shape[1]] = g
    print('terre', np.isfinite(out).mean(), np.nanmin(out), np.nanmax(out)); np.save(f_('terre.npy'), out)


# ---------- Assembler ----------
def proche(a, bon, portee=None):
    """Prolonge a hors de « bon » par sa valeur la plus proche."""
    from scipy.ndimage import distance_transform_edt
    d, (j, i) = distance_transform_edt(~bon, return_indices=True); return a[j, i], d


def par_blocs(f, z, marge=96, n=2048):
    """Applique f à une grande grille, bloc par bloc (la grille entière pèse des centaines de Mo). Rend une nouvelle grille."""
    out = np.empty_like(z)
    for j in range(0, z.shape[0], n):
        for i in range(0, z.shape[1], n): a, b = max(0, j - marge), max(0, i - marge); out[j:j + n, i:i + n] = f(z[a:j + n + marge, b:i + n + marge])[j - a:j - a + n, i - b:i - b + n]
    return out


def boucher(z, limite):
    """Petits trous du relevé (jusqu'à « limite » mailles du bord) : une moyenne pondérée des bords, pas une marche."""
    bon = np.isfinite(z)
    if bon.all() or not bon.any(): return z
    v = np.where(bon, z, 0).astype(np.float32); p = bon.astype(np.float32); out = z.copy()
    for s in (1.5, 3, 6, 12, 24):
        if s > limite: break
        a = cv2.GaussianBlur(v, (0, 0), s); b = cv2.GaussianBlur(p, (0, 0), s); m = ~np.isfinite(out) & (b > .12); out[m] = a[m] / b[m]
    return out


def rivage(z):
    """Entre la dernière isobathe et le premier sol du lidar, l'estran n'est relevé par personne : une pente régulière de l'un à
    l'autre. Loin de toute isobathe (rivières, ports), un lit creusé depuis les berges."""
    vide = np.isnan(z); mer = ~vide & (z < 1); sol = ~vide & (z >= 1.5)
    if not vide.any() or not sol.any(): return z
    zs, ds = proche(z, sol); out = z.copy(); zm, dm = proche(z, mer) if mer.any() else (np.zeros_like(z), np.full(z.shape, 1e6))
    zs = np.minimum(zs, 3); t = ds / np.maximum(ds + dm, 1e-6); m = vide & (ds + dm < 180); out[m] = (zs + (np.minimum(zm, 0) - zs) * t)[m]
    m = vide & ~m & (ds < 90); out[m] = np.maximum(1.5 - .1 * G.pas * ds, -2.5)[m]; return out


def assembler():
    z = relire(G, *mosaique('5m'), 2154); print('grille', G.w, G.h, '; Litto3D 5 m', np.isfinite(z).mean())
    agrandir = lambda a, k, bas: cv2.resize(np.where(np.isfinite(a), a, -9e4).astype(np.float32), (a.shape[1] * k, a.shape[0] * k), interpolation=cv2.INTER_LINEAR)[:G.h, :G.w]
    # Côte espagnole. Contrôle fait sur le recouvrement avec le Litto3D : 0,2 m d'écart médian, les isobathes sont donc déjà au zéro terrestre.
    esp = agrandir(np.load(f_('esp_mer.npy')), 3, -400); esp[esp < -400] = np.nan; m = np.isfinite(z) & np.isfinite(esp) & (z < -4)
    if m.any(): print('Espagne contre Litto3D :', int(m.sum()), 'mailles, écart médian', np.median((esp - z)[m]), 'déciles', np.percentile((esp - z)[m], [10, 90]))
    z = par_blocs(lambda a: boucher(a, 12), z); m = np.isnan(z) & np.isfinite(esp); z[m] = esp[m]; del esp
    e = np.load(f_('esp_terre.npz')); et = relire(G, e['x0'], e['y1'], 5.0, e['M'], 25830); m = np.isnan(z) & (et > 1.5); z[m] = et[m]; del et
    c = int((-1.79 - EMPRISE[0]) / (EMPRISE[2] - EMPRISE[0]) * G.w); z[:, :c] = par_blocs(rivage, z[:, :c], 200)      # à l'ouest de Fontarabie, aucun relevé ne couvre l'estran
    # À terre hors du lidar côtier : le RGE ALTI, au-dessus des plus hautes mers.
    te = agrandir(np.load(f_('terre.npy')), 2, -100); m = np.isnan(z) & (te > 3.2); z[m] = te[m]; del te, m
    bon = np.isfinite(z)
    # Le large rejoint le relevé : l'écart au bord du relevé s'étale et s'efface en un kilomètre.
    la = np.load(f_('large.npy')); gros = cv2.GaussianBlur(proche(la, np.isfinite(la))[0], (0, 0), 1.6)      # un point tous les 38 m
    p = 8; hb, wb = G.h // p, G.w // p; n = np.zeros((hb, wb), np.float32); s = np.zeros((hb, wb), np.float32)
    for a in range(p):
        for b in range(p): q = z[a::p, b::p]; k = np.isfinite(q); n += k; s += np.where(k, q, 0)
    ok = n > .6 * p * p; e, d = proche(np.where(ok, s / np.maximum(n, 1), 0) - gros[:hb, :wb], ok)
    e = cv2.GaussianBlur(np.clip(e, -12, 12).astype(np.float32), (0, 0), 3) * np.clip(1 - d / 30, 0, 1).astype(np.float32) ** 1.5
    la = cv2.resize(gros[:hb, :wb] + e, (G.w, G.h), interpolation=cv2.INTER_CUBIC); m = ~bon; z[m] = np.minimum(la[m], 1.0); del la, m
    # Un fondu court au bord, pour que la limite du lidar ne se lise pas comme une marche.
    trous = np.where(bon, 0, 1).astype(np.uint8); del bon
    def fondre(a):                                    # a : relief + 1e5 × trou, pour passer les deux à la fois
        t = (a > 5e4).astype(np.uint8); r = np.where(a > 5e4, a - 1e5, a); 
        if not t.any() or t.all(): return r
        k = np.ones((13, 13), np.uint8); w = cv2.GaussianBlur(((cv2.dilate(t, k) & cv2.dilate(1 - t, k)) & (r < 0)).astype(np.float32), (0, 0), 2); return r * (1 - w) + cv2.GaussianBlur(r, (0, 0), 4) * w
    z += trous * np.float32(1e5); del trous; z = par_blocs(fondre, z, 40)
    np.save(f_('relief.npy'), z.astype(np.float32)); print('relief', z.shape, z.min(), z.max())


# ---------- Tuiles ----------
def coder(a, pas):
    v = np.round((a + 32768) / pas) * pas; r = np.floor(v / 256); g = np.floor(v) - r * 256; return np.dstack([r, g, np.floor((v - np.floor(v)) * 256 + .5).clip(0, 255)]).astype(np.uint8)


MONDE = {}
def monde(zz, x, y):
    """Le relief mondial (AWS Terrain Tiles) sur une tuile de 512 points : il complète les tuiles qui débordent de l'emprise."""
    zm = min(zz, 10); d = zz - zm; k = (zm, x >> d, y >> d)
    if k not in MONDE: m = np.asarray(Image.open(io.BytesIO(lire(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{k[0]}/{k[1]}/{k[2]}.png'))).convert('RGB')).astype(np.float32); MONDE[k] = m[..., 0] * 256 + m[..., 1] + m[..., 2] / 256 - 32768
    n = 256 >> d; a, b = (y - (k[2] << d)) * n, (x - (k[1] << d)) * n; return cv2.resize(MONDE[k][a:a + n, b:b + n], (512, 512), interpolation=cv2.INTER_LINEAR)


def tuiles():
    import shutil
    shutil.rmtree(SORTIE, ignore_errors=True); z = np.load(f_('relief.npy')); idx, poids = {}, {}
    def poser(a, zz, tx, ty, utile=None):
        L = []
        for j in range(0, a.shape[0], 512):
            for i in range(0, a.shape[1], 512):
                b = a[j:j + 512, i:i + 512]; x, y = tx + i // 512, ty + j // 512
                if b.shape != (512, 512) or not np.isfinite(b).any() or (utile is not None and not utile(j, i)): continue
                if not np.isfinite(b).all():
                    if zz > 12: continue
                    b = np.where(np.isfinite(b), b, monde(zz, x, y))
                f = os.path.join(SORTIE, str(zz), str(x), f'{y}.webp'); os.makedirs(os.path.dirname(f), exist_ok=True)
                # Au large le détail n'a pas de sens : plus la mer est profonde, plus le pas est grossier, plus la tuile est légère.
                q = coder(b, 1 / 16 if zz >= 15 else 1 / 8); q2 = coder(b, 1 / 2); m = b < -25; q[m] = q2[m]; Image.fromarray(q, 'RGB').save(f, lossless=True, quality=70, method=5, exact=True); L.append([x, y]); poids[zz] = poids.get(zz, 0) + os.path.getsize(f)
        idx[zz] = L
    # Près du rivage : à moins de 700 m d'un point entre -8 m et +8 m (et sur les hauts-fonds de moins de 24 m d'eau).
    p = 32; lo = cv2.resize(((z > -8) & (z < 8)).astype(np.float32), None, fx=1 / p, fy=1 / p, interpolation=cv2.INTER_AREA) > .02; hf = cv2.resize(((z > -24) & (z < 0)).astype(np.float32), None, fx=1 / p, fy=1 / p, interpolation=cv2.INTER_AREA) > .3
    pres = cv2.dilate(lo.astype(np.uint8), np.ones((9, 9), np.uint8)) | hf.astype(np.uint8); pres[:, -3:] = 0
    n = 512 // p; poser(z, ZT, G.tx, G.ty, lambda j, i: pres[j // p:j // p + n, i // p:i // p + n].mean() > .06)
    a, tx, ty = z, G.tx, G.ty
    for zz in range(ZT - 1, 8, -1):
        if tx % 2 or ty % 2 or (a.shape[0] // 512) % 2 or (a.shape[1] // 512) % 2:       # aligne sur les tuiles du zoom du dessus ; le tour reste vide
            b = np.full((a.shape[0] + 512 * (ty % 2), a.shape[1] + 512 * (tx % 2)), np.nan, np.float32); b[512 * (ty % 2):, 512 * (tx % 2):] = a; a = b; tx -= tx % 2; ty -= ty % 2
            c = np.full((a.shape[0] + 512 * ((a.shape[0] // 512) % 2), a.shape[1] + 512 * ((a.shape[1] // 512) % 2)), np.nan, np.float32); c[:a.shape[0], :a.shape[1]] = a; a = c
        a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4; tx //= 2; ty //= 2
        if zz == 13:
            q = 64 // p * 2; poser(a, zz, tx, ty, lambda j, i: pres[j * 2 // p:j * 2 // p + 2 * n, i * 2 // p:i * 2 // p + 2 * n].mean() > .03)
        else: poser(a, zz, tx, ty)
    # Biarritz, au mètre : zooms 15 et 16. Les bords du secteur fin rejoignent le relief de la côte en 80 m.
    F = Grille(FIN, ZF, 14); fin = boucher(relire(F, *mosaique('1m'), 2154), 24); s = 1 << (ZF - ZT); j0 = (F.ty // s - G.ty) * 512; i0 = (F.tx // s - G.tx) * 512
    gros = cv2.resize(z[j0:j0 + F.h // s, i0:i0 + F.w // s], (F.w, F.h), interpolation=cv2.INTER_CUBIC); bon = np.isfinite(fin); w = np.minimum(cv2.distanceTransform(np.pad(bon, 1).astype(np.uint8), cv2.DIST_L2, 5)[1:-1, 1:-1] / 90, 1); fin = np.where(bon, np.nan_to_num(fin) * w + gros * (1 - w), gros).astype(np.float32); np.save(f_('fin.npy'), fin)
    utile = lambda ech: (lambda j, i: (lambda b: (b.min() < 12) and (b.max() > -12))(fin[j * ech:(j + 512) * ech:4, i * ech:(i + 512) * ech:4]))
    poser(fin, 16, F.tx, F.ty, utile(1)); b = (fin[::2, ::2] + fin[1::2, ::2] + fin[::2, 1::2] + fin[1::2, 1::2]) / 4; poser(b, 15, F.tx // 2, F.ty // 2, utile(2))
    (o, s_), (e, n_) = [(x * 180 / R, math.degrees(math.atan(math.exp(y * math.pi / R))) * 2 - 90) for x, y in ((G.x0, G.y1 - G.h * G.pas), (G.x0 + G.w * G.pas, G.y1))]
    json.dump({'emprise': [round(v, 6) for v in (o, s_, e, n_)], 'taille': 512, 'tuiles': {str(k): idx[k] for k in sorted(idx)}}, open(os.path.join(SORTIE, 'index.json'), 'w'), separators=(',', ':'))
    print({k: (len(idx[k]), round(poids.get(k, 0) / 1e6, 1)) for k in sorted(idx)}, 'Mo')


if __name__ == '__main__':
    os.makedirs(TRAVAIL, exist_ok=True)
    for e in (sys.argv[2:] or ['litto3d', 'espagne', 'large', 'terre', 'assembler', 'tuiles']): t = time.time(); globals()[e](); print('—', e, f'{time.time() - t:.0f} s', flush=True)
