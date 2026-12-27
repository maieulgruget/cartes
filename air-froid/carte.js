/* Lac d'air froid, Chapelle-des-Bois : une nuit d'hiver dans une cuvette du Haut-Jura. Page autonome.
   donnees/cuvettes.json, creux.png, relief/ : calculés sur le LiDAR HD par relais/air_froid.py.
   donnees/nuit.csv : relevés de la station Infoclimat ; c'est le fichier à compléter (une ligne par relevé). */
(async function () {
  const $ = id => document.getElementById(id), NS = '\u202f', MOINS = '\u2212';
  const DEBUT = 17, FIN = 33, PLEIN = 21, LEVER = 32.32;            // heures depuis le 29 décembre à 0 h ; coucher à 16 h 57, lever à 8 h 19
  const [C, csv, liste, reperes, imCreux] = await Promise.all([
    fetch('donnees/cuvettes.json').then(r => r.json()), fetch('donnees/nuit.csv').then(r => r.text()), fetch('relief/liste.json').then(r => r.json()),
    fetch('donnees/reperes.geojson').then(r => r.json()), fetch('donnees/creux.png').then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]);
  const G = C.grande, JOUR0 = Date.UTC(2024, 11, 29);
  const RELEVES = csv.trim().split(/\r?\n/).slice(1).map(l => { const c = l.split(';'); return { h: (Date.parse(c[0] + ':00Z') - JOUR0) / 36e5, t: +c[1] }; }).sort((a, b) => a.h - b.h);
  const borne = (x, a, b) => Math.min(b, Math.max(a, x)), lisse = x => { x = borne(x, 0, 1); return x * x * (3 - 2 * x); };

  // ---------- température : d'un relevé au suivant, en ligne droite (il y en a un toutes les demi-heures) ----------
  function degres(h) {
    const i = RELEVES.findIndex(r => r.h >= h); if (i < 0) return RELEVES[RELEVES.length - 1].t; if (i === 0) return RELEVES[0].t;
    const a = RELEVES[i - 1], b = RELEVES[i]; return a.t + (b.t - a.t) * (h - a.h) / (b.h - a.h);
  }
  const releve = h => RELEVES.some(r => Math.abs(r.h - h) < .02);
  // part de la profondeur atteinte : vite d'abord, puis de moins en moins (durée supposée)
  const part = h => { const u = borne((h - DEBUT) / (PLEIN - DEBUT), 0, 1); return 1 - Math.pow(1 - u, 1.6); };
  const RAMPE = [[0, [222, 240, 247]], [-5, [178, 219, 236]], [-10, [104, 171, 216]], [-14, [58, 116, 191]], [-18, [44, 70, 150]], [-24, [44, 38, 112]]];
  function teinte(t) { let i = 0; while (i < RAMPE.length - 2 && t < RAMPE[i + 1][0]) i++; const [a, A] = RAMPE[i], [b, B] = RAMPE[i + 1], u = borne((t - a) / (b - a), 0, 1); return A.map((v, k) => v + (B[k] - v) * u); }
  const enHeure = h => { const m = Math.round(h * 60) % 1440, H = Math.floor(m / 60), M = m % 60; return H + NS + 'h' + (M ? NS + String(M).padStart(2, '0') : ''); };
  const enDegres = t => (t < -.05 ? MOINS : '') + Math.abs(t).toFixed(1).replace('.', ',') + NS + '°C', nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, NS);

  // ---------- relief : tuiles du dossier ; là où il n'y en a pas, on agrandit la tuile du dessus ----------
  const dispo = new Set(liste), memoire = new Map();
  const toile = (w, h) => { const c = document.createElement('canvas'); c.width = w || 256; c.height = h || 256; return c; };
  function decoder(cle) {
    if (!memoire.has(cle)) memoire.set(cle, (async () => {
      const im = await createImageBitmap(await (await fetch(`relief/${cle}.png`)).blob()), g = toile().getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0); const p = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) h[i] = p[4 * i] * 256 + p[4 * i + 1] + p[4 * i + 2] / 256 - 32768;
      return h;
    })());
    return memoire.get(cle);
  }
  const lire = (h, X, Y) => { X = borne(X, 0, 254.99); Y = borne(Y, 0, 254.99); const a = X | 0, b = Y | 0, u = X - a, w = Y - b, o = b * 256 + a; return (h[o] * (1 - u) + h[o + 1] * u) * (1 - w) + (h[o + 256] * (1 - u) + h[o + 257] * u) * w; };
  const MX = lo => (lo + 180) / 360, MY = la => (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2;
  async function altitude(lo, la) { for (let z = 14; z >= 9; z--) { const X = MX(lo) * 2 ** z, Y = MY(la) * 2 ** z, k = `${z}/${X | 0}/${Y | 0}`; if (dispo.has(k)) return lire(await decoder(k), X % 1 * 256 - .5, Y % 1 * 256 - .5); } return null; }
  maplibregl.addProtocol('relief', async q => {
    const [z, x, y] = q.url.replace('relief://', '').split('/').map(Number);
    if (dispo.has(`${z}/${x}/${y}`)) return { data: await (await fetch(`relief/${z}/${x}/${y}.png`)).arrayBuffer() };
    let k = 1; while (z - k >= 9 && !dispo.has(`${z - k}/${x >> k}/${y >> k}`)) k++;
    const h = z - k >= 9 ? await decoder(`${z - k}/${x >> k}/${y >> k}`) : null, c = toile(), g = c.getContext('2d'), im = g.createImageData(256, 256), e = 1 / (1 << k), x0 = (x - ((x >> k) << k)) * 256 * e, y0 = (y - ((y >> k) << k)) * 256 * e;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const v = (h ? lire(h, x0 + (i + .5) * e - .5, y0 + (j + .5) * e - .5) : 900) + 32768, o = 4 * (j * 256 + i); im.data[o] = v >> 8; im.data[o + 1] = v & 255; im.data[o + 2] = (v % 1) * 256; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0); return { data: await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer() };
  });

  // ---------- le lac peint ----------
  /* Une seule surface par cuvette, à la hauteur de l'heure. Dans la combe de Chapelle-des-Bois, la couleur est la température
     relevée à La Chaumoz, au bord de la cuvette (le fond n'a pas de thermomètre) ; dans les autres, sans relevé, un gris-bleu qui ne change pas. */
  const lac = (() => {
    const W = imCreux.width, H = imCreux.height, l = toile(W, H).getContext('2d', { willReadFrequently: true }); l.drawImage(imCreux, 0, 0);
    const p = l.getImageData(0, 0, W, H).data, image = toile(W, H), g = image.getContext('2d'), im = g.createImageData(W, H), pts = [], halo = [];
    for (let k = 0; k < W * H; k++) if (p[4 * k + 2] > 50) (p[4 * k + 2] > 225 ? halo : pts).push(k);
    const n = pts.length, d = new Float32Array(n), D = new Float32Array(n), combe = new Uint8Array(n), brume = new Float32Array(n);
    const alea = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }, bruit = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = lisse(x - a), v = lisse(y - b); return (alea(a, b) * (1 - u) + alea(a + 1, b) * u) * (1 - v) + (alea(a, b + 1) * (1 - u) + alea(a + 1, b + 1) * u) * v; };
    pts.forEach((k, i) => { const x = k % W, y = k / W | 0; d[i] = p[4 * k] / 4; D[i] = p[4 * k + 1] / 4; combe[i] = p[4 * k + 2] < 150; brume[i] = .62 * bruit(x / 26, y / 15) + .38 * bruit(x / 9 + 7, y / 6) - .5; });
    const [w, no, e, s] = C.cadre;
    return { image, coins: [[w, no], [e, no], [e, s], [w, s]],
      ici(lo, la) { const x = Math.floor((lo - w) / (e - w) * W), y = Math.floor((MY(la) - MY(no)) / (MY(s) - MY(no)) * H), k = 4 * (y * W + x); return x < 0 || y < 0 || x >= W || y >= H || p[k + 2] <= 50 || p[k + 2] > 225 ? null : { d: p[k] / 4, D: p[k + 1] / 4, combe: p[k + 2] < 150 }; },
      peindre(h) {
        const f = part(h), c = teinte(degres(h)), o = im.data, sombre = [c[0] * .5, c[1] * .56, c[2] * .74], AUTRE = [138, 164, 190], AUTRE2 = [96, 122, 152];
        for (let i = 0; i < n; i++) {
          const k = 4 * pts[i], z = d[i] - (1 - f) * D[i]; if (z <= 0 || f <= 0) { o[k + 3] = 0; continue; }
          const fondu = 1 - Math.exp(-z / 15), bord = z < 1.1 ? 1 - z / 1.1 : 0, A = combe[i] ? c : AUTRE, B = combe[i] ? sombre : AUTRE2, v = brume[i] * 40 * (1 - .35 * fondu);
          for (let j = 0; j < 3; j++) o[k + j] = borne((A[j] + (B[j] - A[j]) * fondu + v) * (1 - .75 * bord) + 255 * .75 * bord, 0, 255);
          o[k + 3] = 255 * (combe[i] ? .7 + .24 * fondu : .55 + .2 * fondu) * lisse(z / .5 + .25);
        }
        // le voile : l'air froid s'épaissit au-dessus du bord, sans hauteur calculée ; dessiné, pas mesuré
        const e = lisse((h - PLEIN) / 5);
        for (const q of halo) { const k = 4 * q; for (let j = 0; j < 3; j++) o[k + j] = c[j] * .45 + 255 * .55; o[k + 3] = 175 * e * p[k] / 255; }
        g.putImageData(im, 0, 0);
      } };
  })();

  // ---------- coupe ----------
  const coupe = $('coupe'), K = C.coupe, BAS = 1030, HAUT = 1330;
  let cx, cy;
  function tracerCoupe() {
    const w = coupe.clientWidth, h = coupe.clientHeight, L = K[K.length - 1][0]; coupe.setAttribute('viewBox', `0 0 ${w} ${h}`);
    cx = m => m / L * w; cy = a => h - (a - BAS) / (HAUT - BAS) * (h - 6);
    const sol = K.map(k => `${cx(k[0]).toFixed(1)},${cy(k[1]).toFixed(1)}`).join('L'), v = K.reduce((a, k) => Math.abs(k[0] - VILLAGE) < Math.abs(a[0] - VILLAGE) ? k : a);
    coupe.innerHTML = `<path class="sol" d="M0,${h}L${sol}L${w},${h}Z"/><g id="air"></g>`
      + `<path d="M${cx(v[0])},${cy(v[1]) - 1}v-9" stroke="#17263c" stroke-width="1.5"/><text class="fort" x="${cx(v[0]) + 2}" y="${cy(v[1]) - 15}" text-anchor="middle">le village</text>`
      + `<text class="doux" x="${w - 2}" y="${h - 8}" text-anchor="end" style="fill:#53647a">Risoux</text><text x="2" y="12">Coupe, hauteurs ×${Math.round((h - 6) / (HAUT - BAS) / (w / L))}</text><text class="doux" x="${cx(K.find(k => k[0] > VILLAGE && k[1] > 1240)[0]) - 8}" y="12" text-anchor="end">crêtes du Jura : plus de 0${NS}°C</text>`;
  }
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * 76490, (a[1] - b[1]) * 111132);
  const VILLAGE = C.coupe_ligne.slice(0, 4).reduce((s, p, i, t) => i ? s + dist(p, t[i - 1]) : 0, 0);
  function remplirCoupe(h) {
    const f = part(h), c = `rgb(${teinte(degres(h)).map(Math.round)})`; let s = '', suite = [], niveau = 0;
    const fermer = () => { if (suite.length > 1) { const a = cx(suite[0][0]), b = cx(suite[suite.length - 1][0]), y = cy(niveau); s += `<path class="air" fill="${c}" d="M${a},${y}L${suite.map(k => `${cx(k[0])},${cy(k[1])}`).join('L')}L${b},${y}Z"/><path class="surface" d="M${a},${y}H${b}"/>`; } suite = []; };
    for (const k of K) { const n = k.length > 2 ? G.bord - (1 - f) * k[2] : -1; if (k.length < 3 || k[1] >= n || f <= 0) { fermer(); continue; } if (suite.length && Math.abs(n - niveau) > .5) fermer(); niveau = n; suite.push(k); }
    fermer(); $('air').innerHTML = s;
  }

  // ---------- courbe des températures, à faire glisser ----------
  const svg = $('courbe'); let X, Y;
  function tracerCourbe() {
    const w = svg.clientWidth, h = svg.clientHeight, b = h - 17; svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    X = t => 9 + (t - DEBUT) / (FIN - DEBUT) * (w - 18); Y = t => 7 + (t + 3) / -16.6 * (b - 14);
    let d = ''; for (let t = DEBUT; t <= FIN + .01; t += .25) d += (d ? 'L' : 'M') + X(t).toFixed(1) + ',' + Y(degres(t)).toFixed(1);
    svg.innerHTML = `<rect class="nuit" x="0" y="0" width="${X(LEVER)}" height="${b}" rx="6"/>` + [17, 21, 25, 29, 33].map(t => `<text x="${X(t)}" y="${h - 1}" text-anchor="${t === 17 ? 'start' : t === 33 ? 'end' : 'middle'}" ${t === 17 ? 'dx="-9"' : t === 33 ? 'dx="9"' : ''}>${enHeure(t)}</text>`).join('')
      + `<path class="ligne" d="${d}"/>` + RELEVES.map(r => `<circle class="releve" cx="${X(r.h)}" cy="${Y(r.t)}" r="2.2"/>`).join('') + `<text x="${X(LEVER) - 8}" y="17" text-anchor="end">Température à La Chaumoz</text>`
      + `<line class="ici" id="ici" y1="2" y2="${b}"/><circle class="bille" id="bille" r="8"/>`;
  }

  // ---------- ce que dit la carte ----------
  function phrase(h) {
    const m = Math.round(part(h) * G.creux);
    if (h < 17.5) return 'Le soleil est couché. L\'air se refroidit au ras de la neige et descend vers le fond.';
    if (h < PLEIN - .15) return `Si rien ne brasse l'air, le froid monte dans la cuvette : ici, ${m}${NS}m au plus profond.`;
    if (h < 24) return `Pleine, la cuvette tiendrait ${Math.round(G.creux)}${NS}m d'air froid. Le surplus s'échapperait au nord.`;
    if (h < LEVER) return `L'air refroidit encore à La Chaumoz, alors qu'il fait plus de 0${NS}°C sur les crêtes.`;
    return `Le soleil est levé, mais le froid tient : La Chaumoz ne dépassera pas ${MOINS}0,4${NS}°C de la journée.`;
  }

  // ---------- carte ----------
  const TMS = 'https://data.geopf.fr/tms/1.0.0/IGNF_PLAN-IGN-HD/{z}/{x}/{y}.jpeg', PHOTO = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg';
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function placer() { const d = $('details'), o = d.open; d.open = false; document.documentElement.style.setProperty('--bas', $('panneau').offsetHeight + 'px'); d.open = o; }
  const VUE = () => { const c = $('carte'), k = Math.min(c.clientHeight / 460, c.clientWidth / 390); return { center: [6.0935, 46.6015], zoom: borne(12.25 + Math.log2(k), 11.6, 13.6), bearing: 112, pitch: 56 }; };
  $('chiffres').textContent = `${nb(G.surface_ha)}${NS}hectares, ${Math.round(G.creux)}${NS}m de creux, ${nb(G.volume_Mm3)}${NS}millions de m³ d'air. Son bord le plus bas est à ${nb(G.bord)}${NS}m. Elle reçoit l'air de ${nb(G.versants_km2)}${NS}km² de versants.`;
  if (innerWidth >= 900 && innerHeight >= 780) $('details').open = true;
  let t = DEBUT, fond = 'relief', joue = false, dernier = 0, attente = false;
  tracerCoupe(); tracerCourbe(); $('phrase').textContent = phrase(FIN - 5); placer();
  const ligne = c => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
  const map = window.map = new maplibregl.Map({
    container: 'carte', maxPitch: 72, minZoom: 10.8, maxZoom: 17, maxBounds: [[5.90, 46.49], [6.30, 46.73]], attributionControl: { compact: true }, ...VUE(),
    style: {
      version: 8, sources: {
        relief: { type: 'raster-dem', tiles: ['relief://{z}/{x}/{y}'], tileSize: 256, minzoom: 9, maxzoom: 14, encoding: 'terrarium', attribution: '© IGN' }, ombre: { type: 'raster-dem', tiles: ['relief://{z}/{x}/{y}'], tileSize: 256, minzoom: 9, maxzoom: 14, encoding: 'terrarium' },
        plan: { type: 'raster', tiles: [TMS], tileSize: 256, minzoom: 6, maxzoom: 18, attribution: '© IGN' }, photo: { type: 'raster', tiles: [PHOTO], tileSize: 256, minzoom: 6, maxzoom: 19, attribution: '© IGN' },
        lac: { type: 'canvas', canvas: lac.image, coordinates: lac.coins, animate: false }, reperes: { type: 'geojson', data: reperes },
        filets: { type: 'geojson', data: { type: 'FeatureCollection', features: C.filets.map(ligne) } }, debord: { type: 'geojson', lineMetrics: true, data: ligne(C.debord) }, coupeL: { type: 'geojson', data: ligne(C.coupe_ligne) } },
      terrain: { source: 'relief', exaggeration: 1 },
      sky: { 'sky-color': '#b9cfe2', 'horizon-color': '#f6ece2', 'fog-color': '#e9eef2', 'fog-ground-blend': .8, 'horizon-fog-blend': .6, 'sky-horizon-blend': .75 },
      layers: [
        { id: 'neige', type: 'background', paint: { 'background-color': '#eef2f5' } },
        // la douceur des hauteurs, en ocre très pâle
        { id: 'hauteurs', type: 'color-relief', source: 'ombre', paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], 800, '#e9eff4', 1075, '#eef2f5', 1150, '#f5f1ec', 1280, '#f8e6d6', 1400, '#f6d9c2'] } },
        { id: 'plan', type: 'raster', source: 'plan', layout: { visibility: 'none' }, paint: { 'raster-saturation': -.25, 'raster-fade-duration': 200 } },
        { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 200 } },
        { id: 'ombrage', type: 'hillshade', source: 'ombre', paint: { 'hillshade-method': 'standard', 'hillshade-exaggeration': .42, 'hillshade-illumination-direction': 230, 'hillshade-illumination-anchor': 'map', 'hillshade-shadow-color': '#5e7690', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#8ba0b5' } },
        { id: 'eau', type: 'fill', source: 'reperes', filter: ['==', ['get', 'genre'], 'eau'], paint: { 'fill-color': '#fff', 'fill-opacity': .9, 'fill-outline-color': '#8fb4cc' } },
        { id: 'lac', type: 'raster', source: 'lac', paint: { 'raster-fade-duration': 0 } },
        { id: 'bati', type: 'fill', source: 'reperes', filter: ['==', ['get', 'genre'], 'bati'], minzoom: 11.5, paint: { 'fill-color': '#3a4b62', 'fill-opacity': .8 } },
        { id: 'filets', type: 'line', source: 'filets', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3f86c6', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, .9, 14, 2], 'line-opacity': 0, 'line-opacity-transition': { duration: 0 }, 'line-dasharray': [0, 4, 3] } },
        { id: 'debord-halo', type: 'line', source: 'debord', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 7, 14, 22], 'line-blur': 5, 'line-opacity': 0, 'line-opacity-transition': { duration: 0 }, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(47,95,179,.75)', .55, 'rgba(90,150,210,.45)', 1, 'rgba(150,200,230,0)'] } },
        { id: 'debord', type: 'line', source: 'debord', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1f4390', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.6, 14, 3.4], 'line-opacity': 0, 'line-opacity-transition': { duration: 0 }, 'line-dasharray': [0, 4, 3] } }]
    }
  });
  map.touchZoomRotate.enableRotation();
  // Après un déplacement animé, MapLibre 5.24 garde figée l'altitude du centre, nulle si le relief n'était pas arrivé : on la libère.
  map.on('moveend', () => { if (map._elevationFreeze && !map.isMoving()) { map._elevationFreeze = false; map.triggerRepaint(); } });

  // ---------- noms ----------
  const poses = [];
  const poser = (cls, txt, ll, ancre, off) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = txt; const m = new maplibregl.Marker({ element: d, anchor: ancre || 'center', offset: off || [0, 0], opacityWhenCovered: '0.12' }).setLngLat(ll).addTo(map); poses.push(m); return m; };
  map.on('idle', () => { for (const m of poses) m.setLngLat(m.getLngLat()); });   // les étiquettes se recalent quand le relief finit d'arriver
  const mVillage = poser('lieu village', '', [6.1153, 46.6003], 'bottom', [0, -4]), mFond = poser('lieu fondlac', '', [6.0905, 46.6030]), mBord = poser('lieu', `Trop-plein${NS}: ${nb(G.bord)}${NS}m`, G.seuil, 'bottom', [0, -6]);
  poser('lieu eau', 'Lac des Mortes', [6.0986, 46.578]); poser('lieu eau second', 'Lac de Bellefontaine', [6.0918, 46.5727]);
  const eloigner = () => document.body.classList.toggle('loin', map.getZoom() < 12.9); map.on('zoomend', eloigner); eloigner();
  const mHaut = poser('lieu haut', '', [6.1330, 46.5890], 'bottom', [0, -4]); mHaut.getElement().textContent = 'Le Risoux';
  const STATION = [6.090816, 46.592783];   // position donnée par Infoclimat (décembre 2026)
  poser('station', '', STATION); poser('lieu', 'Station Infoclimat\nLa Chaumoz', STATION, 'left', [10, 0]);
  let point = null;
  async function toucher(lo, la) {
    const a = await altitude(lo, la); if (a === null) return; point = { lo, la, a, c: lac.ici(lo, la) };
    if (!point.m) { const d = document.createElement('div'); d.className = 'point'; point.m = new maplibregl.Marker({ element: d, anchor: 'bottom', offset: [0, -8] }).setLngLat([lo, la]).addTo(map); }
    direPoint();
  }
  function direPoint() {
    if (!point) return; const c = point.c, n = c ? c.d - (1 - part(t)) * c.D : 0;
    const texte = !c ? 'Hors des cuvettes : l\'air froid n\'y reste pas.' : n > .5 ? `Sous ${Math.round(n)}${NS}m d'air froid au plus${c.combe ? '' : ' (cuvette sans relevé)'}.` : part(t) < 1 ? 'Dans une cuvette, pas encore atteint.' : 'Au bord du lac.';
    point.m.getElement().innerHTML = `<b>${nb(point.a)}${NS}m</b>${texte}`;
  }
  map.on('click', e => { if (point) { point.m.remove(); const p = point; point = null; if (map.project([p.lo, p.la]).dist(e.point) < 40) return; } toucher(e.lngLat.lng, e.lngLat.lat); });

  // ---------- une heure de la nuit ----------
  const TIRETS = [[0, 4, 3], [.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, .5], [3, 4, 0], [0, .5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, .5]];
  let pas = 0, peintFin = 0, peintCout = 0, dit = '';
  function dessiner() {
    const debut = performance.now(), d = degres(t), img = map.getSource('lac'), lent = joue && debut - peintFin < peintCout;
    if (!lent) {
      lac.peindre(t); if (img && img.play) { img.play(); img.pause(); }
      peintFin = performance.now(); peintCout = peintFin - debut < 12 ? 30 : 2 * (peintFin - debut);
      const v = lisse((t - 17.05) / .5) * (1 - lisse((t - 20.6) / 1.6)), s = lisse((t - PLEIN + .15) / .8); // les filets s'éteignent une fois la cuvette pleine
      map.setPaintProperty('filets', 'line-opacity', .75 * v); map.setPaintProperty('debord-halo', 'line-opacity', s); map.setPaintProperty('debord', 'line-opacity', .95 * s);
      mBord.setOpacity(s > .3 ? '1' : '0', s > .3 ? '0.2' : '0');
      if (joue && !calme) { const k = TIRETS[pas = (pas + 1) % TIRETS.length]; if (v > .02) map.setPaintProperty('filets', 'line-dasharray', k); if (s > .02) map.setPaintProperty('debord', 'line-dasharray', k); }
      if (map.terrain) map.terrain.tileManager.freeRtt(); map.triggerRepaint();   // le relief garde en mémoire ce qui est posé dessus : on lui fait tout relire
    }
    remplirCoupe(t); $('ici').setAttribute('x1', X(t)); $('ici').setAttribute('x2', X(t)); $('bille').setAttribute('cx', X(t)); $('bille').setAttribute('cy', Y(d));
    const h = Math.round(t * 2) / 2, cle = String(h); if (cle === dit) { direPoint(); return; } dit = cle;
    const dh = degres(h), sur = releve(h), T = (sur ? '' : 'env. ') + (sur ? enDegres(dh) : MOINS + Math.round(-dh) + NS + '°C');
    $('heure').textContent = enHeure(h); $('temp').textContent = T; $('quoi').textContent = sur ? 'relevé à La Chaumoz' : 'estimé à La Chaumoz';
    const p = phrase(h); if ($('phrase').textContent !== p) $('phrase').textContent = p;
    mVillage.getElement().innerHTML = 'Chapelle-des-Bois'; const m = part(h) * G.creux; mFond.getElement().textContent = m > 6 ? `${Math.round(m)}${NS}m au plus` : '';
    $('pastille').style.background = `rgb(${teinte(degres(h)).map(Math.round)})`; svg.setAttribute('aria-valuenow', h); svg.setAttribute('aria-valuetext', `${enHeure(h)}, ${T}`); direPoint();
  }
  const aller = v => { t = borne(v, DEBUT, FIN); if (!attente) { attente = true; requestAnimationFrame(() => { attente = false; dessiner(); }); } };
  function boucle(h) { if (!joue) return; const dt = Math.min(80, h - (dernier || h)); dernier = h; t += dt / 1000 * (t < PLEIN + .5 ? .62 : 1.15); if (t >= FIN) { t = FIN; arreter(); } dessiner(); requestAnimationFrame(boucle); }
  function lancer() { if (t >= FIN - .2) t = DEBUT; joue = true; dernier = 0; $('picto').setAttribute('d', 'M7 5h4v14H7zM13 5h4v14h-4z'); $('jouer').setAttribute('aria-label', 'Arrêter la nuit'); requestAnimationFrame(boucle); }
  function arreter() { joue = false; peintCout = 0; $('picto').setAttribute('d', 'M8 5v14l11-7z'); $('jouer').setAttribute('aria-label', 'Lancer la nuit'); }
  $('jouer').onclick = () => { if (joue) { arreter(); aller(t); } else lancer(); };
  const depuis = e => DEBUT + (e.clientX - svg.getBoundingClientRect().left - 9) / (svg.clientWidth - 18) * (FIN - DEBUT);
  svg.addEventListener('pointerdown', e => { arreter(); svg.setPointerCapture(e.pointerId); aller(depuis(e)); });
  svg.addEventListener('pointermove', e => { if (svg.hasPointerCapture(e.pointerId)) aller(depuis(e)); });
  svg.addEventListener('keydown', e => { const d = { ArrowLeft: -.5, ArrowDown: -.5, ArrowRight: .5, ArrowUp: .5, PageDown: -2, PageUp: 2 }[e.key]; if (d) { e.preventDefault(); arreter(); aller(Math.round(t * 2) / 2 + d); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); arreter(); aller(e.key === 'Home' ? DEBUT : FIN); } });

  function choisirFond(f) {
    fond = f; for (const b of document.querySelectorAll('.fond button')) b.setAttribute('aria-pressed', b.dataset.fond === f);
    for (const id of ['plan', 'photo']) map.setLayoutProperty(id, 'visibility', id === f ? 'visible' : 'none');
    map.setPaintProperty('ombrage', 'hillshade-exaggeration', f === 'relief' ? .42 : f === 'plan' ? .16 : 0); map.setLayoutProperty('bati', 'visibility', f === 'relief' ? 'visible' : 'none'); map.setLayoutProperty('eau', 'visibility', f === 'relief' ? 'visible' : 'none');
  }
  document.querySelector('.fond').onclick = e => { const b = e.target.closest('button'); if (b) choisirFond(b.dataset.fond); };
  let relief = true;
  $('b3d').onclick = () => { relief = !relief; $('b3d').setAttribute('aria-pressed', relief); map.setTerrain(relief ? { source: 'relief', exaggeration: 1 } : null); map.easeTo({ pitch: relief ? 56 : 0, bearing: relief ? 112 : 0, duration: calme ? 0 : 800 }); };
  $('bVue').onclick = () => map.easeTo({ ...VUE(), ...(relief ? {} : { pitch: 0, bearing: 0 }), duration: calme ? 0 : 900 });
  const refaire = () => { tracerCoupe(); tracerCourbe(); placer(); map.resize(); dit = ''; aller(t); };
  addEventListener('resize', refaire); document.fonts.ready.then(refaire);
  map.on('load', () => {
    map.jumpTo(VUE()); const vu = new URLSearchParams(location.search), h = parseFloat(vu.get('h'));
    if (['plan', 'photo'].includes(vu.get('fond'))) choisirFond(vu.get('fond'));
    if (h >= 0) { t = borne(h < 12 ? h + 24 : h, DEBUT, FIN); dessiner(); } else { dessiner(); if (calme) { t = 25; dessiner(); } else map.once('idle', () => { if (!joue && t === DEBUT) lancer(); }); }
    document.body.dataset.pret = 1;
  });
})();
