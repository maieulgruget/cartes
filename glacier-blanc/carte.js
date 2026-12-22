/* Glacier Blanc : la langue du glacier de 1815 à 2025. Page autonome (aucun service hors IGN pour les images).
   donnees/langue.json : axe du glacier, largeur de la glace de part et d'autre à chaque date tracée.
   donnees/front.csv   : position du front, année par année ; c'est le fichier à compléter avec les relevés du Parc. */
(async function () {
  const $ = id => document.getElementById(id);
  const DEBUT = 1815, FIN = 2025;
  const [L, csv, liste] = await Promise.all([
    fetch('donnees/langue.json').then(r => r.json()), fetch('donnees/front.csv').then(r => r.text()), fetch('relief/liste.json').then(r => r.json())]);
  const serie = csv.trim().split(/\r?\n/).slice(1).map(l => { const c = l.split(';'); return { an: +c[0], pos: +c[1], recul: +c[2], photo: /photo/.test(c[3]) }; });

  // ---------- fonds : photos et cartes de l'IGN ----------
  const O = 'ORTHOIMAGERY.ORTHOPHOTOS', H = 'BDORTHOHISTORIQUE';
  const FONDS = {
    auj: { couche: O, fmt: 'jpeg', style: 'normal', max: 19 },
    1853: { nom: 'carte', quand: "carte d'état-major, milieu du XIXᵉ siècle", couche: 'GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', fmt: 'jpeg', style: 'normal', max: 15 },
    1930: { nom: 'carte', quand: 'carte au 1/50 000 éditée vers 1950, front de 1930', couche: 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', fmt: 'jpeg', style: 'SCAN50_1950', max: 15 },
    1952: { quand: "photo d'août 1952", couche: O + '.1950-1965', fmt: 'png', style: H, max: 18 },
    1981: { quand: "photo de l'été 1981", couche: O + '.1965-1980', fmt: 'png', style: H, max: 18 },
    2003: { quand: "photo de l'été 2003", couche: O + '2000-2005', fmt: 'jpeg', style: 'normal', max: 18 },
    2009: { quand: "photo d'août 2009", couche: O + '2006-2010', fmt: 'jpeg', style: 'normal', max: 18 },
    2015: { quand: 'photo de juillet 2015', couche: O + '2011-2015', fmt: 'jpeg', style: 'normal', max: 18 },
    2018: { quand: "photo d'août 2018", couche: O + '2016-2020', fmt: 'jpeg', style: 'normal', max: 19 },
    2022: { quand: "photo de l'été 2022", couche: O + '2021-2023', fmt: 'jpeg', style: 'normal', max: 19 },
    2025: { quand: 'photo de juillet 2025', couche: O + '.ORTHO-EXPRESS.2025', fmt: 'jpeg', style: 'normal', max: 19, terne: true }
  };
  const ANS = Object.keys(FONDS).filter(k => k !== 'auj').map(Number);
  const QUAND2 = { 2013: "photo d'août 2013" };
  const tuile = f => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${f.couche}&STYLE=${f.style}&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/${f.fmt}`;

  // Repères du cahier « Les glaciers » du Parc (2005) et de la série publiée.
  const REPERES = [
    [1815, 1824, "Fin du petit âge glaciaire : la glace descend jusqu'à l'actuel refuge Cézanne."],
    [1874, 1880, 'Vers 1876, il se sépare de son voisin, le glacier Noir.'],
    [1890, 1898, 'Petite crue : le glacier regagne plus de 100 m.'],
    [1920, 1923, "1921 marque la fin d'une avancée."],
    [1945, 1950, 'Fort recul des années 1940.'],
    [1979, 1987, "Dernière crue du glacier, jusqu'en 1986."],
    [2003, 2004, '2003 : 100 m perdus en une seule année.'],
    [2019, 2020, '2019 : 59 m perdus dans l\'année, selon le Parc.']
  ];

  // ---------- forme de la glace à une date ----------
  const pas = L.pas, cles = Object.keys(L.contours).map(Number).sort((a, b) => a - b);
  const DEG = 111319.49, COS = Math.cos(44.935 * Math.PI / 180);
  const lisse = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const lire = (v, i) => { if (i <= 0) return v[0]; const n = v.length - 1; if (i >= n) return v[n]; const k = i | 0; return v[k] + (v[k + 1] - v[k]) * (i - k); };
  function autour(t) { let i = 0; while (i < serie.length - 2 && serie[i + 1].an <= t) i++; return [serie[i], serie[i + 1]]; }
  function position(t) { const [a, b] = autour(t); const k = Math.min(1, Math.max(0, (t - a.an) / (b.an - a.an))); return a.pos + (b.pos - a.pos) * k; }
  function pointAxe(s) { const i = Math.min(L.axe.length - 1.001, Math.max(0, s / pas)), k = i | 0, u = i - k, a = L.axe[k], b = L.axe[k + 1]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }
  const ecart = p => Math.hypot((p[0] - L.axe[0][0]) * DEG * COS, (p[1] - L.axe[0][1]) * DEG), E0 = ecart(L.haut[0]), W0 = ecart(L.haut[L.haut.length - 1]);
  function rives(t) {
    let j = 0; while (j < cles.length - 2 && cles[j + 1] <= t) j++;
    const A = L.contours[cles[j]], B = L.contours[cles[j + 1]], u = Math.min(1, Math.max(0, (t - cles[j]) / (cles[j + 1] - cles[j])));
    const f = L.ref + position(t), n = Math.floor(f / pas), est = [], ouest = [];
    const cote = K => { const d = K.s - f, l = Math.max(300, 1.8 * Math.abs(d)); return s => (s + d * lisse(1 - (f - s) / l)) / pas; };
    const ia = cote(A), ib = cote(B);
    for (let i = 0; i <= n; i++) {
      const s = i * pas, a = ia(s), b = ib(s), r = lisse(s / 260); // les premiers mètres rejoignent le contour fixe du haut
      const e = E0 * (1 - r) + r * (lire(A.e, a) * (1 - u) + lire(B.e, b) * u), w = W0 * (1 - r) + r * (lire(A.w, a) * (1 - u) + lire(B.w, b) * u);
      const c = L.axe[Math.min(i, L.axe.length - 1)], N = L.normale[Math.min(i, L.normale.length - 1)];
      est.push([c[0] + e * N[0] / (DEG * COS), c[1] + e * N[1] / DEG]); ouest.push([c[0] - w * N[0] / (DEG * COS), c[1] - w * N[1] / DEG]);
    }
    return { est, ouest, bout: pointAxe(f), f };
  }
  const amont = L.haut.slice().reverse();
  function glace(t) { const r = rives(t), a = [...r.est, r.bout, ...r.ouest.reverse(), ...amont]; a.push(a[0]); return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [a] } }; }
  // l'arc du front : la rive sur les derniers mètres, de chaque côté
  function arc(t, m) { const r = rives(t), k = Math.max(0, r.est.length - Math.round(m / pas)); return [...r.est.slice(k), r.bout, ...r.ouest.slice(k).reverse()]; }

  // ---------- relief : tuiles du dossier ; là où il n'y en a pas, on agrandit la tuile du dessus ----------
  const dispo = new Set(liste), memoire = new Map();
  const toile = () => { const c = document.createElement('canvas'); c.width = c.height = 256; return c; };
  function decoder(cle) {
    if (!memoire.has(cle)) memoire.set(cle, (async () => {
      const im = await createImageBitmap(await (await fetch(`relief/${cle}.png`)).blob()), g = toile().getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0); const p = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) h[i] = p[4 * i] * 256 + p[4 * i + 1] + p[4 * i + 2] / 256 - 32768;
      return h;
    })());
    return memoire.get(cle);
  }
  maplibregl.addProtocol('relief', async q => {
    const [z, x, y] = q.url.replace('relief://', '').split('/').map(Number);
    if (dispo.has(`${z}/${x}/${y}`)) return { data: await (await fetch(`relief/${z}/${x}/${y}.png`)).arrayBuffer() };
    let k = 1; while (z - k >= 9 && !dispo.has(`${z - k}/${x >> k}/${y >> k}`)) k++;
    const h = z - k >= 9 ? await decoder(`${z - k}/${x >> k}/${y >> k}`) : null, c = toile(), g = c.getContext('2d'), im = g.createImageData(256, 256), e = 1 / (1 << k);
    const x0 = (x - ((x >> k) << k)) * 256 * e, y0 = (y - ((y >> k) << k)) * 256 * e;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      let v = 1800;
      if (h) { const X = Math.min(254.99, Math.max(0, x0 + (i + .5) * e - .5)), Y = Math.min(254.99, Math.max(0, y0 + (j + .5) * e - .5)), a = X | 0, b = Y | 0, u = X - a, w = Y - b, o = b * 256 + a;
        v = (h[o] * (1 - u) + h[o + 1] * u) * (1 - w) + (h[o + 256] * (1 - u) + h[o + 257] * u) * w; }
      v += 32768; const o = 4 * (j * 256 + i); im.data[o] = v >> 8; im.data[o + 1] = v & 255; im.data[o + 2] = (v % 1) * 256; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { data: await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer() };
  });

  // ---------- courbe ----------
  const svg = $('courbe'); let X, Y;
  function tracerCourbe() {
    const w = svg.clientWidth, h = svg.clientHeight, b = h - 18, max = 2900; svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    X = t => 6 + (t - DEBUT) / (FIN - DEBUT) * (w - 12); Y = r => 8 + r / max * (b - 8);
    const pt = p => `${X(p.an).toFixed(1)},${Y(p.recul).toFixed(1)}`; let plein = '', trou = '';
    for (let i = 1; i < serie.length; i++) { const seg = `M${pt(serie[i - 1])}L${pt(serie[i])}`; if (serie[i].an - serie[i - 1].an > 10) trou += seg; else plein += seg; }
    svg.innerHTML = [1850, 1900, 1950, 2000].map(a => `<line class="grad" x1="${X(a)}" x2="${X(a)}" y1="4" y2="${b}"/><text class="axe" x="${X(a)}" y="${h - 3}" text-anchor="middle">${a}</text>`).join('')
      + `<path class="aire" d="M${X(DEBUT)},${b}L${serie.map(pt).join('L')}L${X(FIN)},${b}Z"/><path class="trou" d="${trou}"/><path class="ligne" d="${plein}"/>`
      + ANS.map(a => `<circle class="photo" cx="${X(a)}" cy="${Y(1670 - position(a))}" r="3.6"/>`).join('')
      + `<text class="axe" x="${X(1822)}" y="${b - 6}">longueur de glace</text><line class="ici" id="ici" y1="2" y2="${b}"/><circle class="bille" id="bille" r="8"/>`;
  }

  // ---------- état ----------
  let t = DEBUT, fond = 'auj', montre = 'auj', joue = false, dernier = 0, attente = false, retrait = {};
  const nb = n => (Math.round(n / 10) * 10).toLocaleString('fr-FR').replace(/\s/g, '\u202f');
  const image = an => ANS.reduce((a, b) => Math.abs(b - an) < Math.abs(a - an) ? b : a);
  function mettreFond() {
    const v = fond === 'auj' ? 'auj' : String(image(Math.round(t))); if (v === montre) return;
    const avant = montre; montre = v; clearTimeout(retrait[v]);
    map.setLayoutProperty('f' + v, 'visibility', 'visible'); map.moveLayer('f' + v, 'glace'); map.setPaintProperty('f' + v, 'raster-opacity', 1);
    retrait[avant] = setTimeout(() => { if (montre !== avant) { map.setPaintProperty('f' + avant, 'raster-opacity', 0); map.setLayoutProperty('f' + avant, 'visibility', 'none'); } }, 1800);
    map.setPaintProperty('glace', 'fill-opacity', fond === 'auj' ? .8 : 0);
  }
  function dire(an) {
    const [a, b] = autour(an), exact = a.an === an ? a : b.an === an ? b : null, r = 1670 - position(an);
    $('phrase').innerHTML = an === DEBUT ? 'Le point de départ : <b>le front le plus bas de la série</b>.' : `Le front a reculé de <b>${nb(r)} m</b> depuis 1815.`;
    const rep = REPERES.find(p => an >= p[0] && an <= p[1]);
    const src = exact ? (exact.photo ? `Lu sur la ${(FONDS[an] && FONDS[an].quand) || QUAND2[an]}.` : 'Position publiée par les glaciologues.') : `Position estimée entre ${a.an} et ${b.an}.`;
    const vu = fond === 'ep' ? ` Fond : ${FONDS[image(an)].quand}.` : '';
    $('statut').textContent = (rep && !joue ? rep[2] + ' ' : rep ? rep[2] : '') + (rep && joue ? '' : src + vu);
  }
  // ---------- carte ----------
  const large = matchMedia('(min-width: 900px)'), calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Téléphone debout : la carte s'arrête au-dessus du panneau fermé ; le détail des sources, ouvert, passe par-dessus.
  function placer() { const d = $('details'), o = d.open; d.open = false; document.documentElement.style.setProperty('--bas', $('panneau').offsetHeight + 'px'); d.open = o; }
  const VUE = () => { const c = $('carte'), h = c.clientHeight; return { center: [6.4088, 44.9302], zoom: Math.min(14.2, 12.92 + Math.log2(h / 500)), bearing: -24, pitch: 50 }; };
  const sources = {}, couches = [];
  for (const k in FONDS) {
    sources['f' + k] = { type: 'raster', tiles: [tuile(FONDS[k])], tileSize: 256, minzoom: 6, maxzoom: FONDS[k].max, attribution: '© IGN' };
    couches.push({ id: 'f' + k, type: 'raster', source: 'f' + k, layout: { visibility: k === 'auj' ? 'visible' : 'none' },
      paint: { 'raster-opacity': k === 'auj' ? 1 : 0, 'raster-opacity-transition': { duration: 500 }, 'raster-fade-duration': 0, ...(FONDS[k].terne ? { 'raster-contrast': .3, 'raster-saturation': .25 } : {}) } });
  }
  tracerCourbe(); dire(DEBUT); placer();
  const vide = { type: 'FeatureCollection', features: [] };
  const map = window.map = new maplibregl.Map({
    container: 'carte', maxPitch: 72, minZoom: 11.5, maxZoom: 17.5, maxBounds: [[6.22, 44.84], [6.56, 45.03]], attributionControl: { compact: true }, ...VUE(),
    style: {
      version: 8, sources: { ...sources, relief: { type: 'raster-dem', tiles: ['relief://{z}/{x}/{y}'], tileSize: 256, minzoom: 9, maxzoom: 14, encoding: 'terrarium' },
        glace: { type: 'geojson', data: vide }, traces: { type: 'geojson', data: vide } },
      terrain: { source: 'relief', exaggeration: 1 },
      sky: { 'sky-color': '#a9cbe0', 'horizon-color': '#eef4f7', 'fog-color': '#e4ebee', 'fog-ground-blend': .75, 'horizon-fog-blend': .6, 'sky-horizon-blend': .7 },
      layers: [{ id: 'papier', type: 'background', paint: { 'background-color': '#dfe6e9' } }, ...couches,
        { id: 'glace', type: 'fill', source: 'glace', paint: { 'fill-color': '#eef8fd', 'fill-opacity': .8, 'fill-opacity-transition': { duration: 400 } } },
        { id: 'glace-ombre', type: 'line', source: 'glace', paint: { 'line-color': '#ffffff', 'line-width': 4.5, 'line-opacity': .75 }, layout: { 'line-join': 'round' } },
        { id: 'glace-bord', type: 'line', source: 'glace', paint: { 'line-color': '#1c7fb8', 'line-width': 2 }, layout: { 'line-join': 'round' } },
        { id: 'traces-halo', type: 'line', source: 'traces', filter: ['<=', ['get', 'an'], 0], paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': .7 }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
        { id: 'traces', type: 'line', source: 'traces', filter: ['<=', ['get', 'an'], 0], paint: { 'line-color': '#7a2f86', 'line-width': 2.2 }, layout: { 'line-cap': 'round', 'line-join': 'round' } }]
    }
  });
  map.touchZoomRotate.enableRotation();
  // Après un déplacement animé, MapLibre 5.24 garde figée l'altitude du centre, nulle si le relief n'était pas arrivé (bouton 3D) : on la libère.
  map.on('moveend', () => { if (map._elevationFreeze && !map.isMoving()) { map._elevationFreeze = false; map.triggerRepaint(); } });

  // ---------- noms de lieux et fronts laissés derrière ----------
  const poses = [];
  const poser = (cls, txt, ll, ancre, off) => { const d = document.createElement('div'); d.className = cls; d.textContent = txt; const m = new maplibregl.Marker({ element: d, anchor: ancre || 'left', offset: off || [0, 0], opacityWhenCovered: '0.15' }).setLngLat(ll).addTo(map); poses.push(m); return m; };
  // les étiquettes se recalent quand le relief finit d'arriver : posées avant, elles restent à l'altitude zéro
  map.on('idle', () => { for (const m of poses) m.setLngLat(m.getLngLat()); });
  poser('lieu', 'Refuge du\nGlacier Blanc', [6.41172, 44.93747], 'left', [-4, 0]);
  poser('lieu', 'Refuge Cézanne', [6.41568, 44.91792], 'left', [-4, 0]);
  poser('lieu sommet', 'Barre des Écrins 4102 m', [6.35989, 44.92237], 'left', [-5, 0]);
  poser('lieu eau', 'Glacier Noir', [6.3965, 44.9184], 'center');
  const LAISSES = [1815, 1853, 1876, 1904, 1930, 1952, 1981, 2003, 2009, 2018, 2025];
  const etiquettes = LAISSES.map(an => { const a = arc(an, 90), m = poser('trace', an, a[a.length - 1], 'right', [-5, 0]); m.getElement().style.opacity = 0; return { an, m }; });

  let anDit = null;
  function dessiner(force) {
    const an = Math.round(t);
    map.getSource('glace').setData(glace(t));
    $('ici').setAttribute('x1', X(t)); $('ici').setAttribute('x2', X(t)); $('bille').setAttribute('cx', X(t)); $('bille').setAttribute('cy', Y(1670 - position(t)));
    if (an === anDit && !force) return; anDit = an;
    $('annee').textContent = an; svg.setAttribute('aria-valuenow', an); dire(an); svg.setAttribute('aria-valuetext', `${an}, ${$('phrase').textContent}`);
    for (const id of ['traces', 'traces-halo']) map.setFilter(id, ['<=', ['get', 'an'], an]);
    for (const e of etiquettes) e.m.setOpacity(e.an <= an ? '1' : '0', e.an <= an ? '0.2' : '0');
    for (const b of $('dates').children) b.setAttribute('aria-pressed', +b.dataset.an === an);
    mettreFond();
  }
  const aller = (v, force) => { t = Math.min(FIN, Math.max(DEBUT, v)); if (!attente) { attente = true; requestAnimationFrame(() => { attente = false; dessiner(force); }); } };

  // lecture : treize ans par seconde
  function boucle(h) { if (!joue) return; const dt = Math.min(80, h - (dernier || h)); dernier = h; t += dt / 1000 * 13; if (t >= FIN) { t = FIN; arreter(); } dessiner(!joue); requestAnimationFrame(boucle); }
  function lancer() { if (t >= FIN - .5) t = DEBUT; joue = true; dernier = 0; $('picto').setAttribute('d', 'M7 5h4v14H7zM13 5h4v14h-4z'); $('jouer').setAttribute('aria-label', "Arrêter l'animation"); requestAnimationFrame(boucle); }
  function arreter() { joue = false; $('picto').setAttribute('d', 'M8 5v14l11-7z'); $('jouer').setAttribute('aria-label', "Lancer l'animation"); }
  $('jouer').onclick = () => { if (joue) { arreter(); aller(Math.round(t), true); } else lancer(); };

  // la courbe se fait glisser
  const depuis = e => Math.round(DEBUT + (e.clientX - svg.getBoundingClientRect().left - 6) / (svg.clientWidth - 12) * (FIN - DEBUT));
  svg.addEventListener('pointerdown', e => { arreter(); svg.setPointerCapture(e.pointerId); aller(depuis(e), true); });
  svg.addEventListener('pointermove', e => { if (svg.hasPointerCapture(e.pointerId)) aller(depuis(e)); });
  svg.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key]; if (d) { e.preventDefault(); arreter(); aller(Math.round(t) + d); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); arreter(); aller(e.key === 'Home' ? DEBUT : FIN); } });

  $('dates').innerHTML = ANS.map(a => `<button type="button" data-an="${a}">${a}${FONDS[a].nom ? `<small>${FONDS[a].nom}</small>` : ''}</button>`).join('');
  $('dates').onclick = e => { const b = e.target.closest('button'); if (!b) return; arreter(); choisirFond('ep'); aller(+b.dataset.an, true); };
  function choisirFond(f) { fond = f; for (const b of document.querySelectorAll('.fond button')) b.setAttribute('aria-pressed', b.dataset.fond === f); }
  document.querySelector('.fond').onclick = e => { const b = e.target.closest('button'); if (b) { choisirFond(b.dataset.fond); aller(t, true); } };

  let relief = true;
  $('b3d').onclick = () => { relief = !relief; $('b3d').setAttribute('aria-pressed', relief); map.setTerrain(relief ? { source: 'relief', exaggeration: 1 } : null); map.easeTo({ pitch: relief ? 50 : 0, duration: calme ? 0 : 800 }); };
  $('bVue').onclick = () => map.easeTo({ ...VUE(), pitch: relief ? 50 : 0, duration: calme ? 0 : 900 });
  addEventListener('resize', () => { tracerCourbe(); placer(); map.resize(); aller(t, true); });

  map.on('load', () => {
    map.getSource('traces').setData({ type: 'FeatureCollection', features: LAISSES.map(an => ({ type: 'Feature', properties: { an }, geometry: { type: 'LineString', coordinates: arc(an, 90) } })) });
    map.jumpTo(VUE());
    const vu = new URLSearchParams(location.search), an = +vu.get('an');
    if (vu.get('fond') === 'epoque') choisirFond('ep');
    if (an >= DEBUT && an <= FIN) { t = an; dessiner(true); } else { dessiner(true); if (!calme) map.once('idle', () => { if (!joue && t === DEBUT) lancer(); }); }
    document.body.dataset.pret = 1;
  });
})();
