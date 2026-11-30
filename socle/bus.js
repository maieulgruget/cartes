/* Bus, cars et trains régionaux d'après les horaires publiés (relais/transports.py → transports/<zone>.json).
     Socle.bus.charger(url)                 le réseau d'une zone, lu une fois et préparé ;
     Socle.bus.trajet(R, a, b, t0, jour)    le trajet le plus rapide de a à b ([lon, lat]) partant à t0 (minutes depuis
                                            minuit), aujourd'hui (jour = 0) ou dans `jour` jours : marche jusqu'à l'arrêt,
                                            attente, bus, correspondances, marche jusqu'au point. Algorithme de balayage des
                                            connexions (CSA) sur les courses du jour ; null si aucun bus ne bat la marche ;
     Socle.bus.theme(opts)                  le thème « Bus » d'une carte : lignes, arrêts, véhicules qui roulent en continu
                                            le long de leur tracé, en volume translucide de près ; un véhicule touché se
                                            suit (ses prochains arrêts et leurs heures), un arrêt touché donne ses
                                            prochains passages ; recherche d'une ligne ou d'un arrêt.
   Aucune position en direct : les véhicules sont placés d'après l'horaire, à la seconde, le long du tracé de leur ligne.
   Un retard ne se voit donc pas. */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180;
  const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  const hhmm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const MARCHE = 1.3 / 4.5 * 60;   // minutes par kilomètre à vol d'oiseau : 4,5 km/h, chemin allongé d'un tiers
  const ACCES = 1.5, CORRESP = 0.4, BATTRE = 3;   // km jusqu'au premier arrêt et depuis le dernier ; km d'une correspondance à pied ; minutes à gagner sur la marche
  const GENRE = { bus: 'Ligne', car: 'Car', train: 'Train', tram: 'Tram', metro: 'Métro', funi: 'Funiculaire', bateau: 'Bateau' };
  const sansAccent = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  const lus = {};
  function charger(url) {
    if (!lus[url]) lus[url] = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(preparer).catch(e => { delete lus[url]; throw e; });
    return lus[url];
  }
  function preparer(R) {
    const lat0 = R.arrets.length ? R.arrets.reduce((s, a) => s + a[1], 0) / R.arrets.length : 45, k = Math.cos(lat0 * RAD);
    R._k = k;
    // Longueurs cumulées de chaque tracé (en degrés corrigés de la latitude : c'est une proportion qui compte).
    R._cum = R.formes.map(f => { const c = [0]; for (let i = 1; i < f.length; i++) c.push(c[i - 1] + Math.hypot((f[i][0] - f[i - 1][0]) * k, f[i][1] - f[i - 1][1])); return c; });
    // Les arrêts rangés en cases d'environ 500 m, pour trouver vite ceux qui sont à portée de marche.
    R._dy = 0.0045; R._dx = R._dy / k; R._cases = new Map();
    R.arrets.forEach((a, i) => { const c = Math.floor(a[0] / R._dx) + ',' + Math.floor(a[1] / R._dy); if (!R._cases.has(c)) R._cases.set(c, []); R._cases.get(c).push(i); });
    // Les arrêts de chaque ligne (pour n'en montrer qu'une), les lignes de chaque arrêt.
    R._arretsLigne = R.lignes.map(() => new Set()); R._lignesArret = R.arrets.map(() => new Set());
    for (const m of R.motifs) for (const a of m[2]) { R._arretsLigne[m[0]].add(a); R._lignesArret[a].add(m[0]); }
    R._jours = {};
    return R;
  }
  const kmEntre = (R, a, b) => Math.hypot((a[0] - b[0]) * R._k, a[1] - b[1]) * 111.2;
  function proches(R, p, rayon) {
    const n = Math.ceil(rayon / 0.5), cx = Math.floor(p[0] / R._dx), cy = Math.floor(p[1] / R._dy), l = [];
    for (let x = cx - n; x <= cx + n; x++) for (let y = cy - n; y <= cy + n; y++) for (const i of R._cases.get(x + ',' + y) || []) { const d = kmEntre(R, p, R.arrets[i]); if (d <= rayon) l.push([i, d]); }
    return l;
  }

  // L'heure de la zone (Europe/Paris, Indian/Reunion…), et le jour décalé de `jour` jours.
  const formats = {};
  function heure(R, jour) {
    const z = R.fuseau || 'Europe/Paris', fm = formats[z] || (formats[z] = new Intl.DateTimeFormat('en-GB', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }));
    const p = Object.fromEntries(fm.formatToParts(new Date()).map(x => [x.type, x.value]));
    const j = dec => { const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + (jour || 0) - dec)); return [d.toISOString().slice(0, 10).replace(/-/g, ''), (d.getUTCDay() + 6) % 7]; };
    return { min: +p.hour * 60 + +p.minute + +p.second / 60 + (Date.now() % 1000) / 60000, auj: j(0), hier: j(1) };
  }
  const actif = (R, sid, [ymd, dow]) => { const s = R.services[sid]; if (!s) return false; if (s[4].includes(ymd)) return false; if (s[3].includes(ymd)) return true; return s[0][dow] === '1' && s[1] <= ymd && ymd <= s[2]; };
  // Les courses d'un jour, et celles de la veille qui roulent encore après minuit (heures au-delà de 24:00) : [course, décalage].
  function duJour(R, jour) {
    const h = heure(R, jour), cle = h.auj[0];
    if (!R._jours[cle]) R._jours[cle] = [...R.courses.filter(k => actif(R, k[1], h.auj)).map(k => [k, 0]), ...R.courses.filter(k => actif(R, k[1], h.hier)).map(k => [k, 1440])];
    return R._jours[cle];
  }
  // Le point à la fraction fr du tracé fi, et un morceau de tracé entre deux fractions.
  function point(R, fi, fr) {
    const f = R.formes[fi], cum = R._cum[fi], L = cum[cum.length - 1] * Math.min(1, Math.max(0, fr)); let a = 0, b = cum.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= L) a = m; else b = m; }
    const t = (L - cum[a]) / Math.max(1e-12, cum[b] - cum[a]); return [f[a][0] + (f[b][0] - f[a][0]) * t, f[a][1] + (f[b][1] - f[a][1]) * t];
  }
  function morceau(R, fi, f0, f1) {
    const f = R.formes[fi], cum = R._cum[fi], L = cum[cum.length - 1], l = [point(R, fi, f0)];
    for (let i = 0; i < f.length; i++) { const x = cum[i] / (L || 1); if (x > f0 && x < f1) l.push(f[i]); }
    l.push(point(R, fi, f1)); return l;
  }

  /* Les connexions d'un jour (un bus qui va d'un arrêt au suivant), triées par heure de départ : tableaux typés. */
  function connexions(R, jour) {
    const h = heure(R, jour), cle = 'c' + h.auj[0]; if (R._jours[cle]) return R._jours[cle];
    const liste = duJour(R, jour); let n = 0; for (const [k] of liste) n += R.motifs[k[0]][2].length - 1;
    const dep = new Float32Array(n), arr = new Float32Array(n), de = new Int32Array(n), a = new Int32Array(n), co = new Int32Array(n), j = new Int16Array(n);
    let c = 0;
    liste.forEach(([k, dec], ic) => { const m = R.motifs[k[0]], e = R.temps[k[4]], b = k[3] - dec; for (let x = 0; x < m[2].length - 1; x++) { dep[c] = b + e[x]; arr[c] = b + e[x + 1]; de[c] = m[2][x]; a[c] = m[2][x + 1]; co[c] = ic; j[c] = x; c++; } });
    const ordre = Array.from({ length: n }, (_, i) => i).sort((x, y) => dep[x] - dep[y] || arr[x] - arr[y]);
    const P = { liste, n, dep: new Float32Array(n), arr: new Float32Array(n), de: new Int32Array(n), a: new Int32Array(n), co: new Int32Array(n), j: new Int16Array(n) };
    ordre.forEach((o, i) => { P.dep[i] = dep[o]; P.arr[i] = arr[o]; P.de[i] = de[o]; P.a[i] = a[o]; P.co[i] = co[o]; P.j[i] = j[o]; });
    return (R._jours[cle] = P);
  }

  /* Le trajet le plus rapide (balayage des connexions, CSA) : on part de a à t0 ; tout arrêt à moins de 1,5 km est atteint
     à pied ; on balaie les connexions dans l'ordre des départs, en montant dans un bus dont l'arrêt est atteint (deux
     minutes de battement pour une correspondance), puis à pied vers les arrêts voisins (400 m) ; on s'arrête quand plus
     rien ne peut battre la meilleure arrivée en b. Renvoie { legs, t1 } ou null si la marche seule est plus rapide. */
  function trajet(R, a, b, t0, jour) {
    const C = connexions(R, jour), N = R.arrets.length, INF = 1e9;
    const T = new Float64Array(N).fill(INF), pret = new Float64Array(N).fill(INF), parBus = new Int32Array(N).fill(-1), monte = new Int32Array(N).fill(-1), aPied = new Int32Array(N).fill(-1);
    const bord = new Int32Array(C.liste.length).fill(-1);
    for (const [i, d] of proches(R, a, ACCES)) { T[i] = pret[i] = t0 + d * MARCHE; }
    const sortie = new Map(proches(R, b, ACCES).map(([i, d]) => [i, d * MARCHE]));
    const direct = t0 + kmEntre(R, a, b) * MARCHE;
    let mieux = direct - BATTRE, finA = -1;
    const voisins = i => R._voisins ? R._voisins[i] : (R._voisins = R.arrets.map((p, k) => proches(R, p, CORRESP).filter(x => x[0] !== k)))[i];
    // premier départ utile
    let lo = 0, hi = C.n; while (lo < hi) { const m = (lo + hi) >> 1; if (C.dep[m] < t0) lo = m + 1; else hi = m; }
    for (let c = lo; c < C.n; c++) {
      const dp = C.dep[c]; if (dp >= mieux || dp > t0 + 360) break;
      const tr = C.co[c];
      if (bord[tr] < 0) { if (pret[C.de[c]] > dp) continue; bord[tr] = c; }
      const ar = C.arr[c], v = C.a[c];
      if (ar < T[v]) {
        T[v] = ar; pret[v] = ar + 2; parBus[v] = c; monte[v] = bord[tr]; aPied[v] = -1;
        const s = sortie.get(v); if (s != null && ar + s < mieux) { mieux = ar + s; finA = v; }
        for (const [w, d] of voisins(v)) { const t = ar + d * MARCHE + 1; if (t < T[w]) { T[w] = t; pret[w] = t; parBus[w] = -1; aPied[w] = v; const s2 = sortie.get(w); if (s2 != null && t + s2 < mieux) { mieux = t + s2; finA = w; } } }
      }
    }
    if (finA < 0) return null;
    // On remonte le trajet depuis le dernier arrêt.
    const legs = [], nomA = i => R.arrets[i][2];
    let cur = finA; const fin = T[finA];
    legs.unshift({ type: 'marche', xy: [R.arrets[finA].slice(0, 2), b], t0: fin, t1: fin + sortie.get(finA), min: sortie.get(finA), attente: 0 });
    for (let garde = 0; garde < 30; garde++) {
      const suivant = legs[0];
      if (parBus[cur] >= 0) {
        // Si l'on est arrivé ici par un autre bus et qu'on en reprend un : l'attente de la correspondance, sur place.
        if (suivant.type === 'bus') legs.unshift({ type: 'marche', xy: [R.arrets[cur].slice(0, 2), R.arrets[cur].slice(0, 2)], t0: T[cur], t1: suivant.t0, min: 0, attente: Math.max(0, suivant.t0 - T[cur]) });
        const cx = parBus[cur], cm = monte[cur], [k] = C.liste[C.co[cx]], m = R.motifs[k[0]], l = R.lignes[m[0]], j0 = C.j[cm], j1 = C.j[cx] + 1;
        legs.unshift({ type: 'bus', ligne: m[0], c: l.c, coul: l.coul, txt: l.txt, g: l.g, reseau: (R.reseaux[l.r] || {}).nom || '', dest: R.destinations[k[2]], de: nomA(m[2][j0]), a: nomA(m[2][j1]), arrets: j1 - j0, xy: morceau(R, m[1], m[3][j0], m[3][j1]), t0: C.dep[cm], t1: C.arr[cx] });
        cur = C.de[cm];
      } else if (aPied[cur] >= 0) {
        const w = aPied[cur], d = kmEntre(R, R.arrets[w], R.arrets[cur]) * MARCHE;
        legs.unshift({ type: 'marche', xy: [R.arrets[w].slice(0, 2), R.arrets[cur].slice(0, 2)], t0: T[w], t1: suivant.t0, min: d, attente: Math.max(0, suivant.t0 - T[w] - d) });
        cur = w;
      } else {   // l'arrêt atteint à pied depuis a
        const d = kmEntre(R, a, R.arrets[cur]) * MARCHE;
        legs.unshift({ type: 'marche', xy: [a, R.arrets[cur].slice(0, 2)], t0, t1: suivant.t0, min: d, attente: Math.max(0, suivant.t0 - t0 - d) });
        break;
      }
    }
    // Une correspondance sans marche : un point qui ne se dessine pas, on la garde pour l'attente.
    return { legs, t1: fin + sortie.get(finA) };
  }

  /* ---------- Le thème ---------- */
  function theme(opts) {
    opts = opts || {};
    let R = null, app = null, map = null, raf = 0, dernier = 0, lent = 0, enRoute = [], sel = null, suivre = false, seule = null, lot = [];
    const masques = new Set();
    const nomLigne = l => `${GENRE[l.g] || 'Ligne'} ${app.propre(l.c)}`;
    const groupes = () => {   // les entrées de la légende : par réseau quand il y en a plusieurs, sinon les premières lignes
      const res = [...new Set(R.lignes.map(l => (R.reseaux[l.r] || {}).nom || ''))];
      if (res.length > 1) return res.map(n => { const l = R.lignes.find(x => (R.reseaux[x.r] || {}).nom === n); return { cle: 'r:' + n, couleur: l ? l.coul : '#1a2e4a', texte: n }; });
      return [...R.lignes.slice(0, 6).map((l, i) => ({ cle: 'l:' + i, couleur: l.coul, texte: l.c })), ...(R.lignes.length > 6 ? [{ cle: 'autres', couleur: '#8a94a6', texte: 'autres lignes' }] : [])];
    };
    const visible = li => { if (seule != null) return li === seule; const l = R.lignes[li], n = (R.reseaux[l.r] || {}).nom || ''; return !masques.has('r:' + n) && !masques.has('l:' + li) && !(li >= 6 && masques.has('autres')); };

    function poserCouches() {
      const traces = R.formes.map((f, i) => ({ type: 'Feature', properties: { l: R.formesLignes[i], coul: R.lignes[R.formesLignes[i]].coul, c: R.lignes[R.formesLignes[i]].c }, geometry: { type: 'LineString', coordinates: f } }));
      map.addSource('bus-lignes', { type: 'geojson', data: { type: 'FeatureCollection', features: traces } });
      // Les lignes : un liseré blanc sous un trait plein de la couleur du réseau, et le numéro de la ligne posé le long du trait.
      map.addLayer({ id: 'bus-lignes-bord', type: 'line', source: 'bus-lignes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 6.5, 17, 10], 'line-opacity': 0.8 } });
      map.addLayer({ id: 'bus-lignes', type: 'line', source: 'bus-lignes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'coul'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 14, 3.8, 17, 6], 'line-opacity': 0.9 } });
      map.addLayer({ id: 'bus-lignes-nom', type: 'symbol', source: 'bus-lignes', minzoom: 13, layout: { 'symbol-placement': 'line', 'symbol-spacing': 360, 'text-field': ['get', 'c'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-keep-upright': true, 'text-padding': 6 }, paint: { 'text-color': ['get', 'coul'], 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 } });
      map.addSource('bus-arrets', { type: 'geojson', data: { type: 'FeatureCollection', features: R.arrets.map((a, i) => ({ type: 'Feature', properties: { i, nom: a[2] }, geometry: { type: 'Point', coordinates: [a[0], a[1]] } })) } });
      map.addLayer({ id: 'bus-arrets', type: 'circle', source: 'bus-arrets', minzoom: 12.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12.5, 2.5, 16, 5], 'circle-color': '#ffffff', 'circle-stroke-color': '#1a2e4a', 'circle-stroke-width': 1.4 } });
      map.addLayer({ id: 'bus-arrets-nom', type: 'symbol', source: 'bus-arrets', minzoom: 15, layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11.5, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#10192a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } });
      // La suite du véhicule suivi : le reste de sa course, ses prochains arrêts et leurs heures.
      map.addSource('bus-suite', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'bus-suite', type: 'line', source: 'bus-suite', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'coul'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 9], 'line-opacity': 0.9 } });
      map.addLayer({ id: 'bus-suite-pts', type: 'circle', source: 'bus-suite', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5.5, 'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'coul'], 'circle-stroke-width': 2.5 } });
      map.addLayer({ id: 'bus-suite-h', type: 'symbol', source: 'bus-suite', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 't'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12, 'text-offset': [0.9, 0], 'text-anchor': 'left', 'text-optional': true }, paint: { 'text-color': '#10192a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
      map.addSource('bus', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      /* Les véhicules : de loin, un bus vu du dessus, de la couleur de sa ligne et tourné dans le sens de la route ; de
         près (zoom 15), un volume translucide, plus long que nature pour se voir : la caisse, une bande de vitres très
         claire, le toit. Les cars sont plus longs et bordés de sombre, les trains plus longs encore. */
      for (let li = 0; li < R.lignes.length; li++) if (!map.hasImage('bus-v-' + R.zone + li)) {
        const l = R.lignes[li], long = l.g === 'train' ? 110 : l.g === 'car' ? 84 : l.g === 'tram' ? 96 : 72, W = long, H = 30, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
        const rond = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
        rond(2, 2, W - 4, H - 4, 7); g.fillStyle = l.coul; g.fill(); g.lineWidth = 2.5; g.strokeStyle = l.g === 'bus' ? '#ffffff' : '#1a2e4a'; g.stroke();
        rond(W - 15, 6, 8, H - 12, 3); g.fillStyle = 'rgba(210,230,245,0.95)'; g.fill();               // pare-brise, à l'avant (vers l'est de l'image)
        rond(9, 7, W - 28, 4, 2); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill(); rond(9, H - 11, W - 28, 4, 2); g.fill();   // vitres des flancs
        if (l.g !== 'train') { rond(W / 2 - 9, H / 2 - 4, 14, 8, 2); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fill(); }             // la clim sur le toit
        map.addImage('bus-v-' + R.zone + li, g.getImageData(0, 0, W, H), { pixelRatio: 2 });
      }
      map.addSource('bus-boites', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'bus-sel', type: 'circle', source: 'bus', filter: ['==', ['get', 'sel'], 1], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 12, 16, 26], 'circle-color': ['get', 'coul'], 'circle-opacity': 0.22, 'circle-stroke-color': ['get', 'coul'], 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.8, 'circle-pitch-alignment': 'map' } });
      map.addLayer({ id: 'bus-3d-caisse', type: 'fill-extrusion', source: 'bus-boites', minzoom: 15, paint: { 'fill-extrusion-color': ['get', 'coul'], 'fill-extrusion-base': 1, 'fill-extrusion-height': 4.2, 'fill-extrusion-opacity': 0.62 } });
      map.addLayer({ id: 'bus-3d-vitres', type: 'fill-extrusion', source: 'bus-boites', minzoom: 15, paint: { 'fill-extrusion-color': '#dcecf7', 'fill-extrusion-base': 4.2, 'fill-extrusion-height': 7, 'fill-extrusion-opacity': 0.32 } });
      map.addLayer({ id: 'bus-3d-toit', type: 'fill-extrusion', source: 'bus-boites', minzoom: 15, paint: { 'fill-extrusion-color': ['get', 'coul'], 'fill-extrusion-base': 7, 'fill-extrusion-height': 8, 'fill-extrusion-opacity': 0.78 } });
      map.addLayer({ id: 'bus', type: 'symbol', source: 'bus', maxzoom: 15, layout: { 'icon-image': ['concat', 'bus-v-' + R.zone, ['to-string', ['get', 'l']]], 'icon-rotate': ['get', 'cap'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 13, 0.85, 15, 1.1], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
      map.addLayer({ id: 'bus-code', type: 'symbol', source: 'bus', minzoom: 12.5, layout: { 'text-field': ['get', 'c'], 'text-font': ['Source Sans Pro Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9, 16, 12], 'text-offset': [0, -1.25], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': ['get', 'coul'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
    }
    const COUCHES = ['bus-code', 'bus', 'bus-3d-toit', 'bus-3d-vitres', 'bus-3d-caisse', 'bus-sel', 'bus-boites', 'bus-suite-h', 'bus-suite-pts', 'bus-suite', 'bus-arrets-nom', 'bus-arrets', 'bus-lignes-nom', 'bus-lignes', 'bus-lignes-bord'];

    function filtrer() {
      const lv = R.lignes.map((_, li) => li).filter(visible), f = ['in', ['get', 'l'], ['literal', lv]];
      for (const id of ['bus-lignes-bord', 'bus-lignes', 'bus-lignes-nom']) map.setFilter(id, f);
      // La ligne seule (ou celle du véhicule suivi) en avant, les autres estompées.
      const avant = sel ? R.motifs[duJour(R, 0)[sel.ic][0][0]][0] : null;
      map.setPaintProperty('bus-lignes', 'line-opacity', avant == null ? 0.9 : ['case', ['==', ['get', 'l'], avant], 0.95, 0.22]);
      map.setPaintProperty('bus-lignes-bord', 'line-opacity', avant == null ? 0.8 : ['case', ['==', ['get', 'l'], avant], 0.85, 0.2]);
      map.setFilter('bus-arrets', seule == null ? null : ['in', ['get', 'i'], ['literal', [...R._arretsLigne[seule]]]]);
      map.setFilter('bus-arrets-nom', seule == null ? null : ['in', ['get', 'i'], ['literal', [...R._arretsLigne[seule]]]]);
      lent = 0;
    }

    // Les courses qui roulent en ce moment (relu toutes les vingt secondes) : [course, décalage, motif, écarts, départ].
    function relireEnRoute(h) {
      const liste = duJour(R, 0); enRoute = [];
      for (let ic = 0; ic < liste.length; ic++) { const [k, dec] = liste[ic], e = R.temps[k[4]], b = k[3] - dec; if (h.min >= b - 0.5 && h.min <= b + e[e.length - 1] + 0.5) enRoute.push(ic); }
    }
    // Où est la course ic à la minute t : position, cap, prochain arrêt.
    function ou(ic, t, L) {
      const [k, dec] = (L || duJour(R, 0))[ic], m = R.motifs[k[0]], e = R.temps[k[4]], x = t - (k[3] - dec);
      if (x < 0 || x > e[e.length - 1]) return null;
      let i = 0; while (i < e.length - 2 && e[i + 1] <= x) i++;
      const r = e[i + 1] > e[i] ? (x - e[i]) / (e[i + 1] - e[i]) : 0, fr = m[3][i] + (m[3][i + 1] - m[3][i]) * Math.min(1, r);
      const p = point(R, m[1], fr), q = point(R, m[1], Math.min(1, fr + 0.004)), q0 = q[0] === p[0] && q[1] === p[1] ? point(R, m[1], Math.max(0, fr - 0.004)) : null;
      const [dx, dy] = q0 ? [p[0] - q0[0], p[1] - q0[1]] : [q[0] - p[0], q[1] - p[1]], cap = Math.atan2(dx * Math.cos(p[1] * RAD), dy) / RAD;
      return { k, dec, m, e, i, fr, p, cap, base: k[3] - dec };
    }
    const vide = { type: 'FeatureCollection', features: [] };
    /* Une image des véhicules : seulement ceux de la vue (un peu au-delà), d'autant plus souvent qu'on est près : c'est ce
       qui les fait rouler sans à-coups. */
    function poser() {
      if (!R || app.active !== q || !map.getSource('bus')) return;
      const h = heure(R, 0), maintenant = Date.now();
      if (maintenant - lent > 20000) { relireEnRoute(h); lent = maintenant; majEtat(h); }
      const bb = map.getBounds(), mx = (bb.getEast() - bb.getWest()) * 0.25, my = (bb.getNorth() - bb.getSouth()) * 0.25, o = bb.getWest() - mx, e = bb.getEast() + mx, s = bb.getSouth() - my, n = bb.getNorth() + my;
      const z = map.getZoom(), feats = [], boites = [], L = duJour(R, 0);
      lot = [];
      for (const ic of enRoute) {
        const k = L[ic][0], li = R.motifs[k[0]][0]; if (!visible(li) && !(sel && sel.ic === ic)) continue;
        const v = ou(ic, h.min, L); if (!v) continue; const p = v.p;
        const estSel = sel && sel.ic === ic;
        if (!estSel && (p[0] < o || p[0] > e || p[1] < s || p[1] > n)) continue;
        const l = R.lignes[li];
        feats.push({ type: 'Feature', properties: { ic, l: li, c: l.c, coul: l.coul, cap: v.cap - 90, sel: estSel ? 1 : 0 }, geometry: { type: 'Point', coordinates: p } });
        lot.push(feats[feats.length - 1]);
        if (z >= 14.5) {
          // Le volume : 30 m sur 6,5 (34 m pour un car, 64 pour un train), dans l'axe de la route : deux fois et demie nature.
          const Lm = (l.g === 'train' ? 64 : l.g === 'car' ? 34 : l.g === 'tram' ? 48 : 30) / 2, Wm = 3.25, kx = 1 / (111320 * Math.cos(p[1] * RAD)), ky = 1 / 110540, a = v.cap * RAD, ux = Math.sin(a), uy = Math.cos(a);
          const coin = (u, w) => [p[0] + (ux * u + uy * w) * kx, p[1] + (uy * u - ux * w) * ky];
          boites.push({ type: 'Feature', properties: { ic, l: li, coul: l.coul }, geometry: { type: 'Polygon', coordinates: [[coin(Lm * 0.93, Wm), coin(Lm, Wm * 0.55), coin(Lm, -Wm * 0.55), coin(Lm * 0.93, -Wm), coin(-Lm, -Wm), coin(-Lm, Wm), coin(Lm * 0.93, Wm)]] } });
        }
        if (estSel) { sel.v = v; if (suivre) map.easeTo({ center: p, duration: z >= 14 ? 120 : 400, easing: x => x }); }
      }
      map.getSource('bus').setData({ type: 'FeatureCollection', features: feats });
      map.getSource('bus-boites').setData(boites.length ? { type: 'FeatureCollection', features: boites } : vide);
    }
    function boucle(ts) {
      raf = requestAnimationFrame(boucle);
      const z = map.getZoom(), pas = z >= 15 ? 40 : z >= 13.5 ? 90 : z >= 12 ? 250 : 900;
      if (ts - dernier < pas) return; dernier = ts; poser();
    }

    function majEtat(h) {
      const c = q._c; if (!c) return;
      const perime = R.fin && h.auj[0] > R.fin;
      const n = {}, L = duJour(R, 0); for (const ic of enRoute) { const li = R.motifs[L[ic][0][0]][0]; if (!visible(li)) continue; const g = R.lignes[li].g; n[g] = (n[g] || 0) + 1; }
      const NOMS = { bus: ['bus', 'bus'], car: ['car', 'cars'], train: ['train', 'trains'], tram: ['tram', 'trams'], metro: ['métro', 'métros'], funi: ['funiculaire', 'funiculaires'], bateau: ['bateau', 'bateaux'] };
      const parts = Object.keys(NOMS).filter(g => n[g]).map(g => `<span class="fort">${n[g]} ${NOMS[g][n[g] > 1 ? 1 : 0]}</span>`);
      c.querySelector('.etat').innerHTML = perime ? `Les horaires de la carte ont expiré le ${R.fin.slice(6)}/${R.fin.slice(4, 6)} : il faut relancer le relais.`
        : `${parts.length ? parts.slice(0, -1).join(', ') + (parts.length > 1 ? ' et ' : '') + parts[parts.length - 1] : '<span class="fort">Aucun véhicule</span>'} en route d'après l'horaire${seule != null ? `, ${nomLigne(R.lignes[seule])}` : ''}, ${JOURS[h.auj[1]]} à ${hhmm(h.min)}.`;
      if (sel) majFiche();
    }

    // La fiche du véhicule suivi : sa ligne, sa destination, ses prochains arrêts et leurs heures ; sa suite sur la carte.
    function majFiche() {
      const c = q._c; if (!c) return; const f = c.querySelector('.bus-fiche');
      if (!sel) { f.innerHTML = ''; map.getSource('bus-suite') && map.getSource('bus-suite').setData(vide); c.querySelector('.b-suivre').hidden = true; return; }
      const h = heure(R, 0), v = ou(sel.ic, h.min);
      if (!v) { f.innerHTML = '<p class="petit2">Ce véhicule est arrivé au terminus.</p>'; map.getSource('bus-suite').setData(vide); return; }
      const l = R.lignes[v.m[0]], prochains = [];
      for (let j = v.i + 1; j < v.m[2].length && prochains.length < 8; j++) prochains.push([v.m[2][j], v.base + v.e[j], j]);
      const dans = t => { const x = t - h.min; return x < 0.3 ? 'à l\'arrêt' : Math.max(1, Math.round(x)) + ' min'; };
      f.innerHTML = `<p style="margin:6px 0 2px"><b class="bus-badge" style="background:${l.coul};color:${l.txt}">${app.propre(l.c)}</b> <span class="fort">→ ${app.propre(R.destinations[v.k[2]])}</span> <small>${app.propre((R.reseaux[l.r] || {}).nom || '')}</small></p>
        <div class="bus-arrets">${prochains.map(([a, t]) => `<div><span>${app.propre(R.arrets[a][2])}</span><span>${hhmm(t)} · ${dans(t)}</span></div>`).join('')}${v.m[2].length - 1 > v.i + 8 ? `<div class="petit2"><span>… terminus ${app.propre(R.arrets[v.m[2][v.m[2].length - 1]][2])}</span><span>${hhmm(v.base + v.e[v.e.length - 1])}</span></div>` : ''}</div>`;
      const reste = morceau(R, v.m[1], v.fr, 1);
      map.getSource('bus-suite').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { coul: l.coul }, geometry: { type: 'LineString', coordinates: reste } }, ...prochains.map(([a, t]) => ({ type: 'Feature', properties: { coul: l.coul, t: hhmm(t) }, geometry: { type: 'Point', coordinates: R.arrets[a].slice(0, 2) } }))] });
      const b = c.querySelector('.b-suivre'); b.hidden = false; b.setAttribute('aria-pressed', String(suivre));
    }
    function choisirVehicule(ic) {
      sel = ic == null ? null : { ic }; suivre = false; filtrer(); majFiche(); poser();
      const c = q._c; if (c) c.querySelector('.b-toutes').hidden = seule == null && !sel;
    }
    function choisirLigne(li, cadrer) {
      seule = li; sel = null; suivre = false; filtrer(); majFiche(); majEtat(heure(R, 0)); poser();
      const c = q._c; if (c) c.querySelector('.b-toutes').hidden = seule == null;
      if (li != null && cadrer) {
        let o = 180, s = 90, e = -180, n = -90; R.formes.forEach((f, i) => { if (R.formesLignes[i] !== li) return; for (const p of f) { o = Math.min(o, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); } });
        if (o < e) map.fitBounds([[o, s], [e, n]], { padding: app.marges({ top: 90, bottom: Math.round(innerHeight * 0.4), left: 40, right: 60 }), maxZoom: 15, duration: 900 });
      }
    }
    // Les prochains passages à un arrêt (d'après l'horaire), dans l'heure et demie.
    function passages(ia, max) {
      const h = heure(R, 0), liste = duJour(R, 0), l = [];
      for (const [k, dec] of liste) {
        const m = R.motifs[k[0]]; if (seule != null && m[0] !== seule) continue;
        const j = m[2].indexOf(ia); if (j < 0 || j === m[2].length - 1) continue;   // au terminus, on descend : ce n'est pas un départ
        const quand = k[3] + R.temps[k[4]][j] - dec, dans = quand - h.min; if (dans < -0.5 || dans > 90) continue;
        l.push([dans, quand, m[0], R.destinations[k[2]]]);
      }
      return l.sort((x, y) => x[0] - y[0]).slice(0, max || 8);
    }
    function ouvrirArret(ia, ll) {
      const ps = passages(ia, 8), li = [...R._lignesArret[ia]];
      const lignes = ps.map(([dans, , l, d]) => { const x = R.lignes[l]; return `<span style="display:flex;gap:6px;align-items:center;margin:2px 0"><b class="bus-badge" style="background:${x.coul};color:${x.txt}">${app.propre(x.c)}</b><span style="flex:1">${app.propre(d)}</span><span>${dans < 1 ? 'maintenant' : Math.round(dans) + ' min'}</span></span>`; }).join('');
      const el = app.bulle(ll || { lng: R.arrets[ia][0], lat: R.arrets[ia][1] }, `<span class="fort">${app.propre(R.arrets[ia][2])}</span>${ps.length ? `<small>Prochains passages d'après l'horaire :</small>${lignes}` : '<small>Aucun passage prévu dans l\'heure et demie.</small>'}${li.length > 1 ? `<span class="puces" style="margin-top:6px">${li.slice(0, 10).map(x => `<button data-l="${x}" title="Ne montrer que cette ligne" style="border-color:${R.lignes[x].coul}">${app.propre(R.lignes[x].c)}</button>`).join('')}</span>` : ''}`);
      if (el) el.querySelectorAll('button[data-l]').forEach(b => { b.onclick = e => { e.stopPropagation(); app.sansBulle(); choisirLigne(+b.dataset.l, true); }; });
    }

    const q = {
      theme: opts.theme || 'Bus', libelle: opts.libelle || 'Où sont les bus ?',
      aide: (opts.reseaux ? opts.reseaux + ' : leurs' : 'Les') + ' lignes régulières, leurs arrêts et leurs véhicules, d\'après les horaires que publient les réseaux. Aucun ne donne ici de position en direct : chaque véhicule est placé d\'après l\'horaire, à la seconde, le long du tracé de sa ligne, et roule en continu ; un retard ne se voit pas. De près, les véhicules prennent du volume (translucide, deux fois plus long que nature pour se voir). Touche un véhicule pour le suivre : sa ligne passe en avant, ses prochains arrêts s\'affichent avec leurs heures, et « Suivre ce bus » garde la carte sur lui. Touche un arrêt pour ses prochains passages, et ses lignes pour n\'en montrer qu\'une. La recherche trouve une ligne ou un arrêt. Les circuits scolaires ne sont pas montrés. Pour un trajet, l\'itinéraire de la carte a une option « En bus ». Sources : horaires publiés sur transport.data.gouv.fr (licence ODbL).',
      async ouvrir(a) {
        app = a; map = app.map;
        if (!R) { app.occupe(true, 'Lecture des horaires…'); try { R = await charger(opts.url); } catch (e) { R = null; } app.occupe(false); }
        if (app.active !== q) return;
        if (!R) { app.repondre(q.libelle, '<p>Les horaires du réseau n\'ont pas pu être lus.</p>'); return; }
        const c = app.repondre(q.libelle, `<p class="etat"></p>
          <div class="bus-cherche"><input type="search" class="bq" placeholder="Une ligne, un arrêt…" aria-label="Chercher une ligne ou un arrêt" autocomplete="off"><div class="puces bres"></div></div>
          <div class="legende"></div><div class="bus-fiche"></div>
          <div class="puces bus-act" style="margin-top:6px"><button class="b-suivre" hidden aria-pressed="false">Suivre ce bus</button><button class="b-toutes" hidden>Toutes les lignes</button></div>
          <p class="petit2" style="margin:6px 0 0">Véhicules placés d'après l'horaire, pas en direct. Touche un véhicule pour le suivre, un arrêt pour ses prochains passages.</p>
          <p class="petit">Horaires valables jusqu'au ${R.fin ? R.fin.slice(6) + '/' + R.fin.slice(4, 6) + '/' + R.fin.slice(0, 4) : '?'}. ${app.propre(R.source)}.</p>`);
        q._c = c; sel = null; suivre = false;
        poserCouches();
        app.legende(c, groupes(), () => { filtrer(); majEtat(heure(R, 0)); poser(); }, masques);
        c.querySelector('.b-suivre').onclick = e => { suivre = !suivre; e.currentTarget.setAttribute('aria-pressed', String(suivre)); if (suivre && sel && sel.v) map.easeTo({ center: sel.v.p, zoom: Math.max(map.getZoom(), 15.5), duration: 700 }); };
        c.querySelector('.b-toutes').onclick = () => { choisirLigne(null); c.querySelector('.bq').value = ''; c.querySelector('.bres').innerHTML = ''; };
        // Recherche : les lignes par leur numéro ou leur nom, les arrêts par leur nom.
        const bq = c.querySelector('.bq'), bres = c.querySelector('.bres');
        bq.oninput = () => {
          const t = sansAccent(bq.value.trim()); if (!t) { bres.innerHTML = ''; return; }
          const lignes = R.lignes.map((l, i) => [l, i]).filter(([l]) => sansAccent(l.c) === t || sansAccent(l.c).startsWith(t) || (t.length > 2 && sansAccent(l.n).includes(t))).slice(0, 6);
          const vus = new Set(), arrets = []; for (let i = 0; i < R.arrets.length && arrets.length < 6; i++) { const n = sansAccent(R.arrets[i][2]); if (t.length > 1 && n.includes(t) && !vus.has(n)) { vus.add(n); arrets.push(i); } }
          bres.innerHTML = lignes.map(([l, i]) => `<button data-l="${i}" style="border-color:${l.coul}"><b class="bus-badge" style="background:${l.coul};color:${l.txt}">${app.propre(l.c)}</b> ${app.propre(l.n).slice(0, 34)}</button>`).join('') + arrets.map(i => `<button data-a="${i}">◉ ${app.propre(R.arrets[i][2])}</button>`).join('') || '<span class="petit2">Rien trouvé.</span>';
        };
        bres.onclick = e => {
          const b = e.target.closest('button'); if (!b) return;
          bres.innerHTML = '';
          if (b.dataset.l != null) { choisirLigne(+b.dataset.l, true); return; }
          const ia = +b.dataset.a, p = R.arrets[ia]; map.flyTo({ center: [p[0], p[1]], zoom: Math.max(map.getZoom(), 16), duration: 900 }); map.once('moveend', () => { if (app.active === q) ouvrirArret(ia); });
        };
        filtrer(); relireEnRoute(heure(R, 0)); lent = Date.now(); majEtat(heure(R, 0)); poser();
        cancelAnimationFrame(raf); raf = requestAnimationFrame(boucle);
        clearInterval(q._fiche); q._fiche = setInterval(() => { if (sel) majFiche(); }, 5000);
        // Le doigt qui déplace la carte arrête de suivre le véhicule.
        S.bus.essai = { map, vehicules: () => lot, choisirVehicule, choisirLigne };   // pour les essais automatiques de la page
        map.on('dragstart', q._lacher = () => { if (suivre) { suivre = false; const b = c.querySelector('.b-suivre'); if (b) b.setAttribute('aria-pressed', 'false'); } });
      },
      toucher(a, ll) {
        if (!R || !map.getLayer('bus')) return;
        const pt = map.project(ll), boite = r => [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]];
        let v = map.queryRenderedFeatures(boite(16), { layers: ['bus', 'bus-3d-caisse', 'bus-3d-vitres', 'bus-sel'].filter(x => map.getLayer(x)) })[0];
        // Le véhicule le plus proche du doigt, à une trentaine de points près (en 3D, le relief décale ce que l'on voit).
        if (!v) { const mpp = 40075016 * Math.cos(ll.lat * RAD) / (512 * 2 ** map.getZoom()), lim = 30 * mpp / 1000; let dm = Infinity; for (const f of lot) { const d = S.distKm([ll.lng, ll.lat], f.geometry.coordinates); if (d < lim && d < dm) { dm = d; v = f; } } }
        if (v) { const ic = +v.properties.ic; choisirVehicule(ic); app.sansBulle(); return; }
        const s = map.queryRenderedFeatures(boite(12), { layers: ['bus-arrets'] })[0];
        if (s) { ouvrirArret(+s.properties.i, ll); return; }
        const l = map.queryRenderedFeatures(boite(8), { layers: ['bus-lignes'] })[0];
        if (l) {
          const li = R.lignes[l.properties.l];
          const el = app.bulle(ll, `<span class="fort">${nomLigne(li)}</span><small>${app.propre(li.n)}</small><small>${app.propre((R.reseaux[li.r] || {}).nom || '')}</small><span class="puces" style="margin-top:6px"><button class="b-seule">Ne montrer qu'elle</button></span>`);
          if (el) el.querySelector('.b-seule').onclick = e => { e.stopPropagation(); app.sansBulle(); choisirLigne(+l.properties.l, true); };
          return;
        }
        if (sel) { choisirVehicule(null); return; }   // toucher ailleurs relâche le véhicule suivi
        app.bullePoint(ll);   // rien du thème sous le doigt : la bulle du fond (lieu, altitude…)
      },
      plein: () => ({ bloc: '.bus-fiche', rangees: ['.bus-act', '.bres'], curseur: false, fermerBloc: () => { if (!sel) return false; choisirVehicule(null); return true; } }),
      fermer(a) { cancelAnimationFrame(raf); raf = 0; clearInterval(q._fiche); if (q._lacher) map.off('dragstart', q._lacher); sel = null; suivre = false; a.retirer(...COUCHES); a.sansBulle(); q._c = null; }
    };
    return q;
  }

  S.bus = { charger, trajet, theme, heure, hhmm };
})();
