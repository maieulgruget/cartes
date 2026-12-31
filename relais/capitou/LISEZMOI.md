# Fabriquer la maquette du Capitou

Les scripts qui ont servi à construire `capitou/`, du téléchargement des données à la page. Ils sont écrits pour ce quartier : les
traiter comme une méthode à reprendre, pas comme un outil prêt pour une autre commune.

    pip install numpy scipy opencv-python shapely pyproj rectpack mapbox-earcut scikit-learn matplotlib pillow
    python3 relais/capitou/faire.py DOSSIER

`DOSSIER` est hors du dépôt : les photos et les calculs y prennent environ 1,5 Go. Compter une heure sur un ordinateur ordinaire. À la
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
| `murs`, `bati` | murs, toits en pans, cheminées |
| `pose`, `pose2`, `ajuste2`, `resection` | caler les photos de rue sur la ligne des toits, puis entre elles |
| `facades`, `hd`, `textures`, `rendre` | redresser et fondre les photos de façades, juger leur qualité, lire la teinte des enduits |
| `solphoto` | mosaïque du sol, vu par les photos de rue |
| `toits`, `ombre`, `classes` | ce qui vient de la photo aérienne : toits, ombres retirées, nature du sol (herbe, enrobé, sol clair) |
| `sol` | chaussées, trottoirs, place, bordures |
| `panneaux`, `mobilier` | panneaux, mobilier, arbres |
| `sols` | nuances de l'enrobé et marquages |
| `export` | fichiers de la page ; les toits y sont montés par `pans.py`, qu'on peut lancer seul pour contrôler leur écart au LiDAR |

## Ce qui est propre au Capitou

Relevés et choix faits à l'œil : `releve.txt` et `mobilier_releve.txt` ; les polygones de rues et de place dans `sol.py` ; le secteur
refait depuis 2024, et les exemples de sol, dans `classes.py` ; dans `export.py`, la liste des façades écartées comme texture (voiture, passant, nom d'une personne) ;
dans `mobilier.py`, les panneaux en double.

**À revoir à l'œil après un calcul complet.** Le calage des photos ne redonne pas exactement le même résultat d'une fois à l'autre : refait
de zéro le 31 décembre 2026, il a retenu 178 photos au lieu de 167, et donc des façades de plus, que personne n'a encore regardées.
Contrôler qu'aucune ne montre un visage, une plaque ou un nom avant de publier.
