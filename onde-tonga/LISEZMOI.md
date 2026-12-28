# Le souffle du Tonga

Maquette (décembre 2026) : l'onde de pression de l'éruption du Hunga Tonga, le 15 janvier 2022, vue par les baromètres de France. Page autonome, sans fond
de carte en ligne. Une seule horloge commande le globe, la carte et les tracés.

**État : les relevés sont inventés** (`"fictif": true` dans `donnees/stations.json`, bandeau dans la page). Le trajet, les distances et les vitesses sont réels.

- `donnees/stations.json` : relevés, un par dix minutes, du 15 janvier à 12 h au 16 à 6 h UTC. `p` en dixièmes d'hPa, `r` en centièmes d'hPa.
- `donnees/cotes.json` : côtes et frontières, Natural Earth (domaine public), simplifiées.
- `lib/d3-geo.min.js` : la projection du globe (d3-geo, licence ISC). `polices/` : Barlow (OFL).
- Ouvrir à une heure de Paris : `?h=20.15` pour 20 h 09.

## Brancher les vrais relevés

`../relais/onde_tonga.py` lit la liste des stations publiée par Infoclimat sur data.gouv.fr et un ou plusieurs exports CSV :

1. `python capteurs.py prendre --du 2022-01-15 --au 2022-01-16 --toutes`, puis `sortir` avec les mêmes dates ; ou les deux adresses que donne
   `python3 relais/onde_tonga.py choisir LISTE.geojson` (240 stations, à 28 km au moins l'une de l'autre).
2. `python3 relais/onde_tonga.py relever LISTE.geojson EXPORT.csv` : le bandeau disparaît, les vitesses affichées deviennent celles mesurées.
3. Relire les phrases (`M`, en tête de `carte.js`) : elles sont écrites à la main.

Le script écarte les baromètres figés, trop bruités ou troués, et dit lesquels. Contrôlé sur un fichier fabriqué à 318 et 312 m/s : il retrouve 317 et 311.

## Méthode

- **Écart** : la pression moins sa médiane glissante sur trois heures, pour effacer la météo.
- **Distance** : grand cercle depuis -20,545 / -175,393. L'explosion principale est placée à 4 h 15 UTC.
- **Deux passages** : l'onde se referme au point opposé (20,5 N ; 4,6 E, Sahara algérien) puis se rouvre. La France, à 2 500 à 3 400 km de là, la voit donc deux fois.
- **Vitesses** : 318 m/s à l'aller, 312 au retour, moyennes tirées des heures publiées par Infoclimat pour Chausey, Artonne et Piedigriggio
  ([article du 16 janvier 2022](https://www.infoclimat.fr/actualites/anecdotes/13382/l-onde-de-choc-de-l-eruption-du-volcan-hunga-tonga-capte-par-les-stations-du-reseau-static.html)).
- **Limite** : un relevé toutes les dix minutes, soit 190 km de trajet. L'animation interpole entre deux relevés.

Une partie des stations est en CC BY-NC : usage personnel et non commercial.
