// Tout ce qui se dessine : rubans, axe, courbe détaillée, peau des nuits, nuage de points.
import { PAS, AVANT, LARGE, val, vitesse, enLocal, enUtc } from './calcul.js';
export const NS = '\u202f', MOINS = '\u2212';
export const C = { givre: '#f2f6f9', trait: '#cfdae3', encre: '#17263c', encre2: '#53647a', froid: '#2f5fb3', doux: '#b4531d', autre: '#1c7a6d', nuit: 'rgba(47,75,120,.085)' };
const RAMPE = [[8, [236, 178, 128]], [3, [244, 216, 190]], [0, [226, 232, 238]], [-6, [168, 209, 232]], [-12, [94, 155, 209]], [-18, [51, 101, 178]], [-24, [44, 58, 138]], [-34, [36, 22, 82]]];
function rvb(t) { let i = 0; while (i < RAMPE.length - 2 && t < RAMPE[i + 1][0]) i++; const [a, A] = RAMPE[i], [b, B] = RAMPE[i + 1], u = Math.max(0, Math.min(1, (t - a) / (b - a))); return A.map((v, k) => Math.round(v + (B[k] - v) * u)); }
const HAUT = 10, BAS = -40, TAB = [], TAB3 = []; for (let i = 0; i <= (HAUT - BAS) * 4; i++) { TAB3[i] = rvb(BAS + i / 4); TAB[i] = `rgb(${TAB3[i]})`; }
const rang = t => Math.max(0, Math.min(TAB.length - 1, Math.round((t - BAS) * 4)));
export const teinte = t => TAB[rang(t)], surTeinte = t => t < -10 ? '#fff' : C.encre;
export const degres = (t, u = '°') => Number.isNaN(t) ? '–' : (t < -.05 ? MOINS : '') + Math.abs(t).toFixed(1).replace('.', ',') + (u === '°' ? '°' : NS + u);
export const ecart = (t, u = '°C') => (t < 0 ? MOINS : '+') + Math.abs(t).toFixed(1).replace('.', ',') + NS + u;
export const heureLocale = l => { l = Math.round(l); const m = ((l % 1440) + 1440) % 1440, h = Math.floor(m / 60), q = m % 60; return h + NS + 'h' + (q ? NS + String(q).padStart(2, '0') : ''); };
export const heure = t => heureLocale(enLocal(t));
export const duree = m => { m = Math.round(Math.abs(m)); const h = Math.floor(m / 60), q = m % 60; return h ? h + NS + 'h' + (q ? NS + String(q).padStart(2, '0') : '') : q + NS + 'min'; };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const jma = j => { const d = new Date(j * 864e5); return [d.getUTCDate(), d.getUTCMonth(), d.getUTCFullYear()]; }, un = d => d === 1 ? '1er' : d;
export const jourCourt = j => { const [d, m] = jma(j); return un(d) + NS + COURT[m]; };
export const jourLong = (j, an) => { const [d, m, a] = jma(j); return `${un(d)} ${MOIS[m]}${an ? ' ' + a : ''}`; };
export const nomNuit = (n, an) => { const a = jma(n), b = jma(n + 1); return `Nuit du ${un(a[0])}${a[1] === b[1] ? '' : ' ' + MOIS[a[1]]} au ${jourLong(n + 1, an)}`; };

export function toile(c, W, H) { const r = Math.min(3, devicePixelRatio || 1), w = Math.round(W * r), h = Math.round(H * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.height = H + 'px'; } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, W, H); return x; }
const police = (x, n, g = 600) => { x.font = `${g} ${n}px "Cabin Condensed", Cabin, sans-serif`; };
function texte(x, s, X, Y, { al = 'left', coul = C.encre2, halo = C.givre } = {}) { x.textAlign = al; if (halo) { x.lineJoin = 'round'; x.lineWidth = 3.5; x.strokeStyle = halo; x.strokeText(s, X, Y); } x.fillStyle = coul; x.fillText(s, X, Y); }
/** Moyenne et minimum de la colonne qui va de a à b (minutes). */
function colonne(g, c, a, b) {
  if (b - a <= PAS * 1.5) { const v = val(g, c, (a + b) / 2); return [v, v]; }
  let s = 0, n = 0, m = Infinity; const i1 = Math.min(g.n - 1, Math.floor((b - g.t0) / PAS)); for (let i = Math.max(0, Math.ceil((a - g.t0) / PAS)); i <= i1; i++) { const v = g[c][i]; if (v === v) { s += v; n++; if (v < m) m = v; } }
  return n ? [s / n, m] : [NaN, NaN];
}
function ombres(x, W, H, off, v, nuits) { x.fillStyle = C.nuit; for (const [a, b] of nuits) { const p = Math.max(0, (a - off - v[0]) / (v[1] - v[0]) * W), q = Math.min(W, (b - off - v[0]) / (v[1] - v[0]) * W); if (q > p) x.fillRect(p, 0, q - p, H); } }
const tri = (x, X, Y, s, bas) => { x.beginPath(); x.moveTo(X - s, Y); x.lineTo(X + s, Y); x.lineTo(X, Y + (bas ? 1.5 : -1.5) * s); x.closePath(); x.fill(); };

