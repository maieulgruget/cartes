/* Réglages du thème « Étoiles » de La Réunion, partagés par la carte de l'île (reunion/) et par la carte du ciel (etoiles/).
   Noirceur du ciel : reunion/lueur.json, préparé par relais/lueur.py (lumière vue du satellite). Positions des lieux : points de
   vue et parkings de la BD TOPO (IGN) ; tous se rejoignent par la route. */
window.ETOILES_REUNION = { fuseau: 'Indian/Reunion', lueur: (document.currentScript ? new URL('lueur.json', document.currentScript.src).href : 'lueur.json'),
    lieux: [
      { nom: 'Maïdo', ll: [55.38795, -21.07101], note: 'Belvédère au-dessus de Mafate, au bout de la route du Maïdo.' },
      { nom: 'Pas de Bellecombe', ll: [55.6853, -21.22545], note: 'Face au volcan ; l\'accès peut être fermé en cas d\'éruption.' },
      { nom: 'Plaine des Sables', ll: [55.64978, -21.23116], note: 'Depuis la table d\'orientation du Pas des Sables, sur la route du volcan.' },
      { nom: 'Nez de Bœuf', ll: [55.62305, -21.20429], note: 'Belvédère sur la rivière des Remparts, route du volcan.' },
      { nom: 'Fenêtre des Makes', ll: [55.43296, -21.18515], note: 'Point de vue sur Cilaos, au bout de la route forestière.' },
      { nom: 'Observatoire des Makes', ll: [55.40957, -21.19911], note: 'L\'observatoire astronomique de l\'île propose des soirées publiques, sur réservation.' },
      { nom: 'Bélouve', ll: [55.53595, -21.06041], note: 'Point de vue sur Salazie, à côté du gîte.' },
      { nom: 'Bois Court', ll: [55.53684, -21.19048], note: 'Belvédère au-dessus de Grand Bassin.' },
      { nom: 'Cap Méchant', ll: [55.71164, -21.3749], note: 'Au bord de la mer, face au sud.' },
      { nom: 'Puits Arabe', ll: [55.80327, -21.34036], note: 'Au bord de la mer, sur la côte la moins habitée.' }
    ],
    note: 'Sous cette latitude, la Croix du Sud et les Nuages de Magellan se voient vers le sud, Orion passe presque au-dessus de la tête.',
    saison: (mois) => mois === 4 ? 'En avril, les jeunes pétrels de Barau s\'envolent et la lumière les fait tomber : garde ta lampe basse, et appelle la SEOR (02 62 20 46 65) si tu en trouves un au sol.' : '' };
