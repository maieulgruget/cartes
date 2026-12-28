/* Le pays dessiné par des lignes, d'ouest en est, que le sol soulève. Aucun trait de côte : la forme vient des lignes. */
const INCL = .9, VOISINS = 5; // vue légèrement couchée ; sismomètres pris en compte en chaque point
export const TEINTES = ['#776b60', '#93877a', '#b5a898', '#d9cdbd', '#f3eadc', '#f6d79a', '#f5b75a', '#f48f49', '#f0644a'];

/** cadre : { W, H, geo : terres à dessiner, etendue : points à faire tenir, zoom, stations : [{ p: [lon, lat] }] } */
export function relief({ W, H, geo, etendue, stations, marge = [10, 50, 10, 12], plein = false, zoom = { k: 1, x: .5, y: .5 } }) {
  const proj = d3.geoConicConformal().parallels([44, 49]).rotate([-3, 0]).fitExtent([[marge[0], marge[1] / INCL], [W - marge[2], (H - marge[3]) / INCL]], { type: 'MultiPoint', coordinates: etendue });
  { const s = proj.scale(), [tx, ty] = proj.translate(), k = zoom.k; proj.scale(s * k).translate([(tx - zoom.x * W) * k + W / 2, (ty - zoom.y * H / INCL) * k + H / 2 / INCL]); } // zoom : le point (x, y) du cadre entier, de 0 à 1, vient au milieu
  const place = p => { const q = proj(p); return [q[0], q[1] * INCL]; }, inverse = (x, y) => proj.invert([x, y / INCL]), dy = Math.max(4.4, Math.min(7.6, W / 80)), dx = Math.max(2.4, Math.min(4.6, W / 150));
  const c = document.createElement('canvas'); c.width = Math.ceil(W); c.height = Math.ceil(H); const m = c.getContext('2d', { willReadFrequently: true }); m.setTransform(1, 0, 0, INCL, 0, 0); const ch = d3.geoPath(proj, m); for (const g of geo) { m.beginPath(); ch(g); m.fill(); } const px = m.getImageData(0, 0, c.width, c.height).data, terre = (x, y) => px[(Math.round(y) * c.width + Math.max(0, Math.min(c.width - 1, Math.round(x)))) * 4 + 3] > 127;
  const X = [], Y = [], S = [], bord = []; for (let y = dy; y < H - 1; y += dy) for (let x = plein ? -dx : dx / 2, a = -1; ; x += dx) { const t = x < W + dx && terre(x, y); if (t) { if (a < 0) a = X.length; X.push(x); Y.push(y); } if (!t && a >= 0) { const b = X.length; if (b - a < 3) { X.length = Y.length = a; } else { S.push([a, b]); for (let i = a; i < b; i++) bord.push(Math.min(1, (X[a] <= 0 ? 9 : i - a) / 3.5, (X[b - 1] >= W ? 9 : b - 1 - i) / 3.5)); } a = -1; } if (x >= W + dx) break; }
  const n = X.length, I = new Int16Array(n * VOISINS), P = new Float32Array(n * VOISINS), G = [], xy = stations.map(s => place(s.p)), kmpx = 111.2 / Math.hypot(place([3, 46])[1] / INCL - place([3, 47])[1] / INCL), K = Math.min(VOISINS, xy.length - 1);
  for (let i = 0; i < n; i++) { // poids de Franke et Little : ils s'annulent à la distance du premier capteur ignoré, donc aucun saut d'une ligne à l'autre
    G.push(inverse(X[i], Y[i])); const L = xy.map((q, k) => [Math.hypot(q[0] - X[i], (q[1] - Y[i]) / INCL), k]).sort((a, b) => a[0] - b[0]).slice(0, K + 1), R = L[K][0]; let s = 0; for (let k = 0; k < K; k++) { const d = Math.max(.5, L[k][0]), w = Math.max(1e-9, (R - d) / (R * d)) ** 2; I[i * VOISINS + k] = L[k][1]; P[i * VOISINS + k] = w; s += w; }
    const loin = Math.max(0, Math.min(1, (150 - L[0][0] * kmpx) / 70)); for (let k = 0; k < K; k++) P[i * VOISINS + k] *= loin / s;
  }
  const h = new Float32Array(n), c0 = new Float32Array(n), col = Math.ceil(W / dx) + 3, rang = new Int32Array(col * Math.ceil(H / dy + 2)).fill(-1); for (let i = 0; i < n; i++) rang[Math.round(Y[i] / dy) * col + Math.round(X[i] / dx) + 1] = i;
  return {
    W, H, n, K, I, P, G, X, Y, xy, h, c: c0, V: VOISINS, place, inverse, proj, incl: INCL, kmpx, dansTerre: (x, y, r) => { for (let i = 0; i < n; i++) if (Math.hypot(X[i] - x, Y[i] - y) < r) return true; return false; },
    /** Hauteur dessinée au point (x, y) du plan ; zéro en mer. */
    haut(x, y) { const q = Math.round(x / dx) + 1; if (q < 0 || q >= col || y < 0 || y > H) return 0; const i = rang[Math.round(y / dy) * col + q]; return i >= 0 ? h[i] * bord[i] : 0; },
    /** h : hauteur en pixels de chaque point ; c : teinte de 0 à 1 */
    dessiner(x, fond) {
      x.lineJoin = 'round'; x.lineCap = 'round'; const g = Math.max(1, Math.min(1.5, W / 520));
      for (const [a, b] of S) {
        const y = Y[a]; x.beginPath(); x.moveTo(X[a], y + dy * 1.15); for (let i = a; i < b; i++) x.lineTo(X[i], y - h[i] * bord[i]); x.lineTo(X[b - 1], y + dy * 1.15); x.closePath(); x.fillStyle = fond; x.fill();
        for (let i = a, t = -1; i < b - 1; i++) { const u = Math.max(0, Math.min(8, Math.round((c0[i] + c0[i + 1]) * 4))); if (u !== t) { if (t >= 0) x.stroke(); t = u; x.beginPath(); x.strokeStyle = TEINTES[u]; x.lineWidth = (.85 + u * .1) * g; x.moveTo(X[i], y - h[i] * bord[i]); } x.lineTo(X[i + 1], y - h[i + 1] * bord[i + 1]); if (i === b - 2) x.stroke(); }
      }
    }
  };
}
