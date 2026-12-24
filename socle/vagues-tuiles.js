/* Relief terre-mer de la carte « Vagues » (tuiles préparées par relais/vagues_fonds.py, format « terrarium », 512 points).
   Les tuiles fines n'existent que près du rivage. Ailleurs, la tuile demandée est relue en douceur dans la plus fine de ses
   parentes ; hors de l'emprise, dans le relief mondial. Ce fichier tourne dans l'atelier du socle (un fil à part) et dans la
   page, qui s'en sert pour lire les altitudes du calcul des vagues.
   D : { racine, index } */
(self.ATELIERS = self.ATELIERS || {}).vagues = function (D, outils) {
  'use strict';
  const { toile, encoder } = outils, MONDE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
  const LISTES = {}; for (const z in D.index.tuiles) LISTES[z] = new Set(D.index.tuiles[z].map(t => t[0] + '/' + t[1]));
  const existe = (z, x, y) => !!LISTES[z] && LISTES[z].has(x + '/' + y);
  const url = (z, x, y) => `${D.racine}relief/${z}/${x}/${y}.webp`;
  const cache = new Map();
  function garder(cle, fabrique, max) { if (!cache.has(cle)) { cache.set(cle, fabrique().catch(() => null)); if (cache.size > max) cache.delete(cache.keys().next().value); } return cache.get(cle); }
  async function decoder(u, n) {
    const r = await fetch(u); if (!r.ok) return null;
    const c = toile(n), ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), 0, 0);
    const d = ctx.getImageData(0, 0, n, n).data, a = new Float32Array(n * n); for (let k = 0; k < a.length; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768; return a;
  }
  // Altitudes d'une tuile du dossier (512 × 512), ou null.
  const altis = (z, x, y) => existe(z, x, y) ? garder(z + '/' + x + '/' + y, () => decoder(url(z, x, y), 512), 40) : Promise.resolve(null);
  const monde = (z, x, y) => garder('m' + z + '/' + x + '/' + y, () => decoder(`${MONDE}${z}/${x}/${y}.png`, 256), 40);
  // Lecture adoucie d'une tuile source (n × n points, zoom zs) pour la tuile (z, x, y) de 512 points : (i, j) → altitude.
  function lecteur(a, n, zs, z, x, y) {
    const f = Math.pow(2, z - zs), ox = (x / f - Math.floor(x / f)) * n, oy = (y / f - Math.floor(y / f)) * n, pas = n / f / 512, m = n - 1.001;
    return (i, j) => { const sx = Math.min(m, Math.max(0, ox + (i + .5) * pas - .5)), sy = Math.min(m, Math.max(0, oy + (j + .5) * pas - .5)), i0 = sx | 0, j0 = sy | 0, u = sx - i0, v = sy - j0, k = j0 * n + i0; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v; };
  }
  function parente(z, x, y) { for (let zz = z; zz >= 9; zz--) { const d = z - zz; if (existe(zz, x >> d, y >> d)) return [zz, x >> d, y >> d]; } return null; }
  async function tuile(z, x, y) {
    const p = parente(z, x, y); let lire = null;
    if (p) { const a = await altis(...p); if (a) lire = lecteur(a, 512, p[0], z, x, y); }
    if (!lire) {   // le relief mondial : la terre au zoom 12, la mer au zoom 10 (c'est à ce zoom qu'il porte les fonds)
      const zt = Math.min(z, 12), zm = Math.min(z, 10), t = await monde(zt, x >> (z - zt), y >> (z - zt)), m = zm < zt ? await monde(zm, x >> (z - zm), y >> (z - zm)) : null;
      const lt = t && lecteur(t, 256, zt, z, x, y), lm = m && lecteur(m, 256, zm, z, x, y); lire = (i, j) => { const v = lt ? lt(i, j) : 0; return lm && v <= 0 ? Math.min(0, lm(i, j)) : v; };
    }
    const c = toile(512), ctx = c.getContext('2d'), im = ctx.createImageData(512, 512), d = im.data;
    for (let j = 0, q = 0; j < 512; j++) for (let i = 0; i < 512; i++, q += 4) { const t = lire(i, j) + 32768, e = Math.floor(t); d[q] = e >> 8; d[q + 1] = e & 255; d[q + 2] = (t - e) * 256; d[q + 3] = 255; }
    ctx.putImageData(im, 0, 0); return encoder(c, 'image/png');
  }
  const pretes = new Map();
  const travaux = {
    async vagues([z, x, y]) {
      const cle = z + '/' + x + '/' + y; z = +z; x = +x; y = +y;
      if (!pretes.has(cle)) { pretes.set(cle, existe(z, x, y) ? fetch(url(z, x, y)).then(r => r.ok ? r.arrayBuffer() : tuile(z, x, y)) : tuile(z, x, y)); if (pretes.size > 90) pretes.delete(pretes.keys().next().value); }
      try { return (await pretes.get(cle)).slice(0); } catch (e) { pretes.delete(cle); throw e; }
    }
  };
  return { travaux, altis, parente, existe, lecteur, groupe: 14 };
};
