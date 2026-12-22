# Glacier Blanc, deux siècles de recul

Maquette (décembre 2026) à présenter au Parc national des Écrins. Page autonome : tout est dans ce dossier, sauf les photos,
les cartes anciennes et la photo de fond, lues sur la Géoplateforme de l'IGN (sans clé).

- `donnees/front.csv` : position du front, année par année. **C'est le fichier à compléter** : une ligne par relevé
  (`annee;position_m;recul_depuis_1815_m;source`), la carte et la courbe suivent. `position_m` est la distance au profil bas de
  la série publiée (positive vers l'aval). Le mot « photo » dans la source dit que le front est lu sur une photo.
- `donnees/contours.geojson` : contours tracés à la main, avec leur source et leur date.
- `donnees/langue.json` : les mêmes, préparés pour l'animation (axe du glacier, largeur de chaque côté).
- `relief/` : tuiles d'altitude (LiDAR HD et RGE ALTI de l'IGN).
- `../relais/glacier_blanc.py` refait `donnees/` et `relief/`.

Adresse d'une vue : `?an=1952` ouvre sur une année, `&fond=epoque` sur la photo ou la carte de l'époque.

## Sources

- 1815 à 1987 : A. Letréguilly et L. Reynaud, *Past and forecast fluctuations of Glacier Blanc*, Annals of Glaciology 13, 1989,
  tableau I. « 1878-82 » est placé en 1880, « 1895-99 » en 1897. La valeur de 1983, mal lisible, est écartée.
- 2003 à 2025 : front lu sur les photos aériennes de l'IGN.
- Repères historiques : *Les glaciers*, cahier thématique n° 1, Parc national des Écrins, 2005 ; 2019 : présentation du Parc, décembre 2019.

## Ce qui est sûr, ce qui ne l'est pas

- La série publiée est calée sur la photo de 1952. Recoupements : 1981, 107 m sur la photo contre 100 publiés ; carte au 1/50 000,
  591 m contre 585 en 1930 ; de 1986 à 2018, 939 m contre 940 d'après le Parc (999 m de 1986 à 2019, dont 59 en 2019).
- Contours de 1952 à 2025 : tracés à l'œil par une seule main, à 10 ou 20 m près, davantage là où la glace est couverte de débris.
- 1930 : la carte est éditée vers 1950 ; la date de 1930 est déduite de la position du front.
- 1815 : reconstitution. Entre deux dates, la forme est interpolée ; l'écart entre l'animation et les contours est de 1 à 3 %.
- Le haut du glacier est celui de l'été 2022, à toutes les dates.
