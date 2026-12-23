#!/usr/bin/env python3
"""Sorties oiseaux de la côte nord de la Bretagne : où aller, pour quoi faire, et ce qu'on y signale mois par mois.

    python3 relais/sorties_oiseaux.py        (écrit socle/sorties-oiseaux.json ; demande shapely)

Trois choses dans le fichier :
- « sorties » : la liste ci-dessous, écrite à la main (lieu, activité, mois, conseils). Positions : BD TOPO de l'IGN et carte de
  la Réserve naturelle. Sources des conseils : Réserve naturelle de la baie de Saint-Brieuc (« Où voir les oiseaux »), station
  LPO de l'Île-Grande (programme 2026), Grand Site cap d'Erquy-cap Fréhel, avis du conseil scientifique du patrimoine naturel
  sur les falaises de Plouha (2023), Faune-Bretagne.
- « vus » : pour chaque lieu et chaque mois, les espèces les plus signalées alentour, toutes années confondues (GBIF : Faune
  France, eBird, INPN, iNaturalist…). Des signalements, pas des comptages : un lieu très visité en a plus. Les oiseaux de tous
  les jardins sont écartés.
- « zones » : réserves naturelles et zones de protection spéciale de la côte (INPN), simplifiées à une cinquantaine de mètres."""
import json, os, time, urllib.parse, urllib.request
from shapely.geometry import MultiPolygon, mapping, shape

DEPOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# activité : affut (marée haute), vasiere (marée basse), falaise, large, aube, crepuscule, eau (étangs), bateau
S = [
 dict(id='cage', nom='La Cage, anse d\'Yffiniac', a='affut', c=[-2.70329, 48.51345], r=1.6, m=[8, 9, 10, 11, 12, 1, 2, 3, 4], quoi='Le grand dortoir des limicoles à marée haute : bécasseaux, barges rousses, courlis, huîtriers pies y attendent que la mer redescende. Un faucon pèlerin chasse souvent derrière eux.', regle='Reste sur le sentier : un envol à marée haute les épuise pour rien.'),
 dict(id='pisseoison', nom='Pisse-Oison, fond de l\'anse', a='affut', c=[-2.67977, 48.50261], r=1.5, m=[10, 11, 12, 1, 2, 3], quoi='Deux heures avant la pleine mer, canards et bernaches remontent avec le flot par les filières, presque à tes pieds.', regle='Jumelles, et sans bouger : ce sont eux qui s\'approchent.'),
 dict(id='maurice', nom='Saint-Maurice, anse de Morieux', a='affut', c=[-2.63068, 48.52699], r=1.5, m=[8, 9, 10, 11, 12, 1, 2, 3, 4], quoi='Un reposoir tout près du sentier : moins d\'oiseaux qu\'à Yffiniac, mais plus variés, et de plus près.', regle='Ne descends pas sur la plage quand ils sont posés.'),
 dict(id='grandville', nom='La Grandville', a='crepuscule', c=[-2.63991, 48.52344], r=1.5, m=[8, 9, 10, 11, 12, 1, 2], quoi='À la tombée du jour, des milliers de mouettes et de goélands arrivent au dortoir ; des sternes et des mouettes mélanocéphales parmi eux.', regle='Installe-toi une heure avant la nuit.'),
 dict(id='hotellerie', nom='Observatoire de l\'Hôtellerie', a='vasiere', c=[-2.677547, 48.512244], r=1.4, m=[8, 9, 10, 11, 12, 1, 2, 3, 4], quoi='À marée basse, les oiseaux se nourrissent le long de la filière : on les voit piquer, sonder, filtrer la vase. Un martin-pêcheur passe parfois.', regle='L\'observatoire est sur place ; parle bas.'),
 dict(id='roselier', nom='Pointe du Roselier', a='large', c=[-2.71414, 48.55514], r=2.5, m=[7, 8, 9, 10, 11, 12, 1, 2], quoi='Le balcon sur la mer : radeaux de puffins des Baléares dès juillet, labbes et sternes en fin d\'été, puis macreuses, guillemots et pingouins à partir d\'octobre.', regle='Longue-vue utile ; mer calme, soleil dans le dos.'),
 dict(id='cotentin', nom='La Cotentin, Planguenoual', a='large', c=[-2.59912, 48.55718], r=2.2, m=[7, 8, 9, 10, 11, 12, 1, 2], quoi='À marée haute, grèbes, plongeons, macreuses et eiders se rapprochent du bord. En octobre, passages de petits oiseaux au lever du jour.', regle='Viens dans l\'heure qui entoure la pleine mer.'),
 dict(id='erquy', nom='Cap d\'Erquy', a='large', c=[-2.4891, 48.64534], r=2.5, m=[9, 10, 11, 12, 1, 2, 3], quoi='Fous de Bassan au large, plongeons et grèbes entre les roches ; la lande derrière toi abrite la fauvette pitchou.', regle='Reste sur les sentiers balisés du Grand Site.'),
 dict(id='frehel', nom='Cap Fréhel, la Fauconnière', a='falaise', c=[-2.3139, 48.6866], r=2.2, m=[4, 5, 6, 7], quoi='La plus grande colonie de guillemots du pays, avec les pingouins torda, les cormorans huppés et les goélands, serrés sur le rocher en face du sentier. Au début de l\'été, les jeunes sautent de la falaise à la tombée de la nuit.', regle='Du sentier, sans s\'approcher du bord : la réserve est fermée.'),
 dict(id='landes', nom='Landes du cap Fréhel', a='crepuscule', c=[-2.3243, 48.67196], r=2, m=[5, 6, 7], quoi='Au crépuscule, l\'engoulevent ronronne dans la lande ; il se pose parfois sur le chemin encore tiède.', regle='Ne quitte pas le chemin : il niche par terre. Pas de lampe sur lui.'),
 dict(id='plouha', nom='Falaises de Plouha', a='falaise', c=[-2.88325, 48.69002], r=2.2, m=[2, 3, 4, 5, 6, 7], quoi='Fulmars en vol raide au ras de la paroi, cormorans huppés ; le faucon pèlerin et le grand corbeau y nichent aussi.', regle='Du sentier des douaniers seulement : quelques couples, vite dérangés.'),
 dict(id='talbert', nom='Sillon de Talbert', a='affut', c=[-3.0905, 48.8688], r=2.4, m=[8, 9, 10, 11, 12, 1, 2, 3], quoi='Trois kilomètres de galets dans la mer : bernaches, courlis, tournepierres et bécasseaux se serrent sur ce qui reste à marée haute.', regle='De fin mars à juillet, sternes et gravelots pondent sur les galets : reste sur le chemin.'),
 dict(id='plougrescant', nom='Pointe du Château, Plougrescant', a='large', c=[-3.22477, 48.86956], r=2.5, m=[9, 10, 11], quoi='D\'octobre à mi-novembre, les oiseaux de mer défilent par milliers au ras de la côte : puffins, guillemots, pingouins, mouettes.', regle='Le matin, de préférence après un coup de vent d\'ouest ou de nord-ouest.'),
 dict(id='septiles', nom='Les Sept-Îles, en bateau', a='bateau', c=[-3.46025, 48.81868], r=0, vue=[-3.436, 48.9], rv=6, m=[4, 5, 6, 7, 8, 9], quoi='Des milliers de couples de fous de Bassan blanchissent l\'île Rouzic ; phoques gris, et jusqu\'à mi-juillet les macareux, pingouins et guillemots.', regle='Départ de la gare maritime de Trestraou, à Perros-Guirec ; sorties guidées par la LPO, à réserver.'),
 dict(id='linkin', nom='Le bassin du Linkin, Perros-Guirec', a='vasiere', c=[-3.4405, 48.80502], r=1.8, m=[10, 11, 12, 1, 2], quoi='Les bernaches reviennent de Sibérie fin octobre et passent l\'hiver ici, en pleine ville.', regle='Du quai, sans descendre sur la vase.'),
 dict(id='begarforn', nom='Beg ar Forn, baie de Lannion', a='large', c=[-3.58416, 48.69102], r=3, m=[10, 11, 12, 1, 2, 3], quoi='Un promontoire haut perché : grèbes, plongeons et macreuses en contrebas, fous de Bassan au large.', regle='Longue-vue utile.'),
 dict(id='lancieux', nom='Baies de Lancieux et de Beaussais', a='affut', c=[-2.17912, 48.57743], r=2.6, m=[10, 11, 12, 1, 2, 3], quoi='Deux petites baies de sable et de prés salés : bernaches, tadornes, courlis et bécasseaux, loin du monde.', regle='Le sentier côtier longe les prés salés.'),
 dict(id='lorge', nom='Forêt de Lorge', a='aube', c=[-2.83355, 48.35619], r=4, m=[2, 3, 4, 5, 6], quoi='À l\'aube, avant les feuilles : tambour des pics, sittelles, grives, pinsons. En avril et mai, tout chante à la fois.', regle='Arrive avant le jour ; une demi-heure sans parler vaut deux heures de marche.'),
 dict(id='gouet', nom='Vallée du Gouët, Saint-Barthélemy', a='aube', c=[-2.8301, 48.5012], r=2.2, m=[3, 4, 5, 6], quoi='La vallée boisée aux portes de Saint-Brieuc : chants d\'aube dans les hêtres, martin-pêcheur et bergeronnette des ruisseaux au bord de l\'eau.', regle='Une sortie d\'avant le travail : une heure suffit.'),
 dict(id='bosmeleac', nom='Étang de Bosméléac', a='eau', c=[-2.91682, 48.30918], r=2.5, m=[10, 11, 12, 1, 2, 3], quoi='En hiver, canards, foulques et grèbes huppés sur l\'eau ; en mars, la parade des grèbes, face à face.', regle='Approche doucement : au moindre bruit, ils gagnent l\'autre rive.'),
]
UA = {'User-Agent': 'cartes (github.com/maieulgruget/cartes)'}
JARDINS = {'Merle noir', 'Rougegorge familier', 'Moineau domestique', 'Pie bavarde', 'Corneille noire', 'Pigeon ramier', 'Étourneau sansonnet', 'Mésange bleue', 'Mésange charbonnière', 'Troglodyte mignon', 'Accenteur mouchet', 'Tourterelle turque', 'Goéland argenté', 'Pigeon biset', 'Choucas des tours', 'Hirondelle rustique', 'Chardonneret élégant', 'Verdier d\'Europe'}
# En mer et sur l'estran, les oiseaux des bois d'à côté ne disent rien de la sortie.
DES_BOIS = {'Pouillot véloce', 'Pouillot fitis', 'Fauvette à tête noire', 'Fauvette des jardins', 'Fauvette grisette', 'Pinson des arbres', 'Pinson du nord', 'Geai des chênes', 'Grive musicienne', 'Grive draine', 'Grive mauvis', 'Roitelet huppé', 'Roitelet à triple bandeau', 'Sittelle torchepot', 'Buse variable', 'Hypolaïs polyglotte', 'Martinet noir', 'Bergeronnette grise', 'Bouscarle de Cetti', 'Pic épeiche', 'Pic vert', 'Pic épeichette', 'Mésange à longue queue', 'Mésange huppée', 'Mésange nonnette', 'Mésange noire', 'Bouvreuil pivoine', 'Hirondelle de fenêtre', 'Coucou gris', 'Grimpereau des jardins', 'Faisan de Colchide', 'Serin cini', 'Tarin des aulnes', 'Faucon crécerelle', 'Chouette hulotte', 'Phragmite des joncs', 'Rousserolle effarvatte', 'Gobemouche noir', 'Rougequeue noir', 'Bruant zizi', 'Pigeon colombin', 'Tourterelle des bois', 'Loriot d\'Europe', 'Corbeau freux', 'Canard mandarin'}
BANALS = {'Moineau domestique', 'Pie bavarde', 'Corneille noire', 'Pigeon ramier', 'Tourterelle turque', 'Pigeon biset', 'Goéland argenté', 'Étourneau sansonnet', 'Choucas des tours'}


