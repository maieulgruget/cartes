/* Pluie des 14 derniers jours en nappe : une teinte fondue sur toute la vue, du sec (sable) au très arrosé (bleu
   profond) de la vue, pour voir d'un coup d'œil où il a le plus plu. Une grille de points (au plus 7 × 7, espacés de 2 km au
   moins) est lue en une seule requête au modèle d'Open-Meteo, puis la teinte est interpolée entre les points.
   Le modèle travaille sur des mailles de 1 à 3 km : la nappe montre l'écart entre la côte et l'intérieur, entre deux
   versants d'un massif, pas d'un bois à l'autre. C'est un modèle, pas un réseau de pluviomètres.

   const n = Socle.pluie.nappe(app, { surMaj(stats) });   n.montrer(); n.retirer();
   stats : { min, max } en millimètres sur la vue, ou null si la météo ne répond pas.
   Socle.pluie.legende() : la barre de couleurs, à glisser dans le panneau d'un thème ; ses valeurs suivent la vue. */
(function () {
  'use strict';
  /* Les couleurs vont du moins arrosé au plus arrosé de la grille lue (un peu plus grande que la vue) : sur une baie où
     il est tombé partout de 36 à 49 mm, une échelle fixe de 0 à 200 mm donnerait une seule teinte. L'écart retenu fait
     au moins 10 mm, pour ne pas grossir des différences insignifiantes. La légende porte les vraies valeurs. */
  const RAMPE = [[0, [236, 222, 178]], [0.25, [200, 224, 204]], [0.5, [134, 192, 214]], [0.75, [72, 136, 198]], [1, [44, 72, 152]]];
  function teinte(v, lo, hi) {
    if (!(v === v)) return null;
    const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    for (let i = 1; i < RAMPE.length; i++) if (t <= RAMPE[i][0]) { const a = RAMPE[i - 1], b = RAMPE[i], u = (t - a[0]) / (b[0] - a[0]); return a[1].map((c, k) => Math.round(c + u * (b[1][k] - c))); }
    return RAMPE[RAMPE.length - 1][1];
  }
  const css = c => `rgb(${c.join(',')})`;
  const legende = () => `<div class="nappe-pluie" style="margin:8px 0 2px"><div style="height:10px;border-radius:5px;background:linear-gradient(90deg,${RAMPE.map(r => `${css(r[1])} ${r[0] * 100}%`).join(',')})"></div>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:2px"><span>moins arrosé · <b class="np-lo">…</b></span><span><b class="np-hi">…</b> · plus arrosé</span></div></div>`;
  const mm = v => Math.round(v) + ' mm';

  function nappe(app, opts) {
    opts = opts || {};
    const map = app.map, ID = 'nappe-pluie';
    let tour = 0, cle = null, grille = null, peinte = null, tMove = null, branche = false;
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
      let bas = Math.min(...ok), haut = Math.max(...ok); if (haut - bas < 10) { const m = (bas + haut) / 2; bas = Math.max(0, m - 5); haut = bas + 10; }
      return Object.assign({}, p, { v, lo: bas, hi: haut });
    }
    // Teinte interpolée entre les points (16 pixels par intervalle), posée comme une image sous les noms.
    function peindre(g) {
      const F = 16, W = (g.nx - 1) * F + 1, H = (g.ny - 1) * F + 1, toile = document.createElement('canvas'); toile.width = W; toile.height = H;
      const ctx = toile.getContext('2d'), im = ctx.createImageData(W, H), d = im.data;
      for (let Y = 0; Y < H; Y++) {
        const fy = Y / F, j0 = Math.min(g.ny - 2, Math.floor(fy)), v = fy - j0, sv = v * v * (3 - 2 * v);
        for (let X = 0; X < W; X++) {
          const fx = X / F, i0 = Math.min(g.nx - 2, Math.floor(fx)), u = fx - i0, su = u * u * (3 - 2 * u), a = j0 * g.nx + i0;
          const q = [g.v[a], g.v[a + 1], g.v[a + g.nx], g.v[a + g.nx + 1]], w = [(1 - su) * (1 - sv), su * (1 - sv), (1 - su) * sv, su * sv];
          let s = 0, sw = 0; for (let k = 0; k < 4; k++) if (q[k] === q[k]) { s += q[k] * w[k]; sw += w[k]; }
          const c = sw ? teinte(s / sw, g.lo, g.hi) : null; if (!c) continue;
          const k = 4 * (Y * W + X); d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
        }
      }
      ctx.putImageData(im, 0, 0);
      const coins = [[g.b[0], g.b[3]], [g.b[2], g.b[3]], [g.b[2], g.b[1]], [g.b[0], g.b[1]]], url = toile.toDataURL('image/png');
      if (map.getSource(ID)) map.getSource(ID).updateImage({ url, coordinates: coins });
      else { map.addSource(ID, { type: 'image', url, coordinates: coins }); map.addLayer({ id: ID, type: 'raster', source: ID, paint: { 'raster-opacity': 0.55, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'analyses'); }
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
    async function maj() {
      const moi = ++tour, p = prevoir();
      if (!dedans(grille, app.emprise(0))) {
        const k = p.b.map(v => v.toFixed(3)).join() + p.nx + p.ny;
        if (k !== cle) { cle = k; const g = await lire(p); if (moi !== tour) return; if (!g) { cle = null; if (opts.surMaj) opts.surMaj(null); return; } grille = g; }
      }
      if (peinte !== grille || !map.getLayer(ID)) { peindre(grille); peinte = grille; }
      document.querySelectorAll('.np-lo').forEach(e => { e.textContent = mm(grille.lo); }); document.querySelectorAll('.np-hi').forEach(e => { e.textContent = mm(grille.hi); });
      if (opts.surMaj) opts.surMaj(stats(grille));
    }
    const bouge = () => { clearTimeout(tMove); tMove = setTimeout(maj, 450); };
    return {
      montrer() { if (!branche) { branche = true; map.on('moveend', bouge); } return maj(); },
      retirer() { tour++; clearTimeout(tMove); if (branche) { branche = false; map.off('moveend', bouge); } app.retirer(ID); peinte = null; }
    };
  }
  window.Socle = window.Socle || {};
  window.Socle.pluie = { nappe, legende, teinte };
})();
