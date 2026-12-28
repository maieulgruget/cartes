#!/usr/bin/env python3
"""Données de seismes/ : les sismomètres français pendant le séisme de La Laigne (16 juin 2023), et le catalogue depuis 1980.

   python3 relais/seismes.py prendre DOSSIER     télécharge stations, enregistrements et catalogue (ws.resif.fr, api.franceseisme.fr)
   python3 relais/seismes.py faire DOSSIER       écrit seismes/donnees/
   python3 relais/seismes.py direct              choisit les sismomètres lus en direct par la page (donnees/direct.json) ; à relancer si beaucoup se taisent

Demande numpy et obspy. Sources, méthode et limites : seismes/LISEZMOI.md."""
import csv, datetime as dt, json, math, os, pickle, re, sys, time, urllib.request, warnings
import numpy as np
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'seismes', 'donnees')
WS, FS = 'https://ws.resif.fr/fdsnws', 'https://api.franceseisme.fr/fdsnws/event/1/query'
SEISME = dict(t='2023-06-16T16:38:29.882939', la=46.20454788, lo=-0.7273111939)      # localisation BCSF-Rénass, évènement fr2023lznjuc
DE, A, DUREE, PAS = '2023-06-16T16:36:30', '2023-06-16T16:46:00', 300, .25            # secondes après la rupture, et pas des fichiers


def lire(u, corps=None):
    with urllib.request.urlopen(urllib.request.Request(u, data=corps, headers={'User-Agent': 'cartes-perso'}), timeout=300) as r: return r.read()


def prendre(D):
    os.makedirs(D + '/annees', exist_ok=True); q = 'network=FR,RD,RA,G&format=text&starttime=2023-06-16T16:30:00&endtime=2023-06-16T16:50:00'
    open(D + '/stations.txt', 'wb').write(lire(f'{WS}/station/1/query?{q}&channel=HHZ,BHZ,HNZ&level=channel')); open(D + '/noms.txt', 'wb').write(lire(f'{WS}/station/1/query?{q}&level=station'))
    S = {}      # une voie verticale par station : large bande d'abord, accéléromètre à défaut
    for l in open(D + '/stations.txt', encoding='utf-8'):
        if l[0] == '#': continue
        p = l.strip().split('|'); la, lo = float(p[4]), float(p[5]); r = {'HHZ': 0, 'BHZ': 1, 'HNZ': 2}[p[3]]; k = tuple(p[:2])
        if 41 <= la <= 51.6 and -5.6 <= lo <= 10 and (k not in S or r < S[k][0]): S[k] = (r, p[0], p[1], p[2] or '--', p[3], la, lo, p[6], p[11], p[14])
    L = sorted(S.values(), key=lambda x: x[1:3]); csv.writer(open(D + '/choix.csv', 'w')).writerows(L)
    for i in range(0, len(L), 40):
        open(f'{D}/lot{i // 40}.mseed', 'wb').write(lire(WS + '/dataselect/1/query', '\n'.join(f'{x[1]} {x[2]} {x[3]} {x[4]} {DE} {A}' for x in L[i:i + 40]).encode())); time.sleep(1)
    for a in range(1980, dt.date.today().year + 1):
        open(f'{D}/annees/{a}.txt', 'wb').write(lire(f'{FS}?format=text&minlatitude=41&maxlatitude=51.6&minlongitude=-6&maxlongitude=10.5&starttime={a}-01-01T00:00:00&endtime={a + 1}-01-01T00:00:00&minmagnitude=2')); time.sleep(.6)


def nom_propre(n):
    n = re.sub(r'\s+', ' ', n).strip(); m = re.match(r'(?:(.*?) - )?\d[\dAB]\d{3}, (.+?)(?: - .*)?$', n)
    if m: c = m[2]; l = re.sub(r' (?:SW|SE|NW|NE) base$', '', m[1] or '').replace(' de ' + c, ''); return c if not l or l.lower() == c.lower() else f'{c}, {l}'
    n = re.sub(r'^\d{5}, ', '', n).split(' - ')[0].split(' (')[0].removesuffix(', France'); return n[:1].upper() + n[1:]


