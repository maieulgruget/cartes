# Nuits froides, ligne par ligne

Banc d'analyse (décembre 2026) : chaque station est une ligne, à lire dans le temps, à déplier, à comparer. Une page autonome, sans
bibliothèque. Elle lit les relevés de `sources.json`, puis ceux qu'on ajoute depuis la page (gardés dans le navigateur, jamais envoyés).

## Ce qu'on peut y faire

- **Une nuit** : les lignes l'une sous l'autre, de 15 h à 17 h le lendemain. Le 0 °C est un plafond, le froid descend.
- **Caler sur** la plongée, le minimum ou le réchauffement : les lignes glissent jusqu'à ce que l'événement tombe au même endroit. « Superposer »
  montre alors l'écart de température depuis cet instant.
- **Déplier une ligne** : température, point de rosée, vitesse en °C par heure, vent s'il est mesuré ; comparaison à une autre station ou à
  ses autres nuits (la bande va du dixième aux neuf dixièmes, le trait est la médiane) ; « Mesurer depuis ici » entre deux instants.
- **Toutes les nuits** : une rangée par nuit, triable ; deux mesures au choix, croisées, un point par nuit.
- **Télécharger** : toutes les nuits de toutes les stations, une ligne par nuit, en CSV.

Gestes : un doigt lit, deux doigts zooment. À la souris, survoler lit, glisser déplace, Ctrl et molette zooment. Au clavier : flèches, page
précédente et suivante, `+` et `-`. L'adresse garde la vue : `?nuit=2025-01-03&station=STATIC0015&cale=plongee`.

## Brancher de vrais relevés

1. Sur un ordinateur, avec la base SQLite `relais/capteurs.py` (rien à installer, voir plus bas) :
   `python capteurs.py prendre --du 2024-12-01 --au 2025-02-28`, puis `python capteurs.py sortir --du 2024-12-01 --au 2025-02-28`.
2. Dans la page, « Ajouter des relevés », choisir le fichier obtenu.
3. Pour que tout le monde le voie : le déposer dans `nuit-froide/donnees/` et ajouter son chemin dans `sources.json`. Compter 8 Mo par hiver.

Une station inconnue de `stations.json` apparaît quand même, sans altitude et avec un coucher de soleil approché. Pour l'ajouter :
`relais/nuit_froide.py`, puis `python3 relais/nuit_froide.py --stations`.

## La base sur l'ordinateur

`relais/capteurs.py` range les relevés dans un fichier `capteurs.sqlite`, une fois pour toutes, et en ressort des CSV pour les cartes. Il ne redemande
jamais un jour déjà pris et reprend où il s'est arrêté. Compter 9 Mo par hiver pour quinze stations, 140 Mo pour deux cent quarante. Il range aussi les fichiers
téléchargés au téléphone (`importer`). La base s'ouvre avec DB Browser for SQLite, QGIS ou Python ; la vue `releves_lisibles` donne les noms et les heures.
Elle ne va pas dans ce dépôt, qui est public : beaucoup de stations sont en CC BY-NC.

## L'hiver fictif

`fictif.js` invente 90 nuits pour essayer l'outil. Il est toujours signalé par un bandeau, n'est jamais mélangé aux vrais relevés, porte des
dates de 2099 et 2100 dans l'adresse, et ses exports disent « FICTIF » dans le nom et dans chaque ligne. Rien n'y est à interpréter.

## Le repérage (`calcul.js`)

- Relevés ramenés à un point toutes les dix minutes, par un trait droit ; au-delà d'une heure sans relevé, un vide.
- **Plongée** : entre 15 h et le minimum, l'intervalle où (baisse − 2 °C × durée en heures) est le plus grand, s'il dépasse 2 °C. Le réglage de
  2 °C par heure se change dans la page.
- **Minimum** : le plus bas entre 17 h et midi.
- **Réchauffement** : la même recherche pour la hausse, après le minimum. **Brutal** à partir de 4 °C en vingt minutes. Sur la nuit du 3 au 4
  janvier 2025, les quatre cas brutaux font de 4,9 à 13,8 °C, tous les autres 2,3 °C ou moins : le seuil tombe dans un vrai vide. À revoir sur un hiver.
- Une nuit compte dans les bilans à partir de 80 % de relevés.

Contrôle sur l'hiver fictif, où l'on connaît la réponse : pour 55 plongées parties en pleine nuit, 45 sont repérées, dont 40 à dix
minutes près ; 10, trop faibles, sont manquées. Les réchauffements brutaux tombent à dix minutes près. Ce contrôle dit que le calcul est juste, pas que
la nature ressemble à l'hiver fictif.

Limites : une plongée du soir se mêle au refroidissement normal, son départ est moins sûr (la page donne la marge) ; le coucher du soleil est celui d'un
horizon plat ; le point de rosée, quand l'export ne le donne pas, est
calculé d'après la température et l'humidité (formule de Magnus).
