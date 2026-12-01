/* Réglages de la carte : c'est le seul fichier à retoucher pour changer les textes, les couleurs ou les fichiers lus.
   Le reste (carte.js, style.css, fond.json, lib/) n'a pas à être modifié pour mettre la carte à jour. */
window.REGLAGES = {
  titre: 'Cétacés de La Réunion',
  sousTitre: 'Les rencontres des équipes de Globice en mer',

  // Les fichiers lus par la carte. Pour mettre la carte à jour, on remplace ces fichiers par un nouvel export,
  // en gardant les mêmes noms de colonnes (voir LISEZMOI.md).
  observations: 'donnees/observations.csv',
  effort: 'donnees/effort.csv',          // facultatif : sans ce fichier, la vue « Fréquentation » disparaît

  // Ouverture de la carte : l'emprise à montrer [[ouest, sud], [est, nord]], en degrés
  emprise: [[55.05, -21.48], [55.86, -20.86]],

  // Couleurs des espèces. Au-delà de trois couleurs, l'œil ne les distingue plus sûrement (ni les daltoniens) :
  // les autres espèces gardent leur nom dans la liste et dans les fiches, et s'affichent en gris.
  especes: [
    { nom: 'Baleine à bosse', couleur: '#e0602a' },
    { nom: "Grand dauphin de l'Indo-Pacifique", couleur: '#2a6fc9' },
    { nom: 'Dauphin à long bec', couleur: '#00a383' }
  ],
  couleurAutres: '#7d8a96',

  regles: `<p>À l'approche des baleines et des dauphins :</p>
    <ul>
      <li>moteur au point mort à moins de <b>100 m</b> d'une baleine, <b>50 m</b> d'un dauphin ;</li>
      <li>à moins de 300 m : <b>4 nœuds</b> au plus, <b>trois bateaux</b> au plus ;</li>
      <li><b>drone</b> aérien ou sous-marin : jamais à moins de <b>100 m</b> des animaux ;</li>
      <li>du 1<sup>er</sup> juillet au 30 septembre : observation de 9 h à 16 h, mise à l'eau de 9 h à 13 h, à 15 m au moins,
        jamais dans la réserve marine.</li>
    </ul>`,

  source: `Observations : Globice, rencontres de 2008 à 2018 et grille de prospection de 2 km de 2008 à 2022, publiées
    en données ouvertes sur Sextant (Ifremer). Fond de plan : Plan IGN, Géoplateforme.`,

  // Bandeau affiché en haut du panneau ; le laisser vide ('') une fois la carte adoptée.
  bandeau: 'Maquette de travail, proposée à Globice pour discussion.'
};
