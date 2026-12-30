/* Tempête Éric : à quelle heure ça tape. Page autonome.
   donnees/ est écrit par relais/tempete.py : prevision.json (le calcul, sa grille), rafales.webp (24 grilles l'une sous l'autre, rafale en km/h divisée par deux),
   sens.webp (d'où vient le vent, degrés divisés par deux), lignes.json (heure du pic), isobares.json, et mesures.json une fois la tempête passée.
   L'heure h va de h à h + 1, heure de Paris. ?donnees=dossier/ lit un autre jeu de données. */
(async function () {
  'use strict';
  const $ = q => document.getElementById(q), NS = '\u202f', borne = (x, a, b) => Math.max(a, Math.min(b, x)), RAD = Math.PI / 180;
  const D = (new URLSearchParams(location.search).get('donnees') || 'donnees/').replace(/^(https?:)?\/\/.*/, 'donnees/');
  const json = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  async function grille(f, l) {      // le rouge de l'image, tel quel
    const b = await fetch(D + f, { cache: 'no-cache' }).then(r => r.blob()), im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas');
    c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const p = x.getImageData(0, 0, c.width, c.height).data, o = new Uint8Array(p.length / 4);
    for (let i = 0; i < o.length; i++) o[i] = p[4 * i]; if (im.width !== l) throw new Error(f + ' : largeur'); return o;
  }
  let P, G, R, V, L, I, M = null;
  try {
    [P, G, L, I] = await Promise.all([json(D + 'prevision.json'), json('carte.json'), json(D + 'lignes.json'), json(D + 'isobares.json')]);
    [R, V] = await Promise.all([grille('rafales.webp', P.nx), grille('sens.webp', P.sens.nx)]);
  } catch (e) { $('nom').textContent = 'La prévision n\'a pas pu être lue'; $('dit').textContent = 'Vérifie la connexion, puis recharge la page.'; return; }
  try { M = await json(D + 'mesures.json'); } catch (e) { M = null; }

  const [O, S, E, N] = P.cadre, { nx, ny } = P, taille = nx * ny, FEU = '#d9430f', EAU = '#12796c', ENCRE = '#1c2340';
  const CL = [[0, '#edf2f3'], [70, '#d5e3e9'], [80, '#b6d0dd'], [90, '#91b9d0'], [100, '#6d9abf'], [110, '#5276a9'], [120, '#44528f'], [130, '#3a2d6b']], RVB = CL.map(c => [1, 3, 5].map(i => parseInt(c[1].slice(i, i + 2), 16)));
  const classe = v => { let i = CL.length - 1; while (i && v < CL[i][0]) i--; return i; };
  const jour = new Date(P.jour + 'T12:00:00'), enDate = (d, o) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...o }).format(d), hh = h => h + NS + 'h', entre = (h, f = h) => `entre ${hh(h)} et ${f === 23 ? 'minuit' : hh(f + 1)}`;
  const premier = s => s.replace(/\b1 (?=janvier)/, '1er '); { const t = premier(enDate(jour, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })); $('sous').textContent = t[0].toUpperCase() + t.slice(1); }

  // La plus forte rafale de la journée, en chaque point
  const max = new Uint8Array(taille); for (let h = 0; h < 24; h++) for (let k = 0, o = h * taille; k < taille; k++) if (R[o + k] > max[k]) max[k] = R[o + k];
  const point = (lo, la) => { const i = Math.round((lo - O) / P.maille), j = Math.round((N - la) / P.maille); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const serie = k => Array.from({ length: 24 }, (_, h) => 2 * R[h * taille + k]), sommet = s => s.reduce((a, v, h) => (v != null && (s[a] == null || v > s[a]) ? h : a), 0);
  /** Les heures du pic : la plus forte, et ses voisines si elles la valent à 2 km/h près. */
  const plage = s => { let a = sommet(s), b = a; const m = s[a] - 2; while (a > 0 && s[a - 1] >= m) a--; while (b < 23 && s[b + 1] >= m) b++; return [a, b]; };
  const ROSE = ['du nord', 'du nord-est', 'd\'est', 'du sud-est', 'du sud', 'du sud-ouest', 'd\'ouest', 'du nord-ouest'];
  const sens = (h, lo, la) => { const q = P.sens, i = borne(Math.round((lo - O) / q.pas), 0, q.nx - 1), j = borne(Math.round((N - la) / q.pas), 0, q.ny - 1); return 2 * V[(h * q.ny + j) * q.nx + i]; }, rose = d => 'vent ' + ROSE[Math.round(d / 45) % 8];

  // ---------- la nappe : une couleur par classe, interpolée entre les points du modèle ; les rangées suivent la projection de la carte ----------
  const my = la => Math.asinh(Math.tan(la * RAD)), W = 1200, H = Math.round(W * (my(N) - my(S)) / ((E - O) * RAD)), nappe = document.createElement('canvas'); nappe.width = W; nappe.height = H;
  const enc = nappe.getContext('2d'), im = enc.createImageData(W, H), px = new Uint32Array(im.data.buffer), COUL = new Uint32Array(150).map((_, v) => { const c = RVB[classe(v)]; return (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]; });
  const cx = Array.from({ length: W }, (_, i) => { const f = borne((i + .5) / W * (nx - 1), 0, nx - 1.001); return [f | 0, f % 1]; }), cy = Array.from({ length: H }, (_, j) => { const la = Math.atan(Math.sinh(my(N) - (j + .5) / H * (my(N) - my(S)))) / RAD, f = borne((N - la) / P.maille, 0, ny - 1.001); return [f | 0, f % 1]; });
  const ix = Int16Array.from(cx, c => c[0]), fx = Float32Array.from(cx, c => c[1]);
  // Les valeurs vont de 2 en 2 : le bord d'une classe passe à mi-chemin de deux valeurs (d'où le + 1), sinon il suit la grille en escalier.
  function peindre(h) {
    const T = h == null ? max : R, o = h == null ? 0 : h * taille;
    for (let j = 0, k = 0; j < H; j++) { const a = o + cy[j][0] * nx, b = a + nx, v = cy[j][1]; for (let i = 0; i < W; i++, k++) { const p = ix[i], u = fx[i], n = T[a + p] + (T[a + p + 1] - T[a + p]) * u, s = T[b + p] + (T[b + p + 1] - T[b + p]) * u; px[k] = COUL[2 * (n + (s - n) * v) + 1 | 0]; } }
    enc.putImageData(im, 0, 0); const src = carte.getSource('nappe'); if (src) { src.play(); src.pause(); }
  }

  // ---------- la carte ----------
  const vide = { type: 'FeatureCollection', features: [] }, POLICE = ['gras'], halo = l => ({ 'text-color': ENCRE, 'text-halo-color': 'rgba(255,255,255,.92)', 'text-halo-width': l || 1.6 });
  const flecheImage = () => { const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.translate(24, 24); x.beginPath(); x.moveTo(0, 20); x.lineTo(0, -10); x.strokeStyle = '#fff'; x.lineWidth = 9; x.lineCap = 'round'; x.stroke(); x.beginPath(); x.moveTo(0, -21); x.lineTo(11, -3); x.lineTo(-11, -3); x.closePath(); x.lineJoin = 'round'; x.lineWidth = 5; x.stroke(); x.fillStyle = ENCRE; x.fill(); x.beginPath(); x.moveTo(0, 20); x.lineTo(0, -4); x.strokeStyle = ENCRE; x.lineWidth = 4.5; x.stroke(); return x.getImageData(0, 0, 48, 48); };
  const grand = matchMedia('(min-width: 900px)').matches;
  const carte = new maplibregl.Map({ container: 'carte', bounds: grand ? [[-5.6, 46.4], [3.2, 51]] : [[-5.35, 47], [.6, 49.95]], maxBounds: [[O, S], [E, N]], maxZoom: 9.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false, attributionControl: false, fadeDuration: 0,
    style: { version: 8, glyphs: new URL('polices/', location.href).href + '{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#e4ebee' } }] } });
  carte.touchZoomRotate.disableRotation(); carte.keyboard.disableRotation();
  await new Promise(r => carte.once('load', r));
  carte.addSource('dep', { type: 'geojson', data: G.dep }); carte.addSource('voisins', { type: 'geojson', data: G.voisins });
  carte.addSource('nappe', { type: 'canvas', canvas: nappe, animate: false, coordinates: [[O, N], [E, N], [E, S], [O, S]] });
  for (const [n, d] of [['lignes', L], ['heures', L], ['isobares', vide], ['fleches', vide], ['lieux', vide], ['stations', vide], ['touche', vide]]) carte.addSource(n, { type: 'geojson', data: d });
  carte.addImage('fleche', flecheImage(), { pixelRatio: 2 });
  const z = (a, b) => ['interpolate', ['linear'], ['zoom'], 5, a, 8, b];
  for (const c of [
    { id: 'terre', type: 'fill', source: 'dep', paint: { 'fill-color': '#fbfcfc' } }, { id: 'terre2', type: 'fill', source: 'voisins', paint: { 'fill-color': '#f1f4f5' } },
    { id: 'nappe', type: 'raster', source: 'nappe', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
    { id: 'limites', type: 'line', source: 'dep', paint: { 'line-color': '#fff', 'line-opacity': .5, 'line-width': z(.5, 1.2) } },
    { id: 'cote2', type: 'line', source: 'voisins', paint: { 'line-color': ENCRE, 'line-opacity': .55, 'line-width': z(.6, 1.2) } }, { id: 'cote', type: 'line', source: 'cote', paint: { 'line-color': ENCRE, 'line-width': z(1, 1.8) } },
    { id: 'isobares', type: 'line', source: 'isobares', layout: { 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-opacity': .85, 'line-width': 1.4 } }, { id: 'isobares-t', type: 'symbol', source: 'isobares', layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['to-string', ['get', 'p']], 'text-font': POLICE, 'text-size': 12 }, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(28,35,64,.75)', 'text-halo-width': 1.4 } },
    { id: 'fleches', type: 'symbol', source: 'fleches', layout: { 'icon-image': 'fleche', 'icon-rotate': ['get', 'a'], 'icon-size': ['interpolate', ['linear'], ['get', 'v'], 30, .4, 130, 1], 'icon-allow-overlap': true, 'icon-rotation-alignment': 'map' }, paint: { 'icon-opacity': .8 } },
    { id: 'lignes-b', type: 'line', source: 'lignes', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 5, 'line-opacity': .75 } }, { id: 'lignes', type: 'line', source: 'lignes', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': FEU, 'line-width': 2.4 } },
    { id: 'lignes-t', type: 'symbol', source: 'heures', layout: { 'symbol-placement': 'line', 'symbol-spacing': 190, 'text-field': ['concat', ['to-string', ['get', 'h']], ' h'], 'text-font': POLICE, 'text-size': z(15, 18), 'text-keep-upright': true, 'text-padding': 3, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport' }, paint: { 'text-color': FEU, 'text-halo-color': '#fff', 'text-halo-width': 2.4 } },
    { id: 'stations', type: 'circle', source: 'stations', layout: { 'circle-sort-key': ['abs', ['get', 'e']] }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, ['interpolate', ['linear'], ['abs', ['get', 'e']], 10, 3, 40, 11], 8, ['interpolate', ['linear'], ['abs', ['get', 'e']], 10, 6, 40, 20]], 'circle-color': ['case', ['>', ['get', 'e'], 10], FEU, ['<', ['get', 'e'], -10], EAU, '#8d98a8'], 'circle-opacity': .88, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } },
    { id: 'lieux-p', type: 'circle', source: 'lieux', filter: ['<=', ['get', 'z'], ['zoom']], paint: { 'circle-radius': 2.6, 'circle-color': ENCRE, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } },
    { id: 'lieux', type: 'symbol', source: 'lieux', filter: ['<=', ['get', 'z'], ['zoom']], layout: { 'symbol-sort-key': ['get', 'z'], 'text-field': ['format', ['get', 'n'], {}, ['case', ['has', 'v'], ['concat', '\n', ['to-string', ['get', 'v']]], ''], { 'font-scale': 1.12 }], 'text-font': POLICE, 'text-size': z(12.5, 15), 'text-line-height': 1.05, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': .45, 'text-justify': 'auto', 'text-padding': 2 }, paint: halo() },
    { id: 'touche', type: 'circle', source: 'touche', paint: { 'circle-radius': 8, 'circle-color': 'rgba(255,255,255,.35)', 'circle-stroke-color': FEU, 'circle-stroke-width': 3 } }]) {
    if (c.id === 'cote') { carte.addSource('cote', { type: 'geojson', data: cotes(G.dep) }); }
    carte.addLayer(c);
  }
  /** Le trait de côte et la frontière : les arêtes qui n'appartiennent qu'à un département, hors du bord du cadre. */
  function cotes(d) {
    const vu = new Map(), cle = (a, b) => a[0] < b[0] || a[0] === b[0] && a[1] < b[1] ? a + ';' + b : b + ';' + a, anneaux = d.features.flatMap(f => f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat());
    for (const r of anneaux) for (let i = 1; i < r.length; i++) { const k = cle(r[i - 1], r[i]); vu.set(k, (vu.get(k) || 0) + 1); }
    const bord = (a, b) => [[0, O], [0, E], [1, S], [1, N]].some(([k, v]) => Math.abs(a[k] - v) < .002 && Math.abs(b[k] - v) < .002), T = [];
    for (const r of anneaux) { let l = null; for (let i = 1; i < r.length; i++) { if (vu.get(cle(r[i - 1], r[i])) === 1 && !bord(r[i - 1], r[i])) { if (!l) T.push(l = [r[i - 1]]); l.push(r[i]); } else l = null; } }
    return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: T } };
  }
  const ou = (lo, la) => { const dans = r => { let q = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > la !== r[j][1] > la && lo < (r[j][0] - r[i][0]) * (la - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) q = !q; return q; }; const f = G.dep.features.find(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).some(p => dans(p[0]))); return f && f.properties; };

  // ---------- stations : la rafale relevée contre celle du modèle au même endroit ----------
  const ST = M ? M.stations.map(s => { const k = point(s.lo, s.la); if (k < 0) return null; const p = serie(k), v = s.r[s.pic[0]]; return { ...s, k, p, v, e: v - Math.max(...p) }; }).filter(Boolean) : [];
  const median = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
  carte.getSource('stations').setData({ type: 'FeatureCollection', features: ST.map((s, i) => ({ type: 'Feature', properties: { i, e: s.e }, geometry: { type: 'Point', coordinates: [s.lo, s.la] } })) });

  // ---------- vigilance officielle, relue par le relais du site ----------
  let vigi = null; json('../socle/vigilance.json').then(v => { const t = Date.parse(P.jour + 'T11:00:00Z'); vigi = v.periodes.find(p => Date.parse(p.debut) <= t && Date.parse(p.fin) > t) || null; dire(); }).catch(() => {});
  const PH = { 1: 'vent violent', 2: 'pluie-inondation', 3: 'orages', 4: 'crues', 5: 'neige-verglas', 9: 'vagues-submersion' }, NIV = ['', '', 'jaune', 'orange', 'rouge'];
  const officielle = c => { if (!vigi || !c) return ''; const d = vigi.deps[c]; if (!d) return 'Vigilance Météo-France : verte.'; return `Vigilance Météo-France : <b>${NIV[d.max]}</b>, ${Object.entries(d.ph).filter(p => p[1] === d.max).map(p => PH[p[0]] || 'autre phénomène').join(' et ')}.`; };

  // ---------- état et panneau ----------
  let mode = 'pic', h = 0, lieu = { n: 'Saint-Brieuc', lo: -2.765, la: 48.514 }, st = null, marche = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function dire() {
    const k = point(lieu.lo, lieu.la), s = st ? st.p : serie(k), a = sommet(s), pl = plage(s), dep = ou(lieu.lo, lieu.la); $('nom').textContent = st ? st.n : lieu.n;
    let t = '';
    if (mode === 'pic') { const f = s.map((v, i) => v >= 90 ? i : -1).filter(i => i >= 0); t = `Pic <span class="h">${entre(...pl)}</span> : <b>${s[a]}${NS}km/h</b>, ${rose(sens(a, lieu.lo, lieu.la))}.` + (f.length > 1 ? ` Plus de 90${NS}km/h ${f.length === f.at(-1) - f[0] + 1 ? '' : 'par moments '}de ${hh(f[0])} à ${f.at(-1) === 23 ? 'minuit' : hh(f.at(-1) + 1)}.` : ''); }
    if (mode === 'heures') t = `<span class="h">${entre(h)[0].toUpperCase() + entre(h).slice(1)}</span> : <b>${s[h]}${NS}km/h</b>, ${rose(sens(h, lieu.lo, lieu.la))}. ${h >= pl[0] && h <= pl[1] ? 'C\'est le pic.' : h < a ? `Le pic vient ${entre(...pl)}.` : `Le pic est passé ${entre(...pl)}.`}`;
    if (mode === 'mesure') {
      if (!M) { $('nom').textContent = 'Rien de mesuré encore'; t = `Les rafales relevées par les stations arrivent samedi matin. On verra alors où le modèle s'est trompé, et de combien.`; }
      else if (st) { const m = st.pic[1] == null ? hh(st.pic[0]) : `${hh(st.pic[0])}${NS}${String(st.pic[1]).padStart(2, '0')}`; t = `Relevé : <b>${st.v}${NS}km/h</b> à <span class="h">${m}</span>. Prévu : <b>${s[a]}${NS}km/h</b> ${entre(...pl)}. ${Math.abs(st.e) <= 10 ? 'Bien vu.' : `Le modèle l'avait ${st.e > 0 ? 'sous-estimée' : 'surestimée'} de ${Math.abs(st.e)}${NS}km/h.`}`; }
      else { const f = ST, b = f.filter(q => Math.abs(q.e) <= 10).length, d = median(f.map(q => q.e)); $('nom').textContent = `${b} stations sur ${f.length} bien prévues`; t = `À 10${NS}km/h près. ${Math.abs(d) < 4 ? 'Dans l\'ensemble, le modèle n\'a penché ni d\'un côté ni de l\'autre.' : `Une fois sur deux, il a ${d < 0 ? 'surestimé' : 'sous-estimé'} la rafale d'au moins ${Math.abs(d)}${NS}km/h.`} Touche une station.`; }
    }
    $('dit').innerHTML = t + (mode !== 'mesure' && officielle(dep && dep.c) ? `<small>${officielle(dep && dep.c)}</small>` : ''); $('ligne').hidden = mode === 'mesure' && !st; $('jouer').hidden = mode === 'mesure';
    $('note').textContent = mode === 'mesure' ? (st ? 'Barres : prévu. Points : relevé.' : '') : `${P.modele}, calcul de ${enDate(new Date(P.calcul), { weekday: 'long' })} ${enDate(new Date(P.calcul), { hour: 'numeric' }).replace(/\s/g, NS)}. Touche la carte pour un autre lieu.`;
    tracer(s, a);
  }
  function tracer(s, a) {
    const v = $('heures'), w = v.clientWidth, H0 = v.clientHeight; if (!w) return; const bas = H0 - 18, haut = 14, y = q => bas - q / 150 * (bas - haut), l = w / 24, obs = mode === 'mesure' && st; v.setAttribute('viewBox', `0 0 ${w} ${H0}`);
    let t = `<path d="M0 ${y(100)}H${w}" stroke="#c3ced5" stroke-dasharray="2 4"/><text x="0" y="${y(100) - 4}">100 km/h</text>`;
    s.forEach((q, i) => { t += `<rect x="${(i * l + .75).toFixed(1)}" y="${y(q).toFixed(1)}" width="${(l - 1.5).toFixed(1)}" height="${(bas - y(q)).toFixed(1)}" rx="1.5" fill="${CL[Math.max(1, classe(q))][1]}"${mode === 'heures' && i !== h ? ' opacity=".45"' : ''}/>`; });
    const c = mode === 'heures' ? h : a; if (!obs) t += `<text x="${borne((c + .5) * l, 14, w - 14)}" y="${y(s[c]) - 4}" text-anchor="middle" style="fill:${FEU};font-size:15px;font-weight:700">${s[c]}</text>`;
    if (obs) t += st.r.map((q, i) => q == null ? '' : `<circle cx="${((i + .5) * l).toFixed(1)}" cy="${y(Math.min(q, 158)).toFixed(1)}" r="${i === st.pic[0] ? 5 : 3}" fill="${i === st.pic[0] ? FEU : ENCRE}" stroke="#fff"/>`).join('');
    for (const q of [0, 6, 12, 18, 24]) t += `<text x="${q / 24 * w}" y="${H0 - 3}" text-anchor="${q === 0 ? 'start' : q === 24 ? 'end' : 'middle'}">${q === 24 ? 'minuit' : q + ' h'}</text>`;
    v.innerHTML = t; v.setAttribute('aria-valuenow', c); v.setAttribute('aria-valuetext', `${entre(c)}, ${s[c]} km/h`);
  }
  /** La liste : les villes dans l'ordre où le pic les touche ; après la tempête, les plus fortes rafales relevées. */
  const VILLES = G.lieux.filter(l => l[3] <= 6.6 && point(l[1], l[2]) >= 0).map(l => { const s = serie(point(l[1], l[2])), p = plage(s); return { l, v: Math.max(...s), p, t: (p[0] + p[1]) / 2 }; }).filter(q => q.v >= 75).sort((a, b) => a.t - b.t || a.l[1] - b.l[1]);
  function lister() {
    const m = mode === 'mesure'; $('ordre').hidden = m && !M; $('titre-ordre').textContent = m ? 'Les plus fortes rafales relevées' : 'Ville par ville, dans l\'ordre du pic'; const rang = (i, a, n, v) => `<li><button type="button" data-i="${i}"><i>${a}</i><span>${esc(n)}</span><b>${v}</b></button></li>`;
    $('liste').innerHTML = m ? ST.map((s, i) => [s, i]).sort((a, b) => b[0].v - a[0].v).slice(0, 16).map(([s, i]) => rang(i, hh(s.pic[0]) + (s.pic[1] == null ? '' : NS + String(s.pic[1]).padStart(2, '0')), s.n, s.v)).join('') : VILLES.map((q, i) => rang(i, `${q.p[0]} à ${hh(q.p[1] + 1)}`, q.l[0], q.v)).join('');
  }
  $('liste').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (mode === 'mesure') { st = ST[+b.dataset.i]; lieu = { n: st.n, lo: st.lo, la: st.la }; marquer(); dire(); carte.easeTo({ center: [st.lo, st.la], duration: 500 }); } else { const [n, lo, la] = VILLES[+b.dataset.i].l; tour++; aller({ n, lo, la }, true); } document.querySelector('main').scrollTo({ top: 0, behavior: 'smooth' }); };
  $('ordre').open = grand;
  function legende() {
    const e = $('legende'); if (mode === 'mesure') { e.innerHTML = M ? `<p><b style="width:14px;height:14px;background:${FEU}"></b>plus fort que prévu</p><p><b style="width:14px;height:14px;background:${EAU}"></b>moins fort que prévu</p><p><b style="width:8px;height:8px;margin:0 3px;background:#8d98a8"></b>à 10 km/h près</p>` : ''; e.hidden = !M; return; }
    e.hidden = false; e.innerHTML = `<div class="ech">${CL.map((c, i) => `<span><i style="background:${c[1]}"></i>${i ? c[0] : ''}</span>`).join('')}</div>` + (mode === 'pic' ? `<p>rafale la plus forte, km/h</p><p><i></i>le pic passe à cette heure</p>` : '<p>rafales, km/h</p>');
  }
  function lieux() { const T = mode === 'mesure' ? null : mode === 'pic' ? max : R, o = mode === 'heures' ? h * taille : 0; carte.getSource('lieux').setData({ type: 'FeatureCollection', features: G.lieux.map(([n, lo, la, zz]) => { const p = { n, z: zz }, k = point(lo, la); if (T && k >= 0) p.v = 2 * T[o + k]; return { type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [lo, la] } }; }) }); }
  function heure(n) {
    h = n; peindre(h); lieux(); carte.getSource('isobares').setData({ type: 'FeatureCollection', features: I[h].map(([p, l]) => ({ type: 'Feature', properties: { p }, geometry: { type: 'LineString', coordinates: l } })) });
    const F = [], pas = carte.getZoom() > 6.8 ? .4 : .8; for (let la = S + .4; la < N; la += pas) for (let lo = O + .4; lo < E; lo += pas * 1.4) { const k = point(lo, la); if (k >= 0) F.push({ type: 'Feature', properties: { a: (sens(h, lo, la) + 180) % 360, v: 2 * R[h * taille + k] }, geometry: { type: 'Point', coordinates: [lo, la] } }); } carte.getSource('fleches').setData({ type: 'FeatureCollection', features: F });
  }
  const VU = { pic: ['nappe', 'lignes-b', 'lignes', 'lignes-t'], heures: ['nappe', 'isobares', 'isobares-t', 'fleches'], mesure: ['stations'] };
  function choisir(m) {
    if (m !== 'heures') arreter(); mode = m; if (m !== 'mesure') st = null; for (const b of $('modes').children) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    for (const id of new Set(Object.values(VU).flat())) carte.setLayoutProperty(id, 'visibility', VU[m].includes(id) ? 'visible' : 'none'); carte.setPaintProperty('limites', 'line-color', m === 'mesure' ? '#b9c5cd' : '#fff');
    if (m === 'pic') { peindre(null); lieux(); } else if (m === 'heures') heure(h); else lieux(); legende(); lister(); marquer(); dire();
  }
  const marquer = () => carte.getSource('touche').setData(mode === 'mesure' && !st ? vide : { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: st ? [st.lo, st.la] : [lieu.lo, lieu.la] } });
  function arreter() { clearInterval(marche); marche = null; $('picto').setAttribute('d', 'M8 5l12 7-12 7z'); $('jouer').setAttribute('aria-label', 'Voir passer la tempête'); }
  $('jouer').onclick = () => { if (marche) return arreter(); if (mode !== 'heures') { h = 5; choisir('heures'); } else if (h >= 22) heure(5); $('picto').setAttribute('d', 'M7 5h4v14H7zM14 5h4v14h-4z'); $('jouer').setAttribute('aria-label', 'Pause'); dire(); marche = setInterval(() => { if (h >= 22) return arreter(); heure(h + 1); dire(); }, 750); };
  const auDoigt = e => { if (mode === 'mesure') return; const r = $('heures').getBoundingClientRect(), n = borne(Math.floor((e.clientX - r.left) / r.width * 24), 0, 23); arreter(); if (mode !== 'heures') { h = n; choisir('heures'); } else if (n !== h) { heure(n); dire(); } };
  $('heures').addEventListener('pointerdown', e => { auDoigt(e); try { $('heures').setPointerCapture(e.pointerId); } catch (x) { /* souris déjà relâchée */ } }); $('heures').addEventListener('pointermove', e => { if (e.buttons) auDoigt(e); });
  $('heures').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d || mode === 'mesure') return; e.preventDefault(); arreter(); if (mode !== 'heures') { h = sommet(serie(point(lieu.lo, lieu.la))); choisir('heures'); } heure(borne(h + d, 0, 23)); dire(); });
  $('modes').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.mode === 'heures' && mode !== 'heures') h = sommet(serie(point(lieu.lo, lieu.la))); if (b.dataset.mode === 'mesure') st = null; choisir(b.dataset.mode); };

  // ---------- un lieu : au doigt, par son nom, ou là où l'on est ----------
  let tour = 0; const GP = 'https://data.geopf.fr/geocodage/';
  function aller(l, voler) { if (point(l.lo, l.la) < 0) { $('dit').textContent = 'Ce lieu est hors de la carte, qui s\'arrête au nord-ouest de la France.'; return; } lieu = l; st = null; if (mode === 'mesure') choisir('pic'); else { marquer(); dire(); } if (voler) carte.easeTo({ center: [l.lo, l.la], zoom: Math.max(carte.getZoom(), 7), duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700 }); }
  async function nommer(lo, la, voler) {
    const moi = ++tour, d = ou(lo, la), pres = G.lieux.map(l => [Math.hypot((l[1] - lo) * Math.cos(la * RAD), l[2] - la) * 111, l]).sort((a, b) => a[0] - b[0])[0], loin = () => pres[0] < 6 ? pres[1][0] : d ? d.n : `En mer, à ${Math.round(pres[0])}${NS}km de ${pres[1][0]}`; aller({ n: loin(), lo, la }, voler); if (!d || mode === 'mesure') return;
    try { const j = await fetch(`${GP}reverse?index=poi&category=commune&lon=${lo.toFixed(4)}&lat=${la.toFixed(4)}&limit=1`).then(r => r.json()), n = j.features[0] && j.features[0].properties.toponym; if (n && moi === tour) { lieu.n = n; dire(); } } catch (e) { /* le nom approché reste */ }
  }
  carte.on('click', e => { $('propositions').hidden = true; if (mode === 'mesure') { const f = carte.queryRenderedFeatures([[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], { layers: ['stations'] }).map(f => ST[f.properties.i]).sort((a, b) => { const d = s => { const p = carte.project([s.lo, s.la]); return Math.hypot(p.x - e.point.x, p.y - e.point.y); }; return d(a) - d(b); })[0]; st = f || null; if (st) lieu = { n: st.n, lo: st.lo, la: st.la }; marquer(); dire(); return; } nommer(e.lngLat.lng, e.lngLat.lat); });
  let attente = 0, trouves = []; const liste = () => { $('propositions').innerHTML = trouves.map((f, i) => `<li><button type="button" data-i="${i}">${esc(f.properties.name)} <small>${esc(f.properties.depcode || '')}</small></button></li>`).join(''); $('propositions').hidden = !trouves.length; };
  const prendre = f => { $('propositions').hidden = true; $('commune').value = ''; $('commune').blur(); tour++; aller({ n: f.properties.name, lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1] }, true); };
  $('commune').oninput = () => { clearTimeout(attente); const q = $('commune').value.trim(); if (q.length < 3) { trouves = []; liste(); return; } attente = setTimeout(async () => { try { const j = await fetch(`${GP}search?index=address&type=municipality&autocomplete=1&limit=15&q=${encodeURIComponent(q)}`).then(r => r.json()); if (q !== $('commune').value.trim()) return; trouves = j.features.filter(f => point(...f.geometry.coordinates) >= 0).slice(0, 5); liste(); } catch (e) { trouves = []; liste(); } }, 220); };
  $('chercher').onsubmit = e => { e.preventDefault(); if (trouves[0]) prendre(trouves[0]); }; $('propositions').onclick = e => { const b = e.target.closest('button'); if (b) prendre(trouves[+b.dataset.i]); };
  $('ici').onclick = () => navigator.geolocation && navigator.geolocation.getCurrentPosition(p => nommer(p.coords.longitude, p.coords.latitude, true), () => { $('dit').textContent = 'Position refusée ou introuvable. Cherche ta commune, ou touche la carte.'; }, { timeout: 9000 });

  $('modele').textContent = P.modele === 'AROME' ? 'AROME de Météo-France, un point tous les 2,5 km environ.' : 'ARPEGE de Météo-France, un point tous les 10 km environ. AROME, quatre fois plus fin, prend le relais dès qu\'un de ses calculs va jusqu\'à vendredi minuit.';
  $('ecart').textContent = `une fois sur deux, elles sont à moins de ${Math.max(10, Math.round(P.ecart[0] * 6) * 10)} minutes de l'heure calculée sur place.`;
  new ResizeObserver(() => dire()).observe($('heures')); choisir('pic'); window.tempete = { carte, choisir, heure, nommer, etat: () => ({ mode, h, lieu, st, ST }) };
})();
