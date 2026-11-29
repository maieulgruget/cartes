/* Le fond en direct : trois choses du moment, discrètes, posées sur la carte quand aucun thème n'est ouvert.
   - La pluie au radar : la dernière image de RainViewer (radars de Météo-France assemblés, toutes les 10 minutes),
     en bleu léger. Service gratuit pour un usage personnel ; images jusqu'au zoom 7, agrandies au-delà : on voit
     les averses arriver sur la baie, pas la rue où il pleut.
   - Le vent sur la mer : de petites flèches blanches, là où il souffle, plus grandes quand il forcit (modèle
     Open-Meteo, l'heure en cours, sur une grille de 6 × 6 points autour de la vue). Rien sur la terre.
   - La lumière du moment : l'ombrage du relief est éclairé depuis la position réelle du soleil (azimut et hauteur),
     et non plus depuis le nord-ouest conventionnel ; sur le Plan HD, qui n'a pas d'ombrage, un ombrage léger est
     ajouté de jour. La nuit, l'ombrage reprend sa lumière habituelle.
   Tout se rafraîchit seul (radar et vent toutes les 10 minutes, soleil toutes les 2 minutes) et s'efface pendant les
   thèmes, qui ont leurs propres couches.

   Socle.direct.installer(app, { radar: true, vent: true, soleil: true }) */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180;

  function installer(app, opts) {
    opts = Object.assign({ radar: true, vent: true, soleil: true }, opts || {});
    const map = app.map, avant = map.getLayer('analyses') ? 'analyses' : undefined;
    let libre = !app.active;

    // ---------- Pluie au radar ----------
    let radarHeure = null;
    async function radar() {
      if (!opts.radar) return;
      try {
        const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-cache' })).json();
        const f = j.radar && j.radar.past && j.radar.past[j.radar.past.length - 1]; if (!f) return;
        const url = `${j.host}${f.path}/256/{z}/{x}/{y}/2/1_0.png`;   // palette « Universal Blue », lissée, sans neige à part
        radarHeure = f.time * 1000;
        if (map.getSource('direct-radar')) map.getSource('direct-radar').setTiles([url]);
        else {
          map.addSource('direct-radar', { type: 'raster', tiles: [url], tileSize: 256, maxzoom: 7, attribution: 'Pluie : RainViewer' });
          map.addLayer({ id: 'direct-radar', type: 'raster', source: 'direct-radar', layout: { visibility: libre ? 'visible' : 'none' }, paint: { 'raster-opacity': 0.55, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, avant);
        }
      } catch (e) { /* le radar ne répond pas : la carte reste sans */ }
    }

    // ---------- Vent sur la mer ----------
    let grilleVent = null, tVent = null;
    function imageFleche() {
      if (map.hasImage('direct-fleche')) return;
      const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
      x.translate(24, 24); x.lineCap = 'round'; x.lineJoin = 'round';
      const trait = (l, coul) => { x.strokeStyle = coul; x.lineWidth = l; x.beginPath(); x.moveTo(0, 16); x.lineTo(0, -14); x.moveTo(-7, -6); x.lineTo(0, -15); x.lineTo(7, -6); x.stroke(); };
      trait(7, 'rgba(16,25,42,0.55)'); trait(3.2, '#ffffff');
      map.addImage('direct-fleche', x.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
    }
    const dedans = (g, b) => g && b[0] >= g.b[0] && b[1] >= g.b[1] && b[2] <= g.b[2] && b[3] <= g.b[3] && (b[2] - b[0]) > (g.b[2] - g.b[0]) * 0.3;
    async function vent(force) {
      if (!opts.vent) return;
      const vue = app.emprise(0); if (!force && dedans(grilleVent, vue)) return;
      const b = app.emprise(0.25), n = 6, la = [], lo = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { lo.push((b[0] + (b[2] - b[0]) * (i + 0.5) / n).toFixed(3)); la.push((b[3] - (b[3] - b[1]) * (j + 0.5) / n).toFixed(3)); }
      const r = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${la.join(',')}&longitude=${lo.join(',')}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=Europe%2FParis`);
      const l = Array.isArray(r) ? r : r ? [r] : []; if (l.length !== la.length) return;
      // Seulement sur la mer : le point du modèle est à l'altitude zéro (son relief de 90 m ne connaît pas l'estran).
      const feats = l.map((p, k) => p && p.current && (p.elevation == null || p.elevation <= 0.5) ? { type: 'Feature', properties: { v: Math.round(p.current.wind_speed_10m), d: (p.current.wind_direction_10m + 180) % 360 }, geometry: { type: 'Point', coordinates: [+lo[k], +la[k]] } } : null).filter(Boolean);
      grilleVent = { b };
      const data = { type: 'FeatureCollection', features: feats };
      imageFleche();
      if (map.getSource('direct-vent')) map.getSource('direct-vent').setData(data);
      else {
        map.addSource('direct-vent', { type: 'geojson', data });
        map.addLayer({ id: 'direct-vent', type: 'symbol', source: 'direct-vent', layout: { visibility: libre ? 'visible' : 'none', 'icon-image': 'direct-fleche', 'icon-rotate': ['get', 'd'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
          'icon-size': ['interpolate', ['linear'], ['get', 'v'], 0, 0.45, 20, 0.75, 45, 1.15],
          'text-field': ['concat', ['to-string', ['get', 'v']], ''], 'text-size': 10, 'text-offset': [0, 1.6], 'text-font': ['Source Sans Pro Regular'], 'text-optional': true },
          paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(16,25,42,0.7)', 'text-halo-width': 1.2, 'icon-opacity': 0.9 } });
      }
    }

    // ---------- Lumière du moment ----------
    let force = false;
    function soleil() {
      if (!opts.soleil || !map.getLayer('estompe')) return;
      const c = map.getCenter(), s = S.soleil(new Date(), c.lat, c.lng), jour = s.hauteur > 2;
      try {
        map.setPaintProperty('estompe', 'hillshade-illumination-anchor', jour ? 'map' : 'viewport');
        map.setPaintProperty('estompe', 'hillshade-illumination-direction', jour ? Math.round(s.azimut) : 335);
        try { map.setPaintProperty('estompe', 'hillshade-illumination-altitude', jour ? Math.max(5, Math.round(s.hauteur)) : 45); } catch (e) { /* propriété absente : la direction suffit */ }
        // Un fond sans ombrage (le Plan HD) en reçoit un léger, de jour ; il le perd la nuit.
        const vis = map.getLayoutProperty('estompe', 'visibility') !== 'none';
        if (jour && !vis) { map.setLayoutProperty('estompe', 'visibility', 'visible'); map.setPaintProperty('estompe', 'hillshade-exaggeration', 0.18); force = true; }
        else if (!jour && force) { if (map.getPaintProperty('estompe', 'hillshade-exaggeration') === 0.18) map.setLayoutProperty('estompe', 'visibility', 'none'); force = false; }   // seulement l'ombrage ajouté, pas celui d'un fond
      } catch (e) { /* le style n'est pas prêt : au prochain tour */ }
    }

    // ---------- Montrer, cacher, rafraîchir ----------
    const montrer = oui => { libre = oui; for (const id of ['direct-radar', 'direct-vent']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none'); if (oui) vent(); };
    app.auChoix(q => montrer(!q));
    map.on('moveend', () => { clearTimeout(tVent); tVent = setTimeout(() => { if (libre) vent(); }, 600); });
    // Changer de fond rend son ombrage d'origine au fond : on repasse vite pour rallumer la lumière du moment.
    setInterval(() => { if (!document.hidden) soleil(); }, 20000);
    setInterval(() => { if (!document.hidden) { radar(); if (libre) vent(true); } }, 10 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { radar(); soleil(); if (libre) vent(true); } });
    radar(); vent(true); soleil();
    return { get radarHeure() { return radarHeure; } };
  }

  window.Socle.direct = { installer };
})();
