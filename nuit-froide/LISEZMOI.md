# Une nuit, quatorze trous à froid

Maquette (décembre 2026) : la nuit du 3 au 4 janvier 2025, de 17 h à 17 h, sur quatorze stations placées dans des trous à froid ou des
vallées froides. Page autonome, sans carte en ligne : le fond est une image, les polices viennent de `glacier-blanc/`.

- `donnees/export_infoclimat.csv` : l'export d'Infoclimat, tel quel (heures **UTC**, une de moins que l'heure locale).
- `donnees/lieux.json` : ce que lit la page. Séries en minutes depuis 17 h, position dans le fond, coupe et dimensions des cuvettes.
- `fond.webp` : relief (SRTM) et limites (IGN).
- `../relais/nuit_froide.py` refait `lieux.json` et `fond.webp` (une minute et demie).

`analyse/` est un second outil, pour étudier chaque ligne en détail (voir son `LISEZMOI.md`).

Adresse d'une vue : `?h=2.1667` ouvre à 2 h 10 (de 17 à 24, puis de 0 à 17).

## Refaire avec une autre nuit

L'export se demande sur <https://www.infoclimat.fr/opendata/> : plusieurs stations à la fois, sept jours au plus par demande. La clé ne marche que
depuis la connexion internet où elle a été créée ; elle ne doit jamais entrer dans ce dépôt, qui est public. Remplacer le fichier, changer la date dans
`nuit_froide.py`, relancer. Les phrases de la page (`M`, en tête de `carte.js`) sont écrites à la main pour cette nuit : les reprendre toutes.

## Les stations

Les lieux viennent de la [carte des trous à froid](https://juliendidez.github.io/carte-taf/) de Julien Didez, dont dix-huit fiches renvoient à une station.
Quinze étaient dans l'export ; Bouvante – Combe de Derbounouse n'a aucun relevé cette nuit-là. Il en reste quatorze, 1 809 relevés.

| Propriétaire | Stations | Licence |
|---|---|---|
| Infoclimat | La Chaumoz (Chapelle-des-Bois) | CC BY |
| babarskaja | Fossé Noyon, Cessières | CC BY |
| Matt67 | Obersteinbach, Baerenthal | CC BY-NC |
| SYCOPARC | Grafenweiher | CC BY-NC |
| Météo des Vallées | Liézey | CC BY-NC |
| oak25 | Reculfoz, Les Pontets | CC BY-NC |
| Ced30 | Solaison, l'Oscence, Mas-Saint-Chély, La Lèque | CC BY-NC |
| Richard Gastinel | Darbounouse | CC BY-NC |

**NC : pas d'usage commercial.** La page est personnelle ; ne pas la reprendre pour un travail payé sans l'accord des propriétaires.

## Les cuvettes

Cinq stations sur quatorze sont dans une cuvette fermée ou à son bord. La profondeur va du point le plus bas jusqu'au niveau où l'air
sortirait vraiment, comme de l'eau (LiDAR HD, pas de 5 m). Ce niveau ne bouge plus quand on élargit la zone de calcul de 9 à 16 km.

- Darbounouse : 76 m et 390 ha, car à ce niveau la combe rejoint ses voisines. Avec une zone de 6 km, on trouve 56 m et 126 ha.
- La Chaumoz : 30 m et 256 ha. La carte de Julien Didez donne 15 m à la tourbière de la Norbière, dans la même cuvette, avec un haut à
  1 058,3 m. Dans le LiDAR, c'est à ce niveau (entre 1 058,0 et 1 058,5 m) que la tourbière rejoint le creux voisin ; l'ensemble déborde à 1 074,6 m. Les
  deux chiffres mesurent donc sans doute deux étapes du même remplissage. À lui faire confirmer.

## Ce qui est sûr, ce qui ne l'est pas

- Mesuré : les températures. Une station mesure un seul point ; la couleur d'une coupe entière est une supposition.
- Supposé : les causes. L'export a une colonne de vent, remplie pour quatre stations seulement (La Chaumoz et Baerenthal, zéro toute la journée ; Obersteinbach ;
  Liézey), jamais pour Solaison, Darbounouse, Reculfoz ou Les Pontets, qui se réchauffent d'un coup. Rien sur les nuages.
- L'humidité est là pour toutes. Attention : elle baisse aussi quand l'air se réchauffe, donc une chute ne prouve pas à elle seule un air venu d'en haut.
- Position douteuse : l'Oscence et Mas-Saint-Chély, dont le point publié ne colle pas au relief. Sans effet à l'échelle de la carte.
- Les altitudes vont de 42 à 1 479 m et les capteurs diffèrent : comparer les heures et les formes, pas deux degrés d'écart.
