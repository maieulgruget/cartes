// Lecture des exports d'Infoclimat et repérage des moments d'une nuit. Aucun accès à la page : ce fichier se teste aussi avec Node.
export const PAS = 10;                  // minutes entre deux points de la grille
const TROU = 60;                        // au-delà d'une heure sans relevé, on ne relie plus
const JOUR = 1440, CHAMPS = { temperature: 'T', humidite: 'H', point_de_rosee: 'D', vent_moyen: 'V' };
export const BORNES = { T: [-60, 50], H: [0, 101], D: [-80, 40], V: [0, 300] };

// --- Heure : tout est en minutes UTC depuis 1970 ; l'heure affichée est celle de Paris.
const cacheDst = {};
function ete(annee) { return cacheDst[annee] ||= [2, 9].map(m => { const d = new Date(Date.UTC(annee, m + 1, 0, 1)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d / 6e4; }); }
export function decalage(t) { const [a, b] = ete(new Date(t * 6e4).getUTCFullYear()); return t >= a && t < b ? 120 : 60; }
export const enLocal = t => t + decalage(t);
export function enUtc(l) { const t = l - 60; return l - decalage(t); }
export const nuitDe = t => Math.floor((enLocal(t) - 17 * 60) / JOUR);              // numéro du jour où la nuit commence
export const debutNuit = n => enUtc(n * JOUR + 17 * 60), AVANT = 120, LARGE = JOUR + AVANT;   // on montre la nuit dès 15 h : une plongée peut partir avant 17 h

// --- Lecture
export function lireExport(texte) {
  const noms = {}, S = {}; let col = null, lues = 0, ecartees = 0;
  for (const brute of texte.split('\n')) {
    const l = brute.trimEnd(); if (!l) continue;
    if (l[0] === '#') { const m = l.match(/^#\s*([0-9A-Za-z]{4,12})\s*:\s*(.+)$/); if (m && !/^(METADATA|Source)$/i.test(m[1])) noms[m[1]] = m[2].trim(); continue; }
    const p = l.split(';');
    if (p[0] === 'station_id') { if (!col) { col = {}; p.forEach((n, i) => { if (CHAMPS[n]) col[CHAMPS[n]] = i; }); col.t = p.indexOf('dh_utc'); } continue; }
    if (!col || col.t < 0 || col.T === undefined) throw new Error('format');
    const d = p[col.t], t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +d.slice(11, 13), +d.slice(14, 16)) / 6e4;
    if (!Number.isFinite(t)) { ecartees++; continue; }
    const s = S[p[0]] ||= { t: [], T: [], H: [], D: [], V: [] }; s.t.push(t); lues++;
    for (const c of 'THDV') { const v = p[col[c]], x = v === undefined || v === '' ? NaN : +v; s[c].push(x >= BORNES[c][0] && x <= BORNES[c][1] ? x : NaN); }
    if (Number.isNaN(s.D.at(-1)) && s.H.at(-1) > 0) { const T = s.T.at(-1), k = Math.log(s.H.at(-1) / 100) + 17.62 * T / (243.12 + T); s.D[s.D.length - 1] = 243.12 * k / (17.62 - k); }   // point de rosée absent de l'export : formule de Magnus, sur l'eau
  }
  if (!col) throw new Error('format');
  return { noms, series: S, lues, ecartees };
}
/** Réunit deux séries d'une même station : la seconde l'emporte sur une même minute. */
export function reunir(a, b) {
  const m = new Map(); for (const s of [a, b]) if (s) for (let i = 0; i < s.t.length; i++) m.set(s.t[i], [s.T[i], s.H[i], s.D[i], s.V[i]]);
  const t = [...m.keys()].sort((x, y) => x - y), r = { t: Float64Array.from(t) };
  'THDV'.split('').forEach((c, k) => { r[c] = Float32Array.from(t, q => m.get(q)[k]); }); return r;
}
/** Grille régulière de dix minutes, trait droit entre deux relevés, vide au-delà d'une heure. */
export function grille(s) {
  if (!s.t.length) return null;
  const t0 = Math.ceil(s.t[0] / PAS) * PAS, n = Math.floor((s.t.at(-1) - t0) / PAS) + 1; if (n < 2) return null;
  const g = { t0, n };
  for (const c of 'THDV') {
    const y = g[c] = new Float32Array(n).fill(NaN); let a = -1;
    for (let i = 0; i < s.t.length; i++) {
      if (Number.isNaN(s[c][i])) continue;
      if (a < 0) { const k = (s.t[i] - t0) / PAS; if (Number.isInteger(k) && k >= 0) y[k] = s[c][i]; }
      else if (s.t[i] - s.t[a] <= TROU) for (let k = Math.max(0, Math.ceil((s.t[a] - t0) / PAS)); k < n && t0 + k * PAS <= s.t[i]; k++) y[k] = s[c][a] + (s[c][i] - s[c][a]) * (t0 + k * PAS - s.t[a]) / (s.t[i] - s.t[a]);
      else { const k = (s.t[i] - t0) / PAS; if (Number.isInteger(k) && k >= 0 && k < n) y[k] = s[c][i]; }
      a = i;
    }
  }
  return g;
}
export const val = (g, c, t) => { const x = (t - g.t0) / PAS, i = Math.floor(x); if (i < 0 || i >= g.n) return NaN; const a = g[c][i]; if (x === i) return a; const b = i + 1 < g.n ? g[c][i + 1] : NaN; return a + (b - a) * (x - i); };
/** Vitesse en °C par heure, sur les trente minutes centrées. */
export function vitesse(g, t) { const a = val(g, 'T', t - 15), b = val(g, 'T', t + 15); return (b - a) * 2; }

// --- Soleil : lever et coucher (UTC, à deux minutes près), sans tenir compte du relief
export function soleil(lat, lon, jour) {
  const r = Math.PI / 180, n = jour + 2440588 - 2451545 + .0008, J = n - lon / 360, M = (357.5291 + .98560028 * J) % 360;
  const C = 1.9148 * Math.sin(M * r) + .02 * Math.sin(2 * M * r) + .0003 * Math.sin(3 * M * r), L = (M + C + 282.9372) % 360;
  const midi = 2451545 + J + .0053 * Math.sin(M * r) - .0069 * Math.sin(2 * L * r), d = Math.asin(Math.sin(L * r) * Math.sin(23.4397 * r));
  const H = Math.acos((Math.sin(-.833 * r) - Math.sin(lat * r) * Math.sin(d)) / (Math.cos(lat * r) * Math.cos(d))) / r;
  const m = j => (j - 2440587.5) * JOUR; return { lever: m(midi - H / 360), coucher: m(midi + H / 360) };
}

// --- Les moments d'une nuit
/** Le plus fort épisode de baisse (sens -1) ou de hausse (sens 1) entre a et b : celui qui dépasse le plus la vitesse « seuil » (°C/h) sur sa durée. */
function episode(g, a, b, sens, seuil) {
  let i0 = Math.max(0, Math.ceil((a - g.t0) / PAS)), i1 = Math.min(g.n - 1, Math.floor((b - g.t0) / PAS)), somme = 0, d = i0, m = null;
  for (let i = i0 + 1; i <= i1; i++) {
    const x = sens * (g.T[i] - g.T[i - 1]) - seuil * PAS / 60;
    if (Number.isNaN(x)) { somme = 0; d = i; continue; }
    if (somme <= 0) { somme = 0; d = i - 1; } somme += x;
    if (somme > 0 && (!m || somme > m.score)) m = { score: somme, i: d, j: i };
  }
  if (!m) return null;
  let vif = 0, k = m.i; for (let i = m.i; i + 2 <= m.j || i === m.i; i++) { const q = sens * (g.T[Math.min(i + 2, m.j)] - g.T[i]); if (q > vif) { vif = q; k = i; } }
  const de = g.t0 + m.i * PAS, a_ = g.t0 + m.j * PAS, dT = g.T[m.j] - g.T[m.i];
  return { de, a: a_, dT, vitesse: dT / ((a_ - de) / 60), vif: sens * vif, vifA: g.t0 + k * PAS, score: m.score };
}
function tous(g, a, b, sens, seuil, mini, R = []) {
  if (b - a < 2 * PAS) return R; const e = episode(g, a, b, sens, seuil); if (!e || e.score < mini) return R;
  R.push(e); tous(g, a, e.de, sens, seuil, mini, R); tous(g, e.a, b, sens, seuil, mini, R); return R;
}
export const REGLAGES = { seuil: 2, mini: 2 }, BRUTAL = 4;     // °C par heure, °C, °C en vingt minutes
/** Une nuit, de 17 h à 17 h le lendemain. */
export function moments(g, nuit, { seuil, mini } = REGLAGES) {
  const d = debutNuit(nuit), f = debutNuit(nuit + 1), r = { nuit, d, f }; let n = 0, tm = NaN, Tm = Infinity; const fmin = d + 19 * 60, dix = [0, 0, 0];
  for (let t = d; t <= f; t += PAS) { const T = val(g, 'T', t); if (Number.isNaN(T)) continue; n++; if (t <= fmin && T < Tm) { Tm = T; tm = t; } if (t < f) [-10, -20, -30].forEach((s, k) => { if (T <= s) dix[k] += PAS; }); }
  r.couverture = n / ((f - d) / PAS + 1); r.sous = dix; if (!n || !Number.isFinite(Tm)) return Object.assign(r, { vide: true });
  r.depart = val(g, 'T', d); r.min = { t: tm, T: Tm, bord: tm <= d + PAS };
  const ok = e => e && e.score >= mini ? e : null;
  r.plongee = ok(episode(g, d - AVANT, tm, -1, seuil)); r.lacher = ok(episode(g, tm, f, 1, seuil));
  if (r.plongee) { const p = r.plongee; let bas = Infinity, tb = 0; p.pause = { dT: 0, de: 0 }; for (let t = p.de; t <= p.a; t += PAS) { const T = val(g, 'T', t); if (T <= bas) { bas = T; tb = t; } else if (T - bas > p.pause.dT) p.pause = { dT: T - bas, de: tb }; } }
  if (r.lacher) { r.lacher.brutal = r.lacher.vif >= BRUTAL; r.lacher.quand = r.lacher.brutal ? r.lacher.vifA : r.lacher.de; }
  r.sursauts = r.plongee ? tous(g, d, tm, 1, seuil, mini).sort((x, y) => x.de - y.de) : [];
  return r;
}
/** Le départ de la plongée tient-il quand la vitesse exigée passe de 1,5 à 3 °C/h ? Rend les départs extrêmes, et si elle se perd en route. */
export function solidite(g, nuit) { const D = [1.5, 2, 2.5, 3].map(seuil => moments(g, nuit, { seuil, mini: REGLAGES.mini }).plongee?.de), T = D.filter(d => d !== undefined); return { tot: Math.min(...T), tard: Math.max(...T), perdue: T.length < 4 }; }
/** Pour chaque instant de la nuit, le dixième, la moitié et les neuf dixièmes des autres nuits. */
export function habitudes(g, nuits) { const R = []; for (let k = 0; k <= LARGE / PAS; k++) { const V = nuits.map(n => val(g, 'T', debutNuit(n) - AVANT + k * PAS)).filter(v => v === v).sort((a, b) => a - b), q = p => V[Math.round(p * (V.length - 1))]; R.push(V.length >= 5 ? [q(.1), q(.5), q(.9)] : null); } return R; }
export function nuitsDe(g) { const a = nuitDe(g.t0), b = nuitDe(g.t0 + (g.n - 1) * PAS), R = []; for (let k = a; k <= b; k++) R.push(k); return R; }
