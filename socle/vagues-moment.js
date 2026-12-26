/* Les vagues du moment, en volume, sur une carte qui a déjà sa mer (socle/mer.js) : la houle et la mer du vent de l'heure
   (Open-Meteo), conduites sur le fond de la carte jusqu'à l'estran par le moteur de la carte « Vagues » (socle/vagues.js).
   Elles font partie de ce que la carte montre « en ce moment » : allumées d'office, éteintes d'un toucher (« Vagues » dans la
   liste des fonds, ou le bouton « En ce moment »), choix gardé. Elles s'effacent dès qu'un thème s'ouvre et sur les fonds qui
   dessinent leur propre mer.
   Trois échelles, en fondu : de très loin (avant le zoom 9), rien ; à l'échelle de la baie, des crêtes à plat, une vague sur deux,
   quatre, huit… avec leur vraie courbure et leurs zones d'abri ; de près (zoom 13,6), la mer en volume, là où le fond est relevé
   finement (laMer.index.emprise) : ailleurs, une maille de 50 m ne dit pas où une vague casse, et les crêtes restent à plat.
   La houle est la même à toutes les échelles : un seul champ pour toute la côte, calé sur la prévision en chaque point.
   Rien n'est chargé avant le zoom 8,6 ; sans un geste pendant une minute et demie, la mer se fige (batterie).

   Socle.vaguesDuMoment(app, laMer, { points: [{ nom, p: [lon, lat] }] })   points : où lire la prévision ; le plus proche de la vue sert.
   releve : la carte garde un relief 3D où la mer est à plat, sans ses fonds (carte Marées).
   large : [ouest, sud, est, nord], où montrer les crêtes à plat (à défaut, le secteur relevé) ; ou : ce secteur, en mots.
   defaut : false pour une carte dont la mer n'est pas le sujet ; les vagues attendent alors leur bouton, et rien n'est chargé. */
