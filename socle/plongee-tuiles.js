/* Tuiles de la carte de plongée : le relief terre-mer du secteur (relief mondial autour) et le fond « vu de près ».
   Ce fichier tourne dans l'atelier du socle (un fil à part, voir « L'atelier des tuiles » dans socle.js) ; la page le charge
   aussi, pour lire une altitude en un point et pour prendre le relais si l'atelier manque.
   D : { racine, index, indexFond, large, zt, zMonde }, posé par socle/mer.js. large : la mer de toute la Bretagne, à une
   cinquantaine de mètres (relais/mer_bretagne.py) ; elle remplace le relief mondial en mer, et prolonge l'image du fond. */
(self.ATELIERS = self.ATELIERS || {}).plongee = function (D, outils) {
  'use strict';
  const { toile, encoder } = outils;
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
        const c = toile(256); const ctx = c.getContext('2d', { willReadFrequently: true });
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
  /* ---------- Le large : toute la Bretagne ----------
     Une tuile du large (512 points, zooms 5 à 10) sert aussi toutes les tuiles plus fines qu'elle recouvre. Là où le zoom 10
     manque (pleine mer), le zoom 9 suffit. */
  const cacheLarge = new Map(), HAUT = 7.3, TERRE = 7.6;   // au-dessus de HAUT, le large dit « terre » : la hauteur vient du relief mondial
  const dansLarge = (quoi, z, x, y) => { const t = D.large && D.large[quoi][z]; return !!t && x >= t[0] && x <= t[1] && y >= t[2] && y <= t[3] && !((D.large.sans[quoi] || {})[z] || []).includes(x + '/' + y); };
  function parenteLarge(quoi, z, x, y) { for (let zz = Math.min(z, 10); zz >= 5; zz--) { const d = z - zz; if (dansLarge(quoi, zz, x >> d, y >> d)) return [zz, x >> d, y >> d]; } return null; }
  function largeDecode(quoi, zz, x, y) {
    const cle = quoi + zz + '/' + x + '/' + y;
    if (!cacheLarge.has(cle)) {
      cacheLarge.set(cle, (async () => {
        const r = await fetch(`${D.racine}large/${quoi}/${zz}/${x}/${y}.webp`); if (!r.ok) return null;
        const c = toile(512), ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0); const d = ctx.getImageData(0, 0, 512, 512).data; if (quoi === 'fond') return d;
        const a = new Float32Array(262144); for (let k = 0; k < 262144; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768; return a;
      })().catch(() => null));
      if (cacheLarge.size > 16) cacheLarge.delete(cacheLarge.keys().next().value);
    }
    return cacheLarge.get(cle);
  }
  async function lecteurLarge(z, x, y) {
    const p = z >= 5 && parenteLarge('relief', z, x, y), a = p && await largeDecode('relief', ...p); if (!a) return null;
    const f = 1 << (z - p[0]), ox = (x % f) * 512 / f, oy = (y % f) * 512 / f, pas = 1 / f;
    return (i, j) => {
      const sy = Math.min(510.999, Math.max(0, oy + (j + 0.5) * pas - 0.5)), j0 = sy | 0, v = sy - j0, sx = Math.min(510.999, Math.max(0, ox + (i + 0.5) * pas - 0.5)), i0 = sx | 0, u = sx - i0, k = j0 * 512 + i0;
      return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + 512] * (1 - u) + a[k + 513] * u) * v;
    };
  }
  async function monde512(z, x, y) {
    const large = await lecteurLarge(z, x, y);
    // Dans une mer à marée (zMonde 10), la mer vient du petit zoom, qui porte les fonds ; la terre garde le zoom 12.
    const fin = await lecteurMonde(Math.min(z, 12), z, x, y), gros = !large && D.zMonde < 12 && z > D.zMonde ? await lecteurMonde(D.zMonde, z, x, y) : null;
    const c = toile(512); const ctx = c.getContext('2d'), im = ctx.createImageData(512, 512), d = im.data;
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      let alt = fin ? fin(i, j) : 0;
      if (gros && alt === 0) alt = Math.min(0, gros(i, j));
      // Le large dit où est la mer (limite terre-mer officielle) ; une falaise ou un cap que sa maille déborde reste à terre.
      if (large) { const g = large(i, j); alt = g < HAUT && !(alt > 12) ? g : Math.max(alt, TERRE); }
      const t = alt + 32768, q = 4 * (j * 512 + i); d[q] = Math.floor(t / 256); d[q + 1] = Math.floor(t) % 256; d[q + 2] = Math.floor((t - Math.floor(t)) * 256); d[q + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    return encoder(c, 'image/png');
  }
  /* ---------- Le fond vu de près ----------
     L'image du fond s'arrête au zoom des tuiles (3,5 m par point à Antibes, 6 m en baie de Saint-Brieuc). Au-delà, la
     carte l'étirait : des aplats flous aux bords en marches d'escalier. Les tuiles plus fines sont calculées
     par l'atelier (un fil à part de la page) à partir de la dernière tuile réelle :
       - elle est relue en douceur, et ses limites (sable, herbier, roche) sont un peu bousculées par un bruit lent, pour
         qu'un bord naturel ne soit plus une droite floue ;
       - un grain lui est ajouté, qui dépend de ce que l'image montre : rides et piqueté sur le sable (clair), touffes
         serrées sur l'herbier (vert), marbrures plus dures sur la roche (sombre).
     Ce grain est un habillage, pas une mesure : il ne montre rien que le relevé ne sache. Il est le même d'une tuile à
     l'autre (il ne dépend que de la position sur la Terre), et s'efface en dézoomant. */
  const cacheFond = new Map(), cacheFondSrc = new Map();
  const dansFond = (z, x, y) => { const t = D.indexFond && D.indexFond.tuiles[z]; return !!t && x >= t[0] && x <= t[1] && y >= t[2] && y <= t[3]; };
  // Bruit de valeur, continu, entre 0 et 1 : le même en un point donné quelle que soit la tuile qui le demande.
  const alea = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const bruit = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (alea(i, j) * (1 - a) + alea(i + 1, j) * a) * (1 - b) + (alea(i, j + 1) * (1 - a) + alea(i + 1, j + 1) * a) * b; };
  function tuileFond(x, y) {
    const cle = x + '/' + y;
    if (!cacheFondSrc.has(cle)) {
      cacheFondSrc.set(cle, (async () => {
        const r = await fetch(`${D.racine}fond/${ZT()}/${x}/${y}.webp`); if (!r.ok) return null;
        const c = toile(512); const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0);
        return ctx.getImageData(0, 0, 512, 512).data;
      })().catch(() => null));
      if (cacheFondSrc.size > 16) cacheFondSrc.delete(cacheFondSrc.keys().next().value);
    }
    return cacheFondSrc.get(cle);
  }
  // zs, src : la tuile dont on part, celle du secteur ou, au large, celle de l'image de toute la Bretagne (dont les bords sont bousculés d'autant moins que sa maille est grande).
  async function fondFin(z, x, y, zs, src) {
    const dz = z - zs, n = 1 << dz, bouscule = Math.pow(2, zs - ZT()); if (!src) return null;
    const im = new ImageData(512, 512), d = im.data;
    const x0 = (x & (n - 1)) * 512 / n, y0 = (y & (n - 1)) * 512 / n, pas = 1 / n;
    // Position en points du zoom 18 (une vingtaine de centimètres) : l'unité du grain.
    const k18 = Math.pow(2, 18 - z), gx = x * 512 * k18, gy = y * 512 * k18, force = Math.min(1, 0.35 + 0.22 * Math.max(0, z - ZT() + (zs < ZT() ? 1 : 0)));
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      const wx = gx + i * k18, wy = gy + j * k18;
      // Bords bousculés : on lit la tuile un peu à côté, d'un écart lent (une quinzaine de mètres) et d'un écart court.
      const ex = (bruit(wx / 70, wy / 70) - 0.5) * 2.2 + (bruit(wx / 17 + 31, wy / 17) - 0.5) * 0.9, ey = (bruit(wx / 70 + 57, wy / 70 + 13) - 0.5) * 2.2 + (bruit(wx / 17, wy / 17 + 91) - 0.5) * 0.9;
      const sx = Math.min(510.999, Math.max(0, x0 + (i + 0.5) * pas - 0.5 + ex * bouscule)), sy = Math.min(510.999, Math.max(0, y0 + (j + 0.5) * pas - 0.5 + ey * bouscule));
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
        const c = toile(512); const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0);
        const d = ctx.getImageData(0, 0, 512, 512).data, a = new Float32Array(512 * 512);
        for (let k = 0; k < a.length; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768;
        return a;
      })().catch(() => null));
      if (cacheAlti.size > 30) cacheAlti.delete(cacheAlti.keys().next().value);
    }
    return cacheAlti.get(cle);
  }
  // Tuile demandée plus fine que celles du secteur : relue dans la tuile du secteur qui la contient, puis recodée.
  async function fine512(z, x, y) {
    const f = 1 << (z - ZT()), a = await tuileAlti(Math.floor(x / f), Math.floor(y / f)); if (!a) return null;
    const c = toile(512); const ctx = c.getContext('2d'), im = ctx.createImageData(512, 512), d = im.data;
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
    return encoder(c, 'image/png');
  }

  // Les demandes de la carte : « plongee » (relief 3D et teinte de l'eau, souvent la même tuile) et « plfond » (l'image du fond).
  const cacheRelief = new Map();
  const travaux = {
    async plongee([z, x, y]) {
      const cle = z + '/' + x + '/' + y; z = +z; x = +x; y = +y;
      if (!cacheRelief.has(cle)) {
        cacheRelief.set(cle, (async () => {
          if (dansIndex(z, x, y)) { const r = await fetch(`${D.racine}relief/${z}/${x}/${y}.png`); if (r.ok) return r.arrayBuffer(); }
          if (z > ZT() && dansIndex(ZT(), x >> (z - ZT()), y >> (z - ZT()))) { const b = await fine512(z, x, y); if (b) return b; }
          return monde512(z, x, y);
        })());
        if (cacheRelief.size > 120) cacheRelief.delete(cacheRelief.keys().next().value);
      }
      return (await cacheRelief.get(cle)).slice(0);
    },
    async plfond([z, x, y]) {
      const cle = z + '/' + x + '/' + y; z = +z; x = +x; y = +y;
      if (z <= ZT()) { if (!dansFond(z, x, y)) throw new Error('hors du secteur'); const r = await fetch(`${D.racine}fond/${z}/${x}/${y}.webp`); if (!r.ok) throw new Error('tuile absente'); return r.arrayBuffer(); }
      if (!dansFond(ZT(), x >> (z - ZT()), y >> (z - ZT()))) throw new Error('hors du secteur');
      if (!cacheFond.has(cle)) { cacheFond.set(cle, tuileFond(x >> (z - ZT()), y >> (z - ZT())).then(src => fondFin(z, x, y, ZT(), src)).catch(() => null)); if (cacheFond.size > 28) cacheFond.delete(cacheFond.keys().next().value); }
      const im = await cacheFond.get(cle); if (!im) throw new Error('tuile absente');
      return new ImageData(new Uint8ClampedArray(im.data), 512);   // une copie : l'original reste en mémoire
    },
    // Le fond de toute la Bretagne : la tuile elle-même jusqu'au zoom 10, un grain calculé au-delà.
    async pllarge([z, x, y]) {
      const cle = 'large' + z + '/' + x + '/' + y; z = +z; x = +x; y = +y; const d = Math.max(0, z - 10); if (!dansLarge('fond', z - d, x >> d, y >> d)) return new ImageData(2, 2);   // à terre : rien à dessiner
      if (!d) { const r = await fetch(`${D.racine}large/fond/${z}/${x}/${y}.webp`); if (!r.ok) throw new Error('tuile absente'); return r.arrayBuffer(); }
      if (!cacheFond.has(cle)) { cacheFond.set(cle, largeDecode('fond', 10, x >> d, y >> d).then(src => fondFin(z, x, y, 10, src)).catch(() => null)); if (cacheFond.size > 28) cacheFond.delete(cacheFond.keys().next().value); }
      const im = await cacheFond.get(cle); if (!im) throw new Error('tuile absente');
      return new ImageData(new Uint8ClampedArray(im.data), 512);
    }
  };
  return { travaux, tuileAlti, groupe: D.zt };   // groupe : au-delà de ce zoom, les tuiles sortent d'une même parente
};
