import * as K from './calcul.js';
import * as Z from './dessin.js';
import { charger, ajouter, oublier } from './donnees.js';
import { hiverFictif } from './fictif.js';
const { NS, MOINS, degres, ecart, heure, duree } = Z, $ = q => document.getElementById(q), adresse = new URLSearchParams(location.search), JOUR = 1440;
const el = (n, a = {}, ...f) => { const e = document.createElement(n); for (const k in a) k === 'texte' ? e.textContent = a[k] : k === 'html' ? e.innerHTML = a[k] : a[k] === null || e.setAttribute(k, a[k]); e.append(...f); return e; };
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), borne = (x, a, b) => Math.max(a, Math.min(b, x)), mediane = a => { a = a.filter(Number.isFinite).sort((x, y) => x - y); const n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : NaN; };
const calme = matchMedia('(prefers-reduced-motion: reduce)');

// --- État
let brut, L = [], premiere, derniere, visibles = [], numeros = [];
const E = { source: adresse.get('donnees') === 'fictif' ? 'fictif' : 'reel', mode: adresse.get('vue') === 'nuits' ? 'nuits' : 'nuit', nuit: null, v: [0, 1], cale: 'heure', tri: 'geo', ouverte: null, cur: null, repere: null, autre: '', seuil: 2, ensemble: false, ordre: 'date', survol: -1, axeX: 'depart', axeY: 'min' };
const reglages = () => ({ seuil: E.seuil, mini: K.REGLAGES.mini }), memoire = new Map();
const M = (l, n) => { const k = l.id + '|' + n + '|' + E.seuil; let m = memoire.get(k); if (!m) { m = l.g ? K.moments(l.g, n, reglages()) : { nuit: n, d: K.debutNuit(n), f: K.debutNuit(n + 1), vide: true }; memoire.set(k, m); } return m; };
const fragile = (l, n) => { const k = l.id + '|' + n + '|f'; if (!memoire.has(k)) memoire.set(k, K.solidite(l.g, n)); return memoire.get(k); };
const nuance = (l, n) => { const q = fragile(l, n), e = q.tard - q.tot; return M(l, n).plongee.pause.dT >= 2 ? 'en deux temps' : q.perdue ? 'faible' : e > 20 ? `±${Math.round(e / 2)}${NS}min` : ''; }, dix = m => duree(Math.round(m / 10) * 10);
const pleine = m => !m.vide && m.couverture >= .8, soleilDe = (l, n) => { const k = 's|' + l.id + '|' + n; if (!memoire.has(k)) memoire.set(k, { coucher: K.soleil(l.lat, l.lon, n).coucher, lever: K.soleil(l.lat, l.lon, n + 1).lever }); return memoire.get(k); };
const ligne = id => L.find(l => l.id === id), instant = (m, q) => m.vide ? null : q === 'plongee' ? m.plongee?.de ?? null : q === 'min' ? (m.min.bord ? null : m.min.t) : q === 'lacher' ? m.lacher?.quand ?? null : null;

function preparer() {
  const src = E.source === 'fictif' ? (brut.fictif ||= hiverFictif(brut.stations)) : brut, connues = new Set(brut.stations.map(s => s.id)); memoire.clear();
  const fiches = [...brut.stations, ...Object.keys(src.series).filter(k => !connues.has(k)).map(id => ({ id, nom: (src.noms[id] || id).split(' - ')[0], ou: 'position inconnue', lat: 46.5, lon: 5, alt: null }))];
  L = fiches.filter(s => src.series[s.id]).map((s, i) => { const b = K.reunir(src.series[s.id], null), vent = b.V.reduce((a, v) => v > a ? v : a, 0); return { ...s, rang: i, brut: b, g: K.grille(b), vent, off: 0 }; }).filter(l => l.g);
  premiere = Math.min(...L.map(l => K.nuitDe(l.g.t0))); derniere = Math.max(...L.map(l => K.nuitDe(l.g.t0 + (l.g.n - 1) * K.PAS)));
  numeros = []; for (let n = premiere; n <= derniere; n++) if (L.some(l => !M(l, n).vide)) numeros.push(n);
  bati(); allerA(numeros.includes(E.nuit) ? E.nuit : meilleure());
}
/** La nuit la plus parlante : le plus de stations suivies, puis le plus de réchauffements brutaux et de plongées. */
function meilleure() { let b = numeros[0], s = -1; for (const n of numeros) { let q = 0; for (const l of L) { const m = M(l, n); if (pleine(m)) q += 10 + (m.lacher?.brutal && m.lacher.quand > m.d + 720 ? 3 : 0) + (m.plongee ? 1 : 0); } if (q > s) { s = q; b = n; } } return b; }

