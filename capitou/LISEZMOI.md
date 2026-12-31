# Le Capitou à hauteur de piéton

Maquette 3D (décembre 2026) du vieux Capitou, à Mandelieu-la-Napoule : on marche dans les rues, sur téléphone ou sur ordinateur.
Essai personnel, pour voir jusqu'où vont les données ouvertes seules, sans levé de drone. Page autonome : tout est dans ce
dossier. Rien n'est appelé ailleurs, sauf Panoramax quand on touche « Voir la photo ».

L'aspect suit la hauteur de l'œil, avec les mêmes données :

- **De haut**, la maquette se lit comme une carte : toits, rues, herbe et arbres simplifiés, alentours estompés.
- **À pied**, elle devient réaliste : brins d'herbe en relief là où la photo aérienne montre de l'herbe, feuillages, écorces, feuilles
  mortes, grain de l'enrobé. Le passage se fait pendant la descente.
- **Partout**, une façade inventée reste couleur plâtre : on voit d'un coup d'œil ce qui est lu et ce qui est supposé.

Deux habillages des façades :

- **En volume** : ouvertures, volets, balcons, stores et enseignes construits en 3D, à la place, à la taille et à la couleur lues
  sur les photos de rue.
- **Photo** : la photo de rue redressée, sur les murs qui en ont une bonne. Les autres gardent leur façade en volume.

Se déplacer :

- **À pied** : la manette pour marcher, un doigt pour regarder. Pincer, ou reculer à la molette, fait prendre de la hauteur.
- **Vue d'ensemble** : un doigt tourne, deux doigts zooment et déplacent ; à la souris, clic gauche, molette et clic droit. L'endroit
  pincé reste en place. Pour descendre dans une rue : zoomer dessus jusqu'en bas, la toucher deux fois, ou la toucher puis « Marcher ici ».

Un volet compare la maquette à la photo aérienne : « Afficher », puis « Photo 2024 », et on fait glisser la limite. D'un côté la
maquette, de l'autre l'ortho THR de la Région Sud posée sur le sol et les toits. Les arbres et le mobilier de la maquette s'y posent
aussi ; « Objets sur la photo » les retire. Les murs restent ceux de la maquette. La place a été refaite entre la photo (2024) et la
maquette (décembre 2026) : c'est là que les deux côtés diffèrent.

« Ouvrir un relevé », dans « Afficher », remplace les façades inventées par celles lues dans un maillage photogrammétrique (relevé par
drone, par exemple). Les façades déjà relevées à la main restent. Le fichier vient de `../relais/maillage/` ; le navigateur le lit sur place, il n'est envoyé nulle part.

