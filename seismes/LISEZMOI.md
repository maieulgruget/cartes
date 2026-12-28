# Secousses

Carte (décembre 2026) en trois vues, sur de vraies données. Page autonome, sans fond de carte en ligne. Le pays est dessiné par des lignes que le sol soulève.

- **En direct** : la page lit elle-même 64 sismomètres, avec une minute de retard, et le catalogue des séismes chaque minute. Un bandeau s'affiche quand un séisme de moins de deux heures est publié. Chaque séisme récent peut être relu : ses tracés sont téléchargés à la demande.
- **Un séisme** : La Laigne, 16 juin 2023, 18 h 38, sur 254 sismomètres. En temps réel (cinq minutes) ou cinq fois plus vite.
- **Depuis 1980** : 31 972 séismes de magnitude 2 et plus, un par un, ou en **zones** (carte de chaleur). Toucher la carte compte ceux qui sont à moins de 50 km.

Les trois vues se zooment : deux doigts, molette, boutons. Les villes et un contour plus fin arrivent en approchant.

Chaque triangle est un sismomètre. En toucher un montre ce qu'il écrit, et une jauge dit si on peut le sentir. Pour un séisme, six sismomètres sont montrés l'un sous l'autre ; tous les tracés ensemble sont dans un volet.

Adresses : `?t=160` (La Laigne, secondes après la rupture), `?vue=histoire&t=2003`, `?vue=zones`.

## Le code

| Fichier | Rôle |
|---|---|
| `carte.js` | les trois vues, l'horloge, les textes |
| `relief.js` | le pays en lignes : découpe des terres, poids des cinq sismomètres voisins (Franke et Little), couleurs |
| `direct.js` | lecture en continu, filtres, séismes récents, relecture d'un séisme |
| `mseed.js` | lecture du format miniSEED, Steim 1 et 2 |

## Données

| Fichier | Contenu | Source |
|---|---|---|
| `secousse.json` | stations : nom, position, distance, vitesse maximale du sol (µm/s) | Epos-France, réseaux FR, RA, RD, G, CC BY 4.0 |
| `amplitudes.bin` | une ligne de 1 200 octets par station, un quart de seconde par octet, logarithme de 0,01 à 10 000 µm/s | id. |
| `traces.bin` | minimum et maximum du tracé par quart de seconde, racine signée du rapport au maximum | id. |
| `catalogue.bin` | dix octets par séisme : jour, minute, latitude, longitude, magnitude, profondeur | BCSF-Rénass, à citer |
| `cotes.json` | côtes et frontières | Natural Earth, domaine public |
| `villes.json`, `france.json` | noms (la ville la plus peuplée par secteur de 9 km) et contour, chargés quand on zoome | IGN Admin Express, Licence Ouverte 2.0 |
| `direct.json` | 159 stations qui émettaient le 28 décembre 2026 ; `p` : les 64 du direct | Epos-France, réseaux FR, RD, G, MT |

`../relais/seismes.py prendre DOSSIER` télécharge tout (`ws.resif.fr`, `api.franceseisme.fr`, sans clé, une trentaine de Mo), `faire DOSSIER` écrit les fichiers.
Pour un autre séisme : changer `SEISME`, `DE`, `A`, relire les vitesses, réécrire les phrases (`PHR`, dans `carte.js`).

## Méthode

- Mouvement vertical. Les accéléromètres (réseau RA) sont intégrés en vitesse. Filtre de 0,8 à 9 Hz. Sensibilité globale de l'instrument, sans correction fine de sa réponse.
- **Onde rapide** : premières arrivées repérées sur 225 stations. De 20 à 150 km : 6,33 km/s. De 250 à 700 km : 7,96 km/s, soit l'onde réfractée sous la croûte ;
  écart médian à la droite d'une demi-seconde. Les deux droites se croisent vers 140 km.
- **Onde forte** : heure de la plus forte secousse de chaque station, 3,17 km/s, écart médian de 4 s.
- Six capteurs écartés : cinq sont en hauteur dans des bâtiments (hôtel de ville de Grenoble, tour Ophite à Lourdes), un a un étalonnage douteux (La Bastide-des-Jourdans).

- **Entre les capteurs** : chaque point suit ses cinq voisins, recalés sur l'heure où les deux ondes passent chez lui. La hauteur est logarithmique, bruit de fond retiré.

## Le direct

