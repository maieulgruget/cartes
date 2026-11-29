"""Réseau de bus de Saint-Brieuc (TUB), pour le thème « Bus » de la carte « baie ».

  python3 relais/transports.py            (ou : python3 relais/transports.py gtfs.zip)

Lit les horaires publiés en GTFS par Saint-Brieuc Armor Agglomération (transport.data.gouv.fr, licence ODbL) et écrit
baie/transports.json, assez compact pour la page : les lignes régulières (sans les circuits scolaires TE, S, P, ni
ESATCO), leurs arrêts, leurs tracés simplifiés, et chaque course réduite à un motif (la suite des arrêts et leur
position le long du tracé), une heure de départ et des écarts en minutes. La page en tire les prochains passages à un
arrêt et la position théorique des bus, d'après les horaires : TUB ne publie pas de position en direct réutilisable.

Les horaires changent avec les saisons : le relais est à relancer quand le réseau publie un nouveau fichier (la date de
fin de validité est gardée dans le fichier, et la page la signale quand elle est passée).
"""
import csv, io, json, os, re, sys, urllib.request, zipfile
from shapely.geometry import LineString, Point

GTFS = 'https://www.data.gouv.fr/api/1/datasets/r/9bccfc79-5d35-4fc3-8296-526b791fc950'
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'baie', 'transports.json')
SCOLAIRE = re.compile(r'^(TE|S|P)\d+$|^ESATCO$')


def lire_zip(url):
    if os.path.exists(url):   # un fichier déjà téléchargé : python3 relais/transports.py gtfs.zip
        z = zipfile.ZipFile(url)
    else:
        req = urllib.request.Request(url, headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'})
        with urllib.request.urlopen(req, timeout=180) as r:
            z = zipfile.ZipFile(io.BytesIO(r.read()))
    return {n[:-4]: list(csv.DictReader(io.TextIOWrapper(z.open(n), encoding='utf-8-sig'))) for n in z.namelist() if n.endswith('.txt')}


def minutes(h):
    a, b, c = (int(x) for x in h.split(':'))
    return a * 60 + b + round(c / 60)


def main(chemin=None):
    g = lire_zip(chemin or GTFS)
    routes = [r for r in g['routes'] if not SCOLAIRE.match(r['route_short_name'].strip())]
    routes.sort(key=lambda r: int(r.get('route_sort_order') or 999))
    idx_ligne = {r['route_id']: i for i, r in enumerate(routes)}
    lignes = [{'c': r['route_short_name'].strip(), 'n': re.sub(r'\s+', ' ', r['route_long_name']).strip(), 'coul': '#' + (r['route_color'] or '1a2e4a'),
               'txt': '#' + (r['route_text_color'] or 'ffffff')} for r in routes]

    # Arrêts : on regroupe les quais sous leur zone d'arrêt (parent_station), qui porte le nom que l'on cherche.
    stops = {s['stop_id']: s for s in g['stops']}
    def zone(sid):
        s = stops[sid]; return s['parent_station'] or sid
    trips = [t for t in g['trips'] if t['route_id'] in idx_ligne]
    par_course = {}
    for st in g['stop_times']:
        par_course.setdefault(st['trip_id'], []).append(st)
    utiles = {zone(st['stop_id']) for t in trips for st in par_course.get(t['trip_id'], [])}
    arrets, idx_arret = [], {}
    for sid in sorted(utiles, key=lambda s: stops[s]['stop_name']):
        s = stops[sid]; idx_arret[sid] = len(arrets)
        arrets.append([round(float(s['stop_lon']), 5), round(float(s['stop_lat']), 5), s['stop_name'].strip()])

    # Tracés : simplifiés à quelques mètres, gardés une fois par forme utilisée.
    pts = {}
    for p in g['shapes']:
        pts.setdefault(p['shape_id'], []).append((int(p['shape_pt_sequence']), float(p['shape_pt_lon']), float(p['shape_pt_lat'])))
    formes, idx_forme, lignes_formes = [], {}, {}
    def forme(shid):
        if shid in idx_forme: return idx_forme[shid]
        l = LineString([(x, y) for _, x, y in sorted(pts[shid])])
        idx_forme[shid] = len(formes); formes.append(l); return idx_forme[shid]

    motifs, idx_motif, destinations, idx_dest, temps, idx_temps, courses = [], {}, [], {}, [], {}, []
    for t in trips:
        sts = sorted(par_course.get(t['trip_id'], []), key=lambda s: int(s['stop_sequence']))
        if len(sts) < 2 or t['shape_id'] not in pts: continue
        f = forme(t['shape_id']); lignes_formes.setdefault(f, idx_ligne[t['route_id']])
        cle = (t['route_id'], t['shape_id'], tuple(s['stop_id'] for s in sts))
        if cle not in idx_motif:
            l, frac, avant = formes[f], [], 0.0
            for s in sts:   # position de chaque quai le long du tracé, croissante
                v = l.project(Point(float(stops[s['stop_id']]['stop_lon']), float(stops[s['stop_id']]['stop_lat'])), normalized=True)
                avant = max(avant, v); frac.append(round(avant, 4))
            idx_motif[cle] = len(motifs); motifs.append([idx_ligne[t['route_id']], f, [idx_arret[zone(s['stop_id'])] for s in sts], frac])
        dep = minutes(sts[0]['departure_time']); ecarts = tuple(minutes(s['departure_time']) - dep for s in sts)
        if ecarts not in idx_temps: idx_temps[ecarts] = len(temps); temps.append(list(ecarts))
        d = (t['trip_headsign'] or stops[sts[-1]['stop_id']]['stop_name']).strip()
        if d not in idx_dest: idx_dest[d] = len(destinations); destinations.append(d)
        courses.append([idx_motif[cle], t['service_id'], idx_dest[d], dep, idx_temps[ecarts]])

    services = {}
    for c in g.get('calendar', []):
        services[c['service_id']] = [''.join(c[j] for j in ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')), c['start_date'], c['end_date'], [], []]
    for c in g.get('calendar_dates', []):
        s = services.setdefault(c['service_id'], ['0000000', '', '', [], []])
        s[3 if c['exception_type'] == '1' else 4].append(c['date'])
    utilises = {c[1] for c in courses}
    services = {k: v for k, v in services.items() if k in utilises}
    info = (g.get('feed_info') or [{}])[0]

    sortie = {'source': 'TUB, Saint-Brieuc Armor Agglomération (transport.data.gouv.fr, ODbL)', 'debut': info.get('feed_start_date'), 'fin': info.get('feed_end_date'),
              'lignes': lignes, 'arrets': arrets, 'destinations': destinations,
              'formes': [[[round(x, 5), round(y, 5)] for x, y in l.simplify(0.00004).coords] for l in formes],
              'formesLignes': [lignes_formes.get(i, 0) for i in range(len(formes))],
              'motifs': motifs, 'temps': temps, 'courses': courses, 'services': services}
    print(len(lignes), 'lignes,', len(arrets), 'arrêts,', len(formes), 'tracés,', len(motifs), 'motifs,', len(courses), 'courses, valable jusqu\'au', info.get('feed_end_date'))
    if len(courses) < 100:
        raise SystemExit('presque aucune course : fichier précédent gardé')
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump(sortie, s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else None)
