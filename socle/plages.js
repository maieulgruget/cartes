/* « Plage au soleil » : quelle plage est au soleil à telle heure, et où passe l'ombre de la côte sur le sable.

   Deux lectures qui se complètent :
   - toutes les plages d'un coup, d'après l'horizon relevé une fois pour toutes en 48 points de chacune (plages.json, préparé
     par relais/plages.py) : rien à charger quand on change d'heure, et l'année entière se calcule d'un trait ;
   - de près, l'ombre portée dessinée sur le terrain, calculée ici sur le relevé de surface (falaise, arbres, maisons), avec
     la mer à son niveau de l'heure : l'ombre descend, la mer monte, on voit ce qui reste de sable au soleil.

   app.question(Socle.plages({ fuseau, donnees: 'plages.json', maree: { lire, niveau }, mer, preferee: 'Plage des Rosaires', ciel }))
     ciel(t) : le ciel prévu à l'instant t, en deux mots, ou rien. Le calcul, lui, suppose toujours le soleil dégagé.
   La mer y garde ses vagues, celles de l'heure choisie (propriété « vagues », lue par socle/vagues-moment.js).
   Le thème rendu répond aussi sans s'ouvrir (page d'entrée, socle/entree.js) : q.compter(app, J, centre, rayon), et q.aLHeure(jour, minutes). */
