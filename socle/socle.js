/* Socle commun des cartes.
   - Carte MapLibre plein écran : fond gris (Plan IGN vectoriel), Plan IGN HD et photo aérienne en bascule ; bâtiments en volume en vue 3D rapprochée.
   - Relief : MNT LiDAR HD de l'IGN, lu à la volée (WMS raster, flottants 32 bits) et converti en tuiles de relief ;
     repli sur les tuiles Terrarium là où l'IGN n'a pas de valeur (hors de France).
   - Interface : une rangée de thèmes (regroupés en familles), une réponse à la fois ; signets (des vues), recherche de lieux, 2D/3D.
   - Analyses : grille d'altitudes de la vue courante, pentes et expositions, soleil, ombres portées. */
(function () {
  'use strict';
  /* Ce fichier tourne deux fois : dans la page, et dans un « atelier », un fil à part (Web Worker) qui prépare les tuiles
     du relief, du Plan et des photos. Dans l'atelier il n'y a ni page ni document : tout ce qui suit la section « L'atelier
     des tuiles » n'y est pas exécuté. */
  const ATELIER = typeof document === 'undefined';
  const SOCLE_ICI = ATELIER ? self.location.href : document.currentScript ? document.currentScript.src : location.href;   // pour lire les fichiers du socle (vigilance.json)
  const GEOPF = 'https://data.geopf.fr';
  const MNT = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G';
  const MNS = 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G';
  const RGEALTI = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES';   // comprend les fonds proches de la côte (Litto3D)
  const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  const R = 20037508.342789244, RAD = Math.PI / 180;
  /* Couleurs des bâtiments de la BD TOPO. Par usage : une teinte par catégorie (mêmes teintes que socle/lod2.js). Réalistes :
     celle du matériau des murs (premier chiffre du code des fichiers fonciers ; l'enduit blanc cassé par défaut). */
  const COULEUR_USAGE = ['match', ['get', 'usage_1'], 'Résidentiel', '#e8dcc2', 'Commercial et services', '#7aa6c2', 'Industriel', '#9a8fb5', 'Agricole', '#c9b458', 'Religieux', '#c97b63', 'Sportif', '#7fb069', 'Annexe', '#cfcfcf', '#d6d2c8'];
  const COULEUR_MATERIAU = ['match', ['slice', ['to-string', ['coalesce', ['get', 'materiaux_des_murs'], '0']], 0, 1], '1', '#b9ad9c', '2', '#c8a878', '3', '#d6d2ca', '4', '#a8553e', '5', '#ece6da', '6', '#9b7653', '#e6dfd2'];

  // ---------- Géométrie ----------
  const versMerc = (lon, lat) => [lon * R / 180, Math.log(Math.tan((90 + lat) * Math.PI / 360)) * R / Math.PI];
  const versGeo = (x, y) => [x * 180 / R, Math.atan(Math.exp(y * Math.PI / R)) * 360 / Math.PI - 90];
  const distKm = (a, b) => { const dx = (a[0] - b[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), dy = a[1] - b[1]; return Math.hypot(dx, dy) * 111.2; };
  const wmts = (couche, fmt, style) => `${GEOPF}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${couche}&STYLE=${style || 'normal'}&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=${fmt}`;

  // ---------- Altitudes : lecture d'une grille auprès de l'IGN ----------
  /* Lit une grille d'altitudes sur une emprise en Mercator (x0, y0, x1, y1), en w × h mailles.
     Le service de l'IGN rééchantillonne au plus proche voisin : demandé directement en Mercator, il répète une ligne
     sur cinq ou six (son relief est rangé en degrés), ce qui crée de fausses marches. On le demande donc dans sa
     géométrie d'origine (mailles carrées en degrés), puis on recale les lignes en Mercator par interpolation. */
  async function lireBil(couche, x0, y0, x1, y1, w, h, signal) {
    const [lon0, lat0] = versGeo(x0, y0), [lon1, lat1] = versGeo(x1, y1);
    const hs = Math.max(2, Math.round(w * (lat1 - lat0) / (lon1 - lon0)));
    const u = `${GEOPF}/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${couche}&STYLES=&FORMAT=image/x-bil;bits=32&CRS=EPSG:4326&BBOX=${lat0},${lon0},${lat1},${lon1}&WIDTH=${w}&HEIGHT=${hs}`;
    let r = await fetch(u, { signal });
    if (!r.ok) { await new Promise(res => setTimeout(res, 600)); r = await fetch(u, { signal }); }   // un second essai : le service refuse parfois une requête qu'il accepte l'instant d'après
    if (!r.ok) throw new Error('Altitudes IGN : ' + r.status);
    const buf = await r.arrayBuffer();
    if (buf.byteLength < w * hs * 4) throw new Error('Altitudes IGN : réponse incomplète');
    const src = new Float32Array(buf, 0, w * hs), out = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      const lat = versGeo(0, y1 - (j + 0.5) * (y1 - y0) / h)[1];
      const f = Math.min(hs - 1, Math.max(0, (lat1 - lat) / (lat1 - lat0) * hs - 0.5)), ja = Math.floor(f), jb = Math.min(hs - 1, ja + 1), u2 = f - ja;
      for (let i = 0; i < w; i++) {
        const a = src[ja * w + i], b = src[jb * w + i];
        out[j * w + i] = absent(a) ? b : absent(b) ? a : a + (b - a) * u2;
      }
    }
    return out;
  }
  // Une toile de dessin, dans la page comme dans l'atelier ; et son contenu, rendu tel quel à la carte ou encodé.
  const toile = (l, h) => { if (ATELIER) return new OffscreenCanvas(l, h || l); const c = document.createElement('canvas'); c.width = l; c.height = h || l; return c; };
  /* Une tuile retouchée est rendue en points bruts (ImageData), sans repasser par un JPEG ou un PNG : ni attente, ni perte.
     (Les images toutes faites, transferToImageBitmap, arrivaient parfois vides sur la carte en venant de l'atelier.) */
  const rendre = c => c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const encoder = async (c, type, q) => (await (c.convertToBlob ? c.convertToBlob({ type, quality: q }) : new Promise(res => c.toBlob(res, type, q)))).arrayBuffer();
  // Une tuile du réseau : ses octets, ou null si elle n'existe pas. Un service débordé (429, 5xx) a droit à un second essai.
  async function octets(url, signal) {
    for (let essai = 0; ; essai++) {
      let r = null; try { r = await fetch(url, { signal }); } catch (e) { if (signal && signal.aborted) throw e; }
      if (r && r.ok) return r.arrayBuffer();
      if (essai || (r && r.status !== 429 && r.status < 500)) return null;
      await new Promise(res => setTimeout(res, 700));
    }
  }
  // Somme cumulée d'une grille 256 × 256, et compte des points marqués dans un carré : [marqués, total].
  const somme = src => { const I = new Int32Array(257 * 257); for (let j = 0; j < 256; j++) { let l = 0; for (let i = 0; i < 256; i++) { l += src[j * 256 + i]; I[(j + 1) * 257 + i + 1] = I[j * 257 + i + 1] + l; } } return I; };
  const compte = (I, i, j, r) => { const a = Math.max(0, i - r), b = Math.min(255, i + r), e = Math.max(0, j - r), f = Math.min(255, j + r); return [I[(f + 1) * 257 + b + 1] - I[e * 257 + b + 1] - I[(f + 1) * 257 + a] + I[e * 257 + a], (b - a + 1) * (f - e + 1)]; };
  const absent = v => !(v > -500 && v < 9000);   // valeurs « sans donnée » de l'IGN (-9999, -99999 et leurs interpolations)

  /* Grille d'altitudes sur une emprise géographique. bornes = [ouest, sud, est, nord]. largeur en pixels.
     surface = true : modèle de surface (arbres et bâtiments compris). Les absences valent NaN. */
  async function grille(bornes, largeur, opts) {
    opts = opts || {};
    const [x0, y0] = versMerc(bornes[0], bornes[1]), [x1, y1] = versMerc(bornes[2], bornes[3]);
    const w = Math.max(16, Math.round(largeur)), h = Math.max(16, Math.min(900, Math.round(w * (y1 - y0) / (x1 - x0))));
    const z = await lireBil(opts.couche || (opts.surface ? MNS : MNT), x0, y0, x1, y1, w, h, opts.signal);
    let zmin = Infinity, zmax = -Infinity;
    for (let i = 0; i < z.length; i++) { if (absent(z[i])) z[i] = NaN; else { if (z[i] < zmin) zmin = z[i]; if (z[i] > zmax) zmax = z[i]; } }
    const latMil = (bornes[1] + bornes[3]) / 2;
    return { z, w, h, x0, y0, x1, y1, bornes, zmin, zmax, pas: (x1 - x0) / w * Math.cos(latMil * RAD), surface: !!opts.surface };
  }
  function indice(g, lon, lat) {
    const [x, y] = versMerc(lon, lat);
    const i = Math.floor((x - g.x0) / (g.x1 - g.x0) * g.w), j = Math.floor((g.y1 - y) / (g.y1 - g.y0) * g.h);
    return (i < 0 || j < 0 || i >= g.w || j >= g.h) ? -1 : j * g.w + i;
  }

  // Pente (degrés) et exposition (azimut vers lequel le versant regarde, 0 = nord) par différences centrées.
  function pentes(g) {
    const { z, w, h, pas } = g, p = new Float32Array(w * h), e = new Float32Array(w * h);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      const dzx = (z[k + 1] - z[k - 1]) / (2 * pas), dzy = (z[k - w] - z[k + w]) / (2 * pas);   // x vers l'est, y vers le nord
      if (dzx !== dzx || dzy !== dzy) { p[k] = NaN; e[k] = NaN; continue; }
      p[k] = Math.atan(Math.hypot(dzx, dzy)) / RAD;
      e[k] = (Math.atan2(-dzx, -dzy) / RAD + 360) % 360;
    }
    return { pente: p, expo: e };
  }

  // Position du soleil (formules de l'almanach, précision de l'ordre du demi-degré). azimut depuis le nord, hauteur en degrés.
  function soleil(date, lat, lon) {
    const d = date.getTime() / 864e5 - 0.5 + 2440588 - 2451545;
    const M = RAD * (357.5291 + 0.98560028 * d);
    const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L = M + C + RAD * 102.9372 + Math.PI, eps = RAD * 23.4397;
    const dec = Math.asin(Math.sin(L) * Math.sin(eps)), ad = Math.atan2(Math.sin(L) * Math.cos(eps), Math.cos(L));
    const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - ad, phi = RAD * lat;
    const haut = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    return { azimut: (az / RAD + 180 + 360) % 360, hauteur: haut / RAD };
  }

  // Le point k de la grille reçoit-il le soleil ? On remonte le rayon vers le soleil jusqu'à sortir de la grille ou dépasser le plus haut relief.
  // Le relief est lu par interpolation entre mailles : au plus proche voisin, un rayon rasant qui longe un versant
  // accroche une maille plus haute une fois sur deux et dessine de fausses bandes d'ombre.
  function eclaire(g, k, azimut, hauteur) {
    if (hauteur <= 0) return false;
    const { z, w, h, pas, zmax } = g, z0 = z[k];
    if (z0 !== z0) return true;
    const dx = Math.sin(azimut * RAD), dy = -Math.cos(azimut * RAD), tan = Math.tan(hauteur * RAD) * pas;
    const i0 = k % w, j0 = (k - i0) / w, marge = (g.surface ? 1.5 : 0.3) + 0.04 * pas;
    for (let t = 1; ; t += (t < 16 ? 1 : t * 0.06)) {
      const x = i0 + dx * t, y = j0 + dy * t;
      if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return true;
      const rayon = z0 + marge + t * tan;
      if (rayon > zmax) return true;
      const i = x | 0, jj = y | 0, fx = x - i, fy = y - jj, a = jj * w + i, i1 = i < w - 1 ? 1 : 0, j1 = jj < h - 1 ? w : 0;
      const zi = (z[a] * (1 - fx) + z[a + i1] * fx) * (1 - fy) + (z[a + j1] * (1 - fx) + z[a + j1 + i1] * fx) * fy;
      if (zi > rayon) return false;
    }
  }
  function ombres(g, azimut, hauteur) {
    const n = g.w * g.h, o = new Uint8Array(n);
    for (let k = 0; k < n; k++) o[k] = eclaire(g, k, azimut, hauteur) ? 0 : 1;
    return o;
  }

  // Dessine une grille : couleur(k) renvoie [r, v, b, a] (0-255) ou rien. Renvoie une image prête à poser sur la carte.
  function peindre(g, couleur) {
    const c = toile(g.w, g.h);
    const ctx = c.getContext('2d'), im = ctx.createImageData(g.w, g.h), d = im.data;
    for (let k = 0, n = g.w * g.h; k < n; k++) { const q = couleur(k); if (q) { d[4 * k] = q[0]; d[4 * k + 1] = q[1]; d[4 * k + 2] = q[2]; d[4 * k + 3] = q[3]; } }
    ctx.putImageData(im, 0, 0);
    return c.toDataURL('image/png');
  }

  // ---------- Relief pour la carte : protocole « ignalti » ----------
  const cacheTuiles = new Map();
  async function tuileTerrarium(z, x, y) {
    const zz = Math.min(z, 14), f = 1 << (z - zz);
    const r = await fetch(TERRARIUM.replace('{z}', zz).replace('{x}', Math.floor(x / f)).replace('{y}', Math.floor(y / f)));
    const bmp = await createImageBitmap(await r.blob());
    const c = toile(256);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bmp, (x % f) * 256 / f, (y % f) * 256 / f, 256 / f, 256 / f, 0, 0, 256, 256);
    return ctx.getImageData(0, 0, 256, 256).data;
  }
  let tuilePlate = null;
  // surface = true : modèle de surface (arbres et bâtiments compris), complété par le sol nu là où il manque.
  async function tuileRelief(z, x, y, surface) {
    const t = 2 * R / (1 << z), x0 = -R + x * t, y1 = R - y * t;
    // En pleine mer (le relief mondial est partout sous -3 m), il n'y a ni LiDAR à demander ni relief à montrer :
    // une tuile plate, faite une fois, évite deux requêtes par tuile.
    const lim = await bornesAlti(z, x, y);
    if (lim && lim.max < -3) {
      if (!tuilePlate) { const c0 = toile(256); const g = c0.getContext('2d'); g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, 256, 256); tuilePlate = encoder(c0, 'image/png'); }
      return (await tuilePlate).slice(0);
    }
    let alt = null;
    try { alt = await lireBil(MNT, x0, y1 - t, x0 + t, y1, 256, 256); } catch (e) { alt = null; }
    /* Au bord de ses données, en mer, le service de l'IGN mélange parfois son « sans donnée » à de vraies altitudes : il
       en sort des valeurs de -80 ou -400 m, qui creusaient des puits noirs dans la mer en vue 3D. Le sol du LiDAR HD ne
       descend pas sous les plus basses mers (-7 m environ en Manche) : tout ce qui est sous -12 m est écarté. */
    if (alt) for (let k = 0; k < 65536; k++) if (alt[k] < -12) alt[k] = NaN;
    /* Arbres : le modèle de surface brut, point par point, donne un hérisson (chaque cime est un pic, et le maillage de
       la carte n'en garde qu'un point sur deux). On ne garde donc que la hauteur du couvert au-dessus du sol (surface
       moins sol nu), sans ce qui fait moins de 2 m (herbes, bruit : routes et prés restent lisses), puis on l'adoucit
       avant de la reposer sur le sol : la forêt devient un volume aux formes rondes, les lisières restent nettes. */
    if (surface && alt) {
      try {
        const s = await lireBil(MNS, x0, y1 - t, x0 + t, y1, 256, 256), h = new Float32Array(65536), tmp = new Float32Array(65536);
        for (let k = 0; k < 65536; k++) { const d = absent(s[k]) || absent(alt[k]) ? 0 : s[k] - alt[k]; h[k] = d < 2 ? 0 : Math.min(d, 60); }
        const r = z >= 16 ? 3 : z >= 15 ? 2 : 1;   // rayon de l'adoucissement, en points : 5 m environ à tous les zooms
        for (let passe = 0; passe < 2; passe++) {   // deux passes de moyenne glissante, en ligne puis en colonne : proche d'un flou de Gauss
          for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { let a = 0, n = 0; for (let d = -r; d <= r; d++) { const ii = i + d; if (ii >= 0 && ii < 256) { a += h[j * 256 + ii]; n++; } } tmp[j * 256 + i] = a / n; }
          for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { let a = 0, n = 0; for (let d = -r; d <= r; d++) { const jj = j + d; if (jj >= 0 && jj < 256) { a += tmp[jj * 256 + i]; n++; } } h[j * 256 + i] = a / n; }
        }
        for (let k = 0; k < 65536; k++) if (!absent(alt[k])) alt[k] += h[k];
      } catch (e) { /* on garde le sol nu */ }
    }
    const c = toile(256);
    const ctx = c.getContext('2d'), im = ctx.createImageData(256, 256), d = im.data;
    let manque = !alt;
    if (alt) for (let k = 0; k < 65536; k++) if (absent(alt[k])) { manque = true; break; }
    let repli = null;
    if (manque) { try { repli = await tuileTerrarium(z, x, y); } catch (e) { repli = null; } }
    for (let k = 0; k < 65536; k++) {
      if (alt && !absent(alt[k])) {
        const v = alt[k] + 32768; d[4 * k] = Math.floor(v / 256); d[4 * k + 1] = Math.floor(v) % 256; d[4 * k + 2] = Math.floor((v - Math.floor(v)) * 256);
      } else if (repli && repli[4 * k] >= 128) { d[4 * k] = repli[4 * k]; d[4 * k + 1] = repli[4 * k + 1]; d[4 * k + 2] = repli[4 * k + 2]; }
      else if (repli) { d[4 * k] = 128; d[4 * k + 1] = 0; d[4 * k + 2] = 0; }   // le relief mondial porte les fonds marins aux petits zooms : la mer reste plate, au niveau zéro
      else { d[4 * k] = 128; d[4 * k + 1] = 0; d[4 * k + 2] = 0; }
      d[4 * k + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    return encoder(c, 'image/png');
  }
  /* Plan IGN HD seul. Il ne couvre pas tout : à terre (centre de la Bretagne) il laisse du blanc, comblé plus bas par le Plan IGN v2 ;
     en mer il ne dessine le bleu que près des côtes et laisse le large en blanc. Ce blanc-là est repeint en bleu, mais
     seulement là où le relief mondial donne franchement de la mer (altitude sous -2 m) : un blanc de terre reste blanc. */
  const MER_PLAN = [64, 130, 156];
  const planMer = { fin: null };
  const cacheMer = new Map();
  // Altitudes (mètres) d'une tuile du relief mondial, zoom 10 au plus : c'est à ces zooms qu'il porte les fonds marins.
  function altiMonde(z, x, y) {
    const cle = z + '/' + x + '/' + y;
    if (!cacheMer.has(cle)) {
      cacheMer.set(cle, (async () => {
        const r = await fetch(TERRARIUM.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok) throw new Error('relief mondial ' + r.status);
        const bmp = await createImageBitmap(await r.blob()), c = toile(256);
        const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
        const d = ctx.getImageData(0, 0, 256, 256).data, a = new Float32Array(65536);
        for (let k = 0; k < 65536; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768;
        return a;
      })().catch(() => null));
      if (cacheMer.size > 60) cacheMer.delete(cacheMer.keys().next().value);
    }
    return cacheMer.get(cle);
  }
  // Altitude du relief mondial en un point (interpolée) ; négative en mer. Sert aussi de profondeur de repli au large.
  async function altitudeMonde(lon, lat) {
    const n = 1024, fx = (lon + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n;
    const a = await altiMonde(10, Math.floor(fx), Math.floor(fy)); if (!a) return NaN;
    return a[Math.min(255, Math.floor((fy % 1) * 256)) * 256 + Math.min(255, Math.floor((fx % 1) * 256))];
  }
  // Altitudes extrêmes du relief mondial sur une tuile (z, x, y), d'après sa tuile parente : un tri rapide entre la
  // pleine mer, l'intérieur des terres et la côte, sans rien demander de plus que cette tuile parente, gardée en mémoire.
  async function bornesAlti(z, x, y) {
    const zz = Math.min(z, 10), f = 1 << (z - zz), a = await altiMonde(zz, Math.floor(x / f), Math.floor(y / f)); if (!a) return null;
    const i0 = Math.max(0, Math.floor((x % f) * 256 / f) - 1), i1 = Math.min(255, Math.ceil(((x % f) + 1) * 256 / f)), j0 = Math.max(0, Math.floor((y % f) * 256 / f) - 1), j1 = Math.min(255, Math.ceil(((y % f) + 1) * 256 / f));
    let min = Infinity, max = -Infinity;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = a[j * 256 + i]; if (v < min) min = v; if (v > max) max = v; }
    return { min, max };
  }
  // Masque de mer d'une tuile (z, x, y) : 1 là où le relief mondial est sous -2 m, interpolé depuis sa tuile parente.
  async function masqueMer(z, x, y) {
    const zz = Math.min(z, 10), f = 1 << (z - zz), a = await altiMonde(zz, Math.floor(x / f), Math.floor(y / f));
    if (!a) return null;
    const m = new Uint8Array(65536), ox = (x % f) * 256 / f, oy = (y % f) * 256 / f; let mer = 0;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const sx = Math.min(254.999, Math.max(0, ox + (i + 0.5) / f - 0.5)), sy = Math.min(254.999, Math.max(0, oy + (j + 0.5) / f - 0.5));
      const i0 = sx | 0, j0 = sy | 0, u = sx - i0, v = sy - j0, k = j0 * 256 + i0;
      const alt = (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + 256] * (1 - u) + a[k + 257] * u) * v;
      if (alt < -0.5) { m[j * 256 + i] = 1; mer++; }
    }
    return mer ? m : null;
  }
  /* Trous du Plan HD à terre. L'IGN ne l'a pas encore produit partout : au sud de Saint-Brieuc (Loudéac, Pontivy) ses
     tuiles existent mais sont blanches, sur une emprise aux bords droits. Les grandes plages blanches qui restent après le
     traitement de la mer (cœur : tout un voisinage de 5 × 5 blanc, sur plus de 1 500 points de la tuile, puis leur lisière)
     sont remplies par le Plan IGN v2 de la même tuile : un autre dessin, mais la carte n'a plus de trou. Ses noms sont
     dans l'image ; dans ces trous seulement, ils peuvent doubler ceux du fond. */
  async function comblerPlan(brut, z, x, y) {
    if (!brut) return brut;
    try {
      const c = toile(256);
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(await createImageBitmap(new Blob([brut])), 0, 0);
      const im = ctx.getImageData(0, 0, 256, 256), d = im.data;
      let blancs = 0; for (let k = 0; k < 65536; k += 7) if (d[4 * k] > 243 && d[4 * k + 1] > 243 && d[4 * k + 2] > 243) blancs++;
      if (blancs < 220) return brut;   // moins de 2 % de blanc : rien à combler
      const blanc = new Uint8Array(65536); for (let k = 0; k < 65536; k++) blanc[k] = d[4 * k] > 243 && d[4 * k + 1] > 243 && d[4 * k + 2] > 243 ? 1 : 0;
      const Ib = somme(blanc), coeur = new Uint8Array(65536); let nc = 0;
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const q = compte(Ib, i, j, 2); if (q[0] >= q[1]) { coeur[j * 256 + i] = 1; nc++; } }
      if (nc < 1500) return brut;   // des taches blanches du dessin, pas un manque
      if ((await etrangerDe(z, x, y)).part > 0.97) return brut;   // tuile à l'étranger : son blanc est couvert par la carte du pays, rien à demander
      const r = await fetch(wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png').replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok) return brut;
      const c2 = toile(256);
      const ctx2 = c2.getContext('2d', { willReadFrequently: true }); ctx2.drawImage(await createImageBitmap(await r.blob()), 0, 0);
      const v2 = ctx2.getImageData(0, 0, 256, 256).data, Ic = somme(coeur);
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
        const k = j * 256 + i; if (!compte(Ic, i, j, 2)[0] || d[4 * k] + d[4 * k + 1] + d[4 * k + 2] < 690) continue;   // le cœur et sa lisière claire
        if (v2[4 * k + 3] < 128) continue;
        d[4 * k] = v2[4 * k]; d[4 * k + 1] = v2[4 * k + 1]; d[4 * k + 2] = v2[4 * k + 2];
      }
      return im;
    } catch (e) { return brut; }   // le Plan v2 ne répond pas : le blanc reste
  }
  /* Depuis le 21/12/2026, le manque du Plan HD à terre reste blanc sur toutes les cartes : le Plan v2 qui le comblait
     porte ses propres noms, qui doublaient ceux du socle (« Plédran Plédran »). Remettre COMBLER à true pour le rétablir. */
  const COMBLER = false;
  async function tuilePlan(z, x, y, signal) { const brut = await tuilePlanHD(z, x, y, signal); return COMBLER ? comblerPlan(brut, z, x, y) : brut; }
  async function tuilePlanHD(z, x, y, signal) {
    const c = toile(256);
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 256, 256);
    let brut = await octets(`${GEOPF}/tms/1.0.0/IGNF_PLAN-IGN-HD/${z}/${x}/${y}.jpeg`, signal), agrandie = false;   // tuile absente : blanc
    /* Le Plan HD a des trous (tuiles jamais produites, au sud de Saint-Brieuc par exemple) : on agrandit le morceau de la
       tuile parente, jusqu'à quatre niveaux au-dessus, plutôt que de laisser un carré blanc. Plus flou, mais à sa place. */
    for (let k = 1; !brut && k <= 4 && z - k >= 6; k++) {
      const parente = await octets(`${GEOPF}/tms/1.0.0/IGNF_PLAN-IGN-HD/${z - k}/${x >> k}/${y >> k}.jpeg`, signal); if (!parente) continue;
      try {
        const im = await createImageBitmap(new Blob([parente])), n = 1 << k, t = 256 / n;
        ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, (x % n) * t, (y % n) * t, t, t, 0, 0, 256, 256);
        brut = parente; agrandie = true;
      } catch (e) { /* on essaie plus haut */ }
    }
    const tel = () => agrandie ? rendre(c) : brut;   // la tuile sans retouche : ses octets d'origine, ou l'agrandissement de sa parente
    // Loin de la mer (tout est au-dessus de 4 m), il n'y a rien à repeindre : la tuile part sans être décodée.
    const lim = await bornesAlti(z, x, y);
    if (brut && lim && lim.min > 4) return tel();
    if (brut && !agrandie) { try { ctx.drawImage(await createImageBitmap(new Blob([brut], { type: 'image/jpeg' })), 0, 0); } catch (e) { return brut; } }
    const im = ctx.getImageData(0, 0, 256, 256), d = im.data;
    // Le plan a deux bleus de mer (un clair par endroits près des côtes) : le clair est ramené au bleu courant, sinon la mer
    // se lit en rectangles. Une tuile sans blanc ni bleu clair (moins de 1 %) est rendue telle quelle.
    const clair = k => { const r = d[4 * k], g = d[4 * k + 1], b = d[4 * k + 2]; return r > 48 && r < 104 && g > 137 && g < 178 && b > 160 && b < 208 && b - r > 80; };   // du bleu clair du plan (76, 158, 188) à ses mélanges avec le bleu courant
    let blancs = 0, clairs = 0; for (let k = 0; k < 65536; k += 7) { if (d[4 * k] > 243 && d[4 * k + 1] > 243 && d[4 * k + 2] > 243) blancs++; else if (clair(k)) clairs++; }
    if (blancs < 20 && clairs < 90 && brut) return tel();
    let m = await masqueMer(z, x, y);
    // Un module (les fonds marins) peut donner un trait de côte bien plus fin que le relief mondial : 1 mer, 0 terre, 2 inconnu.
    if (planMer.fin && !(lim && lim.max < -20)) { try { const f = await planMer.fin(z, x, y); if (f) { const g = new Uint8Array(65536); for (let k = 0; k < 65536; k++) g[k] = f[k] === 2 ? (m ? m[k] : 0) : f[k]; m = g; } } catch (e) { /* on garde le masque grossier */ } }
    if (!m) { if (!brut) return rendre(c); m = new Uint8Array(65536); }   // pas de mer connue ici : restent les trous cernés de bleu, plus bas
    /* Seules les grandes plages blanches sont repeintes : un nom écrit en blanc sur la mer doit rester lisible. Un point
       est au cœur d'une plage si tout son voisinage (5 × 5) est blanc ; la plage est ensuite élargie de cinq
       points, pour reprendre sa lisière pâle jusqu'au bleu du plan. */
    const blanc = new Uint8Array(65536); for (let k = 0; k < 65536; k++) blanc[k] = d[4 * k] > 236 && d[4 * k + 1] > 236 && d[4 * k + 2] > 236 ? 1 : 0;
    const Ib = somme(blanc), coeur = new Uint8Array(65536);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const q = compte(Ib, i, j, 2); coeur[j * 256 + i] = q[0] >= q[1] ? 1 : 0; }
    const Ic = somme(coeur); let change = false;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const k = j * 256 + i; if (!m[k] || d[4 * k] + d[4 * k + 1] + d[4 * k + 2] < 395 || !compte(Ic, i, j, 5)[0]) continue;   // plus clair que la mer du plan, au bord d'une plage blanche
      d[4 * k] = MER_PLAN[0]; d[4 * k + 1] = MER_PLAN[1]; d[4 * k + 2] = MER_PLAN[2]; change = true;
    }
    if (clairs >= 90) for (let k = 0; k < 65536; k++) if (m[k] && clair(k)) { d[4 * k] = MER_PLAN[0]; d[4 * k + 1] = MER_PLAN[1]; d[4 * k + 2] = MER_PLAN[2]; change = true; }
    /* Trous blancs en mer. Près des côtes, le relief mondial est trop grossier pour dire où est la mer : un banc, une
       anse, un haut-fond restaient en blanc au milieu du bleu. Chaque plage blanche restante est suivie de proche en
       proche, et l'on regarde ce qui la borde dans la tuile : cernée de bleu aux trois quarts au moins, c'est un trou
       dans la mer, repeint ; bordée de terre, c'est un manque du plan à terre, laissé blanc. Le bord de la tuile ne
       compte pas : un trou à cheval sur deux tuiles est jugé de chaque côté sur ce qui l'entoure. */
    if (brut) {
      const bleu = k => { const r = d[4 * k], b = d[4 * k + 2]; return r < 120 && b > 120 && b - r > 40; };
      const zone = new Uint8Array(65536); let nz = 0;
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const k = j * 256 + i; if (!bleu(k) && d[4 * k] + d[4 * k + 1] + d[4 * k + 2] >= 395 && compte(Ic, i, j, 5)[0]) { zone[k] = 1; nz++; } }
      if (nz) {
        const pile = new Int32Array(65536), membres = new Int32Array(65536), indecis = [];
        for (let k0 = 0; k0 < 65536; k0++) {
          if (zone[k0] !== 1) continue;
          let np = 0, nm = 0, nb = 0, na = 0; pile[np++] = k0; zone[k0] = 2;
          while (np) {
            const k = pile[--np], i = k & 255, j = k >> 8; membres[nm++] = k;
            for (let v = 0; v < 4; v++) {
              const ii = i + (v === 0 ? 1 : v === 1 ? -1 : 0), jj = j + (v === 2 ? 1 : v === 3 ? -1 : 0); if (ii < 0 || jj < 0 || ii > 255 || jj > 255) continue;
              const q = jj * 256 + ii;
              if (zone[q] === 1) { zone[q] = 2; pile[np++] = q; } else if (!zone[q]) { if (bleu(q)) nb++; else na++; }
            }
          }
          if (nb >= 1 && nb >= 3 * na) { for (let n = 0; n < nm; n++) { const k = membres[n]; d[4 * k] = MER_PLAN[0]; d[4 * k + 1] = MER_PLAN[1]; d[4 * k + 2] = MER_PLAN[2]; } change = true; }
          else if (nm >= 150) indecis.push(membres.slice(0, nm));
        }
        /* Les grandes plages restées indécises (elles débordent de la tuile, ou touchent autant la terre que la mer), près
           du niveau de la mer seulement : on demande à l'IGN une petite grille d'altitudes (64 × 64). Son relief n'a pas
           de valeur en mer : une plage dont les trois quarts sont sans altitude, ou sous 30 cm, est de la mer. À
           l'intérieur des terres rien n'est demandé, et un manque du plan y reste blanc. */
        if (indecis.length && lim && lim.min < 3) {
          try {
            const t = 2 * R / (1 << z), x0 = -R + x * t, y1 = R - y * t, alt = await lireBil(RGEALTI, x0, y1 - t, x0 + t, y1, 64, 64);
            for (const mb of indecis) {
              let mer = 0; for (let n = 0; n < mb.length; n++) { const k = mb[n], v = alt[(k >> 10) * 64 + ((k & 255) >> 2)]; if (absent(v) || v < 0.3) mer++; }
              if (mer >= 0.75 * mb.length) { for (let n = 0; n < mb.length; n++) { const k = mb[n]; d[4 * k] = MER_PLAN[0]; d[4 * k + 1] = MER_PLAN[1]; d[4 * k + 2] = MER_PLAN[2]; } change = true; }
            }
          } catch (e) { /* altitudes indisponibles : la plage reste blanche */ }
        }
      }
    }
    if (!change && brut) return tel();
    return im;
  }
  /* Photos posées par-dessus la photo courante : une prise de vue plus récente (ortho-express) ou plus fine (très haute
     résolution), qui ne couvrent qu'une partie du pays. Hors de leur emprise, leurs tuiles manquent, ou sont blanches
     (le JPEG n'a pas de transparence) : on rend ici ce blanc transparent, pour laisser voir la photo du dessous.
     Seules les grandes plages blanches sont percées (cœur : tout un voisinage de 5 × 5 blanc ; puis leur lisière claire) :
     un toit blanc, un névé restent en place. */
  let tuileVide = null;
  const vide = async () => {
    if (!tuileVide) { const c = toile(256); c.getContext('2d'); tuileVide = encoder(c, 'image/png'); }   // une toile de l'atelier ne s'encode qu'une fois son contexte créé
    return (await tuileVide).slice(0);
  };
  // Hors de l'emprise de cette photo : null. Sinon ses octets, ou une image percée là où elle est blanche.
  async function tuileSur(couche, z, x, y, signal) {
    const brut = await octets(wmts(couche, 'image/jpeg').replace('{z}', z).replace('{x}', x).replace('{y}', y), signal);
    if (!brut) return null;
    const c = toile(256);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    try { ctx.drawImage(await createImageBitmap(new Blob([brut], { type: 'image/jpeg' })), 0, 0); } catch (e) { return brut; }
    const im = ctx.getImageData(0, 0, 256, 256), d = im.data;
    let blancs = 0; for (let k = 0; k < 65536; k += 5) if (d[4 * k] > 250 && d[4 * k + 1] > 250 && d[4 * k + 2] > 250) blancs++;
    if (blancs < 40) return brut;
    const blanc = new Uint8Array(65536); for (let k = 0; k < 65536; k++) blanc[k] = d[4 * k] > 250 && d[4 * k + 1] > 250 && d[4 * k + 2] > 250 ? 1 : 0;
    const Ib = somme(blanc), coeur = new Uint8Array(65536); let coeurs = 0;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const q = compte(Ib, i, j, 2); if (q[0] >= q[1]) { coeur[j * 256 + i] = 1; coeurs++; } }
    if (!coeurs) return brut;
    if (coeurs > 65000) return null;
    const Ic = somme(coeur);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const k = j * 256 + i; if (d[4 * k] > 205 && d[4 * k + 1] > 205 && d[4 * k + 2] > 205 && compte(Ic, i, j, 4)[0]) d[4 * k + 3] = 0; }
    return im;
  }
  /* ---------- Remparts : la photo redessinée là où le drapé l'étire ----------
     La photo aérienne est prise à la verticale. Drapée sur le relief, un de ses points couvre une bande de paroi
     d'autant plus haute que la pente est forte : l'étirement vaut 1 / cos(pente), 2 à 60°, 4 à 76°, 6 à 80°. Sur un
     rempart, un seul point de la photo s'étale ainsi sur des dizaines de mètres et dessine des traînées verticales.
     Là où l'étirement passe 1,7 (54°), la photo est fondue, progressivement jusqu'à 3 (70°), dans une paroi dessinée : la teinte
     moyenne de la photo alentour (la végétation des remparts reste verte), éclairée d'après le relief, rayée de bancs
     horizontaux qui suivent l'altitude, comme les coulées empilées d'un rempart. Ce dessin est plausible, pas mesuré :
     la vraie paroi n'a pas été photographiée. Il ne sert qu'en vue 3D, où l'étirement existe ; vue de dessus, la photo
     reste telle quelle. Le bruit est calé sur les coordonnées du terrain : les tuiles voisines se raccordent. */
  const REMP0 = 1.7, REMP1 = 3, ZREMP = 12;
  const cacheAltiPhoto = new Map();
  // Altitudes décodées d'une tuile de relief (celle que la carte a déjà demandée pour le maillage 3D, si elle l'a fait).
  function altiRelief(z, x, y) {
    const cle = 'ignalti://' + z + '/' + x + '/' + y;
    if (!cacheAltiPhoto.has(cle)) {
      cacheAltiPhoto.set(cle, relief(z, x, y, false).then(async buf => {
        const c = toile(256); const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(await createImageBitmap(new Blob([buf], { type: 'image/png' })), 0, 0);
        const d = ctx.getImageData(0, 0, 256, 256).data, a = new Float32Array(65536);
        for (let k = 0; k < 65536; k++) a[k] = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768;
        return a;
      }).catch(() => null));
      if (cacheAltiPhoto.size > 48) cacheAltiPhoto.delete(cacheAltiPhoto.keys().next().value);
    }
    return cacheAltiPhoto.get(cle);
  }
  // Bruit de valeur en trois dimensions, lisse, déterministe (le même partout pour un même point du terrain).
  const hache = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function bruit3(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), sw = w * w * (3 - 2 * w), L = (a, b, t) => a + (b - a) * t;
    return L(L(L(hache(i, j, k), hache(i + 1, j, k), su), L(hache(i, j + 1, k), hache(i + 1, j + 1, k), su), sv),
             L(L(hache(i, j, k + 1), hache(i + 1, j, k + 1), su), L(hache(i, j + 1, k + 1), hache(i + 1, j + 1, k + 1), su), sv), sw);
  }
  async function remparts(brut, z, x, y) {
    if (z < ZREMP || !brut) return brut;
    // Relief : la tuile du zoom au-dessous (celle du maillage 3D, en tuiles de 512), au zoom 14 au plus, recadrée et interpolée.
    const zd = Math.min(z - 1, 14), f = 1 << (z - zd), alt = await altiRelief(zd, Math.floor(x / f), Math.floor(y / f));
    if (!alt) return brut;
    const ox = (x % f) * 256 / f, oy = (y % f) * 256 / f, h = new Float32Array(65536);
    for (let j = 0; j < 256; j++) {
      const fy = Math.min(255, Math.max(0, oy + (j + 0.5) / f - 0.5)), ja = Math.floor(fy), jb = Math.min(255, ja + 1), v = fy - ja;
      for (let i = 0; i < 256; i++) {
        const fx = Math.min(255, Math.max(0, ox + (i + 0.5) / f - 0.5)), ia = Math.floor(fx), ib = Math.min(255, ia + 1), u = fx - ia;
        h[j * 256 + i] = (alt[ja * 256 + ia] * (1 - u) + alt[ja * 256 + ib] * u) * (1 - v) + (alt[jb * 256 + ia] * (1 - u) + alt[jb * 256 + ib] * u) * v;
      }
    }
    // Pente : taille au sol d'un point de la tuile (le Mercator s'étire en 1 / cos(latitude)).
    const t = 2 * R / (1 << z), x0 = -R + x * t, y1 = R - y * t, lat = versGeo(0, y1 - t / 2)[1], pas = t / 256 * Math.cos(lat * RAD);
    const etir = new Float32Array(65536), nx = new Float32Array(65536), ny = new Float32Array(65536); let max = 0;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const k = j * 256 + i, gx = (h[j * 256 + Math.min(255, i + 1)] - h[j * 256 + Math.max(0, i - 1)]) / ((Math.min(255, i + 1) - Math.max(0, i - 1)) * pas),
        gy = (h[Math.max(0, j - 1) * 256 + i] - h[Math.min(255, j + 1) * 256 + i]) / ((Math.min(255, j + 1) - Math.max(0, j - 1)) * pas);
      const e = Math.sqrt(1 + gx * gx + gy * gy); etir[k] = e; nx[k] = -gx / e; ny[k] = -gy / e; if (e > max) max = e;
    }
    if (max < REMP0) return brut;   // pas de paroi dans la tuile : la photo passe telle quelle
    const c = toile(256); const ctx = c.getContext('2d', { willReadFrequently: true });
    try { if (brut instanceof ArrayBuffer) ctx.drawImage(await createImageBitmap(new Blob([brut])), 0, 0, 256, 256); else ctx.putImageData(brut, 0, 0); } catch (e) { return brut; }
    const im = ctx.getImageData(0, 0, 256, 256), d = im.data;
    // Teinte moyenne alentour (rayon de 10 points), par images intégrales : elle ne porte plus les traînées.
    const I = [0, 1, 2].map(() => new Float64Array(257 * 257));
    for (let j = 0; j < 256; j++) { const l = [0, 0, 0]; for (let i = 0; i < 256; i++) for (let q = 0; q < 3; q++) { l[q] += d[4 * (j * 256 + i) + q]; I[q][(j + 1) * 257 + i + 1] = I[q][j * 257 + i + 1] + l[q]; } }
    const rb = 10, sx = 0.45, sy = 0.45, sz = 0.77;   // soleil au nord-ouest, à 50° de hauteur, comme l'estompe
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const k = j * 256 + i, e = etir[k]; if (e <= REMP0) continue;
      const a = Math.min(1, (e - REMP0) / (REMP1 - REMP0)), m = a * a * (3 - 2 * a);
      const i0 = Math.max(0, i - rb), i1 = Math.min(255, i + rb), j0 = Math.max(0, j - rb), j1 = Math.min(255, j + rb), n = (i1 - i0 + 1) * (j1 - j0 + 1);
      const moy = q => (I[q][(j1 + 1) * 257 + i1 + 1] - I[q][j0 * 257 + i1 + 1] - I[q][(j1 + 1) * 257 + i0] + I[q][j0 * 257 + i0]) / n;
      let r = moy(0), g = moy(1), b = moy(2); const gris = (r + g + b) / 3; r = gris + (r - gris) * 0.7; g = gris + (g - gris) * 0.7; b = gris + (b - gris) * 0.7;
      // Éclairage d'après la normale du relief, puis bancs horizontaux (bruit étiré selon l'altitude) et grain fin.
      const nz = 1 / e, lum = 0.62 + 0.55 * Math.max(-0.4, -nx[k] * sx + ny[k] * sy + nz * sz);
      const xm = (x0 + (i + 0.5) / 256 * t) * Math.cos(lat * RAD), ym = (y1 - (j + 0.5) / 256 * t) * Math.cos(lat * RAD), hh = h[k];
      const banc = bruit3(xm / 60, ym / 60, hh / 7) * 0.6 + bruit3(xm / 18, ym / 18, hh / 2.2) * 0.4, grain = bruit3(xm / 3, ym / 3, hh / 1.5);
      const v = lum * (0.72 + 0.42 * banc + 0.14 * (grain - 0.5));
      d[4 * k] = d[4 * k] * (1 - m) + Math.min(255, r * v) * m; d[4 * k + 1] = d[4 * k + 1] * (1 - m) + Math.min(255, g * v) * m; d[4 * k + 2] = d[4 * k + 2] * (1 - m) + Math.min(255, b * v) * m;
    }
    return im;
  }
  async function tuilePhoto(couche, z, x, y, signal) {
    return remparts(await octets(wmts(couche, 'image/jpeg').replace('{z}', z).replace('{x}', x).replace('{y}', y), signal), z, x, y);
  }
  /* Hors de France (cfg.etranger) : la carte topographique de chaque pays, découpée à sa frontière, par-dessus le Plan
     IGN HD (blanc hors de France) et la carte au 1/25 000. La Suisse et le Liechtenstein prennent la carte nationale de
     swisstopo (données ouvertes), l'Espagne le MTN de l'IGN espagnol (CC BY 4.0), les autres pays OpenTopoMap (carte de
     randonnée tirée d'OpenStreetMap, courbes de niveau et sentiers). Les frontières viennent de Natural Earth au 1/10 M,
     simplifiées à 40 m environ (socle/pays.json) ; la mer et la France restent au fond choisi. Une carte nationale qui ne
     répond pas laisse la place à OpenTopoMap. */
  const SOURCES_PAYS = {
    CHE: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
    LIE: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
    ESP: 'https://www.ign.es/wmts/mapa-raster?service=WMTS&request=GetTile&version=1.0.0&layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}'
  };
  const OPENTOPO = 'https://tile.opentopomap.org/{z}/{x}/{y}.png';
  let paysPromesse = null;
  const lirePays = () => paysPromesse || (paysPromesse = fetch(new URL('pays.json', SOCLE_ICI).href).then(r => r.json()).then(l => l.map(p => {
    // En coordonnées de la projection (0 à 1), une fois pour toutes ; l'emprise aussi.
    const mx = lon => (lon + 180) / 360, my = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
    const polys = p.p.map(poly => { const r = poly.map(ring => ring.map(c => [mx(c[0]), my(c[1])])); let o = 1, n = 1, e = 0, s2 = 0; for (const c of r[0]) { o = Math.min(o, c[0]); e = Math.max(e, c[0]); n = Math.min(n, c[1]); s2 = Math.max(s2, c[1]); } return { r, b: [o, n, e, s2] }; });
    return { iso: p.iso, polys };
  })).catch(() => { paysPromesse = null; return []; }));
  async function image(url) { try { const r = await fetch(url); if (!r.ok) return null; return await createImageBitmap(await r.blob()); } catch (e) { return null; } }
  /* Ce qui, dans une tuile, est hors de France : les pays dont un morceau la touche vraiment (et non sa seule emprise : celle
     de l'Italie ou de Monaco couvre toute la Côte d'Azur), rangés par source, et la part de la tuile qu'ils couvrent. Le test
     se fait sur une vignette de 32 × 32 points : rien n'est demandé au réseau pour une tuile française. */
  const ETRANGER_PRES = 13;   // vers le 1/50 000 : de plus loin, les pays voisins restent d'un gris très léger
  async function etrangerDe(z, x, y) {
    const pays = await lirePays(), n = 1 << z, t0 = [x / n, y / n, (x + 1) / n, (y + 1) / n], parSource = new Map();
    const v = toile(32); const vx = v.getContext('2d', { willReadFrequently: true });
    const chemin = (ctx, polys, taille) => { ctx.beginPath(); for (const q of polys) for (const ring of q.r) ring.forEach((pt, i) => { const px = (pt[0] * n - x) * taille, py = (pt[1] * n - y) * taille; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); };
    let tout = 0;
    for (const p of pays) {
      const polys = p.polys.filter(q => q.b[0] < t0[2] && q.b[2] > t0[0] && q.b[1] < t0[3] && q.b[3] > t0[1]);
      if (!polys.length) continue;
      vx.clearRect(0, 0, 32, 32); chemin(vx, polys, 32); vx.fill('evenodd');
      const d = vx.getImageData(0, 0, 32, 32).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) k++;
      if (!k) continue;   // l'emprise touche la tuile, le pays non
      tout += k;
      const src = SOURCES_PAYS[p.iso] || OPENTOPO;
      if (!parSource.has(src)) parSource.set(src, []);
      parSource.get(src).push(...polys);
    }
    return { parSource, part: Math.min(1, tout / 1024), chemin };
  }
  async function tuileEtranger(z, x, y) {
    const { parSource, chemin } = await etrangerDe(z, x, y);
    if (!parSource.size) return null;
    const c = toile(256); const ctx = c.getContext('2d', { willReadFrequently: true });
    const dessiner = (im, polys) => { ctx.save(); chemin(ctx, polys, 256); ctx.clip('evenodd'); if (im) ctx.drawImage(im, 0, 0, 256, 256); else ctx.fillRect(0, 0, 256, 256); ctx.restore(); };
    /* De loin, les pays voisins sont un aplat gris très clair : la France se lit seule, et aucune carte étrangère n'est
       demandée pour rien. Leurs cartes topographiques arrivent en zoomant, vers le 1/50 000. */
    if (z < ETRANGER_PRES) { ctx.fillStyle = '#eef0f1'; for (const polys of parSource.values()) dessiner(null, polys); return rendre(c); }
    const url = u => u.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const sources = [...parSource.keys()], images = await Promise.all(sources.map(src => image(url(src))));
    let secours = null;
    for (let k = 0; k < sources.length; k++) {
      let im = images[k];
      if (!im && sources[k] !== OPENTOPO) im = secours || (secours = await image(url(OPENTOPO)));
      if (im) dessiner(im, parSource.get(sources[k]));
    }
    return rendre(c);
  }
  // Une tuile de relief, gardée en mémoire : le relief 3D, l'ombrage et les remparts demandent souvent la même.
  function relief(z, x, y, surface) {
    const cle = (surface ? 'ignsurf://' : 'ignalti://') + z + '/' + x + '/' + y;
    if (!cacheTuiles.has(cle)) { cacheTuiles.set(cle, tuileRelief(z, x, y, surface)); if (cacheTuiles.size > 400) cacheTuiles.delete(cacheTuiles.keys().next().value); }
    return cacheTuiles.get(cle);
  }

  // ---------- L'atelier des tuiles ----------
  /* Préparer une tuile (décoder, repeindre la mer, redessiner une paroi, convertir des altitudes) occupe le processeur de
     5 à 60 millisecondes. Sur le fil de la page, une centaine de tuiles figeait la carte par à-coups à l'ouverture et à
     chaque déplacement. Ce travail se fait maintenant à côté : la page demande une tuile à l'atelier et reçoit une image
     prête. Une tuile sortie de l'écran avant d'être servie est abandonnée, et sa requête avec elle.
     Si le navigateur n'a pas ce qu'il faut (Web Worker, OffscreenCanvas : Safari avant 16.4), ou si l'atelier s'arrête,
     tout se fait dans la page, comme avant. ?atelier=0 dans l'adresse force ce mode, pour comparer. */
  const TRAVAUX = {
    ignplan: ([z, x, y], signal) => tuilePlan(+z, +x, +y, signal),
    ignphoto: ([couche, z, x, y], signal) => tuilePhoto(couche, +z, +x, +y, signal),              // la photo courante, remparts redessinés (vue 3D)
    ignsur: ([couche, z, x, y], signal) => tuileSur(couche, +z, +x, +y, signal),                  // une photo partielle, posée sur la courante
    ignsur3d: async ([couche, z, x, y], signal) => remparts(await tuileSur(couche, +z, +x, +y, signal), +z, +x, +y),
    ignetranger: ([z, x, y]) => tuileEtranger(+z, +x, +y),
    ignalti: async ([z, x, y]) => (await relief(+z, +x, +y, false)).slice(0),
    ignsurf: async ([z, x, y]) => (await relief(+z, +x, +y, true)).slice(0)
  };
  const travailler = async (genre, args, signal) => {
    const r = await TRAVAUX[genre](args, signal);
    if (signal && signal.aborted) throw new DOMException('Tuile abandonnée', 'AbortError');
    return r || vide();
  };

  if (ATELIER) {
    const arrets = new Map(), questions = new Map(); let nq = 0;
    self.onmessage = async e => {
      const m = e.data;
      if (m.arret) { const a = arrets.get(m.arret); if (a) a.abort(); return; }
      // Un module de carte (la plongée) apporte ses propres tuiles : son fichier est lu ici, avec ses données.
      if (m.module) { importScripts(m.url); Object.assign(TRAVAUX, self.ATELIERS[m.module](m.donnees, { toile, encoder }).travaux); return; }
      if (m.reponse) { const f = questions.get(m.reponse); questions.delete(m.reponse); if (f) f(m.masque); return; }
      // Le trait de côte fin d'un module (fonds marins) vit dans la page : l'atelier le lui demande, tuile par tuile.
      if (m.fin && !planMer.fin) planMer.fin = (z, x, y) => new Promise(res => { const q = ++nq; questions.set(q, res); self.postMessage({ question: q, z, x, y }); });
      const a = new AbortController(); arrets.set(m.id, a);
      try { const r = await travailler(m.genre, m.args, a.signal), im = r instanceof ImageData; self.postMessage({ id: m.id, r: im ? r.data.buffer : r, l: im ? r.width : 0 }, [im ? r.data.buffer : r]); }
      catch (err) { self.postMessage({ id: m.id, erreur: String(err && err.message || err), abandon: a.signal.aborted }); }
      arrets.delete(m.id);
    };
    return;   // dans l'atelier, le reste du fichier (la page) n'a pas lieu d'être
  }

  const atelier = (() => {
    let possible = false; try { possible = !!window.Worker && !!new OffscreenCanvas(1, 1).getContext('2d'); } catch (e) { possible = false; }
    if (!possible || new URLSearchParams(location.search).get('atelier') === '0') return null;
    const attente = new Map(), groupes = {}; let fils = [], num = 0;
    // L'atelier s'arrête (fichier illisible, mémoire) : ce qui était en cours est refait dans la page, la suite aussi.
    const abandonner = () => { fils.forEach(f => f.terminate()); fils = []; for (const t of attente.values()) t.refaire(); attente.clear(); };
    const recu = f => e => {
      const m = e.data;
      if (m.question) { Promise.resolve(planMer.fin ? planMer.fin(m.z, m.x, m.y) : null).catch(() => null).then(masque => f.postMessage({ reponse: m.question, masque })); return; }
      const t = attente.get(m.id); if (!t) return; attente.delete(m.id);
      if (m.erreur != null) t.rater(m.abandon ? new DOMException('Tuile abandonnée', 'AbortError') : new Error(m.erreur)); else t.finir(m.l ? new ImageData(new Uint8ClampedArray(m.r), m.l) : m.r);
    };
    try {
      for (let i = 0; i < ((navigator.hardwareConcurrency || 2) >= 4 ? 2 : 1); i++) { const f = new Worker(SOCLE_ICI); f.onmessage = recu(f); f.onerror = e => { e.preventDefault(); abandonner(); }; fils.push(f); }
    } catch (e) { return null; }
    return {
      get ouvert() { return fils.length > 0; },
      module(message, genres, groupe) { for (const g of genres) groupes[g] = groupe; fils.forEach(f => f.postMessage(message)); },
      demander: (genre, args, signal) => new Promise((finir, rater) => {
        const id = ++num, [z, x, y] = args.slice(-3).map(Number);
        // Une tuile et la parente dont elle sort (la photo et son relief, le fond vu de près) vont au même fil : il l'a déjà en mémoire.
        const k = genre === 'ignphoto' || genre === 'ignsur3d' ? Math.max(1, z - 14) : genre in groupes ? Math.max(0, z - groupes[genre]) : 0, f = fils[((x >> k) + (y >> k)) % fils.length];
        attente.set(id, { finir, rater, refaire: () => travailler(genre, args, signal).then(finir, rater) });
        if (signal) signal.addEventListener('abort', () => { if (attente.has(id)) f.postMessage({ arret: id }); }, { once: true });
        f.postMessage({ id, genre, args, fin: !!planMer.fin });
      })
    };
  })();

  /* La teinte d'un relief (l'eau, les profondeurs) : MapLibre 5.24 laisse la carte graphique mélanger quatre altitudes encore
     codées en rouge, vert, bleu. Celle d'un iPhone arrondit ce mélange ; or le rouge change d'un cran juste à l'altitude zéro, et
     le bord de l'eau, vu de très près, se couvrait de hachures (un demi-mètre d'erreur). On décode donc chaque altitude avant de
     les mélanger. Si le texte du programme change avec une version, la phrase n'est pas trouvée et rien n'est touché. */
  if (window.WebGL2RenderingContext) {
    const P = WebGL2RenderingContext.prototype, poser = P.shaderSource, avant = 'vec4 data=texture(u_image,coord)*255.0;data.a=-1.0;return dot(data,u_unpack);';
    const apres = 'ivec2 T=textureSize(u_image,0)-1;vec2 p=coord*vec2(T+1)-.5,f=fract(p);ivec2 i=ivec2(floor(p));vec4 e;for(int k=0;k<4;k++){vec4 d=floor(texelFetch(u_image,clamp(i+ivec2(k&1,k>>1),ivec2(0),T),0)*255.0+.5);d.a=-1.0;e[k]=dot(d,u_unpack);}return mix(mix(e.x,e.y,f.x),mix(e.z,e.w,f.x),f.y);';
    if (!P._altitudes) { P._altitudes = true; P.shaderSource = function (o, t) { return poser.call(this, o, t.includes('u_elevation_stops') ? t.replace(avant, apres) : t); }; }
  }

  const brancher = genre => maplibregl.addProtocol(genre, async (params, arret) => {
    const args = params.url.slice(genre.length + 3).split('/'), signal = arret && arret.signal;
    const r = await (atelier && atelier.ouvert ? atelier.demander(genre, args, signal) : travailler(genre, args, signal));
    return { data: r instanceof ImageData ? await createImageBitmap(r) : r };
  });
  // Les octets d'une tuile préparée, pour un calcul (les vagues lisent ainsi le relief sans occuper le fil de la page).
  const tuile = (genre, args) => atelier && atelier.ouvert ? atelier.demander(genre, args.map(String)) : travailler(genre, args.map(String));
  function brancherRelief() { if (brancherRelief.fait) return; brancherRelief.fait = true; Object.keys(TRAVAUX).forEach(brancher); }
  // Charge à la demande un fichier du dossier socle/ (une seule fois), avec la même marque de version que ce fichier-ci.
  const adresse = nom => { const u = new URL(nom, SOCLE_ICI); u.search = new URL(SOCLE_ICI).search; return u.href; };
  const charges = new Map();
  function charger(nom) {
    const url = /^https:/.test(nom) ? nom : adresse(nom);
    if (!charges.has(url)) charges.set(url, new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = url; sc.onload = res; sc.onerror = () => { charges.delete(url); sc.remove(); rej(new Error('fichier illisible : ' + nom)); }; document.head.append(sc); }));
    return charges.get(url);
  }
  // Ajoute à l'atelier les tuiles d'un module (self.ATELIERS[nom], voir socle/plongee-tuiles.js) ; la page en garde un exemplaire.
  async function module(nom, fichier, donnees) {
    await charger(fichier);
    const m = window.ATELIERS[nom](donnees, { toile, encoder }); Object.assign(TRAVAUX, m.travaux);
    if (atelier) atelier.module({ module: nom, url: adresse(fichier), donnees }, Object.keys(m.travaux), m.groupe);
    Object.keys(m.travaux).forEach(brancher);
    return m;
  }

  // ---------- Météo (Open-Meteo, sans clé) ----------
  /* La même demande n'est faite qu'une fois en dix minutes (rouvrir un thème, revenir au même endroit) : le service
     est gratuit mais ses appels sont comptés. Le texte est gardé, et relu pour chaque appel : un thème qui retouche
     sa réponse ne change pas celle des autres. */
  const memoMeteo = new Map();
  async function meteo(url) {
    const m = memoMeteo.get(url), neuf = !m || Date.now() - m.t > 6e5;
    if (neuf) { memoMeteo.set(url, { t: Date.now(), p: fetch(url).then(async r => r.ok ? r.text() : null).catch(() => null) }); if (memoMeteo.size > 60) memoMeteo.delete(memoMeteo.keys().next().value); }
    const t = await (neuf ? memoMeteo.get(url) : m).p; if (t == null) { memoMeteo.delete(url); return null; }   // un échec ne se garde pas
    try { const j = JSON.parse(t); return j.error ? null : j; } catch (e) { return null; }
  }

  // ---------- Petits outils d'interface ----------
  const el = (balise, attrs, html) => { const n = document.createElement(balise); if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]); if (html != null) n.innerHTML = html; return n; };
  const propre = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const garde = { lire(c, d) { try { return JSON.parse(localStorage.getItem(c)) || d; } catch (e) { return d; } }, ecrire(c, v) { try { localStorage.setItem(c, JSON.stringify(v)); } catch (e) { } } };

  // ---------- Création d'une carte ----------
  async function creer(cfg) {
    const entree = cfg.entree && window.Socle.entree ? window.Socle.entree(cfg) : null;   // la page des activités, montrée tout de suite (socle/entree.js)
    brancherRelief();
    const style = await (await fetch(cfg.racine + 'socle/style-gris.json')).json();
    /* Sous un fond en image (Plan IGN, photo, relief, géologie), le dessin du fond gris ne se voit pas : ses centaines
       de calques de surfaces et de lignes sont éteints, pour ne garder que ses noms. Ils sont rallumés sur le fond gris.
       C'est le premier poste d'économie : le téléphone ne prépare plus un dessin que personne ne voit. */
    const fondInitial = cfg.fond || 'gris';
    // Ce qu'on cherche dépend de la carte : un sommet en montagne, une plage ou une pointe sur la côte (cfg.chercher).
    const invite = cfg.chercher || 'Chercher un lieu, une adresse';
    // Dans le champ, court : deux exemples de la carte, et l'adresse, que l'on peut chercher partout.
    const exemple = (l => { const t = l.concat('une adresse').join(', '); return t[0].toUpperCase() + t.slice(1) + '…'; })(invite.replace(/^Chercher /, '').split(/,\s*/).filter(x => !/adresse/.test(x)).slice(0, 2));
    // La mer au-delà des eaux françaises, que les tuiles de l'IGN ne dessinent plus passé le zoom 6 : la même teinte, dessous (relais/mer_large.py).
    const rangEau = style.layers.findIndex(l => l.id === 'hydro surfacique');
    if (rangEau >= 0) {
      style.sources.merlarge = { type: 'geojson', data: cfg.racine + 'socle/mer-large.json' };
      style.layers.splice(rangEau, 0, { id: 'hydro surfacique large', type: 'fill', source: 'merlarge', minzoom: 6.9, paint: { 'fill-color': cfg.eau || '#CFCFCF', 'fill-antialias': false } });
    }
    style.layers.unshift({ id: 'papier', type: 'background', paint: { 'background-color': '#ffffff' } });   // là où l'IGN n'a pas de tuile (loin à l'étranger), du blanc et non le noir de la page
    const dessinGris = style.layers.filter(l => l.type !== 'symbol' && !(l.layout && l.layout.visibility === 'none')).map(l => l.id);
    if (fondInitial !== 'gris') for (const l of style.layers) if (dessinGris.includes(l.id)) l.layout = Object.assign({}, l.layout, { visibility: 'none' });
    let grisAllume = fondInitial === 'gris';
    /* Contour des noms : le style de l'IGN va jusqu'à 5 px, à moitié transparent, pour un fond gris clair. C'est plus que ce
       que ces polices portent : autour de chaque lettre apparaît une boîte, et un ruban gris le long des lignes de bateau.
       Sur la photo ou le relief, un contour blanc fin et opaque se lit mieux. Les numéros de route gardent le leur (un cartouche). */
    for (const l of style.layers) { const p = l.paint; if (l.type !== 'symbol' || !p || !(p['text-halo-width'] >= 1.5) || /numéro de route/.test(l.id)) continue; l.paint = { ...p, 'text-halo-width': Math.min(p['text-halo-width'], 1.7), 'text-halo-color': '#ffffff', 'text-halo-blur': 0.3 }; if (/liaison maritime/.test(l.id)) l.paint['text-color'] = '#5b6b78'; }
    // cfg.eau : la teinte de l'eau sur le fond gris (carte de la mer : une houle, un vent s'y lisent mieux que sur du gris).
    if (cfg.eau) for (const l of style.layers) if (/^hydro surfacique( Lagon)?$/.test(l.id)) l.paint = { ...l.paint, 'fill-color': cfg.eau, ...(l.paint['fill-outline-color'] ? { 'fill-outline-color': cfg.eau } : {}) };
    // Les étiquettes passent toutes au-dessus : les analyses se glissent entre les surfaces et les noms.
    style.layers = [...style.layers.filter(l => l.type !== 'symbol'), ...style.layers.filter(l => l.type === 'symbol')];
    const premierTexte = style.layers.findIndex(l => l.type === 'symbol');
    /* Photo de base : la dernière BD ORTHO par défaut. Une carte peut en choisir un millésime (cfg.photo) quand la dernière
       prise de vue est moins bonne sur ses lieux : à La Réunion, celle de 2022 est nette sur les sommets, la plus récente voilée. */
    const PHOTO = cfg.photo || 'ORTHOIMAGERY.ORTHOPHOTOS';
    Object.assign(style.sources, {
      ortho: { type: 'raster', tiles: [wmts(PHOTO, 'image/jpeg')], tileSize: 256, maxzoom: 19, attribution: '© IGN' },
      /* Par-dessus la photo courante (la dernière BD ORTHO de chaque département, à 20 cm) : la photo à très haute
         résolution (5 à 10 cm), là où elle existe. Le fond « Photo 2025 » y glisse en plus l'ortho-express de l'année, là
         où elle existe : plus récente, mais produite vite (teintes et ombres moins soignées, parfois prise en hiver), d'où
         un fond à part plutôt qu'un remplacement. À revoir chaque année : l'ortho-express change de nom avec son millésime. */
      orthorecent: { type: 'raster', tiles: ['ignsur://ORTHOIMAGERY.ORTHOPHOTOS.ORTHO-EXPRESS.2025/{z}/{x}/{y}'], tileSize: 256, minzoom: 10, maxzoom: 19, attribution: 'Ortho-express 2025 © IGN' },
      orthothr: { type: 'raster', tiles: ['ignsur://THR.ORTHOIMAGERY.ORTHOPHOTOS/{z}/{x}/{y}'], tileSize: 256, minzoom: 13, maxzoom: 21, attribution: 'Ortho THR © IGN et partenaires' },
      plan: { type: 'raster', tiles: ['ignplan://{z}/{x}/{y}'], tileSize: 256, minzoom: 6, maxzoom: 18, attribution: 'Plan IGN © IGN' },
      // Carte au 1/25 000 (SCAN 25) : accès par la clé grand public de l'IGN, réservée à un usage personnel et non commercial.
      scan25: { type: 'raster', tiles: [`${GEOPF}/private/tms/1.0.0/GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN25TOUR/{z}/{x}/{y}.jpeg?apikey=ign_scan_ws`], tileSize: 256, minzoom: 6, maxzoom: 16, attribution: 'SCAN 25® © IGN' },
      etranger: { type: 'raster', tiles: ['ignetranger://{z}/{x}/{y}'], tileSize: 256, minzoom: 5, maxzoom: 17, attribution: 'Hors de France : © swisstopo, © IGN España (CC BY 4.0), © OpenTopoMap (CC BY-SA), © contributeurs OpenStreetMap ; frontières Natural Earth' },
      ombrage: { type: 'raster', tiles: [wmts('IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW', 'image/png')], tileSize: 256, maxzoom: 18, attribution: 'LiDAR HD © IGN' },
      geologie: { type: 'raster', tiles: [wmts('BRGM_SCAN_D_GEOL50', 'image/jpeg')], tileSize: 256, maxzoom: 15, attribution: 'Carte géologique © BRGM' },
      geol1m: { type: 'raster', tiles: [wmts('BRGM_SCAN_F_GEOL1M', 'image/jpeg')], tileSize: 256, maxzoom: 11, attribution: 'Carte géologique © BRGM' },
      etatmajor: { type: 'raster', tiles: [wmts('GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', 'image/jpeg')], tileSize: 256, minzoom: 6, maxzoom: 15, attribution: 'Carte de l\'état-major © IGN' },
      cassini: { type: 'raster', tiles: [wmts('BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI', 'image/png')], tileSize: 256, minzoom: 6, maxzoom: 14, attribution: 'Carte de Cassini © BnF, IGN' },
      carte1950: { type: 'raster', tiles: [wmts('GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', 'image/jpeg')], tileSize: 256, minzoom: 3, maxzoom: 15, attribution: 'Carte de 1950 © IGN' },
      /* Fonds propres à une activité, qu'une carte demande (cfg.fondsEnPlus) : les pentes de plus de 30° (ski de randonnée),
         la carte littorale Shom-IGN (voile, plongée, estran), la photo en infrarouge (la végétation, pour les champignons)
         et les photos aériennes des années 1950. Non demandés, ils ne chargent rien. */
      pentes: { type: 'raster', tiles: [wmts('GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN', 'image/png')], tileSize: 256, maxzoom: 17, attribution: 'Carte des pentes © IGN' },
      littoral: { type: 'raster', tiles: [wmts('GEOGRAPHICALGRIDSYSTEMS.COASTALMAPS', 'image/png')], tileSize: 256, minzoom: 6, maxzoom: 16, attribution: 'Carte littorale © Shom, IGN' },
      infrarouge: { type: 'raster', tiles: [wmts('ORTHOIMAGERY.ORTHOPHOTOS.IRC', 'image/jpeg')], tileSize: 256, minzoom: 6, maxzoom: 19, attribution: 'BD ORTHO® infrarouge © IGN' },
      photo1950: { type: 'raster', tiles: [wmts('ORTHOIMAGERY.ORTHOPHOTOS.1950-1965', 'image/png')], tileSize: 256, maxzoom: 18, attribution: 'Photos aériennes 1950-1965 © IGN' },
      bdtopo: { type: 'vector', tiles: [`${GEOPF}/tms/1.0.0/BDTOPO/{z}/{x}/{y}.pbf`], minzoom: 15, maxzoom: 18, attribution: 'BD TOPO © IGN' },
      // Relief en tuiles de 512 points à l'écran : quatre fois moins de tuiles à demander qu'en 256, pour un maillage 3D qui n'y perd rien de visible.
      relief: { type: 'raster-dem', tiles: ['ignalti://{z}/{x}/{y}'], tileSize: 512, maxzoom: cfg.reliefZoom || 14, encoding: 'terrarium', attribution: 'Relief : LiDAR HD © IGN' },
      // Relief « avec les arbres » : le modèle de surface du LiDAR HD, lu jusqu'au zoom 16 (un point tous les 2 m environ). Il ne sert que de près.
      surface: { type: 'raster-dem', tiles: ['ignsurf://{z}/{x}/{y}'], tileSize: 512, minzoom: 12, maxzoom: 16, encoding: 'terrarium', attribution: 'Surface : LiDAR HD © IGN' },
      estompe: { type: 'raster-dem', tiles: ['ignalti://{z}/{x}/{y}'], tileSize: 512, maxzoom: 14, encoding: 'terrarium' }
    });
    style.layers.splice(premierTexte, 0,
      { id: 'ortho', type: 'raster', source: 'ortho', layout: { visibility: 'none' } },
      { id: 'orthorecent', type: 'raster', source: 'orthorecent', minzoom: 10, layout: { visibility: 'none' } },
      { id: 'orthothr', type: 'raster', source: 'orthothr', minzoom: 13, layout: { visibility: 'none' } },
      { id: 'plan', type: 'raster', source: 'plan', layout: { visibility: 'none' } },
      { id: 'scan25', type: 'raster', source: 'scan25', layout: { visibility: 'none' } },
      { id: 'etranger', type: 'raster', source: 'etranger', minzoom: 5, layout: { visibility: 'none' } },   // hors de France, sur le Plan HD et la carte 25 (cfg.etranger) ; gris clair de loin, carte du pays de près
      { id: 'pentes', type: 'raster', source: 'pentes', paint: { 'raster-opacity': 0.62 }, layout: { visibility: 'none' } },   // par-dessus la carte au 1/25 000, qui reste lisible dessous
      { id: 'littoral', type: 'raster', source: 'littoral', minzoom: 6, layout: { visibility: 'none' } },
      { id: 'infrarouge', type: 'raster', source: 'infrarouge', minzoom: 6, layout: { visibility: 'none' } },
      { id: 'photo1950', type: 'raster', source: 'photo1950', layout: { visibility: 'none' } },
      { id: 'ombrage', type: 'raster', source: 'ombrage', layout: { visibility: 'none' } },
      // Géologie à trois échelles, enchaînées selon le zoom : le million de loin, le 1/250 000, puis le 1/50 000.
      { id: 'geol1m', type: 'raster', source: 'geol1m', maxzoom: 10.5, layout: { visibility: 'none' } },   // jusqu'au 1/50 000 : la carte au 1/250 000 n'existe que par endroits (rien en Bretagne)
      { id: 'geologie', type: 'raster', source: 'geologie', minzoom: 10.5, layout: { visibility: 'none' } },
      { id: 'etatmajor', type: 'raster', source: 'etatmajor', layout: { visibility: 'none' } },
      { id: 'cassini', type: 'raster', source: 'cassini', layout: { visibility: 'none' } },
      { id: 'carte1950', type: 'raster', source: 'carte1950', layout: { visibility: 'none' } },
      { id: 'estompe', type: 'hillshade', source: 'estompe', paint: { 'hillshade-exaggeration': 0.4, 'hillshade-shadow-color': '#2b3545', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#55617a' } },
      { id: 'analyses', type: 'background', paint: { 'background-opacity': 0 } });   // repère : les analyses se glissent sous les étiquettes
    /* Pas de fondu à l'arrivée des tuiles. En 3D, la carte garde une image de chaque morceau de terrain : une tuile saisie
       au tout début de son fondu y restait transparente, et laissait un carré noir jusqu'au prochain mouvement. */
    for (const l of style.layers) if (l.type === 'raster') l.paint = Object.assign({}, l.paint, { 'raster-fade-duration': 0 });
    /* Noms en double. Le fond porte les noms de l'eau sous deux formes : posés en un point, et couchés le long d'une ligne.
       Pour une même classe de nom (une passe, une anse), les deux existent souvent à la fois : on lisait deux fois
       « Passe de l'Ouest », l'un net, l'autre couché sur la mer. Les classes déjà servies par un calque ponctuel sont
       retirées des calques linéaires ; les noms qui n'existent qu'en ligne (rivières, canaux) restent. */
    const classes = l => Array.isArray(l.filter) && (l.filter[0] === 'in' || l.filter[0] === '==') && l.filter[1] === 'txt_typo' ? l.filter.slice(2) : [];
    const ponctuelles = new Set(style.layers.filter(l => l['source-layer'] === 'toponyme_hydro_ponc').flatMap(classes));
    for (const l of style.layers) if (l['source-layer'] === 'toponyme_hydro_lin') { const c = classes(l); if (c.length) l.filter = ['in', 'txt_typo', ...c.filter(v => !ponctuelles.has(v))]; }
    // Une carte qui apporte ses propres noms (ports, caps, anses) écarte les familles de noms du fond qui feraient doublon.
    if (cfg.sansNoms) style.layers = style.layers.filter(l => !(l.type === 'symbol' && cfg.sansNoms.includes(l['source-layer'])));
    const textes = style.layers.filter(l => l.type === 'symbol').map(l => l.id);
    style.layers.splice(style.layers.findIndex(l => l.id === 'analyses') + 1, 0,
      { id: 'batiments3d', type: 'fill-extrusion', source: 'bdtopo', 'source-layer': 'batiment', minzoom: 15, layout: { visibility: 'none' },
        paint: { 'fill-extrusion-height': ['coalesce', ['get', 'hauteur'], 4], 'fill-extrusion-opacity': 0.8, 'fill-extrusion-vertical-gradient': true, 'fill-extrusion-color': COULEUR_MATERIAU } });

    document.body.append(el('div', { id: 'carte' }));
    const map = new maplibregl.Map({
      container: 'carte', style, center: cfg.centre, zoom: cfg.zoom, pitch: cfg.pitch || 0, bearing: cfg.bearing || 0,
      maxPitch: cfg.inclinaisonMax || 78, maxBounds: cfg.limites || undefined, attributionControl: false, hash: true,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2)   // un téléphone à trois points par pixel dessinerait plus du double de points pour un gain peu visible
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.touchZoomRotate.enableRotation(); map.touchPitch.enable();
    /* MapLibre 5.24 tient le centre de la vue au niveau du sol, sauf après un déplacement animé sur le relief : l'altitude
       lue en chemin reste alors figée jusqu'au prochain glissement du doigt. Si le relief du lieu n'était pas encore arrivé,
       elle vaut zéro, et la caméra passe sous la montagne (carte noire, au décollage du drone par exemple). On la libère à
       chaque arrêt. Réglage interne à la bibliothèque : à relire en changeant de version. */
    map.on('moveend', () => { if (map._elevationFreeze && !map.isMoving()) { map._elevationFreeze = false; map.triggerRepaint(); } });
    await new Promise(res => map.once('load', res));
    const exag0 = cfg.exageration || 1;
    const surPhoto = () => fond === 'ortho' || fond === 'recent';
    /* Couvert : la photo drapée sur le modèle de surface (arbres et bâtiments compris). Éteint à l'ouverture depuis décembre
       2026 : les bâtiments y devenaient des bosses rondes où la photo bave. La photo se pose sur le sol nu ; les volumes
       viennent des arbres dressés un par un et des bâtiments, à la demande. cfg.couvert = true le rallume d'office. */
    let exag = exag0, relief3d = false, arbres = cfg.couvert === true, solNu = false, sourceRelief = 'relief';
    /* « Arbres » : en vue 3D rapprochée (zoom 14,5 et plus), le relief passe du sol nu au modèle de surface du LiDAR HD :
       la forêt, les haies et les bâtiments prennent du volume sous l'image du fond. De plus loin, le sol nu revient :
       le modèle de surface coûte quatre fois plus de lectures, pour un grain qui ne se verrait pas.
       Le couvert ne va qu'avec la photo aérienne : sur une carte dessinée, il tord les routes, les courbes et les noms. Le
       bouton « Couvert », qui n'apparaît que sur ce fond, le met et le retire.
       Un thème qui dresse ses propres volumes (les cimes, arbre par arbre) demande le sol nu : app.forcerSolNu. */
    const ZARBRES = 14.5;
    const poserRelief = () => { const s = arbres && !solNu && surPhoto() && !batOn() && map.getZoom() >= ZARBRES ? 'surface' : 'relief'; if (relief3d && (s !== sourceRelief || !map.getTerrain())) map.setTerrain({ source: s, exaggeration: exagDe(s) }); sourceRelief = s; };
    /* Le modèle de surface n'est jamais exagéré : une maison ou un arbre garde sa vraie hauteur. Exagéré (×2 sur les cartes
       de la côte), il faisait des bâtiments des collines où la photo se tordait. L'exagération reste pour le sol nu. */
    const exagDe = s => s === 'surface' ? 1 : exag;
    // Les bâtiments en volume ne s'affichent que sur le fond gris, en vue 3D : ailleurs ils cachent plus qu'ils n'aident. Avec les arbres, le relief les porte déjà.
    // cfg.lod2 : dossier des bâtiments reconstruits en LoD2 (socle/lod2.js), qui remplacent les blocs là où ils existent.
    let lod2 = null;
    /* Arbres et bâtiments en volume : d'office sur le Plan HD et la photo, en fondu à l'approche. Le gris, fond d'ouverture,
       reste nu (la carte s'ouvre légère), comme les cartes qui se lisent pour elles-mêmes (carte marine, 1/25 000, cartes
       anciennes). Deux boutons ronds sous « Ma position », gardés en carte libre, les mettent ou les retirent. Le choix vaut
       pour le fond où il est fait, sur toutes les cartes, et l'appareil s'en souvient : des arbres demandés sur le gris n'y
       changent rien sur la photo. cfg.volumes : ce que cette carte montre d'office (['arbres'] : sans les bâtiments ; [] : rien) ; cfg.arbres = false :
       carte du large ou du ciel, sans les boutons en carte libre. */
    const choixVolume = {};   // le même choix en mémoire vive, si l'appareil ne garde rien
    const volume = (cle, v) => {
      const k = 'volumes:' + cle + ':' + fond; if (v !== undefined) choixVolume[k] = v ? 'oui' : 'non';
      try { if (v !== undefined) localStorage.setItem(k, choixVolume[k]); else { const l = localStorage.getItem(k); if (l) return l === 'oui'; } } catch (e) { /* sans mémoire */ }
      return v === undefined && choixVolume[k] ? choixVolume[k] === 'oui' : null;
    };
    const dOffice = cle => cfg.arbres !== false && (cfg.volumes || ['arbres', 'batiments']).includes(cle) && !!FONDS[fond].volumes, voulu = cle => { const v = volume(cle); return v == null ? dOffice(cle) : v; };
    const batOn = () => voulu('batiments');
    function couleurs() { return fond === 'plan' ? 'plan' : surPhoto() ? 'reel' : cfg.lod2 && surGris() ? 'gris' : 'usage'; }   // « gris » : là où il y a des toits reconstruits, un gris sobre qui s'accorde au fond
    const majBatiments = () => {
      const v = relief3d && batOn() && sourceRelief !== 'surface';
      map.setLayoutProperty('batiments3d', 'visibility', v ? 'visible' : 'none');
      map.setPaintProperty('batiments3d', 'fill-extrusion-color', couleurs() === 'usage' ? COULEUR_USAGE : couleurs() === 'plan' ? '#efe3c2' : couleurs() === 'gris' ? '#dcd8cf' : COULEUR_MATERIAU);
      if (lod2) { lod2.couleurs(couleurs()); lod2.maj(v); }
      bBati.setAttribute('aria-pressed', String(v && map.getZoom() >= 14.9));   // allumé quand on les voit : d'un peu loin, le toucher rapproche la carte
    };
    map.on('zoomend', () => majBatiments());
    /* Photos aux remparts redessinés : seulement en vue 3D (voir « remparts »). ?remparts=0 dans l'adresse les retire, pour comparer. */
    const avecRemparts = cfg.remparts !== false && new URLSearchParams(location.search).get('remparts') !== '0';
    const TUILES_PHOTO = { ortho: [wmts(PHOTO, 'image/jpeg'), 'ignphoto://' + PHOTO + '/{z}/{x}/{y}'],
      orthorecent: ['ignsur://ORTHOIMAGERY.ORTHOPHOTOS.ORTHO-EXPRESS.2025/{z}/{x}/{y}', 'ignsur3d://ORTHOIMAGERY.ORTHOPHOTOS.ORTHO-EXPRESS.2025/{z}/{x}/{y}'],
      orthothr: ['ignsur://THR.ORTHOIMAGERY.ORTHOPHOTOS/{z}/{x}/{y}', 'ignsur3d://THR.ORTHOIMAGERY.ORTHOPHOTOS/{z}/{x}/{y}'] };
    let photo3d = false;
    const majPhotos = () => { const oui = avecRemparts && relief3d; if (oui === photo3d) return; photo3d = oui; for (const s in TUILES_PHOTO) map.getSource(s).setTiles([TUILES_PHOTO[s][oui ? 1 : 0]]); };
    const mettre3d = oui => { relief3d = oui; majPhotos(); if (oui) { map.setTerrain(null); poserRelief(); } else map.setTerrain(null); majBatiments(); map.easeTo({ pitch: oui ? (cfg.pitch3d || 60) : 0, duration: 700 }); b3d.setAttribute('aria-pressed', oui); };
    const mettreArbres = oui => { arbres = oui; majArbres(); if (oui && !relief3d) mettre3d(true); else poserRelief(); majBatiments(); };
    map.on('zoomend', () => { if (arbres && relief3d) { poserRelief(); majBatiments(); } });

    // --- Interface ---
    const bTitre = el('button', { class: 'titre', 'aria-label': 'Menu : recherche, vues gardées, réglages, sources' }, `<b>${propre(cfg.titre)}</b><span>${propre(cfg.sousTitre || '')}<i class="m"> · menu ▾</i></span>`);
    const outils = el('div', { class: 'outils' });
    // Pictogrammes des outils (trait de 1,8, couleur du texte) : la colonne reste étroite et se lit sans mots.
    const picto = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const PICTO = {
      ici: picto('<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3"/>'),
      maison: picto('<path d="M3.5 11.2 12 4l8.5 7.2"/><path d="M5.8 9.6V20h12.4V9.6"/><path d="M10 20v-5.4h4V20"/>'),
      loupe: picto('<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 5 5"/>'),
      fond: picto('<path d="m12 3.5 9 4.8-9 4.8-9-4.8z"/><path d="m3.6 12.4 8.4 4.5 8.4-4.5"/><path d="m3.6 16.2 8.4 4.5 8.4-4.5"/>'),
      arbre: picto('<path d="M12 2.8 7.6 9h2.2L6 14.6h4.6"/><path d="M12 2.8 16.4 9h-2.2L18 14.6h-4.6"/><path d="M12 12.5V21"/><path d="M9 21h6"/>'),
      couvert: picto('<path d="M6.6 14.6a4.1 4.1 0 0 1-.5-8 5 5 0 0 1 9.3-1.3 4.4 4.4 0 0 1 2.2 8.5 3.6 3.6 0 0 1-3 1H8.4a3.6 3.6 0 0 1-1.8-.2z"/><path d="M12 11v10"/><path d="m12 15.5 2.6-2.2"/>'),
      survol: picto('<path d="M4 19c2.5-6 5-2 7.5-7S16 5 20 5"/><path d="m16.8 3.6 3.6 1.3-1.3 3.6"/><circle cx="4" cy="19" r="1.3"/>'),
      ecran: picto('<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>'),
      bati: picto('<path d="M3 20.5h18"/><path d="M5 20.5V10l5-3v13.5"/><path d="M10 20.5V4.5l9 3.6v12.4"/><path d="M13 10h1.6M13 13.2h1.6M13 16.4h1.6M7.2 13h.8M7.2 16h.8"/>'),
      vagues: picto('<path d="M2.5 16.6c4.2 0 5.3-2.6 6.4-5.4 1.2-3.2 3.3-5.4 6.7-5.4 3 0 5.2 2 5.2 4.5 0 1.9-1.4 3.2-3.1 3.2-1.5 0-2.6-1-2.6-2.3"/><path d="M2.5 20.3h19"/>'),
      retour: picto('<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H14a5.5 5.5 0 0 1 0 11h-2" transform="translate(0 -3.2)"/>')
    };
    const bFond = el('button', { class: 'rond fond', 'aria-label': 'Choisir le fond de carte', title: 'Fond de carte' }, PICTO.fond), bBati = el('button', { class: cfg.arbres === false ? 'rond' : 'rond bati', 'aria-pressed': 'false', 'aria-label': 'Bâtiments en volume', title: 'Bâtiments en volume' }, PICTO.bati), b3d = el('button', { class: 'rond', 'aria-pressed': 'false', 'aria-label': 'Relief en 3D', title: 'Relief en 3D' }, '3D'), bArbres = el('button', { class: 'rond', 'aria-pressed': 'true', hidden: '', 'aria-label': 'Couvert des arbres et bâtiments en volume sur la photo aérienne, en vue 3D rapprochée', title: 'Couvert en volume' }, PICTO.couvert), bSurvol = el('button', { class: 'rond', 'aria-pressed': 'false', hidden: '', 'aria-label': 'Survoler le tracé affiché', title: 'Survol du tracé' }, PICTO.survol), bSem = el('button', { class: cfg.arbres === false ? 'rond' : 'rond arbres', 'aria-pressed': 'false', 'aria-label': 'Arbres dressés un par un d\'après le LiDAR', title: 'Arbres' }, PICTO.arbre), bCherche = el('button', { class: 'rond loupe', 'aria-label': invite, title: 'Chercher' }, PICTO.loupe), bIci = el('button', { class: 'rond ici', 'aria-label': 'Aller à ma position', title: 'Ma position' }, PICTO.ici), bRetour = el('button', { class: 'rond', 'aria-label': 'Revenir à la vue précédente', hidden: '', title: 'Vue précédente' }, PICTO.retour), bNord = el('button', { class: 'boussole', 'aria-label': 'Boussole : la pointe rouge montre le nord. Toucher pour remettre le nord en haut' }, '<svg viewBox="0 0 36 36" width="34" height="34" aria-hidden="true"><text x="18" y="9.6" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">N</text><path d="M18 11.5 L22.6 23 L18 21 L13.4 23 Z" fill="#e4572e"/><path d="M18 34 L13.4 23 L18 25 L22.6 23 Z" fill="#c9d2de"/></svg>'),
      bMaison = el('button', { class: 'rond', 'aria-label': 'Aller à la maison', title: 'Maison' }, PICTO.maison),
      // « En ce moment » : d'un toucher, tout ce que la carte pose d'office du moment (neige, lumière, pluie, vent, mer) s'éteint ou revient ; caché tant que la carte n'en pose rien.
      bDirect = el('button', { class: 'rond', 'aria-pressed': 'true', hidden: '', 'aria-label': 'En ce moment : afficher ou masquer ce que la carte montre du moment (neige, lumière, pluie, vent, mer)', title: 'En ce moment' }, '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3.1 2"/></svg>'),
      bEcran = el('button', { class: 'rond ecran', 'aria-label': 'Affichage grand écran : la carte, son titre et la réponse du thème, rien d\'autre', title: 'Grand écran (touche F)' }, PICTO.ecran);
    /* Trois groupes, du plus général au plus personnel : ce que la carte montre (fond, moment), ses volumes, se situer.
       Un groupe dont tous les boutons sont cachés disparaît (feuille de style). */
    const groupe = (...b) => { const g = el('div', { class: 'groupe' }); g.append(...b); return g; };
    outils.append(groupe(bFond, bDirect), groupe(b3d, bArbres, bSurvol), groupe(bNord, bIci, bCherche, bSem, bBati, bMaison, bRetour), groupe(bEcran)); bNord.title = 'Nord en haut'; bMaison.hidden = !cfg.maison;
    const bas = el('div', { class: 'bas' }), reponse = el('div', { class: 'reponse', hidden: '' }), rang = el('div', { class: 'questions' }),
      sous = el('div', { class: 'sousthemes', hidden: '' }), familles = new Map();
    bas.append(reponse, sous, rang);
    const attente = el('div', { class: 'attente', hidden: '' }, 'Calcul…');
    const menu = el('div', { class: 'menu', hidden: '' });
    const bCartes = el('button', { class: 'cartes', 'aria-label': 'Revenir à toutes les cartes', title: 'Toutes les cartes' }, '‹');
    if (entree) { bCartes.setAttribute('aria-label', 'Revenir au choix des activités'); bCartes.title = 'Choisir une activité'; }
    bCartes.onclick = () => { if (entree) entree.ouvrir(); else location.href = cfg.racine; };
    // Repère de la carte libre : le seul bouton qui reste, avec celui des fonds, quand tout le reste est rangé.
    const bRepere = el('button', { class: 'repere', 'aria-label': 'Ouvrir les thèmes et les boutons de la carte', hidden: '' }, '<span aria-hidden="true">☰</span> Thèmes');
    // L'enseigne : le nom de la carte, écrit à même la carte à l'ouverture sur téléphone (où le titre est rangé), puis effacé.
    const enseigne = el('div', { class: 'enseigne', hidden: '' }, `<b>${propre(cfg.titre)}</b><span>${propre(cfg.sousTitre || '')}</span>`);
    document.body.append(bCartes, bTitre, outils, bas, attente, menu, bRepere, enseigne);

    /* Ordinateur (et tablette couchée) : dès que la fenêtre est assez grande, les thèmes et la réponse quittent le bas
       de l'écran pour une colonne à gauche, de la largeur d'un téléphone : chaque panneau s'y lit comme il a été dessiné.
       La carte reçoit une marge du même côté : son centre reste au milieu de la partie visible, et un lieu recherché
       n'arrive pas sous la colonne. La marge tombe quand la colonne est rangée (carte seule, grand écran). */
    const mqBureau = window.matchMedia('(min-width: 900px) and (min-height: 560px)');
    const bureau = () => mqBureau.matches;
    const mqCouche = window.matchMedia('(min-width: 560px) and (max-height: 559px)');   // téléphone tenu couché : large et bas
    const COLONNE = 410;
    let aCaler = false;
    function caler(anime) {
      const cl = document.body.classList; cl.toggle('bureau', bureau()); cl.toggle('couche', !bureau() && mqCouche.matches);
      const panneau = !cl.contains('libre') && !cl.contains('ecran'), g = bureau() && panneau ? COLONNE : cl.contains('couche') && app.active && (panneau || cl.contains('pleintheme')) ? Math.round(Math.min(400, innerWidth * 0.47)) : 0;
      if (((map.getPadding() || {}).left || 0) === g) return;
      /* Un thème qui s'ouvre s'envole souvent vers sa vue ; décaler la carte à ce moment coupait le vol au départ. On attend donc
         la fin du mouvement en cours, et l'on vérifie que le décalage lui-même n'a pas été coupé. */
      if (map.isMoving() && anime) { if (!aCaler) { aCaler = true; map.once('moveend', () => setTimeout(() => { aCaler = false; caler(true); }, 0)); } return; }
      map.easeTo({ padding: { left: g, top: 0, right: 0, bottom: 0 }, duration: anime ? 350 : 0 });
      if (anime && !aCaler) { aCaler = true; map.once('moveend', () => setTimeout(() => { aCaler = false; caler(true); }, 0)); }
    }
    mqBureau.addEventListener('change', () => caler(true)); mqCouche.addEventListener('change', () => caler(true));
    // Le bas du titre change (vigilance, état du moment, deux lignes) : ce qui se range dessous le suit.
    new ResizeObserver(() => { if (bTitre.offsetHeight) document.body.style.setProperty('--sous-titre', bTitre.offsetTop + bTitre.offsetHeight + 8 + 'px'); }).observe(bTitre);
    const clePanneau = () => bureau() ? 'cartes.panneau.bureau' : 'cartes.panneau';   // sur ordinateur, le panneau s'ouvre en grand tant qu'on ne l'a pas réduit
    const params = new URLSearchParams(location.search);   // lien partagé : ?theme=…&fond=…, et ?ecran pour l'affichage grand écran
    let themeVoulu = params.get('theme');

    /* Fonds de carte. Chacun allume un ou plusieurs calques en image ; « estompe » est la force de l'ombrage du relief posé
       dessus (0 : aucun). La carte géologique et les cartes anciennes ne couvrent que la métropole : une carte peut en
       écarter (cfg.geologie = false, cfg.fondsExclus = ['etatmajor', …]). À l'inverse, les fonds marqués « enPlus » ne sont
       proposés que sur les cartes qui les demandent (cfg.fondsEnPlus = ['pentes', …]) : chacun sert une activité, pas toutes. */
    /* L'ordre est celui de la liste, rangée par usage : se repérer (gris, plan, photo), pour l'activité (randonnée, ski,
       mer), lire le terrain (relief, géologie, végétation), puis les cartes anciennes. */
    const FONDS = {
      gris: { groupe: 'reperer', nom: 'Gris', note: 'fond sobre, pour lire les thèmes', calques: [], estompe: 0.4 },
      plan: { groupe: 'reperer', nom: 'Plan HD', note: 'Plan IGN HD, drapé sur le relief, avec ses arbres et ses bâtiments', calques: ['plan'], estompe: 0, volumes: true },
      ortho: { groupe: 'reperer', nom: 'Photo', note: 'photographie aérienne, la plus fine disponible de près', calques: ['ortho', 'orthothr'], estompe: 0.12, volumes: true },
      recent: { groupe: 'reperer', nom: 'Photo 2025', note: 'ortho-express 2025 là où elle existe : plus récente, moins soignée', calques: ['ortho', 'orthorecent', 'orthothr'], estompe: 0.12, photo: true, volumes: true },
      breton: { groupe: 'reperer', nom: 'En breton', note: 'fond gris, noms de lieux en breton ; touche un nom pour son sens', calques: [], estompe: 0.4, gris: true, enPlus: true },
      scan25: { groupe: 'activite', nom: 'Carte 25', note: 'carte de randonnée au 1/25 000 (SCAN 25)', calques: ['scan25'], estompe: 0, sansNoms: true },
      pentes: { groupe: 'activite', nom: 'Pentes', note: 'pentes de plus de 30° sur la carte au 1/25 000 : jaune 30°, orange 35°, rouge 40°, violet 45°', calques: ['scan25', 'pentes'], estompe: 0, sansNoms: true, enPlus: true },
      littoral: { groupe: 'activite', nom: 'Carte marine', note: 'carte littorale Shom-IGN : sondes, dangers, balisage, estran', calques: ['littoral'], estompe: 0, sansNoms: true, enPlus: true },
      ombrage: { groupe: 'terrain', nom: 'Relief', note: 'ombrage du LiDAR HD', calques: ['ombrage'], estompe: 0 },
      geologie: { groupe: 'terrain', nom: 'Géologie', note: 'cartes géologiques du BRGM : au millionième de loin, au 1/50 000 de près ; touche un point pour son âge', calques: ['geol1m', 'geologie'], estompe: 0.25 },
      infrarouge: { groupe: 'terrain', nom: 'Infrarouge', note: 'photo en infrarouge : feuillus rouge vif, résineux rouge sombre, sol nu et roche gris-bleu', calques: ['infrarouge'], estompe: 0.12, enPlus: true },
      photo1950: { nom: 'Photo 1950', note: 'photographies aériennes de 1950 à 1965', calques: ['photo1950'], estompe: 0.12, ancien: true, enPlus: true },
      carte1950: { nom: 'Carte 1950', note: 'carte topographique des années 1950', calques: ['carte1950'], estompe: 0.12, ancien: true },
      etatmajor: { nom: 'État-major', note: 'carte de l\'état-major, 1820-1866', calques: ['etatmajor'], estompe: 0.12, ancien: true },
      cassini: { nom: 'Cassini', note: 'carte de Cassini, XVIIIe siècle', calques: ['cassini'], estompe: 0, ancien: true }
    };
    /* Les fonds d'un lieu, que la carte pose elle-même (cfg.fondsPropres = { cle: { groupe, nom, note, calques: [], estompe: 0,
       vignette: adresse d'une image } }) : ils entrent dans la liste, et app.surFond la prévient quand on en choisit un. */
    Object.assign(FONDS, cfg.fondsPropres || {});
    /* Une seule photo dans le choix des fonds : la meilleure (« Photo »). L'ortho-express (« Photo 2025 ») reste dans le code,
       qu'une carte peut rallumer (cfg.photoRecente = true) là où elle apporterait vraiment quelque chose. */
    // Hors de France, les cartes des pays voisins sous le Plan HD et la carte au 1/25 000 (cfg.etranger, carte « Mes balades »).
    if (cfg.etranger) for (const f of ['plan', 'scan25', 'pentes']) FONDS[f].calques = FONDS[f].calques.slice(0, 1).concat(['etranger'], FONDS[f].calques.slice(1));
    const exclus = (cfg.fondsExclus || []).concat(cfg.geologie === false ? ['geologie'] : [], cfg.photoRecente ? [] : ['recent'],
      Object.keys(FONDS).filter(f => FONDS[f].enPlus && !(cfg.fondsEnPlus || []).concat(cfg.breton ? 'breton' : []).includes(f)));
    const fonds = Object.keys(FONDS).filter(f => !exclus.includes(f)), IMAGES = [...new Set(Object.values(FONDS).flatMap(f => f.calques))];
    let fond = 'gris', nomsEteints = false;
    const surGris = () => fond === 'gris' || !!FONDS[fond].gris;   // le fond gris, ou un fond dessiné sur lui (« En breton »)
    const surFond = [];   // fonctions prévenues à chaque changement de fond
    function mettreFond(f) {
      if (!FONDS[f]) f = 'gris';
      fond = f; bFond.setAttribute('aria-label', 'Fond de carte : ' + FONDS[f].nom); bFond.title = 'Fond : ' + FONDS[f].nom;
      if (surGris() !== grisAllume) { grisAllume = surGris(); for (const id of dessinGris) map.setLayoutProperty(id, 'visibility', grisAllume ? 'visible' : 'none'); }
      for (const id of IMAGES) map.setLayoutProperty(id, 'visibility', FONDS[f].calques.includes(id) ? 'visible' : 'none');
      // L'ombrage du relief est retiré pour de bon là où il n'a rien à faire : réglé à zéro, il laissait encore un voile
      // clair par tuiles entières (bandes pâles à bords droits sur le Plan et le Relief).
      // Une carte déjà écrite (le 1/25 000) éteint les noms du fond, qui s'y liraient deux fois.
      if (!!FONDS[f].sansNoms !== nomsEteints) { nomsEteints = !!FONDS[f].sansNoms; for (const id of textes) map.setLayoutProperty(id, 'visibility', nomsEteints ? 'none' : 'visible'); }
      map.setLayoutProperty('estompe', 'visibility', FONDS[f].estompe ? 'visible' : 'none');
      if (FONDS[f].estompe) map.setPaintProperty('estompe', 'hillshade-exaggeration', FONDS[f].estompe);
      for (const fn of surFond) { try { fn(f); } catch (e) { console.error(e); } }
      majArbres(); poserRelief(); majBatiments();
    }
    // Les noms bretons (socle/breton.js) sont lus la première fois que l'on choisit ce fond.
    if (cfg.breton) {
      let noms = null;
      surFond.push(async f => {
        if (f !== 'breton') { if (noms) (await noms).montrer(false); return; }
        if (!noms) { app.occupe(true, 'Lecture des noms…'); noms = charger('breton.js').then(() => window.Socle.breton.preparer(app, cfg.breton)); noms.catch(() => { noms = null; }); }
        try { const b = await noms; b.montrer(fond === 'breton'); } catch (e) { console.warn('Noms bretons', e); } finally { app.occupe(false); }
      });
    }
    // Le bouton des fonds ouvre une courte liste : un toucher choisit, un toucher ailleurs referme.
    const listeFonds = el('div', { class: 'listefonds', hidden: '' });
    document.body.append(listeFonds);
    /* Ce que la carte montre d'office du moment (la neige du jour, la lumière de l'heure, la mer de maintenant) s'allume et
       s'éteint en tête de cette liste, sans bouton de plus sur la carte. Allumé au départ (sauf le vent) ; le choix est gardé par carte. */
    const directs = [], cleDirect = c => 'direct:' + (cfg.id || '') + ':' + c;
    const majDirect = () => { bDirect.setAttribute('aria-pressed', String(directs.some(d => d.actif))); directs.forEach(d => { if (d.bouton) d.bouton.setAttribute('aria-pressed', String(d.actif)); }); };
    const selonVue = d => typeof d.defaut === 'function';   // d'office ou non selon ce qu'on regarde, tant qu'on n'a rien choisi
    const basculerDirect = (d, a) => { if (d.actif === a && (d.choix === a || !selonVue(d))) return; d.choix = a; try { if (a == null) localStorage.removeItem(cleDirect(d.cle)); else localStorage.setItem(cleDirect(d.cle), a ? 'oui' : 'non'); } catch (er) { /* sans mémoire */ } try { d.fn(a); } catch (er) { console.error(er); } };
    // Le bouton de la rangée d'outils : tout éteindre s'il reste quelque chose d'allumé, sinon tout rallumer.
    // On rallume ce qui l'était ; à défaut, ce que la carte montre d'office (le vent, éteint au départ, ne revient pas sans qu'on l'ait demandé).
    let etaient = null;
    bDirect.onclick = e => { e.stopPropagation(); const on = directs.filter(d => d.actif || (selonVue(d) && d.choix == null)); if (directs.some(d => d.actif)) { etaient = on.map(d => [d, selonVue(d) ? d.choix : true]); on.forEach(d => basculerDirect(d, false)); } else (etaient || (directs.some(d => d.defaut) ? directs.filter(d => d.defaut) : directs).map(d => [d, selonVue(d) ? null : true])).forEach(([d, c]) => basculerDirect(d, c)); majDirect(); if (!listeFonds.hidden) ouvrirFonds(); };
    // defaut = false : éteint tant qu'on ne l'a pas demandé ; une fonction : d'office selon la vue. bouton : son nom complet, pour un bouton à lui sous les arbres et les bâtiments, gardé en carte libre (pictogramme PICTO[cle]).
    function enDirect(cle, nom, note, fn, defaut = true, bouton = '') {
      let choix = null; try { const v = localStorage.getItem(cleDirect(cle)); if (v) choix = v !== 'non'; } catch (e) { /* pas de mémoire : le réglage de départ */ }
      const d = { cle, nom, note, choix, defaut, fn, get actif() { return this.choix != null ? this.choix : selonVue(this) ? !!this.defaut() : this.defaut; } }; directs.push(d); bDirect.hidden = false;
      if (bouton) { d.bouton = el('button', { class: 'rond moment', 'aria-label': bouton, title: nom }, PICTO[cle]); bBati.after(d.bouton); d.bouton.onclick = e => { e.stopPropagation(); basculerDirect(d, !d.actif); majDirect(); if (!listeFonds.hidden) ouvrirFonds(); }; }
      majDirect(); return Object.assign(() => d.actif, { sansChoix: () => selonVue(d) && d.choix == null, maj: majDirect });
    }
    /* Une vignette par fond : la vraie tuile du lieu affiché. On choisit à l'œil, comme on feuillette des cartes, plutôt
       qu'en lisant une liste ; les tuiles (une par fond, une dizaine de Ko) ne sont demandées qu'à l'ouverture. */
    function vignette(f) {
      if (FONDS[f].vignette) return FONDS[f].vignette;
      const id = FONDS[f].calques[0]; if (!id) return '';   // le gris est dessiné dans la page : une pastille unie
      const src = style.sources[id === 'geol1m' ? 'geologie' : id], c = map.getCenter(), z = Math.max(src.minzoom || 0, Math.min(src.maxzoom || 18, 14, Math.round(map.getZoom()) + 1)), n = 1 << z;
      const x = Math.floor((c.lng + 180) / 360 * n), y = Math.floor((1 - Math.asinh(Math.tan(c.lat * RAD)) / Math.PI) / 2 * n);
      const u = id === 'plan' ? `${GEOPF}/tms/1.0.0/IGNF_PLAN-IGN-HD/{z}/{x}/{y}.jpeg` : src.tiles[0];
      return u.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    }
    function ouvrirFonds() {
      const carre = f => { const v = vignette(f); return `<button class="vf" data-f="${f}" aria-pressed="${f === fond}" title="${propre(FONDS[f].note)}"><i${v ? ` style="background-image:url('${propre(v)}')"` : ' class="uni"'}>${FONDS[f].gris ? 'Kêr' : ''}</i>${FONDS[f].nom}</button>`; };
      const GROUPES = [['reperer', 'Fond de carte'], ['activite', 'Pour l\'activité'], ['terrain', 'Lire le terrain'], ['ancien', 'Cartes anciennes']];
      listeFonds.innerHTML = GROUPES.map(([g, t]) => { const l = fonds.filter(f => g === 'ancien' ? FONDS[f].ancien : FONDS[f].groupe === g); return l.length ? `<p>${t}</p><div class="vfs">${l.map(carre).join('')}</div>` : ''; }).join('')
        + `<p class="note">${propre(FONDS[fond].nom)} : ${propre(FONDS[fond].note)}.</p>`
        + (semantique() && map.getCenter().lat > 0 ? `<p>Feuillage des arbres</p><div class="saisons" role="group" aria-label="Feuillage des arbres">${SAISONS_ARBRES.map(([k, n, coul]) => `<button data-s="${k}" aria-pressed="${app._arbres.saison === k}"><i style="background:${coul}"></i>${n}</button>`).join('')}</div>` : '')
        + (directs.length ? '<p>En ce moment</p>' + directs.map(d => `<button class="inter" role="switch" data-d="${d.cle}" aria-checked="${d.actif}"><span>${d.nom}<small>${d.note}</small></span></button>`).join('') : '');
      listeFonds.hidden = false;
    }
    // Saison du feuillage, quand les arbres sont dressés (socle/arbres.js) : l'été par défaut.
    const SAISONS_ARBRES = [['ete', 'Été', '#6c8f4c'], ['jour', 'Du jour', 'conic-gradient(#a3c25c 0 25%, #6c8f4c 0 50%, #c8772f 0 75%, #a39a90 0)'], ['printemps', 'Printemps', '#a3c25c'], ['automne', 'Automne', '#c8772f'], ['hiver', 'Hiver', '#a39a90']];
    listeFonds.onclick = e => {
      const bs = e.target.closest('button[data-s]');
      if (bs) { e.stopPropagation(); app._arbres.saisonner(bs.dataset.s); listeFonds.querySelectorAll('button[data-s]').forEach(b => b.setAttribute('aria-pressed', String(b === bs))); return; }
      const bd = e.target.closest('button[data-d]');
      if (bd) {   // la liste reste ouverte : on voit le réglage changer, et la carte derrière
        e.stopPropagation(); const d = directs.find(x => x.cle === bd.dataset.d); if (!d) return;
        basculerDirect(d, !d.actif); majDirect(); bd.setAttribute('aria-checked', String(d.actif)); return;
      }
      const b = e.target.closest('button[data-f]'); if (b) { mettreFond(b.dataset.f); listeFonds.hidden = true; } };
    bBati.onclick = e => {
      e.stopPropagation(); const batiments = bBati.getAttribute('aria-pressed') !== 'true'; volume('batiments', batiments);
      if (batiments && !relief3d) mettre3d(true);
      if (batiments && map.getZoom() < 15) map.easeTo({ zoom: cfg.lod2 ? 16.1 : 15.3, duration: 900 });   // volumes dès le zoom 15, toits en pente dès le 16
      poserRelief(); majBatiments();
    };
    bFond.onclick = e => { e.stopPropagation(); if (listeFonds.hidden) ouvrirFonds(); else listeFonds.hidden = true; };
    document.addEventListener('click', e => { if (!listeFonds.hidden && !listeFonds.contains(e.target)) listeFonds.hidden = true; });
    b3d.onclick = () => mettre3d(!relief3d);
    /* Deux boutons. « Couvert », sur la photo seulement : le couvert en volume. « Arbres », sur tous les
       fonds : les arbres dressés un par un d'après le LiDAR (socle/arbres.js, chargé à la demande), qui suivent la carte.
       Le premier est éteint au départ. Arbres dressés, le relief revient au sol nu : ils remplacent le couvert en volume. */
    let coucheArbres = null;
    const chargerArbres = () => window.Socle.arbres ? Promise.resolve() : charger('arbres.js');
    const semantique = () => !!(app._arbres && app._arbres.actif);
    const majArbres = () => { bArbres.hidden = !surPhoto(); bArbres.setAttribute('aria-pressed', arbres && !semantique()); bSem.setAttribute('aria-pressed', String(semantique() && map.getZoom() >= app._arbres.zmin)); };
    bArbres.onclick = () => mettreArbres(!arbres);
    /* « Survol » : un mode de lecture de la carte, pas un réglage d'un thème. Le bouton apparaît dès qu'un thème propose
       un tracé à suivre (une rando choisie, un itinéraire dessiné) : app.survol.proposer(cle, () => ({ pts, suivre, fin }) ou null).
       Le dernier tracé proposé l'emporte. socle/survol.js est chargé à la demande. */
    const tracesVol = new Map(); let volEnCours = null;
    const traceVol = () => { let t = null; for (const f of tracesVol.values()) { try { const v = f(); if (v && v.pts && v.pts.length > 1) t = v; } catch (e) { /* tracé indisponible */ } } return t; };
    const survol = {
      proposer(cle, f) { tracesVol.delete(cle); tracesVol.set(cle, f); survol.maj(); },
      retirer(cle) { tracesVol.delete(cle); survol.maj(); },
      maj() { bSurvol.hidden = !volEnCours && !traceVol(); },
      arreter() { if (volEnCours) volEnCours.arreter(); },
      lancer() { bSurvol.onclick(); },
      get enCours() { return !!volEnCours; }
    };
    bSurvol.onclick = async () => {
      if (volEnCours) { volEnCours.arreter(); return; }
      const t = traceVol(); if (!t) return;
      if (!window.Socle.survol) { try { await charger('survol.js'); } catch (e) { app.occupe(true, 'Le survol ne se charge pas pour l\'instant'); setTimeout(() => app.occupe(false), 2500); return; } }
      bSurvol.setAttribute('aria-pressed', 'true');
      volEnCours = window.Socle.survol.lancer(app, t.pts, { suivre: t.suivre, fin(alafin) { volEnCours = null; bSurvol.setAttribute('aria-pressed', 'false'); survol.maj(); if (t.fin) t.fin(alafin); } });
    };
    /* Les arbres : d'office en vue 3D sur le Plan HD et la photo (voir dOffice), retirés ou mis sur le fond en cours par ce
       bouton, sous « Ma position », qui reste en carte libre, ou par le thème « Arbres ». Ils suivent la carte. D'un peu loin
       ils ne sont pas dessinés (socle/arbres.js, ZMIN) et rien n'est chargé : le bouton est éteint, et le toucher rapproche la
       carte, comme pour les bâtiments. Un thème qui colore le sol (champignons, neige, terrain, lumière) les rend plus légers. */
    const approcherArbres = () => { if (map.getZoom() < 15.9) map.easeTo({ zoom: 16.2, pitch: map.getPitch() > 20 ? map.getPitch() : (cfg.pitch3d || 60), duration: 900 }); };
    const coucheA = async () => { await chargerArbres(); if (!coucheArbres) coucheArbres = window.Socle.arbres.couche(app); if (!coucheArbres.surChange.includes(majArbres)) coucheArbres.surChange.push(majArbres); return coucheArbres; };
    bSem.onclick = async () => {
      let c; try { c = await coucheA(); } catch (e) { app.occupe(true, 'Les arbres ne se chargent pas pour l\'instant'); setTimeout(() => app.occupe(false), 2500); return; }
      const allumer = bSem.getAttribute('aria-pressed') !== 'true', deLoin = map.getZoom() < 15.9;
      volume('arbres', allumer); c.discret = false; if (allumer && !relief3d) mettre3d(true); await c.activer(allumer); if (allumer) approcherArbres();
      if (allumer && c.message && !deLoin) { app.occupe(true, c.message); setTimeout(() => app.occupe(false), 3200); }
      majArbres();
    };
    // D'office : dressés quand on s'approche en vue 3D, sans message ni mouvement de carte ; retirés sur un fond qui n'en veut pas.
    const veillerArbres = async () => {
      const oui = () => cfg.arbres !== false && voulu('arbres'), theme = app.active && app.active.theme === 'Arbres';
      if (!oui()) { if (semantique() && !theme) app._arbres.activer(false); }
      else if (!semantique() && relief3d && map.getZoom() >= 15.2) { try { const c = await coucheA(); if (oui() && !c.actif) { c.discret = true; await c.activer(true, true); } } catch (e) { console.warn('Arbres', e); } }
      if (app._arbres && !theme) app._arbres.voiler(app.active && ['Champignons', 'Neige', 'Terrain', 'Lumière'].includes(app.active.famille) ? 0.38 : undefined);
      majArbres();
    };
    map.on('zoomend', veillerArbres); map.on('terrain', veillerArbres); surFond.push(veillerArbres);
    bNord.onclick = () => map.easeTo({ bearing: 0, duration: 600 });
    // La boussole tourne avec la carte : sa pointe rouge reste tournée vers le nord.
    // En carte libre et en plein écran d'un thème, elle n'apparaît que si la carte n'a plus le nord en haut : c'est là qu'elle sert.
    const tournerBoussole = () => { const b = map.getBearing(); bNord.querySelector('svg').style.transform = `rotate(${-b}deg)`; bNord.classList.toggle('tournee', Math.abs(b) > 2); };
    map.on('rotate', tournerBoussole); tournerBoussole();

    /* L'ordre des thèmes raconte une sortie, le même sur toutes les cartes : le temps qu'il fait, l'état du milieu (mer, neige),
       ce qui y vit, le terrain, la lumière et la photo, puis par où y aller ; les arbres, qui sont un décor, à la fin. Une carte
       peut avoir le sien (cfg.recit). Un nom absent de la liste se range avant « Sortir ». */
    const RECIT = cfg.recit || ['La réserve', 'Temps', 'Conditions', 'Mer', 'Neige', 'Nature', 'Vie', 'Champignons', 'Cétacés', 'Baleines', 'Terrain', 'Lumière', 'Étoiles', 'Photo', 'Carte marine', '', 'Plonger', 'Naviguer', 'Sortir', 'Venir', 'Arbres'];
    const placeDe = nom => { const i = RECIT.indexOf(nom); return i < 0 ? Math.max(0, RECIT.indexOf('')) : i; };
    const ranger = (b, nom) => { b._place = placeDe(nom); rang.insertBefore(b, [...rang.children].find(x => x._place > b._place) || null); };
    // Les thèmes renommés en décembre 2026 : un lien partagé avant garde son sens.
    const ANCIENS = { Oiseaux: 'Oiseaux vus', Vue: 'Voir d\'ici', 'Préparer': 'Itinéraire', 'Vent au sol': 'Vent', Niveau: 'Montée', Cimes: 'Arbres', 'À une heure': 'Ombres', 'Sur la journée': 'Ensoleillement', 'Caméra': 'Drone', Vol: 'Drone', Voler: 'Drone', 'Cadrer au drone': 'Drone' };
    const app = {
      map, cfg, grille, indice, pentes, soleil, eclaire, ombres, peindre, meteo, propre, versGeo, versMerc, distKm,
      get fond() { return fond; }, get surGris() { return surGris(); }, mettreFond, mettre3d, surFond, enDirect, altitudeMonde,
      // Marges d'un cadrage (fitBounds) : celles du téléphone, où le panneau occupe le bas ; sur ordinateur la colonne est déjà comptée par la marge de la carte.
      marges(telephone) { return bureau() ? { top: 80, bottom: 50, left: 50, right: 90 } : telephone; }, get bureau() { return bureau(); }, ecran,
      get relief3d() { return relief3d; }, _lod2(o) { lod2 = o; majBatiments(); }, libre, survol, mettreArbres, get arbres() { return arbres; }, approcherArbres: () => { if (!voulu('arbres')) volume('arbres', true); approcherArbres(); }, oublierArbres: () => volume('arbres', false), saisonsArbres: () => map.getCenter().lat > 0 ? SAISONS_ARBRES : null, forcerSolNu(oui) { solNu = !!oui; poserRelief(); majBatiments(); majArbres(); },
      // Le nom écrit en tête de l'interface : celui de l'activité choisie (socle/entree.js) ; rien : celui de la carte.
      nommer(nom) { bTitre.querySelector('b').textContent = nom || cfg.titre; },
      occupe(oui, texte) { attente.textContent = texte || 'Calcul…'; attente.hidden = !oui; },
      // Remplace le sous-titre sous le nom de la carte (la mer du moment, par exemple) ; rien : le sous-titre d'origine.
      // Le grand écran garde le sous-titre d'origine ; la carte libre n'en montre aucun.
      sousTitre(t) { bTitre.querySelector('span').innerHTML = (t == null ? propre(cfg.sousTitre || '') : `<span class="st-moment">${propre(t)}</span><span class="st-orig">${propre(cfg.sousTitre || '')}</span>`) + '<i class="m"> · menu ▾</i>'; },
      // Emprise de la vue courante, élargie d'une marge (fraction), bornée pour rester raisonnable en vue inclinée.
      emprise(marge) {
        const b = map.getBounds(), c = map.getCenter(); let o = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth();
        const max = 360 / Math.pow(2, map.getZoom()) * 1.6;   // largeur maximale en degrés
        o = Math.max(o, c.lng - max); e = Math.min(e, c.lng + max); s = Math.max(s, c.lat - max * 0.8); n = Math.min(n, c.lat + max * 0.8);
        const m = marge || 0, dx = (e - o) * m, dy = (n - s) * m;
        return [o - dx, s - dy, e + dx, n + dy];
      },
      // Pose (ou remplace) une image géoréférencée sur la grille g, sous les étiquettes. Les mailles sont fondues entre
      // elles (pas de carrés nets) ; net = true garde la maille brute.
      poser(id, g, url, opacite, net) {
        const [o, s] = versGeo(g.x0, g.y0), [e, n] = versGeo(g.x1, g.y1), coins = [[o, n], [e, n], [e, s], [o, s]];
        if (map.getSource(id)) map.getSource(id).updateImage({ url, coordinates: coins });
        else { map.addSource(id, { type: 'image', url, coordinates: coins }); map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opacite == null ? 1 : opacite, 'raster-fade-duration': 0, 'raster-resampling': net ? 'nearest' : 'linear' } }, 'analyses'); }
      },
      // Les couches d'abord, les sources ensuite : une source encore lue par une couche ne se retire pas, quel que soit l'ordre donné.
      retirer(...ids) { for (const id of ids) if (map.getLayer(id)) map.removeLayer(id); for (const id of ids) if (map.getSource(id) && !map.getStyle().layers.some(l => l.source === id)) map.removeSource(id); },
      /* Le panneau d'un thème a deux tailles. Ouvert : la réponse, ses réglages, sa légende. Réduit : son titre et sa
         phrase de réponse, sur deux lignes au plus, pour laisser la carte grande ; la légende s'y affiche à la demande.
         On passe de l'une à l'autre en touchant le titre ou le chevron ; la taille choisie est gardée d'un thème à l'autre.
         « Calque » retire un instant de la carte ce que le thème y a posé ; la croix ferme le thème. */
      repondre(titre, html) {
        reponse.hidden = false; if (masque) { masque = false; appliquerMasque(); }
        reponse.classList.toggle('replie', garde.lire(clePanneau(), '') === 'reduit'); reponse.classList.remove('aveclegende');
        reponse.innerHTML = `<h2><span>${propre(titre)}</span><button class="pli" aria-label="Réduire ou ouvrir le panneau"></button><button class="leg" aria-pressed="false">Légende</button>${app.active && app.active.plein !== false ? '<button class="grand">⤢ Plein écran</button>' : ''}<button class="oeil" aria-pressed="true">Calque</button><button class="info" aria-label="Comprendre ce thème" hidden>?</button><button class="x" aria-label="Fermer le thème">×</button></h2><div class="corps">${html}</div>`;
        reponse.querySelector('h2 .x').onclick = () => app.choisir(null);
        if (reponse.querySelector('h2 .grand')) {
          const a = app.active, ouvrirPlein = () => app.plein(typeof a.plein === 'function' ? a.plein(app) : {});
          reponse.querySelector('h2 .grand').onclick = () => { if (app.active === a) { auPanneau = null; ouvrirPlein(); } };
          // Sur téléphone, choisir un thème l'ouvre toujours en plein écran ; « ☰ » rend le panneau, et le thème y reste
          // jusqu'à ce qu'on en choisisse un autre. On attend la fin du tour : le thème finit d'abord de brancher son
          // panneau, que le plein écran recopie. Un thème qui refait son panneau en cours de route (une prévision arrivée,
          // un autre point touché) retrouve son plein écran, refait sur le nouveau panneau.
          const deja = !!pleinCourant;
          if (deja || (!bureau() && auPanneau !== a)) setTimeout(() => { if (app.active === a && auPanneau !== a && (deja ? !!pleinCourant : !pleinCourant)) ouvrirPlein(); }, 0);
        }
        reponse.querySelector('h2 .oeil').onclick = e => { masque = !masque; e.target.setAttribute('aria-pressed', !masque); appliquerMasque(); };
        // Les explications (ce qui est calculé, comment, avec quelle fiabilité) se rangent sous un seul intitulé.
        const corps = reponse.querySelector('.corps'), notes = [...corps.querySelectorAll(':scope > p[class="petit"]')]   /* seulement les paragraphes d'explication purs : un paragraphe que le thème remplit ensuite (« horaire petit », « etat petit ») reste dans le panneau */, q = app.active;
        /* Le panneau ne porte que la réponse. Tout ce qui explique (ce que la carte calcule, comment, avec quelle fiabilité)
           sort du panneau et s'ouvre en fenêtre par le bouton « ? » : un schéma s'il y en a un (q.schema), l'explication
           du thème phrase par phrase, puis les précisions propres à la vue affichée. */
        notes.forEach(p => p.remove());
        if (notes.length || (q && (q.aide || q.schema))) {
          const b = reponse.querySelector('h2 .info'); b.hidden = false;
          b.onclick = () => comprendre(q, titre, notes.map(p => p.innerHTML));
        }
        const plier = () => { const r = reponse.classList.toggle('replie'); garde.ecrire(clePanneau(), r ? 'reduit' : 'ouvert'); if (!r) { reponse.classList.remove('aveclegende'); reponse.querySelector('h2 .leg').setAttribute('aria-pressed', 'false'); } };
        reponse.querySelector('h2 span').onclick = plier; reponse.querySelector('h2 .pli').onclick = plier;
        reponse.querySelector('h2 .leg').onclick = e => { e.target.setAttribute('aria-pressed', reponse.classList.toggle('aveclegende')); };
        reponse.classList.toggle('sanslegende', !corps.querySelector('.legende'));
        return reponse.querySelector('.corps');
      },
      /* Plein écran d'un thème : le panneau est rangé, la carte prend tout l'écran, et le thème s'y règle du pouce.
         Le plein écran ne refait rien : il RECOPIE le panneau, et relaie au panneau chaque toucher (chaque élément recopié
         garde un numéro, data-pi, qui retrouve l'original). Un thème n'a donc rien à écrire pour y figurer :
           en haut   « ☰ nom du thème » (rend le panneau complet), la phrase de réponse (.etat, ou le premier paragraphe)
                     et la légende, qui se touche comme l'originale ;
           en bas    le premier curseur du panneau, devenu un ruban qu'on fait défiler sous un repère fixe ; la date ;
                     les boutons du panneau, rangée par rangée (trois au plus).
         Ce qu'un thème peut préciser, dans q.plein = app => ({ ... }), tout étant facultatif :
           bloc      sélecteur(s) de morceaux du panneau à montrer au-dessus des commandes (une frise, un profil, une liste) ;
           lecture   sélecteur de ce qui dit la valeur du curseur, quand elle n'est pas sur sa ligne ;
           curseur   sélecteur d'un autre curseur que le premier ; false pour n'en montrer aucun ;
           boutons   liste choisie à la place des rangées : sélecteurs de boutons du panneau, ou { texte, action } ;
           ruban, date  réglages faits main ({ min, max, pas, echelle, lire, ecrire, texte, graduations, plages } ; { lire, ecrire }) ;
           consigne  phrase quand le panneau n'en a pas encore.
           fermerBloc  ce que fait la croix du bloc avant de le ranger : désélectionner (renvoyer vrai si quelque chose a été retiré) ;
           tenu      le bloc est une courbe du thème, pas une fiche : fermé, il le reste, et il se range seul s'il manque de place ;
           rangees   sélecteurs des seules rangées de boutons à reprendre (sinon : les trois premières) ;
         q.plein = false : le thème n'en veut pas. Un thème peut aussi poser son propre bloc au bas de l'écran et ne laisser au socle que
         l'en-tête (itinéraire, drone) : plein() { … ; return { curseur: false, boutons: [] }; }
         La phrase est réduite à sa première phrase : le reste se lit dans le panneau.
         Sur téléphone, choisir un thème l'ouvre toujours ainsi. */
      /* En-tête de tout plein écran : « ☰ thème » (rend le panneau), puis les autres thèmes de la même famille (on passe
         d'Épaisseur à Gel sans repasser par le panneau), puis « Calque », qui cache l'analyse pour voir le fond dessous. */
      enTete(cont, surPanneau) {
        const q = app.active, f = q && q.famille && familles.get(q.famille), voisins = (entree && entree.voisins(q) || (f ? f.membres : [])).filter(m => m !== q),   // dans une activité : ses autres thèmes, quelle que soit leur famille
          act = entree ? entree.active : null, oeil = reponse.querySelector('h2 .oeil'), info = reponse.querySelector('h2 .info');
        cont.innerHTML = `${entree ? `<button class="p-activite" aria-label="${act ? propre(act.nom) + ' : ' : ''}choisir une autre activité" title="Choisir une activité"><span aria-hidden="true">‹</span>${entree.picto()}</button>` : ''}<button class="p-theme" aria-label="Ouvrir le panneau du thème"><span>☰</span> ${propre(q ? q.theme || q.libelle : 'Thème')}</button>${info && !info.hidden ? '<button class="p-info" aria-label="Comprendre ce thème">?</button>' : ''}${voisins.map((m, i) => `<button class="p-voisin" data-v="${i}" title="${propre(m.libelle || '')}">${m.image ? `<i class="p-img" style="background-image:url('${propre(m.image)}')"></i>` : ''}${propre(m.theme || m.libelle)} ›</button>`).join('')}`;
        cont.querySelector('.p-theme').onclick = surPanneau; if (entree) cont.querySelector('.p-activite').onclick = () => entree.ouvrir();
        const bi = cont.querySelector('.p-info'); if (bi) bi.onclick = () => info.click();   // la fenêtre « Comprendre », sans repasser par le panneau
        cont.querySelectorAll('.p-voisin').forEach(b => { b.onclick = () => app.choisir(voisins[+b.dataset.v]); });
        // « Calque » (voir le fond sous l'analyse) : sur le bord droit, à mi-hauteur, au-dessus de la pastille du tracé, là où le pouce le trouve.
        const pil = cont.closest('.pilote'); pil.querySelectorAll(':scope > .p-oeil').forEach(x => x.remove());
        if (oeil) {
          const bo = el('button', { class: 'p-oeil', title: 'Afficher ou masquer le calque du thème, pour voir le fond dessous' }, '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/><path class="barre" d="M4 4l16 16"/></svg> Calque');
          const maj = () => { const on = oeil.getAttribute('aria-pressed'); bo.setAttribute('aria-pressed', on); bo.setAttribute('aria-label', on === 'true' ? 'Calque affiché : toucher pour le masquer' : 'Calque masqué : toucher pour l\'afficher'); };
          maj(); bo.onclick = () => { oeil.click(); maj(); }; pil.append(bo);
        }
      },
      plein(o) {
        o = Object.assign({}, o || {});
        if (pleinCourant) pleinCourant.fermer(true); else pleinEtaitLibre = document.body.classList.contains('libre');
        const racine = el('div', { class: 'pilote plein' }), C = () => reponse.querySelector('.corps'), corps = C();
        const un = sel => { const c = C(); return !c || !sel ? null : typeof sel === 'string' ? c.querySelector(sel) : sel; };
        const horsAide = e => e && !e.closest('details');
        // Chaque élément du panneau reçoit un numéro : sa copie le porte aussi, et un toucher sur la copie va à l'original.
        const numeroter = () => { const c = C(); if (c) c.querySelectorAll('*:not([data-pi])').forEach(e => { e.dataset.pi = ++numeroPi; }); };
        numeroter();
        // Le curseur : celui que le thème désigne, sinon le premier du panneau. Il devient un ruban.
        const range = o.ruban || o.curseur === false ? null : (un(o.curseur) || [...(corps ? corps.querySelectorAll('input[type=range]') : [])].find(horsAide) || null);
        const dateEl = o.date ? null : [...(corps ? corps.querySelectorAll('input[type=date]') : [])].find(horsAide) || null;
        if (dateEl) o.date = { lire: () => dateEl.value, ecrire: v => { dateEl.value = v; dateEl.dispatchEvent(new Event('change', { bubbles: true })); } };
        let lectureDe = null;
        if (range) {
          const min = +range.min || 0, max = range.max === '' ? 100 : +range.max, pas = +range.step || 1, k = Math.max(0.4, Math.min(60, 900 / Math.max(1e-9, max - min)));
          const g = pas * Math.max(1, Math.ceil(50 / (k * pas))), grads = []; for (let v = Math.ceil(min / g) * g; v <= max + 1e-9 && grads.length < 400; v += g) grads.push({ v });
          // Un thème dit ce que vaut chaque graduation (l'altitude, le mois) en posant une fonction sur son curseur : range.graduer = v => '1 800 m' ;
          // ou il donne lui-même ses repères, quand ils ne tombent pas régulièrement (les heures rondes) : range.reperes = () => [{ v, texte }].
          o.ruban = { min, max, pas, echelle: k, graduations: grads, ecrit: range.graduer ? v => range.graduer(v) : null, reperes: range.reperes ? () => range.reperes() : null, lire: () => +range.value, ecrire: v => { range.value = v; range.dispatchEvent(new Event('input', { bubbles: true })); range.dispatchEvent(new Event('change', { bubbles: true })); } };
          // Où se lit la valeur : ce que le thème désigne, sinon la valeur en gras de la ligne du curseur ou de celle du dessus.
          lectureDe = () => {
            const ligne = range.closest('.ligne'), avant = (ligne || range).previousElementSibling;
            const e = un(o.lecture) || (ligne && ligne.querySelector('.fort')) || (avant && avant.querySelector && avant.querySelector('.fort')) || un('.heure');
            if (!e || !e.textContent.trim()) return '';
            const lab = e.closest('label') || (ligne && !ligne.contains(e) ? null : ligne && ligne.querySelector('label'));
            return (lab && !lab.contains(e) ? lab.textContent.trim() + ' ' : '') + (lab && lab.contains(e) ? lab.textContent : e.textContent).trim();
          };
        }
        const bts = o.boutons || null, blocs = [].concat(o.bloc || []);
        racine.innerHTML = `<div class="p-tete"><div class="p-entete"></div><p class="p-etat"></p><div class="p-legende legende"></div></div>
          <div class="p-bas"><button class="p-ferme" hidden aria-label="Fermer ce bloc pour rendre la place à la carte" title="Fermer">×</button><div class="p-bloc"></div>${o.ruban ? '<div class="p-lecture"></div><div class="p-ruban"><div class="p-bande"></div><i></i></div>' : ''}<div class="p-lignes"><div class="p-rangs"></div><div class="p-rang p-fixe">${o.date ? '<input type="date" class="p-date" aria-label="Jour">' : ''}${(bts || []).map((x, i) => `<button data-b="${i}"></button>`).join('')}</div></div></div>`;
        document.body.append(racine); document.body.classList.add('pleintheme'); libre(true);
        let blocFerme = null, rouvert = false; const fermeEl = racine.querySelector('.p-ferme');
        const etatEl = racine.querySelector('.p-etat'), legEl = racine.querySelector('.p-legende'), blocEl = racine.querySelector('.p-bloc'), rangsEl = racine.querySelector('.p-rangs');
        const r = o.ruban, k = r ? (r.echelle || 1) : 1, bande = racine.querySelector('.p-bande'), lecture = racine.querySelector('.p-lecture'), ruban = racine.querySelector('.p-ruban');
        const poser = (e, html) => { if (e.innerHTML !== html) e.innerHTML = html; e.hidden = !html.trim(); };
        // La première phrase seulement (un point suivi d'une majuscule : « jeu. 26 » ne coupe pas).
        const courte = e => {
          const cl = e.cloneNode(true), w = document.createTreeWalker(cl, NodeFilter.SHOW_TEXT), trop = []; let n, coupe = false;
          while ((n = w.nextNode())) { if (coupe) { trop.push(n); continue; } const m = /\.\s+(?=[A-ZÀ-Ý«])/.exec(n.nodeValue); if (m) { n.nodeValue = n.nodeValue.slice(0, m.index + 1); coupe = true; } }
          trop.forEach(x => x.remove()); cl.querySelectorAll('*').forEach(x => { if (!x.textContent.trim() && !x.querySelector('img, svg, i')) x.remove(); });
          return cl.innerHTML;
        };
        // Tout ce qui vient du panneau est recopié d'un coup, à chaque fois que le panneau change.
        const copier = () => {
          const c = C(); if (!c) return; numeroter();
          const e = [...c.querySelectorAll('.etat')].find(x => horsAide(x) && x.textContent.trim()) || [...c.querySelectorAll(':scope > p:not(.petit):not(.petit2)')].find(x => x.textContent.trim());
          poser(etatEl, e ? courte(e) : (o.consigne || ''));
          const l = [...c.querySelectorAll('.legende')].find(horsAide); poser(legEl, l ? l.innerHTML : ''); legEl.classList.toggle('active', !!l && l.classList.contains('active'));
          /* Le bloc (une fiche, un profil, une liste) se ferme d'une croix, pour rendre la place à la carte : il reste fermé
             tant que le panneau n'y met rien de nouveau (une autre fiche, un autre point touché le rouvrent). Une courbe du
             thème (o.tenu), redessinée à chaque geste, reste fermée jusqu'à ce qu'on la rouvre. */
          const bs = blocs.map(un).filter(x => x && x.innerHTML.trim()), htmlBloc = bs.map(x => x.outerHTML).join('');
          if (blocFerme !== null && htmlBloc !== blocFerme && !o.tenu) blocFerme = null;
          poser(blocEl, blocFerme !== null ? '' : htmlBloc);
          // Bloc rangé à la croix : la croix devient une flèche, qui le rouvre.
          if (o.tenu && blocFerme !== null) legEl.hidden = true;   // la légende ne dit que les traits de la courbe
          const range = blocFerme !== null; fermeEl.hidden = blocEl.hidden && !range; fermeEl.classList.toggle('rouvre', range); fermeEl.textContent = range ? '▴' : '×'; fermeEl.title = range ? 'Rouvrir' : 'Fermer'; fermeEl.setAttribute('aria-label', range ? 'Rouvrir le bloc' : 'Fermer ce bloc pour rendre la place à la carte');
          if (!bts) {
            // Les boutons du panneau, rangée par rangée : chaque conteneur de boutons donne une rangée, vidée de ce qui n'est pas bouton.
            const conteneurs = o.rangees ? o.rangees.map(un).filter(Boolean) : []; if (!o.rangees) c.querySelectorAll('button').forEach(b => { const par = b.parentElement; if (!horsAide(b) || par === c || conteneurs.includes(par) || !par.matches('.puces, .vignettes, .ligne') || (l && l.contains(b)) || bs.some(x => x.contains(b))) return; conteneurs.push(par); });
            poser(rangsEl, conteneurs.slice(0, 3).map(par => { const cl = par.cloneNode(true); [...cl.children].forEach(x => { if (x.tagName !== 'BUTTON' && !x.querySelector('button')) x.remove(); }); cl.removeAttribute('style'); cl.classList.remove('ligne'); cl.classList.add('p-rang'); return cl.outerHTML; }).join(''));
          } else racine.querySelectorAll('[data-b]').forEach(b => { const d = bts[+b.dataset.b];
            if (typeof d === 'string') { const sb = un(d); b.hidden = !sb; if (sb) { if (b.textContent !== sb.textContent) b.textContent = sb.textContent; const pr = sb.getAttribute('aria-pressed'); pr == null ? b.removeAttribute('aria-pressed') : b.setAttribute('aria-pressed', pr); b.disabled = sb.disabled; } }
            else { const tx = typeof d.texte === 'function' ? d.texte() : d.texte; if (b.textContent !== tx) b.textContent = tx; if (d.actif) b.setAttribute('aria-pressed', String(!!d.actif())); } });
          // Rien à régler (un thème qu'on lit seulement) : pas de socle vide au bas de l'écran.
          if (!r) { const pb = racine.querySelector('.p-bas'); pb.classList.remove('vide'); pb.classList.toggle('vide', ![...pb.children].some(x => x.offsetHeight > 4)); }
          if (r) { graduer(); const v = r.lire(), t = r.texte ? r.texte(v) : lectureDe ? lectureDe() : String(v); lecture.textContent = t; lecture.hidden = !t; bande.style.transform = `translateX(${-(v - r.min) * k}px)`; }
        };
        let gradue = null, graduer = () => { };   // le texte des graduations peut arriver après coup (une prévision lue ensuite)
        let prevu = false; const veille = new MutationObserver(() => { if (prevu) return; prevu = true; requestAnimationFrame(() => { prevu = false; if (pleinCourant === api) copier(); }); });
        if (corps) veille.observe(corps, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'class', 'hidden', 'disabled', 'style'] });
        // Un toucher sur une copie (légende, bloc, rangée de boutons) est rejoué sur l'original.
        racine.addEventListener('click', e => { const t = e.target.closest('[data-pi]'); if (!t || !racine.contains(t)) return; const c = C(), src = c && c.querySelector(`[data-pi="${t.dataset.pi}"]`); if (src && src.click) { e.preventDefault(); src.click(); } });
        /* Un profil recopié se suit du doigt comme l'original (app.suiviProfil) : le doigt est tenu par le plein écran
           lui-même, car la copie est refaite dès que la phrase du panneau change. */
        {
          const suiviDe = pi => { const c = C(), src = c && c.querySelector(`svg[data-profil][data-pi="${pi}"]`); return src && src._suivi; };
          const copieDe = pi => racine.querySelector(`svg[data-profil][data-pi="${pi}"]`);
          const sous = e => { const t = e.target.closest && e.target.closest('svg[data-profil]'); return t && racine.contains(t) && suiviDe(t.dataset.pi) ? t.dataset.pi : null; };
          let tenu = null, vole = null;
          const aller = (pi, e) => { const s = suiviDe(pi), cp = copieDe(pi); if (s && cp) s.auDoigt(cp, e); };
          racine.addEventListener('pointerdown', e => { const pi = sous(e); if (!pi) return; tenu = pi; try { racine.setPointerCapture(e.pointerId); } catch (x) { } aller(pi, e); });
          racine.addEventListener('pointermove', e => {
            if (tenu) { aller(tenu, e); return; }
            if (e.pointerType !== 'mouse') return;
            const pi = sous(e); if (pi) { vole = pi; aller(pi, e); } else if (vole) { const s = suiviDe(vole); vole = null; if (s) s.effacer(); }
          });
          const lacher = () => { tenu = null; };
          racine.addEventListener('pointerup', lacher); racine.addEventListener('pointercancel', lacher);
        }
        if (r) {
          bande.style.width = (r.max - r.min) * k + 'px';
          graduer = () => { const h = ((r.reperes && r.reperes()) || r.graduations || []).map(g => { let t = g.texte || ''; if (!t && r.ecrit) { try { t = r.ecrit(g.v) || ''; } catch (e) { t = ''; } } return `<span style="left:${(g.v - r.min) * k}px"${t ? '' : ' class="fin"'}>${t}</span>`; }).join(''); if (h !== gradue) { gradue = h; bande.innerHTML = '<div class="p-plages"></div>' + h; } };
          graduer();
          let dep = null; const fin = () => { dep = null; ruban.classList.remove('tenu'); };
          ruban.addEventListener('pointerdown', e => { e.preventDefault(); try { ruban.setPointerCapture(e.pointerId); } catch (x) { } dep = { x: e.clientX, v: r.lire() }; ruban.classList.add('tenu'); });
          ruban.addEventListener('pointermove', e => { if (!dep) return; const v = Math.max(r.min, Math.min(r.max, +(Math.round((dep.v - (e.clientX - dep.x) / k) / r.pas) * r.pas).toFixed(4))); if (v !== r.lire()) { r.ecrire(v); api.maj(); } });
          ruban.addEventListener('pointerup', fin); ruban.addEventListener('pointercancel', fin);
        }
        /* La croix du bloc : le thème peut d'abord désélectionner ce qui est montré (o.fermerBloc, qui renvoie vrai s'il a
           retiré quelque chose : la fiche part, la sélection sur la carte aussi) ; sinon le bloc est simplement rangé. */
        fermeEl.onclick = () => {
          if (blocFerme !== null) { blocFerme = null; rouvert = true; api.maj(); return; }
          let fait = false; try { fait = !!(o.fermerBloc && o.fermerBloc()); } catch (e) { console.error(e); }
          if (!fait) { const bs = blocs.map(un).filter(x => x && x.innerHTML.trim()); blocFerme = bs.map(x => x.outerHTML).join(''); }
          app.sansBulle(); api.maj();
        };
        /* Téléphone couché : la courbe d'un thème (o.tenu) montait sur les chiffres du haut. Quand les deux blocs se touchent, elle
           se range d'elle-même ; la flèche la rouvre, et elle reste alors ouverte. */
        const degager = () => { if (!o.tenu || rouvert || blocFerme !== null || blocEl.hidden || !racine.isConnected) return; const a = racine.querySelector('.p-tete').getBoundingClientRect(), b = racine.querySelector('.p-bas').getBoundingClientRect(); if (a.bottom > b.top && a.right > b.left && b.right > a.left) { blocFerme = ' '; api.maj(); } };
        if (o.tenu) { const veille = new ResizeObserver(() => { if (racine.isConnected) degager(); else veille.disconnect(); }); for (const x of racine.querySelectorAll('.p-tete, .p-bas')) veille.observe(x); }
        const date = racine.querySelector('.p-date'); if (date) date.onchange = () => { if (date.value) { o.date.ecrire(date.value); api.maj(); } };
        racine.querySelectorAll('[data-b]').forEach(b => { b.onclick = () => { const d = bts[+b.dataset.b]; if (typeof d === 'string') { const sb = un(d); if (sb) sb.click(); } else d.action(); api.maj(); }; });
        const touche = e => { if (e.key === 'Escape') { e.stopPropagation(); api.fermer(); } };
        window.addEventListener('keydown', touche, true);
        const api = {
          maj() {
            if (r && r.plages) bande.querySelector('.p-plages').innerHTML = r.plages().map(pl => `<i style="left:${(pl[0] - r.min) * k}px;width:${(pl[1] - pl[0]) * k}px"></i>`).join('');
            if (date) date.value = o.date.lire();
            copier();
            // Une rangée qui défile s'ouvre sur ce qui est choisi (l'espèce du moment, le mois), pas sur son début.
            requestAnimationFrame(() => racine.querySelectorAll('.p-rang > [aria-pressed="true"]').forEach(b => { const l = b.parentElement; if (l.scrollWidth > l.clientWidth + 4) l.scrollLeft = b.offsetLeft - l.offsetLeft - (l.clientWidth - b.offsetWidth) / 2; }));
          },
          // suite = true : un autre plein écran prend la place aussitôt (le thème a refait son panneau), l'interface reste rangée.
          fermer(suite) {
            if (pleinCourant !== api) return; pleinCourant = null;
            veille.disconnect(); window.removeEventListener('keydown', touche, true); racine.remove();
            if (suite === true) return;
            document.body.classList.remove('pleintheme'); if (!pleinEtaitLibre) libre(false);
          }
        };
        // ☰ rend le panneau complet : le thème y reste jusqu'à ce qu'on en choisisse un autre (ou « Plein écran »).
        app.enTete(racine.querySelector('.p-entete'), () => { auPanneau = app.active; api.fermer(); });
        pleinCourant = api; api.maj();
        return api;
      },
      /* Légende interactive : chaque niveau se masque ou se rétablit d'un toucher. items = [{ cle, couleur, texte }].
         Renvoie l'ensemble des clés masquées ; surChange est appelé à chaque bascule. */
      legende(c, items, surChange, masques) {
        masques = masques || new Set(); const div = c.querySelector('.legende');
        div.classList.add('active');
        div.innerHTML = items.map(it => `<span data-c="${propre(it.cle)}" role="button" class="${masques.has(String(it.cle)) ? 'off' : ''}"><i style="background:${it.couleur}"></i>${propre(it.texte)}</span>`).join('');
        div.onclick = e => { const s = e.target.closest('span[data-c]'); if (!s) return; const k = s.dataset.c; masques.has(k) ? masques.delete(k) : masques.add(k); s.classList.toggle('off', masques.has(k)); surChange(masques); };
        return masques;
      },
      /* Bulle au point touché : un repère sur la carte et une courte réponse, là où l'on a posé le doigt. « Voir la rue ici »
         n'y figure que sur demande (opts.rue) : seulement quand on touche la carte sans thème ouvert, là où rien d'autre ne
         répond ; les bulles des thèmes restent à leur sujet. */
      bulle(ll, html, opts) {
        if (bulleCarte) bulleCarte.remove();
        bulleCarte = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'bulle', maxWidth: '230px', offset: 10 }).setLngLat(ll).setHTML(html + (cfg.rue === false || !(opts && opts.rue) ? '' : '<p class="rue"><button class="b-rue">Voir la rue ici</button></p>')).addTo(map);
        const bRue = bulleCarte.getElement().querySelector('.b-rue'); if (bRue) bRue.onclick = e => { e.stopPropagation(); voirRue(ll, bRue.parentNode); };
        // Un toucher sur la bulle la ferme (et retire son repère) : on retrouve la carte sans avoir à toucher ailleurs.
        bulleCarte.getElement().addEventListener('click', e => { if (!e.target.closest('a, button')) app.sansBulle(); });
        const d = { type: 'Feature', geometry: { type: 'Point', coordinates: [ll.lng, ll.lat] } };
        if (opts && opts.sansRepere) { if (map.getLayer('pointbulle')) { map.removeLayer('pointbulle'); map.removeSource('pointbulle'); } }
        else if (map.getSource('pointbulle')) map.getSource('pointbulle').setData(d);
        else { map.addSource('pointbulle', { type: 'geojson', data: d }); map.addLayer({ id: 'pointbulle', type: 'circle', source: 'pointbulle', paint: { 'circle-radius': 6, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }); }
        return bulleCarte.getElement();   // pour qu'un thème branche les boutons qu'il a mis dans la bulle
      },
      /* Profil lié à la carte : le doigt (ou la souris) promené sur un profil pose un repère sur le tracé, à l'endroit
         correspondant, et un trait sur le profil. svg : le profil du panneau ; o = { x0, x1 : abscisses du départ et de
         l'arrivée dans le repère du dessin, total : longueur du tracé, y : [haut, bas] du trait, lacher(s) : au doigt levé,
         ici(s) : ce qu'il y a à la distance s, { p: [lon, lat], texte } }, phrase : l'élément qui porte le texte.
         Au doigt, le repère reste posé quand on lâche ; à la souris, il s'efface en quittant le profil.
         Renvoie { montrer(s, sansCadrer), effacer() } : le thème s'en sert pour le sens inverse (un point du tracé touché sur
         la carte) et pour le survol, qui tient lui-même la caméra (sansCadrer). */
      suiviProfil(svg, o) {
        if (!svg) return null;
        if (suiviCourant && suiviCourant.svg !== svg) app.repereProfil(null);
        const vb = svg.viewBox.baseVal, y = o.y || [0, vb.height];
        let trait = svg.querySelector('.curseur');
        if (!trait) { trait = document.createElementNS('http://www.w3.org/2000/svg', 'line'); trait.setAttribute('class', 'curseur'); svg.append(trait); }
        for (const [k, v] of [['y1', y[0]], ['y2', y[1]], ['stroke', 'currentColor'], ['stroke-width', 1.2], ['vector-effect', 'non-scaling-stroke'], ['pointer-events', 'none'], ['opacity', 0]]) trait.setAttribute(k, v);
        svg.dataset.profil = '1';
        let repos = null;
        const tracer = (el, x, voir) => { const t = el && el.querySelector('.curseur'); if (!t) return; if (voir) { t.setAttribute('x1', x); t.setAttribute('x2', x); } t.setAttribute('opacity', voir ? 0.85 : 0); };
        const copie = () => svg.dataset.pi ? document.querySelector(`.pilote.plein svg[data-profil][data-pi="${svg.dataset.pi}"]`) : null;
        const api = {
          svg,
          montrer(s, sansCadrer) {
            if (!svg.isConnected) return;
            s = Math.max(0, Math.min(o.total, s)); const r = o.ici(s); if (!r) return;
            const x = (o.x0 + (o.x1 - o.x0) * (o.total ? s / o.total : 0)).toFixed(1);
            tracer(svg, x, true); tracer(copie(), x, true);
            if (o.phrase && r.texte != null) { if (repos === null) repos = o.phrase.innerHTML; o.phrase.innerHTML = r.texte; }
            app.repereProfil(r.p, sansCadrer); api.actif = true; api.dernier = s;
          },
          effacer() {
            if (!api.actif) return; api.actif = false;
            tracer(svg, 0, false); tracer(copie(), 0, false);
            if (o.phrase && repos !== null && o.phrase.isConnected) o.phrase.innerHTML = repos; repos = null;
            if (suiviCourant === api) app.repereProfil(null);
          },
          // Le doigt sur le dessin (l'original ou sa copie du plein écran) : son abscisse donne la distance le long du tracé.
          auDoigt(el, e) {
            if (app.survol.enCours) return;
            const b = el.getBoundingClientRect(), w = el.viewBox.baseVal.width, x = (e.clientX - b.left) / b.width * w;
            suiviCourant = api; api.montrer(Math.max(0, Math.min(1, (x - o.x0) / (o.x1 - o.x0))) * o.total);
          }
        };
        svg._suivi = api; suiviCourant = api;
        svg.addEventListener('pointerdown', e => api.auDoigt(svg, e));
        svg.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) api.auDoigt(svg, e); });
        svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !app.survol.enCours) api.effacer(); });
        // Au lâcher (ou au clic) : le thème peut répondre pour ce point (o.lacher).
        if (o.lacher) svg.addEventListener('pointerup', () => { if (api.actif && api.dernier != null) o.lacher(api.dernier); });
        return api;
      },
      /* Le repère du profil sur la carte (null pour l'ôter). Hors de la partie visible de la carte, la vue s'y recentre. */
      repereProfil(p, sansCadrer) {
        const d = { type: 'FeatureCollection', features: p ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p[0], p[1]] } }] : [] };
        if (map.getSource('repereprofil')) map.getSource('repereprofil').setData(d);
        else if (p) {
          map.addSource('repereprofil', { type: 'geojson', data: d });
          map.addLayer({ id: 'repereprofil-halo', type: 'circle', source: 'repereprofil', paint: { 'circle-radius': 13, 'circle-color': '#ffffff', 'circle-opacity': 0.45, 'circle-stroke-color': '#10192a', 'circle-stroke-width': 1, 'circle-stroke-opacity': 0.5 } });
          map.addLayer({ id: 'repereprofil', type: 'circle', source: 'repereprofil', paint: { 'circle-radius': 6.5, 'circle-color': '#b8963e', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
        }
        if (!p) return;
        if (map.getLayer('repereprofil')) { map.moveLayer('repereprofil-halo'); map.moveLayer('repereprofil'); }
        if (sansCadrer) return;
        // La partie de la carte que rien ne couvre : sous l'en-tête, au-dessus du panneau ou des commandes du plein écran.
        const bandeau = document.querySelector('.bandeautrace:not([hidden])'), bas = bandeau || document.querySelector('.itin.dock') || document.querySelector('.pilote.plein .p-bas'), tete = document.querySelector('.pilote.plein .p-tete'), cv = map.getCanvas().getBoundingClientRect();
        const z = app.marges({ top: (tete ? tete.getBoundingClientRect().bottom - cv.top : 80) + 16, bottom: (bas ? cv.bottom - bas.getBoundingClientRect().top : reponse.offsetHeight ? Math.max(0, cv.bottom - reponse.getBoundingClientRect().top) : 0) + 16, left: 24, right: 24 });
        const pt = map.project([p[0], p[1]]);
        if (pt.x < z.left || pt.x > cv.width - z.right || pt.y < z.top || pt.y > cv.height - z.bottom) map.easeTo({ center: [p[0], p[1]], offset: [(z.left - z.right) / 2, (z.top - z.bottom) / 2], duration: 350 });
      },
      sansBulle() { if (bulleCarte) { bulleCarte.remove(); bulleCarte = null; } if (map.getLayer('pointbulle')) { map.removeLayer('pointbulle'); map.removeSource('pointbulle'); } },
      questions: [], active: null, lieuxPropres: [],   // lieuxPropres : fonctions qui rendent les endroits de la carte, pour la recherche (socle/recherche.js)
      masquer() { appliquerMasque(); },
      /* Un thème seul a sa puce. Les thèmes d'une même famille (q.famille) partagent une puce : elle ouvre le dernier
         thème consulté de la famille, et une rangée de sous-thèmes permet de passer de l'un à l'autre. */
      question(q) {
        app.questions.push(q); if (q.lieux) app.lieuxPropres.push(() => q.lieux(app));   // les endroits d'un thème se trouvent par la recherche
        if (themeVoulu && (q.cle === themeVoulu || (q.theme || q.libelle) === themeVoulu || ANCIENS[themeVoulu] === q.theme)) { themeVoulu = null; setTimeout(() => { if (!app.active) { if (!document.body.classList.contains('ecran')) libre(false); app.choisir(q); } }, 900); }
        if (!q.famille) {
          const b = el('button', { 'aria-pressed': 'false', title: q.libelle }, propre(q.theme || q.libelle));   // la puce porte le thème, la réponse porte la question
          q.bouton = b; ranger(b, q.theme); b.onclick = () => app.choisir(app.active === q ? null : q); return;
        }
        let f = familles.get(q.famille);
        if (!f) {
          f = { membres: [], dernier: null, bouton: el('button', { 'aria-pressed': 'false' }, propre(q.famille)) };
          familles.set(q.famille, f); ranger(f.bouton, q.famille);
          f.bouton.onclick = () => app.choisir(app.active && app.active.famille === q.famille ? null : (f.dernier || f.membres[0]));
        }
        f.membres.push(q); q.bouton = f.bouton;
      },
      async choisir(q) {
        if (pleinCourant) pleinCourant.fermer();
        auPanneau = null;
        if (masque) { masque = false; appliquerMasque(); }   // avant la fermeture : le thème éteint ensuite lui-même ses calques
        if (app.active) { const a = app.active; a.bouton.setAttribute('aria-pressed', 'false'); app.active = null; try { a.fermer && a.fermer(app); } catch (e) { console.error(e); } }
        reponse.hidden = true; reponse.innerHTML = ''; app.occupe(false); app.sansBulle(); suiviCourant = null; app.repereProfil(null);
        sous.hidden = true; sous.innerHTML = '';
        if (document.body.classList.contains('couche')) setTimeout(() => caler(true), 60);   // la colonne s'ouvre ou se ferme : le centre de la carte suit
        if (!q) { choixFaits.forEach(f => f(null)); return; }
        app.active = q; q.bouton.setAttribute('aria-pressed', 'true'); q.bouton.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
        choixFaits.forEach(f => f(q));
        const f = q.famille && familles.get(q.famille);
        if (f) {
          f.dernier = q;
          if (f.membres.length > 1) {
            sous.hidden = false;
            f.membres.forEach(m => { const b = el('button', { 'aria-pressed': String(m === q), title: m.libelle }, propre(m.theme || m.libelle)); b.onclick = () => { if (app.active !== m) app.choisir(m); }; sous.append(b); });
          }
        }
        try { await q.ouvrir(app); } catch (e) { console.error(e); app.occupe(false); app.repondre(q.libelle, `<p>Impossible de répondre pour l'instant : ${propre(e.message || e)}.</p><p class="petit">Vérifie la connexion, puis touche de nouveau la question.</p>`); }
      },
      // fn(q) à chaque changement de thème (q : le thème ouvert, ou null quand on le ferme).
      auChoix(fn) { choixFaits.push(fn); },
      // Relance fn (après un court délai) à chaque fin de déplacement tant que la question q est active.
      suivre(q, fn) {
        let t = null; const h = () => { clearTimeout(t); t = setTimeout(() => { if (app.active === q) fn(); }, 350); };
        map.on('moveend', h); q._suivi = h; const f0 = q.fermer;
        if (!q._enveloppe) { q._enveloppe = true; q.fermer = a => { map.off('moveend', q._suivi); clearTimeout(t); f0 && f0(a); }; }
      }
    };
    // Couches du fond de carte, relevées une fois : tout ce qui s'y ajoute ensuite appartient à un thème.
    const couchesFond = new Set(map.getStyle().layers.map(l => l.id).concat(['maposition']));
    const choixFaits = [() => veillerArbres()];
    let masque = false, bulleCarte = null, suiviCourant = null, pleinCourant = null, pleinEtaitLibre = false, numeroPi = 0, auPanneau = null;
    /* « Calque » éteint ce que le thème a posé, puis ne rallume que ce qui était allumé : un calque gardé éteint par la
       carte (les forêts hors du thème Forêt, par exemple) ne doit pas apparaître au retour. */
    const eteints = new Set();
    function appliquerMasque() {
      for (const l of map.getStyle().layers) {
        if (couchesFond.has(l.id)) continue;
        if (masque) { if (map.getLayoutProperty(l.id, 'visibility') !== 'none') { eteints.add(l.id); map.setLayoutProperty(l.id, 'visibility', 'none'); } }
        else if (eteints.has(l.id)) map.setLayoutProperty(l.id, 'visibility', 'visible');
      }
      if (!masque) eteints.clear();
    }
    map.on('sourcedata', () => { if (masque) appliquerMasque(); });
    let avale = 0;   // un appui long ne compte pas comme un toucher de la carte
    // Sans thème qui prenne le toucher, un toucher ouvre une petite bulle (« Voir la rue ici ») ; un second la referme.
    /* Ce qui reste dessiné d'un thème fermé (les refuges gardés, par exemple) peut répondre au toucher avant le thème
       ouvert : app.surToucher(f), où f(ll) rend true s'il a répondu. */
    const avantToucher = [];
    app.surToucher = f => avantToucher.push(f);
    // Le relief arrive parfois après la bulle : elle se recale sur son point une fois la carte posée.
    map.on('idle', () => { if (bulleCarte) bulleCarte.setLngLat(bulleCarte.getLngLat()); });
    map.on('click', e => { if (Date.now() < avale) return; if (avantToucher.some(f => { try { return f(e.lngLat); } catch (x) { return false; } })) return; if (app.active && app.active.toucher) app.active.toucher(app, e.lngLat); else if (bulleCarte) app.sansBulle(); else bullePoint(e.lngLat); });

    /* Bulle d'un point touché sans thème ouvert. Elle dit ce que le fond affiché laisse attendre, sans plus :
         toujours    le lieu (le lieu-dit ou le sommet le plus proche, sinon l'adresse, sinon la commune) et l'altitude ;
                     la pente et l'orientation du versant quand le terrain penche (5° et plus) ;
         selon le fond  la carte ancienne : son époque ; « Pentes » : la pente mise en avant ;
         selon la carte  ce que la carte sait du point (app.point(ll), ou cfg.point, rend une ligne : la mer sur l'estran) ;
         « Voir la rue »  seulement s'il y a une rue (adresse à moins de 60 m) ou une photo Panoramax à moins de 60 m.
       Altitude, pente et orientation : altimétrie de l'IGN (RGE ALTI), cinq points à 15 m les uns des autres. Le lieu :
       géocodage inverse de l'IGN. Tout est lu à la demande, et ce qui ne répond pas est simplement omis. */
    app.bullePoint = ll => bullePoint(ll);   // pour un thème qui n'a rien sous le doigt et veut rendre la bulle du fond
    const BOUSSOLE = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
    let lecteurGeol = null; const geologie = async () => { if (!window.Socle.geologie) await charger('geologie.js'); return lecteurGeol || (lecteurGeol = window.Socle.geologie(app)); };
    // Sa légende : tant que ce fond est choisi et qu'aucun thème n'occupe l'écran.
    const majGeologie = () => { if (fond === 'geologie') geologie().then(g => g.montrer(fond === 'geologie')).catch(e => console.warn('Géologie', e)); else if (lecteurGeol) lecteurGeol.montrer(false); };
    surFond.push(majGeologie); app.auChoix(majGeologie);
    let tourPoint = 0;
    async function bullePoint(ll) {
      const moi = ++tourPoint, th = app.active, geo = 'https://data.geopf.fr/geocodage/reverse?lon=' + ll.lng.toFixed(6) + '&lat=' + ll.lat.toFixed(6);
      app.bulle(ll, '<span class="fort">Ce point</span><small>Lecture du lieu…</small>');
      const d = 15 / 111320, dl = d / Math.cos(ll.lat * RAD), pts = [[0, 0], [dl, 0], [-dl, 0], [0, d], [0, -d]].map(([x, y]) => [ll.lng + x, ll.lat + y]);
      const lire = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
      const [adr, poi, alt] = await Promise.all([lire(geo + '&index=address&limit=1'), lire(geo + '&index=poi&limit=3'),
        lire(`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${pts.map(p => p[0].toFixed(6)).join('|')}&lat=${pts.map(p => p[1].toFixed(6)).join('|')}&resource=ign_rge_alti_wld&zonly=true`)]);
      if (moi !== tourPoint || app.active !== th) return;
      const a = adr && adr.features && adr.features[0] && adr.features[0].properties;
      // Un lieu-dit, un sommet, un col à moins de 300 m nomme mieux le point qu'une adresse ; une commune, en dernier recours.
      const lieux = ((poi && poi.features) || []).map(f => f.properties).filter(p => p && p.toponym), proche = lieux.find(p => p.distance <= 300 && !(p.category || []).includes('commune'));
      const commune = (a && a.distance <= 2000 && a.city) || (lieux[0] && [].concat(lieux[0].city)[0]) || '';
      const titre = proche ? proche.toponym : a && a.distance <= 80 ? a.label : commune || 'Ce point';
      const lignes = [];
      if (proche && commune && proche.toponym !== commune) lignes.push(propre(commune));
      const z = alt && alt.elevations, ok = v => typeof v === 'number' && v > -500;
      if (z && ok(z[0]) && Math.abs(z[0]) > 0.05) {   // 0 tout rond : la mer, que le relevé ne couvre pas
        let txt = `altitude ${Math.round(z[0]).toLocaleString('fr-FR')} m`;
        if (z.slice(1).every(ok)) {
          const gx = (z[1] - z[2]) / 30, gy = (z[3] - z[4]) / 30, pente = Math.atan(Math.hypot(gx, gy)) / RAD;
          if (pente >= 5) txt += ` · pente ${Math.round(pente)}°, versant ${BOUSSOLE[Math.round(((Math.atan2(-gx, -gy) / RAD) + 360) % 360 / 45) % 8]}`;
          if (fond === 'pentes') txt = txt.replace(/pente (\d+)°/, '<b>pente $1°</b>') + (pente >= 30 ? ' · au-dessus de 30° : terrain d\'avalanche' : '');
        }
        lignes.push(txt);
      }
      if (FONDS[fond] && FONDS[fond].ancien) lignes.push(propre(FONDS[fond].nom + ' : ' + FONDS[fond].note));
      // Sur la carte géologique, l'époque lue dans l'image (socle/geologie.js).
      if (fond === 'geologie') { try { const l = await (await geologie()).point(ll); if (moi !== tourPoint || app.active !== th) return; if (l) lignes.unshift(l); } catch (e) { console.warn('Géologie', e); } }
      const pointCarte = app.point || cfg.point;
      // La carte peut rendre une ligne, ou { ligne, altitude } : sur l'estran, l'altitude du relevé de la carte remplace celle du service.
      if (pointCarte) { try { const l = await pointCarte(ll); if (moi !== tourPoint || app.active !== th) return; if (l && typeof l === 'object') { if (l.altitude != null) { const i = lignes.findIndex(x => x.startsWith('altitude')); if (i >= 0) lignes.splice(i, 1, l.altitude); else lignes.push(l.altitude); } if (l.ligne) lignes.push(l.ligne); } else if (l) lignes.push(l); } catch (e) { /* la carte ne sait rien de ce point */ } }
      // « Voir la rue » : une rue à moins de 60 m, sinon une photo Panoramax à moins de 60 m.
      let rue = cfg.rue !== false && !!(a && a.distance <= 60);
      if (cfg.rue !== false && !rue) {
        const dLat = 60 / 111200, dLon = dLat / Math.cos(ll.lat * RAD);
        const p = await lire(`https://api.panoramax.xyz/api/search?bbox=${ll.lng - dLon},${ll.lat - dLat},${ll.lng + dLon},${ll.lat + dLat}&limit=1`);
        if (moi !== tourPoint || app.active !== th) return;
        rue = !!(p && p.features && p.features.length);
      }
      app.bulle(ll, `<span class="fort">${propre(titre)}</span>${lignes.map(l => `<small>${l}</small>`).join('')}`, { rue });
    }

    /* « Voir la rue ici » : la photo de rue Panoramax (base ouverte, soutenue par l'IGN) la plus proche à moins de 100 m,
       avec sa date et un lien vers sa visionneuse ; et toujours un lien Google Street View, qui ouvre la vue de rue la plus
       proche s'il y en a une (Google ne dit pas, sans clé d'API, s'il en a une avant qu'on l'ouvre). */
    /* Clés publiques du site (socle/cles.json) : écrites au déploiement depuis les secrets du dépôt (pages.yml), jamais
       dans le dépôt. La clé Google est bornée à l'adresse du site et à la seule Maps Embed API : elle se lit dans la
       page, c'est la restriction qui la protège. Sans le fichier (en local), Street View s'ouvre à part, chez Google. */
    let cles = null;
    const lireCles = async () => cles || (cles = await fetch(new URL('cles.json', SOCLE_ICI).href).then(r => r.ok ? r.json() : {}).catch(() => ({})));
    async function voirRue(ll, ou) {
      const g = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}`, lienG = `<a href="${g}" target="_blank" rel="noopener" class="ouvrir-google">Street View (Google)</a>`;
      // Avec la clé, Street View s'ouvre dans la même fenêtre que Panoramax, sur la vue la plus proche du point.
      const cleG = (await lireCles()).googleMaps, brancherG = () => { if (!cleG) return; ou.querySelectorAll('.ouvrir-google').forEach(a => { a.onclick = e => { e.preventDefault(); e.stopPropagation(); fenetreRue(`https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(cleG)}&location=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}&fov=90&language=fr`, 'Street View (Google)', g); }; }); };
      ou.innerHTML = '<small>Recherche d\'une photo de rue…</small>';
      const dLat = 100 / 111200, dLon = dLat / Math.cos(ll.lat * RAD);
      let f = null;
      try {
        const r = await fetch(`https://api.panoramax.xyz/api/search?bbox=${ll.lng - dLon},${ll.lat - dLat},${ll.lng + dLon},${ll.lat + dLat}&limit=40`);
        const l = (await r.json()).features || [];
        for (const x of l) { x._d = distKm(x.geometry.coordinates, [ll.lng, ll.lat]); if (!f || x._d < f._d) f = x; }
      } catch (err) { f = null; }
      if (!f) { ou.innerHTML = `<small>Pas de photo Panoramax à moins de 100 m.</small>${lienG}`; brancherG(); return; }
      const [lo, la] = f.geometry.coordinates, quand = f.properties.datetime ? new Date(f.properties.datetime).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
      const vue = `https://api.panoramax.xyz/?focus=pic&map=19/${la.toFixed(6)}/${lo.toFixed(6)}&pic=${f.id}`;
      ou.innerHTML = `<a href="${vue}" target="_blank" rel="noopener" class="ouvrir-pano"><img src="${f.assets.thumb.href}" alt="Photo de rue" style="display:block;width:100%;border-radius:6px;margin:4px 0"></a>`
        + `<small>Panoramax${quand ? ', ' + quand : ''}, à ${Math.round(f._d * 1000)} m</small><a href="${vue}" target="_blank" rel="noopener" class="ouvrir-pano">Ouvrir la photo</a> · ${lienG}`;
      // La photo s'ouvre dans une fenêtre posée sur la carte (la visionneuse de Panoramax, qui accepte d'être intégrée) :
      // on se promène dans la rue sans quitter la carte.
      ou.querySelectorAll('.ouvrir-pano').forEach(a => { a.onclick = e => { e.preventDefault(); e.stopPropagation(); fenetreRue(vue, 'Panoramax' + (quand ? ', ' + quand : '')); }; });
      brancherG();
    }
    function fenetreRue(url, titre, aPart) {
      const fond = el('div', { class: 'fenetre-rue' }, `<div class="fr-boite"><div class="fr-tete"><b>${propre(titre)}</b><a href="${aPart || url}" target="_blank" rel="noopener">Ouvrir à part ↗</a><button class="fr-x" aria-label="Fermer la photo">×</button></div><iframe src="${url}" title="${propre(titre)}" allow="fullscreen; accelerometer; gyroscope" loading="lazy"></iframe></div>`);
      const fermer = () => { fond.remove(); document.removeEventListener('keydown', touche); };
      const touche = e => { if (e.key === 'Escape') fermer(); };
      fond.querySelector('.fr-x').onclick = fermer; fond.onclick = e => { if (e.target === fond) fermer(); };
      document.addEventListener('keydown', touche); document.body.append(fond);
    }

    /* Carte libre : un appui long sur la carte range le titre, les boutons et le panneau, pour ne garder que la carte,
       le bouton des fonds et un petit repère ; un nouvel appui long, ou un toucher du repère, fait tout revenir. */
    function libre(oui) {
      document.body.classList.toggle('libre', oui); bRepere.hidden = !oui; listeFonds.hidden = true; caler(true);
      if (oui && !garde.lire('cartes.librevu', false)) { garde.ecrire('cartes.librevu', true); app.occupe(true, (bureau() ? 'Carte seule : touche Échap, ou ☰, pour retrouver les boutons' : 'Carte libre : appui long, ou ☰, pour retrouver les boutons')); setTimeout(() => app.occupe(false), 3200); }
    }
    bRepere.onclick = () => libre(false);
    {
      const zone = map.getCanvasContainer(); let minuterie = null, depart = null;
      const annuler = () => { clearTimeout(minuterie); minuterie = null; };
      // Tenir un repère pour le déplacer, ou régler un thème en plein écran (la carte y est déjà rangée), n'est pas demander la carte libre.
      const debut = (x, y, doigts, sur) => { annuler(); if (doigts > 1 || document.body.classList.contains('pleintheme') || (sur && sur.closest && sur.closest('.maplibregl-marker'))) return; depart = [x, y]; minuterie = setTimeout(() => { minuterie = null; avale = Date.now() + 900; libre(!document.body.classList.contains('libre')); }, 650); };
      const bouge = (x, y) => { if (minuterie && Math.hypot(x - depart[0], y - depart[1]) > 9) annuler(); };
      zone.addEventListener('touchstart', e => debut(e.touches[0].clientX, e.touches[0].clientY, e.touches.length, e.target), { passive: true });
      zone.addEventListener('touchmove', e => bouge(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
      zone.addEventListener('touchend', annuler); zone.addEventListener('touchcancel', annuler);
      zone.addEventListener('mousedown', e => { if (e.button === 0 && !bureau()) debut(e.clientX, e.clientY, 1, e.target); });   // à la souris, sur ordinateur : la touche L ou le menu
      zone.addEventListener('mousemove', e => bouge(e.clientX, e.clientY)); zone.addEventListener('mouseup', annuler);
      zone.addEventListener('contextmenu', e => e.preventDefault());
      map.on('movestart', annuler);
    }

    /* Grand écran : la carte pour elle-même, sur un écran qu'on regarde de loin (salon, réunion, second écran). Il reste
       le titre, et pour le thème ouvert sa question, sa phrase de réponse et sa légende, en grand ; ni boutons ni réglages.
       Bouger la souris fait paraître trois commandes (thème suivant, rotation lente, quitter). Touche F, bouton des
       outils ou menu ; l'adresse suivie de ?ecran ouvre directement ainsi (sans le plein écran, que le navigateur
       n'accorde qu'à un geste). */
    const barreEcran = el('div', { class: 'barreecran', hidden: '' }, '<button class="th">Thème suivant</button><button class="rot" aria-pressed="false">Tourner</button><button class="fin">Quitter</button>');
    document.body.append(barreEcran);
    let tourne = false, pleinDemande = false, tBarre = null;
    const enEcran = () => document.body.classList.contains('ecran');
    const reveler = () => { document.body.classList.add('ecranactif'); clearTimeout(tBarre); tBarre = setTimeout(() => document.body.classList.remove('ecranactif'), 3000); };
    // Rotation lente autour du centre : un tiers de tour en deux minutes, enchaîné ; le moindre geste sur la carte l'arrête.
    const pas = () => { if (tourne) map.easeTo({ bearing: map.getBearing() + 120, duration: 120000, easing: t => t }, { tour: true }); };
    function tourner(oui) { tourne = oui; barreEcran.querySelector('.rot').setAttribute('aria-pressed', oui); if (oui) pas(); else map.stop(); }
    // À chaque fin de mouvement (un tiers de tour achevé, ou un cadrage demandé par un thème), la rotation reprend.
    map.on('moveend', () => { if (tourne) setTimeout(() => { if (tourne && !map.isMoving()) pas(); }, 60); });
    for (const ev of ['mousedown', 'touchstart', 'wheel']) map.getCanvasContainer().addEventListener(ev, () => { if (tourne) tourner(false); }, { passive: true });
    const themeSuivant = () => { const l = app.questions; if (l.length) app.choisir(l[(l.indexOf(app.active) + 1) % l.length]); };
    function ecran(oui, plein) {
      if (oui === enEcran()) return;
      document.body.classList.toggle('ecran', oui); barreEcran.hidden = !oui; menu.hidden = true; listeFonds.hidden = true;
      if (oui) {
        document.body.classList.remove('libre'); bRepere.hidden = true; reveler();
        const racine = document.documentElement;
        if (plein !== false && racine.requestFullscreen && !document.fullscreenElement) { pleinDemande = true; racine.requestFullscreen().catch(() => { pleinDemande = false; }); }
      } else {
        if (tourne) tourner(false); document.body.classList.remove('ecranactif');
        if (document.fullscreenElement && pleinDemande) document.exitFullscreen().catch(() => { });
        pleinDemande = false;
      }
      caler(true);
    }
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && enEcran() && pleinDemande) ecran(false); });
    document.addEventListener('mousemove', () => { if (enEcran()) reveler(); });
    document.addEventListener('touchstart', () => { if (enEcran()) reveler(); }, { passive: true });
    barreEcran.querySelector('.th').onclick = themeSuivant;
    barreEcran.querySelector('.rot').onclick = () => tourner(!tourne);
    barreEcran.querySelector('.fin').onclick = () => ecran(false);
    bEcran.onclick = () => ecran(true);
    /* Clavier : Échap referme ce qui est ouvert (menu, liste des fonds, grand écran, carte seule) ; F grand écran ;
       L carte seule ; / recherche ; en grand écran, T thème suivant et R rotation. Les flèches, + et − restent à la carte. */
    document.addEventListener('keydown', e => {
      if (e.target.closest && e.target.closest('input, select, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') { if (!menu.hidden) menu.hidden = true; else if (!listeFonds.hidden) listeFonds.hidden = true; else if (enEcran()) ecran(false); else if (document.body.classList.contains('libre')) libre(false); }
      else if (k === 'f') ecran(!enEcran());
      else if (enEcran()) { if (k === 't') themeSuivant(); else if (k === 'r') tourner(!tourne); }
      else if (k === 'l') libre(!document.body.classList.contains('libre'));
      else if (k === '/') { e.preventDefault(); ouvrirRecherche(); }
    });
    /* D'un appareil à l'autre : l'adresse d'une vue porte le cadrage (centre, zoom, inclinaison, cap), le fond et le thème
       ouvert. Sur ordinateur, un code à scanner l'envoie au téléphone ; sur téléphone, la feuille de partage l'envoie où l'on veut. */
    const lienVue = () => { const u = new URL(location.href); u.search = ''; if (entree && entree.active) u.searchParams.set('activite', entree.active.id); if (app.active) u.searchParams.set('theme', app.active.cle || app.active.theme || app.active.libelle); u.searchParams.set('fond', fond); return u.toString(); };
    // adresse, titre, quoi : un thème peut envoyer la sienne (un itinéraire : socle/trace.js) ; sans elle, la vue en cours.
    async function partager(adresse, titre, quoi) {
      const autre = typeof adresse === 'string', url = autre ? adresse : lienVue();
      if (!bureau() && navigator.share) { try { await navigator.share({ title: autre ? titre : cfg.titre, url }); } catch (e) { /* partage annulé */ } return; }
      menu.hidden = false;
      menu.innerHTML = `<div><h3>${autre ? propre(quoi) : 'Cette vue'} sur le téléphone</h3><p class="sources">Vise ce code avec l'appareil photo du téléphone : ${autre ? 'la carte s\'y ouvre avec le même trajet' : `la carte s'y ouvre au même endroit, sur le même fond${app.active ? ' et le même thème' : ''}`}.</p>
        <div class="qr"></div><div class="rech"><input type="text" class="lien" readonly value="${propre(url)}"><button class="copier">Copier</button></div>
        <p style="text-align:right;margin:10px 0 0"><button class="retour">Retour</button> <button class="fermer">Fermer</button></p></div>`;
      menu.querySelector('.retour').onclick = dessinerMenu; menu.querySelector('.fermer').onclick = () => { menu.hidden = true; };
      menu.querySelector('.copier').onclick = async e => { try { await navigator.clipboard.writeText(url); e.target.textContent = 'Copié'; } catch (err) { menu.querySelector('.lien').select(); } };
      try {
        if (!window.qrcode) await charger('https://unpkg.com/qrcode-generator@1.4.4/qrcode.js');
        const q = window.qrcode(0, 'M'); q.addData(url); q.make();
        const boite = menu.querySelector('.qr'); if (boite) boite.innerHTML = q.createSvgTag({ cellSize: 4, margin: 3, scalable: true });
      } catch (e) { const boite = menu.querySelector('.qr'); if (boite) boite.innerHTML = '<p class="sources">Le code ne se dessine pas pour l\'instant : copie le lien.</p>'; }
    }

    app.partager = partager; app.lienVue = lienVue;

    // Fenêtre « Comprendre » d'un thème : schéma, explication en phrases courtes, précisions de la vue.
    const phrases = t => String(t || '').split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÝÉ«])/).map(x => x.trim()).filter(Boolean);
    function comprendre(q, titre, notes) {
      const aide = q && q.aide ? phrases(q.aide) : [];
      menu.innerHTML = `<div class="comprendre"><h3>${propre((q && (q.theme || q.libelle)) || titre)}</h3>
        ${q && q.schema ? `<div class="schema">${q.schema}</div>` : ''}
        ${aide.length ? `<ul class="points">${aide.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
        ${notes.length ? `<h4>Sur cette vue</h4><ul class="points">${notes.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
        <p style="text-align:right;margin:12px 0 0"><button class="tout">Toute la carte</button> <button class="fermer">Fermer</button></p></div>`;
      menu.hidden = false;
      menu.querySelector('.fermer').onclick = () => { menu.hidden = true; };
      menu.querySelector('.tout').onclick = () => { dessinerMenu(); menu.querySelector('.methode').click(); };
    }

    // --- Menu : signets (des vues), recherche de lieux, sources ---
    /* Les autres cartes : relues sur la page d'accueil, qui en est la seule liste (une carte ajoutée là-bas apparaît ici).
       Une copie tenue à la main dans ce fichier en avait oublié la moitié. */
    let autresCartes = null;
    const lireAutres = () => autresCartes || (autresCartes = fetch(cfg.racine).then(r => r.text()).then(t => [...new DOMParser().parseFromString(t, 'text/html').querySelectorAll('section')].map(x => ({ titre: x.querySelector('h2').textContent,
      cartes: [...x.querySelectorAll('a.carte')].map(a => ({ id: a.getAttribute('href').replace(/\/$/, ''), nom: a.querySelector('b').textContent, note: a.querySelector('span').textContent })).filter(c => c.id !== cfg.id) })).filter(g => g.cartes.length)).catch(() => { autresCartes = null; return []; }));
    const cleSignets = 'cartes.signets.' + cfg.id;
    // Chaque saut (lieu, recherche, position) garde la vue quittée : le bouton Retour y ramène, un saut à la fois.
    const vues = [];
    const retenir = () => { const c = map.getCenter(); vues.push({ center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }); if (vues.length > 12) vues.shift(); bRetour.hidden = false; };
    bRetour.onclick = () => { const v = vues.pop(); if (v) map.flyTo(Object.assign({ duration: 1200 }, v)); bRetour.hidden = !vues.length; };
    bIci.onclick = () => {
      if (!navigator.geolocation) { app.occupe(true, 'Position indisponible sur cet appareil'); setTimeout(() => app.occupe(false), 2500); return; }
      app.occupe(true, 'Recherche de ta position…');
      navigator.geolocation.getCurrentPosition(p => {
        app.occupe(false); const xy = [p.coords.longitude, p.coords.latitude], d = { type: 'Feature', geometry: { type: 'Point', coordinates: xy } };
        if (map.getSource('maposition')) map.getSource('maposition').setData(d);
        else { map.addSource('maposition', { type: 'geojson', data: d }); map.addLayer({ id: 'maposition', type: 'circle', source: 'maposition', paint: { 'circle-radius': 8, 'circle-color': '#2b7fff', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } }); }
        retenir(); map.flyTo({ center: xy, zoom: Math.max(map.getZoom(), 14), duration: 1500 });
      }, () => { app.occupe(true, 'Position refusée ou introuvable'); setTimeout(() => app.occupe(false), 2500); }, { enableHighAccuracy: true, timeout: 12000 });
    };
    // Point « maison » de la carte (un hameau ou un quartier, pas une adresse) : un repère fixe et un bouton pour y revenir.
    if (cfg.maison) {
      map.addSource('maison', { type: 'geojson', data: { type: 'Feature', properties: { nom: cfg.maison.nom }, geometry: { type: 'Point', coordinates: cfg.maison.centre } } });
      // Une petite maison dans une pastille, plutôt qu'un point : on la reconnaît de loin, sur tous les fonds.
      if (!map.hasImage('maison')) {
        const k = 3, t = 30 * k, cv = el('canvas', { width: t, height: t }), x = cv.getContext('2d'); x.scale(k, k);
        x.beginPath(); x.arc(15, 15, 12.5, 0, 2 * Math.PI); x.fillStyle = '#1a2e4a'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#ffffff'; x.stroke();
        x.fillStyle = '#e8be5a'; x.beginPath(); x.moveTo(15, 7.2); x.lineTo(23, 14.4); x.lineTo(20.6, 14.4); x.lineTo(20.6, 21.6); x.lineTo(9.4, 21.6); x.lineTo(9.4, 14.4); x.lineTo(7, 14.4); x.closePath(); x.fill();
        x.fillStyle = '#1a2e4a'; x.fillRect(13.3, 16.2, 3.4, 5.4);
        map.addImage('maison', x.getImageData(0, 0, t, t), { pixelRatio: k });
      }
      map.addLayer({ id: 'maison', type: 'symbol', source: 'maison', layout: { 'icon-image': 'maison', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
      map.addLayer({ id: 'maison-nom', type: 'symbol', source: 'maison', layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 13, 'text-offset': [0, 1.35], 'text-anchor': 'top' }, paint: { 'text-color': '#1a2e4a', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
      bMaison.onclick = () => aller({ centre: cfg.maison.centre, zoom: cfg.maison.zoom || 14.5, pitch: relief3d ? (cfg.pitch3d || 60) : 0, bearing: map.getBearing() });
    }
    function aller(v) { retenir(); if (v.pitch > 5 && !relief3d) mettre3d(true); map.flyTo({ center: v.centre, zoom: v.zoom, pitch: v.pitch || 0, bearing: v.bearing || 0, duration: 1800 }); menu.hidden = true; }
    /* La recherche. Une barre : toujours là sur ordinateur, ouverte par le bouton loupe sur téléphone et en carte libre (il y
       reste, sous « Ma position »). Elle propose au fil de la frappe : lieux de l'IGN, adresses de la Base adresse nationale,
       endroits propres à la carte, thèmes ; ce qui passe devant dépend de la carte et du thème ouvert (socle/recherche.js,
       chargé au premier usage). Le choix pose un repère et y mène. Avant de taper : les dernières recherches, gardées sur
       l'appareil, et les vues de la carte. */
    const TRAITS_RECH = { sommet: '<path d="M3 19 9.5 7l4 7 2.2-3.4L21 19z"/>', col: '<path d="M2.5 9c4 0 5.5 8 9.5 8s5.5-8 9.5-8"/><path d="M12 13V5"/>', maison: '<path d="M3.5 11.2 12 4l8.5 7.2"/><path d="M5.8 9.6V20h12.4V9.6"/>', eau: '<path d="M3 9c3-2.4 6 2.4 9 0s6 2.4 9 0"/><path d="M3 15c3-2.4 6 2.4 9 0s6 2.4 9 0"/>', arbre: '<path d="M12 3 7 10h2.4L6 15.5h12L14.6 10H17z"/><path d="M12 15.5V21"/>', cap: '<path d="M3 6h8c3 0 3 4 6 5 2 .7 4 1 4 1"/><path d="M3 18c3-2.4 6 2.4 9 0s6 2.4 9 0"/>', port: '<circle cx="12" cy="5.4" r="2"/><path d="M12 7.4V20M5 13c.5 4 3.4 7 7 7s6.500-3 7-7M8.500 11h7"/>', phare: '<path d="m9.500 20 1-11h3l1 11z"/><path d="M9.800 9h4.400V6h-4.400zM5 6l3 1M19 6l-3 1"/>', transport: '<rect x="5" y="4" width="14" height="13" rx="2.500"/><path d="M5 11h14M8 20l1.500-3M16 20l-1.500-3"/>', ville: '<path d="M4 20V10l5-3v13M9 20V5l6 2.500V20M15 20v-8l5 2v6M2.500 20h19"/>', adresse: '<path d="M12 21s6.500-6.200 6.500-11a6.500 6.500 0 0 0-13 0c0 4.800 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>', theme: '<path d="M4 7h16M4 12h16M4 17h10"/>', vue: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="2.500"/>', recent: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>', propre: '<path d="m12 4 2.400 5 5.500.7-4 3.800 1 5.500L12 16.300 7.100 19l1-5.500-4-3.800 5.500-.7z"/>' };
    app.traits = TRAITS_RECH;   // les mêmes pictogrammes servent au récit d'un itinéraire
    const barreRech = el('div', { class: 'rechbureau' }, `<div class="rech"><input type="search" class="q" placeholder="${propre(exemple)}" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="${propre(invite)}">${PICTO.loupe}<button class="rfin" aria-label="Fermer la recherche">×</button></div><ul class="res" hidden></ul>`);
    document.body.append(barreRech);
    let moteurRech = null; const chargerRech = async () => { if (!window.Socle.recherche) await charger('recherche.js'); return moteurRech || (moteurRech = window.Socle.recherche(app, Object.assign({ centre: cfg.centre, rayonKm: 60 }, cfg.recherche))); };
    /* app.chercherLieu({ invite, choisir }) : la même barre, ouverte pour un thème qui attend un lieu (le départ d'un itinéraire) ;
       le lieu trouvé, { nom, ll, genre }, va à choisir au lieu d'y mener la carte. */
    let attendu = null;
    app.chercherLieu = o => { ouvrirRecherche(o); };
    const ouvrirRecherche = o => {
      attendu = o && o.choisir ? o : null; barreRech.querySelector('.q').placeholder = attendu ? attendu.invite || 'Chercher un lieu' : exemple; if (attendu) barreRech.querySelector('.q').value = '';
      if (!menu.hidden) menu.hidden = true; const champ = barreRech.querySelector('.q'); document.body.classList.add('cherche'); champ.focus(); champ.select(); champ.dispatchEvent(new Event('ouvre'));   // le clavier du téléphone ne s'ouvre que dans le toucher lui-même : rien d'attendu avant
    };
    bCherche.onclick = e => { e.stopPropagation(); if (document.body.classList.contains('cherche')) fermerRecherche(); else ouvrirRecherche(); };
    let fermerRecherche = () => { };
    {
      const champ = barreRech.querySelector('.q'), res = barreRech.querySelector('.res'); let t = null, tourR = 0, pour = null;   // pour : ce que la liste affichée répond
      const vider = () => { tourR++; pour = null; clearTimeout(t); res.hidden = true; res.innerHTML = ''; };
      fermerRecherche = () => { vider(); document.body.classList.remove('cherche'); champ.blur(); if (attendu) { attendu = null; champ.placeholder = exemple; champ.value = ''; } };
      const allerA = r => {
        const pour1 = attendu; moteurRech.retenir(r); fermerRecherche(); champ.value = ''; if (pour1) { if (r.ll) pour1.choisir(r); return; } if (r.vue) { aller(r.vue); return; } if (r.ouvrir) { if (r.ll) retenir(); r.ouvrir(); return; }
        const ll = { lng: r.ll[0], lat: r.ll[1] }; aller({ centre: r.ll, zoom: r.zoom || moteurRech.zoomDe(r.genre), pitch: relief3d ? Math.max(map.getPitch(), 45) : 0, bearing: map.getBearing() });
        app.bulle(ll, `<span class="fort">${propre(r.nom)}</span><small>${propre([moteurRech.dire(r), r.ou].filter(Boolean).join(' · '))}</small>`);
      };
      const ligne = (r, picto) => {
        const li = el('li'), km = r.km == null ? '' : r.km < 1 ? 'tout près' : (r.km < 10 ? r.km.toFixed(1).replace('.', ',') : Math.round(r.km)) + ' km';
        const b = el('button', {}, `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAITS_RECH[picto || moteurRech.picto(r)] || TRAITS_RECH[r.propre ? 'propre' : 'adresse']}</svg><span>${propre(r.nom)}<small>${propre([moteurRech.dire(r), r.ou].filter(Boolean).join(' · '))}</small></span>${km ? `<em>${km}</em>` : ''}`);
        b.onclick = () => allerA(r); li.append(b); return li;
      };
      const titre = x => el('li', { class: 'sources' }, x);
      const debut = async () => {
        const moi = ++tourR; try { await chargerRech(); } catch (e) { return; } if (moi !== tourR || champ.value.trim().length >= 2) return;
        const { recents, vues: vues0 } = moteurRech.debut(), vues = attendu ? [] : vues0; pour = null; res.innerHTML = ''; if (recents.length) { const h = titre('Dernières recherches <button class="oubli">Effacer</button>'); h.querySelector('.oubli').onclick = () => { moteurRech.oublier(); debut(); }; res.append(h, ...recents.map(r => ligne(r, 'recent'))); }
        if (vues.length) res.append(titre('Vues de la carte'), ...vues.map(r => ligne(r))); res.hidden = !res.children.length;
      };
      // yAller : Entrée a été pressée avant la réponse ; le premier résultat est choisi dès qu'il arrive.
      const lancer = async yAller => {
        const moi = ++tourR, q = champ.value; if (!res.children.length || res.querySelector('.oubli') || res.hidden) { res.innerHTML = ''; res.append(titre('Recherche…')); res.hidden = false; }
        let l; try { await chargerRech(); l = await moteurRech.chercher(q); if (l && attendu) l = l.filter(r => r.ll); } catch (e) { if (e.name !== 'AbortError' && moi === tourR) { res.innerHTML = ''; res.append(titre('La recherche ne répond pas pour l\'instant.')); } return; }
        if (moi !== tourR || !l) return; if (yAller === true && l.length) { allerA(l[0]); return; } pour = q.trim(); res.innerHTML = ''; const pres = l.filter(r => !r.loin), loin = l.filter(r => r.loin);
        res.append(...pres.map(r => ligne(r))); if (loin.length) res.append(titre('Plus loin'), ...loin.map(r => ligne(r))); if (!l.length) res.append(titre('Rien trouvé pour l\'instant. Termine le mot, ou ajoute la commune.')); res.scrollTop = 0;
      };
      champ.oninput = () => { clearTimeout(t); if (champ.value.trim().length < 2) { debut(); return; } t = setTimeout(() => lancer(), 280); };
      champ.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); const b = res.querySelector('li button:not(.oubli)'); if (champ.value.trim().length < 2) return; if (b && !res.hidden && pour === champ.value.trim()) b.click(); else lancer(true); } else if (e.key === 'Escape') { e.stopPropagation(); fermerRecherche(); } else if (e.key === 'ArrowDown') { const b = res.querySelector('li button:not(.oubli)'); if (b) { e.preventDefault(); b.focus(); } } };
      res.onkeydown = e => { if (!/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); const l = [...res.querySelectorAll('li button:not(.oubli)')], i = l.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1); if (i < 0) champ.focus(); else if (l[i]) l[i].focus(); };
      champ.onfocus = () => { if (champ.value.trim().length >= 2) { if (res.hidden) lancer(); } else debut(); };
      barreRech.querySelector('.rfin').onclick = fermerRecherche;
      document.addEventListener('pointerdown', e => { if (!barreRech.contains(e.target) && !bCherche.contains(e.target) && (document.body.classList.contains('cherche') || !res.hidden)) fermerRecherche(); });
    }
    /* Vigilance météo de Météo-France, pour les départements que la carte déclare (cfg.vigilance). Le relais
       (relais/vigilance.py, toutes les deux heures) dépose socle/vigilance.json ; un département absent du fichier est
       en vert. Rien ne s'affiche en vert. En jaune, orange ou rouge : une ligne de couleur sous le titre, et le détail
       en tête du menu, avec le lien vers la carte de Météo-France. Un fichier dont les périodes sont passées (relais
       arrêté) ne dit plus rien. */
    const PHENOMENES = { 1: 'vent violent', 2: 'pluie-inondation', 3: 'orages', 4: 'crues', 5: 'neige-verglas', 6: 'canicule', 7: 'grand froid', 8: 'avalanches', 9: 'vagues-submersion' };
    const TEINTES = { 2: ['jaune', '#f2d13a'], 3: ['orange', '#f08a24'], 4: ['rouge', '#e0332b'] };
    const NOMS_DEP = { '06': 'Alpes-Maritimes', '13': 'Bouches-du-Rhône', '22': 'Côtes-d\'Armor', '2A': 'Corse-du-Sud', '2B': 'Haute-Corse', '73': 'Savoie', '74': 'Haute-Savoie', '78': 'Yvelines', '92': 'Hauts-de-Seine' };
    let vigi = null;   // [{ quand: 'aujourd'hui' | 'demain', max, ph: { id: couleur }, deps: { dep: max } }]
    const urlVigilance = new URL('vigilance.json', SOCLE_ICI).href;
    async function lireVigilance() {
      try {
        const d = await (await fetch(urlVigilance, { cache: 'no-cache' })).json(), maintenant = Date.now();
        const per = (d.periodes || []).filter(p => !p.fin || Date.parse(p.fin) > maintenant).slice(0, 2);
        vigi = per.map((p, i) => {
          const r = { quand: p.debut && Date.parse(p.debut) > maintenant ? 'demain' : (i ? 'demain' : 'aujourd\'hui'), max: 1, ph: {}, deps: {} };
          for (const dep of cfg.vigilance) { const e = (p.deps || {})[dep]; if (!e) continue; r.deps[dep] = e.max; r.max = Math.max(r.max, e.max); for (const k in e.ph) r.ph[k] = Math.max(r.ph[k] || 0, e.ph[k]); }
          return r;
        });
      } catch (e) { vigi = null; }
      montrerVigilance();
    }
    const phrasePheno = r => Object.entries(r.ph).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${TEINTES[c][0]} ${PHENOMENES[k] || 'phénomène ' + k}`).join(', ');
    function montrerVigilance() {
      let ligne = bTitre.querySelector('.vigi');
      const r = (vigi || []).find(x => x.max >= 2);
      // En « carte seule », le titre est rangé : une pastille de la même couleur, en haut à gauche, ouvre le menu.
      let pastille = document.querySelector('.vigipastille');
      if (!r) { if (ligne) ligne.remove(); if (pastille) pastille.remove(); if (entree) entree.alerter('', vigi); return; }
      if (!ligne) { ligne = el('em', { class: 'vigi' }); bTitre.append(ligne); }
      if (!pastille) { pastille = el('button', { class: 'vigipastille' }); pastille.onclick = () => { dessinerMenu(); menu.hidden = false; }; document.body.append(pastille); }
      const [nom, coul] = TEINTES[r.max], texte = `Vigilance ${nom}${r.quand === 'demain' ? ' demain' : ''} : ${propre(Object.entries(r.ph).filter(x => x[1] === r.max).map(x => PHENOMENES[x[0]] || '').join(', '))}`;
      ligne.innerHTML = `<i style="background:${coul}"></i>${texte}`; if (entree) entree.alerter(ligne.innerHTML, vigi);
      pastille.innerHTML = `<i style="background:${coul}"></i>${texte}`; pastille.setAttribute('aria-label', texte + ' : voir le détail');
    }
    const menuVigilance = () => {
      if (!vigi || !vigi.some(x => x.max >= 2)) return '';
      const plusieurs = cfg.vigilance.length > 1;
      return `<h3>Vigilance météo</h3><p class="sources" style="margin:0 0 4px">${vigi.map(r => `<b>${r.quand === 'demain' ? 'Demain' : 'Aujourd\'hui'}</b> : ${r.max >= 2 ? propre(phrasePheno(r)) + (plusieurs ? ` (${propre(Object.entries(r.deps).filter(x => x[1] >= 2).map(x => NOMS_DEP[x[0]] || x[0]).join(', '))})` : '') : 'pas de vigilance particulière'}.`).join('<br>')}</p><p class="sources" style="margin:0"><a href="https://vigilance.meteofrance.fr/fr" target="_blank" rel="noopener">Carte de vigilance de Météo-France</a> : les conseils et l'heure de chaque phénomène.</p>`;
    };
    if (cfg.vigilance && cfg.vigilance.length) { lireVigilance(); setInterval(lireVigilance, 30 * 60 * 1000); }

    function dessinerMenu() {
      const persos = garde.lire(cleSignets, []);
      /* Le menu, du plus utile au plus rare : chercher un lieu ; ses propres vues (des géosignets : un cadrage, son fond
         de carte, un nom), que l'on garde et que l'on retrouve ; les vues proposées par la carte, repliées ; deux réglages ;
         comprendre la carte (méthode et sources) ; les autres cartes. */
      menu.innerHTML = `<div>${menuVigilance()}<p style="margin:0 0 4px"><button class="go">${PICTO.loupe}<span>${propre(exemple)}</span></button></p>
        <h3>Mes vues</h3><ul class="lieux miennes"></ul>
        <div class="rech"><input type="text" class="nomvue" placeholder="Nom de la vue affichée" maxlength="40" enterkeyhint="done"><button class="garder">Garder</button></div>
        ${cfg.signets.length ? '<details class="pli"><summary>Vues proposées par la carte</summary><ul class="lieux proposees"></ul></details>' : ''}
        <h3>Affichage</h3><div class="puces"><button class="libre">Carte seule</button><button class="ecran">Grand écran</button><button class="exag" aria-pressed="${exag > exag0}">Relief accentué × 1,8</button></div>
        ${bureau() ? '<details class="pli"><summary>À la souris et au clavier</summary><p class="sources">Glisser déplace la carte, la molette zoome. Clic droit (ou Ctrl) en glissant : incliner et tourner. Flèches, + et − : déplacer et zoomer. <b>/</b> chercher un lieu · <b>L</b> carte seule · <b>F</b> grand écran (puis <b>T</b> thème suivant, <b>R</b> rotation lente) · <b>Échap</b> referme.</p></details>' : ''}
        <h3>Sur un autre appareil</h3><p style="margin:0"><button class="partager">${bureau() ? 'Envoyer cette vue au téléphone' : 'Partager cette vue'}</button></p>
        <h3>Comprendre la carte</h3><p style="margin:0"><button class="methode">Ce que calcule chaque thème, ses limites, les sources</button></p>
        <h3>Autres cartes</h3><p style="margin:0"><button data-u="${cfg.racine}">Toutes les cartes</button></p><div class="autres"></div>
        <p style="text-align:right;margin:10px 0 0"><button class="fermer">Fermer</button></p></div>`;
      const miennes = menu.querySelector('.miennes'), proposees = menu.querySelector('.proposees');
      if (!persos.length) miennes.innerHTML = '<li class="sources">Aucune vue gardée. Cadre la carte comme tu veux la retrouver, donne-lui un nom, puis « Garder ».</li>';
      persos.forEach(s => {
        const li = el('li', { class: 'vue' }), b = el('button', {}, propre(s.nom) + (s.fond && FONDS[s.fond] ? `<small>fond ${propre(FONDS[s.fond].nom)}</small>` : '')), x = el('button', { class: 'oter', 'aria-label': 'Effacer la vue ' + s.nom }, '✕');
        b.onclick = () => { if (s.fond && fonds.includes(s.fond) && s.fond !== fond) mettreFond(s.fond); aller(s); };
        x.onclick = () => { garde.ecrire(cleSignets, garde.lire(cleSignets, []).filter(v => v.nom !== s.nom)); dessinerMenu(); };
        li.append(b, x); miennes.append(li);
      });
      if (proposees) cfg.signets.forEach(s => { const li = el('li'), b = el('button', {}, propre(s.nom) + (s.note ? `<small>${propre(s.note)}</small>` : '')); b.onclick = () => aller(s); li.append(b); proposees.append(li); });
      menu.querySelector('.fermer').onclick = () => { menu.hidden = true; };
      menu.querySelector('.libre').onclick = () => { menu.hidden = true; libre(true); };
      menu.querySelector('.ecran').onclick = () => ecran(true);
      menu.querySelector('.partager').onclick = partager;
      menu.querySelector('.exag').onclick = e => {
        exag = exag > exag0 ? exag0 : exag0 * 1.8; e.target.setAttribute('aria-pressed', exag > exag0);
        if (!relief3d) mettre3d(true); else map.setTerrain({ source: sourceRelief, exaggeration: exagDe(sourceRelief) });
      };
      const autres = menu.querySelector('.autres');
      lireAutres().then(l => { autres.innerHTML = l.map(g => `<details class="pli"><summary>${propre(g.titre)} <small>${g.cartes.length}</small></summary><ul>${g.cartes.map(c => `<li><button data-u="${cfg.racine}${propre(c.id)}/">${propre(c.nom)}<small>${propre(c.note)}</small></button></li>`).join('')}</ul></details>`).join(''); });
      menu.querySelectorAll('button[data-u]').forEach(b => { b.onclick = () => { location.href = b.dataset.u; }; });
      autres.onclick = e => { const b = e.target.closest('button[data-u]'); if (b) location.href = b.dataset.u; };
      // Page « méthode » : tous les thèmes de la carte, ce qu'ils calculent, leurs limites ; puis les sources.
      menu.querySelector('.methode').onclick = () => {
        menu.innerHTML = `<div><h3>Comprendre la carte</h3>${app.questions.map(q => `<h4>${propre(q.theme || q.libelle)} — ${propre(q.libelle)}</h4>${q.schema ? `<div class="schema">${q.schema}</div>` : ''}${q.aide ? `<ul class="points">${phrases(q.aide).map(x => `<li>${x}</li>`).join('')}</ul>` : '<p class="sources">Ouvre ce thème : son panneau décrit ce qu\'il montre.</p>'}`).join('')}
          <h3>Sources et limites</h3><p class="sources">${cfg.sources || ''}</p><p style="text-align:right;margin:10px 0 0"><button class="retour">Retour</button> <button class="fermer">Fermer</button></p></div>`;
        menu.querySelector('.retour').onclick = dessinerMenu; menu.querySelector('.fermer').onclick = () => { menu.hidden = true; };
      };
      menu.querySelector('.garder').onclick = () => {
        const nom = menu.querySelector('.nomvue').value.trim(); if (!nom) return;
        const c = map.getCenter(), l = garde.lire(cleSignets, []).filter(x => x.nom !== nom), fondVue = fond;
        l.push({ nom, centre: [+c.lng.toFixed(5), +c.lat.toFixed(5)], zoom: +map.getZoom().toFixed(2), pitch: Math.round(map.getPitch()), bearing: Math.round(map.getBearing()), fond: fondVue });
        garde.ecrire(cleSignets, l); dessinerMenu();
      };
      menu.querySelector('.go').onclick = ouvrirRecherche;
    }
    bTitre.onclick = () => { dessinerMenu(); menu.hidden = false; };
    menu.onclick = e => { if (e.target === menu) menu.hidden = true; };
    if (cfg.pitch > 5) { relief3d = true; map.setTerrain({ source: 'relief', exaggeration: exag }); majPhotos(); majBatiments(); b3d.setAttribute('aria-pressed', 'true'); }
    /* À l'ouverture, la carte d'abord : carte libre (le bouton des fonds, et ☰ pour tout retrouver), sauf si la carte demande
       l'inverse (cfg.ouverture = 'complete'). Les thèmes restent à un toucher. */
    if (cfg.ouverture !== 'complete' && !bureau()) {   // sur ordinateur la place ne manque pas : tout est là dès l'ouverture
      libre(true); enseigne.hidden = !!entree;   // l'entrée a déjà dit le nom de la carte
      const effacer = () => { enseigne.classList.add('part'); setTimeout(() => enseigne.remove(), 700); };
      setTimeout(effacer, 6000); bRepere.addEventListener('click', effacer, { once: true });
    }
    /* Thème « Arbres », en bout de rangée sur les cartes de terre. cfg.arbres = false : carte du large ou du ciel, sans ce
       thème ni le bouton en carte libre ; 'bouton' : le bouton seul (carte de la mer, ou qui a ce thème sous un autre nom). socle/arbres.js n'est chargé
       qu'à son ouverture, et le complète alors. */
    if (cfg.arbres == null) {
      const q = { theme: 'Arbres', libelle: 'Quels arbres, et de quelle hauteur ?', async ouvrir() { await coucheA(); window.Socle.arbres.cimes({ dans: q, theme: q.theme, libelle: q.libelle }); return q.ouvrir(app); } };
      app.question(q);
    }
    // Les dernières cartes ouvertes sur cet appareil, pour la page d'accueil.
    garde.ecrire('cartes.recentes', [cfg.id, ...garde.lire('cartes.recentes', []).filter(x => x !== cfg.id)].slice(0, 4));
    caler(false);
    // Fond d'ouverture : celui de la carte, sinon le gris, sobre et léger ; le Plan IGN HD vient en second dans la liste. Le dernier fond choisi n'est pas repris.
    mettreFond(fonds.includes(params.get('fond')) ? params.get('fond') : fonds.includes(cfg.fond) ? cfg.fond : 'gris');
    if (params.has('ecran')) ecran(true, false);
    if (cfg.lod2 && window.Socle.lod2) app._lod2(window.Socle.lod2.creer(app, cfg.lod2));
    window.carteApp = app;
    if (entree) { app.entree = entree; entree.brancher(app); }
    return app;
  }

  /* Mise à jour. L'appli posée sur l'écran d'accueil garde la page et ses scripts en mémoire : une nouveauté pouvait
     mettre longtemps à y arriver. À la publication, chaque page reçoit la marque de la version de son code (?v=… sur ses
     scripts, relais/publier.py), et socle/version.json porte la dernière. À l'ouverture et à chaque retour au premier plan,
     on compare les deux ; si elles diffèrent, un bouton propose de recharger. Rien ne se recharge tout seul : un tracé en
     cours n'est pas perdu.
     (On comparait avant les empreintes HTTP des fichiers. GitHub les change à chaque publication, même sans rien de neuf
     dans le code, et le site se republie plusieurs fois par jour pour la vigilance et les bulletins : le bouton s'affichait
     pour rien.) */
  (function () {
    const mienne = new URL(SOCLE_ICI).searchParams.get('v'); if (!mienne) return;   // hors publication (essais) : rien à comparer
    let bouton = null;
    async function verifier() {
      if (bouton) return;
      try { const u = new URL(adresse('version.json')); u.search = ''; const r = await fetch(u.href, { cache: 'no-store' }); if (!r.ok) return; const d = await r.json(); if (d.v && d.v !== mienne && !bouton) proposer(); } catch (e) { /* hors ligne : on garde la page */ }
    }
    function proposer() {
      bouton = el('button', { class: 'maj' }, 'Nouvelle version · recharger');
      bouton.onclick = async () => {
        bouton.textContent = 'Mise à jour…';
        try { await fetch(location.pathname, { cache: 'reload' }); } catch (e) { /* on recharge quand même */ }   // la page suffit : ses scripts changent d'adresse avec la version
        location.reload();
      };
      document.body.append(bouton);
    }
    setTimeout(verifier, 2500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) verifier(); });
  })();

  /* Points d'un tracé que l'on retouche : commun à l'itinéraire, à la route à la voile et au parcours de plongée.
       toucher le tracé       insère un point de passage à cet endroit, entre les deux points qui l'encadrent ;
       toucher un point       ouvre sa bulle : le déplacer (le prochain toucher de la carte le pose), le retirer, et ce
                              que le thème veut y ajouter (o.bulle : une pause, une heure de passage) ;
       le faire glisser       le déplace (souris ou doigt), sans faire bouger la carte ;
       « Point de passage »   (inserer(p)) : le point touché s'insère là où il allonge le moins le tracé.
     o = { points: id de la couche des points (chaque point porte sa place dans la propriété i), ligne: id de la couche
           du tracé, pts: () => le tableau des points, segment(ll) : le segment le plus proche (sinon : les lignes droites),
           apercu(pts) : redessiner pendant un glisser, changer(pts, quoi) : le tracé modifié ({ type, i }),
           nom(i) : comment appeler le point, bulle(i) : html de plus, brancher(el, i) : ses boutons }.
     Renvoie { toucher(app, ll) : vrai si le toucher a été pris, inserer(p), enAttente(), annulerAttente() }. */
  function editeurPoints(app, o) {
    const map = app.map; let attente = null, apres = 0, tenu = null;
    const proj = p => map.project(p), dseg = (q, a, b) => { const A = proj(a), B = proj(b), dx = B.x - A.x, dy = B.y - A.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((q.x - A.x) * dx + (q.y - A.y) * dy) / L)) : 0; return Math.hypot(A.x + t * dx - q.x, A.y + t * dy - q.y); };
    const segmentDroit = ll => { const pts = o.pts(), q = proj(ll); let im = -1, dm = Infinity; for (let i = 0; i < pts.length - 1; i++) { const d = dseg(q, pts[i], pts[i + 1]); if (d < dm) { dm = d; im = i; } } return im; };
    const pres = (ll, r, couche) => { const ls = [].concat(couche).filter(l => map.getLayer(l)); if (!ls.length) return []; const q = proj(ll); return map.queryRenderedFeatures([[q.x - r, q.y - r], [q.x + r, q.y + r]], { layers: ls }); };
    const nom = i => { const n = o.pts().length; return o.nom ? o.nom(i) : i === 0 ? 'Départ' : i === n - 1 ? 'Arrivée' : 'Point de passage ' + i; };
    // Le point le moins coûteux où insérer p : celui qui allonge le moins le tracé.
    function meilleur(p) { const pts = o.pts(); let im = pts.length - 1, cm = Infinity; for (let i = 0; i < pts.length - 1; i++) { const c = distKm(pts[i], p) + distKm(p, pts[i + 1]) - distKm(pts[i], pts[i + 1]); if (c < cm) { cm = c; im = i; } } return im; }
    function inserer(p, apresI) { const pts = o.pts().slice(); if (pts.length < 2) { pts.push(p); o.changer(pts, { type: 'ajouter', i: pts.length - 1 }); return; } const i = (apresI == null ? meilleur(p) : apresI) + 1; pts.splice(i, 0, p); o.changer(pts, { type: 'inserer', i }); }
    function ouvrir(i) {
      const pts = o.pts(), p = pts[i]; if (!p) return;
      const el = app.bulle({ lng: p[0], lat: p[1] }, `<span class="fort">${nom(i)}</span>${o.bulle ? o.bulle(i) : ''}<span class="puces bpts" style="margin-top:6px"><button class="b-dep">Déplacer</button>${pts.length > 1 ? '<button class="b-ret">Retirer</button>' : ''}</span>`, { sansRepere: true });
      el.querySelector('.b-dep').onclick = e => { e.stopPropagation(); attente = i; app.sansBulle(); if (o.attente) o.attente(i); app.occupe(true, 'Touche la carte là où poser ' + nom(i).toLowerCase()); setTimeout(() => app.occupe(false), 2400); };
      const r = el.querySelector('.b-ret'); if (r) r.onclick = e => { e.stopPropagation(); app.sansBulle(); const q = o.pts().slice(); q.splice(i, 1); o.changer(q, { type: 'retirer', i }); };
      if (o.brancher) o.brancher(el, i, () => ouvrir(i));
    }
    // Glisser un point : la carte ne suit pas le doigt, le point si.
    const debut = e => {
      if ((e.points && e.points.length !== 1) || !e.features || !e.features.length) return;
      const i = +e.features[0].properties.i; if (!(i >= 0)) return;
      e.preventDefault(); tenu = { i, x: e.point.x, y: e.point.y, bouge: false };
      map.on(e.type === 'touchstart' ? 'touchmove' : 'mousemove', glisse); map.once(e.type === 'touchstart' ? 'touchend' : 'mouseup', fin);
    };
    const glisse = e => {
      if (!tenu) return; if (!tenu.bouge && Math.hypot(e.point.x - tenu.x, e.point.y - tenu.y) < 6) return;
      e.preventDefault(); tenu.bouge = true; const pts = o.pts().slice(); pts[tenu.i] = [+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)]; tenu.p = pts[tenu.i]; if (o.apercu) o.apercu(pts);
    };
    const fin = () => {
      map.off('touchmove', glisse); map.off('mousemove', glisse); const t = tenu; tenu = null; if (!t || !t.bouge) return;
      apres = Date.now() + 450; const pts = o.pts().slice(); pts[t.i] = t.p; o.changer(pts, { type: 'deplacer', i: t.i });
    };
    map.on('mousedown', o.points, debut); map.on('touchstart', o.points, debut);
    return {
      toucher(app, ll) {
        if (Date.now() < apres) return true;   // la fin d'un glisser n'est pas un toucher
        const p = [+ll.lng.toFixed(6), +ll.lat.toFixed(6)];
        if (attente != null) { const i = attente; attente = null; if (o.attente) o.attente(null); const pts = o.pts().slice(); if (!pts[i]) return true; pts[i] = p; o.changer(pts, { type: 'deplacer', i }); return true; }
        const f = pres(ll, 14, o.points).find(x => x.properties.i != null && x.properties.i !== '');
        if (f) { ouvrir(+f.properties.i); return true; }
        if (o.pts().length > 1 && pres(ll, 9, o.ligne).length) { const s = o.segment ? o.segment(ll) : segmentDroit(ll); if (s >= 0) { inserer(p, s); return true; } }
        return false;
      },
      inserer, ouvrir,
      enAttente: () => attente != null, annulerAttente() { attente = null; if (o.attente) o.attente(null); },
      detacher() { map.off('mousedown', o.points, debut); map.off('touchstart', o.points, debut); tenu = null; attente = null; }
    };
  }

  window.Socle = { charger, module, tuile, RGEALTI, altitudeMonde, planMer, creer, grille, indice, pentes, soleil, eclaire, ombres, peindre, meteo, versMerc, versGeo, distKm, wmts, GEOPF, remparts, editeurPoints };
})();