(function () {
  'use strict';
  const S = window.Socle, LOIN = 8.6;
  S.vaguesDuMoment = function (app, laMer, opts) {
    const map = app.map, E = laMer.index.emprise, large = opts.large || E, fr = v => v.toFixed(1).replace('.', ',');
    let mer = null, charge = null, dit = 'la houle prévue, animée sur la mer', essais = 0, derniere = 0;
    const allume = app.enDirect ? app.enDirect('vagues', 'Vagues', { toString: () => dit }, oui => accorder(oui), opts.defaut !== false, 'Vagues du moment') : () => true;
    const dedans = () => { const c = map.getCenter(); return c.lng > large[0] && c.lng < large[2] && c.lat > large[1] && c.lat < large[3]; };
    const voulues = () => allume() && laMer.visible && !laMer.prise && !app.active && map.getZoom() >= LOIN && dedans();
    /* La houle de l'heure, lue d'un coup en tous les points de prévision : le calcul passe par chacun d'eux, et la mer ne change
       donc pas quand on se déplace. Cadence et direction : la moyenne des points, les plus agités comptant davantage. */
    async function houle() {
      const P = opts.points, j = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${P.map(q => q.p[1])}&longitude=${P.map(q => q.p[0])}&hourly=wave_height,wave_direction,wave_period&timezone=GMT&past_days=1&forecast_days=2`);
      const L = (Array.isArray(j) ? j : j ? [j] : []).map((d, i) => {
        const h = d && d.hourly; if (!h || !h.wave_height || !P[i]) return null; const x = (Date.now() - Date.parse(h.time[0] + ':00Z')) / 36e5, k = Math.floor(x), f = x - k, v = (n, q) => h[n][q];
        if (k < 0 || k + 1 >= h.time.length || [k, k + 1].some(q => v('wave_height', q) == null || v('wave_period', q) == null || v('wave_direction', q) == null)) return null;
        const m = n => v(n, k) * (1 - f) + v(n, k + 1) * f, e = ((v('wave_direction', k + 1) - v('wave_direction', k) + 540) % 360) - 180;
        return { p: P[i].p, nom: P[i].nom, H: m('wave_height'), T: m('wave_period'), dir: v('wave_direction', k) + e * f };
      }).filter(Boolean); if (!L.length) return null;
      let s = 0, T = 0, X = 0, Y = 0, H = 0; for (const q of L) { const w = q.H * q.H + 1e-3; s += w; T += w * q.T; X += w * Math.sin(q.dir * Math.PI / 180); Y += w * Math.cos(q.dir * Math.PI / 180); H += q.H / L.length; }
      const c = map.getCenter(), ici = L.reduce((a, b) => app.distKm([c.lng, c.lat], a.p) < app.distKm([c.lng, c.lat], b.p) ? a : b);
      return { H, T: T / s, dir: (Math.atan2(X, Y) * 180 / Math.PI + 360) % 360, points: L, ici };
    }
    /* Quand on vient d'allumer les vagues, la carte répond : elle calcule (quelques secondes la première fois), puis dit la hauteur
       du moment ; ou pourquoi rien ne se voit ici. */
    let mot = 0; const dire = (texte, ms) => { if (!app.occupe) return; clearTimeout(mot); app.occupe(!!texte, texte); if (texte && ms) mot = setTimeout(() => app.occupe(false), ms); };
    const raison = () => app.active ? 'Vagues : visibles une fois le thème refermé' : !laMer.visible || laMer.prise ? 'Vagues : pas sur ce fond de carte' : map.getZoom() < LOIN ? 'Vagues : rapprochez la carte' : 'Vagues : seulement ' + (opts.ou || 'près de la côte de cette carte');
    async function annoncer() { const t0 = Date.now(); while (voulues() && Date.now() - t0 < 2e4) { if (mer && mer.montree && mer.champ) { dire('Vagues : ' + dit, 3500); return; } await new Promise(r => setTimeout(r, 200)); } dire(''); }
    async function accorder(demande = false) {
      if (!voulues()) { if (mer) mer.montrer(false); if (demande) dire(raison(), 3500); else if (!allume()) dire(''); return; }
      if (demande) dire('Calcul des vagues…');
      const e = await houle(); if (!voulues()) { if (demande) dire(''); return; }
      if (demande) { if (e || derniere) annoncer(); else dire('Vagues : prévision indisponible pour l\'instant', 3500); }
      if (!e) {   // sans prévision, la mer reste celle de la carte ; un trou de réseau ne l'efface pas : la dernière houle lue sert encore trois heures
        if (derniere && Date.now() - derniere < 108e5) { if (!mer.montree) mer.montrer(true); return; }
        if (mer) mer.montrer(false); dit = 'prévision indisponible pour l\'instant'; return;
      }
      dit = `${fr(e.ici.H)} m toutes les ${Math.round(e.ici.T)} s ${e.ici.nom}`;
      if (!mer) {
        if (!charge && essais++ < 3) charge = S.charger('vagues.js').then(() => S.vagues.installer(app, { genre: 'plongee', emprise: E, large, voile: true, discret: true, repos: 90, releve: !!opts.releve })).catch(x => { console.warn('Vagues :', x); charge = null; return null; });
        mer = await charge; if (!mer) return; if (!voulues()) { mer.montrer(false); return; }
      }
      if (!mer.montree) mer.montrer(true);
      mer.etat({ H: e.H, T: e.T, dir: e.dir, N: laMer.niveau, points: e.points }); derniere = Date.now();
    }
    let tard = 0; const bientot = () => { clearTimeout(tard); tard = setTimeout(() => accorder(), 250); };
    map.on('moveend', bientot); app.auChoix(bientot); laMer.surEtat.push(bientot);
    setInterval(() => { if (!document.hidden) accorder(); }, 12e4);   // la marée monte, l'heure tourne
    document.addEventListener('visibilitychange', () => { if (!document.hidden) bientot(); });
    bientot(); return { accorder, get mer() { return mer; } };
  };
})();