// --- Construction des lignes
function bati() {
  const boite = $('lignes'); boite.replaceChildren(); for (const l of L) {
    const e = l.e = el('section', { class: 'ligne station', 'data-id': l.id }), lieu = [l.ou.split(',')[0], l.alt === null ? '' : l.alt.toLocaleString('fr-FR') + NS + 'm'].filter(Boolean).join(', ');
    l.nomE = el('button', { type: 'button', class: 'nom', 'aria-expanded': 'false', html: `<span class="txt"><b>${esc(l.nom)}</b> <span class="ou">${esc(lieu)}</span></span><span class="bref"></span>` });
    l.valE = el('output', { class: 'val' }); l.ruban = el('canvas', { class: 'ruban', role: 'img', 'aria-label': 'Température à ' + l.nom }); l.faits = el('div', { class: 'faits' }); l.trace = el('div', { class: 'trace' }, l.ruban); e.append(l.nomE, l.valE, l.trace, l.faits); boite.append(e);
  }
  $('qui').textContent = [...new Set(L.map(l => l.qui).filter(Boolean))].join(', ');
  const j = [...numeros]; $('perimetre').textContent = E.source === 'fictif' ? `${L.length} stations, ${j.length} nuits inventées` : `${L.length} stations, ${j.length > 1 ? `du ${Z.jourLong(j[0], j.at(-1) - j[0] > 300).replace(new RegExp(' ' + Z.jourLong(j.at(-1) + 1).split(' ')[1] + '$'), '')} au ${Z.jourLong(j.at(-1) + 1, true)}` : Z.nomNuit(j[0], true).toLowerCase()}`;
  $('fictif').hidden = E.source !== 'fictif'; $('oublier').hidden = !brut.ajouts; if (!ligne(E.ouverte)) E.ouverte = null; if (!ligne(E.autre) && E.autre !== '*') E.autre = ''; ranger(false); fiche();
}
const valeurTri = { geo: l => l.rang, alt: l => l.alt === null ? Infinity : -l.alt };
function ordre() {
  const f = valeurTri[E.tri] || (E.mode === 'nuit' ? l => { const m = M(l, E.nuit); return m.vide ? Infinity : E.tri === 'min' ? m.min.T : instant(m, E.tri) ?? Infinity; }
    : l => { const N = numeros.map(n => M(l, n)).filter(pleine); return mediane(E.tri === 'min' ? N.map(m => m.min.T) : N.map(m => { const t = instant(m, E.tri); return t === null ? NaN : t - m.d; })); });
  return [...L].sort((a, b) => { const p = f(a), q = f(b); return (Number.isFinite(p) ? p : 1e12) - (Number.isFinite(q) ? q : 1e12) || a.rang - b.rang; });
}
function ranger(anime = true) {
  const boite = $('lignes'), o = ordre(); if (o.every((l, i) => boite.children[i] === l.e)) return; const avant = new Map(L.map(l => [l, l.e.getBoundingClientRect().top])); boite.append(...o.map(l => l.e));
  if (anime && !calme.matches) for (const l of L) { const d = avant.get(l) - l.e.getBoundingClientRect().top; if (d) l.e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' }); }
}

// --- Navigation
const largeur = () => E.v[1] - E.v[0], etendue = () => [K.debutNuit(premiere) - K.AVANT, K.debutNuit(derniere + 1)];
function allerA(n, garder) {
  E.nuit = borne(n, premiere, derniere); const d = K.debutNuit(E.nuit), f = K.debutNuit(E.nuit + 1);
  if (E.cale === 'heure') { const cur = E.cur === null ? null : E.cur - E.v[0]; if (garder) { const w = largeur(), c = (d + f) / 2; E.v = [c - w / 2, c + w / 2]; } else E.v = [d - K.AVANT, f]; if (cur !== null && !garder) E.cur = borne(d - K.AVANT + cur, ...E.v); E.repere = null; for (const l of L) l.off = 0; } else for (const l of L) l.off = instant(M(l, E.nuit), E.cale) ?? NaN;
  if (E.cur === null) E.cur = E.cale === 'heure' ? curseurInitial() : 0; ranger(); demander('tout');
}
/** Le repère se pose d'abord sur le plus froid de la nuit. */
function curseurInitial() { let t = K.debutNuit(E.nuit) + 720, T = 99; for (const l of L) { const m = M(l, E.nuit); if (!m.vide && m.min.T < T) { T = m.min.T; t = m.min.t; } } return t; }
let anim = 0;
function animer(vers, offs, ms = 560) {
  cancelAnimationFrame(anim); const v0 = [...E.v], o0 = L.map(l => l.off), t0 = performance.now(), fin = () => { E.v = [...vers]; if (offs) L.forEach((l, i) => l.off = offs[i]); demander('tout'); }; if (calme.matches) return fin();
  const pas = t => { const u = Math.min(1, (t - t0) / ms), k = u * u * (3 - 2 * u); E.v = [v0[0] + (vers[0] - v0[0]) * k, v0[1] + (vers[1] - v0[1]) * k]; if (offs) L.forEach((l, i) => l.off = Number.isNaN(offs[i]) || Number.isNaN(o0[i]) ? offs[i] : o0[i] + (offs[i] - o0[i]) * k); if (u < 1) { demander('dessin'); anim = requestAnimationFrame(pas); } else fin(); }; anim = requestAnimationFrame(pas);
}
function caler(c) {
  if (c === E.cale) return; const avant = E.cale; E.cale = c; E.repere = null;
  if (c === 'heure') { const d = K.debutNuit(E.nuit); L.forEach(l => { if (Number.isNaN(l.off)) l.off = d + 720; }); E.cur = curseurInitial(); animer([d - K.AVANT, K.debutNuit(E.nuit + 1)], L.map(() => 0)); }
  else { E.cur = 0; const o = L.map(l => instant(M(l, E.nuit), c) ?? NaN); if (avant !== 'heure') L.forEach((l, i) => { if (Number.isNaN(l.off)) l.off = o[i]; }); animer([-720, 720], o); if (avant === 'heure') { E.tri = c; } }
  ranger(); demander('tout');
}
function zoomer(k, centre = .5) { if (E.mode !== 'nuit') return; const [a, b] = E.cale === 'heure' ? etendue() : [-JOUR, JOUR], w = largeur(), n = borne(w * k, 90, b - a), c = E.v[0] + w * centre; let p = c - n * centre; p = borne(p, a, b - n); E.v = [p, p + n]; suivre(); demander('tout'); }
function glisser(dt) { const [a, b] = E.cale === 'heure' ? etendue() : [-JOUR, JOUR], w = largeur(), p = borne(E.v[0] + dt, a, Math.max(a, b - w)); E.v = [p, p + w]; suivre(); demander('dessin'); }
function suivre() { if (E.cale !== 'heure') return; const n = borne(K.nuitDe((E.v[0] + E.v[1]) / 2), premiere, derniere); if (n !== E.nuit) { E.nuit = n; ranger(); demander('tout'); } }

// --- Dessin
let sale = '', cadre = 0; const demander = q => { if (q === 'tout' || !sale || (q === 'dessin' && sale === 'cur')) sale = q; cadre ||= requestAnimationFrame(() => { const s = sale; sale = ''; cadre = 0; if (s === 'tout') textes(); if (s !== 'cur') dessiner(); curseur(); if (s === 'tout') noter(); }); };
const nuitsVues = l => { const a = K.nuitDe(l.off + E.v[0]), b = K.nuitDe(l.off + E.v[1] - 1), R = []; for (let n = Math.max(premiere, a); n <= Math.min(derniere, b); n++) R.push(n); return R; };
const ombre = l => largeur() > 12 * JOUR || Number.isNaN(l.off) ? [] : (() => { const R = [], a = K.nuitDe(l.off + E.v[0]) - 1, b = K.nuitDe(l.off + E.v[1]) + 1; for (let n = a; n <= b; n++) { const s = soleilDe(l, n); R.push([s.coucher, s.lever]); } return R; })();
const manque = { plongee: 'pas de plongée nette cette nuit', min: 'pas de minimum dans la nuit', lacher: 'pas de réchauffement net' };
function dessiner() {
  const grand = innerWidth >= 1000, W = Math.floor($('axe').parentElement.clientWidth); if (!W) return; const H = grand ? 52 : 38;
  if (E.mode === 'nuits') { Z.axeNuit($('axe'), W, 22); for (const l of L) Z.semis(l.ruban, W, H, l.g, numeros.map(n => M(l, n))); return ficheDessin(W, grand); }
  Z.axe($('axe'), W, 22, E.v, { heure: '', plongee: 'départ', min: 'minimum', lacher: 'réchauffement' }[E.cale]);
  for (const l of L) { const nul = Number.isNaN(l.off); l.e.classList.toggle('sans', nul); Z.ruban(l.ruban, W, H, nul ? null : l.g, nul ? 0 : l.off, E.v, { nuits: ombre(l), moments: nul ? [] : nuitsVues(l).map(n => M(l, n)), rien: nul ? manque[E.cale] : '' }); }
  const p = $('periode'), [a, b] = etendue(), c = ligne(E.ouverte) || plusFroide(); if (!p.hidden) Z.periode(p, p.clientWidth, 30, c.g, a, b, E.cale === 'heure' ? E.v : [K.debutNuit(E.nuit) - K.AVANT, K.debutNuit(E.nuit + 1)]);
  if (E.ensemble) Z.ensemble($('ensemble').querySelector('canvas'), W, grand ? 300 : 210, L.filter(l => !Number.isNaN(l.off)).map(l => ({ id: l.id, g: l.g, off: l.off, nom: l.nom, creux: !!l.cuvette })), E.v, E.cale !== 'heure', E.ouverte);
  ficheDessin(W, grand);
}
const plusFroide = () => brut.froide?.src === E.source ? brut.froide.l : (brut.froide = { src: E.source, l: L.reduce((a, b) => mediane(numeros.map(n => M(b, n)).filter(pleine).map(m => m.min.T)) < mediane(numeros.map(n => M(a, n)).filter(pleine).map(m => m.min.T)) ? b : a) }).l;

// --- Textes des lignes, tableau, commandes
const presse = (id, v) => { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === String(v)); };
const T = { p: '<i class="p">▼</i>', r: '<i class="r">▲</i>', r0: '<i class="r">△</i>' };
function textes() {
  const N = E.mode === 'nuits'; presse('source', E.source); presse('mode', E.mode); presse('cale', E.cale); const z = largeur(); const zz = Math.abs(z - K.LARGE) < 1 ? 1 : Math.abs(z - 7 * JOUR) < 1 ? 7 : largeur() >= etendue()[1] - etendue()[0] - 1 ? 0 : -1; for (const g of document.querySelectorAll('.zoom')) for (const b of g.children) b.setAttribute('aria-pressed', b.dataset.v === String(zz)); $('entiere').hidden = N || E.cale !== 'heure' || zz === 1; $('bloc-zoom').hidden = N || E.cale !== 'heure' || numeros.length < 4; $('tri').value = E.tri; $('super').checked = E.ensemble;
  $('bloc-cale').hidden = $('bloc-super').hidden = N; $('ensemble').hidden = N || !E.ensemble; $('periode').hidden = N || numeros.length < 4; $('zoom').hidden = N || E.cale !== 'heure'; for (const b of [$('avant'), $('apres')]) b.hidden = N; $('avant').disabled = E.nuit <= numeros[0]; $('apres').disabled = E.nuit >= numeros.at(-1);
  $('nuit').textContent = N ? `${numeros.length} nuits, de 15${NS}h à 17${NS}h le lendemain` : Z.nomNuit(E.nuit, E.source !== 'fictif'); const t = document.querySelectorAll('.axe .faits b'); (N ? ['Plongées', 'Minimum', 'Brutaux'] : ['Plongée', 'Minimum', 'Réchauffement']).forEach((q, i) => t[i].textContent = q);
  if (E.ensemble) $('ensemble').querySelector('p').textContent = E.cale === 'heure' ? 'Les températures de toutes les lignes.' : `L'écart de température depuis ${{ plongee: 'le départ de la plongée', min: 'le minimum', lacher: 'le réchauffement' }[E.cale]}, ligne par ligne.`;
  for (const l of L) {
    if (N) { const R = numeros.map(n => M(l, n)).filter(pleine), p = R.filter(m => m.plongee).length, b = R.filter(m => m.lacher?.brutal).length, mi = R.length ? Math.min(...R.map(m => m.min.T)) : NaN; l.faits.innerHTML = `<span><b>${p}</b>sur ${R.length} nuit${R.length > 1 ? 's' : ''}</span><span><b>${degres(mi)}</b>médiane ${degres(mediane(R.map(m => m.min.T)))}</span><span><b>${b}</b>nuit${b > 1 ? 's' : ''}</span>`; l.nomE.querySelector('.bref').innerHTML = R.length ? `${T.p} ${p} ${T.r} ${b}, sur ${R.length}` : 'nuits incomplètes'; continue; }
    const m = M(l, E.nuit); if (m.vide) { l.faits.innerHTML = '<span>aucun relevé</span>'; l.nomE.querySelector('.bref').textContent = 'aucun relevé'; continue; }
    const p = m.plongee, r = m.lacher, f = p ? nuance(l, E.nuit) : ''; l.faits.innerHTML = `<span>${p ? `<b>${heure(p.de)}</b>${ecart(p.dT)}${f && ', ' + f}` : 'pas nette'}</span><span>${`<b>${degres(m.min.T)}</b>${heure(m.min.t)}`}</span><span>${r ? `<b>${heure(r.quand)}</b>${r.brutal ? `${ecart(r.vif, '').trim()}° en 20${NS}min` : 'progressif'}` : 'pas net'}</span>`;
    l.nomE.querySelector('.bref').innerHTML = [p ? `${T.p} ${heure(p.de)}` : '', r ? `${r.brutal ? T.r : T.r0} ${heure(r.quand)}` : ''].filter(Boolean).join('  ');
  }
  cle(); tableau(); recit();
}
function cle() {
  const s = (d, t) => `<span><svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">${d}</svg>${t}</span>`, bas = '<path d="M0 1h16v3H0z" fill="#2f5fb3"/><path d="M3 4h10L8 12z" fill="#2f5fb3"/>', haut = '<path d="M3 11h10L8 3z" fill="#b4531d"/>', creux = '<path d="M3 11h10L8 3z" fill="none" stroke="#b4531d" stroke-width="1.5"/>', pt = '<circle cx="8" cy="7" r="4" fill="#fff" stroke="#17263c" stroke-width="2"/>', rond = c => `<circle cx="8" cy="7" r="4" fill="${c}"/>`;
  $('cle').innerHTML = E.mode === 'nuits' ? s(rond(Z.C.froid), 'départ de la plongée') + s(rond(Z.C.doux), 'réchauffement brutal') + '<span>une rangée par nuit, la plus ancienne en haut</span><span>pastille : médiane des minimums</span>' : s(bas, 'plongée') + s(pt, 'minimum') + s(haut, 'réchauffement brutal') + s(creux, 'réchauffement progressif') + '<span>fond gris : du coucher au lever du soleil</span>';
}
const COL = [['Station', (l, m) => l.nom], ['À 17 h', (l, m) => degres(m.depart, '°C')], ['Plongée', (l, m) => m.plongee ? `${heure(m.plongee.de)} à ${heure(m.plongee.a)}` : '–'], ['Après le coucher', (l, m) => m.plongee ? (d => (d <= -5 ? MOINS : '') + dix(d))(m.plongee.de - soleilDe(l, m.nuit).coucher) : '–'], ['Baisse', (l, m) => m.plongee ? ecart(m.plongee.dT) : '–'], ['Par heure', (l, m) => m.plongee ? ecart(m.plongee.vitesse) : '–'], ['Minimum', (l, m) => degres(m.min.T, '°C')], ['À', (l, m) => heure(m.min.t)], [`Sous ${MOINS}10${NS}°C`, (l, m) => m.sous[0] ? duree(m.sous[0]) : '–'], [`Sous ${MOINS}20${NS}°C`, (l, m) => m.sous[1] ? duree(m.sous[1]) : '–'], ['Réchauffement', (l, m) => m.lacher ? `${heure(m.lacher.quand)}, ${m.lacher.brutal ? 'brutal' : 'progressif'}` : '–'], ['Hausse max. en 20 min', (l, m) => m.lacher ? ecart(m.lacher.vif) : '–'], ['Relevés', (l, m) => Math.round(m.couverture * 100) + NS + '%']];
function tableau() {
  const l = E.mode === 'nuits' && ligne(E.ouverte), R = l ? numeros.map(n => [Z.nomNuit(n, avecAn()).replace('Nuit du ', ''), l, M(l, n)]) : ordre().map(q => [q.nom, q, M(q, E.nuit)]);
  $('aide-table').textContent = l ? `${l.nom}, nuit par nuit.` : `${Z.nomNuit(E.nuit, E.source !== 'fictif')}${E.source === 'fictif' ? ', hiver fictif' : ''}. ` + (E.mode === 'nuits' ? 'Déplie une ligne pour voir toutes ses nuits.' : '');
  $('table').tHead.innerHTML = '<tr>' + COL.map(([t], i) => `<th scope="col">${i ? t : l ? 'Nuit du' : t}</th>`).join('') + '</tr>'; $('table').tBodies[0].innerHTML = R.map(([n, q, m]) => `<tr><td>${esc(n)}</td>` + COL.slice(1).map(([, f]) => `<td>${m.vide ? '–' : f(q, m)}</td>`).join('') + '</tr>').join('');
}

