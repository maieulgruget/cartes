#!/usr/bin/env python3
"""Une base SQLite de relevés de capteurs, sur ton ordinateur. On y range une fois, on y puise pour chaque carte.

   python capteurs.py stations                                  liste des stations Infoclimat (à faire en premier)
   python capteurs.py importer export1.csv export2.csv          range des fichiers déjà téléchargés
   python capteurs.py prendre --du 2024-12-01 --au 2025-02-28   télécharge ce qui manque (demande la clé)
   python capteurs.py sortir --du 2025-01-03 --au 2025-01-04    ressort un CSV, au format d'Infoclimat, pour les cartes
   python capteurs.py etat                                      ce que contient la base

Quelles stations : --trous (les quinze trous à froid, par défaut), --stations 000FD 000SR, --departement 38 73, --autour 46.6 6.1 30 (km), --toutes.
La base est le fichier capteurs.sqlite du dossier courant (--base pour un autre). Python 3.8 ou plus, rien à installer.
La clé Infoclimat ne marche que depuis la connexion internet où elle a été créée. Elle est demandée à chaque fois, jamais affichée ni enregistrée.
Beaucoup de stations sont en CC BY-NC : la base est pour un usage personnel et non commercial, et ne va pas sur GitHub."""
import argparse, datetime as dt, getpass, json, math, sqlite3, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

EXPORT = 'https://www.infoclimat.fr/opendata/'
LISTE = 'https://www.data.gouv.fr/api/1/datasets/r/8a9e6a12-03f8-4056-861f-70b84136313e'      # liste publiée par Infoclimat sur data.gouv.fr
FICHE = 'https://www.data.gouv.fr/datasets/liste-des-stations-en-open-data-du-reseau-meteorologique-infoclimat-static-et-meteo-france-synop'
TROUS = '000FD 000OA 000UF 000VE 000WJ 000WK 000XG 000ZE 000ZW STATIC0015 STATIC0076 STATIC0184 STATIC0213 STATIC0305 STATIC0331'.split()
CHAMPS = ['temperature', 'pression', 'humidite', 'point_de_rosee', 'vent_moyen', 'vent_rafales', 'vent_direction', 'pluie_3h', 'pluie_1h']
UNITES = ['degC', 'hPa', '%', 'degC', 'km/h', 'km/h', 'deg', 'mm', 'mm']
JOURS, LOT, PAUSE, ESSAIS = 7, 60, 6, 3      # jours et stations par demande, secondes entre deux demandes, essais
SCHEMA = f"""
CREATE TABLE IF NOT EXISTS stations(id TEXT PRIMARY KEY, nom TEXT, lat REAL, lon REAL, altitude REAL, pays TEXT, departement TEXT, licence TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS releves(station TEXT NOT NULL, t INTEGER NOT NULL, {', '.join(c + ' REAL' for c in CHAMPS)}, PRIMARY KEY(station, t)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS prises(station TEXT NOT NULL, jour TEXT NOT NULL, le TEXT NOT NULL, PRIMARY KEY(station, jour)) WITHOUT ROWID;
CREATE VIEW IF NOT EXISTS releves_lisibles AS SELECT r.station, s.nom, datetime(r.t, 'unixepoch') AS heure_utc, {', '.join('r.' + c for c in CHAMPS)} FROM releves r LEFT JOIN stations s ON s.id = r.station;
"""      # t : secondes UTC depuis 1970 ; prises : jours déjà demandés, même vides, pour ne pas les redemander
UTC = dt.timezone.utc


def ouvrir(chemin):
    b = sqlite3.connect(chemin); b.executescript(SCHEMA); return b


def charger_stations(b, fichier):
    if fichier: j = json.loads(Path(fichier).read_text(encoding='utf-8'))
    else:
        try:
            with urllib.request.urlopen(urllib.request.Request(LISTE, headers={'User-Agent': 'cartes-perso'}), timeout=60) as f: j = json.load(f)
        except (OSError, ValueError) as e: sys.exit(f'Liste non reçue ({e}). Télécharge-la ici : {FICHE}\npuis : python capteurs.py stations le_fichier.json')
    L = [(p['id'], p['name'].strip(), f['geometry']['coordinates'][1], f['geometry']['coordinates'][0], p.get('elevation'), p.get('country'), p.get('departement'), (p.get('license') or {}).get('license'), (p.get('license') or {}).get('source')) for f in j['features'] for p in [f['properties']]]
    with b: b.executemany('INSERT OR REPLACE INTO stations VALUES(?,?,?,?,?,?,?,?,?)', L)
    print(len(L), 'stations dans la base.')


