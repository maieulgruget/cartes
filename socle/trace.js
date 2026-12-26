/* Thème « Itinéraire » : raconter un trajet, puis le faire.

   Une question à la fois : d'où pars-tu, où vas-tu. On répond en touchant la carte, par la recherche (lieux et adresses), ou
   par une proposition (ma position, la maison, un col ou un refuge des environs). Le trajet se lit ensuite en récit : les
   chiffres, le profil, puis des cartes que l'on fait glisser, une par moment du parcours (le départ, les étapes, les cols et
   les sommets croisés, le passage le plus raide, l'arrivée et ce qu'il reste de jour). Chaque carte est un géosignet : elle
   mène la carte à l'endroit dont elle parle.

   Trois réglages, chacun derrière ce qu'il change : l'heure, la façon d'avancer (sentiers, tout droit, vélo, bus), et « … »
   pour le reste (inverser, revenir, enregistrer, envoyer, GPX, fiche). Toucher la carte propose d'y passer, d'y arriver ou
   d'en partir ; toucher le tracé y ajoute une étape ; un point se glisse, et sa bulle règle sa pause.

   Le même outil sert partout : opts dit ce que chaque carte y ajoute (allures, réseau de bus, lecture propre : opts.analyse).
   Le tracé est gardé sur l'appareil. */
