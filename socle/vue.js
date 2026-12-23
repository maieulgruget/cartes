/* Ligne de vue : d'un point, voit-on un autre point ? On touche la carte là où l'on se tient (l'œil), puis le point à
   regarder : la ligne qui les joint se peint en vert là où l'on voit le terrain, en rouge là où le relief le cache.
   Chaque nouveau toucher change le point regardé (l'œil reste) ; « Déplacer l'œil » fait poser l'œil au toucher suivant.
   Sous la carte, le profil : le terrain, le rayon visuel, et la crête qui arrête la vue ; il se suit du doigt.

   Le calcul. Le relief est lu sur une bande qui entoure la ligne (MNT LiDAR HD de l'IGN, ou le modèle de surface avec
   « Arbres et bâtiments »), puis échantillonné le long de la ligne. Depuis l'œil, on garde l'angle le plus haut vu
   jusqu'ici : un point est visible si la cible posée sur lui (le sol, une personne…) dépasse cet angle. La courbure de
   la Terre et la réfraction de l'air (coefficient 0,13, la valeur des géomètres) abaissent le terrain de d² / 2R′ :
   à peu près 7 m à 10 km, 60 m à 30 km. Sans effet à pied sur un kilomètre, elle compte d'un sommet à l'autre.
   Hors du relevé (la mer, autour d'une île), l'altitude vaut 0.

   opts = { cle : identifiant de la carte (garde l'œil et le point d'un passage à l'autre), theme, libelle }. */