// --- La ligne dépliée
const MES = { depart: ['Heure de plongée, après le coucher', (l, m) => m.plongee ? (m.plongee.de - soleilDe(l, m.nuit).coucher) / 60 : NaN, x => x + NS + 'h'], min: ['Minimum', (l, m) => m.min.T, x => String(x).replace('-', MOINS) + '°'], baisse: ['Baisse pendant la plongée', (l, m) => m.plongee ? m.plongee.dT : NaN, x => String(x).replace('-', MOINS) + '°'], dep17: [`Température à 17${NS}h`, (l, m) => m.depart, x => String(x).replace('-', MOINS) + '°'], sous: [`Durée sous ${MOINS}20${NS}°C`, (l, m) => m.sous[1] / 60, x => x + NS + 'h'], vif: ['Plus forte hausse en 20 min', (l, m) => m.lacher ? m.lacher.vif : NaN, x => '+' + x + '°'], date: ['Date', (l, m) => m.nuit, x => Number.isInteger(x) ? Z.jourCourt(x) : ''] };
const options = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
let f = null;
function fiche() {
  f?.boite.remove(); f = null; for (const l of L) { const o = l.id === E.ouverte; l.e.classList.toggle('ouverte', o); l.nomE.setAttribute('aria-expanded', o); } const l = ligne(E.ouverte); if (!l) return;
  const N = E.mode === 'nuits', autres = { '': 'rien', ...(N || numeros.length < 6 ? {} : { '*': 'ses autres nuits' }), ...Object.fromEntries(L.filter(q => q !== l).map(q => [q.id, q.nom])) }; f = { l, boite: el('div', { class: 'fiche' }), lecture: el('p', { class: 'lecture' }), toile: el('canvas', { class: N ? 'peau' : 'courbe', role: 'img' }), recit: el('div', { class: 'recit' }), outils: el('div', { class: 'outils' }) }; f.trace = el('div', { class: 'trace' }, f.toile);
  const choix = el('label', { html: `Comparer à <select>${options(autres, E.autre)}</select>` }); choix.querySelector('select').onchange = e => { E.autre = e.target.value; if (N) fiche(); demander('tout'); };
  if (N) { const o = el('label', { html: `Ordre des nuits <select>${options({ date: 'date', min: 'minimum', plongee: 'heure de plongée', lacher: 'heure de réchauffement' }, E.ordre)}</select>` }); o.querySelector('select').onchange = e => { E.ordre = e.target.value; demander('tout'); }; f.outils.append(o, choix);
    const M2 = Object.fromEntries(Object.entries(MES).map(([k, v]) => [k, v[0]])); if (ligne(E.autre)) for (const k of ['min', 'depart']) M2['autre:' + k] = `${MES[k][0]}, ${ligne(E.autre).nom}`; for (const k of ['axeX', 'axeY']) if (!(E[k] in M2)) E[k] = k === 'axeX' ? 'depart' : 'min';
    f.nuage = el('canvas', { role: 'img', 'aria-label': 'Une nuit par point' }); f.croise = el('div', { class: 'croise', html: `<p><select aria-label="Mesure verticale">${options(M2, E.axeY)}</select> selon <select aria-label="Mesure horizontale">${options(M2, E.axeX)}</select></p>` }); const [y, x] = f.croise.querySelectorAll('select'); y.onchange = () => { E.axeY = y.value; demander('dessin'); }; x.onchange = () => { E.axeX = x.value; demander('dessin'); }; f.croise.append(f.nuage);
    f.nuage.onclick = e => { const r = f.nuage.getBoundingClientRect(), p = (f.points || []).map(q => [Math.hypot(q.a - e.clientX + r.left, q.b - e.clientY + r.top), q]).sort((a, b) => a[0] - b[0])[0]; if (p && p[0] < 22) ouvrirNuit(p[1].n); };
  } else { f.mesurer = el('button', { type: 'button', class: 'simple', texte: 'Mesurer depuis ici' }); f.mesurer.onclick = () => { E.repere = E.repere === null ? E.cur : null; demander('cur'); }; f.outils.append(choix, f.mesurer); }
  f.boite.append(f.recit, f.trace, el('div', { class: 'gauche' }, f.lecture, f.outils), ...(f.croise ? [f.croise] : [])); l.e.append(f.boite);
}
const usage = l => { const k = 'u|' + l.id + '|' + E.nuit; if (!memoire.has(k)) memoire.set(k, K.habitudes(l.g, numeros.filter(n => n !== E.nuit && pleine(M(l, n))))); return memoire.get(k); };
const avecAn = () => E.source !== 'fictif' && numeros.at(-1) - numeros[0] > 300;
const rangees = l => { const N = numeros.map(n => M(l, n)); if (E.ordre === 'date') return N; const c = m => m.vide ? Infinity : E.ordre === 'min' ? m.min.T : (t => t === null ? Infinity : t - m.d)(instant(m, E.ordre)); return N.sort((a, b) => { const p = c(a), q = c(b); return p === q ? a.nuit - b.nuit : p - q; }); };
function ficheDessin(W, grand) {
  if (!f) return; const l = f.l; if (E.mode === 'nuits') { f.rangees = rangees(l); f.h = Z.peau(f.toile, W, l.g, f.rangees, E.survol, E.ordre === 'date' && (avecAn() ? 'an' : 'mois')); f.toile.setAttribute('aria-label', `Toutes les nuits de ${l.nom}, une rangée par nuit`); const val1 = (k, n) => { const [a, b] = k.startsWith('autre:') ? [ligne(E.autre), k.slice(6)] : [l, k]; if (!a) return NaN; const m = M(a, n); return pleine(m) ? MES[b][1](a, m) : NaN; }, F = k => MES[k.replace('autre:', '')][2], w = f.nuage.parentElement.clientWidth; f.points = Z.nuage(f.nuage, w, 230, numeros.map(n => ({ n, x: val1(E.axeX, n), y: val1(E.axeY, n), coul: M(l, n).lacher?.brutal ? Z.C.doux : Z.C.froid })), F(E.axeX), F(E.axeY), null); return; }
  const o = ligne(E.autre), nul = Number.isNaN(l.off); f.toile.setAttribute('aria-label', `Température et vitesse à ${l.nom}`); if (nul) { Z.ruban(f.toile, W, 60, null, 0, E.v, { nuits: [], moments: [], rien: manque[E.cale] }); return; }
  Z.courbe(f.toile, W, grand, { g: l.g, brut: l.brut, off: l.off, v: E.v, nuits: ombre(l), moments: nuitsVues(l).map(n => M(l, n)), g2: o && !Number.isNaN(o.off) ? o.g : null, off2: o?.off, nom2: o?.nom, vent: l.vent, usage: E.autre === '*' && largeur() <= 2 * JOUR ? { d: K.debutNuit(E.nuit) - K.AVANT, h: usage(l) } : null });
}
function recit() {
  if (!f) return; const l = f.l, o = ligne(E.autre), c = l.cuvette ? ` <em>Cuvette fermée, ${l.cuvette.creux}${NS}m de creux, station ${esc(l.cuvette.place)}.</em>` : ' <em>Vallée, plaine ou causse, sans cuvette fermée.</em>';
  if (E.mode === 'nuits') {
    const R = numeros.map(n => M(l, n)).filter(pleine); if (!R.length) { f.recit.innerHTML = `Aucune nuit complète pour l'instant : ajoute des relevés, en bas de page.`; return; }
    if (R.length < 3) { f.recit.innerHTML = `${R.length === 1 ? 'Une seule nuit complète' : 'Deux nuits complètes'} pour l'instant. Ajoute des relevés, en bas de page, pour voir ce qui se répète.` + c; return; }
    const P = R.filter(m => m.plongee), B = R.filter(m => m.lacher?.brutal), r = R.reduce((a, b) => b.min.T < a.min.T ? b : a), s = [`${P.length ? `Plongée nette ${P.length === R.length ? 'toutes les nuits' : `${P.length}${NS}nuit${P.length > 1 ? 's' : ''} sur ${R.length}`}` : `Aucune plongée nette en ${R.length}${NS}nuit${R.length > 1 ? 's' : ''}`}${P.length ? `, en général ${(d => d < 0 ? dix(d) + ' avant' : dix(d) + ' après')(mediane(P.map(m => m.plongee.de - soleilDe(l, m.nuit).coucher)))} le coucher du soleil` : ''}.`, `Minimum le plus bas : ${degres(r.min.T, '°C')}, ${Z.nomNuit(r.nuit, avecAn()).toLowerCase().replace('nuit', 'la nuit')}.`, B.length ? `${B.length} réchauffement${B.length > 1 ? 's' : ''} ${B.length > 1 ? 'brutaux' : 'brutal'}.` : 'Aucun réchauffement brutal.'];
    if (o) { const D = numeros.map(n => [M(l, n), M(o, n)]).filter(([a, b]) => pleine(a) && pleine(b)), E2 = D.filter(([a, b]) => a.plongee && b.plongee), d = mediane(E2.map(([a, b]) => a.plongee.de - b.plongee.de)), t = mediane(D.map(([a, b]) => a.min.T - b.min.T)); s.push(`Avec ${o.nom} : ${E2.length}${NS}plongée${E2.length > 1 ? 's' : ''} la même nuit${E2.length ? `, ${l.nom} part ${Math.abs(d) < 10 ? 'en même temps' : `${duree(d)} ${d < 0 ? 'plus tôt' : 'plus tard'}`}` : ''}${D.length ? `, et son minimum est ${degres(Math.abs(t), '°C')} plus ${t < 0 ? 'bas' : 'haut'}` : ''} (valeurs médianes).`); }
    f.recit.innerHTML = esc(s.join(' ')) + c; return;
  }
  const m = M(l, E.nuit); if (m.vide) { f.recit.textContent = 'Aucun relevé cette nuit.'; return; } const p = m.plongee, r = m.lacher, s = [];
  if (p) { const d = p.de - soleilDe(l, E.nuit).coucher, q = fragile(l, E.nuit); s.push(`Plongée de ${heure(p.de)} à ${heure(p.a)} : ${ecart(p.dT)}, soit ${ecart(p.vitesse)} par heure. Elle part ${Math.abs(d) < 10 ? 'au coucher du soleil' : `${dix(d)} ${d < 0 ? 'avant' : 'après'} le coucher du soleil`}.`); const e = q.tard - q.tot; if (p.pause.dT >= 2) s.push(`Elle est interrompue à ${heure(p.pause.de)} par une remontée de ${degres(p.pause.dT, '°C')}.`); else if (e > 20) s.push(`Départ progressif, entre ${heure(q.tot)} et ${heure(q.tard)} selon le réglage.`); if (q.perdue) s.push('Baisse lente : elle n\'est plus repérée si on exige 3' + NS + '°C par heure.'); } else s.push('Pas de plongée nette.');
  s.push(m.min.bord ? `Il ne fait jamais plus froid qu'au début, ${degres(m.min.T, '°C')}.` : `Minimum ${degres(m.min.T, '°C')} à ${heure(m.min.t)}.`); if (m.sursauts.length) s.push(`Avant cela, ${m.sursauts.length > 1 ? m.sursauts.length + ' sursauts' : 'un sursaut'} : ${m.sursauts.map(q => `${ecart(q.dT)} à partir de ${heure(q.de)}`).join(', ')}.`);
  s.push(r ? r.brutal ? `Réchauffement brutal à ${heure(r.quand)} : ${ecart(r.vif)} en vingt minutes.` : `Réchauffement progressif à partir de ${heure(r.quand)}, ${ecart(r.vif)} au plus en vingt minutes.` : 'Pas de réchauffement net avant 17' + NS + 'h.'); if (m.couverture < .8) s.push(`Attention, il manque ${Math.round(100 - m.couverture * 100)}${NS}% de la nuit.`);
  const Q = numeros.map(n => M(l, n)).filter(pleine); if (Q.length > 9 && pleine(m)) { const g = 1 + Q.filter(q => q.min.T < m.min.T).length; s.push(g === 1 ? `C'est la nuit la plus froide des ${Q.length} suivies.` : `${g}e nuit la plus froide sur ${Q.length}.`); }
  if (o) { const q = M(o, E.nuit); if (!q.vide) s.push(`${o.nom} descend à ${degres(q.min.T, '°C')}${q.plongee && p ? ` et plonge ${Math.abs(q.plongee.de - p.de) < 10 ? 'au même moment' : duree(q.plongee.de - p.de) + (q.plongee.de < p.de ? ' plus tôt' : ' plus tard')}` : ''}.`); } f.recit.innerHTML = esc(s.join(' ')) + c;
}

