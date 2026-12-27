/* Champignons : où chercher, a-t-il assez plu, quelle forêt ici. Commun aux cartes d'Annecy, de Gréolières, de Viroflay et de La baie, qui
   n'apportent que ce qui est propre à leur lieu : les espèces et leurs règles, les forêts, l'altitude de référence.

   const [chercher, pluie, foret] = Socle.champignons(app, {
     especes,                       règles par champignon, dans l'ordre de la liste (voir plus bas)
     foret: { url, bornes },        peuplements fournis avec la page, et leur emprise [ouest, sud, est, nord]
     alt: 1100,                     altitude à laquelle la météo du secteur est ramenée
     chenes: true, pin: '…',        les chênes comptés à part ; le nom des pins dans la légende
     chataigniers: true,            les châtaigneraies comptées à part
     types: ['chene', …],           les seuls types montrés dans la légende du thème Forêt (tous par défaut)
     acces: { url, m: 50 },         près des villes : seules les forêts publiques sont notées, hors enceintes militaires et à plus
                                    de m mètres des grandes routes (types domaniale, autre, militaire, et lignes « routes »)
     note: '…'                      ce que sont, ici, les peuplements de la BD Forêt
   });
     gros: { url }                  les gros arbres relevés au LiDAR HD (relais/gros_arbres.mjs), pour les espèces qui ont « gros »
   Règle d'une espèce : { gbif, nom, mois: [saison], alt: [bas, haut], temp: [moyenne favorable], pluie: mm utiles sur 14 jours,
   frais: 0 à 1 (préfère les versants frais), arbres: { type de peuplement: poids de 0 à 1 }, mot, gel: true (supporte le gel),
   gros: 0 à 1 (part de la note qui dépend d'un gros arbre à moins de 25 m) }. */
