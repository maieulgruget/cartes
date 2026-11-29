"""Bus de Saint-Brieuc (TUB) et cars BreizhGo des Côtes-d'Armor, pour le thème « Bus » de la carte « baie ».

  python3 relais/transports.py            (ou, avec des fichiers déjà téléchargés : python3 relais/transports.py tub.zip car22.zip)

Lit les horaires publiés en GTFS (licence ODbL) : ceux de Saint-Brieuc Armor Agglomération pour le réseau TUB, et ceux
de la Région pour les cars BreizhGo des Côtes-d'Armor, dont on garde les lignes qui passent dans la baie. Écrit
baie/transports.json, assez compact pour la page : les lignes régulières (sans les circuits scolaires TE, S, P, ni
ESATCO), leurs arrêts, leurs tracés simplifiés, et chaque course réduite à un motif (la suite des arrêts et leur
position le long du tracé), une heure de départ et des écarts en minutes. La page en tire les prochains passages à un
arrêt et la position théorique des bus et des cars, d'après les horaires. TUB ne publie pas de position en direct
réutilisable ; le flux temps réel des cars des Côtes-d'Armor (TIBUS.GtfsRt.pb) est vide depuis juin 2026.

Les horaires changent avec les saisons : le relais est à relancer quand le réseau publie un nouveau fichier (la date de
fin de validité est gardée dans le fichier, et la page la signale quand elle est passée).
"""
import csv, io, json, os, re, sys, urllib.request, zipfile
from shapely.geometry import LineString, Point

RESEAUX = [
    {'nom': 'TUB', 'url': 'https://www.data.gouv.fr/api/1/datasets/r/9bccfc79-5d35-4fc3-8296-526b791fc950', 'source': 'TUB, Saint-Brieuc Armor Agglomération'},
    {'nom': 'BreizhGo', 'url': 'https://www.korrigo.bzh/ftp/OPENDATA/BREIZHGO_CAR_22.gtfs.zip', 'source': 'BreizhGo en Côtes-d\'Armor, Région Bretagne', 'emprise': (-3.05, 48.27, -2.42, 48.70)},
]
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


