/* Les vagues du moment, en volume, sur une carte qui a déjà sa mer (socle/mer.js) : la houle et la mer du vent de l'heure
   (Open-Meteo), conduites sur le fond de la carte jusqu'à l'estran par le moteur de la carte « Vagues » (socle/vagues.js).
   Elles font partie de ce que la carte montre « en ce moment » : allumées d'office, éteintes d'un toucher (« Vagues » dans la
   liste des fonds, ou le bouton « En ce moment »), choix gardé. Elles s'effacent sur les fonds qui dessinent leur propre mer.
   Les thèmes les gardent. La mer et sa houle sont toujours de la même heure : celle que le thème donne à la mer (mer.glisser, t), sinon
   maintenant. Un thème peut préciser, par sa propriété « vagues » : false, s'il retire l'eau pour montrer le fond ; ou { des, heure, eclat }
     des    le zoom autour duquel elles viennent d'elles-mêmes dans ce thème (à défaut, celui de la carte) ;
     heure  () => ms, l'instant montré, quand le thème ne passe pas par mer.glisser ;
     eclat  de 0 à 1, pour un thème qui assombrit la carte (les phares, la nuit).
   Trois échelles, en fondu : de très loin (avant le zoom 9), rien ; à l'échelle de la baie, des crêtes à plat, une vague sur deux,
   quatre, huit… avec leur vraie courbure et leurs zones d'abri ; de près (zoom 13,6), la mer en volume, là où le fond est relevé
   finement (laMer.index.emprise) : ailleurs, une maille de 50 m ne dit pas où une vague casse, et les crêtes restent à plat.
   La houle est la même à toutes les échelles : un seul champ pour toute la côte, calé sur la prévision en chaque point.
   Rien n'est chargé avant le zoom 8,6 ; sans un geste pendant une minute et demie, la mer se fige (batterie).

   Socle.vaguesDuMoment(app, laMer, { points: [{ nom, p: [lon, lat] }] })   points : où lire la prévision ; le plus proche de la vue sert.
   releve : la carte garde un relief 3D où la mer est à plat, sans ses fonds (carte Marées).
   large : [ouest, sud, est, nord], où montrer les crêtes à plat (à défaut, le secteur relevé) ; ou : ce secteur, en mots.
   defaut : false pour une carte dont la mer n'est pas le sujet ; les vagues attendent alors leur bouton, et rien n'est chargé.
   Un nombre : elles viennent d'elles-mêmes, en fondu, autour de ce zoom, et seulement si la mer est dans la vue. Le bouton, lui,
   les allume à toutes les échelles ou les éteint pour de bon. */
