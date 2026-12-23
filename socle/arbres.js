/* Les arbres un par un. Autour du centre de la vue, par carrés de 400 m, la carte lit la hauteur de végétation du LiDAR HD
   de l'IGN (un point par mètre) : chaque sommet local est pris pour une cime, on mesure son houppier, et la carte y dresse
   un arbre à la hauteur et à la largeur relevées, d'un modèle qui dépend du lieu (voir « Quel arbre ? »). Le dessin est
   fait par socle/arbres3d.js. Deux entrées : le bouton « Arbres » des cartes, et le thème « Arbres »
   (les sortes en couleurs, ou les hauteurs : où sont les arbres hauts, et jusqu'où montent-ils, pour un vol de drone).

   Reprend ce que le jumeau de Mandelieu a appris : pied au milieu du houppier et non sous la plus haute branche ; un arbre
   doit être vert sur la photo infrarouge (sans quoi mâts, grues et angles de façade deviennent des arbres) ; hors des
   forêts décrites par l'IGN, l'espèce n'est pas connue, et la carte le dit. */
(function () {
  'use strict';
  const S = window.Socle, ICI = document.currentScript ? document.currentScript.src : location.href;
  const CLASSES = [[3, '#b5d86a', '3 à 5 m'], [5, '#7fb069', '5 à 10 m'], [10, '#3f8f5a', '10 à 20 m'], [20, '#e0a458', '20 à 30 m'], [30, '#e63946', 'plus de 30 m']];
  const classe = h => { let j = 0; while (j < CLASSES.length - 1 && h >= CLASSES[j + 1][0]) j++; return j; };
  /* Les sortes d'arbres du thème « Arbres » : clé, nom, couleur, modèles réunis. L'ordre est celui de la planche de vignettes
     (socle/arbres-vignettes.webp, une case de 96 points chacune, tirée des modèles). Les deux dernières ne servent qu'aux
     forêts vues de loin, que l'IGN décrit parfois sans dire mieux. */
  const SORTES = [['chene', 'Chênes', '#a8742a', ['chene']], ['chenevert', 'Chênes verts', '#6b6b1f', ['chenevert']], ['hetre', 'Hêtres, grands feuillus', '#e08a3c', ['hetre']], ['feuillu', 'Autres feuillus', '#93b843', ['feuillu']], ['platane', 'Platanes', '#b98bd0', ['platane']],
    ['peuplier', 'Peupliers', '#e6c93a', ['peuplier']], ['pin', 'Pins', '#2f9a78', ['pinparasol', 'pinalep', 'pinsylvestre']], ['sapin', 'Sapins et épicéas', '#1f5c93', ['epicea']], ['meleze', 'Mélèzes', '#d9536f', ['meleze']], ['cedre', 'Cèdres', '#5a3e8e', ['cedre']], ['cypres', 'Cyprès', '#8f6fd1', ['cypres']],
    ['olivier', 'Oliviers', '#9aa88f', ['olivier']], ['palmier', 'Palmiers', '#18a7b5', ['palmier', 'cocotier']], ['tropical', 'Arbres tropicaux', '#3fae49', ['tropical']], ['arbuste', 'Arbustes', '#bfae8e', ['arbuste']], ['coniferes', 'Conifères mêlés', '#4a7f9e', []], ['mixte', 'Forêt mêlée', '#7f9a86', []]];
  const SORTE = {}; SORTES.forEach((f, k) => f[3].forEach(t => { SORTE[t] = k; }));
  const RANG = cle => SORTES.findIndex(f => f[0] === cle), groupeDe = a => SORTE[a.type] * 8 + classe(a.h);   // ce que l'on masque : une sorte, une classe de hauteur, ou les deux
  const MNH = 'IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G';   // hauteur au-dessus du sol : la différence des deux relevés, déjà faite par l'IGN

  // ---------- Repérer les arbres ----------
  const DIRS = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]);
  /* Houppier d'une cime : seize rayons, chacun arrêté là où le feuillage tombe sous les quatre dixièmes de la cime, ou là
     où il remonte (c'est l'arbre voisin). Rend le rayon moyen et le milieu, en points de la grille. */
  function houppier(c, w, i, j, v, pas) {
    const max = Math.min(11, 2 + 0.42 * v) / pas, bas = Math.max(1.6, 0.4 * v); let s2 = 0, sx = 0, sy = 0;
    for (const [dx, dy] of DIRS) {
      let creux = v, sc = 0, r = 0;
      for (let t = 1; t <= max; t++) {
        const q = c[Math.round(j + dy * t) * w + Math.round(i + dx * t)]; r = t;
        if (!(q >= bas)) { r = t - 0.5; break; }
        if (q < creux) { creux = q; sc = t; } else if (q > creux + Math.max(0.5, 0.07 * v)) { r = sc; break; }
      }
      s2 += r * r; sx += r * r * r * dx; sy += r * r * r * dy;
    }
    return { r: Math.sqrt(s2 / 16), dx: sx / (1.5 * s2 || 1), dy: sy / (1.5 * s2 || 1) };
  }
  /* Cimes d'une grille de hauteurs : sommets locaux d'au moins 3 m, plus hauts que leur entourage. g : grille des hauteurs
     (app.grille). o.bati : masque des emprises de bâtiments sur la même grille (un toit à deux pans a une faîtière qui
     ressemble à une cime). o.pente(k) : pente du sol en degrés. o.vert(i, j, r) : y a-t-il de la végétation à moins de
     r mètres, d'après la photo ? */
  function reperer(g, o) {
    o = o || {}; const { w, h, pas } = g, n = w * h, brut = new Float32Array(n), c = new Float32Array(n), bati = o.bati, cand = [];
    for (let k = 0; k < n; k++) { const d = g.z[k]; brut[k] = !(bati && bati[k]) && d > 0 && d < 70 ? d : 0; }
    // moyenne sur neuf points : une cime est une forme, pas un retour isolé du laser
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; c[k] = (brut[k - w - 1] + brut[k - w] + brut[k - w + 1] + brut[k - 1] + brut[k] + brut[k + 1] + brut[k + w - 1] + brut[k + w] + brut[k + w + 1]) / 9; }
    const bord = Math.ceil(4 / pas);
    // Un feuillage est rugueux, une tente ou un auvent ne l'est pas : écart type des hauteurs brutes sur cinq points de côté.
    const rugueux = k => { let t = 0, t2 = 0; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const q = brut[k + y * w + x]; t += q; t2 += q * q; } return Math.sqrt(Math.max(0, t2 / 25 - t * t / 625)) > 0.28; };
    for (let j = bord; j < h - bord; j++) for (let i = bord; i < w - bord; i++) {
      const k = j * w + i, v = c[k]; if (v < 3) continue;
      const r = Math.max(2, Math.min(5, Math.round((1.2 + 0.06 * v) / pas)));   // un grand arbre écarte ses voisines plus loin
      if (i < r || j < r || i >= w - r || j >= h - r) continue;
      let sommet = true;
      for (let dj = -r; dj <= r && sommet; dj++) for (let di = -r; di <= r; di++) { const q = c[k + dj * w + di]; if (q > v || (q === v && (dj < 0 || (dj === 0 && di < 0)))) { sommet = false; break; } }
      if (!sommet) continue;
      const penche = Math.max(1, Math.min(4.5, 0.28 * v));   // la photo penche : une cime haute y est décalée de quelques mètres, un petit arbre à peine
      if (o.vert && !o.vert(i, j, penche)) continue;
      // Un toit plat, une falaise ne sont pas des arbres : la cime doit dépasser nettement son pourtour, sauf si elle est verte (un bouquet serré a une cime plate).
      const tour = (c[k - r * w] + c[k + r * w] + c[k - r] + c[k + r] + c[k - r * w - r] + c[k - r * w + r] + c[k + r * w - r] + c[k + r * w + r]) / 8;
      if (v - tour < Math.max(0.4, 0.06 * v) && !(o.vert && o.vert(i, j, 1) && rugueux(k))) continue;
      if (o.pente && o.pente(k) > 55) continue;   // sur une paroi, la différence entre surface et sol ne mesure plus un arbre
      cand.push({ i, j, v, h: Math.max(brut[k], v) });
    }
    /* Un grand houppier (platane, pin parasol) a plusieurs bosses : de la plus haute à la plus basse, une cime prise dans le
       houppier d'une autre, sans vrai creux entre les deux, est l'une de ses branches. */
    cand.sort((a, b) => b.v - a.v); const garde = [], cases = new Map(), T = 12, cle = (x, y) => (x / T | 0) * 4096 + (y / T | 0);
    for (const a of cand) {
      const m = Math.round(12 / pas); let branche = false;
      for (let x = a.i - m; x <= a.i + m + T && !branche; x += T) for (let y = a.j - m; y <= a.j + m + T && !branche; y += T) for (const b of cases.get(cle(Math.max(0, x), Math.max(0, y))) || []) {
        const d = Math.hypot(a.i - b.i, a.j - b.j); if (d > b.r * 0.85) continue;
        let creux = a.v; for (let t = 1; t < d; t++) { const q = c[Math.round(b.j + (a.j - b.j) * t / d) * w + Math.round(b.i + (a.i - b.i) * t / d)]; if (q < creux) creux = q; }
        if (creux > 0.84 * a.v) { branche = true; break; }
      }
      if (branche) continue;
      const p = houppier(c, w, a.i, a.j, a.v, pas); a.r = p.r; a.x = a.i + Math.max(-0.5 * p.r, Math.min(0.5 * p.r, p.dx)); a.y = a.j + Math.max(-0.5 * p.r, Math.min(0.5 * p.r, p.dy));
      const q = cle(a.i, a.j); if (!cases.has(q)) cases.set(q, []); cases.get(q).push(a); garde.push(a);
    }
    /* Houppiers oubliés : dans un bouquet serré, une partie du couvert n'a pas de sommet à elle. Là où il reste un trou d'au
       moins 3 m de rayon entre les arbres posés, sous un couvert haut et vert, on en ajoute un. */
    if (o.vert) {
      const pris = new Uint8Array(n), couvrir = a => { const R = a.r * 1.05, x0 = Math.round(a.x), y0 = Math.round(a.y), m = Math.ceil(R); for (let y = Math.max(0, y0 - m); y <= Math.min(h - 1, y0 + m); y++) for (let x = Math.max(0, x0 - m); x <= Math.min(w - 1, x0 + m); x++) if ((x - x0) * (x - x0) + (y - y0) * (y - y0) <= R * R) pris[y * w + x] = 1; };
      garde.forEach(couvrir); const R = Math.max(2, Math.round(3 / pas)), libre = (i, j) => { let t = 0, l = 0, z = 0; for (let y = j - R; y <= j + R; y++) for (let x = i - R; x <= i + R; x++) { if ((x - i) * (x - i) + (y - j) * (y - j) > R * R) continue; const k = y * w + x; t++; if (!pris[k] && c[k] > 2.5) { l++; z += c[k]; } } return l > 0.72 * t ? z / l : 0; };
      const trous = []; for (let j = bord + R; j < h - bord - R; j += 2) for (let i = bord + R; i < w - bord - R; i += 2) if (!pris[j * w + i] && c[j * w + i] > 3) { const z = libre(i, j); if (z > 3 && rugueux(j * w + i) && o.vert(i, j, 1.5) && !(o.pente && o.pente(j * w + i) > 55)) trous.push([z, i, j]); }
      trous.sort((a, b) => b[0] - a[0]);
      for (const [, i, j] of trous) { if (pris[j * w + i] || !libre(i, j)) continue; const v = c[j * w + i], p = houppier(c, w, i, j, v, pas), a = { i, j, v, h: v, r: Math.max(R, Math.min(p.r, 0.42 * v / pas)), x: i, y: j }; garde.push(a); couvrir(a); }
    }
    return garde.map(a => { const [lon, lat] = S.versGeo(g.x0 + (a.x + 0.5) * (g.x1 - g.x0) / w, g.y1 - (a.y + 0.5) * (g.y1 - g.y0) / h); return { lon, lat, h: a.h, r: Math.max(0.7, a.r * pas - 0.35), i: a.i, j: a.j }; });   // le lissage élargit chaque houppier d'un tiers de mètre
  }

  /* Emprises des bâtiments de la BD TOPO, rastérisées sur la grille du LiDAR (règle pair-impair, les cours intérieures
     restent ouvertes), puis élargies d'environ 1,5 m : débords de toit et léger décalage entre le relevé et l'emprise. */
  function masquer(features, g) {
    const { w, h } = g, m = new Uint8Array(w * h), sx = w / (g.x1 - g.x0), sy = h / (g.y1 - g.y0);
    for (const f of features) {
      const geo = f.geometry; if (!geo) continue;
      const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
      for (const poly of polys) {
        const anneaux = poly.map(r => r.map(p => { const [x, y] = S.versMerc(p[0], p[1]); return [(x - g.x0) * sx, (g.y1 - y) * sy]; }));
        let jmin = Infinity, jmax = -Infinity;
        for (const r of anneaux) for (const p of r) { if (p[1] < jmin) jmin = p[1]; if (p[1] > jmax) jmax = p[1]; }
        for (let j = Math.max(0, Math.floor(jmin)); j <= Math.min(h - 1, Math.ceil(jmax)); j++) {
          const yc = j + 0.5, xs = [];
          for (const r of anneaux) for (let a = 0; a < r.length - 1; a++) { const [x1, y1] = r[a], [x2, y2] = r[a + 1]; if ((y1 <= yc) !== (y2 <= yc)) xs.push(x1 + (yc - y1) * (x2 - x1) / (y2 - y1)); }
          xs.sort((a, b) => a - b);
          for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil(xs[q] - 0.5)); i <= Math.min(w - 1, Math.floor(xs[q + 1] - 0.5)); i++) m[j * w + i] = 1;
        }
      }
    }
    const d = Math.max(1, Math.round(1.5 / g.pas)), out = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (m[j * w + i]) for (let dj = -d; dj <= d; dj++) for (let di = -d; di <= d; di++) { const jj = j + dj, ii = i + di; if (jj >= 0 && ii >= 0 && jj < h && ii < w) out[jj * w + ii] = 1; }
    return out;
  }
  async function bati(bb, g) {
    const r = await fetch(`${S.GEOPF}/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SRSNAME=CRS:84&BBOX=${bb.join(',')},CRS:84&COUNT=5000&PROPERTYNAME=geometrie`);
    if (!r.ok) throw new Error('BD TOPO ' + r.status);
    return masquer((await r.json()).features || [], g);
  }

  /* Valeur d'un aplat (forêts, bois) sur une grille : chaque point reçoit le rang de l'aplat qui le couvre, plus un. Chaque
     côté n'est regardé que sur les lignes qu'il traverse : une grande forêt a des milliers de sommets, presque tous hors du carré. */
  function ranger(features, g) {
    const { w, h } = g, m = new Uint16Array(w * h), sx = w / (g.x1 - g.x0), sy = h / (g.y1 - g.y0);
    features.forEach((f, rang) => {
      const geo = f.geometry; if (!geo) return;
      for (const poly of geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : []) {
        const lignes = new Map();
        for (const an of poly) {
          let px = 0, py = 0;
          an.forEach((q, n) => {
            const v = S.versMerc(q[0], q[1]), x = (v[0] - g.x0) * sx, y = (g.y1 - v[1]) * sy;
            if (n) { const a = Math.max(0, Math.ceil(Math.min(y, py) - 0.5)), b = Math.min(h - 1, Math.ceil(Math.max(y, py) - 0.5) - 1); for (let j = a; j <= b; j++) { let l = lignes.get(j); if (!l) lignes.set(j, l = []); l.push(px + (j + 0.5 - py) * (x - px) / (y - py)); } }
            px = x; py = y;
          });
        }
        for (const [j, xs] of lignes) { xs.sort((a, b) => a - b); for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil(xs[q] - 0.5)); i <= Math.min(w - 1, Math.floor(xs[q + 1] - 0.5)); i++) m[j * w + i] = rang + 1; }
      }
    });
    return m;
  }
  // Le service de l'IGN refuse parfois une demande qu'il accepte l'instant d'après : un second essai, puis on se passe de la donnée.
  const lireIGN = async (nom, url) => { let r = await fetch(url).catch(() => null); if (!r || !r.ok) { await new Promise(res => setTimeout(res, r && r.status === 429 ? 2200 : 700)); r = await fetch(url); } if (!r.ok) throw new Error(nom + ' ' + r.status); return r; };
  const wfs = async (type, champs, bb, n) => (await (await lireIGN(type, `${S.GEOPF}/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${type}&OUTPUTFORMAT=application/json&SRSNAME=CRS:84&BBOX=${bb.join(',')},CRS:84&COUNT=${n}&PROPERTYNAME=${champs}`)).json()).features || [];
  /* Photo infrarouge de l'IGN, à un point par mètre : la végétation y renvoie beaucoup d'infrarouge et peu de rouge. Elle dit
     ce qui est vert, sépare à peu près conifères (sombres) et feuillus (clairs), et donne à chaque arbre sa nuance. */
  async function infrarouge(g) {
    const r = await lireIGN('photo infrarouge', `${S.GEOPF}/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS.IRC&STYLES=&FORMAT=image/jpeg&CRS=EPSG:3857&BBOX=${g.x0},${g.y0},${g.x1},${g.y1}&WIDTH=${g.w}&HEIGHT=${g.h}`);
    const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = g.w; c.height = g.h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, g.w, g.h).data;
  }
  /* Conifère ou feuillu, de 0 (feuillu) à 1 : règle ajustée sur 10 200 arbres pris dans des peuplements purs de la BD Forêt
     (Marseille, Aix, Cheiron, Sophia, Corse, Annecy, Tarentaise, baie de Saint-Brieuc, Lorge), chaque secteur jugé avec une
     règle apprise sur les autres : 78 % de justes. Bon pour un choix de silhouette, pas pour un inventaire. */
  const resineux = (s, a) => 1 / (1 + Math.exp(-(0.477 - 0.0679 * s[0] + 0.0415 * s[1] + 0.0058 * s[2] + 1.3396 * Math.log(Math.max(4, a.h)))));
  const VERT_MINI = 0.04;   // indice de végétation (infrarouge moins rouge, sur leur somme) au-dessus duquel il y a du feuillage

  // ---------- Quel arbre ? ----------
  /* Rien ne donne l'espèce de chaque arbre. On prend, dans l'ordre : l'essence de la forêt (BD Forêt), le genre du bois
     (BD TOPO), la forme mesurée (haut et étroit), le conifère ou feuillu de la photo, et pour finir les arbres courants du
     pays à cette altitude. « su » garde d'où vient le choix, pour le dire dans la bulle. */
  function pays(lon, lat, alt) {
    if (lat < 0) return alt < 500 ? 'tropique' : alt < 1700 ? 'hauts' : 'sommets';
    if (lon > 8.4 && lat < 43.1) return alt < 900 ? 'midi' : 'montagne';
    if (lat < 44.4 && lon > 2.5) return alt < 850 ? 'midi' : 'montagne';
    if (lon > 5 && alt > 550) return 'montagne';   // les vallées des Alpes du Nord ont déjà les épicéas et les hêtres de la montagne
    return lon < 0.5 && lat > 45.5 ? 'ouest' : 'plaine';
  }
  // Un type tiré dans une liste [type, part, type, part…], d'après un nombre de 0 à 1.
  const tirer = (l, x) => { let s = 0; for (let k = 1; k < l.length; k += 2) s += l[k]; x *= s; for (let k = 0; k < l.length; k += 2) { x -= l[k + 1]; if (x <= 0) return l[k]; } return l[l.length - 2]; };
  // Nombre de 0 à 1 toujours le même pour un même lieu : un arbre ne change pas d'espèce d'une visite à l'autre.
  const alea = (a, b, c) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const CONIFERES = {
    midi: a => a.h > 8 && a.h < 2.6 * a.r ? ['pinparasol', 50, 'pinalep', 38, 'cedre', 12] : ['pinalep', 70, 'pinparasol', 22, 'cedre', a.h > 12 ? 8 : 0],
    montagne: (a, alt) => alt > 1500 ? ['epicea', 60, 'meleze', 40] : ['epicea', 82, 'pinsylvestre', 18],
    ouest: a => a.h < 3 * a.r && a.h > 8 ? ['cedre', 55, 'pinsylvestre', 45] : ['pinsylvestre', 60, 'epicea', 30, 'cedre', 10],   // le cyprès de Lambert âgé, étalé, prend la silhouette du cèdre
    plaine: () => ['pinsylvestre', 45, 'epicea', 40, 'cedre', 15], tropique: () => ['pinalep', 100], hauts: () => ['epicea', 70, 'pinalep', 30], sommets: () => ['epicea', 100]
  };
  const FEUILLUS = {
    midi: a => a.h > 11 && a.r > 3 ? ['platane', 55, 'feuillu', 30, 'chene', 15] : a.h < 7.5 ? ['olivier', 38, 'chenevert', 32, 'feuillu', 30] : ['chenevert', 34, 'feuillu', 38, 'platane', 16, 'chene', 12],
    montagne: a => a.h > 15 ? ['hetre', 65, 'feuillu', 35] : ['feuillu', 75, 'hetre', 25],
    ouest: a => a.h > 17 ? ['hetre', 45, 'chene', 55] : ['chene', 48, 'feuillu', 52], plaine: a => a.h > 17 ? ['hetre', 45, 'chene', 40, 'platane', 15] : ['feuillu', 55, 'chene', 45],
    tropique: a => a.h > 6 && a.h > 4.2 * a.r ? ['cocotier', 60, 'feuillu', 40] : ['tropical', 62, 'feuillu', 26, 'palmier', 5, 'cocotier', 7], hauts: () => ['tropical', 60, 'feuillu', 40], sommets: () => ['chenevert', 100]
  };
  // Un arbre haut et étroit, hors forêt : la forme dit l'allure, la photo le feuillage.
  const ELANCE = { midi: (r, a) => r || a.h < 15 ? 'cypres' : 'peuplier', montagne: r => r ? 'epicea' : 'peuplier', ouest: r => r ? 'epicea' : 'peuplier', plaine: r => r ? 'cypres' : 'peuplier' };
  // Essences de la BD Forêt, sans accent ni apostrophe typographique.
  const ESSENCES = [[/pin d.alep/, () => ['pinalep', 100]], [/pin sylvestre|pin maritime|pin laricio|pin a crochets/, () => ['pinsylvestre', 100]], [/^pins? (autre|melange)/, p => p === 'midi' ? ['pinalep', 75, 'pinsylvestre', 25] : ['pinsylvestre', 100]],
    [/meleze/, () => ['meleze', 100]], [/sapin|epicea|douglas/, () => ['epicea', 100]], [/^hetre/, () => ['hetre', 100]], [/chataignier/, () => ['hetre', 40, 'feuillu', 60]], [/chenes sempervirents/, () => ['chenevert', 100]], [/chenes? /, () => ['chene', 100]], [/peuplier/, () => ['peuplier', 100]], [/robinier/, () => ['feuillu', 100]]];
  const nu = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function espece(a, ctx) {
    const p = pays(a.lon, a.lat, a.sol), X = Math.round(a.lon * 8e4), Y = Math.round(a.lat * 11e4), seul = alea(X, Y, 1);
    // Les voisins se ressemblent : sept arbres sur dix suivent le tirage de leur coin (une cinquantaine de mètres), un alignement garde ainsi son essence.
    const x = alea(X, Y, 2) < 0.7 ? alea(Math.floor(X / 48), Math.floor(Y / 48), 3) : seul, conif = a.conif == null ? 0.4 : a.conif, resineux = conif > 0.62 || (conif > 0.38 && seul < (conif - 0.38) / 0.24), petit = a.h < 4.2;
    const foret = ctx.foret, essence = foret && nu(foret.essence), tfv = foret ? nu(foret.tfv) : '', bois = nu(ctx.bois);
    // Dans un bois, pas d'arbres de parc ni d'avenue : platanes, cèdres et cyprès y sont trop rares pour être supposés.
    const enBois = !!foret || /foret|bois/.test(bois), deParc = new Set(['platane', 'cedre', 'cypres']);
    const deux = r => { let l = (r ? CONIFERES : FEUILLUS)[p](a, a.sol); if (enBois) { const s = l.filter((v, k) => !deParc.has(l[k - k % 2])); if (s.length) l = s; } return tirer(l, x); };
    if (petit && !(essence && /pin|sapin|meleze|douglas/.test(essence))) return [p === 'midi' && !resineux && a.r > 1.2 && x < 0.4 ? 'olivier' : 'arbuste', 'taille'];
    if (essence && essence !== 'nc') {
      if (/peupleraie/.test(tfv)) return ['peuplier', 'foret'];
      for (const [m, l] of ESSENCES) if (m.test(essence)) return [tirer(l(p), x), 'foret'];
      if (/^conifere/.test(essence)) return [deux(true), 'conifere'];
      if (/^feuillu/.test(essence)) return [p === 'midi' ? tirer(['chenevert', 45, 'chene', 35, 'feuillu', 20], x) : deux(false), 'feuillu'];
    }
    if (/peupleraie/.test(bois)) return ['peuplier', 'foret'];
    if (/verger/.test(bois) && p === 'midi') return ['olivier', 'verger'];
    if (ELANCE[p] && a.h > 5 && a.h > 5.4 * a.r && !essence && !/foret/.test(bois)) return [ELANCE[p](resineux, a), 'forme'];
    if (/coniferes/.test(bois)) return [deux(true), 'conifere'];
    if (/de feuillus/.test(bois)) return [deux(false), 'feuillu'];
    return [deux(resineux), a.conif == null ? 'pays' : 'photo'];
  }
  const SU = { foret: 'essence de la forêt d\'après l\'IGN', conifere: 'bois de conifères d\'après l\'IGN ; espèce supposée', feuillu: 'bois de feuillus d\'après l\'IGN ; espèce supposée', forme: 'silhouette d\'après sa forme, espèce non relevée', photo: 'silhouette probable, espèce non relevée', pays: 'silhouette du pays, espèce non relevée', taille: 'petit arbre, espèce non relevée', verger: 'verger d\'après l\'IGN ; espèce supposée' };

  /* Repli, pour un navigateur sans WebGL 2 ou si les modèles ne se chargent pas : une silhouette en blocs. Un tronc mince,
     puis un houppier en fuseau fait de sept tranches à dix côtés, étroit en bas, large au tiers, effilé vers la cime. Le houppier reste plus étroit que l'écart entre deux cimes voisines : les
     arbres ne se fondent pas en blocs. Chaque arbre porte deux teintes : un vert de feuillage (trois nuances, pour que
     la forêt ne soit pas un aplat) et la couleur de sa classe de hauteur, que le thème affiche sur demande. */
  const TRANCHES = [[0.30, 0.40, 0.6], [0.40, 0.52, 0.9], [0.52, 0.64, 1], [0.64, 0.75, 0.88], [0.75, 0.85, 0.68], [0.85, 0.93, 0.45], [0.93, 1, 0.2]];
  const VERTS = ['#4c7a48', '#5d8a50', '#3f6b45'];
  function volumes(cimes) {
    const f = [];
    cimes.forEach((a, n) => {
      const rayon = Math.min(3.2, 0.7 + 0.08 * a.h), kx = 1 / (111320 * Math.cos(a.lat * Math.PI / 180)), ky = 1 / 110540, j = classe(a.h), vert = VERTS[(n * 7 + Math.round(a.h)) % 3];
      f.push({ type: 'Feature', properties: { n, g: groupeDe(a), sorte: SORTES[SORTE[a.type]][2], c: j, base: 0, haut: a.h * 0.32, vert: '#6b5744', couleur: '#6b5744' }, geometry: { type: 'Polygon', coordinates: [anneau(a, Math.max(0.2, rayon * 0.1), kx, ky)] } });   // le tronc
      for (const [b, t, part] of TRANCHES) f.push({ type: 'Feature', properties: { n, g: groupeDe(a), sorte: SORTES[SORTE[a.type]][2], c: j, base: a.h * b, haut: a.h * t, vert, couleur: CLASSES[j][1] }, geometry: { type: 'Polygon', coordinates: [anneau(a, rayon * part, kx, ky)] } });
    });
    return { type: 'FeatureCollection', features: f };
  }
  const anneau = (a, r, kx, ky) => { const p = []; for (let i = 0; i <= 10; i++) { const t = i % 10 * Math.PI / 5; p.push([a.lon + r * Math.cos(t) * kx, a.lat + r * Math.sin(t) * ky]); } return p; };

  // ---------- La saison ----------
  /* Couleur et feuillage d'un arbre à un jour de l'année. Les persistants (pins, cyprès, oliviers, chênes verts, épicéas…)
     ne changent pas. Les autres débourrent vert tendre, verdissent, prennent la teinte d'automne de leur espèce et perdent
     leurs feuilles. Repères pour la plaine ; plus haut, le printemps vient plus tard et l'automne plus tôt (trois à quatre
     jours par 100 m) ; dans le Midi, l'inverse. Chaque arbre a son avance ou son retard : la forêt ne vire pas d'un bloc.
     Des dates moyennes, pas une observation de l'année. */
  const AUTOMNE = {   // teintes, début du changement, chute des feuilles (jours de l'année)
    feuillu: { t: ['#c9a23a', '#c8772f', '#a8542e', '#b9a642'], de: 278, chute: 322 }, hetre: { t: ['#c07a35', '#a85f2d', '#cf9a3f'], de: 283, chute: 325 }, chene: { t: ['#a5763a', '#8f6231', '#b08d42'], de: 296, chute: 345 },
    platane: { t: ['#c2a045', '#a98238', '#9c8a45'], de: 282, chute: 330 }, peuplier: { t: ['#dcbc3e', '#d2a536'], de: 276, chute: 316 }, meleze: { t: ['#dba63a', '#cf8f30'], de: 283, chute: 322 }, arbuste: { t: ['#b58a3c', '#a4593a', '#8f8a44'], de: 280, chute: 326 } };
  const SAISONS = { printemps: 122, ete: 200, automne: 303, hiver: 15 };
  const jourDe = d => Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const meler = (a, b, k) => [16, 8, 0].reduce((s, o) => s + (Math.round((a >> o & 255) * (1 - k) + (b >> o & 255) * k) << o), 0), pas = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
  // local = false : la saison choisie se montre telle quelle, sans l'avance ni le retard du lieu (« Automne » est en couleurs aussi en altitude).
  function saisonner(a, base, jour, local) {
    const A = AUTOMNE[a.type]; if (!A || jour == null || a.lat < 0) return { rvb: base, nu: false };   // à La Réunion, pas de saison sans feuilles
    const p = pays(a.lon, a.lat, a.sol), X = Math.round(a.lon * 8e4), Y = Math.round(a.lat * 11e4), ecart = (alea(X, Y, 7) - 0.5) * 22, haut = local ? Math.max(0, a.sol - 150) / 100 : 0, midi = p === 'midi' ? 1 : 0, decale = local ? midi : 0;
    const j = jour < 60 ? jour + 365 : jour, ouvre = 100 + 3.6 * haut - 14 * decale + ecart * 0.7, de = A.de - 2.8 * haut + 12 * decale + ecart, chute = A.chute - 2.8 * haut + 14 * decale + ecart;
    if (a.type === 'arbuste' && midi) return { rvb: base, nu: false };   // garrigue et maquis restent verts
    if (jour < ouvre && jour >= 60 || j > chute) return { rvb: a.type === 'chene' && alea(X, Y, 8) < 0.25 && j < 400 ? parseInt(A.t[1].slice(1), 16) : 0x77736b, nu: !(a.type === 'chene' && alea(X, Y, 8) < 0.25 && j < 400) };   // un chêne sur quatre garde ses feuilles sèches une partie de l'hiver
    if (jour < ouvre + 45) return { rvb: meler(0xa3c25c, base, pas(jour, ouvre + 5, ouvre + 45)), nu: false };
    if (j > de) return { rvb: meler(base, parseInt(A.t[Math.floor(alea(X, Y, 9) * A.t.length)].slice(1), 16), pas(j, de, de + 20)), nu: false };
    return { rvb: base, nu: false };
  }

  /* La couche d'arbres d'une carte : une seule par carte, partagée par le bouton « Arbres » des outils et par le thème
     « Cimes ». Le terrain est découpé en carrés de 400 m, sur une grille fixe. Allumée, la couche relève les carrés que la
     vue montre de près, du plus proche au plus lointain, chacun posé dès qu'il est lu ; elle recommence quand la carte se
     déplace. Les carrés déjà relevés sont gardés (les moins récemment vus partent les premiers) : revenir sur ses pas ne
     relit pas le LiDAR, et la carte ne s'alourdit pas sans fin. Elle reste allumée d'un thème à l'autre, jusqu'à ce qu'on
     l'éteigne. */
  const COTE = 400, MARGE = 14, ZMIN = 15.4, PLEIN = 16.1, VOILE = 0.82;   // les arbres arrivent un peu après les bâtiments en volume, en fondu jusqu'au zoom PLEIN, et laissent toujours deviner la carte (opacité VOILE)
  const PETIT = Math.min(window.innerWidth, window.innerHeight) < 700, VUS = PETIT ? 6 : 9, GARDES = PETIT ? 12 : 18, VUS_LARGE = PETIT ? 20 : 30;   // un téléphone lit et garde moins de carrés
  const TONS = { ortho: [0.74, 0.86], recent: [0.74, 0.86], infrarouge: [0.9, 0.7], gris: [1.05, 0.84], ombrage: [1, 0.8], photo1950: [0.95, 0.35] };   // clarté et saturation, pour que les arbres tiennent au fond : la photo est sombre, le gris est sobre
  const SANS_OMBRE = new Set(['ortho', 'recent', 'infrarouge', 'photo1950']);   // la photo a déjà ses ombres
  function couche(app) {
    if (app._arbres) return app._arbres;
    const m = app.map, masques = new Set(), carres = new Map(), enCours = new Set();
    let tour = 0, minuterie = null, pasLon = 0, horloge = 0, opacite = VOILE, zmin = ZMIN, plein = PLEIN, large = false, moteur = null, modeles = null, origine = null, echelle = 1, cadre = false, aReposer = false, saison = 'ete'; try { saison = localStorage.getItem('arbres:saison') || 'ete'; } catch (e) { /* sans mémoire : l'été */ }
    const pasLat = COTE / 110540, webgl2 = () => { const gl = m.painter && m.painter.context && m.painter.context.gl; return !!(gl && gl.texStorage2D) && !!window.Arbres3D; };
    // Carrés à montrer : autour du point regardé, un peu plus loin devant que derrière (en vue inclinée, l'écran montre surtout devant).
    const voulus = () => {
      const ctr = m.getCenter(); if (!pasLon) pasLon = COTE / (111320 * Math.cos(ctr.lat * Math.PI / 180));
      const kx = 111320 * Math.cos(ctr.lat * Math.PI / 180), ky = 110540, parPoint = 78271.5 * Math.cos(ctr.lat * Math.PI / 180) / Math.pow(2, m.getZoom()), pan = m.getContainer(), portee = Math.max(180, Math.min(large ? 1700 : 760, (large ? 0.75 : 0.62) * parPoint * Math.max(pan.clientWidth, pan.clientHeight)));
      const cap = m.getBearing() * Math.PI / 180, vers = [Math.sin(cap), Math.cos(cap)], devant = m.getPitch() > 35 ? 0.65 : 1, l = [], i0 = Math.floor(ctr.lng / pasLon), j0 = Math.floor(ctr.lat / pasLat);
      const R = large ? 5 : 3; for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) {
        // point du carré le plus proche du centre de la vue
        const x = Math.max(i * pasLon - ctr.lng, Math.min(0, (i + 1) * pasLon - ctr.lng)) || (ctr.lng < i * pasLon ? i * pasLon - ctr.lng : 0), y = Math.max(j * pasLat - ctr.lat, Math.min(0, (j + 1) * pasLat - ctr.lat)) || (ctr.lat < j * pasLat ? j * pasLat - ctr.lat : 0), dx = x * kx, dy = y * ky, av = dx * vers[0] + dy * vers[1], cote = Math.abs(dx * vers[1] - dy * vers[0]);
        const d = Math.hypot(cote, av > 0 ? av * devant : av * (devant < 1 ? 1.7 : 1)); if (d <= portee) l.push([i, j, d + 0.12 * Math.hypot(((i + 0.5) * pasLon - ctr.lng) * kx, ((j + 0.5) * pasLat - ctr.lat) * ky)]);
      }
      return l.sort((a, b) => a[2] - b[2]).slice(0, large ? VUS_LARGE : VUS);
    };
    /* Forêts et bois : lus par blocs de trois carrés sur trois, une fois par bloc (le service compte les demandes). */
    const blocs = new Map();
    const paysage = (i, j) => {
      const I = Math.floor(i / 3), J = Math.floor(j / 3), cle = I + '/' + J; if (blocs.has(cle)) return blocs.get(cle);
      const bb = [I * 3 * pasLon, J * 3 * pasLat, (I + 1) * 3 * pasLon, (J + 1) * 3 * pasLat], muet = e => { console.warn('Arbres', e.message || e); blocs.delete(cle); return null; };
      const p = Promise.all([bb[1] < 0 ? [] : wfs('LANDCOVER.FORESTINVENTORY.V2:formation_vegetale', 'essence,tfv,geom', bb, 500).catch(muet), wfs('BDTOPO_V3:zone_de_vegetation', 'nature,geometrie', bb, 4000).catch(muet)]);
      blocs.set(cle, p); if (blocs.size > 12) blocs.delete(blocs.keys().next().value); return p;
    };
    async function lire(i, j) {
      const b = [i * pasLon, j * pasLat, (i + 1) * pasLon, (j + 1) * pasLat], mx = pasLon * MARGE / COTE, my = pasLat * MARGE / COTE, bb = [b[0] - mx, b[1] - my, b[2] + mx, b[3] + my], cote = COTE + 2 * MARGE, muet = e => { console.warn('Arbres', e.message || e); return null; };
      // Le sol en mailles de 5 m suffit à poser un arbre : la carte relit de toute façon l'altitude de son propre relief.
      const pMnt = app.grille(bb, Math.round(cote / 5)), pPays = paysage(i, j), pBati = wfs('BDTOPO_V3:batiment', 'geometrie', bb, 5000).catch(muet);
      const g = await app.grille(bb, cote, { couche: MNH }), [mnt, [foret, bois], bat, ir] = await Promise.all([pMnt, pPays, pBati, infrarouge(g).catch(muet)]);
      const pente = app.pentes(mnt).pente, f = mnt.w / g.w, fj = mnt.h / g.h, gros = { w: 160, h: Math.round(160 * g.h / g.w), x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 }, mf = foret && foret.length ? ranger(foret, gros) : null, mb = bois && bois.length ? ranger(bois, gros) : null, fg = gros.w / g.w, fh = gros.h / g.h;
      let vert = null;
      if (ir) { const iv = (x, y) => { const o = (y * g.w + x) * 4; return (ir[o] - ir[o + 1]) / (ir[o] + ir[o + 1] + 1); }; vert = (x, y, r) => { r = Math.round(r / g.pas); for (let dj = -r; dj <= r; dj += 2) for (let di = -r; di <= r; di += 2) { if (di * di + dj * dj > r * r) continue; const X = x + di, Y = y + dj; if (X >= 1 && Y >= 1 && X < g.w - 1 && Y < g.h - 1 && (iv(X, Y) + iv(X + 1, Y) + iv(X, Y + 1)) / 3 > VERT_MINI) return true; } return false; }; }
      const arbres = reperer(g, { bati: bat ? masquer(bat, g) : null, pente: k => pente[Math.min(mnt.h - 1, (k / g.w * fj) | 0) * mnt.w + Math.min(mnt.w - 1, (k % g.w * f) | 0)], vert }).filter(a => a.lon >= b[0] && a.lon < b[2] && a.lat >= b[1] && a.lat < b[3]);
      // Couleurs vues sur la photo, dans la moitié éclairée du houppier.
      const tons = [];
      for (const a of arbres) {
        const zi = Math.min(mnt.w - 1, Math.max(0, a.i * f)), zj = Math.min(mnt.h - 1, Math.max(0, a.j * fj)), zs = mnt.z[(zj | 0) * mnt.w + (zi | 0)]; a.sol = zs === zs ? zs : 0;
        if (ir) { const R = Math.max(1, Math.min(4, Math.round(a.r * 0.6))), pts = []; for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const x = a.i + di, y = a.j + dj; if (x >= 0 && y >= 0 && x < g.w && y < g.h) { const o = (y * g.w + x) * 4; pts.push([ir[o], ir[o + 1], ir[o + 2]]); } } pts.sort((p, q) => q[0] + q[1] + q[2] - p[0] - p[1] - p[2]); const n = Math.max(1, pts.length >> 1), s = [0, 0, 0]; for (let q = 0; q < n; q++) for (let c = 0; c < 3; c++) s[c] += pts[q][c] / n; a.ton = s; a.conif = resineux(s, a); tons.push(s[1] + s[2]); }
      }
      // Un arbre seul se juge mal sur la photo (ombre, taille) : hors forêt aussi, l'avis de ses voisins à moins d'une douzaine de mètres compte pour moitié.
      if (ir) { const T = 12, cases = new Map(), cle = (x, y) => (x / T | 0) * 1000 + (y / T | 0); for (const a of arbres) { const q = cle(a.i, a.j); if (!cases.has(q)) cases.set(q, []); cases.get(q).push(a); }
        const avis = arbres.map(a => { let s = 0, n = 0; for (let x = a.i - T; x <= a.i + T; x += T) for (let y = a.j - T; y <= a.j + T; y += T) for (const v of cases.get(cle(Math.max(0, x), Math.max(0, y))) || []) if (v !== a && Math.hypot(v.i - a.i, v.j - a.j) < T) { s += v.conif; n++; } return n ? 0.5 * a.conif + 0.5 * s / n : a.conif; }); arbres.forEach((a, n) => { a.conif = avis[n]; }); }
      tons.sort((p, q) => p - q); const milieu = tons[tons.length >> 1] || 1;
      for (const a of arbres) {
        const c = (Math.min(gros.h - 1, a.j * fh | 0)) * gros.w + Math.min(gros.w - 1, a.i * fg | 0), ff = mf && mf[c] ? foret[mf[c] - 1].properties : null; [a.type, a.su] = espece(a, { foret: ff, bois: mb && mb[c] ? bois[mb[c] - 1].properties.nature : '' });
        a.clair = a.ton ? Math.max(0.82, Math.min(1.16, Math.pow((a.ton[1] + a.ton[2]) / milieu, 0.5))) : 1; delete a.ton; delete a.i; delete a.j;
      }
      return { b, arbres, vu: 0, incomplet: !bat || !ir };
    }

    // ---------- Pose sur le relief ----------
    /* Altitude de chaque arbre dans le relief que la carte dessine (maillé plus gros que le LiDAR) : lue dans ce relief dès
       qu'il est là, sinon d'après le sol relevé. À plat, tout est au niveau zéro. */
    function poserAuSol(k) {
      const T = m.terrain; k.z = k.z || new Float32Array(k.arbres.length); if (!T || !m.getTerrain()) { k.z.fill(0); return; }
      const ex = m.getTerrain().exaggeration || 1; k.arbres.forEach((a, n) => { let z = 0; try { z = T.getElevationForLngLatZoom(a.ll || (a.ll = new maplibregl.LngLat(a.lon, a.lat)), 14); } catch (e) { z = 0; } k.z[n] = z && Math.abs(z / ex - a.sol) < 40 ? z : a.sol * ex; });
    }
    function verifierSol() {
      if (!moteur || !carres.size) return; const T = m.terrain, ex = T && m.getTerrain() ? m.getTerrain().exaggeration || 1 : 0; let change = false;
      for (const k of carres.values()) { const n = k.arbres.length; let neuf = false; if (!k.z) continue; for (let q = 0; q < 6 && n; q++) { const r = (q * 9973) % n, a = k.arbres[r]; let z = 0; if (ex) { try { z = T.getElevationForLngLatZoom(a.ll || (a.ll = new maplibregl.LngLat(a.lon, a.lat)), 14); } catch (e) { z = 0; } if (!z || Math.abs(z / ex - a.sol) >= 40) z = a.sol * ex; } if (Math.abs(z - k.z[r]) > 0.25) { neuf = true; break; } } if (neuf) { poserAuSol(k); change = true; } }
      if (!change) return; if (aReposer) { m.triggerRepaint(); return; }   // un carré vient d'arriver : le prochain dessin reprend tout
      const z = []; for (const k of carres.values()) for (const v of k.z) z.push(v); moteur.hauteurs(z); m.triggerRepaint();
    }
    m.on('idle', () => { if (c.actif) verifierSol(); }); m.on('terrain', () => { if (c.actif) verifierSol(); });

    const rvb = h => parseInt(h.slice(1), 16);
    function garnir() {   // donne au moteur tous les arbres relevés
      if (!moteur || !origine) return; const l = [];
      for (const k of carres.values()) { if (!k.z) poserAuSol(k); k.arbres.forEach((a, n) => {
        if (!a.dessin) {
          const X = Math.round(a.lon * 8e4), Y = Math.round(a.lat * 11e4), t = modeles.rang[a.type], x = modeles.types[t], { rvb: base, nu } = saisonner(a, x.rvb, saison === 'jour' ? jourDe(new Date()) : saison === 'ete' ? null : SAISONS[saison], saison === 'jour'), u = a.clair * (0.93 + 0.14 * alea(X, Y, 5)), jaune = (alea(X, Y, 6) - 0.5) * 0.10, q = (v, f) => Math.max(0, Math.min(255, Math.round(v * f)));
          // La largeur mesurée, tenue dans ce que l'espèce permet : un modèle trop étiré ne ressemble plus à rien.
          const nat = x.r / x.h, r = Math.max(a.h * nat * 0.55, Math.min(a.h * nat * 1.75, a.r));
          a.dessin = { type: t, nu, r, cap: alea(X, Y, 4) * 6.28, rvb: q(base >> 16, u * (1 + jaune)) * 65536 + q(base >> 8 & 255, u) * 256 + q(base & 255, u * (1 - jaune)), rvb2: rvb(c.mode === 'hauteur' ? CLASSES[classe(a.h)][1] : SORTES[SORTE[a.type]][2]), groupe: groupeDe(a) };
        }
        const p = maplibregl.MercatorCoordinate.fromLngLat([a.lon, a.lat]); l.push({ x: (p.x - origine.x) / echelle, y: (origine.y - p.y) / echelle, z: k.z[n], h: a.h, ...a.dessin });
      }); }
      moteur.poser(l); aReposer = false; m.triggerRepaint();
    }
    const calque = {
      id: 'cimes3d', type: 'custom', renderingMode: '3d', onAdd(carte, gl) { moteur = null; calque.gl = gl; }, onRemove() { if (moteur) moteur.liberer(); moteur = null; },
      render(gl, args) {
        if (!c.actif || !modeles || !origine) return;
        const fondu = Math.min(1, (m.getZoom() - zmin + 0.05) / (plein - zmin)); if (!(fondu > 0.02)) return;
        if (!moteur) { moteur = window.Arbres3D.creer(gl, modeles); aReposer = true; }
        if (aReposer) garnir();
        // Mètres autour de l'origine → repère de la carte (0 à 1, y vers le sud) → écran. Le produit se fait en double précision : à cette échelle, la simple ferait trembler les arbres.
        const M = args.defaultProjectionData.mainMatrix, e = echelle, o = new Array(16); for (let r = 0; r < 4; r++) { o[r] = M[r] * e; o[4 + r] = -M[4 + r] * e; o[8 + r] = M[8 + r] * e; o[12 + r] = M[r] * origine.x + M[4 + r] * origine.y + M[12 + r]; }
        c.stats = moteur.dessiner(o, { opacite: opacite * fondu, ton: TONS[app.fond] || [1, 1], couleurs: c.mode !== 'naturel', masques: masques.size ? masques : null });
      }
    };
    /* Ombres au sol : une image par carré, drapée sur la carte. Une tache douce par arbre, décalée du côté opposé au soleil
       des cartes (nord-ouest) ; toutes à la même densité, la forêt ne vire pas au noir. */
    let tache = null;
    const nomOmbre = cle => 'cimes-ombre-' + cle.replace('/', '-');
    function ombre(cle, k) {
      const id = nomOmbre(cle); if (m.getSource(id) || !m.getLayer('analyses')) return;
      if (!tache) { tache = document.createElement('canvas'); tache.width = tache.height = 64; const x = tache.getContext('2d'), d = x.createRadialGradient(32, 32, 6, 32, 32, 32); d.addColorStop(0, 'rgba(24,34,44,1)'); d.addColorStop(0.62, 'rgba(24,34,44,.8)'); d.addColorStop(1, 'rgba(24,34,44,0)'); x.fillStyle = d; x.fillRect(0, 0, 64, 64); }
      const cv = document.createElement('canvas'), n = COTE * 1.5; cv.width = cv.height = n; const x = cv.getContext('2d'), e = n / COTE;
      for (const a of k.arbres) { if (masques.has(groupeDe(a))) continue; const px = (a.lon - k.b[0]) / (k.b[2] - k.b[0]) * n, py = (k.b[3] - a.lat) / (k.b[3] - k.b[1]) * n, r = Math.min(a.r, a.h * 0.6) * 1.18 * e, d = Math.min(9, a.h * 0.42) * e; x.save(); x.translate(px + d * 0.36, py + d * 0.34); x.rotate(0.76); x.drawImage(tache, -r - d * 0.28, -r, 2 * r + d * 0.56, 2 * r); x.restore(); }
      m.addSource(id, { type: 'canvas', canvas: cv, animate: false, coordinates: [[k.b[0], k.b[3]], [k.b[2], k.b[3]], [k.b[2], k.b[1]], [k.b[0], k.b[1]]] });
      m.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], zmin, 0, plein, 0.3], 'raster-fade-duration': 0 }, layout: { visibility: SANS_OMBRE.has(app.fond) ? 'none' : 'visible' } }, 'analyses');
    }
    const oterOmbre = cle => app.retirer(nomOmbre(cle));
    if (app.surFond) app.surFond.push(f => { for (const cle of carres.keys()) if (m.getLayer(nomOmbre(cle))) m.setLayoutProperty(nomOmbre(cle), 'visibility', SANS_OMBRE.has(f) ? 'none' : 'visible'); });

    function dessiner() {
      c.arbres = [].concat(...[...carres.values()].map(k => k.arbres));
      const zone = { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: cadre ? [...carres.values()].map(k => [[k.b[0], k.b[1]], [k.b[2], k.b[1]], [k.b[2], k.b[3]], [k.b[0], k.b[3]], [k.b[0], k.b[1]]]) : [] } };
      if (m.getSource('cimes-zone')) m.getSource('cimes-zone').setData(zone);
      else { m.addSource('cimes-zone', { type: 'geojson', data: zone }); m.addLayer({ id: 'cimes-zone', type: 'line', source: 'cimes-zone', paint: { 'line-color': '#b8963e', 'line-width': 1, 'line-dasharray': [2, 3], 'line-opacity': 0.5 } }); }
      for (const [cle, k] of carres) if (modeles) ombre(cle, k);
      if (modeles) {   // sous les bâtiments, un peu transparents, et sous les noms
        const ctr = [...carres.values()][0]; if (ctr) { const p = maplibregl.MercatorCoordinate.fromLngLat([ctr.b[0], ctr.b[1]]); origine = { x: p.x, y: p.y }; echelle = p.meterInMercatorCoordinateUnits(); }
        aReposer = true; if (!m.getLayer('cimes3d')) m.addLayer(calque, m.getLayer('batiments3d') ? 'batiments3d' : undefined); m.triggerRepaint();
      } else if (m.getSource('cimes3d')) m.getSource('cimes3d').setData(volumes(c.arbres));
      else {
        m.addSource('cimes3d', { type: 'geojson', data: volumes(c.arbres) });
        m.addLayer({ id: 'cimes3d', type: 'fill-extrusion', source: 'cimes3d', paint: { 'fill-extrusion-color': ['get', teinte()], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'haut'], 'fill-extrusion-opacity': opacite, 'fill-extrusion-vertical-gradient': true } });
      }
      c.filtrer(false);
    }
    const teinte = () => ({ naturel: 'vert', hauteur: 'couleur', sorte: 'sorte' })[c.mode];
    const c = {
      /* mode : 'naturel' (le vert de chaque espèce), 'sorte' ou 'hauteur' (couleurs de la légende). choix : ce que l'on montre,
         { sorte : la seule montrée, ou null ; sans : sortes masquées ; hauteurs : classes masquées }. */
      actif: false, arbres: [], mode: 'naturel', choix: { sorte: null, sans: new Set(), hauteurs: new Set() }, message: '', cote: COTE, surChange: [], stats: null, get carres() { return carres.size; }, modele: a => { const x = modeles && modeles.types[modeles.rang[a.type]]; return x ? { nom: x.nom, su: SU[a.su] || '' } : null; },
      voiler(v) { if (v == null) v = VOILE; if (v === opacite) return; opacite = v; if (!modeles && m.getLayer('cimes3d')) m.setPaintProperty('cimes3d', 'fill-extrusion-opacity', v); m.triggerRepaint(); },
      teinter() { if (!modeles && m.getLayer('cimes3d')) m.setPaintProperty('cimes3d', 'fill-extrusion-color', ['get', teinte()]); for (const k of carres.values()) for (const a of k.arbres) delete a.dessin; aReposer = true; m.triggerRepaint(); },
      montre: a => !masques.has(groupeDe(a)),
      filtrer(ombres) {
        const { sorte, sans, hauteurs } = c.choix; masques.clear(); SORTES.forEach((f, s) => CLASSES.forEach((x, h) => { if ((sorte ? f[0] !== sorte : sans.has(f[0])) || hauteurs.has(String(h))) masques.add(s * 8 + h); }));
        if (!modeles && m.getLayer('cimes3d')) m.setFilter('cimes3d', masques.size ? ['!', ['in', ['get', 'g'], ['literal', [...masques]]]] : null);
        if (ombres !== false && modeles) for (const [cle, k] of carres) { oterOmbre(cle); ombre(cle, k); }   // un arbre masqué ne laisse pas son ombre
        m.triggerRepaint();
      },
      // Vue large (le thème « Arbres ») : les arbres paraissent dès le zoom 14, sur plus de terrain ; le relevé est plus long.
      get zmin() { return zmin; }, elargir(oui) {
        if (oui === large) return; large = oui; zmin = oui ? 13.9 : ZMIN; plein = oui ? 14.3 : PLEIN; if (c.actif) { for (const [cle, k] of carres) { oterOmbre(cle); if (modeles) ombre(cle, k); } c.relever(); } m.triggerRepaint();
      },
      // Feuillage : 'ete' (toujours vert), 'jour' (la date du jour), 'printemps', 'automne', 'hiver'. Gardé sur l'appareil, pour toutes les cartes.
      get saison() { return saison; }, saisonner(s) { saison = s; try { localStorage.setItem('arbres:saison', s); } catch (e) { /* sans mémoire */ } for (const k of carres.values()) for (const a of k.arbres) delete a.dessin; aReposer = true; m.triggerRepaint(); },
      encadrer(oui) { cadre = oui; if (c.actif && m.getSource('cimes-zone')) dessiner(); },   // le contour des carrés relevés, dans le thème seulement
      async activer(oui, sans3d) {
        if (oui === c.actif) return;
        c.actif = oui;
        if (!oui) { tour++; for (const cle of carres.keys()) oterOmbre(cle); app.retirer('cimes3d', 'cimes-zone'); app.forcerSolNu(false); carres.clear(); c.arbres = []; c.message = ''; prevenir(); return; }
        app.forcerSolNu(true); if (!sans3d && !app.relief3d) app.mettre3d(true);   // les arbres se posent sur le sol nu, pas sur le couvert en volume
        prevenir();
        if (!modeles) { try { if (!window.Arbres3D) await S.charger('arbres3d.js'); if (webgl2()) modeles = await window.Arbres3D.charger(new URL('.', ICI).href, new URL(ICI).search); } catch (e) { console.warn('Modèles d\'arbres non chargés, silhouettes simples', e); } }
        if (c.actif) await c.relever();
      },
      // Le relevé : les carrés que la vue montre et qui manquent encore sont lus dans le LiDAR, deux à la fois ; les autres sont repris tels quels.
      async relever() {
        const moi = ++tour;
        if (m.getZoom() < zmin) { if (!c.arbres.length) c.message = 'Approche la carte (un quartier, un vallon) : les arbres se dresseront un par un.'; prevenir(); return; }
        const l = voulus(), file = l.filter(([i, j]) => { const k = carres.get(i + '/' + j); return (!k || k.incomplet) && !enCours.has(i + '/' + j); });
        for (const [i, j] of l) { const k = carres.get(i + '/' + j); if (k) k.vu = ++horloge; }
        if (!file.length) return;
        const dire = !c.discret; if (dire) app.occupe(true, 'Relevé des arbres…'); let   // d'office, le relevé se fait sans rien annoncer
          rates = 0, lus = 0; const total = file.length;
        const suivant = async () => {
          for (let q; moi === tour && c.actif && (q = file.shift());) {
            const cle = q[0] + '/' + q[1]; enCours.add(cle);
            try { const k = await lire(q[0], q[1]); if (!c.actif) return; k.vu = ++horloge; if (carres.has(cle)) oterOmbre(cle); carres.set(cle, k); lus++; if (dire && lus < total) app.occupe(true, `Relevé des arbres : ${lus} carrés sur ${total}…`); while (carres.size > GARDES + (large ? VUS_LARGE : 0)) { let vieux = null; for (const [n, x] of carres) if (!vieux || x.vu < carres.get(vieux).vu) vieux = n; oterOmbre(vieux); carres.delete(vieux); } dessiner(); c.message = c.arbres.length ? '' : 'Aucun arbre de plus de 3 m par ici.'; prevenir(); }
            catch (e) { rates++; console.warn('Relevé des arbres', e); } finally { enCours.delete(cle); }
          }
        };
        await Promise.all(large ? [suivant(), suivant(), suivant()] : [suivant(), suivant()]);
        if (moi !== tour) return; if (dire) app.occupe(false);
        if (rates && !lus && !c.arbres.length) { c.message = 'Le LiDAR ne répond pas pour l\'instant.'; prevenir(); }
      }
    };
    const prevenir = () => { for (const f of c.surChange) { try { f(c); } catch (e) { console.error(e); } } };
    // Suivi de la carte : à chaque arrêt, on relève les carrés qui manquent autour du centre.
    m.on('moveend', () => { if (!c.actif) return; clearTimeout(minuterie); minuterie = setTimeout(() => { if (c.actif) c.relever(); }, 500); });
    app._arbres = c; return c;
  }

  /* Une forêt de la BD Forêt, rangée dans les mêmes sortes que les arbres (null : lande, formation herbacée). */
  function sorteForet(p) {
    const e = nu(p.essence), t = nu(p.tfv); if (/lande|herbac/.test(t)) return null;
    if (/peupleraie/.test(t) || /peuplier/.test(e)) return 'peuplier';
    if (e && !/^n[cr]$/.test(e)) for (const [m, l] of ESSENCES) if (m.test(e)) return SORTES[SORTE[l('plaine')[0]]][0];
    return /^conifere/.test(e) ? 'coniferes' : /^feuillu/.test(e) ? 'feuillu' : 'mixte';
  }

  /* Le thème « Arbres ». Sur le fond gris, chaque arbre prend la couleur de sa sorte ; une rangée de vignettes montre les
     sortes présentes et leur part, et un toucher n'en garde qu'une (« que les pins »). Deux autres lectures : par hauteur, ou
     au naturel. De loin (zoom 11 à 14), avant les arbres, les forêts de l'IGN sont teintées dans les mêmes couleurs. */
  function cimes(opts) {
    opts = opts || {};
    let ctl = null, suivi = null, mode = 'sorte', fondAvant = null, bois = null, cleBois = null; const part = (n, t) => { const v = 100 * n / t; return v < 1 ? 'moins de 1 %' : Math.round(v) + ' %'; };
    const deLoin = app => app.map.getZoom() < ctl.zmin;
    // Ce que la carte montre en ce moment, compté : [[sorte, nombre ou surface]…], du plus présent au moins présent.
    function compter(app) {
      const n = new Map(); if (deLoin(app)) { if (bois) for (const f of bois.features) n.set(f.properties.s, (n.get(f.properties.s) || 0) + f.properties.ha); } else for (const a of ctl.arbres) { const f = SORTES[SORTE[a.type]][0]; n.set(f, (n.get(f) || 0) + 1); }
      return [...n].sort((a, b) => b[1] - a[1]);
    }
    function decrire(app, c) {
      const etat = c.querySelector('.etat'), leg = c.querySelector('.legende'), rang = c.querySelector('.essences'), loin = deLoin(app), arbres = ctl.arbres, choix = ctl.choix, l = compter(app), total = l.reduce((s, x) => s + x[1], 0);
      if (choix.sorte && total && !l.some(x => x[0] === choix.sorte)) l.push([choix.sorte, 0]);   // la sorte choisie reste à l'écran, même absente d'ici
      const nom = k => SORTES[RANG(k)][1], coul = k => SORTES[RANG(k)][2];
      const html = l.length ? `<button data-e="" aria-pressed="${!choix.sorte}"><i class="es-v tous"></i><span>Tous</span></button>` + l.map(([k, n]) => `<button data-e="${k}" aria-pressed="${choix.sorte === k}"><i class="es-v"${RANG(k) < 15 ? ` style="background-image:url('${new URL('arbres-vignettes.webp', ICI).href}');background-position:-${RANG(k) * 48}px 0"` : ''}></i><span><b style="background:${coul(k)}"></b>${nom(k)}</span><small>${n ? part(n, total) : 'aucun ici'}</small></button>`).join('') : '';
      if (rang.dataset.h !== html) { rang.dataset.h = html; rang.innerHTML = html; }
      if (loin) {
        etat.innerHTML = !bois ? (app.map.getZoom() < 11 ? 'Approche la carte : les forêts d\'abord, puis les arbres un par un.' : 'Lecture des forêts…') : !total ? 'Pas de forêt décrite dans cette vue. Approche pour voir les arbres un par un.' : (choix.sorte ? `<span class="fort">${nom(choix.sorte)}</span> : ${part((l.find(x => x[0] === choix.sorte) || [0, 0])[1], total)} des forêts de la vue.` : `Les forêts de la vue : surtout <span class="fort">${nom(l[0][0]).toLowerCase()}</span> (${part(l[0][1], total)}).`) + ' Approche pour voir les arbres un par un.';
        app.legende(c, l.filter(x => x[1]).map(([k]) => ({ cle: k, couleur: coul(k), texte: nom(k) })), () => { choix.sorte = null; appliquer(app, c); }, choix.sans); return;
      }
      if (!arbres.length) { etat.textContent = ctl.message || (ctl.actif ? 'Relevé des arbres…' : 'Arbres retirés.'); leg.innerHTML = ''; return; }
      const vus = arbres.filter(ctl.montre), haut = vus.reduce((x, y) => !x || y.h > x.h ? y : x, null), hs = vus.map(a => a.h).sort((x, y) => x - y), sus = vus.filter(a => a.su === 'foret').length;
      etat.innerHTML = !vus.length ? `Aucun arbre de cette sorte parmi les <span class="fort">${arbres.length.toLocaleString('fr-FR')}</span> relevés ici.`
        : `<span class="fort">${choix.sorte ? nom(choix.sorte) + ' : ' : ''}${vus.length.toLocaleString('fr-FR')} arbre${vus.length > 1 ? 's' : ''}</span>${vus.length < arbres.length ? ` sur ${arbres.length.toLocaleString('fr-FR')}` : ''}, jusqu'à <span class="fort">${Math.round(haut.h)} m</span>. Un sur deux dépasse ${Math.round(hs[hs.length >> 1])} m ; la plus haute cime est à ${Math.round(haut.sol + haut.h)} m d'altitude. <small class="sortes">Sorte donnée par la carte des forêts de l'IGN pour ${part(sus, vus.length)} d'entre eux ; supposée pour les autres.</small>`;
      if (mode === 'hauteur') { const compte = CLASSES.map(() => 0); arbres.forEach(a => { if (!choix.sorte || SORTES[SORTE[a.type]][0] === choix.sorte) compte[classe(a.h)]++; }); app.legende(c, CLASSES.map((k, j) => ({ cle: j, couleur: k[1], texte: `${k[2]} · ${compte[j]}` })).filter((it, j) => compte[it.cle]), () => appliquer(app, c), choix.hauteurs); }
      else if (mode === 'sorte') app.legende(c, l.filter(x => x[1]).map(([k]) => ({ cle: k, couleur: coul(k), texte: nom(k) })), () => { choix.sorte = null; appliquer(app, c); }, choix.sans);
      else { leg.innerHTML = ''; leg.classList.remove('active'); }
    }
    function appliquer(app, c) { ctl.filtrer(); teinterBois(app); decrire(app, c); }
    // Les forêts vues de loin : une lecture par vue, du zoom 11 à l'apparition des arbres, en fondu avec eux.
    function teinterBois(app) {
      const m = app.map, { sorte, sans } = ctl.choix; if (!m.getLayer('cimes-forets')) return;
      const f = sorte ? ['==', ['get', 's'], sorte] : ['!', ['in', ['get', 's'], ['literal', [...sans]]]]; m.setFilter('cimes-forets', f); m.setFilter('cimes-forets-bord', f);
    }
    async function lireBois(app, q) {
      const m = app.map, z = m.getZoom(); if (z < 11 || z > ctl.zmin + 0.6 || m.getCenter().lat < 0) return;
      const b = app.emprise(0.05), k = b.map(v => v.toFixed(3)).join(); if (k === cleBois) return; cleBois = k; app.occupe(true, 'Lecture des forêts…');
      try {
        const l = await wfs('LANDCOVER.FORESTINVENTORY.V2:formation_vegetale', 'essence,tfv,geom', b, 4000); if (app.active !== q || k !== cleBois) return;
        const ky = 110.54, kx = 111.32 * Math.cos(m.getCenter().lat * Math.PI / 180), aire = a => { let s = 0; for (let i = 1; i < a.length; i++) s += a[i - 1][0] * a[i][1] - a[i][0] * a[i - 1][1]; return Math.abs(s) / 2 * kx * ky * 100; };
        bois = { type: 'FeatureCollection', features: l.map(f => { const s = sorteForet(f.properties), g = f.geometry; if (!s || !g) return null; const ha = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).reduce((t, p) => t + p.reduce((u, a, i) => u + (i ? -1 : 1) * aire(a), 0), 0); return { type: 'Feature', properties: { s, ha: +ha.toFixed(2), tfv: f.properties.tfv || '' }, geometry: g }; }).filter(Boolean) };
        if (m.getSource('cimes-forets')) m.getSource('cimes-forets').setData(bois);
        else {
          const op = v => ['interpolate', ['linear'], ['zoom'], ctl.zmin, v, ctl.zmin + 0.6, 0], couleur = ['match', ['get', 's'], ...SORTES.flatMap(f => [f[0], f[2]]), '#7f9a86'];
          m.addSource('cimes-forets', { type: 'geojson', data: bois, attribution: 'BD Forêt, IGN' });
          m.addLayer({ id: 'cimes-forets', type: 'fill', source: 'cimes-forets', paint: { 'fill-color': couleur, 'fill-opacity': op(0.62) } }, 'analyses'); m.addLayer({ id: 'cimes-forets-bord', type: 'line', source: 'cimes-forets', paint: { 'line-color': couleur, 'line-width': 0.8, 'line-opacity': op(0.9) } }, 'analyses');
        }
        teinterBois(app);
      } catch (e) { cleBois = null; console.warn('Forêts', e); } finally { if (k === cleBois || !cleBois) app.occupe(false); }
    }
    const q = Object.assign(opts.dans || {}, {
      theme: opts.theme || 'Arbres', libelle: opts.libelle || 'Quels arbres, et de quelle hauteur ?',
      schema: `<svg viewBox="0 0 320 130" role="img" aria-label="La hauteur d'un arbre est l'écart entre la surface relevée par le laser et le sol nu">
        <path d="M0 112 C60 104 110 110 170 100 S270 92 320 96 L320 130 L0 130Z" fill="currentColor" opacity="0.18"/>
        <path d="M0 112 C60 104 110 110 170 100 S270 92 320 96" fill="none" stroke="#b8963e" stroke-width="1.8"/>
        <path d="M0 112 C20 104 34 60 62 58 S92 96 112 104 C128 96 138 36 170 34 S206 88 224 96 C240 90 250 70 268 70 S300 92 320 96" fill="none" stroke="#7fb069" stroke-width="1.8" stroke-dasharray="5 3"/>
        <g fill="#4c7a48"><path d="M62 60 l-13 26 h26z"/><path d="M170 36 l-17 34 h34z"/><path d="M268 72 l-9 16 h18z"/></g>
        <g stroke="#6b5744" stroke-width="2.5"><path d="M62 86v22M170 70v30M268 88v6"/></g>
        <path d="M170 34 V100" stroke="#e63946" stroke-width="1.4"/><path d="M165 34h10M165 100h10" stroke="#e63946" stroke-width="1.4"/>
        <text x="180" y="62" style="fill:#e63946">hauteur</text><text x="6" y="50" style="fill:#7fb069">surface (laser)</text><text x="6" y="126" style="fill:#b8963e">sol nu</text></svg>`,
      aide: 'La couleur dit la sorte d\'arbre, et la rangée de vignettes la part de chacune ; touche une vignette pour ne garder que cette sorte, une couleur de la légende pour la masquer. « Par hauteur » colore selon la taille, « Au naturel » rend leur feuillage aux arbres. De loin, la carte montre les forêts décrites par l\'IGN (BD Forêt) ; en approchant, elle lit la hauteur de végétation du LiDAR HD : chaque sommet est pris pour une cime, et dressé en arbre à la hauteur et à la largeur mesurées. La sorte suit l\'essence de la forêt quand l\'IGN la décrit ; ailleurs (jardins, haies, rues), elle est choisie d\'après la forme de l\'arbre, la photo infrarouge (conifère ou feuillu, juste environ trois fois sur quatre) et les arbres courants du pays : c\'est une supposition, pas un inventaire. Dans une forêt serrée, plusieurs arbres peuvent n\'en faire qu\'un, et un grand houppier en donner deux ; les bâtiments de la BD TOPO et ce qui n\'est pas vert sur la photo sont écartés, mais un pylône ou un rocher pris dans la végétation peut encore passer pour un arbre. Le relevé a quelques années : un arbre a pu pousser ou tomber. Pour un vol, garder une marge.',
      async ouvrir(app) {
        ctl = couche(app); ctl.discret = false; fondAvant = app.fond === 'gris' ? null : app.fond; if (fondAvant) app.mettreFond('gris');   // les couleurs se lisent sur le gris ; le fond d'avant revient à la fermeture
        ctl.choix.sorte = null; ctl.choix.sans.clear(); ctl.choix.hauteurs.clear(); ctl.mode = mode; ctl.teinter(); bois = null; cleBois = null;
        const saisons = app.saisonsArbres && app.saisonsArbres();
        const c = app.repondre(q.libelle, `<p class="etat">Relevé des arbres…</p><div class="legende"></div><div class="vignettes essences"></div>
          <div class="puces modes">${[['sorte', 'Par sorte'], ['hauteur', 'Par hauteur'], ['naturel', 'Au naturel']].map(([k, n]) => `<button data-v="${k}" aria-pressed="${mode === k}">${n}</button>`).join('')}</div>${saisons ? `<div class="saisons" role="group" aria-label="Feuillage des arbres">${saisons.map(([k, n, coul]) => `<button data-s="${k}" aria-pressed="${ctl.saison === k}"><i style="background:${coul}"></i>${n}</button>`).join('')}</div>` : ''}
          <p class="petit">Arbres repérés dans le LiDAR HD de l'IGN, par carrés de ${COTE} m ; le relevé suit la carte et prend quelques secondes. Touche un arbre pour sa hauteur et sa sorte. Hors forêt, la sorte est supposée.</p>`);
        const saison = c.querySelector('.saisons'), majSaison = () => { if (saison) saison.hidden = mode !== 'naturel'; }; majSaison();
        c.querySelector('.modes').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; mode = ctl.mode = b.dataset.v; c.querySelectorAll('.modes button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); if (mode !== 'hauteur') ctl.choix.hauteurs.clear(); majSaison(); ctl.teinter(); appliquer(app, c); };
        c.querySelector('.essences').onclick = e => { const b = e.target.closest('button[data-e]'); if (!b) return; ctl.choix.sorte = b.dataset.e && ctl.choix.sorte !== b.dataset.e ? b.dataset.e : null; ctl.choix.sans.clear(); app.sansBulle(); appliquer(app, c); };
        c.querySelectorAll('.saisons button').forEach(b => { b.onclick = () => { ctl.saisonner(b.dataset.s); c.querySelectorAll('.saisons button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }; });
        suivi = () => { if (app.active === q) decrire(app, c); }; ctl.surChange.push(suivi);
        const suivre = async () => { decrire(app, c); await lireBois(app, q); if (app.active === q) decrire(app, c); };
        ctl.elargir(true); ctl.voiler(0.96); ctl.encadrer(true); app.suivre(q, suivre);
        if (app.map.getZoom() < 14.5) app.map.easeTo({ zoom: 14.7, pitch: Math.max(app.map.getPitch(), 50), duration: 1100 });
        decrire(app, c); if (!ctl.actif) await ctl.activer(true);
      },
      toucher(app, ll) {
        if (deLoin(app)) {
          const f = app.map.getLayer('cimes-forets') && app.map.queryRenderedFeatures(app.map.project(ll), { layers: ['cimes-forets'] })[0]; if (!f) { app.sansBulle(); return; }
          app.bulle(ll, `<span class="fort">${SORTES[RANG(f.properties.s)][1]}</span><small>${app.propre(f.properties.tfv)}</small>`); return;
        }
        const parPoint = 78271.5 * Math.cos(ll.lat * Math.PI / 180) / Math.pow(2, app.map.getZoom());   // au plus près du doigt : 9 m, ou une douzaine de points d'écran vu de plus loin
        let mieux = null, dmin = Math.max(9, 12 * parPoint); for (const a of ctl.arbres) { if (!ctl.montre(a)) continue; const d = app.distKm([a.lon, a.lat], [ll.lng, ll.lat]) * 1000; if (d < dmin) { dmin = d; mieux = a; } }
        if (!mieux) { app.sansBulle(); return; }
        const x = ctl.modele(mieux);
        app.bulle({ lng: mieux.lon, lat: mieux.lat }, `<span class="fort">${mieux.h.toFixed(1).replace('.', ',')} m</span> de haut, houppier de ${Math.round(2 * mieux.r)} m${x ? `<small>${x.nom[0].toUpperCase() + x.nom.slice(1)} : ${x.su}</small>` : ''}<small>cime à ${Math.round(mieux.sol + mieux.h)} m d'altitude, sol à ${Math.round(mieux.sol)} m</small>`);
      },
      // Plein écran : les vignettes des sortes, la lecture choisie, la saison (au naturel) ; la légende est en haut.
      plein() { return { rangees: ['.essences', '.modes', '.saisons:not([hidden])'] }; },
      // À la fermeture, tout revient : le fond d'avant, le vert des arbres, leur portée ordinaire ; ils restent si le fond les montre d'office ou si on les a demandés (socle.js, veillerArbres).
      fermer(app) {
        if (!ctl) return; if (suivi) ctl.surChange.splice(ctl.surChange.indexOf(suivi), 1); suivi = null; ctl.discret = true; app.retirer('cimes-forets-bord', 'cimes-forets'); bois = null; cleBois = null; app.occupe(false);
        ctl.choix.sorte = null; ctl.choix.sans.clear(); ctl.choix.hauteurs.clear(); ctl.mode = 'naturel'; ctl.teinter(); ctl.filtrer(); ctl.elargir(false); ctl.encadrer(false); ctl.voiler();
        if (fondAvant && app.fond === 'gris') app.mettreFond(fondAvant); fondAvant = null;
      }
    });
    return q;
  }
  S.arbres = { cimes, couche, reperer, masquer };

})();