COURT = {'NIMR': 'Nice', 'CALF': 'Plateau de Calern', 'SAVF': 'Savonnières-en-Perthois', 'CURIE': 'Paris, bâtiment Curie', 'SRNF': 'Nançay', 'REST': 'Restinclières', 'MUSE': 'Douvres-la-Délivrande'}


def direct(voulus=64):
    """Les stations permanentes qui émettent en ce moment. `p` : rang dans la sélection régulière affichée en direct, absent pour les autres (elles servent à relire un séisme récent)."""
    import io; from obspy import read; from scipy.signal import butter, sosfilt
    n = dt.datetime.now(dt.timezone.utc); iso = lambda s: (n - dt.timedelta(seconds=s)).strftime('%Y-%m-%dT%H:%M:%S'); q = f'network=FR,RD,G,MT&format=text&starttime={iso(3600)}&minlatitude=41&maxlatitude=51.6&minlongitude=-5.6&maxlongitude=10'
    N = {tuple(l.split('|')[:2]): l.split('|')[5] for l in lire(f'{WS}/station/1/query?{q}&level=station').decode().split('\n') if l and l[0] != '#'}; S = {}
    for l in lire(f'{WS}/station/1/query?{q}&channel=HHZ,EHZ&level=channel').decode().split('\n'):
        if not l or l[0] == '#': continue
        a = l.split('|'); k = (a[0], a[1])
        if a[2] in ('', '00') and k not in S and float(a[11] or 0) > 0 and not re.search(r'\b(top|étage|toit)\b', N[k], re.I): S[k] = a
    K = sorted(S); bon = {}
    for i in range(0, len(K), 40):
        for tr in read(io.BytesIO(lire(WS + '/dataselect/1/query', '\n'.join(f'{a[0]} {a[1]} {a[2] or "--"} {a[3]} {iso(240)} {iso(0)}' for a in (S[k] for k in K[i:i + 40])).encode()))).merge(method=1):
            if np.ma.isMaskedArray(tr.data) or tr.stats.npts < 120 * tr.stats.sampling_rate: continue
            k = (tr.stats.network, tr.stats.station); f = tr.stats.sampling_rate; x = (tr.data - tr.data.mean()) / float(S[k][11]) * 1e6; y = sosfilt(butter(4, [.1, .9], 'band', fs=f, output='sos'), x)[int(40 * f):]
            bon[k] = (float(np.sqrt((y ** 2).mean())), (n - tr.stats.endtime.datetime.replace(tzinfo=dt.timezone.utc)).total_seconds())
        time.sleep(1)
    xy = {k: (float(S[k][5]) * 77, float(S[k][4]) * 111.2) for k in bon}; dist = lambda a, b: math.hypot(xy[a][0] - xy[b][0], xy[a][1] - xy[b][1]); sain = []
    for k in bon:      # une station bien plus agitée ou bien plus muette que ses six voisines ne représente pas sa région
        m = np.median([bon[v][0] for v in sorted(bon, key=lambda v: dist(k, v))[1:7]]); (sain.append(k) if m / 2.2 < bon[k][0] < 2.2 * m and bon[k][1] < 60 and float(S[k][14]) <= 125 else None)      # et les voies à 200 mesures par seconde pèsent double
    P = [('FR', 'CALF')] if ('FR', 'CALF') in sain else sain[:1]
    while len(P) < min(voulus, len(sain)): P.append(max((k for k in sain if k not in P), key=lambda k: min(dist(k, p) for p in P)))      # la plus isolée, à chaque tour
    L = [dict(id='.'.join(k), loc=S[k][2] or '--', voie=S[k][3], nom=COURT.get(k[1]) or nom_propre(N[k]), la=round(float(S[k][4]), 4), lo=round(float(S[k][5]), 4), g=float(S[k][11]), **({'p': P.index(k)} if k in P else {})) for k in K if k in bon]
    json.dump(dict(fait=iso(0), stations=L), open(ICI + '/direct.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(len(K), 'voies,', len(bon), 'émettent,', len(sain), 'saines,', len(P), 'en direct ; retard médian', round(float(np.median([bon[k][1] for k in P]))), 's'); print(sorted((round(v[0], 2), k[1]) for k, v in bon.items())[::12]); print('écart entre voisines :', round(float(np.median([min(dist(a, b) for b in P if b != a) for a in P]))), 'km')


def secousse(D):
    warnings.filterwarnings('ignore')
    from obspy import read, UTCDateTime as U
    from obspy.geodetics import gps2dist_azimuth as gd
    T0 = U(SEISME['t']); C = {(r[1], r[2]): r for r in csv.reader(open(D + '/choix.csv'))}; N = {tuple(l.split('|')[:2]): l.split('|')[5] for l in open(D + '/noms.txt', encoding='utf-8') if l[0] != '#'}
    st = read(D + '/lot0.mseed'); i = 1
    while os.path.exists(f'{D}/lot{i}.mseed'): st.extend(read(f'{D}/lot{i}.mseed')); i += 1
    st.merge(method=1); X = []; dehors = []; n = int(DUREE / PAS)
    for tr in st:
        k = (tr.stats.network, tr.stats.station); c = C[k]; nom = N[k]; d = gd(SEISME['la'], SEISME['lo'], float(c[5]), float(c[6]))[0] / 1000
        if re.search(r'\b(top|\d+ème étage|étage|terrasse|toit|niveau|sommet de la tour)\b', nom, re.I): dehors.append(('.'.join(k), nom[:60], 'en hauteur dans un bâtiment')); continue
        if np.ma.isMaskedArray(tr.data):
            if tr.data.mask.mean() > .02: dehors.append(('.'.join(k), nom[:60], 'trous')); continue
            tr.data = tr.data.filled(0)
        if tr.stats.starttime > T0 - 60 or tr.stats.endtime < T0 + DUREE + 5: dehors.append(('.'.join(k), nom[:60], 'incomplet')); continue
        tr.data = tr.data.astype(float) / float(c[8]); tr.detrend('linear'); tr.taper(.01)
        if c[4] == 'HNZ': tr.filter('highpass', freq=.4, corners=3); tr.integrate(); tr.detrend('linear')      # accélération vers vitesse
        tr.filter('bandpass', freqmin=.8, freqmax=min(9, .4 * tr.stats.sampling_rate), corners=3); f = tr.stats.sampling_rate
        bruit = tr.slice(T0 - 55, T0 - 3).data.std() * 1e6; x = tr.slice(T0, T0 + DUREE).data * 1e6; m = np.abs(x).max()      # µm/s
        if m < 5 * bruit: dehors.append(('.'.join(k), nom[:60], f'noyé dans le bruit ({m / bruit:.1f})')); continue
        p = f * PAS; bas = np.array([x[int(j * p):max(int((j + 1) * p), int(j * p) + 1)].min() for j in range(n)]); haut = np.array([x[int(j * p):max(int((j + 1) * p), int(j * p) + 1)].max() for j in range(n)])
        e = np.convolve(x ** 2, np.ones(int(f)) / int(f), 'same') ** .5; X.append(dict(id='.'.join(k), nom=nom_propre(nom), la=round(float(c[5]), 4), lo=round(float(c[6]), 4), alt=round(float(c[7])), d=round(d, 1), max=float(m), bruit=float(bruit), fort=float(np.argmax(e) / f), acc=c[4] == 'HNZ', bas=bas, haut=haut))
    d = np.array([x['d'] for x in X]); r = np.log10([x['max'] for x in X]); a = np.polyfit(np.log10(d), r, 1); z = r - np.polyval(a, np.log10(d))
    for x, q in zip(X, z):
        if q < -1.8: dehors.append((x['id'], x['nom'], f'{10 ** -q:.0f} fois trop faible, étalonnage douteux')); x['ko'] = 1
    X = sorted((x for x in X if 'ko' not in x), key=lambda x: x['d']); print(len(X), 'sismomètres ;', len(dehors), 'écartés')
    for q in dehors: print('  ', *q, sep='  ')
    # amplitude : logarithme, de 0,01 à 10 000 µm/s sur un octet ; tracé : racine signée du rapport au maximum
    amp = np.array([np.clip((np.log10(np.maximum(np.maximum(np.abs(x['bas']), np.abs(x['haut'])), .01)) + 2) / 6 * 255, 0, 255) for x in X]).round().astype('u1'); w = lambda x, k: np.sign(x[k]) * np.sqrt(np.abs(x[k]) / x['max']) * 127
    tra = np.array([np.stack([w(x, 'bas'), w(x, 'haut')], 1).ravel() for x in X]).round().astype('i1'); open(ICI + '/amplitudes.bin', 'wb').write(amp.tobytes()); open(ICI + '/traces.bin', 'wb').write(tra.tobytes())
    json.dump({'seisme': SEISME, 'duree': DUREE, 'pas': PAS, 'stations': [{k: (round(x[k], 3) if k in ('max', 'bruit') else round(x[k], 1) if k == 'fort' else x[k]) for k in ('id', 'nom', 'la', 'lo', 'alt', 'd', 'max', 'bruit', 'fort', 'acc')} for x in X]}, open(ICI + '/secousse.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


FR = {'Basel': 'Bâle', 'Brussels': 'Bruxelles', 'Genoa': 'Gênes', 'Pamplona': 'Pampelune', 'Andorra': 'Andorre', 'Geneva': 'Genève', 'Bern': 'Berne', 'Freiburg': 'Fribourg-en-Brisgau', 'Saarbrücken': 'Sarrebruck', 'Zürich': 'Zurich', 'London': 'Londres', 'Milan': 'Milan'}      # le service nomme les villes étrangères en anglais


def catalogue(D):
    """Un séisme sur dix octets : jours depuis 1980 (u16), minutes (u16), latitude et longitude en millièmes de degré (i16 décalés), magnitude en dixièmes (u8), profondeur en km (u8)."""
    E = []; noms = {}
    for a in range(1980, dt.date.today().year + 1):
        for l in open(f'{D}/annees/{a}.txt', encoding='utf-8'):
            p = l.rstrip('\n').split('|')
            if l[0] == '#' or p[13] != 'earthquake': continue
            t = dt.datetime.fromisoformat(p[1][:19]); m = float(p[10]); E.append(((t - dt.datetime(1980, 1, 1)).days, t.hour * 60 + t.minute, float(p[2]), float(p[3]), m, float(p[4] or 0), re.search(r'near (.+?)(?: \(|$)', p[12])[1] if 'near' in p[12] else ''))
    E.sort(); o = np.zeros(len(E), dtype=[('j', '<u2'), ('m', '<u2'), ('la', '<i2'), ('lo', '<i2'), ('mag', 'u1'), ('z', 'u1')])
    for i, e in enumerate(E):
        o[i] = (e[0], e[1], round((e[2] - 46) * 1000), round((e[3] - 2) * 1000), round(e[4] * 10), min(255, round(max(0, e[5]))))
        if e[4] >= 4: noms[i] = FR.get(e[6], e[6])
    open(ICI + '/catalogue.bin', 'wb').write(o.tobytes()); json.dump({'n': len(E), 'noms': noms}, open(ICI + '/catalogue.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(len(E), 'séismes de magnitude 2 et plus')


if __name__ == '__main__':
    if sys.argv[1:] == ['direct']: direct(); sys.exit()
    if len(sys.argv) != 3: sys.exit(__doc__)
    if sys.argv[1] == 'prendre': prendre(sys.argv[2])
    else: secousse(sys.argv[2]); catalogue(sys.argv[2])
