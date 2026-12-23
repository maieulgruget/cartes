/* Lire le fond « Géologie ». Les cartes du BRGM arrivent en images : pas de légende, rien à toucher. Mais la carte au millionième
   a une couleur fixe par époque, sur toute la France : ce module lit cette couleur dans l'image.

     Socle.geologie(app) → { montrer(oui), point(ll) → Promise<ligne | null> }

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
    ['pc', 'Permien et Carbonifère', '359 à 252 millions d\'années', 'r, h', '#7f9f8c', 'Grès, schistes et charbon, au pied d\'une haute chaîne aujourd\'hui usée.'],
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
  // Couleurs relevées sur l'image → époque. Les verts et bruns sombres sont les mêmes teintes sous les hachures de la carte.
  const PALETTE = [['#eaf6e5', 'quat'], ['#e4ece8', 'quat'], ['#eaf6ea', 'quat'], ['#dfe6f0', 'quat'], ['#eef0e2', 'quat'], ['#f3f4e4', 'quat'], ['#eceee0', 'quat'], ['#e6ebf4', 'quat'], ['#d3dbe6', 'quat'], ['#aab9cb', 'quat'], ['#bccad8', 'quat'], ['#96a8be', 'quat'], ['#f1ebc3', 'plio'], ['#f6eac6', 'plio'], ['#ecdca1', 'plio'], ['#f5f398', 'mio'], ['#f6f6be', 'mio'], ['#f1f40f', 'oligo'], ['#e6d428', 'eoc'], ['#f6de24', 'eoc'], ['#e6b335', 'eoc'],
    ['#aad58b', 'cs'], ['#aede8a', 'cs'], ['#cae2c0', 'cs'], ['#cedf8a', 'cs'], ['#60a833', 'ci'], ['#66ae2a', 'ci'], ['#5f9042', 'ci'], ['#b1dee4', 'ju'], ['#aedeea', 'ju'], ['#66bcd2', 'ju'], ['#66c6de', 'ju'], ['#219ab8', 'li'], ['#128aa2', 'li'], ['#3a7e99', 'li'],
    ['#b772ad', 'tr'], ['#dd9cc3', 'tr'], ['#ba8ac0', 'tr'], ['#c666ae', 'tr'], ['#deaed2', 'tr'], ['#de72ae', 'br'], ['#e591a1', 'br'], ['#f6a2a2', 'br'], ['#f29cc4', 'br'],
    ['#96ae96', 'pc'], ['#96a27e', 'pc'], ['#8f9870', 'pc'], ['#a4986a', 'pc'], ['#b4a47c', 'pc'], ['#a2b8a0', 'pc'], ['#68a19b', 'pt'], ['#66aea2', 'pt'], ['#5aa296', 'pt'], ['#a2520f', 'dev'], ['#7c481b', 'dev'], ['#3f775e', 'pa'], ['#427e66', 'pa'], ['#587434', 'pa'], ['#405a39', 'pa'],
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
    if ((k === 'pt' || k === 'pc' || k === 'pa' || k === 'og' || k === 'gr' || k === 'dev') && lat > 45.4 && lat < 47.2 && lon > 5.1 && lon < Math.min(6.4, 6.05 + lat - 45.5)) return '';
    if (k === 'tr') return armorique && !(lon > -1.75 && lon < -1.1 && lat > 49.2) ? 'br' : 'tr';   // le Trias du Cotentin reste du Trias
    if (k === 'br') return armorique ? 'br' : 'og';
    if (k === 'pt') return alpes || corse ? 'sl' : 'pc';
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
    const map = app.map; let carte = null, choisie = null, tour = 0, reduite = false, allumee = false; try { reduite = localStorage.getItem('geologie:legende') === 'non'; } catch (e) { /* sans mémoire */ }
    const pres = () => map.getZoom() >= 10.5;
    // Les époques de la vue et leur part, lues au millionième.
    async function vue() {
      const b = map.getBounds(), o = Math.max(-5.3, b.getWest()), e = Math.min(9.7, b.getEast()), s = Math.max(41.2, b.getSouth()), n = Math.min(51.2, b.getNorth()); if (e <= o || n <= s) return [];
      let z = 11; while (z > 5 && (X(e, z) - X(o, z)) * (Y(s, z) - Y(n, z)) > 14) z--;
      const x0 = X(o, z) * 128, x1 = X(e, z) * 128, y0 = Y(n, z) * 128, y1 = Y(s, z) * 128, demandes = []; for (let x = Math.floor(x0 / 128); x <= Math.floor(x1 / 128); x++) for (let y = Math.floor(y0 / 128); y <= Math.floor(y1 / 128); y++) demandes.push(tuile(z, x, y).then(t => [x, y, t]));
      const n2 = new Map(), teintes = new Map(); let total = 0;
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
            n2.set(k, (n2.get(k) || 0) + 1); total++; let m = teintes.get(k); if (!m) teintes.set(k, m = new Map()); const h = (t[q] >> 4) << 8 | (t[q + 1] >> 4) << 4 | t[q + 2] >> 4; m.set(h, (m.get(h) || 0) + 1);
          }
        }
      }
      // La pastille prend la teinte la plus fréquente de l'époque dans cette vue : celle que l'on a sous les yeux.
      const teinte = k => { const h = [...teintes.get(k)].sort((a, b) => b[1] - a[1])[0][0]; return `rgb(${(h >> 8) * 16 + 8}, ${(h >> 4 & 15) * 16 + 8}, ${(h & 15) * 16 + 8})`; };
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
    async function maj() { if (!allumee || app.active) return; const moi = ++tour, l = await vue(); if (moi !== tour || !allumee) return; derniere = l; dessiner(l); }
    function creer() {
      carte = document.createElement('div'); carte.className = 'geolegende'; carte.innerHTML = '<div class="ge-tete"><span>Géologie de la vue</span><button class="ge-pli"></button></div><div class="ge-liste"></div><p class="ge-dire"></p>'; document.body.append(carte);
      carte.querySelector('.ge-pli').onclick = () => { reduite = !reduite; try { localStorage.setItem('geologie:legende', reduite ? 'non' : 'oui'); } catch (e) { /* sans mémoire */ } dessiner(derniere); };
      carte.querySelector('.ge-liste').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; choisie = choisie === b.dataset.k ? null : b.dataset.k; dessiner(derniere); };
      map.on('moveend', maj);
    }
    return {
      montrer(oui) { allumee = oui; if (oui && !carte) creer(); if (!carte) return; carte.hidden = !oui || !!app.active; if (oui && !app.active) { dessiner(derniere); maj(); } },
      async point(ll) {
        const r = await lire(ll.lng, ll.lat); if (!r) return null; const e = PAR.get(r.k); choisie = r.k; if (carte && !carte.hidden) dessiner(derniere);
        const lue = carte && !carte.hidden && !reduite && derniere.some(x => x[0] === r.k);   // la légende, ouverte, raconte déjà cette époque
        return `<b>${e[1]}</b>${r.part < 0.6 ? ' probable' : ''} : ${e[2]}${lue ? '' : '<br>' + e[5]}<br><i>lu sur la carte au millionième, à 1 km près</i>`;
      },
      lire, vue, EPOQUES
    };
  };
})();
