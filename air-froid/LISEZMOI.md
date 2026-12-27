# Lac d'air froid, Chapelle-des-Bois

Maquette (décembre 2026) : une nuit d'hiver dans une cuvette du Haut-Jura, à montrer à Infoclimat. Page autonome, sauf MapLibre et les
polices, repris de `glacier-blanc/`, et les fonds, lus sur la Géoplateforme de l'IGN (sans clé).

- `donnees/nuit.csv` : relevés de la station (`heure;temperature_c;source`, heure locale), un toutes les trente minutes, de 17 h à 9 h. La
  courbe, la couleur et les textes suivent. Lus le 27 décembre 2026 sur les pages publiques d'Infoclimat du
  [29](https://www.infoclimat.fr/observations-meteo/archives/29/decembre/2024/chapelle-des-bois/000FD.html) et du
  [30 décembre 2024](https://www.infoclimat.fr/observations-meteo/archives/30/decembre/2024/chapelle-des-bois/000FD.html). **Attention** : une
  page va de 1 h à 1 h le lendemain, donc ses premières lignes (0 h, 0 h 30, 1 h) sont celles de la nuit suivante. La première version
  s'y était trompée d'un jour pour cinq relevés sur six. Le pas de dix minutes existe aussi.
- `donnees/cuvettes.json`, `donnees/creux.png` : cuvettes, trop-plein, chemins de descente et coupe, calculés sur le LiDAR HD.
- `donnees/reperes.geojson` : lacs et bâtiments (BD TOPO). `relief/` : tuiles d'altitude (LiDAR HD, RGE ALTI, SRTM en Suisse).
- `../relais/air_froid.py` refait les cuvettes, et `relief/` avec `--relief`.

Adresse d'une vue : `?h=23` ouvre sur une heure (de 17 à 9), `&fond=plan` ou `&fond=photo` sur un autre fond.

## Le calcul

Une cuvette est ce qu'on remplirait d'eau jusqu'au point le plus bas de son bord. Pas de 5 m, cuvettes d'au moins 3 m de creux et 1 ha :
158. La grande, à l'ouest du village : 256 ha, 30 m de creux, 28,1 millions de m³, bord à 1 074,6 m, 33,6 km² de versants. Trois petites
voisines de même bord (à 60 cm près) prennent sa couleur ; les autres restent en gris-bleu, faute de relevé.

## Ce qui est sûr, ce qui ne l'est pas

- Mesuré : le relief ; 33 relevés de 17 h (-4,0 °C) à 9 h (-18,0 °C), vent nul sur tous ; minimale de la nuit -18,3 °C, maximale du
  lendemain -0,4 °C (Infoclimat).
- Mesuré : la position de la station, donnée par Infoclimat (46,592783 ; 6,090816, au lieu-dit La Chaumoz). Le LiDAR y donne 1 074,9 m
  (Infoclimat publie 1 072 m), soit le niveau du bord, 30 m au-dessus du point le plus bas et à 1,2 km de lui.
- Supposé : la couleur du lac. C'est la température de La Chaumoz ; le trou à froid connu est dans la tourbière, sans thermomètre.
- Supposé : l'épaisseur. 30 m est ce que le relief peut retenir, pas une observation. Avec les brises et la forêt, la couche réelle est
  sans doute plus mince. La carte des trous à froid de J. Didez donne 15 m à la tourbière de la Norbière, avec un haut à 1 058,3 m : le
  niveau où elle rejoint le creux voisin dans le LiDAR. Les deux chiffres ne se contredisent donc sans doute pas (à lui faire confirmer).
- Supposé : quatre heures pour se remplir. 28,1 millions de m³ sur 33,6 km² font une couche de 84 cm ; Lehner et al. (2017) trouvent que
  la cuvette du Grünloch, en Autriche, refroidit surtout dans les premières heures, puis que l'air sort par le col le plus bas.
- Simplifié : une surface nette et plate. À La Brévine (Vitasse et al., 2017), la limite haute est vers 1 150 m, une centaine de mètres
  au-dessus du fond. Le voile clair autour du lac est un dessin, sa hauteur (12 m) n'est pas calculée.
- Simplifié : l'air ne fait pas que couler, il se refroidit aussi sur place, à l'abri du vent (Clements, Whiteman et Horel, 2003).
- « Plus de 0 °C sur les crêtes » : MétéoSuisse, pour les crêtes du Jura et des Préalpes, fin décembre 2024. Ce n'est pas un relevé au Risoux.

## À demander à Infoclimat

Comment la limite de 15 m a été fixée à la tourbière, et s'il existe des mesures à plusieurs hauteurs. Leur 49e rencontre a lieu dans le
Haut-Jura du 7 au 14 février 2027.
