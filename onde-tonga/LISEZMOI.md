# Le souffle du Tonga

Carte (décembre 2026) : l'onde de pression de l'éruption du Hunga Tonga, le 15 janvier 2022, sur de vrais baromètres. Page autonome, sans fond de carte en ligne.
Une seule horloge commande le globe, la France et les tracés.

- **Quinze baromètres continus** autour du globe, de Futuna à Tamanrasset : l'onde y passe jusqu'à six fois en quatre jours.
- **177 stations de Météo-France**, une mesure par heure : à 21 h (heure de Paris), l'onde est en travers du pays ; à 2 h, elle revient. La lecture s'arrête sur ces deux instants.
- **Un capteur à la fois** : son aiguille, ce qui lui arrive en une phrase, sa courbe. Toucher la carte en choisit un autre. Les quinze tracés ensemble sont dans un volet.
- **Couleurs** : violet, l'air appuie plus que d'habitude ; orange, il appuie moins.

Adresse : `?t=20` (heures UTC depuis le 15 janvier à minuit).

## Données

| Fichier | Contenu | Source |
|---|---|---|
| `donnees/monde.bin` | écart de pression, millièmes d'hPa, une valeur toutes les deux minutes de 0 à 102 h, station par station | Géoscope (doi 10.18715/GEOSCOPE.G) et Epos-France, réseau FR, CC BY 4.0 |
| `donnees/mesures.json` | stations, heure et force de chaque passage ; écarts horaires en France | id., et Météo-France, données horaires, Licence Ouverte |
| `donnees/cotes.json` | côtes et frontières | Natural Earth, domaine public |

`python3 -B ../relais/onde_tonga.py prendre DOSSIER` télécharge (2,4 Go lus au vol, quelques Mo gardés), `faire DOSSIER` écrit les fichiers.

## Méthode

- **Pression** : unités brutes converties avec la réponse publiée de chaque baromètre.
- **Écart, mesures continues** : pression moins sa médiane glissante sur trois heures, lissée sur une heure.
- **Écart, mesures horaires** : pression à l'heure pile moins une parabole ajustée sur les heures calmes d'avant et d'après. Une heure avant l'onde, il reste 0,14 hPa d'écart d'une station à l'autre : c'est l'ordre de grandeur de l'erreur.
- **Distance** : grand cercle depuis -20,545 / -175,393 ; explosion principale placée à 4 h 15 UTC.
- **Vitesse** : médiane des baromètres à plus de 3 000 km. Crête : 308 m/s au premier passage, 307 au deuxième, 311 ensuite. Creux : 300, 304, puis 311.
- **Entre deux heures** (points pâles) : moyenne des tracés de l'Alsace (WLS) et du Pilat (SSB), pondérée par la proximité, retardée selon la distance au volcan, à 304 m/s. Rien n'est ajusté sur les mesures horaires.
  Écart à ces mesures : 0,34 hPa à 21 h (corrélation 0,91), 0,43 hPa à 2 h (0,79).

## Ce que disent les mesures

- Première hausse : 5,8 hPa à Futuna (750 km) ; 1,7 à 1,9 hPa vers 10 000 km ; 1,3 à 1,4 hPa en France ; 3,6 hPa à Tamanrasset, à 270 km du point opposé, où l'onde se rassemble.
- En France, crête à 20 h 35 en Alsace et 20 h 55 dans le Pilat. À 21 h : +1,6 hPa à Saint-Étienne, -1,5 hPa à Colmar.
- Au retour, le creux l'emporte sur la bosse sur la plupart des baromètres.
- [Matoza et ses collègues](https://doi.org/10.1126/science.abo7063) (Science, 2022) ont suivi l'onde pendant six jours et sept passages.

## Écartés

Calern (baromètre au pas d'un hectopascal), le fond de la mer au large de Nice (pression de l'eau), et une station sans relevés utilisables. Les relevés Infoclimat, toutes les dix minutes, rempliraient les trous
entre deux heures ; ils n'ont pas été obtenus.
