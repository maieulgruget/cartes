#!/usr/bin/env python3
"""La mer autour de toute la Bretagne, dans le style de la baie de Saint-Brieuc : relief sous-marin et image du fond.

    python3 relais/mer_bretagne.py [dossier_de_travail]      (une dizaine de minutes ; demande numpy, scipy, opencv, pillow ; 4 Go de mémoire)

Écrit plongee-baie/large/ (relief/ et fond/, tuiles de 512 points des zooms 5 à 10, index.json), et raccorde les tuiles du
secteur détaillé (plongee-baie/relief/) à ce nouveau large. Avant, la carte prenait hors de la baie un relief mondial à
gros grain : une couture au bord du secteur, et un autre rendu sous le zoom 10.

Sources : au large, le modèle bathymétrique HOMONIM du Shom (maille de 100 m), relu sur sa palette de couleurs, à un
demi-mètre près jusqu'à 150 m de fond ; à la côte et sur l'estran, le RGE ALTI de l'IGN (qui reprend le Litto3D) ; dans la
baie, le secteur détaillé lui-même, si bien que rien ne change en passant de l'un à l'autre ; natures de fond : carte
sédimentaire mondiale du Shom. HOMONIM compte ses fonds sous les plus basses mers : ils sont ramenés au zéro terrestre par
un écart qui suit la marée de chaque côte (6,3 m à Saint-Malo, 3,6 m à Brest…), interpolé : un ordre de grandeur.
Image du fond : teinte du sédiment et ombrage, comme relais/plongee_fonds.py. Ce n'est pas une carte marine."""
import io, json, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
from PIL import Image

DEPOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SECTEUR = os.path.join(DEPOT, 'plongee-baie'); SORTIE = os.path.join(SECTEUR, 'large')
TRAVAIL = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(DEPOT), 'donnees', 'mer_bretagne'); os.makedirs(TRAVAIL, exist_ok=True)
EMPRISE = (-5.98, 46.8, -0.1, 50.2); Z = 10; R = 20037508.342789244; T = 512
PAS = 2 * R / (T << Z)                                   # mètres Mercator par point, au zoom 10 en tuiles de 512
merc = lambda lo, la: (lo * R / 180, math.log(math.tan((90 + la) * math.pi / 360)) * R / math.pi)
(x0, y0), (x1, y1) = merc(*EMPRISE[:2]), merc(*EMPRISE[2:])
TX0, TX1 = int((x0 + R) / PAS // T), int((x1 + R) / PAS // T); TY0, TY1 = int((R - y1) / PAS // T), int((R - y0) / PAS // T)
W, H = (TX1 - TX0 + 1) * T, (TY1 - TY0 + 1) * T; GX0, GY1 = -R + TX0 * T * PAS, R - TY0 * T * PAS
lat_de = lambda y: np.degrees(np.arctan(np.sinh(y * math.pi / R)))
LAT = lat_de(GY1 - (np.arange(H) + .5) * PAS); LON = (GX0 + (np.arange(W) + .5) * PAS) * 180 / R; SOL = PAS * np.cos(np.radians(LAT))[:, None]
HAUT = 7.0                                               # jusque-là, le fond est dessiné : la plus haute mer de la baie

def lire(url, essais=5):
    import time
    for k in range(essais):
        try:
            with urllib.request.urlopen(url, timeout=120) as r: return r.read()
        except Exception as e:
            if k == essais - 1: raise
            time.sleep(2 + 3 * k)
def flou(a, s): return cv2.GaussianBlur(a, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
def proche(a, bon):
    """Valeur du point valable le plus proche, et sa distance en points."""
    d, l = cv2.distanceTransformWithLabels((~bon).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); t = np.zeros(l.max() + 1, np.float32); t[l[bon]] = a[bon]; return t[l], d
def garde(nom, f):
    p = os.path.join(TRAVAIL, nom + '.npy')
    if os.path.exists(p): return np.load(p)
    a = f(); np.save(p, a); return a
def blocs(f, B, fils=4):
    L = [(j, i, min(B, H - j), min(B, W - i)) for j in range(0, H, B) for i in range(0, W, B)]
    with ThreadPoolExecutor(fils) as ex: return list(ex.map(lambda b: (b, f(*b)), L))
boite = lambda j, i, h, w: f'{GX0 + i * PAS},{GY1 - (j + h) * PAS},{GX0 + (i + w) * PAS},{GY1 - j * PAS}'

PALETTE = [[50, 239, 236, 231], [20, 221, 220, 200], [0, 169, 170, 128], [-15, 155, 46, 30], [-30, 248, 214, 22], [-40, 0, 128, 64], [-100, 97, 224, 224], [-125, 49, 208, 242], [-150, 3, 151, 222], [-1000, 14, 112, 192], [-3000, 9, 63, 206], [-4000, 0, 0, 176], [-4850, 71, 52, 150]]
def homonim():
    P = np.array(PALETTE, np.float32); out = np.full((H, W), np.nan, np.float32)
    def bloc(j, i, h, w):
        im = np.asarray(Image.open(io.BytesIO(lire(f'https://services.data.shom.fr/INSPIRE/wms/r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&FORMAT=image/png&TRANSPARENT=true&CRS=EPSG:3857&LAYERS=MNT_ATL100m_HOMONIM_PBMA_3857_WMSR&BBOX={boite(j, i, h, w)}&WIDTH={w}&HEIGHT={h}'))).convert('RGBA')).astype(np.float32)
        c = im[..., :3].reshape(-1, 3); mieux = np.full(len(c), np.inf, np.float32); alt = np.full(len(c), np.nan, np.float32)
        for k in range(len(P) - 1):
            a, b = P[k], P[k + 1]; v = b[1:] - a[1:]; t = np.clip(((c - a[1:]) @ v) / (v @ v), 0, 1); e = np.linalg.norm(a[1:] + t[:, None] * v - c, axis=1); m = e < mieux; mieux[m] = e[m]; alt[m] = (a[0] + t * (b[0] - a[0]))[m]
        alt[im[..., 3].reshape(-1) < 200] = np.nan; return alt.reshape(h, w)
    for (j, i, h, w), a in blocs(bloc, 1024): out[j:j + h, i:i + w] = a
    print('HOMONIM lu', np.isfinite(out).mean()); return out
def rge():
    out = np.full((H, W), np.nan, np.float32)
    def bloc(j, i, h, w):
        a = np.frombuffer(lire(f'https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&FORMAT=image/x-bil;bits=32&CRS=EPSG:3857&BBOX={boite(j, i, h, w)}&WIDTH={w}&HEIGHT={h}'), '<f4').reshape(h, w); return np.where((a > -60) & (a < 9000), a, np.nan)
    for (j, i, h, w), a in blocs(bloc, 1024, 3): out[j:j + h, i:i + w] = a
    print('RGE ALTI lu', np.isfinite(out).mean()); return out
def secteur():
    """Le relief détaillé de la baie, ramené à cette grille (tuiles du zoom 10 déjà faites), et sa marge au bord."""
    ix = json.load(open(os.path.join(SECTEUR, 'relief', 'index.json'))); a, b, c, d = ix['tuiles'][str(Z)]; out = np.full((H, W), np.nan, np.float32); o, s, e, n = ix['emprise']
    for x in range(a, b + 1):
        for y in range(c, d + 1):
            f = os.path.join(SECTEUR, 'relief', str(Z), str(x), f'{y}.png')
            if os.path.exists(f): m = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); out[(y - TY0) * T:(y - TY0 + 1) * T, (x - TX0) * T:(x - TX0 + 1) * T] = m[..., 0] * 256 + m[..., 1] + m[..., 2] / 256 - 32768
    d = np.minimum(np.minimum(LON - o, e - LON)[None] * np.cos(np.radians(LAT))[:, None], np.minimum(LAT - s, n - LAT)[:, None]).astype(np.float32) * 111200
    return out, np.clip((d - 1500) / 2500, 0, 1)         # le secteur s'efface vers le relief mondial sur son dernier kilomètre et demi : on ne le prend qu'au-delà

# Plus basses mers sous le zéro terrestre (IGN 69), par port : l'écart qui ramène les fonds d'HOMONIM au zéro des cartes terrestres.
ZERO = [(-1.99, 48.64, 6.29), (-2.72, 48.65, 5.7), (-3.0, 48.86, 5.3), (-3.97, 48.72, 4.9), (-4.77, 48.57, 4.1), (-4.49, 48.38, 3.64), (-4.55, 47.97, 3.2), (-3.35, 47.7, 2.8), (-2.9, 47.55, 2.9), (-2.2, 47.27, 3.16), (-1.6, 49.65, 3.3), (-1.1, 49.35, 3.7), (-1.6, 48.84, 6.7), (-5.5, 49.8, 3.0), (-1.2, 46.8, 3.3)]
def terres():
    """Les terres : la limite terre-mer du Shom et de l'IGN pour la France (marais derrière leur digue compris) ; ailleurs, ce qu'HOMONIM laisse vide."""
    t = np.zeros((H, W), np.uint8); p = os.path.join(TRAVAIL, 'ltm.json')
    if not os.path.exists(p):
        a = lire('https://services.data.shom.fr/INSPIRE/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES=LIMTM_2154_WFS:limite_terre_mer_france_metropolitaine_polygones&BBOX=100000,6620000,580000,7020000,EPSG:2154'); open(p, 'wb').write(a)
    for f in json.load(open(p))['features']:
        g = f['geometry']
        for pl in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
            L = []
            for an in pl: c = np.asarray(an, np.float64)[:, :2]; x = (c[:, 0] * R / 180 - GX0) / PAS; y = (GY1 - np.log(np.tan((90 + c[:, 1]) * math.pi / 360)) * R / math.pi) / PAS; L.append(np.round(np.stack([x, y], 1) * 16).astype(np.int32))
            q = np.concatenate(L) // 16; a, b = q.min(0) - 1, q.max(0) + 2; a = np.maximum(a, 0); b = np.minimum(b, (W, H))
            if (b <= a).any(): continue
            m = np.zeros((b[1] - a[1], b[0] - a[0]), np.uint8); cv2.fillPoly(m, [l - (a * 16).astype(np.int32) for l in L], 1, shift=4); t[a[1]:b[1], a[0]:b[0]] |= m
    print('terres françaises', t.mean()); return t.astype(bool)

def assembler():
    hom = garde('homonim', homonim); lo, la, v = np.array(ZERO).T; gx, gy = np.meshgrid(LON[::64], LAT[::64]); w = 1 / (((gx[..., None] - lo) * .66) ** 2 + (gy[..., None] - la) ** 2 + .02) ** 1.5
    ecart = cv2.resize(((w * v).sum(-1) / w.sum(-1)).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    # En mer, le RGE ALTI porte parfois un aplat à zéro : une plage parfaitement plate n'est pas un relevé.
    r = garde('rge', rge); f = np.isfinite(r); w = cv2.blur(f.astype(np.float32), (5, 5)) + 1e-6; r0 = np.nan_to_num(r); m1 = cv2.blur(r0, (5, 5)) / w; plat = f & (np.abs(r) < .6) & (cv2.blur(np.abs(r0 - m1) * f, (5, 5)) / w < .004); plat = cv2.dilate(plat.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & (np.abs(r) < .6)
    bon = f & ~plat & (r > -25); del plat, r0, m1, w, f
    terre = garde('terres', terres); vide = ~(hom < 14) & ~bon & ~terre; n, comp, st, _ = cv2.connectedComponentsWithStats(vide.astype(np.uint8), connectivity=4); grand = st[:, 4] > 60; grand[0] = False; terre |= grand[comp]; del vide, comp
    mer = np.where(hom < 14, hom - ecart, np.nan).astype(np.float32); del hom; mer, _ = proche(mer, np.isfinite(mer)); mer = flou(mer, 1.4); m2 = flou(mer, 4); np.copyto(mer, m2, where=mer < -150); del m2
    # La côte et l'estran viennent du RGE ALTI ; il s'arrête à quelques mètres d'eau, où il rejoint HOMONIM en un kilomètre.
    pr, d = proche(np.nan_to_num(r), bon); k = np.clip(d * SOL.astype(np.float32) / 1000, 0, 1); del d; k = k * k * (3 - 2 * k)
    loin = np.where((pr < 6) & (pr > -25), pr * (1 - k) + mer * k, mer); del pr, mer, k; z = np.where(bon, r, loin).astype(np.float32); del loin, r, bon
    """Le niveau de la mer affiché est celui de la baie. À Brest ou à Lorient la mer monte et descend deux fois moins : les
       hauteurs de l'estran y sont étirées d'autant, pour que chaque côte se couvre et se découvre à sa mesure (à l'heure de la
       baie, donc pas à la sienne). Au large et dans la baie, rien ne change ou presque."""
    z += (5.8 / ecart - 1) * np.clip(z, -ecart, ecart); del ecart
    # Au-dessus de toute marée, une terre est une terre : une seule hauteur (la carte lit son vrai relief ailleurs).
    z = np.where(terre, HAUT + 1, np.minimum(z, HAUT + 1)); z = np.where(terre, z, np.minimum(z, HAUT - .2)); del terre
    sec, p = secteur(); z = np.where(np.isfinite(sec) & (p > 0), np.minimum(np.nan_to_num(sec), HAUT + 1) * p + z * (1 - p), z).astype(np.float32)
    print('assemblé', z.min(), z.max()); return z

def milieux():
    """Natures de fond du Shom sur la grille : 0 inconnu, 1 roche, 2 sable, 3 vase."""
    from PIL import ImageDraw
    p = os.path.join(TRAVAIL, 'ndf.json')
    if not os.path.exists(p):
        L = []
        def lot(b): return json.loads(lire(f'https://services.data.shom.fr/INSPIRE/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&TYPENAMES=SEDIM_MONDIALE_BDD_4326_WFS:cartesedimmonde_3857&SRSNAME=EPSG:4326&BBOX={b[0]},{b[1]},{b[2]},{b[3]},EPSG:4326'))['features']
        for a in np.arange(EMPRISE[0], EMPRISE[2], 1.0):
            for b in np.arange(EMPRISE[1], EMPRISE[3], 1.0):
                try: L += lot((a, b, a + 1, b + 1))
                except Exception as e: print('natures', a, b, e)
        vus = {}; [vus.setdefault(f.get('id') or json.dumps(f['geometry'])[:200], f) for f in L]; json.dump(list(vus.values()), open(p, 'w'))
    F = json.load(open(p)); print('natures de fond', len(F))
    sys.argv = sys.argv[:1]; code = {}
    for m, l in {1: ['NFRoche', 'NFC', 'NFCG', 'NFCS', 'NFCV', 'NFCo'], 3: ['NFV', 'NFVC', 'NFVG', 'NFVSG', 'NFVS', 'NFVSF', 'NFSi', 'NFSiA', 'NFA', 'NFASi']}.items():
        for t in l: code[t] = m
    im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im); px = lambda c: ((merc(*c[:2])[0] - GX0) / PAS, (GY1 - merc(*c[:2])[1]) / PAS)
    for f in sorted(F, key=lambda f: {3: 0, 2: 1, 1: 2}[code.get(f['properties'].get('typelem'), 2)]):
        g = f['geometry']
        if not g: continue
        for pl in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
            dr.polygon([px(c) for c in pl[0]], fill=code.get(f['properties'].get('typelem'), 2)); [dr.polygon([px(c) for c in t], fill=0) for t in pl[1:]]
    return np.asarray(im)

def texture(z):
    """L'image du fond, par bandes (la mémoire ne tiendrait pas l'image entière en flottants) ; couleurs déjà multipliées par l'opacité."""
    mil = milieux(); rng = np.random.default_rng(7); bruit = np.zeros(z.shape, np.float32)
    for e, w in ((64, .5), (16, .3), (4, .2)): bruit += w * cv2.resize(rng.standard_normal((H // e + 2, W // e + 2)).astype(np.float32), None, fx=e, fy=e, interpolation=cv2.INTER_CUBIC)[:H, :W]
    C = [np.array(c, np.float32) for c in ([208, 194, 162], [168, 154, 134], [226, 211, 176], [176, 170, 144])]; out = np.zeros((H, W, 4), np.uint8); B, M = 1024, 64
    for j0 in range(0, H, B):
        a, b = max(0, j0 - M), min(H, j0 + B + M); zz, sol, mm = z[a:b], SOL[a:b].astype(np.float32), mil[a:b]
        def ombre(h, f):
            gy, gx = np.gradient(h * f); gy, gx = gy / sol, gx / sol; pente = np.arctan(np.hypot(gx, gy)); aspect = np.arctan2(-gx, gy); t = np.zeros(h.shape, np.float32); ha = np.radians(40)
            for az, w in ((315, .45), (270, .2), (0, .2), (225, .15)): t += (w * (np.sin(ha) * np.cos(pente) + np.cos(ha) * np.sin(pente) * np.cos(np.radians(az) - aspect))).astype(np.float32)
            return t, pente
        base = sum(flou((mm == k).astype(np.float32), 5)[..., None] * C[k] for k in range(4))
        # La maille est dix fois plus large que dans la baie : l'ombrage est poussé d'autant, pour que dunes et vallées se lisent pareil.
        fin, pente = ombre(flou(zz, .8), 7); large, _ = ombre(flou(zz, 5), 10); occl = np.clip((zz - flou(zz, 8)) / 5, -1, 1)
        raide = (np.clip((np.degrees(pente) - 20) / 20, 0, 1) * .6)[..., None]; base = base * (1 - raide) + C[1] * raide; base *= (1 + .06 * bruit[a:b])[..., None]
        prof = np.clip(.45 - zz, 0, None); lointain = 1 - .42 * np.clip(np.log1p(prof) / np.log1p(400), 0, 1); lum = (.66 + .75 * (fin - .55) + .3 * (large - .55)) * (1 + .25 * occl)
        al = np.clip((HAUT + .35 - zz) / .5, 0, 1); rgb = base * (np.clip(lum, .25, 1.15) * lointain * al)[..., None]; out[j0:min(H, j0 + B)] = np.clip(np.dstack([rgb, al * 255]), 0, 255)[j0 - a:min(H, j0 + B) - a].astype(np.uint8)
    # La baie détaillée, à sa place : son image, ramenée à cette grille, avec son propre fondu au bord.
    ix = json.load(open(os.path.join(SECTEUR, 'fond', 'index.json'))); a, b, c, d = ix['tuiles'][str(Z)]
    for x in range(a, b + 1):
        for y in range(c, d + 1):
            f = os.path.join(SECTEUR, 'fond', str(Z), str(x), f'{y}.webp')
            if os.path.exists(f): m = np.asarray(Image.open(f).convert('RGBA')).astype(np.float32); s = (slice((y - TY0) * T, (y - TY0 + 1) * T), slice((x - TX0) * T, (x - TX0 + 1) * T)); w = m[..., 3:] / 255; out[s] = np.clip(np.dstack([m[..., :3] * w, m[..., 3:]]) + out[s] * (1 - w), 0, 255).astype(np.uint8)
    return out

def coder(a):                                            # altitudes en couleurs « terrarium » ; pas plus fin que la mesure, pour des tuiles légères
    q = np.where(a > HAUT + 1, 2, np.where(a > -20, .25, np.where(a > -60, .5, 1))); v = np.clip(np.round(a / q) * q, -11000, 8000) + 32768; r = np.floor(v / 256); g = np.floor(v) - r * 256; return np.dstack([r, g, (v - np.floor(v)) * 256]).astype(np.uint8)
def pyramide(a, dossier, ecrire, utile):
    liste = {}; z, tx, ty = Z, TX0, TY0; octets = 0
    while z >= 5:
        n = 0; L = set()
        for j in range(a.shape[0] // T):
            for i in range(a.shape[1] // T):
                b = a[j * T:(j + 1) * T, i * T:(i + 1) * T]
                if not utile(b, z): continue
                d = os.path.join(SORTIE, dossier, str(z), str(tx + i)); os.makedirs(d, exist_ok=True); f = os.path.join(d, f'{ty + j}.webp'); ecrire(b, f); octets += os.path.getsize(f); n += 1; L.add((tx + i, ty + j))
        liste[z] = [min(x for x, _ in L), max(x for x, _ in L), min(y for _, y in L), max(y for _, y in L)] if L else None; print(dossier, 'zoom', z, n, 'tuiles')
        px, py = tx % 2 * T, ty % 2 * T; hh, ww = a.shape[0] + py, a.shape[1] + px; pad = ((py, -hh % (2 * T)), (px, -ww % (2 * T))) + (((0, 0),) if a.ndim == 3 else ()); a = np.pad(a, pad, mode='edge' if a.ndim == 2 else 'constant'); a = cv2.resize(a, (a.shape[1] // 2, a.shape[0] // 2), interpolation=cv2.INTER_AREA); tx //= 2; ty //= 2; z -= 1
    print(dossier, octets // 1024, 'ko'); return liste

def raccorder(z):
    """Le secteur détaillé rejoignait un relief mondial sur son dernier kilomètre et demi : il rejoint maintenant ce large-ci."""
    ix = json.load(open(os.path.join(SECTEUR, 'relief', 'index.json'))); zt = max(map(int, ix['tuiles'])); o, s, e, n = ix['emprise']; f = 1 << (zt - Z); a, b, c, d = ix['tuiles'][str(zt)]; w, h = (b - a + 1) * T, (d - c + 1) * T; M = np.full((h, w), np.nan, np.float32); chem = lambda zz, x, y: os.path.join(SECTEUR, 'relief', str(zz), str(x), f'{y}.png'); la = set()
    for x in range(a, b + 1):
        for y in range(c, d + 1):
            if os.path.exists(chem(zt, x, y)): m = np.asarray(Image.open(chem(zt, x, y)).convert('RGB')).astype(np.float32); M[(y - c) * T:(y - c + 1) * T, (x - a) * T:(x - a + 1) * T] = m[..., 0] * 256 + m[..., 1] + m[..., 2] / 256 - 32768; la.add((x, y))
    p = PAS / f; X = -R + (a * T + np.arange(w) + .5) * p; Y = R - (c * T + np.arange(h) + .5) * p; lon, lat = X * 180 / R, lat_de(Y); bord = np.minimum(np.minimum(lon - o, e - lon)[None] * math.cos(math.radians(48.6)), np.minimum(lat - s, n - lat)[:, None]) * 111200
    k = np.clip((bord - 1500) / 1800, 0, 1).astype(np.float32); k = k * k * (3 - 2 * k)
    from scipy.ndimage import map_coordinates
    gx, gy = (X - GX0) / PAS - .5, (GY1 - Y) / PAS - .5
    for j in range(0, h, 1024):
        q = k[j:j + 1024]; yy, xx = np.meshgrid(gy[j:j + 1024], gx, indexing='ij'); g = map_coordinates(z, [yy, xx], order=1).astype(np.float32); m = M[j:j + 1024]
        mer = np.isfinite(m) & (q < 1) & (m < HAUT) & (g < HAUT); m[mer] = (m * q + g * (1 - q))[mer]                # à terre, le secteur garde son relief
    def terrarium(v): v = np.round((np.nan_to_num(v) + 32768) * 8) / 8; r = np.floor(v / 256); g = np.floor(v) - r * 256; return np.dstack([r, g, (v - np.floor(v)) * 256]).astype(np.uint8)
    for x, y in la: Image.fromarray(terrarium(M[(y - c) * T:(y - c + 1) * T, (x - a) * T:(x - a + 1) * T])).save(chem(zt, x, y))
    zz, tx, ty = zt, a, c
    while zz > Z:
        px, py = tx % 2 * T, ty % 2 * T; hh, ww = M.shape[0] + py, M.shape[1] + px; B = np.pad(M, ((py, -hh % (2 * T)), (px, -ww % (2 * T))), constant_values=np.nan)
        import warnings; warnings.simplefilter('ignore'); M = np.nanmean(B.reshape(B.shape[0] // 2, 2, B.shape[1] // 2, 2), axis=(1, 3)); tx //= 2; ty //= 2; zz -= 1
        for j in range(M.shape[0] // T):
            for i in range(M.shape[1] // T):
                f = chem(zz, tx + i, ty + j); v = M[j * T:(j + 1) * T, i * T:(i + 1) * T]
                if not os.path.exists(f): continue
                if np.isnan(v).any():                      # hors des tuiles du secteur : le large pour la mer, le relief mondial d'avant pour la terre
                    m = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); avant = m[..., 0] * 256 + m[..., 1] + m[..., 2] / 256 - 32768
                    q = 1 << (zz - Z); xg = ((tx + i) * T + np.arange(T) + .5) / q - TX0 * T - .5; yg = ((ty + j) * T + np.arange(T) + .5) / q - TY0 * T - .5; yy, xx = np.meshgrid(yg, xg, indexing='ij'); g = map_coordinates(z, [yy, xx], order=1); v = np.where(np.isnan(v), np.where(g < HAUT, g, np.maximum(avant, HAUT + .3)), v)
                Image.fromarray(terrarium(v)).save(f)
    print('secteur raccordé')

def habitats(z):
    """Les milieux des poissons au-delà de la baie : profondeur et nature du fond tous les kilomètres, jusqu'à 90 m d'eau."""
    import base64
    mil = milieux(); o, s, e, n = -5.6, 47.2, -0.7, 49.85; pl, pa = .015, .01; w, h = int((e - o) / pl), int((n - s) / pa); P, N = np.full((h, w), 255, np.uint8), np.zeros((h, w), np.uint8)
    lo = o + (np.arange(w) + .5) * pl; la = n - (np.arange(h) + .5) * pa; i = ((lo * R / 180 - GX0) / PAS).astype(int); j = ((GY1 - np.log(np.tan((90 + la) * math.pi / 360)) * R / math.pi) / PAS).astype(int); sec = [-2.86, 48.49, -2.4, 48.72]
    for a in range(h):
        for b in range(w):
            q = z[j[a] - 6:j[a] + 7, i[b] - 6:i[b] + 7]; v = float(np.median(q))
            if v > -1 or v < -90 or (sec[0] < lo[b] < sec[2] and sec[1] < la[a] < sec[3]): continue
            m = np.bincount(mil[j[a] - 6:j[a] + 7, i[b] - 6:i[b] + 7].ravel(), minlength=4); P[a, b] = round(-v); N[a, b] = int(m.argmax()) + (4 if (q > -1).any() else 0) + (8 if q.max() - q.min() > 12 else 0)   # 4 : la terre est à moins de 600 m ; 8 : fond accidenté
    f = os.path.join(SORTIE, 'habitats.json'); json.dump(dict(o=o, n=n, pasLon=pl, pasLat=pa, w=w, h=h, p=base64.b64encode(P.tobytes()).decode(), m=base64.b64encode(N.tobytes()).decode()), open(f, 'w')); print('habitats', (P < 255).sum(), 'points,', os.path.getsize(f) // 1024, 'ko')

def index(rel, fond):
    sans = {k: {z: [f'{x}/{y}' for x in range(b[0], b[1] + 1) for y in range(b[2], b[3] + 1) if not os.path.exists(os.path.join(SORTIE, k, str(z), str(x), f'{y}.webp'))] for z, b in L.items() if b} for k, L in (('relief', rel), ('fond', fond))}   # la carte ne demande pas ce qui n'existe pas
    json.dump(dict(emprise=EMPRISE, taille=T, relief=rel, fond=fond, sans={k: {z: l for z, l in v.items() if l} for k, v in sans.items()}), open(os.path.join(SORTIE, 'index.json'), 'w'), separators=(',', ':'))

if __name__ == '__main__':
    print(W, H, 'points,', TX1 - TX0 + 1, '×', TY1 - TY0 + 1, 'tuiles'); z = garde('assemble', assembler)
    import shutil; shutil.rmtree(SORTIE, ignore_errors=True)
    rel = pyramide(z, 'relief', lambda b, f: Image.fromarray(coder(b)).save(f, lossless=True, quality=100, method=6), lambda b, zz: zz < 10 or ((b < HAUT + 1).any() and (b > -12).any()))   # au zoom 10, seulement la côte ; le large se contente du zoom 9
    t = texture(z)
    def ecrire(b, f): b = b.astype(np.float32); a = b[..., 3:]; c = np.where(a > 0, b[..., :3] * 255 / np.maximum(a, 1), 0); Image.fromarray(np.clip(np.dstack([c, a]), 0, 255).astype(np.uint8), 'RGBA').save(f, quality=80, method=6)
    fond = pyramide(t, 'fond', ecrire, lambda b, zz: b[..., 3].max() > 0)
    index(rel, fond); habitats(z); raccorder(z)