// --- Le repère vertical et les valeurs lues
function curseur() {
  const N = E.mode === 'nuits', x = N ? (E.curN ?? -9) / K.LARGE : (E.cur - E.v[0]) / largeur(), q = document.documentElement.style; q.setProperty('--x', x >= 0 && x <= 1 ? x : -9); const rx = E.repere === null || N ? -9 : (E.repere - E.v[0]) / largeur(); q.setProperty('--r', rx >= 0 && rx <= 1 ? rx : -9); for (const t of document.querySelectorAll('.trace')) t.classList.toggle('repere', rx >= 0 && rx <= 1 && !t.closest('.axe'));
  if (N) { const m = f?.rangees?.[E.survol]; $('heure').innerHTML = E.curN >= 0 ? heure(K.debutNuit(E.nuit) - K.AVANT + E.curN) : ''; for (const l of L) { const R = numeros.map(n => M(l, n)).filter(pleine), v = mediane(R.map(q => q.min.T)); peindre(l, v); } if (f) f.lecture.innerHTML = m ? `<b>${Z.nomNuit(m.nuit, E.source !== 'fictif')}</b>${m.vide ? '. Aucun relevé.' : `. Minimum ${degres(m.min.T, '°C')} à ${heure(m.min.t)}${m.plongee ? `, plongée à ${heure(m.plongee.de)}` : ''}.${E.curN >= 0 ? ` À ${heure(m.d - K.AVANT + E.curN)} : ${degres(K.val(f.l.g, 'T', m.d - K.AVANT + E.curN), '°C')}.` : ''}`}` : 'Touche une rangée pour ouvrir cette nuit.'; return; }
  const c = E.cale === 'heure'; $('heure').innerHTML = c ? `${heure(E.cur)}${largeur() > K.LARGE + 1 ? `<small>${Z.jourCourt(Math.floor(K.enLocal(E.cur) / JOUR))}</small>` : ''}` : Math.abs(E.cur) < 5 ? { plongee: 'départ', min: 'minimum', lacher: 'réchauffement' }[E.cale] : `${duree(E.cur)}<small>${E.cur < 0 ? 'avant' : 'après'} ${{ plongee: 'le départ', min: 'le minimum', lacher: 'le réchauffement' }[E.cale]}</small>`;
  for (const l of L) peindre(l, Number.isNaN(l.off) ? NaN : K.val(l.g, 'T', l.off + E.cur));
  if (!f) return; const l = f.l, t = l.off + E.cur, v = K.val(l.g, 'T', t), w = K.vitesse(l.g, t), h = K.val(l.g, 'H', t), D = K.val(l.g, 'D', t), o = ligne(E.autre); let s = v === v ? `<b>${heure(t)} : ${degres(v, '°C')}</b>${w === w ? `, ${ecart(w)} par heure` : ''}${h === h ? `. Humidité ${Math.round(h)}${NS}%` : ''}${D === D ? `, point de rosée ${degres(D, '°C')}` : ''}.` : `<b>${Number.isNaN(t) ? 'Hors de la nuit' : heure(t)}</b> : pas de relevé.`;
  if (o) { const q = K.val(o.g, 'T', o.off + E.cur); if (q === q) s += ` ${esc(o.nom)} ${degres(q, '°C')}, écart ${ecart(v - q)}.`; }
  if (E.repere !== null) { const [p, q] = E.cur < E.repere ? [E.cur, E.repere] : [E.repere, E.cur], a = K.val(l.g, 'T', l.off + p), b = K.val(l.g, 'T', l.off + q); s += q - p < 5 ? ` <span class="ecart">Mesure depuis ${heure(t)} : déplace le repère.</span>` : ` <span class="ecart">De ${heure(l.off + p)} à ${heure(l.off + q)} : ${ecart(b - a)} en ${duree(q - p)}, soit ${ecart((b - a) / ((q - p) / 60))} par heure.</span>`; } f.lecture.innerHTML = s; f.mesurer.textContent = E.repere === null ? 'Mesurer depuis ici' : 'Effacer la mesure';
}
function peindre(l, v) { l.valE.textContent = degres(v); l.valE.style.background = v === v ? Z.teinte(v) : 'transparent'; l.valE.style.color = v === v ? Z.surTeinte(v) : Z.C.encre2; }

