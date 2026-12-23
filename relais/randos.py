"""Prépare corse/randos.geojson : mes randos, en Corse d'abord, puis partout en France.

    python relais/randos.py            (depuis la racine du dépôt)

Deux sources, réunies dans le même fichier :

1. Les GPX déposés dans corse/gpx/. Pour chacun : distance, dénivelés, altitudes extrêmes. Un fichier
   « même-nom.komoot » posé à côté (le numéro du tour Komoot) lui fait demander à Komoot le type de chemin et la nature
   du sol le long du tracé ; « même-nom.bilan.json » peut porter, à défaut, les totaux relevés sur la page du tour.
   Un GPX qui porte un itinéraire (rte) au lieu d'une trace (trk) est une balade prévue : elle est marquée « prévu »,
   et sa date est celle de ses métadonnées. C'est la façon d'ajouter une balade à la main, sans passer par Komoot.

2. Le compte Komoot lui-même, quand les identifiants sont donnés par l'environnement (KOMOOT_EMAIL, KOMOOT_PASSWORD,
   jamais écrits dans le dépôt) : la liste des tours du compte est parcourue, et ceux qui partent de France sont
   rapportés avec leur tracé, leurs types de chemin et leurs sols. Les tours déjà rattachés à un GPX ne sont pas repris.
   Hors de Corse, chaque tracé est rogné de 400 m à ses deux bouts avant d'être écrit dans le dépôt, qui est public :
   un tour qui part de chez soi ne doit pas y dessiner une adresse (ROGNER = 0 pour ne rien rogner).

Les réponses de Komoot sont gardées, allégées, dans corse/gpx/*.komoot.json et corse/komoot/<numéro>.json : un tour
déjà rapporté n'est pas redemandé. Supprimer son fichier le fait relire ; l'ajouter à corse/komoot/ecartes.txt
(un numéro par ligne) l'écarte de la carte.

L'interface de Komoot n'est pas documentée publiquement : si elle change ou refuse, la carte garde ce qu'elle a déjà.
"""
import base64, glob, json, math, os, re, sys, urllib.parse, urllib.request, xml.etree.ElementTree as ET

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOSSIER = os.path.join(RACINE, 'corse', 'gpx')
CACHE = os.path.join(RACINE, 'corse', 'komoot')
SORTIE = os.path.join(RACINE, 'corse', 'randos.geojson')
NS = {'g': 'http://www.topografix.com/GPX/1/1'}
API = 'https://api.komoot.de'
TOUR = API + '/v007/tours/{id}?_embedded=coordinates,way_types,surfaces&format=coordinate_array'
CORSE = (8.45, 41.30, 9.65, 43.05)   # ouest, sud, est, nord
FRANCE = (-5.6, 41.2, 9.9, 51.3)
ROGNER = 400   # mètres retirés à chaque bout d'un tracé hors de Corse
dans = (lambda z, lng, lat: z[0] <= lng <= z[2] and z[1] <= lat <= z[3])
EMAIL, MDP = os.environ.get('KOMOOT_EMAIL'), os.environ.get('KOMOOT_PASSWORD')


def dist(a, b):
    r = math.radians
    p1, p2, dp, dl = r(a[1]), r(b[1]), r(b[1] - a[1]), r(b[0] - a[0])
    return 2 * 6371000 * math.asin(math.sqrt(math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2))


def demander(url):
    req = urllib.request.Request(url, headers={'Accept': 'application/hal+json', 'User-Agent': 'cartes-relais'})
    if EMAIL and MDP:
        req.add_header('Authorization', 'Basic ' + base64.b64encode(f'{EMAIL}:{MDP}'.encode()).decode())
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)


def rogner(emb, m):
    """Retire m mètres à chaque bout du tracé (un cinquième de sa longueur s'il est court) et recale les tronçons."""
    c = emb['coordinates']['items']
    if m <= 0 or len(c) < 4:
        return
    d = [0.0]
    for a, b in zip(c, c[1:]):
        d.append(d[-1] + dist((a['lng'], a['lat']), (b['lng'], b['lat'])))
    m = min(m, d[-1] / 5)
    i0 = next(i for i, v in enumerate(d) if v >= m)
    i1 = max(i0 + 1, max(i for i, v in enumerate(d) if d[-1] - v >= m))
    emb['coordinates']['items'] = c[i0:i1 + 1]
    for cle in ('way_types', 'surfaces'):
        items = []
        for it in emb[cle]['items']:
            if it.get('from') is None or it.get('to') is None:
                continue
            a, b = max(0, int(it['from']) - i0), min(i1 - i0, int(it['to']) - i0)
            if b > a:
                items.append({'from': a, 'to': b, 'element': it.get('element')})
        emb[cle]['items'] = items