/** Une ligne repliée : le 0 °C est un plafond, le froid descend. */
export function ruban(c, W, H, g, off, v, { nuits, moments, rien }) {
  const x = toile(c, W, H), k = (H - 8) / 46, y0 = 6 + 8 * k, Y = t => y0 - t * k, s = (v[1] - v[0]) / W; ombres(x, W, H, off, v, nuits);
  if (g) {
    const P = []; for (let p = 0; p < W; p++) { const a = off + v[0] + p * s, [m, mi] = colonne(g, 'T', a, a + s); P.push(m); if (m !== m) continue; if (mi < m - .5) { x.globalAlpha = .4; x.fillStyle = teinte(mi); const h = Math.min(y0, Y(mi)); x.fillRect(p, h, 1.05, Math.abs(Y(mi) - y0)); x.globalAlpha = 1; } x.fillStyle = teinte(m); x.fillRect(p, Math.min(y0, Y(m)), 1.05, Math.max(.6, Math.abs(Y(m) - y0))); }
    x.beginPath(); let l = false; P.forEach((m, p) => { if (m !== m) { l = false; return; } l ? x.lineTo(p + .5, Y(m)) : x.moveTo(p + .5, Y(m)); l = true; }); x.strokeStyle = C.encre; x.globalAlpha = .6; x.lineWidth = 1; x.stroke(); x.globalAlpha = 1;
  }
  x.fillStyle = C.encre2; x.globalAlpha = .45; x.fillRect(0, y0 - .5, W, 1); x.globalAlpha = 1;
  const X = t => (t - off - v[0]) / s, large = v[1] - v[0] > 12 * 1440;
  for (const m of moments) {
    if (m.vide) continue;
    if (m.plongee) { x.fillStyle = C.froid; x.fillRect(X(m.plongee.de), 0, Math.max(1.5, (m.plongee.a - m.plongee.de) / s), 3); if (!large) tri(x, X(m.plongee.de), 0, 5, true); }
    if (m.lacher?.brutal) { x.fillStyle = C.doux; const a = X(m.lacher.quand); if (large) x.fillRect(a - 1, 0, 2.5, 6); else tri(x, a + 10 / s, 8, 5, false); }
    else if (m.lacher && !large) { x.strokeStyle = C.doux; x.lineWidth = 1.5; x.beginPath(); const a = X(m.lacher.quand); x.moveTo(a - 4, 7); x.lineTo(a + 4, 7); x.lineTo(a, 1); x.closePath(); x.stroke(); }
    if (!large && !m.min.bord) { x.beginPath(); x.arc(X(m.min.t), Math.min(H - 4, Y(m.min.T)), 3.4, 0, 7); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 1.8; x.strokeStyle = C.encre; x.stroke(); }
  }
  if (rien) { police(x, 14); texte(x, rien, 10, H - 9, { halo: null, coul: C.encre }); }
}
export function axe(c, W, H, v, cale) {
  const x = toile(c, W, H), s = (v[1] - v[0]) / W, pas = [10, 30, 60, 120, 180, 360, 720, 1440, 2880, 7200, 14400, 43200].find(p => p / s >= (p >= 720 ? 52 : p < 60 ? 50 : 40)) || 43200; police(x, 13.5); x.textBaseline = 'alphabetic';
  const met = (X, t, fort) => { if (X < -1 || X > W + 1) return; x.fillStyle = C.encre2; x.fillRect(X - .5, H - 4, 1, 4); const L = x.measureText(t).width / 2; police(x, 13.5, fort ? 700 : 600); texte(x, t, Math.max(L, Math.min(W - L, X)), H - 7, { al: 'center', coul: fort ? C.encre : C.encre2, halo: null }); };
  if (cale) for (let r = Math.ceil(v[0] / pas) * pas; r <= v[1]; r += pas) met((r - v[0]) / s, r ? (r < 0 ? MOINS : '+') + duree(r) : cale, !r);
  else { const o = pas >= 1440 ? 0 : 0; for (let l = Math.ceil((enLocal(v[0]) - o) / pas) * pas + o; enUtc(l) <= v[1]; l += pas) { const m = ((l % 1440) + 1440) % 1440; met((enUtc(l) - v[0]) / s, m ? heureLocale(l) : pas >= 180 || pas >= 1440 ? jourCourt(l / 1440) : '0' + NS + 'h', !m && pas < 1440); } }
}
export function axeNuit(c, W, H) { const x = toile(c, W, H); police(x, 13.5); for (let m = 60; m <= LARGE; m += W < 520 ? 360 : 180) { const X = m / LARGE * W, t = heureLocale(m + 900), L = x.measureText(t).width / 2; x.fillStyle = C.encre2; x.fillRect(X - .5, H - 4, 1, 4); texte(x, t, Math.max(L, Math.min(W - L, X)), H - 7, { al: 'center', halo: null }); } }

