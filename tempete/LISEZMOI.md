# Tempête Éric, à quelle heure ça tape

Une carte pour une seule tempête, celle du vendredi 1er janvier 2027. Avant : l'heure du pic et sa force. Après : ce que le modèle avait prévu, contre ce que les stations ont relevé.

## Les trois vues

- **L'heure du pic** : la couleur donne la rafale la plus forte de la journée, les lignes l'heure où le pic passe.
- **Heure par heure** : rafales, isobares et sens du vent. On joue, ou on glisse sur la frise.
- **Prévu, mesuré** : un rond par station, orange si la rafale a dépassé la prévision, vert si elle est restée en dessous, gris à 10 km/h près. Vide jusqu'au samedi 2 au matin.

## D'où vient la donnée

`relais/tempete.py`, lancé par `.github/workflows/tempete.yml`. Aucune clé.

- `prevoir` lit les paquets SP1 de Météo-France sur meteo.data.gouv.fr (rafale maximale de l'heure, vent à 10 m, pression). ARPEGE (0,1°) tant qu'aucun calcul d'AROME (0,025°, 51 h d'échéance) ne va jusqu'à vendredi minuit, AROME ensuite. Le dernier calcul montré est celui du jeudi 31 à 18 h UTC : c'est lui que l'on compare aux relevés.
- `mesurer` lit les données climatologiques horaires (champs FXI et HXI, rafale maximale et son heure), publiées chaque matin. Une station n'est gardée que si elle a au moins vingt heures relevées sur vingt-quatre.

Le serveur garde environ quinze jours de calculs. Pour rejouer un autre jour récent, dans un dossier à part :

    python3 -B relais/tempete.py prevoir --jour 2026-12-29 --veille 2026-12-28T18 --sortie tempete/essai --seuil 50
    python3 -B relais/tempete.py mesurer --jour 2026-12-29 --sortie tempete/essai

puis ouvrir `tempete/?donnees=essai/`.

## Choix et limites

- **Un seul modèle à la fois.** Mêler AROME puis ARPEGE dans la même carte laisserait une marche à l'heure du raccord.
- **Lignes horaires.** L'heure du pic saute d'un point à l'autre ; elle est lissée (médiane sur 50 km, puis flou de 15 km) avant le tracé. Sur le calcul du 30 décembre à 12 h UTC, la ligne est à 0,1 h de l'heure brute une fois sur deux, à moins de 0,7 h neuf fois sur dix. Rien sous 75 km/h.
- **Là où les lignes se serrent**, deux coups de vent se suivent. À 47,9° N et 1,5° E par exemple : 100 km/h vers 10 h, un creux, puis 114 km/h vers 15 h.
- **Prévision brute**, sans expertise. La vigilance de Météo-France, lue dans `socle/vigilance.json`, est rappelée sous chaque lieu.
- **Station contre maille** : un point contre une moyenne. En dessous de 10 km/h, l'écart ne dit rien. Les sémaphores sont souvent en haut de falaise.

Répétition générale sur le 29 décembre 2026 (journée calme, AROME) : 233 stations, 207 à 10 km/h près.

## Fichiers

- `carte.json` : départements (IGN, ADMIN EXPRESS, simplifiés à 450 m), pays voisins (Natural Earth), villes et caps.
- `donnees/rafales.webp` : 24 grilles l'une sous l'autre, km/h divisés par deux, sans perte. `sens.webp` : d'où vient le vent, degrés divisés par deux.
- `donnees/lignes.json`, `isobares.json`, `prevision.json`, puis `mesures.json`.
- `polices/` : Source Sans Pro, pour que les noms ne dépendent d'aucun serveur.

Carte personnelle, faite avec l'aide de Claude (Anthropic), décembre 2026.
