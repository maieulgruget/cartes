"""Oiseaux de la baie de Saint-Brieuc : données de la Réserve naturelle nationale, pour le thème Oiseaux des cartes
marees/ et baie/.

  python3 relais/rnn_oiseaux.py CHEMIN_DU_DEPOT_DE_LA_RESERVE

Le dépôt est https://github.com/rnnbaiestbrieuc/RserenaSQL (public). La tâche « Oiseaux de la Réserve » le clone chaque
semaine et lance ce script. Il écrit socle/rnn-oiseaux.json :
  sites    les quinze postes d'observation de la carte « Où voir les oiseaux » de la Réserve (ornitho-SitesObs.Rmd) :
           nom, position, conseil, type de poste et anse de rattachement ;
  mois     depuis 2012, pour chaque espèce et chaque mois, la part des comptages Réserve où elle est notée et
           l'effectif médian quand elle l'est (tableau complet des relevés de docs/ornitho-tableau-data.html). Seuls les
           « Comptage Réserve Naturelle » sont retenus : tout y est compté, l'absence vaut zéro (A. Ponsero,
           04/12/2026). Le « Comptage Wetlands » de la mi-janvier est complet lui aussi, mais il n'est pas fait de la
           même façon : l'ajouter faisait apparaître en janvier seulement des espèces de marais et de large (Hibou des
           marais, Bécassine sourde, Râle d'eau…) et doublait la fréquence de plusieurs autres. Il est écarté pour garder
           un même protocole sur les douze mois. Les
           « Comptage ponctuel complet » portent sur une seule espèce, souvent rare : ils sont écartés, une absence n'y
           dit rien. Goélands et mouettes sont écartés aussi : ils ont leur propre comptage (« Comptage laridés »), et
           leur absence d'un comptage Réserve ne vaut pas zéro ;
  dernier  le dernier comptage, effectif par espèce dans l'anse d'Yffiniac et dans l'anse de Morieux
           (docs/ornitho-bilan.html, tableau publié par la Réserve depuis le 02/12/2026).

Réutilisation autorisée par la Réserve (A. Ponsero, conservateur, 02/12/2026), avec la source « Réserve naturelle
nationale de la baie de Saint-Brieuc ».

Le script s'arrête en erreur, sans rien écrire, si une partie ne se lit plus comme prévu (nombre de postes, nombre de
relevés, colonnes du dernier comptage) : la tâche échoue de façon visible plutôt que de déposer un fichier vide.
"""
import collections, json, os, re, statistics, sys
from datetime import date

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, '..', 'socle', 'rnn-oiseaux.json')
DEPUIS = 2012
SOURCE = 'Réserve naturelle nationale de la baie de Saint-Brieuc'
COMPLETS = ('Comptage Réserve Naturelle',)
LARIDES = re.compile(r'^(Goéland|Goélands|Mouette)')

# Nom affiché, type de poste et anse de chaque poste, d'après le libellé de la Réserve.
#  type : e estran et reposoirs, l vue sur le large, a observatoire ou point aménagé (classement de la carte, d'après
#         les textes de la Réserve) ;
#  anse : y anse d'Yffiniac, m anse de Morieux (avec la pointe des Guettes, comme les équipes du comptage), '' poste hors
#         des deux secteurs comptés. Le Légué est inclus dans le secteur d'Yffiniac (confirmé par A. Ponsero, 04/12/2026) ;
#         le reste du rattachement a été fait sur la carte.
POSTES = {
    'Pisseoison': ('Pisseoison', 'e', 'y'), 'la cage': ('La Cage', 'e', 'y'), 'Bourienne': ('Bourienne', 'e', 'y'),
    "l'hôtellerie": ("L'Hôtellerie", 'a', 'y'), 'la ville aux oies': ('La Ville aux Oies', 'a', 'y'),
    'Fronteven': ('Fronteven', 'a', 'y'),
    'Guette': ('Guette', 'l', 'm'), 'Bon-Abri': ('Bon-Abri', 'e', 'm'), 'Dunes de Bon-Abri': ('Dunes de Bon-Abri', 'a', 'm'),
    'La Grandville': ('La Grandville', 'e', 'm'), 'St Maurice': ('Saint-Maurice', 'e', 'm'), 'Beliard': ('Beliard', 'l', 'm'),
    'Le Légué': ('Le Légué', 'e', 'y'), 'Pointe du Roselier': ('Pointe du Roselier', 'l', ''),
    'La Cottentin': ('La Cotentin', 'l', ''),
}


def lire(chemin):
    with open(chemin, encoding='utf-8') as f:
        return f.read()


def vecteur_r(bloc, nom):
    """Contenu de « nom=c(...) » dans un appel R, parenthèses équilibrées."""
    s = bloc[bloc.index(nom + '=c(') + len(nom) + 3:]
    prof, i = 1, 0
    while prof:
        prof += {'(': 1, ')': -1}.get(s[i], 0)
        i += 1
    return s[:i - 1]


