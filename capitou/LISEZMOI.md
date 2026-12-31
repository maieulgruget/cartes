# Le Capitou à hauteur de piéton

Maquette 3D (décembre 2026) du vieux Capitou, à Mandelieu-la-Napoule : on marche dans les rues, sur téléphone ou sur ordinateur.
Essai personnel, pour voir jusqu'où vont les données ouvertes seules, sans levé de drone. Page autonome : tout est dans ce
dossier. Rien n'est appelé ailleurs, sauf Panoramax quand on touche « Voir la photo ».

Trois habillages des façades :

- **En volume** : ouvertures, volets, balcons, stores et enseignes construits en 3D, à la place, à la taille et à la couleur lues
  sur les photos de rue.
- **Dessiné** : la photo redressée puis nettoyée (ombres effacées, enduit aplati, voitures retirées quand c'est possible).
- **Photo** : la photo redressée telle quelle.

Et huit filtres, comme pour une photo (`filtres.js`) : crayon, plan bleu, aquarelle, maquette blanche, doré, miniature, noir et blanc,
ancien. L'image est dessinée à part puis reprise d'un coup ; les données ne changent pas. Au crayon, en plan bleu ou en blanc, la
maquette se présente pour ce qu'elle est, un dessin et non un relevé. Les traits viennent des profondeurs : une arête est l'endroit
où deux faces voisines n'ont pas la même orientation.

Adresse d'une vue : `?lieu=` (`avenue`, `place`, `monument`, `ruelle`, `cafe`, `eglise`, `pain`, `sud`), `&heure=20.5`, `&hab=1`
(dessiné) ou `2` (photo), `&vue=1` (vue d'ensemble), `&prov=1` (lu ou inventé), `&filtre=`
(`crayon`, `plan`, `aquarelle`, `blanche`, `dore`, `miniature`, `noir`, `ancien`).

## Comment c'est fait

1. **Bâtiments.** Emprises de la BD TOPO, toits en pans plans ajustés sur le modèle de surface du LiDAR HD (50 cm), débords de toit
   sur les côtés libres. Ce qui dépasse d'un toit sur moins de 4 m² est une cheminée ou un édicule.
2. **Photos.** Photos à 360° de Panoramax. Leur position GPS ne suffit pas : chacune est recalée en comparant la ligne des toits
   qu'on y voit à celle calculée sur le LiDAR, puis toutes ensemble, le même détail d'un mur devant tomber au même endroit d'une
   photo à l'autre.
3. **Façades.** Chaque mur vu d'assez près est redressé dans son plan, avec un quadrillage au mètre. Les éléments sont relevés à
   l'œil dans `../relais/capitou/releve.txt`, une ligne par mur.
4. **Mobilier.** Panneaux : détections publiées par Panoramax, placées en croisant les photos. Potelets et lampadaires : croisement
   de photos. Le reste : lecture sur photo. Arbres : un par un dans le LiDAR.
5. **Sol.** Chaussées, trottoirs et place : limites lues sur une mosaïque des photos de rue ; ailleurs, BD TOPO et cadastre.

Coordonnées de la scène : Lambert-93 moins (1 018 260, 6 280 820), x vers l'est, y vers le nord, altitudes IGN69.

## Ce qui est lu, ce qui est inventé

Le bouton « Afficher », puis « Lu ou inventé ? », le montre mur par mur.

- **Lu** : volumes, toits et cheminées ; 175 façades relevées sur 144 photos (1 268 éléments) ; 147 façades habillées d'une photo ;
  128 objets de mobilier ; la place et la taille de 1 260 arbres.
- **Inventé** : les profondeurs (creux des fenêtres, avancée des balcons : valeurs courantes), toutes les façades sans photo, le
  feuillage et l'espèce des arbres, le dessin des lampadaires, du kiosque et du monument, les intérieurs derrière les vitrines.

Seuls 10 % de la surface des murs du secteur sont vus par une photo exploitable : Panoramax suit les rues passantes. Le manque de
photos est la première limite de la maquette.

## Contrôles

- Toits : écart médian de 2 cm au LiDAR, 9 cm pour un bâtiment sur dix. C'est l'écart au LiDAR qui a servi à les ajuster, pas une
  mesure indépendante.
- 84 façades redressées ont été écartées à l'œil comme texture : photo décalée, voiture ou passant devant, nom d'une personne.
- Façades « en volume » : contrôlées à l'écran contre les photos, sans mesure sur place.

## Limites

C'est une maquette, pas un document de mesure. Des objets manquent. Le LiDAR date de 2022, les photos de novembre et décembre 2026.
OpenStreetMap n'a pas été utilisé. Essayée dans Chrome, à la taille d'un téléphone et d'un écran d'ordinateur ; la fluidité sur un
vrai téléphone reste à vérifier.

## Corriger une façade

Modifier sa ligne dans `relais/capitou/releve.txt` (le format est rappelé en tête du fichier), puis relancer l'export : voir
`relais/capitou/LISEZMOI.md`.

## Sources et licences

- IGN : LiDAR HD, BD TOPO, BD ORTHO, Parcellaire Express, Admin Express (Licence Ouverte 2.0).
- Panoramax : photos de la DSIG de l'agglomération Cannes Lérins (Licence Ouverte 2.0).
- `lib/` : Three.js r188 (MIT). Seule l'adresse d'import d'`OrbitControls.js` a été changée.
- Démarche inspirée de la maquette d'Avignon de Cartosphere, sans reprise de son code ni de ses données.

Maïeul Gruget, essai personnel, décembre 2026. Réalisé avec l'assistance de Claude (Anthropic).