def alleger(j):
    """Ne garde de la réponse de Komoot que ce dont la carte se sert : ni profil du compte, ni liens, ni images."""
    emb = j.get('_embedded', {})
    emb = {c: {'items': (emb.get(c) or {}).get('items') or []} for c in ('coordinates', 'way_types', 'surfaces')}
    c = emb['coordinates']['items']
    if c and not dans(CORSE, c[0]['lng'], c[0]['lat']):
        rogner(emb, ROGNER)
    j = dict(j, _embedded=emb)
    return {'id': j.get('id'), 'name': j.get('name'), 'sport': j.get('sport'), 'type': j.get('type'), 'date': j.get('date'),
            'difficulty': {'grade': (j.get('difficulty') or {}).get('grade')},
            '_embedded': emb}


def tour(ident, cache, jeton=None):
    """Un tour Komoot : depuis son fichier, sinon demandé à Komoot (et gardé). None si Komoot ne le donne pas."""
    if os.path.exists(cache):
        with open(cache, encoding='utf-8') as f:
            return json.load(f)
    try:
        j = alleger(demander(TOUR.format(id=ident) + ('&share_token=' + jeton if jeton else '')))
    except Exception as e:
        print(f'  Komoot ne donne pas le tour {ident} ({e})', file=sys.stderr)
        return None
    os.makedirs(os.path.dirname(cache), exist_ok=True)
    with open(cache, 'w', encoding='utf-8') as f:
        json.dump(j, f, ensure_ascii=False, separators=(',', ':'))
    return j


def tours_du_compte():
    """Numéros des tours du compte qui partent de France. Liste vide sans identifiants, ou si Komoot refuse."""
    if not (EMAIL and MDP):
        print('  pas d\'identifiants Komoot : GPX seuls')
        return []
    try:
        compte = demander(f'{API}/v006/account/email/{urllib.parse.quote(EMAIL)}/')
        moi = compte.get('username') or os.environ.get('KOMOOT_USER')
        ids, page, pages = [], 0, 1
        while page < pages and page < 60:
            j = demander(f'{API}/v007/users/{moi}/tours/?page={page}&limit=100')
            for t in (j.get('_embedded') or {}).get('tours') or []:
                p = t.get('start_point') or {}
                if 'lng' in p and dans(FRANCE, p['lng'], p['lat']):
                    ids.append(t['id'])
            pages = (j.get('page') or {}).get('totalPages', 1)
            page += 1
        print(f'  compte Komoot : {len(ids)} tour(s) en France')
        return ids
    except Exception as e:
        print(f'  la liste des tours Komoot n\'a pas pu être lue ({e})', file=sys.stderr)
        return []


def lire_gpx(chemin):
    root = ET.parse(chemin).getroot()
    nom = (root.findtext('.//g:trk/g:name', namespaces=NS) or root.findtext('.//g:rte/g:name', namespaces=NS) or root.findtext('.//g:metadata/g:name', namespaces=NS) or '').strip()
    t0 = root.findtext('.//g:trkpt/g:time', namespaces=NS) or root.findtext('.//g:metadata/g:time', namespaces=NS)
    lire = lambda balise: [[float(p.get('lon')), float(p.get('lat')), float(p.findtext('g:ele', 'nan', NS))] for p in root.iterfind('.//g:' + balise, NS)]
    trace = lire('trkpt')
    return nom, (t0[:10] if t0 else None), trace or lire('rtept'), not trace   # une trace, sinon un itinéraire (une balade prévue)


def troncons(items, n):
    """[[début, fin, code], …] en indices de points, codes Komoot sans préfixe (wt#, sb#, sf#)."""
    out = []
    for it in items or []:
        a, b, code = it.get('from'), it.get('to'), str(it.get('element', ''))
        if a is not None and b is not None:
            out.append([max(0, int(a)), min(n - 1, int(b)), code.split('#', 1)[-1]])
    return out