def ajouter(A, g, r, ri):
    """Verse un réseau GTFS dans l'ensemble A (identifiants préfixés : deux réseaux peuvent porter les mêmes)."""
    P = f'{ri}:'
    stops = {s['stop_id']: s for s in g['stops']}
    def zone(sid):
        s = stops[sid]; return s.get('parent_station') or sid
    par_course = {}
    for st in g['stop_times']:
        par_course.setdefault(st['trip_id'], []).append(st)
    routes = [x for x in g['routes'] if not SCOLAIRE.match(x['route_short_name'].strip())]
    if r.get('emprise'):   # seulement les lignes qui ont un arrêt dans la baie
        o, s_, e, n = r['emprise']
        dedans = {x['route_id'] for t in g['trips'] for x in [t] for st in par_course.get(t['trip_id'], [])
                  if o <= float(stops[st['stop_id']]['stop_lon']) <= e and s_ <= float(stops[st['stop_id']]['stop_lat']) <= n}
        routes = [x for x in routes if x['route_id'] in dedans]
    routes.sort(key=lambda x: (int(x.get('route_sort_order') or 999), x['route_short_name']))
    idx_ligne = {}
    for x in routes:
        idx_ligne[x['route_id']] = len(A['lignes'])
        A['lignes'].append({'c': x['route_short_name'].strip(), 'n': re.sub(r'\s+', ' ', x['route_long_name']).strip(), 'coul': '#' + (x.get('route_color') or '1a2e4a'),
                            'txt': '#' + (x.get('route_text_color') or 'ffffff'), 'r': ri})
    trips = [t for t in g['trips'] if t['route_id'] in idx_ligne]
    utiles = {zone(st['stop_id']) for t in trips for st in par_course.get(t['trip_id'], [])}
    idx_arret = {}
    for sid in sorted(utiles, key=lambda x: stops[x]['stop_name']):
        s = stops[sid]; idx_arret[sid] = len(A['arrets'])
        A['arrets'].append([round(float(s['stop_lon']), 5), round(float(s['stop_lat']), 5), s['stop_name'].strip()])
    pts = {}
    for p in g['shapes']:
        pts.setdefault(p['shape_id'], []).append((int(p['shape_pt_sequence']), float(p['shape_pt_lon']), float(p['shape_pt_lat'])))
    idx_forme, formes_l = {}, {}
    def forme(shid):
        if shid not in idx_forme:
            l = LineString([(x, y) for _, x, y in sorted(pts[shid])])
            idx_forme[shid] = len(A['formes']); A['formes'].append(l); formes_l[idx_forme[shid]] = l
        return idx_forme[shid]
    idx_motif = {}
    for t in trips:
        sts = sorted(par_course.get(t['trip_id'], []), key=lambda s: int(s['stop_sequence']))
        if len(sts) < 2 or t.get('shape_id') not in pts: continue
        f = forme(t['shape_id']); A['formesLignes'].setdefault(f, idx_ligne[t['route_id']])
        cle = (t['route_id'], t['shape_id'], tuple(s['stop_id'] for s in sts))
        if cle not in idx_motif:
            l, frac, avant = formes_l[f], [], 0.0
            for s in sts:   # position de chaque quai le long du tracé, croissante
                v = l.project(Point(float(stops[s['stop_id']]['stop_lon']), float(stops[s['stop_id']]['stop_lat'])), normalized=True)
                avant = max(avant, v); frac.append(round(avant, 4))
            idx_motif[cle] = len(A['motifs']); A['motifs'].append([idx_ligne[t['route_id']], f, [idx_arret[zone(s['stop_id'])] for s in sts], frac])
        dep = minutes(sts[0]['departure_time']); ecarts = tuple(minutes(s['departure_time']) - dep for s in sts)
        if ecarts not in A['_temps']: A['_temps'][ecarts] = len(A['temps']); A['temps'].append(list(ecarts))
        d = (t.get('trip_headsign') or stops[sts[-1]['stop_id']]['stop_name']).strip()
        if d not in A['_dest']: A['_dest'][d] = len(A['destinations']); A['destinations'].append(d)
        A['courses'].append([idx_motif[cle], P + t['service_id'], A['_dest'][d], dep, A['_temps'][ecarts]])
    services = {}
    for c in g.get('calendar', []):
        services[P + c['service_id']] = [''.join(c[j] for j in ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')), c['start_date'], c['end_date'], [], []]
    for c in g.get('calendar_dates', []):
        s = services.setdefault(P + c['service_id'], ['0000000', '99999999', '00000000', [], []])
        s[3 if c['exception_type'] == '1' else 4].append(c['date'])
    utilises = {c[1] for c in A['courses']}
    A['services'].update({k: v for k, v in services.items() if k in utilises})
    info = (g.get('feed_info') or [{}])[0]
    # Fin de validité : celle que le réseau déclare, sinon le dernier jour où l'une de ses courses roule.
    fin = info.get('feed_end_date') or max([v[2] for v in services.values() if k_utile(v)] + [d for v in services.values() for d in v[3]] or [''])
    A['reseaux'].append({'nom': r['nom'], 'source': r['source'], 'fin': fin})
    print(r['nom'], ':', len(routes), 'lignes,', len(trips), 'courses, valable jusqu\'au', fin)


def k_utile(v):
    return v[2] != '00000000'


def main(chemins=()):
    A = {'reseaux': [], 'lignes': [], 'arrets': [], 'destinations': [], '_dest': {}, 'formes': [], 'formesLignes': {}, 'motifs': [], 'temps': [], '_temps': {}, 'courses': [], 'services': {}}
    for ri, r in enumerate(RESEAUX):
        try:
            ajouter(A, lire_zip(chemins[ri] if ri < len(chemins) else r['url']), r, ri)
        except Exception as e:   # un réseau qui ne répond pas n'empêche pas l'autre
            if ri == 0: raise
            print(r['nom'], 'illisible :', e)
    fins = [x['fin'] for x in A['reseaux'] if x['fin']]
    sortie = {'source': ' ; '.join(x['source'] for x in A['reseaux']) + ' (transport.data.gouv.fr, ODbL)', 'fin': min(fins) if fins else None, 'reseaux': [{'nom': x['nom'], 'fin': x['fin']} for x in A['reseaux']],
              'lignes': A['lignes'], 'arrets': A['arrets'], 'destinations': A['destinations'],
              'formes': [[[round(x, 5), round(y, 5)] for x, y in l.simplify(0.0001).coords] for l in A['formes']],
              'formesLignes': [A['formesLignes'].get(i, 0) for i in range(len(A['formes']))],
              'motifs': A['motifs'], 'temps': A['temps'], 'courses': A['courses'], 'services': A['services']}
    print(len(A['lignes']), 'lignes,', len(A['arrets']), 'arrêts,', len(A['formes']), 'tracés,', len(A['courses']), 'courses')
    if len(A['courses']) < 100:
        raise SystemExit('presque aucune course : fichier précédent gardé')
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump(sortie, s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1:])
