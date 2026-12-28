/* Le souffle du Tonga : une seule horloge pour le globe, la France et les tracés. Page autonome, sans fond de carte en ligne.
   donnees/ est fait par relais/onde_tonga.py. T est en heures UTC depuis le 15 janvier à minuit ; l'affichage ajoute une heure (Paris). */
(async function () {
  const $ = q => document.getElementById(q), NS = '\u202f', MOINS = '\u2212', borne = (x, a, b) => Math.max(a, Math.min(b, x)), doux = u => u * u * (3 - 2 * u), mel = (a, b, u) => a + (b - a) * u;
  const [G, D] = await Promise.all(['cotes', 'stations'].map(f => fetch(`donnees/${f}.json`).then(r => r.json())));
  const VOLCAN = [-175.393, -20.545], OPPOSE = [4.607, 20.545], CENTRE = [2.6, 46.45], R = 6371.0088, TOUR = 2 * Math.PI * R, DEB = 4.25, DEPART = (Date.parse(D.debut) - Date.parse('2022-01-15T00:00Z')) / 36e5, V1 = D.v1 || 318, V2 = D.v2 || 312;
  const S = D.stations, ENCRE = '#251a4d', ENCRE2 = '#5d5a78', REGLURE = '#bcd6c6', PAPIER = '#f1f5ef', HAUSSE = '#5b2bb0', BAISSE = '#c4591a';
  $('fictif').hidden = !D.fictif; $('combien').textContent = S.length;

  // Distance parcourue par l'onde (km) ; les deux vitesses mesurées se raccordent autour du passage au Sahara
  const parcouru = T => { const k = doux(borne((T - 21.3) / 1.9, 0, 1)); return Math.max(0, (T - DEB) * 3.6 * mel(V1, V2, k)); };
  const lire = (a, T) => { const x = (T - DEPART) * 60 / D.pas, i = Math.floor(x); if (i < 0 || i >= a.length - 1 || a[i] === null || a[i + 1] === null) return NaN; return mel(a[i], a[i + 1], x - i); };
  const teinte = r => { const u = borne(r / 1.1, -1, 1), a = Math.pow(Math.abs(u), .8), c = u > 0 ? [91, 43, 176] : [196, 89, 26]; return `rgb(${[214, 222, 212].map((v, k) => Math.round(mel(v, c[k], a)))})`; };
  const heure = T => { const m = Math.round((T + 1) * 60), h = Math.floor(m / 60) % 24; return `${h}${NS}h${NS}${String(m % 60).padStart(2, '0')}`; }, hpa = (v, s) => (v < 0 ? MOINS : s ? '+' : '') + Math.abs(v).toFixed(1).replace('.', ',') + NS + 'hPa', nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, NS);

  // ---------- déroulé : [seconde de lecture, T] ; lent quand l'onde est sur la France ----------
  const F = [[0, DEB], [1.6, DEB + .02], [10.5, 18.35], [24, 20.35], [31, 23.05], [45, 25.75], [46.5, 26]], DUREE = F.at(-1)[0];
  const versT = s => { let i = 0; while (i < F.length - 2 && s > F[i + 1][0]) i++; return mel(F[i][1], F[i + 1][1], borne((s - F[i][0]) / (F[i + 1][0] - F[i][0]), 0, 1)); }, versS = T => { let i = 0; while (i < F.length - 2 && T > F[i + 1][1]) i++; return mel(F[i][0], F[i + 1][0], borne((T - F[i][1]) / (F[i + 1][1] - F[i][1]), 0, 1)); };
  const M = [[DEB, `À 5${NS}h${NS}15, heure de Paris, le Hunga Tonga explose dans le Pacifique, presque aux antipodes.`], [DEB + 1, `L'air encaisse le choc. Une onde de pression s'étale autour de la Terre, à plus de 1${NS}100${NS}km/h.`], [18.35, `En fin d'après-midi, elle a franchi le pôle Nord. Elle arrive par la Manche.`], [19.1, `Personne ne sent rien. Les baromètres, eux, notent un hectopascal de plus, puis la chute.`], [20.0, `Elle quitte la Corse, soixante-dix minutes après être entrée.`], [20.7, `Le cercle se referme sur le Sahara algérien, juste à l'opposé du volcan. Puis il se rouvre.`], [22.9, `La revoici, par le sud cette fois. C'est la même onde, qui a traversé le point opposé.`], [24.8, `Elle remonte vers la Manche et repart vers le Tonga. Elle fera encore plusieurs tours de la Terre.`]];
  const CH = [['L\'explosion', DEB], ['Premier passage', 18.35], ['Le Sahara', 20.6], ['Le retour', 23.05]];
  for (const [n, T] of CH) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => { s = versS(T) + .01; joue = !calme; dernier = 0; boucle(); }; $('chapitres').append(b); }

  // ---------- état ----------
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches; let s = 0, joue = false, dernier = 0, choix = S.find(q => /Chausey/.test(q.nom)) || S[Math.floor(S.length * .35)], cadre = 0;

  // ---------- le globe, qui devient la carte de France ----------
  const proj = d3.geoOrthographic().clipAngle(90).precision(.4), chemin = d3.geoPath(proj), grat = d3.geoGraticule().step([15, 15])(), trajet = d3.geoInterpolate(VOLCAN, CENTRE);
  let W = 0, H = 0, w2 = 0, h2 = 0;
  const mesure = (c, larg, haut) => { const r = Math.min(2.5, devicePixelRatio || 1), a = Math.round(larg * r), b = Math.round(haut * r); if (c.width !== a || c.height !== b) { c.width = a; c.height = b; } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, larg, haut); return x; };
  function camera(T) {
    const petit = Math.min(W, H) / 2 * .93, pres = Math.min(H / .19, W / .197), moyen = Math.min(H / .66, W / .8);
    if (T < 18.35) { const u = doux(borne((T - DEB - .6) / 11.5, 0, 1)), z = doux(borne((T - 15.4) / 2.9, 0, 1)); return { c: trajet(u), k: petit * Math.pow(pres / petit, z), z }; }
    const u = T < 21.6 ? doux(borne((T - 20.3) / 1, 0, 1)) : 1 - doux(borne((T - 22.15) / .85, 0, 1)); return { c: [mel(CENTRE[0], 4.2, u), mel(CENTRE[1], 34.5, u)], k: pres * Math.pow(moyen / pres, u), z: 1 - u * .55 };
  }
  function cercle(x, km, larg, col, al) { if (km <= 0) return; km %= TOUR; const loin = km > TOUR / 2, r = (loin ? km - TOUR / 2 : km) / R * 180 / Math.PI; if (r < .3 || r > 179.7) return; x.beginPath(); chemin(d3.geoCircle().center(loin ? OPPOSE : VOLCAN).radius(r).precision(2)()); x.globalAlpha = al; x.strokeStyle = col; x.lineWidth = larg; x.stroke(); x.globalAlpha = 1; }
  function carte(T) {
    W = $('scene').clientWidth; H = $('scene').clientHeight; const x = mesure($('carte'), W, H), cam = camera(T), pres = cam.k > Math.min(W, H) * 1.1; chemin.context(x);
    proj.rotate([-cam.c[0], -cam.c[1]]).scale(cam.k).translate([W / 2, H / 2]).clipExtent([[-20, -20], [W + 20, H + 20]]);
    if (cam.k < Math.hypot(W, H) / 2) { x.beginPath(); chemin({ type: 'Sphere' }); x.fillStyle = '#fbfdf9'; x.fill(); x.strokeStyle = REGLURE; x.lineWidth = 1; x.stroke(); } else { x.fillStyle = '#fbfdf9'; x.fillRect(0, 0, W, H); }
    x.beginPath(); chemin(grat); x.strokeStyle = REGLURE; x.lineWidth = .7; x.stroke();
    const reg = pres && cam.c[1] > 30 && T > 15; x.beginPath(); chemin(reg ? G.region : G.monde); x.fillStyle = '#d5e3d8'; x.fill();
    if (reg) { x.beginPath(); chemin(G.france); x.fillStyle = '#e9f0e7'; x.fill(); x.beginPath(); chemin(G.frontieres); x.strokeStyle = '#a3c0ae'; x.lineWidth = .9; x.stroke(); }
    const km = parcouru(T), ep = pres ? 3 : 2.2; if (!pres) for (let i = 9; i > 0; i--) cercle(x, km - i * 95, 5, i < 5 ? HAUSSE : BAISSE, .05 + .012 * (5 - Math.abs(5 - i))); cercle(x, km, ep, HAUSSE, .9);
    // Les stations : la couleur et la taille disent l'écart à cet instant
    const al = reg ? borne((T - 17.4) / .7, 0, 1) : 0; $('echelle').style.opacity = al; vus = []; if (al) { x.globalAlpha = al; const g = borne(cam.k / 1500, .35, 1.7), P = S.map(q => ({ q, r: lire(q.r, T) / 100 })).sort((a, b) => Math.abs(a.r || 0) - Math.abs(b.r || 0)); for (const { q, r } of P) { const p = proj([q.lo, q.la]); if (!p) continue; vus.push([p[0], p[1], q]); x.beginPath(); x.arc(p[0], p[1], (r === r ? 2.1 + 2.7 * borne(Math.abs(r), 0, 1.3) : 1.3) * g, 0, 7); x.fillStyle = r === r ? teinte(r) : '#b9c6bb'; x.fill(); }
      const p = proj([choix.lo, choix.la]); if (p && cam.z > .8) { x.beginPath(); x.arc(p[0], p[1], 8 * g, 0, 7); x.strokeStyle = ENCRE; x.lineWidth = 2; x.stroke(); mot(x, choix.nom, p[0], p[1] - 8 * g - 6, 14, 700, ENCRE, 'center'); } x.globalAlpha = 1; }
    // Repères de lecture
    if (T < 14) { const p = d3.geoDistance(VOLCAN, cam.c) < 1.5 && proj(VOLCAN); if (p) { x.beginPath(); x.arc(p[0], p[1], 4.5, 0, 7); x.fillStyle = BAISSE; x.fill(); mot(x, 'Hunga Tonga', p[0], p[1] - 11, 15, 700, ENCRE, 'center'); } }
    if (!pres && T > 9) { const p = d3.geoDistance(CENTRE, cam.c) < 1.4 && proj(CENTRE); if (p) mot(x, 'France', p[0], p[1] + 5, 15, 700, ENCRE, 'center'); }
    if (T > 20.5 && T < 22.95 && cam.z < .8) { const p = proj(OPPOSE); if (p) { x.beginPath(); x.arc(p[0], p[1], 4.5, 0, 7); x.strokeStyle = BAISSE; x.lineWidth = 2.4; x.stroke(); mot(x, 'point opposé au volcan', p[0], p[1] + 21, 14.5, 700, ENCRE, 'center'); } const f = proj(CENTRE); if (f) mot(x, 'France', f[0], f[1] - 26, 14.5, 700, ENCRE, 'center'); }
  }
  let vus = []; const mot = (x, t, X, Y, n, g, col, al) => { x.font = `${g} ${n}px "Barlow Condensed", sans-serif`; const l = x.measureText(t).width / 2; if (al === 'center') X = borne(X, l + 4, W - l - 4); x.textAlign = al; x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = 'rgba(251,253,249,.92)'; x.strokeText(t, X, Y); x.fillStyle = col; x.fillText(t, X, Y); };

  // ---------- les tracés : le temps vers la droite, la distance au volcan vers le bas ----------
  const TA = 17.5, TB = 26, A = { g: 0, d: 0, h: 4, b: 20 }, dn = Math.min(...S.map(q => q.d)), ds = Math.max(...S.map(q => q.d)); let calque = null, cleCalque = '';
  const X = T => A.g + (T - TA) / (TB - TA) * (w2 - A.g - A.d), Y = d => A.h + 14 + (d - dn) / (ds - dn) * (h2 - A.h - A.b - 24);
  function ligne(x, q, amp, jusqua) { const y0 = Y(q.d); x.beginPath(); let l = false; for (let i = 0; i < q.r.length; i++) { const T = DEPART + i * D.pas / 60; if (T < TA - .2 || T > TB + .2) continue; if (q.r[i] === null) { l = false; continue; } const y = y0 - q.r[i] / 100 * amp; l ? x.lineTo(X(T), y) : x.moveTo(X(T), y); l = true; } }
  function fondTraces(amp) { // toutes les lignes, dessinées une fois
    const r = Math.min(2.5, devicePixelRatio || 1); calque = document.createElement('canvas'); calque.width = w2 * r; calque.height = h2 * r; const x = calque.getContext('2d'); x.scale(r, r);
    for (const q of S) { const y0 = Y(q.d); for (const sg of [-1, 1]) { x.beginPath(); let av = null; for (let i = 0; i < q.r.length; i++) { const T = DEPART + i * D.pas / 60; if (T < TA || T > TB) continue; const v = q.r[i] === null ? 0 : Math.max(0, sg * q.r[i] / 100 - .12); if (av === null) x.moveTo(X(T), y0); x.lineTo(X(T), y0 - sg * v * amp); av = v; } x.lineTo(X(TB), y0); x.closePath(); x.fillStyle = sg > 0 ? HAUSSE : BAISSE; x.globalAlpha = sg > 0 ? .5 : .28; x.fill(); } ligne(x, q, amp); x.globalAlpha = .35; x.strokeStyle = ENCRE; x.lineWidth = .5; x.stroke(); } x.globalAlpha = 1;
  }
  function traces(T) {
    const c = $('traces'); w2 = c.clientWidth; h2 = c.clientHeight; const x = mesure(c, w2, h2), amp = Math.max(13, h2 * .052), k = [w2, h2].join(); if (k !== cleCalque) { cleCalque = k; fondTraces(amp); }
    x.font = '600 13.5px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; for (let t = 18; t <= 26; t++) { x.fillStyle = REGLURE; x.fillRect(X(t) - .5, 0, 1, h2 - A.b); if (w2 > 520 || t % 2) { x.fillStyle = ENCRE2; const h = (t + 1) % 24; x.fillText(h ? h + NS + 'h' : 'minuit', borne(X(t), 16, w2 - 16), h2 - 5); } }
    for (let d = Math.ceil(dn / 200) * 200; d < ds; d += 200) { x.fillStyle = REGLURE; x.fillRect(0, Y(d) - .5, w2, .7); }
    // L'encre n'apparaît qu'après le passage du temps ; l'avenir reste en filigrane
    const xt = borne(X(T), 0, w2); x.globalAlpha = .13; x.drawImage(calque, 0, 0, w2, h2); x.globalAlpha = 1; if (xt > 0) { x.save(); x.beginPath(); x.rect(0, 0, xt, h2); x.clip(); x.drawImage(calque, 0, 0, w2, h2); ligne(x, choix, amp); x.strokeStyle = ENCRE; x.lineWidth = 2.2; x.lineJoin = 'round'; x.stroke(); x.restore(); }
    x.setLineDash([5, 5]); x.strokeStyle = ENCRE; x.lineWidth = 1.3; x.globalAlpha = .75; const Ta = d => DEB + d / 3.6 / V1, Tb = d => DEB + (TOUR - d) / 3.6 / V2; for (const t of [Ta, Tb]) { x.beginPath(); x.moveTo(X(t(dn - 30)), Y(dn - 30)); x.lineTo(X(t(ds + 20)), Y(ds + 20)); x.stroke(); } x.setLineDash([]); x.globalAlpha = 1;
    x.font = '700 14px "Barlow Condensed", sans-serif'; const eti = (t, X0, Y0, al) => { x.textAlign = al; x.lineWidth = 4; x.strokeStyle = PAPIER; x.strokeText(t, X0, Y0); x.fillStyle = ENCRE; x.fillText(t, X0, Y0); }; if (w2 > 520) { eti('nord', 4, 14, 'left'); eti('sud', 4, h2 - A.b - 5, 'left'); } eti('aller', X(Ta(dn)) - 6, 14, 'right'); eti('retour', X(Tb(dn)) - 6, 14, 'right');
    if (T > TA && T < TB) { x.fillStyle = BAISSE; x.fillRect(xt - 1, 0, 2, h2 - A.b); const r = lire(choix.r, T); if (r === r) { x.beginPath(); x.arc(xt, Y(choix.d) - r / 100 * amp, 5, 0, 7); x.fill(); x.strokeStyle = PAPIER; x.lineWidth = 1.5; x.stroke(); } }
  }
  function dessiner() {
    cadre = 0; const T = versT(s); carte(T); traces(T); $('horloge').firstElementChild.textContent = heure(T); $('horloge').lastElementChild.textContent = T >= 23 ? '16 janvier' : '15 janvier'; $('fil').value = s / DUREE * 1000; $('fil').setAttribute('aria-valuetext', heure(T));
    let i = 0; while (i < M.length - 1 && T >= M[i + 1][0]) i++; if ($('phrase').textContent !== M[i][1]) $('phrase').textContent = M[i][1]; let k = 0; while (k < CH.length - 1 && T >= CH[k + 1][1] - .01) k++; [...$('chapitres').children].forEach((b, j) => b.setAttribute('aria-pressed', j === k));
    const p = lire(choix.p, T), r = lire(choix.r, T); $('lue').innerHTML = `<b></b>, à ${nb(choix.d)}${NS}km du volcan${p === p ? ` : ${hpa(p / 10)}${r === r ? `, soit ${hpa(r / 100, true)} par rapport à la pression du moment` : ''}` : ''}.`; $('lue').firstElementChild.textContent = choix.nom;
  }
  const demander = () => { cadre ||= requestAnimationFrame(dessiner); };
  const ICO = ['M8 5l12 7-12 7z', 'M7 5h4v14H7zM13 5h4v14h-4z']; function bouton() { $('jouer').querySelector('path').setAttribute('d', ICO[+joue]); $('jouer').setAttribute('aria-label', joue ? 'Mettre en pause' : 'Lancer'); }
  function boucle(t) { bouton(); if (!joue) return demander(); if (dernier && t) s = Math.min(DUREE, s + Math.min(.1, (t - dernier) / 1000)); dernier = t || 0; if (s >= DUREE) { joue = false; bouton(); } dessiner(); if (joue) requestAnimationFrame(boucle); }
  $('jouer').onclick = () => { joue = !joue; if (joue && s >= DUREE) s = 0; dernier = 0; boucle(); }; $('fil').oninput = e => { joue = false; s = e.target.value / 1000 * DUREE; bouton(); demander(); };
  $('carte').onclick = e => { const b = $('carte').getBoundingClientRect(), p = vus.map(([a, c, q]) => [Math.hypot(a - e.clientX + b.left, c - e.clientY + b.top), q]).sort((a, c) => a[0] - c[0])[0]; if (p && p[0] < 26) { choix = p[1]; demander(); } };
  let tire = false; const surTrace = e => { const b = $('traces').getBoundingClientRect(); joue = false; bouton(); s = versS(borne(TA + (e.clientX - b.left) / b.width * (TB - TA), TA, TB)); if (e.type === 'pointerdown') { const y = e.clientY - b.top; choix = S.reduce((a, q) => Math.abs(Y(q.d) - y) < Math.abs(Y(a.d) - y) ? q : a); } demander(); };
  $('traces').addEventListener('pointerdown', e => { tire = true; $('traces').setPointerCapture(e.pointerId); surTrace(e); }); $('traces').addEventListener('pointermove', e => { if (tire) surTrace(e); }); for (const q of ['pointerup', 'pointercancel']) $('traces').addEventListener(q, () => tire = false);
  new ResizeObserver(demander).observe($('page')); await Promise.all(['600 13px "Barlow Condensed"', '700 13px "Barlow Condensed"'].map(q => document.fonts.load(q)));
  const h = parseFloat(new URLSearchParams(location.search).get('h')); if (Number.isFinite(h)) { s = versS(h < 5 ? h + 23 : h - 1); demander(); } else { joue = !calme; boucle(); } document.body.dataset.pret = '1';
})().catch(e => { document.getElementById('phrase').textContent = 'La carte n\'a pas pu se charger. Recharge la page.'; console.error(e); });
