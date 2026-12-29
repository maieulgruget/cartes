#!/usr/bin/env python3
"""Relief terre-mer de Nazaré (Portugal), canyon sous-marin compris, pour la carte « Vagues – Nazaré » (nazare/).

  python3 relais/nazare_fonds.py <dossier de travail> [etape …]      # étapes : fonds, canyon, terre, trait, assembler, tuiles

Sources :
  - la mer : EMODnet Bathymetry, modèle européen à 1/16 de minute (115 m environ), lu par son service WCS. Ses hauteurs sont
    comptées depuis les plus basses mers ; le zéro hydrographique portugais est à 2,00 m sous le zéro des cartes terrestres
    (Cascais 1938, Institut hydrographique) : d'où ZH.
  - la tête du canyon, de 6 km au large jusqu'au pied du fort et au port : « Modelo Batimétrico – Canhão da Nazaré », Instituto
    Hidrográfico, 2011, mailles de 25 m, CC BY 4.0, lu par son service WCS. Même zéro qu'EMODnet (écart médian nul au fond).
    Il tombe sur la photo sans décalage (97 % de ses petits fonds sont dans l'eau) ; EMODnet, lui, y est posé 80 m trop au nord,
    à l'ouest comme au milieu du relevé (écart type 21 m, 7 m une fois recalé). On le recale donc partout de RECUL ; hors du
    relevé portugais, ce recalage est une supposition, sans effet sur un plateau plat.
  - la terre : relief mondial (AWS Terrain Tiles), une maille de 30 m environ.
  - le trait de côte : tracé sur la photo aérienne 2018 de la Direção-Geral do Território (25 cm, relue à 2 m) : le sable y est
    ocre, l'eau et l'écume ne le sont pas. Il est supposé pris à mi-marée.
Devant Praia do Norte, au nord du fort, il n'y a pas de relevé ouvert entre le trait de côte et la première profondeur sûre
d'EMODnet (à plus de 130 m du rivage) : une pente régulière de l'un à l'autre. La plage sous l'eau y est donc dessinée, pas mesurée.

Écrit nazare/relief/{z}/{x}/{y}.webp et nazare/relief/index.json, au format de la carte basque (relais/vagues_fonds.py). """
import io, json, math, os, shutil, sys, time
import numpy as np
import cv2
from PIL import Image
from scipy.ndimage import distance_transform_edt, label

ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI)
import vagues_fonds as V
TRAVAIL = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/nazare'); SORTIE = os.path.join(ICI, '..', 'nazare', 'relief')
f_ = lambda nom: os.path.join(TRAVAIL, nom)
LARGE = (-9.72, 39.38, -8.98, 39.82)      # toute la carte : le canyon jusqu'à 2 000 m de fond
PRES = (-9.150, 39.555, -9.045, 39.665)   # Praia do Norte, le fort et la baie, à maille fine
ZH = -2.00
RECUL = 80                                 # mètres vers le sud (voir plus haut)
RIVE = 0.4                                 # altitude donnée au trait de côte de la photo
GL, GP = V.Grille(LARGE, 11, 9), V.Grille(PRES, 14, 12)
# Le promontoire du fort et ses rochers : 30 m de large, invisibles dans un relief à 30 m. Contours relevés sur la photo (points d'une
# image de coin nord-ouest PHARE, 3,0e-6° par 2,312e-6°) ; hauteurs estimées d'après celle du feu du phare, 50 m au-dessus de la mer.
PHARE = (-9.0862, 39.6060)
FALAISE = [(212, 742), (225, 690), (255, 622), (330, 600), (400, 548), (440, 445), (520, 402), (610, 312), (690, 192), (745, 152), (830, 20), (900, -120), (1500, -120), (1500, 700), (1330, 690), (1200, 625), (1100, 578), (1000, 562), (960, 592), (860, 607), (700, 642), (540, 702), (450, 737), (270, 777)]
ROCHERS = [([(5, 770), (75, 755), (130, 790), (125, 815), (70, 830), (45, 865), (15, 830)], 6), ([(85, 640), (125, 610), (215, 592), (222, 640), (195, 665), (208, 720), (125, 718), (120, 690), (150, 660), (95, 678)], 5)]
URL_WCS = 'https://ows.emodnet-bathymetry.eu/wcs?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=emodnet__mean&FORMAT=image/tiff&SUBSET=Long({0},{2})&SUBSET=Lat({1},{3})'
URL_CANYON = 'https://webgeo1.hidrografico.pt/geoserver/mbat25m/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=mbat25m__CanhaoNazare&format=image/tiff'
URL_PHOTO = 'https://cartografia.dgterritorio.gov.pt/wms/ortos2018?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortos2018-RGB&STYLES=&CRS=EPSG:3857&BBOX={0},{1},{2},{3}&WIDTH={4}&HEIGHT={5}&FORMAT=image/png'