(function () {
  'use strict';
  const S = window.Socle, ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const km = m => m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m / 10) * 10 + ' m';
  const heure = m => { m = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const heureMin = m => { m = ((Math.round(m)) % 1440 + 1440) % 1440; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const duree = h => { const m = Math.round(h * 60 / 5) * 5; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const dureeMin = m => { m = Math.round(m); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  const dist = m => m >= 9950 ? Math.round(m / 1000) + ' km' : m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.max(10, Math.round(m / 10) * 10) + ' m';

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
       modes[i] : comment se fait l'étape i : 'sentier' (à pied, par le calcul de l'IGN), 'droit' (hors sentier, à skis), 'velo' ou 'bus'. */
    const MODES = opts.modes || (!opts.sentiers ? ['droit'] : opts.reseau === 'velo' ? ['velo', 'sentier'] : ['sentier', 'droit', 'velo']).concat(avecBus ? ['bus'] : []);
    let mode = !opts.sentiers ? 'droit' : opts.reseau === 'velo' ? 'velo' : 'sentier';   // la façon d'avancer des prochaines étapes
    let rythme = 1;          // 0,8 tranquille, 1, 1,25 rapide
    let conseil = '';        // un mot de la page d'entrée (socle/entree.js) avant le départ : les bonnes heures, le sens du vent
    let depart = 480;        // heure de départ, en minutes depuis minuit (8 h par défaut) : elle donne l'heure de passage en chaque point
    let jourBus = 0;         // pour le bus : aujourd'hui (0), demain (1)… jusqu'à six jours
    let profilVu = false;    // le profil du tracé gardé, en bandeau sous les autres thèmes (pastille « Tracé », « Profil »)
    let gardeTrace = true;   // le tracé reste dessiné quand on change de thème (pour rejoindre un point de vol, une cueillette…)
    let pts = [], brins = [], pauses = [], modes = [], aRefaire = false;
    const noms = new Map();   // le nom de chaque point posé
    function cleNom(p) { return p[0].toFixed(5) + ',' + p[1].toFixed(5); }
    const remettre = () => {
      for (let i = 0; i < pts.length - 1; i++) if (!brins[i] || brins[i].length < 2) brins[i] = [pts[i], pts[i + 1]];
      brins.length = Math.max(0, pts.length - 1);
      pauses = pts.map((_, i) => Math.max(0, Math.min(600, +pauses[i] || 0)));
      modes = brins.map((_, i) => MODES.includes(modes[i]) ? modes[i] : mode);
    };
    let avantLien = null;
    const ANCIENS = v => (v.modes || []).map(m => m === 'pied' ? (opts.reseau === 'velo' ? 'velo' : v.sentiers ? 'sentier' : 'droit') : m);   // tracés d'avant décembre 2026
    try {
      const v = JSON.parse(localStorage.getItem(cle));
      if (v && v.pts) { pts = v.pts; brins = v.brins || []; pauses = v.pauses || []; modes = ANCIENS(v); if (MODES.includes(v.mode)) mode = v.mode; if (v.rythme) rythme = v.rythme; gardeTrace = v.garde !== false; profilVu = !!v.profil; if (v.depart >= 0 && v.depart < 1440) depart = v.depart; for (const [k, n] of v.noms || []) noms.set(k, n); }
    } catch (e) { pts = []; }
    /* Un itinéraire reçu par un lien (?itin=…) : les points, les noms, les façons d'avancer et l'heure ; le chemin est refait ici. */
    try {
      const recu = new URLSearchParams(location.search).get('itin'), v = recu && JSON.parse(decodeURIComponent(escape(atob(recu.replace(/-/g, '+').replace(/_/g, '/')))));
      if (v && v.k === (opts.cle || 'defaut') && Array.isArray(v.p) && v.p.length > 1) { if (pts.length) avantLien = JSON.stringify({ pts, brins, pauses, modes }); pts = v.p.map(p => [+p[0], +p[1]]); brins = []; pauses = v.z || []; modes = v.m || []; if (v.h >= 0) depart = v.h; (v.n || []).forEach((n, i) => { if (n && pts[i]) noms.set(cleNom(pts[i]), n); }); aRefaire = true; }
    } catch (e) { /* lien abîmé : on garde le tracé de l'appareil */ }
    remettre();
    const garder = () => { try { localStorage.setItem(cle, JSON.stringify({ pts, brins, pauses, modes, mode, rythme, garde: gardeTrace, profil: profilVu, depart, noms: pts.map(p => [cleNom(p), noms.get(cleNom(p)) || '']).filter(x => x[1]) })); } catch (e) { } };
    /* Tracés enregistrés : « Enregistrer » range le tracé en cours sous un nom, sur l'appareil ; « Mes itinéraires » les
       ressort d'un toucher (le tracé en cours est alors remplacé). Ils ne quittent pas l'appareil : le GPX sert à les
       emporter ailleurs. */
    const cleGardes = cle + '.gardes';
    let gardes = []; try { const v = JSON.parse(localStorage.getItem(cleGardes)); if (Array.isArray(v)) gardes = v.filter(g => g && g.nom && Array.isArray(g.pts)); } catch (e) { gardes = []; }
    let courant = null;      // nom du tracé enregistré que l'on a sous les yeux, tant qu'on ne l'a pas modifié
    const rangerGardes = () => { try { localStorage.setItem(cleGardes, JSON.stringify(gardes)); } catch (e) { } };
    /* Annuler : chaque retouche (point posé, inséré, déplacé, retiré, sens inversé) range d'abord l'état d'avant. Sans
       rien à annuler (un tracé ressorti de la liste), « Annuler » retire l'arrivée. */
    const histo = avantLien ? [avantLien] : [];   // un lien ouvert remplace le tracé de l'appareil : « Annuler » le rend
    const photo = () => JSON.stringify({ pts, brins, pauses, modes });
    const memoriser = () => { histo.push(photo()); if (histo.length > 40) histo.shift(); };

    // Le chemin à pied : la suite des brins, raccordés.
    const chemin = () => { const l = []; brins.forEach((b, i) => { b = b || [pts[i], pts[i + 1]]; for (let k = i ? 1 : 0; k < b.length; k++) l.push(b[k]); }); return l; };
    /* À vélo : l'IGN n'a pas de calcul propre au vélo. On prend son calcul piéton sur la BD TOPO, en
       interdisant les sentiers et les escaliers et en évitant les grands axes (importance 1 et 2) : le tracé suit les
       routes, les chemins, les voies vertes et les pistes cyclables. */
    const VELO = [{ constraintType: 'banned', key: 'nature', operator: '=', value: 'sentier' }, { constraintType: 'banned', key: 'nature', operator: '=', value: 'escalier' },
      { constraintType: 'avoid', key: 'importance', operator: '<=', value: 2 }].map(c => JSON.stringify(c)).join('|');
    async function brin(a, b, m) {
      if (m === 'droit') return [a, b];
      try {
        const r = await fetch(`${S.GEOPF}/navigation/itineraire?${m === 'velo' ? 'resource=bdtopo-pgr&constraints=' + encodeURIComponent(VELO) : 'resource=bdtopo-osrm'}&profile=pedestrian&optimization=shortest&start=${a[0]},${a[1]}&end=${b[0]},${b[1]}&geometryFormat=geojson&getSteps=false`);
        const g = r.ok ? (await r.json()).geometry : null, c = g && g.coordinates;
        if (!c || c.length < 2) return [a, b];
        // Le calcul part du chemin le plus proche : on raccorde aux points posés. Un détour démesuré (pas de sentier ici) : ligne droite.
        const droit = S.distKm(a, b), l = c.map(q => [+q[0].toFixed(6), +q[1].toFixed(6)]);
        if (S.distKm(a, l[0]) > Math.max(0.4, droit) || S.distKm(b, l[l.length - 1]) > Math.max(0.4, droit)) return [a, b];
        return [a, ...l, b];
      } catch (e) { return [a, b]; }
    }

    /* Noms des points : le lieu-dit, le sommet, le col, le refuge à moins de 250 m (géocodage inverse de l'IGN), sinon
       l'adresse ou la commune. Lus une fois par point. */
    const enLecture = new Set(), de = n => /^les /i.test(n) ? 'des ' + n.slice(4) : /^le /i.test(n) ? 'du ' + n.slice(3) : /^[aeiouyhàâéèêîïôù]/i.test(n) ? 'd\'' + n : /^(la |l')/i.test(n) ? 'de ' + n[0].toLowerCase() + n.slice(1) : 'de ' + n;
    const nomDe = i => (pts[i] && noms.get(cleNom(pts[i]))) || (i === 0 ? 'Départ' : i === pts.length - 1 ? 'Arrivée' : 'Étape ' + i);
    const nomme = i => !!(pts[i] && noms.get(cleNom(pts[i])));
    const etiquette = i => i === 0 ? 'A' : i === pts.length - 1 ? 'B' : String(i);
    function lireNoms(apres) {
      const lire = u => fetch(`${S.GEOPF}/geocodage/reverse?${u}`).then(r => r.ok ? r.json() : null).then(j => ((j && j.features) || [])).catch(() => []);
      const admin = x => (x.category || []).includes('administratif') || (x.category || []).some(c => nu(c) === nu(x.toponym)) || /^(équipement de transport|détail (hydro|oro)graphique|espace public|construction|divers .*|point d'eau|réservoir|pylône|borne .*|toilettes.*|transformateur.*|poste .*|station d'épuration|abattoir|déchett?erie)$/i.test(x.toponym);   // rien qui nomme un endroit
      pts.forEach(p => {
        const k = cleNom(p); if (noms.get(k) || enLecture.has(k)) return; enLecture.add(k);
        const ou = `lon=${p[0]}&lat=${p[1]}`;
        // Le lieu le plus proche, l'adresse, et les lieux-dits à moins de 500 m (en pleine forêt, il n'y a souvent qu'eux).
        Promise.all([lire(ou + '&index=poi&limit=4'), lire(ou + '&index=address&limit=1'), lire('index=poi&limit=8&searchgeom=' + encodeURIComponent(JSON.stringify({ type: 'Circle', coordinates: p, radius: 500 })))]).then(([a, b, c]) => {
          const pr = a.map(f => f.properties).filter(x => x.toponym), lieu = pr.find(x => !admin(x)), com = a.map(f => f.properties).find(x => x.toponym && (x.category || []).includes('commune')), ad = b[0] && b[0].properties;
          const autour = c.filter(f => f.properties.toponym && !admin(f.properties)).sort((x, y) => S.distKm(p, x.geometry.coordinates) - S.distKm(p, y.geometry.coordinates))[0];
          const n = lieu && lieu.distance <= 250 ? lieu.toponym : ad && ad.distance <= 60 ? ad.name : autour ? autour.properties.toponym : ad && ad.city ? 'Près ' + de(ad.city) : com ? 'Près ' + de(com.toponym) : '';
          if (n) { noms.set(k, n); garder(); if (apres) apres(); }
        }).finally(() => enLecture.delete(k));
      });
    }

    let d = null, tour = 0, suivi = null, ed = null;
    const emprise = l => { let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const p of l) { o = Math.min(o, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); } return [o, s, e, n]; };
    const toutLeTrace = () => d ? d.xy : chemin();
    // La carte cadrée sur le tracé, dans la place que laissent l'en-tête et le bloc du trajet.
    function cadrerTrace(app) {
      setTimeout(() => {
        const l = toutLeTrace(); if (l.length < 2) return; const [o, s, e, n] = emprise(l);
        app.map.fitBounds([[o, s], [e, n]], { padding: marges(app), pitch: app.map.getPitch(), bearing: app.map.getBearing(), maxZoom: 16, duration: 900 });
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
        const i = indiceA(s), quand = ` · <span class="fort">${heureMin(depart + dd.temps[i] * 60)}</span>`;
        if (dd.bus[i]) { const l = dd.bus[i]; return { p: dd.xy[i], texte: muet ? null : `<span class="fort">${km(dd.dist[i])}</span> · en bus, ligne <span class="fort">${l}</span>${quand}` }; }
        let a = i, b = i; while (a > 0 && dd.dist[i] - dd.dist[a] < 50) a--; while (b < n - 1 && dd.dist[b] - dd.dist[i] < 50) b++;
        const pc = dd.dist[b] > dd.dist[a] ? (dd.z[b] - dd.z[a]) / (dd.dist[b] - dd.dist[a]) * 100 : 0, v = dd.pente[i];
        return { p: dd.xy[i], texte: muet ? null : `<span class="fort">${km(dd.dist[i])}</span> · <span class="fort">${Math.round(dd.z[i])} m</span>${quand} · ${Math.abs(pc) >= 0.5 ? (pc > 0 ? '+' : '−') + Math.round(Math.abs(pc)) + ' %' : 'à plat'}${opts.seuilPente !== false && v === v && v >= 25 ? ` · versant ${Math.round(v)}°` : ''}` };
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
          else fc.features.push({ type: 'Feature', properties: { r: modes[i] === 'droit' && MODES.length > 1 ? 'droit' : 'ligne', e: i }, geometry: { type: 'LineString', coordinates: b || [pts[i], pts[i + 1]] } });
        });
      }
      if (!apercu && d && d.raide.length) fc.features.push({ type: 'Feature', properties: { r: 'raide' }, geometry: { type: 'MultiLineString', coordinates: d.raide } });
      P.forEach((p, i) => fc.features.push({ type: 'Feature', properties: { i, r: i === 0 ? 'depart' : i === P.length - 1 && P.length > 1 ? 'arrivee' : 'point', n: i === 0 ? 'A' : i === P.length - 1 && P.length > 1 ? 'B' : String(i) }, geometry: { type: 'Point', coordinates: p } }));
      if (!apercu && d && d.repere) fc.features.push({ type: 'Feature', properties: { r: 'repere', coul: d.repereGenre === 'bas' ? '#b8963e' : '#e63946', nom: d.repere === d.repereAnalyse ? (d.repereNom || '') : '' }, geometry: { type: 'Point', coordinates: d.repere } });
      if (!apercu && suite && suite.ligne) fc.features.push({ type: 'Feature', properties: { r: 'suite' }, geometry: { type: 'LineString', coordinates: suite.ligne } });
      if (!apercu && d && d.moments) d.moments.forEach((x, k) => { if (x.genre !== 'point' && x.genre !== 'bus' && !x.signale) fc.features.push({ type: 'Feature', properties: { r: 'moment', k }, geometry: { type: 'Point', coordinates: x.p } }); });
      if (!apercu && idees.length) idees.forEach((x, k) => fc.features.push({ type: 'Feature', properties: { r: 'idee', k, nom: x.nom }, geometry: { type: 'Point', coordinates: x.ll } }));
      const m = app.map;
      if (m.getSource('trace')) { m.getSource('trace').setData(fc); return; }
      m.addSource('trace', { type: 'geojson', data: fc });
      const ligne = ['in', ['get', 'r'], ['literal', ['ligne', 'bus', 'droit']]];
      m.addLayer({ id: 'trace-bord', type: 'line', source: 'trace', filter: ligne, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['match', ['get', 'r'], 'bus', 9, 7], 'line-opacity': 0.9 } });
      m.addLayer({ id: 'trace-ligne', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'ligne'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a2e4a', 'line-width': 4 } });
      m.addLayer({ id: 'trace-droit', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'droit'], paint: { 'line-color': '#1a2e4a', 'line-width': 4, 'line-dasharray': [2, 1.1] } });   // tirets : une ligne droite, pas un chemin
      m.addLayer({ id: 'trace-bus', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'bus'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'coul'], 'line-width': 5.5 } });
      m.addLayer({ id: 'trace-marche', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'marche'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a2e4a', 'line-width': 3, 'line-dasharray': [0.6, 1.8] } });
      m.addLayer({ id: 'trace-raide', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'raide'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#e63946', 'line-width': 4 } });
      m.addLayer({ id: 'trace-suite', type: 'line', source: 'trace', filter: ['==', ['get', 'r'], 'suite'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#e0ac3f', 'line-width': 5.5 } });   // ce que raconte la carte du récit
      m.addLayer({ id: 'trace-bus-nom', type: 'symbol', source: 'trace', filter: ['==', ['get', 'r'], 'bus'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'c'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12, 'text-keep-upright': true }, paint: { 'text-color': ['get', 'coul'], 'text-halo-color': '#ffffff', 'text-halo-width': 2.4 } });
      m.addLayer({ id: 'trace-moments', type: 'circle', source: 'trace', filter: ['==', ['get', 'r'], 'moment'], paint: { 'circle-radius': 4.6, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.6 } });
      m.addLayer({ id: 'trace-idees', type: 'circle', source: 'trace', filter: ['==', ['get', 'r'], 'idee'], paint: { 'circle-radius': 6.5, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'trace-idees-nom', type: 'symbol', source: 'trace', filter: ['==', ['get', 'r'], 'idee'], layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 13, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': '#1a2e4a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
      m.addLayer({ id: 'trace-points', type: 'circle', source: 'trace', filter: ['in', ['get', 'r'], ['literal', ['depart', 'arrivee', 'point']]],
        paint: { 'circle-radius': ['match', ['get', 'r'], 'point', 8, 9], 'circle-color': ['match', ['get', 'r'], 'depart', '#2a9d8f', 'arrivee', '#b8963e', '#1a2e4a'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'trace-num', type: 'symbol', source: 'trace', filter: ['in', ['get', 'r'], ['literal', ['depart', 'arrivee', 'point']]], layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ffffff' } });
      m.addLayer({ id: 'trace-repere', type: 'circle', source: 'trace', filter: ['==', ['get', 'r'], 'repere'], paint: { 'circle-radius': 8, 'circle-color': ['get', 'coul'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      // Le point rouge porte son nom (ce que l'analyse de la carte y signale : la pente la plus forte, par exemple).
      m.addLayer({ id: 'trace-repere-nom', type: 'symbol', source: 'trace', filter: ['==', ['get', 'r'], 'repere'], layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12.5, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': ['case', ['==', ['get', 'coul'], '#b8963e'], '#5f4a12', '#8f1d27'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
    }
    const COUCHES = ['trace-repere-nom', 'trace-repere', 'trace-num', 'trace-points', 'trace-idees-nom', 'trace-idees', 'trace-moments', 'trace-bus-nom', 'trace-suite', 'trace-raide', 'trace-marche', 'trace-bus', 'trace-droit', 'trace-ligne', 'trace-bord'];

    /* Profil en long : aire sous la courbe, tronçons raides en rouge, étapes en bus en bande grise, points de passage
       marqués d'un trait et de leur numéro, repères d'altitude et de distance. */
    function profil(d, large, haut) {
      const W = large || 320, H = haut || 96, mg = 4, bus = d.bus.some(Boolean), zb = bus ? d.z.reduce((t, v) => Math.min(t, v), Infinity) : d.zmin, zh = bus ? d.z.reduce((t, v) => Math.max(t, v), -Infinity) : d.zmax;
      const z0 = Math.floor(zb / 50) * 50, z1 = Math.max(z0 + 50, Math.ceil(zh / 50) * 50);
      const X = s => mg + (W - 2 * mg) * s / d.total, Y = z => H - 14 - (H - 26) * (z - z0) / (z1 - z0);
      let chemin = '', rouge = '', bandes = '', marques = '';
      d.dist.forEach((s, i) => { chemin += (i ? 'L' : 'M') + X(s).toFixed(1) + ' ' + Y(d.z[i]).toFixed(1); });
      for (let i = 1; i < d.dist.length; i++) if (d.fort[i]) rouge += `M${X(d.dist[i - 1]).toFixed(1)} ${Y(d.z[i - 1]).toFixed(1)}L${X(d.dist[i]).toFixed(1)} ${Y(d.z[i]).toFixed(1)}`;
      for (let i = 0; i < d.dist.length;) { if (!d.bus[i]) { i++; continue; } let j = i; while (j < d.dist.length - 1 && d.bus[j + 1]) j++; const x0 = X(d.dist[Math.max(0, i - 1)]), x1 = X(d.dist[j]); bandes += `<rect x="${x0.toFixed(1)}" y="2" width="${Math.max(1, x1 - x0).toFixed(1)}" height="${H - 16}" fill="currentColor" opacity="0.08"/>${x1 - x0 > 26 ? `<text x="${((x0 + x1) / 2).toFixed(1)}" y="${H - 18}" font-size="9" fill="currentColor" opacity="0.7" text-anchor="middle">bus ${d.bus[i]}</text>` : ''}`; i = j + 1; }
      (d.passages || []).forEach((p, k) => { if (k === 0 || k === d.passages.length - 1) return; const x = X(p.s).toFixed(1); marques += `<line x1="${x}" x2="${x}" y1="12" y2="${H - 14}" stroke="currentColor" stroke-width="0.8" stroke-dasharray="2 2" opacity="0.6"/><circle cx="${x}" cy="8" r="5.5" fill="#1a2e4a"/><text x="${x}" y="10.6" font-size="7.5" fill="#fff" text-anchor="middle">${k}</text>`; });
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Profil du tracé" style="display:block;margin:4px 0">${bandes}
        <path d="${chemin}L${X(d.total).toFixed(1)} ${H - 14}L${mg} ${H - 14}Z" fill="currentColor" opacity="0.14"/>
        <path d="${chemin}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="${rouge}" fill="none" stroke="#e63946" stroke-width="2.6" stroke-linecap="round"/>${(d.moments || []).filter(m => m.genre !== 'point').map(m => `<circle cx="${X(m.s).toFixed(1)}" cy="${Y(m.z).toFixed(1)}" r="2.7" fill="#b8963e" stroke="#0e1726" stroke-width="0.9"/>`).join('')}${marques}
        <text x="${W - mg}" y="10" font-size="9" fill="currentColor" opacity="0.75" text-anchor="end">${Math.round(d.zmax)} m</text>
        <text x="${mg}" y="${H - 3}" font-size="9" fill="currentColor" opacity="0.75">départ ${Math.round(d.z[0])} m</text>
        <text x="${W - mg}" y="${H - 3}" font-size="9" fill="currentColor" opacity="0.75" text-anchor="end">${km(d.total)}</text></svg>`;
    }

    /* Le calcul, étape par étape, dans l'ordre : chaque étape part à l'heure d'arrivée au point précédent, pause faite.
       À pied ou à vélo : le relief le long du brin, et le temps de l'étape par la règle des topos (le plat et le
       dénivelé comptés à part, le plus long des deux plus la moitié de l'autre ; allures de la carte dans opts.allure).
       En bus : le trajet que socle/bus.js trouve dans les horaires (marche jusqu'à l'arrêt, attente, bus, éventuelle
       correspondance, marche jusqu'au point) ; sans bus utile, l'étape se fait à pied et le dit. */
    async function calculer(app) {
      const moi = ++tour; d = null; suite = null; carteVue = 0; app.survol.maj();
      suivi = null; app.repereProfil(null);
      if (pts.length < 2) { bilan.innerHTML = ''; dessinerLigne(app); rendre(app); return; }
      rendre(app);   // le tracé est connu, ses chiffres pas encore
      lireNoms(() => { if (moi === tour && app.active === q && d) { d.moments = placerMoments(app); rendre(app, true); } });
      // Le réseau, s'il y a une étape en bus.
      let R = null;
      if (modes.includes('bus') && S.bus) { app.occupe(true, 'Lecture des horaires…'); try { R = await S.bus.charger(opts.bus); } catch (e) { R = null; } app.occupe(false); if (moi !== tour || app.active !== q) return; }
      // emprise du tracé (les étapes à pied, et les points), élargie pour que les calculs voient le relief alentour
      const [o, s, e, n] = emprise(chemin().concat(pts));
      const latm = (s + n) / 2, mx = Math.max((e - o) * 0.3, 0.006 / Math.cos(latm * Math.PI / 180)), my = Math.max((n - s) * 0.3, 0.006);
      const b = [o - mx, s - my, e + mx, n + my], largM = (b[2] - b[0]) * 111200 * Math.cos(latm * Math.PI / 180);
      patienter(app, 'Je lis le relief…');
      let g; try { g = await app.grille(b, Math.max(200, Math.min(700, largM / 6)), { couche: opts.couche }); } catch (err) { app.occupe(false); if (moi === tour) { panne = 'Le relief ne répond pas pour l\'instant. Touche ↻ pour réessayer.'; rendre(app); } return; }
      app.occupe(false); if (moi !== tour || app.active !== q) return; panne = '';
      const a = app.pentes(g), al = allureDe(opts.reseau === 'velo' ? 'velo' : 'sentier');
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
            l.s = acc; const m = echantillonner(l.xy, f => l.t0 + (l.t1 - l.t0) * f, l.type === 'bus' ? l.c : '');
            if (l.type === 'bus') kmBus += m;
          }
          etapes.push({ mode: 'bus', legs: tr.legs, t0, t1: tr.t1, m: acc - passages[i].s, min: tr.t1 - t0 });
          t = tr.t1;
        } else {
          // L'étape à pied ou à vélo : son temps, par la règle des topos, à l'allure de son mode.
          const al = allureDe(modes[i]), debut = z.length, m0 = acc;
          echantillonner(brins[i], () => 0, '');
          for (let k = debut; k < z.length; k++) if (z[k] !== z[k]) z[k] = k ? z[k - 1] : (z.find(v => v === v) || 0);
          let ref = z[debut], cp = 0, cm = 0;
          for (let k = debut; k < z.length; k++) { const v = z[k]; if (v - ref > 3) { cp += v - ref; ref = v; } else if (ref - v > 3) { cm += ref - v; ref = v; } const x = (dist[k] - m0) / 1000 / al.plat, y = cp / al.montee + cm / al.descente; temps[k] = t0 + (Math.max(x, y) + Math.min(x, y) / 2) * 60; }
          dplus += cp; dmoins += cm;
          const min = (temps[z.length - 1] || t0) - t0;
          etapes.push({ mode: modes[i], t0, m: acc - m0, dplus: cp, dmoins: cm, min, note: modes[i] === 'bus' ? (R ? 'pas de bus utile à cette heure : à pied' : 'horaires illisibles : à pied') : modes[i] !== 'droit' && brins[i].length < 3 && acc - m0 > 60 ? 'aucun chemin trouvé : ligne droite' : '' });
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
      d = { pts, g, a, dist, z, xy, pente: pt, expo: ex, fort, raide: opts.seuilPente === false ? [] : raide, total: acc, dplus, dmoins, zmin, zmax, imin, imax, temps, heures: (t - depart) / 60, allure: al, repere: null, bus, ie, rel, etapes, passages, kmBus, modes: modes.slice(), depart, jour: jourIso() };
      if (opts.seuilPente === false) d.fort = d.fort.map(() => false);
      d.moments = placerMoments(app); dessinerLigne(app); rendre(app);
      if (aCadrer) { aCadrer = false; cadrerTrace(app); }
      lireAlentours(app, moi);
      let html = ''; try { html = opts.analyse ? await opts.analyse(app, d) : ''; } catch (err) { console.error(err); html = '<p class="petit">L\'analyse du tracé n\'a pas abouti.</p>'; }
      if (moi !== tour || app.active !== q) return;
      bilan.innerHTML = html; d.bilan = html; d.repereAnalyse = d.repere; d.moments = placerMoments(app); dessinerLigne(app); app.survol.maj();
      if (opts.apres) opts.apres(app, bilan, d);
      rendre(app, true);
      if (bandeau) { bandeau._d = null; majBandeau(); }
    }

    /* Retoucher le tracé : chaque changement (point ajouté, inséré, déplacé, retiré) ne refait que les brins qui touchent
       le point, puis relance le calcul. */
    function appliquer(app, nv, quoi) {
      memoriser(); courant = null; tour++; d = null; question = null; carteVue = 0;
      const i = quoi.i, m0 = modes[Math.max(0, Math.min(modes.length - 1, i - 1))] || mode, neuf = pts.length < 2;
      const ancien = pts; pts = nv;
      if (quoi.type === 'ajouter') { if (pts.length > 1) { brins.push(null); modes.push(neuf ? mode : m0); } pauses.push(0); }
      else if (quoi.type === 'inserer') { brins.splice(i - 1, 1, null, null); modes.splice(i - 1, 1, m0, m0); pauses.splice(i, 0, 0); }
      else if (quoi.type === 'deplacer') { if (i > 0) brins[i - 1] = null; if (i < pts.length - 1) brins[i] = null; }
      else if (quoi.type === 'retirer') {
        if (pts.length < 2) { brins = []; modes = []; }
        else if (i === 0) { brins.shift(); modes.shift(); } else if (i === ancien.length - 1) { brins.pop(); modes.pop(); } else { brins.splice(i - 1, 2, null); modes.splice(i - 1, 2, modes[i - 1]); }
        pauses.splice(i, 1);
      }
      if (neuf && pts.length > 1) aCadrer = true;
      app.sansBulle(); dessinerLigne(app);
      return remplir(app);
    }
    /* Les brins à refaire (null) se cherchent ensemble ; une retouche faite pendant la recherche en relance une autre, et
       seule la dernière recalcule le tracé. */
    let tourBrins = 0;
    async function remplir(app) {
      const jeton = ++tourBrins, refaire = brins.map((x, k) => x ? null : k).filter(k => k != null), bouts = refaire.map(k => [pts[k], pts[k + 1]]);
      if (refaire.some(k => modes[k] !== 'droit')) patienter(app, 'Je cherche le chemin…');
      const faits = await Promise.all(bouts.map(([a, b], j) => brin(a, b, modes[refaire[j]])));
      if (jeton !== tourBrins) return;
      app.occupe(false);
      refaire.forEach((k, j) => { if (!brins[k] && pts[k] === bouts[j][0] && pts[k + 1] === bouts[j][1]) brins[k] = faits[j]; });
      if (brins.some(x => !x)) return remplir(app);
      remettre(); garder();  dessinerLigne(app);
      if (app.active === q) calculer(app); else { d = null; majPastille(); }
    }
    function annuler(app) {
      const v = histo.pop();
      if (!v) { if (!pts.length) return; appliquer(app, pts.slice(0, -1), { type: 'retirer', i: pts.length - 1 }); histo.pop(); return; }
      const o2 = JSON.parse(v); pts = o2.pts; brins = o2.brins; pauses = o2.pauses; modes = o2.modes; courant = null; question = null; suite = null; carteVue = 0; idees = []; tour++; d = null;  dessinerLigne(app); remplir(app);
    }
    function inverser(app) {
      if (pts.length < 2) return; memoriser();
      pts = pts.slice().reverse(); brins = brins.slice().reverse().map(b => b && b.slice().reverse()); pauses = pauses.slice().reverse(); modes = modes.slice().reverse();
      courant = null; tour++; d = null;  dessinerLigne(app); remplir(app);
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
      f.innerHTML = `<h1>${app.propre(opts.nom || 'Tracé')}</h1><p class="sous">${app.propre(app.cfg.sousTitre || '')} · fiche préparée le ${new Date().toLocaleDateString('fr-FR')}</p>
        ${image ? `<img src="${image}" alt="Carte du tracé">` : ''}
        <p><b>${km(d.total)}</b>${d.kmBus ? ` dont ${km(d.kmBus)} en bus` : ''} · <b>+${Math.round(d.dplus)} m</b> / −${Math.round(d.dmoins)} m${d.kmBus ? ' à pied' : ''} · départ ${Math.round(d.z[0])} m · arrivée ${Math.round(d.z[d.z.length - 1])} m · point haut ${Math.round(d.zmax)} m</p>
        <p>Départ à <b>${heure(depart)}</b>, arrivée vers <b>${heureMin(depart + d.heures * 60)}</b> : ${dureeMin(d.heures * 60)}, à ${String(d.allure.plat).replace('.', ',')} km/h sur le plat, ${d.allure.montee} m/h en montée et ${d.allure.descente} m/h en descente${pauses.some(Boolean) ? ', pauses comprises' : ', sans les pauses'}.</p>
        <p>${enBref(app)}</p>${profil(d, 640, 170)}<div class="bilan">${d.bilan || ''}</div>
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

    /* ---------- Le récit : les moments du parcours ---------- */
    const NOMS_MODES = Object.assign({ sentier: ['À pied, par les sentiers', 'à pied', 'Le chemin trouvé par le calcul de l\'IGN.'], droit: ['Tout droit, hors sentier', 'tout droit', 'Point après point, là où il n\'y a pas de chemin.'],
      velo: ['À vélo', 'à vélo', 'Routes, chemins et pistes, pas les sentiers.'], bus: ['En bus', 'en bus', 'Quand il fait gagner du temps, selon les horaires.'] }, opts.noms || {});
    const RYTHMES = [[0.8, 'Tranquille'], [1, 'Normale'], [1.25, 'Rapide']];
    // L'allure d'un mode : celle de la carte (opts.allure) pour le sien, une allure de promenade pour l'autre ; puis le rythme choisi.
    function allureDe(m) {
      const velo = m === 'velo', sien = velo === (opts.reseau === 'velo'), b = Object.assign(velo ? { plat: 13, montee: 400, descente: 2000 } : { plat: 4, montee: 300, descente: 500 }, sien ? opts.allure || {} : {});
      return { plat: +(b.plat * rythme).toFixed(1), montee: Math.round(b.montee * rythme), descente: Math.round(b.descente * rythme) };
    }
    const surVelo = () => modes.length ? modes.every(m => m === 'velo') : mode === 'velo';

    /* Le jour et la nuit, au fuseau de la carte. Le jour est celui du départ (aujourd'hui, demain…). */
    const F = opts.fuseau || 'Europe/Paris', L = () => S.lumiere;
    const jourIso = () => { const t = new Date(); if (L()) { const b = L().maintenant(F).jour.split('-').map(Number); return new Date(Date.UTC(b[0], b[1] - 1, b[2] + jourBus)).toISOString().slice(0, 10); } t.setDate(t.getDate() + jourBus); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
    const instantDe = m => { if (L()) return L().instant(F, jourIso(), m); const [a, b, j] = jourIso().split('-').map(Number); return new Date(a, b - 1, j, 0, m); };
    let soleilGarde = null;
    function soleilDuJour(app, p) {   // { lever, coucher } en minutes, soleil sur l'horizon plat
      const k = jourIso() + p[0].toFixed(1) + p[1].toFixed(1); if (soleilGarde && soleilGarde.k === k) return soleilGarde;
      const r = { k, lever: null, coucher: null }; let av = null;
      for (let m = 0; m <= 1440; m += 5) { const h = app.soleil(instantDe(m), p[1], p[0]).hauteur > -0.8; if (av === false && h) r.lever = m; if (av && !h) r.coucher = m; av = h; }
      return soleilGarde = r;
    }

    /* Ce que l'on croise : les cols, sommets, refuges, lacs, pointes et plages nommés de la BD TOPO, autour du tracé ou d'un
       point. Lus par emprise et gardés ; la distance au tracé se calcule dans la page. */
    const NATURES = { Col: 'col', Sommet: 'sommet', Pic: 'sommet', Volcan: 'sommet', Cirque: 'cirque', Cap: 'cap', Plage: 'plage', Refuge: 'refuge', 'Abri de montagne': 'refuge', 'Point de vue': 'belvedere', Lac: 'lac' };
    const GENRES = { col: ['col', 120, 5], sommet: ['sommet', 90, 5], refuge: ['refuge', 130, 4.6], lac: ['lac', 130, 3.4], cap: ['pointe', 200, 3.6], plage: ['plage', 150, 3], belvedere: ['point de vue', 120, 3.6], cirque: ['cirque', 0, 0] };
    const lus = new Map();
    async function lireLieux([o, s, e, n]) {
      const k = [o, s, e, n].map(v => v.toFixed(3)).join(); if (lus.has(k)) return lus.get(k);
      const lire = async (couche, filtre, champs) => {
        const r = await fetch('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=400&TYPENAMES=BDTOPO_V3:' + couche + '&PROPERTYNAME=' + champs + '&CQL_FILTER=' + encodeURIComponent(`BBOX(geometrie,${o.toFixed(5)},${s.toFixed(5)},${e.toFixed(5)},${n.toFixed(5)},'EPSG:4326') AND toponyme IS NOT NULL AND nature IN (${filtre.map(x => `'${x}'`).join()})`));
        return r.ok ? (await r.json()).features || [] : [];
      };
      const p = Promise.all([lire('detail_orographique', ['Col', 'Sommet', 'Pic', 'Volcan', 'Cap', 'Plage', 'Cirque'], 'geometrie,nature,toponyme,importance'), lire('zone_d_activite_ou_d_interet', ['Refuge', 'Abri de montagne', 'Point de vue'], 'geometrie,nature,toponyme,importance'), lire('plan_d_eau', ['Lac'], 'geometrie,nature,toponyme,importance')])
        .then(l => l.flat().filter(f => f.geometry).map(f => {
          const xs = []; (function creuser(c) { if (typeof c[0] === 'number') xs.push(c); else c.forEach(creuser); })(f.geometry.coordinates);
          const pas = Math.max(1, Math.floor(xs.length / 40)), bord = xs.filter((_, i) => i % pas === 0), m = bord.reduce((t, c) => [t[0] + c[0] / bord.length, t[1] + c[1] / bord.length], [0, 0]), q = f.properties;
          return { nom: q.toponyme.replace(/^./, x => x.toUpperCase()), genre: NATURES[q.nature], imp: +q.importance || 6, ll: [+m[0].toFixed(6), +m[1].toFixed(6)], bord };
        }).filter(x => x.genre));
      lus.set(k, p); p.catch(() => lus.delete(k)); if (lus.size > 12) lus.delete(lus.keys().next().value); return p;
    }
    let lieux = [];   // les lieux nommés autour du tracé en cours
    function lireAlentours(app, moi) {
      const [o, s, e, n] = emprise(d.xy); if ((e - o) > 0.9 || (n - s) > 0.7) { lieux = []; return; }   // un long trajet en car : pas de liste
      lireLieux([o - 0.006, s - 0.004, e + 0.006, n + 0.004]).then(l => { if (moi !== tour || app.active !== q || !d) return; lieux = l; d.moments = placerMoments(app); dessinerLigne(app); rendre(app, true); }).catch(() => { });
    }

    const passageA = i => ({ iS: i, s: d.dist[i], z: d.z[i], p: d.xy[i], t: depart + d.temps[i] * 60 });
    /* Les moments, dans l'ordre : les points posés, les bus, puis ce que la carte trouve elle-même (lieux croisés, point haut,
       passage le plus raide, ce que l'analyse de la carte signale, la nuit), sans s'empiler : le mieux noté l'emporte. */
    function placerMoments(app) {
      if (!d) return [];
      const l = [], n = d.dist.length, ecart = Math.max(250, d.total * 0.04), km2 = d.total / 1000, velo = surVelo();
      d.passages.forEach((p, i) => { const k = i === d.passages.length - 1 ? n - 1 : indiceA(p.s); l.push({ genre: 'point', i, iS: k, s: p.s, z: d.z[k], p: pts[i], t: p.t, pause: p.pause, nom: nomDe(i) }); });
      d.etapes.forEach(e => (e.legs || []).forEach((g, j) => {
        if (g.type !== 'bus') return; const k = indiceA(g.s), avant = e.legs[j - 1], apres = e.legs[j + 1];
        l.push({ genre: 'bus', leg: g, attente: avant ? avant.attente : 0, iS: k, s: g.s, z: d.z[k], p: g.xy[0], t: g.t0, nom: 'Bus ' + g.c });
        if (apres && apres.type !== 'bus' && apres.min >= 1) { const f = indiceA(apres.s); l.push({ genre: 'arret', iS: f, s: apres.s, z: d.z[f], p: apres.xy[0], t: g.t1, nom: g.a }); }
      }));
      const loin = (s, m) => !l.some(x => Math.abs(x.s - s) < (x.genre === 'point' ? Math.min(ecart, m || ecart) : ecart));
      // Ce que l'analyse de la carte signale (la pente la plus forte, une côte) passe d'abord.
      if (d.repereAnalyse && d.repereNom) { let k = 0, m = Infinity; d.xy.forEach((p, i) => { const v = S.distKm(p, d.repereAnalyse); if (v < m) { m = v; k = i; } }); const a = l.find(x => x.genre === 'point' && Math.abs(x.s - d.dist[k]) < 90), nom = d.repereNom.replace(/^./, x => x.toUpperCase()); if (a) a.avis = nom; else l.push(Object.assign(passageA(k), { genre: d.repereGenre || 'alerte', signale: true, nom })); }
      // Les lieux croisés.
      const max = Math.max(2, Math.min(7, Math.round(km2 / (velo ? 4 : 1.3)))), cand = [];
      if (d.xy.length) for (const x of lieux) {
        const g = GENRES[x.genre]; if (!g || !g[1]) continue; let k = -1, m = Infinity;
        const kx = 111320 * Math.cos(x.ll[1] * Math.PI / 180);
        for (const b of x.bord) for (let i = 0; i < n; i++) { if (d.bus[i]) continue; const a = (d.xy[i][0] - b[0]) * kx, c = (d.xy[i][1] - b[1]) * 111200, v = a * a + c * c; if (v < m) { m = v; k = i; } }
        m = Math.sqrt(m); if (k >= 0 && m <= g[1]) cand.push(Object.assign(passageA(k), { genre: x.genre, nom: x.nom, note: g[2] + (6 - x.imp) * 0.5 - m / 80 }));
      }
      const memes = nom => l.some(x => x.genre === 'point' && nu(x.nom) === nu(nom)); let nb = 0;
      for (const c of cand.sort((a, b) => b.note - a.note)) if (nb < max && !memes(c.nom) && loin(c.s, 180)) { l.push(c); nb++; }
      // Les hauts et les creux : là où la pente se retourne pour de bon. Ils découpent le récit en montées et en descentes.
      const creux = Math.max(velo ? 35 : 60, (d.zmax - d.zmin) * 0.18), tours = []; let hi = 0, lo = 0, sens = 0;
      for (let i = 1; i < n; i++) {
        if (d.z[i] > d.z[hi]) hi = i; if (d.z[i] < d.z[lo]) lo = i;
        if (sens >= 0 && d.z[hi] - d.z[i] > creux) { if (sens > 0 || d.z[hi] - d.z[0] > creux) tours.push([hi, 'haut']); sens = -1; lo = hi = i; }
        else if (sens <= 0 && d.z[i] - d.z[lo] > creux) { if (sens < 0 || d.z[0] - d.z[lo] > creux) tours.push([lo, 'bas']); sens = 1; lo = hi = i; }
      }
      for (const [k, genre] of tours) {
        if (d.bus[k]) continue; const top = genre === 'haut' && d.z[k] > d.zmax - 3, pres = l.find(x => !x.signale && x.genre !== 'bus' && Math.abs(x.s - d.dist[k]) < ecart && Math.abs(x.z - d.z[k]) < 25);
        if (pres) { if (top) pres.haut = true; continue; }
        if (loin(d.dist[k])) l.push(Object.assign(passageA(k), { genre, nom: top && !l.some(x => x.haut || x.nom === 'Le point le plus haut') ? 'Le point le plus haut' : genre === 'haut' ? 'En haut' : d.z[k] < d.zmin + 3 && !l.some(x => x.nom === 'Le point le plus bas') ? 'Le point le plus bas' : 'Au creux' }));
      }
      // La montée la plus raide, sur quelques centaines de mètres : là où l'on souffle.
      if (!d.repereAnalyse && d.dplus > 60) {
        const W = Math.min(velo ? 300 : 400, d.total / 5); let j = 0, best = 0, k = 0;
        for (let i = 0; i < n; i++) { if (d.bus[i]) continue; while (j < n - 1 && d.dist[j] - d.dist[i] < W) j++; const w = d.dist[j] - d.dist[i]; if (w < W * 0.9) break; const v = (d.z[j] - d.z[i]) / w; if (v > best) { best = v; k = i; } }
        if (best >= (velo ? 0.07 : 0.2) && loin(d.dist[k])) l.push(Object.assign(passageA(k), { genre: 'raide', nom: `Le plus raide : ${Math.round(best * 100)} %` }));
      }
      // Le jour qui se lève ou la nuit qui tombe en route.
      const so = soleilDuJour(app, d.xy[0]), fin = depart + d.heures * 60;
      for (const [k, nom] of [['lever', 'Le jour se lève'], ['coucher', 'La nuit tombe']]) { const t = so[k]; if (t != null && t > depart && t < fin) { let i = 0; while (i < n - 1 && depart + d.temps[i] * 60 < t) i++; if (d.bus[i]) continue; l.push(Object.assign(passageA(i), { t, genre: k === 'lever' ? 'jour' : 'nuit', nom })); } }
      l.sort((a, b) => a.s - b.s || a.t - b.t || (a.genre === 'point' ? -1 : 1));
      // Départ en tête, arrivée en queue, quoi qu'il arrive.
      const p0 = l.findIndex(x => x.genre === 'point' && x.i === 0); if (p0 > 0) l.unshift(l.splice(p0, 1)[0]);
      const pn = l.findIndex(x => x.genre === 'point' && x.i === pts.length - 1); if (pn >= 0 && pn < l.length - 1) l.push(l.splice(pn, 1)[0]);
      if (carteVue >= l.length) carteVue = 0;
      return l;
    }
    const nu = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

    /* Ce qui vient après un moment, en une phrase : comment ça monte, sur combien, en combien de temps. */
    function suiteDe(k) {
      const m = d.moments[k], sv = d.moments[k + 1];
      if (m.leg) return `${heureMin(m.leg.t0)}, arrêt ${m.leg.de}. Descendre à ${m.leg.a} vers ${heureMin(m.leg.t1)}.`;
      if (!sv) return '';
      const a = m.iS, b = sv.iS, D = d.dist[b] - d.dist[a]; if (!(b > a) || D < 80) return '';
      let ref = d.z[a], up = 0, down = 0, marche = 0;
      for (let i = a; i <= b; i++) { const v = d.z[i]; if (v - ref > 3) { up += v - ref; ref = v; } else if (ref - v > 3) { down += ref - v; ref = v; } if (i > a && !d.bus[i]) marche += d.dist[i] - d.dist[i - 1]; }
      const min = Math.max(1, (d.temps[b] - d.temps[a]) * 60 - (m.pause || 0));
      if (sv.genre === 'bus') return [marche > 25 ? `À pied jusqu'à l'arrêt : ${dist(marche)}` : '', sv.attente >= 5 ? `${marche > 25 ? 'puis ' : ''}${dureeMin(sv.attente)} d'attente` : ''].filter(Boolean).join(', ') + (marche > 25 || sv.attente >= 5 ? '.' : '');
      const p = up / D, r = down / D, f = surVelo() ? 0.4 : 1;
      const mot = (up + down) / D < 0.022 * f ? 'À plat' : up > 3 * down ? (p >= 0.24 * f ? 'Ça grimpe raide' : p >= 0.12 * f ? 'Montée soutenue' : p >= 0.05 * f ? 'Montée régulière' : 'Faux plat montant') : down > 3 * up ? (r >= 0.24 * f ? 'Descente raide' : r >= 0.1 * f ? 'Bonne descente' : 'Descente douce') : 'Ça monte et ça descend';
      const den = [up >= 10 ? '+' + Math.round(up / 5) * 5 + ' m' : '', down >= 10 ? '−' + Math.round(down / 5) * 5 + ' m' : ''].filter(Boolean).join(' / ');
      return `${mot} : ${dist(D)}${den ? ', ' + den : ''}, ${dureeMin(Math.max(1, Math.round(min)))}.`;
    }
    // La phrase de fin : ce qu'il reste de jour à l'arrivée.
    function finDe(app) {
      const so = soleilDuJour(app, d.xy[0]), fin = depart + d.heures * 60; if (so.coucher == null) return '';
      if (fin >= 1440) return 'Arrivée le lendemain.';
      if (fin > so.coucher) return `Il fera nuit : le soleil se couche vers ${heure(so.coucher)}.`;
      if (so.lever != null && fin < so.lever) return `Avant le lever du soleil (${heure(so.lever)}).`;
      return `Il restera ${dureeMin(so.coucher - fin)} de jour.`;
    }
    // Le récit en toutes lettres, pour la fiche imprimée.
    const enBref = app => d.moments.map((m, k) => `<b>${heureMin(m.t)}</b> ${app.propre(m.nom)}${m.pause ? `, pause ${dureeMin(m.pause)}` : ''}. ${app.propre(suiteDe(k) || (k === d.moments.length - 1 ? finDe(app) : ''))}`).join('<br>');

    /* ---------- L'interface : un seul bloc, dans le panneau ou posé au bas de la carte en plein écran ---------- */
    const TRAITS = { bas: '<path d="M3 7l6 9 3.500-5 3 4L21 7"/>', raide: '<path d="M4 19 19 5M19 5h-6M19 5v6"/>', haut: '<path d="M3 19 9.5 7l4 7 2.2-3.4L21 19z"/><path d="M9.500 7V3h4l-1 1.300 1 1.300h-4"/>', nuit: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>', jour: '<path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 5v4M5 10l2 2M19 10l-2 2"/>', alerte: '<path d="M12 4 3 19.500h18z"/><path d="M12 10v4.500M12 17v.3"/>', belvedere: '<path d="M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="2.600"/>',
      plus: '<path d="M12 5v14M5 12h14"/>', retour: '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', points: '<circle cx="5" cy="12" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="19" cy="12" r="1.300"/>', ici: '<circle cx="12" cy="12" r="3.500"/><path d="M12 3v3.500M12 17.500V21M3 12h3.500M17.500 12H21"/>', loupe: '<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/>',
      velo: '<circle cx="6" cy="16" r="3.500"/><circle cx="18" cy="16" r="3.500"/><path d="M6 16l4-7h5l3 7M10 9l3 7M9 6.500h2.500"/>', pied: '<circle cx="13" cy="4.500" r="1.700"/><path d="M12.500 8 10 13l3.500 2.500L14.500 21M10 13l-2.500 8M12.500 8l3 3 2.500.5M12.500 8 9 9.500 8 12"/>', heure: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>' };
    const PICTO = { sommet: 'sommet', col: 'col', refuge: 'maison', lac: 'eau', cap: 'cap', plage: 'eau', cirque: 'sommet', bus: 'transport', arret: 'transport' };
    const trait = (k, t) => `<svg viewBox="0 0 24 24" width="${t || 20}" height="${t || 20}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAITS[k] || (appli && appli.traits && appli.traits[PICTO[k] || k]) || ''}</svg>`;
    const ui = document.createElement('div'), bilan = document.createElement('div'); ui.className = 'itin'; bilan.className = 'bilan';
    /* vue : ce que montre le bas du bloc : 'trajet' (profil et récit), 'quand', 'mode', 'savoir', 'plus', 'gardes', 'ranger'.
       question : ce que l'on demande : null, 'etape' (par où passer), 'depart' ; les deux premières questions se posent d'elles-mêmes. */
    let muet = false, vue = 'trajet', question = null, carteVue = 0, reduit = false, panne = '', aCadrer = false, suite = null, idees = [], tourIdees = 0, attente = '', defile = 0, doigt = false, enRetard = false, viaFin = false, ouvert = false, veilleur = null;
    const demande = () => pts.length === 0 ? 'depart' : pts.length === 1 ? 'arrivee' : question;
    const patienter = (app, t) => { attente = t || ''; rendre(app, true); };
    const jourTexte = k => { k = k == null ? jourBus : k; if (k === 0) return 'Aujourd\'hui'; if (k === 1) return 'Demain'; const t = new Date(); t.setDate(t.getDate() + k); if (k < 0 || k > 6) return t.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); return JOURS[(t.getDay() + 6) % 7].replace(/^./, x => x.toUpperCase()); };
    const modeTexte = () => { const l = [...new Set(modes.length ? modes : [mode])]; return l.map((m, i) => i ? NOMS_MODES[m][1] : NOMS_MODES[m][1].replace(/^./, x => x.toUpperCase())).join(' + '); };

    // La question posée, et de quoi y répondre sans toucher la carte.
    function blocQuestion(app) {
      const w = demande(), esc = app.propre, chezMoi = app.cfg.maison;
      const titre = w === 'depart' ? 'D\'où pars-tu ?' : w === 'arrivee' ? 'Où vas-tu ?' : 'Par où veux-tu passer ?';
      const aide = w === 'depart' ? `${conseil ? `<b>${esc(conseil)}</b><br>` : ''}Touche la carte, ou choisis\u00a0:` : w === 'arrivee' ? `Départ : <b>${esc(nomDe(0) === 'Départ' ? 'posé sur la carte' : nomDe(0))}</b>. Touche la carte, ou choisis\u00a0:` : 'Touche l\'endroit sur la carte, ou choisis\u00a0:';
      return `<div class="it-tete"><div class="it-dit"><b class="it-q">${titre}</b><p class="it-aide">${aide}</p></div>${pts.length < 2 && (pts.length || histo.length) ? `<button class="it-ic" data-a="annuler" aria-label="Revenir en arrière">${trait('retour')}</button>` : ''}${question ? '<button class="it-ic" data-a="fermerq" aria-label="Annuler">×</button>' : ''}</div>
        <div class="it-choix"><button data-a="chercher">${trait('loupe', 17)} Chercher un lieu</button>${w === 'depart' ? `<button data-a="ici">${trait('ici', 17)} Ma position</button>${chezMoi ? `<button data-a="maison">${trait('maison', 17)} ${esc(chezMoi.nom)}</button>` : ''}` : ''}</div>
        ${w !== 'depart' && idees.length ? `<p class="it-aide">${w === 'arrivee' ? 'Dans les environs' : 'Près du tracé'}</p><div class="it-idees">${idees.map((x, i) => `<button data-a="idee" data-k="${i}">${trait(x.genre, 18)}<span>${esc(x.nom)}<small>${x.km < 10 ? x.km.toFixed(1).replace('.', ',') : Math.round(x.km)} km${x.dz != null && Math.abs(x.dz) >= 20 ? ` · ${x.dz > 0 ? '+' : '−'}${Math.round(Math.abs(x.dz) / 10) * 10} m` : ''}</small></span></button>`).join('')}</div>` : ''}
        ${w === 'depart' && gardes.length ? `<p class="it-aide">Mes itinéraires</p><div class="it-idees">${gardes.map((g, i) => `<button data-a="ouvrir" data-k="${i}"><span>${esc(g.nom)}<small>${g.km ? km(g.km) : ''}${g.dplus ? ' · +' + Math.round(g.dplus) + ' m' : ''}</small></span></button>`).join('')}</div>` : ''}`;
    }
    // Les chiffres, puis les trois réglages.
    function blocTete(app) {
      const esc = app.propre, noms2 = esc(nomTrajet()), l0 = d ? d.total : chemin().reduce((t, p, i, l) => i ? t + S.distKm(l[i - 1], p) * 1000 : 0, 0);
      const avis = d && d.bon ? ' bon' : d && (d.raide.length || d.repereAnalyse) ? ' avis' : '';
      const allure = `<button data-a="vue" data-v="mode" aria-pressed="${vue === 'mode'}">${trait(surVelo() ? 'velo' : modes.length && modes.every(m => m === 'bus') ? 'bus' : opts.sentiers && (modes.length ? modes : [mode]).every(m => m === 'droit') ? 'raide' : 'pied', 16)} ${modeTexte()}</button>`,
        savoir = opts.analyse ? `<button class="it-sav${avis}" data-a="vue" data-v="savoir" aria-pressed="${vue === 'savoir'}">${d && d.bref ? esc(d.bref) : 'À savoir'}</button>` : '';   // ce que l'analyse résume en deux mots (à sec ou non) passe devant
      return `<div class="it-tete"><button class="it-dit" data-a="cadrer" title="Voir tout le trajet"><b class="it-c">${km(l0)}${d ? `${d.dplus >= 10 || !d.kmBus ? ` · +${Math.round(d.dplus)} m` : ''} · ${dureeMin(d.heures * 60)}` : ''}</b><span class="it-lu">${panne ? esc(panne) : d ? noms2 : attente || 'Je lis le relief…'}</span></button>${panne ? '<button class="it-ic" data-a="refaire" aria-label="Réessayer">↻</button>' : ''}
          <button class="it-ic" data-a="etape" aria-label="Ajouter une étape" title="Ajouter une étape">${trait('plus')}</button><button class="it-ic" data-a="annuler" aria-label="Annuler la dernière retouche" title="Annuler">${trait('retour')}</button><button class="it-ic" data-a="vue" data-v="plus" aria-pressed="${vue === 'plus'}" aria-label="Autres actions" title="Autres actions">${trait('points')}</button></div>
        <div class="it-regles"><button data-a="vue" data-v="quand" aria-pressed="${vue === 'quand'}">${trait('heure', 16)} ${jourBus ? jourTexte().toLowerCase() + ' ' : ''}${heure(depart)}${d ? ` → ${heure(depart + d.heures * 60)}` : ''}</button>${d && d.bref ? savoir + allure : allure + savoir}</div>`;
    }
    function blocRecit(app) {
      const esc = app.propre;
      return d.moments.map((m, k) => {
        const der = k === d.moments.length - 1, pt = m.genre === 'point', dit = suiteDe(k) || (der ? finDe(app) : '');
        const badge = pt ? `<i class="tr-n${m.i === 0 ? ' a' : der ? ' b' : ''}">${etiquette(m.i)}</i>` : m.leg ? `<i class="tr-bus" style="background:${m.leg.coul || '#1a2e4a'};color:${m.leg.txt || '#fff'}">${esc(m.leg.c)}</i>` : trait(m.genre, 18);
        const e = pt && !der ? d.etapes[m.i] : null, sur = [`${heureMin(m.t)}`, k ? km(m.s) : '', m.leg ? '' : Math.round(m.z) + ' m'].filter(Boolean).join(' · ');
        return `<div class="it-carte g-${m.genre}" role="button" tabindex="0" data-a="carte" data-k="${k}"${k === carteVue && suite ? ' aria-current="true"' : ''}><span class="it-quand">${sur}</span><b>${badge}<span>${esc(m.leg ? 'Bus vers ' + m.leg.a : m.nom)}</span></b>
          <span class="it-suite">${m.avis ? esc(m.avis) + '. ' : ''}${m.haut ? 'Le point le plus haut. ' : ''}${m.pause ? `Pause de ${dureeMin(m.pause)}. ` : ''}${esc(dit)}${e && e.note ? ` <em>${esc(e.note.replace(/^./, x => x.toUpperCase()))}.</em>` : ''}</span>${pt ? `<button class="it-reg" data-a="regler" data-k="${m.i}">Régler</button>` : ''}</div>`;
      }).join('');
    }
    function blocQuand(app) {
      const so = d ? soleilDuJour(app, d.xy[0]) : null, hh = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
      return `<div class="it-heures"><label>Je pars à<input type="time" class="it-dep" value="${hh(depart)}"></label><label>J'arrive vers<input type="time" class="it-arr" value="${d ? hh(depart + d.heures * 60) : ''}"${d ? '' : ' disabled'}></label></div>
        <div class="it-choix"><button data-a="maintenant">Maintenant</button><button data-a="decaler" data-m="-15">− 15 min</button><button data-a="decaler" data-m="15">+ 15 min</button></div>
        <div class="it-choix it-file">${[0, 1, 2, 3, 4, 5, 6].map(k => `<button data-a="jour" data-k="${k}" aria-pressed="${k === jourBus}">${jourTexte(k)}</button>`).join('')}</div>
        ${so && so.lever != null && so.coucher != null ? `<p class="it-aide">Soleil de ${heure(so.lever)} à ${heure(so.coucher)}.</p>` : ''}`;
    }
    function blocMode() {
      const seul = modes.length && modes.every(m => m === modes[0]) ? modes[0] : modes.length ? null : mode, al = allureDe(seul && seul !== 'bus' ? seul : 'sentier');
      return `<div class="it-liste"${MODES.length < 2 ? ' hidden' : ''}>${MODES.map(m => `<button data-a="mode" data-v="${m}" aria-pressed="${m === seul}">${trait(m === 'velo' ? 'velo' : m === 'bus' ? 'bus' : m === 'droit' ? 'raide' : 'pied')}<span>${NOMS_MODES[m][0]}<small>${NOMS_MODES[m][2]}</small></span></button>`).join('')}</div>
        <div class="it-choix">${RYTHMES.map(([v, t]) => `<button data-a="rythme" data-v="${v}" aria-pressed="${v === rythme}">${t}</button>`).join('')}</div>
        <p class="it-aide">${String(al.plat).replace('.', ',')} km/h à plat, ${al.montee} m de montée à l'heure.${MODES.length > 1 ? ' Pour changer une seule étape : touche son premier point sur la carte.' : ''}</p>`;
    }
    const ACTIONS = () => [['boucle', 'Revenir au départ', 'retour'], ['inverser', 'Dans l\'autre sens', 'raide'], ['vue:ranger', 'Enregistrer', 'propre'], ['vue:gardes', `Mes itinéraires${gardes.length ? ` (${gardes.length})` : ''}`, 'recent'], ['envoyer', 'Envoyer le lien', 'theme'], ['survol', 'Survoler', 'belvedere'], ['gpx', 'Fichier GPX', 'adresse'], ['fiche', 'Fiche à imprimer', 'vue'], ['garder', 'Garder sur la carte', 'propre'], ['effacer', 'Tout effacer', 'alerte']];
    const blocPlus = () => `<div class="it-grille">${ACTIONS().map(([a, t]) => a.startsWith('vue:') ? `<button data-a="vue" data-v="${a.slice(4)}">${t}</button>` : `<button data-a="${a}"${a === 'garder' ? ` aria-pressed="${gardeTrace}"` : ''}>${t}</button>`).join('')}</div>`;
    const blocGardes = app => gardes.length ? `<div class="it-liste">${gardes.map((g, i) => `<div class="it-gd"><button data-a="ouvrir" data-k="${i}" aria-pressed="${g.nom === courant}"><span>${app.propre(g.nom)}<small>${g.km ? km(g.km) : ''}${g.dplus ? ' · +' + Math.round(g.dplus) + ' m' : ''}${g.date ? ' · ' + g.date.split('-').reverse().join('/') : ''}</small></span></button><button class="it-ic" data-a="retirerg" data-k="${i}" aria-label="Retirer de la liste">×</button></div>`).join('')}</div>` : '<p class="it-aide">Rien d\'enregistré pour l\'instant. « Enregistrer » range le trajet en cours sous un nom, sur cet appareil.</p>';
    const blocRanger = app => `<form class="it-ranger"><input type="text" class="it-nom" maxlength="60" value="${app.propre(courant || nomTrajet().slice(0, 60))}" aria-label="Nom de l'itinéraire"><button type="submit">Enregistrer</button></form><p class="it-aide">Gardé sur cet appareil, avec son heure et ses pauses.</p>`;
    const TITRES = { quand: 'Quand ?', mode: 'Comment avances-tu ?', savoir: 'À savoir', plus: 'Autres actions', gardes: 'Mes itinéraires', ranger: 'Enregistrer' };

    /* Tout le bloc est refait à chaque changement. leger : une précision arrivée après coup (un nom, l'analyse) ; le récit garde
       sa place, et s'il défile sous le doigt, on attend qu'il s'arrête. */
    function rendre(app, leger) {
      if (!ouvert || app.active !== q) return;
      if (leger && (doigt || Date.now() < defile)) { if (!enRetard) { enRetard = true; setTimeout(() => { enRetard = false; rendre(app, true); }, 500); } return; }
      if (ui.contains(document.activeElement) && document.activeElement.matches('input') && leger) return;   // on est en train de taper
      const recit0 = ui.querySelector('.it-recit'), x0 = recit0 ? recit0.scrollLeft : 0, feuille0 = ui.querySelector('.it-feuille'), y0 = feuille0 && leger ? feuille0.scrollTop : 0, w = demande();
      let h;
      if (w) h = blocQuestion(app);
      else if (plie()) h = blocTete(app).replace(/<div class="it-regles">[\s\S]*$/, '');
      else h = blocTete(app) + (vue === 'trajet' ? (d ? `<div class="it-profil">${profil(d, 320, 66)}</div><div class="it-recit">${blocRecit(app)}</div>` : '<div class="it-vide"></div>')
        : `<div class="it-feuille"><div class="it-ft"><b>${TITRES[vue]}</b><button class="it-ic" data-a="vue" data-v="${vue === 'gardes' || vue === 'ranger' ? 'plus' : 'trajet'}" aria-label="Fermer">×</button></div>${vue === 'quand' ? blocQuand(app) : vue === 'mode' ? blocMode() : vue === 'plus' ? blocPlus() : vue === 'gardes' ? blocGardes(app) : vue === 'ranger' ? blocRanger(app) : ''}</div>`);
      ui.innerHTML = (w ? '' : `<button class="it-poignee" data-a="plier" aria-expanded="${!plie()}" aria-label="${reduit ? 'Ouvrir le trajet' : 'Réduire, pour voir la carte'}"></button>`) + h;
      if (!w && vue === 'savoir' && !plie()) { ui.querySelector('.it-feuille').append(bilan); if (!bilan.innerHTML.trim()) bilan.innerHTML = '<p class="petit">Lecture en cours…</p>'; }
      if (y0) ui.querySelector('.it-feuille').scrollTop = y0;
      suivi = !w && d && vue === 'trajet' && !plie() ? lier(app, ui.querySelector('.it-profil svg'), ui.querySelector('.it-lu'), 52) : null;
      const recit = ui.querySelector('.it-recit');
      if (recit) {
        recit.scrollLeft = x0; defile = Date.now() + 120;
        // Faire défiler le récit mène la carte au moment qui vient sous les yeux.
        let t = null; recit.addEventListener('scroll', () => { if (Date.now() < defile && !doigt) return; clearTimeout(t); defile = Date.now() + 260; t = setTimeout(() => { if (doigt) return; const k = carteAuCentre(recit); if (k !== carteVue || !suite) allerA(app, k, true); }, 160); }, { passive: true });
        recit.addEventListener('touchstart', () => { doigt = true; }, { passive: true });
        for (const e of ['touchend', 'touchcancel']) recit.addEventListener(e, () => { doigt = false; clearTimeout(t); t = setTimeout(() => { const k = carteAuCentre(recit); if (k !== carteVue) allerA(app, k, true); }, 260); }, { passive: true });
      }
      ui.querySelectorAll('.it-dep, .it-arr').forEach(i => { i.onchange = () => { if (!i.value) return; const [a, b] = i.value.split(':').map(Number), v = a * 60 + b; if (i.classList.contains('it-dep')) regler(app, v); else arriverA(app, v); }; });
      const f = ui.querySelector('.it-ranger'); if (f) f.onsubmit = e => { e.preventDefault(); ranger(app, f.querySelector('.it-nom').value); };
      placerUi();
    }
    const nomTrajet = () => pts.length > 2 && S.distKm(pts[0], pts[pts.length - 1]) < 0.05 ? `Boucle depuis ${nomDe(0)}` : `${nomDe(0)} → ${nomDe(pts.length - 1)}`;
    const plie = () => reduit && ui.classList.contains('dock');   // réduit aux chiffres : au bas de la carte seulement
    const carteAuCentre = r => { const b = r.getBoundingClientRect(), m = b.left + b.width / 2; let k = 0, dm = Infinity; [...r.children].forEach((c, i) => { const x = c.getBoundingClientRect(), v = Math.abs(x.left + x.width / 2 - m); if (v < dm) { dm = v; k = i; } }); return r.scrollLeft < 12 ? 0 : k; };

    /* Un moment du récit est un géosignet : la carte se cadre sur lui et sur ce qui vient après, ce bout du tracé passe en or,
       le trait du profil s'y pose. L'orientation et l'inclinaison de la carte ne changent pas : on garde ses repères. */
    function allerA(app, k, doux) {
      if (!d || !d.moments[k]) return; carteVue = k;
      const m = d.moments[k], sv = d.moments[k + 1], bout = sv ? d.xy.slice(m.iS, sv.iS + 1) : []; suite = { ligne: bout.length > 1 ? bout : null, k };
      ui.querySelectorAll('.it-carte').forEach((c, i) => i === k ? c.setAttribute('aria-current', 'true') : c.removeAttribute('aria-current'));
      const r = ui.querySelector('.it-recit'), c = r && r.children[k];
      if (c && !doux) { defile = Date.now() + 700; if (r.scrollWidth > r.clientWidth + 4) r.scrollTo({ left: c.offsetLeft - (r.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' }); }
      if (suivi) { muet = true; suivi.montrer(m.s, true); muet = false; } else app.repereProfil(m.p, true);
      dessinerLigne(app);
      const zone = marges(app), [o, s, e, n] = emprise(bout.length > 1 ? bout.concat([m.p]) : [m.p]);
      app.map.fitBounds([[o, s], [e, n]], { padding: zone, pitch: app.map.getPitch(), bearing: app.map.getBearing(), maxZoom: surVelo() ? 15 : 15.6, duration: 1100 });
    }
    // Tout le trajet, et le récit à son début.
    function toutVoir(app) { suite = null; carteVue = 0; ui.querySelectorAll('.it-carte[aria-current]').forEach(c => c.removeAttribute('aria-current')); const r = ui.querySelector('.it-recit'); if (r) { defile = Date.now() + 700; r.scrollTo({ left: 0, behavior: 'smooth' }); } if (suivi) suivi.effacer(); app.repereProfil(null); dessinerLigne(app); cadrerTrace(app); }
    function marges(app) {
      const dock = ui.classList.contains('dock'), cv = app.map.getCanvas().getBoundingClientRect(), t = document.querySelector('.pilote.plein .p-tete'), bas = dock ? ui : document.querySelector('.reponse');
      if (document.body.classList.contains('couche') && dock) return { top: 34, bottom: 34, left: 34, right: 80 };   // téléphone couché : le bloc est à gauche, et le socle décale déjà la carte
      if (app.bureau) return dock ? { top: 110, bottom: Math.min(cv.height * 0.55, cv.bottom - ui.getBoundingClientRect().top + 30), left: 60, right: 90 } : app.marges({});
      const b = bas ? cv.bottom - bas.getBoundingClientRect().top + 26 : 90, h = (t ? t.getBoundingClientRect().bottom - cv.top : 90) + 26;
      return { top: h, bottom: Math.min(b, cv.height - h - 60), left: 40, right: 56 };
    }

    // Le bloc vit dans le panneau du thème, ou, en plein écran, au bas de la carte.
    function placerUi(force) {
      if (!ouvert) return; const dock = force || document.body.classList.contains('pleintheme'), corps = q._c;
      const avant = plie(); ui.classList.toggle('dock', !!dock); ui.classList.toggle('reduit', plie() && !demande());
      if (dock) { if (ui.parentNode !== document.body) document.body.append(ui); } else if (corps && ui.parentNode !== corps) corps.prepend(ui);
      if (avant !== plie() && appli) rendre(appli);
    }

    /* Les propositions : ce qui vaut le déplacement autour du départ (ou près du tracé, pour une étape), classé selon la carte :
       cols, sommets et refuges en montagne, plages et pointes sur la côte ; avec la distance et la différence d'altitude. */
    const PAR_PROFIL = { cote: { plage: 3, cap: 3.4, refuge: 1 }, mer: { cap: 3, plage: 2.6 }, montagne: { sommet: 3, col: 3.2, refuge: 3.6, lac: 3 }, ile: { sommet: 3, col: 2.6, refuge: 3, cap: 2.4, plage: 2.4, lac: 2.4, belvedere: 3 }, foret: { sommet: 2.4, col: 2.4, refuge: 2.4, belvedere: 2.4, lac: 2 }, balade: { sommet: 2.6, col: 2.6, refuge: 3, lac: 2.8, plage: 2.6, cap: 2.6, belvedere: 2.8 } };
    async function proposer(app) {
      const moi = ++tourIdees, w = demande(); idees = [];
      if (w === 'arrivee' || w === 'etape') {
        const velo = surVelo(), R = opts.portee || (velo ? 16 : 7), c = w === 'arrivee' ? pts[0] : null, ligne = c ? [c] : toutLeTrace(), [o, s, e, n] = emprise(ligne), my = (c ? R : 1.6) / 111.2, mx = my / Math.cos((s + n) / 2 * Math.PI / 180);
        const prefs = PAR_PROFIL[(app.cfg.recherche || {}).profil] || PAR_PROFIL.balade; let l = [];
        if ((e - o) < 0.8 && (n - s) < 0.6) try { l = await lireLieux([o - mx, s - my, e + mx, n + my]); } catch (err) { l = []; }
        if (moi !== tourIdees || app.active !== q || demande() !== w) return;
        const pas = Math.max(1, Math.floor(ligne.length / 200)), li = ligne.filter((_, i) => i % pas === 0);
        const note = l.filter(x => prefs[x.genre]).map(x => { const dk = Math.min(...li.map(p => S.distKm(p, x.ll))); return Object.assign({}, x, { km: dk, note: prefs[x.genre] + (6 - x.imp) * 0.7 - (c ? Math.abs(Math.log2((dk + 0.2) / (R * 0.4))) * 0.9 : dk * 0.8) }); }).filter(x => c ? x.km > (velo ? 1.5 : 0.5) && x.km < R : x.km > 0.13 && x.km < 1.6).sort((a, b) => b.note - a.note);
        // Pas plus de trois du même genre, et jamais deux fois le même nom.
        const nb = {}; for (const x of note) { if (idees.length >= 8) break; if ((nb[x.genre] = (nb[x.genre] || 0) + 1) > 3 || idees.some(y => nu(y.nom) === nu(x.nom))) continue; idees.push(x); }
        dessinerLigne(app); rendre(app, true);
        if (idees.length) try {
          const p = [c || li[0], ...idees.map(x => x.ll)], u = `${S.GEOPF}/altimetrie/1.0/calcul/alti/rest/elevation.json?resource=ign_rge_alti_wld&delimiter=%7C&zonly=true&lon=${p.map(v => v[0]).join('%7C')}&lat=${p.map(v => v[1]).join('%7C')}`;
          let r = await fetch(u).catch(() => null); if (!r || !r.ok) { await new Promise(f => setTimeout(f, 1300)); r = await fetch(u); }   // le service refuse parfois une demande : une seconde chance
          const z = (await r.json()).elevations;
          if (moi !== tourIdees || !c || !z || z.length !== p.length) return; idees.forEach((x, i) => { if (z[0] > -100 && z[i + 1] > -100) x.dz = z[i + 1] - z[0]; }); rendre(app, true);
        } catch (err) { /* sans l'altitude */ }
      } else dessinerLigne(app);
    }

    /* ---------- Ce que font les boutons ---------- */
    const mot = (app, t) => { app.occupe(true, t); setTimeout(() => app.occupe(false), 2200); };
    // Un lieu répond à la question en cours : il devient le départ, l'arrivée ou une étape.
    function repondreA(app, ll, nom) {
      const p = [+(+ll[0]).toFixed(6), +(+ll[1]).toFixed(6)], w = demande(); if (nom) noms.set(cleNom(p), nom);
      const seul = pts.length === 0; tourIdees++; idees = [];
      if (w === 'etape') { question = null; ed.inserer(p); return; }
      appliquer(app, pts.concat([p]), { type: 'ajouter', i: pts.length });
      if (seul) { const b = app.map.getBounds(); if (!b.contains(p) || app.map.getZoom() < 11) app.map.easeTo({ center: p, zoom: Math.max(app.map.getZoom(), surVelo() ? 12 : 13), duration: 900 }); proposer(app); }
    }
    const ouvrirQuestion = (app, w) => { question = w; reduit = false; idees = []; suite = null; app.sansBulle(); rendre(app); proposer(app); };
    const regler = (app, m) => { depart = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; garder(); retimer(app); };
    // « J'arrive vers » : on recule le départ de la durée ; en bus, elle change avec l'heure : on affine deux fois.
    async function arriverA(app, m) { for (let k = 0; k < (modes.includes('bus') ? 3 : 1); k++) { if (!d) return; const e = ((m - (depart + d.heures * 60)) % 1440 + 2160) % 1440 - 720; if (Math.abs(e) < 3) return; depart = ((Math.round((depart + e) / 5) * 5) % 1440 + 1440) % 1440; garder(); if (modes.includes('bus')) await calculer(app); else retimer(app); } }
    function changerModes(app, f) { memoriser(); const av = modes.slice(); modes = modes.map(f); modes.forEach((m, i) => { const libre = x => x === 'bus' ? 'sentier' : x; if (libre(m) !== libre(av[i])) brins[i] = null; }); courant = null; garder(); if (brins.some(b => !b)) { tour++; d = null; rendre(app); remplir(app); } else calculer(app); }
    function ranger(app, nom) {
      nom = (nom || '').trim().slice(0, 60); if (!nom || pts.length < 2) return;
      const g = { nom, pts: pts.map(p => p.slice()), brins: brins.map(l => l.map(p => p.slice())), pauses: pauses.slice(), modes: modes.slice(), noms: pts.map(p => noms.get(cleNom(p)) || ''), rythme, depart, km: d ? d.total : 0, dplus: d ? d.dplus : 0, date: new Date().toISOString().slice(0, 10) };
      const i = gardes.findIndex(x => x.nom === nom); if (i >= 0) gardes[i] = g; else gardes.push(g);
      courant = nom; rangerGardes(); vue = 'trajet'; if (document.activeElement) document.activeElement.blur(); rendre(app); mot(app, `« ${nom} » enregistré sur cet appareil`);
    }
    function ressortir(app, g) {
      memoriser(); pts = g.pts.map(p => p.slice()); brins = (g.brins || []).map(l => l && l.map(p => p.slice())); pauses = (g.pauses || []).slice(); modes = (g.modes || []).map(m => m === 'pied' ? (opts.reseau === 'velo' ? 'velo' : 'sentier') : m); (g.noms || []).forEach((n, i) => { if (n && pts[i]) noms.set(cleNom(pts[i]), n); }); remettre();
      if (g.depart >= 0) depart = g.depart; if (g.rythme) rythme = g.rythme; if (modes.length) mode = modes[0]; courant = g.nom; question = null; vue = 'trajet'; suite = null; carteVue = 0; garder(); dessinerLigne(app); aCadrer = true; calculer(app);
    }
    // Le lien : les points, leurs noms, les façons d'avancer et l'heure. Le chemin est recalculé à l'ouverture.
    function lien(app) {
      const v = { k: opts.cle || 'defaut', p: pts.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]), n: pts.map(p => noms.get(cleNom(p)) || ''), m: modes, z: pauses, h: depart }, u = new URL(app.lienVue()); u.searchParams.set('itin', btoa(unescape(encodeURIComponent(JSON.stringify(v)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')); return u.toString();
    }
    const FAIRE = {
      chercher: app => app.chercherLieu({ invite: { depart: 'D\'où pars-tu ?', arrivee: 'Où vas-tu ?' }[demande()] || 'Par où passer ?', choisir: r => repondreA(app, r.ll, r.nom) }),
      ici(app) { if (!navigator.geolocation) { mot(app, 'Position indisponible sur cet appareil'); return; } app.occupe(true, 'Recherche de ta position…'); navigator.geolocation.getCurrentPosition(p => { app.occupe(false); if (app.active === q && !pts.length) repondreA(app, [p.coords.longitude, p.coords.latitude]); }, () => mot(app, 'Position refusée ou introuvable'), { enableHighAccuracy: true, timeout: 12000 }); },
      maison: app => repondreA(app, app.cfg.maison.centre, app.cfg.maison.nom),
      idee: (app, b) => { const x = idees[+b.dataset.k]; if (x) repondreA(app, x.ll, x.nom); },
      ouvrir: (app, b) => ressortir(app, gardes[+b.dataset.k]),
      retirerg(app, b) { const g = gardes[+b.dataset.k]; if (!g || !confirm(`Retirer « ${g.nom} » de tes itinéraires ?`)) return; gardes.splice(+b.dataset.k, 1); if (courant === g.nom) courant = null; rangerGardes(); rendre(app); },
      fermerq: app => { question = null; idees = []; dessinerLigne(app); rendre(app); },
      cadrer: app => { if (reduit) { reduit = false; rendre(app); } toutVoir(app); },
      refaire: app => { panne = ''; calculer(app); },
      etape: app => question === 'etape' ? FAIRE.fermerq(app) : ouvrirQuestion(app, 'etape'),
      annuler: app => annuler(app),
      vue(app, b) { const v = b.dataset.v; vue = vue === v ? 'trajet' : v; reduit = false; rendre(app); if (vue === 'ranger') { const c = ui.querySelector('.it-nom'); c.focus(); c.select(); } },
      plier: app => { reduit = !reduit; rendre(app); if (!suite) cadrerTrace(app); },
      carte(app, b) { const k = +b.dataset.k; allerA(app, k); },
      regler(app, b) { const i = +b.dataset.k; if (!ed || !pts[i]) return; const z = marges(app), cv = app.map.getCanvas(); app.map.once('moveend', () => { if (app.active === q && ed) ed.ouvrir(i); }); app.map.easeTo({ center: pts[i], offset: [(z.left - z.right) / 2, app.bureau ? 0 : cv.clientHeight / 2 - z.bottom + 6], duration: 500 }); },
      maintenant(app) { const t = L() ? L().maintenant(F).minutes : new Date().getHours() * 60 + new Date().getMinutes(); jourBus = 0; regler(app, Math.ceil(t / 5) * 5); },
      decaler: (app, b) => regler(app, depart + +b.dataset.m),
      jour: (app, b) => { jourBus = +b.dataset.k; if (opts.analyse && pts.length > 1) calculer(app); else retimer(app); },   // l'analyse peut dépendre du jour : soleil, marée, vent
      mode(app, b) { mode = b.dataset.v; vue = 'trajet'; if (!modes.length) { garder(); rendre(app); return; } changerModes(app, () => mode); },
      rythme: (app, b) => { rythme = +b.dataset.v; garder(); if (pts.length > 1) calculer(app); else rendre(app); },
      boucle: app => { if (pts.length < 2) return; vue = 'trajet'; if (S.distKm(pts[0], pts[pts.length - 1]) < 0.05) { mot(app, 'Le trajet revient déjà au départ'); rendre(app); return; } aCadrer = true; appliquer(app, pts.concat([pts[0].slice()]), { type: 'ajouter', i: pts.length }); },
      inverser: app => { vue = 'trajet'; suite = null; carteVue = 0; inverser(app); },
      envoyer: app => { app.partager(lien(app), nomTrajet(), 'Ce trajet'); },
      survol: app => { if (!d) return; vue = 'trajet'; reduit = true; rendre(app); app.survol.lancer(); }, gpx: () => gpx(), fiche: app => imprimer(app),
      garder: app => { gardeTrace = !gardeTrace; garder(); rendre(app); },
      effacer: app => { memoriser(); tour++; tourBrins++; pts = []; brins = []; pauses = []; modes = []; courant = null; d = null; suite = null; question = null; vue = 'trajet'; panne = ''; garder(); app.occupe(false); app.sansBulle(); calculer(app); }
    };
    ui.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !ui.contains(b) || !appli) return; e.stopPropagation(); const f = FAIRE[b.dataset.a]; if (f) f(appli, b); });
    ui.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.it-carte')) { e.preventDefault(); e.target.click(); } });

    const q = {
      // Le conseil du jour, montré tant que rien n'est tracé ; l'heure de départ proposée le suit.
      conseiller(texte, minutes) { conseil = texte || ''; if (!pts.length && minutes >= 0) depart = Math.round(minutes / 5) * 5 % 1440; },
      theme: opts.theme || 'Itinéraire', libelle: opts.libelle || 'Par où passer ?', aide: (opts.aide ? opts.aide + ' ' : '') +
        (opts.sentiers ? 'Le chemin est cherché par le calcul d\'itinéraire de l\'IGN sur les sentiers et les routes de la BD TOPO : un sentier absent de cette base n\'est pas suivi. ' + (opts.reseau === 'velo' ? '' : 'Le fond « Carte 25 » les montre le mieux. ') : '') +
        'Toucher la carte propose d\'y passer, de continuer jusque-là ou d\'en partir ; toucher le tracé y ajoute une étape ; un point se glisse, et sa bulle règle sa pause et la façon d\'avancer ensuite. Faire glisser le récit mène la carte de moment en moment : les étapes, les cols et les sommets croisés, le passage le plus raide, l\'arrivée. Les altitudes viennent du relevé de l\'IGN, les noms de la BD TOPO ; les heures supposent l\'allure affichée sous « Comment avances-tu ? », pauses comprises. L\'heure du coucher du soleil vaut pour un horizon plat : une crête fait venir l\'ombre plus tôt.' +
        (avecBus ? ' En bus, les horaires sont ceux que publient les réseaux, sans les retards : marche jusqu\'à l\'arrêt (ligne droite allongée d\'un tiers, à 4,5 km/h), attente, bus, une correspondance au besoin.' : ''),
      async ouvrir(app) {
        // Un départ déjà passé depuis un moment : c'est pour demain.
        if (jourBus === 0) { const t = new Date(), m = L() ? L().maintenant(F).minutes : t.getHours() * 60 + t.getMinutes(); if (m - depart > 180) jourBus = 1; }
        appli = app; majPastille(); ouvert = true; question = null; vue = 'trajet'; reduit = false; suite = null; carteVue = 0; idees = [];
        q._c = app.repondre(q.libelle, '');
        if (!veilleur) veilleur = new MutationObserver(() => placerUi()); veilleur.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        app.survol.proposer('trace', () => { if (!d) return null; const dd = d; return { pts: dd.xy.map((p, i) => [p[0], p[1], dd.z[i]]), suivre(i) { dd.repere = dd.xy[i]; dessinerLigne(app); }, fin() { dd.repere = dd.repereAnalyse || null; if (app.active === q) dessinerLigne(app); } }; });
        dessinerLigne(app);
        /* Retouche des points sur la carte (Socle.editeurPoints) : toucher le tracé insère une étape là où on l'a touché,
           toucher un point ouvre sa bulle (pause, façon d'avancer, déplacer, retirer), un point se fait glisser. */
        if (ed) ed.detacher();
        ed = S.editeurPoints(app, {
          points: 'trace-points', ligne: ['trace-bord', 'trace-marche'], pts: () => pts,
          segment(ll) { const pp = app.map.project(ll); let im = -1, dm = Infinity; brins.forEach((b, i) => { const l = d && d.etapes[i] && d.etapes[i].legs ? d.etapes[i].legs.flatMap(x => x.xy) : b || [pts[i], pts[i + 1]]; for (let k = 1; k < l.length; k++) { const A = app.map.project(l[k - 1]), B = app.map.project(l[k]), dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((pp.x - A.x) * dx + (pp.y - A.y) * dy) / L2)) : 0, dd = Math.hypot(A.x + t * dx - pp.x, A.y + t * dy - pp.y); if (dd < dm) { dm = dd; im = i; } } }); return im; },
          apercu: p => dessinerLigne(app, p),
          changer: (nv, quoi) => { appliquer(app, nv, quoi); },
          nom: i => app.propre(nomDe(i)),
          bulle(i) {
            const p = d && d.passages[i], milieu = i > 0 && i < pts.length - 1, m = modes[i];
            return `${p ? `<small>${i ? 'vers' : 'départ à'} ${heureMin(p.t)}${milieu && pauses[i] ? `, repart vers ${heureMin(p.t + pauses[i])}` : ''}</small>` : ''}${milieu ? `<span class="puces" style="margin-top:6px"><button class="b-pm" aria-label="Pause plus courte">−</button><button class="b-p" disabled>Pause ${pauses[i] ? dureeMin(pauses[i]) : 'aucune'}</button><button class="b-pp" aria-label="Pause plus longue">+</button></span>` : ''}${m && MODES.length > 1 ? `<span class="puces" style="margin-top:6px">${MODES.map(x => `<button class="b-m" data-m="${x}" aria-pressed="${x === m}">${NOMS_MODES[x][1].replace(/^./, y => y.toUpperCase())}</button>`).join('')}</span>` : ''}`;
          },
          brancher(el, i, rouvrir) {
            const pz = dv => { pauses[i] = Math.max(0, Math.min(600, (pauses[i] || 0) + dv)); garder(); retimer(app); if (!modes.includes('bus')) rouvrir(); else app.sansBulle(); };
            const m = el.querySelector('.b-pm'), p = el.querySelector('.b-pp'); if (m) m.onclick = e => { e.stopPropagation(); pz(-15); }; if (p) p.onclick = e => { e.stopPropagation(); pz(15); };
            el.querySelectorAll('.b-m').forEach(b => { b.onclick = e => { e.stopPropagation(); app.sansBulle(); if (modes[i] !== b.dataset.m) changerModes(app, (x, j) => j === i ? b.dataset.m : x); }; });
          }
        });
        app.map.on('mousemove', 'trace-bord', surTrace); app.map.on('mouseleave', 'trace-bord', horsTrace);
        rendre(app);
        // Un trajet reçu par un lien : son chemin se refait ici, et l'adresse redevient celle de la carte.
        if (aRefaire) { aRefaire = false; const u = new URL(location.href); u.searchParams.delete('itin'); history.replaceState(null, '', u); brins = brins.map(() => null); aCadrer = true; await remplir(app); return; }
        if (demande()) proposer(app);
        await calculer(app);
      },
      async toucher(app, ll) {
        const p = [+ll.lng.toFixed(6), +ll.lat.toFixed(6)], pp = app.map.project(ll), sous = (couche, r) => app.map.getLayer(couche) ? app.map.queryRenderedFeatures([[pp.x - r, pp.y - r], [pp.x + r, pp.y + r]], { layers: [couche] })[0] : null;
        if (!ed.enAttente()) {
          const f = sous('trace-idees', 13); if (f && demande()) { const x = idees[+f.properties.k]; if (x) { repondreA(app, x.ll, x.nom); return; } }
          const m = !demande() && !sous('trace-points', 12) && sous('trace-moments', 12); if (m) { if (vue !== 'trajet' || reduit) { vue = 'trajet'; reduit = false; rendre(app); } allerA(app, +m.properties.k); return; }
        }
        if (ed.toucher(app, ll)) return;
        if (demande()) { repondreA(app, p); return; }
        // Un tracé en ligne droite se dessine point après point : chaque toucher le prolonge.
        if (modes[modes.length - 1] === 'droit') { app.sansBulle(); appliquer(app, pts.concat([p]), { type: 'ajouter', i: pts.length }); return; }
        const el = app.bulle(ll, '<span class="puces bpts it-ou"><button class="b-ici">Passer par ici</button><button class="b-fin">Continuer jusqu\'ici</button><button class="b-deb">Partir d\'ici</button></span>'), on = (s, f) => { el.querySelector(s).onclick = e => { e.stopPropagation(); app.sansBulle(); f(); }; };
        on('.b-ici', () => ed.inserer(p)); on('.b-fin', () => appliquer(app, pts.concat([p]), { type: 'ajouter', i: pts.length })); on('.b-deb', () => { const n = pts.slice(); n[0] = p; appliquer(app, n, { type: 'deplacer', i: 0 }); });
      },
      // En plein écran, le bloc se pose lui-même au bas de la carte : le socle ne garde que l'en-tête.
      plein() { placerUi(true); return { curseur: false, boutons: [] }; },
      // Le tracé gardé reste dessiné sous les autres thèmes ; on revient ici pour le modifier ou l'effacer.
      fermer(app) { tour++; tourIdees++; suivi = null; suite = null; question = null; idees = []; ouvert = false; if (veilleur) veilleur.disconnect(); ui.remove(); if (ed) { ed.detacher(); ed = null; } app.map.off('mousemove', 'trace-bord', surTrace); app.map.off('mouseleave', 'trace-bord', horsTrace); app.survol.arreter(); app.survol.retirer('trace'); if (gardeTrace && pts.length > 1) { dessinerLigne(app); setTimeout(majPastille, 0); return; } oter(app); majPastille(); }
    };
    /* L'heure de départ ou une pause changée : sans bus, on décale les heures sans relire le relief ; avec du bus, tout
       se refait (les correspondances changent avec l'heure). */
    function retimer(app) {
      if (!d || modes.includes('bus') || opts.analyseHeure) { if (pts.length > 1) calculer(app); else rendre(app); return; }
      let t = depart;
      d.etapes.forEach((e, i) => { d.passages[i].t = t; d.passages[i].pause = i ? pauses[i] : 0; if (i) t += pauses[i]; e.t0 = t; t += e.min; });
      d.passages[d.passages.length - 1].t = t;
      for (let k = 0; k < d.temps.length; k++) d.temps[k] = (d.etapes[d.ie[k]].t0 + d.rel[k] - depart) / 60;
      d.heures = (t - depart) / 60; d.moments = placerMoments(app); dessinerLigne(app); rendre(app); if (bandeau) { bandeau._d = null; majBandeau(); }
    }
    q.relancer = app => { if (app.active === q) calculer(app); };
    // Une analyse peut proposer une heure de départ (la fenêtre de marée) : jour aaaa-mm-jj, minutes depuis minuit.
    q.partirA = (app, jour, minutes) => { const j0 = jourBus; jourBus = 0; const a = Date.parse(jourIso()); jourBus = Math.round((Date.parse(jour) - a) / 864e5) || 0; if (!Number.isFinite(jourBus)) jourBus = j0; vue = 'trajet'; regler(app, minutes); };
    return q;
  }
  S.trace = trace; S.traceOutils = { km, duree, ROSE, altitude };
})();
