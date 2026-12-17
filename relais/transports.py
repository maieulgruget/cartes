"""Horaires des bus, des cars et des trains régionaux, pour le thème « Bus » et l'option « En bus » de l'itinéraire.

  python3 relais/transports.py                  toutes les zones
  python3 relais/transports.py azur annecy      seulement ces zones

Chaque zone réunit les réseaux qui desservent une ou plusieurs cartes ; elle s'écrit dans transports/<zone>.json :

  baie        TUB (Saint-Brieuc) et cars BreizhGo des Côtes-d'Armor qui passent dans la baie
              → cartes baie, marées, Maison de la Baie, plongée Saint-Brieuc
  azur        Envibus (Sophia Antipolis, Antibes), Sillages (pays de Grasse), Palmbus (Cannes), Lignes d'Azur et cars Zou !
              qui passent dans l'ouest des Alpes-Maritimes → champignons Gréolières, plongée Antibes, club APA
  annecy      Sibra (Grand Annecy) → champignons Annecy, ski Annecy
  tarentaise  navettes de Bourg-Saint-Maurice, funiculaire des Arcs → ski Tarentaise
  reunion     Car Jaune, Kar'Ouest, Citalis, Alternéo, Estival → La Réunion
  corse       cars interurbains (Via Strada), Chemins de fer de la Corse, navette de la Restonica → randos Corse

Les adresses des fichiers GTFS (licence ODbL) se relisent à chaque passage dans le catalogue de transport.data.gouv.fr
(api/datasets/<identifiant>) : les réseaux republient leurs fichiers sous de nouvelles adresses à chaque saison. On garde
les lignes régulières (sans les circuits scolaires), leurs arrêts, leurs tracés simplifiés (ou, à défaut de tracé publié,
la suite des arrêts), et chaque course réduite à un motif (la suite des arrêts et leur position le long du tracé), une
heure de départ et des écarts en minutes. La page en tire les prochains passages à un arrêt, la position théorique des
véhicules, et des trajets (socle/bus.js). Aucune position en direct : les horaires publiés, sans les retards.

Les horaires changent avec les saisons : une tâche planifiée relance le relais chaque lundi (la date de fin de validité
est gardée dans le fichier, et la page la signale quand elle est passée). Une zone dont un réseau ne répond pas garde
ses autres réseaux ; une zone presque vide garde son fichier précédent.
"""
import csv, datetime, io, json, os, re, sys, time, urllib.error, urllib.request, zipfile
from shapely.geometry import LineString, Point

CATALOGUE = 'https://transport.data.gouv.fr/api/datasets/'
ICI = os.path.dirname(os.path.abspath(__file__))
SORTIES = os.path.join(ICI, '..', 'transports')
SCOLAIRE_TUB = r'^(TE|S|P)\d+$|^ESATCO$'
FENETRE = 45   # on ne garde que les courses qui roulent dans les 45 jours qui viennent : le relais repasse chaque semaine

