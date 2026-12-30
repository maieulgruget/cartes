#!/usr/bin/env python3
"""Données de tempete/ : la tempête Éric, vendredi 1er janvier 2027. La prévision de Météo-France avant, les stations après.

   python3 -B relais/tempete.py prevoir      dernier calcul du modèle qui couvre toute la journée ; ne fait rien s'il est déjà là, ni une fois la tempête commencée
   python3 -B relais/tempete.py mesurer      rafales relevées par les stations (publiées le matin pour la veille)

Options, pour rejouer un autre jour ailleurs : --jour 2026-12-29 --veille 2026-12-28T18 --sortie DOSSIER.
Le modèle : AROME (0,025°, environ 2,5 km) dès qu'un calcul va jusqu'à minuit le jour dit, ARPEGE (0,1°, environ 10 km) en attendant. Un seul modèle à la fois : les mêler laisserait une marche dans la carte.
Demande numpy, scipy, pillow, contourpy, eccodes. Aucune clé. Sources, méthode et limites : tempete/LISEZMOI.md."""
import argparse, datetime as dt, io, json, os, re, subprocess, sys, tempfile, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
import numpy as np
SEAU = 'https://meteofrance-pnt.s3.rbx.io.cloud.ovh.net/'
MODELES = {'AROME': ('arome', '0025', .025, 51), 'ARPEGE': ('arpege', '01', .1, 102)}      # dossier, résolution, maille en degrés, dernière échéance
CADRE = (-6.4, 45.5, 4.6, 51.6)      # ouest, sud, est, nord
CLIMATO = 'https://www.data.gouv.fr/api/1/datasets/donnees-climatologiques-de-base-horaires/'
DEPS = '02 08 10 14 16 17 18 22 27 28 29 35 36 37 41 44 45 49 50 51 53 56 59 60 61 62 72 75 76 77 78 79 80 85 86 89 91 92 93 94 95'.split()
UTC, PARIS = dt.timezone.utc, ZoneInfo('Europe/Paris')
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tempete', 'donnees')
ecrire = lambda f, o: open(f, 'w', encoding='utf-8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
z = lambda t: t.strftime('%Y-%m-%dT%H:%M:%SZ')


def lire(u):
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'cartes-perso'}), timeout=300) as r: return r.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if k == 3 or getattr(e, 'code', 0) in (403, 404): raise


def fichiers(modele, run, debut, fin):
    """Les fichiers SP1 (vent, pression) d'un calcul qui couvrent les heures demandées ; rien si l'un d'eux n'est pas encore là."""
    d, res, _, _ = MODELES[modele]; x = lire(f'{SEAU}?list-type=2&prefix=pnt/{z(run)}/{d}/{res}/SP1/').decode(); L = {}
    for c in re.findall(r'<Key>([^<]+)</Key>', x):
        m = re.search(r'__SP1__(\d+)H(\d+)H__', c)
        if m: L.update({h: c for h in range(int(m[1]), int(m[2]) + 1)})
    H = [round((debut - run).total_seconds() / 3600) + k for k in range(round((fin - debut).total_seconds() / 3600) + 1)]
    return sorted({L[h] for h in H}) if all(h in L for h in H) else None


def champs(contenu, maille):
    """(grandeur, heure UTC) → grille, du nord au sud, sur CADRE."""
    import eccodes as ec
    O, S, E, N = CADRE; out = {}
    with tempfile.NamedTemporaryFile() as t:
        t.write(contenu); t.flush()
        with open(t.name, 'rb') as f:
            while (g := ec.codes_grib_new_from_file(f)) is not None:
                G = lambda k: ec.codes_get(g, k); q = {(2, 22): 'raf', (2, 2): 'u', (2, 3): 'v', (3, 1): 'p'}.get((G('parameterCategory'), G('parameterNumber')))
                if q and G('discipline') == 0 and (G('typeOfLevel') == 'meanSea' if q == 'p' else G('level') == 10):
                    if q == 'raf': a, b = map(int, G('stepRange').split('-')); assert b - a == 1, 'rafale sur ' + G('stepRange')      # la plus forte de l'heure écoulée
                    la, lo = G('latitudeOfFirstGridPointInDegrees'), (G('longitudeOfFirstGridPointInDegrees') + 180) % 360 - 180; v = ec.codes_get_values(g).reshape(G('Nj'), G('Ni'))
                    assert abs(G('iDirectionIncrementInDegrees') - maille) < 1e-6 and la > G('latitudeOfLastGridPointInDegrees')
                    j, i = round((la - N) / maille), round((O - lo) / maille); v = v[j:j + round((N - S) / maille) + 1, i:i + round((E - O) / maille) + 1]
                    out[q, dt.datetime.strptime(f"{G('validityDate')}{G('validityTime'):04d}", '%Y%m%d%H%M').replace(tzinfo=UTC)] = v.astype('f4')
                ec.codes_release(g)
    return out


