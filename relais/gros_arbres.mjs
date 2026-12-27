/* Les gros arbres d'une forêt, d'après le LiDAR HD de l'IGN, pour les champignons qui vivent sur les vieux troncs.

     node relais/gros_arbres.mjs viroflay

   Lit les forêts publiques de la carte (<carte>/acces.json, écrit par relais/bois_ville.py), puis la hauteur de végétation du
   LiDAR HD (un point par mètre) sur ces seules forêts. Chaque arbre est repéré par la même fonction que le bouton « Arbres »
   des cartes (socle/arbres.js, reperer) : sa hauteur, et la largeur de son houppier. On garde ceux dont le produit des deux
   (mètres × mètres) atteint SEUIL. Écrit <carte>/gros.json :
     { "seuil": 500, "a": [dx, dy, hauteur, largeur, dx, dy, …] }
   positions en cent millièmes de degré, en écarts d'un arbre au suivant, rangés par bandes d'ouest en est ; mètres entiers.

   Pourquoi hauteur × largeur : la hauteur seule ne dit pas l'âge (un taillis de cinquante ans monte aussi haut qu'un vieux
   chêne) ; le houppier suit mieux la grosseur du tronc. Aucun des deux ne mesure le tronc lui-même, ni l'espèce.
   La largeur est plafonnée à 22 m par la fonction de repérage.
   Derrière un mandataire réseau : NODE_USE_ENV_PROXY=1. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url)), carte = process.argv[2]; if (!carte) { console.error('Quelle carte ?'); process.exit(1); }
const SEUIL = 500, COTE = 1000, MARGE = 20, KY = 111320;
const MNH = 'IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G';

// socle/arbres.js s'écrit pour une page : on lui donne juste ce qu'il lui faut pour se lire.
const Socle = { versGeo: (x, y) => [x, y] };
new Function('window', 'document', 'location', readFileSync(join(ICI, '..', 'socle', 'arbres.js'), 'utf8'))({ Socle, innerWidth: 1000, innerHeight: 1000 }, { currentScript: null }, { href: 'http://localhost/' });

const d = JSON.parse(readFileSync(join(ICI, '..', carte, 'acces.json'), 'utf8'));
const ligne = r => { const l = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; l.push([x / 1e5, y / 1e5]); } return l; };
const polys = d.f.filter(([k]) => d.types[k][0] !== 'militaire').flatMap(([, p]) => p.map(an => an.map(ligne)));
const boites = polys.map(p => p[0].reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]));
const dansAnneau = (x, y, a) => { let r = false; for (let i = 0, j = a.length - 1; i < a.length; j = i++) if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) r = !r; return r; };
const dedans = (x, y, l) => l.some(n => dansAnneau(x, y, polys[n][0]) && !polys[n].slice(1).some(t => dansAnneau(x, y, t)));
const B = boites.reduce((b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])], [Infinity, Infinity, -Infinity, -Infinity]);
const KX = KY * Math.cos((B[1] + B[3]) / 2 * Math.PI / 180), N = COTE + 2 * MARGE;

// Les carrés d'un kilomètre qui touchent une forêt : on y cherche un point de forêt tous les 40 m.
const carres = [];
for (let y = B[1]; y < B[3]; y += COTE / KY) for (let x = B[0]; x < B[2]; x += COTE / KX) {
  const x1 = x + COTE / KX, y1 = y + COTE / KY, l = boites.map((b, n) => b[0] < x1 && b[2] > x && b[1] < y1 && b[3] > y ? n : -1).filter(n => n >= 0); if (!l.length) continue;
  let touche = false; for (let i = 0; i < 25 && !touche; i++) for (let j = 0; j < 25; j++) if (dedans(x + (i + 0.5) / 25 * (x1 - x), y + (j + 0.5) / 25 * (y1 - y), l)) { touche = true; break; }
  if (touche) carres.push({ x, y, x1, y1, l });
}
async function hauteurs(c) {
  const mx = MARGE / KX, my = MARGE / KY, b = [c.x - mx, c.y - my, c.x1 + mx, c.y1 + my];
  const u = `https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${MNH}&STYLES=&FORMAT=image/x-bil;bits=32&CRS=EPSG:4326&BBOX=${b[1]},${b[0]},${b[3]},${b[2]}&WIDTH=${N}&HEIGHT=${N}`;
  for (let e = 0; ; e++) {
    try { const r = await fetch(u); if (!r.ok) throw new Error(r.status); const a = await r.arrayBuffer(); if (a.byteLength < N * N * 4) throw new Error('réponse incomplète'); return { z: new Float32Array(a, 0, N * N), b }; }
    catch (err) { if (e === 4) throw err; await new Promise(res => setTimeout(res, 2000 * (e + 1))); }
  }
}
const gros = []; let lus = 0, arbres = 0, vides = 0;
async function file() {
  for (let c; (c = carres.pop());) {
    const { z, b } = await hauteurs(c); let nul = 0; for (const v of z) if (!(v > -50 && v < 100)) nul++; if (nul > 0.5 * z.length) vides++;
    for (const a of Socle.arbres.reperer({ z, w: N, h: N, pas: 1, x0: b[0], y0: b[1], x1: b[2], y1: b[3] }, {})) {
      if (a.lon < c.x || a.lon >= c.x1 || a.lat < c.y || a.lat >= c.y1 || !dedans(a.lon, a.lat, c.l)) continue;
      arbres++; if (a.h * 2 * a.r >= SEUIL) gros.push([Math.round(a.lon * 1e5), Math.round(a.lat * 1e5), Math.round(a.h), Math.round(2 * a.r)]);
    }
    if (++lus % 25 === 0) console.log(`${lus} carrés lus, ${gros.length} gros arbres`);
  }
}
console.log(carres.length + ' carrés à lire'); const total = carres.length;
await Promise.all([file(), file(), file(), file()]);
if (vides > total / 2) { console.error('Le LiDAR HD manque sur plus de la moitié du secteur : rien n\'est écrit.'); process.exit(1); }
gros.sort((a, b) => Math.floor(a[1] / 200) - Math.floor(b[1] / 200) || a[0] - b[0]);
const s = []; let x = 0, y = 0; for (const g of gros) { s.push(g[0] - x, g[1] - y, g[2], g[3]); x = g[0]; y = g[1]; }
writeFileSync(join(ICI, '..', carte, 'gros.json'), JSON.stringify({ seuil: SEUIL, a: s }));
console.log(`${carte} : ${gros.length} gros arbres sur ${arbres} relevés, ${vides} carrés sans LiDAR.`);