(function () {
  'use strict';
  const S = window.Socle, LOIN = 8.6;
  S.vaguesDuMoment = function (app, laMer, opts) {
    const map = app.map, E = laMer.index.emprise, large = opts.large || E, fr = v => v.toFixed(1).replace('.', ',');
    let mer = null, charge = null, dit = 'la houle prévue, animée sur la mer', essais = 0, derniere = 0;
    const seuil = typeof opts.defaut === 'number' ? opts.defaut : null; let enVue = false;
    const allume = app.enDirect ? app.enDirect('vagues', 'Vagues', { toString: () => dit }, oui => accorder(oui), seuil != null ? () => enVue && map.getZoom() >= bord() - .4 : opts.defaut !== false, 'Vagues du moment') : () => true;
    // Ce que le thème ouvert dit des vagues ; null s'il n'en veut pas.
    const accueil = () => app.active && app.active.vagues === false ? null : app.active && app.active.vagues || {}, bord = () => { const a = accueil(); return a && a.des != null ? a.des : seuil; };
    const seules = () => !!(allume.sansChoix && allume.sansChoix());   // personne n'y a touché : elles suivent le zoom
    // La mer est-elle dans la vue ? Lu dans le relief de la carte (maille de 25 m) : à terre, rien n'est chargé ni calculé.
    const reliefs = new Map(), altis = (x, y) => { const c = x + '/' + y; if (!reliefs.has(c)) reliefs.set(c, S.tuile('plongee', [11, x, y]).then(async o => { const im = await createImageBitmap(new Blob([o]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = document.createElement('canvas'); t.width = t.height = 128; const g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, 128, 128); return g.getImageData(0, 0, 128, 128).data; }).catch(() => { reliefs.delete(c); return null; })); return reliefs.get(c); };
    async function merDansLaVue() {
      const b = map.getBounds(), o = Math.max(b.getWest(), large[0]), e = Math.min(b.getEast(), large[2]), s = Math.max(b.getSouth(), large[1]), n = Math.min(b.getNorth(), large[3]); if (o >= e || s >= n) return false;
      let mouille = 0; for (let j = 0; j < 10; j++) for (let i = 0; i < 7; i++) {
        const la = (s + (j + .5) / 10 * (n - s)) * Math.PI / 180, x = (o + (i + .5) / 7 * (e - o) + 180) / 360 * 2048, y = (1 - Math.asinh(Math.tan(la)) / Math.PI) * 1024, d = await altis(Math.floor(x), Math.floor(y)); if (!d) continue;
        const k = 4 * ((Math.floor((y % 1) * 128)) * 128 + Math.floor((x % 1) * 128)); if (d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768 < laMer.niveau - .5) mouille++;
      }
      return mouille >= 4;   // un vingtième de la vue
    }
    const dedans = () => { const c = map.getCenter(); return c.lng > large[0] && c.lng < large[2] && c.lat > large[1] && c.lat < large[3]; };
    const voulues = () => allume() && laMer.visible && accueil() && (app.active || !laMer.prise) && !(app.entree && app.entree.couvre) && map.getZoom() >= LOIN && dedans();
    /* La houle de l'heure, lue d'un coup en tous les points de prévision : le calcul passe par chacun d'eux, et la mer ne change
       donc pas quand on se déplace. Cadence et direction : la moyenne des points, les plus agités comptant davantage. */
    const instant = () => { const a = accueil(), t = a && a.heure ? a.heure() : laMer.prise ? laMer.heure : null; return t > 0 ? t : Date.now(); };
    async function houle(t) {
      const P = opts.points, j = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${P.map(q => q.p[1])}&longitude=${P.map(q => q.p[0])}&hourly=wave_height,wave_direction,wave_period&timezone=GMT&past_days=1&forecast_days=7`);
      const L = (Array.isArray(j) ? j : j ? [j] : []).map((d, i) => {
        const h = d && d.hourly; if (!h || !h.wave_height || !P[i]) return null; const x = (t - Date.parse(h.time[0] + ':00Z')) / 36e5, k = Math.floor(x), f = x - k, v = (n, q) => h[n][q];
        if (!(k >= 0) || k + 1 >= h.time.length || [k, k + 1].some(q => v('wave_height', q) == null || v('wave_period', q) == null || v('wave_direction', q) == null)) return null;
        const m = n => v(n, k) * (1 - f) + v(n, k + 1) * f, e = ((v('wave_direction', k + 1) - v('wave_direction', k) + 540) % 360) - 180;
        return { p: P[i].p, nom: P[i].nom, H: m('wave_height'), T: m('wave_period'), dir: v('wave_direction', k) + e * f };
      }).filter(Boolean); if (!L.length) return j && Math.abs(t - Date.now()) > 864e5 ? { hors: true } : null;   // la mer se prévoit à une semaine : au-delà, pas de vagues inventées
      let s = 0, T = 0, X = 0, Y = 0, H = 0; for (const q of L) { const w = q.H * q.H + 1e-3; s += w; T += w * q.T; X += w * Math.sin(q.dir * Math.PI / 180); Y += w * Math.cos(q.dir * Math.PI / 180); H += q.H / L.length; }
      const c = map.getCenter(), ici = L.reduce((a, b) => app.distKm([c.lng, c.lat], a.p) < app.distKm([c.lng, c.lat], b.p) ? a : b);
      return { H, T: T / s, dir: (Math.atan2(X, Y) * 180 / Math.PI + 360) % 360, points: L, ici };
    }
    /* Quand on vient d'allumer les vagues, la carte répond : elle calcule (quelques secondes la première fois), puis dit la hauteur
       du moment ; ou pourquoi rien ne se voit ici. */
    let mot = 0; const dire = (texte, ms) => { if (!app.occupe) return; clearTimeout(mot); app.occupe(!!texte, texte); if (texte && ms) mot = setTimeout(() => app.occupe(false), ms); };
    const raison = () => !accueil() ? 'Vagues : pas dans ce thème, qui montre le fond' : !laMer.visible || (laMer.prise && !app.active) ? 'Vagues : pas sur ce fond de carte' : map.getZoom() < LOIN ? 'Vagues : rapprochez la carte' : 'Vagues : seulement ' + (opts.ou || 'près de la côte de cette carte');
    async function annoncer() { const t0 = Date.now(); while (voulues() && Date.now() - t0 < 2e4) { if (mer && mer.montree && mer.champ) { dire('Vagues : ' + dit, 3500); return; } await new Promise(r => setTimeout(r, 200)); } dire(''); }
    async function accorder(demande = false) {
      if (seules()) { const oui = !!accueil() && map.getZoom() >= bord() - .4 && laMer.visible && await merDansLaVue(); if (oui !== enVue) enVue = oui; allume.maj(); }
      if (mer) mer.seuil = seules() ? bord() : null;
      if (!voulues()) { if (mer) mer.montrer(false); if (demande) dire(raison(), 3500); else if (!allume()) dire(''); return; }
      if (demande) dire('Calcul des vagues…');
      const t = instant(), e = await houle(t); if (!voulues()) { if (demande) dire(''); return; }
      if (e && e.hors) { if (mer) mer.montrer(false); dit = 'pas de prévision pour ce jour-là'; if (demande) dire('Vagues : ' + dit, 3500); return; }
      if (demande) { if (e || derniere) annoncer(); else dire('Vagues : prévision indisponible pour l\'instant', 3500); }
      if (!e) {   // sans prévision, la mer reste celle de la carte ; un trou de réseau ne l'efface pas : la dernière houle lue sert encore trois heures
        if (derniere && Date.now() - derniere < 108e5) { if (!mer.montree) mer.montrer(true); return; }
        if (mer) mer.montrer(false); dit = 'prévision indisponible pour l\'instant'; return;
      }
      dit = `${fr(e.ici.H)} m toutes les ${Math.round(e.ici.T)} s ${e.ici.nom}${Math.abs(t - Date.now()) > 18e5 ? ', à l\'heure choisie' : ''}`;
      if (!mer) {
        if (!charge && essais++ < 3) charge = S.charger('vagues.js').then(() => S.vagues.installer(app, { genre: 'plongee', emprise: E, large, voile: true, discret: true, repos: 90, releve: !!opts.releve })).catch(x => { console.warn('Vagues :', x); charge = null; return null; });
        mer = await charge; if (!mer) return; mer.seuil = seules() ? bord() : null; if (!voulues()) { mer.montrer(false); return; }
      }
      mer.eclat = (accueil() || {}).eclat || 1; if (!mer.montree) mer.montrer(true);
      mer.etat({ H: e.H, T: e.T, dir: e.dir, N: laMer.niveau, points: e.points }); derniere = Date.now();
    }
    let tard = 0; const bientot = () => { clearTimeout(tard); tard = setTimeout(() => accorder(), 250); };
    map.on('moveend', bientot); app.auChoix(bientot); laMer.surEtat.push(bientot);
    laMer.surNiveau.push(N => { if (!mer || !app.active || !accueil()) return; mer.niveau(N); bientot(); });   // on fait glisser l'heure : l'eau et ses crêtes suivent, le calcul se refait quand le doigt s'arrête
    setInterval(() => { if (!document.hidden) accorder(); }, 12e4);   // la marée monte, l'heure tourne
    document.addEventListener('visibilitychange', () => { if (!document.hidden) bientot(); });
    bientot(); return { accorder, get mer() { return mer; } };
  };
})();