def lignes(grille, niveaux, maille, masque=None, dec=2):
    from contourpy import contour_generator
    O, S, E, N = CADRE; ny, nx = grille.shape; a = np.ma.array(grille, mask=masque) if masque is not None else grille
    c = contour_generator(np.linspace(O, E, nx), np.linspace(N, S, ny), a); F = []
    for n in niveaux:
        for l in c.lines(n):
            if np.hypot(*np.diff(l, axis=0).T).sum() < .5: continue      # les petites boucles : du bruit
            pas = max(1, round(.04 / maille)); k = np.r_[np.arange(0, len(l) - 1, pas), len(l) - 1]; F.append((n, np.round(l[k], dec).tolist()))
    return F


def prevoir(a, debut, fin):
    if dt.datetime.now(UTC) > fin + dt.timedelta(days=10): print('tempête passée depuis longtemps : rien à faire'); return      # le serveur ne garde que quinze jours de calculs
    from PIL import Image
    from scipy.ndimage import gaussian_filter, median_filter
    ancien = os.path.join(a.sortie, 'prevision.json'); ancien = json.load(open(ancien, encoding='utf-8')) if os.path.exists(ancien) else {}
    derniere = min(dt.datetime.now(UTC), dt.datetime.strptime(a.veille, '%Y-%m-%dT%H').replace(tzinfo=UTC)); derniere = derniere.replace(minute=0, second=0, microsecond=0) - dt.timedelta(hours=derniere.hour % 3)
    for modele, (_, _, maille, portee) in MODELES.items():
        run = derniere; F = None
        while run > derniere - dt.timedelta(hours=36):
            if (fin - run).total_seconds() / 3600 <= portee and (F := fichiers(modele, run, debut, fin)): break
            run -= dt.timedelta(hours=3)
        if F: break
    if not F: sys.exit('aucun calcul ne couvre la journée')
    if (ancien.get('modele'), ancien.get('calcul')) == (modele, z(run)): print('déjà là :', modele, z(run)); return
    D = {}
    for c in F: print(c); D.update(champs(lire(SEAU + c), maille))
    T = [debut + dt.timedelta(hours=h) for h in range(25)]      # heure h : la plus forte rafale entre h - 1 et h, heure de Paris
    pile = lambda q: np.stack([D[q, t] for t in T]); raf, u, v, p = pile('raf') * 3.6, pile('u'), pile('v'), pile('p') / 100; assert np.isfinite(raf).all() and raf.max() < 254
    nh, ny, nx = raf.shape; sens = (np.degrees(np.arctan2(-u, -v)) + 360) % 360      # d'où vient le vent
    os.makedirs(a.sortie, exist_ok=True); Image.fromarray(np.rint(raf[1:] / 2).astype('u1').reshape(-1, nx)).convert('RGB').save(a.sortie + '/rafales.webp', lossless=True, quality=100, method=6)      # au pas de 2 km/h : le modèle ne fait pas mieux, et le fichier pèse moitié moins
    k = max(1, round(.2 / maille)); Image.fromarray((np.rint(sens[1:, ::k, ::k] / 2) % 180).astype('u1').reshape(-1, sens[0, 0, ::k].size)).convert('RGB').save(a.sortie + '/sens.webp', lossless=True, quality=100, method=6)      # degrés, par deux
    # Heure du pic, au milieu de l'heure écoulée. Lissée sur une cinquantaine de kilomètres avant de tracer les lignes : point par point, elle saute d'une bouffée à l'autre.
    M = raf[1:].max(0); A = raf[1:].argmax(0); B = np.clip(A, 1, 22); x, y, w = (np.take_along_axis(raf[1:], (B + e)[None], 0)[0] for e in (-1, 0, 1))      # la plus forte et ses deux voisines : une parabole place le pic entre deux heures
    H = A + .5 + np.where(A == B, np.clip(.5 * (x - w) / np.minimum(x - 2 * y + w, -1e-3), -.5, .5), 0); m = round(.5 / maille) // 2 * 2 + 1; L = gaussian_filter(median_filter(H, m), .15 / maille); faible = gaussian_filter(M, .1 / maille) < a.seuil
    ecrire(a.sortie + '/lignes.json', {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'h': n}, 'geometry': {'type': 'LineString', 'coordinates': l}} for n, l in lignes(L, range(1, 24), maille, faible)]})
    ecrire(a.sortie + '/isobares.json', [[[n, l] for n, l in lignes(gaussian_filter(p[h], .15 / maille), range(940, 1050, 4), maille, dec=2)] for h in range(1, 25)])
    fort = M >= a.seuil; e = np.abs(L - H)[fort]
    ecrire(a.sortie + '/prevision.json', dict(jour=a.jour, modele=modele, maille=maille, calcul=z(run), cadre=CADRE, nx=nx, ny=ny, heures=24, sens=dict(nx=int(sens[0, 0, ::k].size), ny=int(sens[0, ::k, 0].size), pas=round(k * maille, 3)), ecart=[round(float(np.median(e)), 1), round(float(np.percentile(e, 90)), 1)]))
    print(modele, z(run), f'{nx} × {ny} ; rafale la plus forte {M.max():.0f} km/h ; ligne contre pic brut : {np.median(e):.1f} h de médiane, {np.percentile(e, 90):.1f} h au 90e centile')