/** Le ruban de toute la période, avec la fenêtre affichée. */
export function periode(c, W, H, g, a, b, v) {
  const x = toile(c, W, H), s = (b - a) / W; x.fillStyle = '#e4ebf1'; x.fillRect(0, 0, W, H); for (let p = 0; p < W; p++) { const [, m] = colonne(g, 'T', a + p * s, a + (p + 1) * s); if (m === m) { x.fillStyle = teinte(m); x.fillRect(p, 0, 1.05, H); } }
  if (!v) return; const p = (v[0] - a) / s, q = (v[1] - a) / s; x.fillStyle = 'rgba(242,246,249,.42)'; x.fillRect(0, 0, p, H); x.fillRect(q, 0, W - q, H); x.strokeStyle = C.encre; x.lineWidth = 2; x.strokeRect(Math.max(1, p), 1, Math.max(4, Math.min(W - 1, q) - Math.max(1, p)), H - 2);
}
const pasRond = (e, n) => [1, 2, 5, 10, 20].find(p => e / p <= n) || 20;
function trace(x, W, g, c, off, v, Y, coul, ep, tirets) { const s = (v[1] - v[0]) / W; x.beginPath(); let l = false; for (let p = 0; p <= W; p++) { const a = off + v[0] + p * s, m = colonne(g, c, a - s / 2, a + s / 2)[0]; if (m !== m) { l = false; continue; } l ? x.lineTo(p, Y(m)) : x.moveTo(p, Y(m)); l = true; } x.setLineDash(tirets || []); x.strokeStyle = coul; x.lineWidth = ep; x.lineJoin = 'round'; x.stroke(); x.setLineDash([]); }
function bornes(gs, off, v) { let a = Infinity, b = -Infinity; gs.forEach((g, k) => { const i0 = Math.max(0, Math.floor((off[k] + v[0] - g.t0) / PAS)), i1 = Math.min(g.n - 1, Math.ceil((off[k] + v[1] - g.t0) / PAS)); for (let i = i0; i <= i1; i++) { const t = g.T[i]; if (t < a) a = t; if (t > b) b = t; } }); return a < b + .01 ? [a, b] : null; }
/** La ligne dépliée : température, point de rosée et comparaison ; dessous, la vitesse ; dessous encore, le vent s'il est mesuré. */
export function courbe(c, W, grand, { g, brut, off, v, nuits, moments, g2, off2, nom2, vent, usage }) {
  const HT = grand ? 250 : 200, HV = grand ? 96 : 78, HW = vent ? 58 : 0, H = HT + HV + HW, x = toile(c, W, H), s = (v[1] - v[0]) / W, X = t => (t - off - v[0]) / s; ombres(x, W, H, off, v, nuits); police(x, 13);
  const B = bornes(g2 ? [g, g2] : [g], [off, off2], v); if (!B) { police(x, 15); texte(x, 'Aucun relevé sur cette durée', W / 2, HT / 2, { al: 'center' }); return H; }
  if (usage) for (const q of usage.h) if (q) { B[0] = Math.min(B[0], q[0]); B[1] = Math.max(B[1], q[2]); } const e = Math.max(4, B[1] - B[0]), hi = B[1] + e * .1, lo = Math.min(B[0], B[1] - 4) - e * .08, Y = t => 6 + (hi - t) / (hi - lo) * (HT - 14);
  for (const m of moments) { if (m.vide) continue; const bande = (a, b, col, al) => { x.globalAlpha = al; x.fillStyle = col; x.fillRect(X(a), 0, (b - a) / s, HT); x.globalAlpha = 1; }; if (m.plongee) bande(m.plongee.de, m.plongee.a, C.froid, .13); if (m.lacher) { bande(m.lacher.de, m.lacher.a, C.doux, .1); if (m.lacher.brutal) bande(m.lacher.vifA, m.lacher.vifA + 20, C.doux, .3); } }
  const pas = pasRond(e * 1.2, grand ? 7 : 5), grad = []; for (let t = Math.ceil(lo / pas) * pas; t <= hi; t += pas) { x.fillStyle = t ? C.trait : C.encre2; x.fillRect(0, Y(t) - .5, W, 1); grad.push(t); }
  if (usage) { const P = usage.h.map((q, k) => q && [X(usage.d + k * PAS), q]).filter(Boolean); if (P.length) { x.beginPath(); P.forEach(([p, q], i) => i ? x.lineTo(p, Y(q[2])) : x.moveTo(p, Y(q[2]))); [...P].reverse().forEach(([p, q]) => x.lineTo(p, Y(q[0]))); x.closePath(); x.globalAlpha = .16; x.fillStyle = C.autre; x.fill(); x.globalAlpha = 1; x.beginPath(); P.forEach(([p, q], i) => i ? x.lineTo(p, Y(q[1])) : x.moveTo(p, Y(q[1]))); x.strokeStyle = C.autre; x.lineWidth = 1.6; x.stroke(); } }
  trace(x, W, g, 'D', off, v, t => Math.min(HT - 2, Y(t)), '#8b9bb0', 1.2, [4, 3]);
  if (g2) trace(x, W, g2, 'T', off2, v, Y, C.autre, 1.8);
  trace(x, W, g, 'T', off, v, Y, C.encre, 2.4);
  if (s < 1.6) { let a = 0, b = brut.t.length; const d = off + v[0]; while (a < b) { const m = a + b >> 1; brut.t[m] < d ? a = m + 1 : b = m; } x.fillStyle = C.encre; for (let i = a; i < brut.t.length && brut.t[i] <= off + v[1]; i++) if (brut.T[i] === brut.T[i]) { x.beginPath(); x.arc(X(brut.t[i]), Y(brut.T[i]), 2.6, 0, 7); x.fill(); } }
  for (const m of moments) if (!m.vide && !m.min.bord) { x.beginPath(); x.arc(X(m.min.t), Y(m.min.T), 4.5, 0, 7); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 2; x.strokeStyle = C.encre; x.stroke(); }
  x.textBaseline = 'middle'; for (const t of grad) texte(x, (t < 0 ? MOINS : '') + Math.abs(t) + '°', 3, Y(t), { halo: 'rgba(255,255,255,.9)' });
  // la légende se place en haut, du côté où il y a de la place
  const L = [['température', C.encre], ['point de rosée', '#6f8198']]; if (g2) L.push([nom2, C.autre]); if (usage) L.push(['ses autres nuits', C.autre]); let px = W - 6; police(x, 13.5, 700); for (const [t, col] of L.reverse()) { texte(x, t, px, 12, { al: 'right', coul: col, halo: 'rgba(255,255,255,.92)' }); px -= x.measureText(t).width + 12; }
  // Vitesse
  const y1 = HT + 6, h1 = HV - 12, V = []; let mx = 4; for (let p = 0; p < W; p += 2) { const a = off + v[0] + (p + 1) * s; let q; if (2 * s > PAS * 2) { q = 0; for (let t = a - s; t <= a + s; t += PAS) { const w = vitesse(g, t); if (Math.abs(w) > Math.abs(q)) q = w; } } else q = vitesse(g, a); V.push(q); if (Math.abs(q) > mx) mx = Math.abs(q); }
  mx = Math.min(40, mx * 1.08); const ym = y1 + h1 / 2; x.fillStyle = '#fff'; x.globalAlpha = .0; x.fillRect(0, y1, W, h1); x.globalAlpha = 1; V.forEach((q, i) => { if (q !== q) return; const h = Math.max(-1, Math.min(1, q / mx)) * h1 / 2; x.fillStyle = q < 0 ? C.froid : C.doux; x.fillRect(i * 2, h < 0 ? ym : ym - h, 1.7, Math.abs(h)); }); x.fillStyle = C.encre2; x.fillRect(0, ym - .5, W, 1);
  const pv = mx > 20 ? 20 : mx > 10 ? 10 : mx > 5 ? 5 : 2; police(x, 12.5); for (const q of [pv, -pv]) { const yy = ym - q / mx * h1 / 2; x.fillStyle = C.trait; x.fillRect(0, yy - .5, W, 1); texte(x, (q < 0 ? MOINS : '+') + pv, 3, yy, { halo: 'rgba(255,255,255,.9)' }); } police(x, 13.5, 700); texte(x, 'vitesse, °C par heure', W - 6, y1 + h1 - 6, { al: 'right', halo: 'rgba(255,255,255,.92)' });
  if (vent) { const y2 = HT + HV + 4, h2 = HW - 8, m = Math.max(5, vent); trace(x, W, g, 'V', off, v, q => y2 + h2 - q / m * h2, C.encre2, 1.6); x.fillStyle = C.encre2; x.fillRect(0, y2 + h2 - .5, W, 1); police(x, 13.5, 700); texte(x, `vent moyen, ${Math.round(m)} km/h en haut`, W - 6, y2 + 6, { al: 'right', halo: 'rgba(255,255,255,.92)' }); }
  x.textBaseline = 'alphabetic'; return H;
}
/** Toutes les lignes sur le même graphique ; calées, elles montrent l'écart depuis l'instant choisi. */
export function ensemble(c, W, H, L, v, cale, choisie) {
  const x = toile(c, W, H), s = (v[1] - v[0]) / W; let a = Infinity, b = -Infinity; for (const l of L) { l.z = cale ? val(l.g, 'T', l.off) : 0; if (l.z !== l.z) continue; const q = bornes([l.g], [l.off], v); if (q) { a = Math.min(a, q[0] - l.z); b = Math.max(b, q[1] - l.z); } } if (a > b) return;
  const e = Math.max(4, b - a), Y = t => 8 + (b + e * .04 - t) / (e * 1.08) * (H - 16); police(x, 13); x.textBaseline = 'middle'; const pas = pasRond(e, 7), grad = []; for (let t = Math.ceil(a / pas) * pas; t <= b; t += pas) { x.fillStyle = t ? C.trait : C.encre2; x.fillRect(0, Y(t) - .5, W, 1); grad.push(t); }
  if (cale) { x.fillStyle = C.encre2; x.fillRect(-v[0] / s - .5, 0, 1, H); }
  const ord = [...L].sort((p, q) => (p.id === choisie) - (q.id === choisie)); for (const l of ord) if (l.z === l.z) trace(x, W, l.g, 'T', l.off, v, t => Y(t - l.z), l.id === choisie ? C.encre : l.creux ? C.froid : '#9fb0c0', l.id === choisie ? 3 : l.creux ? 1.6 : 1.1);
  for (const t of grad) texte(x, (t < 0 ? MOINS : cale && t ? '+' : '') + Math.abs(t) + '°', 3, Y(t)); const l = L.find(q => q.id === choisie); if (l && l.z === l.z) { police(x, 14, 700); texte(x, l.nom, W - 6, 12, { al: 'right', coul: C.encre }); } x.textBaseline = 'alphabetic';
}
/** Vue « toutes les nuits », ligne repliée : une rangée par nuit, un point par départ de plongée et par réchauffement brutal. */
export function semis(c, W, H, g, N) { const x = toile(c, W, H); x.globalAlpha = .4; x.drawImage(image(g, N), 0, 3, W, H - 6); x.globalAlpha = 1; const h = (H - 6) / Math.max(1, N.length), r = Math.max(1.6, Math.min(3.4, h * 1.6)); N.forEach((m, i) => { if (m.vide) return; const y = 3 + (i + .5) * h, X = t => (t - m.d + AVANT) / LARGE * W; const pt = (t, col) => { x.beginPath(); x.arc(Math.max(r, Math.min(W - r, X(t))), y, r, 0, 7); x.fillStyle = col; x.fill(); }; if (m.plongee) pt(m.plongee.de, C.froid); if (m.lacher?.brutal) pt(m.lacher.quand, C.doux); }); }
function image(g, N) { const I = document.createElement('canvas'), w = LARGE / PAS + 1; I.width = w; I.height = N.length; const J = I.getContext('2d'), D = J.createImageData(w, N.length); N.forEach((m, i) => { for (let k = 0; k < w; k++) { const t = val(g, 'T', m.d - AVANT + k * PAS), p = (i * w + k) * 4, q = t === t ? TAB3[rang(t)] : [228, 235, 241]; D.data.set([q[0], q[1], q[2], 255], p); } }); J.putImageData(D, 0, 0); return I; }
/** Vue « toutes les nuits », ligne dépliée : la peau des nuits. */
export function peau(c, W, g, N, ici, parDate) {
  const n = N.length, h = Math.max(4, Math.min(22, Math.round(420 / n))), H = n * h, x = toile(c, W, H); x.imageSmoothingEnabled = false; x.drawImage(image(g, N), 0, 0, W, H);
  const r = Math.max(2, Math.min(4.2, h * .42)); N.forEach((m, i) => { if (m.vide) return; const y = (i + .5) * h, X = t => (t - m.d + AVANT) / LARGE * W, pt = (t, col) => { x.beginPath(); x.arc(Math.max(r, Math.min(W - r, X(t))), y, r, 0, 7); x.fillStyle = col; x.fill(); x.lineWidth = 1.2; x.strokeStyle = '#fff'; x.stroke(); }; if (m.plongee) pt(m.plongee.de, C.froid); if (m.lacher?.brutal) pt(m.lacher.quand, C.doux); });
  if (parDate && n > 20) { let der = -1; police(x, 13.5, 700); N.forEach((m, i) => { const [, mo, an] = jma(m.nuit); if (mo === der) return; der = mo; const y = i * h, suite = N.findIndex((q, k) => k > i && jma(q.nuit)[1] !== mo); if (i) { x.fillStyle = '#fff'; x.fillRect(0, y - .5, W, 1.5); } if ((suite < 0 ? n - i : suite - i) * h > 18) texte(x, MOIS[mo] + (parDate === 'an' ? ' ' + an : ''), W - 6, y + 14, { al: 'right', coul: C.encre, halo: 'rgba(255,255,255,.88)' }); }); }
  if (ici >= 0) { x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(1, ici * h, W - 2, h); x.strokeStyle = C.encre; x.lineWidth = 1.6; x.strokeRect(1, ici * h, W - 2, h); } return h;
}
export function nuage(c, W, H, P, fx, fy, ici) {
  const x = toile(c, W, H), G = 34, B = 20; police(x, 12.5); const Q = P.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)); if (Q.length < 2) { police(x, 14.5); texte(x, 'Il faut au moins deux nuits complètes.', 0, 24, { halo: null }); return []; }
  const lim = k => { let a = Math.min(...Q.map(p => p[k])), b = Math.max(...Q.map(p => p[k])); const e = (b - a) || 1; return [a - e * .06, b + e * .06]; }, [xa, xb] = lim('x'), [ya, yb] = lim('y'), X = q => G + (q - xa) / (xb - xa) * (W - G - 6), Y = q => H - B - (q - ya) / (yb - ya) * (H - B - 8);
  const grille = (a, b, n) => { const e = b - a, p = [.5, 1, 2, 3, 5, 10, 20].find(k => e / k <= n) || 20, R = []; for (let t = Math.ceil(a / p) * p; t <= b; t += p) R.push(t); return R; };
  x.textBaseline = 'middle'; for (const t of grille(ya, yb, 5)) { x.fillStyle = C.trait; x.fillRect(G, Y(t) - .5, W - G, 1); texte(x, fy(t), G - 5, Y(t), { al: 'right', halo: null }); } x.textBaseline = 'alphabetic'; for (const t of grille(xa, xb, W < 300 ? 4 : 6)) { x.fillStyle = C.trait; x.fillRect(X(t) - .5, 4, 1, H - B - 4); texte(x, fx(t), X(t), H - 5, { al: 'center', halo: null }); }
  return Q.map(p => { const a = X(p.x), b = Y(p.y); x.beginPath(); x.arc(a, b, p.n === ici ? 6 : 4, 0, 7); x.fillStyle = p.n === ici ? C.doux : p.coul; x.globalAlpha = p.n === ici ? 1 : .8; x.fill(); x.globalAlpha = 1; x.lineWidth = 1; x.strokeStyle = '#fff'; x.stroke(); return { ...p, a, b }; });
}