def ranger(b, texte):
    """Range un export d'Infoclimat. Rend le nombre de relevés et les stations vues. Un relevé déjà là est remplacé."""
    col = None; R = []; noms = []
    for l in texte.split('\n'):
        l = l.rstrip('\r')
        if not l: continue
        if l[0] == '#':
            k, _, n = l[1:].strip().partition(':')
            if n and 4 <= len(k) <= 12 and k.isalnum() and k.upper() == k and k not in ('METADATA',): noms.append((k, n.strip()))
            continue
        p = l.split(';')
        if p[0] == 'station_id': col = col or {n: i for i, n in enumerate(p)}; continue
        if not col: raise ValueError("ce n'est pas un export CSV d'Infoclimat")
        t = int(dt.datetime.strptime(p[col['dh_utc']][:16], '%Y-%m-%d %H:%M').replace(tzinfo=UTC).timestamp())
        def v(c):
            i = col.get(c); x = p[i] if i is not None and i < len(p) else ''
            try: return float(x)
            except ValueError: return None
        R.append((p[0], t, *(v(c) for c in CHAMPS)))
    if not col: raise ValueError("ce n'est pas un export CSV d'Infoclimat")
    with b:
        b.executemany(f"INSERT OR REPLACE INTO releves VALUES({','.join('?' * (2 + len(CHAMPS)))})", R)
        b.executemany('INSERT OR IGNORE INTO stations(id, nom) VALUES(?,?)', noms)
    return len(R), {r[0] for r in R}


def choisir(b, o):
    if o.stations: return o.stations
    if o.toutes: q, a = 'SELECT id FROM stations', ()
    elif o.departement: q, a = f"SELECT id FROM stations WHERE pays='FR' AND departement IN ({','.join('?' * len(o.departement))})", o.departement
    elif o.autour:
        la, lo, km = o.autour; h = lambda y, x: 12742 * math.asin(math.sqrt(math.sin(math.radians(y - la) / 2) ** 2 + math.cos(math.radians(la)) * math.cos(math.radians(y)) * math.sin(math.radians(x - lo) / 2) ** 2))
        S = [i for i, y, x in b.execute('SELECT id, lat, lon FROM stations WHERE lat IS NOT NULL') if h(y, x) <= km]; return S or sys.exit('Aucune station dans ce rayon. As-tu lancé « stations » ?')
    else: return TROUS
    return [i for i, in b.execute(q + ' ORDER BY id', a)] or sys.exit('Aucune station trouvée. As-tu lancé « stations » ?')


def demander(cle, S, a, z):
    q = [('method', 'get'), ('format', 'csv')] + [('stations[]', s) for s in S] + [('start', a), ('end', z), ('token', cle)]
    r = urllib.request.Request(EXPORT + '?' + urllib.parse.urlencode(q, safe='[]'), headers={'User-Agent': 'cartes-perso (export open data, usage personnel)'})
    with urllib.request.urlopen(r, timeout=180) as f: return f.read().decode('utf-8', 'replace')


def prendre(b, o):
    S = choisir(b, o); hier = dt.datetime.now(UTC).date() - dt.timedelta(days=1); fin = min(o.au, hier)
    if fin < o.au: print(f'Dernier jour ramené à hier, {fin}.')
    if fin < o.du: sys.exit('Le dernier jour est avant le premier.')
    deja = set(b.execute('SELECT station, jour FROM prises WHERE jour BETWEEN ? AND ?', (str(o.du), str(fin)))); D = []; j = o.du
    while j <= fin:
        J = [str(j + dt.timedelta(days=k)) for k in range(min(JOURS, (fin - j).days + 1))]; M = [s for s in S if any((s, x) not in deja for x in J)]
        D += [(M[i:i + LOT], J) for i in range(0, len(M), LOT)]; j += dt.timedelta(days=JOURS)
    print(f'{len(S)} stations du {o.du} au {fin} : ' + (f'{len(D)} demande{"s" if len(D) > 1 else ""} à faire, environ {max(1, round(len(D) * (PAUSE + 8) / 60))} min.' if D else 'tout est déjà dans la base.'))
    if not D: return
    cle = getpass.getpass("Clé Infoclimat (rien ne s'affiche quand tu la colles) : ").strip()
    if not cle: sys.exit("Pas de clé, rien n'a été demandé.")
    cache = lambda t: str(t).replace(cle, '[clé]').replace(urllib.parse.quote_plus(cle), '[clé]')
    for i, (M, J) in enumerate(D, 1):
        for essai in range(1, ESSAIS + 1):
            try: texte = demander(cle, M, J[0], J[-1]); break
            except urllib.error.HTTPError as e:
                if e.code in (401, 403): sys.exit(f'Infoclimat refuse la demande (erreur {e.code}). La clé doit avoir été créée depuis cette connexion internet : crées-en une ici, puis relance.')
                raison = f'erreur {e.code}'
            except OSError as e: raison = cache(getattr(e, 'reason', e))
            if essai == ESSAIS: sys.exit(f'Du {J[0]} au {J[-1]} : {raison}. Relance la même commande plus tard, elle reprendra ici.')
            print(f'  {raison}, nouvel essai dans {30 * essai} s'); time.sleep(30 * essai)
        try: n, vues = ranger(b, texte)
        except ValueError: sys.exit(f"Du {J[0]} au {J[-1]}, la réponse n'est pas un CSV. Voici son début :\n{cache(texte[:300])}")
        with b: b.executemany('INSERT OR REPLACE INTO prises VALUES(?,?,?)', [(s, x, str(dt.date.today())) for s in M for x in J])
        print(f'{i}/{len(D)}  du {J[0]} au {J[-1]} : {n} relevés, {len(vues)} stations sur {len(M)}')
        if i < len(D): time.sleep(PAUSE)
    etat(b, o)