// --- Gestes : un doigt lit, deux doigts zooment ; à la souris, survoler lit et glisser déplace
const doigts = new Map(); let geste = null; const cible = e => e.target.closest?.('canvas.ruban, canvas.courbe, canvas.tous, canvas.peau'), part = (c, x) => { const r = c.getBoundingClientRect(); return borne((x - r.left) / r.width, 0, 1); };
function lire(c, e) { const p = part(c, e.clientX); if (E.mode === 'nuits') { E.curN = Math.round(p * K.LARGE / 10) * 10; if (c.classList.contains('peau')) { const i = borne(Math.floor((e.clientY - c.getBoundingClientRect().top) / f.h), 0, f.rangees.length - 1); if (i !== E.survol) { E.survol = i; demander('dessin'); } } } else E.cur = Math.round((E.v[0] + p * largeur()) / 10) * 10; demander('cur'); }
document.querySelector('main').addEventListener('pointerdown', e => { const c = cible(e); if (!c || e.button) return; doigts.set(e.pointerId, e.clientX); geste = { c, x: e.clientX, y: e.clientY, t: performance.now(), bouge: false, v: [...E.v], ec: null }; if (doigts.size === 2) { const [a, b] = [...doigts.values()]; geste.ec = Math.abs(a - b); geste.mi = part(c, (a + b) / 2); geste.ancre = E.v[0] + geste.mi * largeur(); geste.w = largeur(); } else if (e.pointerType !== 'mouse') lire(c, e); c.setPointerCapture?.(e.pointerId); });
document.querySelector('main').addEventListener('pointermove', e => {
  const c = cible(e); if (!doigts.has(e.pointerId)) { if (c && e.pointerType === 'mouse') lire(c, e); return; } doigts.set(e.pointerId, e.clientX); if (!geste) return; if (Math.hypot(e.clientX - geste.x, e.clientY - geste.y) > 5) geste.bouge = true;
  if (doigts.size === 2 && geste.ec !== null && E.mode === 'nuit') { const [a, b] = [...doigts.values()], [i, j] = E.cale === 'heure' ? etendue() : [-JOUR, JOUR], w = borne(geste.w * Math.max(20, geste.ec) / Math.max(20, Math.abs(a - b)), 90, j - i), m = part(geste.c, (a + b) / 2), p = borne(geste.ancre - m * w, i, j - w); E.v = [p, p + w]; geste.bouge = true; suivre(); return demander('dessin'); }
  if (e.pointerType === 'mouse' && E.mode === 'nuit' && geste.bouge) { const r = geste.c.getBoundingClientRect(), d = (geste.x - e.clientX) / r.width * largeur(); glisser(geste.v[0] + d - E.v[0]); } else if (doigts.size === 1) lire(geste.c, e);
});
for (const q of ['pointerup', 'pointercancel']) addEventListener(q, e => { if (!doigts.delete(e.pointerId) || !geste) return; const g = geste; if (!doigts.size) { geste = null; if (q === 'pointerup' && !g.bouge && performance.now() - g.t < 500) { if (g.c.classList.contains('peau')) ouvrirNuit(f.rangees[E.survol]?.nuit); else { const id = g.c.closest('.station')?.dataset.id; if (id && id !== E.ouverte && g.c.classList.contains('ruban')) deplier(id); } } if (g.bouge) demander('tout'); } });
document.querySelector('main').addEventListener('wheel', e => { const c = cible(e); if (!c || E.mode !== 'nuit') return; if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomer(Math.exp(e.deltaY * .01), part(c, e.clientX)); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); glisser(e.deltaX / c.clientWidth * largeur()); } }, { passive: false });
$('lignes').addEventListener('keydown', e => { if (e.target.closest('select, input')) return; const a = { ArrowLeft: -10, ArrowRight: 10 }[e.key]; if (a) { e.preventDefault(); if (E.mode === 'nuits') E.curN = borne((E.curN ?? 720) + a, 0, K.LARGE); else E.cur = borne(E.cur + a * (e.shiftKey ? 6 : 1), E.v[0], E.v[1]); demander('cur'); } else if (E.mode === 'nuit' && (e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); allerA(E.nuit + (e.key === 'PageUp' ? -1 : 1), Math.abs(largeur() - K.LARGE) > 1); } else if (e.key === '+' || e.key === '-') zoomer(e.key === '+' ? .7 : 1.4, (E.cur - E.v[0]) / largeur()); });
$('periode').addEventListener('pointerdown', e => { const p = $('periode'), [a, b] = etendue(), va = x => { const t = a + part(p, x) * (b - a); if (E.cale !== 'heure' || largeur() <= K.LARGE + 1) allerA(K.nuitDe(t)); else glisser(t - largeur() / 2 - E.v[0]); }; p.setPointerCapture(e.pointerId); va(e.clientX); p.onpointermove = q => va(q.clientX); p.onpointerup = p.onpointercancel = () => { p.onpointermove = null; demander('tout'); }; });

