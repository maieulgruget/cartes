# Fabriquer la maquette du Capitou

Les scripts qui ont servi à construire `capitou/`, du téléchargement des données à la page. Ils sont écrits pour ce quartier : les
traiter comme une méthode à reprendre, pas comme un outil prêt pour une autre commune.

    pip install numpy scipy opencv-python shapely pyproj rectpack mapbox-earcut scikit-learn matplotlib pillow
    python3 relais/capitou/faire.py DOSSIER

`DOSSIER` est hors du dépôt : les photos et les calculs y prennent environ 1,5 Go. Compter une demi-heure sur un ordinateur ordinaire, selon la connexion. À la
fin, les fichiers sont copiés dans `capitou/donnees/`. Rien n'est envoyé : les scripts téléchargent seulement des données ouvertes chez
l'IGN, la Région Sud et Panoramax.

## Corriger

- **Une façade** : sa ligne dans `releve.txt`, puis `python3 relais/capitou/faire.py DOSSIER export`.
- **Un objet** : sa ligne dans `mobilier_releve.txt`, puis `python3 relais/capitou/faire.py DOSSIER mobilier export`.
- **Trouver la position d'un objet** : `pointe.py` montre l'endroit dans quatre photos graduées ; on lit la colonne et le pied de l'objet,
  et le script donne le croisement des rayons et leur désaccord.
- **Refaire le relevé des potelets** : `potelets.py`, puis reporter les bons dans `mobilier_releve.txt`. Essayé ici, il retrouve 62 des
  90 potelets, à 8 cm près en médiane, et propose 99 autres piquets (troncs, poteaux, pieds de parasol) : les planches qu'il écrit dans
  `controle/` servent à trier.
- **Une bordure de trottoir** : autour de la place, les polygones en tête de `sol.py`, puis les étapes `sol mobilier sols export`.
- **De l'herbe prise pour de l'enrobé, ou l'inverse** : ajouter un exemple bien placé dans `EX`, en tête de `classes.py`, puis les étapes
  `classes sol mobilier sols export`. `controle/classes.jpg` montre le résultat sur la photo.

## Les étapes

| Étape | Ce qu'elle fait |
| --- | --- |
| `prendre`, `relief`, `thr`, `couverture`, `photos` | télécharger |
| `murs`, `bati` | murs ramenés sous leurs toits, toits et cheminées lus dans `toits_lidar.json.gz` |
| `calage` | reprendre le calage des photos de rue, gardé dans `calage.json.gz` |
| `facades`, `hd`, `textures`, `rendre` | redresser et fondre les photos de façades, juger leur qualité, lire la teinte des enduits |
| `solphoto` | mosaïque du sol, vu par les photos de rue |
| `toits`, `ombre`, `classes` | ce qui vient de la photo aérienne : toits, ombres retirées, nature du sol (herbe, enrobé, sol clair) |
| `sol` | chaussées, trottoirs, place, bordures |
| `panneaux`, `mobilier` | panneaux, mobilier, arbres |
| `sols` | nuances de l'enrobé et marquages |
| `export` | fichiers de la page |

Cinq étapes ne se lancent que si on les demande : `pose`, `pose2`, `ajuste2`, `resection` et `profondeur` recalculent le calage des photos sur la
ligne des toits, puis entre elles, puis la distance vraie de chaque façade. Compter un quart d'heure de plus.

## Les toits et les murs

`toits_lidar.json.gz` donne, pour chaque bâtiment, de combien déplacer son emprise BD TOPO, ses pans de toit, ses cheminées et les morceaux
d'emprise à retirer ; le format est décrit en tête de `toiture.py`. Il sort d'un calcul fait à part sur les points du LiDAR HD, avec
Roofer (TU Delft, github.com/3DBAG/roofer) et un complément qui n'est pas dans ce dépôt. On ne peut donc pas le refaire d'ici, seulement
le lire ou le corriger. L'ordre de la liste fixe le numéro des bâtiments, dont dépendent les relevés : ne pas le changer.

`pans.py` monte les toits de 18 bâtiments à partir du modèle de surface. Lancé seul dans le dossier de travail, avec `relais/capitou` dans
`PYTHONPATH`, il contrôle l'écart de tous les toits à ce modèle.

## Ce qui est propre au Capitou

Relevés et choix faits à l'œil : `releve.txt` et `mobilier_releve.txt` ; les polygones de rues et de place dans `sol.py` ; le secteur
refait depuis 2024, et les exemples de sol, dans `classes.py` ; dans `export.py`, la liste des façades écartées comme texture (voiture, passant, nom d'une personne) ;
dans `mobilier.py`, les panneaux en double.

**À revoir à l'œil si on recalcule le calage.** Il ne redonne pas exactement le même résultat d'une fois à l'autre, et `releve.txt` a été lu sur
celui de `calage.json.gz` : 170 photos, presque toutes triées à l'œil en décembre 2026. Pour chacune, il garde le meilleur de deux calculs, celui de décembre
et celui de janvier 2027, jugé sur les ouvertures relevées. Un nouveau calcul peut retenir d'autres photos : contrôler qu'aucune façade ne montre un
visage, une plaque ou un nom avant de publier. `calage.py garde` remplace alors le fichier.
