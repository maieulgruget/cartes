/* Plongée : un secteur de côte vu par-dessous. Le relief terre-mer préparé par relais/plongee_fonds.py (Litto3D au
   mètre, HOMONIM au large, RGE ALTI à terre) devient le relief 3D de la carte ; le fond « vidé » (sédiment, ombrage)
   est posé dessus, et l'eau est une teinte calculée par la carte graphique selon l'épaisseur d'eau : baisser la mer ne
   recharge rien, on change seulement la règle de couleur.
   Le module est transposable : il ne connaît que le dossier de données qu'on lui donne (relief/, fond/, fonds.json,
   habitats.json, herbiers.json s'il existe), produit pour n'importe quelle emprise par le même script.

   Socle.plongee.installer(app, { donnees: '../plongee/', fuseau, centreMeteo: [lon, lat] }) → { themes… } */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180;
  const fr = (v, n) => (n == null ? String(v) : v.toFixed(n)).replace('.', ',');
  const m = p => p < 10 ? fr(Math.round(p * 10) / 10) + ' m' : Math.round(p) + ' m';
  const el = (balise, attrs, html) => { const n = document.createElement(balise); if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]); if (html != null) n.innerHTML = html; return n; };
  const propre = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const garde = { lire(c, d) { try { const v = JSON.parse(localStorage.getItem(c)); return v == null ? d : v; } catch (e) { return d; } }, ecrire(c, v) { try { localStorage.setItem(c, JSON.stringify(v)); } catch (e) { } } };
  const R = 20037508.342789244;
  const tuileDe = (lon, lat, z) => { const n = 1 << z; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n]; };
  const casse = s => String(s).toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m0, a, b) => a + b.toUpperCase()).replace(/\b(Ii|Iii|Iv)\b/g, x => x.toUpperCase());
  const distM = (a, b) => { const dx = (a[0] - b[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), dy = a[1] - b[1]; return Math.hypot(dx, dy) * 111200; };

  // ---------- Relief : tuiles du secteur, relief mondial autour ----------
  let D = null;   // données du secteur
  const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
  function dansIndex(z, x, y) { const t = D.index.tuiles[z]; return !!t && x >= t[0] && x <= t[1] && y >= t[2] && y <= t[3]; }
  /* Hors du secteur : le relief mondial (tuiles « terrarium » de 256 points). Une seule tuile mondiale, au zoom 12 au
     plus (et, quand la carte le demande, celle du zoom 10 pour la mer : c'est à ces zooms que ce relief porte les fonds
     marins, et la mer garde alors sa teinte au-delà du secteur), sert toutes les tuiles de la carte qu'elle recouvre : elle est décodée une fois, puis relue en douceur pour
     chaque tuile de 512 points demandée. Loin du secteur le détail n'apporte rien, et l'horizon d'une vue inclinée ne
     coûte plus qu'une poignée de requêtes. */
  const cacheMonde = new Map();
  function mondeDecode(z, x, y) {
    const cle = z + '/' + x + '/' + y;
    if (!cacheMonde.has(cle)) {
      cacheMonde.set(cle, (async () => {
        const r = await fetch(`${TERRARIUM}${z}/${x}/${y}.png`); if (!r.ok) return null;
        const c = document.createElement('canvas'); c.width = c.height = 256; const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0);
        const d = ctx.getImageData(0, 0, 256, 256).data, a = new Float32Array(65536);
        for (let k = 0; k < 65536; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768;
        return a;
      })().catch(() => null));
      if (cacheMonde.size > 24) cacheMonde.delete(cacheMonde.keys().next().value);
    }
    return cacheMonde.get(cle);
  }
  // Lecture adoucie d'une tuile mondiale de zoom zz pour la tuile (z, x, y) : renvoie une fonction (i, j) -> altitude.
  async function lecteurMonde(zz, z, x, y) {
    const f = 1 << (z - zz), a = await mondeDecode(zz, Math.floor(x / f), Math.floor(y / f));
    if (!a) return null;
    const ox = (x % f) * 256 / f, oy = (y % f) * 256 / f, pas = 256 / f / 512;
    return (i, j) => {
      const sy = Math.min(254.999, Math.max(0, oy + (j + 0.5) * pas - 0.5)), j0 = sy | 0, v = sy - j0;
      const sx = Math.min(254.999, Math.max(0, ox + (i + 0.5) * pas - 0.5)), i0 = sx | 0, u = sx - i0, k = j0 * 256 + i0;
      return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + 256] * (1 - u) + a[k + 257] * u) * v;
    };
  }
  async function monde512(z, x, y) {
    // Dans une mer à marée (zMonde 10), la mer vient du petit zoom, qui porte les fonds ; la terre garde le zoom 12.
    const fin = await lecteurMonde(Math.min(z, 12), z, x, y), gros = D.zMonde < 12 && z > D.zMonde ? await lecteurMonde(D.zMonde, z, x, y) : null;
    const c = document.createElement('canvas'); c.width = c.height = 512; const ctx = c.getContext('2d'), im = ctx.createImageData(512, 512), d = im.data;
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      let alt = fin ? fin(i, j) : 0;
      if (gros && alt === 0) alt = Math.min(0, gros(i, j));
      const t = alt + 32768, q = 4 * (j * 512 + i); d[q] = Math.floor(t / 256); d[q + 1] = Math.floor(t) % 256; d[q + 2] = Math.floor((t - Math.floor(t)) * 256); d[q + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    return (await new Promise(res => c.toBlob(res, 'image/png'))).arrayBuffer();
  }
  // Le relief 3D et la teinte de l'eau demandent les mêmes tuiles : chacune n'est préparée qu'une fois.
  let ISO_ECHELLE = true;   // filtre des isobathes selon l'échelle, fixé à l'installation
  const cacheRelief = new Map();
  function brancher() {
    if (brancher.fait) return; brancher.fait = true;
    maplibregl.addProtocol('plongee', async (params) => {
      const cle = params.url;
      if (!cacheRelief.has(cle)) {
        const [z, x, y] = cle.replace('plongee://', '').split('/').map(Number);
        cacheRelief.set(cle, (async () => {
          if (dansIndex(z, x, y)) { const r = await fetch(`${D.racine}relief/${z}/${x}/${y}.png`); if (r.ok) return r.arrayBuffer(); }
          if (z > ZT() && dansIndex(ZT(), x >> (z - ZT()), y >> (z - ZT()))) { const b = await fine512(z, x, y); if (b) return b; }
          return monde512(z, x, y);
        })());
        if (cacheRelief.size > 120) cacheRelief.delete(cacheRelief.keys().next().value);
      }
      return { data: (await cacheRelief.get(cle)).slice(0) };
    });
  }
  /* ---------- Le fond vu de près ----------
     L'image du fond s'arrête au zoom des tuiles (3,5 m par point à Antibes, 6 m en baie de Saint-Brieuc). Au-delà, la
     carte l'étirait : des aplats flous aux bords en marches d'escalier. Les tuiles plus fines sont maintenant calculées
     dans la page à partir de la dernière tuile réelle :
       - elle est relue en douceur, et ses limites (sable, herbier, roche) sont un peu bousculées par un bruit lent, pour
         qu'un bord naturel ne soit plus une droite floue ;
       - un grain lui est ajouté, qui dépend de ce que l'image montre : rides et piqueté sur le sable (clair), touffes
         serrées sur l'herbier (vert), marbrures plus dures sur la roche (sombre).
     Ce grain est un habillage, pas une mesure : il ne montre rien que le relevé ne sache. Il est le même d'une tuile à
     l'autre (il ne dépend que de la position sur la Terre), et s'efface en dézoomant. */
  const cacheFond = new Map(), cacheFondSrc = new Map(); let fileFond = Promise.resolve();
  const dansFond = (z, x, y) => { const t = D.indexFond && D.indexFond.tuiles[z]; return !!t && x >= t[0] && x <= t[1] && y >= t[2] && y <= t[3]; };
  // Bruit de valeur, continu, entre 0 et 1 : le même en un point donné quelle que soit la tuile qui le demande.
  const alea = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const bruit = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (alea(i, j) * (1 - a) + alea(i + 1, j) * a) * (1 - b) + (alea(i, j + 1) * (1 - a) + alea(i + 1, j + 1) * a) * b; };
  function tuileFond(x, y) {
    const cle = x + '/' + y;
    if (!cacheFondSrc.has(cle)) {
      cacheFondSrc.set(cle, (async () => {
        const r = await fetch(`${D.racine}fond/${ZT()}/${x}/${y}.webp`); if (!r.ok) return null;
        const c = document.createElement('canvas'); c.width = c.height = 512; const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0);
        return ctx.getImageData(0, 0, 512, 512).data;
      })().catch(() => null));
      if (cacheFondSrc.size > 16) cacheFondSrc.delete(cacheFondSrc.keys().next().value);
    }
    return cacheFondSrc.get(cle);
  }
  async function fondFin(z, x, y) {
    const dz = z - ZT(), n = 1 << dz, src = await tuileFond(x >> dz, y >> dz); if (!src) return null;
    const im = new ImageData(512, 512), d = im.data;
    const x0 = (x & (n - 1)) * 512 / n, y0 = (y & (n - 1)) * 512 / n, pas = 1 / n;
    // Position en points du zoom 18 (une vingtaine de centimètres) : l'unité du grain.
    const k18 = Math.pow(2, 18 - z), gx = x * 512 * k18, gy = y * 512 * k18, force = Math.min(1, 0.35 + 0.22 * dz);
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      const wx = gx + i * k18, wy = gy + j * k18;
      // Bords bousculés : on lit la tuile un peu à côté, d'un écart lent (une quinzaine de mètres) et d'un écart court.
      const ex = (bruit(wx / 70, wy / 70) - 0.5) * 2.2 + (bruit(wx / 17 + 31, wy / 17) - 0.5) * 0.9, ey = (bruit(wx / 70 + 57, wy / 70 + 13) - 0.5) * 2.2 + (bruit(wx / 17, wy / 17 + 91) - 0.5) * 0.9;
      const sx = Math.min(510.999, Math.max(0, x0 + (i + 0.5) * pas - 0.5 + ex)), sy = Math.min(510.999, Math.max(0, y0 + (j + 0.5) * pas - 0.5 + ey));
      const a = sx | 0, b = sy | 0, u = sx - a, v = sy - b, p = 4 * (b * 512 + a), w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
      let r = src[p] * w00 + src[p + 4] * w10 + src[p + 2048] * w01 + src[p + 2052] * w11, g = src[p + 1] * w00 + src[p + 5] * w10 + src[p + 2049] * w01 + src[p + 2053] * w11, bl = src[p + 2] * w00 + src[p + 6] * w10 + src[p + 2050] * w01 + src[p + 2054] * w11;
      const al = src[p + 3] * w00 + src[p + 7] * w10 + src[p + 2051] * w01 + src[p + 2055] * w11;
      // Ce que l'image montre ici : herbier (vert), roche (sombre), sinon sédiment.
      const lum = (r + g + bl) / 3, vert = Math.max(0, Math.min(1, (g - (r + bl) / 2 - 8) / 14)), roche = (1 - vert) * Math.max(0, Math.min(1, (78 - lum) / 30)), sable = 1 - vert - roche;
      const fin = bruit(wx / 2.3, wy / 2.3) - 0.5, moyen = bruit(wx / 9, wy / 9) - 0.5, large = bruit(wx / 38, wy / 38) - 0.5;
      // Sable : rides parallèles, dont l'orientation et le pas tournent lentement, et un piqueté fin.
      const cap = large * 2.2 + 0.6, rides = Math.sin((wx * Math.cos(cap) + wy * Math.sin(cap)) / 3.1 + moyen * 5) * (0.5 + moyen);
      // Herbier : touffes serrées, plus contrastées. Roche : marbrures dures (le pli du bruit).
      const touffes = (bruit(wx / 3.4, wy / 6.5) - 0.5) * 1.5 + fin * 0.8, marbre = (Math.abs(moyen) * 2 - 0.5) * 1.3 + fin * 0.9;
      const t = 1 + force * (sable * (0.05 * rides + 0.07 * fin + 0.06 * large) + vert * (0.22 * touffes + 0.08 * large) + roche * (0.2 * marbre + 0.1 * large));
      const q = 4 * (j * 512 + i); d[q] = Math.max(0, Math.min(255, r * t)); d[q + 1] = Math.max(0, Math.min(255, g * t)); d[q + 2] = Math.max(0, Math.min(255, bl * t)); d[q + 3] = al;
    }
    return im;   // rendue telle quelle à la carte : l'encoder en image attendait un temps mort que l'animation ne laisse pas
  }
  function brancherFond() {
    if (brancherFond.fait) return; brancherFond.fait = true;
    maplibregl.addProtocol('plfond', async (params) => {
      const cle = params.url, [z, x, y] = cle.replace('plfond://', '').split('/').map(Number);
      if (z <= ZT()) { if (!dansFond(z, x, y)) throw new Error('hors du secteur'); const r = await fetch(`${D.racine}fond/${z}/${x}/${y}.webp`); if (!r.ok) throw new Error('tuile absente'); return { data: await r.arrayBuffer() }; }
      if (!dansFond(ZT(), x >> (z - ZT()), y >> (z - ZT()))) throw new Error('hors du secteur');
      // Une tuile à la fois, en laissant la main entre deux : le calcul (un dixième de seconde environ) ne fige pas la carte.
      if (!cacheFond.has(cle)) { const p = fileFond.then(() => new Promise(r => setTimeout(r, 0))).then(() => fondFin(z, x, y)).catch(() => null); fileFond = p; cacheFond.set(cle, p); if (cacheFond.size > 28) cacheFond.delete(cacheFond.keys().next().value); }
      const im = await cacheFond.get(cle); if (!im) throw new Error('tuile absente');
      return { data: await createImageBitmap(im) };
    });
  }
  // Zoom le plus fin des tuiles du secteur (14 à Antibes : 3,5 m ; 13 en baie de Saint-Brieuc : 6 m).
  const ZT = () => D.zt;
  // Altitudes d'une tuile du secteur à son zoom le plus fin (512 × 512), décodées une fois et gardées un moment.
  const cacheAlti = new Map();
  function tuileAlti(x, y) {
    const cle = x + '/' + y;
    if (!cacheAlti.has(cle)) {
      cacheAlti.set(cle, (async () => {
        if (!dansIndex(ZT(), x, y)) return null;
        const r = await fetch(`${D.racine}relief/${ZT()}/${x}/${y}.png`); if (!r.ok) return null;
        const c = document.createElement('canvas'); c.width = c.height = 512; const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0);
        const d = ctx.getImageData(0, 0, 512, 512).data, a = new Float32Array(512 * 512);
        for (let k = 0; k < a.length; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768;
        return a;
      })().catch(() => null));
      if (cacheAlti.size > 30) cacheAlti.delete(cacheAlti.keys().next().value);
    }
    return cacheAlti.get(cle);
  }
  // Altitude d'un point (m, zéro des cartes terrestres), lue dans les tuiles du secteur. NaN hors secteur.
  async function altitudeAbs(lon, lat) {
    const [fx, fy] = tuileDe(lon, lat, ZT()), x = Math.floor(fx), y = Math.floor(fy), a = await tuileAlti(x, y); if (!a) return NaN;
    const px = Math.min(510.999, Math.max(0, (fx - x) * 512 - 0.5)), py = Math.min(510.999, Math.max(0, (fy - y) * 512 - 0.5)), i = px | 0, j = py | 0, u = px - i, v = py - j, k = j * 512 + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + 512] * (1 - u) + a[k + 513] * u) * v;
  }
  /* Niveau de la mer à l'instant considéré (altitude). Zéro en Méditerranée ; en Manche, la marée du moment. Tout le
     module raisonne par rapport à lui : « altitude » rend la hauteur au-dessus de la mer (négative sous l'eau), si bien
     qu'une profondeur est toujours une hauteur d'eau à cet instant. */
  let MER = 0;
  const altitude = async (lon, lat) => (await altitudeAbs(lon, lat)) - MER;
  // Tuile demandée plus fine que celles du secteur : relue dans la tuile du secteur qui la contient, puis recodée.
  async function fine512(z, x, y) {
    const f = 1 << (z - ZT()), a = await tuileAlti(Math.floor(x / f), Math.floor(y / f)); if (!a) return null;
    const c = document.createElement('canvas'); c.width = c.height = 512; const ctx = c.getContext('2d'), im = ctx.createImageData(512, 512), d = im.data;
    const ox = (x % f) * 512 / f, oy = (y % f) * 512 / f, pas = 1 / f;
    for (let j = 0; j < 512; j++) {
      const sy = Math.min(510.999, Math.max(0, oy + (j + 0.5) * pas - 0.5)), j0 = sy | 0, v = sy - j0;
      for (let i = 0; i < 512; i++) {
        const sx = Math.min(510.999, Math.max(0, ox + (i + 0.5) * pas - 0.5)), i0 = sx | 0, u = sx - i0, k = j0 * 512 + i0;
        const t = (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + 512] * (1 - u) + a[k + 513] * u) * v + 32768, q = 4 * (j * 512 + i);
        d[q] = Math.floor(t / 256); d[q + 1] = Math.floor(t) % 256; d[q + 2] = Math.floor((t - Math.floor(t)) * 256); d[q + 3] = 255;
      }
    }
    ctx.putImageData(im, 0, 0);
    return (await new Promise(res => c.toBlob(res, 'image/png'))).arrayBuffer();
  }
  const dansSecteur = (lon, lat) => { const e = D.index.emprise; return lon > e[0] && lon < e[2] && lat > e[1] && lat < e[3]; };
  const dansLidar = (lon, lat) => D.lidar.some(pg => dansPoly(pg, lon, lat));
  function dansAnneau(r, x, y) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function dansPoly(g, x, y) { const ps = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; return ps.some(p => dansAnneau(p[0], x, y) && !p.slice(1).some(t => dansAnneau(t, x, y))); }
  const NOMS_MILIEU = { roche: 'Roche', sable: 'Sable', vase: 'Vase', herbier: 'Herbier', matte: 'Matte morte' };
  const HERBIER = { herbier: { m: 'herbier', t: 'Herbier de posidonie' }, matte: { m: 'matte', t: 'Matte morte de posidonie' } };
  // Herbier vivant ou matte morte au point, s'il y en a (polygones triés par boîte englobante : la recherche reste brève).
  function herbierEn(lon, lat) {
    for (const h of D.herb || []) if (lon >= h.b[0] && lon <= h.b[2] && lat >= h.b[1] && lat <= h.b[3] && dansAnneau(h.p[0], lon, lat) && !h.p.slice(1).some(t => dansAnneau(t, lon, lat))) return HERBIER[h.k];
    return null;
  }
  // Ce qu'il y a au fond : l'herbier (cartographié finement) l'emporte sur le sédiment (carte au 1/50 000).
  function natureEn(lon, lat) {
    const h = herbierEn(lon, lat); if (h) return h;
    let res = null;
    for (const f of D.natures) if (dansPoly(f.geometry, lon, lat)) { if (!res || f.properties.m === 'roche') res = f.properties; }
    return res;
  }

  // ---------- L'eau : une règle de couleur sur le relief ----------
  // Teinte de l'eau selon son épaisseur (m) : transparente sur le bord, turquoise, puis bleu de plus en plus dense.
  const EAU = [[0, 124, 220, 216, 0], [1.2, 108, 214, 214, 0.14], [4, 74, 192, 208, 0.32], [10, 46, 150, 194, 0.5], [20, 32, 112, 170, 0.66], [35, 23, 80, 138, 0.78], [60, 15, 54, 104, 0.87], [120, 11, 35, 73, 0.92], [400, 8, 22, 50, 0.95]];
  const rgba = (c, a) => `rgba(${c[1]},${c[2]},${c[3]},${a == null ? c[4] : a})`;
  // Règle de couleur de l'eau pour un niveau de la mer N (0 ou négatif) : écume au bord, puis l'eau sous ce niveau.
  function regleEau(N, clarte) {
    const k = clarte || 1, st = [];
    for (let i = EAU.length - 1; i >= 1; i--) st.push(N - EAU[i][0] * k, rgba(EAU[i]));
    st.push(N - 0.9, rgba(EAU[1], 0.12), N - 0.4, 'rgba(236,248,250,0.62)', N - 0.05, 'rgba(236,248,250,0.62)', N, 'rgba(236,248,250,0)', 9000, 'rgba(236,248,250,0)');
    return ['interpolate', ['linear'], ['elevation'], -12000, rgba(EAU[EAU.length - 1]), ...st];
  }
  // Une mer unie, sans le fond : pour les thèmes qui posent leurs propres couleurs sur l'eau.
  const regleUnie = M => ['interpolate', ['linear'], ['elevation'], -12000, 'rgb(208,224,232)', M - 0.4, 'rgb(208,224,232)', M - 0.05, 'rgb(236,244,247)', M, 'rgba(236,244,247,0)', 9000, 'rgba(236,244,247,0)'];
  // Une règle écrite pour une mer à zéro, décalée au niveau M : seuls les repères d'altitude bougent.
  const decaler = (r, M) => M ? r.map((v, i) => i >= 3 && (i - 3) % 2 === 0 ? v + M : v) : r;
  // Teinte de l'eau pour une épaisseur h, par interpolation entre les repères.
  function eauA(h) {
    for (let i = 1; i < EAU.length; i++) if (h <= EAU[i][0]) { const a = EAU[i - 1], b = EAU[i], t = (h - a[0]) / (b[0] - a[0]), v = k => a[k] + t * (b[k] - a[k]); return `rgba(${Math.round(v(1))},${Math.round(v(2))},${Math.round(v(3))},${v(4).toFixed(3)})`; }
    return rgba(EAU[EAU.length - 1]);
  }
  // L'eau à son niveau, avec une ligne d'or le long de la profondeur L.
  function regleLigne(L) {
    const st = [[-12000, rgba(EAU[EAU.length - 1])]];
    for (let i = EAU.length - 1; i >= 1; i--) if (EAU[i][0] > L + 1.6) st.push([-EAU[i][0], rgba(EAU[i])]);
    st.push([-L - 1.5, eauA(L + 1.5)], [-L - 1.1, 'rgba(240,200,90,0.95)'], [-L + 0.25, 'rgba(240,200,90,0.95)']);
    if (L > 0.8) st.push([-L + 0.65, eauA(Math.max(0, L - 0.65))]);
    for (let i = EAU.length - 1; i >= 1; i--) if (EAU[i][0] < L - 0.7) st.push([-EAU[i][0], rgba(EAU[i])]);
    st.push([Math.max(st[st.length - 1][0] + 0.01, -0.05), 'rgba(236,248,250,0)'], [9000, 'rgba(236,248,250,0)']);
    return ['interpolate', ['linear'], ['elevation'], ...st.flat()];
  }
  // Profondeurs en teintes franches (thème Profondeurs), à la façon des cartes bathymétriques.
  const BANDES = [[0, '#d7f0ee'], [3, '#b5e3e6'], [5, '#93d3df'], [10, '#6fbdd6'], [15, '#55a7cb'], [20, '#4290bd'], [30, '#3479ab'], [40, '#2a6597'], [60, '#215281'], [100, '#1a416a'], [200, '#133254'], [500, '#0d243f']];
  // Chaque teinte vaut de sa profondeur à la suivante ; deux repères très proches font une limite nette. N : niveau de
  // la mer (0 ou négatif) ; ce qui est au-dessus est à sec, donc sans teinte, et les teintes gardent leur profondeur vraie.
  function regleBandes(N) {
    N = N || 0; const st = [-12000, BANDES[BANDES.length - 1][1]];
    for (let i = BANDES.length - 1; i >= 1; i--) if (BANDES[i][0] > -N + 0.3) st.push(-BANDES[i][0] - 0.02, BANDES[i][1], -BANDES[i][0], BANDES[i - 1][1]);
    st.push(N - 0.25, st[st.length - 1], N - 0.05, 'rgba(215,240,238,0)', 9000, 'rgba(215,240,238,0)');
    return ['interpolate', ['linear'], ['elevation'], ...st];
  }
  // Niveau de plongée : l'eau comme d'habitude jusqu'à la limite L, la limite en or, un voile orangé au-delà.
  function regleNiveau(L) {
    const st = [[-12000, 'rgba(190,70,36,0.72)'], [-L - 60, 'rgba(200,76,40,0.66)'], [-L - 1.5, 'rgba(214,96,48,0.5)'], [-L - 1.1, 'rgba(240,200,90,0.95)'], [-L + 0.25, 'rgba(240,200,90,0.95)'], [-L + 0.65, eauA(L - 0.65)]];
    for (let i = EAU.length - 1; i >= 1; i--) if (EAU[i][0] < L - 0.7) st.push([-EAU[i][0], rgba(EAU[i])]);
    st.push([-0.05, 'rgba(236,248,250,0)'], [9000, 'rgba(236,248,250,0)']);
    return ['interpolate', ['linear'], ['elevation'], ...st.flat()];
  }

  // ---------- Motif animé : herbiers qui ondulent (quand la donnée existe) ----------
  const NIMG = 6;
  /* Le vert de l'herbier est déjà dans l'image du fond. Ce motif n'ajoute, de près seulement, que des brins qui penchent
     d'un côté puis de l'autre, comme dans la houle : peu contrastés, sur fond transparent. */
  function motifHerbier(k) {
    const T = 160, c = document.createElement('canvas'); c.width = c.height = T; const x = c.getContext('2d');
    const ph = k / NIMG * 2 * Math.PI; x.lineCap = 'round';
    for (let i = 0; i < 64; i++) {
      const bx = (i * 67 + 13) % T, by = (i * 41 + (i % 5) * 9) % T, h = 9 + (i * 13) % 8, w = Math.sin(ph + bx / T * 2 * Math.PI) * 4.5;
      for (let j = -1; j <= 1; j++) {
        x.strokeStyle = (i + j) % 3 ? 'rgba(34,70,42,0.42)' : 'rgba(56,96,52,0.36)'; x.lineWidth = 1.9;
        for (const dx of [0, -T, T]) for (const dy of [0, -T, T]) { const X = bx + dx + j * 2.2, Y = by + dy; x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + w * 0.35 + j, Y - h * 0.55, X + w + j * 2.5, Y - h + Math.abs(j)); x.stroke(); }
      }
    }
    return x.getImageData(0, 0, T, T);
  }
  // Une seule horloge pour toutes les animations, à douze images par seconde. Elle s'arrête quand la page est cachée,
  // quand rien d'animé n'est à l'écran, et au bout d'une minute sans geste (le téléphone ne chauffe pas pour rien).
  const PAS_MS = 80;
  const horloge = { abonnes: new Set(), t: null, geste: Date.now(), n: 0,
    lancer() { if (this.t || document.hidden) return; const pas = () => { this.t = null; if (document.hidden || Date.now() - this.geste > 60000) return; this.n++; let actif = false; for (const f of this.abonnes) { try { if (f(this.n)) actif = true; } catch (e) { console.error(e); } } if (actif) this.t = setTimeout(pas, PAS_MS); }; this.t = setTimeout(pas, PAS_MS); },
    ajouter(f) { this.abonnes.add(f); this.lancer(); }, retirer(f) { this.abonnes.delete(f); }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) horloge.lancer(); });

  // ---------- Les poissons ----------
  /* Espèces que l'on croise souvent en plongée sur ces côtes, avec le milieu (1 roche, 2 sable, 3 vase, h herbier) et la
     tranche de profondeur où on les voit le plus. C'est une aide à reconnaître, pas un inventaire : la carte ne sait pas
     où sont les poissons, elle les place là où leur milieu existe. */
  let ESPECES = [
    { id: 'castagnole', nom: 'Castagnole', latin: 'Chromis chromis', mil: [1, 'h'], p: [3, 35], banc: [8, 14], cm: 12, nage: 'banc', forme: 'fuseau', c: ['#3a3f4a', '#4b5260'], f: 'Petit poisson brun-noir à la queue fourchue, en bancs serrés au-dessus des roches. Les jeunes sont d\'un bleu électrique.' },
    { id: 'girelle', nom: 'Girelle', latin: 'Coris julis', mil: [1, 'h'], p: [0, 40], banc: [1, 3], cm: 18, nage: 'vif', forme: 'long', c: ['#4f8a63', '#e3d7a8'], raie: '#e07a2e', f: 'Fine et vive, elle vient voir le plongeur. Le mâle porte une bande orange en zigzag sur le flanc.' },
    { id: 'sar', nom: 'Sar commun', latin: 'Diplodus sargus', mil: [1], p: [1, 40], banc: [3, 7], cm: 30, nage: 'banc', forme: 'haut', c: ['#b9c2c9', '#e6ebee'], bandes: '#4a5560', tache: true, f: 'Argenté, rayé de bandes sombres, avec une tache noire avant la queue. En petits groupes le long des tombants.' },
    { id: 'saupe', nom: 'Saupe', latin: 'Sarpa salpa', mil: [1, 'h'], p: [0, 20], banc: [8, 14], cm: 30, nage: 'banc', forme: 'fuseau', c: ['#a7b0b4', '#dfe4e2'], lignes: '#e2b93b', f: 'Bancs tranquilles sur les roches claires et les herbiers, rayés de lignes dorées. Elle broute les algues.' },
    { id: 'crenilabre', nom: 'Crénilabre paon', latin: 'Symphodus tinca', mil: ['h', 1], p: [1, 30], banc: [1, 3], cm: 25, nage: 'vif', forme: 'fuseau', c: ['#7c9a58', '#d9cf8e'], lignes: '#b5563c', f: 'Le poisson des herbiers : verdâtre, rayé de lignes de points rouges, il picore entre les feuilles de posidonie.' },
    { id: 'merou', nom: 'Mérou brun', latin: 'Epinephelus marginatus', mil: [1], p: [8, 50], banc: [1, 1], cm: 90, nage: 'lent', forme: 'gros', c: ['#6b4f3a', '#a58a68'], taches: '#d9c7a1', f: 'Le seigneur des failles : massif, brun marbré de clair, il observe depuis son trou. Protégé par un moratoire en Méditerranée française.', statut: 'protégé' },
    { id: 'corb', nom: 'Corb', latin: 'Sciaena umbra', mil: [1], p: [3, 30], banc: [2, 5], cm: 40, nage: 'lent', forme: 'haut', c: ['#5b4630', '#8c6d47'], bord: '#f2efe6', f: 'Brun doré, nageoires bordées de blanc, en petits groupes à l\'entrée des failles. Protégé par un moratoire.', statut: 'protégé' },
    { id: 'rascasse', nom: 'Rascasse', latin: 'Scorpaena porcus', mil: [1], p: [1, 40], banc: [1, 1], cm: 20, nage: 'pose', forme: 'gros', c: ['#8a4b3a', '#c28466'], taches: '#5a2e22', f: 'Immobile et camouflée sur la roche. Ses épines dorsales sont venimeuses : on regarde, on ne touche pas.' },
    { id: 'murene', nom: 'Murène', latin: 'Muraena helena', mil: [1], p: [2, 50], banc: [1, 1], cm: 100, nage: 'pose', forme: 'serpent', c: ['#4a3a2c', '#b89a5e'], taches: '#e6d39a', f: 'Tête sortie d\'un trou, elle ouvre et ferme la bouche pour respirer. Pas agressive si on garde ses distances.' },
    { id: 'poulpe', nom: 'Poulpe', latin: 'Octopus vulgaris', mil: [1, 2], p: [1, 60], banc: [1, 1], cm: 60, nage: 'pose', forme: 'poulpe', c: ['#b4754e', '#e0b48b'], f: 'Maître du camouflage. Un tas de coquilles devant un trou trahit souvent sa tanière.' },
    { id: 'rouget', nom: 'Rouget de roche', latin: 'Mullus surmuletus', mil: [2, 1], p: [1, 60], banc: [2, 5], cm: 25, nage: 'fouille', forme: 'fuseau', c: ['#d27f6b', '#f2d6c4'], lignes: '#e9c449', f: 'Il fouille le sable de ses deux barbillons, souvent suivi d\'autres poissons qui profitent de ce qu\'il soulève.' },
    { id: 'marbre', nom: 'Marbré', latin: 'Lithognathus mormyrus', mil: [2], p: [0, 25], banc: [3, 8], cm: 25, nage: 'banc', forme: 'fuseau', c: ['#c7c9c2', '#eceee8'], bandes: '#6c6f66', fin: true, f: 'Argenté, finement rayé de bandes sombres, il fouille les fonds de sable près du bord.' },
    { id: 'vive', nom: 'Vive', latin: 'Trachinus draco', mil: [2, 3], p: [0, 50], banc: [1, 1], cm: 25, nage: 'pose', forme: 'long', c: ['#b6a374', '#e1d6b4'], f: 'Enfouie dans le sable, seuls les yeux dépassent. Son épine dorsale est venimeuse : attention aux pieds nus.' },
    { id: 'seiche', nom: 'Seiche', latin: 'Sepia officinalis', mil: [2, 3, 'h'], p: [1, 60], banc: [1, 2], cm: 30, nage: 'lent', forme: 'seiche', c: ['#a1896a', '#d8c6a6'], f: 'Elle change de couleur en un instant et ondule de sa nageoire en collerette. Au printemps, elle pond près du bord.' },
    { id: 'rougetv', nom: 'Rouget de vase', latin: 'Mullus barbatus', mil: [3, 2], p: [10, 100], banc: [3, 6], cm: 20, nage: 'fouille', forme: 'fuseau', c: ['#d98a78', '#f4dccc'], f: 'Cousin du rouget de roche, plus pâle, sur les fonds de vase et de sable plus profonds.' },
    { id: 'barracuda', nom: 'Barracuda', latin: 'Sphyraena viridensis', mil: [1, 2, 'h'], p: [5, 30], banc: [6, 12], cm: 70, nage: 'banc', forme: 'fleche', c: ['#7d8b93', '#d8dee0'], bandes: '#4e5a61', f: 'En bancs immobiles en pleine eau, surtout en été et en fin de saison. Impressionnant, sans danger.' },
    { id: 'oblade', nom: 'Oblade', latin: 'Oblada melanura', mil: [1], p: [0, 25], banc: [6, 10], cm: 25, nage: 'banc', forme: 'fuseau', c: ['#9fa9ae', '#e3e8ea'], tache: true, f: 'Argentée, une tache noire cerclée de blanc avant la queue. En bancs près de la surface, le long des roches.' }
  ];
  /* La même chose pour la Manche (côte nord de la Bretagne) : les espèces qu'un plongeur y croise le plus, sur la roche,
     les épaves et les fonds de sable. */
  const ESPECES_MANCHE = [
    { id: 'bar', nom: 'Bar', latin: 'Dicentrarchus labrax', mil: [1, 2], p: [1, 30], banc: [2, 6], cm: 60, nage: 'banc', forme: 'fuseau', c: ['#7f8c93', '#e3e8ea'], f: 'Argenté, élancé, il chasse dans le courant autour des roches et des épaves, souvent en petits groupes.' },
    { id: 'lieu', nom: 'Lieu jaune', latin: 'Pollachius pollachius', mil: [1], p: [5, 45], banc: [3, 8], cm: 60, nage: 'banc', forme: 'fuseau', c: ['#6f6a3e', '#d9cf9a'], f: 'Brun doré, la mâchoire du bas en avant. En pleine eau au-dessus des têtes de roche et des épaves.' },
    { id: 'vieille', nom: 'Vieille', latin: 'Labrus bergylta', mil: [1], p: [2, 30], banc: [1, 2], cm: 45, nage: 'lent', forme: 'gros', c: ['#8a4f3a', '#c98a5e'], taches: '#e6c9a0', f: 'Trapue, aux lèvres épaisses, verte, brune ou rouge marbrée de clair. Curieuse, elle accompagne le plongeur entre les laminaires.' },
    { id: 'tacaud', nom: 'Tacaud', latin: 'Trisopterus luscus', mil: [1], p: [5, 45], banc: [8, 14], cm: 30, nage: 'banc', forme: 'haut', c: ['#a58566', '#e4d3bd'], bandes: '#6e5540', f: 'Cuivré, rayé de bandes sombres, un barbillon au menton. En bancs serrés dans les épaves et sous les surplombs.' },
    { id: 'congre', nom: 'Congre', latin: 'Conger conger', mil: [1], p: [3, 45], banc: [1, 1], cm: 150, nage: 'pose', forme: 'serpent', c: ['#4c5560', '#aab3ba'], taches: '#cfd6db', f: 'Gris bleuté, long comme un homme parfois. Le jour, seule sa tête dépasse d\'un trou ou d\'une tôle d\'épave.' },
    { id: 'griset', nom: 'Dorade grise', latin: 'Spondyliosoma cantharus', mil: [1, 2], p: [5, 40], banc: [4, 9], cm: 35, nage: 'banc', forme: 'haut', c: ['#8e979d', '#dfe4e6'], lignes: '#c9b46a', f: 'Le griset : gris argenté, finement ligné de doré, en bancs au-dessus des fonds mêlés de roche et de sable.' },
    { id: 'mulet', nom: 'Mulet', latin: 'Chelon labrosus', mil: [1, 2, 3], p: [1, 10], banc: [5, 10], cm: 50, nage: 'banc', forme: 'fuseau', c: ['#7c8a92', '#dfe5e8'], lignes: '#6b7880', f: 'Gris, rayé en long, la tête large et plate. En bancs tout près du bord, dans les ports et les anses.' },
    { id: 'rouget', nom: 'Rouget barbet', latin: 'Mullus surmuletus', mil: [2, 1], p: [3, 40], banc: [2, 5], cm: 25, nage: 'fouille', forme: 'fuseau', c: ['#d27f6b', '#f2d6c4'], lignes: '#e9c449', f: 'Il fouille le sable de ses deux barbillons, souvent suivi d\'autres poissons qui profitent de ce qu\'il soulève.' },
    { id: 'lancon', nom: 'Lançon', latin: 'Ammodytes tobianus', mil: [2], p: [1, 30], banc: [10, 14], cm: 20, nage: 'banc', forme: 'long', c: ['#9aa9a4', '#e6ecea'], f: 'Fin comme un crayon, en bancs argentés au-dessus des dunes de sable, où il s\'enfouit d\'un coup à la moindre alerte.' },
    { id: 'plie', nom: 'Plie', latin: 'Pleuronectes platessa', mil: [2, 3], p: [2, 45], banc: [1, 1], cm: 40, nage: 'pose', forme: 'plat', c: ['#8a7a58', '#b9a882'], taches: '#e07a2e', f: 'Le carrelet : un poisson plat brun, semé de taches orange, posé sur le sable dont il prend la teinte.' },
    { id: 'roussette', nom: 'Petite roussette', latin: 'Scyliorhinus canicula', mil: [2, 1, 3], p: [5, 45], banc: [1, 1], cm: 70, nage: 'lent', forme: 'long', c: ['#a08a66', '#e0d2b4'], taches: '#5e4a30', f: 'Un petit requin sans danger, beige tacheté de brun, posé sur le fond le jour.' },
    { id: 'seiche', nom: 'Seiche', latin: 'Sepia officinalis', mil: [2, 3, 1], p: [1, 45], banc: [1, 2], cm: 30, nage: 'lent', forme: 'seiche', c: ['#a1896a', '#d8c6a6'], f: 'Elle change de couleur en un instant et ondule de sa nageoire en collerette. Au printemps, elle vient pondre près du bord.' },
    { id: 'araignee', nom: 'Araignée de mer', latin: 'Maja brachydactyla', mil: [1, 2], p: [2, 40], banc: [1, 3], cm: 20, nage: 'pose', forme: 'crabe', c: ['#a8573a', '#d99a6c'], f: 'Carapace en poire hérissée de pointes, longues pattes. Au printemps, elles se rassemblent par dizaines près du bord.' },
    { id: 'coquille', nom: 'Coquille Saint-Jacques', latin: 'Pecten maximus', mil: [2], p: [8, 45], banc: [2, 5], cm: 12, nage: 'pose', forme: 'coquille', c: ['#b5633f', '#e9c9a8'], f: 'Posée dans le sable, la valve plate vers le haut. La baie de Saint-Brieuc en porte l\'un des grands gisements français, à la pêche très encadrée.' }
  ];
  const espece = id => ESPECES.find(e => e.id === id);
  // Dessin d'une espèce, de profil, tournée vers la droite (d) ou la gauche : un pictogramme, pas un portrait.
  function dessinPoisson(e, gauche, vignette) {
    const W = vignette ? 96 : 72, H = vignette ? 56 : 40, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); if (gauche) { x.translate(W, 0); x.scale(-1, 1); }
    const cx = W * 0.52, cy = H / 2, L = W * 0.4;
    const corps = (hh, nez) => { x.beginPath(); x.moveTo(cx - L, cy); x.bezierCurveTo(cx - L * 0.6, cy - hh, cx + L * 0.4, cy - hh, cx + L * nez, cy); x.bezierCurveTo(cx + L * 0.4, cy + hh * 0.9, cx - L * 0.6, cy + hh * 0.9, cx - L, cy); x.closePath(); };
    const degrade = (hh) => { const g = x.createLinearGradient(0, cy - hh, 0, cy + hh); g.addColorStop(0, e.c[0]); g.addColorStop(0.55, e.c[0]); g.addColorStop(1, e.c[1]); return g; };
    const queue = (hh, fourche) => { x.beginPath(); x.moveTo(cx - L * 0.92, cy); x.lineTo(cx - L * 1.35, cy - hh); x.lineTo(cx - L * (fourche ? 1.18 : 1.3), cy); x.lineTo(cx - L * 1.35, cy + hh); x.closePath(); x.fillStyle = e.c[0]; x.fill(); };
    x.lineJoin = 'round';
    if (e.forme === 'plat') {          // poisson plat, vu de dessus : un ovale frangé de nageoires, les deux yeux du même côté
      x.fillStyle = e.c[1]; x.beginPath(); x.ellipse(cx - L * 0.05, cy, L * 0.98, H * 0.4, 0, 0, 7); x.fill();
      x.fillStyle = e.c[0]; x.beginPath(); x.ellipse(cx - L * 0.05, cy, L * 0.8, H * 0.28, 0, 0, 7); x.fill();
      x.beginPath(); x.moveTo(cx - L * 0.8, cy); x.lineTo(cx - L * 1.3, cy - H * 0.16); x.lineTo(cx - L * 1.3, cy + H * 0.16); x.closePath(); x.fill();
      if (e.taches) { x.fillStyle = e.taches; for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(cx - L * 0.6 + (i * 37 % 100) / 100 * L * 1.1, cy - H * 0.16 + (i * 53 % 100) / 100 * H * 0.32, 1.9, 0, 7); x.fill(); } }
      x.fillStyle = '#f4f1ea'; for (const dy of [-3, 3]) { x.beginPath(); x.arc(cx + L * 0.55, cy + dy, 2.2, 0, 7); x.fill(); }
      x.fillStyle = '#111'; for (const dy of [-3, 3]) { x.beginPath(); x.arc(cx + L * 0.57, cy + dy, 1.1, 0, 7); x.fill(); }
      return x.getImageData(0, 0, W, H);
    }
    if (e.forme === 'coquille') {      // coquille en éventail, côtes rayonnantes
      const r = H * 0.42, ox = cx, oy = cy + r * 0.75;
      x.fillStyle = e.c[0]; x.beginPath(); x.moveTo(ox, oy); x.arc(ox, oy, r * 1.75, Math.PI * 1.2, Math.PI * 1.8); x.closePath(); x.fill();
      x.fillRect(ox - r * 0.5, oy - r * 0.16, r, r * 0.3);
      x.strokeStyle = e.c[1]; x.lineWidth = 1.5; for (let i = 0; i <= 7; i++) { const a = Math.PI * (1.22 + i * 0.08); x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + Math.cos(a) * r * 1.72, oy + Math.sin(a) * r * 1.72); x.stroke(); }
      return x.getImageData(0, 0, W, H);
    }
    if (e.forme === 'crabe') {         // araignée de mer : une carapace en poire, de longues pattes
      x.strokeStyle = e.c[0]; x.lineWidth = 2; x.lineCap = 'round';
      for (const cote of [-1, 1]) for (let i = 0; i < 4; i++) { const a = (-0.9 + i * 0.6) * 1; x.beginPath(); x.moveTo(cx + cote * H * 0.14, cy + Math.sin(a) * H * 0.12); x.quadraticCurveTo(cx + cote * H * 0.5, cy + Math.sin(a) * H * 0.55 - 3, cx + cote * H * (0.72 + (i % 2) * 0.1), cy + Math.sin(a) * H * 0.62); x.stroke(); }
      const g = x.createRadialGradient(cx, cy - 2, 2, cx, cy, H * 0.3); g.addColorStop(0, e.c[1]); g.addColorStop(1, e.c[0]);
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, H * 0.24, H * 0.29, 0, 0, 7); x.fill();
      x.fillStyle = '#111'; for (const dx of [-3, 3]) { x.beginPath(); x.arc(cx + dx, cy - H * 0.26, 1.2, 0, 7); x.fill(); }
      return x.getImageData(0, 0, W, H);
    }
    if (e.forme === 'poulpe') {
      x.fillStyle = e.c[0]; x.beginPath(); x.ellipse(cx + L * 0.35, cy - H * 0.08, L * 0.42, H * 0.3, -0.3, 0, 2 * Math.PI); x.fill();
      x.strokeStyle = e.c[0]; x.lineCap = 'round';
      for (let i = 0; i < 5; i++) { x.lineWidth = 3.2 - i * 0.3; x.beginPath(); x.moveTo(cx + L * 0.05, cy + H * 0.05); x.bezierCurveTo(cx - L * 0.4, cy + H * (0.1 + i * 0.06), cx - L * 0.7, cy - H * 0.1 + i * 3, cx - L * (1 - i * 0.05), cy + H * (0.2 - i * 0.08)); x.stroke(); }
      x.fillStyle = '#fff'; x.beginPath(); x.arc(cx + L * 0.25, cy - H * 0.05, 2.6, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(cx + L * 0.26, cy - H * 0.05, 1.3, 0, 7); x.fill();
      return x.getImageData(0, 0, W, H);
    }
    if (e.forme === 'seiche') {
      x.fillStyle = degrade(H * 0.28); x.beginPath(); x.ellipse(cx, cy, L * 0.85, H * 0.28, 0, 0, 2 * Math.PI); x.fill();
      x.strokeStyle = e.c[1]; x.lineWidth = 2; x.beginPath(); x.ellipse(cx, cy, L * 0.9, H * 0.33, 0, 0, 2 * Math.PI); x.stroke();
      x.strokeStyle = e.c[0]; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(cx + L * 0.8, cy - 3 + i * 2); x.quadraticCurveTo(cx + L * 1.05, cy - 4 + i * 3, cx + L * 1.15, cy - 2 + i * 2); x.stroke(); }
      for (let i = 0; i < 10; i++) { x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(cx - L * 0.6 + i * L * 0.12, cy - 3 + (i % 2) * 4, 3, 1.5); }
    } else if (e.forme === 'serpent') {
      x.strokeStyle = e.c[0]; x.lineCap = 'round'; x.lineWidth = H * 0.24;
      x.beginPath(); x.moveTo(cx - L * 1.3, cy + H * 0.15); x.bezierCurveTo(cx - L * 0.6, cy - H * 0.35, cx, cy + H * 0.35, cx + L * 0.9, cy - H * 0.05); x.stroke();
      x.strokeStyle = e.taches; x.lineWidth = 1.4; x.setLineDash([2, 4]); x.stroke(); x.setLineDash([]);
    } else {
      const hh = { fuseau: H * 0.24, long: H * 0.17, haut: H * 0.36, gros: H * 0.34, fleche: H * 0.14 }[e.forme] || H * 0.24;
      queue(hh * 0.95, e.forme === 'fuseau' || e.forme === 'fleche' || e.forme === 'haut');
      // nageoire dorsale
      x.fillStyle = e.c[0]; x.beginPath(); x.moveTo(cx - L * 0.45, cy - hh * 0.75); x.quadraticCurveTo(cx - L * 0.05, cy - hh * (e.forme === 'gros' || e.forme === 'haut' ? 1.45 : 1.25), cx + L * 0.3, cy - hh * 0.8); x.fill();
      corps(hh, e.forme === 'fleche' ? 1.25 : 1); x.fillStyle = degrade(hh); x.fill();
      x.save(); corps(hh, e.forme === 'fleche' ? 1.25 : 1); x.clip();
      if (e.bandes) { x.fillStyle = e.bandes; x.globalAlpha = 0.55; const n = e.fin ? 9 : 5; for (let i = 0; i < n; i++) x.fillRect(cx - L * 0.75 + i * L * 1.4 / n, cy - hh, e.fin ? 1.5 : 3.5, hh * 2); x.globalAlpha = 1; }
      if (e.lignes) { x.strokeStyle = e.lignes; x.lineWidth = 1.2; for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(cx - L, cy + i * hh * 0.35); x.lineTo(cx + L, cy + i * hh * 0.35 - 1); x.stroke(); } }
      if (e.raie) { x.strokeStyle = e.raie; x.lineWidth = 2.4; x.beginPath(); for (let i = 0; i <= 8; i++) x.lineTo(cx - L * 0.7 + i * L * 0.18, cy - hh * 0.05 + (i % 2 ? 3 : -3)); x.stroke(); }
      if (e.taches) { x.fillStyle = e.taches; for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(cx - L * 0.7 + (i * 37 % 100) / 100 * L * 1.5, cy - hh * 0.7 + (i * 53 % 100) / 100 * hh * 1.4, 1.6, 0, 7); x.fill(); } }
      if (e.tache) { x.fillStyle = '#16191d'; x.beginPath(); x.ellipse(cx - L * 0.82, cy, 3, hh * 0.45, 0, 0, 7); x.fill(); }
      x.restore();
      if (e.bord) { x.strokeStyle = e.bord; x.lineWidth = 1.3; x.beginPath(); x.moveTo(cx - L * 0.45, cy - hh * 0.8); x.quadraticCurveTo(cx - L * 0.05, cy - hh * 1.45, cx + L * 0.3, cy - hh * 0.85); x.stroke(); }
      // œil
      x.fillStyle = '#f4f1ea'; x.beginPath(); x.arc(cx + L * 0.62, cy - hh * 0.22, Math.max(2.4, hh * 0.2), 0, 7); x.fill();
      x.fillStyle = '#111'; x.beginPath(); x.arc(cx + L * 0.65, cy - hh * 0.22, Math.max(1.3, hh * 0.11), 0, 7); x.fill();
      if (e.nage === 'fouille') { x.strokeStyle = e.c[1]; x.lineWidth = 1.2; x.beginPath(); x.moveTo(cx + L * 0.85, cy + hh * 0.3); x.lineTo(cx + L * 0.95, cy + hh * 0.85); x.stroke(); }
    }
    return x.getImageData(0, 0, W, H);
  }
  const vignette = e => { const c = document.createElement('canvas'), im = dessinPoisson(e, false, true); c.width = im.width; c.height = im.height; c.getContext('2d').putImageData(im, 0, 0); return c.toDataURL(); };

  /* Simulation : des bancs attachés au fond. Chaque point d'habitat (préparé tous les 70 m dans la zone du lidar :
     profondeur, milieu, pente) porte toujours le même banc : même espèce, même nombre, tirés d'un numéro propre au point.
     Déplacer la carte ne change donc rien à ce qui est déjà à l'écran : des bancs entrent et sortent par les bords.
     Pour ne pas couvrir l'écran, les points sont triés par étages : à l'étage n, un seul point par carré de 70 m × 2ⁿ
     (le même à tous les zooms), et l'étage montré dépend du zoom ; en se rapprochant, des bancs s'ajoutent entre ceux
     qui étaient là. Chaque poisson reste un dessin à taille d'écran, écarté de son point de quelques points d'écran :
     à l'échelle vraie, il ne ferait pas un point. Un banc n'apparaît que s'il a de l'eau tout autour de lui, mesurée
     dans le relief : plus de poisson sur la plage. */
  function simulation(app) {
    const map = app.map; let filtre = null, actif = false, etages = null, etagesDe = undefined;
    const src = () => map.getSource('pl-poissons');
    const hacher = (i, sel) => { let h = Math.imul(i + 1, 2654435761) ^ Math.imul(sel + 7, 40503); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
    const candidats = h => ESPECES.filter(e => (!filtre || filtre === e.id) && e.mil.includes(h[3] === 4 ? 'h' : (h[3] || 2)) && h[2] + MER >= Math.max(1.2, e.p[0]) && h[2] + MER <= e.p[1] && (e.forme !== 'gros' || h[3] === 1 || h[4] > 12));
    // Étage de chaque point : le plus grand n pour lequel il est le point retenu de son carré de 70 m × 2ⁿ.
    function trier() {
      if (etagesDe === filtre && etages) return; etagesDe = filtre;
      const H = D.habitats, n = H.length; etages = new Int8Array(n).fill(-1);
      let vivants = []; for (let i = 0; i < n; i++) if (candidats(H[i]).length) { vivants.push(i); etages[i] = 0; }
      for (let L = 1; L <= 6 && vivants.length; L++) {
        const c = 70 * (1 << L), mieux = new Map();
        for (const i of vivants) { const h = H[i], cle = Math.floor(h[0] * 80500 / c) + ':' + Math.floor(h[1] * 111200 / c), v = mieux.get(cle); if (v === undefined || hacher(i, 0) < hacher(v, 0)) mieux.set(cle, i); }
        vivants = [...mieux.values()]; for (const i of vivants) etages[i] = L;
      }
    }
    // Distance du point à la terre la plus proche (m), gardée en mémoire : jusqu'à 150 m dans le relief (avec la mer du
    // moment), puis jusqu'à 1 km sur le masque terre-mer, plus grossier, qui suffit en vue large où un banc couvre large.
    const large = new Map();
    function versTerre(i) {
      if (!large.has(i)) large.set(i, (async () => {
        const h = D.habitats[i], kx = 1 / (111200 * Math.cos(h[1] * RAD)), ky = 1 / 111200;
        for (const r of [15, 30, 50, 75, 105, 150]) for (let a = 0; a < 8; a++) {
          const z = await altitude(h[0] + r * Math.cos(a * Math.PI / 4) * kx, h[1] + r * Math.sin(a * Math.PI / 4) * ky);
          if (!(z < -0.8)) return r;
        }
        const terre = lireMasque().terre;
        for (const r of [220, 320, 450, 620, 800, 1000]) for (let a = 0; a < 12; a++) {
          const k = caseMasque(h[0] + r * Math.cos(a * Math.PI / 6) * kx, h[1] + r * Math.sin(a * Math.PI / 6) * ky);
          if (k >= 0 && terre[k]) return r;
        }
        return 1400;
      })().then(d => { large.set(i, d); return d; }));
      return large.get(i);
    }
    const bancs = new Map();   // numéro du point → banc (espèce, membres), refait à l'identique s'il a été oublié
    function banc(i) {
      let g = bancs.get(i); if (g) return g;
      const h = D.habitats[i], cand = candidats(h), e = cand[Math.floor(hacher(i, 1) * cand.length)], n = e.banc[0] + Math.floor(hacher(i, 2) * (e.banc[1] - e.banc[0] + 1)), membres = [];
      for (let k = 0; k < n; k++) membres.push({ dx: hacher(i, 10 + 3 * k) * 2 - 1, dy: hacher(i, 11 + 3 * k) * 2 - 1, ph: hacher(i, 12 + 3 * k) * 6.28 });
      g = { e, h, membres, ph: hacher(i, 3) * 6.28, r: 9 + hacher(i, 4) * 12, w: 0.1 + hacher(i, 5) * 0.14 };
      if (bancs.size > 400) bancs.clear(); bancs.set(i, g); return g;
    }
    let visibles = [], merVue = MER;
    function choisir() {
      // La marée a bougé : les profondeurs ont changé, donc les espèces possibles et l'eau autour de chaque point.
      if (Math.abs(MER - merVue) > 0.4) { merVue = MER; large.clear(); bancs.clear(); etagesDe = undefined; }
      trier();
      const z = map.getZoom(); visibles = []; if (z < D.zPoissons) return;
      const b = map.getBounds(), o = b.getWest(), e = b.getEast(), su = b.getSouth(), no = b.getNorth(), c = map.getCenter();
      const mpp = 156543 * Math.cos(c.lat * RAD) / Math.pow(2, z), L = Math.max(0, Math.min(6, Math.ceil(Math.log2(105 * mpp / 70))));
      const H = D.habitats, dans = [];
      for (let i = 0; i < H.length; i++) if (etages[i] >= L && H[i][0] > o && H[i][0] < e && H[i][1] > su && H[i][1] < no) dans.push(i);
      // Vue très inclinée : l'horizon ramène beaucoup de points ; on garde les plus proches du centre.
      if (dans.length > D.bancsMax) { dans.sort((p, q) => distM(H[p], [c.lng, c.lat]) - distM(H[q], [c.lng, c.lat])); dans.length = D.bancsMax; }
      visibles = dans;
      for (const i of dans) if (typeof large.get(i) !== 'number') versTerre(i);
    }
    // En vue large, le dessin ne rétrécit plus sous une taille lisible : le poisson est alors un signe, pas une échelle.
    /* Généralisation : de loin (sous zoomBancs), chaque point ne porte qu'un poisson, posé sur son point, qui dit l'espèce ;
       le banc entier, qui tourne autour de son point, n'arrive qu'en se rapprochant. */
    const taille = (z, cm) => (z <= 17 ? Math.max(0.5, 0.5 * Math.pow(2, (z - 14.6) / 2.4)) : Math.pow(1.7, Math.min(1, (z - 17) / 2.5))) * Math.pow(cm / 25, 0.4) * D.echellePoissons;
    function pas() {
      if (!actif) return false;
      const s = src(); if (!s) return false;
      const z = map.getZoom();
      if (z < D.zPoissons) { s.setData({ type: 'FeatureCollection', features: [] }); return false; }
      const t = performance.now() / 1000, mpp = 156543 * Math.cos(map.getCenter().lat * RAD) / Math.pow(2, z), br = map.getBearing() * RAD, feats = [];
      for (const i of visibles) {
        const d = large.get(i); if (typeof d !== 'number') continue;        // l'eau autour du point n'est pas encore mesurée
        const g = banc(i), e = g.e, seul = z < D.zBancs, membres = seul ? g.membres.slice(0, 1) : g.membres, n = membres.length, etal = n > 5 ? 30 : n > 1 ? 15 : 0, besoin = (seul ? 6 : g.r + etal + 8) * mpp;
        const k = Math.min(1, d / besoin); if (k < 0.4) continue;           // trop près du bord pour ce zoom : le banc attend qu'on se rapproche
        const lent = e.nage === 'pose' ? 0.05 : e.nage === 'lent' ? 0.4 : e.nage === 'fouille' ? 0.55 : 1;
        const a = g.ph + t * g.w * lent, rr = seul ? 2 : g.r * (e.nage === 'pose' ? 0.12 : 1) * k;
        // Le banc décrit un huit lent autour de son point, en points d'écran ; chacun y garde sa place, avec un léger flottement.
        const cx = Math.cos(a) * rr, cy = Math.sin(2 * a) * rr * 0.5, vx = -Math.sin(a), ta = taille(z, e.cm);
        for (const m of membres) {
          const ox = cx + m.dx * etal * k + Math.sin(t * 1.3 + m.ph) * 1.6, oy = cy + m.dy * etal * 0.55 * k + Math.cos(t * 1.1 + m.ph) * 1.6;
          feats.push({ type: 'Feature', properties: { i: 'pl-' + e.id + (vx < 0 ? '-g' : '-d'), e: e.id, s: ta, o: [ox / ta, oy / ta] }, geometry: { type: 'Point', coordinates: [g.h[0], g.h[1]] } });
        }
      }
      s.setData({ type: 'FeatureCollection', features: feats });
      return true;
    }
    const surFin = () => { if (actif) { choisir(); horloge.ajouter(pas); } };
    return {
      allumer(oui, id) {
        filtre = id || null; actif = oui;
        if (oui) { bancs.clear(); choisir(); map.on('moveend', surFin); horloge.geste = Date.now(); horloge.ajouter(pas); }
        else { map.off('moveend', surFin); horloge.retirer(pas); const s = src(); if (s) s.setData({ type: 'FeatureCollection', features: [] }); }
      },
      filtrer(id) { filtre = id || null; bancs.clear(); if (actif) { choisir(); pas(); } },
      get nb() { return visibles.length; }
    };
  }

  // ---------- Épaves : des silhouettes couchées sur le fond ----------
  /* La base du Shom dit ce qu'était chaque épave (cargo, voilier, barge, avion…), parfois son orientation, rarement sa
     longueur. La carte en fait une silhouette vue de dessus, posée à plat sur le fond et tournée comme l'épave quand
     l'orientation est connue : rouille, concrétions, coque brisée pour celles que la fiche dit disloquées. La taille est
     une taille type du genre de bateau, grossie deux fois pour rester lisible : un repère, pas un relevé. */
  const GENRES = [
    [/cargo|commerce|transporteur|vapeur/i, 'cargo', 55], [/guerre/i, 'cargo', 40], [/chalutier|p[êe]che/i, 'peche', 20], [/voilier/i, 'voilier', 13],
    [/barge|gabare|ponton/i, 'barge', 26], [/a[ée]ronef|avion/i, 'avion', 11], [/hors-bord|dinghy|embarcation/i, 'canot', 6], [/moteur|plaisance|vedette/i, 'canot', 9]];
  const genreEpave = p => { const t = (p.type || '') + ' ' + (p.note || ''); for (const g of GENRES) if (g[0].test(p.type || '')) return g; for (const g of GENRES) if (g[0].test(t)) return g; return [null, 'canot', 8]; };
  function capEpave(p) {
    const n = p.note || '', a = /orient[ée]e?s?\s*:?\s*(?:au\s*)?(\d{3})\s*\/\s*\d{3}/i.exec(n); if (a) return +a[1];
    if (/orientation\s*:?\s*E\s*\/\s*W/i.test(n) || /est[- ]ouest/i.test(n)) return 90;
    if (/nord[- ]sud/i.test(n)) return 0;
    let h = 0; for (const ch of String(p.id || p.nom || '')) h = (h * 31 + ch.charCodeAt(0)) % 360; return h;   // inconnue : un cap fixe, propre à l'épave
  }
  function dessinEpave(genre, brisee) {
    const W = 160, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), cy = H / 2;
    const rouille = x.createLinearGradient(0, 0, W, 0); rouille.addColorStop(0, '#6a4630'); rouille.addColorStop(0.5, '#8a5b3a'); rouille.addColorStop(1, '#5c3d2b');
    const ombre = () => { x.shadowColor = 'rgba(4,14,28,0.55)'; x.shadowBlur = 7; x.shadowOffsetX = 3; x.shadowOffsetY = 4; }, sansOmbre = () => { x.shadowColor = 'transparent'; };
    const coque = (x0, x1, l, pointe) => { x.beginPath(); x.moveTo(x0, cy - l * 0.8); x.quadraticCurveTo(x0 - 5, cy, x0, cy + l * 0.8); x.lineTo(x1 - pointe, cy + l); x.quadraticCurveTo(x1 - pointe * 0.3, cy + l * 0.7, x1, cy); x.quadraticCurveTo(x1 - pointe * 0.3, cy - l * 0.7, x1 - pointe, cy - l); x.closePath(); };
    x.lineJoin = 'round';
    if (genre === 'avion') {
      ombre(); x.fillStyle = '#7d8a8c'; x.beginPath(); x.ellipse(W / 2, cy, 44, 6, 0, 0, 7); x.fill();
      x.beginPath(); x.moveTo(W / 2 + 4, cy - 28); x.lineTo(W / 2 + 18, cy - 28); x.lineTo(W / 2 + 12, cy); x.lineTo(W / 2 + 18, cy + 28); x.lineTo(W / 2 + 4, cy + 28); x.lineTo(W / 2 - 2, cy); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(W / 2 - 42, cy - 11); x.lineTo(W / 2 - 34, cy - 11); x.lineTo(W / 2 - 32, cy + 11); x.lineTo(W / 2 - 42, cy + 11); x.closePath(); x.fill(); sansOmbre();
      x.fillStyle = '#394a50'; x.beginPath(); x.ellipse(W / 2 + 22, cy, 7, 3.4, 0, 0, 7); x.fill();
    } else if (genre === 'barge') {
      ombre(); x.fillStyle = rouille; x.beginPath(); x.roundRect(30, cy - 15, 100, 30, 5); x.fill(); sansOmbre();
      x.strokeStyle = 'rgba(30,18,10,0.55)'; x.lineWidth = 2; x.strokeRect(40, cy - 9, 80, 18); for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(40 + i * 20, cy - 9); x.lineTo(40 + i * 20, cy + 9); x.stroke(); }
    } else {
      const d = { cargo: [14, 146, 15, 26], peche: [38, 122, 12, 22], voilier: [44, 116, 8, 30], canot: [54, 106, 7, 16] }[genre] || [54, 106, 7, 16];
      ombre(); x.fillStyle = genre === 'voilier' || genre === 'canot' ? '#8d8676' : rouille;
      if (brisee) { x.save(); x.beginPath(); x.rect(0, 0, (d[0] + d[1]) / 2 - 3, H); x.clip(); coque(d[0], d[1], d[2], d[3]); x.fill(); x.restore(); x.save(); x.translate(5, 4); x.rotate(0.09); x.beginPath(); x.rect((d[0] + d[1]) / 2 + 2, -10, W, H + 20); x.clip(); coque(d[0], d[1], d[2], d[3]); x.fill(); x.restore(); }
      else { coque(d[0], d[1], d[2], d[3]); x.fill(); }
      sansOmbre();
      x.strokeStyle = 'rgba(28,16,8,0.5)'; x.lineWidth = 1.6; x.fillStyle = 'rgba(28,16,8,0.45)';
      if (genre === 'cargo') { x.fillRect(30, cy - 8, 26, 16); x.strokeRect(66, cy - 7, 22, 14); x.strokeRect(96, cy - 6, 20, 12); x.beginPath(); x.arc(44, cy, 3.4, 0, 7); x.fillStyle = '#2a1a10'; x.fill(); }
      if (genre === 'peche') { x.fillRect(52, cy - 6, 18, 12); x.beginPath(); x.moveTo(74, cy); x.lineTo(108, cy); x.stroke(); }
      if (genre === 'voilier') { x.strokeStyle = '#d9d2c0'; x.lineWidth = 2; x.beginPath(); x.moveTo(84, cy); x.lineTo(70, cy - 27); x.stroke(); x.strokeStyle = 'rgba(28,16,8,0.5)'; x.strokeRect(62, cy - 3.5, 20, 7); }
      if (genre === 'canot') { x.strokeRect(62, cy - 3.5, 24, 7); }
    }
    // Concrétions : des points clairs et sombres semés sur la silhouette.
    x.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 70; i++) { x.fillStyle = i % 3 ? 'rgba(214,190,150,0.35)' : 'rgba(20,40,40,0.35)'; x.beginPath(); x.arc((i * 53) % W, (i * 29) % H, 1 + (i % 3) * 0.7, 0, 7); x.fill(); }
    x.globalCompositeOperation = 'source-over';
    return x.getImageData(0, 0, W, H);
  }

  // ---------- Masque terre / mer et abri à la houle ----------
  let masque = null;
  function lireMasque() {
    if (masque) return masque;
    const q = D.fonds.masque, bin = atob(q.bits), bits = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bits[i] = bin.charCodeAt(i);
    const terre = new Uint8Array(q.w * q.h); for (let k = 0; k < terre.length; k++) terre[k] = (bits[k >> 3] >> (7 - (k & 7))) & 1;
    return (masque = { w: q.w, h: q.h, b: q.bornes, terre });
  }
  /* Abri : pour chaque maille de mer, la distance d'eau libre dans la direction d'où vient la houle (le « fetch »),
     plafonnée à 12 km ; une sortie du secteur compte comme de l'eau libre (sauf par le nord quand la carte dit que c'est la terre). Ne tient compte ni de la
     diffraction autour des caps, ni du ressac le long des falaises : un ordre de grandeur, pas une prévision. */
  function abri(dirDeg) {
    const M = lireMasque(), { w, h, b, terre } = M;
    const yM = l => Math.log(Math.tan((90 + l) * RAD / 2));
    const mx = (b[2] - b[0]) / w * 111200 * Math.cos((b[1] + b[3]) / 2 * RAD), out = new Float32Array(w * h).fill(NaN);
    const dx = Math.sin(dirDeg * RAD), dy = -Math.cos(dirDeg * RAD), pasM = mx, max = 12000;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i; if (terre[k]) continue;
      let d = 0, x = i + 0.5, y = j + 0.5, libre = true;
      while (d < max) { x += dx; y += dy; d += pasM; const ii = x | 0, jj = y | 0; if (ii < 0 || jj < 0 || ii >= w || jj >= h) { libre = !(jj < 0 && D.nordFerme); break; } if (terre[jj * w + ii]) { libre = false; break; } }
      out[k] = libre ? max : Math.min(max, d);
    }
    return { w, h, b, fetch: out, yM };
  }
  function peindreAbri(r, hauteur, masques) {
    const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const x = c.getContext('2d'), im = x.createImageData(r.w, r.h), d = im.data;
    // Exposition de 0 (abri) à 1, adoucie sur cinq mailles : l'ombre d'un caillou isolé ne tire plus un trait de plusieurs kilomètres.
    const w = r.w, h = r.h, e0 = new Float32Array(w * h), e1 = new Float32Array(w * h);
    for (let k = 0; k < w * h; k++) { const f = r.fetch[k]; e0[k] = f !== f ? NaN : Math.min(1, Math.sqrt(f / 12000)); }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i; if (e0[k] !== e0[k]) { e1[k] = NaN; continue; }
      let s = 0, n = 0;
      for (let dj = -2; dj <= 2; dj++) { const jj = j + dj; if (jj < 0 || jj >= h) continue; for (let di = -2; di <= 2; di++) { const ii = i + di; if (ii < 0 || ii >= w) continue; const v = e0[jj * w + ii]; if (v === v) { s += v; n++; } } }
      e1[k] = s / n;
    }
    for (let k = 0; k < w * h; k++) {
      if (e1[k] !== e1[k]) continue;
      const e = e1[k] * Math.min(1, hauteur / 1.2), i = k % w, j = (k / w) | 0, bord = Math.min(1, Math.min(i, w - 1 - i, j, h - 1 - j) / 10);
      const col = e < 0.2 ? [58, 178, 150] : e < 0.45 ? [158, 204, 112] : e < 0.7 ? [240, 176, 84] : [226, 106, 68];
      // Posé sur une mer claire et unie : quatre teintes franches, comme sur une carte de classes ; les crêtes disent le mouvement.
      // Vers le bord du secteur, la teinte s'efface : la carte ne sait rien dire au-delà.
      if (masques && masques.has(e < 0.2 ? 'abri' : e < 0.45 ? 'peu' : e < 0.7 ? 'expose' : 'tres')) continue;   // classe masquée dans la légende
      d[4 * k] = col[0]; d[4 * k + 1] = col[1]; d[4 * k + 2] = col[2]; d[4 * k + 3] = (e < 0.2 ? 215 : e < 0.45 ? 195 : e < 0.7 ? 170 : 150) * bord;
    }
    x.putImageData(im, 0, 0);
    // Grossi trois fois et adouci : les limites d'abri ne dessinent plus de marches.
    const g = document.createElement('canvas'); g.width = r.w * 3; g.height = r.h * 3; const y = g.getContext('2d');
    y.filter = 'blur(2.5px)'; y.imageSmoothingEnabled = true; y.drawImage(c, 0, 0, g.width, g.height);
    return g.toDataURL();
  }
  // Case du masque terre-mer sous un point (ou -1).
  function caseMasque(lon, lat) { const mm = lireMasque(), yM = l => Math.log(Math.tan((90 + l) * RAD / 2)), i = Math.floor((lon - mm.b[0]) / (mm.b[2] - mm.b[0]) * mm.w), j = Math.floor((yM(mm.b[3]) - yM(lat)) / (yM(mm.b[3]) - yM(mm.b[1])) * mm.h); return i >= 0 && j >= 0 && i < mm.w && j < mm.h ? j * mm.w + i : -1; }
  const exposition = (f, hauteur) => { const e = Math.min(1, Math.sqrt(f / 12000)) * Math.min(1, hauteur / 1.2); return e < 0.2 ? 'à l\'abri' : e < 0.45 ? 'peu exposé' : e < 0.7 ? 'exposé' : 'très exposé'; };
  const POINTS = ['nord', 'nord-nord-est', 'nord-est', 'est-nord-est', 'est', 'est-sud-est', 'sud-est', 'sud-sud-est', 'sud', 'sud-sud-ouest', 'sud-ouest', 'ouest-sud-ouest', 'ouest', 'ouest-nord-ouest', 'nord-ouest', 'nord-nord-ouest'];
  const cardinal = deg => POINTS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
  const duCap = deg => { const c = cardinal(deg); return /^[eo]/.test(c) ? 'de l\'' + c : 'du ' + c; };
  const versCap = deg => { const c = cardinal(deg); return /^[eo]/.test(c) ? 'vers l\'' + c : 'vers le ' + c; };

  // ---------- Route en mer : le plus court chemin sur l'eau, d'un départ à n'importe quel point ----------
  /* Le masque terre-mer (mailles d'une soixantaine de mètres) sert de carte : depuis le départ, la distance par l'eau
     gagne de maille en maille (huit voisines, sans couper un coin de terre). Un cap se contourne ; une digue aussi, si
     le masque la voit. Ordre de grandeur pour choisir un site, pas une route de navigation : ni hauts-fonds, ni chenaux. */
  function merProche(lon, lat) {
    const M = lireMasque(), k = caseMasque(lon, lat); if (k < 0) return -1; if (!M.terre[k]) return k;
    const i0 = k % M.w, j0 = (k / M.w) | 0; let mieux = -1, dm = Infinity;
    for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) { const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= M.w || j >= M.h || M.terre[j * M.w + i]) continue; const d = di * di + dj * dj; if (d < dm) { dm = d; mieux = j * M.w + i; } }
    return mieux;
  }
  function lieuCase(k) { const M = lireMasque(), b = M.b, yM = l => Math.log(Math.tan((90 + l) * RAD / 2)), i = k % M.w, j = (k / M.w) | 0, y = yM(b[3]) - (j + 0.5) / M.h * (yM(b[3]) - yM(b[1])); return [b[0] + (i + 0.5) / M.w * (b[2] - b[0]), (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / RAD]; }
  function champMer(c, depuis) {
    const M = lireMasque(), { w, h, terre } = M, n = w * h, k0 = depuis != null ? depuis : merProche(c[0], c[1]); if (k0 < 0) return null;
    const dist = new Float64Array(n).fill(Infinity), avant = new Int32Array(n).fill(-1), tas = [], pas = (M.b[2] - M.b[0]) / w * 111200 * Math.cos((M.b[1] + M.b[3]) / 2 * RAD);
    const pousser = (k, d) => { let i = tas.length; tas.push([d, k]); while (i > 0) { const p = (i - 1) >> 1; if (tas[p][0] <= d) break; tas[i] = tas[p]; i = p; } tas[i] = [d, k]; };
    const tirer = () => { const t = tas[0], x = tas.pop(); if (tas.length) { let i = 0; for (;;) { let f = 2 * i + 1; if (f >= tas.length) break; if (f + 1 < tas.length && tas[f + 1][0] < tas[f][0]) f++; if (tas[f][0] >= x[0]) break; tas[i] = tas[f]; i = f; } tas[i] = x; } return t; };
    dist[k0] = 0; pousser(k0, 0);
    while (tas.length) {
      const [d, k] = tirer(); if (d > dist[k]) continue;
      const i = k % w, j = (k / w) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
        const kk = jj * w + ii; if (terre[kk]) continue;
        if (di && dj && (terre[j * w + ii] || terre[jj * w + i])) continue;   // pas de diagonale par un coin de terre
        const nd = d + (di && dj ? 1.41421 : 1) * pas; if (nd < dist[kk]) { dist[kk] = nd; avant[kk] = k; pousser(kk, nd); }
      }
    }
    /* Un port fermé par sa digue est, sur le masque, un bassin sans issue : si le départ n'atteint presque rien, on
       repart de la maille de mer libre la plus proche (la sortie du port), une fois. */
    if (depuis == null) {
      let atteint = 0, mer = 0; for (let k = 0; k < n; k++) if (!terre[k]) { mer++; if (dist[k] < Infinity) atteint++; }
      if (atteint < mer * 0.5) {
        const i0 = k0 % w, j0 = (k0 / w) | 0; let mieux = -1, dm = Infinity;
        for (let dj = -12; dj <= 12; dj++) for (let di = -12; di <= 12; di++) { const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= w || j >= h) continue; const k = j * w + i; if (terre[k] || dist[k] < Infinity) continue; const d = di * di + dj * dj; if (d < dm) { dm = d; mieux = k; } }
        if (mieux >= 0) return champMer(c, mieux);
      }
    }
    return { dist, avant, k0, c };
  }
  // Le chemin jusqu'à un point : les mailles remontées jusqu'au départ, puis tendues (deux mailles qui se voient sont reliées droit).
  function cheminMer(champ, c) {
    const M = lireMasque(), { w, terre } = M, k1 = merProche(c[0], c[1]); if (!champ || k1 < 0 || !(champ.dist[k1] < Infinity)) return null;
    const ks = []; for (let k = k1; k >= 0; k = champ.avant[k]) ks.push(k); ks.reverse();
    const voit = (a, b) => { const ia = a % w, ja = (a / w) | 0, ib = b % w, jb = (b / w) | 0, n = Math.ceil(Math.hypot(ib - ia, jb - ja) * 2); for (let t = 1; t < n; t++) { const x = ia + (ib - ia) * t / n, y = ja + (jb - ja) * t / n; if (terre[Math.round(y) * w + Math.round(x)]) return false; } return true; };
    const garde2 = [0]; for (let i = 0; i < ks.length - 1;) { let j = ks.length - 1; while (j > i + 1 && !voit(ks[i], ks[j])) j--; garde2.push(j); i = j; }
    const pts = garde2.map(i => lieuCase(ks[i]));
    if (caseMasque(champ.c[0], champ.c[1]) === champ.k0) pts[0] = champ.c.slice(); else pts.unshift(champ.c.slice()); if (caseMasque(c[0], c[1]) === k1) pts[pts.length - 1] = c.slice(); else pts.push(c.slice());
    let d = 0; for (let i = 1; i < pts.length; i++) d += distM(pts[i - 1], pts[i]);
    return { d, pts };
  }
  // Position à la façon des cartes marines et des GPS de bord : degrés et minutes décimales.
  const dm = (v, pos, neg) => { const a = Math.abs(v), d = Math.floor(a), mn = (a - d) * 60; return `${d}° ${fr(mn, 3).padStart(6, '0')}' ${v >= 0 ? pos : neg}`; };
  const positionDM = (lon, lat) => `${dm(lat, 'N', 'S')} · ${dm(lon, 'E', 'O')}`;

  // ---------- Profil des fonds le long d'un tracé ----------
  async function profil(pts, n) {
    const longs = []; let total = 0; for (let k = 1; k < pts.length; k++) { const l = distM(pts[k - 1], pts[k]); longs.push(l); total += l; }
    const out = [];
    for (let i = 0; i < n; i++) {
      let d = total * i / (n - 1), k = 0; while (k < longs.length - 1 && d > longs[k]) { d -= longs[k]; k++; }
      const t = longs[k] ? Math.min(1, d / longs[k]) : 0, lon = pts[k][0] + t * (pts[k + 1][0] - pts[k][0]), lat = pts[k][1] + t * (pts[k + 1][1] - pts[k][1]);
      out.push({ d: total * i / (n - 1), z: await altitude(lon, lat), lon, lat });
    }
    return { points: out, total };
  }
  function svgProfil(p, niveau) {
    const W = 320, H = 118, mg = 26, pts = p.points.filter(q => q.z === q.z); if (pts.length < 2) return '';
    const zmin = Math.min(-5, ...pts.map(q => q.z)), haut = 2, bas = Math.min(zmin * 1.12, -(niveau || 0) - 3);
    const X = d => mg + d / p.total * (W - mg - 6), Y = z => 6 + (haut - z) / (haut - bas) * (H - 22);
    const fond = pts.map((q, i) => `${i ? 'L' : 'M'}${X(q.d).toFixed(1)},${Y(Math.min(q.z, haut)).toFixed(1)}`).join('');
    const pas = -bas > 60 ? 20 : -bas > 25 ? 10 : 5, grad = [];
    for (let v = 0; v >= bas; v -= pas) grad.push(`<line x1="${mg}" x2="${W - 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" opacity="0.15"/><text x="${mg - 4}" y="${Y(v) + 3}" font-size="9" fill="currentColor" opacity="0.7" text-anchor="end">${-v}</text>`);
    const lim = niveau ? `<line x1="${mg}" x2="${W - 6}" y1="${Y(-niveau)}" y2="${Y(-niveau)}" stroke="#e8be5a" stroke-width="1.5" stroke-dasharray="5 3"/><text x="${mg + 4}" y="${Y(-niveau) - 3}" font-size="9" fill="#e8be5a">limite ${niveau} m</text>` : '';
    return `<svg class="pl-profil" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Profil du fond le long du parcours" style="display:block;margin:6px 0">
      <rect x="${mg}" y="${Y(0)}" width="${W - mg - 6}" height="${H - 16 - Y(0)}" fill="rgba(70,150,190,0.38)"/>${grad.join('')}
      <path d="${fond}L${X(p.total)},${H - 16}L${mg},${H - 16}Z" fill="#d9c79e"/><path d="${fond}" fill="none" stroke="#8c7a5c" stroke-width="1.2"/>${lim}
      <text x="${W - 6}" y="${H - 4}" font-size="9" fill="currentColor" opacity="0.75" text-anchor="end">${p.total < 1000 ? Math.round(p.total) + ' m' : fr(p.total / 1000, 2) + ' km'}</text></svg>`;
  }

  // ---------- Mise en forme propre au module ----------
  function styles() {
    if (document.getElementById('pl-styles')) return;
    document.head.append(el('style', { id: 'pl-styles' }, `
      .pl-nuancier { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin: 8px 0 4px; }
      .pl-nuancier div { text-align: center; font-size: 11.5px; color: var(--muted); }
      .pl-nuancier i { display: block; height: 34px; border-radius: 8px; margin-bottom: 3px; box-shadow: 0 0 0 1px rgba(255,255,255,.12) inset; }
      .pl-nuancier b { display: block; color: var(--ink); font-weight: 600; }
      .pl-fiche { display: flex; gap: 10px; align-items: flex-start; background: rgba(255,255,255,.05); border-radius: 10px; padding: 8px; margin: 6px 0; }
      .pl-fiche img { width: 72px; height: 42px; flex: none; background: linear-gradient(#2a6f96, #143a5e); border-radius: 8px; }
      .pl-fiche b { color: var(--gold); } .pl-fiche i { color: var(--muted); font-size: 12px; }
      .pl-fiche p { margin: 3px 0; font-size: 13px; line-height: 1.35; } .pl-fiche small { color: var(--muted); font-size: 11.5px; display: block; }
      .pl-statut { font-size: 10.5px; border: 1px solid var(--gold); color: var(--gold); border-radius: 999px; padding: 0 6px; margin-left: 4px; white-space: nowrap; }
      .pl-liste { display: flex; gap: 6px; overflow-x: auto; padding: 2px 0 6px; scrollbar-width: none; }
      .pl-liste::-webkit-scrollbar { display: none; }
      .pl-liste button { flex: none; border-radius: 12px; padding: 6px 10px; font-size: 12.5px; text-align: left; line-height: 1.2; background: #16233a; }
      .pl-liste button small { display: block; color: var(--muted); font-size: 11px; }
      .pl-h { font: 600 16px var(--titre, Georgia), serif; margin: 8px 0 2px; color: var(--ink); }
      .pl-detail p { margin: 4px 0; font-size: 13.5px; line-height: 1.4; }
      .pl-esp button img { image-rendering: auto; }
      .bulle .pl-ajout { font-size: 12.5px; padding: 4px 10px; }
      .pl-liste button i.pl-e { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; vertical-align: 0; }
      .pl-liste button.loin { opacity: .55; }
      .bureau .reponse .pl-liste.pl-rangs { flex-wrap: wrap; max-height: 236px; overflow-y: auto; }
      .pl-liste button[aria-pressed="true"] { border-color: var(--gold); background: #1d2f4d; color: var(--ink); box-shadow: 0 0 0 1px var(--gold) inset; }
      .pl-appel { display: inline-block; border: 1px solid var(--gold); border-radius: 999px; padding: 8px 14px; color: var(--ink); text-decoration: none; font-weight: 600; background: #16233a; }
      .pl-appel.fort { background: var(--gold); color: #10192a; }
      .pl-pos { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--gold); }
      .pilote .pl-fiche { background: rgba(14,24,40,.86); } .pilote .pl-detail { max-height: 34vh; overflow-y: auto; }
    `));
  }

  // ---------- Installation ----------
  async function installer(app, opts) {
    styles();
    const map = app.map, racine = opts.donnees;
    const [index, fonds, habitats, indexFond] = await Promise.all([
      fetch(racine + 'relief/index.json').then(r => r.json()), fetch(racine + 'fonds.json').then(r => r.json()),
      fetch(racine + 'habitats.json').then(r => r.json()), fetch(racine + 'fond/index.json').then(r => r.ok ? r.json() : null).catch(() => null)]);
    // Les herbiers n'existent que si le script de préparation les a trouvés (fonds.herbiers) : pas de requête perdue sinon.
    // Repères nommés de la côte (relais/plongee_reperes.py), s'ils existent : ils situent les secs et les tombants sans nom.
    const reperes = await fetch(racine + 'reperes.json').then(r => r.ok ? r.json() : []).catch(() => []);
    const pres = c => { let mieux = null, dm = 1500; for (const r of reperes) { const d = distM(c, r); if (d < dm) { dm = d; mieux = r[2]; } } return mieux ? ', ' + mieux : ''; };
    const herbiers = fonds.herbiers ? await fetch(racine + 'herbiers.json').then(r => r.ok ? r.json() : null).catch(() => null) : null;
    D = { racine, index, fonds, habitats, herbiers, indexFond, zt: Math.max(...Object.keys(index.tuiles).map(Number)), zMonde: opts.zoomMonde || 12, zPoissons: opts.zoomPoissons || 13.8, zBancs: opts.zoomBancs || opts.zoomPoissons || 13.8, echellePoissons: opts.echellePoissons || 1, bancsMax: opts.bancsMax || 26,   // une carte pédagogique les veut plus gros et plus nombreux
      nordFerme: opts.nordFerme !== false };
    const NV = fonds.niveaux || { haut: 0, moyen: 0, bas: 0 }, TX = Object.assign({ releve: 'relevé au lidar (1 m)', autre: 'modèle à 100 m : ordre de grandeur', credit: 'Fonds : Litto3D® Shom-IGN, HOMONIM Shom, natures de fond Shom' }, opts.textes || {});
    if (opts.especes) ESPECES = opts.especes;
    MER = NV.moyen;
    const de = k => fonds.features.filter(f => f.properties.k === k);
    D.natures = de('nature'); D.lidar = de('lidar').map(f => f.geometry);
    brancher();
    // Le relief du socle devient celui du secteur : terre et fonds marins. Le modèle de surface (arbres) n'a pas de sens ici.
    app.forcerSolNu(true);
    // Relief déjà affiché (carte ouverte en 3D) : le retirer le temps du changement, sinon MapLibre recoud les tuiles
    // anciennes et nouvelles (« dem dimension mismatch »).
    const terrain = map.getTerrain(); if (terrain) map.setTerrain(null);
    map.getSource('relief').setTiles(['plongee://{z}/{x}/{y}']);
    if (terrain) map.once('idle', () => { if (!map.getTerrain()) map.setTerrain(terrain); });
    const e = index.emprise;
    // Avec l'index des tuiles du fond, les zooms plus fins sont calculés dans la page (« le fond vu de près ») ; sans lui, la carte étire la dernière tuile, comme avant.
    if (indexFond) brancherFond();
    map.addSource('pl-fond', { type: 'raster', tiles: [indexFond ? 'plfond://{z}/{x}/{y}' : racine + 'fond/{z}/{x}/{y}.webp'], tileSize: 512, minzoom: 10, maxzoom: indexFond ? Math.min(17, D.zt + 3) : D.zt, bounds: e, attribution: TX.credit });
    map.addLayer({ id: 'pl-fond', type: 'raster', source: 'pl-fond', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'analyses');
    map.addSource('pl-vect', { type: 'geojson', data: fonds });
    if (herbiers) {
      map.addSource('pl-herbiers', { type: 'geojson', data: herbiers });
      D.herb = [];
      for (const f of herbiers.features) for (const p of f.geometry.coordinates) { const b = [180, 90, -180, -90]; for (const q of p[0]) { if (q[0] < b[0]) b[0] = q[0]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[1] > b[3]) b[3] = q[1]; } D.herb.push({ k: f.properties.k, b, p }); }
    }
    if (herbiers) for (let k = 0; k < NIMG; k++) map.addImage('pl-herb' + k, motifHerbier(k), { pixelRatio: 2 });
    if (herbiers) {
      map.addLayer({ id: 'pl-herbiers', type: 'fill', source: 'pl-herbiers', filter: ['==', ['get', 'k'], 'herbier'], minzoom: 15.6, paint: { 'fill-pattern': 'pl-herb0', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.6, 0, 16.4, 0.8] } }, 'analyses');
      map.addLayer({ id: 'pl-herbiers-aplat', type: 'fill', source: 'pl-herbiers', layout: { visibility: 'none' }, paint: { 'fill-color': ['match', ['get', 'k'], 'herbier', '#2f9a4a', '#b98a5e'], 'fill-opacity': 0.78, 'fill-outline-color': 'rgba(20,50,25,0.5)' } }, 'analyses');
    }
    map.addLayer({ id: 'pl-nature', type: 'fill', source: 'pl-vect', filter: ['==', ['get', 'k'], 'nature'], layout: { visibility: 'none' }, paint: { 'fill-color': ['match', ['get', 'm'], 'roche', '#6b4a3a', 'sable', '#f2d27a', 'vase', '#8fa3b5', '#cccccc'], 'fill-opacity': 0.78, 'fill-antialias': false } }, 'analyses');
    // L'eau lit le relief dans sa propre source (les mêmes tuiles, déjà en mémoire du navigateur) : la carte dessine mieux
    // une teinte et un relief 3D qui ne partagent pas la même source.
    // Au-delà du zoom des tuiles, le relief est recalculé (adouci) jusqu'au zoom 17 plutôt qu'étiré par la carte graphique :
    // très grossie, une maille du relevé laissait voir ses carrés, et sur certains téléphones des anneaux parasites.
    map.addSource('pl-relief', { type: 'raster-dem', tiles: ['plongee://{z}/{x}/{y}'], tileSize: 512, maxzoom: Math.max(D.zt, 17), encoding: 'terrarium' });
    map.setMaxZoom(Math.min(map.getMaxZoom(), 19));   // une maille du relevé fait 3 à 6 m : plus près, il n'y a plus rien à voir
    map.addLayer({ id: 'pl-eau', type: 'color-relief', source: 'pl-relief', paint: { 'color-relief-color': regleEau(MER), 'color-relief-opacity': 1 } }, 'analyses');
    if (herbiers) map.moveLayer('pl-herbiers-aplat', 'pl-eau');   // l'herbier se lit par-dessus le sédiment
    /* Généralisation des isobathes : de loin, les courbes maîtresses seulement (10, 20, 50, 100 m…) ; les intermédiaires
       arrivent à l'échelle d'une baie (5, 30, 40, 60 m), les plus fines (3, 15, 25 m) à celle d'un site. */
    ISO_ECHELLE = ['<=', ['match', ['get', 'p'], [10, 20, 50, 100, 200, 500, 1000], 0, [5, 30, 40, 60, 150, 300], 1, 2], ['step', ['zoom'], 0, 12, 1, 13.5, 2]];
    map.addLayer({ id: 'pl-iso', type: 'line', source: 'pl-vect', filter: ['all', ['==', ['get', 'k'], 'iso'], ISO_ECHELLE], layout: { 'line-join': 'round', visibility: 'none' }, paint: { 'line-color': ['case', ['in', ['get', 'p'], ['literal', [10, 20, 40, 60]]], 'rgba(240,250,255,0.75)', 'rgba(230,245,255,0.4)'], 'line-width': ['case', ['in', ['get', 'p'], ['literal', [10, 20, 40, 60]]], 1.3, 0.7] } }, 'analyses');
    map.addLayer({ id: 'pl-lidar', type: 'line', source: 'pl-vect', filter: ['==', ['get', 'k'], 'lidar'], layout: { visibility: 'none' }, paint: { 'line-color': '#e8be5a', 'line-width': 1.2, 'line-dasharray': [3, 3], 'line-opacity': 0.8 } }, 'analyses');
    map.addLayer({ id: 'pl-iso-txt', type: 'symbol', source: 'pl-vect', filter: ['all', ['==', ['get', 'k'], 'iso'], ['<=', ['get', 'p'], 100], ISO_ECHELLE], minzoom: 13, layout: { visibility: 'none', 'symbol-placement': 'line', 'symbol-spacing': 280, 'text-field': ['concat', ['to-string', ['get', 'p']], ' m'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-max-angle': 30 }, paint: { 'text-color': '#0f2a44', 'text-halo-color': 'rgba(255,255,255,0.85)', 'text-halo-width': 1.4 } });
    // Sites : épaves, obstructions remarquables (les statues), secs, sites gardés.
    const pic = (nom, dessin, w, h) => { const c = document.createElement('canvas'); c.width = w || 40; c.height = h || 40; const x = c.getContext('2d'); dessin(x); map.addImage(nom, x.getImageData(0, 0, c.width, c.height), { pixelRatio: 2 }); };
    pic('pl-epave', x => { x.fillStyle = '#10192a'; x.beginPath(); x.arc(20, 20, 17, 0, 7); x.fill(); x.strokeStyle = '#e8be5a'; x.lineWidth = 2.4; x.lineCap = 'round'; x.beginPath(); x.moveTo(9, 24); x.lineTo(31, 18); x.moveTo(12, 25); x.lineTo(13, 13); x.moveTo(20, 23); x.lineTo(21, 9); x.moveTo(27, 21); x.lineTo(27, 14); x.stroke(); });
    pic('pl-statue', x => { x.fillStyle = '#10192a'; x.beginPath(); x.arc(20, 20, 17, 0, 7); x.fill(); x.fillStyle = '#efe6cf'; x.beginPath(); x.arc(20, 12, 4.2, 0, 7); x.fill(); x.fillRect(16, 17, 8, 13); });
    pic('pl-sec', x => { x.fillStyle = '#10192a'; x.beginPath(); x.arc(20, 20, 15, 0, 7); x.fill(); x.fillStyle = '#9ad0d8'; x.beginPath(); x.moveTo(9, 27); x.lineTo(18, 12); x.lineTo(22, 18); x.lineTo(25, 14); x.lineTo(31, 27); x.closePath(); x.fill(); });
    pic('pl-club', x => { x.fillStyle = '#10192a'; x.beginPath(); x.arc(20, 20, 18, 0, 7); x.fill(); x.save(); x.beginPath(); x.rect(9, 11, 22, 18); x.clip(); x.fillStyle = '#d8382c'; x.fillRect(9, 11, 22, 18); x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.beginPath(); x.moveTo(8, 10); x.lineTo(32, 30); x.stroke(); x.restore(); x.strokeStyle = '#ffffff'; x.lineWidth = 1.2; x.strokeRect(9, 11, 22, 18); });
    pic('pl-tombant', x => { x.fillStyle = '#10192a'; x.beginPath(); x.arc(20, 20, 15, 0, 7); x.fill(); x.strokeStyle = '#9ad0d8'; x.lineWidth = 2.6; x.lineJoin = 'round'; x.lineCap = 'round'; x.beginPath(); x.moveTo(9, 13); x.lineTo(19, 13); x.lineTo(22, 27); x.lineTo(31, 27); x.stroke(); });
    pic('pl-moi', x => { x.fillStyle = '#b8963e'; x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 7 : 16, a = i * Math.PI / 5 - Math.PI / 2; x.lineTo(20 + r * Math.cos(a), 20 + r * Math.sin(a)); } x.closePath(); x.fill(); x.strokeStyle = '#10192a'; x.lineWidth = 2; x.stroke(); });
    for (const sp of ESPECES) for (const g of [false, true]) map.addImage(`pl-${sp.id}-${g ? 'g' : 'd'}`, dessinPoisson(sp, g), { pixelRatio: 2 });
    for (const g of ['cargo', 'peche', 'voilier', 'barge', 'avion', 'canot']) { map.addImage('pl-ep-' + g, dessinEpave(g, false), { pixelRatio: 2 }); map.addImage('pl-ep-' + g + '-b', dessinEpave(g, true), { pixelRatio: 2 }); }
    // Les épaves font partie du paysage du fond : leur silhouette est toujours là, couchée sur le relief, à l'échelle de la carte.
    map.addSource('pl-epaves', { type: 'geojson', data: { type: 'FeatureCollection', features: de('epave').map(f => { const p = f.properties, g = genreEpave(p), brisee = /disloqu|dissémin|deux partie|bris[ée]e|détruite|vestiges/i.test(p.note || ''); return { type: 'Feature', properties: { i: 'pl-ep-' + g[1] + (brisee && g[1] !== 'avion' && g[1] !== 'barge' ? '-b' : ''), cap: capEpave(p) - 90, s: Math.max(0.1, g[2] * 2 * 16384 / (80 * 113550)), nom: p.nom ? casse(p.nom) : '' }, geometry: f.geometry }; }) } });
    map.addLayer({ id: 'pl-epaves', type: 'symbol', source: 'pl-epaves', minzoom: 13, layout: { 'icon-image': ['get', 'i'], 'icon-rotate': ['get', 'cap'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-size': ['interpolate', ['exponential', 2], ['zoom'], 14, ['get', 's'], 19, ['*', 32, ['get', 's']]],
      'text-field': ['step', ['zoom'], '', 14.5, ['get', 'nom']], 'text-font': ['Source Sans Pro Italic'], 'text-size': 11.5, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-optional': true, 'text-allow-overlap': false },
      paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.6, 14.5, 0.95], 'text-color': '#f4e3b0', 'text-halo-color': 'rgba(10,24,44,0.9)', 'text-halo-width': 1.5 } });
    map.addSource('pl-sites', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Les sites par ordre d'importance : de loin, les sites à soi et les grands sites ; les épaves à l'échelle d'une baie ; les secs de près.
    map.addLayer({ id: 'pl-sites', type: 'symbol', source: 'pl-sites', filter: ['<=', ['get', 'rang'], ['step', ['zoom'], 0, 11.8, 1, 13.2, 3]], layout: { visibility: 'none', 'icon-image': ['get', 'i'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 15, 1], 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 13.5, ['get', 'nom']], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11.5, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-optional': true, 'symbol-sort-key': ['get', 'rang'] }, paint: { 'text-color': '#fff', 'text-halo-color': '#10192a', 'text-halo-width': 1.6 } });
    map.addSource('pl-poissons', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'pl-poissons', type: 'symbol', source: 'pl-poissons', layout: { 'icon-image': ['get', 'i'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport', 'icon-size': ['get', 's'], 'icon-offset': ['get', 'o'] } });

    // Animation des herbiers (quand la donnée existe) : une image sur trois de l'horloge, de près seulement.
    let niveau = MER, image = 0;
    const animer = n => {
      if (!herbiers || map.getZoom() < 15.6) return false;
      if (n % 3 === 0) { image = (image + 1) % NIMG; map.setPaintProperty('pl-herbiers', 'fill-pattern', 'pl-herb' + image); }
      return true;
    };
    const relancer = () => { horloge.geste = Date.now(); if (herbiers) horloge.ajouter(animer); horloge.lancer(); };
    for (const ev of ['movestart', 'zoomend', 'click']) map.on(ev, relancer);
    relancer();
    const sim = simulation(app);

    // ----- Sites -----
    const SITES_CLE = 'cartes.' + (opts.id || 'plongee') + '.sites';
    /* Carte d'un club (opts.club) : { nom, depart: { nom, c }, vitesse (nœuds), sites: [{ nom, c, prof: [haut, bas], niveau, note }] }.
       Les sites du club s'ajoutent à ceux que la carte trouve seule ; le départ sert au thème « Sortie ». */
    const CLUB = opts.club || null;
    const GENRE = { epave: 'épave', statue: 'statues', sec: 'sec', tombant: 'tombant', moi: 'mon site', club: CLUB ? 'site du club' : 'site' };
    let mesSites = garde.lire(SITES_CLE, []);
    // Un lien partagé (?sites=…) apporte les sites d'un autre : ils s'ajoutent aux siens, sans doublon.
    try {
      const p = new URLSearchParams(location.search).get('sites');
      if (p) { const recus = JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/'))))); let n = 0; for (const s of recus) if (!mesSites.some(t => distM(t.c, s.c) < 5 && t.nom === s.nom)) { mesSites.push(s); n++; } garde.ecrire(SITES_CLE, mesSites); if (n) setTimeout(() => { app.occupe(true, n + ' site' + (n > 1 ? 's' : '') + ' reçu' + (n > 1 ? 's' : '') + ' et ajouté' + (n > 1 ? 's' : '')); setTimeout(() => app.occupe(false), 3000); }, 1200); }
    } catch (err) { /* lien abîmé */ }
    const nomEpave = p => p.nom ? casse(p.nom) : (p.type && !/inconnu/i.test(p.type) ? p.type : 'Épave');
    function tousSites() {
      const l = [];
      for (const f of de('epave')) { const p = f.properties; l.push({ id: 'e' + p.id, type: 'epave', nom: nomEpave(p), c: f.geometry.coordinates, p, rang: 1 }); }
      const statues = de('obstruction').filter(f => /statue/i.test(f.properties.note || ''));
      if (statues.length) { const c = statues.reduce((a, f) => [a[0] + f.geometry.coordinates[0] / statues.length, a[1] + f.geometry.coordinates[1] / statues.length], [0, 0]); l.push({ id: 'statues', type: 'statue', nom: 'Écomusée sous-marin', c, p: { n: statues.length, noms: statues.map(f => (/"([^"]+)"/.exec(f.properties.note) || [])[1]).filter(Boolean) }, rang: 0 }); }
      de('sec').slice(0, CLUB ? 71 : 30).forEach((f, i) => l.push({ id: 's' + i, type: 'sec', nom: 'Sec à ' + m(Math.max(0, f.properties.p + MER)) + pres(f.geometry.coordinates), c: f.geometry.coordinates, p: f.properties, rang: 3 }));
      // Tombants : là où le relevé descend d'un coup. Le point est le milieu du contour.
      de('tombant').forEach((f, i) => { const r = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0], c = r.reduce((a, q) => [a[0] + q[0] / r.length, a[1] + q[1] / r.length], [0, 0]), q = f.properties; l.push({ id: 't' + i, type: 'tombant', nom: `Tombant de ${m(Math.max(0, q.haut))} à ${m(q.bas)}${pres(c)}`, c, p: q, rang: 3 }); });
      if (CLUB) (CLUB.sites || []).forEach((s, i) => l.push({ id: 'c' + i, type: 'club', nom: s.nom, c: s.c, p: s, rang: -1 }));
      mesSites.forEach((s, i) => l.push({ id: 'm' + i, type: 'moi', nom: s.nom, c: s.c, p: s, rang: -1 }));
      return l;
    }
    function dessinerSites() {
      map.getSource('pl-sites').setData({ type: 'FeatureCollection', features: tousSites().map(s => ({ type: 'Feature', properties: { id: s.id, nom: s.nom, i: 'pl-' + s.type, rang: s.rang }, geometry: { type: 'Point', coordinates: s.c } })) });
    }
    dessinerSites();
    const lienSites = () => { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('sites', btoa(unescape(encodeURIComponent(JSON.stringify(mesSites)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')); return u.toString(); };

    // ----- Conditions (Open-Meteo), partagées par les thèmes -----
    let meteo = null, meteoT = 0;
    async function conditions() {
      if (meteo && Date.now() - meteoT < 30 * 60000) return meteo;
      const [lo, la] = opts.centreMeteo, F = encodeURIComponent(opts.fuseau);
      const [mer, air] = await Promise.all([
        app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${la}&longitude=${lo}&hourly=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,wind_wave_height,sea_surface_temperature,ocean_current_velocity,ocean_current_direction&timezone=${F}&forecast_days=4`),
        app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,cloud_cover&daily=sunrise,sunset&wind_speed_unit=kn&timezone=${F}&forecast_days=4`)]);
      if (!mer && !air) return null;
      meteo = { mer, air }; meteoT = Date.now(); return meteo;
    }
    const heureIdx = (h, iso) => { const k = h.time.indexOf(iso); return k; };
    // Heure ronde dans le fuseau de la carte (celui des prévisions), quel que soit celui de l'appareil.
    const isoHeure = d => d.toLocaleString('sv-SE', { timeZone: opts.fuseau, hour12: false }).slice(0, 13).replace(' ', 'T') + ':00';
    function lireHeure(M, iso) {
      const r = {};
      if (M.mer) { const h = M.mer.hourly, k = heureIdx(h, iso); if (k >= 0) Object.assign(r, { vague: h.wave_height[k], dirVague: h.wave_direction[k], periode: h.wave_period[k], houle: h.swell_wave_height[k], dirHoule: h.swell_wave_direction[k], periodeHoule: h.swell_wave_period[k], eau: h.sea_surface_temperature[k], courant: h.ocean_current_velocity ? h.ocean_current_velocity[k] : null, dirCourant: h.ocean_current_direction ? h.ocean_current_direction[k] : null }); }
      if (M.air) { const h = M.air.hourly, k = heureIdx(h, iso); if (k >= 0) Object.assign(r, { vent: h.wind_speed_10m[k], dirVent: h.wind_direction_10m[k], rafales: h.wind_gusts_10m[k], nuages: h.cloud_cover[k] }); }
      return r;
    }
    const dirMer = r => r.vague == null ? null : (r.houle != null && r.houle >= 0.5 * r.vague ? r.dirHoule : r.dirVague);

    // ---------- Thèmes ----------
    const themes = {};
    // La fiche d'un site, écrite dans le .pl-detail du thème qui la demande (Sites, Sortie).
    let choisi = null;
    async function decrire(s, q) {
      const c = q._c; if (!c) return; choisi = s;
      c.querySelector('.pl-detail').innerHTML = `<h3 class="pl-h">${propre(s.nom)}</h3><p class="petit2">Lecture du fond…</p>`;   // le nom tout de suite, le reste quand le relief est lu
        const [lon, lat] = s.c, z = await altitude(lon, lat), n = natureEn(lon, lat), lid = dansLidar(lon, lat);
        // Autour du site, 150 m : le plus haut et le plus profond, pour lire le dénivelé.
        let hmin = Infinity, hmax = -Infinity; const tours = [];
        for (let a = 0; a < 16; a++) for (const r of [40, 90, 150]) tours.push(altitude(lon + r * Math.cos(a * Math.PI / 8) / (111200 * Math.cos(lat * RAD)), lat + r * Math.sin(a * Math.PI / 8) / 111200));
        for (const v of await Promise.all(tours)) if (v === v) { hmin = Math.min(hmin, v); hmax = Math.max(hmax, v); }
        if (app.active !== q || choisi !== s) return;
        const p = s.p || {}, lignes = [];
        if (z === z) lignes.push(`<b>${z < 0 ? m(-z) : horsEau(z).toLowerCase()}</b> au point${hmin < Infinity ? `, de ${hmax >= 0 ? 'la surface' : m(-hmax)} à ${m(-hmin)} dans un rayon de 150 m` : ''}${lid ? '' : ' (hors relevé fin)'}.`);
        if (n) lignes.push(`Fond : ${n.t.toLowerCase()}.`);
        lignes.push(`<span class="petit2">Position : <span class="pl-pos">${positionDM(lon, lat)}</span>${s.type === 'epave' || s.type === 'club' ? '' : ' (lue sur la carte)'}</span>`);
        if (s.type === 'epave') { if (p.type) lignes.push(`${p.type}${p.brassiage != null ? ', brassiage ' + fr(p.brassiage) + ' m (hauteur d\'eau sur l\'épave)' : ''}.`); if (p.note) lignes.push(`<span class="petit2">${propre(p.note)}</span>`); if (p.precis) lignes.push(`Position à ${Math.round(p.precis)} m près.`); }
        if (s.type === 'statue') lignes.push(`${p.n} statues immergées${p.noms && p.noms.length ? ' (' + p.noms.join(', ') + ')' : ''}, au large de l'île Sainte-Marguerite. Peu profond : accessible en randonnée palmée.`);
        if (s.type === 'tombant') lignes.push(`Le fond passe de ${m(Math.max(0, p.haut))} à ${m(p.bas)} sur quelques dizaines de mètres.`);
        if (s.type === 'club') { if (p.prof) lignes.push(`Plongée de <b>${m(p.prof[0])}</b> à <b>${m(p.prof[1])}</b>${p.niveau ? ` · ${propre(p.niveau)}` : ''}.`); else if (p.niveau) lignes.push(propre(p.niveau) + '.'); if (p.note) lignes.push(propre(p.note)); }
        if (s.type === 'sec') lignes.push(`Sommet à ${m(Math.max(0, s.p.p + MER))}, qui domine ses abords de ${m(s.p.h)}.`);
        if (T) lignes.push(`<span class="petit2">${phraseMaree()} Ces hauteurs d'eau sont celles de cette heure.</span>`);
        const niv = z < 0 ? (-hmin <= 6 ? 'accessible dès le baptême' : -hmin <= 20 ? 'dans la limite du niveau 1' : -hmin <= 40 ? 'jusqu\'au niveau 2' : 'descend au-delà de 40 m') : '';
        if (niv) lignes.push(`Profondeur la plus forte alentour : ${niv}.`);
        const M = await conditions(); let cond = '';
        if (M && app.active === q && choisi === s) {
          const r = lireHeure(M, isoHeure(new Date())), dir = dirMer(r);
          if (r.vague != null) {
            const ab = abri(dir), mm = lireMasque(), i = Math.floor((lon - mm.b[0]) / (mm.b[2] - mm.b[0]) * mm.w), yM = l => Math.log(Math.tan((90 + l) * RAD / 2)), j = Math.floor((yM(mm.b[3]) - yM(lat)) / (yM(mm.b[3]) - yM(mm.b[1])) * mm.h);
            const f = i >= 0 && j >= 0 && i < mm.w && j < mm.h ? ab.fetch[j * mm.w + i] : NaN;
            cond = `Maintenant : vagues ${fr(r.vague, 1)} m venant ${duCap(dir)}${r.vent != null ? `, vent ${Math.round(r.vent)} nœuds ${duCap(r.dirVent)}` : ''}${r.eau != null ? `, eau à ${Math.round(r.eau)} °C` : ''}${f === f ? ` : site <span class="fort">${exposition(f, r.vague)}</span>` : ''}.`;
          }
        }
        c.querySelector('.pl-detail').innerHTML = `<h3 class="pl-h">${propre(s.nom)}</h3>${lignes.map(l => `<p>${l}</p>`).join('')}${cond ? `<p>${cond}</p>` : ''}
          <div class="puces"><button class="pl-y">Y aller</button><button class="pl-trajet">Tracer un parcours d'ici</button>${s.type === 'moi' ? '<button class="pl-oublier">Retirer ce site</button>' : ''}</div>`;
        c.querySelector('.pl-y').onclick = () => map.easeTo({ center: s.c, zoom: 16.2, pitch: 60, duration: 1400 });
        c.querySelector('.pl-trajet').onclick = () => { themes.parcours.depart = s.c; app.choisir(themes.parcours); };
        const ou = c.querySelector('.pl-oublier'); if (ou) ou.onclick = () => { mesSites = mesSites.filter(t => t !== s.p); garde.ecrire(SITES_CLE, mesSites); dessinerSites(); if (q.lister) q.lister(); c.querySelector('.pl-detail').innerHTML = ''; app.sansBulle(); };
      }

    const aide = {
      profondeurs: 'Profondeurs en mètres sous le niveau moyen de la mer (Litto3D, IGN 69 ; à quelques décimètres du zéro des cartes marines en Méditerranée). Le fond est le relevé Litto3D du Shom et de l\'IGN (2015) : un lidar aéroporté qui traverse l\'eau claire et relève le fond au mètre, jusqu\'à une quarantaine de mètres ici (pointillé doré). Plus loin et plus profond, c\'est le modèle HOMONIM du Shom, à 100 m : formes générales seulement. Faire baisser le niveau ne déplace rien : la carte retire la teinte de l\'eau au-dessus du niveau choisi, et le fond apparaît à sec, avec les couleurs de la carte des natures de fond du Shom (sable, roche, vase), le vert des herbiers de posidonie (inventaire de l\'OFB) et l\'ombrage du relief. Les teintes gardent leur profondeur vraie. Les isobathes sont retracées sur le relief lissé à une dizaine de mètres ; une roche isolée, une ancre, une épave récente peuvent manquer. Le menu propose un relief accentué, utile sous l\'eau où les pentes sont douces. Ni carte marine ni instrument de navigation.',
      lumiere: 'L\'eau absorbe les couleurs dans l\'ordre : le rouge dès les premiers mètres, puis l\'orange et le jaune ; le vert et le bleu vont loin. Calcul pour une eau très claire (coefficients d\'absorption de l\'eau pure, Pope et Fry 1997), sur le trajet de la lumière de la surface au fond ; une eau chargée ou un ciel couvert assombrissent bien davantage. La part de lumière tient compte de la hauteur du soleil, calculée pour le jour et l\'heure.',
      poissons: 'Les espèces sont placées là où leur milieu existe (nature du fond, profondeur, pente), sur des points tous les 70 m de la zone du lidar. Personne ne cartographie les poissons : la carte montre ce qu\'on peut croiser, pas ce qui est là. Les dessins sont des pictogrammes ; tailles et vitesses sont pensées pour l\'écran. L\'herbier de posidonie, refuge de nombreuses espèces, est un milieu à part : il vient de l\'inventaire de l\'Office français de la biodiversité.',
      natures: 'Natures de fond au 1/50 000 du Shom (Licence Ouverte) : sédiment et roche relevés par prélèvements et levés anciens, généralisés. À cette échelle, une limite peut être décalée de plusieurs dizaines de mètres, et une tête de roche dans le sable n\'y figure pas : le relief du lidar la montre souvent mieux. Herbiers de posidonie : inventaire de l\'Office français de la biodiversité (programme Life Marha, Licence Ouverte), qui rassemble des cartographies de plusieurs producteurs, ici surtout Andromède Océanologie (levés de 2004 à 2010) et Semantic TS (2019). L\'herbier vivant est une prairie de plantes à fleurs, protégée ; la matte morte est le tapis de racines qui reste là où l\'herbier a disparu. Un herbier bouge peu, mais ces levés ont quinze ans pour la plupart : la limite a pu reculer par endroits.',
      sites: 'Épaves et obstructions : base du Shom (CC BY-SA 4.0), avec la précision de position annoncée. Secs : sommets sous-marins repérés par la carte dans le relief du lidar, qui dominent leurs alentours d\'au moins 4 m. Les sites que tu ajoutes restent dans ce téléphone ; « Partager » les envoie par un lien. Aucun site n\'est une autorisation : zones protégées, chenaux et mouillages réglementés restent à vérifier.',
      parcours: 'Le profil lit le relief au pas de 3,5 m (lidar) le long du tracé. La durée suppose un groupe de plongeurs qui palme tranquillement, autour de 10 m par minute, sans les paliers : elle donne un ordre de grandeur pour choisir un parcours, pas un temps de plongée. Ni la carte ni ce calcul ne remplacent le directeur de plongée, les tables ou l\'ordinateur.',
      niveaux: 'Repères de profondeur maximale de la Fédération française d\'études et de sports sous-marins : baptême 6 m ; niveau 1 jusqu\'à 20 m encadré ; niveau 2 jusqu\'à 40 m encadré (20 m en autonomie) ; niveau 3 jusqu\'à 60 m en autonomie. Les conditions du jour, l\'expérience et le directeur de plongée décident : ces lignes servent à lire le relief autour d\'un site.',
      conditions: 'Prévision Open-Meteo : vagues, houle, température de l\'eau et courant (modèles de vagues et d\'océan, maille de plusieurs kilomètres), vent (modèles de Météo-France). Ces chiffres valent pour un seul point, marqué sur la carte avec la flèche du vent : à l\'échelle du secteur, le vent et les vagues du large changent peu, c\'est l\'abri de la côte qui fait la différence. Chaque classe d\'exposition se masque en touchant la légende. L\'abri compare, pour chaque endroit de la mer, la longueur d\'eau libre dans la direction d\'où viennent les vagues (le fetch) : un cap ou une île devant soi abrite. Les crêtes dessinées avancent dans le sens des vagues, plus serrées quand la période est courte, plus marquées quand la mer est haute ; elles s\'effacent à l\'abri. La diffraction autour des pointes et le ressac le long des falaises ne sont pas calculés. La visibilité sous l\'eau n\'est prévue par personne : elle dépend du plancton, des pluies et des derniers coups de vent.'
    };
    aide.sortie = 'Pour l\'heure choisie, la carte classe les sites : d\'abord ceux que le niveau choisi permet, puis les plus abrités, puis les plus proches. L\'abri est le même calcul que dans « Conditions » : la longueur d\'eau libre dans la direction d\'où viennent les vagues, pour la mer prévue au point marqué. La distance est le plus court chemin sur l\'eau depuis le départ, en contournant la côte sur un masque terre-mer à mailles de 60 m ; le temps vaut pour la vitesse choisie, mer plate. Les profondeurs sont celles du relevé au point du site (ou celles que le club a notées). Ce classement aide à préparer : le directeur de plongée décide, sur place, avec la météo marine officielle.';
    aide.secours = 'En mer, l\'alerte passe par le CROSS (centre régional opérationnel de surveillance et de sauvetage) : canal 16 de la VHF, ou le 196 depuis un téléphone. C\'est lui qui coordonne les secours et l\'évacuation, avec l\'avis d\'un médecin, vers un caisson hyperbare s\'il le faut. La position est donnée en degrés et minutes décimales, comme sur un GPS de bord ; celle du téléphone est précise à quelques mètres en mer, à condition d\'avoir autorisé la localisation. Cette page ne remplace ni la formation aux premiers secours en plongée, ni le plan de secours du club, ni la fiche d\'évacuation à bord.';
    const poserEau = (N, k) => map.setPaintProperty('pl-eau', 'color-relief-color', regleEau(N, k));
    Object.assign(aide, opts.aide || {});
    const ouvrir3d = () => { if (!app.relief3d) app.mettre3d(true); };
    /* Marée (cartes de la Manche et de l'Atlantique) : le niveau de la mer est celui de l'instant. Il est relu à
       l'ouverture de chaque thème ; si le modèle ne répond pas, la carte se tient au niveau moyen et le dit. */
    const T = opts.maree && S.maree ? S.maree.creer(app, opts.maree) : null;
    let serie = null, marePanne = false;
    const hhmm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: opts.fuseau }).replace(':', ' h ');
    const cote = v => (v >= 0 ? '+' : '−') + fr(Math.abs(v), 1) + ' m';
    async function majMer(t) {
      if (!T) return;
      if (!serie) { try { serie = await T.lire(); } catch (e) { serie = null; } }
      const v = serie ? T.niveau(serie, t || Date.now()) : NaN;
      marePanne = !(v === v); MER = marePanne ? NV.moyen : v; niveau = MER; poserEau(MER);
    }
    // La marée en une phrase : niveau, sens, prochaine étale.
    function phraseMaree(t) {
      if (!T) return '';
      if (!serie || marePanne) return 'Le modèle de marée ne répond pas : la carte montre la mer à son niveau moyen.';
      t = t || Date.now(); const monte = T.niveau(serie, t + 6e5) > T.niveau(serie, t), ex = T.extremes(serie, t, t + 14 * 36e5)[0];
      return `Mer à ${cote(T.niveau(serie, t))}, elle ${monte ? 'monte' : 'descend'}` + (ex ? ` ; ${ex.pm ? 'pleine' : 'basse'} mer vers ${hhmm(ex.t)} (${cote(ex.h)}).` : '.');
    }
    // Ce qui dépasse de l'eau : la terre ferme, ou l'estran que la marée découvre.
    const horsEau = z => T && z + MER < NV.haut ? 'Estran, découvert à cette heure' : 'À terre';
    const montrer = (ids, oui) => ids.forEach(id => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none'); });
    const aireDecouverte = N => D.fonds.aires.slice(0, Math.max(0, Math.min(100, Math.round(NV.haut - N)))).reduce((a, b) => a + b, 0);
    const lidarTotal = D.fonds.aires.reduce((a, b) => a + b, 0);

    // --- Profondeurs, et le niveau de la mer que l'on fait varier ---
    /* Sans marée : les teintes gardent leur profondeur vraie, et le curseur fait baisser la mer jusqu'à la vider.
       Avec la marée : les teintes donnent la hauteur d'eau sous le niveau choisi (celui de maintenant, d'une basse ou
       d'une pleine mer), et le curseur va de la mer vidée à la plus haute mer. */
    const FOND_MIN = T ? -45 : -100;
    themes.profondeurs = (() => {
      let anim = null, etales = [];
      const q = { theme: 'Profondeurs', libelle: 'Quelle profondeur ?', aide: aide.profondeurs };
      const maj = c => {
        map.setPaintProperty('pl-eau', 'color-relief-color', T ? decaler(regleBandes(0), niveau) : regleBandes(niveau));
        if (!T) for (const id of ['pl-iso', 'pl-iso-txt']) map.setFilter(id, ['all', ['==', ['get', 'k'], 'iso'], ['>', ['get', 'p'], -niveau], ISO_ECHELLE, ...(id === 'pl-iso-txt' ? [['<=', ['get', 'p'], 100]] : [])]);
        const sec = fr(aireDecouverte(niveau), 1);
        if (T) {
          c.querySelector('.v-n').textContent = cote(niveau);
          const ici = Math.abs(niveau - MER) < 0.05;
          c.querySelector('.etat').innerHTML = niveau <= FOND_MIN + 0.5 ? 'Mer vidée : toute la baie est à sec.' : ici ? `${phraseMaree()} Les teintes donnent la hauteur d'eau à cette heure ; touche la mer pour la lire.` : `Mer à <span class="fort">${cote(niveau)}</span> : ${sec} km² d'estran et de fonds à sec. Les teintes donnent la hauteur d'eau sous ce niveau.`;
        } else {
          c.querySelector('.v-n').textContent = niveau === 0 ? 'mer pleine' : '−' + Math.round(-niveau) + ' m';
          c.querySelector('.etat').innerHTML = niveau === 0 ? 'Touche la mer pour lire la profondeur. Fais baisser le niveau pour voir le fond à sec.' : niveau <= -100 ? 'Mer vidée : tout le plateau relevé au lidar est à sec, le large reste en eau.' : `Mer baissée de <span class="fort">${Math.round(-niveau)} m</span> : ${sec} km² de fond à sec, sur les ${fr(lidarTotal, 0)} km² relevés au lidar.`;
        }
      };
      q.ouvrir = async (app) => {
        ouvrir3d(); map.setPaintProperty('pl-eau', 'color-relief-opacity', 0.82); montrer(T ? ['pl-lidar'] : ['pl-iso', 'pl-iso-txt', 'pl-lidar'], true);
        if (T && serie && !marePanne) etales = T.extremes(serie, Date.now(), Date.now() + 26 * 36e5);
        const bm = etales.find(e => !e.pm), pm = etales.find(e => e.pm);
        const boutons = T ? `<button class="pl-now">Maintenant</button>${bm ? `<button class="pl-bm">Basse mer ${hhmm(bm.t)}</button>` : ''}${pm ? `<button class="pl-pm">Pleine mer ${hhmm(pm.t)}</button>` : ''}<button class="pl-vide">Vidée</button>`
          : '<button class="pl-plein">Mer pleine</button><button class="pl-m20">−20 m</button><button class="pl-vide">Vidée</button><button class="pl-anim">▶ Vider doucement</button>';
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p>
          <div class="ligne"><label style="min-width:84px">Niveau</label><input type="range" class="n" min="${FOND_MIN}" max="${T ? NV.haut : 0}" step="${T ? 0.1 : 1}" value="${niveau}" style="flex:1"><span class="fort v-n" style="min-width:84px;text-align:right"></span></div>
          <div class="puces">${boutons}</div>
          <div class="legende">${BANDES.filter(b => !T || b[0] < 60).map((b, i) => `<span><i style="background:${b[1]}"></i>${BANDES[i + 1] && (!T || BANDES[i + 1][0] <= 60) ? b[0] + '–' + BANDES[i + 1][0] + ' m' : 'plus de ' + b[0] + ' m'}</span>`).join('')}${T ? '' : '<span><i style="background:transparent;border:1.5px dashed #e8be5a"></i>limite du lidar</span>'}</div>`);
        const r = c.querySelector('.n');
        const aller = v => { niveau = v; r.value = v; maj(c); };
        r.oninput = () => { if (anim) { cancelAnimationFrame(anim); anim = null; } aller(+r.value); };
        const clic = (sel, f) => { const b = c.querySelector(sel); if (b) b.onclick = f; };
        clic('.pl-plein', () => aller(0)); clic('.pl-m20', () => aller(-20)); clic('.pl-vide', () => aller(FOND_MIN));
        clic('.pl-now', () => aller(MER)); clic('.pl-bm', () => aller(bm.h)); clic('.pl-pm', () => aller(pm.h));
        clic('.pl-anim', () => {
          if (anim) { cancelAnimationFrame(anim); anim = null; return; }
          const t0 = performance.now(), de = niveau < -95 ? 0 : niveau, a = -100, duree = 9000 * (de - a) / 100 + 500;
          if (de === 0) aller(0);
          const pas = t => { const u = Math.min(1, (t - t0) / duree), v = de + (a - de) * (u * u * (3 - 2 * u)); aller(Math.round(v)); if (u < 1 && app.active === q) anim = requestAnimationFrame(pas); else anim = null; };
          anim = requestAnimationFrame(pas);
        });
        maj(c);
      };
      q.toucher = async (app, ll) => {
        const abs = await altitudeAbs(ll.lng, ll.lat), n = natureEn(ll.lng, ll.lat), lid = dansLidar(ll.lng, ll.lat);
        if (abs !== abs) { app.bulle(ll, 'Hors du secteur relevé'); return; }
        const detail = `${n ? n.t.toLowerCase() + ' · ' : ''}${lid ? TX.releve : TX.autre}`;
        if (T) {
          if (abs >= NV.haut) { app.bulle(ll, 'À terre'); return; }
          app.bulle(ll, abs < niveau ? `<span class="fort">${m(niveau - abs)}</span> d'eau<small>${detail}</small>` : `À sec, ${m(abs - niveau)} au-dessus de l'eau<small>${detail}</small>`);
          return;
        }
        if (abs >= 0) { app.bulle(ll, `À terre<small>${m(abs)} d'altitude</small>`); return; }
        app.bulle(ll, `<span class="fort">${m(-abs)}</span> de fond${abs > niveau ? ', à sec ici' : ''}<small>${detail}</small>`);
      };
      // La mer revient à son niveau en quittant le thème : les autres thèmes se lisent à la mer du moment.
      q.fermer = () => { if (anim) cancelAnimationFrame(anim); anim = null; niveau = MER; poserEau(MER); map.setPaintProperty('pl-eau', 'color-relief-opacity', 1); montrer(['pl-iso', 'pl-iso-txt', 'pl-lidar'], false); };
      return q;
    })();

    // --- Lumière : couleurs au fond ---
    themes.lumiere = (() => {
      // Absorption de l'eau pure (m⁻¹), Pope et Fry 1997, et un peu de diffusion : rouge, orange, jaune, vert, bleu.
      const BANDE = [['rouge', 650, 0.35, [210, 40, 40]], ['orange', 600, 0.23, [240, 140, 30]], ['jaune', 575, 0.09, [240, 210, 40]], ['vert', 525, 0.05, [60, 170, 80]], ['bleu', 470, 0.02, [40, 110, 210]]];
      let prof = 10;
      const q = { theme: 'Lumière', libelle: 'Quelles couleurs au fond ?', aide: aide.lumiere };
      // « trouble » : ce que l'eau ajoute à l'absorption de l'eau pure (particules, plancton), le même pour toutes les couleurs.
      const trouble = opts.trouble == null ? 0.012 : opts.trouble, reste = (k, d) => Math.exp(-(k + trouble) * d);
      const maj = c => {
        const d = prof, sol = app.soleil(new Date(), opts.centreMeteo[1], opts.centreMeteo[0]), h = sol.hauteur != null ? sol.hauteur : sol.alt;
        const vu = BANDE.map(b => [b[0], reste(b[2], d * 1.15), b[3]]);
        c.querySelector('.v-p').textContent = d + ' m';
        c.querySelector('.pl-nuancier').innerHTML = vu.map(v => { const f = Math.max(0.04, v[1]), col = v[2].map((x, i) => Math.round(x * f + [8, 30, 60][i] * (1 - f) * 0.6)); return `<div><i style="background:rgb(${col})"></i><b>${v[0]}</b><span>${Math.round(v[1] * 100)} %</span></div>`; }).join('');
        const perdue = vu.filter(v => v[1] < 0.1).map(v => v[0]);
        const totale = Math.exp(-(0.048 + trouble) * d) * Math.max(0, Math.sin((h || 0) * RAD));
        c.querySelector('.etat').innerHTML = d === 0 ? 'En surface, toutes les couleurs sont là.' : `À <span class="fort">${d} m</span>, ${perdue.length ? 'il ne reste presque plus ' + perdue.map(n => /^[aeiou]/.test(n) ? 'd\'' + n : 'de ' + n).join(' ni ') : 'toutes les couleurs restent visibles, déjà ternies'} : un objet rouge paraît ${vu[0][1] < 0.1 ? 'brun ou noir' : 'sombre'}.`;
        c.querySelector('.pl-soleil').textContent = h > 0 ? `Soleil à ${Math.round(h)}° maintenant : au fond, environ ${Math.max(1, Math.round(totale * 100))} % de la lumière d'un plein soleil au zénith en surface.` : 'Soleil couché : sous l\'eau, seule la lampe rend les couleurs.';
        // Sur la carte : la mer à son niveau, et une ligne d'or le long de la profondeur choisie.
        map.setPaintProperty('pl-eau', 'color-relief-color', decaler(regleLigne(d), MER));
      };
      q.ouvrir = async (app) => {
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p>
          <div class="ligne"><label style="min-width:84px">Profondeur</label><input type="range" class="p" min="0" max="40" step="1" value="${prof}" style="flex:1"><span class="fort v-p" style="min-width:56px;text-align:right"></span></div>
          <div class="pl-nuancier"></div><p class="petit2 pl-soleil"></p>`);
        c.querySelector('.p').oninput = e => { prof = +e.target.value; maj(c); };
        maj(c);
      };
      // Au point touché : la profondeur du fond, et ce qu'il y reste de chaque couleur.
      q.toucher = async (app, ll) => {
        const z = await altitude(ll.lng, ll.lat); if (app.active !== q) return;
        if (!(z === z) || z >= 0) { app.bulle(ll, z >= 0 ? horsEau(z) : 'Hors du secteur'); return; }
        const d = -z, vu = BANDE.map(b => [b[0], reste(b[2], d * 1.15)]), perdue = vu.filter(v => v[1] < 0.1).map(v => v[0]);
        app.bulle(ll, `<span class="fort">${m(d)}</span> de fond<small>${vu.map(v => v[0] + ' ' + Math.round(v[1] * 100) + ' %').join(' · ')}</small><small>${perdue.length ? 'ici, plus ' + perdue.map(n => /^[aeiou]/.test(n) ? 'd\'' + n : 'de ' + n).join(' ni ') + ' sans lampe' : 'toutes les couleurs y sont encore visibles'}</small>`);
      };
      q.plein = () => ({ bloc: '.pl-nuancier' });
      q.fermer = () => poserEau(niveau);
      return q;
    })();

    // --- Poissons : qui vit ici ? ---
    themes.poissons = (() => {
      let filtre = null, milieuDe = null;
      const q = { theme: 'Poissons', libelle: 'Qui vit ici ?', aide: aide.poissons };
      /* Milieu d'une espèce : une tache dorée aux bords fondus sur les points où la carte peut la placer (nature du fond,
         profondeur avec la mer du moment, pente), visible de loin comme de près. La carte des fonds est généralisée (des
         limites décalées de plus de cent mètres) : un contour net prétendrait une précision qu'elle n'a pas. */
      const pasHab = (() => { const la = [...new Set(D.habitats.slice(0, 4000).map(h => h[1]))].sort((x, y) => x - y); let d = 1; for (let i = 1; i < la.length; i++) d = Math.min(d, la[i] - la[i - 1] || 1); return d * 111200; })();
      /* Contour du milieu : les points d'habitat sont sur une grille régulière ; on y marque ceux qui conviennent, on adoucit
         d'un flou de 3 × 3, et la courbe du demi-niveau, interpolée entre les mailles, donne un contour sans marches.
         Courbes mises bout à bout en lignes, comme les isohyètes de la pluie. */
      const pasLon = (() => { const lo = [...new Set(D.habitats.slice(0, 4000).map(h => h[0]))].sort((x, y) => x - y); let d = 1; for (let i = 1; i < lo.length; i++) d = Math.min(d, lo[i] - lo[i - 1] || 1); return d; })(), pasLat = pasHab / 111200;
      function contour(feats) {
        let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
        for (const f of feats) { const [x, y] = f.geometry.coordinates; if (x < o) o = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
        o -= 2 * pasLon; s -= 2 * pasLat; e += 2 * pasLon; n += 2 * pasLat;
        const W = Math.round((e - o) / pasLon) + 1, H = Math.round((n - s) / pasLat) + 1; if (W * H > 4e6) return [];
        const m = new Float32Array(W * H), z = new Float32Array(W * H);
        for (const f of feats) { const [x, y] = f.geometry.coordinates; m[Math.round((n - y) / pasLat) * W + Math.round((x - o) / pasLon)] = 1; }
        for (let Y = 1; Y < H - 1; Y++) for (let X = 1; X < W - 1; X++) { let t = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) t += m[(Y + a) * W + X + b] * (a && b ? 0.5 : 1); z[Y * W + X] = t / 7; }
        const xy = (X, Y) => [+(o + X * pasLon).toFixed(6), +(n - Y * pasLat).toFixed(6)], segs = [], niv = 0.42;
        const mil = (X1, Y1, v1, X2, Y2, v2) => { const t = (niv - v1) / (v2 - v1); return xy(X1 + t * (X2 - X1), Y1 + t * (Y2 - Y1)); };
        for (let Y = 0; Y < H - 1; Y++) for (let X = 0; X < W - 1; X++) {
          const a = z[Y * W + X], b = z[Y * W + X + 1], c = z[(Y + 1) * W + X + 1], d = z[(Y + 1) * W + X];
          const ha = (a - niv) * (b - niv) < 0 ? mil(X, Y, a, X + 1, Y, b) : null, dr = (b - niv) * (c - niv) < 0 ? mil(X + 1, Y, b, X + 1, Y + 1, c) : null;
          const ba = (d - niv) * (c - niv) < 0 ? mil(X, Y + 1, d, X + 1, Y + 1, c) : null, ga = (a - niv) * (d - niv) < 0 ? mil(X, Y, a, X, Y + 1, d) : null;
          const pts = [ha, dr, ba, ga].filter(Boolean);
          if (pts.length === 2) segs.push(pts); else if (pts.length === 4) { const mm = (a + b + c + d) / 4; if ((mm >= niv) === (a >= niv)) segs.push([ha, dr], [ba, ga]); else segs.push([ha, ga], [dr, ba]); }
        }
        const cle = p => p[0] + ',' + p[1], bouts = new Map(), pris = new Uint8Array(segs.length), lignes = [];
        segs.forEach((g, i) => { for (const p of g) { const k = cle(p); if (!bouts.has(k)) bouts.set(k, []); bouts.get(k).push(i); } });
        for (let i = 0; i < segs.length; i++) {
          if (pris[i]) continue; pris[i] = 1; const l = [segs[i][0], segs[i][1]];
          for (const sens of [1, 0]) for (;;) { const bout = sens ? l[l.length - 1] : l[0], k = (bouts.get(cle(bout)) || []).find(q => !pris[q]); if (k === undefined) break; pris[k] = 1; const g = segs[k], autre = cle(g[0]) === cle(bout) ? g[1] : g[0]; if (sens) l.push(autre); else l.unshift(autre); }
          if (l.length > 8) lignes.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } });   // pas de losange autour d'un point isolé
        }
        return lignes;
      }
      function milieu(id) {
        milieuDe = id || null;
        const ids = ['pl-milieu', 'pl-milieu-halo', 'pl-milieu-bord'];
        if (!id) { ids.forEach(k => { if (map.getLayer(k)) map.setLayoutProperty(k, 'visibility', 'none'); }); return; }
        const e = espece(id), feats = [];
        for (const h of D.habitats) if (e.mil.includes(h[3] === 4 ? 'h' : (h[3] || 2)) && h[2] + MER >= Math.max(1.2, e.p[0]) && h[2] + MER <= e.p[1] && (e.forme !== 'gros' || h[3] === 1 || h[4] > 12)) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [h[0], h[1]] } });
        const data = { type: 'FeatureCollection', features: feats }, bord = { type: 'FeatureCollection', features: contour(feats) };
        if (map.getSource('pl-milieu')) { map.getSource('pl-milieu').setData(data); map.getSource('pl-milieu-bord').setData(bord); }
        else { map.addSource('pl-milieu', { type: 'geojson', data }); map.addSource('pl-milieu-bord', { type: 'geojson', data: bord }); }
        if (!map.getLayer('pl-milieu')) {
          // Dedans : un voile ambre très léger (le fond se lit dessous). Le bord : un trait ambre, doublé d'un trait sombre qui
          // le détache du bleu de la mer. Rayon du voile : deux fois l'écart entre les points (tuiles de 512 px).
          const lat = D.habitats[0][1], px10 = 2 * pasHab / (78271.5 * Math.cos(lat * RAD) / 1024), avant = map.getLayer('pl-poissons') ? 'pl-poissons' : 'analyses';
          map.addLayer({ id: 'pl-milieu', type: 'heatmap', source: 'pl-milieu', paint: { 'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, px10, 18, px10 * 256], 'heatmap-intensity': 3, 'heatmap-opacity': 1,
            'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(255,176,0,0)', 0.3, 'rgba(255,180,10,0.14)', 1, 'rgba(255,184,20,0.18)'] } }, avant);
          map.addLayer({ id: 'pl-milieu-halo', type: 'line', source: 'pl-milieu-bord', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#10192a', 'line-opacity': 0.35, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3, 14, 5] } }, avant);
          map.addLayer({ id: 'pl-milieu-bord', type: 'line', source: 'pl-milieu-bord', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffbe2e', 'line-opacity': 0.95, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.3, 14, 2.4] } }, avant);
        }
        ids.forEach(k => map.setLayoutProperty(k, 'visibility', 'visible'));
      }
      const noteMilieu = '<p class="petit2" style="margin:6px 0 0">Cerné de doré sur la carte : là où son milieu existe (fond, profondeur à cette heure, pente). Un milieu possible, pas une présence.</p>';
      const liste = (prof, mil) => ESPECES.filter(e => e.mil.includes(mil || 2) && prof >= e.p[0] - 2 && prof <= e.p[1] + 5);
      const fiche = e => `<div class="pl-fiche"><img src="${vignette(e)}" alt=""><div><b>${e.nom}</b> <i>${e.latin}</i>${e.statut ? ` <span class="pl-statut">${e.statut}</span>` : ''}<p>${e.f}</p><small>${e.mil.map(v => ({ 1: 'roche', 2: 'sable', 3: 'vase', h: 'herbier' }[v])).join(', ')} · souvent entre ${e.p[0]} et ${e.p[1]} m · jusqu'à ${e.cm} cm environ</small></div></div>`;
      q.ouvrir = async (app) => {
        ouvrir3d();
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p>
          <div class="vignettes pl-esp"><button data-e="" aria-pressed="${!filtre}">Toutes</button>${ESPECES.map(e => `<button data-e="${e.id}" aria-pressed="${filtre === e.id}" title="${e.nom}"><img src="${vignette(e)}" alt="" style="width:48px;height:28px;display:block;margin:0 auto 2px">${e.nom}</button>`).join('')}</div>
          <div class="pl-detail"></div>`);
        const etat = () => { c.querySelector('.etat').innerHTML = map.getZoom() < D.zPoissons ? 'Rapproche-toi d\'un fond (zoom plus fort) : les poissons apparaissent près du fond, là où vit leur espèce. Touche un poisson, ou un endroit, pour savoir qui on y croise.' : !sim.nb ? (filtre ? `Pas de milieu pour ${espece(filtre).nom.toLowerCase()} dans cette vue. Essaie plus près du bord, ou une autre espèce.` : 'Pas de poissons à montrer ici : la carte les place sur le plateau relevé au lidar, jusqu\'à 70 m de fond. Reviens vers les îles ou la côte.') : (filtre ? `${espece(filtre).nom} : là où son milieu existe dans la vue.` : 'Touche un poisson pour sa fiche, ou un endroit pour savoir qui on y croise.'); };
        c.querySelector('.pl-esp').onclick = ev => { const b = ev.target.closest('button[data-e]'); if (!b) return; filtre = b.dataset.e || null; c.querySelectorAll('.pl-esp button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); sim.filtrer(filtre); etat(); milieu(filtre); c.querySelector('.pl-detail').innerHTML = filtre ? fiche(espece(filtre)) + noteMilieu : ''; };
        sim.allumer(true, filtre); etat(); app.suivre(q, etat); milieu(filtre);
        if (map.getZoom() < D.zPoissons) map.easeTo({ zoom: D.zPoissons + 0.9, pitch: Math.max(map.getPitch(), 50), duration: 1200 });
      };
      q.toucher = async (app, ll) => {
        const p = map.project(ll), f = map.queryRenderedFeatures([[p.x - 14, p.y - 14], [p.x + 14, p.y + 14]], { layers: ['pl-poissons'] })[0];
        const c = q._c; if (!c) return;
        if (f) { const e = espece(f.properties.e); milieu(e.id); c.querySelector('.pl-detail').innerHTML = fiche(e) + noteMilieu; app.bulle(ll, `<span class="fort">${e.nom}</span><small>${e.latin}</small><small>son milieu possible en doré</small>`); return; }
        const z = await altitude(ll.lng, ll.lat); if (z !== z || z >= 0) { app.bulle(ll, z >= 0 ? horsEau(z) : 'Hors du secteur'); return; }
        const n = natureEn(ll.lng, ll.lat), mil = n ? { roche: 1, sable: 2, vase: 3, herbier: 'h', matte: 2 }[n.m] : 2, l = liste(-z, mil);
        app.bulle(ll, `<span class="fort">${m(-z)}</span>, ${n ? n.t.toLowerCase() : 'fond mal connu'}<small>${l.length} espèces qu'on peut y croiser</small>`);
        c.querySelector('.pl-detail').innerHTML = `<p class="petit2" style="margin-top:8px">Ici, sur ${n ? n.t.toLowerCase() : 'ce fond'} à ${m(-z)} :</p>` + l.map(fiche).join('');
      };
      q.plein = () => ({ bloc: '.pl-detail', rangees: ['.pl-esp'] });
      q.fermer = () => { sim.allumer(false); milieuDe = null; ['pl-milieu', 'pl-milieu-halo', 'pl-milieu-bord'].forEach(k => { if (map.getLayer(k)) map.setLayoutProperty(k, 'visibility', 'none'); }); };
      return q;
    })();

    // --- Fonds : sable, roche, vase ---
    themes.natures = {
      theme: 'Fonds', libelle: 'Sur quel fond ?', aide: aide.natures,
      async ouvrir(app) {
        // La mer est retirée le temps de ce thème : sous l'eau, les aplats se confondaient avec la teinte de la mer.
        montrer(['pl-nature', 'pl-herbiers-aplat'], true); map.setPaintProperty('pl-eau', 'color-relief-opacity', 0);
        const masques = new Set(), c = app.repondre(this.libelle, `<p class="etat">La mer est retirée pour lire le fond. Touche-le pour sa nature.</p><div class="legende"></div>`);
        const postes = [{ cle: 'roche', couleur: '#6b4a3a', texte: 'roche, cailloutis' }, { cle: 'sable', couleur: '#f2d27a', texte: 'sable, graviers' }, { cle: 'vase', couleur: '#8fa3b5', texte: 'vase' }];
        if (D.herbiers) postes.unshift({ cle: 'herbier', couleur: '#2f9a4a', texte: 'herbier de posidonie' }, { cle: 'matte', couleur: '#b98a5e', texte: 'matte morte' });
        app.legende(c, postes, ms => {
          map.setFilter('pl-nature', ['all', ['==', ['get', 'k'], 'nature'], ['!', ['in', ['get', 'm'], ['literal', [...ms]]]]]);
          if (D.herbiers) map.setFilter('pl-herbiers-aplat', ['!', ['in', ['get', 'k'], ['literal', [...ms]]]]);
        }, masques);
      },
      async toucher(app, ll) {
        const n = natureEn(ll.lng, ll.lat), z = await altitude(ll.lng, ll.lat);
        app.bulle(ll, n ? `<span class="fort">${n.t}</span><small>${z === z && z < 0 ? m(-z) + ' de fond' : ''}${HERBIER[n.m] ? '' : (z === z && z < 0 ? ' · ' : '') + NOMS_MILIEU[n.m].toLowerCase() + ' pour la carte'}</small>` : (z >= 0 ? 'À terre' : 'Nature du fond inconnue ici'));
      },
      fermer() { map.setPaintProperty('pl-eau', 'color-relief-opacity', 1); montrer(['pl-nature', 'pl-herbiers-aplat'], false); map.setFilter('pl-nature', ['==', ['get', 'k'], 'nature']); if (D.herbiers) map.setFilter('pl-herbiers-aplat', null); }
    };

    // --- Sites : où plonger ? ---
    themes.sites = (() => {
      const q = { theme: 'Sites', libelle: 'Où plonger ?', aide: aide.sites };
      q.lister = () => lister();
      function lister() {
        const c = q._c; if (!c) return;
        const ctr = map.getCenter(), l = tousSites().map(s => Object.assign(s, { d: distM(s.c, [ctr.lng, ctr.lat]) })).sort((a, b) => (b.type === 'club') - (a.type === 'club') || (a.rang === 3) - (b.rang === 3) || a.d - b.d).slice(0, 14);
        c.querySelector('.pl-liste').innerHTML = l.map(s => `<button data-id="${s.id}">${propre(s.nom)}<small>${GENRE[s.type]} · ${s.d < 1000 ? Math.round(s.d / 10) * 10 + ' m' : fr(s.d / 1000, 1) + ' km'}</small></button>`).join('');
        c.querySelectorAll('.pl-liste button').forEach(b => { b.onclick = () => { const s = tousSites().find(t => t.id === b.dataset.id); if (s) { map.easeTo({ center: s.c, zoom: Math.max(map.getZoom(), 15), duration: 900 }); app.bulle({ lng: s.c[0], lat: s.c[1] }, `<span class="fort">${propre(s.nom)}</span>`); decrire(s, q); } }; });
      }
      q.ouvrir = async (app) => {
        ouvrir3d(); montrer(['pl-sites'], true);
        const c = q._c = app.repondre(q.libelle, `<p class="etat">Touche un site pour sa fiche, ou la mer pour en ajouter un à toi.</p>
          <div class="pl-liste"></div><div class="pl-detail"></div>
          <div class="puces"><button class="pl-partager">Partager mes sites (${mesSites.length})</button></div>`);
        c.querySelector('.pl-partager').onclick = async () => {
          if (!mesSites.length) { app.occupe(true, 'Aucun site ajouté pour l\'instant'); setTimeout(() => app.occupe(false), 2200); return; }
          const url = lienSites();
          if (navigator.share) { try { await navigator.share({ title: 'Sites de plongée', url }); } catch (e) { } } else { try { await navigator.clipboard.writeText(url); app.occupe(true, 'Lien copié'); setTimeout(() => app.occupe(false), 1800); } catch (e) { prompt('Lien à copier', url); } }
        };
        lister(); app.suivre(q, lister);
      };
      q.toucher = async (app, ll) => {
        const p = map.project(ll), f = map.queryRenderedFeatures([[p.x - 16, p.y - 16], [p.x + 16, p.y + 16]], { layers: ['pl-sites'] })[0];
        if (f) { const s = tousSites().find(t => t.id === f.properties.id); if (s) { app.bulle({ lng: s.c[0], lat: s.c[1] }, `<span class="fort">${propre(s.nom)}</span>`); decrire(s, q); } return; }
        const z = await altitude(ll.lng, ll.lat); if (z !== z || z >= 0) { app.bulle(ll, z >= 0 ? horsEau(z) : 'Hors du secteur'); return; }
        app.bulle(ll, `<span class="fort">${m(-z)}</span> ${T ? 'd\'eau' : 'de fond'}<small><button class="pl-ajout" style="margin-top:6px">Ajouter un site ici</button></small>`);
        setTimeout(() => { const b = document.querySelector('.bulle .pl-ajout'); if (b) b.onclick = () => { const nom = (prompt('Nom du site', 'Site à ' + m(-z)) || '').trim(); if (!nom) return; const s = { nom, c: [+ll.lng.toFixed(6), +ll.lat.toFixed(6)] }; mesSites.push(s); garde.ecrire(SITES_CLE, mesSites); dessinerSites(); lister(); app.sansBulle(); q._c.querySelector('.pl-partager').textContent = `Partager mes sites (${mesSites.length})`; decrire(tousSites().find(t => t.p === s), q); }; }, 0);
      };
      q.plein = () => ({ bloc: ['.pl-liste', '.pl-detail'], consigne: 'Touche un site pour sa fiche, ou la mer pour en ajouter un.' });
      q.fermer = () => montrer(['pl-sites'], false);
      return q;
    })();

    // --- Parcours : par où passer ? ---
    themes.parcours = (() => {
      const CLE = 'cartes.' + (opts.id || 'plongee') + '.parcours';
      let pts = garde.lire(CLE, []), tour = 0;
      const q = { theme: 'Parcours', libelle: 'Par où passer ?', aide: aide.parcours, depart: null };
      const niv = () => garde.lire('cartes.plongee.niveau', 20);
      let ed = null, passage = false; const histo = [];
      const dessiner = apercu => {
        const d = { type: 'FeatureCollection', features: [] }, sv = pts; if (apercu) pts = apercu;
        if (pts.length > 1) d.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
        pts.forEach((p, i) => d.features.push({ type: 'Feature', properties: { i, n: i === 0 ? 'D' : String(i) }, geometry: { type: 'Point', coordinates: p } }));
        pts = sv;
        if (map.getSource('pl-parcours')) map.getSource('pl-parcours').setData(d);
        else {
          map.addSource('pl-parcours', { type: 'geojson', data: d });
          map.addLayer({ id: 'pl-parcours', type: 'line', source: 'pl-parcours', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#f4e3b0', 'line-width': 3, 'line-dasharray': [2, 1.2] } });
          map.addLayer({ id: 'pl-parcours-pts', type: 'circle', source: 'pl-parcours', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 8, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
          map.addLayer({ id: 'pl-parcours-num', type: 'symbol', source: 'pl-parcours', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 10.5, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#10192a' } });
        }
      };
      async function calculer(c) {
        const moi = ++tour, bloc = c.querySelector('.pl-prof');
        garde.ecrire(CLE, pts); dessiner();
        app.repereProfil(null);
        if (pts.length < 2) { c.querySelector('.etat').innerHTML = pts.length ? 'Touche la carte pour le point suivant.' : 'Touche la carte pour poser la mise à l\'eau, puis chaque point du parcours.'; bloc.innerHTML = ''; return; }
        c.querySelector('.etat').textContent = 'Lecture du fond…';
        const p = await profil(pts, 140); if (moi !== tour) return;
        const zs = p.points.map(x => x.z).filter(z => z === z), prof = Math.max(0, ...zs.map(z => -z)), L = niv(), trop = zs.filter(z => -z > L).length / Math.max(1, zs.length);
        const min = Math.round(p.total / 10);
        c.querySelector('.etat').innerHTML = `<span class="fort">${p.total < 1000 ? Math.round(p.total) + ' m' : fr(p.total / 1000, 2) + ' km'}</span>, fond le plus bas à <span class="fort">${m(prof)}</span> ; environ ${min} min de palmage tranquille${min > 45 ? ' : long pour une seule plongée' : ''}.${trop > 0 ? ` <span style="color:#e8be5a">${Math.round(trop * 100)} % du parcours passe sous ${L} m.</span>` : ''}${T ? ` Hauteurs d'eau de maintenant (mer à ${cote(MER)}).` : ''}`;
        bloc.innerHTML = svgProfil(p, L);
        // Le doigt promené sur le profil montre l'endroit sur la carte, avec le fond à cet endroit.
        const connus = p.points.filter(x => x.z === x.z);
        if (connus.length > 1) app.suiviProfil(bloc.querySelector('svg'), { x0: 26, x1: 314, total: p.total, y: [6, 102], phrase: c.querySelector('.etat'), ici(s) {
          if (moi !== tour) return null;
          const x = connus.reduce((a, b) => Math.abs(b.d - s) < Math.abs(a.d - s) ? b : a);
          return { p: [x.lon, x.lat], texte: `<span class="fort">${x.d < 1000 ? Math.round(x.d) + ' m' : fr(x.d / 1000, 2) + ' km'}</span> du départ · ${x.z < 0 ? `fond à <span class="fort">${m(-x.z)}</span>${-x.z > L ? ` <span style="color:#e8be5a">(sous la limite de ${L} m)</span>` : ''}` : 'hors de l\'eau'} · ${Math.round(x.d / 10)} min de palmage` };
        } });
        app.survol.proposer('plongee', () => pts.length > 1 ? { pts: pts.slice() } : null);
      }
      q.ouvrir = async (app) => {
        ouvrir3d(); montrer(['pl-sites'], true);
        if (q.depart) { pts = [q.depart]; q.depart = null; }
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p><div class="pl-prof"></div>
          <div class="puces pl-niv">${[6, 20, 40, 60].map(v => `<button data-n="${v}" aria-pressed="${niv() === v}">${v} m</button>`).join('')}</div>
          <div class="puces"><button class="pl-pass" aria-pressed="false" title="Le prochain toucher de la carte s'insère dans le parcours">+ Point de passage</button><button class="pl-annuler">↶ Annuler</button><button class="pl-raz">Effacer</button><button class="pl-retour">Boucler au départ</button><button class="pl-partage">Partager</button></div>`);
        c.querySelector('.pl-niv').onclick = e => { const b = e.target.closest('button[data-n]'); if (!b) return; garde.ecrire('cartes.plongee.niveau', +b.dataset.n); c.querySelectorAll('.pl-niv button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); calculer(c); };
        // Retouches : annuler revient à l'état d'avant (sinon retire le dernier point) ; « Point de passage » insère le prochain toucher.
        const changer = nv => { histo.push(pts.slice()); if (histo.length > 40) histo.shift(); pts = nv; calculer(c); };
        c.querySelector('.pl-annuler').onclick = () => { if (histo.length) pts = histo.pop(); else pts.pop(); calculer(c); };
        c.querySelector('.pl-raz').onclick = () => { changer([]); app.survol.retirer('plongee'); };
        c.querySelector('.pl-retour').onclick = () => { if (pts.length > 1) changer(pts.concat([pts[0].slice()])); };
        c.querySelector('.pl-pass').onclick = e => { passage = !passage && pts.length >= 2; e.currentTarget.setAttribute('aria-pressed', String(passage)); if (passage) c.querySelector('.etat').innerHTML = '<span class="fort">Touche la carte</span> là où le parcours doit passer : le point se place entre les deux qui l\'encadrent.'; else calculer(c); };
        /* Sur la carte : toucher le parcours y insère un point, toucher un point le déplace ou le retire, le faire glisser le
           déplace (Socle.editeurPoints). */
        if (ed) ed.detacher();
        ed = Socle.editeurPoints(app, { points: 'pl-parcours-pts', ligne: 'pl-parcours', pts: () => pts, apercu: p => dessiner(p), changer: nv => changer(nv), nom: i => i === 0 ? 'Mise à l\'eau' : i === pts.length - 1 ? 'Dernier point' : 'Point ' + i });
        q._changer = changer;
        c.querySelector('.pl-partage').onclick = async () => {
          if (pts.length < 2) return; const u = new URL(location.href); u.search = ''; u.searchParams.set('parcours', pts.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(';')); u.searchParams.set('theme', 'Parcours');
          if (navigator.share) { try { await navigator.share({ title: 'Parcours de plongée', url: u.toString() }); } catch (e) { } } else { try { await navigator.clipboard.writeText(u.toString()); app.occupe(true, 'Lien copié'); setTimeout(() => app.occupe(false), 1800); } catch (e) { prompt('Lien à copier', u.toString()); } }
        };
        calculer(c);
        if (pts.length > 1) { const b = pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [180, 90, -180, -90]); map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: app.marges({ top: 90, bottom: 280, left: 50, right: 70 }), maxZoom: 17, duration: 900 }); }
      };
      q.toucher = (app, ll) => {
        if (ed && ed.toucher(app, ll)) return;
        const p = [+ll.lng.toFixed(6), +ll.lat.toFixed(6)], c = q._c;
        if (passage && pts.length >= 2) { passage = false; c.querySelector('.pl-pass').setAttribute('aria-pressed', 'false'); ed.inserer(p); return; }
        q._changer(pts.concat([p]));
      };
      q.plein = () => ({ bloc: '.pl-prof', boutons: ['.pl-pass', '.pl-annuler', '.pl-raz', '.pl-partage'], consigne: 'Touche la carte pour poser la mise à l\'eau, puis chaque point ; touche le parcours pour y ajouter un point.' });
      q.fermer = () => { tour++; passage = false; if (ed) { ed.detacher(); ed = null; } montrer(['pl-sites'], false); };   // le tracé reste visible sous les autres thèmes, on l'efface ici
      // Un parcours reçu par un lien.
      try { const p = new URLSearchParams(location.search).get('parcours'); if (p) { pts = p.split(';').map(s => s.split(',').map(Number)).filter(a => a.length === 2 && a.every(isFinite)); garde.ecrire(CLE, pts); } } catch (e) { }
      if (pts.length > 1) setTimeout(dessiner, 0);
      return q;
    })();

    // --- Niveaux : jusqu'où descendre ? ---
    themes.niveaux = (() => {
      const NIV = [[6, 'Baptême', 6], [20, 'Niveau 1', 20], [40, 'Niveau 2', 40], [60, 'Niveau 3', 60]];
      const q = { theme: 'Niveaux', libelle: 'Jusqu\'où descendre ?', aide: aide.niveaux };
      const maj = c => {
        const L = garde.lire('cartes.plongee.niveau', 20), n = NIV.find(x => x[0] === L) || NIV[1];
        map.setPaintProperty('pl-eau', 'color-relief-color', decaler(regleNiveau(L), MER));
        c.querySelectorAll('.pl-niv button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === L)));
        c.querySelector('.etat').innerHTML = `${n[1]} : jusqu'à <span class="fort">${L} m</span>. En orangé, ce qui est plus profond ; la ligne d'or suit les ${L} m.${T ? ` Limite tracée pour la mer de maintenant (${cote(MER)}) : elle se déplace avec la marée.` : ''}`;
      };
      q.ouvrir = async (app) => {
        ouvrir3d();
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p><div class="puces pl-niv">${NIV.map(n => `<button data-n="${n[0]}">${n[1]} · ${n[0]} m</button>`).join('')}</div>
          <div class="legende"><span><i style="background:rgb(74,192,208)"></i>dans la limite</span><span><i style="background:#e8be5a"></i>la limite</span><span><i style="background:rgba(208,84,42,0.7)"></i>au-delà</span></div>`);
        c.querySelector('.pl-niv').onclick = e => { const b = e.target.closest('button[data-n]'); if (!b) return; garde.ecrire('cartes.plongee.niveau', +b.dataset.n); maj(c); };
        maj(c);
      };
      q.toucher = async (app, ll) => { const z = await altitude(ll.lng, ll.lat); if (z !== z || z >= 0) { app.bulle(ll, z >= 0 ? horsEau(z) : 'Hors du secteur'); return; } const L = garde.lire('cartes.plongee.niveau', 20); app.bulle(ll, `<span class="fort">${m(-z)}</span> de fond<small>${-z <= L ? 'dans la limite de ' + L + ' m' : 'au-delà de ' + L + ' m'}</small>`); };
      q.fermer = () => poserEau(niveau);
      return q;
    })();

    // --- Conditions : fait-il bon plonger ? ---
    themes.conditions = (() => {
      const q = { theme: 'Conditions', libelle: 'Fait-il bon plonger ?', aide: aide.conditions };
      let h = 0, M = null, tour = 0, derniere = null;
      const masquesAbri = new Set();
      const CLASSES_ABRI = [['abri', 'rgb(58,178,150)', 'à l\'abri'], ['peu', 'rgb(158,204,112)', 'peu exposé'], ['expose', 'rgb(240,176,84)', 'exposé'], ['tres', 'rgb(226,106,68)', 'très exposé']];
      // Les prévisions sont celles d'un seul point, au large du secteur : il est marqué sur la carte, avec la flèche du vent.
      const OU = opts.nomMeteo || 'au large du secteur';
      const poserAbri = () => { const ab = q._ab, r = derniere; if (!ab || !r || r.vague == null) return; app.poser('pl-abri', { x0: S.versMerc(ab.b[0], ab.b[1])[0], y0: S.versMerc(ab.b[0], ab.b[1])[1], x1: S.versMerc(ab.b[2], ab.b[3])[0], y1: S.versMerc(ab.b[2], ab.b[3])[1] }, peindreAbri(ab, r.vague, masquesAbri), 0.8); };
      function pointVent(r) {
        if (!map.hasImage('pl-fleche-vent')) { const k = 2, cv = document.createElement('canvas'); cv.width = cv.height = 44 * k; const x = cv.getContext('2d'); x.scale(k, k); x.beginPath(); x.moveTo(22, 3); x.lineTo(33, 20); x.lineTo(26, 20); x.lineTo(26, 41); x.lineTo(18, 41); x.lineTo(18, 20); x.lineTo(11, 20); x.closePath(); x.fillStyle = '#ffffff'; x.fill(); x.lineWidth = 2.4; x.strokeStyle = '#1a2e4a'; x.lineJoin = 'round'; x.stroke(); map.addImage('pl-fleche-vent', x.getImageData(0, 0, 44 * k, 44 * k), { pixelRatio: k }); }
        const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { rot: r.dirVent != null ? (r.dirVent + 180) % 360 : 0, vent: r.vent != null && r.dirVent != null ? 1 : 0, t: r.vent != null ? `vent ${Math.round(r.vent)} nd` : 'point des prévisions' }, geometry: { type: 'Point', coordinates: opts.centreMeteo } }] };
        if (map.getSource('pl-vent')) { map.getSource('pl-vent').setData(fc); return; }
        map.addSource('pl-vent', { type: 'geojson', data: fc });
        map.addLayer({ id: 'pl-vent-rond', type: 'circle', source: 'pl-vent', paint: { 'circle-radius': 5, 'circle-color': '#1a2e4a', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
        map.addLayer({ id: 'pl-vent', type: 'symbol', source: 'pl-vent', layout: { 'icon-image': 'pl-fleche-vent', 'icon-size': ['case', ['==', ['get', 'vent'], 1], 1, 0], 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map', 'icon-offset': [0, -24], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-field': ['get', 't'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12.5, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': '#10192a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
      }
      const maintenant = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d; };
      const dateDe = k => new Date(maintenant().getTime() + k * 3600000);
      const jour = d => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', timeZone: opts.fuseau });
      const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: opts.fuseau });
      /* Les vagues se voient : un semis de crêtes posé sur la mer (jamais à terre), à densité constante à l'écran. Elles
         avancent dans le sens des vagues, à la cadence de leur période ; leur largeur dit leur hauteur, et elles
         s'effacent dans les eaux abritées. Même dessin que sur la carte de voile. */
      const crete = { cv: null, raf: 0, semis: [], dir: 0, h: 0, per: 5 };
      function semer() {
        const ab = q._ab; crete.semis = []; if (!ab) return;
        const zr = Math.round(map.getZoom()), pas = 54 / (512 * Math.pow(2, zr)), bd = map.getBounds();
        const mx = lon => (lon + 180) / 360, my = lat => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
        const i0 = Math.floor(mx(bd.getWest()) / pas) - 1, i1 = Math.ceil(mx(bd.getEast()) / pas) + 1, j0 = Math.floor(my(bd.getNorth()) / pas) - 1, j1 = Math.ceil(my(bd.getSouth()) / pas) + 1;
        if ((i1 - i0) * (j1 - j0) > 5000) return;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          // Un tirage fixe par case : le semis ne bouge pas quand on déplace la carte.
          const g = Math.sin(i * 127.1 + j * 311.7) * 43758.5453, r1 = g - Math.floor(g), g2 = Math.sin(i * 269.5 + j * 183.3) * 24634.6345, r2 = g2 - Math.floor(g2);
          const x = (i + 0.5 + (r1 - 0.5) * 0.7) * pas, y = (j + 0.5 + (r2 - 0.5) * 0.7) * pas, lon = x * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
          const k = caseMasque(lon, lat), f = k >= 0 ? ab.fetch[k] : NaN; if (f !== f) continue;
          const e = Math.min(1, Math.sqrt(f / 12000)); if (e < 0.12) continue;
          crete.semis.push({ lon, lat, e, ph: r1 });
        }
      }
      function toile(oui) {
        if (!oui) { cancelAnimationFrame(crete.raf); map.off('moveend', semer); if (crete.cv) crete.cv.remove(); crete.cv = null; return; }
        if (crete.cv) return;
        const cv = crete.cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2;pointer-events:none'; document.body.append(cv);
        const caler = () => { const dpr = Math.min(2, window.devicePixelRatio || 1); cv._dpr = dpr; cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); };
        caler(); addEventListener('resize', caler); map.on('moveend', semer);
        let avant = 0;
        const image = t => {
          crete.raf = requestAnimationFrame(image); if (t - avant < 45 || document.hidden || Date.now() - horloge.geste > 60000) return; avant = t;
          const x = cv.getContext('2d'), dpr = cv._dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, innerWidth, innerHeight);
          const W = innerWidth, H = innerHeight, cap = (crete.dir + 180) * RAD, T = Math.max(2.4, Math.min(7, crete.per * 0.55)) * 1000; x.lineCap = 'round';
          for (const p of crete.semis) {
            const a = map.project([p.lon, p.lat]); if (a.x < -30 || a.y < -30 || a.x > W + 30 || a.y > H + 30) continue;
            const b = map.project([p.lon + 0.002 * Math.sin(cap) / Math.cos(p.lat * RAD), p.lat + 0.002 * Math.cos(cap)]);
            let vx = b.x - a.x, vy = b.y - a.y; const n = Math.hypot(vx, vy) || 1; vx /= n; vy /= n;
            const larg = (8 + 9 * Math.min(3, crete.h)) * (0.45 + 0.55 * p.e), course = 30;
            for (let k = 0; k < 2; k++) {
              const f = ((t / T + p.ph + k * 0.5) % 1), cx = a.x + vx * (f - 0.5) * course, cy = a.y + vy * (f - 0.5) * course, al = Math.sin(Math.PI * f) * (0.35 + 0.65 * p.e);
              const ex = -vy * larg / 2, ey = vx * larg / 2;
              x.beginPath(); x.moveTo(cx - ex, cy - ey); x.quadraticCurveTo(cx + vx * larg * 0.42, cy + vy * larg * 0.42, cx + ex, cy + ey);
              x.strokeStyle = `rgba(255,255,255,${0.55 * al})`; x.lineWidth = 3.6; x.stroke();
              x.strokeStyle = `rgba(22,48,84,${0.9 * al})`; x.lineWidth = 1.6; x.stroke();
            }
          }
        };
        crete.raf = requestAnimationFrame(image);
      }
      // La marée de l'heure choisie : la mer est posée à ce niveau sur la carte, et les étales suivantes sont données.
      function majMaree(c, t) {
        const bloc = c.querySelector('.pl-maree'); if (!T || !bloc) return;
        if (!serie || marePanne) { bloc.innerHTML = '<p class="petit2">Le modèle de marée ne répond pas pour l\'instant.</p>'; return; }
        MER = T.niveau(serie, t); niveau = MER; map.setPaintProperty('pl-eau', 'color-relief-color', regleUnie(MER));
        const ex = T.extremes(serie, t, t + 26 * 36e5).slice(0, 4), W = 320, H = 64, n = 78, pts = [];
        for (let k = 0; k <= n; k++) pts.push(T.niveau(serie, t + k / n * 26 * 36e5));
        const lo = Math.min(...pts) - 0.4, hi = Math.max(...pts) + 0.4, X = k => 4 + k / n * (W - 8), Y = v => 4 + (hi - v) / (hi - lo) * (H - 18);
        bloc.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Marée des 26 heures qui suivent" style="display:block;margin:6px 0 2px">
          <path d="${pts.map((v, k) => (k ? 'L' : 'M') + X(k).toFixed(1) + ',' + Y(v).toFixed(1)).join('')}L${X(n)},${H - 12}L${X(0)},${H - 12}Z" fill="rgba(70,150,190,0.38)"/>
          <path d="${pts.map((v, k) => (k ? 'L' : 'M') + X(k).toFixed(1) + ',' + Y(v).toFixed(1)).join('')}" fill="none" stroke="#9ad0d8" stroke-width="1.4"/>
          <circle cx="${X(0)}" cy="${Y(pts[0])}" r="3.5" fill="#e8be5a"/>
          ${ex.map(e => { const k = (e.t - t) / (26 * 36e5) * n; return `<line x1="${X(k)}" x2="${X(k)}" y1="${Y(e.h)}" y2="${H - 12}" stroke="currentColor" opacity="0.3"/><text x="${Math.min(W - 22, Math.max(22, X(k)))}" y="${H - 2}" font-size="9" fill="currentColor" opacity="0.8" text-anchor="middle">${hhmm(e.t).replace(' h ', 'h')}</text>`; }).join('')}</svg>
          <p class="petit2">${phraseMaree(t)} Ensuite : ${ex.slice(1, 3).map(e => `${e.pm ? 'pleine' : 'basse'} mer ${hhmm(e.t)}`).join(', ')}.${T.calculee(serie, t) ? ' Marée calculée pour cette date : compter ±20 cm.' : ''}</p>`;
      }
      async function maj(c) {
        const moi = ++tour, d = dateDe(h);
        c.querySelector('.v-h').textContent = (h === 0 ? 'maintenant' : jour(d) + ' ' + heure(d));
        if (!M) { c.querySelector('.etat').textContent = 'Lecture des prévisions…'; M = await conditions(); if (moi !== tour) return; }
        if (!M) { c.querySelector('.etat').textContent = 'Les prévisions ne répondent pas pour l\'instant.'; majMaree(c, d.getTime()); return; }
        const r = lireHeure(M, isoHeure(d)); derniere = r; if (r.vague == null && r.vent == null) { c.querySelector('.etat').textContent = 'Pas de prévision pour cette heure.'; return; }
        const dir = dirMer(r), calme = r.vague != null && r.vague < 0.5 && (r.vent == null || r.vent < 12), agite = (r.vague != null && r.vague >= 1.2) || (r.vent != null && r.vent >= 20);
        c.querySelector('.etat').innerHTML = `${calme ? 'Mer calme' : agite ? 'Mer agitée' : 'Mer peu agitée'} : vagues <span class="fort">${r.vague != null ? fr(r.vague, 1) + ' m' : '?'}</span>${dir != null ? ' ' + duCap(dir) : ''}${r.vent != null ? `, vent <span class="fort">${Math.round(r.vent)} nœuds</span> ${duCap(r.dirVent)}` : ''}. En vert, les eaux abritées ; les crêtes avancent comme les vagues.`;
        c.querySelector('.pl-cond').innerHTML = `<div class="jours">${[
          ['Vagues', r.vague != null ? fr(r.vague, 1) + ' m' : '—', r.periode ? Math.round(r.periode) + ' s' : ''],
          ['Houle', r.houle != null ? fr(r.houle, 1) + ' m' : '—', r.dirHoule != null ? cardinal(r.dirHoule) : ''],
          ['Vent', r.vent != null ? Math.round(r.vent) + ' nd' : '—', r.rafales != null ? 'rafales ' + Math.round(r.rafales) : ''],
          ['Eau', r.eau != null ? Math.round(r.eau) + ' °C' : '—', r.courant != null ? 'courant ' + fr(r.courant / 1.852, 1) + ' nd' : '']].map(x => `<div><b>${x[0]}</b>${x[1]}<small style="display:block;color:var(--muted)">${x[2] || '&nbsp;'}</small></div>`).join('')}</div>
          <p class="petit2" style="margin:4px 0 0">Prévisions au point marqué sur la carte, ${propre(OU)} ; la flèche y donne le sens du vent.</p>`;
        pointVent(r);
        majMaree(c, d.getTime());
        if (dir != null && r.vague != null) { const ab = abri(dir); q._ab = ab; poserAbri(); crete.dir = dir; crete.h = r.vague; crete.per = r.periode || 5; semer(); toile(true); horloge.geste = Date.now(); }
      }
      q.ouvrir = async (app) => {
        const c = q._c = app.repondre(q.libelle, `<p class="etat">Lecture des prévisions…</p>
          <div class="ligne"><label style="min-width:60px">Quand</label><input type="range" class="hh" min="0" max="84" step="1" value="${h}" style="flex:1"><span class="fort v-h" style="min-width:96px;text-align:right"></span></div>
          <div class="pl-cond"></div><div class="pl-maree"></div>
          <div class="legende"></div>`);
        // La légende se touche : chaque classe d'exposition se masque ou se rétablit.
        app.legende(c, CLASSES_ABRI.map(k => ({ cle: k[0], couleur: k[1], texte: k[2] })), poserAbri, masquesAbri);
        c.querySelector('.hh').oninput = e => { h = +e.target.value; maj(c); };
        map.setPaintProperty('pl-eau', 'color-relief-color', regleUnie(MER));
        await maj(c);
      };
      q.toucher = async (app, ll) => {
        const ab = q._ab, r = derniere; if (!ab || !r) return;
        const k = caseMasque(ll.lng, ll.lat), f = k >= 0 ? ab.fetch[k] : NaN;
        if (f !== f) { app.bulle(ll, 'À terre ou hors du secteur'); return; }
        app.bulle(ll, `<span class="fort">${exposition(f, r.vague)}</span><small>${f >= 12000 ? 'mer libre sur plus de 12 km' : 'eau libre sur ' + (f < 1000 ? Math.round(f / 10) * 10 + ' m' : fr(f / 1000, 1) + ' km')} ${versCap(dirMer(r))}</small>${r.vent != null ? `<small>vent ${Math.round(r.vent)} nœuds (${Math.round(r.vent * 1.852)} km/h) ${duCap(r.dirVent)}${r.rafales != null ? ', rafales ' + Math.round(r.rafales) : ''}</small>` : ''}${r.vague != null ? `<small>vagues du large ${fr(r.vague, 1)} m</small>` : ''}`);
      };
      q.plein = () => ({ bloc: T ? ['.pl-cond', '.pl-maree'] : '.pl-cond' });
      q.fermer = (app) => { tour++; toile(false); app.retirer('pl-abri', 'pl-vent-rond', 'pl-vent'); poserEau(MER); if (T) majMer(); };
      return q;
    })();

    // --- Sortie : où plonger à cette heure, depuis le port de départ ? ---
    const DEP = (CLUB && CLUB.depart) || opts.depart || null;
    if (DEP) {
      pic('pl-depart', x => { x.fillStyle = '#b8963e'; x.beginPath(); x.arc(20, 20, 17, 0, 7); x.fill(); x.strokeStyle = '#10192a'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#10192a'; x.beginPath(); x.moveTo(9, 22); x.lineTo(31, 22); x.lineTo(27, 29); x.lineTo(13, 29); x.closePath(); x.fill(); x.fillRect(19, 9, 2.4, 12); x.beginPath(); x.moveTo(22, 10); x.lineTo(29, 19); x.lineTo(22, 19); x.closePath(); x.fill(); });
      map.addSource('pl-depart', { type: 'geojson', data: { type: 'Feature', properties: { nom: DEP.nom }, geometry: { type: 'Point', coordinates: DEP.c } } });
      map.addLayer({ id: 'pl-depart', type: 'symbol', source: 'pl-depart', layout: { 'icon-image': 'pl-depart', 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.65, 15, 1], 'icon-allow-overlap': true, 'text-field': opts.departSansNom ? '' : ['step', ['zoom'], '', 12.5, ['get', 'nom']], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#f4e3b0', 'text-halo-color': '#10192a', 'text-halo-width': 1.6 } });
    }
    themes.sortie = DEP && (() => {
      const q = { theme: 'Sortie', libelle: 'Où plonger à cette heure ?', aide: aide.sortie };
      const CLE_V = 'cartes.' + (opts.id || 'plongee') + '.vitesse', CLE_Q = 'cartes.' + (opts.id || 'plongee') + '.sortie';
      const COUL = ['rgb(58,178,150)', 'rgb(158,204,112)', 'rgb(240,176,84)', 'rgb(226,106,68)'], MOTS = ['à l\'abri', 'peu exposé', 'exposé', 'très exposé'];
      const QUOI = [['club', CLUB ? 'Club' : 'Sites', s => s.type === 'club' || s.type === 'moi' || s.type === 'statue'], ['epave', 'Épaves', s => s.type === 'epave'], ['relief', 'Secs et tombants', s => s.type === 'sec' || s.type === 'tombant']];
      let h = 0, M = null, tour = 0, champ = null, lignes = [], elu = null, ab = null, mer = null;
      const fonds = new Map(), chemins = new Map();   // profondeur au point et distance par l'eau de chaque site, lues une fois
      const parMer = s => { if (!chemins.has(s.id)) { const r = cheminMer(champ, s.c); chemins.set(s.id, r ? r.d : Infinity); } return chemins.get(s.id); };
      const vitesse = () => garde.lire(CLE_V, (CLUB && CLUB.vitesse) || 12), niv = () => garde.lire('cartes.plongee.niveau', 20);
      const montres = () => new Set(garde.lire(CLE_Q, ['club', 'epave', 'relief']));
      const maintenant = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d; };
      const dateDe = k => new Date(maintenant().getTime() + k * 3600000);
      const jour = d => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', timeZone: opts.fuseau });
      const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: opts.fuseau }).replace(':00', ' h').replace(':', ' h ');
      const milles = d => fr(d / 1852, d < 18520 ? 1 : 0) + ' mille' + (d >= 1852 * 1.95 ? 's' : '');
      const duree = d => { const mn = Math.max(1, Math.round(d / 1852 / vitesse() * 60)); return mn < 60 ? mn + ' min' : Math.floor(mn / 60) + ' h ' + String(mn % 60).padStart(2, '0'); };
      // Tranche d'eau d'un site : ce que le club a noté, sinon ce que le relief dit (sommet et pied d'un sec, haut et bas d'un tombant, fond au point).
      async function tranche(s) {
        if (s.type === 'club' && s.p.prof) return s.p.prof;
        if (s.type === 'sec') return [Math.max(0, s.p.p + MER), Math.max(0, s.p.p + MER) + s.p.h];
        if (s.type === 'tombant') return [Math.max(0, s.p.haut), s.p.bas];
        if (!fonds.has(s.id)) { const z = await altitude(s.c[0], s.c[1]); fonds.set(s.id, z === z && z < 0 ? -z : null); }
        const f = fonds.get(s.id); return f == null ? null : [f, f];
      }
      const route = s => {
        const r = s && cheminMer(champ, s.c), d = { type: 'FeatureCollection', features: r ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: r.pts } }] : [] };
        if (map.getSource('pl-route')) map.getSource('pl-route').setData(d);
        else { map.addSource('pl-route', { type: 'geojson', data: d }); map.addLayer({ id: 'pl-route-bord', type: 'line', source: 'pl-route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#10192a', 'line-width': 6, 'line-opacity': 0.7 } }, 'pl-epaves'); map.addLayer({ id: 'pl-route', type: 'line', source: 'pl-route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#f4e3b0', 'line-width': 3 } }, 'pl-epaves'); }
        return r;
      };
      function elire(x, cadrer) {
        const c = q._c; if (!c) return; elu = x.s.id;
        c.querySelectorAll('.pl-liste button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === elu)));
        const r = route(x.s);
        app.bulle({ lng: x.s.c[0], lat: x.s.c[1] }, `<span class="fort">${propre(x.s.nom)}</span>${r ? `<small>${milles(r.d)} · ${duree(r.d)} à ${vitesse()} nœuds</small>` : ''}`);
        if (cadrer && r) { const b = r.pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [180, 90, -180, -90]); map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: app.marges({ top: 150, bottom: 300, left: 50, right: 70 }), maxZoom: 15.5, pitch: 0, duration: 900 }); }
        decrire(x.s, q);
      }
      async function classer(c) {
        const moi = tour, L = niv(), vus = montres(), sites = tousSites().filter(s => QUOI.some(k => vus.has(k[0]) && k[2](s)));
        const l = [];
        for (const s of sites) {
          const k = merProche(s.c[0], s.c[1]), d = k >= 0 ? parMer(s) : Infinity; if (!(d < Infinity)) continue;
          const f = ab && k >= 0 ? ab.fetch[k] : NaN, e = f === f && mer != null ? Math.min(1, Math.sqrt(f / 12000)) * Math.min(1, mer / 1.2) : null, t = await tranche(s);
          l.push({ s, d, e, cl: e == null ? 0 : e < 0.2 ? 0 : e < 0.45 ? 1 : e < 0.7 ? 2 : 3, t, loin: !!t && t[0] > L });
        }
        if (moi !== tour) return;
        // À abri égal, les sites du club et les siens d'abord, puis du plus proche au plus lointain.
        const connu = x => x.s.type === 'club' || x.s.type === 'moi' ? 0 : 1;
        l.sort((a, b) => a.loin - b.loin || a.cl - b.cl || connu(a) - connu(b) || a.d - b.d);
        lignes = l.slice(0, 40);
        c.querySelector('.pl-liste').innerHTML = lignes.map(x => `<button data-id="${x.s.id}" class="${x.loin ? 'loin' : ''}" aria-pressed="${x.s.id === elu}">${x.e != null ? `<i class="pl-e" style="background:${COUL[x.cl]}"></i>` : ''}${propre(x.s.nom)}<small>${milles(x.d)} · ${duree(x.d)}${x.t ? ' · ' + (x.t[1] - x.t[0] >= 1 ? fr(Math.round(x.t[0])) + '–' + m(x.t[1]) : m(x.t[0])) : ''}${x.loin ? ' · sous ' + L + ' m' : ''}</small></button>`).join('') || '<p class="petit2">Aucun site de ce genre à portée.</p>';
        c.querySelectorAll('.pl-liste button').forEach(b => { b.onclick = () => { const x = lignes.find(y => y.s.id === b.dataset.id); if (x) elire(x, true); }; });
        const bons = l.filter(x => !x.loin && x.cl <= 1).length, possibles = l.filter(x => !x.loin).length;
        const dit = c.querySelector('.pl-bilan'); if (dit) dit.innerHTML = mer == null ? '' : `<b>${bons}</b> site${bons > 1 ? 's' : ''} abrité${bons > 1 ? 's' : ''} sur ${possibles} à moins de ${L} m.`;
        if (elu) { const x = lignes.find(y => y.s.id === elu); if (x) route(x.s); }
      }
      async function maj(c) {
        const moi = ++tour, d = dateDe(h);
        c.querySelector('.v-h').textContent = h === 0 ? 'maintenant' : jour(d) + ' ' + heure(d);
        if (!champ) champ = champMer(DEP.c);
        if (!M) { c.querySelector('.etat').textContent = 'Lecture des prévisions…'; M = await conditions(); if (moi !== tour) return; }
        const r = M ? lireHeure(M, isoHeure(d)) : {}, dir = dirMer(r);
        mer = r.vague != null ? r.vague : null; ab = dir != null ? abri(dir) : null;
        if (!M || (r.vague == null && r.vent == null)) c.querySelector('.etat').innerHTML = (M ? 'Pas de prévision pour cette heure' : 'Les prévisions ne répondent pas') + ' : sites classés par distance. <span class="pl-bilan"></span>';
        else {
          const calme = r.vague != null && r.vague < 0.5 && (r.vent == null || r.vent < 12), agite = (r.vague != null && r.vague >= 1.2) || (r.vent != null && r.vent >= 20);
          c.querySelector('.etat').innerHTML = `Vagues <span class="fort">${r.vague != null ? fr(r.vague, 1) + ' m' : '?'}</span>${dir != null ? ' ' + duCap(dir) : ''}${r.vent != null ? `, vent <span class="fort">${Math.round(r.vent)} nœuds</span>` : ''} : <span class="pl-bilan"></span> ${calme ? 'Mer calme' : agite ? 'Mer agitée' : 'Mer peu agitée'}${r.vent != null ? `, vent ${duCap(r.dirVent)}${r.rafales != null ? `, rafales ${Math.round(r.rafales)} nœuds` : ''}` : ''}${r.eau != null ? `, eau à ${Math.round(r.eau)} °C` : ''}.`;
        }
        if (ab && mer != null) { const v = S.versMerc(ab.b[0], ab.b[1]), w = S.versMerc(ab.b[2], ab.b[3]); app.poser('pl-abri', { x0: v[0], y0: v[1], x1: w[0], y1: w[1] }, peindreAbri(ab, mer, null), 0.8); if (map.getLayer('pl-route-bord')) { map.moveLayer('pl-route-bord', 'pl-epaves'); map.moveLayer('pl-route', 'pl-epaves'); } } else app.retirer('pl-abri');
        await classer(c);
      }
      q.ouvrir = async (app) => {
        montrer(['pl-sites'], true);
        const c = q._c = app.repondre(q.libelle, `<p class="etat">Lecture des prévisions…</p>
          <div class="ligne"><label style="min-width:60px">Quand</label><input type="range" class="hh" min="0" max="84" step="1" value="${h}" style="flex:1"><span class="fort v-h" style="min-width:96px;text-align:right"></span></div>
          <div class="pl-liste pl-rangs"></div><div class="pl-detail"></div>
          <div class="puces pl-niv">${[6, 20, 40, 60].map(v => `<button data-n="${v}" aria-pressed="${niv() === v}">≤ ${v} m</button>`).join('')}</div>
          <div class="puces pl-quoi">${QUOI.map(k => `<button data-k="${k[0]}" aria-pressed="${montres().has(k[0])}">${k[1]}</button>`).join('')}</div>
          <div class="puces pl-vit">${[6, 12, 18, 25].map(v => `<button data-v="${v}" aria-pressed="${vitesse() === v}">${v} nœuds</button>`).join('')}</div>
          <p class="petit2">Départ : ${propre(DEP.nom)}. Distances par l'eau ; temps de route mer plate, à la vitesse choisie. Limite : la profondeur que le groupe ne dépasse pas.</p>
          <div class="legende">${COUL.map((k, i) => `<span><i style="background:${k}"></i>${MOTS[i]}</span>`).join('')}</div>`);
        c.querySelector('.hh').oninput = e => { h = +e.target.value; maj(c); };
        c.querySelector('.pl-niv').onclick = e => { const b = e.target.closest('button[data-n]'); if (!b) return; garde.ecrire('cartes.plongee.niveau', +b.dataset.n); c.querySelectorAll('.pl-niv button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); tour++; classer(c); };
        c.querySelector('.pl-quoi').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; const v = montres(); if (v.has(b.dataset.k)) v.delete(b.dataset.k); else v.add(b.dataset.k); garde.ecrire(CLE_Q, [...v]); b.setAttribute('aria-pressed', String(v.has(b.dataset.k))); tour++; classer(c); };
        c.querySelector('.pl-vit').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; garde.ecrire(CLE_V, +b.dataset.v); c.querySelectorAll('.pl-vit button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); tour++; classer(c); };
        map.setPaintProperty('pl-eau', 'color-relief-color', regleUnie(MER));
        await maj(c);
      };
      q.toucher = async (app, ll) => {
        const p = map.project(ll), f = map.queryRenderedFeatures([[p.x - 16, p.y - 16], [p.x + 16, p.y + 16]], { layers: ['pl-sites'] })[0];
        if (f) { const s = tousSites().find(t => t.id === f.properties.id), x = s && (lignes.find(y => y.s.id === s.id) || { s, e: null, cl: 0 }); if (x) elire(x, false); return; }
        const k = caseMasque(ll.lng, ll.lat), M0 = lireMasque();
        if (k < 0 || M0.terre[k] || !champ) { app.bulle(ll, 'À terre ou hors du secteur'); return; }
        const fch = ab ? ab.fetch[k] : NaN, d = champ.dist[k], z = await altitude(ll.lng, ll.lat);
        app.bulle(ll, `${z === z && z < 0 ? `<span class="fort">${m(-z)}</span> de fond` : 'En mer'}${fch === fch && mer != null ? `<small>${exposition(fch, mer)}</small>` : ''}${d < Infinity ? `<small>${milles(d)} depuis ${propre(DEP.nom)} · ${duree(d)}</small>` : ''}<small>${positionDM(ll.lng, ll.lat)}</small>`);
      };
      q.plein = () => {
        const t0 = maintenant().getTime(), grads = [];
        for (let k = 0; k <= 84; k++) { const hh = +new Date(t0 + k * 36e5).toLocaleTimeString('fr-FR', { hour: '2-digit', hour12: false, timeZone: opts.fuseau }).slice(0, 2); if (hh % 6 === 0) grads.push({ v: k, texte: hh === 0 ? jour(new Date(t0 + k * 36e5)) : hh === 12 ? '12 h' : '' }); }
        return { bloc: ['.pl-liste', '.pl-detail'], lecture: '.v-h', rangees: ['.pl-niv'], fermerBloc: () => { if (!elu) return false; elu = null; route(null); app.sansBulle(); const c = q._c; if (c) { c.querySelector('.pl-detail').innerHTML = ''; c.querySelectorAll('.pl-liste button').forEach(b => b.setAttribute('aria-pressed', 'false')); } return true; },
          ruban: { min: 0, max: 84, pas: 1, echelle: 11, graduations: grads, texte: v => v === 0 ? 'maintenant' : jour(dateDe(v)) + ' ' + heure(dateDe(v)), lire: () => h, ecrire: v => { const r = q._c && q._c.querySelector('.hh'); if (r) { r.value = v; r.oninput({ target: r }); } } } };
      };
      q.fermer = (app) => { tour++; elu = null; montrer(['pl-sites'], false); app.retirer('pl-abri', 'pl-route', 'pl-route-bord'); poserEau(MER); if (T) majMer(); };
      return q;
    })();
    if (!themes.sortie) delete themes.sortie;

    // --- Secours : qui appeler, et où l'on est ---
    themes.secours = (() => {
      const q = { theme: 'Secours', libelle: 'En cas d\'accident', aide: aide.secours, plein: false };
      const SEC = (CLUB && CLUB.secours) || opts.secours || {};
      q.ouvrir = async (app) => {
        const c = q._c = app.repondre(q.libelle, `<p class="etat">En mer, alerter le CROSS : <span class="fort">canal 16</span> à la VHF, ou le <span class="fort">196</span> au téléphone.</p>
          <p style="display:flex;flex-wrap:wrap;gap:8px;margin:8px 0"><a class="pl-appel fort" href="tel:196">Appeler le 196 · CROSS</a><a class="pl-appel" href="tel:15">15 · SAMU</a><a class="pl-appel" href="tel:112">112</a></p>
          <p>Position : <span class="pl-pos pl-ici">touche « Ma position »</span></p>
          <div class="puces"><button class="pl-ou">Ma position</button><button class="pl-copie" hidden>Copier</button></div>
          <p class="petit2">À dire : le nom du bateau, la position, ce qui s'est passé (pour un accident de plongée : profondeur, durée, heure de sortie de l'eau), le nombre de personnes touchées et leur état, ce qui a déjà été fait.</p>
          ${(SEC.lignes || []).map(l => `<p>${propre(l)}</p>`).join('')}
          <p class="petit2">Toucher la carte donne la position de l'endroit touché.</p>`);
        const ici = c.querySelector('.pl-ici'), copie = c.querySelector('.pl-copie');
        c.querySelector('.pl-ou').onclick = () => {
          if (!navigator.geolocation) { ici.textContent = 'localisation indisponible sur cet appareil'; return; }
          ici.textContent = 'recherche…';
          navigator.geolocation.getCurrentPosition(p => {
            const lon = p.coords.longitude, lat = p.coords.latitude; ici.textContent = positionDM(lon, lat) + (p.coords.accuracy ? ` (à ${Math.round(p.coords.accuracy)} m près)` : '');
            copie.hidden = false; copie.onclick = async () => { try { await navigator.clipboard.writeText(positionDM(lon, lat)); app.occupe(true, 'Position copiée'); setTimeout(() => app.occupe(false), 1600); } catch (e) { } };
            app.bulle({ lng: lon, lat }, `<span class="fort">Ici</span><small>${positionDM(lon, lat)}</small>`); map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 13.5), duration: 900 });
          }, () => { ici.textContent = 'position refusée ou introuvable : autoriser la localisation'; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
        };
      };
      q.toucher = (app, ll) => app.bulle(ll, `<span class="fort">${positionDM(ll.lng, ll.lat)}</span><small>${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}</small>`);
      return q;
    })();

    if (T) {
      for (const k in themes) { const q = themes[k], o = q.ouvrir; q.ouvrir = async function (a) { await majMer(); return o.call(q, a); }; }
      majMer().then(direct);   // sans attendre : la carte s'ouvre au niveau moyen, puis prend la marée du moment
      /* La mer en direct : hors des thèmes de plongée (qui ont leur propre niveau, au curseur), le niveau de l'eau suit
         la marée toutes les cinq minutes, et le sous-titre de la carte le dit. En vive-eau, la mer monte ici de plus
         d'un mètre par heure : en cinq minutes, le trait de côte avance de quelques mètres sur une plage plate. */
      const nos = new Set(Object.values(themes));
      function direct() {
        if (!serie || marePanne) { app.sousTitre(null); return; }
        const t = Date.now(), monte = T.niveau(serie, t + 6e5) > T.niveau(serie, t), ex = T.extremes(serie, t, t + 14 * 36e5)[0];
        app.sousTitre(`Mer à ${cote(MER)}, elle ${monte ? 'monte' : 'descend'}` + (ex ? ` · ${ex.pm ? 'PM' : 'BM'} ${hhmm(ex.t)}` : ''));
      }
      setInterval(async () => { if (document.hidden || nos.has(app.active)) return; await majMer(); direct(); }, 3e5);
      document.addEventListener('visibilitychange', async () => { if (!document.hidden && !nos.has(app.active)) { await majMer(); direct(); } });
    }
    return { themes, altitude, especes: ESPECES };
  }

  window.Socle.plongee = { installer, especes: ESPECES, especesManche: ESPECES_MANCHE };
})();
