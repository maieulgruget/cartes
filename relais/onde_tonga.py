#!/usr/bin/env python3
"""Données d'onde-tonga/ : l'onde de pression du Hunga Tonga (15 janvier 2022) sur quinze baromètres continus autour du globe et sur les 177 baromètres horaires de Météo-France.

   python3 -B relais/onde_tonga.py prendre DOSSIER     télécharge : ws.resif.fr, et 2,4 Go lus au vol chez Météo-France (quelques minutes)
   python3 -B relais/onde_tonga.py faire DOSSIER       écrit onde-tonga/donnees/monde.bin et mesures.json

Sources, méthode et limites : onde-tonga/LISEZMOI.md. Demande numpy, scipy et obspy."""
import csv, datetime as dt, gzip, io, json, math, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'onde-tonga', 'donnees')
WS, MF = 'https://ws.resif.fr/fdsnws', 'https://www.data.gouv.fr/api/1/datasets/donnees-climatologiques-de-base-horaires/'
VOLCAN = (-20.545, -175.393); EXPLOSION = 4.25; R = 6371.0088; TOUR = 2 * math.pi * R      # heure UTC du 15 janvier ; km
PAS, FIN = 2, 102      # monde.bin : une valeur toutes les deux minutes, de 0 à 102 h
# station, emplacement, voie, nom affiché
POSTES = [('G', 'FUTU', '00', 'LDI', 'Futuna'), ('G', 'NOUC', '00', 'LDO', 'Nouvelle-Calédonie'), ('G', 'COYC', '00', 'LDI', 'Patagonie'), ('G', 'UNM', '00', 'LDI', 'Mexico'), ('G', 'PEL', '00', 'LDI', 'Santiago du Chili'), ('G', 'HDC', '00', 'LDO', 'Costa Rica'), ('G', 'SPB', '00', 'LDI', 'São Paulo'), ('G', 'RER', '00', 'LDI', 'La Réunion'), ('G', 'FDFM', '00', 'LDI', 'Martinique'), ('G', 'MPG', '00', 'LDO', 'Guyane'), ('G', 'ATD', '00', 'LDI', 'Djibouti'), ('FR', 'WLS', '00', 'LDO', 'Alsace'), ('G', 'SSB', '10', 'LDI', 'Pilat'), ('G', 'SOK', '00', 'LDI', 'Sénégal'), ('G', 'TAM', '00', 'LDI', 'Tamanrasset')]
HEURES = {19: (15, 16, 17, 18, 22, 23), 20: (15, 16, 17, 18, 22, 23), 21: (15, 16, 17, 18, 22, 23), 24: (21, 22, 23, 28, 29), 25: (21, 22, 23, 28, 29), 26: (21, 22, 23, 28, 29)}      # heure UTC : heures calmes qui donnent la pression attendue


def distance(la, lo): a, b, c, e = map(math.radians, (*VOLCAN, la, lo)); return R * math.acos(math.sin(a) * math.sin(c) + math.cos(a) * math.cos(c) * math.cos(e - b))


def lire(u, corps=None):
    with urllib.request.urlopen(urllib.request.Request(u, data=corps, headers={'User-Agent': 'cartes-perso'}), timeout=300) as r: return r.read()


def prendre(D):
    os.makedirs(D, exist_ok=True); open(D + '/tonga.mseed', 'wb').write(lire(WS + '/dataselect/1/query', '\n'.join(f'{p[0]} {p[1]} {p[2]} {p[3]} 2022-01-15T00:00:00 2022-01-20T00:00:00' for p in POSTES).encode()))
    open(D + '/reponse.xml', 'wb').write(lire(WS + '/station/1/query?level=response&format=xml&channel=LDI,LDO&network=G,FR&starttime=2022-01-15T00:00:00&endtime=2022-01-20T00:00:00'))
    U = [r['url'] for r in json.loads(lire(MF))['resources'] if re.search(r'/H_([0-8]\d|9[0-5]|2A|2B)_previous-2020-2024', r['url'])]
    def departement(u):
        for k in range(4):
            try:
                L = []
                with urllib.request.urlopen(u, timeout=300) as r, gzip.open(r, 'rt', encoding='utf-8', errors='replace') as g:
                    e = g.readline().rstrip('\n').split(';'); i = [e.index(n) for n in ('NUM_POSTE', 'NOM_USUEL', 'LAT', 'LON', 'ALTI', 'AAAAMMJJHH', 'PSTAT')]
                    for l in g:
                        if ';2022011' not in l: continue
                        q = l.rstrip('\n').split(';'); q = [q[j] for j in i]
                        if '20220114' <= q[5][:8] <= '20220119' and q[6]: L.append(q)
                return L
            except Exception as x:
                if k == 3: raise
                time.sleep(4)
    with ThreadPoolExecutor(5) as x, open(D + '/horaires.csv', 'w', encoding='utf-8') as f:
        w = csv.writer(f, delimiter=';')
        for L in x.map(departement, U): w.writerows(L)


def nom(s):
    s = re.sub(r'\s*-?\s*\b(SYN|SEM|AERO|SA)$', '', re.sub(r'[_ ]+', ' ', s).strip()).title(); s = re.sub(r'\b(St|Ste)\b', lambda m: {'St': 'Saint', 'Ste': 'Sainte'}[m[1]], s); s = re.sub(r"\b(De|Du|Des|La|Le|Les|Sur|En|Et|D'|L')\b", lambda m: m[1].lower(), s); s = re.sub(r"'(\w)", lambda m: "'" + m[1].upper(), s); return s[0].upper() + s[1:]


