// Un hiver inventé, pour essayer l'outil et contrôler le repérage. Aucun chiffre n'est une mesure.
// Le tirage est fixe : la page montre toujours le même hiver. L'année 2099 sert à ne jamais le confondre avec un vrai relevé.
import { soleil, enUtc, PAS } from './calcul.js';
const hasard = g => () => { g |= 0; g = g + 0x6D2B79F5 | 0; let t = Math.imul(g ^ g >>> 15, 1 | g); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const JOUR0 = Date.UTC(2099, 11, 1) / 864e5, JOURS = 90;
// creux : refroidissement possible (°C) ; tau : temps pour se remplir (h) ; garde : part du froid gardée le jour ; abri : résistance au vent (0 à 1)
const CREUX = { STATIC0305: [27, 3.4, .55, .7], STATIC0015: [21, 3.0, .15, .55], '000ZE': [18, 3.2, .1, .45], '000FD': [16, 5.0, .15, .4], STATIC0213: [20, 2.9, .3, .65], '000UF': [13, 3.3, .1, .5], '000XG': [8, 5, 0, .3] };
export function hiverFictif(stations) {
  const h = hasard(20991201), gauss = () => Math.sqrt(-2 * Math.log(1 - h())) * Math.cos(6.2832 * h());
  const t0 = enUtc(JOUR0 * 1440 + 12 * 60), n = JOURS * 144, fin = t0 + n * PAS;
  // Le temps qu'il fait, commun à tous : des périodes calmes et claires, puis des périodes agitées
  const temps = []; let t = t0, clair = false, froid = 0;
  while (t < fin) { const d = (clair ? 26 + 110 * h() ** 1.5 : 18 + 75 * h()) * 60; froid = .55 * froid + (clair ? -2.5 : 1.2) + 2.2 * gauss(); temps.push({ de: t, a: t + d, clair, froid }); t += d; clair = !clair; }
  const series = {}, verite = {};
  for (const s of stations) {
    const [P, tau, garde, abri] = CREUX[s.id] || [3.5 + 2 * h(), 6, 0, .2], V = verite[s.id] = { plongees: [], lachers: [] };
    const ciel = []; // la même météo, décalée d'un lieu à l'autre
    for (const p of temps) ciel.push({ ...p, de: p.de + (p.de === t0 ? 0 : 45 * gauss() * (p.clair ? 1.6 : 1)) });
    for (let i = 0; i < ciel.length; i++) ciel[i].a = i + 1 < ciel.length ? ciel[i + 1].de : fin;
    // Coups de vent courts dans les nuits claires
    const bouffees = []; for (const p of ciel) if (p.clair) { let u = p.de + 300 * h(); while (u < p.a) { u += 60 * (7 + 30 * h()); if (h() > abri && u < p.a) bouffees.push({ de: u, a: u + 20 + 50 * h() }); } }
    let q = 0, reg = 0, hr = 0, k = 0, dehors = true, vers = null; const S = series[s.id] = { t: [], T: [], H: [], D: [], V: [] }, soleils = {};
    const reprise = 60 * (1 + 3 * h()), trou = t0 + (10 + 70 * h()) * 1440, dureeTrou = 60 * (4 + 40 * h());
    for (let i = 0; i < n; i++) {
      const u = t0 + i * PAS, j = Math.floor((u + 60) / 1440), so = soleils[j] ||= soleil(s.lat, s.lon, j); while (k + 1 < ciel.length && u >= ciel[k].a) k++;
      const c = ciel[k], jour = Math.max(0, Math.sin(Math.PI * (u - so.lever) / (so.coucher - so.lever))) * (u > so.lever && u < so.coucher), b = bouffees.find(w => u >= w.de && u < w.a);
      reg += (c.froid - reg) * .01; const nuit = u < so.lever + 30 || u > so.coucher - 20, pousse = c.clair && nuit && !b;
      const dq = pousse ? (P - q) / (tau * 6) : -q * (c.clair ? jour * (1 - garde) * .055 + (b ? .1 * (1 - abri) + .02 : 0) : (.09 + .22 * (1 - abri))); const avant = q; q = Math.max(0, q + dq);
      if (pousse && dehors && q < .35 * P) { vers = { t: u, q0: q }; V.plongees.push(vers); } if (vers && pousse) vers.dq = q - vers.q0; dehors = !pousse;
      if (!c.clair && avant > 5 && i && u - c.de < PAS) V.lachers.push({ t: u, q: avant });
      const base = 6 - s.alt * .0058 + reg + (c.clair ? 5.5 : 2) * jour - (c.clair ? 1.2 : 0) * (1 - jour);
      const T = base - q + .12 * gauss(); if (h() < .03 || (u > trou && u < trou + dureeTrou)) continue;
      const H = Math.max(35, Math.min(100, (c.clair ? 88 : 95) - 34 * jour * (c.clair ? 1 : .4) + (hr = .95 * hr + .5 * gauss()))), g = Math.log(H / 100) + 17.6 * T / (243 + T);
      S.t.push(u); S.T.push(Math.round(T * 10) / 10); S.H.push(Math.round(H)); S.D.push(Math.round(243 * g / (17.6 - g) * 10) / 10); S.V.push(NaN);
    }
  }
  return { series, verite, noms: {} };
}