def lire(u, essais=4):
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60) as r: return json.load(r)
        except Exception as e:
            if k == essais - 1: raise
            time.sleep(3 + 4 * k)


NOMS = {}
def nom(cle):
    if cle not in NOMS:
        L = [r for r in lire(f'https://api.gbif.org/v1/species/{cle}/vernacularNames?limit=200')['results'] if r.get('language') == 'fra']
        L.sort(key=lambda r: {'TAXREF': 0, 'EUNIS Biodiversity Database': 1}.get(r.get('source'), 2)); n = (L[0]['vernacularName'].split(',')[0].strip() if L else ''); NOMS[cle] = n[:1].upper() + n[1:]
    return NOMS[cle]


def vus(s):
    import math
    (x, y), r = (s.get('vue') or s['c']), s.get('rv') or s['r']; dy, dx = r / 111.2, r / (111.2 * math.cos(math.radians(y))); ecartes = BANALS if s['a'] in ('aube', 'eau') else JARDINS if s['id'] == 'landes' else JARDINS | DES_BOIS; out = {}
    for m in range(1, 13):
        j = lire('https://api.gbif.org/v1/occurrence/search?' + urllib.parse.urlencode(dict(taxonKey=212, month=m, decimalLatitude=f'{y - dy:.4f},{y + dy:.4f}', decimalLongitude=f'{x - dx:.4f},{x + dx:.4f}', occurrenceStatus='PRESENT', limit=0, facet='speciesKey', facetLimit=80)))
        l = [(nom(c['name']), c['count']) for c in (j['facets'] or [{'counts': []}])[0]['counts']]; l = [[n, k] for n, k in l if n and n not in ecartes and k >= 2][:9]
        if l: out[m] = l
    return out