- Services publics d'Epos-France (`ws.resif.fr`) et du BCSF-Rénass (`api.franceseisme.fr`), lisibles depuis une page web, sans clé.
- Mouvement vertical, filtre de 0,1 à 0,9 Hz : on y voit la houle, pas les petits séismes, qui vibrent plus vite. Entre deux stations, distantes de 77 km environ, la surface est une moyenne des voisines, pas une mesure.
- Une requête toutes les neuf secondes, seulement pour ce qui manque : un demi-mégaoctet par minute. Pause après trois minutes sans geste, ou quand la page est cachée.
- Quand le réseau se tait (vu le 28 décembre 2026, plus de deux heures), la page interroge quatre stations sur les douze dernières heures, trouve les dernières minutes reçues et les rejoue. L'heure affichée est alors celle de l'enregistrement.
- Relecture d'un séisme récent : filtre de 1 à 9 Hz, 34 stations au plus, dans un rayon qui dépend de la magnitude. « L'ont écrit » : maximum au moins cinq fois au-dessus du bruit. Vitesses moyennes, 6 et 3,5 km/s, non ajustées.
- `../relais/seismes.py direct` refait `direct.json` : à relancer si trop de stations se taisent.
- Ce n'est pas une alerte : le séisme s'affiche après sa publication, et rien ne prévient quand la page est fermée.

Contrôles : 3 475 blocs miniSEED lus à l'identique d'ObsPy ; filtres égaux à ceux de SciPy à un millionième près.

## Les zones

- Couleur : nombre de séismes par an à moins de 50 km, noyau gaussien de 22 km ramené à cette surface. Répliques comprises. Hors de France, rien n'est coloré : le catalogue y est moins complet.
- **Mines retirées** : profondeur de 3 km au plus, à moins de 30 km de 49,15 / 6,75 (bassin houiller de Lorraine et de Sarre, 819 secousses) ou de 18 km de 43,45 / 5,5 (Gardanne, 401). À Gardanne, 6 % tombent le week-end, contre 29 % attendus. Après 2010, il en reste six en tout.
- **Effet des capteurs**, depuis 2015, sur 102 secteurs de 60 km de rayon : 1,1 petit séisme (2 à 2,4) pour un moyen (2,5 et plus) s'il y a moins de trois sismomètres, 2 au-delà. C'est un indice, pas une preuve : on installe aussi les appareils là où ça bouge.
- **Effet de l'époque** : 254 petits par an dans les années 1980, 885 de 2000 à 2005, 175 depuis 2020. Ceux de 3 et plus baissent sans ce saut : 71, 42, 21. Leur baisse vient sans doute aussi du calcul des magnitudes. Comparer les régions, pas les époques.
- **La géographie, elle, tient** : cartes des 2 et plus et des 3 et plus, corrélation de rang 0,94 ; première et seconde moitié du catalogue (3 et plus), 0,89.
- Étoiles : six grands séismes d'avant les appareils, cités par le rapport du Sénat de 2010, posés à la ville la plus souvent nommée. Un catalogue complet des siècles passés existe : FCAT-17 (Manchuel et coll., 2018, CC BY 4.0), de 463 à 2009. Il n'est pas encore branché.

`../relais/seismes.py controles DOSSIER` recalcule les mines, les époques et l'effet des capteurs.

## Ce que l'on sent

La jauge va de 0,1 µm/s à 30 cm/s, en échelle logarithmique. « On le sent » commence à 1 mm/s et « dégâts » à 5 cm/s, d'après l'échelle ShakeMap de l'USGS (secousse faible vers 0,13 cm/s, dégâts très légers vers 4,6 cm/s). Ces seuils valent pour la vitesse horizontale maximale ; ici, c'est la vitesse verticale : un ordre de grandeur.

## Deux constats, et ce qui les appuie

- **Grenoble** : 3 à 7 fois la vitesse mesurée au Musée Dauphinois, seul site au rocher de la ville
  ([fiche de la station OGMU](https://medihal.archives-ouvertes.fr/hal-02959816)). L'amplification par les sédiments de la vallée est bien documentée.
- **La Corse** : l'onde forte y manque presque. La mer Ligure est connue pour l'arrêter
  ([Shapiro et al., 1996](https://www.isterre.fr/IMG/pdf/NS-LIGURE-PEPI-1996.pdf)).

## Limites

- Magnitudes locales (MLv) : 5,3 pour La Laigne, contre 4,9 en magnitude de moment. Les dessins et les comptes utilisent la magnitude arrondie au dixième.
- Le service du catalogue commence en 1980. Le réseau s'est densifié depuis : les petits séismes anciens manquent en partie. Ne pas comparer leur nombre d'une époque à l'autre.
- Le catalogue déborde sur les pays voisins, où il est moins complet. Tirs de carrière, explosions et séismes provoqués sont retirés d'après leur étiquette.