def sortir(b, o):
    S = choisir(b, o); a = int(dt.datetime(o.du.year, o.du.month, o.du.day, tzinfo=UTC).timestamp()); z = int(dt.datetime(o.au.year, o.au.month, o.au.day, tzinfo=UTC).timestamp()) + 86400
    f = Path(o.vers or f'releves_{o.du}_{o.au}.csv'); n = 0; vues = 0; nb = lambda x: '' if x is None else str(int(x)) if x == int(x) else repr(x)
    with open(f, 'w', encoding='utf-8', newline='\n') as h:
        h.write('# METADATA:\n'); noms = dict(b.execute('SELECT id, nom FROM stations'))
        for s in S: h.write(f'# {s}: {noms.get(s) or s}\n')
        h.write(';'.join(['station_id', 'dh_utc', *CHAMPS]) + '\n' + ';'.join(['station_id', 'dh_utc', *UNITES]) + '\n')
        for s in S:
            k = 0
            for r in b.execute(f"SELECT t, {', '.join(CHAMPS)} FROM releves WHERE station=? AND t>=? AND t<? ORDER BY t", (s, a, z)): h.write(';'.join([s, dt.datetime.fromtimestamp(r[0], UTC).strftime('%Y-%m-%d %H:%M:%S'), *map(nb, r[1:])]) + '\n'); k += 1
            n += k; vues += k > 0
    print(f'{n} relevés de {vues} stations dans {f.resolve()}')


def etat(b, o):
    n, S, a, z = b.execute('SELECT count(*), count(DISTINCT station), min(t), max(t) FROM releves').fetchone(); t = Path(o.base).stat().st_size / 1e6
    print(f"\nBase {Path(o.base).resolve()} : {t:.1f} Mo, {b.execute('SELECT count(*) FROM stations').fetchone()[0]} stations connues.")
    if not n: print('Aucun relevé pour l\'instant.'); return
    j = lambda x: dt.datetime.fromtimestamp(x, UTC).strftime('%d/%m/%Y'); print(f'{n} relevés de {S} stations, du {j(a)} au {j(z)}.')
    for m, k, s in b.execute("SELECT strftime('%Y-%m', t, 'unixepoch') AS m, count(*), count(DISTINCT station) FROM releves GROUP BY m ORDER BY m"): print(f'  {m}  {k:>9} relevés  {s:>4} stations')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('action', choices=['stations', 'importer', 'prendre', 'sortir', 'etat']); p.add_argument('fichiers', nargs='*')
    p.add_argument('--base', default='capteurs.sqlite'); p.add_argument('--du', type=dt.date.fromisoformat); p.add_argument('--au', type=dt.date.fromisoformat); p.add_argument('--vers', help='nom du CSV à écrire')
    g = p.add_mutually_exclusive_group(); g.add_argument('--trous', action='store_true'); g.add_argument('--stations', nargs='+'); g.add_argument('--departement', nargs='+'); g.add_argument('--autour', nargs=3, type=float, metavar=('LAT', 'LON', 'KM')); g.add_argument('--toutes', action='store_true')
    o = p.parse_args()
    if o.action in ('prendre', 'sortir') and not (o.du and o.au): sys.exit('Il manque les dates : --du 2024-12-01 --au 2025-02-28')
    b = ouvrir(o.base)
    if o.action == 'stations': charger_stations(b, o.fichiers[0] if o.fichiers else None)
    elif o.action == 'importer':
        if not o.fichiers: sys.exit('Donne les fichiers à importer.')
        for f in o.fichiers:
            try: n, S = ranger(b, Path(f).read_text(encoding='utf-8', errors='replace')); print(f'{f} : {n} relevés de {len(S)} stations.')
            except (ValueError, OSError) as e: print(f'{f} : {e}.')
        etat(b, o)
    else: {'prendre': prendre, 'sortir': sortir, 'etat': etat}[o.action](b, o)
    b.close()


if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: sys.exit('\nArrêté. Ce qui est reçu est gardé : relance la même commande pour reprendre.')
