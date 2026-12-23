#!/usr/bin/env python3
"""Éclairage nocturne d'une zone vu du satellite, pour le thème « Étoiles » (socle/etoiles.js).

    python3 relais/lueur.py reunion          (écrit reunion/lueur.json ; une à deux minutes)
    python3 relais/lueur.py baie             (écrit baie/lueur.json ; quelques minutes)

 1. Lumière mesurée : la radiance nocturne de l'instrument VIIRS (satellite NOAA-20), publiée chaque nuit par la NASA
    (service GIBS, tuiles de zoom 8, environ 600 m). On lit un an de nuits, on garde les nuits sans Lune (fond de la scène
    sombre) et l'on prend, maille par maille, la médiane : nuages, éclairs et coulées de lave passagères s'effacent.
    Le satellite passe vers 1 h 30 du matin : c'est l'éclairage du cœur de la nuit, extinctions comprises.
 2. La lumière ainsi mesurée est supposée proportionnelle à la population (hypothèse de Walker) : la population de la
    zone est répartie au prorata de la radiance.
 3. La lueur ajoutée au ciel en un point suit la loi de Walker (1977) : I = 0,01 x P / d^2,5, avec P en habitants et d en
    kilomètres, I étant un multiple de la clarté naturelle du ciel, à 45 degrés de hauteur du côté de la source. Les
    contributions s'ajoutent ; la distance est adoucie de 1 km.
Limites : l'écran du relief entre une ville et le point n'est pas compté ; le capteur voit mal la lumière bleue des LED ;
la clarté du ciel elle-même n'est pas mesurée, elle est déduite. Les classes ne remplacent pas des mesures au sol (SQM).
"""
import base64, datetime as dt, io, json, math, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

ZONES = {
    'reunion': dict(bornes=(55.21, -21.40, 55.85, -20.86), population=889679, annee='Insee, 1er janvier 2023'),
    # marge : largeur, en degrés, de la bande autour de la zone dont on compte aussi les lumières (Saint-Malo, Rennes). population : celle de la zone et de sa marge.
    'baie': dict(bornes=(-3.15, 48.25, -2.15, 48.80), marge=0.55, population=1990179, annee='IGN, ADMIN EXPRESS'),
}
GIBS = 'https://gibs.earthdata.nasa.gov'
COUCHE = 'VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance'
Z, KM = 8, 111.2


def lire(url, essais=4):
    for essai in range(essais):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except Exception:
            if essai == essais - 1:
                return None
            time.sleep(1 + 2 * essai)


