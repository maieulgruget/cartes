/* Une nuit, quatorze trous à froid : une seule horloge pour toutes les stations. Page autonome, sans fond de carte en ligne.
   donnees/lieux.json et fond.webp sont faits par relais/nuit_froide.py. Le temps est en minutes depuis le 3 janvier à 17 h, heure locale. */
(async function () {
  const $ = id => document.getElementById(id), NS = '\u202f', MOINS = '\u2212', FIN = 1440, LEVER = 921;
  const D = await (await fetch('donnees/lieux.json')).json(), L = D.lieux.sort((a, b) => a.y - b.y), P = Object.fromEntries(L.map(l => [l.nom, l]));
  const borne = (x, a, b) => Math.min(b, Math.max(a, x)), nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, NS);
  const degre = (t, u) => (t < -.05 ? MOINS : '') + Math.abs(t).toFixed(1).replace('.', ',') + (u ? NS + '°C' : '°');
  const enHeure = m => { m = Math.round(m) + 17 * 60; const M = m % 60; return Math.floor(m / 60) % 24 + NS + 'h' + (M ? NS + String(M).padStart(2, '0') : ''); };
  function lire(l, m) { const T = l.t; let a = 0, b = T.length - 1; if (m <= T[0][0]) return T[0][1]; if (m >= T[b][0]) return T[b][1]; while (b - a > 1) { const c = (a + b) >> 1; T[c][0] <= m ? a = c : b = c; } return T[a][1] + (T[b][1] - T[a][1]) * (m - T[a][0]) / (T[b][0] - T[a][0]); }
  // ocre au-dessus de zéro, neutre à zéro, puis de plus en plus bleu et sombre
  const RAMPE = [[8, [236, 178, 128]], [3, [244, 216, 190]], [0, [226, 232, 238]], [-6, [168, 209, 232]], [-12, [94, 155, 209]], [-18, [51, 101, 178]], [-24, [44, 58, 138]], [-34, [36, 22, 82]]];
  function teinte(t) { let i = 0; while (i < RAMPE.length - 2 && t < RAMPE[i + 1][0]) i++; const [a, A] = RAMPE[i], [b, B] = RAMPE[i + 1], u = borne((t - a) / (b - a), 0, 1); return A.map((v, k) => Math.round(v + (B[k] - v) * u)); }
  const rgb = t => `rgb(${teinte(t)})`, clair = t => { const c = teinte(t); return c[0] * .3 + c[1] * .59 + c[2] * .11 > 150; };

  // ---------- les moments de la nuit : de, à (minutes), station, phrase ; tous les chiffres viennent des relevés ----------
  const M = [
    [0, 0, 'Solaison', `À 17${NS}h, la doline de Solaison est déjà à ${MOINS}26${NS}°C : elle a gardé son froid toute la journée.`],
    [240, 390, 'Reculfoz', `Reculfoz attend 21${NS}h, puis plonge : de ${MOINS}6 à ${MOINS}18${NS}°C en deux heures et demie.`],
    [430, 500, 'Darbounouse', `Dans le Vercors, Darbounouse ne décroche qu'après minuit.`],
    [510, 540, 'Mas-Saint-Chély', `Sur le causse Méjean, c'est l'inverse : dès 1${NS}h${NS}30, l'air se réchauffe.`],
    [550, 550, 'Solaison', `Le plus froid de la nuit : ${MOINS}33,1${NS}°C au fond de la doline de Solaison, à 2${NS}h${NS}10.`],
    [560, 680, 'L\'Oscence', `À 7${NS}km de Darbounouse, l'Oscence plonge à son tour, deux heures après elle.`],
    [760, 760, 'Reculfoz', `Reculfoz touche ${MOINS}28,1${NS}°C à 5${NS}h${NS}40, alors que Solaison se réchauffe déjà un peu.`],
    [960, 980, 'Solaison', `Solaison se vide d'un coup : 14${NS}°C de plus en vingt minutes, juste après 9${NS}h.`],
    [1220, 1240, 'Darbounouse', `Darbounouse tient jusqu'à 13${NS}h${NS}20, puis prend 9${NS}°C en vingt minutes.`],
    [1320, 1340, 'Reculfoz', `Reculfoz et Les Pontets, à 2${NS}km l'un de l'autre, lâchent ensemble vers 15${NS}h.`],
    [1440, 1440, 'Solaison', `Vingt-quatre heures après, plus aucune station n'est sous ${MOINS}3${NS}°C.`]];
  const auMoment = m => { let i = 0; while (i < M.length - 1 && M[i + 1][0] <= m + .01) i++; return i; };

  // ---------- état ----------
  let t = 0, choix = P.Solaison, choisi = false, joue = false, dernier = 0, attente = 0, attenteImage = false;
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- carte et liste, reliées par un trait de rappel ----------
  const liste = $('liste'), traits = $('traits'), fond = $('fond'), NSVG = 'http://www.w3.org/2000/svg';
  const el = (n, a, p) => { const e = document.createElementNS(NSVG, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  for (const l of L) {
    const b = document.createElement('button'); b.type = 'button'; b.className = l.cuvette ? 'creux' : ''; l.val = document.createElement('b'); const n = document.createElement('span'); n.textContent = l.nom; b.append(l.val, n); liste.appendChild(b); l.b = b;
    b.onclick = () => { choisi = true; choix = l; selection(); dessiner(); };
    l.lien = el('path', {}, traits);
  }
  for (const l of [...L].sort((a, b) => !!a.cuvette - !!b.cuvette)) l.rond = el('circle', { r: l.cuvette ? 6 : 4.6, class: l.cuvette ? 'creux' : '' }, traits);
  for (const n of D.massifs) { n.e = el('text', { class: 'massif', 'text-anchor': 'end' }, null); n.e.textContent = n.nom; traits.prepend(n.e); }
  function placer() {
    const h = $('pays').clientHeight, w = h * D.fond[0] / D.fond[1], W = $('pays').clientWidth, g = W - liste.offsetWidth - 5, dec = Math.min(0, g - w - 4), pas = h / L.length;
    fond.style.left = dec + 'px'; for (const n of D.massifs) { n.e.setAttribute('x', Math.max(dec + n.x * w, n.e.getComputedTextLength() + 6)); n.e.setAttribute('y', n.y * h); }
    L.forEach((l, i) => { const x = dec + l.x * w, y = l.y * h, Y = (i + .5) * pas, xc = Math.max(x + 6, g - 16 - Math.abs(Y - y) * .35); l.rond.setAttribute('cx', x); l.rond.setAttribute('cy', y); l.lien.setAttribute('d', `M${x},${y}L${xc},${y}L${g - 6},${Y}H${g}`); });
  }
  function selection() { for (const l of L) { const s = l === choix; l.b.setAttribute('aria-pressed', s); l.lien.setAttribute('class', s ? 'ici' : ''); if (s) traits.insertBefore(l.lien, traits.querySelector('circle')); } $('choisie').textContent = choix.nom + (choix.ou.includes(choix.nom) ? '' : ', ' + choix.ou); tracer(); }

  // ---------- courbes ----------
  const svg = $('courbes'); let X, Y;
  function tracer() {
    const w = svg.clientWidth, h = svg.clientHeight, g = 30, b = h - 19; svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    X = m => g + m / FIN * (w - g - 8); Y = v => 5 + (8 - v) / 43 * (b - 8);
    const chemin = l => 'M' + l.t.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('L');
    svg.innerHTML = `<rect class="noir" x="${X(0)}" y="0" width="${X(LEVER) - X(0)}" height="${b}" rx="4"/>`
      + [0, -10, -20, -30].map(v => `<line class="grille ${v ? '' : 'zero'}" x1="${g}" x2="${w - 8}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${g - 5}" y="${Y(v) + 4}" text-anchor="end">${v ? MOINS + -v : 0}°</text>`).join('')
      + [0, 360, 720, 1080, 1440].map(m => `<text x="${X(m)}" y="${h - 2}" text-anchor="${m === 0 ? 'start' : m === FIN ? 'end' : 'middle'}">${enHeure(m)}</text>`).join('')
      + L.filter(l => !l.cuvette && l !== choix).map(l => `<path class="c2" d="${chemin(l)}"/>`).join('') + L.filter(l => l.cuvette && l !== choix).map(l => `<path class="c1" d="${chemin(l)}"/>`).join('') + `<path class="c3" d="${chemin(choix)}"/>`
      + M.map(m => `<path class="moment" style="fill:var(--doux)" d="M${X(m[0]) - 3.5},${b + 5}h7l-3.5,-5z"/>`).join('')
      + `<line class="ici" id="ici" y1="0" y2="${b}"/><circle class="bille" id="bille" r="7"/><text class="nom" id="nom"></text>`;
  }

  // ---------- cinq coupes ----------
  const EX = 4, creux = L.filter(l => l.cuvette).sort((a, b) => b.cuvette.creux - a.cuvette.creux);
  for (const l of creux) {
    const d = document.createElement('div'), p = document.createElement('p'), n = document.createElement('b'), s = document.createElement('span'); d.className = 'coupe'; n.textContent = l.nom; s.textContent = `${l.cuvette.creux}${NS}m de creux, ${nb(l.cuvette.ha)}${NS}ha`;
    l.deg = document.createElement('em'); p.append(n, s, l.deg); l.svg = el('svg', { role: 'img', 'aria-label': `Coupe de la cuvette de ${l.nom}` }); d.append(p, l.svg); $('coupes').appendChild(d);
  }
  function tracerCoupes() {
    for (const l of creux) {
      const c = l.cuvette, w = l.svg.clientWidth, h = l.svg.clientHeight, k = w / ((c.coupe.length - 1) * D.pas_coupe), y = v => h - 9 - v * k * EX, B = c.bord - c.fond, pts = c.coupe.map((v, i) => [i * D.pas_coupe * k, y(v)]); l.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      let i = c.coupe.length >> 1, j = i; while (i > 0 && c.dedans[i - 1] === '1') i--; while (j < pts.length - 1 && c.dedans[j + 1] === '1') j++;
      l.svg.innerHTML = `<path class="sol" d="M0,${h + 2}L${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}L${w},${h + 2}Z"/><path class="air" d="M${pts[i][0]},${y(B)}L${pts.slice(i, j + 1).map(p => p[0].toFixed(1) + ',' + Math.max(p[1], y(B)).toFixed(1)).join('L')}L${pts[j][0]},${y(B)}Z"/><line class="bord" x1="${pts[i][0]}" x2="${pts[j][0]}" y1="${y(B)}" y2="${y(B)}"/>`; l.air = l.svg.querySelector('.air');
    }
  }

  // ---------- une heure ----------
  let dit = '';
  function dessiner() {
    for (const l of L) { const v = lire(l, t), c = rgb(v), T = degre(v); l.rond.setAttribute('fill', c); if (l.val.textContent !== T) { l.val.textContent = T; l.val.style.background = c; l.val.style.color = clair(v) ? '#17263c' : '#fff'; } if (l.air) { l.air.setAttribute('fill', c); l.deg.textContent = degre(v, true); } }
    const v = lire(choix, t), x = X(t), w = svg.clientWidth, n = $('nom'), droite = x > w * .6;
    $('ici').setAttribute('x1', x); $('ici').setAttribute('x2', x); $('bille').setAttribute('cx', x); $('bille').setAttribute('cy', Y(v)); $('bille').setAttribute('fill', rgb(v));
    n.textContent = `${choix.nom} ${degre(v, true)}`; n.setAttribute('x', x + (droite ? -13 : 13)); n.setAttribute('text-anchor', droite ? 'end' : 'start'); n.setAttribute('y', borne(Y(v) + (v < -22 ? -15 : 20), 16, svg.clientHeight - 26));
    const h = enHeure(Math.round(t / 10) * 10); if ($('heure').textContent !== h) $('heure').textContent = h;
    const p = M[auMoment(t)][3]; if (p !== dit) { dit = p; $('phrase').textContent = p; }
    svg.setAttribute('aria-valuenow', Math.round(t)); svg.setAttribute('aria-valuetext', `${h}, ${choix.nom} ${degre(v, true)}`);
  }
  const suivre = () => { const l = P[M[auMoment(t)][2]]; if (!choisi && l !== choix) { choix = l; selection(); } };
  const aller = m => { t = borne(m, 0, FIN); suivre(); if (!attenteImage) { attenteImage = true; requestAnimationFrame(() => { attenteImage = false; dessiner(); }); } };

  // ---------- la nuit se joue : vite entre deux moments, lentement pendant, avec un arrêt pour lire ----------
  let but = null;
  function image(h) {
    if (!joue) return; const dt = Math.min(80, h - (dernier || h)); dernier = h;
    if (attente > 0) attente -= dt;
    else {
      const m = M[auMoment(t)], dans = t < m[1] - 1e-6, avant = t; t = Math.min(FIN, t + dt / 1000 * (dans ? Math.max(12, (m[1] - m[0]) / 2.6) : 75));
      const s = M.find(q => q[0] > avant + 1e-6 && q[0] <= t + 1e-6); if (s) { t = s[0]; if (s[0] === s[1]) attente = 2600; }
      if (dans && t >= m[1]) { t = m[1]; attente = 2300; }
      if (but !== null && t >= but) { t = but; but = null; suivre(); dessiner(); return arreter(); }
      if (t >= FIN) { t = FIN; suivre(); dessiner(); return arreter(); }
      suivre();
    }
    dessiner(); requestAnimationFrame(image);
  }
  function lancer() { if (t >= FIN) t = 0; joue = true; dernier = 0; $('picto').setAttribute('d', 'M7 5h4v14H7zM13 5h4v14h-4z'); $('jouer').setAttribute('aria-label', 'Arrêter la nuit'); requestAnimationFrame(image); }
  function arreter() { joue = false; but = null; attente = 0; $('picto').setAttribute('d', 'M8 5v14l11-7z'); $('jouer').setAttribute('aria-label', 'Lancer la nuit'); }
  $('jouer').onclick = () => { if (joue) arreter(); else { choisi = false; attente = t === 0 ? 2600 : 0; lancer(); } };
  $('suivant').onclick = () => { arreter(); choisi = false; const i = t >= FIN ? 0 : M.findIndex(m => m[0] > t + .01), m = M[Math.max(0, i)]; t = m[0]; suivre(); dessiner(); if (m[1] > m[0]) { if (calme) aller(m[1]); else { but = m[1]; lancer(); } } };
  const depuis = e => (e.clientX - svg.getBoundingClientRect().left - 30) / (svg.clientWidth - 38) * FIN;
  svg.addEventListener('pointerdown', e => { arreter(); svg.setPointerCapture(e.pointerId); aller(depuis(e)); });
  svg.addEventListener('pointermove', e => { if (svg.hasPointerCapture(e.pointerId)) aller(depuis(e)); });
  svg.addEventListener('keydown', e => { const d = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -60, PageUp: 60 }[e.key]; if (d) { e.preventDefault(); arreter(); aller(Math.round(t / 10) * 10 + d); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); arreter(); aller(e.key === 'Home' ? 0 : FIN); } });

  // ---------- tableau ----------
  $('nombre').textContent = nb(L.reduce((s, l) => s + l.t.length, 0));
  for (const l of L) { const m = l.t.reduce((a, p) => p[1] < a[1] ? p : a), tr = document.createElement('tr'); for (const c of [l.nom, nb(l.alt) + NS + 'm', degre(lire(l, 0), true), degre(m[1], true), enHeure(m[0]), l.qui, l.licence]) { const td = document.createElement('td'); td.textContent = c; tr.appendChild(td); } document.querySelector('#table tbody').appendChild(tr); }

  const refaire = () => { placer(); selection(); tracerCoupes(); dessiner(); };
  addEventListener('resize', refaire); await document.fonts.ready; refaire();
  const vu = new URLSearchParams(location.search), h = parseFloat(vu.get('h'));   // ?h=9.3 ouvre sur une heure (de 17 à 17, le lendemain à partir de 0 h)
  if (h >= 0) { t = borne(((h - 17 + 24) % 24) * 60, 0, FIN); suivre(); dessiner(); } else if (calme) { t = 550; suivre(); dessiner(); } else { attente = 2600; lancer(); }
  document.body.dataset.pret = 1;
})();
