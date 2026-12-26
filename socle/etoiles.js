/* « Où voir les étoiles ? » : le noir du ciel, ce que le relief en cache, et le ciel lui-même, à l'heure choisie.

   Socle.etoiles({
     fuseau, theme, libelle, famille       comme les thèmes de lumière ;
     lueur    adresse du fichier préparé par relais/lueur.py (éclairage des villes vu du satellite) ;
     lieux    [{ nom, ll: [lon, lat], note }] : lieux où l'on arrive en voiture, classés selon le ciel de la nuit ;
     note     phrase propre à l'endroit ; saison(mois, jour) : phrase propre à la date, ou rien.
   })

   La carte : en chaque maille, la lueur des villes (loi de Walker) et la part de ciel cachée par le relief de la vue.
   Le ciel : un panorama de 140° vu du point touché. L'horizon est calculé sur le relief (3 km finement, 28 à 37 km
   largement) ; étoiles, Voie lactée, Lune et planètes sont placées à l'heure du ruban ; les étoiles faibles s'effacent
   quand la Lune ou les villes éclairent le ciel ; la lueur des villes est dessinée du côté d'où elle vient.
   On fait glisser le panorama pour tourner le regard ; il s'agrandit d'un toucher. */
(function () {
  'use strict';
  const S = window.Socle, L = S.lumiere, RAD = Math.PI / 180, ici = document.currentScript.src;
  const sin = a => Math.sin(a * RAD), cos = a => Math.cos(a * RAD), mod = (a, n) => ((a % n) + n) % n;
  const hm = m => L.hm(mod(m, 1440)), COTES = ['le nord', 'le nord-est', 'l\'est', 'le sud-est', 'le sud', 'le sud-ouest', 'l\'ouest', 'le nord-ouest'];
  const jours = d => d.getTime() / 864e5 - 10957.5;   // jours depuis le 1er janvier 2000 à midi
  const demain = (j, n) => new Date(Date.parse(j + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  // ---------- Astronomie (positions au demi-degré près, vérifiées avec Astronomy Engine) ----------
  // Ascension droite et déclinaison (degrés) vers azimut et hauteur, pour un temps sidéral local ts (degrés).
  function versCiel(ad, dec, ts, lat) {
    const H = ts - ad, sh = sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H);
    return { az: mod(Math.atan2(sin(H), cos(H) * sin(lat) - Math.tan(dec * RAD) * cos(lat)) / RAD + 180, 360), h: Math.asin(Math.max(-1, Math.min(1, sh))) / RAD };
  }
  const sideral = (d, lon) => mod(280.4606 + 360.98564737 * d + lon, 360);
  const eclEq = (l, b) => { const e = 23.4393; return { ad: mod(Math.atan2(sin(l) * cos(e) - Math.tan(b * RAD) * sin(e), cos(l)) / RAD, 360), dec: Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l)) / RAD }; };
  function lune(d) {
    const l0 = 218.3164 + 13.17639648 * d, M = 134.9634 + 13.06499295 * d, Ms = 357.5291 + 0.98560028 * d, F = 93.2721 + 13.22935024 * d, D = 297.8502 + 12.19074912 * d;
    const l = l0 + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(Ms) - 0.114 * sin(2 * F) + 0.059 * sin(2 * D - 2 * M) + 0.057 * sin(2 * D - Ms - M);
    const b = 5.128 * sin(F) + 0.281 * sin(M + F) + 0.278 * sin(M - F) + 0.173 * sin(2 * D - F);
    const ls = 280.459 + 0.98564736 * d + 1.915 * sin(Ms) + 0.02 * sin(2 * Ms), e = mod(l - ls, 360);
    return Object.assign(eclEq(l, b), { eclairee: (1 - cos(b) * cos(e)) / 2, croit: e < 180 });
  }
  // Éléments d'orbite moyens (JPL, 1800-2050) : a, e, i, L, longitude du périhélie, nœud, puis leurs variations par siècle utiles.
  const ORB = {
    T: [1.00000261, 0.01671123, 0, 100.46457166, 102.93768193, 0, 35999.37244981, 0.32327364, 0],
    'Vénus': [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 58517.81538729, 0.00268329, -0.27769418],
    'Mars': [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499, 0.44441088, -0.29257343],
    'Jupiter': [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775, 0.21252668, 0.20469106],
    'Saturne': [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, 1222.49362201, -0.41897216, -0.28867794]
  };
  function helio(o, T) {
    const e = o[1], w = o[4] + o[7] * T, n = o[5] + o[8] * T, M = mod(o[3] + o[6] * T - w, 360); let E = M;
    for (let k = 0; k < 8; k++) E -= (E - e / RAD * sin(E) - M) / (1 - e * cos(E));
    const x = o[0] * (cos(E) - e), y = o[0] * Math.sqrt(1 - e * e) * sin(E), p = w - n, i = o[2];
    return [(cos(p) * cos(n) - sin(p) * sin(n) * cos(i)) * x + (-sin(p) * cos(n) - cos(p) * sin(n) * cos(i)) * y, (cos(p) * sin(n) + sin(p) * cos(n) * cos(i)) * x + (-sin(p) * sin(n) + cos(p) * cos(n) * cos(i)) * y, sin(p) * sin(i) * x + cos(p) * sin(i) * y];
  }
  function planetes(d) {
    const T = d / 36525, t = helio(ORB.T, T);
    return [['Vénus', -4.2, '#fffbe8'], ['Jupiter', -2.4, '#fff1d6'], ['Mars', 0.5, '#ffb08a'], ['Saturne', 0.8, '#f6e3b0']].map(p => { const v = helio(ORB[p[0]], T), x = v[0] - t[0], y = v[1] - t[1], z = v[2] - t[2]; return Object.assign({ nom: p[0], mag: p[1], coul: p[2] }, eclEq(Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD)); });
  }
  // Coordonnées galactiques vers ascension droite et déclinaison.
  function galEq(l, b) {
    const s = sin(b) * sin(27.128) + cos(b) * cos(27.128) * cos(122.932 - l);
    return { ad: mod(Math.atan2(cos(b) * sin(122.932 - l), sin(b) * cos(27.128) - cos(b) * sin(27.128) * cos(122.932 - l)) / RAD + 192.859, 360), dec: Math.asin(s) / RAD };
  }
  // La bande de la Voie lactée : taches douces, plus larges et plus claires vers le centre (longitude 0), semées une fois.
  const BANDE = (() => {
    let g = 7; const h = () => (g = (g * 16807) % 2147483647) / 2147483647, out = [];
    for (let l = 0; l < 360; l += 1.5) { const dc = Math.abs(((l + 180) % 360) - 180), f = 0.3 + 0.7 * Math.exp(-dc * dc / 2600), larg = 5 + 7 * Math.exp(-dc * dc / 700); for (let k = 0; k < 3; k++) { const b = (h() + h() + h() - 1.5) * larg; if (dc < 70 && Math.abs(b - 1) < 1.4 && h() < 0.75) continue; out.push(Object.assign(galEq(l + h() * 1.5, b), { r: 3 + 4 * h(), f: f * (0.6 + 0.4 * h()) })); } }
    return out;
  })();
  const NUAGES_M = [{ ad: 80.9, dec: -69.8, r: 4.5, nom: 'Grand Nuage de Magellan' }, { ad: 13.2, dec: -72.8, r: 2.4, nom: 'Petit Nuage de Magellan' }];
  const CENTRE = { ad: 266.4, dec: -28.9 };

  // ---------- Noir du ciel ----------
  // Magnitude limite à l'œil nu pour un ciel « fois » plus clair que le ciel naturel (21,8 mag/arcsec² ; formule de Schaefer).
  const limite = fois => { const sqm = 21.8 - 2.5 * Math.log10(fois); return 7.93 - 5 * Math.log10(Math.pow(10, 4.316 - sqm / 5) + 1); };
  /* La loi de Walker vaut à 45° de hauteur du côté d'une ville : additionnée tout autour, elle dit trop pour le ciel au-dessus
     de la tête. On n'en garde que 12 %, choix qui met le centre de Saint-Denis vers 18,5 mag/arcsec² (valeur courante d'un
     centre-ville) et l'intérieur de l'île au-delà de 21. À recaler le jour où l'on a des mesures au sol. */
  const surTete = I => 1 + 0.12 * I;
  const CLASSES = [
    { cle: 'a', max: 5, couleur: '#2f2a78', rvb: [47, 42, 120, 175], texte: 'ciel très noir', dit: 'ciel très noir' },
    { cle: 'b', max: 12, couleur: '#6a7bd0', rvb: [106, 123, 208, 160], texte: 'ciel noir', dit: 'ciel noir' },
    { cle: 'c', max: 35, couleur: '#e0a45a', rvb: [224, 164, 90, 150], texte: 'lueur des villes', dit: 'ciel éclairci par les villes' },
    { cle: 'd', max: Infinity, couleur: '#f8e7a6', rvb: [248, 231, 166, 165], texte: 'ciel de ville', dit: 'ciel de ville' }
  ];
  const ENC = { cle: 'e', couleur: '#5f6b66', rvb: [95, 107, 102, 170], texte: 'noir mais encaissé' };
  const classe = I => CLASSES.find(c => I <= c.max);

  function etoiles(opts) {
    let D = null, C = null, tour = 0, tourP = 0, prevu = false, temps = null, memo = { masques: new Set() };
    const e = { nuit: null, m: null, az: 180, point: null, nom: null, hor: null, prof: null };
    const instant = m => L.instant(opts.fuseau, e.nuit, m);

    async function lire() {
      if (!C) C = await (await fetch(new URL('ciel.json', ici))).json();
      if (!D) { const j = await (await fetch(opts.lueur)).json(), b = atob(j.v); j.t = Uint8Array.from(b, c => c.charCodeAt(0)); D = j; }
    }
    // Lueur des villes en un point : multiple de la clarté naturelle du ciel ; null hors du fichier.
    function lueur(lon, lat) {
      const [o, s, est, n] = D.bornes, x = (lon - o) / (est - o) * D.w - 0.5, y = (n - lat) / (n - s) * D.h - 0.5; if (x < 0 || y < 0 || x > D.w - 1.001 || y > D.h - 1.001) return null;
      const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * D.w + i, t = D.t;
      return Math.pow(10, ((t[k] * (1 - fx) + t[k + 1] * fx) * (1 - fy) + (t[k + D.w] * (1 - fx) + t[k + D.w + 1] * fx) * fy) / 40 - 2.5);
    }
    // Part du ciel cachée par le relief, maille par maille : douze directions, pas qui s'allonge avec la distance.
    function cache(g) {
      const { w, h, z, pas } = g, out = new Float32Array(w * h), dir = Array.from({ length: 12 }, (_, i) => [sin(i * 30), -cos(i * 30)]);
      for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
        const z0 = z[k]; if (!(z0 > 0.5)) { out[k] = NaN; continue; } let som = 0;
        for (const d of dir) { let mx = 0; for (let t = 1.5; ; t *= 1.28) { const x = Math.round(i + d[0] * t), y = Math.round(j + d[1] * t); if (x < 0 || y < 0 || x >= w || y >= h) break; const p = (z[y * w + x] - z0) / (t * pas); if (p > mx) mx = p; } som += mx / Math.sqrt(1 + mx * mx); }
        out[k] = som / 12;
      }
      return out;
    }
    // Les couleurs sont ombrées par le relief (lumière du nord-ouest, relief accentué) : cirques et remparts se lisent sous les classes.
    const peindre = app => { const g = memo.g, o = memo.omb; if (g && app.active === q) app.poser('etoiles-ciel', g, app.peindre(g, k => { const c = memo.cl[k]; if (!c || memo.masques.has(c.cle)) return null; const f = o[k], v = c.rvb; return [Math.min(255, v[0] * f), Math.min(255, v[1] * f), Math.min(255, v[2] * f), v[3]]; })); };
    function ombrer(g) {
      const { w, h, z, pas } = g, out = new Float32Array(w * h).fill(1), lx = -0.5, ly = 0.5, lz = 0.7071, ex = 2.2 / (2 * pas);   // lumière à 45° de hauteur, venue du nord-ouest
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i, dx = (z[k + 1] - z[k - 1]) * ex, dy = (z[k - w] - z[k + w]) * ex; if (dx !== dx || dy !== dy) continue; const n = Math.sqrt(dx * dx + dy * dy + 1); out[k] = 0.5 + 0.85 * Math.max(0, (-dx * lx - dy * ly + lz) / n) / lz * 0.9; }
      return out;
    }
    async function carte(app) {
      const b = app.emprise(0.2), cle = b.map(v => v.toFixed(3)).join(), moi = ++tour; if (memo.cle === cle) { peindre(app); return; }
      app.occupe(true, 'Lecture du relief…'); let g; try { g = await app.grille(b, 400); } finally { app.occupe(false); }
      if (moi !== tour || app.active !== q) return;
      const ca = cache(g), cl = new Array(g.w * g.h);
      for (let j = 0, k = 0; j < g.h; j++) { const lat = app.versGeo(0, g.y1 - (j + 0.5) * (g.y1 - g.y0) / g.h)[1]; for (let i = 0; i < g.w; i++, k++) { if (ca[k] !== ca[k]) continue; const I = lueur(b[0] + (i + 0.5) / g.w * (b[2] - b[0]), lat); if (I == null) continue; const c = classe(I); cl[k] = ca[k] > 0.3 && (c.cle === 'a' || c.cle === 'b') ? ENC : c; } }
      Object.assign(memo, { g, cl, cle, omb: ombrer(g) }); peindre(app);
    }

    // Hauteur de l'horizon (degrés) dans les 360 directions, vue d'un point : relief proche puis lointain, courbure de la Terre comprise.
    async function horizon(app, ll, belvedere) {
      const pres = app.grille([ll.lng - 0.03, ll.lat - 0.028, ll.lng + 0.03, ll.lat + 0.028], 300), loin = app.grille([ll.lng - 0.36, ll.lat - 0.25, ll.lng + 0.36, ll.lat + 0.25], 560).catch(() => null);
      const g1 = await pres, g2 = await loin, k = app.indice(g1, ll.lng, ll.lat);
      // Un belvédère est au bord du vide : à 20 m de maille, il tombe parfois dans la falaise. On y prend le plus haut des alentours immédiats.
      let z0 = Math.max(0, g1.z[k] || 0); if (belvedere) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) z0 = Math.max(z0, g1.z[k + j * g1.w + i] || 0);
      const oeil = z0 + 1.7, hor = new Float32Array(360).fill(-0.5), mer = new Uint8Array(360).fill(1);
      for (const [g, dep] of [[g1, 2], [g2, 0]]) { if (!g) continue; const kk = app.indice(g, ll.lng, ll.lat), i0 = kk % g.w, j0 = (kk - i0) / g.w, d0 = g === g2 ? 2800 / g.pas : dep;
        for (let a = 0; a < 360; a++) { const dx = sin(a), dy = -cos(a); for (let t = d0; ; t += Math.max(0.7, t * 0.006)) { const x = i0 + dx * t, y = j0 + dy * t; if (x < 0 || y < 0 || x > g.w - 1.01 || y > g.h - 1.01) break; const i = x | 0, j = y | 0, fx = x - i, fy = y - j, n = j * g.w + i, zz = (g.z[n] * (1 - fx) + g.z[n + 1] * fx) * (1 - fy) + (g.z[n + g.w] * (1 - fx) + g.z[n + g.w + 1] * fx) * fy; if (!(zz > 1)) continue; const d = t * g.pas, h = Math.atan2(zz - oeil - d * d * 0.87 / 12742000, d) / RAD; if (h > hor[a]) { hor[a] = h; mer[a] = 0; } } } }
      let som = 0; for (const v of hor) som += Math.max(0, sin(v));
      return { hor, mer, cache: som / 360, alt: Math.round(z0), loin: !!g2 };
    }
    const auDessus = p => p.h > (e.hor ? e.hor.hor[Math.round(p.az) % 360] : 0);

    // La nuit choisie, par pas de 10 minutes : nuit noire (soleil sous -18°), Lune, centre de la Voie lactée.
    function profil(app) {
      const ll = e.point || app.map.getCenter(), pas = [];
      for (let m = 1020; m <= 1860; m += 10) { const t = instant(m), d = jours(t), ts = sideral(d, ll.lng), s = app.soleil(t, ll.lat, ll.lng), lu = lune(d), l = versCiel(lu.ad, lu.dec, ts, ll.lat), c = versCiel(CENTRE.ad, CENTRE.dec, ts, ll.lat); pas.push({ m, soleil: s.hauteur, lune: l.h - 0.95 * cos(l.h), eclairee: lu.eclairee, croit: lu.croit, centre: c.h, azCentre: c.az }); }
      const noire = pas.filter(p => p.soleil < -18), sans = noire.filter(p => p.lune < 0 || p.eclairee < 0.12), plages = [];
      for (const p of sans) { const f = plages[plages.length - 1]; if (f && p.m === f[1] + 10) f[1] = p.m; else plages.push([p.m, p.m]); }
      plages.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      e.prof = { pas, noire, plages, meilleure: plages[0] || null };
      return e.prof;
    }

    // Nuages prévus sur les lieux, pendant les heures noires de la nuit choisie ; puis le classement.
    async function classer(app) {
      const P = e.prof, moi = ++tourP, nuit = e.nuit, lieux = opts.lieux.map(l => ({ l, I: lueur(l.ll[0], l.ll[1]), nuages: null }));
      if (!temps || Date.now() - temps.lu > 18e5) {
        const j = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${opts.lieux.map(l => l.ll[1].toFixed(3)).join()}&longitude=${opts.lieux.map(l => l.ll[0].toFixed(3)).join()}&hourly=cloud_cover&forecast_days=7&past_days=1&timezone=${encodeURIComponent(opts.fuseau)}`);
        temps = j ? { lu: Date.now(), j: [].concat(j) } : null;
      }
      if (moi !== tourP || nuit !== e.nuit || app.active !== q) return null;
      let [a, b] = P.meilleure && P.meilleure[1] - P.meilleure[0] >= 180 ? P.meilleure : (P.noire.length ? [P.noire[0].m, P.noire[P.noire.length - 1].m] : [1200, 1440]);
      const n0 = nuitDe(); if (n0.nuit === nuit) a = Math.max(a, Math.min(n0.m, 1680));   // ce soir, les heures déjà passées ne comptent plus
      lieux.forEach((x, i) => {
        const h = temps && temps.j[i] && temps.j[i].hourly; if (!h) return; let mieux = null;
        // Les trois heures de suite les plus dégagées, avant une heure du matin si possible : on observe rarement jusqu'à l'aube.
        const fin = Math.min(b, Math.max(a + 180, 1500));
        for (let m = Math.ceil(a / 60) * 60; m + 120 <= Math.max(fin, a + 180); m += 60) { const v = [0, 60, 120].map(d => { const n = m + d, i2 = h.time.indexOf(demain(nuit, Math.floor(n / 1440)) + 'T' + String(Math.floor(mod(n, 1440) / 60)).padStart(2, '0') + ':00'); return i2 < 0 ? null : h.cloud_cover[i2]; }); if (v.some(y => y == null)) continue; const s = (v[0] + v[1] + v[2]) / 3; if (!mieux || s < mieux.s - 3) mieux = { s, m }; }
        if (mieux) { x.nuages = mieux.s; x.m = mieux.m; }
      });
      lieux.forEach(x => { x.note = (x.nuages == null ? 1 : Math.pow(1 - x.nuages / 100, 1.3) + 0.02) / surTete(x.I == null ? 5 : x.I); });
      return lieux.sort((x, y) => y.note - x.note);
    }

    // ---------- Le panorama ----------
    const LARG = 960, FOV = 140; let HAUT = 530, HC = 37;
    // Projection stéréographique (les constellations gardent leur forme), centrée sur la direction regardée, à 37° de hauteur.
    function projeter(az, h, partout) {
      const da = az - e.az, c = sin(HC) * sin(h) + cos(HC) * cos(h) * cos(da); if (c < (partout ? -0.97 : -0.25)) return null;
      const k = LARG / 2 / (2 * Math.tan(FOV / 4 * RAD)) * 2 / (1 + c);
      return [LARG / 2 + k * cos(h) * sin(da), HAUT / 2 - k * (cos(HC) * sin(h) - sin(HC) * cos(h) * cos(da))];
    }
    const teinteEtoile = bv => bv < 0 ? '#cfe0ff' : bv < 0.4 ? '#f2f6ff' : bv < 0.9 ? '#fff8e6' : bv < 1.4 ? '#ffe3b8' : '#ffc89a';
    const toile = document.createElement('canvas'), voile = document.createElement('canvas');   // la Voie lactée se peint au quart, puis s'agrandit : elle reste douce
    function dessiner(app) {
      if (toile.height !== HAUT || toile.width !== LARG) { toile.width = LARG; toile.height = HAUT; voile.width = LARG / 4; voile.height = Math.ceil(HAUT / 4); }
      HC = e.hc != null ? e.hc : Math.min(58, 37 * Math.max(1, HAUT / 530));   // un panorama plus haut regarde plus haut : l'horizon reste en bas ; en suivant le téléphone, on regarde où il pointe
      const x = toile.getContext('2d'), ll = e.point, t = instant(e.m), d = jours(t), ts = sideral(d, ll.lng), s = app.soleil(t, ll.lat, ll.lng), I = lueur(ll.lng, ll.lat) || 0;
      const lu = lune(d), pl = versCiel(lu.ad, lu.dec, ts, ll.lat); pl.h -= 0.95 * cos(pl.h);   // la Lune est proche : vue du sol, elle paraît un peu plus bas
      const clairLune = pl.h > 0 ? 33 * Math.pow(lu.eclairee, 2.5) * Math.sqrt(sin(pl.h)) : 0, crep = s.hauteur > -18 ? Math.pow(10, (s.hauteur + 18) / 4.2) - 1 : 0, fois = surTete(I) + clairLune + crep, lim = limite(Math.min(fois, 1e6));
      const f = Math.min(1, Math.log10(fois) / 2.6), mel = (a, b) => Math.round(a + (b - a) * f), ciel = (a, b) => `rgb(${mel(a[0], b[0])},${mel(a[1], b[1])},${mel(a[2], b[2])})`;
      const gr = x.createLinearGradient(0, 0, 0, HAUT); gr.addColorStop(0, ciel([5, 8, 20], [58, 92, 150])); gr.addColorStop(1, ciel([14, 22, 44], [146, 168, 200])); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = gr; x.fillRect(0, 0, LARG, HAUT);
      const tache = (p, r, c0, a) => { const g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], r); g.addColorStop(0, `rgba(${c0},${a})`); g.addColorStop(1, `rgba(${c0},0)`); x.fillStyle = g; x.fillRect(p[0] - r, p[1] - r, 2 * r, 2 * r); };
      x.globalCompositeOperation = 'lighter';
      const u = LARG / FOV, vl = Math.max(0, Math.min(1, (lim - 4.6) / 1.7));   // la Voie lactée s'efface avant les étoiles
      if (vl > 0) {
        const v = voile.getContext('2d'); v.globalCompositeOperation = 'source-over'; v.fillStyle = '#000'; v.fillRect(0, 0, voile.width, voile.height); v.globalCompositeOperation = 'lighter';
        for (const b of BANDE.concat(NUAGES_M.map(n => Object.assign({ f: 1.8 }, n)))) { const p = versCiel(b.ad, b.dec, ts, ll.lat); if (p.h < -4) continue; const xy = projeter(p.az, p.h); if (!xy || xy[0] < -80 || xy[0] > LARG + 80) continue; const r0 = b.r * u * 0.42, a0 = xy[0] / 4, b0 = xy[1] / 4, g = v.createRadialGradient(a0, b0, 0, a0, b0, r0); g.addColorStop(0, `rgba(150,160,205,${(0.13 * b.f).toFixed(3)})`); g.addColorStop(1, 'rgba(150,160,205,0)'); v.fillStyle = g; v.fillRect(a0 - r0, b0 - r0, 2 * r0, 2 * r0); }
        x.imageSmoothingQuality = 'high'; x.globalAlpha = 0.8 * vl; x.drawImage(voile, 0, 0, LARG, HAUT); x.globalAlpha = 1;
      }
      // La lueur des villes, du côté d'où elle vient.
      const cote = new Float32Array(60); for (const v of D.villes) { const dx = (v[0] - ll.lng) * 111.2 * cos(ll.lat), dy = (v[1] - ll.lat) * 111.2; cote[Math.floor(mod(Math.atan2(dx, dy) / RAD, 360) / 6)] += 0.01 * v[2] * Math.pow(dx * dx + dy * dy + 1, -1.25); }
      cote.forEach((v, i) => { v *= 0.25; const xy = projeter(i * 6 + 3, -1); if (xy && v > 0.02 && xy[0] > -200 && xy[0] < LARG + 200) tache(xy, 90 + 130 * Math.min(1, Math.sqrt(v)), '255,176,96', Math.min(0.5, 0.42 * Math.sqrt(v))); });
      if (pl.h > -2 && lu.eclairee > 0.05) { const xy = projeter(pl.az, pl.h); if (xy) tache(xy, 60 + 200 * lu.eclairee, '214,224,255', 0.4 * lu.eclairee); }
      x.globalCompositeOperation = 'source-over';
      // Traits et noms des constellations, étoiles, planètes, Lune.
      const pos = (ad, dec) => { const p = versCiel(ad, dec, ts, ll.lat); return p.h > -6 ? projeter(p.az, p.h) : null; }, net = Math.max(0, Math.min(1, (lim - 1.5) / 2.5));
      x.strokeStyle = `rgba(150,176,226,${0.34 * net})`; x.lineWidth = 1.3; x.beginPath();
      for (const l of C.lignes) { let av = null; for (const c of l) { const p = pos(c[0], c[1]); if (p && av && Math.abs(p[0] - av[0]) < 400) { x.moveTo(av[0], av[1]); x.lineTo(p[0], p[1]); } av = p; } } x.stroke();
      const pris = [], libre = (cx, cy, w, h) => { if (cx - w / 2 < 4 || cx + w / 2 > LARG - 4 || cy - h < 2 || cy > HAUT) return false; if (pris.some(r => Math.abs(r[0] - cx) < (r[2] + w) / 2 && Math.abs(r[1] - cy) < (r[3] + h) / 2)) return false; pris.push([cx, cy, w, h]); return true; };
      const FONTE = '"Source Sans 3", Arial, sans-serif', dire = (tx, cx, cy, taille, coul, gras) => { x.font = `${gras ? '600 ' : ''}${taille}px ${FONTE}`; x.textAlign = 'center'; const w = x.measureText(tx).width + 10; if (!libre(cx, cy, w, taille + 4)) return; x.lineWidth = 4; x.strokeStyle = 'rgba(6,10,22,0.7)'; x.lineJoin = 'round'; x.strokeText(tx, cx, cy); x.fillStyle = coul; x.fillText(tx, cx, cy); };
      const noms = [];
      for (const st of C.etoiles) { if (st[2] > lim) break; const p = versCiel(st[0], st[1], ts, ll.lat); if (p.h < -1) continue; const xy = projeter(p.az, p.h); if (!xy || xy[0] < -5 || xy[0] > LARG + 5) continue; const r = Math.max(0.7, 3.9 - 0.62 * st[2]), a = Math.min(1, 0.35 + 0.5 * (lim - st[2])); if (st[2] < 1.6) { x.globalCompositeOperation = 'lighter'; tache(xy, r * 4, '200,215,255', 0.35 * a); x.globalCompositeOperation = 'source-over'; } x.globalAlpha = a; x.fillStyle = teinteEtoile(st[3]); x.beginPath(); x.arc(xy[0], xy[1], r, 0, 7); x.fill(); x.globalAlpha = 1; if (st[4] && auDessus(p)) noms.push([st[4], xy, 23, '#e6ecfa']); }
      const astres = planetes(d).map(pn => Object.assign(pn, versCiel(pn.ad, pn.dec, ts, ll.lat))).filter(pn => pn.h > 0 && pn.mag < lim);
      for (const pn of astres) { const xy = projeter(pn.az, pn.h); if (!xy) continue; const r = 5.6 - 0.5 * pn.mag; tache(xy, r * 4, '255,236,196', 0.5); x.fillStyle = pn.coul; x.beginPath(); x.arc(xy[0], xy[1], r, 0, 7); x.fill(); if (auDessus(pn)) noms.unshift([pn.nom, xy, 25, '#ffe2a0']); }
      const lxy = pl.h > -2 ? projeter(pl.az, pl.h) : null;
      if (lxy) {   // la Lune, agrandie ; sa part éclairée regarde le Soleil
        const so = projeter(s.azimut, Math.max(-60, s.hauteur)) || [s.azimut - e.az > 0 ? 3000 : -3000, 1500], ang = Math.atan2(so[1] - lxy[1], so[0] - lxy[0]), R = 17, k = 1 - 2 * lu.eclairee;
        x.save(); x.translate(lxy[0], lxy[1]); x.rotate(ang); x.fillStyle = '#39415a'; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); x.fillStyle = '#fbf6e4'; x.beginPath(); x.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); x.ellipse(0, 0, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, k > 0); x.fill(); x.restore();
        if (auDessus(pl)) noms.unshift(['Lune', [lxy[0], lxy[1] + 6], 25, '#fff']);
      }
      // Le relief en silhouette, la mer où il n'y en a pas, puis les points cardinaux.
      // Dans cette projection, l'horizon entier est une courbe fermée autour du ciel : on peint ce qui est dehors.
      const H = e.hor; x.beginPath(); for (let a = 0; a < 360; a++) { const xy = projeter(a, H ? H.hor[a] : 0, true); a ? x.lineTo(xy[0], xy[1]) : x.moveTo(xy[0], xy[1]); } x.closePath();
      x.strokeStyle = 'rgba(150,170,205,0.45)'; x.lineWidth = 2.4; x.stroke(); x.rect(-10, -10, LARG + 20, HAUT + 20);
      const gs = x.createLinearGradient(0, HAUT * 0.4, 0, HAUT); gs.addColorStop(0, '#0b1119'); gs.addColorStop(1, '#05080d'); x.fillStyle = gs; x.fill('evenodd');
      ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'].forEach((n, i) => { const xy = projeter(i * 45, -2); if (!xy || xy[0] < 14 || xy[0] > LARG - 14) return; const y = Math.min(HAUT - 9, xy[1] + 26); x.font = `600 ${n.length === 1 ? 27 : 21}px ${FONTE}`; x.textAlign = 'center'; x.fillStyle = n.length === 1 ? '#e2bd62' : '#8d9ab2'; x.fillText(n, xy[0], y); });
      for (const n of noms) dire(n[0], n[1][0], n[1][1] - 14 - (n[0] === 'Lune' ? 12 : 0), n[2], n[3], true);
      if (net > 0.4) { if (vl > 0.3) for (const n of NUAGES_M) { const p = versCiel(n.ad, n.dec, ts, ll.lat); if (auDessus(p)) { const xy = projeter(p.az, p.h); if (xy) dire(n.nom, xy[0], xy[1] + 34, 20, '#b9c6ea'); } }
        for (const c of C.constellations) { const p = versCiel(c[1], c[2], ts, ll.lat); if (p.h < 8 || !auDessus(p)) continue; const xy = projeter(p.az, p.h); if (xy) dire(c[0], xy[0], xy[1], c[3] === 1 ? 21 : 19, 'rgba(158,180,226,0.95)'); } }
      /* L'image change, le bloc reste : la copie du plein écran n'est pas refaite à chaque pas, on peut donc la faire glisser. */
      const url = toile.toDataURL('image/jpeg', 0.86), alt = `Le ciel vers ${COTES[Math.round(e.az / 45) % 8]} à ${hm(e.m)}, au-dessus du relief`;
      if (!cielEl.querySelector('img')) cielEl.innerHTML = `<img alt=""><button class="agr" aria-label="Agrandir ou réduire le ciel" title="Agrandir le ciel"></button><button class="vl">Voie lactée</button><button class="g" aria-label="Tourner le regard vers la gauche">‹</button><button class="d" aria-label="Tourner le regard vers la droite">›</button>${suivable ? '<button class="suivre" aria-pressed="false">Suivre le téléphone</button>' : ''}`;
      document.querySelectorAll('.ciel img').forEach(i => { i.src = url; i.alt = alt; i.width = LARG; i.height = HAUT; });
      // Sur la carte, l'éventail montre ce que le panorama regarde.
      const rayon = 15 * Math.pow(2, 9 - app.map.getZoom()), pts = [[ll.lng, ll.lat]]; for (let a = -60; a <= 60; a += 6) pts.push([ll.lng + rayon * sin(e.az + a) / 111.2 / cos(ll.lat), ll.lat + rayon * cos(e.az + a) / 111.2]); pts.push(pts[0]);
      const map = app.map, geo = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } }, src = map.getSource('etoiles-regard');
      if (src) src.setData(geo); else { map.addSource('etoiles-regard', { type: 'geojson', data: geo }); map.addLayer({ id: 'etoiles-regard', type: 'fill', source: 'etoiles-regard', paint: { 'fill-color': '#ffe08a', 'fill-opacity': 0.3, 'fill-outline-color': '#ffffff' } }); if (map.getLayer('etoiles-lieux')) map.moveLayer('etoiles-regard', 'etoiles-lieux'); }
      return { I, lu, pl, s, astres, fois };
    }

    // ---------- Panneau ----------
    function phrase(app, r) {
      const c = q._c, P = e.prof, lieu = e.nom ? `<span class="fort">${app.propre(e.nom)}</span>` : 'Ce point', cl = classe(r.I), x = e.rang && e.rang.find(y => y.l.nom === e.nom), b = P.meilleure, m0 = P.pas[0], lm = P.pas.filter(p => p.lune > 0 && p.soleil < -12), out = [];
      const enc = e.hor ? Math.round(100 * e.hor.cache) : null;
      out.push(`${lieu}${e.hor ? ` (${e.hor.alt} m)` : ''} : <span class="fort">${cl.dit}</span>${x && x.nuages != null ? `, ${Math.round(x.nuages)} % de nuages prévus vers ${hm(x.m)}` : ''}.`);
      if (enc != null) out.push(enc < 3 ? 'Le relief ne cache presque rien.' : `Le relief cache ${enc} % du ciel.`);
      out.push(b && b[1] - b[0] >= 30 ? `Nuit noire sans Lune gênante de <span class="fort">${hm(b[0])}</span> à <span class="fort">${hm(b[1])}</span>.` : `La Lune, éclairée à ${Math.round(100 * m0.eclairee)} %, gêne toute la nuit : seules les étoiles les plus vives ressortent.`);
      if (b && lm.length && m0.eclairee >= 0.12) out.push(`Lune éclairée à ${Math.round(100 * m0.eclairee)} %, visible de ${hm(lm[0].m)} à ${hm(lm[lm.length - 1].m)}.`);
      const cn = P.noire.filter(p => p.centre > 15);
      out.push(cn.length ? `Le cœur de la Voie lactée est haut de ${hm(cn[0].m)} à ${hm(cn[cn.length - 1].m)}.` : 'Le cœur de la Voie lactée n\'est pas visible en ce moment : il passe de jour.');
      if (r.astres.length) out.push(`À ${hm(e.m)}, ${r.astres.map(a => `${a.nom} vers ${COTES[Math.round(a.az / 45) % 8]}, à ${Math.round(a.h)}°`).join(' ; ')}.`);
      const [, mo, jo] = e.nuit.split('-').map(Number), sa = opts.saison && opts.saison(mo, jo); if (sa) out.push(sa);
      const l = e.nom && opts.lieux.find(y => y.nom === e.nom); if (l && l.note) out.push(app.propre(l.note));
      const h = out.join(' '), et = c.querySelector('.etat'); if (et.innerHTML !== h) et.innerHTML = h; c.querySelector('.heure').textContent = hm(e.m);
    }
    const tracer = app => { if (!e.point || app.active !== q) return; try { phrase(app, dessiner(app)); } catch (x) { console.error(x); } };
    const demander = app => { if (!prevu) { prevu = true; requestAnimationFrame(() => { prevu = false; tracer(app); }); } };
    let tourH = 0, cielEl = null, glisse = null, tourG = 0, capteur = null, dernier = 0;
    /* « Suivre le téléphone » : le panorama regarde où pointe le dos de l'appareil, d'après sa boussole et son inclinaison.
       Le mouvement est amorti (un quart de l'écart à chaque mesure) et le ciel redessiné huit fois par seconde au plus.
       iPhone : la boussole se demande d'un toucher (requestPermission) et se lit dans webkitCompassHeading ; ailleurs,
       dans l'angle alpha d'une orientation absolue. Tenu à plat, le téléphone ne dit pas où l'on regarde. */
    const suivable = 'DeviceOrientationEvent' in window && window.matchMedia && matchMedia('(pointer: coarse)').matches;
    function suivre(app, oui) {
      const b = () => document.querySelectorAll('.ciel .suivre').forEach(x => x.setAttribute('aria-pressed', String(!!capteur)));
      if (capteur) { window.removeEventListener('deviceorientationabsolute', capteur); window.removeEventListener('deviceorientation', capteur); capteur = null; e.hc = null; }
      if (!oui) { b(); if (app.active === q) demander(app); return; }
      const lancer = () => {
        capteur = ev => {
          const cap = ev.webkitCompassHeading != null ? ev.webkitCompassHeading : (ev.absolute && ev.alpha != null ? 360 - ev.alpha : null); if (cap == null || ev.beta == null) return;
          const haut = Math.max(-5, Math.min(85, ev.beta - 90)), d = mod(cap - e.az + 180, 360) - 180;
          e.az = mod(e.az + d * 0.25, 360); e.hc = (e.hc == null ? haut : e.hc + (haut - e.hc) * 0.25);
          const t = Date.now(); if (t - dernier > 120) { dernier = t; demander(app); }
        };
        window.addEventListener('deviceorientationabsolute', capteur); window.addEventListener('deviceorientation', capteur); b();
      };
      const D = window.DeviceOrientationEvent;
      if (D && typeof D.requestPermission === 'function') D.requestPermission().then(rep => { if (rep === 'granted') lancer(); else { app.occupe(true, 'Boussole refusée : autorise le mouvement et l\'orientation pour ce site.'); setTimeout(() => app.occupe(false), 3500); } }).catch(() => { });
      else lancer();
    }
    /* Le ciel en grand. Téléphone : le panorama prend la place de la carte, entre la phrase et le ruban. Ordinateur : il sort
       du panneau et s'étale sur la carte. Sa hauteur suit la place disponible ; la projection regarde alors plus haut. */
    function agrandir(app, oui) {
      e.grand = oui; document.body.classList.toggle('cielgrand', oui); const moi = ++tourG;
      if (app.bureau) { if (oui) document.body.append(cielEl); else if (q._c && !q._c.contains(cielEl)) q._c.querySelector('.etat').after(cielEl); }
      else if (oui && !document.querySelector('.pilote.plein')) { const b = document.querySelector('.reponse h2 .grand'); if (b) b.click(); }
      const mesurer = () => {
        if (moi !== tourG || app.active !== q) return; let w = 360, h = 199;
        if (!oui) { h = w * (innerHeight < 700 ? 0.46 : 0.55); }
        else if (app.bureau) { w = cielEl.clientWidth || 800; h = Math.min(innerHeight - 110, w * 0.62); }
        else { const pil = document.querySelector('.pilote.plein'), bloc = pil && pil.querySelector('.p-bloc'); if (bloc) { const tete = pil.querySelector('.p-tete').getBoundingClientRect(), bas = pil.querySelector('.p-bas').getBoundingClientRect(), bl = bloc.getBoundingClientRect(); w = bl.width; h = innerHeight - tete.bottom - (bas.height - bl.height) - 34; } }
        HAUT = Math.round(Math.max(0.4, Math.min(1.7, h / w)) * LARG / 2) * 2; tracer(app); if (!oui) setTimeout(() => cadrer(app), 80);
      };
      setTimeout(mesurer, 60);
    }
    // Tous les lieux dans la partie de la carte que l'interface laisse libre, à plat (la 3D se demande).
    function cadrer(app) {
      if (app.active !== q || e.cadre || e.grand) return; const pil = document.querySelector('.pilote.plein'); let haut = 150, bas = Math.round(innerHeight * 0.6);
      if (pil) { haut = pil.querySelector('.p-tete').getBoundingClientRect().bottom + 22; bas = innerHeight - pil.querySelector('.p-bas').getBoundingClientRect().top + 26; if (!pil.querySelector('.p-bloc img')) return; }
      const lo = opts.lieux.map(l => l.ll[0]), la = opts.lieux.map(l => l.ll[1]); e.cadre = true;
      app.map.fitBounds([[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]], { padding: app.marges({ top: haut, bottom: bas, left: 44, right: 44 }), pitch: 0, bearing: 0, duration: 500 });
    }
    async function aller(app, ll, nom) {
      const moi = ++tourH; e.point = { lng: ll.lng, lat: ll.lat }; e.nom = nom || null; e.hor = null; marquer(app); boutons(app); profil(app);
      app.occupe(true, 'Lecture des crêtes alentour…'); let h = null; try { h = await horizon(app, e.point, !!nom); } catch (x) { console.error(x); } app.occupe(false);
      if (moi !== tourH || app.active !== q) return; e.hor = h; tracer(app); setTimeout(() => cadrer(app), 350);
    }
    function boutons(app) {
      const c = q._c.querySelector('.lieux'), r = e.rang || opts.lieux.map(l => ({ l, nuages: null }));
      // « Relief 3D » en tête de rangée : la carte s'ouvre à plat, plus lisible ; un toucher l'incline sur le relief, un autre la remet à plat.
      c.innerHTML = `<button class="b3d" aria-pressed="${!!app.relief3d && app.map.getPitch() > 5}">Relief 3D</button>` + r.slice(0, 4).concat(r.slice(4).filter(x => x.l.nom === e.nom)).map(x => `<button data-n="${app.propre(x.l.nom)}" aria-pressed="${x.l.nom === e.nom}">${app.propre(x.l.nom)}${x.nuages == null ? '' : ` · ${Math.round(x.nuages)} %`}</button>`).join('');
      c.querySelectorAll('button[data-n]').forEach(b => { b.onclick = () => { const l = opts.lieux.find(y => y.nom === b.dataset.n); choisirLieu(app, l); }; });
      c.querySelector('.b3d').onclick = ev => { const oui = ev.target.getAttribute('aria-pressed') !== 'true'; ev.target.setAttribute('aria-pressed', oui); if (oui && !app.relief3d) app.mettre3d(true); app.map.easeTo({ pitch: oui ? 52 : 0, bearing: oui ? app.map.getBearing() : 0, duration: 800 }); };
    }
    function choisirLieu(app, l) { const p = app.map.project(l.ll), cv = app.map.getCanvas(); if (e.cadre && !e.grand && (p.x < 30 || p.y < 110 || p.x > cv.clientWidth - 30 || p.y > cv.clientHeight * 0.5)) app.map.easeTo({ center: l.ll, offset: app.bureau ? [0, 0] : [0, -cv.clientHeight * 0.16], duration: 700 }); return aller(app, { lng: l.ll[0], lat: l.ll[1] }, l.nom); }
    function marquer(app) {
      const map = app.map, geo = { type: 'FeatureCollection', features: opts.lieux.map(l => ({ type: 'Feature', properties: { nom: l.nom, ici: l.nom === e.nom ? 1 : 0, rang: e.rang ? e.rang.findIndex(x => x.l === l) : 9 }, geometry: { type: 'Point', coordinates: l.ll } })) };
      if (e.point && !e.nom) geo.features.push({ type: 'Feature', properties: { nom: '', ici: 1, rang: 0 }, geometry: { type: 'Point', coordinates: [e.point.lng, e.point.lat] } });
      if (app.active !== q) return;   // le thème a été fermé pendant une lecture : ne rien reposer
      if (map.getSource('etoiles-lieux')) { map.getSource('etoiles-lieux').setData(geo); return; }
      map.addSource('etoiles-lieux', { type: 'geojson', data: geo });
      map.addLayer({ id: 'etoiles-lieux', type: 'circle', source: 'etoiles-lieux', paint: { 'circle-radius': ['case', ['==', ['get', 'ici'], 1], 8, 5.5], 'circle-color': ['case', ['==', ['get', 'ici'], 1], '#ffd95e', '#fff6d6'], 'circle-stroke-color': '#10192a', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'etoiles-noms', type: 'symbol', source: 'etoiles-lieux', layout: { 'symbol-sort-key': ['-', ['get', 'rang'], ['*', 20, ['get', 'ici']]], 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 13, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.75, 'text-justify': 'auto', 'text-max-width': 9 }, paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(16,25,42,0.9)', 'text-halo-width': 1.8 } });
    }
    const nuitDe = () => { const n = L.maintenant(opts.fuseau); return n.minutes < 420 ? { nuit: demain(n.jour, -1), m: n.minutes + 1440 } : { nuit: n.jour, m: n.minutes }; };
    // Maintenant si la nuit est tombée, sinon le début des heures noires.
    function caler(app) {
      const n = nuitDe(); e.nuit = n.nuit; const P = profil(app), noir = P.noire.length && P.noire[0].m;
      e.m = n.m >= 1020 && P.pas.some(p => p.m === Math.floor(n.m / 10) * 10 && p.soleil < -12) ? Math.floor(n.m / 10) * 10 : Math.max(noir || 1200, P.meilleure ? Math.min(P.meilleure[0], 1500) : 0) || 1200;
    }
    const memoriser = () => { const c = q._c; c.querySelector('.jour').value = e.nuit; c.querySelector('.h').value = e.m; };
    async function nuitChoisie(app, garder) {
      profil(app); e.rang = null; const av = e.nom; tracer(app); const r = await classer(app); if (!r) return; e.rang = r;
      const libre = !e.point; marquer(app);
      if (libre && !garder) await choisirLieu(app, r[0].l); else { boutons(app); if (av || e.point) tracer(app); }
    }

    const q = {
      theme: opts.theme || 'Étoiles', libelle: opts.libelle || 'Où voir les étoiles ?',
      aide: 'La lumière des villes est mesurée par satellite : radiance nocturne de l\'instrument VIIRS (NASA), médiane d\'un an de nuits sans Lune, vers 1 h 30 du matin. La clarté du ciel, elle, en est déduite : la lumière est étalée avec la distance selon la loi de Walker, une formule tirée de relevés autour de villes californiennes. Les classes se comparent entre elles, sans calage sur des mesures au sol ; elles ignorent l\'écran que fait le relief entre une ville et le point, et le capteur voit mal la lumière bleue des LED. Gris-vert : le ciel y est noir, mais le relief en cache près d\'un tiers ou plus ; seul le relief de la vue est compté. Le panorama, lui, lit les crêtes jusqu\'à une trentaine de kilomètres et place les étoiles, la Lune et les planètes au demi-degré près à l\'heure choisie. Les étoiles faibles s\'effacent quand la Lune, le crépuscule ou les villes éclairent le ciel ; les nuages n\'y sont pas dessinés. La Lune est agrandie, la Voie lactée est schématique. Le pourcentage à côté d\'un lieu est la couverture nuageuse prévue par Open-Meteo sur ses trois heures les plus dégagées : la maille du modèle fait plusieurs kilomètres. Les lieux se rejoignent en voiture : vérifie l\'accès, la météo et de quoi te couvrir avant de monter.',
      async ouvrir(app) {
        app.occupe(true, 'Lecture du ciel…'); try { await lire(); } finally { app.occupe(false); } if (app.active !== q) return;
        if (e.nuit) profil(app); else caler(app);
        const c = q._c = app.repondre(q.libelle, `<div class="ligne"><input type="date" class="jour" aria-label="Nuit du"><span class="fort heure"></span><button class="now">Maintenant</button></div><input type="range" class="h" min="1020" max="1860" step="10">
          <p class="etat">Lecture du ciel…</p><div class="ciel"></div><div class="puces lieux"></div><div class="legende"></div>
          <p class="petit">${opts.note || ''} Touche la carte pour voir le ciel depuis un autre point ; fais glisser le ciel pour tourner le regard.</p>`);
        cielEl = c.querySelector('.ciel'); e.cadre = false; e.grand = false; HAUT = Math.round(LARG * (innerHeight < 700 ? 0.46 : 0.55) / 2) * 2;
        app.legende(c, CLASSES.concat(ENC), () => peindre(app), memo.masques);
        memoriser();
        c.querySelector('.h').oninput = ev => { e.m = +ev.target.value; demander(app); };
        c.querySelector('.jour').onchange = ev => { if (ev.target.value) { e.nuit = ev.target.value; nuitChoisie(app); } };
        c.querySelector('.now').onclick = () => { caler(app); memoriser(); nuitChoisie(app); };
        /* Les commandes sont posées sur le ciel (et sur sa copie en plein écran, qui relaie les touchers) : flèches, « Voie lactée »
           (son cœur dans la nuit noire, à mi-hauteur du ciel ; quand il n'est pas là, le point de la bande le mieux placé), agrandir. */
        cielEl.onclick = ev => {
          const b = ev.target.closest('button'); if (!b) return;
          if (b.matches('.g, .d')) { e.az = mod(Math.round((e.az + (b.matches('.g') ? -45 : 45)) / 45) * 45, 360); demander(app); }
          else if (b.matches('.agr')) agrandir(app, !e.grand);
          else if (b.matches('.suivre')) suivre(app, !capteur);
          else if (b.matches('.vl')) {
            const cn = e.prof.noire.filter(p => p.centre > 15).sort((a, b) => Math.abs(a.centre - 48) - Math.abs(b.centre - 48))[0];
            if (cn) { e.m = cn.m; e.az = Math.round(cn.azCentre); } else { const ts = sideral(jours(instant(e.m)), e.point.lng); let mx = null; for (let l = 0; l < 360; l += 5) { const g = galEq(l, 0), p = versCiel(g.ad, g.dec, ts, e.point.lat); if (p.h > 15 && p.h < 65 && (!mx || Math.abs(p.h - 40) < Math.abs(mx.h - 40))) mx = p; } if (mx) e.az = Math.round(mx.az); }
            memoriser(); demander(app);
          }
        };
        // Glisser le ciel tourne le regard : écouté au niveau de la page, pour valoir aussi sur la copie du plein écran.
        q._bas = ev => { const c2 = ev.target.closest && ev.target.closest('.ciel'); if (c2 && !ev.target.closest('button')) { if (capteur) suivre(app, false); glisse = { x: ev.clientX, az: e.az, w: c2.clientWidth || 360 }; } };
        q._bouge = ev => { if (glisse) { e.az = mod(glisse.az - (ev.clientX - glisse.x) / glisse.w * FOV * 0.85, 360); demander(app); } };
        q._leve = () => { glisse = null; };
        document.addEventListener('pointerdown', q._bas); window.addEventListener('pointermove', q._bouge); window.addEventListener('pointerup', q._leve); window.addEventListener('pointercancel', q._leve);
        app.suivre(q, () => { carte(app).catch(x => console.error(x)); demander(app); });
        marquer(app); boutons(app); const pt = carte(app).catch(x => console.error(x)); await nuitChoisie(app); if (e.point && !e.hor) await aller(app, e.point, e.nom); await pt;
      },
      toucher(app, ll) {
        const p = app.map.project(ll), f = app.map.queryRenderedFeatures([[p.x - 16, p.y - 16], [p.x + 16, p.y + 16]], { layers: ['etoiles-lieux', 'etoiles-noms'].filter(i => app.map.getLayer(i)) }).find(y => y.properties.nom);
        const l = f && opts.lieux.find(y => y.nom === f.properties.nom); if (l) choisirLieu(app, l); else aller(app, ll);
      },
      plein(app) {
        const c = q._c;
        return {
          bloc: '.ciel', rangees: ['.lieux'],
          ruban: { min: 1020, max: 1860, pas: 10, echelle: 1, texte: hm, lire: () => e.m, ecrire: v => { e.m = v; c.querySelector('.h').value = v; demander(app); }, graduations: Array.from({ length: 15 }, (_, i) => ({ v: 1020 + i * 60, texte: i % 2 ? '' : mod(17 + i, 24) + ' h' })), plages: () => (e.prof ? e.prof.plages : []) },
          date: { lire: () => e.nuit, ecrire: v => { e.nuit = v; c.querySelector('.jour').value = v; nuitChoisie(app); } }
        };
      },
      fermer(app) { tour++; tourP++; tourH++; tourG++; glisse = null; if (capteur) suivre(app, false); document.body.classList.remove('cielgrand'); if (cielEl && cielEl.parentNode === document.body) cielEl.remove();
        document.removeEventListener('pointerdown', q._bas); window.removeEventListener('pointermove', q._bouge); window.removeEventListener('pointerup', q._leve); window.removeEventListener('pointercancel', q._leve); app.occupe(false); app.retirer('etoiles-noms', 'etoiles-lieux', 'etoiles-regard', 'etoiles-ciel'); }
    };
    q._essai = { e, horizon, suivre, lueur: (a, b) => lueur(a, b), lune, planetes, versCiel, sideral, jours };
    return q;
  }
  // La prochaine nuit noire vue d'un point (soleil sous -18°), et sa Lune : pour la page d'entrée, sans ouvrir le thème.
  etoiles.nuit = (app, lon, lat, t0) => {
    const l = []; for (let t = t0; t < t0 + 26 * 36e5; t += 6e5) { if (app.soleil(new Date(t), lat, lon).hauteur < -18) l.push(t); else if (l.length) break; }
    if (!l.length) return null; const lu = lune(jours(new Date(l[l.length >> 1]))), haute = t => { const d = jours(new Date(t)), m = lune(d); return versCiel(m.ad, m.dec, sideral(d, lon), lat).h > 0; };
    const sans = l.filter(t => !haute(t)), suite = []; for (const t of sans) { const s = suite[suite.length - 1]; if (s && t - s[1] < 7e5) s[1] = t; else suite.push([t, t]); }
    return { a: l[0], b: l[l.length - 1], eclairee: lu.eclairee, sansLune: suite.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0] || null };
  };
  S.etoiles = etoiles;
})();
