# Le Capitou à hauteur de piéton

Maquette 3D (décembre 2026, toits et murs refaits en janvier 2027) du vieux Capitou, à Mandelieu-la-Napoule : on marche dans les rues,
sur téléphone ou sur ordinateur.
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

1. **Murs.** Emprises de la BD TOPO. Elles sont souvent à 40 ou 50 cm de la vraie façade : chaque pâté de maisons est déplacé d'un bloc
   pour passer sous les toits vus par le LiDAR, puis chaque mur est posé sur sa façade quand les points du LiDAR ou les photos de rue
   la voient nettement. Là où l'emprise déborde sur un jardin ou une rue, elle est réduite.
2. **Toits.** Calculés sur les points du LiDAR HD avec Roofer, le logiciel libre de la TU Delft qui a servi à la 3DBAG des Pays-Bas,
   complété par un calcul maison pour les pans et les cheminées qu'il laisse de côté. Ce calcul est fait à part et n'est pas publié ici :
   seul son résultat l'est, dans `../relais/capitou/toits_lidar.json.gz`. Pour 18 bâtiments, un montage plus simple sur le modèle de surface
   reste meilleur. Deux pans se rejoignent sur leur faîtage, ou par un petit mur s'ils sont à des hauteurs différentes. Sur les immeubles,
   les bandes basses que le LiDAR prend sur les balcons, au ras de la façade, sont remplacées par le prolongement du toit. Les toits portent
   la photo aérienne à 5 cm de la Région Sud, débarrassée de ses ombres : chaque pan est ramené à sa clarté courante.
3. **Volumes ajoutés.** Neuf volumes absents de la BD TOPO : deux auvents, un préau, un pavillon, une véranda, une annexe, un abri et deux
   blocs du cimetière. Chacun est vu par le LiDAR de 2022, et encore sur la photo de 2024 ou les photos de rue de 2026. Aucune fenêtre n'y est
   inventée. Le fronton de l'église est dessiné d'après une photo de rue.
4. **Photos.** Photos à 360° de Panoramax. Leur position GPS ne suffit pas : chacune est recalée en comparant la ligne des toits
   qu'on y voit à celle calculée sur le LiDAR, puis toutes ensemble, le même détail d'un mur devant tomber au même endroit d'une
   photo à l'autre.
5. **Façades.** Chaque mur vu d'assez près est redressé dans son plan, avec un quadrillage au mètre. Les éléments sont relevés à
   l'œil dans `../relais/capitou/releve.txt`, une ligne par mur.
6. **Mobilier.** Chaque objet est placé en croisant plusieurs photos de rue, dans `../relais/capitou/mobilier_releve.txt`. Potelets :
   chaque point du sol est essayé comme pied d'un potelet dans toutes les photos à la fois. Cette recherche en retrouve deux sur trois,
   avec beaucoup d'intrus ; le tri et le reste sont faits à l'œil. Lampadaires, abribus, fontaine, kiosques : pied ou axe pointé dans
   deux à quatre photos. Bancs : photo aérienne. Panneaux : détections publiées par Panoramax, croisées puis contrôlées.
7. **Arbres.** Un par un dans le LiDAR, puis contrôlés sur la photo aérienne : 333 faux arbres écartés (balcons, stores et bords de toit),
   39 véhicules, et 33 arbres taillés ou petits érables relevés à la main autour de la place, que le LiDAR confondait. La teinte de chaque houppier
   vient de la photo, sauf pour les arbres nus en hiver.
8. **Sol.** Autour de la place, les bordures sont relevées sur une mosaïque des photos de rue et calées sur le pied des potelets.
   Ailleurs, la BD TOPO dit où passent les rues, et la photo aérienne à 5 cm donne leurs bords, parkings compris. Ses ombres sont
   d'abord retrouvées par le relief et la hauteur du soleil, puis éclaircies. Un classement appris sur une soixantaine d'exemples
   choisis à l'œil y sépare ensuite l'herbe, l'enrobé et le sol clair (terre, gravier, dalles). Sous les arbres, qui cachent le sol,
   on prolonge ce qui les entoure. Chaque nature garde la couleur que donne la photo, sans voitures ni ombres ; les marquages sont
   redessinés à leur place. Là où le quartier a été refait depuis 2024, ce sont les photos de rue de 2026 qui font foi.
9. **Végétation à l'écran.** Un houppier est un groupe de boules : nues vues de haut, couvertes de feuilles à pied. L'herbe est semée par
   carreaux de 5 m autour du promeneur. Si l'appareil peine, il dessine moins de feuilles et de brins, puis une image moins fine.

