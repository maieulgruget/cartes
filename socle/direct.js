/* Le fond en direct : trois choses du moment, discrètes, posées sur la carte quand aucun thème n'est ouvert.
   - La pluie au radar : la dernière image de RainViewer (radars de Météo-France assemblés, toutes les 10 minutes),
     en bleu léger. Service gratuit pour un usage personnel ; images jusqu'au zoom 7, agrandies au-delà : on voit
     les averses arriver sur la baie, pas la rue où il pleut.
   - Le vent sur la mer : de petites flèches blanches, là où il souffle, plus grandes quand il forcit (modèle
     Open-Meteo, l'heure en cours, sur une grille de 6 × 6 points autour de la vue). Rien sur la terre.
   - La lumière du moment : l'ombrage du relief est éclairé depuis la position réelle du soleil (azimut et hauteur),
     et non plus depuis le nord-ouest conventionnel ; sur le Plan HD, qui n'a pas d'ombrage, un ombrage léger est
     ajouté de jour. La nuit, l'ombrage reprend sa lumière habituelle.
   En option, pour les cartes qui en ont l'usage :
   - gel : l'isotherme 0 °C de l'heure (modèle Open-Meteo au centre de la vue), tracé en tireté bleu clair sur le relief
     de la vue ; le sous-titre donne son altitude et la limite pluie-neige qui en découle (en général 200 à 300 m plus
     bas, quand il précipite). Pour la montagne.
   - ombres : les ombres portées par le relief à l'heure présente, légères, sur la grille de la vue. Pour la montagne.
   - houle : 'fleches' pose sur la mer de petits chevrons bleus dans le sens où va la houle, avec sa hauteur ; 'titre'
     met dans le sous-titre la houle et la température de l'eau au centre de la vue (Open-Meteo Marine).
   Tout se rafraîchit seul (radar, vent et houle toutes les 10 minutes, soleil toutes les 20 secondes, ombres et
   isotherme toutes les 10 minutes et à chaque déplacement) et s'efface pendant les thèmes, qui ont leurs propres couches.

   Socle.direct.installer(app, { radar: true, vent: true, soleil: true, gel: false, ombres: false, houle: false }) */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180;

  function installer(app, opts) {
    opts = Object.assign({ radar: true, vent: true, soleil: true, gel: false, ombres: false, houle: false }, opts || {});
    /* Ce que le direct a à dire (altitude du 0 °C, houle et eau) va au sous-titre ; en « carte seule », où le titre est
       rangé, une pastille discrète en bas à gauche le reprend. */
    let pastille = null;
    const titres = {}, titrer = () => {
      const t = ['gel', 'houle'].map(k => titres[k]).filter(Boolean).join(' · ');
      app.sousTitre(libre && t ? t : null);
      if (!pastille && t) { pastille = document.createElement('div'); pastille.className = 'directpastille'; document.body.append(pastille); }
      if (pastille) { pastille.textContent = t; pastille.hidden = !(libre && t); }
    };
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

    // ---------- Relief de la vue : isotherme 0 °C et ombres du moment ----------
    let grilleRelief = null, cleRelief = null, tRelief = null;
    async function relief() {
      if (!(opts.gel || opts.ombres) || !libre) return;
      if (map.getZoom() < 10) { app.retirer('direct-ombres', 'direct-gel-nom', 'direct-gel-halo', 'direct-gel'); titres.gel = null; titrer(); return; }
      const b = app.emprise(0.05), cle = b.map(v => v.toFixed(3)).join();
      if (cle !== cleRelief) { cleRelief = cle; try { grilleRelief = await app.grille(b, 300); } catch (e) { grilleRelief = null; } }
      const g = grilleRelief; if (!g || !libre) return;
      if (opts.ombres) ombresDuMoment(g);
      if (opts.gel) await isotherme(g);
    }
    function ombresDuMoment(g) {
      const c = map.getCenter(), s = S.soleil(new Date(), c.lat, c.lng);
      if (s.hauteur <= 1) { app.retirer('direct-ombres'); return; }   // la nuit, l'ombre est partout : rien à dessiner
      const o = app.ombres(g, s.azimut, s.hauteur);
      app.poser('direct-ombres', g, app.peindre(g, k => o[k] ? [28, 40, 72, 105] : null));
      if (map.getLayer('direct-ombres')) map.setLayoutProperty('direct-ombres', 'visibility', libre ? 'visible' : 'none');
    }
    let modeleGel = null;
    async function isotherme(g) {
      const c = map.getCenter(), heure = Math.floor(Date.now() / 36e5);
      if (!modeleGel || modeleGel.heure !== heure || app.distKm([c.lng, c.lat], modeleGel.ll) > 15) {
        const r = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(3)}&longitude=${c.lng.toFixed(3)}&current=freezing_level_height&timezone=Europe%2FParis`);
        const v = r && r.current && r.current.freezing_level_height; if (v == null) return;
        modeleGel = { heure, ll: [c.lng, c.lat], iso: v };
      }
      const iso = modeleGel.iso, arrondi = Math.round(iso / 50) * 50;
      titres.gel = `0 °C vers ${arrondi.toLocaleString('fr-FR')} m · pluie-neige vers ${(Math.round((iso - 250) / 50) * 50).toLocaleString('fr-FR')} m`;
      titrer();
      // La courbe de l'altitude du 0 °C sur le relief de la vue (carrés qui marchent, segments à plat).
      const W = g.w, H = g.h, z = g.z, segs = [];
      const geo = (X, Y) => app.versGeo(g.x0 + (g.x1 - g.x0) * (X + 0.5) / W, g.y1 - (g.y1 - g.y0) * (Y + 0.5) / H);
      const mil = (X1, Y1, v1, X2, Y2, v2) => { const t = (iso - v1) / (v2 - v1); return geo(X1 + t * (X2 - X1), Y1 + t * (Y2 - Y1)); };
      for (let Y = 0; Y < H - 1; Y++) for (let X = 0; X < W - 1; X++) {
        const a = z[Y * W + X], b = z[Y * W + X + 1], cc = z[(Y + 1) * W + X + 1], d = z[(Y + 1) * W + X];
        if (!(a === a && b === b && cc === cc && d === d)) continue;
        const pts = [(a - iso) * (b - iso) < 0 && mil(X, Y, a, X + 1, Y, b), (b - iso) * (cc - iso) < 0 && mil(X + 1, Y, b, X + 1, Y + 1, cc),
          (d - iso) * (cc - iso) < 0 && mil(X, Y + 1, d, X + 1, Y + 1, cc), (a - iso) * (d - iso) < 0 && mil(X, Y, a, X, Y + 1, d)].filter(Boolean);
        if (pts.length === 2) segs.push(pts); else if (pts.length === 4) segs.push([pts[0], pts[1]], [pts[2], pts[3]]);
      }
      // Les segments mis bout à bout, pour que l'étiquette puisse courir le long de la courbe.
      const cle = q => q[0].toFixed(7) + ',' + q[1].toFixed(7), bouts = new Map(), pris = new Uint8Array(segs.length), lignes = [];
      segs.forEach((sg, i) => { for (const q of sg) { const k = cle(q); if (!bouts.has(k)) bouts.set(k, []); bouts.get(k).push(i); } });
      const suivant = (q, sauf) => (bouts.get(cle(q)) || []).find(i => i !== sauf && !pris[i]);
      for (let i = 0; i < segs.length; i++) {
        if (pris[i]) continue; pris[i] = 1; const l = [segs[i][0], segs[i][1]];
        for (const sens of [1, 0]) { let bout = sens ? l[l.length - 1] : l[0], j; while ((j = suivant(bout)) != null) { pris[j] = 1; const sg = segs[j], autre = cle(sg[0]) === cle(bout) ? sg[1] : sg[0]; if (sens) l.push(autre); else l.unshift(autre); bout = autre; } }
        lignes.push(l);
      }
      const data = { type: 'FeatureCollection', features: lignes.map(l => ({ type: 'Feature', properties: { t: `0 °C · ${arrondi.toLocaleString('fr-FR')} m` }, geometry: { type: 'LineString', coordinates: l } })) };
      if (map.getSource('direct-gel')) map.getSource('direct-gel').setData(data);
      else {
        map.addSource('direct-gel', { type: 'geojson', data });
        map.addLayer({ id: 'direct-gel-halo', type: 'line', source: 'direct-gel', layout: { 'line-cap': 'round' }, paint: { 'line-color': 'rgba(16,25,42,0.35)', 'line-width': 3.6 } }, avant);
        map.addLayer({ id: 'direct-gel', type: 'line', source: 'direct-gel', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#9fdcff', 'line-width': 1.8, 'line-dasharray': [2.5, 1.6] } }, avant);
        map.addLayer({ id: 'direct-gel-nom', type: 'symbol', source: 'direct-gel', layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 't'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-keep-upright': true }, paint: { 'text-color': '#dff4ff', 'text-halo-color': 'rgba(16,25,42,0.75)', 'text-halo-width': 1.4 } });
      }
      for (const id of ['direct-gel-halo', 'direct-gel', 'direct-gel-nom']) map.setLayoutProperty(id, 'visibility', libre ? 'visible' : 'none');
    }

    // ---------- Houle et eau ----------
    let grilleHoule = null;
    function imageChevron() {
      if (map.hasImage('direct-chevron')) return;
      const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
      x.translate(24, 24); x.lineCap = 'round'; x.lineJoin = 'round';
      const trait = (l, coul) => { x.strokeStyle = coul; x.lineWidth = l; x.beginPath(); x.moveTo(-10, 2); x.lineTo(0, -8); x.lineTo(10, 2); x.moveTo(-10, 11); x.lineTo(0, 1); x.lineTo(10, 11); x.stroke(); };
      trait(7, 'rgba(16,25,42,0.5)'); trait(3.4, '#7cc8f2');
      map.addImage('direct-chevron', x.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
    }
    const fr = (v, n) => v.toFixed(n).replace('.', ',');
    async function houle(force) {
      if (!opts.houle) return;
      if (opts.houle === 'titre') {
        const c = map.getCenter();
        const r = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${c.lat.toFixed(3)}&longitude=${c.lng.toFixed(3)}&current=wave_height,wave_direction,wave_period,sea_surface_temperature&timezone=Europe%2FParis`);
        const k = r && r.current; if (!k || k.wave_height == null) { titres.houle = null; titrer(); return; }
        titres.houle = `houle ${fr(k.wave_height, 1)} m de ${ROSE[Math.round(k.wave_direction / 45) % 8]}, ${Math.round(k.wave_period)} s` + (k.sea_surface_temperature != null ? ` · eau à ${Math.round(k.sea_surface_temperature)} °C` : '');
        titrer(); return;
      }
      const vue = app.emprise(0); if (!force && dedans(grilleHoule, vue)) return;
      const b = app.emprise(0.25), n = 5, la = [], lo = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { lo.push((b[0] + (b[2] - b[0]) * (i + 0.5) / n).toFixed(3)); la.push((b[3] - (b[3] - b[1]) * (j + 0.5) / n).toFixed(3)); }
      const r = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${la.join(',')}&longitude=${lo.join(',')}&current=wave_height,wave_direction,wave_period&timezone=Europe%2FParis`);
      const l = Array.isArray(r) ? r : r ? [r] : []; if (l.length !== la.length) return;
      const feats = l.map((p, k) => p && p.current && p.current.wave_height != null ? { type: 'Feature', properties: { h: fr(p.current.wave_height, 1) + ' m', d: (p.current.wave_direction + 180) % 360 }, geometry: { type: 'Point', coordinates: [+lo[k], +la[k]] } } : null).filter(Boolean);
      grilleHoule = { b };
      const data = { type: 'FeatureCollection', features: feats };
      imageChevron();
      if (map.getSource('direct-houle')) map.getSource('direct-houle').setData(data);
      else {
        map.addSource('direct-houle', { type: 'geojson', data });
        map.addLayer({ id: 'direct-houle', type: 'symbol', source: 'direct-houle', layout: { visibility: libre ? 'visible' : 'none', 'icon-image': 'direct-chevron', 'icon-rotate': ['get', 'd'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.8,
          'text-field': ['get', 'h'], 'text-size': 10, 'text-offset': [0, 1.6], 'text-font': ['Source Sans Pro Regular'], 'text-optional': true },
          paint: { 'text-color': '#cfeeff', 'text-halo-color': 'rgba(16,25,42,0.7)', 'text-halo-width': 1.2, 'icon-opacity': 0.9 } });
      }
    }
    const ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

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
    const montrer = oui => { libre = oui; for (const id of ['direct-radar', 'direct-vent', 'direct-houle', 'direct-ombres', 'direct-gel', 'direct-gel-halo', 'direct-gel-nom']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none'); titrer(); if (oui) { vent(); houle(); relief(); } };
    app.auChoix(q => montrer(!q));
    map.on('moveend', () => { clearTimeout(tVent); tVent = setTimeout(() => { if (libre) { vent(); houle(); } }, 600); clearTimeout(tRelief); tRelief = setTimeout(() => { if (libre) relief(); }, 800); });
    // Changer de fond rend son ombrage d'origine au fond : on repasse vite pour rallumer la lumière du moment.
    setInterval(() => { if (!document.hidden) soleil(); }, 20000);
    setInterval(() => { if (!document.hidden) { radar(); if (libre) { vent(true); houle(true); relief(); } } }, 10 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { radar(); soleil(); if (libre) { vent(true); houle(true); relief(); } } });
    radar(); vent(true); soleil(); houle(true); relief();
    return { get radarHeure() { return radarHeure; } };
  }

  window.Socle.direct = { installer };
})();