// --- Commandes
function deplier(id) { const l = ligne(id), y = l.e.getBoundingClientRect().top; E.ouverte = E.ouverte === id ? null : id; E.repere = null; E.survol = -1; if (E.autre === id) E.autre = ''; fiche(); scrollBy(0, l.e.getBoundingClientRect().top - y); demander('tout'); }
function ouvrirNuit(n) { if (n === undefined) return; E.mode = 'nuit'; E.survol = -1; E.cur = null; E.cale = 'heure'; fiche(); allerA(n); }
$('lignes').addEventListener('click', e => { const b = e.target.closest('.nom'); if (b) deplier(b.closest('.station').dataset.id); });
const bouton = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.dataset.v); });
bouton('source', v => { if (v === E.source) return; E.source = v; E.nuit = null; E.cur = null; E.cale = 'heure'; E.repere = null; E.survol = -1; preparer(); });
bouton('mode', v => { if (v === E.mode) return; E.mode = v; E.survol = -1; E.curN = -1; if (v === 'nuits' && !E.ouverte) E.ouverte = plusFroide().id; for (const l of L) l.e.classList.remove('sans'); fiche(); ranger(); allerA(E.nuit); });
bouton('cale', caler); const montrer = v => { v = +v; const [a, b] = etendue(), w = v ? Math.min(v * JOUR, b - a) : b - a, c = (K.debutNuit(E.nuit) + K.debutNuit(E.nuit + 1)) / 2, p = borne(c - w / 2, a, b - w); animer(v === 1 ? [K.debutNuit(E.nuit) - K.AVANT, K.debutNuit(E.nuit + 1)] : [p, p + w]); }; for (const g of document.querySelectorAll('.zoom')) g.addEventListener('click', e => { const b = e.target.closest('button'); if (b) montrer(b.dataset.v); }); $('entiere').onclick = () => montrer(1);
$('tri').onchange = e => { E.tri = e.target.value; ranger(); demander('tout'); }; $('super').onchange = e => { E.ensemble = e.target.checked; demander('tout'); }; $('avant').onclick = () => allerA(numeros.findLast(n => n < E.nuit) ?? E.nuit); $('apres').onclick = () => allerA(numeros.find(n => n > E.nuit) ?? E.nuit);
$('seuil').oninput = e => { E.seuil = +e.target.value; $('v-seuil').textContent = `${String(E.seuil).replace('.', ',')} °C par heure`; memoire.clear(); if (E.cale !== 'heure') for (const l of L) l.off = instant(M(l, E.nuit), E.cale) ?? NaN; ranger(); demander('tout'); };
$('telecharger').onclick = () => {
  const n1 = x => Number.isFinite(x) ? (Math.round(x * 10) / 10).toString() : '', h = t => t === undefined || t === null ? '' : new Date(K.enLocal(t) * 6e4).toISOString().slice(0, 16).replace('T', ' '), R = [['donnees', 'station_id', 'station', 'altitude_m', 'nuit_du', 'releves_pct', 'coucher_soleil', 'temp_17h', 'plongee_debut', 'plongee_fin', 'plongee_ecart', 'plongee_par_heure', 'plongee_debut_tot', 'plongee_debut_tard', 'plongee_faible', 'minimum', 'minimum_heure', 'minutes_sous_moins10', 'minutes_sous_moins20', 'minutes_sous_moins30', 'rechauffement_heure', 'rechauffement_type', 'hausse_max_20min', 'reglage_par_heure']];
  for (const l of L) for (const n of numeros) { const m = M(l, n); if (m.vide) continue; const p = m.plongee, r = m.lacher, q = p && fragile(l, n); R.push([E.source === 'fictif' ? 'FICTIF' : 'Infoclimat', l.id, l.nom, l.alt ?? '', new Date(n * 864e5).toISOString().slice(0, 10), Math.round(m.couverture * 100), h(soleilDe(l, n).coucher), n1(m.depart), h(p?.de), h(p?.a), n1(p?.dT), n1(p?.vitesse), h(q?.tot), h(q?.tard), p ? (q.perdue ? 'oui' : 'non') : '', n1(m.min.T), h(m.min.t), ...m.sous, h(r?.quand), r ? (r.brutal ? 'brutal' : 'progressif') : '', n1(r?.vif), E.seuil]); }
  const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + R.map(r => r.join(';')).join('\r\n')], { type: 'text/csv' })), download: E.source === 'fictif' ? 'nuits-froides-FICTIF.csv' : 'nuits-froides.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
};

