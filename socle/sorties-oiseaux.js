/* « Quelle sortie oiseaux ? » : les oiseaux par ce qu'on va faire, et par saison.

   app.question(Socle.sortiesOiseaux({ maree: { lire, niveau, extremes }, maison: [lon, lat] }))
     maree : les fonctions de la carte (lire() → série ou null ; niveau(s, t) ; extremes(s, t0, t1) → [{ t, h, pm }]).

   Une vingtaine de sorties, de la baie de Lannion à celle de Lancieux et jusque dans les bois de l'intérieur : guetter les reposoirs
   à marée haute, voir manger la vasière à marée basse, les falaises en saison de nid, le large quand passent les oiseaux de mer,
   l'aube en forêt, les étangs d'hiver. Le mois choisi classe les sorties ; pour chacune, la carte calcule le bon moment d'aujourd'hui
   ou de demain, d'après la marée et le soleil, et donne ce qu'on y signale ce mois-là.
   Données et textes : socle/sorties-oiseaux.json (relais/sorties_oiseaux.py). */
(function () {
  'use strict';
  const S = window.Socle, MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], ICI = document.currentScript ? document.currentScript.src : location.href;
  // Activité : nom, couleur, ce que l'on fait.
  const ACTES = {
    affut: ['À l\'affût, marée haute', '#d9a441', 'la mer pousse les oiseaux vers toi'], vasiere: ['La vasière, marée basse', '#b07b46', 'les regarder manger'], falaise: ['Les falaises', '#c0563f', 'les colonies, en saison de nid'], bateau: ['En bateau', '#8a5cb0', 'au pied des colonies'],
    large: ['Guetter le large', '#2c78b8', 'les oiseaux de mer qui passent'], aube: ['L\'aube en forêt', '#4f9152', 'les chants'], crepuscule: ['Au crépuscule', '#5a62b5', 'le dortoir, l\'engoulevent'], eau: ['Les étangs', '#3c9c9a', 'canards et grèbes d\'hiver']
  };
  // Ce que vivent les oiseaux, mois par mois.
  const SAISON = ['Le cœur de l\'hiver : la baie nourrit des milliers d\'oiseaux venus du Nord et de Sibérie. Le meilleur moment pour les reposoirs.', 'Encore l\'hiver sur la vasière, déjà le printemps dans les bois : les pics tambourinent, les fulmars reprennent leur corniche.', 'Les hivernants repartent, les nicheurs s\'installent. Tout chante au lever du jour.', 'Les falaises se remplissent. Sur les plages et les galets, des oiseaux pondent à même le sol.', 'La pleine saison des nids : guillemots, pingouins et macareux sont à terre, les forêts chantent dès avant l\'aube.', 'Les poussins sont nés. Le soir, l\'engoulevent ronronne dans les landes.', 'Les colonies se vident vers la mi-juillet ; les premiers limicoles redescendent déjà du Nord.', 'La migration bat son plein dans la baie, et les puffins des Baléares se rassemblent au large.', 'Passage des limicoles et des sternes ; les fous de Bassan pêchent tout près des caps.', 'Les bernaches arrivent de Sibérie. Au large, les oiseaux de mer défilent par milliers.', 'Les effectifs de l\'hiver sont là. Plongeons, grèbes et macreuses se rapprochent de la côte.', 'L\'hiver s\'installe : grandes troupes sur la vasière, canards sur les étangs.'];
  const hhmm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ');
  const JOUR = 864e5, H = 36e5;

  function theme(opts) {
    let D = null, mois = new Date().getMonth() + 1, acte = null, choisi = null;
    const lire = async () => { if (!D) { const u = new URL('sorties-oiseaux.json', ICI); u.search = new URL(ICI).search; D = await (await fetch(u.href)).json(); } return D; };
    const q = {
      theme: 'Sorties oiseaux', libelle: 'Quelle sortie oiseaux en ce moment ?',
      aide: 'Les sorties sont classées par le mois choisi : d\'abord celles dont c\'est la saison. Le bon moment est calculé pour aujourd\'hui ou demain : autour de la pleine mer pour les reposoirs, de la basse mer pour la vasière, du lever ou du coucher du soleil pour les chants et les dortoirs. Il ne tient pas compte du temps qu\'il fera : vois « Temps ». « Signalés ici » vient de GBIF, qui rassemble les observations de Faune-France, d\'eBird, de l\'INPN et d\'iNaturalist, toutes années confondues : des signalements, pas des comptages ; un lieu très visité en a plus, et un mois sans rien peut n\'avoir pas eu de visiteur. Conseils tirés de la Réserve naturelle de la baie de Saint-Brieuc, de la LPO et du Grand Site cap d\'Erquy-cap Fréhel. Une règle vaut partout : un oiseau qui s\'envole à cause de toi, c\'est que tu es trop près.',
      // Pour la recherche : chaque sortie se trouve par son nom, et s'ouvre sur sa fiche.
      async lieux(app) { await lire(); return D.sorties.map(s => ({ nom: s.nom, genre: 'sortie', dit: 'sortie oiseaux', ou: ACTES[s.a][0], ll: s.c, ouvrir: async () => { choisi = s.id; acte = null; if (app.active === q) { classer(app); decrire(app, true); } else { await app.choisir(q); if (app.active === q) decrire(app, true); } } })); },
      async ouvrir(app) {
        if (!D) { app.occupe(true, 'Lecture des sorties…'); try { await lire(); } finally { app.occupe(false); } if (app.active !== q) return; }
        const map = app.map, c = q._c = app.repondre(q.libelle, `<div class="puces so-mois">${['Janv.', 'Févr.', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'].map((n, i) => `<button data-m="${i + 1}" aria-pressed="${mois === i + 1}" aria-label="${MOIS[i]}">${n}</button>`).join('')}</div>
          <p class="etat"></p><div class="puces so-actes"></div><div class="so-liste"></div><div class="so-fiche"></div>`);
        // Zones protégées, puis les sorties : un point par lieu, à la couleur de l'activité ; hors saison, il pâlit.
        if (!map.getSource('so-zones')) map.addSource('so-zones', { type: 'geojson', data: D.zones, attribution: 'Zones protégées : INPN' });
        map.addLayer({ id: 'so-zones', type: 'fill', source: 'so-zones', paint: { 'fill-color': ['match', ['get', 'k'], 'rnn', '#1f8a4c', '#7a4fb5'], 'fill-opacity': ['match', ['get', 'k'], 'rnn', 0.13, 0.07] } }, 'analyses');
        map.addLayer({ id: 'so-zones-bord', type: 'line', source: 'so-zones', paint: { 'line-color': ['match', ['get', 'k'], 'rnn', '#1f8a4c', '#7a4fb5'], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.7, 11, 1.7], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.45, 11, 0.8] } }, 'analyses');
        map.addSource('so', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: 'so', type: 'circle', source: 'so', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['get', 'ici'], 11, ['get', 'oui'], 8, 5], 13, ['case', ['get', 'ici'], 17, ['get', 'oui'], 13, 8]], 'circle-color': ['get', 'coul'], 'circle-opacity': ['case', ['get', 'oui'], 1, 0.35], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': ['case', ['get', 'ici'], 3.4, 2], 'circle-stroke-opacity': ['case', ['get', 'oui'], 1, 0.5] } });
        map.addLayer({ id: 'so-n', type: 'symbol', source: 'so', filter: ['get', 'oui'], layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 10.5, 13, 14], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ffffff' } });
        map.addLayer({ id: 'so-nom', type: 'symbol', source: 'so', minzoom: 10, filter: ['get', 'oui'], layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Bold'], 'text-size': 12.5, 'text-offset': [0, 1.35], 'text-anchor': 'top', 'text-max-width': 9, 'text-optional': true }, paint: { 'text-color': '#1a2e4a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.7 } });
        c.querySelector('.so-mois').onclick = e => { const b = e.target.closest('button[data-m]'); if (!b) return; mois = +b.dataset.m; c.querySelectorAll('.so-mois button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); choisi = null; app.sansBulle(); classer(app); };
        const auMois = () => document.querySelectorAll('.so-mois [aria-pressed="true"], .plein [data-m][aria-pressed="true"]').forEach(b => { b.parentNode.scrollLeft = b.offsetLeft - b.parentNode.clientWidth / 2 + b.offsetWidth / 2; }); auMois(); setTimeout(auMois, 700);   // une seconde fois : en plein écran, la rangée vient d'être déplacée
        classer(app); if (choisi) decrire(app); else if (map.getZoom() > 11.5 || map.getZoom() < 7.8) map.easeTo({ center: [-2.72, 48.62], zoom: 8.9, pitch: 0, duration: 1000 });
        if (opts.maree) { q._maree = await opts.maree.lire().catch(() => null); if (app.active === q) { classer(app); if (choisi) decrire(app); } }   // la marée arrive après : les moments se complètent
      },
      /* La prochaine sortie où l'on peut être à temps, pour la page d'entrée : on compte dix minutes, plus la route à 45 km/h à vol
         d'oiseau, et il doit rester trois quarts d'heure sur place. À moins d'une heure et demie d'écart, la plus proche l'emporte. */
      async prochaine(app, chez) {
        await lire(); if (opts.maree && !q._maree) q._maree = await opts.maree.lire().catch(() => null);
        const n = Date.now(), m0 = new Date().getMonth() + 1, l = [];
        for (const s of D.sorties) { if (!s.m.includes(m0)) continue; const d = app.distKm(chez, s.c), arrive = n + 6e5 + d / 45 * H; if (d > 40) continue; const m = (moments(app, s) || []).find(x => x.b - Math.max(x.a, arrive) > 2.7e6); if (m) l.push({ s, d, a: Math.max(m.a, arrive), debut: m.a, b: m.b, deja: m.a <= arrive }); }
        if (!l.length) return null; const t = Math.min(...l.map(x => x.a)), x = l.filter(y => y.a <= t + 1.5 * H).sort((u, v) => u.d - v.d)[0];
        return { id: x.s.id, nom: x.s.nom, a: x.a, debut: x.debut, b: x.b, deja: x.deja, km: x.d, quoi: ACTES[x.s.a][0], autres: l.filter(y => y !== x).map(y => [y.a, y.b]) };
      },
      async montrer(app, id) { choisi = id; acte = null; mois = new Date().getMonth() + 1; await app.choisir(q); if (app.active === q) decrire(app, true); },
      toucher(app, ll) {
        const p = app.map.project(ll), f = app.map.queryRenderedFeatures([[p.x - 16, p.y - 16], [p.x + 16, p.y + 16]], { layers: ['so'] })[0];
        if (f) { choisi = f.properties.id; decrire(app, true); return; }
        const z = app.map.queryRenderedFeatures(p, { layers: ['so-zones'] })[0]; if (z) app.bulle(ll, `<span class="fort">${app.propre(z.properties.nom)}</span><small>${z.properties.k === 'rnn' ? 'réserve naturelle nationale' : 'zone de protection spéciale (Natura 2000), pour les oiseaux'}</small>`); else app.sansBulle();
      },
      plein: () => ({ bloc: ['.so-fiche', '.so-liste'], rangees: ['.so-mois', '.so-actes'], consigne: 'Touche un lieu : quand y aller, et ce qu\'on y voit.' }),
      fermer(app) { app.retirer('so-nom', 'so-n', 'so', 'so-zones-bord', 'so-zones'); }
    };

    // Lever et coucher du soleil du jour de t, au lieu de la sortie (par balayage de la hauteur du soleil).
    function soleil(app, t, c) {
      const d = new Date(t); d.setHours(0, 0, 0, 0); let lever = null, coucher = null, av = app.soleil(new Date(+d), c[1], c[0]).hauteur;
      for (let u = +d + 3e5; u < +d + JOUR; u += 3e5) { const h = app.soleil(new Date(u), c[1], c[0]).hauteur; if (av < -0.8 && h >= -0.8 && lever == null) lever = u; if (av >= -0.8 && h < -0.8) coucher = u; av = h; }
      return { lever, coucher };
    }
    /* Les prochains bons moments d'une sortie : au plus deux créneaux, de jour, dans les quarante-huit heures. */
    function moments(app, s) {
      const t = Date.now(), out = [], pousser = (a, b, note) => { if (b > t + 9e5) out.push({ a: Math.max(a, t), b, note, ouvert: a <= t }); }, so = [0, 1, 2].map(k => soleil(app, t + k * JOUR, s.c));
      const jourDe = u => so.find(x => x.lever && u >= x.lever - 2.4e6 && u <= x.coucher + 1.8e6);
      if (s.a === 'aube') so.forEach(x => x.lever && pousser(x.lever - 2.7e6, x.lever + 1.5 * H, 'lever du soleil à ' + hhmm(x.lever)));
      else if (s.a === 'crepuscule') so.forEach(x => x.coucher && (s.id === 'landes' ? pousser(x.coucher + 1.2e6, x.coucher + 1.3 * H, 'coucher du soleil à ' + hhmm(x.coucher)) : pousser(x.coucher - H, x.coucher + 1.5e6, 'coucher du soleil à ' + hhmm(x.coucher))));
      else if (s.a === 'large' && s.id !== 'cotentin') so.forEach(x => x.lever && pousser(x.lever, x.lever + 3 * H, 'les premières heures du jour'));
      else if (s.a === 'affut' || s.a === 'vasiere' || s.id === 'cotentin') {
        if (!q._maree) return null;
        const pm = s.a !== 'vasiere', ex = opts.maree.extremes(q._maree, t - 2 * H, t + 2 * JOUR).filter(e => e.pm === pm);
        for (const e of ex) { const [a, b] = !pm ? [e.t - 1.5 * H, e.t + 1.5 * H] : s.id === 'cotentin' ? [e.t - H, e.t + H] : [e.t - 2.5 * H, e.t - 0.5 * H], j = jourDe((a + b) / 2); if (!j) continue; pousser(Math.max(a, j.lever - 1.8e6), Math.min(b, j.coucher + 1.2e6), `${pm ? 'pleine' : 'basse'} mer à ${hhmm(e.t)}${pm && s.a === 'affut' && e.h < 3.6 ? ', petite marée : ils resteront loin' : ''}`); }
      } else return [];
      return out.sort((x, y) => x.a - y.a).slice(0, 2);
    }
    const quand = m => { const d = x => new Date(x).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }), au = d(m.a) === d(Date.now()) ? 'aujourd\'hui' : d(m.a) === d(Date.now() + JOUR) ? 'demain' : 'après-demain'; return m.ouvert ? `maintenant, jusqu'à ${hhmm(m.b)}` : `${au} de ${hhmm(m.a)} à ${hhmm(m.b)}`; };
    // Un autre mois que celui-ci : le bon moment se dit sans heure.
    const MOMENT = { affut: 'de deux heures et demie à une demi-heure avant la pleine mer, une grande marée de préférence', vasiere: 'une heure et demie de part et d\'autre de la basse mer', large: 'les premières heures du jour', aube: 'de trois quarts d\'heure avant le lever du soleil à une heure et demie après', crepuscule: 'l\'heure qui précède la nuit', falaise: 'toute la journée', eau: 'toute la journée' };
    const momentDe = s => s.id === 'cotentin' ? 'l\'heure de part et d\'autre de la pleine mer' : s.id === 'landes' ? 'de vingt minutes à une heure et quart après le coucher du soleil' : MOMENT[s.a];
    const enSaison = s => s.m.includes(mois), voisine = s => s.m.includes(mois % 12 + 1) || s.m.includes((mois + 10) % 12 + 1);

    function classer(app) {
      const c = q._c, ceMois = mois === new Date().getMonth() + 1, visibles = D.sorties.filter(s => enSaison(s)), actes = Object.keys(ACTES).filter(a => visibles.some(s => s.a === a)); if (acte && !actes.includes(acte)) acte = null;
      c.querySelector('.etat').innerHTML = `<span class="fort">En ${MOIS[mois - 1]}.</span> ${SAISON[mois - 1]}`;
      c.querySelector('.so-actes').innerHTML = `<button data-a="" aria-pressed="${!acte}">Tout</button>` + actes.map(a => `<button data-a="${a}" aria-pressed="${acte === a}"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:${ACTES[a][1]}"></i>${ACTES[a][0]}</button>`).join('');
      c.querySelectorAll('.so-actes button').forEach(b => { b.onclick = () => { acte = b.dataset.a || null; choisi = null; app.sansBulle(); classer(app); }; });
      // Le classement : la prochaine occasion d'abord quand on regarde le mois en cours, sinon l'ordre de la liste.
      const l = visibles.filter(s => !acte || s.a === acte).map((s, i) => { const m = ceMois ? moments(app, s) : []; return { s, m, i, t: m && m[0] ? m[0].a : Infinity }; }).sort((a, b) => a.t - b.t || a.i - b.i);
      q._rang = new Map(l.map((x, i) => [x.s.id, i + 1]));
      c.querySelector('.so-liste').innerHTML = l.map((x, i) => `<button class="so-l" data-id="${x.s.id}" aria-pressed="${choisi === x.s.id}"><b style="background:${ACTES[x.s.a][1]}">${i + 1}</b><span><span class="fort">${app.propre(x.s.nom)}</span><small>${ACTES[x.s.a][0]}${x.m && x.m[0] ? ' · ' + quand(x.m[0]) : x.m === null ? ' · marée non lue' : ''}</small></span></button>`).join('') || '<p>Rien de particulier ce mois-ci pour cette activité.</p>';
      c.querySelectorAll('.so-l').forEach(b => { b.onclick = () => { choisi = b.dataset.id; decrire(app, true); }; });
      if (!choisi) c.querySelector('.so-fiche').innerHTML = '';
      poser(app);
    }
    function poser(app) {
      const src = app.map.getSource('so'); if (!src) return;
      src.setData({ type: 'FeatureCollection', features: D.sorties.map(s => { const n = q._rang.get(s.id); return { type: 'Feature', properties: { id: s.id, nom: s.nom, n: n ? String(n) : '', oui: !!n, ici: choisi === s.id, coul: ACTES[s.a][1] }, geometry: { type: 'Point', coordinates: s.c } }; }) });
    }
    function decrire(app, aller) {
      const c = q._c, s = D.sorties.find(x => x.id === choisi); if (!s) return; poser(app); c.querySelectorAll('.so-l').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === choisi)));
      const ceMois = mois === new Date().getMonth() + 1, m = ceMois ? moments(app, s) : [], v = (s.vus || {})[mois], ok = enSaison(s), max = v ? v[0][1] : 1;
      const an = MOIS.map((n, i) => `<i title="${n}" style="flex:1;height:7px;border-radius:2px;background:${s.m.includes(i + 1) ? ACTES[s.a][1] : 'rgba(255,255,255,.12)'};outline:${i + 1 === mois ? '1.5px solid #fff' : '0'}"></i>`).join('');
      c.querySelector('.so-fiche').innerHTML = `<button class="so-retour">‹ Toutes les sorties</button><h3 class="pl-h" style="margin:8px 0 2px">${app.propre(s.nom)}</h3><p class="petit2" style="margin:0 0 6px"><b style="color:${ACTES[s.a][1]}">${ACTES[s.a][0]}</b> : ${ACTES[s.a][2]}</p>
        <div style="display:flex;gap:3px;margin:0 0 8px" role="img" aria-label="Saison : ${s.m.map(x => MOIS[x - 1]).join(', ')}">${an}</div>
        ${!ok ? `<p class="petit2">${voisine(s) ? 'C\'est presque la saison.' : 'Ce n\'est pas la saison.'} Viens plutôt en ${s.m.length > 5 ? MOIS[s.m[0] - 1] + ' et les mois suivants' : s.m.map(x => MOIS[x - 1]).join(', ')}.</p>` : m === null ? '<p>Le modèle de marée ne répond pas : regarde l\'horaire des marées avant de partir.</p>' : m.length ? `<p><b>Le bon moment</b> : ${m.map(x => `<span class="fort">${quand(x)}</span> (${x.note})`).join(', puis ')}.</p>` : s.a === 'bateau' ? '' : `<p><b>Le bon moment</b> : ${momentDe(s)}.</p>`}
        <p>${s.quoi}</p><p class="petit2"><b>Sur place</b> : ${s.regle}</p>
        ${v ? `<p style="margin:8px 0 4px"><b>Signalés ici en ${MOIS[mois - 1]}</b></p><div style="display:grid;grid-template-columns:auto 1fr;gap:3px 10px;align-items:center;font-size:12.5px">${v.map(([n, k]) => `<span>${app.propre(n)}</span><i style="display:block;height:7px;border-radius:4px;width:${Math.max(6, Math.round(100 * k / max))}%;background:${ACTES[s.a][1]}"></i>`).join('')}</div>` : `<p class="petit2">Aucun signalement publié ici en ${MOIS[mois - 1]}.</p>`}`;
      c.querySelector('.so-retour') && (c.querySelector('.so-retour').onclick = () => { choisi = null; app.sansBulle(); classer(app); });
      if (aller) { app.map.easeTo({ center: s.c, zoom: Math.max(app.map.getZoom(), 12.4), duration: 1000 }); app.bulle({ lng: s.c[0], lat: s.c[1] }, `<span class="fort">${app.propre(s.nom)}</span><small>${m && m[0] && ok ? quand(m[0]) : ACTES[s.a][0]}</small>`, { sansRepere: true }); }
    }
    return q;
  }
  S.sortiesOiseaux = theme;
})();