def avec_komoot(props, pts, k):
    """Complète une rando avec la réponse de Komoot ; renvoie les points à garder (ceux de Komoot s'il en donne)."""
    emb = k.get('_embedded', {})
    coords = (emb.get('coordinates') or {}).get('items') or []
    if len(coords) > 1:
        pts = [[c['lng'], c['lat'], c.get('alt', float('nan'))] for c in coords]
    props.update({'source': 'Komoot', 'komoot': k.get('id'), 'nom': k.get('name') or props.get('nom'), 'sport': k.get('sport'),
                  'prevu': k.get('type') == 'tour_planned', 'difficulte': (k.get('difficulty') or {}).get('grade')})
    if k.get('date') and not props.get('date'):
        props['date'] = k['date'][:10]
    props['chemin'] = troncons((emb.get('way_types') or {}).get('items'), len(pts))
    props['sol'] = troncons((emb.get('surfaces') or {}).get('items'), len(pts))
    return pts


def rando(props, pts):
    if len(pts) < 2:
        return None
    for i, p in enumerate(pts):   # altitudes manquantes : celle du point précédent
        if p[2] != p[2]:
            p[2] = pts[i - 1][2] if i else next((q[2] for q in pts if q[2] == q[2]), 0)
    # dénivelés comptés au-delà de 3 m, comme le thème Itinéraire du socle, pour ne pas additionner le grain du relevé
    plus = moins = 0.0
    ref = pts[0][2]
    for p in pts:
        if p[2] - ref > 3: plus += p[2] - ref; ref = p[2]
        elif ref - p[2] > 3: moins += ref - p[2]; ref = p[2]
    props.update({'km': round(sum(dist(a, b) for a, b in zip(pts, pts[1:])) / 1000, 1), 'dplus': round(plus),
                  'dmoins': round(moins), 'altmax': round(max(p[2] for p in pts)), 'altmin': round(min(p[2] for p in pts))})
    print(f"  {props['id']} : {props['nom']}, {props['km']} km, +{props['dplus']} m, {props['source']}")
    return {'type': 'Feature', 'properties': props, 'geometry': {
        'type': 'LineString', 'coordinates': [[round(p[0], 5), round(p[1], 5), round(p[2])] for p in pts]}}


# ---------- Des noms qui se lisent ----------
""" Komoot nomme à sa façon : « Randonnée », « 20180903023358-aDzye » (le nom d'un fichier importé), « De Arles à… »,
« X – Y Circuit à partir de Z ». Un nom vide de sens est remplacé par les lieux du départ et de l'arrivée (géocodage
inverse de l'IGN), gardés dans corse/komoot/noms.json pour ne les demander qu'une fois ; les autres sont remis en
français. Pour choisir soi-même un nom : renommer le tour dans Komoot, ou écrire la ligne dans noms.json. """
NOMS = os.path.join(CACHE, 'noms.json')
VIDE = re.compile(r'^(\d{8,}.*|randonnée|rando|hike|hiking|tour)\s*$', re.I)


def de(lieu):    # « de Arles » → « d'Arles », « de Le Fret » → « du Fret », « de Les Chapelles » → « des Chapelles »
    if re.match(r'Le\s', lieu): return 'du ' + lieu[3:]
    if re.match(r'Les\s', lieu): return 'des ' + lieu[4:]
    return ("d'" if re.match(r'[AEÉÈIOUY]', lieu) else 'de ') + lieu


def a_(lieu):    # « à Le Fret » → « au Fret », « à Les Chapelles » → « aux Chapelles »
    if re.match(r'Le\s', lieu): return 'au ' + lieu[3:]
    if re.match(r'Les\s', lieu): return 'aux ' + lieu[4:]
    return 'à ' + lieu


def francais(nom):
    nom = re.sub(r'\s+', ' ', nom).strip()
    m = re.match(r'^(.+?)(?: – .+?)? Circuit à partir de (.+)$', nom)
    if m: return f"{re.sub(r'^View to ', 'Vue sur ', m[1])}, boucle depuis {m[2].split(' - ')[0]}"
    m = re.match(r'^de (.+?) à (.+)$', nom, re.I)
    if m: d = de(m[1]); return f'{d[0].upper()}{d[1:]} {a_(m[2])}'
    return nom[:1].upper() + nom[1:]


def commune(p):
    u = f'https://data.geopf.fr/geocodage/reverse?lon={p[0]}&lat={p[1]}&index=address,poi&limit=1'
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'relais-randos'}), timeout=20) as r:
            f = (json.load(r).get('features') or [{}])[0].get('properties', {})
        c = f.get('city') or f.get('toponym'); return c[0] if isinstance(c, list) else c
    except Exception:
        return None


