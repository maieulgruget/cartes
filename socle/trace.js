/* Thème « Itinéraire » : on touche la carte pour poser le départ, l'arrivée et des points de passage ; la carte en tire
   le profil, la distance, le dénivelé, l'horaire étape par étape et une lecture propre à chaque carte (opts.analyse).
   Le tracé se retouche sur la carte (toucher le tracé insère un point de passage, toucher un point le déplace ou le
   retire, le faire glisser le déplace), chaque point de passage peut porter une pause, et chaque étape se fait à pied ou,
   sur les cartes qui ont un réseau (opts.bus : le fichier des horaires, socle/bus.js), en bus. Le tracé est gardé sur
   l'appareil, s'exporte en GPX et s'imprime en fiche. */
(function () {
  'use strict';
  const S = window.Socle, ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const km = m => m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m / 10) * 10 + ' m';
  const heure = m => { m = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const heureMin = m => { m = ((Math.round(m)) % 1440 + 1440) % 1440; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const duree = h => { const m = Math.round(h * 60 / 5) * 5; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const dureeMin = m => m < 60 ? Math.round(m) + ' min' : Math.floor(m / 60) + ' h ' + String(Math.round(m % 60)).padStart(2, '0');
  const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

  // Altitude interpolée entre les quatre mailles voisines.
  function altitude(g, lon, lat) {
    const [x, y] = S.versMerc(lon, lat), fx = (x - g.x0) / (g.x1 - g.x0) * g.w - 0.5, fy = (g.y1 - y) / (g.y1 - g.y0) * g.h - 0.5;
    if (fx < -1 || fy < -1 || fx > g.w || fy > g.h) return NaN;   // hors de la grille lue (une ligne de bus qui sort de l'emprise)
    const i = Math.max(0, Math.min(g.w - 2, Math.floor(fx))), j = Math.max(0, Math.min(g.h - 2, Math.floor(fy))), u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j));
    const a = g.z[j * g.w + i], b = g.z[j * g.w + i + 1], c = g.z[(j + 1) * g.w + i], d = g.z[(j + 1) * g.w + i + 1];
    if (a !== a || b !== b || c !== c || d !== d) { const k = [a, b, c, d].filter(q => q === q); return k.length ? k.reduce((s, q) => s + q, 0) / k.length : NaN; }
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function trace(opts) {
    opts = opts || {};
    const cle = 'cartes.trace.' + (opts.cle || 'defaut'), avecBus = !!opts.bus;
    /* pts : les points posés (pts[0] le départ, le dernier l'arrivée, les autres des points de passage).
       brins[i] : le chemin à pied de pts[i] à pts[i + 1] : une ligne droite, ou, avec opts.sentiers, le chemin que le
       calcul d'itinéraire piéton de l'IGN trouve sur les sentiers et les routes de la BD TOPO.
       pauses[i] : la pause faite au point i, en minutes (comptée dans l'horaire).
       modes[i] : comment se fait l'étape i, 'pied' ou 'bus' (sur les cartes qui ont un réseau). */
    let depart = 480;        // heure de départ, en minutes depuis minuit (8 h par défaut) : elle donne l'heure de passage en chaque point
    let jourBus = 0;         // pour le bus : aujourd'hui (0), demain (1)… jusqu'à six jours
    let profilVu = false;    // le profil du tracé gardé, en bandeau sous les autres thèmes (pastille « Tracé », « Profil »)
    let gardeTrace = true;   // le tracé reste dessiné quand on change de thème (pour rejoindre un point de vol, une cueillette…)
    let pts = [], brins = [], pauses = [], modes = [], surSentiers = opts.sentiers === true;   // opts.sentiers : true (suivi d'office), 'choix' (bouton proposé, éteint au départ)
    const remettre = () => {
      for (let i = 0; i < pts.length - 1; i++) if (!brins[i] || brins[i].length < 2) brins[i] = [pts[i], pts[i + 1]];
      brins.length = Math.max(0, pts.length - 1);
      pauses = pts.map((_, i) => Math.max(0, Math.min(600, +pauses[i] || 0)));
      modes = brins.map((_, i) => avecBus && modes[i] === 'bus' ? 'bus' : 'pied');
    };
    try { const v = JSON.parse(localStorage.getItem(cle)); if (Array.isArray(v)) pts = v; else if (v && v.pts) { pts = v.pts; brins = v.brins || []; pauses = v.pauses || []; modes = v.modes || []; surSentiers = opts.sentiers ? (v.sentiers == null ? surSentiers : !!v.sentiers) : false; gardeTrace = v.garde !== false; profilVu = !!v.profil; if (v.depart >= 0 && v.depart < 1440) depart = v.depart; } } catch (e) { pts = []; }
    remettre();
    const garder = () => { try { localStorage.setItem(cle, JSON.stringify({ pts, brins, pauses, modes, sentiers: surSentiers, garde: gardeTrace, profil: profilVu, depart })); } catch (e) { } };
    /* Tracés enregistrés : « Enregistrer » range le tracé en cours sous un nom, sur l'appareil ; la rangée du panneau les
       ressort d'un toucher (le tracé en cours est alors remplacé). Ils ne quittent pas l'appareil : le GPX sert à les
       emporter ailleurs. */
    const cleGardes = cle + '.gardes';
    let gardes = []; try { const v = JSON.parse(localStorage.getItem(cleGardes)); if (Array.isArray(v)) gardes = v.filter(g => g && g.nom && Array.isArray(g.pts)); } catch (e) { gardes = []; }
    let courant = null;      // nom du tracé enregistré que l'on a sous les yeux, tant qu'on ne l'a pas modifié
    const rangerGardes = () => { try { localStorage.setItem(cleGardes, JSON.stringify(gardes)); } catch (e) { } };
    /* Annuler : chaque retouche (point posé, inséré, déplacé, retiré, sens inversé) range d'abord l'état d'avant. Sans
       rien à annuler (un tracé ressorti de la liste), « Annuler » retire l'arrivée. */
    const histo = [];
    const photo = () => JSON.stringify({ pts, brins, pauses, modes });
    const memoriser = () => { histo.push(photo()); if (histo.length > 40) histo.shift(); };

    // Le chemin à pied : la suite des brins, raccordés.
    const chemin = () => { const l = []; brins.forEach((b, i) => { b = b || [pts[i], pts[i + 1]]; for (let k = i ? 1 : 0; k < b.length; k++) l.push(b[k]); }); return l; };
    /* À vélo (opts.reseau = 'velo') : l'IGN n'a pas de calcul propre au vélo. On prend son calcul piéton sur la BD TOPO, en
       interdisant les sentiers et les escaliers et en évitant les grands axes (importance 1 et 2) : le tracé suit les
       routes, les chemins, les voies vertes et les pistes cyclables. */
    const VELO = [{ constraintType: 'banned', key: 'nature', operator: '=', value: 'sentier' }, { constraintType: 'banned', key: 'nature', operator: '=', value: 'escalier' },
      { constraintType: 'avoid', key: 'importance', operator: '<=', value: 2 }].map(c => JSON.stringify(c)).join('|');
    async function brin(a, b) {
      if (!surSentiers) return [a, b];
      try {
        const r = await fetch(`${S.GEOPF}/navigation/itineraire?${opts.reseau === 'velo' ? 'resource=bdtopo-pgr&constraints=' + encodeURIComponent(VELO) : 'resource=bdtopo-osrm'}&profile=pedestrian&optimization=shortest&start=${a[0]},${a[1]}&end=${b[0]},${b[1]}&geometryFormat=geojson&getSteps=false`);
        const g = r.ok ? (await r.json()).geometry : null, c = g && g.coordinates;
        if (!c || c.length < 2) return [a, b];
        // Le calcul part du chemin le plus proche : on raccorde aux points posés. Un détour démesuré (pas de sentier ici) : ligne droite.
        const droit = S.distKm(a, b), l = c.map(q => [+q[0].toFixed(6), +q[1].toFixed(6)]);
        if (S.distKm(a, l[0]) > Math.max(0.4, droit) || S.distKm(b, l[l.length - 1]) > Math.max(0.4, droit)) return [a, b];
        return [a, ...l, b];
      } catch (e) { return [a, b]; }
    }

    /* Noms des points : le lieu-dit, le sommet, le col, le refuge à moins de 250 m (géocodage inverse de l'IGN), sinon
       « Point de passage n ». Lus une fois par point et gardés pour la séance. */
    const noms = new Map(), enLecture = new Set();
    const cleNom = p => p[0].toFixed(5) + ',' + p[1].toFixed(5);
    const nomDe = i => { const n = pts.length, t = pts[i] && noms.get(cleNom(pts[i])); const base = i === 0 ? 'Départ' : i === n - 1 ? 'Arrivée' : 'Point ' + i; return t ? (i === 0 || i === n - 1 ? base + ' · ' + t : t) : base; };
    const etiquette = i => i === 0 ? 'A' : i === pts.length - 1 ? 'B' : String(i);
    function lireNoms(apres) {
      pts.forEach(p => {
        const k = cleNom(p); if (noms.has(k) || enLecture.has(k)) return; enLecture.add(k);
        fetch(`${S.GEOPF}/geocodage/reverse?lon=${p[0]}&lat=${p[1]}&index=poi&limit=3`).then(r => r.ok ? r.json() : null).then(j => {
          const f = ((j && j.features) || []).map(x => x.properties).find(x => x && x.toponym && x.distance <= 250 && !(x.category || []).includes('commune'));
          noms.set(k, f ? f.toponym : ''); if (f && apres) apres();
        }).catch(() => noms.set(k, '')).finally(() => enLecture.delete(k));
      });
    }

    let d = null, tour = 0, suivi = null, passage = false, ed = null;
    let taillePlein = 'profil';   // ce que le plein écran montre sous la carte : 'profil', 'reglages' ou 'carte' (voir q.plein)
    const emprise = l => { let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const p of l) { o = Math.min(o, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); } return [o, s, e, n]; };
    const toutLeTrace = () => d ? d.xy : chemin();
    // La carte cadrée sur le tracé, dans la place que laissent l'en-tête et les commandes du plein écran.
    function cadrerTrace(app) {
      setTimeout(() => {
        const l = toutLeTrace(); if (l.length < 2) return; const [o, s, e, n] = emprise(l);
        const bas = document.querySelector('.pilote.plein .p-bas'), tete = document.querySelector('.pilote.plein .p-tete'), cv = app.map.getCanvas().getBoundingClientRect();
        const m = app.marges({ top: (tete ? tete.getBoundingClientRect().bottom - cv.top : 90) + 28, bottom: (bas ? cv.bottom - bas.getBoundingClientRect().top : 60) + 28, left: 36, right: 36 });
        app.map.fitBounds([[o, s], [e, n]], { padding: m, pitch: app.map.getPitch(), bearing: app.map.getBearing(), maxZoom: 16, duration: 900 });
      }, 80);
    }
    // Échantillon du tracé le plus proche d'une distance (m) depuis le départ, ou d'un point de la carte.
    const indiceA = s => { let a = 0, b = d.dist.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (d.dist[m] < s) a = m; else b = m; } return s - d.dist[a] < d.dist[b] - s ? a : b; };
    const indicePres = ll => { const k = Math.cos(ll.lat * Math.PI / 180); let im = 0, dm = Infinity; d.xy.forEach((p, i) => { const dx = (p[0] - ll.lng) * k, dy = p[1] - ll.lat, q = dx * dx + dy * dy; if (q < dm) { dm = q; im = i; } }); return im; };
    /* Le profil se suit du doigt : distance, altitude, pente du tracé (sur une centaine de mètres) et, là où elle compte,
       pente du versant sous le tracé, heure de passage ; en bus, la ligne. Le repère se pose au même endroit sur la carte. */
    function lier(app, svg, phrase, bas, lacher) {
      if (!svg || !d) return null;
      const dd = d, n = dd.dist.length;
      return app.suiviProfil(svg, { x0: 4, x1: 316, total: dd.total, y: [6, bas], phrase, lacher: lacher && (s => lacher(dd.xy[indiceA(s)])), ici(s) {
        if (dd !== d) return null;
        const i = indiceA(s), quand = ` · vers <span class="fort">${heureMin(depart + dd.temps[i] * 60)}</span>`;
        if (dd.bus[i]) { const l = dd.bus[i]; return { p: dd.xy[i], texte: `<span class="fort">${km(dd.dist[i])}</span> · en bus, ligne <span class="fort">${l}</span>${quand}` }; }
        let a = i, b = i; while (a > 0 && dd.dist[i] - dd.dist[a] < 50) a--; while (b < n - 1 && dd.dist[b] - dd.dist[i] < 50) b++;
        const pc = dd.dist[b] > dd.dist[a] ? (dd.z[b] - dd.z[a]) / (dd.dist[b] - dd.dist[a]) * 100 : 0, v = dd.pente[i];
        return { p: dd.xy[i], texte: `<span class="fort">${km(dd.dist[i])}</span> · <span class="fort">${Math.round(dd.z[i])} m</span> · ${pc >= 0.5 ? 'montée' : pc <= -0.5 ? 'descente' : 'plat'}${Math.abs(pc) >= 0.5 ? ' ' + Math.round(Math.abs(pc)) + ' %' : ''}${opts.seuilPente !== false && v === v ? ` · versant ${Math.round(v)}°` : ''}${quand}` };
      } });
    }
    // À la souris, le sens inverse : survoler le tracé sur la carte place le trait sur le profil (au doigt, toucher la carte pose un point).
    const surTrace = e => { if (suivi && d && e.originalEvent && e.originalEvent.buttons === 0) suivi.montrer(d.dist[indicePres(e.lngLat)]); }, horsTrace = () => { if (suivi) suivi.effacer(); };

    /* Le dessin : les étapes à pied en trait plein, les étapes en bus dans la couleur de la ligne (la marche jusqu'à
       l'arrêt en pointillé), les points numérotés (A le départ, B l'arrivée, 1, 2… les points de passage). apercu : les
       points d'un glisser en cours, reliés en ligne droite aux voisins. */
    function dessinerLigne(app, apercu) {
      const fc = { type: 'FeatureCollection', features: [] }, P = apercu || pts;
      if (apercu) { if (P.length > 1) fc.features.push({ type: 'Feature', properties: { r: 'ligne' }, geometry: { type: 'LineString', coordinates: P } }); }
      else if (pts.length > 1) {
        brins.forEach((b, i) => {
          const e = d && d.etapes && d.etapes[i];
          if (e && e.legs) e.legs.forEach(l => fc.features.push({ type: 'Feature', properties: { r: l.type === 'bus' ? 'bus' : 'marche', coul: l.coul || '#1a2e4a', c: l.c || '' }, geometry: { type: 'LineString', coordinates: l.xy } }));
          else fc.features.push({ type: 'Feature', properties: { r: 'ligne', e: i }, geometry: { type: 'LineString', coordinates: b || [pts[i], pts[i + 1]] } });
        });
      }
      if (!apercu && d && d.raide.length) fc.features.push({ type: 'Feature', properties: { r: 'raide' }, geometry: { type: 'MultiLineString', coordinates: d.raide } });
      P.forEach((p, i) => fc.features.push({ type: 'Feature', properties: { i, r: i === 0 ? 'depart' : i === P.length - 1 && P.length > 1 ? 'arrivee' : 'point', n: i === 0 ? 'A' : i === P.length - 1 && P.length > 1 ? 'B' : String(i) }, geometry: { type: 'Point', coordinates: p } }));
      if (!apercu && d && d.repere) fc.features.push({ type: 'Feature', properties: { r: 'repere', nom: d.repere === d.repereAnalyse ? (d.repereNom || '') : '' }, geometry: { type: 'Point', coordinates: d.repere } });
      const m = app.map;
      if (m.getSource('trace')) { m.getSource('trace').setData(fc); return; }
      m.addSource('trace', { type: 'geojson', data: fc });
      const ligne = ['in', ['get', 'r'], ['literal', ['ligne', 'bus']]];
      m.addLayer({ id: 'trace-bord', type: 'line', source: 'trace', filter: ligne, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['match', ['get', 'r'], 'bus', 9, 7], 'line-opacity': 0.9 } });
      m.addLayer({ id: 'trace-ligne', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'ligne'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a2e4a', 'line-width': 4 } });
      m.addLayer({ id: 'trace-bus', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'bus'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'coul'], 'line-width': 5.5 } });
      m.addLayer({ id: 'trace-marche', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'marche'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a2e4a', 'line-width': 3, 'line-dasharray': [0.6, 1.8] } });
      m.addLayer({ id: 'trace-raide', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'raide'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#e63946', 'line-width': 4 } });
      m.addLayer({ id: 'trace-bus-nom', type: 'symbol', source: 'trace', filter: ['==', ['get', 'r'], 'bus'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'c'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12, 'text-keep-upright': true }, paint: { 'text-color': ['get', 'coul'], 'text-halo-color': '#ffffff', 'text-halo-width': 2.4 } });
      m.addLayer({ id: 'trace-points', type: 'circle', source: 'trace', filter: ['all', ['==', ['geometry-type'], 'Point'], ['!=', ['get', 'r'], 'repere']],
        paint: { 'circle-radius': ['match', ['get', 'r'], 'point', 8, 9], 'circle-color': ['match', ['get', 'r'], 'depart', '#2a9d8f', 'arrivee', '#b8963e', '#1a2e4a'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'trace-num', type: 'symbol', source: 'trace', filter: ['all', ['==', ['geometry-type'], 'Point'], ['!=', ['get', 'r'], 'repere']], layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ffffff' } });
      m.addLayer({ id: 'trace-repere', type: 'circle', source: 'trace', filter: ['==', ['get', 'r'], 'repere'], paint: { 'circle-radius': 8, 'circle-color': '#e63946', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      // Le point rouge porte son nom (ce que l'analyse de la carte y signale : la pente la plus forte, par exemple).
      m.addLayer({ id: 'trace-repere-nom', type: 'symbol', source: 'trace', filter: ['==', ['get', 'r'], 'repere'], layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12.5, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': '#8f1d27', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
    }
    const COUCHES = ['trace-repere-nom', 'trace-repere', 'trace-num', 'trace-points', 'trace-bus-nom', 'trace-raide', 'trace-marche', 'trace-bus', 'trace-ligne', 'trace-bord'];

    /* Profil en long : aire sous la courbe, tronçons raides en rouge, étapes en bus en bande grise, points de passage
       marqués d'un trait et de leur numéro, repères d'altitude et de distance. */
    function profil(d, large, haut) {
      const W = large || 320, H = haut || 96, mg = 4, z0 = Math.floor(d.zmin / 50) * 50, z1 = Math.max(z0 + 50, Math.ceil(d.zmax / 50) * 50);
      const X = s => mg + (W - 2 * mg) * s / d.total, Y = z => H - 14 - (H - 26) * (z - z0) / (z1 - z0);
      let chemin = '', rouge = '', bandes = '', marques = '';
      d.dist.forEach((s, i) => { chemin += (i ? 'L' : 'M') + X(s).toFixed(1) + ' ' + Y(d.z[i]).toFixed(1); });
      for (let i = 1; i < d.dist.length; i++) if (d.fort[i]) rouge += `M${X(d.dist[i - 1]).toFixed(1)} ${Y(d.z[i - 1]).toFixed(1)}L${X(d.dist[i]).toFixed(1)} ${Y(d.z[i]).toFixed(1)}`;
      for (let i = 0; i < d.dist.length;) { if (!d.bus[i]) { i++; continue; } let j = i; while (j < d.dist.length - 1 && d.bus[j + 1]) j++; const x0 = X(d.dist[Math.max(0, i - 1)]), x1 = X(d.dist[j]); bandes += `<rect x="${x0.toFixed(1)}" y="2" width="${Math.max(1, x1 - x0).toFixed(1)}" height="${H - 16}" fill="currentColor" opacity="0.08"/>${x1 - x0 > 26 ? `<text x="${((x0 + x1) / 2).toFixed(1)}" y="${H - 18}" font-size="9" fill="currentColor" opacity="0.7" text-anchor="middle">bus ${d.bus[i]}</text>` : ''}`; i = j + 1; }
      (d.passages || []).forEach((p, k) => { if (k === 0 || k === d.passages.length - 1) return; const x = X(p.s).toFixed(1); marques += `<line x1="${x}" x2="${x}" y1="12" y2="${H - 14}" stroke="currentColor" stroke-width="0.8" stroke-dasharray="2 2" opacity="0.6"/><circle cx="${x}" cy="8" r="5.5" fill="#1a2e4a"/><text x="${x}" y="10.6" font-size="7.5" fill="#fff" text-anchor="middle">${k}</text>`; });
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Profil du tracé" style="display:block;margin:4px 0">${bandes}
        <path d="${chemin}L${X(d.total).toFixed(1)} ${H - 14}L${mg} ${H - 14}Z" fill="currentColor" opacity="0.14"/>
        <path d="${chemin}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="${rouge}" fill="none" stroke="#e63946" stroke-width="2.6" stroke-linecap="round"/>${marques}
        <text x="${W - mg}" y="10" font-size="9" fill="currentColor" opacity="0.75" text-anchor="end">${Math.round(d.zmax)} m</text>
        <text x="${mg}" y="${H - 3}" font-size="9" fill="currentColor" opacity="0.75">${Math.round(d.zmin)} m · départ</text>
        <text x="${W - mg}" y="${H - 3}" font-size="9" fill="currentColor" opacity="0.75" text-anchor="end">${km(d.total)}</text></svg>`;
    }

    // La phrase du tracé : longueur, dénivelé, puis l'horaire (départ choisi, arrivée estimée, pauses et bus compris).
    const resume = () => {
      const pz = pauses.reduce((s, p, i) => s + (i > 0 && i < pts.length - 1 ? p : 0), 0), nb = d.etapes.filter(e => e.legs && e.legs.some(l => l.type === 'bus')).length;
      const deniv = d.kmBus && d.dplus < 5 && d.dmoins < 5 ? '' : `, <span class="fort">+${Math.round(d.dplus)} m</span> / −${Math.round(d.dmoins)} m${d.kmBus ? ' à pied' : ''}`;
      return `<span class="fort">${km(d.total)}</span>${d.kmBus ? ` dont ${km(d.kmBus)} en bus` : ''}${deniv} · départ ${heure(depart)}, arrivée vers <span class="fort">${heureMin(depart + d.heures * 60)}</span> (${dureeMin(d.heures * 60)}${pz ? `, dont ${dureeMin(pz)} de pause` : ', pauses non comprises'}${nb ? ', attentes comprises' : ''}). De ${Math.round(d.z[0])} m à ${Math.round(d.z[d.z.length - 1])} m${d.zmax > Math.max(d.z[0], d.z[d.z.length - 1]) + 5 ? `, point haut ${Math.round(d.zmax)} m` : ''}.`;
    };
    /* La feuille de route : chaque point avec son heure (et sa pause), chaque étape avec sa longueur, sa durée et, sur
       les cartes qui ont un réseau, son mode (« à pied » ou « en bus », qui se change d'un toucher). Elle n'apparaît
       qu'avec des points de passage ou une étape en bus : pour un simple A → B, la phrase suffit. */
    function feuille() {
      if (!d || (pts.length < 3 && !d.etapes.some(e => e.mode === 'bus'))) return '';
      let h = '';
      d.passages.forEach((p, i) => {
        h += `<div class="tr-pt"><b class="tr-n${i === 0 ? ' a' : i === pts.length - 1 ? ' b' : ''}">${etiquette(i)}</b><span class="tr-nom">${nomDe(i).replace(/^(Départ|Arrivée) · /, '')}</span><span class="tr-h">${heureMin(p.t)}${p.pause ? ` <small>+ ${dureeMin(p.pause)}</small>` : ''}</span></div>`;
        const e = d.etapes[i]; if (!e) return;
        const corps = e.legs ? e.legs.map(l => l.type === 'bus' ? `<span class="tr-leg"><b style="background:${l.coul};color:${l.txt || '#fff'}">${l.c}</b> ${heureMin(l.t0)} ${l.de} → ${heureMin(l.t1)} ${l.a}</span>` : l.min >= 1 ? `<span class="tr-leg">à pied ${dureeMin(l.min)}${l.attente >= 2 ? `, attente ${dureeMin(l.attente)}` : ''}</span>` : l.attente >= 1 ? `<span class="tr-leg">correspondance, attente ${dureeMin(l.attente)}</span>` : '').join('') : `<span class="tr-leg">${km(e.m)}${e.dplus >= 10 ? ` · +${Math.round(e.dplus)} m` : ''} · ${dureeMin(e.min)}${e.note ? ` · ${e.note}` : ''}</span>`;
        h += `<div class="tr-et">${avecBus ? `<button class="tr-mode" data-e="${i}" aria-pressed="${e.mode === 'bus'}" title="Faire cette étape ${e.mode === 'bus' ? 'à pied' : 'en bus'}">${e.mode === 'bus' ? 'Bus' : 'À pied'}</button>` : ''}${corps}</div>`;
      });
      return h;
    }
    // Ce que dit le panneau quand le tracé change sans être recalculé (l'heure, un nom de lieu arrivé).
    const majHeure = c => { const b = c && c.querySelector('.hdep'); if (b) b.textContent = 'Départ ' + heure(depart); const j = c && c.querySelector('.bjour'); if (j) j.textContent = jourTexte(); if (c && d && !(suivi && suivi.actif)) c.querySelector('.etat').innerHTML = resume(); if (c) c.querySelector('.etapes').innerHTML = feuille(); if (bandeau) { bandeau._d = null; majBandeau(); } };
    const jourTexte = () => { if (jourBus === 0) return 'Aujourd\'hui'; if (jourBus === 1) return 'Demain'; const t = new Date(); t.setDate(t.getDate() + jourBus); return JOURS[(t.getDay() + 6) % 7].replace(/^./, x => x.toUpperCase()); };

    /* Le calcul, étape par étape, dans l'ordre : chaque étape part à l'heure d'arrivée au point précédent, pause faite.
       À pied : le relief le long du brin, et le temps de marche de l'étape par la règle des topos (le plat et le
       dénivelé comptés à part, le plus long des deux plus la moitié de l'autre ; allures de la carte dans opts.allure).
       En bus : le trajet que socle/bus.js trouve dans les horaires (marche jusqu'à l'arrêt, attente, bus, éventuelle
       correspondance, marche jusqu'au point) ; sans bus utile, l'étape se fait à pied et le dit. */
    async function calculer(app, c) {
      const moi = ++tour; d = null; app.survol.maj();
      suivi = null; app.repereProfil(null);
      if (!c) return;
      if (pts.length < 2) { c.querySelector('.profil').innerHTML = ''; c.querySelector('.bilan').innerHTML = ''; c.querySelector('.etapes').innerHTML = ''; c.querySelector('.etat').textContent = pts.length ? 'Départ posé. Touche la carte pour poser l\'arrivée.' : (opts.intro || 'Touche la carte pour poser le départ, puis l\'arrivée ; touche ensuite le tracé pour y ajouter un point de passage.'); dessinerLigne(app); return; }
      lireNoms(() => { if (moi === tour && app.active === q) majHeure(c); });
      // Le réseau, s'il y a une étape en bus.
      let R = null;
      if (modes.includes('bus')) {
        if (!S.bus) { modes = modes.map(() => 'pied'); }
        else { app.occupe(true, 'Lecture des horaires…'); try { R = await S.bus.charger(opts.bus); } catch (e) { R = null; } app.occupe(false); if (moi !== tour || app.active !== q) return; }
      }
      // emprise du tracé (les étapes à pied, et les points), élargie pour que les calculs voient le relief alentour
      const [o, s, e, n] = emprise(chemin().concat(pts));
      const latm = (s + n) / 2, mx = Math.max((e - o) * 0.3, 0.006 / Math.cos(latm * Math.PI / 180)), my = Math.max((n - s) * 0.3, 0.006);
      const b = [o - mx, s - my, e + mx, n + my], largM = (b[2] - b[0]) * 111200 * Math.cos(latm * Math.PI / 180);
      app.occupe(true, 'Lecture du relief…');
      let g; try { g = await app.grille(b, Math.max(200, Math.min(700, largM / 6)), { couche: opts.couche }); } catch (err) { app.occupe(false); if (moi === tour) c.querySelector('.etat').textContent = 'Le relief ne répond pas pour l\'instant. Réessaie dans un moment.'; return; }
      app.occupe(false); if (moi !== tour || app.active !== q) return;
      const a = app.pentes(g), al = Object.assign({ plat: 4, montee: 300, descente: 500 }, opts.allure || {});
      const pas = Math.max(g.pas * 0.8, chemin().reduce((t, p, i, l) => i ? t + S.distKm(l[i - 1], p) * 1000 : 0, 0) / 800);
      const dist = [], z = [], xy = [], pt = [], ex = [], temps = [], bus = [], ie = [], etapes = [], passages = [];
      let acc = 0, t = depart, dplus = 0, dmoins = 0, kmBus = 0;
      // Échantillonne une ligne ; quand(f) donne l'heure (minutes) à la fraction f de la ligne, ligne : le numéro de bus ou ''.
      const echantillonner = (l, quand, ligne) => {
        const seg = []; let tot = 0; for (let i = 1; i < l.length; i++) { const x = S.distKm(l[i - 1], l[i]) * 1000; seg.push(x); tot += x; }
        const p0 = ligne ? Math.max(pas, tot / 120) : pas;
        for (let i = 0, cum = 0; i < seg.length; i++) {
          const nb = Math.max(1, Math.round(seg[i] / p0));
          for (let k = i === 0 && dist.length === 0 ? 0 : 1; k <= nb; k++) {
            const f = k / nb, lon = l[i][0] + (l[i + 1][0] - l[i][0]) * f, lat = l[i][1] + (l[i + 1][1] - l[i][1]) * f, kk = app.indice(g, lon, lat);
            dist.push(acc + cum + seg[i] * f); z.push(altitude(g, lon, lat)); xy.push([lon, lat]); pt.push(!ligne && kk >= 0 ? a.pente[kk] : NaN); ex.push(!ligne && kk >= 0 ? a.expo[kk] : NaN);
            temps.push(quand(tot ? (cum + seg[i] * f) / tot : 1)); bus.push(ligne || ''); ie.push(etapes.length);
          }
          cum += seg[i];
        }
        acc += tot; return tot;
      };
      for (let i = 0; i < brins.length; i++) {
        passages.push({ s: acc, t, pause: i ? pauses[i] : 0 });
        if (i) t += pauses[i];
        const t0 = t;
        let tr = null;
        if (modes[i] === 'bus' && R) { try { tr = S.bus.trajet(R, pts[i], pts[i + 1], t0, jourBus); } catch (err) { console.error(err); tr = null; } }
        if (tr && tr.legs.some(l => l.type === 'bus')) {
          // L'étape en bus : chaque morceau échantillonné à son heure.
          for (const l of tr.legs) {
            const m = echantillonner(l.xy, f => l.t0 + (l.t1 - l.t0) * f, l.type === 'bus' ? l.c : '');
            if (l.type === 'bus') kmBus += m;
          }
          etapes.push({ mode: 'bus', legs: tr.legs, t0, t1: tr.t1, m: acc - passages[i].s, min: tr.t1 - t0 });
          t = tr.t1;
        } else {
          // L'étape à pied : temps de marche de l'étape, par la règle des topos.
          const debut = z.length, m0 = acc;
          echantillonner(brins[i], () => 0, '');
          for (let k = debut; k < z.length; k++) if (z[k] !== z[k]) z[k] = k ? z[k - 1] : (z.find(v => v === v) || 0);
          let ref = z[debut], cp = 0, cm = 0;
          for (let k = debut; k < z.length; k++) { const v = z[k]; if (v - ref > 3) { cp += v - ref; ref = v; } else if (ref - v > 3) { cm += ref - v; ref = v; } const x = (dist[k] - m0) / 1000 / al.plat, y = cp / al.montee + cm / al.descente; temps[k] = t0 + (Math.max(x, y) + Math.min(x, y) / 2) * 60; }
          dplus += cp; dmoins += cm;
          const min = (temps[z.length - 1] || t0) - t0;
          etapes.push({ mode: 'pied', t0, m: acc - m0, dplus: cp, min, note: modes[i] === 'bus' ? (R ? 'pas de bus utile à cette heure' : 'horaires illisibles') : '' });
          t = t0 + min;
        }
      }
      passages.push({ s: acc, t, pause: 0 });
      for (let i = 0; i < z.length; i++) if (z[i] !== z[i]) z[i] = i ? z[i - 1] : (z.find(v => v === v) || 0);
      const rel = temps.map((v, k) => v - etapes[ie[k]].t0);   // minutes depuis le début de l'étape : pour recaler l'horaire sans tout refaire
      for (let i = 0; i < temps.length; i++) temps[i] = (temps[i] - depart) / 60;   // en heures depuis le départ, comme avant
      let zmin = Infinity, zmax = -Infinity, imin = 0, imax = 0;
      z.forEach((v, i) => { if (bus[i]) return; if (v < zmin) { zmin = v; imin = i; } if (v > zmax) { zmax = v; imax = i; } });
      if (zmin === Infinity) { zmin = Math.min(...z); zmax = Math.max(...z); }
      const seuil = opts.seuilPente || 30, fort = pt.map(p => p >= seuil), raide = []; let cours = null;
      fort.forEach((f, i) => { if (f) { if (!cours) { cours = [xy[Math.max(0, i - 1)]]; raide.push(cours); } cours.push(xy[i]); } else cours = null; });
      d = { pts, g, a, dist, z, xy, pente: pt, expo: ex, fort, raide: opts.seuilPente === false ? [] : raide, total: acc, dplus, dmoins, zmin, zmax, imin, imax, temps, heures: (t - depart) / 60, allure: al, repere: null, bus, ie, rel, etapes, passages, kmBus };
      if (opts.seuilPente === false) d.fort = d.fort.map(() => false);
      c.querySelector('.etat').innerHTML = resume();
      c.querySelector('.etapes').innerHTML = feuille();
      c.querySelector('.profil').innerHTML = profil(d); suivi = lier(app, c.querySelector('.profil svg'), c.querySelector('.etat'), 82);
      dessinerLigne(app);
      let html = ''; try { html = opts.analyse ? await opts.analyse(app, d) : ''; } catch (err) { console.error(err); html = '<p class="petit">L\'analyse du tracé n\'a pas abouti.</p>'; }
      if (moi !== tour || app.active !== q) return;
      c.querySelector('.bilan').innerHTML = html; d.bilan = html; d.repereAnalyse = d.repere; dessinerLigne(app); app.survol.maj();
      if (opts.apres) opts.apres(app, c, d);
      if (bandeau) { bandeau._d = null; majBandeau(); }
    }

    /* Retoucher le tracé : chaque changement (point ajouté, inséré, déplacé, retiré) ne refait que les brins qui touchent
       le point, puis relance le calcul. */
    function appliquer(app, nv, quoi) {
      memoriser(); courant = null; tour++; d = null; if (q._majGardes) q._majGardes();
      const i = quoi.i, mode = modes[Math.max(0, Math.min(modes.length - 1, i - 1))] || 'pied';
      const ancien = pts; pts = nv;
      if (quoi.type === 'ajouter') { if (pts.length > 1) { brins.push(null); modes.push(mode); } pauses.push(0); }
      else if (quoi.type === 'inserer') { brins.splice(i - 1, 1, null, null); modes.splice(i - 1, 1, mode, mode); pauses.splice(i, 0, 0); }
      else if (quoi.type === 'deplacer') { if (i > 0) brins[i - 1] = null; if (i < pts.length - 1) brins[i] = null; }
      else if (quoi.type === 'retirer') {
        if (pts.length < 2) { brins = []; modes = []; }
        else if (i === 0) { brins.shift(); modes.shift(); } else if (i === ancien.length - 1) { brins.pop(); modes.pop(); } else { brins.splice(i - 1, 2, null); modes.splice(i - 1, 2, modes[i - 1]); }
        pauses.splice(i, 1);
      }
      app.sansBulle(); dessinerLigne(app);
      return remplir(app);
    }
    /* Les brins à refaire (null) se cherchent ensemble ; une retouche faite pendant la recherche en relance une autre, et
       seule la dernière recalcule le tracé. */
    let tourBrins = 0;
    async function remplir(app) {
      const jeton = ++tourBrins, refaire = brins.map((x, k) => x ? null : k).filter(k => k != null), bouts = refaire.map(k => [pts[k], pts[k + 1]]);
      if (refaire.length && surSentiers) app.occupe(true, 'Recherche du sentier…');
      const faits = await Promise.all(bouts.map(([a, b]) => brin(a, b)));
      if (jeton !== tourBrins) return;
      app.occupe(false);
      refaire.forEach((k, j) => { if (!brins[k] && pts[k] === bouts[j][0] && pts[k + 1] === bouts[j][1]) brins[k] = faits[j]; });
      if (brins.some(x => !x)) return remplir(app);
      remettre(); garder(); if (q._majGardes) q._majGardes(); dessinerLigne(app);
      if (app.active === q) calculer(app, q._c); else { d = null; majPastille(); }
    }
    function annuler(app) {
      const v = histo.pop();
      if (!v) { if (!pts.length) return; appliquer(app, pts.slice(0, -1), { type: 'retirer', i: pts.length - 1 }); histo.pop(); return; }
      const o2 = JSON.parse(v); pts = o2.pts; brins = o2.brins; pauses = o2.pauses; modes = o2.modes; courant = null; tour++; d = null; if (q._majGardes) q._majGardes(); dessinerLigne(app); remplir(app);
    }
    function inverser(app) {
      if (pts.length < 2) return; memoriser();
      pts = pts.slice().reverse(); brins = brins.slice().reverse().map(b => b && b.slice().reverse()); pauses = pauses.slice().reverse(); modes = modes.slice().reverse();
      courant = null; tour++; d = null; if (q._majGardes) q._majGardes(); dessinerLigne(app); remplir(app);
    }

    function gpx() {
      const pt = (p, i) => `<wpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"><name>${etiquette(i)} · ${nomDe(i).replace(/[<&>]/g, '')}</name>${d && d.passages[i] ? `<desc>vers ${heureMin(d.passages[i].t)}</desc>` : ''}</wpt>`;
      const t = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="cartes" xmlns="http://www.topografix.com/GPX/1/1">\n${pts.map(pt).join('\n')}\n<trk><name>${opts.nom || 'Tracé'}</name><trkseg>\n` +
        (d ? d.xy.map((p, i) => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"><ele>${d.z[i].toFixed(0)}</ele></trkpt>`) : chemin().map(p => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"></trkpt>`)).join('\n') + '\n</trkseg></trk></gpx>';
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'application/gpx+xml' })); a.download = (opts.cle || 'trace') + '.gpx'; document.body.append(a); a.click(); a.remove();
    }

    // Fiche à imprimer : la carte cadrée sur le tracé, le profil, les chiffres, la feuille de route et l'analyse.
    async function imprimer(app) {
      if (!d) return;
      const m = app.map, vue = { center: m.getCenter(), zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() };
      app.occupe(true, 'Préparation de la fiche…');
      const [o, s, e, n] = emprise(d.xy);
      const carte = document.querySelector('.reponse'); carte.style.visibility = 'hidden';
      m.fitBounds([[o, s], [e, n]], { padding: 60, pitch: 0, bearing: 0, duration: 0 });
      await Promise.race([new Promise(r => m.once('idle', r)), new Promise(r => setTimeout(r, 7000))]);
      const image = await new Promise(r => { m.once('render', () => { try { r(m.getCanvas().toDataURL('image/jpeg', 0.85)); } catch (err) { r(''); } }); m.triggerRepaint(); });
      carte.style.visibility = ''; m.jumpTo(vue); app.occupe(false);
      let f = document.getElementById('fiche'); if (!f) { f = document.createElement('div'); f.id = 'fiche'; document.body.append(f); }
      const route = feuille();
      f.innerHTML = `<h1>${app.propre(opts.nom || 'Tracé')}</h1><p class="sous">${app.propre(app.cfg.sousTitre || '')} · fiche préparée le ${new Date().toLocaleDateString('fr-FR')}</p>
        ${image ? `<img src="${image}" alt="Carte du tracé">` : ''}
        <p><b>${km(d.total)}</b>${d.kmBus ? ` dont ${km(d.kmBus)} en bus` : ''} · <b>+${Math.round(d.dplus)} m</b> / −${Math.round(d.dmoins)} m à pied · départ ${Math.round(d.z[0])} m · arrivée ${Math.round(d.z[d.z.length - 1])} m · point haut ${Math.round(d.zmax)} m</p>
        <p>Départ à <b>${heure(depart)}</b>, arrivée vers <b>${heureMin(depart + d.heures * 60)}</b> : ${dureeMin(d.heures * 60)}, à ${String(d.allure.plat).replace('.', ',')} km/h sur le plat, ${d.allure.montee} m/h en montée et ${d.allure.descente} m/h en descente${pauses.some(Boolean) ? ', pauses comprises' : ', sans les pauses'}.</p>
        ${profil(d, 640, 170)}${route ? `<div class="etapes fiche-etapes">${route.replace(/<button[^>]*>([^<]*)<\/button>/g, '<span class="tr-mode">$1</span>')}</div>` : ''}<div class="bilan">${d.bilan || ''}</div>
        <p class="pied">${opts.pied || ''} Altitudes : IGN.${d.kmBus ? ' Bus : horaires publiés par les réseaux, sans les retards.' : ''} Calculs faits dans la page, à vérifier sur le terrain.</p>`;
      setTimeout(() => window.print(), 150);
    }

    /* Hors du thème, un tracé gardé sur la carte porte une pastille « Tracé » : un toucher propose de le masquer, de
       l'effacer ou de le reprendre, sans avoir à revenir au thème pour s'en défaire. */
    let pastille = null, appli = null, bandeau = null, caleur = null;
    /* « Profil » de la pastille : le profil du tracé gardé, en bandeau au-dessus des commandes du thème en cours. Le doigt
       s'y promène comme dans le thème ; quand on le lève, le thème en cours répond pour cet endroit du tracé (l'épaisseur
       de neige, la pente, la météo, la forêt…), comme si l'on avait touché la carte là. */
    const majBandeau = () => {
      const voir = profilVu && !!d && !!pastille && !pastille.hidden;
      if (pastille) { const b = pastille.querySelector('.pr'); b.hidden = !d; b.setAttribute('aria-pressed', String(voir)); }
      if (!voir) { if (bandeau && !bandeau.hidden) { bandeau.hidden = true; clearInterval(caleur); appli.repereProfil(null); } return; }
      if (!bandeau) {
        bandeau = document.createElement('div'); bandeau.className = 'bandeautrace';
        bandeau.innerHTML = '<div class="tete"><p class="etat"></p><button class="x" aria-label="Fermer le profil">×</button></div><div class="dessin"></div>';
        bandeau.querySelector('.x').onclick = () => { profilVu = false; garder(); majBandeau(); };
        document.body.append(bandeau);
      }
      if (bandeau._d !== d) {
        bandeau._d = d;
        bandeau.querySelector('.etat').innerHTML = `<span class="fort">${km(d.total)}</span>, +${Math.round(d.dplus)} m / −${Math.round(d.dmoins)} m · départ ${heure(depart)}, arrivée vers ${heureMin(depart + d.heures * 60)}`;
        bandeau.querySelector('.dessin').innerHTML = profil(d, 320, 74);
        lier(appli, bandeau.querySelector('svg'), bandeau.querySelector('.etat'), 60, p => { const a = appli.active; if (a && a !== q && a.toucher && a.auTrace !== false) { try { a.toucher(appli, new maplibregl.LngLat(p[0], p[1])); } catch (e) { console.error(e); } } });
      }
      bandeau.hidden = false;
      // Le bandeau se pose au-dessus de ce qui occupe le bas de l'écran : commandes du plein écran, panneau du thème, puces.
      const caler = () => {
        let haut = innerHeight, gauche = 0;
        for (const e of document.querySelectorAll('.pilote.plein .p-bas, .bas, .reponse')) { const r = e.getBoundingClientRect(); if (!r.height || !r.width) continue; if (r.width < innerWidth * 0.6) { if (r.left < 40) gauche = Math.max(gauche, r.right); continue; } if (r.top > innerHeight * 0.25) haut = Math.min(haut, r.top); }
        bandeau.style.bottom = Math.max(10, innerHeight - haut + 8) + 'px'; bandeau.style.left = gauche + 10 + 'px';
      };
      caler(); clearInterval(caleur); caleur = setInterval(caler, 400);
    };
    const oter = app => { app.retirer(...COUCHES); if (app.map.getSource('trace')) app.map.removeSource('trace'); };
    const majPastille = () => {
      const voir = !!appli && appli.active !== q && gardeTrace && pts.length > 1 && !!appli.map.getSource('trace');
      if (!voir) { if (pastille) pastille.hidden = true; majBandeau(); return; }
      if (!pastille) {
        pastille = document.createElement('div'); pastille.className = 'pastilletrace';
        pastille.innerHTML = `<button class="p" aria-expanded="false" title="Tracé gardé sur la carte"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 19c2.5-6 5-2 7.5-7S16 6 19 5"/><circle cx="5" cy="19" r="1.6" fill="currentColor"/><circle cx="19" cy="5" r="1.6" fill="currentColor"/></svg> Tracé</button>
          <div class="choix" hidden><button class="pr" aria-pressed="false">Profil</button><button class="m">Masquer le tracé</button><button class="e">Effacer le tracé</button><button class="r">Le modifier</button></div>`;
        document.body.append(pastille);
        const b = pastille.querySelector('.p'), choix = pastille.querySelector('.choix'), plier = () => { choix.hidden = true; b.setAttribute('aria-expanded', 'false'); };
        b.onclick = () => { choix.hidden = !choix.hidden; b.setAttribute('aria-expanded', String(!choix.hidden)); };
        pastille.querySelector('.pr').onclick = () => { plier(); profilVu = !profilVu; garder(); majBandeau(); };
        pastille.querySelector('.m').onclick = () => { plier(); gardeTrace = false; garder(); oter(appli); majPastille(); };
        pastille.querySelector('.e').onclick = () => { plier(); memoriser(); pts = []; brins = []; pauses = []; modes = []; d = null; garder(); oter(appli); majPastille(); };
        pastille.querySelector('.r').onclick = () => { plier(); appli.choisir(q); };
        document.addEventListener('pointerdown', e => { if (!pastille.contains(e.target)) plier(); });
      }
      pastille.hidden = false; majBandeau();
    };

    // « Point de passage » : le prochain toucher de la carte s'insère dans le tracé, là où il l'allonge le moins.
    const majPassage = c => {
      const b = c && c.querySelector('.pass'); if (b) b.setAttribute('aria-pressed', String(passage));
      if (c && passage) c.querySelector('.etat').innerHTML = '<span class="fort">Touche la carte</span> là où le tracé doit passer : le point se place entre les deux points qui l\'encadrent.';
      else if (c && d) c.querySelector('.etat').innerHTML = resume();
    };

    /* Dicter l'itinéraire : « départ gare de Beaulieu, puis le phare du Cap Ferrat, puis par ici, arrivée Villefranche ».
       La phrase (dictée au micro du téléphone, ou tapée) se coupe sur « puis », « ensuite », « après », « par », « jusqu'à »,
       les virgules ; chaque nom est cherché dans le géocodage de l'IGN (lieux-dits, sommets, gares, plages, puis adresses),
       le plus près du point d'avant, ou du centre de la vue pour le premier. « Ici » ou « là » demande un toucher de la
       carte. « Retour au départ » ferme la boucle. Une phrase qui commence par « ajoute », « et » ou « puis » prolonge le
       tracé en cours au lieu de le remplacer. Puis le calcul sur les sentiers prend le relais, comme pour un tracé posé au
       doigt. La reconnaissance de la voix est celle du navigateur (Safari, Chrome) : rien ne part ailleurs que chez lui. */
    let dictee = null, enAttenteDoigt = null;
    const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
    const sansAccent = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    function morceaux(texte) {
      // Sans accents ni majuscules : \b ne connaît que les lettres sans accent, et le géocodage de l'IGN s'en passe.
      let t = ' ' + sansAccent(texte.toLowerCase()).replace(/[’']/g, "'").replace(/[.!?;:]+/g, ',') + ' ';
      const ajout = /^\s*(ajoute[rz]?|et|puis|ensuite)\b/.test(t);
      t = t.replace(/\b(puis|ensuite|apres|jusqu'aux|jusqu'au|jusqu'a|pour finir|enfin|direction|en passant par|passe par|passer par|par)\b/g, ',');
      t = t.replace(/\b(arrivee|arriver|j'arrive|finir|termine[rz]?)\b/g, ',$1');
      // Ce qui entoure un nom de lieu sans en faire partie ; les articles restent (« La Turbie », « Le Cannet »).
      const vides = /^(je pars|je partirais|je partirai|partir|depart|on part|pars|commence[rz]?|arrivee|arriver|j'arrive|finir|termine[rz]?|aller|va|vais|j'irai|j'irais|on va|ajoute[rz]?|et|de|du|des|d'|depuis|a|au|aux|vers|jusqu'au|jusqu'aux)\b\s*/;
      const DOIGT = /^(ici|la|la-bas|labas|ce point|cet endroit|la ou je touche|a cet endroit)$/, BOUCLE = /(retour|revenir|rentrer|reviens).*depart|^(en )?boucle$/;
      const out = [];
      for (let m of t.split(/[,\n]+/)) {
        m = m.trim(); if (!m) continue;
        if (BOUCLE.test(m)) { out.push({ boucle: true, texte: m }); continue; }
        let avant;
        do { avant = m; m = m.replace(vides, '').replace(/\s+(et|puis|ensuite)$/, '').trim(); } while (m !== avant && m);
        if (!m) continue;
        if (DOIGT.test(m)) out.push({ doigt: true, texte: m });
        else out.push({ texte: m });
      }
      return { ajout, items: out };
    }
    async function chercher(nom, pres) {
      const lire = async (index, n) => {
        try { const r = await fetch(`${S.GEOPF}/geocodage/search?index=${index}&limit=${n}&q=${encodeURIComponent(nom)}&lon=${pres[0].toFixed(5)}&lat=${pres[1].toFixed(5)}`); return r.ok ? ((await r.json()).features || []) : []; } catch (e) { return []; }
      };
      const [a, b] = await Promise.all([lire('poi', 8), lire('address', 4)]);
      /* Le score de l'IGN tient déjà compte de la proximité. Les lieux (sommets, phares, plages, communes) passent avant les
         adresses, sauf pour une adresse avec un numéro ; parmi les lieux à égalité de score ou presque, le plus proche du
         point d'avant : « la plage » après Saint-Jean, c'est celle d'à côté. */
      const ok = l => l.filter(f => f.geometry && f.properties && f.properties.score > 0.35);
      const lieux = ok(a), adresses = ok(b), meilleur = l => l.length ? Math.max(...l.map(f => f.properties.score)) : 0;
      const l = /\d/.test(nom) && adresses.length ? adresses : lieux.length && meilleur(lieux) >= 0.5 ? lieux : adresses.length ? adresses : lieux;
      if (!l.length) return null;
      const m = meilleur(l), bons = l.filter(f => f.properties.score >= m - 0.05).map(f => ({ f, dk: S.distKm(pres, f.geometry.coordinates) })).sort((x, y) => x.dk - y.dk);
      const f = bons[0].f, pr = f.properties;
      if (bons[0].dk > 80) return null;   // trop loin de la carte : sans doute un homonyme
      const c = f.geometry.coordinates;
      return { p: [+c[0].toFixed(6), +c[1].toFixed(6)], nom: pr.toponym || pr.name || pr.label || nom };
    }
    function fermerDictee() { if (dictee) { if (dictee.reco) try { dictee.reco.abort(); } catch (e) { } dictee.el.remove(); dictee = null; } }
    function ouvrirDictee(app) {
      if (dictee) { fermerDictee(); return; }
      const el = document.createElement('div'); el.className = 'dictee';
      el.innerHTML = `<div class="d-tete"><b>Dicter l'itinéraire</b><button class="d-x" aria-label="Fermer">×</button></div>
        <p class="d-aide">Par exemple : « départ gare de Beaulieu, puis phare du Cap Ferrat, puis par ici, arrivée Villefranche ». « Ici » : tu toucheras la carte. Commence par « ajoute » pour prolonger le tracé.</p>
        <textarea rows="2" placeholder="Dis ou écris l'itinéraire"></textarea>
        <div class="puces">${Reco ? '<button class="d-micro" aria-pressed="false">🎙 Parler</button>' : ''}<button class="d-ok">Tracer</button></div><p class="d-etat"></p>`;
      document.body.appendChild(el);
      dictee = { el, reco: null };
      const champ = el.querySelector('textarea'), etat = el.querySelector('.d-etat');
      el.querySelector('.d-x').onclick = fermerDictee;
      el.querySelector('.d-ok').onclick = () => dicter(app, champ.value, etat);
      champ.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); dicter(app, champ.value, etat); } };
      if (!Reco) { etat.textContent = 'Ce navigateur ne prend pas la voix ici : le micro du clavier fait la même chose.'; champ.focus(); return; }
      const micro = el.querySelector('.d-micro');
      const ecouter = () => {
        if (dictee.reco) { try { dictee.reco.stop(); } catch (e) { } return; }
        const r = new Reco(); r.lang = 'fr-FR'; r.interimResults = true; r.continuous = false; dictee.reco = r;
        const debut = champ.value ? champ.value.trim() + ', ' : '';
        r.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; champ.value = debut + t; };
        r.onerror = e => { etat.dataset.erreur = '1'; etat.textContent = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Micro refusé : autorise-le dans les réglages du navigateur, ou tape l\'itinéraire.' : 'Je n\'ai rien entendu, réessaie.'; };
        r.onend = () => { if (!dictee) return; dictee.reco = null; micro.setAttribute('aria-pressed', 'false'); micro.textContent = '🎙 Parler'; if (champ.value.trim() && !etat.dataset.erreur) dicter(app, champ.value, etat); };
        delete etat.dataset.erreur; micro.setAttribute('aria-pressed', 'true'); micro.textContent = '■ J\'écoute…'; etat.textContent = 'Parle, puis tais-toi : le tracé se fait tout seul.';
        try { r.start(); } catch (e) { dictee.reco = null; etat.textContent = 'Le micro ne démarre pas : tape l\'itinéraire.'; }
      };
      micro.onclick = ecouter;
      ecouter();   // on a touché « Dicter » : on écoute tout de suite
    }
    async function dicter(app, texte, etat) {
      const { ajout, items } = morceaux(texte || '');
      if (!items.length) { etat.textContent = 'Je n\'ai pas compris de lieu. Essaie « départ …, puis …, arrivée … ».'; return; }
      etat.textContent = 'Je cherche les lieux…';
      const base = ajout ? pts.map(p => p.slice()) : [], lus = [];
      let pres = base.length ? base[base.length - 1] : (c => [c.lng, c.lat])(app.map.getCenter());
      const rates = [];
      for (const it of items) {
        if (it.doigt) { lus.push({ doigt: true }); continue; }
        if (it.boucle) { const p0 = (base[0] || (lus.find(x => x.p) || {}).p); if (p0) lus.push({ p: p0.slice(), nom: 'retour au départ' }); continue; }
        const r = await chercher(it.texte, pres);
        if (!dictee) return;
        if (!r) { rates.push(it.texte); continue; }
        lus.push(r); pres = r.p;
      }
      if (rates.length) etat.innerHTML = `Introuvable : <b>${rates.map(app.propre).join('</b>, <b>')}</b>. Je trace sans.`;
      const doigts = lus.filter(x => x.doigt).length;
      if (base.length + lus.length < 2) { etat.innerHTML = (rates.length ? etat.innerHTML + ' ' : '') + 'Il faut au moins deux lieux.'; return; }
      const fin = () => {
        const nv = base.concat(lus.map(x => x.p));
        lus.forEach(x => { if (x.nom && x.p) noms.set(cleNom(x.p), x.nom); });
        memoriser(); courant = null; tour++; d = null; if (q._majGardes) q._majGardes();
        const k0 = ajout ? Math.max(0, base.length - 1) : 0;
        pts = nv; brins = nv.slice(1).map((_, i) => i < k0 ? brins[i] : null); pauses = nv.map((_, i) => i < base.length ? (pauses[i] || 0) : 0); modes = brins.map((_, i) => i < k0 ? (modes[i] || 'pied') : 'pied');
        enAttenteDoigt = null; fermerDictee(); app.sansBulle(); dessinerLigne(app);
        remplir(app);
      };
      if (!doigts) { fin(); return; }
      // « Ici » : les touchers de la carte remplissent les trous dans l'ordre.
      const lieux = lus.filter(x => x.p).map(x => x.p);
      enAttenteDoigt = { reste: doigts, remplir(p) { const t = lus.find(x => x.doigt); t.p = p; delete t.doigt; this.reste--; if (this.reste) majAttente(); else fin(); } };
      const majAttente = () => { etat.innerHTML = `<span class="fort">Touche la carte</span> pour « ici »${doigts > 1 ? ` (${doigts - enAttenteDoigt.reste + 1} sur ${doigts})` : ''}.`; };
      majAttente();
      if (lieux.length) { const [o, s2, e, n] = emprise(base.concat(lieux)); if (e - o > 1e-4 || n - s2 > 1e-4) app.map.fitBounds([[o, s2], [e, n]], { padding: app.marges({ top: 220, bottom: 140, left: 50, right: 50 }), maxZoom: 15, duration: 800 }); }
    }

    const q = {
      theme: opts.theme || 'Itinéraire', libelle: opts.libelle || 'Par où passer ?', aide: opts.aide || ((opts.sentiers ? 'Tracé posé au doigt : entre deux points, la carte suit les sentiers et les routes de la BD TOPO (calcul d\'itinéraire piéton de l\'IGN) ; « Suivre les sentiers » éteint, elle coupe droit, pour le hors-sentier. Un sentier absent de la BD TOPO n\'est pas suivi.' : 'Tracé posé au doigt : entre deux points, le tracé coupe droit : il faut en poser davantage dans les passages délicats.') +
        ' Pose le départ, puis l\'arrivée ; touche ensuite le tracé là où il doit passer pour y ajouter un point de passage (ou « Point de passage », puis l\'endroit voulu : le point se range entre les deux qui l\'encadrent). Toucher un point le déplace, le retire ou, en chemin, lui donne une pause ; on peut aussi le faire glisser. La carte tire du relevé de l\'IGN le profil, la distance, le dénivelé, et l\'heure de passage en chaque point, pour le départ choisi (pauses comprises).' +
        (avecBus ? ' « En bus » fait chaque étape en bus quand c\'est plus rapide qu\'à pied, d\'après les horaires publiés par les réseaux (pas les retards) : marche jusqu\'à l\'arrêt (ligne droite allongée d\'un tiers, à 4,5 km/h), attente, bus, une correspondance au besoin, marche jusqu\'au point. Le mode de chaque étape se change dans la feuille de route.' : '')),
      async ouvrir(app) {
        appli = app; majPastille();
        const c = app.repondre(q.libelle, `<p class="etat"></p><div class="profil"></div><div class="etapes"></div><div class="bilan"></div>
          <div class="puces horaire" style="margin-top:8px"><button class="hmoins" aria-label="Partir un quart d'heure plus tôt">− 15 min</button><button class="hdep" title="Toucher pour partir maintenant">Départ ${heure(depart)}</button><button class="hplus" aria-label="Partir un quart d'heure plus tard">+ 15 min</button>${avecBus ? `<button class="bus" aria-pressed="${modes.length > 0 && modes.every(m => m === 'bus')}" title="Faire les étapes en bus quand c'est plus rapide">En bus</button><button class="bjour" title="Jour du trajet en bus">${jourTexte()}</button>` : ''}</div>
          <div class="puces gardes" style="margin-top:8px"></div>
          <div class="puces" style="margin-top:8px"><button class="dict" title="Dire ou écrire l'itinéraire : départ, puis…, arrivée">🎙 Dicter</button><button class="pass" aria-pressed="false" title="Le prochain toucher de la carte s'insère dans le tracé">+ Point de passage</button><button class="undo">↶ Annuler</button>${opts.sentiers ? `<button class="sent" aria-pressed="${surSentiers}">${opts.reseau === 'velo' ? 'Suivre routes et pistes' : 'Suivre les sentiers'}</button>` : ''}<button class="inv" title="Parcourir le tracé dans l'autre sens">Inverser</button><button class="boucle" title="Ajouter le départ comme arrivée">Retour au départ</button><button class="raz">Effacer le tracé</button><button class="garde" aria-pressed="${gardeTrace}" title="Le tracé reste dessiné quand on passe à un autre thème">Garder sur la carte</button><button class="enr" title="Ranger ce tracé sous un nom, sur cet appareil, pour le ressortir plus tard">Enregistrer</button><button class="sup" hidden>Retirer de la liste</button><button class="gpx">GPX</button><button class="imp">Fiche à imprimer</button></div>`);
        q._c = c; passage = false;
        if (opts.sentiers) c.querySelector('.sent').onclick = e => { surSentiers = !surSentiers; e.currentTarget.setAttribute('aria-pressed', surSentiers); garder(); };
        c.querySelector('.pass').onclick = () => { passage = !passage && pts.length >= 2; if (!passage && pts.length < 2) { app.occupe(true, 'Pose d\'abord le départ et l\'arrivée'); setTimeout(() => app.occupe(false), 2000); } majPassage(c); };
        c.querySelector('.undo').onclick = () => annuler(app);
        c.querySelector('.dict').onclick = () => ouvrirDictee(app);
        c.querySelector('.inv').onclick = () => inverser(app);
        c.querySelector('.boucle').onclick = () => { if (pts.length < 2) return; appliquer(app, pts.concat([pts[0].slice()]), { type: 'ajouter', i: pts.length }); };
        c.querySelector('.raz').onclick = () => { memoriser(); tourBrins++; pts = []; brins = []; pauses = []; modes = []; courant = null; garder(); calculer(app, c); majGardes(); };
        if (avecBus) {
          c.querySelector('.bus').onclick = e => { const tous = !(modes.length && modes.every(m => m === 'bus')); memoriser(); modes = brins.map(() => tous ? 'bus' : 'pied'); e.currentTarget.setAttribute('aria-pressed', String(tous && modes.length > 0)); garder(); calculer(app, c); };
          c.querySelector('.bjour').onclick = () => { jourBus = (jourBus + 1) % 7; majHeure(c); if (modes.includes('bus')) calculer(app, c); };
        }
        // Le mode d'une étape, d'un toucher dans la feuille de route.
        c.querySelector('.etapes').onclick = e => { const b = e.target.closest('.tr-mode[data-e]'); if (!b) return; const i = +b.dataset.e; memoriser(); modes[i] = modes[i] === 'bus' ? 'pied' : 'bus'; const bb = c.querySelector('.bus'); if (bb) bb.setAttribute('aria-pressed', String(modes.every(m => m === 'bus'))); garder(); calculer(app, c); };
        // Tracés enregistrés.
        const majGardes = q._majGardes = () => {
          c.querySelector('.gardes').innerHTML = gardes.map((g, i) => `<button data-g="${i}" aria-pressed="${g.nom === courant}">${app.propre(g.nom)}<small>${g.km ? km(g.km) : ''}${g.dplus ? ' · +' + Math.round(g.dplus) + ' m' : ''}</small></button>`).join('');
          const s = c.querySelector('.sup'); s.hidden = !courant; if (courant) s.textContent = `Retirer « ${courant} » de la liste`;
        };
        c.querySelector('.gardes').onclick = e => {
          const b = e.target.closest('button[data-g]'), g = b && gardes[+b.dataset.g]; if (!g) return;
          memoriser();
          pts = g.pts.map(p => p.slice()); brins = (g.brins || []).map(l => l.map(p => p.slice())); pauses = (g.pauses || []).slice(); modes = (g.modes || []).slice(); remettre();
          if (g.depart >= 0) depart = g.depart; courant = g.nom; garder(); majHeure(c); dessinerLigne(app); calculer(app, c); majGardes();
          const [o, s, e2, n] = emprise(chemin());
          app.map.fitBounds([[o, s], [e2, n]], { padding: app.marges({ top: 110, bottom: Math.round(innerHeight * 0.45), left: 40, right: 70 }), pitch: app.map.getPitch(), bearing: app.map.getBearing(), maxZoom: 15.5, duration: 1200 });
        };
        c.querySelector('.enr').onclick = () => {
          if (pts.length < 2) { app.occupe(true, 'Pose au moins deux points avant d\'enregistrer'); setTimeout(() => app.occupe(false), 2200); return; }
          const nom = (prompt('Nom du tracé à enregistrer', courant || `Tracé du ${new Date().toLocaleDateString('fr-FR')}`) || '').trim().slice(0, 60); if (!nom) return;
          const g = { nom, pts: pts.map(p => p.slice()), brins: brins.map(l => l.map(p => p.slice())), pauses: pauses.slice(), modes: modes.slice(), depart, km: d ? d.total : 0, dplus: d ? d.dplus : 0, date: new Date().toISOString().slice(0, 10) };
          const i = gardes.findIndex(x => x.nom === nom); if (i >= 0) gardes[i] = g; else gardes.push(g);
          courant = nom; rangerGardes(); majGardes();
          app.occupe(true, `« ${nom} » enregistré sur cet appareil`); setTimeout(() => app.occupe(false), 2200);
        };
        c.querySelector('.sup').onclick = () => { if (!courant || !confirm(`Retirer « ${courant} » des tracés enregistrés ? Le tracé affiché reste sur la carte.`)) return; gardes = gardes.filter(g => g.nom !== courant); courant = null; rangerGardes(); majGardes(); };
        majGardes();
        c.querySelector('.garde').onclick = e => { gardeTrace = !gardeTrace; e.currentTarget.setAttribute('aria-pressed', gardeTrace); garder(); };
        c.querySelector('.gpx').onclick = gpx;
        // Heure de départ : par quarts d'heure ; toucher l'heure la met à maintenant. Elle donne l'heure de passage en chaque point.
        const regler = m => { depart = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; garder(); retimer(app, c); };
        c.querySelector('.hmoins').onclick = () => regler(depart - 15); c.querySelector('.hplus').onclick = () => regler(depart + 15);
        c.querySelector('.hdep').onclick = () => { const t = new Date(); jourBus = 0; regler(Math.ceil((t.getHours() * 60 + t.getMinutes()) / 5) * 5); };
        // Le tracé est proposé au bouton « Survol » des outils de la carte, tant que le thème est ouvert.
        app.survol.proposer('trace', () => { if (!d) return null; const dd = d; return { pts: dd.xy.map((p, i) => [p[0], p[1], dd.z[i]]), suivre(i) { dd.repere = dd.xy[i]; dessinerLigne(app); }, fin() { dd.repere = dd.repereAnalyse || null; if (app.active === q) dessinerLigne(app); } }; });
        c.querySelector('.imp').onclick = () => imprimer(app);
        dessinerLigne(app);
        /* Retouche des points sur la carte (Socle.editeurPoints) : toucher le tracé insère un point de passage dans l'étape
           touchée, toucher un point ouvre sa bulle (pause, déplacer, retirer), un point se fait glisser. */
        if (ed) ed.detacher();
        ed = S.editeurPoints(app, {
          points: 'trace-points', ligne: ['trace-bord', 'trace-marche'], pts: () => pts,
          segment(ll) { const pp = app.map.project(ll); let im = -1, dm = Infinity; brins.forEach((b, i) => { const l = d && d.etapes[i] && d.etapes[i].legs ? d.etapes[i].legs.flatMap(x => x.xy) : b; for (let k = 1; k < l.length; k++) { const A = app.map.project(l[k - 1]), B = app.map.project(l[k]), dx = B.x - A.x, dy = B.y - A.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((pp.x - A.x) * dx + (pp.y - A.y) * dy) / L)) : 0, dd = Math.hypot(A.x + t * dx - pp.x, A.y + t * dy - pp.y); if (dd < dm) { dm = dd; im = i; } } }); return im; },
          apercu: p => dessinerLigne(app, p),
          changer: (nv, quoi) => { appliquer(app, nv, quoi); },
          attente: i => { if (i != null) c.querySelector('.etat').innerHTML = `<span class="fort">Touche la carte</span> là où poser ${nomDe(i).toLowerCase()}.`; else if (d) c.querySelector('.etat').innerHTML = resume(); },
          nom: i => nomDe(i),
          bulle(i) {
            const p = d && d.passages[i], milieu = i > 0 && i < pts.length - 1;
            return `${p ? `<small>vers ${heureMin(p.t)}${milieu && pauses[i] ? `, repart vers ${heureMin(p.t + pauses[i])}` : ''}</small>` : ''}${milieu ? `<span class="puces" style="margin-top:6px"><button class="b-pm" aria-label="Pause plus courte">−</button><button class="b-p" disabled>Pause ${pauses[i] ? dureeMin(pauses[i]) : 'aucune'}</button><button class="b-pp" aria-label="Pause plus longue">+</button></span>` : ''}`;
          },
          brancher(el, i, rouvrir) {
            const pz = dv => { pauses[i] = Math.max(0, Math.min(600, (pauses[i] || 0) + dv)); garder(); retimer(app, c); if (!modes.includes('bus')) rouvrir(); else app.sansBulle(); };
            const m = el.querySelector('.b-pm'), p = el.querySelector('.b-pp'); if (m) m.onclick = e => { e.stopPropagation(); pz(-15); }; if (p) p.onclick = e => { e.stopPropagation(); pz(15); };
          }
        });
        app.map.on('mousemove', 'trace-bord', surTrace); app.map.on('mouseleave', 'trace-bord', horsTrace); await calculer(app, c);
      },
      async toucher(app, ll) {
        if (enAttenteDoigt) { enAttenteDoigt.remplir([+ll.lng.toFixed(6), +ll.lat.toFixed(6)]); return; }
        if (ed && ed.toucher(app, ll)) { if (passage) { passage = false; majPassage(q._c); } return; }
        const p = [+ll.lng.toFixed(6), +ll.lat.toFixed(6)];
        if (passage && pts.length >= 2) { passage = false; majPassage(q._c); ed.inserer(p); return; }
        appliquer(app, pts.concat([p]), { type: 'ajouter', i: pts.length });
      },
      /* Plein écran en trois tailles, pour que les commandes ne mangent pas la carte :
           « profil »    le profil (et la feuille de route quand il y a du bus), et quatre boutons : voir le tracé, point de
                         passage, annuler, réglages ;
           « reglages »  les mêmes, plus l'horaire, le bus, les sentiers, inverser, effacer, garder, enregistrer, GPX ;
           « carte »     ni profil ni réglages : la carte entière, cadrée sur le tracé, pour le lire ou le poser.
         Changer de taille refait le plein écran sur le même panneau. */
      plein(app) {
        const clic = sel => () => { const b = q._c && q._c.querySelector(sel); if (b) b.click(); };
        const aller = t => () => { taillePlein = t; app.plein(q.plein(app)); if (t === 'carte') cadrerTrace(app); };
        const pass = { texte: '+ Passage', action: clic('.pass'), actif: () => passage }, annul = { texte: '↶ Annuler', action: clic('.undo') }, dict = { texte: '🎙 Dicter', action: () => ouvrirDictee(app), actif: () => !!dictee };
        const consigne = opts.intro || 'Touche la carte pour poser le départ, puis l\'arrivée ; touche le tracé pour y ajouter un point de passage.';
        if (taillePlein === 'carte') return { boutons: [{ texte: '▴ Profil et réglages', action: aller('profil') }, dict, pass, annul], consigne };
        const base = [{ texte: '⤢ Voir', action: aller('carte') }, dict, pass, annul, { texte: taillePlein === 'reglages' ? 'Réglages ▴' : 'Réglages ▾', action: aller(taillePlein === 'reglages' ? 'profil' : 'reglages'), actif: () => taillePlein === 'reglages' }];
        return { bloc: ['.profil', '.etapes'], boutons: taillePlein === 'reglages' ? base.concat(['.hmoins', '.hdep', '.hplus', avecBus ? '.bus' : null, avecBus ? '.bjour' : null, opts.sentiers ? '.sent' : null, '.inv', '.boucle', '.raz', '.garde', '.enr', '.gpx'].filter(Boolean)) : base, consigne };
      },
      // « Garder sur la carte » : le tracé reste dessiné sous les autres thèmes ; on revient ici pour le retirer ou l'effacer.
      fermer(app) { tour++; suivi = null; passage = false; enAttenteDoigt = null; fermerDictee(); if (ed) { ed.detacher(); ed = null; } app.map.off('mousemove', 'trace-bord', surTrace); app.map.off('mouseleave', 'trace-bord', horsTrace); app.survol.arreter(); app.survol.retirer('trace'); if (gardeTrace && pts.length > 1) { setTimeout(majPastille, 0); return; } oter(app); majPastille(); }
    };
    /* L'heure de départ ou une pause changée : sans bus, on décale les heures sans relire le relief ; avec du bus, tout
       se refait (les correspondances changent avec l'heure). */
    function retimer(app, c) {
      if (!d || modes.includes('bus')) { if (d || pts.length > 1) calculer(app, c); else majHeure(c); return; }
      let t = depart;
      d.etapes.forEach((e, i) => { d.passages[i].t = t; d.passages[i].pause = i ? pauses[i] : 0; if (i) t += pauses[i]; e.t0 = t; t += e.min; });
      d.passages[d.passages.length - 1].t = t;
      for (let k = 0; k < d.temps.length; k++) d.temps[k] = (d.etapes[d.ie[k]].t0 + d.rel[k] - depart) / 60;
      d.heures = (t - depart) / 60; majHeure(c);
    }
    q.relancer = app => { if (app.active === q) calculer(app, q._c); };
    return q;
  }
  S.trace = trace; S.traceOutils = { km, duree, ROSE, altitude };
})();
