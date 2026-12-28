/* Les sismomètres français lus par la page elle-même, sur le service public d'Epos-France (ws.resif.fr), et le catalogue du BCSF-Rénass. Ni clé, ni serveur à nous. */
import { lireMseed } from './mseed.js';
const WS = 'https://ws.resif.fr/fdsnws/dataselect/1/query', FS = 'https://api.franceseisme.fr/fdsnws/event/1/query', iso = ms => new Date(ms).toISOString().slice(0, 19);
export const HZ = 5, TAILLE = 2048; // direct : 5 valeurs par seconde, près de sept minutes gardées

/** Filtre passe-bande de Butterworth, quatre pôles de chaque côté (formules de Bristow-Johnson). Rend une fonction qui filtre un échantillon à la fois. */
export function bande(bas, haut, fs) {
  const C = []; for (const [f, type] of [[bas, 1], [haut, 0]]) for (const Q of [.541196, 1.306563]) { const w = 2 * Math.PI * f / fs, c = Math.cos(w), a = Math.sin(w) / (2 * Q), a0 = 1 + a, k = type ? (1 + c) / 2 : (1 - c) / 2; C.push([k / a0, (type ? -2 : 2) * k / a0, k / a0, -2 * c / a0, (1 - a) / a0, 0, 0]); }
  return x => { for (const q of C) { const y = q[0] * x + q[5]; q[5] = q[1] * x - q[3] * y + q[6]; q[6] = q[2] * x - q[4] * y; x = y; } return x; };
}
async function demander(L) { const r = await fetch(WS, { method: 'POST', body: L.map(([s, a, b]) => `${s.id.replace('.', ' ')} ${s.loc} ${s.voie} ${iso(a)} ${iso(b)}`).join('\n') + '\n', signal: AbortSignal.timeout(25000) }); if (r.status === 204 || r.status === 404) return []; if (!r.ok) throw new Error('sismomètres : ' + r.status); return lireMseed(await r.arrayBuffer()); }

/** Le direct : chaque sismomètre garde ses dernières minutes, en µm/s, entre 0,1 et 0,9 vibration par seconde. */
export function ecouter(stations, { retard = 60000, cadence = 9000 } = {}) {
  const E = stations.map(s => ({ s, v: new Float32Array(TAILLE).fill(NaN), t: new Float64Array(TAILLE), suite: 0, f: null, x0: 0, chauffe: 0, fin: 0 })), par = new Map(E.map(e => [e.s.id, e])), pas = 1000 / HZ; let tourne = false, minuterie = 0, octets = 0;
  function recevoir(R) { for (const b of R) { const e = par.get(b.id); if (!e || b.debut < e.suite - b.pas / 2) continue; if (!e.f || Math.abs(b.debut - e.suite) > 1.5 * b.pas) { e.f = bande(.1, .9, 1000 / b.pas); e.x0 = b.x[0]; e.chauffe = b.debut + 14000; e.case = 0; } const g = 1e6 / e.s.g; let t = b.debut; for (let i = 0; i < b.x.length; i++, t += b.pas) { const y = e.f((b.x[i] - e.x0) * g), k = Math.floor(t / pas); if (k !== e.case) { e.case = k; if (t > e.chauffe) { e.v[k % TAILLE] = y; e.t[k % TAILLE] = k; } } } e.suite = b.debut + b.x.length * b.pas; e.fin = e.suite; octets += b.x.length; } }
  /** Le réseau se tait parfois des heures : on cherche ses dernières minutes, pour les rejouer. */
  async function reculer() { const n = Date.now(), L = []; for (const e of E.filter((_, i) => i % Math.ceil(E.length / 4) === 0)) for (let m = 10; m <= 720; m += m < 180 ? 10 : 60) L.push([e.s, n - m * 60000, n - m * 60000 + 12000]); const R = await demander(L); if (!R.length) return; D.silence = Math.max(...R.map(b => b.debut)); D.recul = n - D.silence + 330000; D.retard = retard + D.recul; for (const e of E) { e.suite = e.fin = 0; e.f = null; e.t.fill(0); } }
  async function tour() { if (!tourne) return; const n = Date.now() - D.recul; try { const R = await demander(E.map(e => [e.s, Math.max(e.suite + 20, n - 95000), n])); recevoir(R); D.erreur = E.filter(e => n - e.fin < 180000).length >= Math.min(8, E.length) ? '' : 'vide'; if (D.erreur && !D.recul) { await reculer(); if (D.recul) return tour(); } D.pret = true; } catch (q) { D.erreur = String(q.message || q); } D.quand?.(); if (tourne) minuterie = setTimeout(tour, D.erreur ? 15000 : cadence); }
  const D = { E, retard, recul: 0, silence: 0, pret: false, erreur: '', get actif() { return tourne; }, lancer() { if (tourne) return; tourne = true; if (D.recul) { D.recul = D.silence = 0; D.retard = retard; D.pret = false; } clearTimeout(minuterie); tour(); }, arreter() { tourne = false; clearTimeout(minuterie); },
    /** Vitesse du sol (µm/s) à la station i, à l'instant ms ; NaN si elle n'est pas arrivée. */
    lire(i, ms) { const e = E[i], u = ms / pas, k = Math.floor(u), a = k % TAILLE, b = (k + 1) % TAILLE; return e.t[a] === k && e.t[b] === k + 1 ? e.v[a] + (e.v[b] - e.v[a]) * (u - k) : NaN; },
    /** Agitation d'une station sur les vingt secondes avant ms. */
    force(i, ms) { let s = 0, n = 0; for (let q = 0; q < 20000; q += 200) { const v = D.lire(i, ms - q); if (v === v) { s += v * v; n++; } } return n > 40 ? Math.sqrt(s / n) : NaN; } };
  return D;
}

