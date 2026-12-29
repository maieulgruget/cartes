/* Le calcul des vagues sur le vrai fond, pour la carte « Vagues » (socle/vagues.js). Tourne dans un fil à part.
   Même principe que socle/houle.js (optique des vagues : l'eikonale pour les crêtes, la conservation du flux d'énergie pour la
   hauteur), poussé jusqu'au sable : chaque vague est suivie une par une, avec sa propre hauteur, et l'on garde de quoi savoir où
   elle casse.

   Des calculs emboîtés : le champ, à grosse maille, pour toute la côte de la carte ; un large (une quinzaine de kilomètres) ;
   un fin, autour de la vue. Chacun reçoit sur ses bords la phase et l'énergie du précédent : les crêtes et les zones d'abri
   sont donc les mêmes à toutes les échelles, et passent de l'un à l'autre sans couture.

   Entrée  G  : { w, h, pas (m), z: altitudes IGN 69 (ligne 0 au nord), x0, y1, pasM : coin nord-ouest et maille en Mercator }
           sc : { H (hauteur significative au large, m), T (période, s), dir (d'où elle vient, °), N (niveau de la mer, m IGN 69) }
   Sortie, par maille :
     S   phase (radians) : une crête passe là où S = 2πt/T, à un nombre entier de tours près
     K   ce que devient au large une vague de 1 m si elle ne casse pas : le fond la relève, les caps la tournent
     B   plus forte valeur rencontrée en chemin de H·K / (0,78 × profondeur) : une vague de hauteur f × H a cassé là où f × B > 1
     L   son rang le long de la crête (m) : la même vague garde le même rang jusqu'au bord
     ux, uy  sens de marche (x vers l'est, y vers le sud)
     J   1 là où ce rang saute, 0 ailleurs, en fondu : deux trains de vagues partis de loin l'un de l'autre s'y rejoignent
     à terre, près de l'eau : S de l'arrivée au bord, R jet de rive (m) dépassé par 2 % des vagues (Stockdon 2006), B = -1
   Et des rayons remontés depuis le rivage, sur lesquels la page tend les rouleaux ; et les rochers que la mer frappe.

   opts.gain (facultatif) : { w, h, x0, y1, pasM, A } une table de √Q, la part du rapport des hauteurs due au seul chemin des vagues
   (réfraction, réflexion, abri), calculée d'avance là où la première crête arrivée ne suffit pas : au bord du canyon de Nazaré,
   la houle rebondit et se croise (relais/nazare_houle.py). Elle remplace l'énergie de ce calcul ; les crêtes restent les siennes.

   Limites : pas de réflexion sur les murs et les falaises, ni courant, ni vent local, ni mers croisées. */
