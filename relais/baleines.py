"""Observations de cétacés de Globice autour de La Réunion, pour les cartes reunion/ et baleines/.

  python3 relais/baleines.py

Relit les couches annuelles « GLOBICE_RUN_POSITION_OBS_…_AAAA » (2008 à 2018) du service WFS de Sextant (Ifremer), en
accès ouvert, et réécrit le tableau « obs » de reunion/baleines.json. La grille d'effort et les sorties par mois, déjà
dans le fichier, sont gardées telles quelles.

  obs  [lon, lat, espèce, année, mois, nombre, petits, détail]
       espèce : B baleine à bosse (code 8), I grand dauphin de l'Indo-Pacifique (1), G grand dauphin (2),
                L dauphin à long bec (3), T dauphin tacheté (4), R autres espèces
       détail : [jour, heure « HH:MM », activité, formation, réaction, adultes, immatures, bateaux, photo-identification
                (0/1), distance à la côte (m), étude] ; activité, formation, réaction et étude sont des rangs dans
                « libelles », ou null.

Ce que les couches disent, et ce qu'elles ne disent pas : de 2008 à 2015, l'activité, la formation et la réaction sont
des codes chiffrés dont la table n'est pas publiée avec la donnée : la carte ne les traduit pas (null). De 2016 à 2018,
elles sont écrites en clair et reprises telles quelles. Chaque couche annuelle porte toutes les espèces de l'année,
quel que soit le nom d'espèce de la couche.
"""
import json, os, urllib.request

WFS = 'https://sextant.ifremer.fr/services/wfs/globice?service=WFS&version=1.1.0&request=GetFeature&outputFormat=geojson&typeName=GLOBICE_RUN_POSITION_OBS_MEGAPTERA_NOVAEANGLIAE_{}'
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'reunion', 'baleines.json')
ESPECES = {8: 'B', 1: 'I', 2: 'G', 3: 'L', 4: 'T'}
# Les libellés de 2016 sont arrivés mal encodés (« Indetermin? ») : ramenés à ceux de 2017-2018.
PROPRE = {'Evitement': 'Évitement', 'standard opportuniste': 'sortie standard', 'Nouvelle Entr?e Ouest Saint Denis': 'Nouvelle entrée ouest de Saint-Denis', "Tour de l'ile": "Tour de l'île", 'Indetermin?': 'Indéterminé', 'Indeterminé': 'Indéterminé', 'Pr?dation': 'Prédation', 'Group?': 'Groupé', 'Serr?': 'Serré', 'Dispers?': 'Dispersé', 'Sous-gp': 'Sous-groupes', 'Indifferent': 'Indifférent'}


def entier(v):
    try: return int(float(v))
    except (TypeError, ValueError): return None


def heure(v):
    if v in (None, ''): return None
    v = str(v)
    if ':' in v: return v[:5]
    try: mn = round(float(v) * 1440)
    except ValueError: return None
    return f'{mn // 60:02d}:{mn % 60:02d}' if 0 < mn < 1440 else None


def main():
    libelles, rang, obs = [], {}, []
    def lib(v):
        if v in (None, '') or str(v).strip().isdigit(): return None   # un code chiffré sans table publiée : pas traduit
        v = PROPRE.get(str(v).strip(), str(v).strip())
        if v not in rang: rang[v] = len(libelles); libelles.append(v)
        return rang[v]
    for an in range(2008, 2019):
        with urllib.request.urlopen(urllib.request.Request(WFS.format(an), headers={'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}), timeout=180) as r:
            feats = json.load(r)['features']
        n = 0
        for f in feats:
            g, p = f.get('geometry'), f['properties']
            if not g: continue   # 2017-2018 : la première ligne porte les intitulés des colonnes
            lettres = 'A' in p   # 2017-2018 : colonnes nommées A à Y
            # Les noms de colonnes varient d'une année à l'autre (« Nb offspr », « Nb offspri »…) : on les prend par leur début.
            def v(debut, lettre):
                if lettres: return p.get(lettre)
                return next((x for k, x in p.items() if k.startswith(debut)), None)
            j, m, a = (str(v('Date', 'B')).split('/') + ['', ''])[:3]
            if entier(a) != an: continue
            lon, lat = (round(round(c, 4), 3) for c in g['coordinates'])   # même arrondi que le fichier d'origine
            petits = entier(v('Nb offspr', 'M')) or 0
            photo = v('Photo ID', 'U'); photo = 1 if photo in (1, '1', 'T') else 0
            detail = [entier(j), heure(v('Heure', 'E')), lib(v('Activite', 'N')), lib(v('Formation', 'O')), lib(v('Reaction', 'Q')), entier(v('Nb adulte', 'K')), entier(v('Nb immatu', 'L')),
                      entier(v('Nb bateau', 'P')), photo, entier(p.get('DIST_COTE')), lib(v('Etude', 'C'))]
            obs.append([lon, lat, ESPECES.get(entier(v('Espece', 'I')), 'R'), an, entier(m), entier(v('Nombre', 'J')) or 0, petits, detail]); n += 1
        print(an, n, 'rencontres')
    d = json.load(open(SORTIE, encoding='utf-8'))
    avant = sorted(tuple(o[:7]) for o in d['obs']); apres = sorted(tuple(o[:7]) for o in obs)
    print(len(obs), 'rencontres ;', 'les sept premières colonnes sont inchangées' if avant == apres else f'ATTENTION : {len(set(avant) ^ set(apres))} lignes diffèrent du fichier précédent')
    if len(obs) < 4000: raise SystemExit('relevé incomplet : fichier précédent gardé')
    d['obs'], d['libelles'] = obs, libelles
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump(d, s, ensure_ascii=False, separators=(',', ':'))
    print('libellés :', libelles)


if __name__ == '__main__':
    main()
