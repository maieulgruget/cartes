/* Lire le fond « Géologie ». Les cartes du BRGM arrivent en images : pas de légende, rien à toucher. Mais la carte au millionième
   a une couleur fixe par époque, sur toute la France : ce module lit cette couleur dans l'image.

     Socle.geologie(app) → { montrer(oui), point(ll) → Promise<ligne | null> }

   - Les étiquettes : sur chaque grande zone d'une même époque, un point, un trait de rappel et son nom. Le point est posé à
     l'endroit de la zone le plus loin de ses bords, et seulement s'il en est à 800 m au moins : la carte lue est précise au
     kilomètre, l'étiquette reste donc vraie. Une étiquette touchée se raconte dans la légende.

   - La légende : les époques et les roches présentes dans la vue, de la plus étendue à la moins étendue ; une époque touchée se
     raconte (son âge, ses roches). De loin, la couleur ; de près (carte au 1/50 000, où chaque feuille a ses propres couleurs),
     la lettre écrite sur la carte, qui, elle, veut dire la même chose partout.
   - Le point touché : l'époque lue au millionième autour du doigt (un vote des pixels voisins, sans les traits ni les lettres).
     C'est une carte où 1 mm vaut 1 km : le petit affleurement d'à côté n'y est pas, et la bulle le dit.
   Couleurs relevées sur l'image elle-même, puis rapprochées des époques par des lieux connus et contrôlées à l'œil sur une
   centaine d'autres (voir le README). Quelques couleurs servent deux fois : le rose (Trias à l'est, Briovérien à l'ouest),
   l'orange (Dévonien des Ardennes, gneiss ailleurs)… ; la région tranche (selonLieu). */
