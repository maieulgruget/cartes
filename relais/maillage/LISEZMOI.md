# Relever un maillage photogrammétrique

Un relevé par drone donne un maillage texturé : fidèle de loin, mais sans objets. On n'y trouve ni fenêtre, ni volet, ni banc, seulement des
triangles et une image. Ce script y cherche les façades et le mobilier, les mesure, et en tire un modèle 3D léger où chaque chose a un nom.

**Tout se passe sur l'ordinateur.** Aucun fichier n'est envoyé, aucune connexion n'est ouverte.

## Lancer

Sous Windows : glisser le fichier du maillage sur `relever.bat`. La première fois, il installe les modules Python qui manquent.

Ailleurs :

    python -m pip install numpy scipy opencv-python-headless onnxruntime pyproj
    python relever.py mon_maillage.slpk

Formats lus : SLPK (maillage intégré I3S, avec DracoPy s'il est compressé), OBJ, PLY et GLB (avec trimesh), LAS et LAZ (avec laspy). Le script
dit quel module installer s'il en manque un. Textures en JPEG, PNG ou DDS ; un SLPK qui n'a que des textures KTX2 n'est pas lu en couleur.
Compter de cinq à vingt minutes pour un quartier.

- `--epsg 2154` : système de coordonnées, si le fichier ne le dit pas.
- `--decalage X Y Z` : pour un OBJ en coordonnées locales. Un fichier « offset » posé à côté est lu tout seul.
- `--murs 3.3,4.2` : quelques murs seulement, pour essayer.
- `--sans-mobilier` : les façades seulement.

## Ce qu'on obtient

Dans un dossier `releve_…`, à côté du maillage :

- **`controle.html`** : chaque façade vue de face, avec ce que le script y a lu. On corrige à la souris, on enregistre `releve_corrige.json`.
- **`releve.json`** : à ouvrir dans la maquette du Capitou (« Afficher », puis « Ouvrir un relevé »). Il y remplace les façades inventées ; celles déjà
  relevées à la main sur les photos de rue restent, plus sûres. Le fichier est lu par le navigateur, pas envoyé. Il ne s'ouvre que dans la
  version de la maquette dont il a pris les murs : ils ont bougé en janvier 2027, un relevé plus ancien est à refaire avec ce dossier à jour.
- **`modele.glb`** : le quartier en 3D, un objet par bâtiment, avec embrasures, volets, balcons et stores. Mètres, origine dans les
  propriétés du fichier (Lambert-93 1 018 259,75, 6 280 820,25), altitudes IGN69.
- **`mobilier.csv`** : position, taille, couleur et nom proposé de chaque volume posé au sol.
- **`facades.txt`** : le même relevé, au format de `relais/capitou/releve.txt`.

Après correction, `python relever.py --depuis releve_corrige.json` refait le modèle, le tableau et le texte.

`controle.html` contient des images du maillage : le traiter comme le maillage lui-même. Le reste en est tiré : demander l'accord de son
propriétaire avant de le publier.

## Comment c'est fait

1. **Calage.** Un relevé par drone est souvent en altitudes ellipsoïdales (48 à 50 m de trop sur la Côte d'Azur) et décalé de quelques
   décimètres. Le script compare le dessus du maillage au LiDAR HD, puis le nu des façades aux murs du modèle.
2. **Vue de face.** Chaque mur du modèle est redressé à 2,5 cm par pixel : couleur, creux, et ce qui dépasse.
3. **Lecture.** Un petit réseau de neurones propose les ouvertures. Il a appris sur les photos de rue de 171 façades du Capitou, relevées à la
   main, abîmées exprès pour ressembler à une texture de maillage. Le creux de la baie confirme ou non chaque proposition. Balcons et stores
   viennent d'abord du relief.
4. **Couleurs.** Un mur à l'ombre est photographié bleuté. La teinte moyenne des enduits ne dépend pas de l'orientation : l'écart entre les
   murs d'une même orientation et l'enduit courant du quartier donne la couleur de l'éclairage, qui est retirée.
5. **Mobilier.** Tout ce qui dépasse du sol de 15 cm à 2,60 m, hors des bâtiments, est mesuré. Le nom proposé ne vient que de la taille.

## Ce que ça vaut

**Pas encore essayé sur un vrai relevé par drone.** Les chiffres viennent de maillages fabriqués : les murs du modèle, creusés et bosselés,
habillés de photos de rue, posés de travers.

| Essai | Résultat |
| --- | --- |
| Calage (vrai décalage : 62 cm, 41 cm, 48,53 m) | retrouvé à 2 et 3 cm près en plan, au centimètre en altitude |
| Ouvertures, sur 22 murs que le réseau n'avait jamais vus | 81 % justes, 68 % retrouvées, bords à 10 cm près |
| Les mêmes, relief et image plus abîmés | 79 % justes, 68 % retrouvées |
| Type d'ouverture (volets, fenêtre, porte…), murs jamais vus | 7 sur 10 |
| Balcons et stores, d'après le relief | 119 balcons sur 121, 15 stores sur 22 |
| Mobilier posé pour l'essai | 56 volumes retrouvés sur 56, 44 bien nommés |

Ces chiffres datent de décembre 2026. Un maillage fabriqué sur les murs recalés en janvier 2027 est remis en place à 4 cm près.

Un vrai maillage fond les petits objets : potelets, grilles et panneaux manqueront souvent. Les murs cachés par un arbre aussi. Le contrôle à
l'œil fait partie de la méthode.

## Ailleurs qu'au Capitou

Le script a besoin des murs, des toits et du relief du quartier : ils sont dans `capitou.npz`, fabriqué par `reference.py` à partir des
données de `relais/capitou/`. Pour un autre lieu, il faut refaire ce fichier. Le réseau n'a vu que des façades provençales.

Maïeul Gruget, essai personnel, décembre 2026 et janvier 2027. Réalisé avec l'assistance de Claude (Anthropic). Données de référence : IGN (LiDAR HD, BD TOPO),
Région Sud (ortho THR), Panoramax, Licence Ouverte 2.0. Le réseau part de MobileNetV3 (poids ImageNet de timm, licence Apache 2.0).