// --- Ajouter des relevés, préparer un export
$('fichiers').onchange = async e => { const F = [...e.target.files]; if (!F.length) return; $('etat').textContent = 'Lecture…'; await new Promise(r => setTimeout(r, 30)); const { bilan, garde, series } = await ajouter(F); e.target.value = ''; const bons = bilan.filter(b => !b.erreur); if (bons.length) { const x = await charger(); if (!garde) for (const k in series) x.series[k] = K.reunir(x.series[k], series[k].s); brut = { ...x, fictif: brut.fictif }; E.source = 'reel'; E.nuit = null; E.cur = null; E.cale = 'heure'; preparer(); } $('etat').textContent = bilan.map(b => b.erreur ? `${b.nom} : ${b.erreur}.` : `${b.nom} : ${b.lues.toLocaleString('fr-FR')} relevés de ${b.stations} station${b.stations > 1 ? 's' : ''} ajoutés.`).join(' ') + (garde ? '' : ' Ce navigateur ne peut pas les garder : ils disparaîtront en fermant la page.'); };
$('oublier').onclick = async () => { await oublier(); brut = { ...await charger(), fictif: brut.fictif }; E.nuit = null; E.cur = null; preparer(); $('etat').textContent = 'Relevés ajoutés effacés de ce navigateur.'; };
function liens() {
  const a = Date.parse($('du').value) / 864e5, b = Date.parse($('au').value) / 864e5, o = $('liens'); o.replaceChildren(); if (!(b >= a)) return; if (b - a > 130) { o.append(el('li', { texte: 'Plus de quatre mois : le script pour ordinateur est plus adapté (voir le LISEZMOI).' })); return; }
  const iso = j => new Date(j * 864e5).toISOString().slice(0, 10), ids = [...new Set([...brut.stations.map(s => s.id), ...Object.keys(brut.series)])].map(i => '&stations[]=' + i).join(''); for (let j = a; j <= b; j += 7) { const k = Math.min(b, j + 6), u = `https://www.infoclimat.fr/opendata/?method=get&format=csv${ids}&start=${iso(j)}&end=${iso(k)}&token=`, du = new Date(j * 864e5).getUTCMonth() === new Date(k * 864e5).getUTCMonth() ? Z.jourLong(j).split(' ')[0] : Z.jourLong(j), t = `du ${du} au ${Z.jourLong(k, true)}`, q = el('button', { type: 'button', texte: 'Copier l\'adresse ' + t }); q.onclick = async () => { try { await navigator.clipboard.writeText(u); q.textContent = 'Adresse copiée, ' + t; } catch { prompt('Copie cette adresse', u); } }; o.append(el('li', {}, q)); }
}
$('du').onchange = $('au').onchange = liens;