(function () {
  'use strict';
  const S = window.Socle, L = S.lumiere, RAD = Math.PI / 180, hm = L.hm;
  const OR = [240, 198, 90], OMBRE = [58, 74, 112], MER = '#3f86bd', NUIT = '#1c2848', RIEN = -1e9;
  const css = c => `rgb(${c.map(Math.round).join()})`, meler = f => OMBRE.map((v, i) => v + (OR[i] - v) * Math.max(0, Math.min(1, f)));
  const MOIS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

  /* Ombre portée sur toute une grille, en un seul passage : on avance ligne à ligne en s'éloignant du soleil, en tenant à jour
     la hauteur de l'ombre, qui baisse de tan(hauteur du soleil) à chaque pas et remonte au sommet de ce qu'elle rencontre.
     Rend, pour chaque maille, de combien elle est sous l'ombre (mètres ; négatif : au soleil, et de combien).
     niv : la mer, plate, à ce niveau. gros : la même lecture déjà faite sur une grille plus large (rendue par ce même
     calcul), pour que la falaise hors de la vue porte aussi son ombre. */
  function balayer(g, azimut, hauteur, niv, gros) {
    const { w, h, z, pas } = g, ax = -Math.sin(azimut * RAD), ay = Math.cos(azimut * RAD), lignes = Math.abs(ay) >= Math.abs(ax);
    const N = lignes ? h : w, M = lignes ? w : h, p = lignes ? ay : ax, s = (lignes ? ax : ay) / Math.abs(p), chute = Math.tan(hauteur * RAD) * pas / Math.abs(p);
    const sol = k => { const v = z[k]; return v > niv ? v : niv; };   // sous la mer, ou au large du relevé : la surface de l'eau
    const l0 = Math.floor(Math.min(0, -(N - 1) * s)) - 2, l1 = Math.ceil(Math.max(M, M - (N - 1) * s)) + 2, H = new Float64Array(l1 - l0 + 1).fill(NaN), out = new Float32Array(w * h);
    for (let n = 0; n < N; n++) {
      const a = p > 0 ? n : N - 1 - n, base = lignes ? a * w : a, saut = lignes ? 1 : w, dec = n * s, de = Math.ceil(-1 - dec) - 1, fin = Math.floor(M - dec) + 1;
      for (let l = de; l <= fin; l++) { const i = l - l0; if (H[i] !== H[i]) H[i] = gros ? hauteurDe(gros, g, lignes ? l + dec : a, lignes ? a : l + dec) : RIEN; else H[i] -= chute; }
      for (let m = 0; m < M; m++) { const x = m - dec, l = Math.floor(x), f = x - l, k = base + m * saut; out[k] = H[l - l0] * (1 - f) + H[l + 1 - l0] * f - sol(k); }
      for (let l = de; l <= fin; l++) { const m = Math.max(0, Math.min(M - 1.001, l + dec)), i = m | 0, f = m - i, v = sol(base + i * saut) * (1 - f) + sol(base + (i + 1) * saut) * f; if (v > H[l - l0]) H[l - l0] = v; }
    }
    return out;
  }
  // Hauteur de l'ombre sur la grille large, à l'endroit (i, j) de la grille fine.
  function hauteurDe(gros, g, i, j) {
    const G = gros.g, x = g.x0 + (i + 0.5) / g.w * (g.x1 - g.x0), y = g.y1 - (j + 0.5) / g.h * (g.y1 - g.y0), a = Math.floor((x - G.x0) / (G.x1 - G.x0) * G.w), b = Math.floor((G.y1 - y) / (G.y1 - G.y0) * G.h);
    if (a < 0 || b < 0 || a >= G.w || b >= G.h) return RIEN; const k = b * G.w + a, v = G.z[k]; return gros.d[k] + (v > gros.niv ? v : gros.niv);
  }

  function plages(opts) {
    let D = null, app = null, map = null, c = null, choisie = null, vue = 'jour', serie = null, G = {}, tour = 0, prevu = false, tri = null, ordre = [], couleurs = [];
    const e = L.etat, jours = new Map(), annees = new Map();
    // Le midi du jour choisi, une fois : les autres heures s'en déduisent (chercher le fuseau à chaque pas coûterait cher).
    const midi = j => { if (midi.j !== j) { midi.j = j; midi.t = L.instant(opts.fuseau, j, 720).getTime(); } return midi.t; };
    const temps = (j, m) => midi(j) + (m - 720) * 6e4;
    const mer = t => { const v = serie ? opts.maree.niveau(serie, t) : NaN; return v === v ? v : -99; };   // sans marée : tout le sable est à sec

    async function lire() {
      if (D) return;
      const r = await fetch(opts.donnees); if (!r.ok) throw new Error('la liste des plages ne se lit pas');
      const j = await r.json(), [a0, da, n] = j.azimut;
      const table = new Float32Array(127); for (let k = 35; k < 127; k++) table[k] = Math.pow((k - 35 - (k > 92 ? 1 : 0)) / 90, 1.5) * 75;
      j.plages.forEach((p, i) => { p.id = i + 1; p.hz = new Float32Array(p.h.length); for (let k = 0; k < p.h.length; k++) p.hz[k] = table[p.h.charCodeAt(k)]; delete p.h; p.zt = p.z.slice().sort((a, b) => b - a); });
      D = Object.assign(j, { a0, da, n }); if (opts.preferee) D.preferee = D.plages.find(p => p.n === opts.preferee);
    }
    // Le point i de la plage voit-il le soleil ?
    function voit(p, i, so) { const x = Math.max(0, Math.min(D.n - 1.001, (so.azimut - D.a0) / D.da)), k = x | 0, f = x - k, b = i * D.n + k; return so.hauteur > p.hz[b] * (1 - f) + p.hz[b + 1] * f; }
    // Sable à sec (part de la plage), et part de ce sable au soleil.
    function part(p, so, niv) { let sec = 0, sol = 0; const n = p.z.length; for (let i = 0; i < n; i++) if (p.z[i] >= niv) { sec++; if (voit(p, i, so)) sol++; } return { sec: sec / n, sol: sec ? sol / sec : 0 }; }
    const etatDe = x => x.sec < 0.04 ? 'mer' : x.sol >= 0.5 ? 'soleil' : 'ombre';
    // La journée d'une plage, du lever au coucher, de dix minutes en dix minutes.
    function journee(p) {
      const cle = p.id + e.jour + (serie ? serie.ref && serie.ref.nom : ''); if (jours.has(cle)) return jours.get(cle);
      const pas = [];
      for (let m = 240; m <= 1380; m += 10) { const t = temps(e.jour, m), so = app.soleil(new Date(t), p.p[1], p.p[0]); if (so.hauteur <= 0) continue; const niv = mer(t), x = part(p, so, niv); pas.push(Object.assign(x, { m, so, niv, etat: etatDe(x) })); }
      if (jours.size > 400) jours.clear(); jours.set(cle, pas); return pas;
    }
    const ici = J => { let b = null; for (const x of J) if (!b || Math.abs(x.m - e.minutes) < Math.abs(b.m - e.minutes)) b = x; return b && Math.abs(b.m - e.minutes) <= 10 ? b : null; };
    const suite = (J, x) => J.find(y => y.m > x.m && y.etat !== x.etat);

    // ---------- Les phrases ----------
    function dire(p) {
      const J = journee(p), x = ici(J), nom = `<span class="fort">${app.propre(p.n)}</span>`, h = ` à ${hm(e.minutes)} : `;
      if (!J.length) return nom + ' : pas de soleil ce jour-là.';
      if (!x) return nom + h + (e.minutes < J[0].m ? `le soleil se lève vers ${hm(J[0].m)}.` : `le soleil est couché depuis ${hm(J[J.length - 1].m)}.`);
      const s = suite(J, x), pc = v => Math.round(v * 10) * 10 + ' %';
      if (x.etat === 'soleil') return `${nom}${h}<span class="fort">${x.sol > 0.85 ? 'au soleil' : pc(x.sol) + ' du sable au soleil'}</span>, ${!s ? 'jusqu\'au coucher' : s.etat === 'mer' ? 'la mer la recouvre vers ' + hm(s.m) : 'l\'ombre la gagne vers ' + hm(s.m)}.`;
      if (x.etat === 'ombre') return `${nom}${h}<span class="fort">à l'ombre</span>${x.sol > 0.15 ? ` (${pc(x.sol)} du sable encore au soleil)` : ''}, ${!s ? 'plus de soleil ce jour-là' : s.etat === 'mer' ? 'puis la mer la recouvre vers ' + hm(s.m) : 'le soleil y vient vers ' + hm(s.m)}.`;
      return `${nom}${h}<span class="fort">sous la mer</span>, ${s ? `le sable revient vers ${hm(s.m)}, ${s.etat === 'soleil' ? 'au soleil' : 'à l\'ombre'}` : 'jusqu\'à la nuit'}.`;
    }
    function bref(p) {
      const J = journee(p), x = ici(J); if (!x) return 'soleil couché'; const s = suite(J, x);
      if (x.etat === 'soleil') return (x.sol > 0.85 ? 'au soleil' : 'en partie au soleil') + (!s ? ' jusqu\'au coucher' : s.etat === 'mer' ? `, mer vers ${hm(s.m)}` : ` jusque vers ${hm(s.m)}`);
      if (x.etat === 'ombre') return 'à l\'ombre' + (s && s.etat === 'soleil' ? `, soleil vers ${hm(s.m)}` : '');
      return 'sous la mer' + (s ? ` jusque vers ${hm(s.m)}` : '');
    }

    // ---------- Les dessins ----------
    // Une image de w × h points, étirée par le dessin : la carte graphique fond les pas entre eux.
    function image(w, h, couleur) { const t = document.createElement('canvas'); t.width = w; t.height = h; const x = t.getContext('2d'), im = x.createImageData(w, h); for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) { const q = couleur(i, j); if (q) { im.data[k] = q[0]; im.data[k + 1] = q[1]; im.data[k + 2] = q[2]; im.data[k + 3] = q[3] == null ? 255 : q[3]; } } x.putImageData(im, 0, 0); return t.toDataURL('image/png'); }
    const W = 340, H = 122, B = 16, F = 'font-size="10" fill="currentColor"', cerne = 'paint-order="stroke" stroke="#101c2e" stroke-width="3" stroke-linejoin="round"';
    /* La journée : de gauche à droite, du lever au coucher ; de haut en bas, la plage, du haut du sable au bas de l'eau.
       L'ombre vient du pied de la côte, la mer vient d'en bas ; entre les deux, le sable au soleil. */
    function dessinJour(p) {
      const J = journee(p); if (J.length < 2) return ''; const m0 = J[0].m, m1 = J[J.length - 1].m, X = m => (m - m0) / (m1 - m0) * W, h = H - B, nb = D.bandes, pb = D.parBande;
      if (!J.img) J.img = image(J.length, nb, (i, j) => { let s = 0; for (let k = 0; k < pb; k++) if (voit(p, j * pb + k, J[i].so)) s++; return meler(s / pb); });
      const y = niv => { const z = p.zt, n = z.length; if (niv >= z[0]) return 0; if (niv <= z[n - 1]) return h; let i = 0; while (z[i + 1] >= niv) i++; return (i + 0.5 + (z[i] - niv) / Math.max(0.01, z[i] - z[i + 1])) / n * h; };
      const eau = serie ? J.map(x => `${X(x.m).toFixed(1)} ${y(x.niv).toFixed(1)}`) : null, x = ici(J), pas = m1 - m0 > 660 ? 180 : 120, gr = [];
      for (let m = Math.ceil(m0 / pas) * pas; m <= m1; m += pas) gr.push(m);
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="La plage au fil de la journée : soleil, ombre et mer"><image href="${J.img}" x="0" y="0" width="${W}" height="${h}" preserveAspectRatio="none"/>${eau ? `<path d="M0 ${h}L${eau.join('L')}L${W} ${h}Z" fill="${MER}"/><path d="M${eau.join('L')}" fill="none" stroke="#d5ecf8" stroke-width="1.4"/>` : ''}
        ${gr.map(m => `<path d="M${X(m).toFixed(1)} 0V${h}" stroke="#101c2e" stroke-opacity=".22"/><text x="${Math.max(10, Math.min(W - 11, X(m))).toFixed(1)}" y="${H - 4}" ${F} text-anchor="middle">${m / 60} h</text>`).join('')}
        <text x="5" y="12" ${F} ${cerne}>haut de la plage</text><text x="5" y="${h - 5}" ${F} ${cerne}>bas</text>${x ? `<path d="M${X(x.m).toFixed(1)} 0V${h}" stroke="#fff" stroke-width="2"/><circle cx="${X(x.m).toFixed(1)}" cy="4" r="4" fill="#fff"/>` : ''}</svg>`;
    }
    // L'année : une colonne par semaine, une ligne par quart d'heure ; or, le haut de la plage est au soleil (sans compter la mer).
    const M0 = 330, M1 = 1350, DM = 15;
    const enHaut = (p, so) => { let s = 0; const n = p.z.length / 2; for (let i = 0; i < n; i++) if (voit(p, i, so)) s++; return s / n; };
    function annee(p) {
      const an = +e.jour.slice(0, 4), cle = p.id + '.' + an; if (annees.has(cle)) return annees.get(cle);
      const col = []; for (let i = 0; i < 53; i++) { const j = new Date(Date.UTC(an, 0, 1 + i * 7)).toISOString().slice(0, 10); col.push(L.instant(opts.fuseau, j, 720).getTime()); }
      const h = (M1 - M0) / DM, fin = new Array(53).fill(null), url = image(53, h, (i, j) => { const m = M0 + (j + 0.5) * DM, so = app.soleil(new Date(col[i] + (m - 720) * 6e4), p.p[1], p.p[0]); if (so.hauteur <= 0) return [16, 24, 42]; const v = enHaut(p, so); if (v >= 0.5) fin[i] = m + DM / 2; return meler(v); });
      const r = { url, fin }; annees.set(cle, r); return r;
    }
    function dessinAnnee(p) {
      const A = annee(p), h = H - B, d0 = Date.UTC(+e.jour.slice(0, 4), 0, 1), jx = (Date.parse(e.jour) - d0) / 864e5 / 371 * W, Y = m => (m - M0) / (M1 - M0) * h;
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Le haut de la plage au fil de l'année : heures de soleil et d'ombre"><image href="${A.url}" x="0" y="0" width="${W}" height="${h}" preserveAspectRatio="none"/>
        ${[8, 12, 16, 20].map(x => `<path d="M0 ${Y(x * 60).toFixed(1)}H${W}" stroke="#101c2e" stroke-opacity=".28"/><text x="4" y="${(Y(x * 60) - 2).toFixed(1)}" ${F} ${cerne}>${x} h</text>`).join('')}
        ${MOIS.map((t, i) => `<text x="${((i + 0.5) * W / 12.18).toFixed(1)}" y="${H - 4}" ${F} text-anchor="middle">${t}</text>`).join('')}
        <path d="M${jx.toFixed(1)} 0V${h}" stroke="#fff" stroke-opacity=".85" stroke-width="1.4"/><circle cx="${jx.toFixed(1)}" cy="${Math.max(4, Math.min(h - 4, Y(e.minutes))).toFixed(1)}" r="4" fill="#fff"/></svg>
        <p class="petit2">Sur le haut de la plage, l'ombre arrive vers ${[['à Noël', 51], ['fin mars', 12], ['fin juin', 24], ['fin septembre', 38]].map(([t, i]) => A.fin[i] == null ? null : `<b>${hm(Math.round(A.fin[i] / 10) * 10)}</b> ${t}`).filter(Boolean).join(', ')}.</p>`;
    }
    // La journée en un trait, pour la liste.
    function trait(p) {
      const J = journee(p); if (J.length < 2) return ''; const m0 = J[0].m, m1 = J[J.length - 1].m + 10, X = m => ((m - m0) / (m1 - m0) * 92).toFixed(1), out = []; let a = J[0];
      for (let i = 1; i <= J.length; i++) if (i === J.length || J[i].etat !== a.etat) { const f = i < J.length ? J[i].m : m1; out.push(`<rect x="${X(a.m)}" width="${(X(f) - X(a.m)).toFixed(1)}" height="9" fill="${a.etat === 'mer' ? MER : css(a.etat === 'soleil' ? OR : OMBRE)}"/>`); a = J[i]; }
      const x = ici(J); return `<svg viewBox="0 -2 92 13" width="92" height="13" aria-hidden="true">${out.join('')}${x ? `<rect x="${X(x.m) - 1}" y="-2" width="2" height="13" fill="#fff"/>` : ''}</svg>`;
    }

    // ---------- Le panneau ----------
    const dansLaVue = () => { const b = map.getBounds(), ct = map.getCenter(), d = p => app.distKm([ct.lng, ct.lat], p.p), vues = D.plages.filter(p => b.contains(p.p)); return (vues.length ? vues : D.plages.slice()).sort((p, r) => d(p) - d(r)).slice(0, vues.length ? 99 : 5); };
    function ranger() {
      const v = dansLaVue(), note = new Map(v.map(p => { const x = ici(journee(p)); return [p, x && x.etat === 'soleil' ? 1 : 0]; }));
      ordre = v.sort((p, r) => note.get(r) - note.get(p)); if (D.preferee) ordre = [D.preferee].concat(ordre.filter(p => p !== D.preferee));
    }
    function remplir() {
      c.querySelector('.heure').textContent = hm(e.minutes);
      const et = c.querySelector('.etat'), li = c.querySelector('.ps-liste'), fi = c.querySelector('.ps-fiche'), mettre = (n, h) => { if (n.innerHTML !== h) n.innerHTML = h; };
      if (choisie) {
        mettre(et, dire(choisie) + (cielIci() ? ` Ciel prévu${cielIci().replace(', ciel prévu', '')}.` : '')); mettre(li, '');
        mettre(fi, `<div class="ps-tete"><span><b>${app.propre(choisie.n)}</b> <small>${app.propre(choisie.c)}</small></span><button data-v="jour" aria-pressed="${vue === 'jour'}">La journée</button><button data-v="annee" aria-pressed="${vue === 'annee'}">L'année</button></div>${vue === 'jour' ? dessinJour(choisie) : dessinAnnee(choisie)}`);
        fi.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => { vue = b.dataset.v; remplir(); }; });
      } else {
        const so = soleilIci(), v = ordre.filter(p => p !== D.preferee || map.getBounds().contains(p.p)), n = v.filter(p => { const x = ici(journee(p)); return x && x.etat === 'soleil'; }).length;
        mettre(et, so.hauteur <= 0 ? `À ${hm(e.minutes)}, le soleil est couché.` : `À ${hm(e.minutes)}, <span class="fort">${n ? n + ` plage${n > 1 ? 's' : ''} au soleil` : 'aucune plage au soleil'}</span> sur ${v.length}, soleil au ${L.cap(so.azimut)}${cielIci()}. Touche une plage pour y aller.`);
        mettre(fi, ''); mettre(li, ordre.map(p => `<button class="ps-l" data-n="${p.id}"><span>${app.propre(p.n)}<small>${bref(p)}</small></span>${trait(p)}</button>`).join(''));
        li.querySelectorAll('[data-n]').forEach(b => { b.onclick = () => choisir(D.plages[b.dataset.n - 1], true); });
      }
    }
    // Le soleil peut éclairer la plage et les nuages le cacher : le ciel prévu à cette heure, quand on le connaît.
    const cielIci = () => { const x = opts.ciel && soleilIci().hauteur > 0 ? opts.ciel(temps(e.jour, e.minutes)) : ''; return x ? `, ciel prévu : <span class="fort">${x}</span>` : ''; };
    const soleilIci = () => { const ct = map.getCenter(); return app.soleil(new Date(temps(e.jour, e.minutes)), ct.lat, ct.lng); };
    function choisir(p, aller) {
      choisie = p; if (aller || !p) { G.dernier = null; app.sansBulle(); } if (map.getLayer('plages-choix')) map.setFilter('plages-choix', ['==', ['id'], p ? p.id : 0]);
      if (!p) ranger(); remplir();
      if (p && aller) setTimeout(() => {   // le bloc de la plage a pris sa place : la plage se cadre dans ce qui reste
        if (app.active !== q || choisie !== p) return; const pil = document.querySelector('.pilote.plein'), t = pil && pil.querySelector('.p-tete'), b = pil && pil.querySelector('.p-bas');
        map.fitBounds([[p.b[0], p.b[1]], [p.b[2], p.b[3]]], { padding: app.marges({ top: (t ? t.getBoundingClientRect().bottom : 90) + 20, bottom: b ? innerHeight - b.getBoundingClientRect().top + 20 : Math.round(innerHeight * 0.45), left: 24, right: 40 }), maxZoom: 15.4, pitch: map.getPitch(), bearing: map.getBearing(), duration: 900 });
      }, 120);
    }

    // ---------- La carte ----------
    function poserPlages() {
      if (map.getSource('plages')) return;
      const etatC = ['to-color', ['coalesce', ['feature-state', 'c'], '#8a93a3']], sous = map.getLayer('pl-eau') ? 'pl-eau' : 'analyses';
      // Le trait de la plage reste avec ce qui est peint au sol, sous les vagues : posé au-dessus d'elles, il faisait refaire tout le sol en 3D à chaque image (voir la fin de socle/vagues.js).
      const ordre2 = map.getLayersOrder(), auSol = ordre2[ordre2.indexOf('analyses') + 1];
      map.addSource('plages', { type: 'geojson', data: { type: 'FeatureCollection', features: D.plages.map(p => ({ type: 'Feature', id: p.id, properties: {}, geometry: { type: 'MultiPolygon', coordinates: p.g } })) } });
      map.addSource('plages-lieux', { type: 'geojson', data: { type: 'FeatureCollection', features: D.plages.map(p => ({ type: 'Feature', id: p.id, properties: { nom: p.n, rang: p === D.preferee ? 0 : p.i }, geometry: { type: 'Point', coordinates: p.p } })) } });
      // De près, le sable est doré et l'ombre dessinée dessus ; de loin, chaque plage prend la couleur de son état.
      map.addLayer({ id: 'plages-sable', type: 'fill', source: 'plages', minzoom: 11, paint: { 'fill-color': ['step', ['zoom'], etatC, ZOOM, css(OR)], 'fill-opacity': ['step', ['zoom'], 0.85, ZOOM, 0.42] } }, sous);
      map.addLayer({ id: 'plages-choix', type: 'line', source: 'plages', filter: ['==', ['id'], choisie ? choisie.id : 0], paint: { 'line-color': '#fff', 'line-width': 1.6, 'line-opacity': 0.9, 'line-dasharray': [2, 1.5] } }, auSol);
      map.addLayer({ id: 'plages-points', type: 'circle', source: 'plages-lieux', maxzoom: ZOOM, paint: { 'circle-color': etatC, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['<=', ['get', 'rang'], 3], 5, 3], 12.5, ['case', ['<=', ['get', 'rang'], 3], 9, 7]], 'circle-stroke-color': '#101c2e', 'circle-stroke-width': 1.5 } });
      map.addLayer({ id: 'plages-noms', type: 'symbol', source: 'plages-lieux', minzoom: 10, layout: { 'text-field': ['get', 'nom'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11.5, 14, 14], 'text-font': ['Source Sans Pro Regular'], 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 0.9, 'text-justify': 'auto', 'text-max-width': 9, 'symbol-sort-key': ['get', 'rang'] }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#101c2e', 'text-halo-width': 1.7 } });
      couleurs = [];
    }
    function colorer() {
      for (const p of D.plages) {
        const x = ici(journee(p)), v = !x ? NUIT : x.etat === 'mer' ? MER : css(meler(x.sol)); if (couleurs[p.id] === v) continue; couleurs[p.id] = v;
        map.setFeatureState({ source: 'plages', id: p.id }, { c: v }); map.setFeatureState({ source: 'plages-lieux', id: p.id }, { c: v });
      }
    }
    const ZOOM = 12.4;   // à partir d'ici, l'ombre se dessine sur le terrain
    // Le relief de la vue, avec ses arbres et ses maisons ; et, autour, neuf kilomètres de relief nu.
    async function terrain() {
      if (map.getZoom() < ZOOM) { G.cle = null; G.g = null; app.retirer('plages-ombre'); return; }
      const b = app.emprise(0.05), cle = b.map(v => v.toFixed(4)).join(), ct = map.getCenter(), loin = [ct.lng, ct.lat].map(v => (Math.round(v / 0.02) * 0.02).toFixed(2)).join(), moi = ++tour;
      if (G.cle === cle) return;
      const larg = (b[2] - b[0]) * 111320 * Math.cos(ct.lat * RAD), forme = (b[2] - b[0]) * Math.cos(ct.lat * RAD) / (b[3] - b[1]), w = Math.round(Math.min(440, 880 * forme, Math.max(120, larg / 1.5)));
      app.occupe(true, 'Lecture de la côte…');
      try {
        if (G.loin !== loin) { const [x, y] = loin.split(',').map(Number); G.loin = loin; G.pg = app.grille([x - 0.066, y - 0.044, x + 0.066, y + 0.044], 480).catch(() => { G.loin = null; return null; }); }
        const [g, gg] = await Promise.all([app.grille(b, w, { surface: true }), G.pg]);
        if (moi === tour && app.active === q) Object.assign(G, { g, gg, cle });
      } catch (x) { console.warn('Plage au soleil', x); if (moi === tour) c.querySelector('.ps-panne').textContent = 'Le relevé de la côte ne répond pas : l\'ombre n\'est pas dessinée, les heures restent justes.'; }
      finally { if (moi === tour) app.occupe(false); }
    }
    function ombrer(so, niv) {
      const g = G.g; if (!g) return;
      if (so.hauteur <= 0.3) { app.poser('plages-ombre', g, image(1, 1, () => [20, 30, 58, 120])); return; }
      const gros = G.gg ? { g: G.gg, niv, d: balayer(G.gg, so.azimut, so.hauteur, niv) } : null, d = balayer(g, so.azimut, so.hauteur, niv, gros), z = g.z;
      // Le bord de l'ombre est fondu sur une maille : l'écart au rayon y passe de rien à la pente du soleil.
      const k0 = 1 / Math.max(0.3, Math.tan(so.hauteur * RAD) * g.pas);
      app.poser('plages-ombre', g, app.peindre(g, k => { const a = (d[k] - 0.2) * k0 + 0.5; return a <= 0 ? null : [28, 40, 72, (z[k] > niv ? 160 : 85) * Math.min(1, a)]; }));
    }

    function dessiner() {
      prevu = false; if (app.active !== q || !D) return;
      const t = temps(e.jour, e.minutes), niv = mer(t), so = soleilIci();
      if (niv > -90 && opts.mer) opts.mer.glisser(niv, { ms: 0 });
      colorer(); remplir(); ombrer(so, niv); if (G.dernier) lirePoint(G.dernier);
    }
    const demander = () => { if (!prevu) { prevu = true; requestAnimationFrame(dessiner); } clearTimeout(tri); if (!choisie) tri = setTimeout(() => { if (app.active === q && !choisie) { ranger(); remplir(); } }, 450); };   // la liste se reclasse quand le doigt s'arrête

    // Au point touché : ses heures de soleil dans la journée, et quand la mer le recouvre.
    function lirePoint(ll) {
      const g = G.g, k = g ? app.indice(g, ll.lng, ll.lat) : -1; if (k < 0) { app.sansBulle(); return; }
      const z = g.z[k]; if (!(z === z)) { app.bulle(ll, 'Au large : pas de relevé du sol ici.'); return; }
      const kg = G.gg ? app.indice(G.gg, ll.lng, ll.lat) : -1, pl = []; let d = null, der = 0, eau = null, ea = [];
      for (let m = 240; m <= 1380; m += 5) {
        const t = temps(e.jour, m), so = app.soleil(new Date(t), ll.lat, ll.lng), jour = so.hauteur > 0, oui = jour && app.eclaire(g, k, so.azimut, so.hauteur) && (kg < 0 || app.eclaire(G.gg, kg, so.azimut, so.hauteur));
        if (oui && d == null) d = m; if (!oui && d != null) { pl.push([d, m]); d = null; }
        const w = jour && mer(t) > z; if (w && eau == null) eau = m; if (!w && eau != null) { ea.push([eau, m]); eau = null; } der = m;
      }
      if (d != null) pl.push([d, der]); if (eau != null) ea.push([eau, der]);
      const gr = pl.filter(p => p[1] - p[0] >= 15), dire = l => l.map(p => `de ${hm(p[0])} à ${hm(p[1])}`).join(', '), so = pl.some(p => e.minutes >= p[0] && e.minutes < p[1]), dans = ea.some(p => e.minutes >= p[0] && e.minutes < p[1]);
      app.bulle(ll, `<span class="fort">${dans ? 'Sous la mer' : so ? 'Au soleil' : 'À l\'ombre'}</span> à ${hm(e.minutes)}<small>${gr.length ? 'soleil ' + dire(gr) : 'pas de soleil ce jour-là'}</small>${ea.length ? `<small>sous la mer ${dire(ea)}</small>` : ''}`);
    }

    const q = {
      // Combien de plages au soleil, de demi-heure en demi-heure, autour d'un point ; et la plage préférée, jusqu'à quand.
      async compter(a, J, centre, rayon) {
        await lire(); if (opts.maree && !serie) serie = await opts.maree.lire().catch(() => null);
        const P = D.plages.filter(p => a.distKm(p.p, centre) <= rayon), out = [], fav = D.preferee;
        for (let t = J.minuit; t <= J.minuit + 864e5; t += 18e5) {
          const so = a.soleil(new Date(t), centre[1], centre[0]); if (so.hauteur <= 0.5) continue;
          const niv = mer(t); out.push({ t, n: P.filter(p => etatDe(part(p, so, niv)) === 'soleil').length, fav: !!fav && etatDe(part(fav, so, niv)) === 'soleil' });
        }
        return { sur: P.length, heures: out, preferee: fav ? fav.n : '' };
      },
      aLHeure(jour, minutes) { e.jour = jour; e.minutes = Math.round(minutes / 10) * 10; },
      vagues: { des: 13, heure: () => e.jour ? temps(e.jour, e.minutes) : NaN },   // les vagues de l'heure choisie, dès qu'une plage est cadrée (socle/vagues-moment.js)
      theme: opts.theme || 'Plage au soleil', libelle: 'Quelle plage est au soleil ?',
      schema: `<svg viewBox="0 0 320 130" role="img" aria-label="La falaise porte son ombre sur le haut de la plage ; plus bas le sable est au soleil, puis vient la mer"><path d="M0 130V30L70 26L92 58L104 92L250 112L320 118V130Z" fill="currentColor" opacity=".2"/><path d="M70 26L92 58L104 92L190 104Z" fill="#3a4a6b" opacity=".75"/><path d="M190 104L250 112" stroke="#f0c65a" stroke-width="5"/><path d="M250 112H320V118Z" fill="${MER}"/><circle cx="22" cy="12" r="9" fill="#f0c65a"/><path d="M22 12L190 104" stroke="#e63946" stroke-width="1.5" stroke-dasharray="4 3"/><g ${F}><text x="108" y="88">à l'ombre</text><text x="196" y="98">au soleil</text><text x="268" y="108">mer</text></g></svg>`,
      aide: 'La carte compare la hauteur du soleil à celle de la côte, vue du sable. L\'horizon a été relevé une fois pour toutes en quarante-huit points de chaque plage, tous les 3 degrés, sur le relevé LiDAR HD de l\'IGN : falaise, arbres et maisons compris, jusqu\'à 15 km. Une plage est dite au soleil quand la moitié au moins de son sable à sec l\'est. De près, l\'ombre dessinée sur le terrain est calculée à part, à quelques mètres près. Le dessin de la journée se lit de haut en bas comme la plage : l\'ombre descend du pied de la côte, la mer monte du bas. Le calcul suppose le ciel dégagé ; le ciel prévu (Open-Meteo) est écrit à côté quand il est connu. Les arbres sont ceux du jour du relevé, et comptés opaques. Compter une dizaine de minutes d\'écart possible, davantage quand le soleil est très bas. La marée vient du modèle d\'Open-Meteo, à une vingtaine de centimètres près le plus souvent ; ce n\'est pas l\'annuaire du Shom.',
      async ouvrir(a) {
        app = a; map = a.map; const n = L.maintenant(opts.fuseau); if (!e.jour) Object.assign(e, n);
        app.occupe(true, 'Lecture des plages…'); try { await lire(); } finally { app.occupe(false); }
        if (app.active !== q) return;
        // Ouvert de nuit, le thème montre le prochain après-midi : une carte toute noire ne dirait rien.
        { const p = D.preferee || D.plages[0], so = app.soleil(new Date(temps(e.jour, e.minutes)), p.p[1], p.p[0]); if (so.hauteur <= 0) { if (e.minutes > 720) e.jour = new Date(Date.parse(e.jour) + 864e5).toISOString().slice(0, 10); e.minutes = 900; } }
        c = app.repondre(q.libelle, `<div class="ligne"><input type="date" class="jour" value="${e.jour}"><span class="fort heure"></span><button class="now">Maintenant</button></div>
          <input type="range" class="h" min="300" max="1350" step="10" value="${e.minutes}"><p class="etat"></p>
          <div class="legende"><span><i style="background:${css(OR)}"></i>au soleil</span><span><i style="background:${css(OMBRE)}"></i>à l'ombre</span><span><i style="background:${MER}"></i>sous la mer</span></div>
          <button class="ps-retour" hidden>‹ Toutes les plages</button><div class="ps-fiche"></div><div class="ps-liste"></div><p class="petit2 ps-panne"></p>${opts.note ? `<p class="petit">${opts.note}</p>` : ''}`);
        const h = c.querySelector('.h'), j = c.querySelector('.jour'), r = c.querySelector('.ps-retour');
        h.oninput = () => { e.minutes = +h.value; demander(); };
        j.onchange = () => { if (j.value) { e.jour = j.value; demander(); } };
        c.querySelector('.now').onclick = () => { Object.assign(e, L.maintenant(opts.fuseau)); j.value = e.jour; h.value = e.minutes; demander(); };
        r.onclick = () => choisir(null); new MutationObserver(() => { r.hidden = !choisie; }).observe(c.querySelector('.ps-fiche'), { childList: true });
        q._plein = () => ({
          ruban: { min: 300, max: 1350, pas: 10, echelle: 1, texte: hm, lire: () => e.minutes, ecrire: v => { e.minutes = v; h.value = v; demander(); }, graduations: Array.from({ length: 18 }, (_, i) => ({ v: (i + 5) * 60, texte: i % 2 ? '' : (i + 5) + ' h' })), plages: () => { const J = journee(choisie || D.preferee || D.plages[0]); return J.length ? [[J[0].m, J[J.length - 1].m]] : []; } },
          date: { lire: () => e.jour, ecrire: v => { j.value = v; j.onchange(); } }, boutons: ['.now'], bloc: ['.ps-fiche', '.ps-liste'], fermerBloc: () => { if (!choisie) return false; choisir(null); return true; }
        });
        poserPlages(); ranger(); dessiner();
        if (opts.maree) opts.maree.lire().catch(() => null).then(s => { if (app.active !== q) return; serie = s; if (!choisie) ranger(); if (!s) c.querySelector('.ps-panne').textContent = 'La marée ne répond pas : tout le sable est compté à sec.'; dessiner(); });
        const bouger = async () => { await terrain(); if (app.active !== q) return; if (!choisie) ranger(); dessiner(); };
        app.suivre(q, bouger); await bouger();
      },
      plein() { return q._plein(); },
      toucher(a, ll) {
        const pt = map.project(ll), pres = map.queryRenderedFeatures([[pt.x - 14, pt.y - 14], [pt.x + 14, pt.y + 14]], { layers: ['plages-points', 'plages-noms'].filter(l => map.getLayer(l)) })[0];
        if (pres && map.getZoom() < ZOOM + 0.5) { const p = D.plages[pres.id - 1]; if (p !== choisie || map.getZoom() < ZOOM) { choisir(p, true); return; } }
        const dans = map.queryRenderedFeatures(pt, { layers: ['plages-sable'].filter(l => map.getLayer(l)) })[0]; if (dans && (!choisie || choisie.id !== dans.id)) choisir(D.plages[dans.id - 1], map.getZoom() < ZOOM);
        if (G.g) { G.dernier = ll; lirePoint(ll); } else if (!dans) app.bullePoint(ll);
      },
      fermer(a) { tour++; clearTimeout(tri); G = {}; choisie = null; app.sansBulle(); if (opts.mer) opts.mer.rendre(); app.retirer('plages-ombre', 'plages-noms', 'plages-points', 'plages-choix', 'plages-sable', 'plages', 'plages-lieux'); }
    };
    return q;
  }
  S.plages = plages; S.plages.balayer = balayer;
})();
