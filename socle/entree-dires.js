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

  /* Rouler à vélo, marcher : les heures sèches, peu ventées, pas glaciales. ventMax : au-delà, on renonce ; sens : dire de quel côté partir ;
     ciel : ce que coûtent les nuages (0 : rien, 1 : tout) ; rafales : les dire (drone). */
  const dehors = ({ ventMax = 32, rafalesMax = 58, froid = 1, sens = false, ciel = 0, rafales = false } = {}) => async J => {
    if (!J.h) return null;
    const noter = o => o.pluie >= .3 || (o.code >= 95) ? 0 : borne(1.12 - o.vent / ventMax) * (o.rafales > rafalesMax ? 0 : 1) * borne(1.15 - o.risque / 90) * (1 - ciel * o.nuages / 100) * (o.temp < froid ? .6 : 1);
    const c = J.creneau(noter), m = c.mieux, moy = (l, f) => l.reduce((a, o) => a + f(o), 0) / l.length;
    if (!m) { const l = c.reste.map(x => x.o); if (!l.length) return null; const mouille = l.filter(o => o.pluie >= .3).length > l.length / 2, raf = Math.max(...l.map(o => o.rafales)); return { texte: mouille ? 'Pluie presque toute la journée' : raf > rafalesMax ? `Trop de vent, rafales à ${Math.round(raf)} km/h` : 'Pas de bon créneau : averses et vent', note: `${Math.round(moy(l, o => o.temp))}° en moyenne`, frise: { bandes: c.bandes } }; }
    const v = moy(m.o, o => o.vent), x = moy(m.o, o => Math.sin(o.dir * Math.PI / 180)), y = moy(m.o, o => Math.cos(o.dir * Math.PI / 180)), d = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360, sec = Math.max(...m.o.map(o => o.risque)) < 35;
    return { texte: `${creneauEnClair(J, m.a, m.b)} : ${sec ? 'sec' : 'averse possible'}, ${Math.round(moy(m.o, o => o.temp))}°`, note: rafales ? `Rafales à ${Math.round(Math.max(...m.o.map(o => o.rafales)))} km/h au plus, ${J.ciel(m.o[0].code, moy(m.o, o => o.nuages))}` : v < 12 || !sens ? force(v)[0].toUpperCase() + force(v).slice(1) + (ciel ? ', ' + J.ciel(m.o[0].code, moy(m.o, o => o.nuages)) : '') : `Vent de ${Math.round(v)} km/h : pars vers ${/^[aeiou]/.test(J.cap(d)) ? 'l\'' : 'le '}${J.cap(d)}, retour poussé`, frise: { bandes: c.bandes }, de: m.a, a: m.b };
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

  // ---------- La montagne ----------
  const NIVEAUX = ['', 'faible', 'limité', 'marqué', 'fort', 'très fort'];
  const valable = b => b && (!b.valable || Date.parse(b.valable) > Date.now()) ? b : null;
  /* Ski de randonnée : d'abord le risque d'avalanche du jour, tel que Météo-France le publie, puis où commence la neige.
     bulletin() → le bulletin du massif (bera.json). Périmé ou absent, on le dit : pas de risque affiché vaut mieux qu'un vieux. */
  const ski = ({ bulletin }) => async () => {
    const b = valable(await bulletin()); if (!b) return { texte: 'Pas de bulletin d\'avalanche valable aujourd\'hui', note: 'À lire sur le site de Météo-France avant de partir' };
    const deux = b.risque2 != null && b.altitude, n = b.risquemaxi || Math.max(b.risque1 || 0, b.risque2 || 0), e = b.enneigement, m = v => v.toLocaleString('fr-FR');
    return { texte: `Avalanche : risque ${n} sur 5, ${NIVEAUX[n] || ''}`, note: [`${b.nom}${deux && b.risque1 !== b.risque2 ? `, ${b.risque1} sous ${m(b.altitude)} m` : ''}`, e && e.limiteNord ? `neige dès ${m(e.limiteNord)} m au nord, ${m(e.limiteSud || e.limiteNord)} m au sud` : ''].filter(Boolean).join(' · ') };
  };
  // Skier en station : l'épaisseur que le bulletin donne à l'altitude des villages (une estimation, pas un relevé), et le temps là-haut.
  // Avec les hauteurs mesurées (mesures, voir socle/neige.js), ce sont elles qu'on dit, à l'altitude de leur poste.
  const station = ({ bulletin, stations, mesures }) => async J => {
    const o = J.a(Math.max(J.de, J.minuit + 11 * H)), ciel = o ? ` · ${J.ciel(o.code, o.nuages)}, ${force(o.vent)}` : '';
    const R = mesures && await mesures(), lues = R && Date.now() - R.fraiche < 36 * H ? stations.map(s => [s, R.stations.find(x => x.nom === s.poste)]).filter(x => x[1]) : [];
    if (lues.length) return { texte: lues.map(([s, r]) => `${s.nom} ${r.cm} cm à ${r.alti.toLocaleString('fr-FR')} m`).join(', '), note: `Neige mesurée, dernier relevé ${S.neige.quand(new Date(Math.max(...lues.map(x => +x[1].date))))}${ciel}` };
    const l = []; for (const s of stations) {
      const b = valable(await bulletin(s.massif)), e = b && b.enneigement, N = e && e.niveaux ? e.niveaux.filter(x => x.alti != null).sort((p, q) => p.alti - q.alti) : []; if (!N.length) continue;
      const z = s.village, v = N.map(x => [x.alti, ((x.n || 0) + (x.s || 0)) / 2]), lim = ((e.limiteNord || 0) + (e.limiteSud || 0)) / 2; let cm;
      if (z < lim) cm = 0; else if (z <= v[0][0]) cm = v[0][1] * (v[0][0] > lim ? (z - lim) / (v[0][0] - lim) : 1); else { const i = v.findIndex(x => x[0] >= z); cm = i < 0 ? v[v.length - 1][1] : v[i - 1][1] + (v[i][1] - v[i - 1][1]) * (z - v[i - 1][0]) / (v[i][0] - v[i - 1][0]); }
      l.push(`${s.nom} ${cm < 5 ? 'sans neige' : cm < 10 ? 'moins de 10 cm' : '≈ ' + Math.round(cm / 10) * 10 + ' cm'}`);
    }
    if (!l.length) return null;
    return { texte: `Au village : ${l.join(', ')}`, note: `Estimé d'après le bulletin${ciel}` };
  };
  /* Chercher le soleil : de quand à quand il atteint le village, crêtes comprises. horizon : hauteur de la crête tous les 3 degrés
     (relais/horizon.py) ; ou : le village, en mots (« à Montgirod »). */
  const soleil = ({ app, point, horizon, ou }) => async J => {
    const crete = az => { const x = ((az % 360) + 360) % 360 / 3, k = Math.floor(x), f = x - k; return horizon[k % 120] * (1 - f) + horizon[(k + 1) % 120] * f; }, pl = []; let d = null;
    for (let t = J.lever - H; t <= J.coucher + H; t += 3e5) { const s = app.soleil(new Date(t), point[1], point[0]), oui = s.hauteur > crete(s.azimut) - .25; if (oui && d == null) d = t; if (!oui && d != null) { pl.push([d, t]); d = null; } }
    if (!pl.length) return { texte: `Le soleil n'atteint pas ${ou.replace(/^à /, '')} aujourd'hui` }; const a = pl[0][0], b = pl[pl.length - 1][1], l = (J.h || []).filter(o => o.t > J.de - H && o.t >= a - H && o.t < b), n = l.length ? l.reduce((s, o) => s + o.nuages, 0) / l.length : null, clair = t => { const o = J.a(t); return o ? borne((98 - o.nuages) / 60) : 1; };
    const bandes = []; for (const [p, q] of pl) for (let t = p; t < q; t += 18e5) bandes.push([t, Math.min(q, t + 18e5), Math.max(.05, clair(t))]);
    return { texte: `Soleil ${ou} de ${J.heure(a)} à ${J.heure(b)}`, note: n == null ? 'Crêtes comprises, si le ciel est dégagé' : n > 85 ? 'Mais ciel couvert' : `Crêtes comprises · ${J.ciel(0, n)}`, frise: { bandes } };
  };

  // ---------- La lumière, la nuit, la mer ----------
  // Lumière dorée : le soleil à moins de 7 degrés au-dessus de l'horizon ; la prochaine, et le ciel à ce moment-là.
  const doree = ({ app, point }) => async J => {
    const l = []; let d = null; for (let t = J.minuit + 3 * H; t <= J.minuit + 23 * H; t += 3e5) { const h = app.soleil(new Date(t), point[1], point[0]).hauteur, oui = h > -.8 && h < 7; if (oui && d == null) d = t; if (!oui && d != null) { l.push([d, t]); d = null; } }
    const x = l.find(p => p[1] > J.now + 6e5) || l[0]; if (!x) return null; const o = J.a((x[0] + x[1]) / 2);
    return { texte: `Lumière dorée ${x[0] <= J.now ? `maintenant, jusqu'à ${J.heure(x[1])}` : `de ${J.heure(x[0])} à ${J.heure(x[1])}`}`, note: o ? `${x[0] < J.minuit + 12 * H ? 'Au lever' : 'Au coucher'} · ${J.ciel(o.code, o.nuages)}` : 'Le matin et le soir, soleil bas', frise: { bandes: l.map(p => [p[0], p[1], p === x ? 1 : .3]) }, heure: Math.max(x[0], (x[0] + x[1]) / 2) };
  };
  // Les étoiles : la prochaine nuit noire, la Lune, et le ciel prévu.
  const etoiles = ({ app, point }) => async J => {
    const n = S.etoiles.nuit(app, point[0], point[1], J.now); if (!n) return { texte: 'Pas de nuit noire en ce moment' };
    const s = n.sansLune, forte = n.eclairee > .15, libre = !!s && s[1] - s[0] > H, x = forte && libre ? s : [n.a, n.b], o = J.a(x[0] + H), pc = Math.round(n.eclairee * 100);
    // Une Lune presque pleine toute la nuit : la nuit n'est pas noire, on le dit d'abord.
    if (forte && !libre) return { texte: `La Lune éclaire toute la nuit, à ${pc} %`, note: `Nuit de ${J.heure(n.a)} à ${J.heure(n.b)}${o ? ' · ' + J.ciel(o.code, o.nuages) : ''}` };
    const dit = x[0] <= J.now + 6e5 ? `Nuit noire en ce moment, jusqu'à ${J.heure(x[1])}` : `Nuit noire de ${J.heure(x[0])} à ${J.heure(x[1])}`;
    return { texte: dit, note: [forte ? `Hors de la Lune, éclairée à ${pc} %` : 'Lune fine', o ? J.ciel(o.code, o.nuages) : ''].filter(Boolean).join(' · ') };
  };
  // Les phares : leur allumage, au coucher du soleil.
  const phares = () => async J => J.demain || J.now < J.lever || J.now > J.coucher ? { texte: 'Allumés en ce moment' } : { texte: `Allumés ce soir vers ${ronde(J, J.coucher)}`, note: (o => o ? 'Ciel du soir : ' + J.ciel(o.code, o.nuages) : '')(J.a(J.coucher + H)) };
  // Une espèce de passage : mois où elle est là, phrase quand elle y est, phrase quand elle n'y est pas.
  const passage = ({ mois, la, partie, note }) => async () => ({ texte: mois.includes(new Date().getMonth() + 1) ? la : partie, note });

  Object.assign(S.entree, { dires: { estran, plage, oiseaux, dehors, champignons, ski, station, soleil, doree, etoiles, phares, passage, ronde, creneauEnClair, force, borne } });
})();
