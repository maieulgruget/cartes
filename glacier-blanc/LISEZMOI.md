# Glacier Blanc et Glacier Noir, deux siècles de recul

Maquette (décembre 2026) à présenter au Parc national des Écrins. Page autonome : tout est dans ce dossier, sauf les photos,
les cartes anciennes et la photo de fond, lues sur la Géoplateforme de l'IGN (sans clé).

- `donnees/front.csv` (Blanc) et `donnees/front_noir.csv` (Noir) : position du front, année par année. **Ce sont les fichiers à
  compléter** : une ligne par relevé (`annee;position_m;recul_depuis_1815_m;source`), la carte et la courbe suivent.
  `position_m` croît vers l'aval : distance au profil bas de la série publiée pour le Blanc, distance le long de l'axe tracé pour
  le Noir. Une source qui commence par « lu sur photo » ou qui contient « carte » s'affiche comme telle.
- `donnees/contours.geojson` : contours tracés à la main, avec le glacier, leur source et leur date.
- `donnees/langue.json` : les mêmes, préparés pour l'animation (axe de chaque glacier, largeur de chaque côté).
- `relief/` : tuiles d'altitude (LiDAR HD et RGE ALTI de l'IGN).
- `../relais/glacier_blanc.py` refait `donnees/`, et `relief/` avec `--relief`.

La glace est peinte dans la page (`peinture`, dans `carte.js`), dans l'esprit de la neige de la carte de la Tarentaise : blanche au
soleil, bleutée à l'ombre d'après le relief lissé, bord fondu, bombé et ombre portée tirés du contour de l'année ; le Noir est en
pierres et retrouve la neige vers 2 900 m. C'est un habillage : il ne dit rien de l'épaisseur. Sur « À l'époque », la peinture
s'efface et laisse voir la vraie glace de la photo, avec le contour seul.

Adresse d'une vue : `?an=1952` ouvre sur une année, `&fond=epoque` sur la photo ou la carte de l'époque.

## Sources

- Blanc, 1815 à 1987 : A. Letréguilly et L. Reynaud, *Past and forecast fluctuations of Glacier Blanc*, Annals of Glaciology 13,
  1989, tableau I. « 1878-82 » est placé en 1880, « 1895-99 » en 1897. La valeur de 1983, mal lisible, est écartée.
- Noir, 1820, 1855, 1880 et 1952 : coordonnées du tableau 1 de M. Le Roy et P. Deline, *Étude des fluctuations glaciaires du Petit
  Âge de Glace dans le massif des Écrins*, Collection EDYTEM 8, 2009 (lues dans un extrait, l'article n'a pas pu être ouvert).
- Noir, 1896 et 1904 : lus sur la « reconstitution de l'évolution des fronts du glacier Blanc et Noir » du livret du Parc
  (octobre 2026, p. 32), calée sur dix points communs (écart moyen 62 m).
- 1930 : carte IGN au 1/50 000. 2003 à 2025 : photos aériennes de l'IGN.
- Repères : *Les glaciers*, cahier thématique n° 1 du Parc, 2005 (front commun de 1815, séparation de 1876, 2003) ; présentation du
  Parc de décembre 2019 ; É. Cossart et al., *Quaternaire*, 2006 (le Noir presque stable dans les années 1930 et 1940) ; P. Lardeux
  et al., *Journal of Maps*, 2015 (la mare vidée entre 2013 et 2014) ; bilan 2026 du Glacier Blanc par le Parc (35 m).

## Ce qui est sûr, ce qui ne l'est pas

- Blanc : la série publiée est calée sur la photo de 1952. Recoupements : 1981, 107 m sur la photo contre 100 publiés ; carte au
  1/50 000, 591 m contre 585 en 1930 ; de 1986 à 2018, 939 m contre 940 d'après le Parc (999 m de 1986 à 2019, dont 59 en 2019).
  L'accord est moins bon vers 2012 : le Parc comptait 726 m depuis 1986, les photos en donnent environ 650.
- Noir : couvert de pierres, son front se lit mal ; compter plusieurs dizaines de mètres d'incertitude, et plus avant 1952. De 1952 à
  2013, environ 450 m ici, 500 m d'après Lardeux et al. Les bords d'avant 1930 sont des reconstitutions d'après la moraine.
- Contours : tracés à l'œil par une seule main. 1930 est déduit de la position du front du Blanc (carte éditée vers 1950).
- 1815 : reconstitution. Entre deux dates, la forme est interpolée. L'animation suit les contours à 1 à 3 % près, 7 % pour le Noir en
  2022 et 2025 (front en falaise). Le haut des deux glaciers est celui de l'été 2022, à toutes les dates.

## Ce qui existe déjà ailleurs

Irstea (aujourd'hui INRAE) et le Parc ont cartographié les fronts datés des deux glaciers depuis 1815 (projet Alcotra CClimaTT,
livrable 6). C'est la donnée à demander pour remplacer les tracés de cette maquette.