(function () {
  'use strict';
  const S = window.Socle, COUCHE = 'BRGM_SCAN_F_GEOL1M', RAD = Math.PI / 180;
  // Clé, nom, âge, lettres sur la carte au 1/50 000, couleur de la légende, ce qu'on y trouve.
  const EPOQUES = [
    ['quat', 'Quaternaire', 'moins de 2,6 millions d\'années', 'F, G, E, L, D', '#e6f1e4', 'Ce que les rivières, le vent, la mer et les glaciers ont laissé : alluvions, limons, sables, moraines.'],
    ['plio', 'Pliocène et sables récents', '5 millions d\'années à aujourd\'hui', 'p', '#efe6bd', 'Sables et argiles, comme ceux des Landes et de la Sologne.'],
    ['mio', 'Miocène', '23 à 5 millions d\'années', 'm', '#f5f298', 'Sables coquilliers (les faluns) et molasses, débris des Alpes et des Pyrénées en train de monter.'],
    ['oligo', 'Oligocène', '34 à 23 millions d\'années', 'g', '#f1f31c', 'Marnes, calcaires de lac et sables, comme ceux de Fontainebleau.'],
    ['eoc', 'Éocène et Paléocène', '66 à 34 millions d\'années', 'e', '#e8c92c', 'Calcaires, argiles, gypse : la pierre à bâtir de Paris.'],
    ['cs', 'Crétacé supérieur', '100 à 66 millions d\'années', 'c', '#aad58b', 'La craie surtout, boue claire d\'une mer chaude ; la fin des dinosaures.'],
    ['ci', 'Crétacé inférieur', '145 à 100 millions d\'années', 'n', '#60a833', 'Calcaires, marnes et sables ; les falaises du Vercors et de la Chartreuse.'],
    ['ju', 'Jurassique moyen et supérieur', '175 à 145 millions d\'années', 'j', '#7cc8dc', 'Calcaires de mers chaudes et peu profondes : les Causses, la pierre de Caen.'],
    ['li', 'Jurassique inférieur (Lias)', '201 à 175 millions d\'années', 'l', '#219ab8', 'Marnes et calcaires sombres, riches en ammonites.'],
    ['tr', 'Trias', '252 à 201 millions d\'années', 't', '#b978af', 'Les grès des Vosges, puis des argiles colorées à sel et à gypse.'],
    ['pc', 'Permien et Carbonifère', '359 à 252 millions d\'années', 'r, h', '#7f9f8c', 'Grès, schistes et charbon, au pied d\'une haute chaîne aujourd\'hui usée ; des laves aussi, comme au Monte Cinto.'],
    ['dev', 'Dévonien', '419 à 359 millions d\'années', 'd', '#a9571a', 'Schistes, grès et calcaires d\'anciennes mers.'],
    ['pa', 'Cambrien à Silurien', '539 à 419 millions d\'années', 'k, o, s', '#3f7351', 'Schistes, grès, ardoises, souvent changés en micaschistes ou en gneiss par la chaleur et la pression.'],
    ['br', 'Briovérien', '600 à 530 millions d\'années environ', 'b', '#e591b4', 'Vieux schistes et grès du nord-ouest, parfois changés en gneiss : parmi les plus anciens sédiments de France.'],
    ['og', 'Gneiss, anciens granites', 'le plus souvent 540 à 450 millions d\'années', 'ζ, M', '#d9611f', 'Des granites enfouis, chauffés et étirés : des gneiss à rubans.'],
    ['gr', 'Granite et roches cousines', 'surtout 340 à 290 millions d\'années', 'γ, η, ρ', '#d92c30', 'Magma refroidi en profondeur. Dans le nord de la Bretagne, il est souvent plus vieux : 600 à 540 millions d\'années.'],
    ['vo', 'Volcans récents', '20 millions d\'années à quelques milliers', 'β, v', '#232466', 'Basaltes et laves des volcans d\'Auvergne, du Velay, de l\'Aubrac.'],
    ['sl', 'Schistes lustrés', 'environ 200 à 70 millions d\'années', '', '#66aea2', 'Les boues d\'un océan disparu, plissées dans les Alpes et en Corse.'],
    ['op', 'Ancien fond d\'océan', 'environ 165 à 145 millions d\'années', '', '#1f7d38', 'Serpentinites et laves en coussins : des morceaux de plancher océanique remontés dans les montagnes.']
  ];
  const PAR = new Map(EPOQUES.map(e => [e[0], e]));
  // Ce que porte l'étiquette posée sur la carte : le nom court, puis la roche.
  const COURT = { quat: ['Quaternaire', 'alluvions, moraines'], plio: ['Pliocène', 'sables et argiles'], mio: ['Miocène', 'sables et molasses'], oligo: ['Oligocène', 'marnes et sables'], eoc: ['Éocène', 'calcaires et argiles'], cs: ['Crétacé supérieur', 'craie, calcaires'], ci: ['Crétacé inférieur', 'calcaires et marnes'], ju: ['Jurassique', 'calcaires'], li: ['Lias', 'marnes, calcaires sombres'], tr: ['Trias', 'grès, argiles, gypse'],
    pc: ['Permo-Carbonifère', 'grès, schistes, laves'], dev: ['Dévonien', 'schistes, grès, calcaires'], pa: ['Cambrien à Silurien', 'schistes et grès'], br: ['Briovérien', 'très vieux schistes'], og: ['Gneiss', 'anciens granites'], gr: ['Granite', 'et roches cousines'], vo: ['Volcans', 'basaltes et laves'], sl: ['Schistes lustrés', 'boues d\'un vieil océan'], op: ['Ancien fond d\'océan', 'serpentinites et laves'] };
  // Couleurs relevées sur l'image → époque. Les verts et bruns sombres sont les mêmes teintes sous les hachures de la carte.
  const PALETTE = [['#eaf6e5', 'quat'], ['#e4ece8', 'quat'], ['#eaf6ea', 'quat'], ['#dfe6f0', 'quat'], ['#eef0e2', 'quat'], ['#f3f4e4', 'quat'], ['#eceee0', 'quat'], ['#e6ebf4', 'quat'], ['#d3dbe6', 'quat'], ['#aab9cb', 'quat'], ['#bccad8', 'quat'], ['#96a8be', 'quat'], ['#f1ebc3', 'plio'], ['#f6eac6', 'plio'], ['#ecdca1', 'plio'], ['#f5f398', 'mio'], ['#f6f6be', 'mio'], ['#f1f40f', 'oligo'], ['#e6d428', 'eoc'], ['#f6de24', 'eoc'], ['#e6b335', 'eoc'],
    ['#aad58b', 'cs'], ['#aede8a', 'cs'], ['#cae2c0', 'cs'], ['#cedf8a', 'cs'], ['#60a833', 'ci'], ['#66ae2a', 'ci'], ['#5f9042', 'ci'], ['#b1dee4', 'ju'], ['#aedeea', 'ju'], ['#66bcd2', 'ju'], ['#66c6de', 'ju'], ['#219ab8', 'li'], ['#128aa2', 'li'], ['#3a7e99', 'li'],
    ['#b772ad', 'tr'], ['#dd9cc3', 'tr'], ['#ba8ac0', 'tr'], ['#c666ae', 'tr'], ['#deaed2', 'tr'], ['#de72ae', 'br'], ['#e591a1', 'br'], ['#f6a2a2', 'br'], ['#f29cc4', 'br'],
    ['#96ae96', 'pc'], ['#96a27e', 'pc'], ['#8f9870', 'pc'], ['#a4986a', 'pc'], ['#b4a47c', 'pc'], ['#a2b8a0', 'pc'], ['#68a19b', 'pt'], ['#66aea2', 'pt'], ['#5aa296', 'pt'], ['#a2520f', 'dev'], ['#7c481b', 'dev'], ['#3f775e', 'pb'], ['#427e66', 'pb'], ['#587434', 'pa'], ['#405a39', 'pa'],
    ['#d55b1b', 'og'], ['#f66612', 'og'], ['#e0812d', 'gr'], ['#f67e1e', 'gr'], ['#e62e2a', 'gr'], ['#f61e1e', 'gr'], ['#c22d34', 'gr'], ['#c61e12', 'gr'], ['#f6123a', 'gr'], ['#d33876', 'gr'], ['#f66666', 'gr'], ['#d0646a', 'gr'], ['#232466', 'vo'], ['#1e1e72', 'vo'], ['#1f6b70', 'vo'], ['#17646a', 'vo'], ['#2a7579', 'vo'], ['#1e7e36', 'op'],
    // Des gris, mélange de traits et de lettres : ils ne votent pas.
    ['#a6aeb4', ''], ['#9a93a0', ''], ['#8a8f95', ''], ['#6f777c', ''], ['#bcc2ca', '']];

  const lin = v => { v /= 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; }, f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  function lab(r, g, b) { const R = lin(r), G = lin(g), B = lin(b), x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  const REPERES = PALETTE.map(([h, k]) => [...lab(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))), k]), dejaVu = new Map();
  // Époque d'une couleur ; '' pour un trait, une lettre, du blanc ou une teinte inconnue.
  function classer(r, g, b) {
    const cle = (r >> 2) << 12 | (g >> 2) << 6 | (b >> 2); let v = dejaVu.get(cle); if (v !== undefined) return v; v = '';
    if (Math.min(r, g, b) < 247) { const [L, A, B] = lab(r, g, b); let d = 15 * 15; for (const p of REPERES) { const e = 0.45 * (L - p[0]) * (L - p[0]) + (A - p[1]) * (A - p[1]) + (B - p[2]) * (B - p[2]); if (e < d) { d = e; v = p[3]; } } if (v !== 'vo' && L < 24) v = ''; }
    dejaVu.set(cle, v); return v;
  }
  // Les couleurs à double sens : la région tranche.
  function selonLieu(k, lon, lat) {
    const armorique = lon < 0.3 && lat > 46.2, ardenne = lat > 49.3 && lon > 3.4, alpes = lon > 6.3 && lat > 44 && lat < 46.4, corse = lon > 8.4 && lat < 43.1;
    // Bauges, Aravis, Jura, Bugey : ni socle ni terrains primaires ; ces teintes n'y sont que des mélanges de vert et de traits.
    if ((k === 'pt' || k === 'pc' || k === 'pa' || k === 'pb' || k === 'og' || k === 'gr' || k === 'dev') && lat > 45.4 && lat < 47.2 && lon > 5.1 && lon < Math.min(6.4, 6.05 + lat - 45.5)) return '';
    if (k === 'tr') return armorique && !(lon > -1.75 && lon < -1.1 && lat > 49.2) ? 'br' : 'tr';   // le Trias du Cotentin reste du Trias
    if (k === 'br') return armorique ? 'br' : 'og';
    // Corse : à l'est de la ligne L'Île-Rousse, Corte, Solenzara, la Corse alpine (schistes lustrés, fond d'océan) ; à l'ouest, le socle.
    const estCorse = corse && lon > (lat > 42.3 ? 9.15 : 9.17 + (42.3 - lat) * 0.5), hautesAlpes = alpes && lon > 6.7;
    if (k === 'pb') return estCorse || hautesAlpes || (corse && lon > 8.85) ? 'op' : 'pa';   // le vert bleuté : terrains primaires, ou roches vertes des Alpes et de Corse
    if (k === 'pc' && estCorse) return 'sl'; if (k === 'pa' && estCorse) return 'op'; if (k === 'ju' && estCorse && lon > 9.2) return 'sl';   // le bleu de la Castagniccia : du Jurassique, changé en schistes
    if (k === 'pt') return alpes || estCorse ? 'sl' : 'pc';   // à l'ouest de la Corse, les laves du Monte Cinto
    if (k === 'og') return ardenne ? 'dev' : 'og';
    if (k === 'op') return alpes || corse ? 'op' : 'pa';
    if (k === 'ci') return armorique && lat > 46.9 && lon < 0 ? 'pa' : 'ci';   // l'Ordovicien de Bretagne a presque le vert du Crétacé inférieur, absent de là-bas
    if (k === 'plio' || k === 'mio') return lon > 2.4 && lon < 3.02 && lat > 44.9 && lat < 45.7 ? 'vo' : k;   // les laves claires du Cantal et du Sancy
    return k;
  }

  const N = z => 1 << z, X = (lon, z) => (lon + 180) / 360 * N(z), Y = (lat, z) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * N(z), LON = (x, z) => x / N(z) * 360 - 180, LAT = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N(z)))) / RAD;
  const tuiles = new Map();
  // Une tuile, réduite de moitié : le tramé de la carte (points, croix) se fond dans la teinte.
  function tuile(z, x, y) {
    const cle = z + '/' + x + '/' + y; if (tuiles.has(cle)) return tuiles.get(cle);
    const p = (async () => {
      const r = await fetch(`${S.GEOPF}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${COUCHE}&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`); if (!r.ok) return null;
      const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = c.height = 128; const k = c.getContext('2d', { willReadFrequently: true }); k.imageSmoothingQuality = 'high'; k.drawImage(im, 0, 0, 128, 128); return k.getImageData(0, 0, 128, 128).data;
    })().catch(() => { tuiles.delete(cle); return null; });
    tuiles.set(cle, p); if (tuiles.size > 60) tuiles.delete(tuiles.keys().next().value); return p;
  }

  /* L'époque au point : les pixels du millionième à moins d'un kilomètre environ votent, les plus proches comptant le plus.
     Rend { k, part } : l'époque et sa part des voix ; null si l'image ne dit rien (hors de France, blanc). */
  async function lire(lon, lat) {
    const z = 10, R = 7, px = X(lon, z) * 128, py = Y(lat, z) * 128, voix = new Map(); let total = 0;
    const cles = new Map(); for (const dx of [-R, R]) for (const dy of [-R, R]) { const x = Math.floor((px + dx) / 128), y = Math.floor((py + dy) / 128); cles.set(x + '/' + y, [x, y]); }
    const T = new Map(await Promise.all([...cles].map(async ([k, [x, y]]) => [k, await tuile(z, x, y)])));
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(i, j); if (d > R) continue; const u = Math.floor(px) + i, v = Math.floor(py) + j, t = T.get(Math.floor(u / 128) + '/' + Math.floor(v / 128)); if (!t) continue;
      const o = ((v % 128) * 128 + u % 128) * 4, c = classer(t[o], t[o + 1], t[o + 2]); if (!c) continue; const k = selonLieu(c, lon, lat); if (!k) continue; const p = Math.exp(-d * d / 10); voix.set(k, (voix.get(k) || 0) + p); total += p;
    }
    if (total < 3) return null; const [k, n] = [...voix].sort((a, b) => b[1] - a[1])[0]; return { k, part: n / total };
  }

  S.geologie = function (app) {
    const map = app.map; let carte = null, grille = null, choisie = null, tour = 0, reduite = false, allumee = false; try { reduite = localStorage.getItem('geologie:legende') === 'non'; } catch (e) { /* sans mémoire */ }
    const pres = () => map.getZoom() >= 10.5;
    // Les époques de la vue et leur part, lues au millionième.
    async function vue() {
      const b = map.getBounds(), o = Math.max(-5.3, b.getWest()), e = Math.min(9.7, b.getEast()), s = Math.max(41.2, b.getSouth()), n = Math.min(51.2, b.getNorth()); if (e <= o || n <= s) return [];
      let z = 11; while (z > 5 && (X(e, z) - X(o, z)) * (Y(s, z) - Y(n, z)) > 14) z--;
      const x0 = X(o, z) * 128, x1 = X(e, z) * 128, y0 = Y(n, z) * 128, y1 = Y(s, z) * 128, demandes = []; for (let x = Math.floor(x0 / 128); x <= Math.floor(x1 / 128); x++) for (let y = Math.floor(y0 / 128); y <= Math.floor(y1 / 128); y++) demandes.push(tuile(z, x, y).then(t => [x, y, t]));
      const n2 = new Map(), teintes = new Map(); let total = 0;
      const gx = Math.floor(x0 / 4), gy = Math.floor(y0 / 4), G = { z, gx, gy, w: Math.floor(x1 / 4) - gx + 1, h: Math.floor(y1 / 4) - gy + 1 }; G.c = new Array(G.w * G.h).fill('');
      /* Par blocs de quatre pixels sur quatre : le bloc entier va à l'époque qui y domine. Les points, les croix et les hachures
         que la carte dessine sur ses couleurs ne comptent plus pour des roches à part. */
      for (const [x, y, t] of await Promise.all(demandes)) {
        if (!t) continue;
        for (let j = 0; j < 128; j += 4) {
          const v = y * 128 + j + 2; if (v < y0 || v > y1) continue; const la = LAT(v / 128, z);
          for (let i = 0; i < 128; i += 4) {
            const u = x * 128 + i + 2; if (u < x0 || u > x1) continue; const lo = LON(u / 128, z), voix = {}, dit = {}; let n = 0;
            for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const q = ((j + b) * 128 + i + a) * 4, c = classer(t[q], t[q + 1], t[q + 2]); if (!c) continue; voix[c] = (voix[c] || 0) + 1; dit[c] = q; n++; }
            if (n < 5) continue; let g = null; for (const c in voix) if (!g || voix[c] > voix[g]) g = c; const k = selonLieu(g, lo, la), q = dit[g]; if (!k) continue;
            const ix = x * 32 + (i >> 2) - gx, iy = y * 32 + (j >> 2) - gy; if (ix >= 0 && iy >= 0 && ix < G.w && iy < G.h) G.c[iy * G.w + ix] = k;
            n2.set(k, (n2.get(k) || 0) + 1); total++; let m = teintes.get(k); if (!m) teintes.set(k, m = new Map()); const h = (t[q] >> 4) << 8 | (t[q + 1] >> 4) << 4 | t[q + 2] >> 4; m.set(h, (m.get(h) || 0) + 1);
          }
        }
      }
      // La pastille prend la teinte la plus fréquente de l'époque dans cette vue : celle que l'on a sous les yeux.
      const teinte = k => { const h = [...teintes.get(k)].sort((a, b) => b[1] - a[1])[0][0]; return `rgb(${(h >> 8) * 16 + 8}, ${(h >> 4 & 15) * 16 + 8}, ${(h & 15) * 16 + 8})`; };
      grille = G;
      return total < 6 ? [] : [...n2].map(([k, v]) => [k, v / total]).filter(l => l[1] > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, v, teinte(k)]);
    }
    const pastille = (e, t) => pres() ? `<i class="ge-l">${e[3].split(',')[0] || '·'}</i>` : `<i style="background:${t || e[4]}"></i>`;
    function dessiner(l) {
      const e = choisie && PAR.get(choisie), ici = l.some(x => x[0] === choisie);
      carte.classList.toggle('reduite', reduite); carte.querySelector('.ge-pli').textContent = reduite ? 'Légende' : '×'; carte.querySelector('.ge-pli').setAttribute('aria-label', reduite ? 'Ouvrir la légende de la carte géologique' : 'Réduire la légende');
      carte.querySelector('.ge-liste').innerHTML = l.length ? l.map(([k, p, t]) => { const x = PAR.get(k); return `<button data-k="${k}" aria-pressed="${k === choisie}">${pastille(x, t)}${x[1]}<small>${Math.max(1, Math.round(100 * p))} %</small></button>`; }).join('') : '<p>Pas de carte géologique dans cette vue.</p>';
      carte.querySelector('.ge-dire').innerHTML = e && ici ? `<b>${e[1]}</b> · ${e[2]}. ${e[5]}${pres() && e[3] ? ` Sur la carte : ${e[3].split(', ').map(x => `<b>${x}</b>`).join(', ')}, suivi${e[3].includes(',') ? 's' : ''} d'un chiffre ou d'une lettre.` : ''}` : l.length ? (pres() ? 'De près, chaque feuille a ses couleurs : c\'est la lettre écrite dessus qui dit l\'âge. Touche une époque, ou un point de la carte.' : 'Une couleur par époque. Touche une époque pour la lire, ou un point de la carte.') : '';
    }
    let derniere = [];
    async function maj() { if (!allumee || app.active) return; const moi = ++tour, l = await vue(); if (moi !== tour || !allumee || app.active) return; derniere = l; dessiner(l); poser(l); }

    /* ---------- Les étiquettes et leur trait de rappel ---------- */
    let nommer = true, etiquettes = [], voile = null; try { nommer = localStorage.getItem('geologie:noms') !== 'non'; } catch (e) { /* sans mémoire */ }
    // Les grandes zones d'une même époque dans la vue : [{ k, taille, cellules : [{ d, lon, lat }] }], la distance d au bord en cases.
    function zones() {
      const { w, h, z, gx, gy } = grille; let c = grille.c;
      // Les cases muettes (un trait, une lettre) et les cases seules prennent l'époque de leurs voisines.
      for (let passe = 0; passe < 2; passe++) { const n = c.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = {}; let m = ''; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; const k = c[b * w + a]; if (!k) continue; v[k] = (v[k] || 0) + (i || j ? 1 : 1.5); if (!m || v[k] > v[m]) m = k; } if (m && (c[y * w + x] ? v[m] >= 5 : v[m] >= 3)) n[y * w + x] = m; } c = n; }
      const vu = new Uint8Array(w * h), Z = [];
      for (let o = 0; o < w * h; o++) {
        if (vu[o] || !c[o]) continue; const k = c[o], pile = [o], l = []; vu[o] = 1;
        while (pile.length) { const q = pile.pop(), x = q % w, y = (q - x) / w; l.push(q); for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (a < 0 || b < 0 || a >= w || b >= h) continue; const t = b * w + a; if (!vu[t] && c[t] === k) { vu[t] = 1; pile.push(t); } } }
        if (l.length < 12) continue;
        // Distance au bord de la zone, par vagues ; le cadre de la vue n'est pas un bord.
        const D = new Map(l.map(q => [q, 0])); let front = l.filter(q => { const x = q % w, y = (q - x) / w; return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !D.has(b * w + a)); }), d = 1;
        front.forEach(q => D.set(q, 1)); while (front.length) { d++; const s2 = []; for (const q of front) { const x = q % w, y = (q - x) / w; for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const t = b * w + a; if (a >= 0 && b >= 0 && a < w && b < h && D.get(t) === 0) { D.set(t, d); s2.push(t); } } } front = s2; }
        Z.push({ k, taille: l.length, cellules: l.map(q => { const x = q % w, y = (q - x) / w; return { d: D.get(q) || 99, lon: LON((gx + x + 0.5) / 32, z), lat: LAT((gy + y + 0.5) / 32, z) }; }) });
      }
      return Z.sort((a, b) => b.taille - a.taille);
    }
    const recouvre = (a, b, m) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m;
    // Ce que l'interface couvre : ni point ni étiquette dessous.
    const caches = () => [...document.querySelectorAll('.titre, .cartes, .outils .groupe, .outils > button, .geolegende, .bas, .rechbureau, .repere, .vigipastille, .enseigne')].map(e => e.getBoundingClientRect()).filter(r => r.width > 4 && r.height > 4).map(r => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }));
    /* Un point sur l'eau ne dit rien du terrain : on l'écarte. La mer est à 0 ou sans relevé ; un lac est plat au centimètre
       sur 200 m. Les altitudes de l'IGN, en une seule demande pour toutes les places possibles. */
    const secGarde = new Map(), cleSec = p => p.ll[0].toFixed(4) + ',' + p.ll[1].toFixed(4);
    async function aSec(l) {
      const neufs = l.filter(p => !secGarde.has(cleSec(p))), dx = p => 0.0018 / Math.cos(p.ll[1] * RAD), pts = neufs.flatMap(p => [p.ll, [p.ll[0] + dx(p), p.ll[1]], [p.ll[0], p.ll[1] + 0.0018]]);
      if (pts.length) {
        const coupe = window.AbortController ? new AbortController() : null, t = setTimeout(() => coupe && coupe.abort(), 9000);   // mieux vaut une étiquette en retard qu'un « Quaternaire » posé sur la mer ; au-delà, on s'en passe
        try {
          const j = await (await fetch(`${S.GEOPF}/altimetrie/1.0/calcul/alti/rest/elevation.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: coupe ? coupe.signal : undefined, body: JSON.stringify({ resource: 'ign_rge_alti_wld', delimiter: '|', zonly: 'true', lon: pts.map(p => p[0].toFixed(4)).join('|'), lat: pts.map(p => p[1].toFixed(4)).join('|') }) })).json(), z = j.elevations;
          if (z && z.length === pts.length) { if (secGarde.size > 1500) secGarde.clear(); neufs.forEach((p, i) => { const [a, b, c] = z.slice(3 * i, 3 * i + 3); secGarde.set(cleSec(p), a > 0.3 && !(Math.abs(a - b) < 0.06 && Math.abs(a - c) < 0.06)); }); }
        } catch (e) { /* sans les altitudes : toutes les places restent */ } finally { clearTimeout(t); }
      }
      return l.filter(p => secGarde.get(cleSec(p)) !== false);
    }
    let tourNoms = 0;
    async function poser(l) {
      const moi = ++tourNoms; vider(); if (!nommer || !grille || !l.length) return;
      if (!voile) {
        voile = document.createElement('div'); voile.className = 'geonoms'; voile.innerHTML = '<svg aria-hidden="true"></svg>'; map.getContainer().append(voile); map.on('move', suivre);
        voile.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; e.stopPropagation(); choisie = b.dataset.k; reduite = false; dessiner(derniere); const x = carte.querySelector('.ge-liste [aria-pressed="true"]'); if (x) x.parentNode.scrollTo({ left: x.offsetLeft - 12, behavior: 'smooth' }); });
      }
      const cv = map.getCanvas().getBoundingClientRect(), L = cv.width, H = cv.height, max = Math.max(4, Math.min(9, Math.round(L * H / 52000)));
      const murs = caches().map(r => ({ x0: r.x0 - cv.left, x1: r.x1 - cv.left, y0: r.y0 - cv.top, y1: r.x1 - r.x0 > L * 0.6 && r.y0 - cv.top > H / 2 ? H : r.y1 - cv.top }));   // sous la légende du téléphone, il ne reste pas la place de lire
      const metres = 156543.03 * 8 * Math.cos(map.getCenter().lat * RAD) / N(grille.z), dmin = Math.max(2, Math.ceil(800 / metres)), teinte = new Map(l.map(x => [x[0], x[2]])), nb = {}, choix = [];
      for (const Z of zones()) {
        if (choix.length >= max + 5) break; if ((nb[Z.k] || 0) >= 3 || !teinte.has(Z.k)) continue;
        // Les bonnes places de la zone, loin de ses bords, du cadre et de l'interface ; six au plus, écartées les unes des autres.
        const bons = [], pas = Math.max(1, Math.floor(Z.cellules.length / 500));
        for (let i = 0; i < Z.cellules.length; i += pas) {
          const c = Z.cellules[i]; if (c.d < dmin) continue; const p = map.project([c.lon, c.lat]); if (p.x < 14 || p.y < 14 || p.x > L - 14 || p.y > H - 14) continue;
          let e = Math.min(p.x, p.y, L - p.x, H - p.y, 90); for (const r of murs) e = Math.min(e, Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.y0 - p.y, 0, p.y - r.y1))); if (e < 12) continue;
          bons.push({ v: Math.min(c.d, 12) * 6 + Math.min(e, 60) * 0.5, x: p.x, y: p.y, ll: [c.lon, c.lat] });
        }
        if (bons.length * pas < 6) continue; bons.sort((a, b) => b.v - a.v); const l6 = []; for (const b of bons) { if (l6.length >= 6) break; if (l6.every(q => Math.hypot(q.x - b.x, q.y - b.y) > 42)) l6.push(b); }
        nb[Z.k] = (nb[Z.k] || 0) + 1; choix.push({ k: Z.k, l: l6 });
      }
      const secs = new Set(await aSec(choix.flatMap(c => c.l))); if (moi !== tourNoms || !allumee || app.active) return;
      const ancres = [], poses = {};
      for (const c of choix) {
        if (ancres.length >= max) break; if ((poses[c.k] || 0) >= 2) continue; let m = null;
        for (const b of c.l) { if (!secs.has(b)) continue; const p = map.project(b.ll); let v = b.v; for (const a of ancres) { const q = Math.hypot(a.x - p.x, a.y - p.y); if (q < 46) v -= 200; else if (q < 130) v -= (130 - q) * 0.5; } if (v > 0 && (!m || v > m.v)) m = { k: c.k, v, x: p.x, y: p.y, ll: b.ll }; }
        if (m) { ancres.push(m); poses[c.k] = (poses[c.k] || 0) + 1; }
      }
      const pris = [], traits = [];
      for (const a of ancres) {
        const e = PAR.get(a.k), b = document.createElement('button'); b.dataset.k = a.k; b.innerHTML = `${pastille(e, teinte.get(a.k))}<span>${COURT[a.k][0]}<small>${COURT[a.k][1]}</small></span>`; voile.append(b);
        const w = b.offsetWidth, h = b.offsetHeight; let m = null;
        /* La place de l'étiquette : autour du point, au bout d'un trait court, sans rien couvrir ; à défaut, elle s'éloigne. */
        for (const R of [24, 40, 62, 92]) for (let t = 0; t < 16; t++) {
          const an = t * Math.PI / 8, ux = Math.cos(an), uy = -Math.sin(an), bx = a.x + ux * R, by = a.y + uy * R, x0 = ux > 0.38 ? bx : ux < -0.38 ? bx - w : bx - w / 2, y0 = Math.abs(ux) > 0.38 && Math.abs(uy) < 0.93 ? by - h / 2 : uy < 0 ? by - h : by, r = { x0, y0, x1: x0 + w, y1: y0 + h };
          if (x0 < 6 || y0 < 6 || r.x1 > L - 6 || r.y1 > H - 6 || murs.some(q => recouvre(r, q, 4)) || pris.some(q => recouvre(r, q, 5))) continue;
          let cout = R * 0.6 + (uy > 0.1 ? 7 : 0) + (ux < -0.1 ? 3 : 0);
          for (const q of ancres) if (q.x > x0 - 9 && q.x < r.x1 + 9 && q.y > y0 - 9 && q.y < r.y1 + 9) cout += q === a ? 400 : 90;
          for (const q of traits) if (croise(a.x, a.y, bx, by, ...q)) cout += 80; for (const q of traits) if (coupe(q, r)) cout += 60; for (const q of pris) if (coupe([a.x, a.y, bx, by], q)) cout += 90;
          if (!m || cout < m.cout) m = { cout, x0, y0, r, bx, by };
        }
        if (!m || m.cout > 170) { b.remove(); continue; }
        pris.push(m.r); traits.push([a.x, a.y, m.bx, m.by]); etiquettes.push({ el: b, ll: a.ll, dx: m.x0 - a.x, dy: m.y0 - a.y, tx: m.bx - a.x, ty: m.by - a.y });
      }
      suivre();
    }
    const cote = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax), croise = (a, b, c, d, e, f, g, h) => cote(a, b, c, d, e, f) * cote(a, b, c, d, g, h) < 0 && cote(e, f, g, h, a, b) * cote(e, f, g, h, c, d) < 0;
    const coupe = (q, r) => { for (let i = 1; i < 8; i++) { const x = q[0] + (q[2] - q[0]) * i / 8, y = q[1] + (q[3] - q[1]) * i / 8; if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return true; } return false; };
    // Pendant que la carte bouge, chaque étiquette suit son point ; elle est replacée quand la carte s'arrête.
    function suivre() {
      if (!etiquettes.length || !voile) return; let t = '';
      for (const e of etiquettes) { const p = map.project(e.ll), x = p.x, y = p.y; e.el.style.transform = `translate(${(x + e.dx).toFixed(1)}px, ${(y + e.dy).toFixed(1)}px)`; const d = `M${x.toFixed(1)} ${y.toFixed(1)}L${(x + e.tx).toFixed(1)} ${(y + e.ty).toFixed(1)}`; t += `<path class="gn-b" d="${d}"/><path class="gn-t" d="${d}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6"/>`; }
      voile.firstChild.innerHTML = t;
    }
    function vider() { etiquettes.forEach(e => e.el.remove()); etiquettes = []; if (voile) voile.firstChild.innerHTML = ''; }
    function creer() {
      carte = document.createElement('div'); carte.className = 'geolegende'; carte.innerHTML = '<div class="ge-tete"><span>Géologie de la vue</span><button class="ge-noms" title="Le nom des terrains sur la carte">Noms sur la carte</button><button class="ge-pli"></button></div><div class="ge-liste"></div><p class="ge-dire"></p>'; document.body.append(carte);
      carte.querySelector('.ge-pli').onclick = () => { reduite = !reduite; try { localStorage.setItem('geologie:legende', reduite ? 'non' : 'oui'); } catch (e) { /* sans mémoire */ } dessiner(derniere); poser(derniere); };
      const bn = carte.querySelector('.ge-noms'); bn.setAttribute('aria-pressed', String(nommer)); bn.onclick = () => { nommer = !nommer; bn.setAttribute('aria-pressed', String(nommer)); try { localStorage.setItem('geologie:noms', nommer ? 'oui' : 'non'); } catch (e) { /* sans mémoire */ } poser(derniere); };
      carte.querySelector('.ge-liste').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; choisie = choisie === b.dataset.k ? null : b.dataset.k; dessiner(derniere); };
      map.on('moveend', maj);
    }
    return {
      montrer(oui) { allumee = oui; if (oui && !carte) creer(); if (!carte) return; carte.hidden = !oui || !!app.active; if (oui && !app.active) { dessiner(derniere); maj(); } else { tour++; tourNoms++; vider(); } },
      async point(ll) {
        const r = await lire(ll.lng, ll.lat); if (!r) return null; const e = PAR.get(r.k); choisie = r.k; if (carte && !carte.hidden) dessiner(derniere);
        const lue = carte && !carte.hidden && !reduite && derniere.some(x => x[0] === r.k);   // la légende, ouverte, raconte déjà cette époque
        return `<b>${e[1]}</b>${r.part < 0.6 ? ' probable' : ''} : ${e[2]}${lue ? '' : '<br>' + e[5]}<br><i>lu sur la carte au millionième, à 1 km près</i>`;
      },
      lire, vue, EPOQUES
    };
  };
})();