(function () {
'use strict';
const Socle = window.Socle;
// Vignettes : un dessin simple par espèce, qui en rappelle la silhouette et la couleur (ce n'est pas un guide d'identification).
const V = corps => `<svg viewBox="0 0 40 40" aria-hidden="true">${corps}</svg>`;
const DESSINS = {
  cepe: V('<rect x="15" y="19" width="10" height="16" rx="5" fill="#f1e6cf"/><path d="M5 21a15 13 0 0 1 30 0z" fill="#8a5a2b"/>'),
  girolle: V('<path d="M17 36l3-16 3 16z" fill="#f2b632"/><path d="M6 14c6-5 22-5 28 0-3 8-9 11-14 11S9 22 6 14z" fill="#f6c443"/><path d="M12 16l6 8M20 15v10M28 16l-6 8" stroke="#d99a1e" stroke-width="1.2"/>'),
  trompette: V('<path d="M17 36c0-10-8-16-11-24 6-4 22-4 28 0-3 8-11 14-11 24z" fill="#3b3a3f"/><ellipse cx="20" cy="12" rx="14" ry="4" fill="#57555c"/>'),
  mouton: V('<rect x="16" y="20" width="8" height="15" rx="4" fill="#f4ead8"/><path d="M5 20a15 11 0 0 1 30 0z" fill="#ecd9b0"/><path d="M9 20v4M13 20v5M17 20v4M23 20v4M27 20v5M31 20v4" stroke="#cdb685" stroke-width="1.6" stroke-linecap="round"/>'),
  tube: V('<path d="M19 36c0-7-1-12 1-17 2 5 1 10 1 17z" fill="#e0a92c"/><path d="M8 15c5-5 19-5 24 0-3 6-8 8-12 8s-9-2-12-8z" fill="#7a5a34"/><ellipse cx="20" cy="15" rx="4" ry="1.6" fill="#5e4326"/>'),
  lactaire: V('<rect x="16" y="20" width="8" height="15" rx="4" fill="#f0b07a"/><path d="M5 20a15 9 0 0 1 30 0z" fill="#e8823a"/><path d="M9 19a11 6 0 0 1 22 0M13 18a7 4 0 0 1 14 0" fill="none" stroke="#c9632a" stroke-width="1.3"/>'),
  morille: V('<rect x="16" y="24" width="8" height="12" rx="4" fill="#f1e6cf"/><path d="M20 4c7 0 10 9 9 16-1 5-17 5-18 0C10 13 13 4 20 4z" fill="#9a7a4a"/><path d="M16 9l3 3-3 3 3 3M22 8l3 3-3 3 3 3-2 3M19 12l3 3-3 3" fill="none" stroke="#5f4826" stroke-width="1.3"/>'),
  petitgris: V('<rect x="17" y="20" width="6" height="15" rx="3" fill="#ece8e1"/><path d="M6 21a14 11 0 0 1 28 0z" fill="#6f6e6c"/><path d="M12 20a8 7 0 0 1 16 0" fill="none" stroke="#4d4c4a" stroke-width="1.2"/>'),
  coulemelle: V('<rect x="18.5" y="14" width="3" height="22" rx="1.5" fill="#e9dcc3"/><rect x="16" y="20" width="8" height="2.4" rx="1.2" fill="#b89b72"/><path d="M4 15a16 8 0 0 1 32 0z" fill="#e2cfa8"/><circle cx="20" cy="9" r="2.6" fill="#8a6a43"/><circle cx="12" cy="12" r="1.2" fill="#8a6a43"/><circle cx="28" cy="12" r="1.2" fill="#8a6a43"/><circle cx="16" cy="10" r="1" fill="#8a6a43"/><circle cx="24.5" cy="10" r="1" fill="#8a6a43"/>'),
  cepenoir: V('<rect x="14" y="19" width="12" height="16" rx="6" fill="#d9c7a3"/><path d="M5 21a15 13 0 0 1 30 0z" fill="#3b2a1e"/>'),
  sanguin: V('<rect x="16" y="20" width="8" height="15" rx="4" fill="#e2a37c"/><path d="M5 20a15 9 0 0 1 30 0z" fill="#c9653f"/><path d="M9 19a11 6 0 0 1 22 0M13 18a7 4 0 0 1 14 0" fill="none" stroke="#8e2f2a" stroke-width="1.3"/><circle cx="26" cy="27" r="1.6" fill="#8e1f2a"/>'),
  cepeete: V('<rect x="14" y="19" width="12" height="16" rx="6" fill="#dcc29a"/><path d="M16 23h8M16 27h8M16 31h8M18 20v14M22 20v14" stroke="#c4a578" stroke-width=".9"/><path d="M5 21a15 13 0 0 1 30 0z" fill="#b98a55"/><path d="M12 17l4-3 3 3M21 13l4 3 4-1M17 20l3-2 4 2" fill="none" stroke="#e3c79b" stroke-width="1.2"/>'),
  langue: V('<path d="M12 4v32" stroke="#6b4e35" stroke-width="9"/><path d="M15 13c10-3 20 1 21 7 0 6-9 8-21 5z" fill="#a8322d"/><path d="M15 25c9 3 18 2 20.6-3" fill="none" stroke="#e9b7a0" stroke-width="2.4"/><path d="M19 16c5-1 10 0 13 3M19 19.500c4-.6 7 0 9 1.500" fill="none" stroke="#7c1f1f" stroke-width="1.2"/>'),
  pleurote: V('<path d="M8 4v32" stroke="#7a6248" stroke-width="8"/><path d="M12 12c8-6 20-4 23 2-4 5-14 5-23 2z" fill="#7d8794"/><path d="M12 16c7 3 16 3 23-2" fill="none" stroke="#eef0ec" stroke-width="2"/><path d="M12 23c7-5 17-3 19 2-4 5-12 5-19 2z" fill="#949da8"/><path d="M12 27c6 3 13 3 19-2" fill="none" stroke="#eef0ec" stroke-width="2"/>'),
  bai: V('<rect x="15" y="19" width="10" height="16" rx="5" fill="#d8b98a"/><path d="M5 21a15 12 0 0 1 30 0z" fill="#6b3a1f"/><path d="M8 21h24" stroke="#c9d06a" stroke-width="2"/>'),
  piedbleu: V('<rect x="16" y="19" width="8" height="16" rx="4" fill="#a99ad6"/><path d="M5 20a15 10 0 0 1 30 0z" fill="#8a78b8"/><path d="M11 20v3M16 20v4M20 20v4M24 20v4M29 20v3" stroke="#6b5a9a" stroke-width="1.2"/>')
};
Socle.champignons = function (app, cfg) {
  const { map } = app, CHAMPIGNONS = cfg.especes;
  // Les chênes à part (cfg.chenes) là où ils font le paysage ; ailleurs, la BD Forêt les range avec les autres feuillus.
  const LIB = Object.assign({ feuillus: 'feuillus', hetre: 'hêtre' }, cfg.chenes ? { chene: 'chêne' } : {}, cfg.chataigniers ? { chataignier: 'châtaignier' } : {}, { mixte_f: 'feuillus et conifères', mixte_c: 'conifères et feuillus', sapin: 'sapin ou épicéa', coniferes: 'conifères', pin: cfg.pin || 'pin', ouvert: cfg.ouvert || 'lande ou pelouse' });
  const TEINTE = { feuillus: '#7fb069', hetre: '#a7c957', chene: '#c2603f', chataignier: '#ecd06f', mixte_f: '#5fa8a0', mixte_c: '#3d8b8b', sapin: '#2f6690', coniferes: '#3a7ca5', pin: '#c9a227', ouvert: '#8d7b68' };
  const CODES = Object.keys(LIB);
  const petit = n => n.charAt(0).toLowerCase() + n.slice(1);   // « cèpe de Bordeaux » dans une phrase

  /* Forêts : celles du secteur sont fournies avec la page (cfg.foret : { url, bornes }), lues à part pour ne pas retarder
     l'ouverture ; plus loin, les peuplements de la vue sont lus auprès de l'IGN.
     Le fichier est compact (relais/foret_compacte.py) : une liste de types, et des contours en écarts d'un point à
     l'autre, au cent millième de degré. Même tracé que le GeoJSON d'origine, pour deux fois moins à télécharger. */
  const BORNES = cfg.foret.bornes; let foret = null, cleForet = null, foretPosee = null, promesse = null;
  const ligne = r => { const l = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; l.push([x / 1e5, y / 1e5]); } return l; };
  const decoder = d => d.f.map(([k, polys]) => ({ type: 'Feature', properties: { g: d.types[k][0], t: d.types[k][1] }, geometry: { type: 'MultiPolygon', coordinates: polys.map(p => p.map(r => { const l = ligne(r); l.push(l[0]); return l; })) } }));
  const locale = () => promesse || (promesse = fetch(cfg.foret.url).then(r => { if (!r.ok) throw new Error('forêts ' + r.status); return r.json(); }).then(d => ({ type: 'FeatureCollection', features: decoder(d) })).catch(e => { promesse = null; throw e; }));

  /* Où l'on peut cueillir (cfg.acces) : près d'une ville, la moitié des bois sont des parcs privés, des domaines fermés ou des
     camps, et les grandes routes passent en pleine forêt. Rien n'y est noté ; en touchant, la carte dit pourquoi. */
  const LARGEUR = cfg.acces ? cfg.acces.m || 50 : 0, MOTIFS = ['', 'hors des forêts publiques, il faut l\'accord du propriétaire', 'c\'est une enceinte militaire', `à moins de ${LARGEUR} m d'une grande route, les champignons retiennent les polluants`];
  let acces = null, promesseAcces = null;
  const lireAcces = () => !cfg.acces ? Promise.resolve(null) : promesseAcces || (promesseAcces = fetch(cfg.acces.url).then(r => { if (!r.ok) throw new Error('accès ' + r.status); return r.json(); }).then(d => (acces = { zones: decoder(d), routes: d.routes.map(ligne) })).catch(() => { promesseAcces = null; return null; }));
  const dansAnneau = (x, y, a) => { let r = false; for (let i = 0, j = a.length - 1; i < a.length; j = i++) if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) r = !r; return r; };
  // La forêt publique au point touché, et la règle qui s'y applique.
  const foretPublique = ll => {
    const f = acces && acces.zones.find(z => z.properties.g !== 'militaire' && z.geometry.coordinates.some(p => dansAnneau(ll.lng, ll.lat, p[0]) && !p.slice(1).some(t => dansAnneau(ll.lng, ll.lat, t))));
    return f ? ` <span class="fort">${app.propre(f.properties.t)}</span> : ${f.properties.g === 'domaniale' ? 'cueillette familiale tolérée, 5 litres par personne et par jour, sauf avis contraire affiché sur place' : 'le règlement est à vérifier sur place'}.` : '';
  };
  // Un code par maille : 0 on peut noter, 1 hors forêt publique, 2 enceinte militaire, 3 bord de grande route. Rien au-delà du secteur fourni.
  function exclusions(g, tracer, X, Y) {
    if (!acces) return null;
    const c = document.createElement('canvas'); c.width = g.w; c.height = g.h; const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.globalCompositeOperation = 'lighter';
    for (const z of acces.zones) { ctx.fillStyle = z.properties.g === 'militaire' ? '#00ff00' : '#ff0000'; tracer(ctx, z.geometry); ctx.fill('evenodd'); }
    ctx.strokeStyle = '#0000ff'; ctx.lineWidth = Math.max(1, 2 * LARGEUR / g.pas); ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath();
    for (const l of acces.routes) l.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.stroke();
    const px = ctx.getImageData(0, 0, g.w, g.h).data, ex = new Uint8Array(g.w * g.h), i0 = X(BORNES[0]), i1 = X(BORNES[2]), j0 = Y(BORNES[3]), j1 = Y(BORNES[1]);
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { if (i < i0 || i > i1 || j < j0 || j > j1) continue; const k = j * g.w + i; ex[k] = px[4 * k + 1] > 127 ? 2 : px[4 * k] < 128 ? 1 : px[4 * k + 2] > 127 ? 3 : 0; }
    return ex;
  }
  setTimeout(() => { locale().catch(() => { }); lireAcces(); }, 3000);   // d'avance, une fois la carte posée : le premier thème ouvert les trouve prêtes
  const groupe = pr => { const e = pr.essence || '', t = pr.tfv || ''; return /feuillus prépondérants/.test(t) ? 'mixte_f' : /conifères prépondérants/.test(t) ? 'mixte_c' : e === 'Hêtre' ? 'hetre' : cfg.chenes && /^Chênes décidus/.test(e) ? 'chene' : cfg.chataigniers && e === 'Châtaignier' ? 'chataignier' : e === 'Sapin, épicéa' ? 'sapin' : /^Pin/.test(e) ? 'pin' : e === 'Mixte' ? 'mixte_f' : /Conifères|Mélèze|Douglas/.test(e) ? 'coniferes' : /NC|NR/.test(e) || !e ? 'ouvert' : 'feuillus'; };
  const poserForet = () => { if (foret && foretPosee !== foret && map.getLayoutProperty('foret', 'visibility') !== 'none') { foretPosee = foret; map.getSource('foret').setData(foret); } };   // la carte ne découpe les contours que si le thème Forêt les montre
  async function foretDeLaVue() {
    const b = app.emprise(0.05), ct = map.getCenter(), M = 0.04;
    // Tant que le centre de la vue reste dans le secteur fourni avec la page, on s'en sert : la lecture à la volée
    // rapporte des dizaines de mégaoctets de contours détaillés, et c'est elle qui faisait attendre.
    if (ct.lng >= BORNES[0] + M && ct.lat >= BORNES[1] + M && ct.lng <= BORNES[2] - M && ct.lat <= BORNES[3] - M) {
      if (cleForet !== 'locale') { if (!foret) app.occupe(true, 'Lecture des forêts…'); try { foret = await locale(); cleForet = 'locale'; memo.cle = null; } finally { app.occupe(false); } }
      poserForet(); return;
    }
    const cle = b.map(v => v.toFixed(2)).join(); if (cle === cleForet) { poserForet(); return; }
    if (map.getZoom() < 11) { if (!foret) foret = await locale(); poserForet(); return; }   // trop large : on garde ce qui est chargé
    app.occupe(true, 'Lecture des forêts…');
    try {
      const r = await fetch(`${Socle.GEOPF}/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=LANDCOVER.FORESTINVENTORY.V2:formation_vegetale&OUTPUTFORMAT=application/json&SRSNAME=CRS:84&BBOX=${b.join(',')},CRS:84&COUNT=4000&PROPERTYNAME=essence,tfv,geom`);
      const j = await r.json(); j.features.forEach(f => { f.properties = { g: groupe(f.properties), t: f.properties.tfv }; });
      foret = j; cleForet = cle; memo.cle = null;
    } catch (e) { if (!foret) foret = await locale().catch(() => ({ type: 'FeatureCollection', features: [] })); }   // on garde les forêts déjà chargées
    app.occupe(false); poserForet();
  }
  map.addSource('foret', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'foret', type: 'fill', source: 'foret', layout: { visibility: 'none' }, paint: { 'fill-color': ['match', ['get', 'g'], ...CODES.flatMap(c => [c, TEINTE[c]]), '#888'], 'fill-opacity': 0.55 } }, 'analyses');

  /* Les gros arbres (cfg.gros) : hauteur et largeur de houppier relevées au LiDAR HD, arbre par arbre. Pour un champignon qui vit
     sur les vieux troncs, ils comptent à 25 m à la ronde, d'autant plus qu'ils sont gros ; de près, la carte les marque. */
  const RAYON = 25; let gros = null, promesseGros = null, grosActif = true;
  const ampleur = a => Math.min(1, (a.h * a.l - 450) / 150);   // hauteur × houppier : 500 m² pour les plus petits gardés, 600 et plus pour les plus gros
  const lireGros = () => !cfg.gros ? Promise.resolve(null) : promesseGros || (promesseGros = fetch(cfg.gros.url).then(r => { if (!r.ok) throw new Error('arbres ' + r.status); return r.json(); }).then(d => {
    const l = []; let x = 0, y = 0; for (let i = 0; i < d.a.length; i += 4) { x += d.a[i]; y += d.a[i + 1]; l.push({ lon: x / 1e5, lat: y / 1e5, h: d.a[i + 2], l: d.a[i + 3] }); }
    return (gros = l.sort((a, b) => ampleur(a) - ampleur(b)));   // les plus gros en dernier : ils sont peints par-dessus
  }).catch(() => { promesseGros = null; return null; }));
  // Une valeur par maille, de 0 (aucun gros arbre à moins de 25 m) à 1.
  function presGros(g, X, Y) {
    if (!gros) return null; if (memo.gros && memo.grosDe === g) return memo.gros;
    const c = document.createElement('canvas'); c.width = g.w; c.height = g.h; const ctx = c.getContext('2d', { willReadFrequently: true }), r = Math.max(0.8, RAYON / g.pas);
    for (const a of gros) { const x = X(a.lon), y = Y(a.lat); if (x < -r || y < -r || x > g.w + r || y > g.h + r) continue; ctx.fillStyle = `rgb(${Math.round(255 * ampleur(a))},0,0)`; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
    const px = ctx.getImageData(0, 0, g.w, g.h).data, v = new Float32Array(g.w * g.h); for (let k = 0; k < v.length; k++) v[k] = px[4 * k + 3] > 127 ? px[4 * k] / 255 : 0;
    memo.gros = v; memo.grosDe = g; return v;
  }
  const montrerGros = oui => {
    if (!oui || !gros) { app.retirer('gros'); return; }
    if (!map.getSource('gros')) map.addSource('gros', { type: 'geojson', data: { type: 'FeatureCollection', features: gros.map(a => ({ type: 'Feature', properties: { l: a.l }, geometry: { type: 'Point', coordinates: [a.lon, a.lat] } })) } });
    // Un anneau à la largeur vraie du houppier, dès que l'on voit les allées : au niveau 14, un point ; au niveau 18, l'arbre.
    const m = (z) => 2 ** z * 512 / (40075017 * Math.cos(map.getCenter().lat * Math.PI / 180));
    if (!map.getLayer('gros')) map.addLayer({ id: 'gros', type: 'circle', source: 'gros', minzoom: 14, paint: { 'circle-color': 'rgba(25,227,200,0.28)', 'circle-stroke-color': '#0b6b5f', 'circle-stroke-width': 1.4, 'circle-pitch-alignment': 'map',
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 14, 2.2, 15.5, ['max', 3, ['*', ['get', 'l'], m(15.5) / 2]], 19, ['*', ['get', 'l'], m(19) / 2]] } });
  };

  // ---------- Météo des 14 derniers jours, ramenée à l'altitude ----------
  const REF = { lat: map.getCenter().lat, lon: map.getCenter().lng, alt: cfg.alt }, ALT = cfg.alt.toLocaleString('fr-FR') + ' m';
  let passe = null, clePasse = null;
  async function meteoPassee() {
    // météo du secteur regardé (au dixième de degré), ramenée à une même altitude (cfg.alt)
    const ct = map.getCenter(), cle = ct.lat.toFixed(1) + ',' + ct.lng.toFixed(1);
    if (passe && cle === clePasse) return passe;
    REF.lat = +ct.lat.toFixed(1); REF.lon = +ct.lng.toFixed(1); clePasse = cle; passe = null;
    const j = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${REF.lat}&longitude=${REF.lon}&elevation=${REF.alt}&timezone=Europe%2FParis&past_days=14&forecast_days=1&daily=precipitation_sum,temperature_2m_mean,temperature_2m_min`);
    passe = resumer(j, REF.alt);
    return passe;
  }
  function resumer(j, alt) {
    if (!j || !j.daily) return null;
    const d = j.daily, n = d.time.length, som = (a, i0, i1) => a.slice(i0, i1).reduce((s, v) => s + (v || 0), 0);
    return { d, alt, pluie14: som(d.precipitation_sum, 0, n), pluie5: som(d.precipitation_sum, n - 5, n), pluieAv: som(d.precipitation_sum, Math.max(0, n - 14), n - 4),
      t7: som(d.temperature_2m_mean, n - 7, n) / 7, tmin3: Math.min(...d.temperature_2m_min.slice(n - 3).filter(v => v != null)) };
  }
  // Météo d'un point touché : la maille du modèle qui contient ce point, à l'altitude que le modèle lui donne.
  async function meteoAuPoint(ll) {
    const j = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${ll.lat.toFixed(3)}&longitude=${ll.lng.toFixed(3)}&timezone=Europe%2FParis&past_days=14&forecast_days=1&daily=precipitation_sum,temperature_2m_mean,temperature_2m_min`);
    return resumer(j, j && j.elevation != null ? Math.round(j.elevation) : null);
  }
  const tempA = (p, alt) => p.t7 - 6.5 * (alt - REF.alt) / 1000;   // gradient moyen de 6,5 °C par 1 000 m

  // ---------- Grille : altitude, pente, exposition et type de forêt par maille ----------
  const memo = {};
  async function terrain() {
    await foretDeLaVue(); await lireAcces();
    const b = app.emprise(0), cle = b.map(v => v.toFixed(4)).join();
    if (memo.cle === cle) return memo;
    app.occupe(true, 'Lecture du relief…'); const g = await app.grille(b, 420); const a = app.pentes(g);
    // Les polygones de forêt sont dessinés dans une image aux dimensions de la grille : un code de couleur par type.
    const c = document.createElement('canvas'); c.width = g.w; c.height = g.h; const ctx = c.getContext('2d', { willReadFrequently: true });
    const X = lon => (app.versMerc(lon, 0)[0] - g.x0) / (g.x1 - g.x0) * g.w, Y = lat => (g.y1 - app.versMerc(0, lat)[1]) / (g.y1 - g.y0) * g.h;
    const tracer = (ctx, geo) => { ctx.beginPath(); for (const poly of (geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates)) for (const an of poly) { an.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.closePath(); } };
    for (const f of foret.features) { ctx.fillStyle = `rgb(${(CODES.indexOf(f.properties.g) + 1) * 20},0,0)`; tracer(ctx, f.geometry); ctx.fill('evenodd'); }
    const px = ctx.getImageData(0, 0, g.w, g.h).data, type = new Uint8Array(g.w * g.h);
    for (let k = 0; k < type.length; k++) type[k] = Math.round(px[4 * k] / 20);
    // Position dans le relief : un point plus bas que ses alentours (creux, bas de pente) garde mieux l'humidité.
    const creux = new Float32Array(g.w * g.h), D = Math.max(3, Math.round(60 / g.pas));
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i, z = g.z[k]; let som = 0, n = 0;
      for (const [di, dj] of [[D, 0], [-D, 0], [0, D], [0, -D]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= g.w || jj >= g.h) continue; const v = g.z[jj * g.w + ii]; if (v === v) { som += v; n++; } }
      creux[k] = (z === z && n) ? Math.max(0, Math.min(1, 0.5 + (som / n - z) / 30)) : 0.5;
    }
    Object.assign(memo, { cle, g, a, type, creux, exclu: exclusions(g, tracer, X, Y), X, Y }); app.occupe(false); return memo;
  }

  // ---------- 1. Où chercher tel champignon ----------
  let choisi = cfg.choisi || Object.keys(CHAMPIGNONS)[0], obsActif = false, sentActif = false;
  const seuils = {}, obs = { cle: '', liste: null };
  const masquesNotes = new Set(), masquesForet = new Set();   // niveaux masqués, gardés d'une ouverture à l'autre
  const q1 = {
    // Pour la page d'entrée (socle/entree.js) : les espèces en saison, le temps des quatorze derniers jours, et l'espèce à montrer en ouvrant.
    especes: CHAMPIGNONS, meteo: () => meteoPassee(), altitude: () => REF.alt, prendre(k) { if (CHAMPIGNONS[k]) choisi = k; },
    theme: 'Champignons', libelle: 'Où chercher ?',
    aide: 'Les classes sont relatives à chaque espèce : le « meilleur » est le dixième le plus favorable de la forêt regardée en vue d\'ensemble, avec un plancher qui évite d\'annoncer un meilleur quand rien n\'est vraiment favorable. C\'est un potentiel d\'habitat, pas une garantie de cueillette. Les observations viennent de la base ouverte GBIF (iNaturalist, inventaires) : peu nombreuses, concentrées près des chemins, et les bons coins sont rarement partagés. Les sentiers sont ceux de la BD TOPO de l\'IGN. Pour le champignon choisi, chaque maille reçoit une note : le type de forêt qui lui convient, multiplié par l\'altitude où la température de la semaine lui va, et par la fraîcheur du versant (nord et est favorisés, davantage par temps sec). Les préférences de chaque espèce sont des règles de cueilleur simplifiées, pas des mesures : la carte désigne des secteurs plausibles, pas des coins sûrs. Les dessins rappellent une silhouette, ils ne servent pas à identifier un champignon.',
    async ouvrir(app) {
      const c = app.repondre(q1.libelle, `<div class="vignettes esp">${Object.entries(CHAMPIGNONS).map(([k, v]) => `<button data-k="${k}" aria-pressed="${k === choisi}">${DESSINS[k]}<span>${v.nom}</span></button>`).join('')}</div>
        <p class="mot"></p><p class="etat"></p>
        <div class="legende"></div>
        <div class="puces" style="margin-top:6px"><button class="bobs" aria-pressed="false" title="Les trouvailles publiées de cette espèce (base GBIF) : des points datés sur la carte">Trouvailles signalées</button> ${cfg.gros ? '<button class="bgros" aria-pressed="false" hidden title="Les plus gros arbres relevés par le LiDAR : hauts, et larges de houppier">Gros arbres</button>' : ''}<button class="bsent" aria-pressed="false" title="Les sentiers, et en turquoise ceux qui longent une zone « meilleur »">Sentiers</button></div>
        <p class="obs petit2"></p><p class="sent petit2"></p>
        <p class="petit">Note de chaque maille : type de forêt × altitude où la température de la semaine convient × fraîcheur du versant × creux du relief. Les classes sont relatives à l'espèce : « le meilleur » est le dixième le plus favorable de la forêt regardée, « très bon » les deux dixièmes suivants. C'est un potentiel d'habitat, pas une garantie de cueillette. Touche les niveaux de la légende pour n'en garder qu'un : il ressort alors en teinte vive.${cfg.acces ? ` Seules les forêts publiques sont notées, hors enceintes militaires et à plus de ${LARGEUR} m des grandes routes.` : ''}</p>`);
      /* Classes relatives : chaque espèce est classée par rapport à elle-même. Le « meilleur » est le dixième le plus
         favorable de la forêt regardée, le « très bon » les deux dixièmes suivants. Un plancher absolu évite d'annoncer un
         « meilleur » quand rien n'est vraiment favorable. Les seuils sont pris sur une vue d'ensemble et gardés en zoomant. */
      const COUL = { p: [59, 47, 99, 150], b: [181, 68, 110, 195], t: [244, 162, 97, 220], m: [255, 243, 176, 238] };
      const VIF = { p: [124, 92, 214, 255], b: [222, 52, 118, 255], t: [255, 140, 36, 255], m: [255, 226, 64, 255] };
      const classe = v => { const S = seuils[choisi]; return v < 0.05 || !S ? null : v >= S.m ? 'm' : v >= S.t ? 't' : v >= S.b ? 'b' : 'p'; };
      const peindreNotes = (eclat) => {
        const g = memo.g, notes = memo.notes; if (!g || !notes || app.active !== q1) return;
        const visibles = ['p', 'b', 't', 'm'].filter(k => !masques.has(k)), seul = visibles.length === 1 ? visibles[0] : null, w = g.w, h = g.h;
        const cl = new Array(w * h); for (let k = 0; k < cl.length; k++) cl[k] = classe(notes[k]);
        memo.classes = cl;
        app.poser('note', g, app.peindre(g, k => {
          const c0 = cl[k];
          if (!seul) return c0 && !masques.has(c0) ? COUL[c0] : null;
          // Une seule classe gardée : teinte vive et pleine, contour sombre, fond de carte assombri autour.
          if (c0 !== seul) return [12, 18, 30, 125];
          const i = k % w, j = (k - i) / w;
          if ((i > 0 && cl[k - 1] !== seul) || (i < w - 1 && cl[k + 1] !== seul) || (j > 0 && cl[k - w] !== seul) || (j < h - 1 && cl[k + w] !== seul)) return [22, 16, 28, 255];
          return VIF[seul];
        }));
        // Repères sur les petites zones, qui disparaissent en vue large : un anneau au centre de chaque pavé peu rempli.
        const fc = { type: 'FeatureCollection', features: [] };
        if (seul) {
          const B = 28, nbx = Math.ceil(w / B), nby = Math.ceil(h / B), cpt = new Int32Array(nbx * nby), sx = new Float64Array(nbx * nby), sy = new Float64Array(nbx * nby);
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (cl[j * w + i] === seul) { const b = Math.floor(j / B) * nbx + Math.floor(i / B); cpt[b]++; sx[b] += i; sy[b] += j; }
          const petit = B * B * 0.04;
          for (let bj = 0; bj < nby && fc.features.length < 30; bj++) for (let bi = 0; bi < nbx; bi++) {
            const b = bj * nbx + bi; if (!cpt[b] || cpt[b] >= petit) continue;
            let seule = true; for (let dj = -1; dj <= 1 && seule; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const ii = bi + di, jj = bj + dj; if (ii >= 0 && jj >= 0 && ii < nbx && jj < nby && cpt[jj * nbx + ii] >= petit) { seule = false; break; } }
            if (seule) fc.features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: app.versGeo(g.x0 + (sx[b] / cpt[b] + 0.5) / w * (g.x1 - g.x0), g.y1 - (sy[b] / cpt[b] + 0.5) / h * (g.y1 - g.y0)) } });
          }
        }
        if (map.getSource('reperes')) map.getSource('reperes').setData(fc);
        else { map.addSource('reperes', { type: 'geojson', data: fc }); map.addLayer({ id: 'reperes', type: 'circle', source: 'reperes', maxzoom: 13.6, paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } }); }
        // Un bref éclat au moment où l'on change le filtre, sans clignotement ensuite.
        if (eclat && map.getLayer('note')) { map.setPaintProperty('note', 'raster-opacity-transition', { duration: 0 }); map.setPaintProperty('note', 'raster-opacity', 0.25); setTimeout(() => { if (map.getLayer('note')) { map.setPaintProperty('note', 'raster-opacity-transition', { duration: 550 }); map.setPaintProperty('note', 'raster-opacity', 1); } }, 70); }
        if (obsActif) verifier();
      };
      const masques = app.legende(c, [{ cle: 'p', couleur: '#3b2f63', texte: 'possible' }, { cle: 'b', couleur: '#b5446e', texte: 'bon' }, { cle: 't', couleur: '#f4a261', texte: 'très bon' }, { cle: 'm', couleur: '#fff3b0', texte: 'le meilleur' }], () => peindreNotes(true), masquesNotes);
      // Observations réelles (GBIF) : des points datés, et un contrôle du modèle.
      const verifier = () => {
        const cible = c.querySelector('.obs'), g = memo.g, cl = memo.classes; if (!cible || !g || !cl) return;
        if (!obs.liste) { cible.textContent = 'Lecture des observations…'; return; }
        const nf = (obs.floues || []).length, reste = obs.total - obs.liste.length - nf;
        const flou = (nf ? ` ; ${nf} autre${nf > 1 ? 's' : ''} en cercle pâle, placée${nf > 1 ? 's' : ''} à plusieurs kilomètres près (souvent floutées exprès)` : '') + (reste > 0 ? ` ; ${reste} trop imprécise${reste > 1 ? 's' : ''} pour être montrée${reste > 1 ? 's' : ''}` : '');
        if (!obs.liste.length) { cible.innerHTML = nf ? `Aucune trouvaille localisée précisément dans cette vue${flou}.` : obs.autour ? `<span class="fort">Aucune trouvaille publiée dans cette vue.</span> Il y en a ${obs.autour} aux alentours : dézoome pour les voir. Peu de gens publient leurs coins.` : 'Aucune trouvaille publiée de cette espèce ici ni aux alentours. Peu de gens publient leurs coins : cela ne dit rien de sa présence.'; return; }
        let dans = 0, haut = 0, surf = 0, surfHaut = 0;
        for (const o of obs.liste) { const k = app.indice(g, o.lon, o.lat); if (k < 0) continue; dans++; if (cl[k] === 'm' || cl[k] === 't') haut++; }
        for (let k = 0; k < cl.length; k++) if (cl[k]) { surf++; if (cl[k] === 'm' || cl[k] === 't') surfHaut++; }
        cible.innerHTML = `<span class="fort">${obs.liste.length} trouvaille${obs.liste.length > 1 ? 's' : ''}</span> localisée${obs.liste.length > 1 ? 's' : ''} précisément dans cette vue (points blancs cerclés)${flou}${dans ? ` : ${haut} sur ${dans} tombent en « meilleur » ou « très bon », des classes qui couvrent ${surf ? Math.round(100 * surfHaut / surf) : 0} % de la forêt notée` : ''}. Peu de points, souvent pris au bord des chemins : c'est un indice, pas une preuve.`;
      };
      const chargerObs = async () => {
        if (!obsActif) { app.retirer('obs-nombre', 'obs-groupes', 'obs-mois', 'obs'); c.querySelector('.obs').textContent = ''; return; }
        const b = app.emprise(0.1), cle = choisi + b.map(v => v.toFixed(2)).join();
        if (obs.cle !== cle) {
          obs.cle = cle; obs.liste = null; verifier();
          try {
            const r = await fetch(`https://api.gbif.org/v1/occurrence/search?hasCoordinate=true&hasGeospatialIssue=false&limit=300&taxonKey=${CHAMPIGNONS[choisi].gbif}&decimalLatitude=${b[1].toFixed(3)},${b[3].toFixed(3)}&decimalLongitude=${b[0].toFixed(3)},${b[2].toFixed(3)}`);
            const j = await r.json(); if (obs.cle !== cle) return;
            obs.total = j.count || 0; const lire = o => ({ lon: o.decimalLongitude, lat: o.decimalLatitude, mois: o.month, an: o.year, flou: o.coordinateUncertaintyInMeters > 1000 ? Math.round(o.coordinateUncertaintyInMeters / 1000) : 0 });
            obs.liste = (j.results || []).filter(o => !(o.coordinateUncertaintyInMeters > 1000)).map(lire);
            // Les trouvailles localisées à plus d'un kilomètre près (souvent floutées exprès) : montrées à part, en cercles pâles, jusqu'à 10 km de flou.
            obs.floues = (j.results || []).filter(o => o.coordinateUncertaintyInMeters > 1000 && o.coordinateUncertaintyInMeters <= 10000).map(lire);
            // Rien dans la vue : y en a-t-il aux alentours (une vue sept fois plus large) ?
            obs.autour = 0;
            if (!obs.liste.length && !obs.floues.length) { try { const g = app.emprise(3), a = await (await fetch(`https://api.gbif.org/v1/occurrence/search?hasCoordinate=true&hasGeospatialIssue=false&limit=0&taxonKey=${CHAMPIGNONS[choisi].gbif}&decimalLatitude=${g[1].toFixed(3)},${g[3].toFixed(3)}&decimalLongitude=${g[0].toFixed(3)},${g[2].toFixed(3)}`)).json(); if (obs.cle !== cle) return; obs.autour = a.count || 0; } catch (e) { obs.autour = 0; } }
          } catch (e) { obs.liste = null; obs.cle = ''; c.querySelector('.obs').textContent = 'Les observations n\'ont pas pu être lues (la base GBIF ne répond pas).'; return; }
        }
        if (app.active !== q1 || !obsActif) return;
        // En plein écran, le texte du panneau ne se voit pas : un mot bref dit ce que la carte vient de poser (ou de ne pas trouver).
        if (obs.dit !== obs.cle) { obs.dit = obs.cle; const n = obs.liste.length, nf = (obs.floues || []).length; app.occupe(true, n || nf ? `${n + nf} trouvaille${n + nf > 1 ? 's' : ''} dans cette vue${nf ? ` (${nf} à plusieurs km près)` : ''}` : obs.autour ? `Aucune trouvaille ici, ${obs.autour} aux alentours : dézoome` : 'Aucune trouvaille publiée ici'); setTimeout(() => app.occupe(false), 2600); }
        const MOIS = ['', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
        const fc = { type: 'FeatureCollection', features: obs.liste.concat(obs.floues || []).map(o => ({ type: 'Feature', properties: { flou: o.flou ? 1 : 0, t: (MOIS[o.mois] || '') + (o.an ? ' ' + o.an : '') + (o.flou ? ` · à ${o.flou} km près` : '') }, geometry: { type: 'Point', coordinates: [o.lon, o.lat] } })) };
        if (map.getSource('obs')) map.getSource('obs').setData(fc);
        // De loin, les trouvailles voisines se regroupent en une pastille qui porte leur nombre.
        else { map.addSource('obs', { type: 'geojson', data: fc, cluster: true, clusterRadius: 34, clusterMaxZoom: 10 }); }
        if (!map.getLayer('obs')) {
          // Précise : un point blanc bien cerclé, qui ressort sur toutes les teintes de la carte. Floue : un grand cercle pâle.
          map.addLayer({ id: 'obs-groupes', type: 'circle', source: 'obs', filter: ['has', 'point_count'], paint: { 'circle-radius': ['step', ['get', 'point_count'], 12, 5, 15, 20, 19], 'circle-color': '#ffffff', 'circle-stroke-color': '#10192a', 'circle-stroke-width': 2.5 } });
          map.addLayer({ id: 'obs-nombre', type: 'symbol', source: 'obs', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12.5, 'text-allow-overlap': true }, paint: { 'text-color': '#10192a' } });
          map.addLayer({ id: 'obs', type: 'circle', source: 'obs', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['case', ['==', ['get', 'flou'], 1], 13, 7.5], 'circle-color': ['case', ['==', ['get', 'flou'], 1], 'rgba(255,255,255,0.22)', '#ffffff'], 'circle-stroke-color': ['case', ['==', ['get', 'flou'], 1], '#ffffff', '#10192a'], 'circle-stroke-width': ['case', ['==', ['get', 'flou'], 1], 1.5, 3] } });
          map.addLayer({ id: 'obs-mois', type: 'symbol', source: 'obs', filter: ['!', ['has', 'point_count']], minzoom: 10.5, layout: { 'text-field': ['get', 't'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top' }, paint: { 'text-color': '#10192a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
        }
        verifier();
      };
      /* Sentiers et chemins, et tronçons qui passent à moins de 100 m d'une zone « meilleur ». De près (niveau 15 et plus), ceux
         de la BD TOPO, qui dit lesquels sont privés ; de plus loin (dès le niveau 13), ceux du Plan IGN, sans ce détail. */
      const chargerSentiers = () => {
        const cible = c.querySelector('.sent');
        if (!sentActif) { app.retirer('sentiers-bons', 'sentiers', 'sentiers-bord', 'sentiers-loin', 'sentiers-loin-bord'); if (map.getSource('sentiers-bons')) map.removeSource('sentiers-bons'); cible.textContent = ''; return; }
        const filtre = ['in', ['get', 'nature'], ['literal', ['Sentier', 'Chemin']]], filtreLoin = ['in', ['get', 'symbo'], ['literal', ['SENTIER', 'CHEMIN']]];
        if (!map.getLayer('sentiers')) {
          map.addSource('sentiers-bons', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
          map.addLayer({ id: 'sentiers-bons', type: 'line', source: 'sentiers-bons', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#19e3c8', 'line-width': 9, 'line-opacity': 0.9 } });
          if (map.getSource('plan_ign')) {
            map.addLayer({ id: 'sentiers-loin-bord', type: 'line', source: 'plan_ign', 'source-layer': 'routier_chemin', minzoom: 13, maxzoom: 15, filter: filtreLoin, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 2.6, 15, 4.5], 'line-opacity': 0.9 } });
            map.addLayer({ id: 'sentiers-loin', type: 'line', source: 'plan_ign', 'source-layer': 'routier_chemin', minzoom: 13, maxzoom: 15, filter: filtreLoin, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#10192a', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.2, 15, 2], 'line-dasharray': ['literal', [2, 1.5]] } });
          }
          map.addLayer({ id: 'sentiers-bord', type: 'line', source: 'bdtopo', 'source-layer': 'troncon_de_route', minzoom: 15, filter: filtre, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 4.5, 'line-opacity': 0.9 } });
          map.addLayer({ id: 'sentiers', type: 'line', source: 'bdtopo', 'source-layer': 'troncon_de_route', minzoom: 15, filter: filtre, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['==', ['get', 'prive'], true], '#b3261e', '#10192a'], 'line-width': 2, 'line-dasharray': ['literal', [2, 1.5]] } });
        }
        const pres15 = map.getZoom() >= 15, loin = !pres15 && !!map.getLayer('sentiers-loin');
        if (map.getZoom() < 13 || (!pres15 && !loin)) { cible.textContent = 'Approche-toi un peu : les sentiers s\'affichent à partir de l\'échelle d\'un vallon (niveau 13).'; map.getSource('sentiers-bons').setData({ type: 'FeatureCollection', features: [] }); return; }
        const g = memo.g, cl = memo.classes; if (!g || !cl) return;
        const r = Math.max(1, Math.round(100 / g.pas)), pas = Math.max(1, Math.round(r / 6));
        const pres = (lon, lat) => { const k = app.indice(g, lon, lat); if (k < 0) return false; const i0 = k % g.w, j0 = (k - i0) / g.w; for (let dj = -r; dj <= r; dj += pas) for (let di = -r; di <= r; di += pas) { if (di * di + dj * dj > r * r) continue; const i = i0 + di, j = j0 + dj; if (i >= 0 && j >= 0 && i < g.w && j < g.h && cl[j * g.w + i] === 'm') return true; } return false; };
        const bons = [], vus = new Set(); let nb = 0, km = 0;
        for (const f of (pres15 ? map.querySourceFeatures('bdtopo', { sourceLayer: 'troncon_de_route', filter: filtre }) : map.querySourceFeatures('plan_ign', { sourceLayer: 'routier_chemin', filter: filtreLoin }))) {
          const id = (f.properties.cleabs || f.properties.symbo) + '|' + JSON.stringify(f.geometry.coordinates[0]).slice(0, 40); if (vus.has(id)) continue; vus.add(id);
          for (const ligne of (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)) for (let n = 1; n < ligne.length; n++) {
            const a = ligne[n - 1], b = ligne[n]; if (pres((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { bons.push([a, b]); km += app.distKm(a, b); }
          }
          nb++;
        }
        map.getSource('sentiers-bons').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: bons } });
        cible.innerHTML = nb ? `<span class="fort">Surlignés en turquoise</span> : ${km >= 0.05 ? `<span class="fort">${km.toFixed(1).replace('.', ',')} km</span> de sentiers` : 'aucun sentier'} à moins de 100 m d'une zone « meilleur » — par où passer pour longer les bons coins. En pointillé, les sentiers et chemins de l'IGN${pres15 ? ' (en rouge : signalés privés)' : ' (de plus près, les chemins privés passent en rouge)'}. Un chemin de la carte peut avoir disparu ou traverser une propriété.` : 'Aucun sentier de l\'IGN dans cette vue.';
      };
      let p = await meteoPassee();
      const dessiner = async () => {
        if (CHAMPIGNONS[choisi].gros) await lireGros();
        const { g, a, type } = await terrain(); if (app.active !== q1) return;
        p = await meteoPassee();
        const ch = CHAMPIGNONS[choisi], mois = new Date().getMonth() + 1, sec = p ? p.pluie14 < ch.pluie * 0.6 : false, troncs = ch.gros ? presGros(g, memo.X, memo.Y) : null;
        const bg = c.querySelector('.bgros'); if (bg) { bg.hidden = !(ch.gros && gros); bg.setAttribute('aria-pressed', grosActif); } montrerGros(ch.gros && grosActif);
        const note = k => {
          const z = g.z[k], t = CODES[type[k] - 1]; if (!(z === z) || !t || (memo.exclu && memo.exclu[k])) return 0;
          let n = ch.arbres[t] || 0; if (!n) return 0;
          // altitude : plage habituelle, resserrée par la température de la semaine si on la connaît
          let fa = z < ch.alt[0] - 150 || z > ch.alt[1] + 150 ? 0 : (z < ch.alt[0] || z > ch.alt[1]) ? 0.4 : 1;
          if (p) { const T = tempA(p, z), [t0, t1] = ch.temp; fa *= T < t0 - 3 || T > t1 + 3 ? 0.15 : T < t0 ? 0.55 : T > t1 ? 0.55 : 1; }
          // fraîcheur : versants nord et est, pentes modérées ; elle compte davantage par temps sec
          const e = a.expo[k], pe = a.pente[k], nord = e === e ? (Math.cos(e * Math.PI / 180) + 1) / 2 : 0.5, poids = Math.min(1, ch.frais + (sec ? 0.3 : 0));
          const ff = (1 - poids) + poids * nord, fp = pe > 40 ? 0.3 : pe > 30 ? 0.7 : 1;
          const fh = 1 + 0.35 * ch.frais * (2 * memo.creux[k] - 1);   // creux humides favorisés pour les espèces qui aiment le frais
          const fg = troncs ? 1 - ch.gros + ch.gros * troncs[k] : 1;   // un gros arbre à portée de pas
          return Math.min(1, n * fa * ff * fp * fh * fg);
        };
        const notes = new Float32Array(g.w * g.h); let max = 0; for (let k = 0; k < notes.length; k++) { notes[k] = note(k); if (notes[k] > max) max = notes[k]; }
        memo.notes = notes; memo.max = max;
        if (map.getZoom() < 12.7 || !seuils[choisi]) {
          const vals = []; for (let k = 0; k < notes.length; k++) if (notes[k] >= 0.05) vals.push(notes[k]); vals.sort((x, y) => x - y);
          const q = f => vals.length ? vals[Math.min(vals.length - 1, Math.floor(f * vals.length))] : 1;
          seuils[choisi] = { m: Math.max(q(0.9), 0.5), t: Math.max(q(0.7), 0.35), b: Math.max(q(0.4), 0.2), max };
        }
        peindreNotes(); if (obsActif) chargerObs(); if (sentActif) setTimeout(chargerSentiers, 400);
        c.querySelector('.mot').textContent = ch.mot;
        const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
        let avis = !ch.mois.includes(mois) ? `<span class="fort">Hors saison</span> (elle va ${/^[ao]/.test(MOIS[ch.mois[0] - 1]) ? 'd\'' : 'de '}${MOIS[ch.mois[0] - 1]} à ${MOIS[ch.mois[ch.mois.length - 1] - 1]}) : la carte montre les secteurs, pas une pousse en cours.` : `<span class="fort">${ch.nom}</span>, en saison.`;
        if (p) {
          const zBas = Math.round((REF.alt + (p.t7 - ch.temp[1]) / 6.5 * 1000) / 50) * 50, zHaut = Math.round((REF.alt + (p.t7 - ch.temp[0]) / 6.5 * 1000) / 50) * 50;
          const lo = Math.max(ch.alt[0], zBas), hi = Math.min(ch.alt[1], zHaut);
          avis += ` Cette semaine, la température ${lo < hi ? 'lui convient' : 'ne lui convient'} ${cfg.alt < 300 && lo <= ch.alt[0] && hi >= ch.alt[1] ? '<span class="fort">partout ici</span>' : lo < hi ? `entre <span class="fort">${lo} et ${hi} m</span>` : (zHaut <= ch.alt[0] ? 'nulle part : il fait trop froid' : 'nulle part : il fait trop chaud') + (cfg.alt < 300 ? '' : zHaut <= ch.alt[0] ? ', même en bas' : ', même en haut')}. Pluie des 14 derniers jours : <span class="fort">${Math.round(p.pluie14)} mm</span>${sec ? ', trop peu : les versants frais sont favorisés' : ', suffisant'}${p.tmin3 < -1 ? '. Il a gelé ces trois derniers jours, ' + (ch.gel ? 'ce que ce champignon supporte' : 'ce qui arrête la plupart des pousses') : ''}.`;
        } else avis += ' La météo des derniers jours ne répond pas : la note ne tient compte que de la forêt, de l\'altitude et du versant.';
        if (max < 0.5) avis += ' <span class="fort">Rien n\'atteint le niveau « meilleur »</span> dans cette zone en ce moment : la carte ne montre que du possible ou du bon.';
        if (ch.gros && cfg.gros) avis += gros ? ' De près, un cercle vert marque chaque gros arbre.' : ' Les gros arbres n\'ont pas pu être lus : la note ne tient compte que du type de bois.';
        if (cfg.acces && !acces) avis += ' Les limites des forêts publiques n\'ont pas pu être lues : tous les bois sont notés, y compris les parcs privés.';
        c.querySelector('.etat').innerHTML = avis;
      };
      c.querySelector('.bobs').onclick = e => { obsActif = !obsActif; e.target.setAttribute('aria-pressed', obsActif); chargerObs(); };
      const bg = c.querySelector('.bgros'); if (bg) bg.onclick = e => { grosActif = !grosActif; e.target.setAttribute('aria-pressed', grosActif); montrerGros(grosActif); if (grosActif && map.getZoom() < 14) { app.occupe(true, 'Approche-toi pour voir les arbres un par un'); setTimeout(() => app.occupe(false), 2600); } };
      c.querySelector('.bsent').onclick = e => { sentActif = !sentActif; e.target.setAttribute('aria-pressed', sentActif); chargerSentiers(); };
      c.querySelector('.bobs').setAttribute('aria-pressed', obsActif); c.querySelector('.bsent').setAttribute('aria-pressed', sentActif);
      c.querySelector('.esp').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; choisi = b.dataset.k; c.querySelectorAll('.esp button').forEach(x => x.setAttribute('aria-pressed', x === b)); dessiner(); };
      const actif = c.querySelector('.esp button[aria-pressed="true"]'); if (actif) actif.scrollIntoView({ inline: 'center', block: 'nearest' });
      app.suivre(q1, dessiner); await dessiner();
    },
    toucher(app, ll) {
      const { g, a, type, notes } = memo; const k = g ? app.indice(g, ll.lng, ll.lat) : -1; if (k < 0 || !notes) return;
      const t = CODES[type[k] - 1], e = a.expo[k];
      document.querySelector('.reponse .etat').innerHTML = `Ici : <span class="fort">${Math.round(g.z[k])} m</span>, ${t ? LIB[t] : 'hors forêt'}, pente de ${Math.round(a.pente[k])}° tournée vers ${['le nord', 'le nord-est', 'l\'est', 'le sud-est', 'le sud', 'le sud-ouest', 'l\'ouest', 'le nord-ouest'][Math.round(e / 45) % 8]}${passe ? `, environ ${Math.round(tempA(passe, g.z[k]))} °C de moyenne cette semaine` : ''}. ${t && memo.exclu && memo.exclu[k] ? `<span class="fort">Pas de note</span> : ${MOTIFS[memo.exclu[k]]}.` : `Note : <span class="fort">${Math.round(notes[k] * 100)} / 100</span> pour ${petit(CHAMPIGNONS[choisi].nom)}${memo.classes && memo.classes[k] ? `, classe « ${{ p: 'possible', b: 'bon', t: 'très bon', m: 'le meilleur' }[memo.classes[k]]} »` : ''}.`}${CHAMPIGNONS[choisi].gros ? grosPres(ll) : ''}${foretPublique(ll)}`;
    },
    fermer(app) { app.retirer('note', 'reperes', 'gros', 'obs-nombre', 'obs-groupes', 'obs-mois', 'obs', 'sentiers-bons', 'sentiers', 'sentiers-bord', 'sentiers-loin', 'sentiers-loin-bord'); }
  };

  // Le plus gros arbre relevé à moins de 25 m du point touché.
  function grosPres(ll) {
    let mieux = null; for (const a of gros || []) if (Math.abs(a.lat - ll.lat) < 3e-4 && Math.abs(a.lon - ll.lng) < 5e-4) { const d = 1000 * app.distKm([a.lon, a.lat], [ll.lng, ll.lat]); if (d <= RAYON && (!mieux || ampleur(a) >= ampleur(mieux.a))) mieux = { a, d }; }
    return mieux ? ` Gros arbre à ${Math.max(1, Math.round(mieux.d))} m : <span class="fort">${mieux.a.h} m de haut, houppier de ${mieux.a.l} m</span>.` : '';
  }

  // ---------- 2. Pluie et température ----------
  // La pluie des 14 derniers jours en nappe sur toute la vue ; sous la légende, l'écart dans la vue.
  const nappePluie = Socle.pluie.nappe(app, { surMaj: s => { const e = document.querySelector('.reponse .nappe-etendue'); if (e) e.innerHTML = s ? (Math.round(s.max) - Math.round(s.min) < 3 ? `Pluie des 14 derniers jours : <span class="fort">${Math.round(s.min)} mm</span> à peu près partout dans la vue.` : `Pluie des 14 derniers jours : de <span class="fort">${Math.round(s.min)}</span> à <span class="fort">${Math.round(s.max)} mm</span> dans la vue.`) + ' Mailles du modèle de 1 à 3 km : une vallée ou une côte se distingue, pas un bois de son voisin.' : 'La nappe de pluie ne se charge pas pour l\'instant.'; } });
  const q2 = {
    plein: () => ({ bloc: ['.pluie', '.nappe-pluie'] }),
    theme: 'Pluie', libelle: 'A-t-il assez plu ?',
    aide: 'Pluie et température des quatorze derniers jours, d\'après le modèle Open-Meteo. Sans point touché, ce sont celles du centre de la carte (arrondi au dixième de degré, soit une dizaine de kilomètres), ramenées à ' + ALT + '. En touchant la carte, ce sont celles de l\'endroit touché, à son altitude. Dans les deux cas la valeur est celle d\'une maille du modèle, de quelques kilomètres de côté : elle ne distingue pas deux vallons voisins. La règle retenue : environ 25 mm de pluie, puis 5 à 14 jours sans gel. C\'est un modèle météo, pas un pluviomètre : un orage local peut lui échapper.',
    async ouvrir(app) {
      const pt = q2.point;
      app.occupe(true, 'Météo…'); const p = pt ? await meteoAuPoint(pt) : await meteoPassee(); app.occupe(false);
      if (app.active !== q2 || pt !== q2.point) return;
      const ct = map.getCenter(), altTxt = p && p.alt != null ? p.alt.toLocaleString('fr-FR') + ' m' : 'l\'altitude du point';
      const ou = pt ? `<span class="fort">Au point touché</span> (${altTxt}), sur une maille de quelques kilomètres.`
        : `<span class="fort">Secteur du centre de la carte</span> (une dizaine de kilomètres), ramené à ${ALT}. Touche un endroit pour sa pluie.`;
      if (pt && p) app.bulle(pt, `<b>${Math.round(p.pluie14)} mm</b> en 14 jours`);
      if (!p) { app.repondre(q2.libelle, '<p>La météo des derniers jours ne répond pas pour l\'instant. Réessaie dans un moment.</p>'); return; }
      const max = Math.max(5, ...p.d.precipitation_sum.map(v => v || 0));
      // Une barre par jour, sur une échelle en millimètres (graduée à mi-hauteur et au maximum) ; sous chaque barre, le jour du mois.
      const haut = Math.ceil(max / 5) * 5;
      const barres = p.d.time.map((t, i) => `<div title="${t} : ${(p.d.precipitation_sum[i] || 0).toFixed(1)} mm" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:84px"><div style="width:70%;background:#4a90c2;border-radius:2px 2px 0 0;height:${Math.round(70 * (p.d.precipitation_sum[i] || 0) / haut)}px"></div><small style="font-size:9px;color:#9aa8bb;height:14px;line-height:14px">${+t.slice(8)}</small></div>`).join('');
      const graphique = `<div class="pluie"><p class="petit2" style="margin:0 0 4px">Pluie par jour, en millimètres — les 14 derniers jours (jour du mois dessous)</p>
        <div style="display:flex;gap:4px"><div style="display:flex;flex-direction:column;justify-content:space-between;height:70px;font-size:9px;color:#9aa8bb;text-align:right;min-width:30px"><span>${haut} mm</span><span>${haut / 2}</span><span>0</span></div>
        <div style="flex:1;display:flex;gap:1px;align-items:flex-end;background:linear-gradient(#ffffff22,#ffffff22) 0 0/100% 1px no-repeat, linear-gradient(#ffffff22,#ffffff22) 0 35px/100% 1px no-repeat, linear-gradient(#ffffff44,#ffffff44) 0 70px/100% 1px no-repeat">${barres}</div></div></div>`;
      const pousse = p.pluieAv >= 25 && p.t7 > 5 && p.tmin3 > -1;
      const c2 = app.repondre(q2.libelle, `<p class="etat" style="margin:0 0 8px">${ou}</p>${graphique}${Socle.pluie.legende()}<p class="petit2 nappe-etendue" style="margin:2px 0 6px"></p>${pt ? '<p style="margin:6px 0"><button class="centre" style="padding:4px 11px;font-size:12.5px">Revenir au secteur du centre de la carte</button></p>' : ''}
        <p><span class="fort">${Math.round(p.pluie14)} mm</span> en 14 jours, dont ${Math.round(p.pluie5)} mm sur les 5 derniers. À ${altTxt} : <span class="fort">${p.t7.toFixed(0)} °C</span> de moyenne sur 7 jours, minimum de ${p.tmin3.toFixed(0)} °C ces 3 derniers jours.</p>
        <p>${pousse ? '<span class="fort">Conditions de pousse réunies</span> : une pluie franche il y a 5 à 14 jours, puis de la douceur.' : p.tmin3 <= -1 ? 'Le gel de ces derniers jours a sans doute arrêté la pousse au-dessus de ' + Math.round(((p.alt != null ? p.alt : REF.alt) - (0 - p.tmin3) / 6.5 * 1000) / 100) * 100 + ' m.' : p.pluieAv < 25 ? 'Pas assez de pluie il y a une à deux semaines : la pousse, s\'il y en a une, sera dans les fonds humides et les versants nord.' : 'Trop froid pour une pousse franche.'}</p>
        <p class="petit">Règle de cueilleur : il faut environ 25 mm de pluie, puis 5 à 14 jours sans gel. Chaque barre est un jour (millimètres de pluie).</p>`);
      nappePluie.montrer();
      const bc = c2 && c2.querySelector('.centre'); if (bc) bc.onclick = () => { q2.point = null; app.sansBulle(); q2.ouvrir(app); };
      if (!pt && !q2.suivi) { q2.suivi = true; app.suivre(q2, () => { const c = map.getCenter(); if (!q2.point && c.lat.toFixed(1) + ',' + c.lng.toFixed(1) !== clePasse) q2.ouvrir(app); }); }   // on ne relit que si le secteur a changé
    },
    toucher(app, ll) { q2.point = ll; q2.ouvrir(app); },
    fermer(app) { q2.point = null; q2.suivi = false; app.sansBulle(); nappePluie.retirer(); }
  };

  // ---------- 3. Quelle forêt ici ----------
  const q3 = {
    theme: 'Forêt', libelle: 'Quelle forêt ici ?',
    aide: 'Peuplements de la BD Forêt de l\'IGN. Elle décrit des types de forêt, pas des arbres un par un, et ne détaille pas les essences dans les mélanges.',
    async ouvrir(app) {
      q3.fondAvant = app.fond; if (app.fond !== 'ombrage') app.mettreFond('ombrage');
      map.setLayoutProperty('foret', 'visibility', 'visible');
      app.suivre(q3, foretDeLaVue); foretDeLaVue().catch(() => { }); lireAcces();
      const c3 = app.repondre(q3.libelle, `<p class="etat">Touche une forêt pour connaître son peuplement, ou un type de la légende pour le masquer.</p><div class="legende"></div>
        <p class="petit">La BD Forêt décrit des peuplements, pas des arbres : ${cfg.note}</p>`);
      const filtrer = m => map.setFilter('foret', m.size ? ['!', ['in', ['get', 'g'], ['literal', [...m]]]] : null);
      app.legende(c3, CODES.filter(c => !cfg.types || cfg.types.includes(c)).map(c => ({ cle: c, couleur: TEINTE[c], texte: LIB[c] })), filtrer, masquesForet); filtrer(masquesForet);
    },
    toucher(app, ll) {
      const f = map.queryRenderedFeatures(map.project(ll), { layers: ['foret'] })[0];
      document.querySelector('.reponse .etat').innerHTML = f ? `<span class="fort">${app.propre(Socle.foretLisible ? Socle.foretLisible(f.properties.t) : f.properties.t)}</span>. Champignons qui s'y plaisent : ${Object.values(CHAMPIGNONS).filter(c => (c.arbres[f.properties.g] || 0) >= 0.8).map(c => petit(c.nom)).join(', ') || 'aucun de la liste'}.${foretPublique(ll)}` : 'Ce point n\'est pas en forêt.';
    },
    fermer(app) { map.setLayoutProperty('foret', 'visibility', 'none'); if (q3.fondAvant && q3.fondAvant !== app.fond) app.mettreFond(q3.fondAvant); }
  };
  return [q1, q2, q3];
};
})();