# genre : 'bus' (urbain), 'car' (interurbain), le reste vient du type de ligne GTFS (tram, train, funiculaire, bateau).
ZONES = {
    'baie': {'fuseau': 'Europe/Paris', 'reseaux': [
        {'nom': 'TUB', 'jeu': '5acb317988ee381778cbecf0', 'source': 'TUB, Saint-Brieuc Armor Agglomération', 'genre': 'bus', 'scolaire': SCOLAIRE_TUB},
        {'nom': 'BreizhGo', 'jeu': '658626a8a582bbf574c71b48', 'titre': r'Car 22', 'source': 'BreizhGo en Côtes-d\'Armor, Région Bretagne', 'genre': 'car', 'emprise': (-3.05, 48.27, -2.42, 48.70)},
    ]},
    'azur': {'fuseau': 'Europe/Paris', 'reseaux': [
        {'nom': 'Envibus', 'jeu': '5be2ce698b4c414a99f9d84c', 'source': 'Envibus, Communauté d\'agglomération Sophia Antipolis', 'genre': 'bus'},
        {'nom': 'Sillages', 'jeu': '5bc59247634f417c808580b3', 'titre': r'(?i)urbain', 'source': 'Sillages, Pays de Grasse', 'genre': 'bus'},
        {'nom': 'Palmbus', 'jeu': '5c65bad88b4c4143d45c9d5c', 'source': 'Palmbus, Cannes Pays de Lérins', 'genre': 'bus'},
        {'nom': 'Lignes d\'Azur', 'jeu': '685181f3733800e180c475fa', 'source': 'Lignes d\'Azur, Métropole Nice Côte d\'Azur', 'genre': 'bus', 'emprise': (6.80, 43.50, 7.16, 43.86)},
        {'nom': 'Zou !', 'jeu': '668d0a08a847603d391cbed7', 'source': 'Zou ! Express, Région Sud', 'genre': 'car', 'emprise': (6.75, 43.48, 7.20, 43.88)},
        {'nom': 'Zou !', 'jeu': '668d0a18a847603d391cbeec', 'source': 'Zou ! Proximité, Région Sud', 'genre': 'car', 'emprise': (6.75, 43.48, 7.20, 43.88)},
    ]},
    'annecy': {'fuseau': 'Europe/Paris', 'reseaux': [
        {'nom': 'Sibra', 'jeu': '5bd9843e634f413220f7f04a', 'source': 'Sibra, Grand Annecy', 'genre': 'bus'},
    ]},
    'tarentaise': {'fuseau': 'Europe/Paris', 'min': 10, 'reseaux': [
        {'nom': 'Navettes', 'jeu': '67978852ec1bc7b5e4b1f3bd', 'source': 'Navettes de Bourg-Saint-Maurice', 'genre': 'bus'},
        {'nom': 'Funiculaire', 'jeu': '699573585cec51215c157895', 'source': 'Funiculaire des Arcs', 'genre': 'bus'},
    ]},
    'reunion': {'fuseau': 'Indian/Reunion', 'reseaux': [
        {'nom': 'Car Jaune', 'jeu': '5f3b576ef388432cf6071cc6', 'source': 'Car Jaune, Département de La Réunion', 'genre': 'car'},
        {'nom': 'Kar\'Ouest', 'jeu': '601a4e7aa7c110b68de1b2b1', 'source': 'Kar\'Ouest, TCO', 'genre': 'bus'},
        {'nom': 'Citalis', 'jeu': '67d9595a0a0c002ca694c072', 'source': 'Citalis, CINOR', 'genre': 'bus'},
        {'nom': 'Alternéo', 'jeu': '5cb7170d634f414f552323c7', 'source': 'Alternéo, CIVIS', 'genre': 'bus'},
        {'nom': 'Estival', 'jeu': '64f045b4fab41cdd6b3edf36', 'source': 'Estival, CIREST', 'genre': 'bus'},
    ]},
    'corse': {'fuseau': 'Europe/Paris', 'min': 30, 'reseaux': [
        {'nom': 'Cars de Corse', 'jeu': '6425dda513316bf1ecaf7e4a', 'source': 'Transports interurbains, Collectivité de Corse', 'genre': 'car'},
        {'nom': 'Chemins de fer de la Corse', 'jeu': '6425def83ddb5f9cfd9652b2', 'source': 'Chemins de fer de la Corse', 'genre': 'train'},
        {'nom': 'Restonica', 'jeu': '6806653c9c44ef410707b64a', 'source': 'Navette de la Restonica', 'genre': 'car'},
    ]},
}
TYPES = {'0': 'tram', '1': 'metro', '2': 'train', '4': 'bateau', '5': 'funi', '6': 'funi', '7': 'funi', '100': 'train', '109': 'train', '900': 'tram', '1400': 'funi'}
COULEURS = {'bus': '1a2e4a', 'car': 'cf7a26', 'train': '6c3d91', 'tram': '2a9d8f', 'metro': 'c1121f', 'funi': '2b6cb0', 'bateau': '1d6fa5'}


