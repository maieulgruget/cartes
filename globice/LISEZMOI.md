# Carte des rencontres de cétacés — mode d'emploi

Une page web statique : pas de serveur, pas de base de données, pas de compte à gérer. Elle lit deux fichiers de
données et les affiche sur un fond de plan de l'IGN.

## Ce que contient le dossier

| Fichier | Rôle | À modifier ? |
|---|---|---|
| `donnees/observations.csv` | les rencontres | **oui, à chaque mise à jour** |
| `donnees/effort.csv` | la grille de prospection (km parcourus par maille) | oui, quand elle change |
| `reglages.js` | titre, textes, couleurs des espèces, règles d'approche, sources | de temps en temps |
| `index.html`, `carte.js`, `style.css` | la page | non |
| `fond.json`, `terre.geojson` | le fond de plan (mer, côte, villes, isobathes, réserve marine) | non |
| `lib/` | la bibliothèque cartographique MapLibre, copiée ici pour ne dépendre d'aucun service extérieur | non |

## Mettre la carte à jour

1. Exporter les observations depuis la base, au format ci-dessous.
2. Remplacer `donnees/observations.csv` par le nouvel export, sous le même nom.
3. Ouvrir la carte, puis « Les données » en bas du panneau : le nombre de lignes lues, de rencontres retenues et, s'il y
   en a, la liste des lignes écartées avec la raison (date impossible, position manquante ou hors de La Réunion).
   Comparer le nombre de rencontres à celui de l'export.

## Format du fichier des observations

Une ligne par rencontre. Séparateur point-virgule ou virgule ; encodage UTF-8 ou celui d'Excel ; virgule ou point
décimal : la carte accepte les deux. L'ordre des colonnes n'importe pas, leurs noms si (majuscules et accents indifférents).

| Colonne | Obligatoire | Exemple | Remarque |
|---|---|---|---|
| `date` | oui | `2017-08-14` ou `14/08/2017` | |
| `espece` | oui | `Baleine à bosse` | nom en clair ; une nouvelle espèce apparaît d'elle-même dans la liste |
| `latitude` | oui | `-21.055` | degrés décimaux, WGS 84 |
| `longitude` | oui | `55.205` | |
| `heure` | | `11:23` | |
| `nombre` | | `3` | animaux dans le groupe ; donne la taille du point |
| `adultes`, `immatures`, `petits` | | `2`, `0`, `1` | |
| `activite`, `formation`, `reaction` | | `Repos`, `Groupé`, `Indifférent` | en clair ; un code chiffré n'est pas affiché |
| `bateaux` | | `2` | bateaux sur place |
| `photo_id` | | `oui` | |
| `distance_cote_m` | | `1816` | en mètres |
| `cadre` | | `sortie standard` | type de sortie ou programme |

Une colonne en plus est ignorée par la carte mais gardée dans le téléchargement CSV.

**Précision des positions.** Ce qui est dans le fichier est lisible par quiconque ouvre la carte, même si la carte
ne l'affiche pas. Pour flouter la position d'une espèce sensible, il faut arrondir les coordonnées **dans l'export**,
pas compter sur la carte.

## Export brut de la base (une ligne par point GPS)

La carte reconnaît aussi l'export tel qu'il sort de la base, à ses colonnes `Code GPS auto` et `Etat`. Dans ce cas :

- elle ne garde que les lignes dont l'état est « Début obs » (code 3, réglable dans `reglages.js`) : une rencontre = un
  point, placé au premier contact. Les autres lignes (départ, prospection, arrêt, suite et fin d'observation, retour)
  sont comptées comme points de trajet dans « Les données », pas affichées ;
- si l'export porte une colonne `Espèce_nom`, la carte prend le nom tel quel ; sinon l'espèce est un code et le nom vient de `donnees/especes.csv` (colonnes `Code Espèce` et `Espece`). Une espèce
  ajoutée dans la base s'ajoute dans ce fichier ; en attendant, elle s'affiche « Espèce n° 28 », elle n'est pas perdue ;
- une observation mixte affiche l'autre espèce dans sa fiche (« Avec ») ;
- la vue « Fréquentation » est retirée : la grille d'effort publiée sur Sextant ne correspond pas à cet export.

Le fichier se dépose en CSV (dans Excel : Enregistrer sous, « CSV (séparateur : point-virgule) »).

**Pour essayer sans toucher à la carte en service** : ajouter `?essai` à la fin de l'adresse. La carte lit alors les
fichiers du dossier `donnees/essai/` (l'export 2025).

**Règles encore à valider avec Globice** : une rencontre = une ligne « Début obs » ; une observation mixte compte pour
autant de rencontres qu'elle a de lignes « Début obs » ; colonnes publiables.

## Format de la grille d'effort

Une ligne par maille de 2 km : `longitude;latitude;km_parcourus` (centre de la maille), puis une colonne par espèce,
nommée comme dans le fichier des observations, qui donne le nombre de rencontres dans la maille. Sans ce fichier
(`effort: ''` dans `reglages.js`), la vue « Fréquentation » disparaît et le reste de la carte fonctionne.

## Couches du fond : profondeurs et réserve marine

Deux cases dans le panneau, sous « Fond de carte » :

- **Profondeurs** : surfaces et lignes de 100, 500, 1 000, 2 000 et 3 000 m, d'après le modèle bathymétrique de façade
  HOMONIM du Shom (maille de 100 m) : les formes générales du relief sous-marin, pas une carte marine.
- **Réserve naturelle marine** : périmètre de la Réserve naturelle nationale marine de La Réunion (BD TOPO de l'IGN,
  d'après le MNHN). Le périmètre seul : les zones de protection renforcée et intégrale n'y figurent pas.

Les deux fichiers (`profondeurs.json`, `reserve.json`) sont fixes et n'ont pas à être remplacés aux mises à jour.
Ils sont refaits par `python3 relais/globice_couches.py`. Pour retirer une case, mettre `''` dans `reglages.js`.

## Mettre la carte en ligne

- **Sur l'hébergement du site** : copier tout le dossier (par FTP ou le gestionnaire de fichiers de l'hébergeur),
  par exemple dans `/carte/`. La carte est alors à `https://<site>/carte/`.
- **Sur GitHub Pages** : un dépôt au nom de l'association, Pages activé sur la branche principale. La mise à jour se
  fait en glissant le nouveau CSV dans la page du dépôt, depuis le navigateur ; l'historique permet de revenir en arrière.

Pour l'insérer dans une page du site :

```html
<iframe src="https://<adresse de la carte>/" style="width:100%;height:640px;border:0" title="Carte des rencontres de cétacés" loading="lazy"></iframe>
```

La page ne fonctionne pas ouverte directement depuis un disque (double-clic sur `index.html`) : les navigateurs
bloquent alors la lecture des fichiers. Il faut qu'elle soit servie par un site, même local.

## Sources et licences

Fond de plan : Plan IGN, tuiles vectorielles de la Géoplateforme (licence ouverte Etalab) ; contour de l'île : Admin
Express, IGN. Bibliothèque MapLibre GL JS (licence BSD, `lib/LICENCE-maplibre.txt`).