def nom(s):
    s = re.sub(r'\s*-?\s*\b(SYN|SEM|AERO|SA|NAV|CDM|RAD)$', '', re.sub(r'[_ ]+', ' ', s).strip()).title(); s = re.sub(r'\b(St|Ste)\b', lambda m: {'St': 'Saint', 'Ste': 'Sainte'}[m[1]], s)
    s = re.sub(r'^Pte\b', 'Pointe', s); s = re.sub(r'\bCart$', 'Carteret', s); s = re.sub(r'\ble P$', 'le Phare', s, flags=re.I)      # la source coupe les noms longs, et n'a pas d'accents
    for x, y in {'Fecamp': 'Fécamp', 'Heve': 'Hève', "'H": "'h", 'Frehel': 'Fréhel', 'Brehat': 'Bréhat', 'Ile ': 'Île ', 'Cap-': 'Cap '}.items(): s = s.replace(x, y)
    s = re.sub(r"(?<=[ '-])(De|Du|Des|La|Le|Les|Sur|En|Et|D|L)\b", lambda m: m[1].lower(), s); return s[0].upper() + s[1:]


def mesurer(a, debut, fin):
    if not fin < dt.datetime.now(UTC) < fin + dt.timedelta(days=30): print('trop tôt, ou trop tard : rien à faire'); return
    U = {m[1]: r['url'] for r in json.loads(lire(CLIMATO))['resources'] if (m := re.search(r'/H_(\w\w)_latest-', r['url'])) and m[1] in (a.deps.split(',') if a.deps else DEPS)}
    jours = sorted({(debut + dt.timedelta(hours=h)).strftime('%Y%m%d') for h in range(25)}); motif = '^[^;]*;[^;]*;[^;]*;[^;]*;[^;]*;(' + '|'.join(jours) + ')'
    def departement(d):      # 12 à 18 Mo par département, dont on ne garde que deux jours : filtrés au vol
        r = subprocess.run(['bash', '-c', 'set -o pipefail; curl -fsS --retry 3 "$1" | zcat | { read -r l; echo "$l"; grep -aE "$2" || true; }', '-', U[d], motif], capture_output=True, text=True, errors='replace')
        if r.returncode: raise SystemExit(f'{d} : {r.stderr.strip()}')
        L = r.stdout.splitlines(); e = L[0].split(';'); return [dict(zip(e, l.split(';'))) for l in L[1:]]
    S, vues = {}, 0
    with ThreadPoolExecutor(4) as x:
        for L in x.map(departement, U):
            for q in L:
                t = dt.datetime.strptime(q['AAAAMMJJHH'], '%Y%m%d%H').replace(tzinfo=UTC); h = round((t - debut).total_seconds() / 3600); la, lo = float(q['LAT']), float(q['LON'])
                if not 1 <= h <= 24 or not q.get('FXI') or not (CADRE[0] < lo < CADRE[2] and CADRE[1] < la < CADRE[3]): continue
                s = S.setdefault(q['NUM_POSTE'], dict(n=nom(q['NOM_USUEL']), la=round(la, 4), lo=round(lo, 4), alt=int(float(q['ALTI'] or 0)), r=[None] * 24, m=[None] * 24)); s['r'][h - 1] = round(float(q['FXI']) * 3.6)
                if q.get('HXI'): c = q['HXI'].zfill(4); s['m'][h - 1] = int(c[2:])      # minute de la rafale
    F = []
    for c, s in S.items():
        if sum(v is not None for v in s['r']) < 20: continue      # une journée trouée peut avoir manqué le pic
        k = max((h for h in range(24) if s['r'][h] is not None), key=lambda h: s['r'][h]); s['pic'] = [k, s['m'][k]]; del s['m']; F.append(s)
    if len(F) < 10: print(len(F), 'stations seulement : relevés pas encore complets'); return
    ecrire(a.sortie + '/mesures.json', dict(jour=a.jour, lu=z(dt.datetime.now(UTC)), stations=sorted(F, key=lambda s: -max(v or 0 for v in s['r'])))); print(len(F), 'stations ;', [(s['n'], max(v or 0 for v in s['r'])) for s in sorted(F, key=lambda s: -max(v or 0 for v in s['r']))][:6])


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('quoi', choices=['prevoir', 'mesurer']); p.add_argument('--jour', default='2027-01-01'); p.add_argument('--veille', default='2026-12-31T18', help='dernier calcul montré (heure UTC)'); p.add_argument('--sortie', default=ICI); p.add_argument('--seuil', type=float, default=75, help='sous cette rafale (km/h), pas de ligne horaire'); p.add_argument('--deps')
    a = p.parse_args(); debut = dt.datetime.strptime(a.jour, '%Y-%m-%d').replace(tzinfo=PARIS).astimezone(UTC); {'prevoir': prevoir, 'mesurer': mesurer}[a.quoi](a, debut, debut + dt.timedelta(hours=24))
