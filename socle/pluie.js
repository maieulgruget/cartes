/* Pluie des 14 derniers jours en nappe : une teinte fondue, du sable (le moins arrosé) au bleu nuit (le plus arrosé),
   assez légère pour laisser lire le fond, avec de fines courbes d'égale pluie (isohyètes) étiquetées en millimètres.
   Une grille de points (au plus 7 × 7, espacés de 2 km au moins) est lue en une seule requête au modèle d'Open-Meteo,
   puis la pluie est interpolée entre les points.
   L'échelle des teintes est celle de la séance : elle part des valeurs lues à l'ouverture et ne fait que s'élargir quand
   une vue plus loin en apporte de nouvelles. Elle ne saute donc pas d'un zoom à l'autre : une même pluie garde sa teinte.
   Le modèle travaille sur des mailles de 1 à 3 km : la nappe montre l'écart entre la côte et l'intérieur, entre deux
   versants d'un massif, pas d'un bois à l'autre. C'est un modèle, pas un réseau de pluviomètres.

   Pendant que la nappe est montrée, la carte passe sur le fond gris et la mer (aplats d'eau du fond, eau et fonds du
   module de plongée) est retirée : son bleu se confondait avec celui de la pluie. Tout revient à la fermeture.

   const n = Socle.pluie.nappe(app, { surMaj(stats) });   n.montrer(); n.retirer();
   stats : { min, max } en millimètres sur la vue, ou null si la météo ne répond pas.
   Socle.pluie.legende() : la légende, à glisser dans le panneau d'un thème ; elle suit l'échelle. */
