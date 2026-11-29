/* Réglages du thème « Baleines » de La Réunion (espèces, règles d'approche, sources), partagés par la carte de l'île
   (reunion/) et par la carte des baleines (baleines/) : un seul texte, deux cartes. */
window.BALEINES_REUNION = {
    url: (document.currentScript ? new URL('baleines.json', document.currentScript.src).href : 'baleines.json'), vue: { center: [55.25, -21.12], zoom: 10.4 },
    especes: [
      { k: 'B', nom: 'Baleine à bosse', col: 3, dessin: 'bosse', saison: 'Elles sont là de juin à octobre, le gros de la saison de juillet à septembre' },
      { k: 'I', nom: 'Grand dauphin de l\'Indo-Pacifique', col: 7, dessin: 'dauphin', note: 'Toute l\'année, près du bord, surtout sur la côte ouest.' },
      { k: 'L', nom: 'Dauphin à long bec', col: 4, dessin: 'longbec', note: 'En grands bancs, connus pour leurs sauts en vrille.' },
      { k: 'G', nom: 'Grand dauphin', col: 6, dessin: 'dauphin', note: 'Plus gros, plus au large que son cousin de l\'Indo-Pacifique.' },
      { k: 'T', nom: 'Dauphin tacheté', col: 5, dessin: 'tachete', note: 'Au large, plus rarement vu.' },
      { k: 'R', nom: 'Autres espèces', col: 0, dessin: 'autre', note: 'Espèces plus rares : cachalot, globicéphale, baleine à bec…' }
    ],
    regles: `· moteur au point mort à moins de <b>100 m</b> d'une baleine, <b>50 m</b> d'un dauphin ;<br>
      · à moins de 300 m : <b>4 nœuds</b> au plus, <b>trois bateaux</b> au plus ;<br>
      · <b>drone</b> aérien ou sous-marin : jamais à moins de <b>100 m</b> des animaux ;<br>
      · du 1er juillet au 30 septembre : observation de 9 h à 16 h, mise à l'eau de 9 h à 13 h, à 15 m au moins, jamais dans la réserve marine.`,
    source: 'Observations de Globice, 2008-2018 ; grille de prospection 2008-2022 (Sextant, Ifremer).',
    aide: 'Les données sont celles de Globice, l\'association réunionnaise qui suit les cétacés en mer depuis 2008, publiées en données ouvertes sur Sextant (Ifremer). Les couleurs disent où l\'on voit l\'espèce le plus souvent, en observations pour 100 km parcourus par les bateaux de Globice, sur la grille de 2 km de 2008 à 2022 : l\'effort de sortie est pris en compte, une zone très fréquentée par les bateaux n\'est donc pas avantagée. Une maille peu parcourue est ramenée vers la moyenne de l\'île, et celles de moins de 25 km parcourus ne sont pas peintes : les sorties partent surtout de la côte ouest, le reste de l\'île est peu connu, ce qui ne veut pas dire sans animaux. Les plages de couleur sont lissées entre mailles voisines, pour montrer des secteurs plutôt qu\'un damier. Chaque point est une rencontre du mois choisi, toutes années de 2008 à 2018 confondues ; en rose, un petit accompagnait l\'animal. La frise des mois compte les observations par sortie en mer, pour ne pas confondre la saison des baleines avec celle des bateaux, qui sortent bien plus en juillet et en août. Les animaux en mouvement sont un décor : ils nagent dans les mailles où l\'espèce est le plus souvent vue, en nombre suivant le mois, mais ne disent pas où sont les animaux aujourd\'hui. Règles d\'approche : résumé de l\'arrêté préfectoral n° 1098 du 27 juin 2025 et de son projet publié par l\'État ; seul le texte officiel fait foi.'
  };
