/* La mer : son fond, et l'eau posée dessus au niveau voulu. Une seule mer pour toutes les cartes de Bretagne, à toutes les
   échelles : le secteur détaillé de la baie de Saint-Brieuc (plongee-baie/relief et fond, 6 m) et, autour, toute la Bretagne
   (plongee-baie/large, une cinquantaine de mètres), préparée par relais/mer_bretagne.py dans le même style et raccordée.
   L'eau est une teinte calculée par la carte graphique selon l'épaisseur d'eau : faire monter la mer ne recharge ni ne repeint
   rien, on change la règle de couleur. C'est ce qui permet de l'animer sans à-coups, avec son liseré d'écume et le sable mouillé
   qu'elle laisse en se retirant.

   const mer = await Socle.mer.installer(app, { donnees: '../plongee-baie/', zoomMonde: 10 });
     mer.direct(N)                 le niveau du moment (m, zéro des cartes terrestres), hors des thèmes
     mer.glisser(N, { haut, t })   un thème prend la main : la mer glisse vers N ; haut : la dernière pleine mer (sable découvert en dessous) ;
                                   t : l'instant montré (ms), pour que la houle soit celle de cette heure-là
     mer.rendre()                  le thème rend la main : retour au niveau du moment
     mer.montrer(oui)              tout afficher ou tout retirer
   socle/vagues-moment.js y pose, de près, les vagues du moment en volume.
   Sur les fonds qui portent leur propre dessin de la mer (carte marine, carte au 1/25 000, cartes et photos anciennes), la mer
   s'efface d'elle-même pour les laisser lire ; un thème de marée ouvert n'y pose qu'un voile d'eau.

   socle/plongee.js s'appuie sur ce module (couches pl-large, pl-fond, pl-eau). */