def ecart(p, demi=90, lisse=60):
    """Ce qui reste sans la météo : la pression moins sa médiane glissante sur trois heures, elle-même lissée. p : une valeur par minute."""
    from scipy.ndimage import median_filter, uniform_filter1d; return p - uniform_filter1d(median_filter(p, 2 * demi + 1, mode='nearest'), lisse, mode='nearest')


def faire(D):
    from obspy import read, UTCDateTime as U; T0 = U('2022-01-15T00:00:00'); s = read(D + '/tonga.mseed').merge(method=1); X = open(D + '/reponse.xml', encoding='utf-8').read(); M, B = [], []
    for res, c, l, v, n in POSTES:
        b = re.search(rf'<Station code="{c}".*?</Station>', X, re.S)[0]; la, lo = float(re.search(r'<Latitude[^>]*>([^<]+)', b)[1]), float(re.search(r'<Longitude[^>]*>([^<]+)', b)[1]); q = next(m[0] for m in re.finditer(r'<Channel .*?</Channel>', b, re.S) if f'code="{v}"' in m[0][:400] and f'locationCode="{l}"' in m[0][:400])
        g = float(re.search(r'<Coefficient number="1"[^>]*>([^<]+)', q)[1]) * (1 if '<Name>mbar' in q else .01)      # hPa par unité
        t = s.select(station=c, location=l, channel=v)[0].copy(); t.trim(T0, T0 + 120 * 3600 - 1, pad=True, fill_value=None); x = np.ma.filled(t.data.astype(float), np.nan)[:432000]; x = np.nanmean(x.reshape(-1, 60), 1) * g; assert np.isfinite(x).all(), c
        r = ecart(x); d = distance(la, lo); h = np.arange(7200) / 60; P = []
        for k in range(6):      # six passages : la plus forte crête et le plus fort creux autour de l'heure attendue
            km = k // 2 * TOUR + (d if k % 2 == 0 else TOUR - d); e = EXPLOSION + km / 3.6 / 310; w = (h > e - .8) & (h < e + 1.3); i, j = np.argmax(r[w]), np.argmin(r[w]); P.append([round(float(h[w][i]), 2), round(float(r[w][i]), 2), round(float(h[w][j]), 2), round(float(r[w][j]), 2)])
        calme = 1.4826 * np.median(np.abs(r[int(29 * 60):int(45 * 60)])); M.append(dict(n=n, code=f'{res}.{c}', la=round(la, 3), lo=round(lo, 3), d=round(d), pic=P)); y = r[:FIN * 60].reshape(-1, PAS).mean(1); B.append(np.clip(np.rint(y * 1000), -32767, 32767).astype('<i2')); print(f'{n:20}{d:7.0f} km  bruit {calme:.2f}  ' + '  '.join(f'{p[0]:.2f} h {p[1]:+.2f}/{p[3]:+.2f}' for p in P))
    o = np.argsort([m['d'] for m in M]); np.concatenate([B[i] for i in o]).tofile(ICI + '/monde.bin'); M = [M[i] for i in o]
    for k in range(6): v = [[(k // 2 * TOUR + (m['d'] if k % 2 == 0 else TOUR - m['d'])) / 3.6 / (m['pic'][k][i] - EXPLOSION) for m in M if m['d'] > 3000] for i in (0, 2)]; print('passage', k + 1, 'crête', round(float(np.median(v[0]))), 'm/s, creux', round(float(np.median(v[1]))), 'm/s ; hauteur', round(float(np.median([m['pic'][k][1] for m in M])), 2), round(float(np.median([m['pic'][k][3] for m in M])), 2))
    S = {}      # Météo-France : pression à l'heure pile, moins une parabole ajustée sur les heures calmes voisines
    for q in csv.reader(open(D + '/horaires.csv', encoding='utf-8'), delimiter=';'): S.setdefault(q[0], (q[1], float(q[2]), float(q[3]), {}))[3][(int(q[5][6:8]) - 15) * 24 + int(q[5][8:])] = float(q[6])
    F = []
    for k, (n, la, lo, p) in S.items():
        if not all(h in p for h in range(15, 30)): continue
        r = [p[h] - float(np.polyval(np.polyfit(np.array(H) - h, [p[a] for a in H], 2), 0)) for h, H in HEURES.items()]; F.append(dict(n=nom(n), la=round(la, 3), lo=round(lo, 3), d=round(distance(la, lo)), r=[round(v, 2) for v in r]))
    F.sort(key=lambda f: f['d']); json.dump(dict(pas=PAS, n=FIN * 60 // PAS, monde=M, heures=list(HEURES), france=F), open(ICI + '/mesures.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); a = np.array([f['r'] for f in F]); print(len(F), 'baromètres horaires ;', {h: (round(float(a[:, i].min()), 2), round(float(a[:, i].max()), 2), int((np.abs(a[:, i]) > .5).sum())) for i, h in enumerate(HEURES)}); print('extrêmes à 20 h UTC :', [(f['n'], f['r'][1]) for f in sorted(F, key=lambda f: f['r'][1])][:5], [(f['n'], f['r'][1]) for f in sorted(F, key=lambda f: -f['r'][1])][:5])


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('prendre', 'faire'): sys.exit(__doc__)
    {'prendre': prendre, 'faire': faire}[sys.argv[1]](sys.argv[2])