Coordonnées de la scène : Lambert-93 moins (1 018 259,75, 6 280 820,25), x vers l'est, y vers le nord, altitudes IGN69. Ce point est choisi
pour que les mailles du modèle soient celles de l'IGN.

## Ce qui est lu, ce qui est inventé

Le bouton « Afficher », puis « Lu ou inventé ? », le montre mur par mur.

- **Lu** : volumes, toits et cheminées ; aspect des toits ; 181 façades relevées sur 150 photos (1 342 éléments) ; 150 façades
  habillées d'une photo ; 155 objets de mobilier ; la place, la taille et souvent la teinte de 915 arbres ; la nature du sol et les marquages.
- **Inventé** : les profondeurs (creux des fenêtres, avancée des balcons : valeurs courantes), toutes les façades sans photo,
  les brins d'herbe, le feuillage et l'espèce des arbres, le dessin des lampadaires, du kiosque et du monument, les intérieurs derrière les vitrines.

Seuls 10 % de la surface des murs du secteur sont vus par une photo exploitable : Panoramax suit les rues passantes. Le manque de
photos est la première limite de la maquette.

## Contrôles

- Toits : comparés à 86 330 points du LiDAR mis de côté avant le calcul, un sur dix. 93 % sont à moins de 20 cm du modèle (81 % dans la
  version de décembre), 2 % à plus d'un mètre (6 %) ; l'écart médian passe de 7 à 2 cm. Sur les bâtiments bas, ceux du village : 98 % et 0,3 %.
  Les plus gros écarts restants sont des choses disparues depuis 2022, comme un bâtiment provisoire et une pergola. Ces points viennent du même
  levé que le calcul : ils disent si les toits suivent le LiDAR, pas s'ils sont à jour.
- Murs : sur 58 façades assez nettes, les photos de rue donnent seules la distance entre le mur du modèle et la vraie façade. Médiane : 40 cm en
  décembre, 20 cm après le déplacement par pâté, qui n'utilise pas ces photos. Les murs ont ensuite été posés un par un, et les photos
  recalées dessus : il reste 8 cm sur 74 façades, mais cette dernière mesure n'est plus indépendante.
- Erreur corrigée en janvier 2027 : le relief et le modèle de surface de l'IGN étaient lus entre deux mailles, ce qui décalait de 25 cm vers
  l'est et de 25 cm vers le sud les toits, les arbres et ce qu'on lisait sur les photos de rue.
- Nature du sol : 80 points tirés au hasard hors du centre, jugés à l'œil sur la photo aérienne. 74 étaient lisibles, 67 justes (neuf
  sur dix). Les erreurs sont surtout du sol clair pris pour de l'enrobé, ou l'inverse. Au centre, rien n'est mesuré.
- Photo aérienne et LiDAR : la photo montre les bâtiments un peu penchés. Le bord des toits y est décalé d'une soixantaine de centimètres pour une
  maison et d'un bon mètre pour les plus grands immeubles (médianes sur 52 bâtiments), dans un sens qui change d'un endroit à l'autre. La photo
  habille les toits ; elle ne sert pas à les placer.
- Mobilier : reporté objet par objet dans les photos de rue. Les rayons d'un même objet se croisent le plus souvent à moins de 20 cm ;
  les neuf potelets du bord de la placette ressortent à intervalles de 1,7 à 2,1 m. Dans la première version, un potelet sur deux
  était à plus de 90 cm de sa place, et les deux abribus à 2 et 3 m. Quelques panneaux loin des photos n'ont pas pu être contrôlés.
- 96 façades redressées ont été écartées à l'œil comme photo à montrer : photo décalée, voiture ou passant devant, nom d'une personne,
  linge aux fenêtres. Sur quinze autres, une voiture, un passant ou un numéro de téléphone a été effacé.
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
- Roofer, TU Delft (github.com/3DBAG/roofer), pour le calcul des toits ; le logiciel n'est pas dans le dépôt.
- Région Sud : ortho THR 06, 5 cm, prises de vue 2024, mise à jour du 13 janvier 2026 (Datasud, Licence Ouverte 2.0).
- Panoramax : photos de la DSIG de l'agglomération Cannes Lérins (Licence Ouverte 2.0).
- `lib/` : Three.js r188 (MIT), sans modification.
- Démarche inspirée de la maquette d'Avignon de Cartosphere, sans reprise de son code ni de ses données.

Maïeul Gruget, essai personnel, décembre 2026 et janvier 2027. Réalisé avec l'assistance de Claude (Anthropic).
