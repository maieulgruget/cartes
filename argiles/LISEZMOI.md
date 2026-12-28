# La terre craque

Carte (décembre 2026) du retrait-gonflement des argiles dans les Alpes-Maritimes. Page autonome, sans fond de carte en ligne, deux vues :

- **Zones** (à l'ouverture) : l'état des lieux du département ou d'une commune. Carte d'exposition de 2026 à plat, maisons, bâtiments publics. Une fiche dit ce qui est exposé, pourquoi les maisons se fissurent, et ce que la commune peut en faire : terrains à bâtir, quartiers à prévenir, bâtiments à surveiller, voirie, catastrophe naturelle.
- **Sécheresse** : l'argile mois par mois, d'août 1958 à novembre 2026. Mouillée, elle est bleu-gris et lisse ; sèche, ocre et fendue. En rouge, les communes reconnues en catastrophe naturelle.

Toucher une commune ouvre sa fiche. Toucher un endroit ou un bâtiment donne son exposition. L'adresse garde la commune : elle se partage.
Adresses : `?commune=Biot`, `?vue=secheresse`, `?t=2003-09`, `?ici=43.628,7.095&z=70` (latitude, longitude, zoom ; `vers` à la place de `ici` pour centrer sans épingle).

## Fichiers

| Fichier | Contenu | Source (Licence Ouverte 2.0) |
|---|---|---|
| `donnees/niveaux.png` | exposition 2020 + 4 × 2026 + 16 × département, le tout × 8 ; cases de 29 m | BRGM et Géorisques, par les tuiles de data.gouv.fr |
| `donnees/eau.bin` | indice d'humidité du sol × 200, un octet, mois × 18 × 16 mailles de 8 km | Météo-France, SIM mensuelle |
| `donnees/communes.json` | contours simplifiés ; `m` maisons, `f` et `y` en exposition forte et moyenne (2020, 2026), `s` surfaces par niveau, `e` mailles d'humidité et leur poids, `a` sécheresses reconnues ; `b` bâtiments publics et leur niveau, `r` km de routes par niveau, `q` quartiers (maisons, dont forte, dont moyenne) | IGN Admin Express et BD TOPO, base Gaspar |
| `donnees/maisons.bin` | position de chaque maison, deux entiers de 16 bits | IGN BD TOPO |
| `donnees/routes.bin`, `donnees/lieux.json` | routes d'importance 1 à 4, lieux-dits et quartiers ; chargés quand on regarde une commune | IGN BD TOPO |
| `donnees/relief.webp` | relief ombré | IGN RGE ALTI |

`python3 -B ../relais/argiles.py prendre DOSSIER` télécharge tout (environ 550 Mo), `faire DOSSIER` écrit les fichiers. `sol.js` dessine le sol (WebGL 2), `carte.js` fait le reste.

## Contrôles

- La couche en ligne de Géorisques donne la même chose que les tuiles de 2026 sur 99,9 % du département.
- Les 163 communes sont interrogées une par une dans Gaspar, et le nombre d'arrêtés reçus est comparé au total annoncé. Deux arrêtés « sécheresse » de quelques jours sont écartés : sans doute une erreur de libellé.

## Ce que ça donne

| | carte de 2020 | carte de 2026 |
|---|---|---|
| territoire en exposition forte | 495 km², 11,5 % | 739 km², 17,2 % |
| en exposition moyenne | 2 136 km², 49,7 % | 1 883 km², 43,8 % |
| maisons en exposition forte | 36 611, 27 % | 55 540, 42 % |

Mois par an sous 40 % d'eau, zones argileuses : 1,9 de 1961 à 1990 ; 3,7 depuis 2016. Le plus bas : septembre 2003, 11 %.

## Limites

- **Les craquelures sont un dessin** : largeur selon la sécheresse et le niveau, tracé inventé.
- La carte d'exposition part de cartes géologiques au 1:50 000 et des sinistres indemnisés. Elle parle d'un secteur, pas d'une maison. Le zoom s'arrête là.
- L'humidité est calculée par un modèle, sur 8 km, avec la végétation réelle. La commission catastrophe naturelle utilise un autre indice, le SWI « uniforme » : ne pas en déduire si une commune sera reconnue.
- Le nombre de communes reconnues dépend des demandes des mairies et de critères qui ont changé. Il ne mesure pas la gravité d'une année.
- À l'échelle d'une commune, l'eau du sol vient de une à quelques mailles de 8 km, partagées avec les voisines.
- Maison : bâtiment résidentiel d'un seul logement dans la BD TOPO. Ordre de grandeur.
- Quartier : chaque maison compte pour le lieu-dit le plus proche dans sa commune. Ce n'est pas une limite officielle.
- Bâtiments : écoles, mairies, santé et accueil, secours et police, publics ou privés, placés sur la zone de leur centre. Une école maternelle et une école élémentaire voisines comptent pour deux.
- Routes et rues : tronçons revêtus et non privés de la BD TOPO, quel que soit leur gestionnaire.
- Les règles citées (étude de sol, attestation, délais, aide de l'État) ont été lues en décembre 2026. Les liens sont dans la page.