(function () {
  'use strict';
  /* Courbes : le pas est choisi rond (1, 2, 5, 10, 20, 25, 50 mm) pour couper l'écart de l'échelle en trois à six
     tranches ; il s'adapte donc aux deux semaines passées. L'écart retenu fait au moins 6 mm, pour ne pas grossir des
     différences insignifiantes. Teinte continue du sable au bleu nuit. */
  const COULEURS = [[246, 232, 177], [199, 233, 180], [127, 205, 187], [65, 182, 196], [29, 145, 192], [34, 94, 168], [37, 52, 148]];
  const PAS = [1, 2, 5, 10, 20, 25, 50, 100];
  function classes(lo, hi) {
    const pas = PAS.find(p => (hi - lo) / p <= 5) || 100;
    const seuils = []; for (let s = Math.floor(lo / pas) * pas + pas; s < hi; s += pas) seuils.push(s);
    if (!seuils.length) seuils.push(Math.round((lo + hi) / 2));
    return { pas, seuils };
  }
  function teinte(v, lo, hi) {
    const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * (COULEURS.length - 1), i = Math.min(COULEURS.length - 2, Math.floor(t)), u = t - i;
    return COULEURS[i].map((c, k) => Math.round(c + u * (COULEURS[i + 1][k] - c)));
  }
  const css = c => `rgb(${c.join(',')})`;
  const legende = () => `<div class="nappe-pluie" style="margin:8px 0 2px"><div style="height:10px;border-radius:5px;background:linear-gradient(90deg,${COULEURS.map((c, i) => `${css(c)} ${Math.round(100 * i / (COULEURS.length - 1))}%`).join(',')})"></div>
    <div class="np-graduation" style="position:relative;height:15px;font-size:10.5px;color:var(--muted)"></div>
    <p class="petit2" style="margin:2px 0 0">Pluie des 14 derniers jours, en millimètres ; les courbes la graduent sur la carte.</p></div>`;
  function ecrireLegende(lo, hi, seuils) {
    const pos = v => (100 * (v - lo) / (hi - lo)).toFixed(1) + '%';
    const html = `<span style="position:absolute;left:0">${Math.round(lo)}</span>` + seuils.filter(v => (v - lo) / (hi - lo) > 0.12 && (hi - v) / (hi - lo) > 0.12).map(v => `<span style="position:absolute;left:${pos(v)};transform:translateX(-50%)">${v}</span>`).join('') + `<span style="position:absolute;right:0">${Math.round(hi)} mm</span>`;
    document.querySelectorAll('.np-graduation').forEach(e => { if (e.innerHTML !== html) e.innerHTML = html; });
  }

  /* Courbes d'un niveau sur un champ régulier (carrés qui marchent), mises bout à bout en lignes pour pouvoir y écrire
     leur valeur. xy(X, Y) donne les coordonnées d'un point de la grille. */
  function courbes(z, W, H, niv, xy) {
    const segs = [], P = (X, Y) => xy(X, Y), mil = (X1, Y1, v1, X2, Y2, v2) => { const t = (niv - v1) / (v2 - v1); return P(X1 + t * (X2 - X1), Y1 + t * (Y2 - Y1)); };
    for (let Y = 0; Y < H - 1; Y++) for (let X = 0; X < W - 1; X++) {
      const a = z[Y * W + X], b = z[Y * W + X + 1], c = z[(Y + 1) * W + X + 1], d = z[(Y + 1) * W + X];
      if (!(a === a && b === b && c === c && d === d)) continue;
      const haut = (a - niv) * (b - niv) < 0 ? mil(X, Y, a, X + 1, Y, b) : null, droite = (b - niv) * (c - niv) < 0 ? mil(X + 1, Y, b, X + 1, Y + 1, c) : null;
      const bas = (d - niv) * (c - niv) < 0 ? mil(X, Y + 1, d, X + 1, Y + 1, c) : null, gauche = (a - niv) * (d - niv) < 0 ? mil(X, Y, a, X, Y + 1, d) : null;
      const pts = [haut, droite, bas, gauche].filter(Boolean);
      if (pts.length === 2) segs.push(pts);
      else if (pts.length === 4) { const m = (a + b + c + d) / 4; if ((m >= niv) === (a >= niv)) segs.push([haut, droite], [bas, gauche]); else segs.push([haut, gauche], [droite, bas]); }
    }
    // Mise bout à bout : chaque extrémité est rangée sous ses coordonnées arrondies.
    const cle = p => p[0].toFixed(6) + ',' + p[1].toFixed(6), bouts = new Map(), pris = new Uint8Array(segs.length);
    segs.forEach((s, i) => { for (const p of s) { const k = cle(p); if (!bouts.has(k)) bouts.set(k, []); bouts.get(k).push(i); } });
    const lignes = [];
    for (let i = 0; i < segs.length; i++) {
      if (pris[i]) continue; pris[i] = 1; const l = [segs[i][0], segs[i][1]];
      for (const sens of [1, 0]) {
        for (;;) {
          const bout = sens ? l[l.length - 1] : l[0], j = (bouts.get(cle(bout)) || []).find(k => !pris[k]); if (j === undefined) break;
          pris[j] = 1; const s = segs[j], autre = cle(s[0]) === cle(bout) ? s[1] : s[0];
          if (sens) l.push(autre); else l.unshift(autre);
        }
      }
      if (l.length > 3) lignes.push(l);
    }
    return lignes;
  }

  function nappe(app, opts) {
    opts = opts || {};
    const map = app.map, ID = 'nappe-pluie';
    let tour = 0, cle = null, grille = null, peinte = null, tMove = null, branche = false, avant = null, echelle = null;
    // Grille de la vue élargie de moitié : un petit déplacement ne relit rien.
    function prevoir() {
      const b = app.emprise(0.25), lat = (b[1] + b[3]) / 2, kmX = (b[2] - b[0]) * 111.32 * Math.cos(lat * Math.PI / 180), kmY = (b[3] - b[1]) * 110.57;
      const nx = Math.max(4, Math.min(7, Math.round(kmX / 2.2) + 1)), ny = Math.max(4, Math.min(7, Math.round(kmY / 2.2) + 1));
      return { b, nx, ny };
    }
    const dedans = (g, b) => g && b[0] >= g.b[0] && b[1] >= g.b[1] && b[2] <= g.b[2] && b[3] <= g.b[3] && (b[2] - b[0]) > (g.b[2] - g.b[0]) * 0.3;
    async function lire(p) {
      const la = [], lo = [];
      for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) { lo.push((p.b[0] + (p.b[2] - p.b[0]) * i / (p.nx - 1)).toFixed(3)); la.push((p.b[3] - (p.b[3] - p.b[1]) * j / (p.ny - 1)).toFixed(3)); }
      const j = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${la.join(',')}&longitude=${lo.join(',')}&timezone=Europe%2FParis&past_days=14&forecast_days=1&daily=precipitation_sum`);
      const l = Array.isArray(j) ? j : j ? [j] : [];
      if (l.length !== la.length) return null;
      // Même cumul que le panneau du thème : les 14 jours passés et celui d'aujourd'hui.
      const v = l.map(r => r && r.daily ? r.daily.precipitation_sum.reduce((s, x) => s + (x || 0), 0) : NaN), ok = v.filter(x => x === x);
      if (!ok.length) return null;
      // L'échelle de la séance s'élargit, sans jamais se resserrer : une même pluie garde sa teinte d'un zoom à l'autre.
      let bas = Math.min(...ok), haut = Math.max(...ok);
      if (echelle) { bas = Math.min(bas, echelle.lo); haut = Math.max(haut, echelle.hi); }
      if (haut - bas < 6) { const m = (bas + haut) / 2; bas = Math.max(0, m - 3); haut = bas + 6; }
      echelle = { lo: bas, hi: haut, cl: classes(bas, haut) };
      return Object.assign({}, p, { v });
    }
    // Pluie interpolée entre les points (24 pixels par intervalle) : teinte fondue, courbes aux seuils de l'échelle.
    function peindre(g) {
      const e = echelle, F = 24, W = (g.nx - 1) * F + 1, H = (g.ny - 1) * F + 1, z = new Float32Array(W * H);
      for (let Y = 0; Y < H; Y++) {
        const fy = Y / F, j0 = Math.min(g.ny - 2, Math.floor(fy)), v = fy - j0, sv = v * v * (3 - 2 * v);
        for (let X = 0; X < W; X++) {
          const fx = X / F, i0 = Math.min(g.nx - 2, Math.floor(fx)), u = fx - i0, su = u * u * (3 - 2 * u), a = j0 * g.nx + i0;
          const q = [g.v[a], g.v[a + 1], g.v[a + g.nx], g.v[a + g.nx + 1]], w = [(1 - su) * (1 - sv), su * (1 - sv), (1 - su) * sv, su * sv];
          let s = 0, sw = 0; for (let k = 0; k < 4; k++) if (q[k] === q[k]) { s += q[k] * w[k]; sw += w[k]; }
          z[Y * W + X] = sw ? s / sw : NaN;
        }
      }
      const toile = document.createElement('canvas'); toile.width = W; toile.height = H;
      const ctx = toile.getContext('2d'), im = ctx.createImageData(W, H), d = im.data;
      for (let k = 0; k < W * H; k++) { if (!(z[k] === z[k])) continue; const c = teinte(z[k], e.lo, e.hi); d[4 * k] = c[0]; d[4 * k + 1] = c[1]; d[4 * k + 2] = c[2]; d[4 * k + 3] = 255; }
      ctx.putImageData(im, 0, 0);
      const coins = [[g.b[0], g.b[3]], [g.b[2], g.b[3]], [g.b[2], g.b[1]], [g.b[0], g.b[1]]], url = toile.toDataURL('image/png');
      if (map.getSource(ID)) map.getSource(ID).updateImage({ url, coordinates: coins });
      else { map.addSource(ID, { type: 'image', url, coordinates: coins }); map.addLayer({ id: ID, type: 'raster', source: ID, paint: { 'raster-opacity': 0.5, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'analyses'); }
      const xy = (X, Y) => [g.b[0] + (g.b[2] - g.b[0]) * X / (W - 1), g.b[3] - (g.b[3] - g.b[1]) * Y / (H - 1)];
      const feats = e.cl.seuils.flatMap(s => courbes(z, W, H, s, xy).map(l => ({ type: 'Feature', properties: { t: s + ' mm' }, geometry: { type: 'LineString', coordinates: l } })));
      const data = { type: 'FeatureCollection', features: feats };
      if (map.getSource(ID + '-c')) map.getSource(ID + '-c').setData(data);
      else {
        map.addSource(ID + '-c', { type: 'geojson', data });
        map.addLayer({ id: ID + '-c', type: 'line', source: ID + '-c', layout: { 'line-join': 'round' }, paint: { 'line-color': '#1a2e4a', 'line-width': 0.9, 'line-opacity': 0.45 } }, 'analyses');
        map.addLayer({ id: ID + '-t', type: 'symbol', source: ID + '-c', layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 't'], 'text-size': 11, 'text-font': ['Source Sans Pro Regular'], 'text-keep-upright': true }, paint: { 'text-color': '#1a2e4a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } });
      }
    }
    function stats(g) {
      const b = app.emprise(0), x = [];
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        const lo = g.b[0] + (g.b[2] - g.b[0]) * i / (g.nx - 1), la = g.b[3] - (g.b[3] - g.b[1]) * j / (g.ny - 1), v = g.v[j * g.nx + i];
        if (v === v && lo >= b[0] && lo <= b[2] && la >= b[1] && la <= b[3]) x.push(v);
      }
      if (!x.length) g.v.forEach(v => { if (v === v) x.push(v); });
      return x.length ? { min: Math.min(...x), max: Math.max(...x) } : null;
    }
    // Fond gris, sans la mer : les couches retirées le sont seulement si elles étaient visibles, et reviennent telles quelles.
    const mers = () => map.getStyle().layers.filter(l => (l.type === 'fill' && /^hydro surfacique|^ocs - Zone (rocher hydro|sable|graviers)/.test(l.id)) || /^pl-(eau|fond|nature|herbiers-aplat)$/.test(l.id)).map(l => l.id);
    function epurer() {
      if (avant) return;
      avant = { fond: app.fond, couches: [] };
      if (opts.fond !== false && app.fond !== 'gris') app.mettreFond('gris');
      for (const id of mers()) if (map.getLayoutProperty(id, 'visibility') !== 'none') { map.setLayoutProperty(id, 'visibility', 'none'); avant.couches.push(id); }
    }
    function rendre() {
      if (!avant) return;
      for (const id of avant.couches) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
      if (avant.fond && avant.fond !== app.fond) app.mettreFond(avant.fond);
      avant = null;
    }
    async function maj() {
      const moi = ++tour, p = prevoir();
      if (!dedans(grille, app.emprise(0))) {
        const k = p.b.map(v => v.toFixed(3)).join() + p.nx + p.ny;
        if (k !== cle) { cle = k; const g = await lire(p); if (moi !== tour) return; if (!g) { cle = null; if (opts.surMaj) opts.surMaj(null); return; } grille = g; }
      }
      const marque = grille && echelle ? echelle.lo + ':' + echelle.hi : '';
      if (peinte !== grille || grille.marque !== marque || !map.getLayer(ID)) { peindre(grille); peinte = grille; grille.marque = marque; }
      ecrireLegende(echelle.lo, echelle.hi, echelle.cl.seuils);
      if (opts.surMaj) opts.surMaj(stats(grille));
    }
    const bouge = () => { clearTimeout(tMove); tMove = setTimeout(maj, 450); };
    return {
      montrer() { epurer(); if (!branche) { branche = true; map.on('moveend', bouge); } return maj(); },
      retirer() { tour++; clearTimeout(tMove); if (branche) { branche = false; map.off('moveend', bouge); } app.retirer(ID + '-t', ID + '-c', ID); peinte = null; rendre(); }
    };
  }
  window.Socle = window.Socle || {};
  window.Socle.pluie = { nappe, legende, classes, teinte };
})();