(function (racine) {
  'use strict';
  const g = 9.81, RAD = Math.PI / 180, DEUXPI = 2 * Math.PI, GAMMA = 0.78, ETALEMENT = [[-24, 0.08], [-12, 0.24], [12, 0.24], [24, 0.08], [0, 0.36]];   // la direction moyenne en dernier : c'est elle qu'on garde
  const onde = (T, d) => { const L0 = g * T * T / DEUXPI; return DEUXPI / (L0 * Math.pow(Math.tanh(Math.pow(DEUXPI * d / L0, 0.75)), 2 / 3)); };   // Fenton et McKee 1990
  const groupe = (T, k, d) => { const c = DEUXPI / T / k, kh = Math.min(k * d, 20); return 0.5 * c * (1 + 2 * kh / Math.sinh(2 * kh)); };
  const stockdon = (H, T, b) => { const L0 = g * T * T / DEUXPI, a = Math.sqrt(H * L0); return b / Math.sqrt(H / L0) < 0.3 ? 0.043 * a : 1.1 * (0.35 * b * a + 0.5 * Math.sqrt(H * L0 * (0.563 * b * b + 0.004))); };

  function lisser(A, bon, w, h, tours) {
    const n = w * h; let a = A, b = new Float32Array(n);
    for (let t = 0; t < tours; t++) {
      for (let c = 0; c < n; c++) {
        if (!bon[c]) { b[c] = a[c]; continue; } const i = c % w; let s = a[c] * 4, p = 4;
        if (i > 0 && bon[c - 1]) { s += a[c - 1]; p++; } if (i < w - 1 && bon[c + 1]) { s += a[c + 1]; p++; } if (c >= w && bon[c - w]) { s += a[c - w]; p++; } if (c < n - w && bon[c + w]) { s += a[c + w]; p++; } b[c] = s / p;
      }
      [a, b] = [b, a];
    }
    if (a !== A) A.set(a); return A;
  }

  // Le rivage le plus proche des mailles « ou », de proche en proche (au plus 40 mailles).
  function porter(rives, ou, w, h) {
    const n = w * h, q = new Int32Array(n).fill(-1); let front = rives.slice(); for (const c of front) q[c] = c;
    for (let t = 0; t < 40 && front.length; t++) { const s = []; for (const c of front) for (const v of [c - 1, c + 1, c - w, c + w]) if (v >= 0 && v < n && ou[v] && q[v] < 0) { q[v] = q[c]; s.push(v); } front = s; }
    return q;
  }

  // Pour chaque maille sèche proche de l'eau : la maille du bord la plus proche, et sa distance (en mailles).
  function rivage(bon, sec, w, h) {
    const n = w * h, pred = new Int32Array(n).fill(-1), dist = new Float32Array(n).fill(1e9), rives = [];
    for (let c = 2 * w; c < n - 2 * w; c++) { if (!bon[c]) continue; const i = c % w; if (i < 2 || i > w - 3) continue; if (sec[c - 1] || sec[c + 1] || sec[c - w] || sec[c + w]) { pred[c] = c; dist[c] = 0; rives.push(c); } }
    const passe = (c, b, l) => { if (sec[c] && pred[b] >= 0 && dist[b] + l < dist[c]) { dist[c] = dist[b] + l; pred[c] = pred[b]; } };
    for (let t = 0; t < 2; t++) {
      for (let j = 1; j < h; j++) for (let i = 1, c = j * w + 1; i < w - 1; i++, c++) if (sec[c]) { passe(c, c - 1, 1); passe(c, c - w, 1); passe(c, c - w - 1, 1.414); passe(c, c - w + 1, 1.414); }
      for (let j = h - 2; j >= 0; j--) for (let i = w - 2, c = j * w + i; i > 0; i--, c--) if (sec[c]) { passe(c, c + 1, 1); passe(c, c + w, 1); passe(c, c + w + 1, 1.414); passe(c, c + w - 1, 1.414); }
    }
    return { pred, dist, rives };
  }

  /* Où le rang des vagues saute d'une maille à sa voisine : derrière un haut-fond, au bord d'un canyon, deux trains se rejoignent,
     et la taille d'une vague, tirée de son rang, y changeait d'un coup ; sa crête semblait tranchée. La page y prend un autre
     tirage, continu. Un rang seulement resserré (d'un tiers) compte aussi : la même vague y battrait tous les
     trente mètres. J : 1 à moins d'un quart de la portée (m) d'un saut, 0 au-delà ; distance de proche en proche, en deux passages. */
  function sauts(L, bon, w, h, pas, echelle, portee) {
    const n = w * h, D = new Float32Array(n).fill(1e9), rayon = Math.max(3, portee / pas), k = Math.max(1, Math.round(0.05 * echelle / pas)); let un = false;
    for (let j = 0, c = 0; j < h; j++) for (let i = 0; i < w; i++, c++) {
      if (!bon[c]) continue; const a = i >= k && bon[c - k] ? k : 0, b = i < w - k && bon[c + k] ? k : 0, e = j >= k && bon[c - k * w] ? k : 0, f = j < h - k && bon[c + k * w] ? k : 0;
      if (Math.hypot(a + b ? (L[c + b] - L[c - a]) / (a + b) : 0, e + f ? (L[c + f * w] - L[c - e * w]) / (e + f) : 0) > 1.35 * pas) { D[c] = 0; un = true; }
    }
    if (!un) return D.fill(0);
    for (let j = 0, c = 0; j < h; j++) for (let i = 0; i < w; i++, c++) { let v = D[c]; if (i) v = Math.min(v, D[c - 1] + 1); if (j) { v = Math.min(v, D[c - w] + 1); if (i) v = Math.min(v, D[c - w - 1] + 1.414); if (i < w - 1) v = Math.min(v, D[c - w + 1] + 1.414); } D[c] = v; }
    for (let j = h - 1, c = n - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, c--) { let v = D[c]; if (i < w - 1) v = Math.min(v, D[c + 1] + 1); if (j < h - 1) { v = Math.min(v, D[c + w] + 1); if (i < w - 1) v = Math.min(v, D[c + w + 1] + 1.414); if (i) v = Math.min(v, D[c + w - 1] + 1.414); } D[c] = v; }
    for (let c = 0; c < n; c++) { const t = Math.max(0, Math.min(1, (rayon - D[c]) / (0.75 * rayon))); D[c] = t * t * (3 - 2 * t); }
    return etaler(D, new Uint8Array(n).fill(1), w, h, 0.2 * portee / pas);   // les doigts du repérage se referment, le passage se fait en douceur
  }

  // Moyenne glissante sur l'eau seulement, trois passages dans chaque sens (proche d'une cloche), quel que soit le rayon.
  function etaler(A, bon, w, h, sigma) {
    const r = Math.max(0, Math.round(sigma)); if (!r) return A; const n = w * h; let a = Float32Array.from(A, (v, c) => bon[c] ? v : 0), p = Float32Array.from(bon);
    const passer = (src, pas, lg, nb, saut) => { const o = new Float32Array(n); for (let k = 0; k < nb; k++) { const d = k * saut; let s = 0; for (let i = 0; i < Math.min(lg, r + 1); i++) s += src[d + i * pas]; for (let i = 0; i < lg; i++) { o[d + i * pas] = s; if (i + r + 1 < lg) s += src[d + (i + r + 1) * pas]; if (i - r >= 0) s -= src[d + (i - r) * pas]; } } return o; };
    for (let t = 0; t < 2; t++) { a = passer(a, 1, w, h, w); p = passer(p, 1, w, h, w); a = passer(a, w, h, w, 1); p = passer(p, w, h, w, 1); const m = (2 * r + 1) * (2 * r + 1); for (let c = 0; c < n; c++) { a[c] /= m; p[c] /= m; } }
    for (let c = 0; c < n; c++) if (bon[c]) A[c] = p[c] > 1e-4 ? a[c] / p[c] : A[c]; return A;
  }

  // Lecture adoucie d'un champ du calcul large, au point (x, y) de Mercator ; NaN hors de l'eau atteinte.
  function lecteur(P) {
    const { w, h, x0, y1, pasM } = P.G, bon = P.bon;
    return (A, x, y) => { const X = (x - x0) / pasM - .5, Y = (y1 - y) / pasM - .5, i = Math.floor(X), j = Math.floor(Y); if (i < 0 || j < 0 || i > w - 2 || j > h - 2) return NaN; const u = X - i, v = Y - j, c = j * w + i; let s = 0, p = 0; for (const [e, q] of [[c, (1 - u) * (1 - v)], [c + 1, u * (1 - v)], [c + w, (1 - u) * v], [c + w + 1, u * v]]) if (bon[e]) { s += A[e] * q; p += q; } return p > .3 ? s / p : NaN; };
  }

  // La table opts.gain au point (x, y) de Mercator ; à moins d'un kilomètre de son bord, et au-delà, elle rejoint 0,95 : le plateau du large.
  function lecteurGain(t) {
    return (x, y) => { const X = (x - t.x0) / t.pasM - .5, Y = (t.y1 - y) / t.pasM - .5, i = Math.floor(X), j = Math.floor(Y); if (i < 0 || j < 0 || i > t.w - 2 || j > t.h - 2) return .95; const u = X - i, v = Y - j, c = j * t.w + i, q = (t.A[c] * (1 - u) + t.A[c + 1] * u) * (1 - v) + (t.A[c + t.w] * (1 - u) + t.A[c + t.w + 1] * u) * v, b = Math.min(1, Math.min(i, j, t.w - 2 - i, t.h - 2 - j) / 14); return .95 + (q - .95) * b; };
  }

  // parent : le calcul large (rendu avec opts.large), dont la houle entre par les bords. opts.large : pas de rivage ni de rayons.
  function calculer(G, sc, parent, opts) {
    const large = !!(opts && opts.large), lireP = parent && lecteur(parent);
    const { w, h, pas, z } = G, n = w * h, T = Math.max(3, sc.T), N = sc.N || 0, cg0 = g * T / (2 * DEUXPI), k0 = DEUXPI * DEUXPI / (g * T * T);
    const d = new Float32Array(n), pk = new Float32Array(n), cg = new Float32Array(n), NT = 6001, tk = new Float32Array(NT), tc = new Float32Array(NT);
    for (let i = 0; i < NT; i++) { const p = Math.max(0.15, i / 40); tk[i] = onde(T, p); tc[i] = groupe(T, tk[i], p); }
    const eau = new Uint8Array(n); for (let c = 0; c < n; c++) { d[c] = N - z[c]; if (d[c] > 0.03) eau[c] = 1; else d[c] = Math.min(d[c], 0); }
    /* Une vague ne sent pas les bosses bien plus courtes qu'elle : sa vitesse se calcule sur un fond adouci. Pour les crêtes à plat
       (opts.doux), l'adoucissement va jusqu'à la moitié d'une longueur d'onde : un chenal étroit y pliait les crêtes en épingle. */
    const gain = opts && opts.gain, tours = opts && (opts.doux || gain && large) ? Math.max(4, Math.min(40, Math.round(Math.pow(1.2 * g * T * T / DEUXPI / pas, 2)))) : large ? 4 : 24;
    const ds = lisser(Float32Array.from(d), eau, w, h, tours);
    /* Au bord d'un canyon, le fond tombe de 100 m en quelques mailles : une houle de 400 m de long ne le suit pas à la lettre. Le
       calcul fin prend alors, dès 6 m d'eau, un fond adouci sur un huitième de sa longueur, et garde le relevé tel quel sur la plage. */
    if (gain && !large) { const a = etaler(Float32Array.from(d, v => Math.min(v, 150)), eau, w, h, Math.min(70, 0.13 * g * T * T / DEUXPI) / pas); for (let c = 0; c < n; c++) if (eau[c]) { const b = Math.max(0, Math.min(1, (d[c] - 6) / 10)); ds[c] += (a[c] - ds[c]) * b; } }
    for (let c = 0; c < n; c++) if (eau[c]) { const i = Math.min(NT - 1, Math.round(ds[c] * 40)); pk[c] = tk[i] * pas; cg[c] = tc[i]; }
    const E = new Float32Array(n), Q = new Float32Array(n), S = new Float32Array(n), ux = new Float32Array(n), uy = new Float32Array(n), L = new Float32Array(n), bon = new Uint8Array(n), entree = new Float32Array(n), dirs = []; let ordre = null, m = 0, bord = null;
    // Une houle longue, venue de loin, arrive bien groupée en direction ; une mer courte, levée ici, s'étale deux fois plus.
    const eventail = Math.max(0.45, Math.min(1, 1 - (T - 8) / 8 * 0.55));
    /* Profondeur d'entrée du calcul large : l'onde y ignore encore le fond (le quart de sa longueur au large, 40 m au plus). Une baie
       peu profonde n'en a pas : on prend alors l'eau la plus profonde de ses bords. */
    let creux = 0; for (let i = 0; i < w; i++) creux = Math.max(creux, d[i], d[n - w + i]); for (let j = 0; j < h; j++) creux = Math.max(creux, d[j * w], d[j * w + w - 1]);
    const seuil = Math.min(40, 0.25 * g * T * T / DEUXPI, 0.6 * creux), partout = !!(opts && opts.partout);
    ETALEMENT.forEach(([dd, poids], rang) => {
      const a = (sc.dir + dd * eventail + 180) * RAD, px = Math.sin(a), py = -Math.cos(a), P = new Float32Array(n).fill(1e9), graine = new Uint8Array(n), centre = !dd;
      /* L'onde entre par les bords tournés vers elle. Calcul large : une onde plane, par les bords où l'eau est assez profonde
         pour qu'elle le soit encore. Calcul fin : la phase, l'énergie et le rang des crêtes du calcul large. */
      const q0 = new Float32Array(n), pd = parent && parent.dirs[rang];
      const semer = (i, j, nx, ny) => {
        const c = j * w + i; if (graine[c] || !eau[c]) return;
        if (!parent) { if (d[c] < seuil || px * nx + py * ny < 0.05) return; graine[c] = 1; P[c] = k0 * (px * i + py * j) * pas; q0[c] = 1; if (centre) L[c] = (i * -py + j * px) * pas; return; }
        if (!pd) return; const x = G.x0 + (i + .5) * G.pasM, y = G.y1 - (j + .5) * G.pasM, p = lireP(pd.P, x, y); if (!(p === p) || lireP(pd.vx, x, y) * nx + lireP(pd.vy, x, y) * ny < 0.02) return;
        graine[c] = 1; P[c] = p; q0[c] = lireP(pd.q, x, y) || 0; if (centre) { L[c] = lireP(parent.L, x, y); entree[c] = lireP(parent.B, x, y) || 0; }
      };
      for (let i = 0; i < w; i++) { semer(i, 0, 0, 1); semer(i, h - 1, 0, -1); } for (let j = 0; j < h; j++) { semer(0, j, 1, 0); semer(w - 1, j, -1, 0); }
      /* Une mer levée ici, par un vent de terre, n'entre par aucun bord : elle naît partout, et grossit avec l'eau libre qu'elle a
         derrière elle. L'onde plane est alors posée sur toute l'eau d'au moins 3 m ; le reste se calcule comme d'habitude. */
      if (partout) {
        if (parent) { for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const c = j * w + i; if (graine[c] || !pd || !(d[c] > 3)) continue; const x = G.x0 + (i + .5) * G.pasM, y = G.y1 - (j + .5) * G.pasM, p = lireP(pd.P, x, y); if (!(p === p)) continue; graine[c] = 1; P[c] = p; q0[c] = lireP(pd.q, x, y) || 0; if (centre) L[c] = lireP(parent.L, x, y); } }
        else {
          const libre = new Float32Array(n), ax = Math.abs(px), ay = Math.abs(py), si = px > 0 ? -1 : 1, sj = py > 0 ? -1 : 1;
          for (let b = 0; b < h; b++) for (let a2 = 0; a2 < w; a2++) { const i = si < 0 ? a2 : w - 1 - a2, j = sj < 0 ? b : h - 1 - b, c = j * w + i; if (!eau[c]) continue; const fx = i + si >= 0 && i + si < w ? libre[c + si] : 3e4, fy = j + sj >= 0 && j + sj < h ? libre[c + sj * w] : 3e4; libre[c] = pas + (ax * fx + ay * fy) / (ax + ay); }
          for (let c = 0; c < n; c++) if (d[c] > 3) { const i = c % w, j = (c - i) / w; graine[c] = 1; P[c] = k0 * (px * i + py * j) * pas; q0[c] = Math.min(1, (libre[c] + 800) / 12000); if (centre) L[c] = (i * -py + j * px) * pas; }
        }
      }
      let mn = 1e9; for (let c = 0; c < n; c++) if (graine[c] && P[c] < mn) mn = P[c]; if (mn === 1e9) { dirs.push(null); return; } if (!parent) for (let c = 0; c < n; c++) if (graine[c]) P[c] -= mn;
      const maj = (c, i) => {
        if (!(d[c] > 0) || graine[c]) return; const f = pk[c], ax = Math.min(i > 0 ? P[c - 1] : 1e9, i < w - 1 ? P[c + 1] : 1e9), ay = Math.min(c >= w ? P[c - w] : 1e9, c < n - w ? P[c + w] : 1e9); if (ax === 1e9 && ay === 1e9) return;
        const df = ax - ay, u = df >= f || -df >= f ? Math.min(ax, ay) + f : (ax + ay + Math.sqrt(2 * f * f - df * df)) / 2; if (u < P[c]) { if (P[c] - u > 0.02) bouge++; P[c] = u; }
      };
      let bouge = 1; for (let t = 0; t < 10 && bouge; t++) {   // jusqu'à ce que plus rien ne change
        bouge = 0;
        for (let j = 0; j < h; j++) for (let i = 0, c = j * w; i < w; i++, c++) maj(c, i); for (let j = 0; j < h; j++) for (let i = w - 1, c = j * w + i; i >= 0; i--, c--) maj(c, i);
        for (let j = h - 1; j >= 0; j--) for (let i = 0, c = j * w; i < w; i++, c++) maj(c, i); for (let j = h - 1; j >= 0; j--) for (let i = w - 1, c = j * w + i; i >= 0; i--, c--) maj(c, i);
      }
      for (let c = 0; c < n; c++) bon[c] = P[c] < 1e9 ? 1 : 0;
      /* La méthode avance par mailles : un lissage rend aux crêtes leur courbe. Au bord, on prolonge d'abord la phase sur le
         sable, sans quoi le lissage l'aplatirait contre le rivage et les vagues y marcheraient de travers. */
      if (centre && !large) {
        const sec = new Uint8Array(n); for (let c = 0; c < n; c++) sec[c] = eau[c] ? 0 : 1; bord = rivage(bon, sec, w, h);
        const M = Uint8Array.from(bon); for (let c = 0; c < n; c++) if (sec[c] && bord.pred[c] >= 0 && bord.dist[c] < 16) { M[c] = 1; P[c] = P[bord.pred[c]] + Math.min(1, pk[bord.pred[c]]) * bord.dist[c]; }
        lisser(P, M, w, h, 30); for (let c = 0; c < n; c++) if (M[c] && !bon[c]) bon[c] = 2;   // 2 : sable, prolongé
      } else lisser(P, bon, w, h, large ? 6 : 4);
      let smax = 0, smin = 1e9;
      const vx = centre ? ux : new Float32Array(n), vy = centre ? uy : new Float32Array(n);
      for (let c = 0; c < n; c++) {
        if (!bon[c]) continue; if (bon[c] === 1) { if (P[c] > smax) smax = P[c]; if (P[c] < smin) smin = P[c]; } const i = c % w, l = i > 0 && bon[c - 1], r = i < w - 1 && bon[c + 1], t = c >= w && bon[c - w], b = c < n - w && bon[c + w];
        const gx = l && r ? (P[c + 1] - P[c - 1]) / 2 : r ? P[c + 1] - P[c] : l ? P[c] - P[c - 1] : 0, gy = t && b ? (P[c + w] - P[c - w]) / 2 : b ? P[c + w] - P[c] : t ? P[c] - P[c - w] : 0, q = Math.hypot(gx, gy);
        vx[c] = q > 1e-6 ? gx / q : px; vy[c] = q > 1e-6 ? gy / q : py;
      }
      const NB = 1 << 16, cpt = new Uint32Array(NB + 1), or = new Int32Array(n), e2 = (NB - 1) / (smax - smin || 1), casier = c => Math.min(NB - 1, Math.max(0, (P[c] - smin) * e2)) | 0; m = 0;   // de l'amont vers l'aval : tri par phase croissante
      for (let c = 0; c < n; c++) if (bon[c] === 2) bon[c] = 0; for (let c = 0; c < n; c++) if (bon[c]) cpt[casier(c) + 1]++; for (let b = 0; b < NB; b++) cpt[b + 1] += cpt[b]; for (let c = 0; c < n; c++) if (bon[c]) { or[cpt[casier(c)]++] = c; m++; }
      /* L'énergie passe de maille en maille, vers l'aval, sans se perdre : là où deux trains de crêtes se rejoignent derrière un
         haut-fond, elle s'additionne et file avec eux (la vague de Belharra). Chaque maille donne à ses voisines d'aval, à
         proportion de sa direction ; si l'une est déjà passée, l'autre reçoit tout. */
      const q = new Float32Array(n), recu = new Float32Array(n), fait = new Uint8Array(n);
      for (let o = 0; o < m; o++) {
        const c = or[o], i = c % w, X = vx[c], Y = vy[c], aX = Math.abs(X), aY = Math.abs(Y);
        if (graine[c]) q[c] = q0[c];
        else {
          q[c] = recu[c] / Math.max(0.2, aX + aY);
          if (centre) { const cx = X > 0 ? c - 1 : c + 1, cy = Y > 0 ? c - w : c + w, wx = (X > 0 ? i > 0 : i < w - 1) && fait[cx] ? aX : 0, wy = cy >= 0 && cy < n && fait[cy] ? aY : 0; if (wx + wy > 0.02) L[c] = ((wx ? wx * L[cx] : 0) + (wy ? wy * L[cy] : 0)) / (wx + wy); }
        }
        const dx = X > 0 ? c + 1 : c - 1, dy = Y > 0 ? c + w : c - w, gX = (X > 0 ? i < w - 1 : i > 0) && eau[dx], gY = dy >= 0 && dy < n && eau[dy];   // hors de la grille ou à terre, la part est perdue
        const pX = gX && fait[dx], pY = gY && fait[dy]; if (gX && !pX) recu[dx] += q[c] * (aX + (pY ? aY : 0)); if (gY && !pY) recu[dy] += q[c] * (aY + (pX ? aX : 0));
        fait[c] = 1; Q[c] += poids * q[c];
      }
      if (centre) { S.set(P); ordre = or; } if (large) dirs.push({ P, q, vx, vy });
    });
    if (!ordre) return null;
    /* Les rayons seuls feraient des pinceaux de houle trop nets : une vague de 17 s étale son énergie sur plusieurs dizaines de
       mètres (diffraction). Le flux est donc adouci sur une fraction de la longueur d'onde du large, avant la levée par le fond. */
    if (gain) { const lireG = lecteurGain(gain); for (let c = 0; c < n; c++) if (bon[c]) { const i = c % w, q = lireG(G.x0 + (i + .5) * G.pasM, G.y1 - ((c - i) / w + .5) * G.pasM); Q[c] = q * q; } }
    else etaler(Q, bon, w, h, Math.min(90, 0.15 * g * T * T / DEUXPI) / pas);
    for (let c = 0; c < n; c++) if (bon[c]) E[c] = Q[c] * cg0 / cg[c];
    const K = new Float32Array(n), B = new Float32Array(n), R = new Float32Array(n);
    for (let c = 0; c < n; c++) if (bon[c]) K[c] = Math.min(2.6, Math.sqrt(E[c]));
    // Le déferlement, cumulé le long du chemin : passée une barre de sable, une vague cassée le reste.
    const Bp = new Float32Array(n), vu = new Uint8Array(n);
    for (let o = 0; o < m; o++) {
      const c = ordre[o], i = c % w, r = sc.H * K[c] / (GAMMA * Math.max(0.05, d[c])), X = ux[c], Y = uy[c], cx = X > 0 ? c - 1 : c + 1, cy = Y > 0 ? c - w : c + w, okx = (X > 0 ? i > 0 : i < w - 1) && vu[cx], oky = cy >= 0 && cy < n && vu[cy], wx = okx ? Math.abs(X) : 0, wy = oky ? Math.abs(Y) : 0;
      Bp[c] = Math.max(r, entree[c], wx + wy > 0.02 ? (wx * (okx ? Bp[cx] : 0) + wy * (oky ? Bp[cy] : 0)) / (wx + wy) : 0); vu[c] = 1;
    }
    for (let c = 0; c < n; c++) B[c] = Bp[c]; lisser(B, bon, w, h, large ? 2 : 10);

    const L00 = g * T * T / DEUXPI, echelle = Math.max(70, Math.min(420, L00 * .55)), aPlat = 5 * L00 * Math.pow(Math.tanh(Math.pow(DEUXPI * 12 / L00, .75)), 2 / 3);   // longueur sur laquelle la taille d'une vague change, en volume et à plat (socle/vagues.js)
    const J = opts && opts.doux ? sauts(L, bon, w, h, pas, aPlat, .5 * aPlat) : sauts(L, bon, w, h, pas, echelle, echelle);
    if (parent && !large) for (let j = 0, c = 0; j < h; j++) for (let i = 0; i < w; i++, c++) if (bon[c]) { const v = lireP(parent.J, G.x0 + (i + .5) * G.pasM, G.y1 - (j + .5) * G.pasM); if (v > J[c]) J[c] = v; }   // un saut tout proche, hors de la fenêtre, compte aussi : les deux nappes se raccordent
    /* La première arrivée plie une crête en angle vif là où deux trains se rejoignent. Une houle de 300 m de long ne le peut pas : la
       diffraction arrondit le coude sur une fraction de sa longueur. Fait au large seulement ; près du bord, le tracé reste le sien.
       La moyenne d'une phase qui avance est faussée au bord de la grille ou d'une côte : on lui rend ce que le décalage lui a ôté. */
    if (gain) {
      const r = Math.min(90, .16 * L00) / pas, eauB = bon, P = Float32Array.from(S), a = etaler(Float32Array.from(S), eauB, w, h, r), mi = etaler(Float32Array.from({ length: n }, (_, c) => c % w), eauB, w, h, r), mj = etaler(Float32Array.from({ length: n }, (_, c) => (c / w) | 0), eauB, w, h, r);
      for (let c = 0; c < n; c++) if (bon[c]) { const b = Math.max(0, Math.min(1, (d[c] - 6) / 10)); if (b) { const i = c % w, j = (c - i) / w; S[c] = P[c] + (a[c] - pk[c] * (ux[c] * (mi[c] - i) + uy[c] * (mj[c] - j)) - P[c]) * b; } }
      for (let c = 0; c < n; c++) if (bon[c] && d[c] > 6) { const i = c % w, x0 = i > 0 && bon[c - 1] ? 1 : 0, x1 = i < w - 1 && bon[c + 1] ? 1 : 0, y0 = c >= w && bon[c - w] ? w : 0, y1 = c < n - w && bon[c + w] ? w : 0; if (!(x0 + x1) || !(y0 + y1)) continue; const gx = (S[c + x1] - S[c - x0]) / (x0 + x1), gy = (S[c + y1] - S[c - y0]) / ((y0 + y1) / w), q = Math.hypot(gx, gy); if (q > 1e-6) { ux[c] = gx / q; uy[c] = gy / q; } }
    }

    if (large) return { G: { w, h, pas, x0: G.x0, y1: G.y1, pasM: G.pasM }, sc: { H: sc.H, T, dir: sc.dir, N }, dirs, S, K, B, L, J, ux, uy, d, bon };

    // ---------- Le bord : à terre, chaque maille proche de l'eau prend l'arrivée de la vague au rivage voisin ----------
    const PORTEE = Math.round(130 / pas), { pred, dist, rives } = bord, zl = lisser(Float32Array.from(z), new Uint8Array(n).fill(1), w, h, 6);
    const pente = c => { const i = c % w, r = 4; if (i < r || i >= w - r || c < r * w || c >= n - r * w) return 0.05; return Math.hypot(zl[c + r] - zl[c - r], zl[c + r * w] - zl[c - r * w]) / (2 * r * pas); };
    const Rb = new Map(), chocs = [];
    for (const c of rives) {
      const b = pente(c), H = sc.H * Math.min(1.6, Math.sqrt(Q[c]));
      /* Un rivage raide (rocher, falaise, digue) n'a pas de jet de rive : la vague le frappe. On garde l'endroit, pour la gerbe. */
      let mur = 0; const i = c % w, r = Math.round(12 / pas); for (const [di, dj] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) { const a = c + di + dj * w; if (i + di > 0 && i + di < w && a >= 0 && a < n) mur = Math.max(mur, z[a] - N); }
      const raide = b > 0.22 || mur > 4.5; Rb.set(c, raide ? 0 : stockdon(Math.max(0.05, H), T, Math.min(0.14, Math.max(0.02, b))));
      if (raide && H > 0.25) { let dm = 0; for (let a = -4; a <= 4; a++) for (let e = -4; e <= 4; e++) { const q = c + a + e * w; if (q >= 0 && q < n && bon[q]) dm = Math.max(dm, d[q]); } if (dm > 1.2) chocs.push({ c, H, dm, mur: Math.min(mur, 30) }); }
    }
    for (let c = 0; c < n; c++) if (d[c] <= 0) { const p = pred[c]; if (p >= 0 && dist[c] < PORTEE) { S[c] = S[p]; L[c] = L[p]; ux[c] = ux[p]; uy[c] = uy[p]; R[c] = Rb.get(p) || 0; B[c] = -1; } else { B[c] = -2; } } else if (!bon[c]) B[c] = -3;   // -3 : eau que la houle n'atteint pas (port, étang)
    { const mince = new Uint8Array(n); for (let c = 0; c < n; c++) if (bon[c] && d[c] < 2.2) mince[c] = 1; for (const c of rives) { mince[c] = 0; R[c] = Rb.get(c) || 0; } const q = porter(rives, mince, w, h); for (let c = 0; c < n; c++) if (mince[c] && q[c] >= 0) R[c] = Rb.get(q[c]) || 0; lisser(R, Uint8Array.from(B, (b, c) => b > -1.5 ? 1 : 0), w, h, 8); }
    if (typeof process !== 'undefined' && process.env.VAGUES_DIT) console.log({ rives: rives.length, chocs: chocs.length, mailles: m });

    // ---------- Les rayons : depuis le rivage, on remonte le chemin des vagues ----------
    const SR = 96, lignes = contour(z, N - 0.0301, w, h, bon), RX = [], RD = [], morceaux = [], fmax = 2.2, lire = (A, x, y) => { const i = Math.max(0, Math.min(w - 2, x | 0)), j = Math.max(0, Math.min(h - 2, y | 0)), u = x - i, v = y - j, c = j * w + i; let s = 0, p = 0; for (const [e, q] of [[c, (1 - u) * (1 - v)], [c + 1, u * (1 - v)], [c + w, (1 - u) * v], [c + w + 1, u * v]]) if (bon[e]) { s += A[e] * q; p += q; } return p > 0.05 ? s / p : NaN; };
    const couvert = new Uint8Array(n), tendre = (l, mini, aval) => {   // aval : on descend avec la vague au lieu de remonter son chemin
      let lg = 0; const cum = [0]; for (let k = 1; k < l.length; k++) { lg += Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]); cum.push(lg); } if (lg * pas < mini) return;
      const nb = Math.max(4, Math.round(lg * pas / 4)), bruts = [];
      for (let k = 0, s = 0; k <= nb; k++) {
        const v = k / nb * lg; while (s < cum.length - 2 && cum[s + 1] < v) s++; const f = (v - cum[s]) / Math.max(1e-6, cum[s + 1] - cum[s]); let x = l[s][0] + (l[s + 1][0] - l[s][0]) * f, y = l[s][1] + (l[s + 1][1] - l[s][1]) * f;
        // Le départ : la maille d'eau la plus proche du trait de côte (lissé, il passe parfois sur le sable).
        if (!(lire(ux, x, y) === lire(ux, x, y))) { let dm = 1e9, bx = 0, by = 0; const i0 = Math.round(x), j0 = Math.round(y); for (let a = -4; a <= 4; a++) for (let q = -4; q <= 4; q++) { const i = i0 + a, jj = j0 + q; if (i > 0 && jj > 0 && i < w - 1 && jj < h - 1 && bon[jj * w + i]) { const e = Math.hypot(i - x, jj - y); if (e < dm) { dm = e; bx = i; by = jj; } } } if (dm > 5) continue; x = bx; y = by; }
        let e = lire(ux, x, y), o = lire(uy, x, y); const X = [], Y = [], P = [], sens = aval ? -1 : 1; let dernier = 1e9 * sens, casse = false;
        if (e === e) for (let q = 0; q < 420; q++) {
          const p = lire(S, x, y); if (!(p === p)) break; if (sens * (dernier - p) > 1e-4) { X.push(x); Y.push(y); P.push(p); dernier = p; } else if (q > 3) break;
          e = lire(ux, x, y); o = lire(uy, x, y); const a = Math.hypot(e, o) || 1; x -= sens * e / a * 0.8; y -= sens * o / a * 0.8; if (x < 1 || y < 1 || x > w - 2 || y > h - 2) break;
          const b = lire(B, x, y) * fmax; if (b > 1) casse = true; if (q > 25 && b < 0.5 && (!aval || casse)) break; if (aval && !casse && q > 160) break;
        }
        if (aval) { if (!casse) continue; X.reverse(); Y.reverse(); P.reverse(); }
        if (X.length < 6) continue;
        bruts.push({ X, Y, P });
      }
      /* Deux rayons voisins qui s'écartent (de part et d'autre d'un rocher) ne portent pas le même rouleau : ils sont coupés là
         où ils se quittent, et la série s'arrête quand il n'en reste rien. */
      const auPas = (r, v) => { const P = r.P; let a = 0, b = P.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (P[m] >= v) a = m; else b = m; } const f = Math.max(0, Math.min(1, (P[a] - v) / Math.max(1e-6, P[a] - P[b]))); return [r.X[a] + (r.X[b] - r.X[a]) * f, r.Y[a] + (r.Y[b] - r.Y[a]) * f]; };
      const garde = bruts.map(r => r.P.length), ecartMax = 13 / pas;
      for (let k = 0; k < bruts.length - 1; k++) {
        const a = bruts[k], b = bruts[k + 1], haut2 = Math.min(a.P[0], b.P[0]);
        for (let q = 0; q < a.P.length; q += 2) { const v = a.P[q]; if (v > haut2) continue; if (v < b.P[b.P.length - 1]) break; const [x, y] = auPas(b, v); if (Math.hypot(x - a.X[q], y - a.Y[q]) > ecartMax) { garde[k] = Math.min(garde[k], q); let e = b.P.findIndex(w2 => w2 < v); if (e < 0) e = b.P.length; garde[k + 1] = Math.min(garde[k + 1], e); break; } }
      }
      const series = [[]]; bruts.forEach((r, k) => { const n2 = garde[k]; if (n2 < 6) { if (series[series.length - 1].length) series.push([]); return; } series[series.length - 1].push(n2 < r.P.length ? { X: r.X.slice(0, n2), Y: r.Y.slice(0, n2), P: r.P.slice(0, n2) } : r); });
      for (const s2 of series) ranger(s2);
    };
    const ranger = bruts => {
      const debut = RX.length; if (bruts.length < 4) return;
      /* Le départ des rayons est rendu progressif d'un voisin à l'autre, et leurs valeurs sont lissées le long de la crête :
         un rouleau se déroule, il ne se casse pas en marches. */
      const nb2 = bruts.length, V = 9, voisin = (k, q) => Math.max(0, Math.min(nb2 - 1, k + q)), haut = bruts.map((_, k) => { let m = -1e9; for (let q = -V; q <= V; q++) { const P = bruts[voisin(k, q)].P; m = Math.max(m, P[P.length - 1]); } return m; }), dep = haut.map((_, k) => { let t = 0; for (let q = -V; q <= V; q++) t += haut[voisin(k, q)]; return t / (2 * V + 1); });
      for (let k = 0; k < nb2; k++) {
        const { X, Y, P } = bruts[k], s1 = P[0], s0 = Math.min(s1 - 0.3, Math.max(P[P.length - 1], dep[k])), rx = new Float32Array(SR * 4), rd = new Float32Array(SR * 4);
        for (let q = 0, a = P.length - 1; q < SR; q++) { const vv = s0 + (s1 - s0) * q / (SR - 1); while (a > 1 && P[a - 1] < vv) a--; const f2 = Math.max(0, Math.min(1, (vv - P[a]) / Math.max(1e-6, P[a - 1] - P[a]))), xx = X[a] + (X[a - 1] - X[a]) * f2, yy = Y[a] + (Y[a - 1] - Y[a]) * f2; rx.set([xx, yy, lire(K, xx, yy), lire(B, xx, yy)], 4 * q); rd.set([lire(d, xx, yy), lire(L, xx, yy), s0, q ? lire(J, xx, yy) || 0 : s1], 4 * q); }   // à partir du deuxième point, J tient la dernière place
       
        RX.push(rx); RD.push(rd);
      }
      for (const [T, o] of [[RX, 2], [RX, 3], [RD, 0]]) for (let t = 0; t < 2; t++) {
        const av = []; for (let k = debut; k < RX.length; k++) av.push(Float32Array.from({ length: SR }, (_, q) => T[k][4 * q + o])); const m = av.length;
        for (let k = 0; k < m; k++) for (let q = 0; q < SR; q++) { let a = 0, n = 0; for (let e = -4; e <= 4; e++) { const v = av[Math.max(0, Math.min(m - 1, k + e))][q]; if (v === v) { a += v; n++; } } if (n) T[debut + k][4 * q + o] = a / n; }
      }
      for (let k = debut; k < RX.length; k++) for (let q = SR - 2; q >= 0; q--) if (RX[k][4 * q + 3] > RX[k][4 * q + 7]) RX[k][4 * q + 3] = RX[k][4 * q + 7];   // B ne peut que croître vers le rivage
      if (RX.length - debut > 1) morceaux.push([debut, RX.length]);
      for (let k = debut; k < RX.length; k++) for (let q = 0; q < SR; q++) { const i = Math.round(RX[k][4 * q]), jj = Math.round(RX[k][4 * q + 1]); for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) if (i + a >= 0 && i + a < w && jj + b >= 0 && jj + b < h) couvert[(jj + b) * w + i + a] = 1; }
    };
    for (const l of lignes) tendre(l, 45);
    /* Un haut-fond isolé (Belharra) : la vague y casse loin de tout rivage, là où aucun rayon ne passe. On en lance d'autres
       depuis une crête juste avant la zone, et ceux-là descendent avec la vague : derrière le haut-fond, les chemins se croisent. */
    const vues = new Uint8Array(n);
    for (let c0 = 0; c0 < n; c0++) {
      if (vues[c0] || couvert[c0] || !bon[c0] || B[c0] < 0.5) continue; const pile = [c0], zone = []; vues[c0] = 1;
      while (pile.length) { const c = pile.pop(), i = c % w; zone.push(c); for (const v of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) if (v >= 0 && v < n && !vues[v] && !couvert[v] && bon[v] && B[v] >= 0.5) { vues[v] = 1; pile.push(v); } }
      if (zone.length * pas * pas < 2500) continue; let i0 = w, i1 = 0, j0 = h, j1 = 0, tot = 1e9; const masque = new Uint8Array(n);
      for (const c of zone) { const i = c % w, j = (c - i) / w; tot = Math.min(tot, S[c]); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); } const m2 = 120;
      for (let j = Math.max(0, j0 - m2); j <= Math.min(h - 1, j1 + m2); j++) for (let i = Math.max(0, i0 - m2); i <= Math.min(w - 1, i1 + m2); i++) if (bon[j * w + i]) masque[j * w + i] = 1;
      for (const l of contour(S, tot - 0.6, w, h, masque)) tendre(l, 30, true);
    }
    const nr = RX.length, rayons = { n: nr, m: SR, A: new Float32Array(nr * SR * 4), D: new Float32Array(nr * SR * 4), suite: new Uint8Array(nr) }; RX.forEach((r, k) => rayons.A.set(r, k * SR * 4)); RD.forEach((r, k) => rayons.D.set(r, k * SR * 4)); const f4 = 4 * (SR - 1);
    for (const [a, b] of morceaux) for (let k = a; k < b - 1; k++) if (Math.hypot(RX[k][f4] - RX[k + 1][f4], RX[k][f4 + 1] - RX[k + 1][f4 + 1]) * pas < 14) rayons.suite[k] = 1;   // suite : le rayon suivant est son voisin
    // Aux bouts d'une série de rayons, le rouleau s'efface en une vingtaine de mètres (rangé au deuxième point, troisième valeur).
    { const s = rayons.suite, g = new Uint8Array(nr), d2 = new Uint8Array(nr); for (let k = 1; k < nr; k++) g[k] = s[k - 1] ? Math.min(6, g[k - 1] + 1) : 0; for (let k = nr - 2; k >= 0; k--) d2[k] = s[k] ? Math.min(6, d2[k + 1] + 1) : 0; for (let k = 0; k < nr; k++) rayons.D[(k * SR + 1) * 4 + 2] = Math.min(g[k], d2[k]) / 6; }
    // Rochers frappés : au plus quelques centaines, bien répartis.
    chocs.sort((a, b) => b.H * b.dm - a.H * a.dm); const pris = [], case_ = new Set(); for (const c of chocs) { const i = c.c % w, j = (c.c - i) / w, k = Math.floor(i * pas / 9) + '/' + Math.floor(j * pas / 9); if (case_.has(k)) continue; case_.add(k); pris.push([i, j, S[c.c], L[c.c], c.H, c.dm, c.mur, -ux[c.c], -uy[c.c], B[c.c]]); if (pris.length >= 420) break; }
    return { w, h, pas, x0: G.x0, y1: G.y1, pasM: G.pasM, sc: { H: sc.H, T, dir: sc.dir, N }, S, K, B, L, J, R, ux, uy, d, bon, couvert, rayons, chocs: Float32Array.from(pris.flat()) };
  }

  /* Le champ de toute la côte, calé sur la prévision. La prévision est lue en plusieurs points (points : x, y en Mercator, H) ;
     le calcul, lui, part d'une houle uniforme au large. On corrige donc sa hauteur pour qu'elle passe par ces points, sinon l'abri
     compterait deux fois : la prévision du milieu de la baie en tient déjà compte. Si la houle n'atteint presque pas les points où
     la prévision en annonce, c'est qu'elle est née sur place : elle est posée partout. */
  function champ(G, sc, points, gain) {
    let W = calculer(G, sc, null, { large: true, doux: true, gain }); if (!points || !points.length) return W;
    const autour = (R, q) => { if (!R) return 0; const i0 = Math.floor((q.x - G.x0) / G.pasM), j0 = Math.floor((G.y1 - q.y) / G.pasM); let s = 0, k = 0; for (let j = j0 - 3; j <= j0 + 3; j++) for (let i = i0 - 3; i <= i0 + 3; i++) if (i >= 0 && j >= 0 && i < G.w && j < G.h && R.bon[j * G.w + i]) { s += R.K[j * G.w + i]; k++; } return k > 5 ? s / k : 0; };
    let k = points.map(q => autour(W, q)); const mil = k.slice().sort((a, b) => a - b)[k.length >> 1];
    if (mil < 0.3) { const V = calculer(G, sc, null, { large: true, partout: true, doux: true }); if (V) { W = V; W.partout = true; k = points.map(q => autour(W, q)); } } if (!W) return null;
    const f = points.map((q, i) => ({ x: q.x, y: q.y, f: Math.max(0.4, Math.min(3, q.H / sc.H / Math.max(0.3, k[i]))) })), u = G.pas / G.pasM / 1000;
    for (let j = 0, c = 0; j < G.h; j++) for (let i = 0; i < G.w; i++, c++) { if (!W.bon[c]) continue; const x = G.x0 + (i + .5) * G.pasM, y = G.y1 - (j + .5) * G.pasM; let s = 0, p = 0; for (const q of f) { const a = (x - q.x) * u, b = (y - q.y) * u, e = 1 / (a * a + b * b + 9); s += e * q.f; p += e; } s /= p; W.K[c] = Math.min(2.6, W.K[c] * s); W.B[c] *= s; for (const D of W.dirs) if (D) D.q[c] *= s * s; }
    return W;
  }

  // Trait de côte au niveau N, en lignes ordonnées (carrés de Marching Squares), là où la houle arrive.
  function contour(z, N, w, h, bon) {
    const seg = new Map(), cle = (c, v) => c * 2 + v, pt = k => { const c = k >> 1, i = c % w, j = (c - i) / w; if (k & 1) { const a = z[c] - N, b = z[c + w] - N; return [i, j + a / (a - b)]; } const a = z[c] - N, b = z[c + 1] - N; return [i + a / (a - b), j]; };
    const lier = (a, b) => { (seg.get(a) || seg.set(a, []).get(a)).push(b); (seg.get(b) || seg.set(b, []).get(b)).push(a); };
    for (let j = 2; j < h - 3; j++) for (let i = 2; i < w - 3; i++) {
      const c = j * w + i, a = z[c] < N, b = z[c + 1] < N, e = z[c + w + 1] < N, f = z[c + w] < N, k = a | b << 1 | e << 2 | f << 3; if (!k || k === 15 || !(bon[c] || bon[c + 1] || bon[c + w] || bon[c + w + 1])) continue;
      const t = cle(c, 0), r = cle(c + 1, 1), s = cle(c + w, 0), l = cle(c, 1);
      if (a !== b && e !== f && a !== f && b !== e) { lier(t, r); lier(s, l); } else { const q = []; if (a !== b) q.push(t); if (b !== e) q.push(r); if (e !== f) q.push(s); if (f !== a) q.push(l); if (q.length === 2) lier(q[0], q[1]); }
    }
    const vus = new Set(), R = [], suivre = d => { const l = [d]; vus.add(d); let c = d; for (;;) { const s = (seg.get(c) || []).find(x => !vus.has(x)); if (s === undefined) break; vus.add(s); l.push(s); c = s; } return l; };
    for (const [k, v] of seg) if (v.length === 1 && !vus.has(k)) R.push(suivre(k)); for (const k of seg.keys()) if (!vus.has(k)) { const l = suivre(k); l.push(l[0]); R.push(l); }
    return R.filter(l => l.length > 6).map(l => { let p = l.map(pt); for (let t = 0; t < 3; t++) p = p.map((q, i) => i && i < p.length - 1 ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] : q); return p; });
  }

  racine.VAGUES = { calculer, champ, stockdon, onde, groupe };
  if (typeof WorkerGlobalScope !== 'undefined' && racine instanceof WorkerGlobalScope) {
    /* La page envoie les deux reliefs quand la vue change, puis des états de mer. Le calcul large ne sert qu'ici ; la page n'en
       reçoit que ce qu'elle dessine au loin. */
    let F = null, C = null, GW = null, W = null, gain = null;
    racine.onmessage = e => {
      const m = e.data, t0 = performance.now();
      if (m.champ) {   // le champ de toute la côte, dont les autres calculs héritent
        if (m.W) GW = m.W; gain = m.gain || null; let v = null, erreur = null; W = null;
        try { W = champ(GW, m.sc, m.points, gain); if (W) v = { G: W.G, sc: W.sc, S: W.S, K: W.K, B: W.B, L: W.L, J: W.J, d: W.d, bon: W.bon, partout: W.partout }; } catch (x) { erreur = String(x && x.stack || x); }
        racine.postMessage({ id: m.id, v, erreur, ms: performance.now() - t0 }); return;
      }
      const o = { large: true, partout: !!(W && W.partout), gain };
      if (m.V) {   // la vue entière, à grosse maille : les crêtes à plat, sans rivage
        let v = null, erreur = null; try { const p = calculer(m.V, m.sc, W, { ...o, doux: true }); if (p) v = { G: p.G, sc: p.sc, S: p.S, K: p.K, B: p.B, L: p.L, J: p.J, d: p.d, bon: p.bon }; } catch (x) { erreur = String(x && x.stack || x); }
        racine.postMessage({ id: m.id, v, erreur, ms: performance.now() - t0 }, v ? [v.S, v.K, v.B, v.L, v.J, v.d, v.bon].map(a => a.buffer) : []); return;
      }
      if (m.F) F = m.F; if (m.C) C = m.C; let r = null, l = null, erreur = null;
      try { const p = calculer(C, m.sc, W, o); if (p) { r = calculer(F, m.sc, p, { partout: o.partout, gain }); l = { G: p.G, S: p.S, K: p.K, B: p.B, L: p.L, J: p.J, ux: p.ux, uy: p.uy, d: p.d, bon: p.bon }; } } catch (x) { erreur = String(x && x.stack || x); }
      const T = r ? [r.S, r.K, r.B, r.L, r.J, r.R, r.ux, r.uy, r.d, r.bon, r.couvert, r.rayons.A, r.rayons.D, r.rayons.suite, r.chocs, l.S, l.K, l.B, l.L, l.J, l.ux, l.uy, l.d, l.bon] : [];
      racine.postMessage({ id: m.id, r, l, erreur, ms: performance.now() - t0 }, T.map(a => a.buffer));
    };
  }
  if (typeof module !== 'undefined') module.exports = racine.VAGUES;
})(typeof self !== 'undefined' ? self : globalThis);