(function () {
  'use strict';
  const S = window.Socle = window.Socle || {};
  // Teinte de l'eau selon son épaisseur (m) : transparente sur le bord, turquoise, puis bleu de plus en plus dense.
  const EAU = [[0, 124, 220, 216, 0], [1.2, 108, 214, 214, 0.14], [4, 74, 192, 208, 0.32], [10, 46, 150, 194, 0.5], [20, 32, 112, 170, 0.66], [35, 23, 80, 138, 0.78], [60, 15, 54, 104, 0.87], [120, 11, 35, 73, 0.92], [400, 8, 22, 50, 0.95]];
  const rgba = (c, a) => `rgba(${c[1]},${c[2]},${c[3]},${a == null ? c[4] : a})`;
  /* Règle de couleur de l'eau pour un niveau N : l'eau sous ce niveau, un liseré d'écume au bord. Si « haut » est donné (la
     dernière pleine mer), ce que la mer a quitté se lit au-dessus : le sable mouillé, sombre près de l'eau, qui sèche en
     montant, puis la laisse de haute mer, un filet clair. */
  function regle(N, o) {
    o = o || {}; const k = o.clarte || 1, st = [];
    for (let i = EAU.length - 1; i >= 1; i--) st.push(N - EAU[i][0] * k, rgba(EAU[i]));
    st.push(N - 0.9, rgba(EAU[1], 0.12), N - 0.4, 'rgba(236,248,250,0.62)', N - 0.05, 'rgba(236,248,250,0.62)');
    const h = o.haut == null ? 0 : o.haut - N;
    if (h > 0.5) st.push(N, 'rgba(70,62,48,0.34)', N + h * 0.45, 'rgba(120,104,74,0.2)', N + h - 0.16, 'rgba(222,200,150,0.26)', N + h - 0.08, 'rgba(250,240,214,0.6)', N + h, 'rgba(250,240,214,0)', 9000, 'rgba(250,240,214,0)');
    else st.push(N, 'rgba(236,248,250,0)', 9000, 'rgba(236,248,250,0)');
    return ['interpolate', ['linear'], ['elevation'], -12000, rgba(EAU[EAU.length - 1]), ...st];
  }
  // Les fonds qui dessinent déjà la mer, ou que l'on ouvre pour lire la côte elle-même.
  const DESSINENT_LA_MER = new Set(['littoral', 'scan25', 'pentes', 'carte1950', 'etatmajor', 'cassini', 'photo1950']);

  /* opts : donnees (dossier), zoomMonde, relief (false : la carte garde son propre relief à terre), credit, zoomMin du secteur ;
     index, indexFond : déjà lus par l'appelant ; dessus : ce que l'appelant glisse entre le fond et l'eau ; niveau de départ. */
  async function installer(app, opts) {
    const map = app.map, racine = new URL(opts.donnees, location.href).href, lire = nom => fetch(racine + nom).then(r => r.ok ? r.json() : null).catch(() => null);
    const [index, indexFond, large] = await Promise.all([opts.index || lire('relief/index.json'), opts.indexFond !== undefined ? opts.indexFond : lire('fond/index.json'), opts.large === false ? null : lire('large/index.json')]);
    const zt = Math.max(...Object.keys(index.tuiles).map(Number));
    const tuiles = await S.module('plongee', 'plongee-tuiles.js', { racine, index, indexFond, large, zt, zMonde: opts.zoomMonde || 12 });
    if (opts.relief !== false) {   // le relief 3D de la carte devient celui-ci : terre et fonds marins
      // Relief déjà affiché (carte ouverte en 3D) : le retirer le temps du changement, sinon MapLibre recoud les tuiles anciennes et nouvelles (« dem dimension mismatch »).
      const terrain = map.getTerrain(); if (terrain) map.setTerrain(null);
      map.getSource('relief').setTiles(['plongee://{z}/{x}/{y}']);
      if (terrain) map.once('idle', () => { if (!map.getTerrain()) map.setTerrain(terrain); });
    }
    const image = { type: 'raster', source: '', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } };
    if (large) {
      map.addSource('pl-large', { type: 'raster', tiles: ['pllarge://{z}/{x}/{y}'], tileSize: 512, minzoom: 5, maxzoom: 14, bounds: large.emprise, attribution: 'Mer : HOMONIM et natures de fond, Shom ; RGE ALTI, IGN' });
      map.addLayer({ ...image, id: 'pl-large', source: 'pl-large' }, 'analyses');
    }
    // Avec l'index des tuiles du fond, les zooms plus fins sont calculés (« le fond vu de près ») ; sans lui, la carte étire la dernière tuile.
    map.addSource('pl-fond', { type: 'raster', tiles: [indexFond ? 'plfond://{z}/{x}/{y}' : racine + 'fond/{z}/{x}/{y}.webp'], tileSize: 512, minzoom: 10, maxzoom: indexFond ? Math.min(17, zt + 3) : zt, bounds: index.emprise, attribution: opts.credit || 'Fonds : Litto3D® Shom-IGN, natures de fond Shom' });
    // Le secteur détaillé arrive en fondu, par-dessus son image réduite que le large porte déjà : rien ne saute en zoomant.
    map.addLayer({ ...image, id: 'pl-fond', source: 'pl-fond', minzoom: 10, paint: { ...image.paint, ...(large ? { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 10.1, 0, 11, 1] } : {}) } }, 'analyses');
    if (opts.dessus) opts.dessus();
    // L'eau lit le relief dans sa propre source (les mêmes tuiles, déjà en mémoire) : la carte dessine mieux une teinte et un relief 3D
    // qui ne partagent pas la même source. Au-delà du zoom des tuiles, le relief est recalculé (adouci) jusqu'au zoom 17 plutôt
    // qu'étiré par la carte graphique : très grossie, une maille du relevé laissait voir ses carrés.
    map.addSource('pl-relief', { type: 'raster-dem', tiles: ['plongee://{z}/{x}/{y}'], tileSize: 512, maxzoom: Math.max(zt, 17), encoding: 'terrarium' });
    let base = opts.niveau || 0, vu = base, voulu = null, haut = null, pris = false, heure = null, image1 = 0, allumee = true; const surEtat = [], surNiveau = [];
    map.addLayer({ id: 'pl-eau', type: 'color-relief', source: 'pl-relief', paint: { 'color-relief-color': regle(base), 'color-relief-opacity': 1 } }, 'analyses');

    const peindre = () => map.setPaintProperty('pl-eau', 'color-relief-color', regle(vu, { haut }));
    // Montrer ou effacer selon le fond : là où la carte dessine déjà la mer, plus de texture, et l'eau d'un thème en voile.
    function accorder() {
      const carte = DESSINENT_LA_MER.has(app.fond), v = (id, oui) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none'); };
      const theme = pris || (opts.themes && opts.themes(app.active));
      v('pl-large', allumee && !carte); v('pl-fond', allumee && !carte); v('pl-eau', allumee && (!carte || theme));
      if (carte && theme) map.setPaintProperty('pl-eau', 'color-relief-opacity', 0.45); else if (accorder.voile) map.setPaintProperty('pl-eau', 'color-relief-opacity', 1);
      accorder.voile = carte && theme; for (const f of surEtat) f();
    }
    if (app.surFond) app.surFond.push(accorder);
    app.auChoix(() => setTimeout(accorder, 0));
    // La mer glisse vers son niveau : l'œil suit la montée au lieu de la voir sauter d'une image à l'autre.
    function vers(N, ms) {
      voulu = N; cancelAnimationFrame(image1);
      if (document.hidden || !(ms > 0) || Math.abs(N - vu) < 0.01) { vu = N; peindre(); return; }
      const de = vu, t0 = performance.now(), pas = t => { const f = Math.min(1, (t - t0) / ms); vu = de + (N - de) * f; peindre(); if (f < 1) image1 = requestAnimationFrame(pas); }; image1 = requestAnimationFrame(pas);
    }
    const api = {
      regle, zt, index, indexFond, tuiles, get niveau() { return voulu == null ? base : voulu; }, get prise() { return pris; }, get heure() { return heure; }, get visible() { return allumee && !DESSINENT_LA_MER.has(app.fond); }, surEtat, surNiveau,   // surEtat : prévenus quand la mer se montre, s'efface, est prise ou rendue par un thème ; surNiveau : quand un thème change son niveau
      direct(N) { const bouge = Math.abs(N - base) > 0.05; base = N; if (bouge) for (const f of surEtat) f(); if (!pris) { cancelAnimationFrame(image1); voulu = null; vu = N; peindre(); } },
      glisser(N, o) { if (!(N === N)) return; const h = o && o.haut != null ? o.haut : null, change = haut !== h; haut = h; heure = o && o.t || null; const avant = pris; pris = true; if (!avant) accorder(); if (voulu === N && !change) return; vers(N, o && o.ms != null ? o.ms : 260); for (const f of surNiveau) f(N); },
      rendre() { if (!pris) return; pris = false; haut = heure = null; accorder(); voulu = null; vers(base, 400); voulu = null; },
      montrer(oui) { allumee = oui; accorder(); }, accorder
    };
    accorder(); return api;
  }
  S.mer = { installer, regle, EAU, rgba };
})();