def zones():
    out = []
    for t, k in (('patrinat_rnn:rnn', 'rnn'), ('patrinat_zps:zps', 'zps')):
        for f in lire('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + t + '&OUTPUTFORMAT=application/json&SRSNAME=CRS:84&BBOX=-4.2,48.2,-1.4,49.0,CRS:84&COUNT=60')['features']:
            p = f['properties']; n = next((str(v) for c, v in p.items() if 'nom' in c.lower() and v), '')
            g = shape(f['geometry']).buffer(0).simplify(0.0006)
            if g.geom_type == 'MultiPolygon': g = MultiPolygon([a for a in g.geoms if a.area > 2e-5] or [max(g.geoms, key=lambda a: a.area)])   # sans les miettes d'estuaire
            if k == 'rnn' and not (g.bounds[0] > -4 and g.bounds[1] > 48.45): continue
            arr = lambda c: [round(c[0], 4), round(c[1], 4)] if isinstance(c[0], (int, float)) else [arr(x) for x in c]
            m = mapping(g); out.append({'type': 'Feature', 'properties': {'k': k, 'nom': n}, 'geometry': {'type': m['type'], 'coordinates': arr(m['coordinates'])}})
    return {'type': 'FeatureCollection', 'features': out}


if __name__ == '__main__':
    import datetime
    for s in S: s['vus'] = vus(s); print(s['nom'], {m: [n for n, _ in l[:3]] for m, l in s['vus'].items() if m in (1, 5, 10)}, flush=True)
    for s in S: s.pop('vue', None); s.pop('rv', None); s.pop('r', None)
    z = zones(); print([f['properties'] for f in z['features']])
    p = os.path.join(DEPOT, 'socle', 'sorties-oiseaux.json'); json.dump({'date': datetime.date.today().isoformat(), 'source': 'GBIF (signalements toutes années) ; INPN (zones protégées) ; Réserve naturelle de la baie de Saint-Brieuc, LPO', 'sorties': S, 'zones': z}, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(os.path.getsize(p) // 1024, 'ko')
