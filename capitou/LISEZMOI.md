# Le Capitou à hauteur de piéton

Maquette 3D (décembre 2026) du vieux Capitou, à Mandelieu-la-Napoule : on marche dans les rues, sur téléphone ou sur ordinateur.
Essai personnel, pour voir jusqu'où vont les données ouvertes seules, sans levé de drone. Page autonome : tout est dans ce
dossier. Rien n'est appelé ailleurs, sauf Panoramax quand on touche « Voir la photo ».

Trois habillages des façades :

- **En volume** : ouvertures, volets, balcons, stores et enseignes construits en 3D, à la place, à la taille et à la couleur lues
  sur les photos de rue.
- **Dessiné** : la photo redressée puis nettoyée (ombres effacées, enduit aplati, voitures retirées quand c'est possible).
- **Photo** : la photo redressée telle quelle.

Un volet compare la maquette à la photo aérienne : « Afficher », puis « Photo 2024 », et on fait glisser la limite. D'un côté la
maquette, de l'autre l'ortho THR de la Région Sud posée sur le sol et les toits, sans arbres ni mobilier. Les murs restent ceux de la
maquette.

Adresse d'une vue : `?lieu=` (`avenue`, `place`, `monument`, `ruelle`, `cafe`, `eglise`, `pain`, `sud`), `&heure=20.5`, `&hab=1`
(dessiné) ou `2` (photo), `&vue=1` (vue d'ensemble), `&prov=1` (lu ou inventé), `&photo=50`
(volet de comparaison, à 50 % de l'écran).

## Comment c'est fait

1. **Bâtiments.** Emprises de la BD TOPO, toits en pans plans ajustés sur le modèle de surface du LiDAR HD (50 cm), débords de toit
   sur les côtés libres. Ce qui dépasse d'un toit sur moins de 4 m² est une cheminée ou un édicule. Les toits portent la photo
   aérienne à 5 cm de la Région Sud, débarrassée de ses ombres : chaque pan est ramené à sa clarté courante.
2. **Photos.** Photos à 360° de Panoramax. Leur position GPS ne suffit pas : chacune est recalée en comparant la ligne des toits
   qu'on y voit à celle calculée sur le LiDAR, puis toutes ensemble, le même détail d'un mur devant tomber au même endroit d'une
   photo à l'autre.
3. **Façades.** Chaque mur vu d'assez près est redressé dans son plan, avec un quadrillage au mètre. Les éléments sont relevés à
   l'œil dans `../relais/capitou/releve.txt`, une ligne par mur.
4. **Mobilier.** Panneaux : détections publiées par Panoramax, placées en croisant les photos. Potelets et lampadaires : croisement
   de photos. Le reste : lecture sur photo. Arbres : un par un dans le LiDAR, puis contrôlés sur la photo aérienne,
   qui en a écarté 244 : balcons et bords de toit pris pour
   de la végétation, contrôlés à l'œil sur un échantillon.
5. **Sol.** Chaussées, trottoirs et place : limites lues sur une mosaïque des photos de rue ; ailleurs, BD TOPO et cadastre.
   Jardins : photo aérienne adoucie.

Coordonnées de la scène : Lambert-93 moins (1 018 260, 6 280 820), x vers l'est, y vers le nord, altitudes IGN69.

## Ce qui est lu, ce qui est inventé

Le bouton « Afficher », puis « Lu ou inventé ? », le montre mur par mur.

- **Lu** : volumes, toits et cheminées ; aspect des toits ; 175 façades relevées sur 144 photos (1 268 éléments) ; 147 façades
  habillées d'une photo ; 128 objets de mobilier ; la place et la taille de 1 023 arbres.
- **Inventé** : les profondeurs (creux des fenêtres, avancée des balcons : valeurs courantes), toutes les façades sans photo, le
  feuillage et l'espèce des arbres, le dessin des lampadaires, du kiosque et du monument, les intérieurs derrière les vitrines.

Seuls 10 % de la surface des murs du secteur sont vus par une photo exploitable : Panoramax suit les rues passantes. Le manque de
photos est la première limite de la maquette.

## Contrôles

- Toits : écart médian de 2 cm au LiDAR, 9 cm pour un bâtiment sur dix. C'est l'écart au LiDAR qui a servi à les ajuster, pas une
  mesure indépendante.
- Photo aérienne et LiDAR : autour de la place, la demi-douzaine de cheminées regardées tombe sur celles de la photo. Mesuré par pâté de maisons, l'écart
  entre le bord des toits et la photo est de l'ordre de 30 cm, sans direction constante : aucun recalage n'a été fait.
- 84 façades redressées ont été écartées à l'œil comme texture : photo décalée, voiture ou passant devant, nom d'une personne.
- Façades « en volume » : contrôlées à l'écran contre les photos, sans mesure sur place.

## Limites

C'est une maquette, pas un document de mesure. Des objets manquent. Le LiDAR date de 2022, la photo aérienne de 2024, les
photos de rue de novembre et décembre 2026 : la place a été refaite entre-temps, et le volet le montre.
OpenStreetMap n'a pas été utilisé. Essayée dans Chrome, à la taille d'un téléphone et d'un écran d'ordinateur ; la fluidité sur un
vrai téléphone reste à vérifier.

## Corriger une façade

Modifier sa ligne dans `relais/capitou/releve.txt` (le format est rappelé en tête du fichier), puis relancer l'export : voir
`relais/capitou/LISEZMOI.md`.

## Sources et licences

- IGN : LiDAR HD, BD TOPO, BD ORTHO, Parcellaire Express, Admin Express (Licence Ouverte 2.0).
- Région Sud : ortho THR 06, 5 cm, prises de vue 2024, mise à jour du 13 janvier 2026 (Datasud, Licence Ouverte 2.0).
- Panoramax : photos de la DSIG de l'agglomération Cannes Lérins (Licence Ouverte 2.0).
- `lib/` : Three.js r188 (MIT). Seule l'adresse d'import d'`OrbitControls.js` a été changée.
- Démarche inspirée de la maquette d'Avignon de Cartosphere, sans reprise de son code ni de ses données.

Maïeul Gruget, essai personnel, décembre 2026. Réalisé avec l'assistance de Claude (Anthropic).