(function () {
  'use strict';
  const S = window.Socle;
  const R_EFF = 6371000 / (1 - 0.13);
  const VERT = '#2bb673', ROUGE = '#e63946', OR = '#b8963e';
  const OEIL = [{ h: 1.7, t: 'Œil à 1,7 m' }, { h: 10, t: 'Œil à 10 m' }, { h: 50, t: 'Drone à 50 m' }, { h: 120, t: 'Drone à 120 m' }];
  const CIBLE = [{ h: 0, t: 'Cible : le sol' }, { h: 1.7, t: 'Cible : une personne' }, { h: 10, t: 'Cible à 10 m' }, { h: 50, t: 'Cible à 50 m' }];
  const SURFACE_MAX = 5000;   // au-delà, le modèle de surface lu en grosses mailles ne dit plus rien des arbres
  const COUCHES = ['vue-nomcrete', 'vue-nom', 'vue-pts', 'vue-crete', 'vue-ligne', 'vue-bord'];

  const fr = (v, d) => v.toLocaleString('fr-FR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const km = m => m < 1000 ? fr(Math.round(m / 10) * 10) + ' m' : fr(m / 1000, m < 10000 ? 1 : 0) + ' km';

  function vue(opts) {
    opts = opts || {};
    const cle = 'cartes.vue.' + (opts.cle || 'carte');
    let A = null, B = null, iO = 0, iC = 1, surface = false, attenteOeil = false, d = null, tour = 0, c = null, suivi = null;
    try { const v = JSON.parse(localStorage.getItem(cle)); if (v) { A = v.A || null; B = v.B || null; iO = v.iO | 0; iC = v.iC == null ? 1 : v.iC | 0; surface = !!v.surface; } } catch (e) { }
    const garder = () => { try { localStorage.setItem(cle, JSON.stringify({ A, B, iO, iC, surface })); } catch (e) { } };

    /* Le relief le long de la ligne. La bande lue déborde de la ligne (au moins 120 m) ; sa maille suit la longueur
       (un six-centième, 2 m au plus fin), sans dépasser 900 mailles de côté. */
    async function relief(app, sur) {
      const L = app.distKm(A, B) * 1000, marge = Math.max(120, 0.04 * L);
      const dlat = marge / 111200, dlon = marge / (111200 * Math.cos(A[1] * Math.PI / 180));
      const b = [Math.min(A[0], B[0]) - dlon, Math.min(A[1], B[1]) - dlat, Math.max(A[0], B[0]) + dlon, Math.max(A[1], B[1]) + dlat];
      const pas = Math.max(sur ? 1 : 2, L / 600);
      const larg = app.distKm([b[0], b[1]], [b[2], b[1]]) * 1000, haut = app.distKm([b[0], b[1]], [b[0], b[3]]) * 1000;
      let w = larg / pas; if (haut / pas > 900) w = larg * 900 / haut; w = Math.min(900, w);
      return { g: await app.grille(b, w, { surface: sur }), L };
    }
    function altitude(g, lon, lat) {
      const [x, y] = S.versMerc(lon, lat);
      const fi = (x - g.x0) / (g.x1 - g.x0) * g.w - 0.5, fj = (g.y1 - y) / (g.y1 - g.y0) * g.h - 0.5;
      const i = Math.max(0, Math.min(g.w - 2, Math.floor(fi))), j = Math.max(0, Math.min(g.h - 2, Math.floor(fj)));
      const u = Math.max(0, Math.min(1, fi - i)), v = Math.max(0, Math.min(1, fj - j)), a = j * g.w + i;
      const z = k => { const t = g.z[k]; return t === t ? t : 0; };   // hors relevé : la mer
      return (z(a) * (1 - u) + z(a + 1) * u) * (1 - v) + (z(a + g.w) * (1 - u) + z(a + g.w + 1) * u) * v;
    }

    /* Visibilité le long de la ligne, depuis l'œil à hO au-dessus du sol, pour une cible de hC.
       ze : altitude abaissée par la courbure (vue depuis l'œil). Renvoie vis[i], et la crête qui cache le dernier point. */
    function balayer(x, ze, hO, hC) {
      const n = x.length, zO = ze[0] + hO, vis = new Uint8Array(n); vis[0] = 1;
      let max = -Infinity, kmax = -1;
      for (let i = 1; i < n; i++) {
        const cible = (ze[i] + hC - zO) / x[i];
        vis[i] = cible >= max - 1e-9 ? 1 : 0;
        if (i < n - 1) { const a = (ze[i] - zO) / x[i]; if (a > max) { max = a; kmax = i; } }
      }
      return { vis, crete: kmax, max, zO };
    }

    async function calculer(app) {
      const moi = ++tour; d = null; if (suivi) suivi.effacer(); suivi = null;
      if (!A || !B) { dessiner(app); decrire(app); return; }
      const sur = surface && app.distKm(A, B) * 1000 <= SURFACE_MAX;
      app.occupe(true, 'Lecture du relief…');
      let r; try { r = await relief(app, sur); } catch (e) { if (moi !== tour) return; app.occupe(false); c.querySelector('.etat').textContent = 'Relief indisponible pour l\'instant : touche de nouveau la carte.'; return; }
      if (moi !== tour) return;
      app.occupe(false);
      const { g, L } = r, n = Math.max(60, Math.min(1500, Math.ceil(L / Math.max(1, L / 900))));
      const x = new Float64Array(n), z = new Float64Array(n), ze = new Float64Array(n), xy = [];
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), lon = A[0] + (B[0] - A[0]) * f, lat = A[1] + (B[1] - A[1]) * f;
        x[i] = L * f; z[i] = altitude(g, lon, lat); ze[i] = z[i] - x[i] * x[i] / (2 * R_EFF); xy.push([lon, lat]);
      }
      const hO = OEIL[iO].h, hC = CIBLE[iC].h, b = balayer(x, ze, hO, hC);
      // Caché : à quelle hauteur faudrait-il monter au-dessus de l'œil pour le voir (recherche par dichotomie, jusqu'à 3 000 m) ?
      let monter = null;
      if (!b.vis[n - 1]) {
        if (balayer(x, ze, 3000, hC).vis[n - 1]) { let lo = hO, hi = 3000; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (balayer(x, ze, m, hC).vis[n - 1]) hi = m; else lo = m; } monter = hi; }
        else monter = Infinity;
      }
      const depasse = b.vis[n - 1] ? 0 : b.max * x[n - 1] + b.zO - ze[n - 1] - hC;   // de combien la cible devrait dépasser
      let nv = 0; for (let i = 0; i < n; i++) nv += b.vis[i];
      /* L'obstacle que l'on nomme : le point du terrain qui dépasse le plus le rayon de l'œil à la cible (une épaule de
         la montagne plutôt que la bosse au pied de l'œil, qui ne cache la cible que de quelques mètres). */
      let crete = -1;
      if (!b.vis[n - 1]) { const zB = ze[n - 1] + hC; let ex = 0; for (let i = 1; i < n - 1; i++) { const e = ze[i] - (b.zO + (zB - b.zO) * x[i] / L); if (e > ex) { ex = e; crete = i; } } if (crete < 0) crete = b.crete; }
      d = { L, n, x, z, ze, xy, vis: b.vis, crete, zO: b.zO, hO, hC, monter, depasse, part: nv / n, chute: L * L / (2 * R_EFF), sur };
      dessiner(app); decrire(app);
    }

    // ---------- La carte ----------
    function dessiner(app) {
      const m = app.map, fc = { type: 'FeatureCollection', features: [] };
      if (d) {
        let deb = 0;
        for (let i = 1; i <= d.n; i++) {
          if (i < d.n && d.vis[i] === d.vis[deb]) continue;
          const fin = Math.min(i, d.n - 1);
          fc.features.push({ type: 'Feature', properties: { r: 'ligne', v: d.vis[Math.min(deb + 1, d.n - 1)] }, geometry: { type: 'LineString', coordinates: d.xy.slice(deb, fin + 1) } });
          deb = fin;
        }
        if (!d.vis[d.n - 1] && d.crete > 0) fc.features.push({ type: 'Feature', properties: { r: 'crete', n: 'crête' }, geometry: { type: 'Point', coordinates: d.xy[d.crete] } });
      } else if (A && B) fc.features.push({ type: 'Feature', properties: { r: 'ligne', v: 2 }, geometry: { type: 'LineString', coordinates: [A, B] } });
      if (A) fc.features.push({ type: 'Feature', properties: { r: 'pt', n: 'œil', o: 1 }, geometry: { type: 'Point', coordinates: A } });
      if (B) fc.features.push({ type: 'Feature', properties: { r: 'pt', n: 'cible', o: 0 }, geometry: { type: 'Point', coordinates: B } });
      if (m.getSource('vue')) { m.getSource('vue').setData(fc); return; }
      m.addSource('vue', { type: 'geojson', data: fc });
      const ligne = ['==', ['get', 'r'], 'ligne'];
      m.addLayer({ id: 'vue-bord', type: 'line', source: 'vue', filter: ligne, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.85 } });
      m.addLayer({ id: 'vue-ligne', type: 'line', source: 'vue', filter: ligne, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'v'], 1, VERT, 0, ROUGE, '#1a2e4a'], 'line-width': 4.5, 'line-dasharray': ['match', ['get', 'v'], 2, ['literal', [1, 1.5]], ['literal', [1, 0]]] } });
      m.addLayer({ id: 'vue-crete', type: 'circle', source: 'vue', filter: ['==', ['get', 'r'], 'crete'], paint: { 'circle-radius': 6, 'circle-color': ROUGE, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'vue-pts', type: 'circle', source: 'vue', filter: ['==', ['get', 'r'], 'pt'], paint: { 'circle-radius': 8.5, 'circle-color': ['match', ['get', 'o'], 1, '#1a2e4a', OR], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
      // Les noms : « œil » et « cible » toujours ; « crête » seulement s'il a la place (une crête au pied de l'œil se tait).
      m.addLayer({ id: 'vue-nom', type: 'symbol', source: 'vue', filter: ['==', ['get', 'r'], 'pt'],
        layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12.5, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'text-allow-overlap': true },
        paint: { 'text-color': '#10192a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
      m.addLayer({ id: 'vue-nomcrete', type: 'symbol', source: 'vue', filter: ['==', ['get', 'r'], 'crete'],
        layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12, 'text-offset': [0, -1.2], 'text-anchor': 'bottom' },
        paint: { 'text-color': '#8f1d27', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
    }

    // ---------- Le profil ----------
    function profil() {
      const W = 320, H = 112, mg = 4, n = d.n, zB = d.ze[n - 1] + d.hC;
      let z0 = Math.min(...d.ze), z1 = Math.max(...d.ze, d.zO, zB);
      const pad = Math.max(10, (z1 - z0) * 0.08); z0 -= pad; z1 += pad;
      const X = s => mg + (W - 2 * mg) * s / d.L, Y = v => H - 14 - (H - 24) * (v - z0) / (z1 - z0);
      let sol = '', vert = '', rouge = '';
      for (let i = 0; i < n; i++) sol += (i ? 'L' : 'M') + X(d.x[i]).toFixed(1) + ' ' + Y(d.ze[i]).toFixed(1);
      for (let i = 1; i < n; i++) { const s = `M${X(d.x[i - 1]).toFixed(1)} ${Y(d.ze[i - 1]).toFixed(1)}L${X(d.x[i]).toFixed(1)} ${Y(d.ze[i]).toFixed(1)}`; if (d.vis[i]) vert += s; else rouge += s; }
      const xa = X(0), ya = Y(d.zO), xb = X(d.L), yb = Y(zB);
      const crete = !d.vis[n - 1] && d.crete > 0 ? `<circle cx="${X(d.x[d.crete]).toFixed(1)}" cy="${Y(d.ze[d.crete]).toFixed(1)}" r="3.6" fill="${ROUGE}" stroke="#fff" stroke-width="1.2"/>` : '';
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Profil de la ligne de vue" style="display:block;margin:4px 0">
        <path d="${sol}L${X(d.L).toFixed(1)} ${H - 14}L${mg} ${H - 14}Z" fill="currentColor" opacity="0.13"/>
        <path d="${vert}" fill="none" stroke="${VERT}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="${rouge}" fill="none" stroke="${ROUGE}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="${xa.toFixed(1)}" y1="${ya.toFixed(1)}" x2="${xb.toFixed(1)}" y2="${yb.toFixed(1)}" stroke="${OR}" stroke-width="1.4" stroke-dasharray="4 3"/>${crete}
        <circle cx="${xa.toFixed(1)}" cy="${ya.toFixed(1)}" r="3.6" fill="#1a2e4a" stroke="#fff" stroke-width="1.2"/><circle cx="${xb.toFixed(1)}" cy="${yb.toFixed(1)}" r="3.6" fill="${OR}" stroke="#fff" stroke-width="1.2"/>
        <text x="${mg}" y="${H - 3}" font-size="9" fill="currentColor" opacity="0.75">œil · ${fr(Math.round(d.z[0]))} m</text>
        <text x="${W - mg}" y="${H - 3}" font-size="9" fill="currentColor" opacity="0.75" text-anchor="end">${km(d.L)} · ${fr(Math.round(d.z[n - 1]))} m</text></svg>`;
    }

    // ---------- Le panneau ----------
    function decrire(app) {
      if (!c || !c.isConnected) return;
      c.querySelector('.boeil').textContent = OEIL[iO].t;
      c.querySelector('.bcible').textContent = CIBLE[iC].t;
      const bs = c.querySelector('.bsurf'); bs.setAttribute('aria-pressed', String(surface));
      const bd = c.querySelector('.bdep'); bd.setAttribute('aria-pressed', String(attenteOeil)); bd.hidden = !A;
      c.querySelector('.binv').hidden = c.querySelector('.braz').hidden = !(A && B);
      const etat = c.querySelector('.etat'), prof = c.querySelector('.profil'), det = c.querySelector('.detail');
      prof.innerHTML = ''; det.innerHTML = '';
      if (attenteOeil) { etat.textContent = 'Touche la carte là où poser l\'œil.'; return; }
      if (!A) { etat.textContent = 'Touche la carte là où tu te tiens.'; return; }
      if (!B) { etat.textContent = 'Touche maintenant le point à regarder.'; return; }
      if (!d) { etat.textContent = 'Lecture du relief…'; return; }
      const n = d.n, cible = iC ? CIBLE[iC].t.replace('Cible : ', '').replace('Cible à ', 'une cible de ') : 'le point';
      if (d.vis[n - 1]) etat.innerHTML = `<span class="fort" style="color:${VERT}">Visible</span> d'ici, à ${km(d.L)}. ${Math.round(d.part * 100)} % de la ligne se voit.`;
      else {
        const dc = d.x[d.crete], zc = d.z[d.crete];
        etat.innerHTML = `<span class="fort" style="color:${ROUGE}">Caché</span> par le relief à ${km(dc)} d'ici (${fr(Math.round(zc))} m). ${Math.round(d.part * 100)} % de la ligne se voit.`;
        const haute = d.depasse + d.hC <= 500 ? ` ou qu'une cible dépasse de ${fr(Math.ceil(d.depasse + d.hC))} m` : '';
        det.innerHTML = (dc < 150 ? `<p>La vue est barrée tout près de l'œil, par une bosse à ${km(dc)} : pose l'œil un peu plus haut ou plus en avant, ou monte-le.</p>` : '')
          + (d.monter === Infinity
            ? `<p>Le point est sur un versant qui tourne le dos à l'œil : même de 3 000 m plus haut, on ne le verrait pas${haute ? ` ; une cible haute de ${fr(Math.ceil(d.depasse + d.hC))} m dépasserait` : ''}.</p>`
            : `<p>Pour voir ${cible}, il faudrait monter à <span class="fort">${fr(Math.ceil(d.monter))} m</span> au-dessus du sol${haute}.</p>`);
      }
      if (d.chute >= 1) det.innerHTML += `<p class="petit2">À cette distance, la courbure de la Terre (réfraction comprise) abaisse le point visé d'environ ${fr(Math.round(d.chute))} m : elle est comptée.</p>`;
      if (surface && !d.sur) det.innerHTML += `<p class="petit2">Ligne de plus de ${km(SURFACE_MAX)} : arbres et bâtiments ne sont pas comptés, seul le relief l'est.</p>`;
      prof.innerHTML = profil();
      suivi = app.suiviProfil(prof.querySelector('svg'), { x0: 4, x1: 316, total: d.L, y: [4, 98], phrase: etat, ici(s) {
        if (!d) return null;
        const i = Math.max(0, Math.min(d.n - 1, Math.round(s / d.L * (d.n - 1))));
        return { p: d.xy[i], texte: `<span class="fort">${km(d.x[i])}</span> · ${fr(Math.round(d.z[i]))} m · ${i === 0 ? 'l\'œil' : d.vis[i] ? `<span style="color:${VERT}">visible</span>` : `<span style="color:${ROUGE}">caché</span>`}` };
      } });
    }

    const q = {
      theme: opts.theme || 'Voir d\'ici', libelle: opts.libelle || 'D\'ici, voit-on là-bas ?',
      schema: `<svg viewBox="0 0 320 130" role="img" aria-label="Depuis l'œil, le rayon visuel passe au-dessus du terrain ; derrière une crête, le terrain est caché">
        <path d="M0 104 C40 100 70 90 110 70 S150 40 170 46 S210 96 250 98 S300 80 320 76 L320 130 L0 130Z" fill="currentColor" opacity="0.15"/>
        <path d="M0 104 C40 100 70 90 110 70 S150 40 170 46" fill="none" stroke="${VERT}" stroke-width="2.6"/>
        <path d="M170 46 S210 96 250 98 S290 82 300 79" fill="none" stroke="${ROUGE}" stroke-width="2.6"/><path d="M300 79 Q310 77 320 76" fill="none" stroke="${VERT}" stroke-width="2.6"/>
        <path d="M14 92 L170 44 L320 -2" stroke="${OR}" stroke-width="1.4" stroke-dasharray="4 3" fill="none"/>
        <circle cx="14" cy="92" r="4.5" fill="#1a2e4a" stroke="#fff" stroke-width="1.5"/><circle cx="170" cy="46" r="4" fill="${ROUGE}" stroke="#fff" stroke-width="1.5"/>
        <text x="6" y="122" style="fill:#1a2e4a">œil</text><text x="150" y="34" style="fill:${ROUGE}">crête</text><text x="196" y="122" style="fill:${ROUGE}">caché</text><text x="40" y="84" style="fill:${VERT}">visible</text></svg>`,
      aide: 'Depuis l\'œil, la carte suit la ligne pas à pas et garde l\'angle le plus haut rencontré : un point est visible si la cible posée dessus (le sol, une personne, un objet plus haut) passe au-dessus de cet angle, caché sinon. Le relief est le LiDAR HD de l\'IGN, lu le long de la ligne avec une maille qui suit sa longueur (quelques mètres sur un kilomètre, une cinquantaine de mètres sur trente). Il porte le sol nu : la forêt et les maisons ne cachent rien, sauf avec « Arbres et bâtiments » (modèle de surface, sur des lignes de moins de 5 km). La courbure de la Terre est comptée, avec la réfraction de l\'air (coefficient 0,13) : elle abaisse le terrain d\'environ 7 m à 10 km et 60 m à 30 km. Le profil est dessiné ainsi abaissé, pour que le rayon visuel y soit droit. Ni la brume ni la végétation basse ne sont connues : « visible » veut dire que rien du terrain ne s\'interpose.',
      async ouvrir(app) {
        c = app.repondre(q.libelle, `<p class="etat"></p><div class="profil"></div><div class="detail"></div>
          <div class="puces"><button class="boeil"></button><button class="bcible"></button><button class="bsurf" aria-pressed="false">Arbres et bâtiments</button></div>
          <div class="puces"><button class="bdep" aria-pressed="false">Déplacer l'œil</button><button class="binv">Inverser</button><button class="braz">Effacer</button></div>
          <p class="petit">Touche la carte là où tu te tiens, puis le point à regarder : la ligne se peint en vert là où l'on voit, en rouge là où le relief cache. Chaque nouveau toucher change le point regardé. Relief : LiDAR HD de l'IGN ; courbure de la Terre et réfraction comprises.</p>`);
        c.querySelector('.boeil').onclick = () => { iO = (iO + 1) % OEIL.length; garder(); calculer(app); };
        c.querySelector('.bcible').onclick = () => { iC = (iC + 1) % CIBLE.length; garder(); calculer(app); };
        c.querySelector('.bsurf').onclick = () => { surface = !surface; garder(); calculer(app); };
        c.querySelector('.bdep').onclick = () => { attenteOeil = !attenteOeil; decrire(app); };
        c.querySelector('.binv').onclick = () => { [A, B] = [B, A]; garder(); calculer(app); };
        c.querySelector('.braz').onclick = () => { A = B = null; attenteOeil = false; garder(); calculer(app); };
        dessiner(app); decrire(app);
        if (A && B) calculer(app);
      },
      toucher(app, ll) {
        const p = [+ll.lng.toFixed(6), +ll.lat.toFixed(6)];
        if (!A || attenteOeil) { A = p; attenteOeil = false; } else B = p;
        garder(); calculer(app);
      },
      plein() { return { bloc: ['.profil', '.detail'], boutons: ['.boeil', '.bcible', '.bsurf', '.bdep', '.binv', '.braz'], consigne: 'Touche la carte là où tu te tiens.' }; },
      fermer(app) { tour++; d = null; suivi = null; attenteOeil = false; app.occupe(false); app.retirer(...COUCHES, 'vue'); }
    };
    return q;
  }
  S.vue = vue;
})();