def nommer(features):
    noms = {}
    if os.path.exists(NOMS):
        with open(NOMS, encoding='utf-8') as f: noms = json.load(f)
    for ft in features:
        q, c = ft['properties'], ft['geometry']['coordinates']
        if q['id'] in noms: q['nom'] = noms[q['id']]; continue
        if not VIDE.match(q['nom'] or '') and not q['nom'].startswith('à '): q['nom'] = francais(q['nom']); continue
        d, a = commune(c[0]), commune(c[-1])
        if not (d and a): q['nom'] = 'Randonnée du ' + '/'.join(reversed((q.get('date') or '').split('-'))); continue   # le service ne répond pas : on retentera
        if d == a or dist(c[0], c[-1]) < 1500: nom = 'Autour ' + de(d)
        else: x = de(d); nom = f'{x[0].upper()}{x[1:]} {a_(a)}'
        q['nom'] = noms[q['id']] = nom
    if noms:
        with open(NOMS, 'w', encoding='utf-8') as f: json.dump(noms, f, ensure_ascii=False, indent=1, sort_keys=True)


def sans_doubles(features):
    """Le même tour enregistré deux fois dans Komoot (même longueur, mêmes dénivelés, même départ) n'est gardé qu'une fois."""
    vus, out = set(), []
    for ft in features:
        q, c = ft['properties'], ft['geometry']['coordinates'][0]
        cle = (q['km'], q['dplus'], q['dmoins'], round(c[0], 3), round(c[1], 3))
        if cle in vus: print('  doublon écarté :', q['id'], q['nom']); continue
        vus.add(cle); out.append(ft)
    return out


features, pris = [], set()
# 1. Les GPX déposés
for chemin in sorted(glob.glob(os.path.join(DOSSIER, '*.gpx'))):
    base, ident = chemin[:-4], os.path.basename(chemin)[:-4]
    nom, date, pts, prevu = lire_gpx(chemin)
    props = {'id': ident, 'nom': nom or ident, 'date': date, 'source': 'GPX'}
    if prevu:
        props['prevu'] = True
    if os.path.exists(base + '.komoot') or os.path.exists(base + '.komoot.json'):
        texte = open(base + '.komoot', encoding='utf-8').read() if os.path.exists(base + '.komoot') else ''
        m, jeton = re.search(r'(\d{5,})', texte), re.search(r'share_token=([\w-]+)', texte)
        k = tour(m.group(1) if m else None, base + '.komoot.json', jeton.group(1) if jeton else None)
        if k:
            pts = avec_komoot(props, pts, k)
            pris.add(str(k.get('id')))
    if os.path.exists(base + '.bilan.json'):
        with open(base + '.bilan.json', encoding='utf-8') as f:
            props['bilan'] = json.load(f)
    f = rando(props, pts)
    if f: features.append(f)

# 2. Les tours du compte Komoot qui partent de France, plus ceux déjà rapportés lors d'un passage précédent
ecartes = set()
if os.path.exists(os.path.join(CACHE, 'ecartes.txt')):
    ecartes = set(re.findall(r'\d{5,}', open(os.path.join(CACHE, 'ecartes.txt'), encoding='utf-8').read()))
connus = [n for n in (os.path.basename(c)[:-5] for c in glob.glob(os.path.join(CACHE, '*.json'))) if n.isdigit()]
for ident in dict.fromkeys([str(i) for i in tours_du_compte()] + connus):
    if ident in pris or ident in ecartes:
        continue
    k = tour(ident, os.path.join(CACHE, ident + '.json'))
    if not k:
        continue
    props = {'id': 'k' + ident, 'nom': k.get('name') or ident, 'date': None, 'source': 'Komoot'}
    f = rando(props, avec_komoot(props, [], k))
    if f: features.append(f); pris.add(ident)

features.sort(key=lambda f: f['properties'].get('date') or '', reverse=True)   # les plus récentes d'abord
features = sans_doubles(features)
nommer(features)
with open(SORTIE, 'w', encoding='utf-8') as f:
    f.write('{"type":"FeatureCollection","features":[\n' + ',\n'.join(json.dumps(ft, ensure_ascii=False, separators=(',', ':')) for ft in features) + '\n]}\n')
print(f'{len(features)} rando(s) -> corse/randos.geojson')