Adresse d'une vue : `?lieu=` (`avenue`, `place`, `monument`, `ruelle`, `cafe`, `eglise`, `pain`, `sud`), `&heure=20.5`, `&hab=1`
(photo), `&vue=1` (vue d'ensemble), `&prov=1` (lu ou inventé), `&photo=50`
(volet de comparaison, à 50 % de l'écran).

## Comment c'est fait

1. **Bâtiments.** Emprises de la BD TOPO, toits en pans plans ajustés sur le modèle de surface du LiDAR HD (50 cm), débords de toit
   sur les côtés libres. Chaque pan est un polygone aux bords droits ; deux pans se rejoignent sur leur faîtage, ou par un petit mur
   s'ils sont à des hauteurs différentes. Ce qui dépasse d'un toit sur moins de 4 m² est une cheminée ou un édicule. Les toits portent la photo
   aérienne à 5 cm de la Région Sud, débarrassée de ses ombres : chaque pan est ramené à sa clarté courante.
2. **Photos.** Photos à 360° de Panoramax. Leur position GPS ne suffit pas : chacune est recalée en comparant la ligne des toits
   qu'on y voit à celle calculée sur le LiDAR, puis toutes ensemble, le même détail d'un mur devant tomber au même endroit d'une
   photo à l'autre.
3. **Façades.** Chaque mur vu d'assez près est redressé dans son plan, avec un quadrillage au mètre. Les éléments sont relevés à
   l'œil dans `../relais/capitou/releve.txt`, une ligne par mur.
4. **Mobilier.** Chaque objet est placé en croisant plusieurs photos de rue, dans `../relais/capitou/mobilier_releve.txt`. Potelets :
   chaque point du sol est essayé comme pied d'un potelet dans toutes les photos à la fois. Cette recherche en retrouve deux sur trois,
   avec beaucoup d'intrus ; le tri et le reste sont faits à l'œil. Lampadaires, abribus, fontaine, kiosques : pied ou axe pointé dans
   deux à quatre photos. Bancs : photo aérienne. Panneaux : détections publiées par Panoramax, croisées puis contrôlées.
5. **Arbres.** Un par un dans le LiDAR, puis contrôlés sur la photo aérienne : 234 faux arbres écartés (balcons et bords de toit),
   47 véhicules, et 33 arbres taillés ou petits érables relevés à la main autour de la place, que le LiDAR confondait. La teinte de chaque houppier
   vient de la photo, sauf pour les arbres nus en hiver.
6. **Sol.** Autour de la place, les bordures sont relevées sur une mosaïque des photos de rue et calées sur le pied des potelets.
   Ailleurs, la BD TOPO dit où passent les rues, et la photo aérienne à 5 cm donne leurs bords, parkings compris. Ses ombres sont
   d'abord retrouvées par le relief et la hauteur du soleil, puis éclaircies. Un classement appris sur une soixantaine d'exemples
   choisis à l'œil y sépare ensuite l'herbe, l'enrobé et le sol clair (terre, gravier, dalles). Sous les arbres, qui cachent le sol,
   on prolonge ce qui les entoure. Chaque nature garde la couleur que donne la photo, sans voitures ni ombres ; les marquages sont
   redessinés à leur place. Là où le quartier a été refait depuis 2024, ce sont les photos de rue de 2026 qui font foi.
7. **Végétation à l'écran.** Un houppier est un groupe de boules : nues vues de haut, couvertes de feuilles à pied. L'herbe est semée par
   carreaux de 5 m autour du promeneur. Si l'appareil peine, il dessine moins de feuilles et de brins, puis une image moins fine.

Coordonnées de la scène : Lambert-93 moins (1 018 260, 6 280 820), x vers l'est, y vers le nord, altitudes IGN69.

## Ce qui est lu, ce qui est inventé

Le bouton « Afficher », puis « Lu ou inventé ? », le montre mur par mur.

- **Lu** : volumes, toits et cheminées ; aspect des toits ; 175 façades relevées sur 144 photos (1 268 éléments) ; 147 façades
  habillées d'une photo ; 157 objets de mobilier ; la place, la taille et souvent la teinte de 1 022 arbres ; la nature du sol et les marquages.
- **Inventé** : les profondeurs (creux des fenêtres, avancée des balcons : valeurs courantes), toutes les façades sans photo,
  les brins d'herbe, le feuillage et l'espèce des arbres, le dessin des lampadaires, du kiosque et du monument, les intérieurs derrière les vitrines.

Seuls 10 % de la surface des murs du secteur sont vus par une photo exploitable : Panoramax suit les rues passantes. Le manque de
photos est la première limite de la maquette.

## Contrôles

- Toits : écart médian de 2 cm au LiDAR ; il dépasse 8 cm pour un bâtiment sur dix. C'est l'écart au LiDAR qui a servi à les ajuster, pas une
  mesure indépendante.
- Nature du sol : 80 points tirés au hasard hors du centre, jugés à l'œil sur la photo aérienne. 74 étaient lisibles, 67 justes (neuf
  sur dix). Les erreurs sont surtout du sol clair pris pour de l'enrobé, ou l'inverse. Au centre, rien n'est mesuré.
- Photo aérienne et LiDAR : autour de la place, la demi-douzaine de cheminées regardées tombe sur celles de la photo. Mesuré par
  pâté de maisons, l'écart entre le bord des toits et la photo est de l'ordre de 30 cm, sans direction constante : aucun recalage
  n'a été fait.
- Mobilier : reporté objet par objet dans les photos de rue. Les rayons d'un même objet se croisent le plus souvent à moins de 20 cm ;
  les neuf potelets du bord de la placette ressortent à intervalles de 1,7 à 2,1 m. Dans la première version, un potelet sur deux
  était à plus de 90 cm de sa place, et les deux abribus à 2 et 3 m. Quelques panneaux loin des photos n'ont pas pu être contrôlés.
- 84 façades redressées ont été écartées à l'œil comme photo à montrer : photo décalée, voiture ou passant devant, nom d'une personne.
- Façades « en volume » : contrôlées à l'écran contre les photos, sans mesure sur place.

## Avec un maillage photogrammétrique

Les photos de rue ne voient qu'un mur sur dix. Un relevé par drone en voit bien plus. `../relais/maillage/relever.py` y lit les façades et
le mobilier, sur l'ordinateur de celui qui a le fichier, et en tire un relevé que cette page sait ouvrir, un modèle 3D et un tableau.

## Limites

C'est une maquette, pas un document de mesure. Des objets manquent. Le LiDAR date de 2022, la photo aérienne de 2024, les
photos de rue de novembre et décembre 2026 : la place a été refaite entre-temps, et le volet le montre.
OpenStreetMap n'a pas été utilisé. Essayée dans Chrome, à la taille d'un téléphone et d'un écran d'ordinateur ; la fluidité sur un
vrai téléphone reste à vérifier.

## Corriger une façade ou un objet

Modifier sa ligne dans `relais/capitou/releve.txt` (façades) ou `relais/capitou/mobilier_releve.txt` (mobilier) ; le format est rappelé
en tête de chaque fichier. Puis relancer les étapes concernées : voir `relais/capitou/LISEZMOI.md`.

## Sources et licences

- IGN : LiDAR HD, BD TOPO, BD ORTHO, Parcellaire Express, Admin Express (Licence Ouverte 2.0).
- Région Sud : ortho THR 06, 5 cm, prises de vue 2024, mise à jour du 13 janvier 2026 (Datasud, Licence Ouverte 2.0).
- Panoramax : photos de la DSIG de l'agglomération Cannes Lérins (Licence Ouverte 2.0).
- `lib/` : Three.js r188 (MIT), sans modification.
- Démarche inspirée de la maquette d'Avignon de Cartosphere, sans reprise de son code ni de ses données.

Maïeul Gruget, essai personnel, décembre 2026. Réalisé avec l'assistance de Claude (Anthropic).
