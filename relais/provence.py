"""Lieux de la carte « Sortir en Provence » : villages, balades faciles, bord de mer, à portée de voiture de Marseille.

  python3 relais/provence.py

Écrit provence/lieux.json et provence/parcs.geojson.

  lieux.json     la liste ci-dessous, placée par le géocodage de l'IGN (commune, ou lieu nommé quand « q » le précise) et
                 complétée du trajet en voiture depuis le Vieux-Port de Marseille (service d'itinéraire de l'IGN, sur la
                 BD TOPO) : min, km. La carte recalcule le trajet depuis le point de départ que chacun règle chez soi.
                 genre = village | marche | mer ; effort = aucun | facile | moyen ; duree = court | demi | jour.
  parcs.geojson  parcs nationaux et naturels régionaux de la région (BD TOPO, Licence Ouverte), simplifiés.

Les textes sont des repères courts, écrits pour donner envie d'y aller, pas des fiches de guide : à relire par quelqu'un
du pays. Les durées sont des ordres de grandeur. Aucune adresse privée ici : le départ par défaut est le Vieux-Port.
"""
import json, os, time, urllib.parse, urllib.request
from shapely.geometry import shape, mapping, box

ICI = os.path.join(os.path.dirname(__file__), '..', 'provence')
DEPART = (5.3698, 43.2965)   # Vieux-Port
EMPRISE = (3.9, 42.9, 7.1, 44.6)
UA = {'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}

# (nom, genre, requête de géocodage, index, effort, durée, texte)
V, M, R = 'village', 'mer', 'marche'
VILLES = {'Aix-en-Provence', 'Arles', 'Aigues-Mortes'}   # rangées avec les villages, étiquetées « Ville »
LIEUX = [
    ('Allauch', V, 'Allauch', 'municipality', 'facile', 'court', 'Aux portes de Marseille : les moulins, le vieux village et la vue sur toute la rade.'),
    ('Aix-en-Provence', V, 'Aix-en-Provence', 'municipality', 'aucun', 'demi', 'Le cours Mirabeau, les fontaines, les marchés ; au loin, la Sainte-Victoire.'),
    ('Ventabren', V, 'Ventabren', 'municipality', 'facile', 'court', 'Village perché près d\'Aix ; l\'aqueduc de Roquefavour est à deux pas.'),
    ('Cornillon-Confoux', V, 'Cornillon-Confoux', 'municipality', 'facile', 'court', 'Petit village perché, en belvédère sur l\'étang de Berre.'),
    ('Lourmarin', V, 'Lourmarin', 'municipality', 'aucun', 'demi', 'Au pied du Luberon : un château, des ruelles et des terrasses. Albert Camus y repose.'),
    ('Ansouis', V, 'Ansouis', 'municipality', 'facile', 'court', 'Village perché, enroulé autour de son château.'),
    ('Cucuron', V, 'Cucuron', 'municipality', 'aucun', 'court', 'Un grand bassin ombragé de platanes au cœur du village.'),
    ('Bonnieux', V, 'Bonnieux', 'municipality', 'facile', 'demi', 'Perché face au mont Ventoux ; au-dessus, la forêt des Cèdres.'),
    ('Lacoste', V, 'Lacoste|84480', 'municipality', 'facile', 'court', 'Des ruelles pavées qui montent aux ruines du château du marquis de Sade.'),
    ('Ménerbes', V, 'Ménerbes', 'municipality', 'facile', 'court', 'Village allongé sur sa crête, entre vignes et Luberon.'),
    ('Roussillon', V, 'Roussillon|84220', 'municipality', 'facile', 'demi', 'Le village des ocres : façades rouges et jaunes, sentier dans les anciennes carrières.'),
    ('Gordes', V, 'Gordes', 'municipality', 'facile', 'demi', 'Maisons de pierre étagées sur le rocher ; l\'abbaye de Sénanque est toute proche.'),
    ('Fontaine-de-Vaucluse', V, 'Fontaine-de-Vaucluse', 'municipality', 'facile', 'court', 'La Sorgue sort au pied d\'une falaise ; courte promenade jusqu\'à la source.'),
    ('L\'Isle-sur-la-Sorgue', V, 'L\'Isle-sur-la-Sorgue', 'municipality', 'aucun', 'demi', 'Canaux, roues à aubes et antiquaires ; grand marché le dimanche matin.'),
    ('Venasque', V, 'Venasque', 'municipality', 'facile', 'court', 'Perché sur un éperon, face au Ventoux ; un baptistère très ancien.'),
    ('Saignon', V, 'Saignon', 'municipality', 'facile', 'court', 'Au-dessus d\'Apt, un village tranquille sous son rocher-belvédère.'),
    ('Séguret', V, 'Séguret', 'municipality', 'facile', 'court', 'Accroché au pied des Dentelles de Montmirail, au-dessus des vignes.'),
    ('Les Baux-de-Provence', V, 'Les Baux-de-Provence', 'municipality', 'facile', 'demi', 'Village de pierre sur un éperon des Alpilles : ruines du château, vue sur la plaine.'),
    ('Saint-Rémy-de-Provence', V, 'Saint-Rémy-de-Provence', 'municipality', 'aucun', 'demi', 'Au pied des Alpilles : la vieille ville, le site antique de Glanum, les lieux de Van Gogh.'),
    ('Eygalières', V, 'Eygalières', 'municipality', 'facile', 'court', 'Village des Alpilles ; la rue monte aux ruines, d\'où l\'on voit les collines.'),
    ('Arles', V, 'Arles', 'municipality', 'aucun', 'demi', 'Les arènes et le théâtre romains, les quais du Rhône, la porte de la Camargue.'),
    ('Aigues-Mortes', V, 'Aigues-Mortes', 'municipality', 'facile', 'demi', 'Ville fortifiée au milieu des salins ; on fait le tour sur les remparts.'),
    ('Le Castellet', V, 'Le Castellet|83330', 'municipality', 'facile', 'court', 'Village médiéval perché au-dessus des vignes de Bandol.'),
    ('La Cadière-d\'Azur', V, 'La Cadière-d\'Azur', 'municipality', 'facile', 'court', 'En face du Castellet, un village perché plus calme, avec la mer au loin.'),
    ('Cotignac', V, 'Cotignac', 'municipality', 'facile', 'demi', 'Adossé à une falaise de tuf creusée d\'habitations ; un cours ombragé de platanes.'),
    ('Tourtour', V, 'Tourtour', 'municipality', 'facile', 'court', '« Le village dans le ciel » : une vue très large sur le Var.'),
    ('Moustiers-Sainte-Marie', V, 'Moustiers-Sainte-Marie', 'municipality', 'facile', 'jour', 'Entre deux falaises, sous son étoile ; faïences, et le lac de Sainte-Croix à côté.'),
    ('Collobrières', V, 'Collobrières', 'municipality', 'aucun', 'demi', 'Au cœur du massif des Maures, le village des châtaignes.'),
    ('Bormes-les-Mimosas', V, 'Bormes-les-Mimosas', 'municipality', 'facile', 'demi', 'Vieux village fleuri au-dessus de la mer.'),

    ('Cassis', M, 'Cassis', 'municipality', 'aucun', 'demi', 'Petit port sous le cap Canaille ; des bateaux partent visiter les calanques.'),
    ('La Ciotat', M, 'La Ciotat', 'municipality', 'aucun', 'demi', 'Le vieux port, les chantiers navals, les calanques de Figuerolles et du Mugel.'),
    ('Sanary-sur-Mer', M, 'Sanary-sur-Mer', 'municipality', 'aucun', 'demi', 'Un port aux pointus colorés, le marché sur le quai.'),
    ('Bandol', M, 'Bandol', 'municipality', 'aucun', 'demi', 'Port de plaisance, promenade du bord de mer, l\'île de Bendor en face.'),
    ('Le Brusc et les Embiez', M, 'Le Brusc Six-Fours-les-Plages', 'poi', 'facile', 'demi', 'Petit port et lagune ; l\'île des Embiez est à dix minutes de bateau.'),
    ('Carry-le-Rouet', M, 'Carry-le-Rouet', 'municipality', 'aucun', 'court', 'Petit port de la Côte Bleue, entre criques et pins.'),
    ('Niolon', M, 'Niolon Le Rove', 'poi', 'facile', 'court', 'Une calanque et son petit port sur la Côte Bleue, au bout d\'une route étroite.'),
    ('Martigues', M, 'Martigues', 'municipality', 'aucun', 'demi', 'Canaux et maisons colorées entre l\'étang de Berre et la mer.'),
    ('Saintes-Maries-de-la-Mer', M, 'Saintes-Maries-de-la-Mer', 'municipality', 'aucun', 'jour', 'Au bout de la Camargue : l\'église fortifiée, les plages, les chevaux et les flamants.'),
    ('Porquerolles', M, 'La Tour Fondue Hyères', 'poi', 'facile', 'jour', 'Île sans voitures : plages et chemins à pied ou à vélo. Bateau depuis la Tour Fondue (le point sur la carte).'),

    ('Route des Crêtes et cap Canaille', R, 'Cap Canaille Cassis', 'poi', 'aucun', 'court', 'En voiture entre Cassis et La Ciotat : des belvédères à près de 400 m au-dessus de la mer. Route fermée par grand vent.'),
    ('Calanques de Port-Miou et Port-Pin', R, 'Calanque de Port-Miou Cassis', 'poi', 'moyen', 'demi', 'Depuis Cassis, le sentier longe Port-Miou puis descend à Port-Pin. Cailloux : bonnes chaussures.'),
    ('Parc du Mugel', R, 'Parc du Mugel La Ciotat', 'poi', 'facile', 'court', 'Un jardin au pied du Bec de l\'Aigle, avec ses criques.'),
    ('Parc de Saint-Pons', R, 'Ancienne Abbaye Saint-Pons', 'poi', 'facile', 'court', 'Un vallon frais : sources, cascade, ruines d\'une abbaye, grands arbres.'),
    ('Forêt et grotte de la Sainte-Baume', R, 'Hôtellerie de la Sainte-Baume Plan-d\'Aups-Sainte-Baume', 'poi', 'moyen', 'demi', 'Montée en forêt, sous de très vieux arbres, jusqu\'à la grotte de Marie-Madeleine.'),
    ('Barrage de Bimont', R, 'Barrage de Bimont Saint-Marc-Jaumegarde', 'poi', 'facile', 'court', 'Promenade au bord du lac, face à la Sainte-Victoire.'),
    ('Côte Bleue, sentier du bord de mer', R, 'Sausset-les-Pins', 'municipality', 'facile', 'demi', 'Le chemin du littoral entre Carry et Sausset : criques, rochers et pins, presque à plat.'),
    ('Forêt des Cèdres', R, 'Massif des Cèdres Lacoste', 'poi', 'facile', 'demi', 'Un large chemin presque plat sous les cèdres, sur la crête du Petit Luberon.'),
    ('Sentier des Ocres', R, 'Sentier des Ocres Roussillon', 'poi', 'facile', 'court', 'Une boucle courte dans les anciennes carrières d\'ocre (entrée payante).'),
    ('Colorado provençal', R, 'Colorado Provençal Rustrel', 'poi', 'facile', 'demi', 'D\'anciennes carrières d\'ocre à ciel ouvert, plusieurs boucles balisées (parking payant).'),
    ('Pont de Gau, les flamants', R, 'Parc ornithologique de Pont de Gau', 'poi', 'facile', 'demi', 'En Camargue, des sentiers plats au milieu des flamants roses (entrée payante).'),
    ('Pont du Gard', R, 'Pont du Gard Vers-Pont-du-Gard', 'poi', 'facile', 'jour', 'L\'aqueduc romain ; promenade facile sur les deux rives (parking payant).'),
    ('Îles du Frioul', R, 'Port du Frioul Marseille', 'poi', 'facile', 'demi', 'En bateau depuis le Vieux-Port : des chemins faciles entre calanques et anciens forts.'),
]


def lire(url):
    for essai in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return json.load(r)
        except Exception as e:
            if essai == 2: raise
            time.sleep(2)


def placer(q, index):
    """Une commune est placée à sa mairie (lieux nommés de l'IGN) : le centre d'une grande commune tombe loin du bourg."""
    o, s, e, n = EMPRISE
    if index == 'municipality':
        nom, _, cp = q.partition('|')
        norme = lambda t: t.lower().replace('-', ' ').replace('\u2019', "'")
        for essai in ('mairie ' + nom, 'Mairie de ' + nom, "Mairie d'" + nom, 'Mairie des ' + nom.replace('Les ', ''), 'Mairie de la ' + nom.replace('La ', '')):
            u = 'https://data.geopf.fr/geocodage/search?' + urllib.parse.urlencode({'q': essai, 'index': 'poi', 'limit': 10})
            for f in lire(u).get('features', []):
                p = f['properties']; x, y = f['geometry']['coordinates']
                if 'mairie' not in (p.get('category') or []) or norme(nom) not in [norme(v) for v in (p.get('city') or [])]: continue
                if cp and cp not in (p.get('postcode') or []): continue
                if o <= x <= e and s <= y <= n: return [round(x, 5), round(y, 5)], f'{p.get("toponym")} ({", ".join(p.get("postcode") or [])})'
        # À défaut de mairie trouvée : le point que l'adresse donne à la commune (acceptable pour un bourg, pas pour Arles).
        u = 'https://data.geopf.fr/geocodage/search?' + urllib.parse.urlencode({'q': nom, 'index': 'address', 'type': 'municipality', 'limit': 5, **({'postcode': cp} if cp else {})})
        for f in lire(u).get('features', []):
            x, y = f['geometry']['coordinates']
            if o <= x <= e and s <= y <= n: return [round(x, 5), round(y, 5)], '?? ' + f['properties'].get('label', '') + ' (pas de mairie trouvée)'
        return None, None
    u = 'https://data.geopf.fr/geocodage/search?' + urllib.parse.urlencode({'q': q, 'index': 'poi', 'limit': 5})
    for f in lire(u).get('features', []):
        x, y = f['geometry']['coordinates']
        if o <= x <= e and s <= y <= n:
            p = f['properties']; return [round(x, 5), round(y, 5)], (p.get('toponym') or '') + ' · ' + ', '.join(p.get('city') or [])
    return None, None


def trajet(c):
    u = 'https://data.geopf.fr/navigation/itineraire?' + urllib.parse.urlencode({'resource': 'bdtopo-osrm', 'start': f'{DEPART[0]},{DEPART[1]}', 'end': f'{c[0]},{c[1]}', 'profile': 'car', 'optimization': 'fastest', 'getSteps': 'false', 'geometryFormat': 'polyline', 'timeUnit': 'minute', 'distanceUnit': 'kilometer'})
    r = lire(u); return round(r['duration']), round(r['distance'])


def parcs():
    o, s, e, n = EMPRISE; feats = []
    p = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': 'BDTOPO_V3:parc_ou_reserve', 'OUTPUTFORMAT': 'application/json', 'SRSNAME': 'CRS:84', 'COUNT': 100,
         'CQL_FILTER': f"BBOX(geometrie,{o},{s},{e},{n},'EPSG:4326') AND nature IN ('Parc naturel régional','Parc national')"}
    for f in lire('https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(p))['features']:
        g = shape(f['geometry']).simplify(0.004).intersection(box(*EMPRISE)); pr = f['properties']
        if g.is_empty or g.area < 0.01 or (pr.get('toponyme') or '').startswith('Aire d'): continue   # le cœur des parcs nationaux, pas leur aire d'adhésion
        c = g.representative_point(); nom = (pr.get('toponyme') or '').strip().replace('Parc Naturel Régional', 'Parc naturel régional').replace('Parc National', 'Parc national')
        def arr(x): return [round(x[0], 3), round(x[1], 3)] if isinstance(x[0], (int, float)) else [arr(y) for y in x]
        m = mapping(g); feats.append({'type': 'Feature', 'properties': {'nom': nom, 'national': pr.get('nature') == 'Parc national', 'pt': [round(c.x, 3), round(c.y, 3)]}, 'geometry': {'type': m['type'], 'coordinates': arr(m['coordinates'])}})
    return feats


def main():
    os.makedirs(ICI, exist_ok=True); sortie = []
    for i, (nom, genre, q, index, effort, duree, texte) in enumerate(LIEUX):
        c, vu = placer(q, index)
        if not c: print('!! introuvable :', nom, '(', q, ')'); continue
        try: mn, km = (None, None) if 'Frioul' in nom else trajet(c)   # une île : pas de trajet en voiture
        except Exception as e: print('!! trajet :', nom, e); mn = km = None
        print(f'{nom:38} {vu[:60]:60} {c}  {mn} min, {km} km')
        sortie.append({'id': f'l{i}', 'nom': nom, 'genre': genre, 'c': c, 'effort': effort, 'duree': duree, 'texte': texte, 'min': mn, 'km': km})
        if nom in VILLES: sortie[-1]['ville'] = True
    if len(sortie) < 30: raise SystemExit('liste trop courte : fichier précédent gardé')
    json.dump({'depart': {'nom': 'Marseille, Vieux-Port', 'c': list(DEPART)}, 'lieux': sortie}, open(os.path.join(ICI, 'lieux.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    pk = parcs(); print(len(pk), 'parcs :', ', '.join(f['properties']['nom'] for f in pk))
    if pk: json.dump({'type': 'FeatureCollection', 'source': 'IGN, BD TOPO (Licence Ouverte)', 'features': pk}, open(os.path.join(ICI, 'parcs.geojson'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