// --- Adresse de la vue, démarrage
let attente = 0; function noter() { clearTimeout(attente); attente = setTimeout(() => { const p = new URLSearchParams(); if (E.source === 'fictif') p.set('donnees', 'fictif'); if (E.mode === 'nuits') p.set('vue', 'nuits'); p.set('nuit', new Date(E.nuit * 864e5).toISOString().slice(0, 10)); if (E.ouverte) p.set('station', E.ouverte); if (E.autre) p.set('avec', E.autre); if (E.cale !== 'heure') p.set('cale', E.cale); if (E.tri !== 'geo') p.set('tri', E.tri); try { history.replaceState(null, '', '?' + p); } catch { } }, 500); }
let l0 = 0; new ResizeObserver(() => { if (innerWidth !== l0) { l0 = innerWidth; if (brut) demander('dessin'); } }).observe(document.body);
try {
  brut = await charger(); const n = Date.parse(adresse.get('nuit')) / 864e5; if (Number.isFinite(n)) E.nuit = n; if (adresse.get('tri') in { alt: 1, plongee: 1, min: 1, lacher: 1 }) E.tri = adresse.get('tri'); E.ouverte = adresse.get('station'); E.autre = adresse.get('avec') || ''; preparer(); const c = adresse.get('cale'); if (['plongee', 'min', 'lacher'].includes(c) && E.mode === 'nuit') { E.cale = c; E.cur = 0; E.v = [-720, 720]; allerA(E.nuit); }
  $('du').value = '2024-12-01'; $('au').value = '2025-02-28'; liens(); await document.fonts.ready; await Promise.all(['600 13px "Cabin Condensed"', '700 13px "Cabin Condensed"'].map(q => document.fonts.load(q))); demander('tout'); document.body.dataset.pret = '1';
} catch (e) { $('perimetre').textContent = 'Les relevés n\'ont pas pu être lus. Recharge la page.'; console.error(e); }
