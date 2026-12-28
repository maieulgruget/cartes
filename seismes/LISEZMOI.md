# Secousses

Carte (décembre 2026) en deux vues, sur de vraies données. Page autonome, sans fond de carte en ligne.

- **Un séisme** : La Laigne, 16 juin 2023, 18 h 38. Ses ondes traversent la France et 254 sismomètres les écrivent. En temps réel (cinq minutes) ou cinq fois plus vite.
- **Depuis 1980** : 31 972 séismes de magnitude 2 et plus, année après année ; toucher la carte compte ceux qui sont à moins de 50 km.

Adresses : `?t=160` (secondes après la rupture), `?vue=histoire&t=2003`.

## Données

| Fichier | Contenu | Source |
|---|---|---|
| `secousse.json` | stations : nom, position, distance, vitesse maximale du sol (µm/s) | Epos-France, réseaux FR, RA, RD, G, CC BY 4.0 |
| `amplitudes.bin` | une ligne de 1 200 octets par station, un quart de seconde par octet, logarithme de 0,01 à 10 000 µm/s | id. |
| `traces.bin` | minimum et maximum du tracé par quart de seconde, racine signée du rapport au maximum | id. |
| `catalogue.bin` | dix octets par séisme : jour, minute, latitude, longitude, magnitude, profondeur | BCSF-Rénass, à citer |
| `cotes.json` | côtes et frontières | Natural Earth, domaine public |

`../relais/seismes.py prendre DOSSIER` télécharge tout (`ws.resif.fr`, `api.franceseisme.fr`, sans clé, une trentaine de Mo), `faire DOSSIER` écrit les fichiers.
Pour un autre séisme : changer `SEISME`, `DE`, `A`, relire les vitesses, réécrire les phrases (`PHR`, dans `carte.js`).

## Méthode

- Mouvement vertical. Les accéléromètres (réseau RA) sont intégrés en vitesse. Filtre de 0,8 à 9 Hz. Sensibilité globale de l'instrument, sans correction fine de sa réponse.
- **Onde rapide** : premières arrivées repérées sur 225 stations. De 20 à 150 km : 6,33 km/s. De 250 à 700 km : 7,96 km/s, soit l'onde réfractée sous la croûte ;
  écart médian à la droite d'une demi-seconde. Les deux droites se croisent vers 140 km.
- **Onde forte** : heure de la plus forte secousse de chaque station, 3,17 km/s, écart médian de 4 s.
- Six capteurs écartés : cinq sont en hauteur dans des bâtiments (hôtel de ville de Grenoble, tour Ophite à Lourdes), un a un étalonnage douteux (La Bastide-des-Jourdans).

## Deux constats, et ce qui les appuie

- **Grenoble** : 3 à 7 fois la vitesse mesurée au Musée Dauphinois, seul site au rocher de la ville
  ([fiche de la station OGMU](https://medihal.archives-ouvertes.fr/hal-02959816)). L'amplification par les sédiments de la vallée est bien documentée.
- **La Corse** : l'onde forte y manque presque. La mer Ligure est connue pour l'arrêter
  ([Shapiro et al., 1996](https://www.isterre.fr/IMG/pdf/NS-LIGURE-PEPI-1996.pdf)).

## Limites

- Magnitudes locales (MLv) : 5,3 pour La Laigne, contre 4,9 en magnitude de moment. Les dessins et les comptes utilisent la magnitude arrondie au dixième.
- Le service du catalogue commence en 1980. Le réseau s'est densifié depuis : les petits séismes anciens manquent en partie. Ne pas comparer leur nombre d'une époque à l'autre.
- Le catalogue déborde sur les pays voisins, où il est moins complet. Tirs de carrière, explosions et séismes provoqués sont retirés d'après leur étiquette.
