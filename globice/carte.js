/* Carte des rencontres de cétacés de Globice.
   Lit deux fichiers CSV (réglages dans reglages.js) et les montre sur un fond plat, sans serveur ni base de données :
   mettre la carte à jour, c'est remplacer ces fichiers. */
(async function () {
  'use strict';
  const R = window.REGLAGES;
  // carte/?essai : lit les fichiers d'essai déclarés dans reglages.js (un extrait de l'export de la base) au lieu des fichiers en service.
  if (R.essai && new URLSearchParams(location.search).has('essai')) Object.assign(R, R.essai);
  const $ = s => document.querySelector(s);
  const nb = n => n.toLocaleString('fr-FR');
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MOIS_C = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

  // ---------- Textes ----------
  $('#titre').textContent = R.titre;
  $('#sous-titre').textContent = R.sousTitre;
  $('#regles').innerHTML = R.regles;
  if (R.bandeau) { $('#bandeau').textContent = R.bandeau; $('#bandeau').hidden = false; }

  // ---------- Lecture des CSV ----------
  /* Un export de tableur peut arriver en UTF-8 ou en Windows-1252 (Excel), séparé par des points-virgules ou des
     virgules, avec des virgules décimales : on accepte tout cela. */
  async function lireTexte(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url} : ${r.status}`);
    const octets = await r.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(octets); }
    catch (e) { return new TextDecoder('windows-1252').decode(octets); }
  }
  function lireCSV(texte) {
    texte = texte.replace(/^﻿/, '');
    const premiere = texte.slice(0, texte.indexOf('\n'));
    const sep = (premiere.match(/;/g) || []).length >= (premiere.match(/,/g) || []).length ? ';' : ',';
    const lignes = []; let champ = '', ligne = [], guillemets = false;
    for (let i = 0; i < texte.length; i++) {
      const c = texte[i];
      if (guillemets) {
        if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; }
        else if (c === '"') guillemets = false;
        else champ += c;
      } else if (c === '"') guillemets = true;
      else if (c === sep) { ligne.push(champ); champ = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texte[i + 1] === '\n') i++;
        ligne.push(champ); champ = '';
        if (ligne.some(x => x.trim() !== '')) lignes.push(ligne);
        ligne = [];
      } else champ += c;
    }
    ligne.push(champ); if (ligne.some(x => x.trim() !== '')) lignes.push(ligne);
    const entetes = lignes.shift().map(t => cle(t));
    return { entetes, lignes: lignes.map(l => Object.fromEntries(entetes.map((t, k) => [t, (l[k] || '').trim()]))) };
  }
  // Les noms de colonnes et d'espèces se comparent sans accents ni majuscules.
  function cle(t) { return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }
  const nombre = v => { if (v == null || v === '') return null; const x = Number(String(v).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(x) ? x : null; };
  function date(v) {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v), d = null;
    if (m) d = [+m[1], +m[2], +m[3]];
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v))) d = [+m[3], +m[2], +m[1]];
    if (!d) return null;
    const j = new Date(Date.UTC(d[0], d[1] - 1, d[2]));   // refuse le 31 février et les mois 13
    return j.getUTCFullYear() === d[0] && j.getUTCMonth() === d[1] - 1 && j.getUTCDate() === d[2] ? d : null;
  }

  // ---------- Les rencontres ----------
  const OBS = [], ECARTEES = [];
  let entetesObs = [], TRAJET = 0, EXPORT = false;
  try {
    let { entetes, lignes } = lireCSV(await lireTexte(R.observations));
    entetesObs = entetes;
    /* Export brut de la base de Globice : une ligne par point GPS de la sortie (départ, prospection, arrêts, observation,
       retour…), l'espèce en code. On ne garde que les lignes qui ouvrent une observation (état « Début obs »), et on
       traduit les codes avec la table des espèces. Un code absent de la table reste affiché, sous son numéro. */
    if (entetes.includes('etat') && entetes.includes('code_gps_auto')) {
      EXPORT = true;
      const NOMS = new Map();
      if (R.tableEspeces) {
        const t = lireCSV(await lireTexte(R.tableEspeces)).lignes;
        for (const e of t) NOMS.set(String(nombre(e.code_espece)), e.espece);
      }
      const nomEspece = c => { const n = nombre(c); return n ? NOMS.get(String(n)) || `Espèce n° ${n}` : ''; };
      const debut = String(R.etatDebutObservation || 3);
      lignes = lignes.filter(l => { const garde = String(nombre(l.etat)) === debut; if (!garde) TRAJET++; return garde; }).map(l => {
        const mixte = /^(oui|-?1|vrai|true)$/i.test(l.observation_mixte || '');
        const autres = [l.espece_2, l.espece_3].map(nomEspece).filter(Boolean);
        return Object.assign({}, l, {
          espece: l.espece_nom || nomEspece(l.espece_code || l.espece), nombre: l.nombre_estime, adultes: l.nombre_d_adultes, immatures: l.nombre_d_immatures,
          petits: l.nombre_de_nourissons, bateaux: l.nombre_de_bateau, distance_cote_m: l.distance_a_la_cote_m,
          avec: mixte ? autres.join(', ') : '', heure: (l.heure || '').slice(0, 5)
        });
      });
      if (!entetes.includes('espece')) entetes = entetes.concat('espece');   // export où l'espèce s'appelle « Espèce_code » / « Espèce_nom »
      R.effort = '';   // la grille d'effort Sextant ne correspond pas à cet export : la vue Fréquentation est retirée
    }
    const manque = ['date', 'espece', 'latitude', 'longitude'].filter(c => !entetes.includes(c));
    if (manque.length) throw new Error('colonnes absentes du fichier des observations : ' + manque.join(', '));
    lignes.forEach((l, i) => {
      const d = date(l.date), lat = nombre(l.latitude), lon = nombre(l.longitude);
      let pourquoi = '';
      if (!d) pourquoi = `date illisible ou impossible (« ${l.date} »)`;
      else if (lat == null || lon == null) pourquoi = 'position manquante';
      else if (lat > -19.5 || lat < -22.5 || lon < 54 || lon > 57) pourquoi = `position hors de La Réunion (${l.latitude} ; ${l.longitude})`;
      else if (!l.espece) pourquoi = 'espèce manquante';
      if (pourquoi) { ECARTEES.push(`${EXPORT ? 'point ' + l.code_gps_auto : 'ligne ' + (i + 2)} : ${pourquoi}`); return; }
      OBS.push({ lon, lat, an: d[0], mois: d[1], jour: d[2], espece: l.espece, n: nombre(l.nombre) || 0, l });
    });
  } catch (e) {
    $('#resume').textContent = 'Les observations n\'ont pas pu être lues : ' + e.message;
    console.error(e); return;
  }

  // Espèces : les colorées des réglages d'abord, puis les autres par nombre de rencontres.
  const parEspece = new Map();
  for (const o of OBS) { const k = cle(o.espece); if (!parEspece.has(k)) parEspece.set(k, { k, nom: o.espece, n: 0 }); parEspece.get(k).n++; o.k = k; }
  const COULEUR = new Map(R.especes.map(e => [cle(e.nom), e.couleur]));
  const ESPECES = [...parEspece.values()].sort((a, b) => (COULEUR.has(b.k) - COULEUR.has(a.k)) || (COULEUR.has(a.k) && COULEUR.has(b.k) ? [...COULEUR.keys()].indexOf(a.k) - [...COULEUR.keys()].indexOf(b.k) : b.n - a.n));
  ESPECES.forEach(e => { e.couleur = COULEUR.get(e.k) || R.couleurAutres; });
  const RANG = [...COULEUR.keys()];
  for (const o of OBS) { o.couleur = parEspece.get(o.k).couleur; o.g = RANG.includes(o.k) ? RANG.indexOf(o.k) : RANG.length; }
  // Toutes les années de la première à la dernière, même sans rencontre : un trou dans la série doit se voir.
  const AN0 = Math.min(...OBS.map(o => o.an)), AN1 = Math.max(...OBS.map(o => o.an));
  const ANS = Array.from({ length: AN1 - AN0 + 1 }, (_, k) => AN0 + k);

  // ---------- L'état des filtres ----------
  const etat = { vue: 'rencontres', masquees: new Set(), debut: ANS[0], fin: ANS[ANS.length - 1], mois: new Set() };
  const garde = o => !etat.masquees.has(o.k) && o.an >= etat.debut && o.an <= etat.fin && (!etat.mois.size || etat.mois.has(o.mois));

  // ---------- La carte ----------
  // Sur téléphone, le panneau s'ouvre replié sous la carte : la carte d'abord, les filtres d'un toucher.
  const telephone = matchMedia('(max-width: 720px)').matches;
  if (telephone) { $('#panneau').classList.add('replie'); $('#poignee').setAttribute('aria-expanded', 'false'); $('#poignee-texte').textContent = 'Filtres et légende'; }
  const map = new maplibregl.Map({
    container: 'carte', style: 'fond.json', bounds: R.emprise, fitBoundsOptions: { padding: telephone ? { top: 20, left: 10, right: 10, bottom: 150 } : 30 },
    minZoom: 7.5, maxZoom: 16, maxBounds: [[53.6, -22.6], [57.4, -19.6]], dragRotate: false, pitchWithRotate: false, maxPitch: 0,
    attributionControl: false
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Observations : Globice · Fond : <a href="https://geoservices.ign.fr/">IGN</a>' }), telephone ? 'top-left' : 'bottom-right');
  map.touchZoomRotate.disableRotation();
  window.carte = map;   // accès depuis la console du navigateur, pour vérifier
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  if (!telephone) map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
  await new Promise(ok => map.on('load', ok));

  /* ---------- Couches du fond : profondeurs et réserve marine ----------
     Deux fichiers fixes du dossier (voir relais/globice_couches.py), affichés à la demande et sous les rencontres.
     Les profondeurs sont des surfaces emboîtées (« plus profond que X ») empilées de la plus claire à la plus foncée :
     une surface de moins par palier, et aucun liseré blanc entre deux bandes. */
  const PROFONDEURS = [[0, '#dceaf3'], [100, '#c8dceb'], [500, '#b2cde3'], [1000, '#9cbdda'], [2000, '#88add1'], [3000, '#769ec8']];
  async function couchesFond() {
    if (R.profondeurs) try {
      const d = await (await fetch(R.profondeurs, { cache: 'no-cache' })).json();
      map.addSource('profondeurs', { type: 'geojson', data: d, attribution: 'Profondeurs : MNT HOMONIM &copy; Shom' });
      for (const [de, couleur] of PROFONDEURS) {
        map.addLayer({ id: 'profondeur-' + de, type: 'fill', source: 'profondeurs', layout: { visibility: 'none' },
          filter: ['all', ['==', ['get', 'type'], 'bande'], ['==', ['get', 'de'], de]],
          paint: { 'fill-color': couleur } }, 'terre');
      }
      map.addLayer({ id: 'isobathes', type: 'line', source: 'profondeurs', layout: { visibility: 'none' },
        filter: ['==', ['get', 'type'], 'isobathe'],
        paint: { 'line-color': 'rgba(255,255,255,0.55)', 'line-width': 0.8 } }, 'terre');
      map.addLayer({ id: 'isobathes-nb', type: 'symbol', source: 'profondeurs',
        filter: ['==', ['get', 'type'], 'isobathe'],
        layout: { visibility: 'none', 'symbol-placement': 'line', 'text-field': ['concat', ['to-string', ['get', 'profondeur']], ' m'],
          'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'symbol-spacing': 400 },
        paint: { 'text-color': '#2f6793', 'text-halo-color': 'rgba(255,255,255,0.85)', 'text-halo-width': 1.6 } });
    } catch (e) { console.warn('Profondeurs non lues :', e.message); document.querySelector('[data-couche="profondeurs"]')?.closest('li')?.remove(); }
    if (R.reserve) try {
      const d = await (await fetch(R.reserve, { cache: 'no-cache' })).json();
      map.addSource('reserve', { type: 'geojson', data: d, attribution: 'Réserve marine : BD TOPO &copy; IGN, d\'après MNHN' });
      map.addLayer({ id: 'reserve-fond', type: 'fill', source: 'reserve', layout: { visibility: 'none' },
        paint: { 'fill-color': '#1f8a70', 'fill-opacity': 0.12 } });
      map.addLayer({ id: 'reserve-trait', type: 'line', source: 'reserve', layout: { visibility: 'none' },
        paint: { 'line-color': '#1f8a70', 'line-width': 1.6 } });
    } catch (e) { console.warn('Réserve non lue :', e.message); document.querySelector('[data-couche="reserve"]')?.closest('li')?.remove(); }
  }
  const COUCHES = { profondeurs: [...PROFONDEURS.map(p => 'profondeur-' + p[0]), 'isobathes', 'isobathes-nb'], reserve: ['reserve-fond', 'reserve-trait'] };
  function montrer(nom, oui) {
    for (const id of COUCHES[nom]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none');
  }
  await couchesFond();
  $('#couches')?.addEventListener('change', ev => {
    const n = ev.target.dataset.couche; if (n) montrer(n, ev.target.checked);
  });
  if (!R.profondeurs) document.querySelector('[data-couche="profondeurs"]')?.closest('li')?.remove();
  if (!R.reserve) document.querySelector('[data-couche="reserve"]')?.closest('li')?.remove();
  if (!$('#couches')?.querySelector('li')) $('#bloc-couches')?.remove();

  /* De loin, les rencontres voisines se regroupent en pastilles qui disent leur nombre, à la couleur de l'espèce la plus
     rencontrée dans le groupe (gris si ce sont les autres espèces) ; chacune retrouve sa place au zoom 12. */
  const GR = [...R.especes.map(e => e.couleur), R.couleurAutres];
  const compte = Object.fromEntries(GR.map((_, g) => ['g' + g, ['+', ['case', ['==', ['get', 'g'], g], 1, 0]]]));
  const dominante = ['case', ...GR.flatMap((c, g) => [['all', ...GR.map((_, h) => h === g ? true : ['>=', ['get', 'g' + g], ['get', 'g' + h]])], c]), R.couleurAutres];
  map.addSource('obs', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 30, clusterMaxZoom: 11, clusterProperties: compte });
  map.addLayer({ id: 'groupes', type: 'circle', source: 'obs', filter: ['has', 'point_count'], paint: {
    'circle-color': dominante, 'circle-opacity': 0.92, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
    'circle-radius': ['step', ['get', 'point_count'], 11, 10, 13, 50, 16, 200, 20, 500, 24] } });
  map.addLayer({ id: 'groupes-nb', type: 'symbol', source: 'obs', filter: ['has', 'point_count'], layout: {
    'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Source Sans Pro Bold'], 'text-size': 12.5, 'text-allow-overlap': true },
    paint: { 'text-color': '#10192a' } });
  map.addLayer({ id: 'points', type: 'circle', source: 'obs', filter: ['!', ['has', 'point_count']], paint: {
    'circle-color': ['get', 'c'],
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['interpolate', ['linear'], ['get', 'n'], 1, 4, 50, 6, 300, 9], 14, ['interpolate', ['linear'], ['get', 'n'], 1, 6, 50, 10, 300, 15]],
    'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } });

  function dessinerPoints() {
    const f = [];
    OBS.forEach((o, i) => { if (garde(o)) f.push({ type: 'Feature', properties: { i, c: o.couleur, g: o.g, n: o.n || 1 }, geometry: { type: 'Point', coordinates: [o.lon, o.lat] } }); });
    map.getSource('obs').setData({ type: 'FeatureCollection', features: f });
  }

  // ---------- Fiche d'une rencontre ----------
  const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '300px', offset: 8 });
  function fiche(o) {
    const l = o.l, lignes = [];
    const ajoute = (t, v) => { if (v !== '' && v != null) lignes.push(`<dt>${t}</dt><dd>${v}</dd>`); };
    const parts = [l.adultes && l.adultes + ' adulte' + (+l.adultes > 1 ? 's' : ''), l.immatures && l.immatures + ' immature' + (+l.immatures > 1 ? 's' : ''), l.petits && l.petits + ' petit' + (+l.petits > 1 ? 's' : '')].filter(x => x && !/^0 /.test(x));
    ajoute('Animaux', (o.n ? nb(o.n) : 'non noté') + (parts.length ? ' (' + parts.join(', ') + ')' : ''));
    const lisible = v => v && cle(v) !== 'indetermine' && !/^\d+$/.test(v) ? v : '';
    ajoute('Activité', lisible(l.activite));
    ajoute('Groupe', lisible(l.formation));
    ajoute('Face au bateau', lisible(l.reaction));
    if (+l.bateaux > 1) ajoute('Bateaux', l.bateaux);
    ajoute('Photo-id', /^(oui|-?1|vrai|true|t)$/i.test(l.photo_id || '') ? 'oui' : '');
    const dc = nombre(l.distance_cote_m);
    if (dc != null) ajoute('De la côte', dc < 1000 ? Math.round(dc / 10) * 10 + ' m' : (dc / 1000).toFixed(1).replace('.', ',') + ' km');
    ajoute('Avec', l.avec);
    ajoute('Cadre', l.cadre);
    if (l.code_sortie) ajoute('Sortie', l.code_sortie);
    const h = l.heure ? ' à ' + l.heure.replace(/^0/, '').replace(':', ' h ') : '';
    popup.setLngLat([o.lon, o.lat]).setHTML(`<div class="fiche">
      <div class="esp"><i style="background:${o.couleur}"></i>${o.espece}</div>
      <div class="quand">${o.jour === 1 ? '1er' : o.jour} ${MOIS[o.mois - 1]} ${o.an}${h}</div>
      <dl>${lignes.join('')}</dl>
      <div class="plus">${Math.abs(o.lat).toFixed(3)}° S · ${o.lon.toFixed(3)}° E</div></div>`).addTo(map);
  }
  map.on('click', 'groupes', e => {
    const g = e.features[0];
    map.getSource('obs').getClusterExpansionZoom(g.properties.cluster_id).then(z => map.easeTo({ center: g.geometry.coordinates, zoom: Math.min(z + 0.3, 14) }));
  });
  map.on('click', 'points', e => fiche(OBS[e.features[0].properties.i]));
  for (const id of ['groupes', 'points', 'mailles']) {
    map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
  }

  // ---------- Vue « Fréquentation » : rencontres pour 100 km parcourus, sur la grille d'effort ----------
  /* Les rencontres brutes montrent autant où vont les bateaux que où sont les animaux. La grille d'effort corrige cela :
     dans chaque maille, les rencontres rapportées aux kilomètres parcourus. Les mailles trop peu parcourues (moins de
     25 km) ne sont pas peintes : leur taux ne dirait rien. */
  /* Cinq classes de même effectif (quintiles), recalculées selon les espèces cochées : une espèce rare reste lisible.
     Les bornes sont arrondies à un ou deux chiffres pour se lire d'un coup d'œil. */
  const MIN_KM = 25, TEINTES = ['#e3eef6', '#b7d2e6', '#7fb0d3', '#3f86b8', '#14558a'];
  let CLASSES = [0.5, 1, 2, 4];
  const arrondi = x => x > 0 ? +x.toPrecision(2) : 0;
  let GRILLE = null;
  if (R.effort) {
    try {
      const { entetes, lignes } = lireCSV(await lireTexte(R.effort));
      const cols = entetes.filter(t => !['longitude', 'latitude', 'km_parcourus'].includes(t));
      GRILLE = { cols, mailles: lignes.map(l => ({ lon: nombre(l.longitude), lat: nombre(l.latitude), km: nombre(l.km_parcourus) || 0, n: Object.fromEntries(cols.map(c => [c, nombre(l[c]) || 0])) })).filter(m => m.lon != null && m.lat != null) };
      document.querySelector('[data-vue="frequentation"]').hidden = false;
    } catch (e) { console.warn('Grille d\'effort non lue :', e.message); }
  }
  function dessinerMailles() {
    if (!GRILLE) return;
    const esp = GRILLE.cols.filter(c => !etat.masquees.has(c));
    const dy = 1 / 111.2, f = [];
    for (const m of GRILLE.mailles) {
      if (m.km < MIN_KM) continue;
      const n = esp.reduce((a, c) => a + m.n[c], 0), taux = n / m.km * 100, dx = dy / Math.cos(m.lat * Math.PI / 180);
      f.push({ type: 'Feature', properties: { km: m.km, n, taux }, geometry: { type: 'Polygon', coordinates: [[[m.lon - dx, m.lat - dy], [m.lon + dx, m.lat - dy], [m.lon + dx, m.lat + dy], [m.lon - dx, m.lat + dy], [m.lon - dx, m.lat - dy]]] } });
    }
    const t = f.map(x => x.properties.taux).sort((a, b) => a - b), q = k => t[Math.min(t.length - 1, Math.floor(t.length * k))] || 0;
    CLASSES = [...new Set([0.2, 0.4, 0.6, 0.8].map(k => arrondi(q(k))))].filter(x => x > 0);
    while (CLASSES.length < 4) CLASSES.push((CLASSES[CLASSES.length - 1] || 0.1) * 2);
    legende();
    const couleur = ['step', ['get', 'taux'], TEINTES[0], CLASSES[0], TEINTES[1], CLASSES[1], TEINTES[2], CLASSES[2], TEINTES[3], CLASSES[3], TEINTES[4]];
    const d = { type: 'FeatureCollection', features: f };
    if (map.getSource('grille')) { map.getSource('grille').setData(d); map.setPaintProperty('mailles', 'fill-color', couleur); return; }
    map.addSource('grille', { type: 'geojson', data: d });
    // Sous la terre du fond de plan : les mailles coupées par la côte s'arrêtent au rivage.
    map.addLayer({ id: 'mailles', type: 'fill', source: 'grille', paint: {
      'fill-color': couleur,
      'fill-outline-color': 'rgba(255,255,255,0.6)', 'fill-opacity': 0.9 } }, 'terre');
  }
  map.on('click', 'mailles', e => {
    if (map.queryRenderedFeatures(e.point, { layers: ['points', 'groupes'] }).length) return;
    const p = e.features[0].properties;
    popup.setLngLat(e.lngLat).setHTML(`<div class="fiche"><div class="esp">${(+p.taux).toFixed(1).replace('.', ',')} rencontres pour 100 km</div>
      <dl><dt>Parcouru</dt><dd>${nb(Math.round(p.km))} km</dd><dt>Rencontres</dt><dd>${nb(+p.n)}</dd></dl>
      <div class="plus">Maille de 2 km, toutes années de la grille confondues.</div></div>`).addTo(map);
  });
  const legende = () => {
    const bornes = ['moins de ' + CLASSES[0], ...CLASSES.slice(0, -1).map((c, k) => `${c} à ${CLASSES[k + 1]}`), CLASSES[3] + ' et plus'].map(b => b.replace(/(\d)\.(\d)/g, '$1,$2'));
    $('#legende-frequentation').innerHTML = bornes.map((b, k) => `<div><i style="background:${TEINTES[k]}"></i>${b} pour 100 km</div>`).join('');
    $('#note-frequentation').textContent = `Rencontres pour 100 km parcourus par les bateaux de Globice, dans chaque maille de 2 km : la carte corrige l'effort de sortie, une zone très fréquentée par les bateaux ne ressort pas pour autant. Les mailles parcourues sur moins de ${MIN_KM} km restent blanches. La grille réunit toutes les années disponibles ; elle ne se filtre ni par année ni par mois. Une espèce sans colonne dans la grille n'y est pas comptée.`;
  };

  // ---------- Le panneau ----------
  const ul = $('#especes');
  ul.innerHTML = ESPECES.map(e => `<li><label><input type="checkbox" checked data-k="${e.k}"><span class="pastille" style="background:${e.couleur}"></span><span class="nom">${e.nom}</span><span class="nb" data-nb="${e.k}"></span></label></li>`).join('')
    + `<li><button type="button" class="tout" id="tout">Tout cocher</button></li>`;
  ul.addEventListener('change', ev => { const k = ev.target.dataset.k; if (!k) return; ev.target.checked ? etat.masquees.delete(k) : etat.masquees.add(k); maj(); });
  $('#tout').onclick = () => { etat.masquees.clear(); ul.querySelectorAll('input').forEach(i => { i.checked = true; }); maj(); };

  const options = ANS.map(a => `<option value="${a}">${a}</option>`).join('');
  $('#an-debut').innerHTML = options; $('#an-fin').innerHTML = options;
  $('#an-debut').value = etat.debut; $('#an-fin').value = etat.fin;
  $('#an-debut').onchange = e => { etat.debut = +e.target.value; if (etat.fin < etat.debut) { etat.fin = etat.debut; $('#an-fin').value = etat.fin; } maj(); };
  $('#an-fin').onchange = e => { etat.fin = +e.target.value; if (etat.debut > etat.fin) { etat.debut = etat.fin; $('#an-debut').value = etat.debut; } maj(); };

  const info = document.createElement('div'); info.className = 'info-barre'; info.hidden = true; document.body.appendChild(info);
  function barres(el, valeurs, etiquettes, titres, choisi, hors, auClic) {
    const max = Math.max(1, ...valeurs);
    el.innerHTML = valeurs.map((v, k) => `<button type="button" data-k="${k}" aria-pressed="${choisi(k)}" class="${hors(k) ? 'hors' : ''}" aria-label="${titres[k]} : ${nb(v)} rencontres"><span class="b" style="height:${Math.max(2, Math.round(v / max * 48))}px"></span><span class="e">${etiquettes[k]}</span></button>`).join('');
    el.querySelectorAll('button').forEach(b => {
      const k = +b.dataset.k;
      b.onclick = () => auClic(k);
      b.onpointerenter = ev => { info.textContent = `${titres[k]} : ${nb(valeurs[k])} rencontre${valeurs[k] > 1 ? 's' : ''}`; info.hidden = false; const r = b.getBoundingClientRect(); info.style.left = Math.max(4, r.left + r.width / 2 - info.offsetWidth / 2) + 'px'; info.style.top = (r.top - 30) + 'px'; };
      b.onpointerleave = () => { info.hidden = true; };
    });
  }

  function maj() {
    const gardees = OBS.filter(garde);
    // Nombre de rencontres de chaque espèce avec la période et les mois retenus.
    for (const e of ESPECES) { const s = $(`[data-nb="${e.k}"]`); if (s) s.textContent = nb(OBS.filter(o => o.k === e.k && o.an >= etat.debut && o.an <= etat.fin && (!etat.mois.size || etat.mois.has(o.mois))).length); }
    if (etat.vue === 'rencontres') {
      const animaux = gardees.reduce((a, o) => a + o.n, 0), periode = etat.debut === etat.fin ? `en ${etat.debut}` : `de ${etat.debut} à ${etat.fin}`;
      const mois = etat.mois.size ? ', en ' + [...etat.mois].sort((a, b) => a - b).map(m => MOIS[m - 1]).join(', ') : '';
      $('#resume').innerHTML = `<b>${nb(gardees.length)} rencontre${gardees.length > 1 ? 's' : ''}</b> ${periode}${mois}, ${nb(animaux)} animaux comptés.`;
      dessinerPoints();
    } else {
      $('#resume').innerHTML = `<b>Où les rencontre-t-on le plus souvent</b>, à effort de sortie égal.`;
      dessinerMailles();
    }
    // Barres par année (espèces et mois retenus) et par mois (espèces et période retenues).
    const parAn = ANS.map(a => OBS.filter(o => !etat.masquees.has(o.k) && o.an === a && (!etat.mois.size || etat.mois.has(o.mois))).length);
    barres($('#barres-ans'), parAn, ANS.map(a => ANS.length > 14 ? (a % 5 === 0 ? String(a) : '') : '’' + String(a).slice(2)), ANS.map(String),
      k => ANS[k] >= etat.debut && ANS[k] <= etat.fin && !(etat.debut === ANS[0] && etat.fin === ANS[ANS.length - 1]),
      k => ANS[k] < etat.debut || ANS[k] > etat.fin,
      k => { const a = ANS[k]; const seule = etat.debut === a && etat.fin === a; etat.debut = seule ? ANS[0] : a; etat.fin = seule ? ANS[ANS.length - 1] : a; $('#an-debut').value = etat.debut; $('#an-fin').value = etat.fin; maj(); });
    const parMois = MOIS.map((_, k) => OBS.filter(o => !etat.masquees.has(o.k) && o.an >= etat.debut && o.an <= etat.fin && o.mois === k + 1).length);
    barres($('#barres-mois'), parMois, MOIS_C, MOIS.map(m => m[0].toUpperCase() + m.slice(1)),
      k => etat.mois.has(k + 1), k => etat.mois.size > 0 && !etat.mois.has(k + 1),
      k => { etat.mois.has(k + 1) ? etat.mois.delete(k + 1) : etat.mois.add(k + 1); maj(); });
  }

  // Changer de vue
  document.querySelectorAll('[data-vue]').forEach(b => b.onclick = () => {
    etat.vue = b.dataset.vue; popup.remove();
    document.querySelectorAll('[data-vue]').forEach(x => x.setAttribute('aria-selected', x === b));
    const rencontres = etat.vue === 'rencontres';
    $('#bloc-periode').hidden = !rencontres; $('#bloc-frequentation').hidden = rencontres;
    for (const id of ['groupes', 'groupes-nb', 'points']) map.setLayoutProperty(id, 'visibility', rencontres ? 'visible' : 'none');
    if (map.getLayer('mailles')) map.setLayoutProperty('mailles', 'visibility', rencontres ? 'none' : 'visible');
    // Les espèces sans colonne dans la grille ne comptent pas dans la vue Fréquentation : on le dit dans la liste.
    ul.querySelectorAll('li label').forEach(lab => { const k = lab.querySelector('input').dataset.k; lab.style.opacity = !rencontres && GRILLE && !GRILLE.cols.includes(k) ? 0.45 : 1; });
    maj();
  });

  // ---------- Les données : sources, lignes écartées, téléchargement ----------
  $('#apropos').innerHTML = `<p>${R.source}</p>
    <p>${nb(OBS.length + ECARTEES.length + TRAJET)} lignes lues dans le fichier des observations${EXPORT ? `, dont ${nb(TRAJET)} points de trajet (départ, prospection, arrêt, suite ou fin d'observation, retour)` : ''}, ${nb(OBS.length)} rencontres retenues${ECARTEES.length ? `, ${nb(ECARTEES.length)} écartées :` : '.'}</p>
    ${ECARTEES.length ? `<div class="ecartees">${ECARTEES.slice(0, 200).join('<br>')}</div>` : ''}
    <p>Chaque point est une rencontre notée en mer ; sa taille dit le nombre d'animaux. Les rencontres brutes suivent aussi les sorties des bateaux${GRILLE ? ' : la vue « Fréquentation » corrige cet effet' : ''}.</p>`;
  $('#telecharger').onclick = () => {
    const esc = v => /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const lignes = [entetesObs.join(';'), ...OBS.filter(garde).map(o => entetesObs.map(t => esc(o.l[t] || '')).join(';'))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'rencontres_globice.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // ---------- Téléphone : panneau repliable ----------
  $('#poignee').onclick = () => {
    const p = $('#panneau'), replie = p.classList.toggle('replie');
    $('#poignee').setAttribute('aria-expanded', !replie); $('#poignee-texte').textContent = replie ? 'Filtres et légende' : 'Réduire';
  };

  maj();
})();
