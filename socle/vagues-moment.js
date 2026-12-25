/* Les vagues du moment, en volume, sur une carte qui a déjà sa mer (socle/mer.js) : la houle et la mer du vent de l'heure
   (Open-Meteo), conduites sur le fond de la carte jusqu'à l'estran par le moteur de la carte « Vagues » (socle/vagues.js).
   Elles font partie de ce que la carte montre « en ce moment » : allumées d'office, éteintes d'un toucher (« Vagues » dans la
   liste des fonds, ou le bouton « En ce moment »), choix gardé. Elles s'effacent dès qu'un thème s'ouvre et sur les fonds qui
   dessinent leur propre mer.
   Trois échelles, en fondu : de loin (avant le zoom 10), rien ; à l'échelle de la baie, des crêtes à plat, une vague sur deux,
   quatre ou huit, avec leur vraie courbure et leurs zones d'abri ; de près (zoom 13,6), la mer en volume, là où le fond est relevé
   finement (laMer.index.emprise) : ailleurs, une maille de 50 m ne dit pas où une vague casse, et les crêtes restent à plat.
   Rien n'est chargé avant le zoom 10 ; sans un geste pendant une minute et demie, la mer se fige (batterie).

   Socle.vaguesDuMoment(app, laMer, { points: [{ nom, p: [lon, lat] }] })   points : où lire la prévision ; le plus proche de la vue sert.
   releve : la carte garde un relief 3D où la mer est à plat, sans ses fonds (carte Marées).
   large : [ouest, sud, est, nord], où montrer les crêtes à plat (à défaut, le secteur relevé). */
(function () {
  'use strict';
  const S = window.Socle, LOIN = 10;
  S.vaguesDuMoment = function (app, laMer, opts) {
    const map = app.map, E = laMer.index.emprise, large = opts.large || E, fr = v => v.toFixed(1).replace('.', ',');
    let mer = null, charge = null, dit = 'en volume, de près', essais = 0;
    const allume = app.enDirect ? app.enDirect('vagues', 'Vagues', { toString: () => dit }, () => accorder()) : () => true;
    const dedans = () => { const c = map.getCenter(); return c.lng > large[0] && c.lng < large[2] && c.lat > large[1] && c.lat < large[3]; };
    const voulues = () => allume() && laMer.visible && !laMer.prise && !app.active && map.getZoom() >= LOIN && dedans();
    // La houle de l'heure au point de prévision le plus proche de la vue.
    async function houle() {
      const c = map.getCenter(), q = opts.points.reduce((a, b) => app.distKm([c.lng, c.lat], a.p) < app.distKm([c.lng, c.lat], b.p) ? a : b);
      const j = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${q.p[1]}&longitude=${q.p[0]}&hourly=wave_height,wave_direction,wave_period&timezone=GMT&past_days=1&forecast_days=2`), h = j && j.hourly;
      if (!h || !h.wave_height) return null;
      const x = (Date.now() - Date.parse(h.time[0] + ':00Z')) / 36e5, k = Math.floor(x), f = x - k, v = (n, i) => h[n][i]; if (k < 0 || k + 1 >= h.time.length || [k, k + 1].some(i => v('wave_height', i) == null || v('wave_period', i) == null || v('wave_direction', i) == null)) return null;
      const m = n => v(n, k) * (1 - f) + v(n, k + 1) * f, d = ((v('wave_direction', k + 1) - v('wave_direction', k) + 540) % 360) - 180;
      return { H: m('wave_height'), T: m('wave_period'), dir: (v('wave_direction', k) + d * f + 360) % 360, nom: q.nom };
    }
    async function accorder() {
      if (!voulues()) { if (mer) mer.montrer(false); return; }
      const e = await houle(); if (!voulues()) return;
      if (!e) { if (mer) mer.montrer(false); dit = 'prévision indisponible pour l\'instant'; return; }   // sans prévision, la mer reste celle de la carte
      dit = `${fr(e.H)} m toutes les ${Math.round(e.T)} s ${e.nom}`;
      if (!mer) {
        if (!charge && essais++ < 3) charge = S.charger('vagues.js').then(() => S.vagues.installer(app, { genre: 'plongee', emprise: E, voile: true, discret: true, repos: 90, releve: !!opts.releve })).catch(x => { console.warn('Vagues :', x); charge = null; return null; });
        mer = await charge; if (!mer) return; if (!voulues()) { mer.montrer(false); return; }
      }
      if (!mer.montree) mer.montrer(true);
      mer.etat({ H: e.H, T: e.T, dir: e.dir, N: laMer.niveau });
    }
    let tard = 0; const bientot = () => { clearTimeout(tard); tard = setTimeout(accorder, 250); };
    map.on('moveend', bientot); app.auChoix(bientot); laMer.surEtat.push(bientot);
    setInterval(() => { if (!document.hidden) accorder(); }, 12e4);   // la marée monte, l'heure tourne
    document.addEventListener('visibilitychange', () => { if (!document.hidden) bientot(); });
    bientot(); return { accorder, get mer() { return mer; } };
  };
})();