def bornes(g): return [(x * 180 / V.R, math.degrees(math.atan(math.exp(y * math.pi / V.R))) * 2 - 90) for x, y in ((g.x0, g.y1 - g.h * g.pas), (g.x0 + g.w * g.pas, g.y1))]


def fonds():
    (o, s), (e, n) = bornes(GL); open(f_('emodnet.tif'), 'wb').write(V.lire(URL_WCS.format(o - .02, s - .02, e + .02, n + .02)))


def emodnet(g):
    """EMODnet relu en courbe sur la grille g, en mètres au-dessus du zéro des cartes terrestres."""
    import rasterio
    with rasterio.open(f_('emodnet.tif')) as src: a = src.read(1).astype(np.float32); t = src.transform
    a = np.where(np.isfinite(a), a, 0); mx = ((g.lon - t.c) / t.a - .5).astype(np.float32); my = ((g.lat + RECUL / 111030 - t.f) / t.e - .5).astype(np.float32)
    z = cv2.remap(a, *np.meshgrid(mx, my), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); c, p = releve(g); return (z * (1 - p) + c * p).astype(np.float32) + ZH, p


def canyon(): open(f_('canyon.tif'), 'wb').write(V.lire(URL_CANYON))


def releve(g):
    """Le relevé portugais relu sur la grille g, et son poids : 1 à plus de 150 m de son bord, 0 dehors."""
    import rasterio
    from rasterio.warp import transform
    with rasterio.open(f_('canyon.tif')) as src: a = src.read(1).astype(np.float64); t = src.transform; crs = src.crs
    bon = np.abs(a) < 1e4; d, (j, i) = distance_transform_edt(~bon, return_indices=True); a = np.where(bon, a, a[j, i]).astype(np.float32)
    p = np.clip(distance_transform_edt(np.pad(bon, 1))[1:-1, 1:-1] * t.a / 150, 0, 1).astype(np.float32)
    # La projection, exacte aux nœuds d'un quadrillage de 64 mailles, droite entre eux.
    n = 64; ii, jj = np.arange(0, g.w + n, n), np.arange(0, g.h + n, n); lon = np.interp(ii, np.arange(g.w), g.lon) + np.maximum(ii - g.w + 1, 0) * (g.lon[1] - g.lon[0]); lat = np.interp(jj, np.arange(g.h), g.lat) + np.maximum(jj - g.h + 1, 0) * (g.lat[-1] - g.lat[-2])
    lo, la = np.meshgrid(lon, lat); X, Y = transform('EPSG:4326', crs, lo.ravel(), la.ravel()); X = ((np.array(X).reshape(lo.shape) - t.c) / t.a - .5).astype(np.float32); Y = ((np.array(Y).reshape(lo.shape) - t.f) / t.e - .5).astype(np.float32)
    u, v = np.meshgrid(np.arange(g.w, dtype=np.float32) / n, np.arange(g.h, dtype=np.float32) / n); mx, my = cv2.remap(X, u, v, cv2.INTER_LINEAR), cv2.remap(Y, u, v, cv2.INTER_LINEAR)
    return cv2.remap(a, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), cv2.remap(p, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def terre():
    for nom, g, z in (('terre_large', GL, 11), ('terre_pres', GP, 14)):
        m = 2 * V.R / (1 << z); i0, j0 = int(round((g.x0 + V.R) / m)), int(round((V.R - g.y1) / m)); out = np.zeros((g.h // 2, g.w // 2), np.float32)
        for j in range(g.h // 512):
            for i in range(g.w // 512):
                a = np.asarray(Image.open(io.BytesIO(V.lire(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{i0 + i}/{j0 + j}.png'))).convert('RGB')).astype(np.float32); out[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        np.save(f_(nom + '.npy'), cv2.resize(cv2.GaussianBlur(out, (0, 0), 1.2), (g.w, g.h), interpolation=cv2.INTER_CUBIC)); print(nom, out.min(), out.max())


def trait():
    """La mer sur la photo : ce qui n'est pas ocre et tient, d'un seul bloc, au large."""
    p = 1; eau = np.zeros((GP.h // p, GP.w // p), np.uint8); vu = eau.copy(); n = 2048
    for j in range(0, GP.h, n):
        for i in range(0, GP.w, n):
            h, w = min(n, GP.h - j), min(n, GP.w - i); b = (GP.x0 + i * GP.pas, GP.y1 - (j + h) * GP.pas, GP.x0 + (i + w) * GP.pas, GP.y1 - j * GP.pas)
            im = np.asarray(Image.open(io.BytesIO(V.lire(URL_PHOTO.format(*b, w, h)))).convert('RGB')).astype(np.int16); r, v, bl = im[..., 0], im[..., 1], im[..., 2]
            noir = im.sum(2) < 6; eau[j:j + h, i:i + w] = noir | (r - bl < 6); vu[j:j + h, i:i + w] = ~noir
    z = np.load(f_('terre_pres.npy')); eau[z > 9] = 0; eau = cv2.morphologyEx(eau, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); eau = cv2.morphologyEx(eau, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    l, _ = label(eau); mer = (l == l[GP.h // 2, 5]).astype(np.uint8); mer = cv2.morphologyEx(mer, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    sol, k = label(1 - mer); t = np.bincount(sol.ravel()); mer[(t[sol] < 1500) & (sol > 0)] = 1      # bateaux, reflets
    l, _ = label(mer); mer = l == l[GP.h // 2, 5]; np.save(f_('mer.npy'), mer); print('mer', mer.mean()); Image.fromarray((mer[::4, ::4] * 255).astype(np.uint8)).save(f_('mer.png'))


def promontoire(z, te):
    def masque(l): p = np.array([V.merc(PHARE[0] + x * 3e-6, PHARE[1] - y * 2.312e-6) for x, y in l]); q = np.c_[(p[:, 0] - GP.x0) / GP.pas, (GP.y1 - p[:, 1]) / GP.pas]; m = np.zeros(z.shape, np.uint8); cv2.fillPoly(m, [np.round(q * 16).astype(np.int32)], 1, shift=4); return m
    m = masque(FALAISE); d = cv2.distanceTransform(m, cv2.DIST_L2, 5) * GP.pas * .77; x = (GP.lon - PHARE[0]) / 3e-6; h = np.interp(x, [200, 480, 700, 900, 1200], [36, 37, 43, 50, 58])[None]
    # Le plateau, une falaise de 9 m de large sur ses bords, et vers l'est le relief mondial qui reprend la main.
    e = np.clip((1450 - x) / 300, 0, 1)[None]; haut = np.maximum(te, h * e + te * (1 - e)); z = np.where(m > 0, z + (np.maximum(haut, z) - z) * np.clip(d / 9, 0, 1), z)
    for l, h in ROCHERS: m = masque(l); d = cv2.distanceTransform(m, cv2.DIST_L2, 5) * GP.pas * .77; z = np.where(m > 0, np.maximum(z, h * np.clip(d / 5, .15, 1)), z)
    return z.astype(np.float32)


def assembler():
    # Au près : à terre le relief ; en mer les relevés, et entre le rivage et leur première profondeur sûre, une pente régulière.
    mer = np.load(f_('mer.npy')); te = np.load(f_('terre_pres.npy')); em, p = emodnet(GP); m = GP.pas * math.cos(math.radians(39.6)); ds = distance_transform_edt(mer) * m; dt = distance_transform_edt(~mer) * m
    sur = mer & (((ds > 130) & (em < -4)) | ((p > .6) & (em < -3)));   # le relevé portugais, plus fin, est sûr bien plus près du bord
    dm, (j, i) = distance_transform_edt(~sur, return_indices=True); dm *= m; fond = em[j, i]; fond = cv2.GaussianBlur(fond, (0, 0), 12)
    t = ds / np.maximum(ds + dm, 1e-3); z = np.where(sur, em, RIVE + (fond - RIVE) * np.power(t, .85))
    k = np.clip(ds / 260, 0, 1)[..., None][..., 0]; z = np.where(mer, z * k + cv2.GaussianBlur(z.astype(np.float32), (0, 0), 6) * (1 - k), z)
    # Le relief mondial met une marche au bord de l'eau : sur le sable, il monte depuis le trait de côte.
    haut = np.maximum(te, RIVE + np.minimum(dt * .045, 3.2)); a = np.clip(dt / 70, 0, 1); z = np.where(mer, z, (RIVE + np.minimum(dt * .055, 4)) * (1 - a) + haut * a)
    raide = (~mer) & (te > 12); z = np.where(raide, np.maximum(z, te * np.clip(dt / 18, 0, 1)), z)
    z = np.where(mer, np.minimum(z, RIVE), z).astype(np.float32); z = promontoire(z, te); z = np.where((np.abs(ds - dt) < 14) & (z < 6), cv2.GaussianBlur(z, (0, 0), 1.5), z); np.save(f_('pres.npy'), z); print('près', z.min(), z.max())
    # Au loin : EMODnet en mer, le relief à terre.
    te = np.load(f_('terre_large.npy')); em = emodnet(GL)[0]; z = np.where(te > 1.5, np.maximum(te, 1), np.minimum(em, -.5)).astype(np.float32); np.save(f_('loin.npy'), z); print('loin', z.min(), z.max())


def tuiles():
    shutil.rmtree(SORTIE, ignore_errors=True); idx, poids = {}, {}
    def poser(a, zz, tx, ty, utile=None):
        L = idx.setdefault(zz, [])
        for j in range(0, a.shape[0], 512):
            for i in range(0, a.shape[1], 512):
                b, x, y = a[j:j + 512, i:i + 512], tx + i // 512, ty + j // 512
                if utile is not None and not utile(b): continue
                f = os.path.join(SORTIE, str(zz), str(x), f'{y}.webp'); os.makedirs(os.path.dirname(f), exist_ok=True); q = V.coder(b, 1 / 8); q2 = V.coder(b, 1 / 2); q3 = V.coder(b, 1.); m = b < -25; q[m] = q2[m]; m = b < -120; q[m] = q3[m]
                Image.fromarray(q, 'RGB').save(f, lossless=True, quality=70, method=5, exact=True); L.append([x, y]); poids[zz] = poids.get(zz, 0) + os.path.getsize(f)
    moitie = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    pres, loin = np.load(f_('pres.npy')), np.load(f_('loin.npy')); poser(pres, 14, GP.tx, GP.ty, lambda b: b.min() < 25 and b.max() > -45)
    a = moitie(pres); poser(a, 13, GP.tx // 2, GP.ty // 2); a = moitie(a); poser(a, 12, GP.tx // 4, GP.ty // 4)
    # Le relief fin prend sa place dans le grand, avec un fondu de 600 m au bord.
    a = moitie(a); x, y = int(round((GP.x0 - GL.x0) / GL.pas)), int(round((GL.y1 - GP.y1) / GL.pas)); h, w = a.shape; b = np.ones((h, w), np.float32); d = np.minimum.reduce([np.arange(w)[None] + np.zeros((h, 1)), (w - 1 - np.arange(w))[None] + np.zeros((h, 1)), np.arange(h)[:, None] + np.zeros((1, w)), (h - 1 - np.arange(h))[:, None] + np.zeros((1, w))]); b = np.clip(d / 20, 0, 1)
    s = loin[y:y + h, x:x + w]; loin[y:y + h, x:x + w] = s * (1 - b) + a * b; np.save(f_('grand.npy'), loin); poser(loin, 11, GL.tx, GL.ty); a = moitie(loin); poser(a, 10, GL.tx // 2, GL.ty // 2); poser(moitie(a), 9, GL.tx // 4, GL.ty // 4)
    (o, s_), (e, n_) = bornes(GP); json.dump({'emprise': [round(v, 6) for v in (o, s_, e, n_)], 'large': list(LARGE), 'taille': 512, 'tuiles': {str(k): idx[k] for k in sorted(idx)}}, open(os.path.join(SORTIE, 'index.json'), 'w'), separators=(',', ':'))
    print({k: (len(idx[k]), round(poids.get(k, 0) / 1e6, 2)) for k in sorted(idx)}, 'Mo')


if __name__ == '__main__':
    os.makedirs(TRAVAIL, exist_ok=True)
    for e in (sys.argv[2:] or ['fonds', 'canyon', 'terre', 'trait', 'assembler', 'tuiles']): t = time.time(); globals()[e](); print('—', e, f'{time.time() - t:.0f} s', flush=True)
