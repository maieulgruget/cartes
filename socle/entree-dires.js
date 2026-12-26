/* Ce que répond chaque bloc de la page d'entrée (socle/entree.js), le même d'une carte à l'autre.

   Chaque fonction prend ce dont elle a besoin et rend une réponse toute prête pour app.entree.regler(id, { dire: … }) : une
   fonction de la journée J → { texte, note, frise }, ou rien quand on ne sait pas (la phrase d'attente reste alors en place).
   Règle : ne dire que ce qu'on a calculé. Sans prévision, une réponse qui en dépend le dit ou se tait. */
(function () {
  'use strict';
  const S = window.Socle, H = 36e5, MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const borne = v => Math.max(0, Math.min(1, v));
  // L'heure d'un créneau se dit ronde : à la demi-heure. Un créneau déjà ouvert se dit par sa fin.
  const ronde = (J, t) => J.heure(Math.round(t / 18e5) * 18e5).replace(' h 00', ' h');
  const creneauEnClair = (J, a, b) => !J.demain && a <= J.now + 12e5 ? `Maintenant, jusqu'à ${ronde(J, b)}` : `De ${ronde(J, a)} à ${ronde(J, b)}`;
  const force = v => v < 12 ? 'vent faible' : `vent de ${Math.round(v)} km/h`;

  /* Marcher sur l'estran : la prochaine basse mer de jour, et l'îlot le plus difficile que cette marée permet de rejoindre. */
  const estran = ({ maree, ilots }) => async J => {
    const s = await maree.lire(); if (!s) return null;
    const ex = maree.extremes(s, J.minuit - 2 * H, J.minuit + 26 * H), bms = ex.filter(e => !e.pm), jour = e => e.t > J.lever - H && e.t < J.coucher + H, bm = bms.find(e => jour(e) && e.t > J.de - H) || bms.find(e => e.t > J.de - H); if (!bm) return null;
    const hs = []; for (let t = J.t0; t <= J.t1; t += 6e5) hs.push([t, maree.niveau(s, t)]);
    const bas = Math.min(-5.5, ...hs.map(p => p[1])), haut = Math.max(6, ...hs.map(p => p[1])), pm = ex.filter(e => e.pm).reduce((a, e) => Math.abs(e.t - bm.t) < Math.abs(a.t - bm.t) ? e : a, { t: 0, h: 0 }), marnage = pm.h - bm.h;
    let sec = null, note = marnage > 10.5 ? 'Grande marée' : marnage < 5.5 ? 'Petite marée, la mer reste haute' : '';
    // Par vent fort ou vigilance vagues-submersion, la mer peut rester bien plus haute que la marée calculée : on ne promet alors aucun îlot.
    const o = J.a(bm.t), gros = J.alerte(9) >= 2 ? 'Vigilance vagues-submersion : reste au sec' : o && o.rafales > 62 ? `Rafales à ${Math.round(o.rafales)} km/h : la mer peut rester plus haute que prévu` : '';
    if (gros) note = gros;
    else if (ilots) try {
      const L = (await ilots.lire()).slice().sort((a, b) => a.seuil - b.seuil);   // du plus rarement découvert au plus facile
      for (const p of L) { const f = ilots.fenetres(s, p.seuil, Math.max(J.de, J.minuit), 24 * H).find(f => f[0] < J.coucher && f[1] > J.lever && f[1] - f[0] > 2 * p.long / 3000 * H + 12e5); if (f) { sec = f; note = (note ? note + ' · ' : '') + `${p.nom} à pied sec ${ilots.dire(f, J.demain ? J.minuit : J.now).replace(/^demain /, '')}`; break; } }
    } catch (e) { /* la marée suffit */ }
    return { texte: `${bm.t < J.now ? 'La mer vient de tourner' : 'Mer basse'} à ${J.heure(bm.t)}${jour(bm) ? '' : ', de nuit'}`, note, frise: { courbe: hs.map(([t, h]) => [t, (h - bas) / (haut - bas)]), bandes: sec ? [[...sec, 1]] : [] }, bm };   // le trait d'or, sous la courbe : les heures de l'îlot nommé
  };

  /* À la plage : le soleil sur le sable (relief et marée), et le ciel prévu. L'heure retenue est celle où le plus de plages sont au
     soleil sous le ciel le plus dégagé. */
  const plage = ({ theme, app, centre, rayon = 18 }) => async J => {
    const C = await theme.compter(app, J, centre, rayon); if (!C.heures.length) return null;
    const clair = t => { const o = J.a(t); return o ? borne((95 - o.nuages) / 60) * (o.pluie > .2 ? .2 : 1) : 1; }, max = Math.max(1, ...C.heures.map(x => x.n));
    const l = C.heures.map(x => ({ ...x, v: x.n / max * clair(x.t) })), v = l.filter(x => x.t > J.de - 9e5); if (!v.length) return null;
    const top = v.reduce((a, x) => x.v > a.v + .03 ? x : a), o = J.a(top.t), bandes = l.map(x => [x.t, x.t + 18e5, x.v < .12 ? 0 : x.v]);
    // La plage préférée : d'une traite, à partir de maintenant.
    const i = v.findIndex(x => x.fav), j = i < 0 ? -1 : v.findIndex((x, k) => k > i && !x.fav), fin = i < 0 ? null : j < 0 ? J.coucher : v[j].t, nom = C.preferee.replace(/^Plage des /, 'les ').replace(/^Plage du /, 'le ').replace(/^Plage de (la )?/, (x, la) => la ? 'la ' : '');
    const temps = o ? `${Math.round(o.temp)}°, ${J.ciel(o.code, o.nuages)}${o.vent >= 20 ? ', ' + force(o.vent) : ''}` : 'si le ciel est dégagé';
    if (o && top.v < .12) { const w = J.a(Math.max(J.de, J.minuit + 14 * H)); return { texte: w.pluie > .2 ? 'Pluie, pas de soleil sur le sable' : 'Ciel couvert, pas de soleil sur le sable', note: `${Math.round(w.temp)}°, ${force(w.vent)}`, frise: { bandes: [] }, heure: top.t }; }
    return { texte: `${top.n} plage${top.n > 1 ? 's' : ''} au soleil ${top.t <= J.now ? 'maintenant' : 'vers ' + ronde(J, top.t)}`, note: `${temps}${nom && fin ? ` · ${nom} jusque vers ${ronde(J, fin)}` : ''}`, frise: { bandes }, heure: top.t };
  };

  // Voir des oiseaux : la prochaine sortie où l'on peut être à temps. (En ouvrant, la carte montre cette même sortie.)
  const oiseaux = ({ theme, app, chez, garder }) => async J => {
    const x = await theme.prochaine(app, chez); if (garder) garder(x); if (!x) return null;
    const demain = new Date(x.a).toDateString() !== new Date(J.now).toDateString(), quand = x.deja && !demain ? `maintenant, jusqu'à ${ronde(J, x.b)}` : `${demain && !J.demain ? 'demain ' : ''}de ${ronde(J, x.a)} à ${ronde(J, x.b)}`;
    return { texte: `${x.nom}, ${quand}`, note: `${x.quoi} · à ${Math.round(x.km)} km${(J.a((x.a + x.b) / 2) || {}).pluie >= .3 ? ' · pluie prévue' : ''}`, frise: { bandes: x.autres.map(([a, b]) => [a, b, .12]).concat([[x.debut, x.b, 1]]) } };
  };

  /* Rouler à vélo, marcher : les heures sèches, peu ventées, pas glaciales. ventMax : au-delà, on renonce ; sens : dire de quel côté partir. */
  const dehors = ({ ventMax = 32, rafalesMax = 58, froid = 1, sens = false } = {}) => async J => {
    if (!J.h) return null;
    const noter = o => o.pluie >= .3 || (o.code >= 95) ? 0 : borne(1.12 - o.vent / ventMax) * (o.rafales > rafalesMax ? 0 : 1) * borne(1.15 - o.risque / 90) * (o.temp < froid ? .6 : 1);
    const c = J.creneau(noter), m = c.mieux, moy = (l, f) => l.reduce((a, o) => a + f(o), 0) / l.length;
    if (!m) { const l = c.reste.map(x => x.o); if (!l.length) return null; const mouille = l.filter(o => o.pluie >= .3).length > l.length / 2, raf = Math.max(...l.map(o => o.rafales)); return { texte: mouille ? 'Pluie presque toute la journée' : raf > rafalesMax ? `Trop de vent, rafales à ${Math.round(raf)} km/h` : 'Pas de bon créneau : averses et vent', note: `${Math.round(moy(l, o => o.temp))}° en moyenne`, frise: { bandes: c.bandes } }; }
    const v = moy(m.o, o => o.vent), x = moy(m.o, o => Math.sin(o.dir * Math.PI / 180)), y = moy(m.o, o => Math.cos(o.dir * Math.PI / 180)), d = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360, sec = Math.max(...m.o.map(o => o.risque)) < 35;
    return { texte: `${creneauEnClair(J, m.a, m.b)} : ${sec ? 'sec' : 'averse possible'}, ${Math.round(moy(m.o, o => o.temp))}°`, note: v < 12 || !sens ? force(v)[0].toUpperCase() + force(v).slice(1) : `Vent de ${Math.round(v)} km/h : pars vers ${/^[aeiou]/.test(J.cap(d)) ? 'l\'' : 'le '}${J.cap(d)}, retour poussé`, frise: { bandes: c.bandes }, de: m.a, a: m.b };
  };

  /* Champignons : les espèces dont c'est la saison, celles à qui la température convient d'abord, et la pluie des quatorze jours. */
  const champignons = ({ theme, garder }) => async () => {
    const m = new Date().getMonth() + 1, en = Object.entries(theme.especes).filter(([, e]) => e.mois.includes(m)), bas = s => s[0].toLowerCase() + s.slice(1);
    if (!en.length) { const k = [...Array(12).keys()].map(i => (m + i) % 12 + 1).find(x => Object.values(theme.especes).some(e => e.mois.includes(x))); return { texte: `Hors saison, ça reprend en ${MOIS[k - 1]}` }; }
    const p = await theme.meteo().catch(() => null), va = e => p ? (p.t7 >= e.temp[0] && p.t7 <= e.temp[1] ? 0 : 1) : 0, reste = e => { let n = 0; while (n < 12 && e.mois.includes((m - 1 + n) % 12 + 1)) n++; return n; };
    en.sort((a, b) => va(a[1]) - va(b[1]) || reste(b[1]) - reste(a[1])); if (garder) garder(en[0][0]);
    const trop = p && en.every(([, e]) => va(e)), noms = en.slice(0, 2).map(([, e]) => bas(e.nom)).join(', ');
    return { texte: `En ce moment : ${noms}`, note: !p ? `${en.length} espèce${en.length > 1 ? 's' : ''} en saison` : `${Math.round(p.pluie14)} mm de pluie en 14 jours, ${p.pluie14 >= en[0][1].pluie ? 'c\'est assez' : 'c\'est peu'}${p.tmin3 < -1 ? ' ; il a gelé' : trop ? (p.t7 < en[0][1].temp[0] ? ' ; il fait trop froid' : ' ; il fait trop chaud') : ''}` };
  };

  Object.assign(S.entree, { dires: { estran, plage, oiseaux, dehors, champignons, ronde, creneauEnClair, force, borne } });
})();