/** Les séismes récents, du plus neuf au plus ancien. Les tirs de carrière sont écartés. */
export async function recents(jours) {
  const r = await fetch(`${FS}?format=json&starttime=${iso(Date.now() - jours * 864e5)}&minlatitude=41&maxlatitude=51.5&minlongitude=-5.6&maxlongitude=10&orderby=time`, { signal: AbortSignal.timeout(20000), cache: 'no-store' }); if (r.status === 204) return []; if (!r.ok) throw new Error('catalogue : ' + r.status);
  return (await r.json()).features.map(f => f.properties).concat().filter(q => q.type === 'earthquake' && q.mag !== null).map(q => { const t = q.description?.fr || '', m = t.match(/proche (?:de |d['’])(.+)$/); return { t: Date.parse(q.time), la: q.latitude, lo: q.longitude, z: Math.max(0, q.depth || 0), m: q.mag, lieu: m ? m[1].replace(/ \(.*/, '') : '', auto: !!q.automatic, url: q.url?.fr }; }).sort((a, b) => b.t - a.t);
}

/** Relit un séisme récent sur les sismomètres qui l'entourent : vitesse du sol par quart de seconde, entre 1 et 9 vibrations par seconde. */
export async function relire(q, stations, km) {
  const R = q.m < 1.5 ? 75 : q.m < 2.2 ? 115 : q.m < 3 ? 190 : q.m < 4 ? 380 : 900, pas = .25, duree = Math.ceil((R / 3.1 + 18) / 5) * 5, n = duree / pas, avant = 25, max = 34; let L = stations.map(s => ({ ...s, d: km([s.lo, s.la], [q.lo, q.la]) })).filter(s => s.d < R).sort((a, b) => a.d - b.d); if (L.length > max) { const p = L.length / max; L = Array.from({ length: max }, (_, i) => L[Math.floor(i * p)]); }
  if (L.length < 4) throw new Error('trop peu de sismomètres autour'); const B = new Map(); for (const b of await demander(L.map(s => [s, q.t - avant * 1000, q.t + (duree + 3) * 1000]))) { if (!B.has(b.id)) B.set(b.id, []); B.get(b.id).push(b); }
  const st = [], V = [], M = []; for (const s of L) { const b = B.get(s.id)?.sort((a, b) => a.debut - b.debut); if (!b) continue; const f = bande(1, Math.min(9, 400 / b[0].pas), 1000 / b[0].pas), x0 = b[0].x[0], bas = new Float32Array(n), haut = new Float32Array(n), vu = new Uint8Array(n), calme = []; let fin = b[0].debut, trou = false; for (const r of b) { if (r.debut < fin - r.pas / 2) continue; if (r.debut > fin + 1.5 * r.pas) trou = true; r.x.forEach((x, i) => { const y = f((x - x0) / s.g * 1e6), t = (r.debut + i * r.pas - q.t) / 1000; if (t > -avant + 12 && t < -.5) calme.push(y * y); const k = Math.floor(t / pas); if (k >= 0 && k < n) { vu[k] = 1; if (y < bas[k]) bas[k] = y; if (y > haut[k]) haut[k] = y; } }); fin = r.debut + r.x.length * r.pas; }
    if (trou || calme.length < 300 || vu.some(x => !x)) continue; const bruit = Math.sqrt(calme.reduce((a, c) => a + c, 0) / calme.length), v = Float32Array.from(bas, (x, i) => Math.max(-x, haut[i])), m = Math.max(...v); st.push({ ...s, max: m, bruit, entendu: m > 5 * bruit }); V.push(v); const e = new Float32Array(2 * n); for (let k = 0; k < n; k++) { e[2 * k] = -Math.sqrt(-bas[k] / m); e[2 * k + 1] = Math.sqrt(haut[k] / m); } M.push(e); }
  if (st.length < 4) throw new Error('enregistrements pas encore arrivés'); return { R, duree, pas, n, st, V, M };
}
