# Lac d'air froid, Chapelle-des-Bois

Maquette (décembre 2026) : une nuit d'hiver dans une cuvette du Haut-Jura, à montrer à Infoclimat. Page autonome, sauf MapLibre et les
polices, repris de `glacier-blanc/`, et les fonds, lus sur la Géoplateforme de l'IGN (sans clé).

- `donnees/nuit.csv` : relevés de la station. **C'est le fichier à compléter** (`heure;temperature_c;source`, heure locale) : la courbe,
  la couleur et les textes suivent. Il n'a que six relevés, la nuit complète existe au pas de dix minutes chez Infoclimat (export
  « Open data », compte gratuit, station `000FD`).
- `donnees/cuvettes.json`, `donnees/creux.png` : cuvettes, trop-plein, chemins de descente et coupe, calculés sur le LiDAR HD.
- `donnees/reperes.geojson` : lacs et bâtiments (BD TOPO). `relief/` : tuiles d'altitude (LiDAR HD, RGE ALTI, SRTM en Suisse).
- `../relais/air_froid.py` refait les cuvettes, et `relief/` avec `--relief`.

Adresse d'une vue : `?h=23` ouvre sur une heure (de 17 à 9), `&fond=plan` ou `&fond=photo` sur un autre fond.

## Le calcul

Une cuvette est ce qu'on remplirait d'eau jusqu'au point le plus bas de son bord. Pas de 5 m, cuvettes d'au moins 3 m de creux et 1 ha :
158. La grande, à l'ouest du village : 256 ha, 30 m de creux, 28,1 millions de m³, bord à 1 074,6 m, 33,6 km² de versants. Trois petites
voisines de même bord (à 60 cm près) prennent sa couleur ; les autres restent en gris-bleu, faute de relevé.

## Ce qui est sûr, ce qui ne l'est pas

- Mesuré : le relief ; six relevés (23 h à 1 h, puis 9 h) ; minimale de la nuit -18,3 °C, maximale du lendemain -0,4 °C (Infoclimat).
- Estimé : la température entre les relevés, par une exponentielle qui passe à 0,1 °C de chacun. Avant 23 h, aucun relevé ici.
- Supposé : quatre heures pour se remplir. 28,1 millions de m³ sur 33,6 km² font une couche de 84 cm ; Lehner et al. (2017) trouvent que
  la cuvette du Grünloch, en Autriche, refroidit surtout dans les premières heures, puis que l'air sort par le col le plus bas.
- Simplifié : une surface nette et plate. À La Brévine (Vitasse et al., 2017), la limite haute est vers 1 150 m, une centaine de mètres
  au-dessus du fond. Le voile clair autour du lac est un dessin, sa hauteur (12 m) n'est pas calculée.
- Simplifié : l'air ne fait pas que couler, il se refroidit aussi sur place, à l'abri du vent (Clements, Whiteman et Horel, 2003).
- « Plus de 0 °C sur les crêtes » : MétéoSuisse, pour les crêtes du Jura et des Préalpes, fin décembre 2024. Ce n'est pas un relevé au Risoux.
- Position de la station : inconnue ici, seule son altitude (1 072 m) est publiée. Elle n'est donc pas placée sur la carte.

## À demander à Infoclimat

La position exacte de la station, la nuit complète, et d'autres stations dans les cuvettes en gris-bleu. Leur 49e rencontre a lieu dans le
Haut-Jura du 7 au 14 février 2027.