def lire(url, timeout=120, essais=3):
    req = urllib.request.Request(url, headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'})
    for k in range(essais):   # une connexion coupée en route se retente, deux fois
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError:
            raise
        except Exception:
            if k == essais - 1: raise
            time.sleep(5 * (k + 1))


def adresses(r):
    """Les adresses où lire le fichier GTFS du jeu, dans l'ordre : r['url'] s'il est donné, sinon celle que publie le
    réseau (relue dans le catalogue), puis la dernière copie que transport.data.gouv.fr en a gardée (quand le serveur du
    réseau ne répond pas : celui d'Envibus coupe souvent)."""
    if r.get('url'):
        return [r['url']]
    j = json.loads(lire(CATALOGUE + r['jeu'], 60))
    res = [x for x in j.get('resources', []) if (x.get('format') or '').upper() == 'GTFS']
    if r.get('titre'):
        res = [x for x in res if re.search(r['titre'], x.get('title') or '')]
    if not res:
        raise RuntimeError('aucun fichier GTFS dans le jeu ' + r['jeu'])
    res.sort(key=lambda x: x.get('updated') or '', reverse=True)   # le plus récent d'abord
    x = res[0]
    l = [u for u in (x.get('original_url'), x.get('url')) if u]
    copies = [h for h in j.get('history', []) if (h.get('payload') or {}).get('title') == x.get('title') and (h.get('payload') or {}).get('permanent_url')]
    copies.sort(key=lambda h: h.get('inserted_at') or '', reverse=True)
    if copies:
        l.append(copies[0]['payload']['permanent_url'])
    return l


def lire_gtfs(r):
    erreur = None
    for u in adresses(r):
        try:
            return lire_zip(u)
        except Exception as e:
            print('     ', u[:80], ':', e); erreur = e
    raise erreur


def lire_zip(source):
    z = zipfile.ZipFile(source if os.path.exists(source) else io.BytesIO(lire(source)))
    def table(n):
        return list(csv.DictReader(io.TextIOWrapper(z.open(n), encoding='utf-8-sig')))
    return {os.path.basename(n)[:-4]: table(n) for n in z.namelist() if n.endswith('.txt')}


def minutes(h):
    a, b, c = (int(x) for x in h.strip().split(':'))
    return a * 60 + b + round(c / 60)


def couleur(v, defaut):
    v = (v or '').strip().lstrip('#')
    return '#' + (v if re.fullmatch(r'[0-9A-Fa-f]{6}', v) else defaut)


def ajouter(A, g, r, ri):
    """Verse un réseau GTFS dans l'ensemble A (identifiants préfixés : deux réseaux peuvent porter les mêmes)."""
    P = f'{ri}:'
    stops = {s['stop_id']: s for s in g['stops']}
    def zone(sid):
        s = stops[sid]; return s.get('parent_station') or sid
    def lonlat(sid):
        s = stops[sid]; return float(s['stop_lon']), float(s['stop_lat'])
    par_course = {}
    for st in g['stop_times']:
        if st.get('departure_time') or st.get('arrival_time'):
            par_course.setdefault(st['trip_id'], []).append(st)
    scol = re.compile(r['scolaire']) if r.get('scolaire') else None
    routes = [x for x in g['routes'] if not (scol and scol.match(x['route_short_name'].strip())) and not re.search(r'(?i)scolaire', x.get('route_long_name') or '')]
    if r.get('emprise'):   # seulement les lignes qui ont un arrêt dans l'emprise
        o, s_, e, n = r['emprise']
        dedans = set()
        for t in g['trips']:
            if t['route_id'] in dedans: continue
            for st in par_course.get(t['trip_id'], []):
                x, y = lonlat(st['stop_id'])
                if o <= x <= e and s_ <= y <= n: dedans.add(t['route_id']); break
        routes = [x for x in routes if x['route_id'] in dedans]
    def ordre(x):
        try: return (int(x.get('route_sort_order') or 999), x['route_short_name'])
        except ValueError: return (999, x['route_short_name'])
    routes.sort(key=ordre)
    idx_ligne = {}
    for x in routes:
        genre = TYPES.get((x.get('route_type') or '3').strip(), r.get('genre', 'bus'))
        if genre == 'tram' and r.get('genre') == 'car': genre = 'car'
        c = (x['route_short_name'] or '').strip() or (x.get('route_long_name') or '').strip()[:12]
        idx_ligne[x['route_id']] = len(A['lignes'])
        fond = couleur(x.get('route_color'), COULEURS.get(genre, '1a2e4a'))
        if fond.lower() in ('#ffffff', '#fefefe'): fond = '#' + COULEURS.get(genre, '1a2e4a')   # une ligne blanche ne se verrait pas sur la carte
        A['lignes'].append({'c': c, 'n': re.sub(r'\s+', ' ', x.get('route_long_name') or '').strip(), 'coul': fond,
                            'txt': couleur(x.get('route_text_color'), 'ffffff'), 'r': ri, 'g': genre})
    services = {}
    for c in g.get('calendar', []):
        services[P + c['service_id']] = [''.join(c[j] for j in ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')), c['start_date'], c['end_date'], [], []]
    for c in g.get('calendar_dates', []):
        s = services.setdefault(P + c['service_id'], ['0000000', '99999999', '00000000', [], []])
        s[3 if c['exception_type'].strip() == '1' else 4].append(c['date'])
    # Les jours de la fenêtre où chaque service roule : une course hors de la fenêtre n'est pas gardée.
    j0 = datetime.date.today(); jours = [(j0 + datetime.timedelta(k)) for k in range(FENETRE)]
    def roule(sid):
        v = services.get(P + sid)
        if not v: return False
        for j in jours:
            y = j.strftime('%Y%m%d')
            if y in v[4]: continue
            if y in v[3] or (v[0][j.weekday()] == '1' and v[1] <= y <= v[2]): return True
        return False
    actifs = {sid for sid in {t['service_id'] for t in g['trips']} if roule(sid)}
    trips = [t for t in g['trips'] if t['route_id'] in idx_ligne and t['service_id'] in actifs and len(par_course.get(t['trip_id'], [])) >= 2]

    utiles = {zone(st['stop_id']) for t in trips for st in par_course.get(t['trip_id'], [])}
    idx_arret = {}
    for sid in sorted(utiles, key=lambda x: stops[x]['stop_name']):
        s = stops[sid]; idx_arret[sid] = len(A['arrets'])
        A['arrets'].append([round(float(s['stop_lon']), 5), round(float(s['stop_lat']), 5), s['stop_name'].strip()])
    pts = {}
    for p in g.get('shapes', []):
        pts.setdefault(p['shape_id'], []).append((int(float(p['shape_pt_sequence'])), float(p['shape_pt_lon']), float(p['shape_pt_lat'])))
    idx_forme, formes_l = {}, {}
    def forme(cle, coords):
        if cle not in idx_forme:
            l = LineString(coords)
            idx_forme[cle] = len(A['formes']); A['formes'].append(l); formes_l[idx_forme[cle]] = l
        return idx_forme[cle]
    idx_motif, brutes, n0 = {}, {}, len(A['courses'])
    for t in trips:
        sts = sorted(par_course[t['trip_id']], key=lambda s: int(s['stop_sequence']))
        # Un tracé publié, sinon la suite des arrêts (des réseaux ne publient pas de tracés).
        shid = t.get('shape_id')
        if shid in pts and len(pts[shid]) >= 2:
            f = forme(P + shid, [(x, y) for _, x, y in sorted(pts[shid])])
        else:
            suite = tuple(zone(s['stop_id']) for s in sts)
            f = forme(P + '|'.join(suite), [lonlat(s['stop_id']) for s in sts])
        A['formesLignes'].setdefault(f, idx_ligne[t['route_id']])
        cle = (t['route_id'], f, tuple(s['stop_id'] for s in sts))
        if cle not in idx_motif:
            l, frac, avant = formes_l[f], [], 0.0
            for s in sts:   # position de chaque quai le long du tracé, croissante
                v = l.project(Point(*lonlat(s['stop_id'])), normalized=True) if l.length else 0
                avant = max(avant, v); frac.append(round(avant, 4))
            idx_motif[cle] = len(A['motifs']); A['motifs'].append([idx_ligne[t['route_id']], f, [idx_arret[zone(s['stop_id'])] for s in sts], frac])
        h = [s.get('departure_time') or s.get('arrival_time') for s in sts]
        if any(not x for x in h): continue
        dep = minutes(h[0]); ecarts = tuple(max(0, minutes(x) - dep) for x in h)
        ecarts = tuple(max(ecarts[:i + 1]) for i in range(len(ecarts)))   # jamais à rebours
        if ecarts not in A['_temps']: A['_temps'][ecarts] = len(A['temps']); A['temps'].append(list(ecarts))
        d = (t.get('trip_headsign') or stops[sts[-1]['stop_id']]['stop_name']).strip()
        if d not in A['_dest']: A['_dest'][d] = len(A['destinations']); A['destinations'].append(d)
        brutes.setdefault((idx_motif[cle], A['_dest'][d], dep, A['_temps'][ecarts]), set()).add(t['service_id'])
    # Une même course publiée sous plusieurs services (un par jour, chez certains réseaux) n'est écrite qu'une fois, avec
    # un service qui réunit ses jours de la fenêtre.
    unions = {}
    for (m, dd, dep, te), sids in brutes.items():
        if len(sids) == 1: sid = P + next(iter(sids))
        else:
            cle = tuple(sorted(sids))
            if cle not in unions:
                dates = sorted({j.strftime('%Y%m%d') for j in jours for x in cle if (lambda v, y: y not in v[4] and (y in v[3] or (v[0][j.weekday()] == '1' and v[1] <= y <= v[2])))(services[P + x], j.strftime('%Y%m%d'))})
                unions[cle] = P + 'u' + str(len(unions)); services[unions[cle]] = ['0000000', '99999999', '00000000', dates, []]
            sid = unions[cle]
        A['courses'].append([m, sid, dd, dep, te])
    utilises = {c[1] for c in A['courses']}
    A['services'].update({k: v for k, v in services.items() if k in utilises})
    info = (g.get('feed_info') or [{}])[0]
    # Fin de validité : le dernier jour où l'une des courses gardées roule (ou la date que déclare le réseau, si elle va
    # plus loin) ; un réseau sans course dans la fenêtre ne compte pas (sa date dépassée ferait croire la carte périmée).
    gardes = [A['services'][c[1]] for c in A['courses'][n0:]] if len(A['courses']) > n0 else []
    fin = max([v[2] for v in gardes if v[2] not in ('00000000', '99999999')] + [d for v in gardes for d in v[3]] + ([info['feed_end_date']] if info.get('feed_end_date') and gardes else []) or [''])
    A['reseaux'].append({'nom': r['nom'], 'source': r['source'], 'fin': fin})
    print('  ', r['nom'], ':', len(routes), 'lignes,', len(trips), 'courses, valable jusqu\'au', fin)


def zone(nom, Z, fichiers=None):
    A = {'reseaux': [], 'lignes': [], 'arrets': [], 'destinations': [], '_dest': {}, 'formes': [], 'formesLignes': {}, 'motifs': [], 'temps': [], '_temps': {}, 'courses': [], 'services': {}}
    print(nom)
    for ri, r in enumerate(Z['reseaux']):
        try:
            source = (fichiers or {}).get(r['nom'])
            ajouter(A, lire_zip(source) if source else lire_gtfs(r), r, ri)
        except Exception as e:   # un réseau qui ne répond pas n'empêche pas les autres
            print('  ', r['nom'], 'illisible :', e)
            A['reseaux'].append({'nom': r['nom'], 'source': r['source'], 'fin': ''})
    fins = [x['fin'] for x in A['reseaux'] if x['fin']]
    sources = []
    for x in A['reseaux']:
        if x['fin'] and x['source'] not in sources: sources.append(x['source'])
    sortie = {'zone': nom, 'fuseau': Z['fuseau'], 'source': ' ; '.join(sources) + ' (transport.data.gouv.fr, ODbL)', 'fin': min(fins) if fins else None,
              'reseaux': [{'nom': x['nom'], 'fin': x['fin']} for x in A['reseaux']],
              'lignes': A['lignes'], 'arrets': A['arrets'], 'destinations': A['destinations'],
              'formes': [[[round(x, 5), round(y, 5)] for x, y in l.simplify(0.00008).coords] for l in A['formes']],
              'formesLignes': [A['formesLignes'].get(i, 0) for i in range(len(A['formes']))],
              'motifs': A['motifs'], 'temps': A['temps'], 'courses': A['courses'], 'services': A['services']}
    print('  →', len(A['lignes']), 'lignes,', len(A['arrets']), 'arrêts,', len(A['formes']), 'tracés,', len(A['courses']), 'courses')
    if len(A['courses']) < Z.get('min', 100):
        print('  presque aucune course : fichier précédent gardé'); return False
    os.makedirs(SORTIES, exist_ok=True)
    with open(os.path.join(SORTIES, nom + '.json'), 'w', encoding='utf-8') as s:
        json.dump(sortie, s, ensure_ascii=False, separators=(',', ':'))
    return True


def main(noms):
    ok = [zone(n, ZONES[n]) for n in (noms or ZONES)]
    if not any(ok): raise SystemExit('aucune zone écrite')


if __name__ == '__main__':
    main(sys.argv[1:])
