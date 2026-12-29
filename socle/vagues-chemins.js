/* Les chemins de la houle, tracés à l'aller depuis le large, sur le fond déjà lu par le moteur des vagues (mer.champ, maille d'une
   centaine de mètres). Une houle va plus vite en eau profonde : ses chemins se resserrent sur un haut-fond (Belharra), s'écartent
   d'un creux, ou rebondissent sur son bord (le canyon de Nazaré). Là où ils se serrent, la vague grossit.

   Socle.vagues.chemins(mer.champ, { T, dir, cible: [lon, lat], recul, de, a, pas, passe, arrive }) → GeoJSON, ou null si le champ n'est pas prêt
     T, dir   période (s) et direction d'où vient la houle (°)
     cible    le point que viserait le chemin du milieu si le fond était plat ; recul : d'où l'on part, en km avant lui
     de, a    largeur couverte, en km à droite et à gauche de ce chemin ; pas : écart entre deux chemins, en km (0,118)
     arrive   (bout du chemin) => oui ou non ;  passe : [lon, lat, rayon en km], le chemin compte s'il y passe
   Chaque chemin porte arrive : 1 ou 0. Une seule période et une seule direction : la vraie mer en mélange plusieurs. */
(function () {
  'use strict';
  const S = window.Socle, G = 9.81, RAD = Math.PI / 180;
  S.vagues.chemins = function (v, o) {
    if (!v) return null; const W = v.G, n = W.w * W.h, m = W.pas / 1000, L0 = G * o.T * o.T / (2 * Math.PI), C = new Float32Array(n);
    for (let k = 0; k < n; k++) C[k] = Math.pow(Math.tanh(Math.pow(2 * Math.PI * Math.max(.8, v.d[k]) / L0, .75)), 2 / 3);
    for (let q = 0; q < 2; q++) { const p = C.slice(); for (let j = 1; j < W.h - 1; j++) for (let i = 1; i < W.w - 1; i++) { const k = j * W.w + i; C[k] = (p[k] * 4 + (p[k - 1] + p[k + 1] + p[k - W.w] + p[k + W.w]) * 2 + p[k - W.w - 1] + p[k - W.w + 1] + p[k + W.w - 1] + p[k + W.w + 1]) / 16; } }
    const lire = (A, x, y) => { const i = x | 0, j = y | 0, u = x - i, w = y - j, k = j * W.w + i; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - w) + (A[k + W.w] * (1 - u) + A[k + W.w + 1] * u) * w; };
    const maille = (lon, lat) => { const [X, Y] = S.versMerc(lon, lat); return [(X - W.x0) / W.pasM - .5, (W.y1 - Y) / W.pasM - .5]; };
    const a = (o.dir + 180) * RAD, ex = Math.sin(a), ey = -Math.cos(a), th0 = Math.atan2(ey, ex), [cx, cy] = maille(...o.cible), passe = o.passe && [...maille(o.passe[0], o.passe[1]), o.passe[2] / m], L = [], ds = (o.pas || .118) / m, dedans = (x, y) => x > 3 && y > 3 && x < W.w - 4 && y < W.h - 4;
    for (let s = o.de / m; s <= o.a / m; s += ds) {
      // Le départ est au large ; s'il tombe hors de la carte, le chemin commence où il y entre.
      let r = o.recul / m, x = cx - ex * r + ey * s, y = cy - ey * r - ex * s; while (r > 0 && !dedans(x, y)) { r--; x += ex; y += ey; } if (!dedans(x, y) || lire(v.d, x, y) < 1.5) continue;
      let th = th0, vu = 0; const p = [[x, y]], pas = .35;
      for (let q = 0; q < 1100; q++) {
        if (!dedans(x, y) || lire(v.d, x, y) < 1.5) break; const c = lire(C, x, y), gx = lire(C, x + 1, y) - lire(C, x - 1, y), gy = lire(C, x, y + 1) - lire(C, x, y - 1);
        th += pas / c * (Math.sin(th) * gx - Math.cos(th) * gy) / 2; x += pas * Math.cos(th); y += pas * Math.sin(th); if (passe && Math.hypot(x - passe[0], y - passe[1]) < passe[2]) vu = 1; if (q % 3 === 2) p.push([x, y]);
      }
      if (p.length < 2) continue; const g = p.map(([i, j]) => S.versGeo(W.x0 + (i + .5) * W.pasM, W.y1 - (j + .5) * W.pasM));
      L.push({ type: 'Feature', properties: { arrive: passe ? vu : o.arrive && o.arrive(g[g.length - 1]) ? 1 : 0 }, geometry: { type: 'LineString', coordinates: g } });
    }
    return { type: 'FeatureCollection', features: L };
  };
})();