def sites(depot):
    rmd = lire(os.path.join(depot, 'ornitho-SitesObs.Rmd'))
    bloc = rmd[rmd.index('ptObs<-data.frame('):rmd.index('icons <-')]
    nombres = lambda n: [float(x) for x in re.findall(r'-?\d+\.\d+', vecteur_r(bloc, n))]
    textes = lambda n: re.findall(r'"((?:[^"\\]|\\.)*)"', vecteur_r(bloc, n))
    lon, lat = nombres('long'), nombres('lat')
    nom = [re.sub('<[^>]+>', '', x).strip() for x in textes('nom')]
    txt = textes('txt')
    if not (len(lon) == len(lat) == len(nom) == len(txt) == 15):
        sys.exit(f'Postes : 15 attendus, lus {len(lon)} longitudes, {len(lat)} latitudes, {len(nom)} noms, {len(txt)} textes')
    inconnus = [n for n in nom if n not in POSTES]
    if inconnus:
        sys.exit(f'Postes inconnus (à ajouter à POSTES) : {inconnus}')
    out = []
    for x, y, n, t in zip(lon, lat, nom, txt):
        t = re.sub(r'\s+\.\)', ')', t)
        t = re.sub(r'\s+\.$', '.', t)
        t = re.sub(r' \.,', ',', t)
        t = re.sub(r'\s{2,}', ' ', t).replace('.)', ')').strip()
        nn, k, anse = POSTES[n]
        out.append({'nom': nn, 'k': k, 'anse': anse, 'lon': x, 'lat': y, 'texte': t})
    return out


def widgets(html):
    return [json.loads(m.group(1)) for m in re.finditer(r'<script type="application/json" data-for="[^"]+">(.*?)</script>', html, re.S)]


def mois(depot):
    """Tableau complet des relevés : le widget dont les colonnes sont espèce, année, mois, jour, type, effectifs."""
    for w in widgets(lire(os.path.join(depot, 'docs', 'ornitho-tableau-data.html'))):
        x = w.get('x', {})
        cols = [re.sub('<[^>]+>', '', c).strip() for c in re.findall(r'<th[^>]*>(.*?)</th>', x.get('container', ''), re.S)]
        if 'type de relevé' in cols and x.get('data'):
            D, i = x['data'], {c: cols.index(c) for c in cols}
            lignes = list(zip(*D))
            break
    else:
        sys.exit('Tableau complet des relevés introuvable dans ornitho-tableau-data.html')
    rn = [l for l in lignes if l[i['type de relevé']] in COMPLETS and int(l[i['année']]) >= DEPUIS]
    if len(rn) < 2000:
        sys.exit(f'Comptages Réserve depuis {DEPUIS} : {len(rn)} lignes seulement, lecture suspecte')
    dates = collections.defaultdict(set)
    obs = collections.defaultdict(lambda: collections.defaultdict(dict))
    for l in rn:
        m, cle = int(l[i['mois']]), (l[i['année']], l[i['jour']])
        dates[m].add(cle)
        if LARIDES.match(l[i['espèce']]):
            continue
        sp = obs[l[i['espèce']]][m]
        sp[cle] = sp.get(cle, 0) + int(float(l[i['effectifs']]))
    nd = [len(dates[m]) for m in range(1, 13)]
    especes = []
    for sp, mm in obs.items():
        f = [round(100 * len(mm.get(m, {})) / nd[m - 1]) if nd[m - 1] else 0 for m in range(1, 13)]
        med = [round(statistics.median(mm[m].values())) if mm.get(m) else 0 for m in range(1, 13)]
        if max(f) >= 25:
            especes.append([sp, f, med])
    especes.sort(key=lambda e: -sum(e[1]))
    annees = sorted({int(l[i['année']]) for l in rn})
    return {'depuis': annees[0], 'jusque': annees[-1], 'comptages': nd, 'especes': especes}


def dernier(depot):
    """Dernier comptage par anse : le tableau HTML du bilan dont l'en-tête porte Yffiniac et Morieux."""
    h = lire(os.path.join(depot, 'docs', 'ornitho-bilan.html'))
    m = re.search(r'(\d{2})-(\d{2})-(\d{4})\s*:\s*Eff\. total de\s*(\d+)', h)
    if not m:
        sys.exit('Date et effectif total du dernier comptage introuvables dans ornitho-bilan.html')
    jour = date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
    for t in re.findall(r'<table.*?</table>', h, re.S):
        lignes = [[re.sub('<[^>]+>', '', c).strip() for c in re.findall(r'<t[hd][^>]*>(.*?)</t[hd]>', r, re.S)]
                  for r in re.findall(r'<tr.*?</tr>', t, re.S)]
        if lignes and 'Yffiniac' in lignes[0] and 'Morieux' in lignes[0]:
            e = lignes[0]
            iy, im, ie = e.index('Yffiniac'), e.index('Morieux'), e.index('effectif')
            n = lambda s: int(s) if s.isdigit() else 0
            especes = [[l[0], n(l[ie]), n(l[iy]), n(l[im])] for l in lignes[1:] if len(l) == len(e)]
            if not especes:
                sys.exit('Tableau du dernier comptage par anse vide')
            return {'date': jour, 'total': int(m.group(4)), 'especes': especes}
    sys.exit('Tableau du dernier comptage par anse (colonnes Yffiniac, Morieux) introuvable dans ornitho-bilan.html')


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    depot = sys.argv[1]
    donnees = {'source': SOURCE, 'depot': 'https://github.com/rnnbaiestbrieuc/RserenaSQL',
               'sites': sites(depot), 'mois': mois(depot), 'dernier': dernier(depot)}
    texte = json.dumps(donnees, ensure_ascii=False, separators=(',', ':'))
    with open(SORTIE, 'w', encoding='utf-8') as f:
        f.write(texte)
    d = donnees['dernier']
    print(f"{len(donnees['sites'])} postes, {len(donnees['mois']['especes'])} espèces suivies depuis {donnees['mois']['depuis']}, "
          f"dernier comptage le {d['date']} ({d['total']} oiseaux, {len(d['especes'])} espèces) -> {SORTIE}")


if __name__ == '__main__':
    main()
