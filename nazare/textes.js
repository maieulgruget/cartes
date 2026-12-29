/* Les textes de la carte de Nazaré, en trois langues. Français, anglais, portugais du Portugal.
   Une clé manquante dans une langue se voit à l'essai : relais/verifier.mjs compare les trois listes. */
(function () {
  'use strict';
  const virgule = (v, n) => v.toFixed(n == null ? 1 : n).replace('.', ','), point = (v, n) => v.toFixed(n == null ? 1 : n);
  const BOUEES = 'https://monican.hidrografico.pt/previsao', lien = t => `<a href="${BOUEES}" target="_blank" rel="noopener">${t}</a>`;
  window.TEXTES = {
    fr: {
      page: 'Vagues — Nazaré, Praia do Norte', nombre: virgule, jours: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
      heure: (h, m) => m == null || m === '00' ? `${h} h` : `${h} h ${m}`,
      rose: ['du nord', 'du nord-nord-est', 'du nord-est', 'de l\'est-nord-est', 'de l\'est', 'de l\'est-sud-est', 'du sud-est', 'du sud-sud-est', 'du sud', 'du sud-sud-ouest', 'du sud-ouest', 'de l\'ouest-sud-ouest', 'de l\'ouest', 'de l\'ouest-nord-ouest', 'du nord-ouest', 'du nord-nord-ouest'],
      vues: {
        fort: ['Derrière le fort', 'le phare devant, la vague derrière'], plage: ['Au-dessus de la plage', 'du promontoire, face à Praia do Norte'], eau: ['Depuis l\'eau', 'la vague arrive sur la plage, le fort à droite'],
        norte: ['Praia do Norte', 'la plage des vagues géantes'], baie: ['Baie de Nazaré', 'la plage de la ville, à l\'abri du promontoire'], deux: ['Les deux plages', 'la géante et la calme, de part et d\'autre du fort'],
        canyon: ['Le canyon', 'du large jusqu\'au pied du fort'], tout: ['Toute la carte', ''], generale: ['Vue générale', 'les deux plages, la ville et la mer devant']
      },
      baieCourt: 'La baie', fortEtPhare: 'Fort et phare', port: 'Port', loinDit: ['Vue générale', 'Revenir au fort'],
      vitrine: { maintenant: 'devant Praia do Norte, maintenant', a: q => `devant Praia do Norte, ${q}`, dit: v => `Vagues de ${v} m devant Praia do Norte, dessinées à côté d'une personne de 1,75 m. Ouvrir la prévision.`, pic: (v, j) => `${v} m ${j}`, etsi: 'règle la mer', vider: 'le fond à sec', canyon: v => `houle × ${v}` },
      fonds: { p2021: ['Photo 2021', 'photographie aérienne de 2021, 25 cm'], gros: ['Grosse houle', 'photographie aérienne du littoral, 2014-2015, 10 cm, prise un jour où Praia do Norte cassait ; les vagues calculées s\'effacent pour laisser voir les vraies'], marin: ['Fond marin', 'le relief sous la mer, avec les vagues calculées par-dessus'], tete: 'vraie photo, 2014-2015 : aucune vague calculée ici', approche: 'rapproche-toi du fort pour voir la photo' },
      trois: ['Dessiner les vagues trois fois plus hautes', 'Vagues dessinées trois fois plus hautes : toucher pour revenir à leur vraie taille'], exemple: 'Prévision indisponible : mer d\'exemple', famille: 'Mer', carte: 'Carte', plan: 'carte topographique OpenTopoMap, tirée d\'OpenStreetMap', attente: 'Lecture de la houle…',
      attribution: 'Fonds marins : Instituto Hidrográfico, EMODnet Bathymetry · Relief : Mapzen / AWS · Houle : Open-Meteo', photo: 'Photo : Direção-Geral do Território, 2018',
      devant: v => `devant Praia do Norte, les plus grosses vers ${v} m`, large: (s, d) => `au large, toutes les ${s} s, ${d}`,
      panne: 'La prévision de houle ne répond pas pour l\'instant. La mer dessinée est une houle ordinaire ; « Et si ? » permet de la régler.',
      loin: 'Rapproche-toi : les vagues sont calculées autour de la vue, de près.', jet: ['Là où l\'eau monte', 'entre deux vagues, le sable est à nu'], terre: ['À terre', v => `${v} m au-dessus de la mer`],
      abri: ['À l\'abri', v => `${v} m d'eau ; la houle n'y entre presque pas`], vagues: v => `Vagues de ${v} m`, jusqua: v => `, jusqu'à ${v} m`, eau: v => `sur ${v} m d'eau`, fond: v => `${v} m de fond`,
      casse: { non: 'aucune n\'y casse', grosses: 'seules les plus grosses y cassent', part: n => `environ une sur ${n} y a déjà cassé`, toutes: 'presque toutes y ont cassé' }, chiffres: ['', '', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'],
      q1: {
        theme: 'Vagues', libelle: 'Quelles vagues, et quand ?', maintenant: 'Maintenant', ici: (q, ailleurs) => ailleurs ? q + ' à Nazaré' : q, heure: 'Heure', legende: ['Praia do Norte', 'au large', 'marée'], pic: q => `Au plus gros : ${q}`,
        frise: 'Hauteur des vagues devant Praia do Norte et au large, et marée, sur six jours',
        maree: (n, m) => `Marée : mer à ${n}${m ? `, ${m.pm ? 'pleine' : 'basse'} mer vers ${m.h}` : ''}.`, sansMaree: 'Marée indisponible : la mer est dessinée à mi-hauteur.',
        note: `Heure du Portugal. Touche la mer pour lire la hauteur des vagues à cet endroit. Tout est prévu, rien n'est mesuré ici : ${lien('voir les deux bouées du canyon')} (Institut hydrographique portugais).`,
        aide: 'Le bouton ×3, à droite, dessine les vagues trois fois plus hautes ; les hauteurs écrites restent les vraies. La houle prévue au large (Open-Meteo) est conduite jusqu\'à la plage sur le vrai fond. La hauteur annoncée est la moyenne du tiers le plus haut, comme dans les bulletins ; une vague sur cent la dépasse de moitié. « Devant Praia do Norte » est la hauteur juste avant que les vagues cassent, là où elles se dressent le plus. L\'effet du canyon est calculé en remontant le chemin des vagues depuis chaque point : c\'est un ordre de grandeur, bon à quelques dixièmes. Les surfeurs mesurent autrement, du creux au sommet sur la face de la vague : leurs chiffres sont plus grands. La plus haute vague homologuée y a été surfée le 29 octobre 2020 : 26,21 m (Guinness). Les heures sont celles du Portugal. Pas de vent local ni de courant.'
      },
      q2: {
        theme: 'Et si ?', libelle: 'Et si la houle était de… ?', reglages: { H: 'Hauteur', T: 'Période', dir: 'Direction', N: 'Marée' }, mers: ['Été', 'Belle houle', 'Jour de géantes', '20 décembre 2026'],
        aide: 'Une mer réglée à la main. La hauteur est celle du large (moyenne du tiers le plus haut) ; la période est le temps entre deux vagues : plus elle est longue, plus la vague sent le canyon et se dresse en arrivant. La direction est celle d\'où vient la houle : 270° pour l\'ouest, 315° pour le nord-ouest. « 20 décembre 2026 » reprend la plus grosse houle de l\'année au large de Nazaré d\'après le modèle d\'Open-Meteo : 9,7 m, 18 s, 316°.'
      },
      q3: {
        theme: 'Le canyon', libelle: 'Pourquoi si grosses ici ?', prevue: 'La houle prévue', meilleure: 'La meilleure direction', direction: 'Direction de la houle', commeAuLarge: 'comme au large', cotes: ['OSO', 'O', 'ONO', 'NO', 'NNO'], courbe: 'Grossissement de la houle devant Praia do Norte selon sa direction',
        etat: (d, s, k, plus, m, mk) => `À Praia do Norte, la houle ${plus ? `est <span class="fort">${k} fois</span> plus haute qu'au large` : `garde <span class="fort">${k} fois</span> sa hauteur du large`}. Elle vient ${d}, toutes les ${s} s ; le mieux serait <span class="fort">${m}°</span> : ${mk} fois.`,
        note: 'En jaune, les chemins de la houle qui finissent sur Praia do Norte. La courbe dit combien elle y grossit, selon d\'où elle vient.',
        aide: 'La mer est retirée et le relief du fond est exagéré deux fois. Un canyon sous-marin long de plus de 200 km vient finir au pied du fort. On lit souvent que la houle remonte ce canyon jusqu\'à la plage. Des mesures faites sur place, avec des bouées et des caméras, montrent autre chose (Hope et al. 2026, prépublication) : la houle longue va plus vite au-dessus du creux, ne peut pas y entrer de biais, et se fait renvoyer par son bord nord. Elle se concentre alors devant Praia do Norte, où elle croise celle du plateau. En jaune, les chemins de la houle qui arrivent sur Praia do Norte ; en blanc, les autres. Les chemins sont ceux d\'une houle d\'une seule période et d\'une seule direction : la vraie mer en mélange plusieurs, et la courbe en tient compte.'
      },
      q4: {
        theme: 'Vider la mer', libelle: 'Et si la mer se vidait ?', niveau: 'Niveau de la mer', pleine: 'Mer pleine', glace: 'Il y a 20 000 ans', vide: 'Vidée', anime: '▶ Vider doucement', pause: '❚❚ Pause',
        dit: v => v ? `−${v} m` : 'mer pleine', eau: v => `sous ${v} m d'eau à ce niveau`, sec: 'à sec à ce niveau',
        debut: 'Fais baisser la mer : le plateau se découvre vite, le canyon garde son eau jusqu\'au pied du fort.',
        etat: (n, ouest, fort) => `L'eau est à <span class="fort">${fort}</span> du fort ; au nord, la côte a reculé de <span class="fort">${ouest || 'plus de 40 km'}</span>.`,
        fin: 'Mer vidée : le canyon descend à plus de 2 000 m au bord de la carte.',
        note: 'Relief exagéré deux fois. Touche le fond pour lire sa profondeur.',
        aide: 'Le curseur fait baisser la mer, par paliers de plus en plus grands. À −130 m, le plateau est à sec sur une dizaine de kilomètres, mais l\'eau du canyon reste à quelques centaines de mètres du fort : c\'est ce creux si proche de la côte qui dévie la houle et la concentre devant Praia do Norte. Ce niveau est à peu près celui de la dernière glaciation, il y a environ 20 000 ans (125 à 130 m plus bas, Yokoyama et al. 2018) ; le fond d\'alors n\'était pas exactement celui d\'aujourd\'hui, le sable a bougé depuis. Les distances sont lues sur un relevé à mailles de 115 m environ. L\'eau est une teinte posée sur le fond, d\'autant plus sombre qu\'elle est épaisse.'
      },
      sources: 'Fonds marins : pour la tête du canyon, sur 6 km jusqu\'au pied du fort, « Modelo Batimétrico – Canhão da Nazaré » de l\'Instituto Hidrográfico portugais (2011, maille de 25 m, CC BY 4.0) ; ailleurs, EMODnet Bathymetry (modèle européen, maille de 115 m environ, CC BY 4.0), recalé de 80 m sur le premier. Trait de côte : dessiné d\'après la photo aérienne. Au nord du fort, entre la plage et 130 m du bord, aucun relevé ouvert : la pente y est supposée régulière. Relief à terre : Mapzen / AWS Terrain Tiles (30 m) ; le promontoire du fort est redessiné d\'après la photo, ses hauteurs sont estimées. Photo aérienne : ortofotos 2018, Direção-Geral do Território (CC BY 4.0). Houle et niveau de la mer : prévisions d\'Open-Meteo. Effet du canyon : calcul de rayons fait pour cette carte, d\'après le mécanisme décrit par Hope et al. (2026, prépublication EGUsphere 2026-2778). La mer dessinée est un calcul, pas une image du moment : les vagues ont la taille, la cadence et la direction prévues, à quelques dixièmes près, mais ce ne sont pas celles que l\'on filmerait à cet instant. Ni vent local, ni courant. Carte de curiosité : elle ne dit pas si la plage, le promontoire ou la mer sont sûrs. Praia do Norte est dangereuse, même par petite houle.'
    },

    en: {
      page: 'Waves — Nazaré, Praia do Norte', nombre: point, jours: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      heure: (h, m) => `${String(h).padStart(2, '0')}:${m || '00'}`,
      rose: ['from the north', 'from the north-north-east', 'from the north-east', 'from the east-north-east', 'from the east', 'from the east-south-east', 'from the south-east', 'from the south-south-east', 'from the south', 'from the south-south-west', 'from the south-west', 'from the west-south-west', 'from the west', 'from the west-north-west', 'from the north-west', 'from the north-north-west'],
      vues: {
        fort: ['Behind the fort', 'the lighthouse in front, the wave behind'], plage: ['Above the beach', 'from the headland, facing Praia do Norte'], eau: ['From the water', 'the wave running in to the beach, the fort on the right'],
        norte: ['Praia do Norte', 'the beach of the giant waves'], baie: ['Nazaré bay', 'the town beach, sheltered by the headland'], deux: ['The two beaches', 'the giant one and the calm one, either side of the fort'],
        canyon: ['The canyon', 'from the open sea to the foot of the fort'], tout: ['The whole map', ''], generale: ['Overview', 'both beaches, the town and the sea in front']
      },
      baieCourt: 'The bay', fortEtPhare: 'Fort and lighthouse', port: 'Harbour', loinDit: ['Overview', 'Back to the fort'],
      vitrine: { maintenant: 'off Praia do Norte, now', a: q => `off Praia do Norte, ${q}`, dit: v => `Waves of ${v} m off Praia do Norte, drawn next to a person 1.75 m tall. Open the forecast.`, pic: (v, j) => `${v} m ${j}`, etsi: 'set the sea', vider: 'the dry seabed', canyon: v => `swell × ${v}` },
      fonds: { p2021: ['Photo 2021', 'aerial photo from 2021, 25 cm'], gros: ['Big swell', 'aerial photo of the coast, 2014-2015, 10 cm, taken on a day when Praia do Norte was breaking; the computed waves step aside to show the real ones'], marin: ['Seabed', 'the relief under the sea, with the computed waves on top'], tete: 'real photo, 2014-2015: no computed waves here', approche: 'zoom in on the fort to see the photo' },
      trois: ['Draw the waves three times higher', 'Waves drawn three times higher: touch to go back to their real size'], exemple: 'Forecast unavailable: example sea', famille: 'Sea', carte: 'Map', plan: 'topographic map from OpenTopoMap, based on OpenStreetMap', attente: 'Reading the swell…',
      attribution: 'Seabed: Instituto Hidrográfico, EMODnet Bathymetry · Land relief: Mapzen / AWS · Swell: Open-Meteo', photo: 'Photo: Direção-Geral do Território, 2018',
      devant: v => `off Praia do Norte, the biggest around ${v} m`, large: (s, d) => `offshore, every ${s} s, ${d}`,
      panne: 'The swell forecast is not responding right now. The sea shown is an ordinary swell; you can set your own under “What if?”.',
      loin: 'Zoom in: the waves are computed around the view, close up.', jet: ['Where the water runs up', 'between two waves, the sand is bare'], terre: ['On land', v => `${v} m above the sea`],
      abri: ['Sheltered', v => `${v} m of water; hardly any swell gets in`], vagues: v => `Waves of ${v} m`, jusqua: v => `, up to ${v} m`, eau: v => `in ${v} m of water`, fond: v => `${v} m deep`,
      casse: { non: 'none break here', grosses: 'only the biggest break here', part: n => `about one in ${n} has already broken here`, toutes: 'almost all have broken here' }, chiffres: ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
      q1: {
        theme: 'Waves', libelle: 'How big, and when?', maintenant: 'Now', ici: (q, ailleurs) => ailleurs ? q + ' in Nazaré' : q, heure: 'Time', legende: ['Praia do Norte', 'offshore', 'tide'], pic: q => `Biggest: ${q}`,
        frise: 'Wave height off Praia do Norte and offshore, and tide, over six days',
        maree: (n, m) => `Tide: sea level at ${n}${m ? `, ${m.pm ? 'high' : 'low'} tide around ${m.h}` : ''}.`, sansMaree: 'No tide data: the sea is drawn at mid-tide.',
        note: `Portuguese time. Touch the sea to read the wave height at that spot. Everything here is forecast, nothing is measured: ${lien('see the two canyon buoys')} (Portuguese Hydrographic Institute).`,
        aide: 'The ×3 button, on the right, draws the waves three times higher; the heights written stay the real ones. The swell forecast offshore (Open-Meteo) is carried to the beach over the real seabed. The height given is the average of the highest third of the waves, as in marine forecasts; one wave in a hundred is half as big again. The figure off Praia do Norte is the height just before the waves break, where they stand up the most. The effect of the canyon is computed by tracing the path of the waves back from each point: it is an estimate, good to a few tenths. Surfers measure differently, from trough to crest on the face of the wave: their figures are larger. The highest certified wave was surfed here on 29 October 2020: 26.21 m (Guinness). Times are Portuguese time. Local wind and currents are not included.'
      },
      q2: {
        theme: 'What if?', libelle: 'What if the swell were…?', reglages: { H: 'Height', T: 'Period', dir: 'Direction', N: 'Tide' }, mers: ['Summer', 'Good swell', 'Giant-wave day', '20 December 2026'],
        aide: 'A sea you set yourself. The height is the offshore one (average of the highest third); the period is the time between two waves: the longer it is, the more the wave feels the canyon and stands up as it arrives. The direction is where the swell comes from: 270° for west, 315° for north-west. The 20 December 2026 setting is the biggest swell of the year off Nazaré according to the Open-Meteo model: 9.7 m, 18 s, 316°.'
      },
      q3: {
        theme: 'The canyon', libelle: 'Why so big here?', prevue: 'The forecast swell', meilleure: 'The best direction', direction: 'Swell direction', commeAuLarge: 'same as offshore', cotes: ['WSW', 'W', 'WNW', 'NW', 'NNW'], courbe: 'How much the swell grows off Praia do Norte, by direction',
        etat: (d, s, k, plus, m, mk) => `At Praia do Norte the swell is <span class="fort">${k} times</span> its offshore height. It comes ${d}, every ${s} s; the best direction would be <span class="fort">${m}°</span>: ${mk} times.`,
        note: 'In yellow, the swell paths that end on Praia do Norte. The curve shows how much the swell grows there, depending on where it comes from.',
        aide: 'The sea is removed and the seabed relief is shown at twice its real height. An underwater canyon more than 200 km long ends at the foot of the fort. It is often said that the swell travels up this canyon to the beach. Measurements made on site, with buoys and cameras, show something else (Hope et al. 2026, preprint): long swell moves faster over the deep water, cannot enter it at an angle, and is turned back by the northern edge. It then focuses off Praia do Norte, where it crosses the swell coming over the shelf. In yellow, the swell paths that reach Praia do Norte; in white, the others. The paths are those of a swell with a single period and a single direction: the real sea mixes several, and the curve takes this into account.'
      },
      q4: {
        theme: 'Empty the sea', libelle: 'What if the sea drained away?', niveau: 'Sea level', pleine: 'Full sea', glace: '20,000 years ago', vide: 'Empty', anime: '▶ Drain slowly', pause: '❚❚ Pause',
        dit: v => v ? `−${v} m` : 'full sea', eau: v => `under ${v} m of water at this level`, sec: 'dry at this level',
        debut: 'Lower the sea: the shelf soon runs dry, while the canyon keeps its water right up to the fort.',
        etat: (n, ouest, fort) => `The water is <span class="fort">${fort}</span> from the fort; to the north, the shore has moved out <span class="fort">${ouest || 'more than 40 km'}</span>.`,
        fin: 'Sea emptied: the canyon goes down more than 2,000 m at the edge of the map.',
        note: 'Relief shown at twice its real height. Touch the seabed to read its depth.',
        aide: 'The slider lowers the sea in larger and larger steps. At −130 m the shelf is dry for about ten kilometres, but the water of the canyon is still a few hundred metres from the fort: it is this deep trench, so close to the shore, that turns the swell and focuses it off Praia do Norte. That level is roughly the one of the last ice age, about 20,000 years ago (125 to 130 m lower, Yokoyama et al. 2018); the seabed was not exactly the same then, as the sand has moved since. Distances are read from a survey with a grid of about 115 m. The water is a tint laid on the seabed, darker where it is deeper.'
      },
      sources: 'Seabed: for the head of the canyon, 6 km up to the foot of the fort, “Modelo Batimétrico – Canhão da Nazaré” by the Portuguese Instituto Hidrográfico (2011, 25 m grid, CC BY 4.0); elsewhere, EMODnet Bathymetry (European model, grid of about 115 m, CC BY 4.0), shifted by 80 m to match it. Coastline: drawn from the aerial photo. North of the fort, between the beach and 130 m offshore there is no open survey: the slope is assumed to be even. Land relief: Mapzen / AWS Terrain Tiles (30 m); the fort headland is redrawn from the photo and its heights are estimated. Aerial photo: ortofotos 2018, Direção-Geral do Território (CC BY 4.0). Swell and sea level: Open-Meteo forecasts. Effect of the canyon: ray computation made for this map, following the mechanism described by Hope et al. (2026, EGUsphere preprint 2026-2778). The sea shown is a computation, not a live picture: the waves have the forecast size, rhythm and direction, to within a few tenths, but they are not the ones you would film at this moment. No local wind, no currents. This map is for curiosity: it does not tell you whether the beach, the headland or the sea is safe. Praia do Norte is dangerous, even in small swell.'
    },

    pt: {
      page: 'Ondas — Nazaré, Praia do Norte', nombre: virgule, jours: ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'],
      heure: (h, m) => m == null || m === '00' ? `${h}h` : `${h}h${m}`,
      rose: ['de norte', 'de nor-nordeste', 'de nordeste', 'de és-nordeste', 'de este', 'de és-sudeste', 'de sudeste', 'de su-sudeste', 'de sul', 'de su-sudoeste', 'de sudoeste', 'de oés-sudoeste', 'de oeste', 'de oés-noroeste', 'de noroeste', 'de nor-noroeste'],
      vues: {
        fort: ['Atrás do forte', 'o farol à frente, a onda atrás'], plage: ['Por cima da praia', 'do promontório, virado para a Praia do Norte'], eau: ['A partir da água', 'a onda chega à praia, o forte à direita'],
        norte: ['Praia do Norte', 'a praia das ondas gigantes'], baie: ['Baía da Nazaré', 'a praia da vila, abrigada pelo promontório'], deux: ['As duas praias', 'a gigante e a calma, de um lado e do outro do forte'],
        canyon: ['O canhão', 'do largo até à base do forte'], tout: ['O mapa todo', ''], generale: ['Vista geral', 'as duas praias, a vila e o mar em frente']
      },
      baieCourt: 'A baía', fortEtPhare: 'Forte e farol', port: 'Porto', loinDit: ['Vista geral', 'Voltar ao forte'],
      vitrine: { maintenant: 'em frente à Praia do Norte, agora', a: q => `em frente à Praia do Norte, ${q}`, dit: v => `Ondas de ${v} m em frente à Praia do Norte, desenhadas ao lado de uma pessoa de 1,75 m. Abrir a previsão.`, pic: (v, j) => `${v} m ${j}`, etsi: 'ajuste o mar', vider: 'o fundo a seco', canyon: v => `ondulação × ${v}` },
      fonds: { p2021: ['Foto 2021', 'fotografia aérea de 2021, 25 cm'], gros: ['Mar grosso', 'fotografia aérea do litoral, 2014-2015, 10 cm, tirada num dia em que a Praia do Norte rebentava; as ondas calculadas desaparecem para mostrar as verdadeiras'], marin: ['Fundo do mar', 'o relevo debaixo do mar, com as ondas calculadas por cima'], tete: 'fotografia real, 2014-2015: nenhuma onda calculada aqui', approche: 'aproxima-te do forte para ver a fotografia' },
      trois: ['Desenhar as ondas três vezes mais altas', 'Ondas desenhadas três vezes mais altas: toque para voltar ao tamanho real'], exemple: 'Previsão indisponível: mar de exemplo', famille: 'Mar', carte: 'Mapa', plan: 'carta topográfica do OpenTopoMap, a partir do OpenStreetMap', attente: 'A ler a ondulação…',
      attribution: 'Fundo do mar: Instituto Hidrográfico, EMODnet Bathymetry · Relevo: Mapzen / AWS · Ondulação: Open-Meteo', photo: 'Fotografia: Direção-Geral do Território, 2018',
      devant: v => `em frente à Praia do Norte, as maiores com cerca de ${v} m`, large: (s, d) => `ao largo, a cada ${s} s, ${d}`,
      panne: 'A previsão da ondulação não responde de momento. O mar desenhado é uma ondulação normal; em «E se?» pode ajustá-lo.',
      loin: 'Aproxime-se: as ondas são calculadas em torno da vista, de perto.', jet: ['Onde a água sobe', 'entre duas ondas, a areia fica a descoberto'], terre: ['Em terra', v => `${v} m acima do mar`],
      abri: ['Abrigado', v => `${v} m de água; a ondulação quase não entra aqui`], vagues: v => `Ondas de ${v} m`, jusqua: v => `, até ${v} m`, eau: v => `em ${v} m de água`, fond: v => `${v} m de profundidade`,
      casse: { non: 'nenhuma rebenta aqui', grosses: 'só as maiores rebentam aqui', part: n => `cerca de uma em cada ${n} já rebentou aqui`, toutes: 'quase todas já rebentaram aqui' }, chiffres: ['', '', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'],
      q1: {
        theme: 'Ondas', libelle: 'Que ondas, e quando?', maintenant: 'Agora', ici: (q, ailleurs) => ailleurs ? q + ' na Nazaré' : q, heure: 'Hora', legende: ['Praia do Norte', 'ao largo', 'maré'], pic: q => `As maiores: ${q}`,
        frise: 'Altura das ondas em frente à Praia do Norte e ao largo, e maré, em seis dias',
        maree: (n, m) => `Maré: mar a ${n}${m ? `, ${m.pm ? 'preia-mar' : 'baixa-mar'} por volta das ${m.h}` : ''}.`, sansMaree: 'Maré indisponível: o mar é desenhado a meia maré.',
        note: `Hora de Portugal. Toque no mar para ler a altura das ondas nesse ponto. Aqui tudo é previsão, nada é medido: ${lien('ver as duas boias do canhão')} (Instituto Hidrográfico).`,
        aide: 'O botão ×3, à direita, desenha as ondas três vezes mais altas; as alturas escritas continuam a ser as verdadeiras. A ondulação prevista ao largo (Open-Meteo) é conduzida até à praia sobre o fundo real. A altura indicada é a média do terço das ondas mais altas, como nos boletins; uma onda em cada cem ultrapassa-a em metade. O valor em frente à Praia do Norte é a altura mesmo antes de as ondas rebentarem, onde mais se erguem. O efeito do canhão é calculado seguindo para trás o caminho das ondas a partir de cada ponto: é uma ordem de grandeza, com um erro de algumas décimas. Os surfistas medem de outra forma, da cava à crista na face da onda: os números deles são maiores. A onda mais alta homologada foi surfada aqui a 29 de outubro de 2020: 26,21 m (Guinness). As horas são as de Portugal. Sem vento local nem correntes.'
      },
      q2: {
        theme: 'E se?', libelle: 'E se a ondulação fosse de…?', reglages: { H: 'Altura', T: 'Período', dir: 'Direção', N: 'Maré' }, mers: ['Verão', 'Boa ondulação', 'Dia de ondas gigantes', '20 de dezembro de 2026'],
        aide: 'Um mar ajustado à mão. A altura é a do largo (média do terço das ondas mais altas); o período é o tempo entre duas ondas: quanto mais longo, mais a onda sente o canhão e se ergue ao chegar. A direção é aquela de onde vem a ondulação: 270° para oeste, 315° para noroeste. O dia 20 de dezembro de 2026 é o da maior ondulação do ano ao largo da Nazaré segundo o modelo do Open-Meteo: 9,7 m, 18 s, 316°.'
      },
      q3: {
        theme: 'O canhão', libelle: 'Porque são tão grandes aqui?', prevue: 'A ondulação prevista', meilleure: 'A melhor direção', direction: 'Direção da ondulação', commeAuLarge: 'como ao largo', cotes: ['OSO', 'O', 'ONO', 'NO', 'NNO'], courbe: 'Quanto cresce a ondulação em frente à Praia do Norte, conforme a direção',
        etat: (d, s, k, plus, m, mk) => `Na Praia do Norte, a ondulação tem <span class="fort">${k} vezes</span> a altura do largo. Vem ${d}, a cada ${s} s; a melhor direção seria <span class="fort">${m}°</span>: ${mk} vezes.`,
        note: 'A amarelo, os caminhos da ondulação que terminam na Praia do Norte. A curva mostra quanto ela aí cresce, conforme a direção de onde vem.',
        aide: 'O mar foi retirado e o relevo do fundo é mostrado com o dobro da altura real. Um canhão submarino com mais de 200 km de comprimento termina na base do forte. Diz-se muitas vezes que a ondulação sobe este canhão até à praia. Medições feitas no local, com boias e câmaras, mostram outra coisa (Hope et al. 2026, pré-publicação): a ondulação longa anda mais depressa sobre a água profunda, não consegue entrar nela em viés e é devolvida pelo bordo norte. Concentra-se então em frente à Praia do Norte, onde se cruza com a que vem da plataforma. A amarelo, os caminhos da ondulação que chegam à Praia do Norte; a branco, os outros. Os caminhos são os de uma ondulação com um só período e uma só direção: o mar real mistura vários, e a curva tem isso em conta.'
      },
      q4: {
        theme: 'Esvaziar o mar', libelle: 'E se o mar se esvaziasse?', niveau: 'Nível do mar', pleine: 'Mar cheio', glace: 'Há 20 000 anos', vide: 'Vazio', anime: '▶ Esvaziar devagar', pause: '❚❚ Pausa',
        dit: v => v ? `−${v} m` : 'mar cheio', eau: v => `sob ${v} m de água a este nível`, sec: 'a seco a este nível',
        debut: 'Baixe o mar: a plataforma fica depressa a descoberto, e o canhão guarda a sua água até à base do forte.',
        etat: (n, ouest, fort) => `A água está a <span class="fort">${fort}</span> do forte; a norte, a costa recuou <span class="fort">${ouest || 'mais de 40 km'}</span>.`,
        fin: 'Mar vazio: o canhão desce a mais de 2 000 m no limite do mapa.',
        note: 'Relevo com o dobro da altura real. Toque no fundo para ler a profundidade.',
        aide: 'O cursor faz baixar o mar, em passos cada vez maiores. A −130 m, a plataforma fica a seco ao longo de uma dezena de quilómetros, mas a água do canhão continua a algumas centenas de metros do forte: é esta vala tão perto da costa que desvia a ondulação e a concentra em frente à Praia do Norte. Este nível é mais ou menos o da última glaciação, há cerca de 20 000 anos (125 a 130 m mais baixo, Yokoyama et al. 2018); o fundo de então não era exatamente o de hoje, a areia mexeu-se desde essa altura. As distâncias são lidas num levantamento com malha de cerca de 115 m. A água é uma cor posta sobre o fundo, mais escura onde é mais funda.'
      },
      sources: 'Fundo do mar: para a cabeceira do canhão, 6 km até à base do forte, «Modelo Batimétrico – Canhão da Nazaré» do Instituto Hidrográfico (2011, malha de 25 m, CC BY 4.0); no resto, EMODnet Bathymetry (modelo europeu, malha de cerca de 115 m, CC BY 4.0), deslocado 80 m para coincidir com o primeiro. Linha de costa: desenhada a partir da fotografia aérea. A norte do forte, entre a praia e 130 m da margem não há levantamento aberto: supõe-se um declive regular. Relevo em terra: Mapzen / AWS Terrain Tiles (30 m); o promontório do forte foi redesenhado a partir da fotografia e as suas alturas são estimadas. Fotografia aérea: ortofotos 2018, Direção-Geral do Território (CC BY 4.0). Ondulação e nível do mar: previsões do Open-Meteo. Efeito do canhão: cálculo de raios feito para este mapa, segundo o mecanismo descrito por Hope et al. (2026, pré-publicação EGUsphere 2026-2778). O mar desenhado é um cálculo, não uma imagem do momento: as ondas têm o tamanho, o ritmo e a direção previstos, com um erro de algumas décimas, mas não são as que se filmariam neste instante. Sem vento local nem correntes. Mapa de curiosidade: não diz se a praia, o promontório ou o mar são seguros. A Praia do Norte é perigosa, mesmo com ondulação fraca.'
    }
  };
})();