def main():
    nom = sys.argv[1]
    z = ZONES[nom]
    o, s, e, n = z['bornes']
    mg = z.get('marge', 0.3)
    cosl = math.cos(math.radians((s + n) / 2))
    # Palette de la couche : couleur -> radiance (nW/cm²/sr), milieu de chaque tranche ; la dernière tranche est ouverte.
    pal = {}
    for r, g, b, v in re.findall(r'<ColorMapEntry rgb="(\d+),(\d+),(\d+)" transparent="false"[^>]*? value="\[([^"]*)"', lire(f'{GIBS}/colormaps/v1.3/VIIRS_DayNightBand_At_Sensor_Radiance.xml').decode()):
        a = [float(x) for x in re.findall(r'[\d.]+', v)]
        pal[int(r) << 16 | int(g) << 8 | int(b)] = a[0] if a[-1] > 1000 else (a[0] + a[-1]) / 2
    N = 2 ** Z
    tx = lambda lon: (lon + 180) / 360 * N
    ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
    # Une marge (0,3 degré d'ordinaire) : de la mer autour, pour juger du fond de la scène.
    x0, x1, y0, y1 = int(tx(o - mg)), int(tx(e + mg)), int(ty(n + mg)), int(ty(s - mg))
    jours = [dt.date.today() - dt.timedelta(days=i) for i in range(2, 367)]

    def nuit(d):
        img = np.full(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.nan, 'f4')
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                b = lire(f'{GIBS}/wmts/epsg3857/best/{COUCHE}/default/{d}/GoogleMapsCompatible_Level8/{Z}/{y}/{x}.png')
                if not b:
                    return None
                im = np.array(Image.open(io.BytesIO(b)).convert('RGBA')).astype(np.int64)
                k = im[..., 0] << 16 | im[..., 1] << 8 | im[..., 2]
                t = np.full(k.shape, np.nan, 'f4')
                for c, v in pal.items():
                    t[k == c] = v
                t[im[..., 3] == 0] = np.nan
                img[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t
        return img

    with ThreadPoolExecutor(6) as ex:
        nuits = [i for i in ex.map(nuit, jours) if i is not None]
    # Découpe sur la zone élargie, puis tri des nuits : sans Lune, le quart le plus sombre de la scène est presque noir.
    c0, c1, l0, l1 = int((tx(o - mg) - x0) * 256), int((tx(e + mg) - x0) * 256) + 1, int((ty(n + mg) - y0) * 256), int((ty(s - mg) - y0) * 256) + 1
    A = np.array(nuits)[:, l0:l1, c0:c1]
    A = A[np.isnan(A).mean((1, 2)) < 0.2]
    fond = np.nanpercentile(A.reshape(len(A), -1), 25, 1)
    noires = A[fond <= 0.3]
    if len(noires) < 40:
        sys.exit(f'Trop peu de nuits sans Lune lisibles : {len(noires)} sur {len(nuits)}.')
    M = np.nanmedian(noires, 0)
    plancher = float(np.nanpercentile(M, 20))          # ce que le capteur lit au-dessus d'une mer sans lumière
    L = np.clip(np.nan_to_num(M) - plancher - 0.15, 0, None)   # 0,15 : le bruit du capteur, pour ne pas additionner du vide
    h, w = L.shape
    aire = (40075 / (256 * N)) ** 2 * math.cos(math.radians((s + n) / 2)) ** 2   # km² par maille
    lumiere = float(L.sum()) * aire
    np.savez_compressed(f'/tmp/lueur_{nom}.npz', L=L); print('lumière totale', round(lumiere), 'nW/cm²/sr x km² ; soit', round(lumiere / z['population'], 5), 'par habitant')
    lon = o - mg + (np.arange(w) + 0.5) / w * (e - o + 2 * mg)
    lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (ty(n + mg) + (np.arange(h) + 0.5) / 256) / N))))
    jj, ii = np.nonzero(L)
    pds = L[jj, ii] / L.sum() * z['population']
    S = np.column_stack([(lon[ii] - o) * KM * cosl, (lat[jj] - s) * KM, pds])
    print(len(nuits), 'nuits lues,', len(noires), 'sans Lune ; plancher', round(plancher, 2), '; mailles éclairées', len(S), '; radiance max', float(L.max()))

    # Grille de lueur, 400 m de maille, première ligne au nord, codée en logarithme : v = 40 * (log10(I) + 2,5).
    larg, haut = (e - o) * KM * cosl, (n - s) * KM
    gw, gh = round(larg / 0.4), round(haut / 0.4)
    grille = np.zeros((gh, gw))
    xs = (np.arange(gw) + 0.5) * larg / gw
    for j in range(gh):
        y = haut - (j + 0.5) * haut / gh
        d2 = (xs[:, None] - S[None, :, 0]) ** 2 + (y - S[None, :, 1]) ** 2 + 1
        grille[j] = (0.01 * S[None, :, 2] * d2 ** -1.25).sum(1)
    code = np.clip(np.round(40 * (np.log10(grille) + 2.5)), 0, 255).astype('uint8')

    # Sources regroupées à 2 km, pour dessiner de quel côté le ciel s'éclaircit vu d'un point.
    gros = {}
    for x, y, p in S:
        g = gros.setdefault((int(x // 2), int(y // 2)), [0, 0, 0])
        g[0] += x * p; g[1] += y * p; g[2] += p
    villes = [[round(o + g[0] / g[2] / KM / cosl, 3), round(s + g[1] / g[2] / KM, 3), round(g[2])] for g in gros.values() if g[2] >= 20]
    sortie = Path(__file__).resolve().parent.parent / nom / 'lueur.json'
    sortie.write_text(json.dumps(dict(
        source=f"Radiance nocturne VIIRS (NOAA-20, NASA GIBS), médiane de {len(noires)} nuits sans Lune du {jours[-1].strftime('%d/%m/%Y')} au {jours[0].strftime('%d/%m/%Y')} ; population {z['population']} ({z['annee']}) ; loi de Walker",
        bornes=[o, s, e, n], w=gw, h=gh, v=base64.b64encode(code.tobytes()).decode(), villes=villes), ensure_ascii=False, separators=(',', ':')))
    print(sortie, sortie.stat().st_size, 'octets ; I min/médiane/max', grille.min(), np.median(grille), grille.max())


main()
