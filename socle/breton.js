/* Fond « En breton » : le fond gris, avec les noms de lieux en breton.

   cfg.breton : 'noms-bretons.json' dans la configuration d'une carte ajoute ce fond à la liste ; socle.js charge alors ce
   fichier quand on le choisit, puis appelle
     const b = await Socle.breton.preparer(app, url);   b.montrer(oui)
   url : fichier préparé par relais/noms_bretons.py (OpenStreetMap, attribut name:br).

   Les noms français du fond s'effacent là où l'on a relevé les noms bretons, et restent ailleurs ; les noms bretons les
   remplacent (communes, villages et hameaux, lieux-dits, côte et relief, eau), chacun à son échelle. On touche un nom : son nom
   français, et le sens des racines qu'on y reconnaît (kêr : village ; penn : bout, pointe ; traezh : plage…). Toucher une
   racine allume tous les lieux qui la portent : on voit où le breton a nommé le pays. Un thème ouvert garde ses touchers.
   Les racines sont reconnues automatiquement, mutations comprises (kêr, ar gêr) : un nom peut tromper. */
(function () {
  'use strict';
  const S = window.Socle;
  // Racine, forme affichée, sens, motif sur un mot du nom (minuscules, sans accents) ; les initiales entre parenthèses sont les mutations.
  const RACINES = [
    ['ker', 'Kêr', 'village, lieu habité', /^(k|g|c'h)er/], ['plou', 'Plou-', 'paroisse des premiers Bretons', /^pl(ou|o|eu|e)(?!g)|^(b|f)lou/], ['tre', 'Tre-', 'trève : hameau, quartier d\'une paroisse', /^(t|d|z)re(?!izh|st|uz|nk)/],
    ['lan', 'Lan-', 'lieu consacré, ermitage (lann : la lande)', /^lann?(?!eg)/], ['lok', 'Lok-', 'lieu saint, ermitage', /^lok/], ['sant', 'Sant', 'saint', /^(s|z)ant(ez)?$/], ['iliz', 'Iliz', 'église', /^iliz/], ['kroaz', 'Kroaz', 'croix', /^(k|g|c'h)roaz/], ['mouster', 'Mouster', 'monastère', /^(m|v)ouster/],
    ['penn', 'Penn', 'tête, bout, pointe', /^(p|b|f)enn?(?!t)/], ['beg', 'Beg', 'pointe, bec', /^(b|v)eg$/], ['enez', 'Enez', 'île', /^enez/], ['traezh', 'Traezh', 'sable, plage', /^(t|d|z)raezh/], ['aod', 'Aod', 'côte, rivage', /^ao[dt]$/], ['porzh', 'Porzh', 'port, anse ; cour', /^(p|b|f)orzh?(-|$)|^(p|b|f)orzh/],
    ['roch', 'Roc\'h', 'rocher, roche', /^roc'h/], ['karreg', 'Karreg', 'rocher, écueil', /^(k|g|c'h)arreg/], ['menez', 'Menez', 'mont, hauteur', /^(m|v)enez/], ['krech', 'Krec\'h', 'colline, hauteur', /^(k|g|c'h)re(a)?c'h/], ['run', 'Run', 'colline, tertre', /^run$/], ['toull', 'Toull', 'trou, creux', /^(t|d|z)oull/],
    ['koad', 'Koad', 'bois', /^(k|g|c'h)oad/], ['lanneg', 'Lanneg', 'lande', /^lanneg/], ['gwern', 'Gwern', 'aulnaie, marais', /^g?wern/], ['palud', 'Palud', 'marais', /^(p|b|f)alud/], ['park', 'Park', 'champ clos', /^(p|b|f)ark/],
    ['gwazh', 'Gwazh', 'ruisseau', /^g?wazh/], ['ster', 'Stêr', 'rivière', /^ster$/], ['stank', 'Stank', 'étang, vallée', /^stank/], ['dour', 'Dour', 'eau', /^(d|z)our$/], ['feunteun', 'Feunteun', 'fontaine', /^feunteun/], ['poull', 'Poull', 'mare, bassin', /^(p|b|f)oull/], ['lenn', 'Lenn', 'étang, lac', /^lenn$/], ['mor', 'Mor', 'mer', /^(m|v)or$/],
    ['milin', 'Milin', 'moulin', /^(m|v)ilin/], ['pont', 'Pont', 'pont', /^(p|b|f)ont$/], ['ti', 'Ti', 'maison', /^(t|d|z)i$/], ['kastell', 'Kastell', 'château', /^(k|g|c'h)astell/], ['komanant', 'Komanant', 'convenant : ferme tenue à bail', /^(k|g|c'h)omanant/], ['kenkiz', 'Kenkiz', 'plessis, manoir', /^(k|g|c'h)enkiz/], ['hent', 'Hent', 'chemin', /^hent/],
    ['bihan', 'Bihan', 'petit', /^(b|v)ihan$/], ['bras', 'Bras', 'grand', /^(b|v)ras$/], ['meur', 'Meur', 'grand', /^(m|v)eur$/], ['kozh', 'Kozh', 'vieux', /^(k|g|c'h)ozh$/], ['nevez', 'Nevez', 'neuf', /^nevez$/], ['uhel', 'Uhel', 'haut', /^uhel(an)?$/], ['izel', 'Izel', 'bas', /^izel(an)?$/],
    ['gwenn', 'Gwenn', 'blanc', /^g?wenn$/], ['du', 'Du', 'noir', /^(d|z)u$/], ['ruz', 'Ruz', 'rouge', /^ruz$/], ['glas', 'Glas', 'bleu, vert', /^(g|c'h)las$/], ['kreiz', 'Kreiz', 'milieu', /^(k|g|c'h)reiz/]
  ];
  const SORTES = { c: ['commune', '#1a2e4a'], v: ['village ou hameau', '#3d5a80'], l: ['lieu-dit', '#6b7a90'], r: ['côte et relief', '#8a5a1c'], e: ['eau', '#1f6fa8'] };
  const plat = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’ʼ`]/g, '\'');
  const racinesDe = b => { const out = []; for (const mot of plat(b).split(/[\s\-,/()]+/)) { if (!mot || mot === 'ar' || mot === 'an' || mot === 'al') continue; for (const r of RACINES) if (r[3].test(mot) && !out.includes(r)) out.push(r); } return out; };

  // Les filtres du style de l'IGN sont à l'ancienne écriture (['==', 'champ', valeur]) : pour leur ajouter « hors de cette zone », on les réécrit en expressions.
  function expression(f) {
    if (!Array.isArray(f)) return f; const [op, ...r] = f;
    if (op === 'all' || op === 'any') return [op, ...r.map(expression)]; if (op === 'none') return ['!', ['any', ...r.map(expression)]];
    if (typeof r[0] !== 'string') return f; const champ = r[0] === '$type' ? ['geometry-type'] : r[0] === '$id' ? ['id'] : ['get', r[0]];
    return op === 'has' ? f : op === '!has' ? ['!', ['has', r[0]]] : op === 'in' ? ['in', champ, ['literal', r.slice(1)]] : op === '!in' ? ['!', ['in', champ, ['literal', r.slice(1)]]] : /^[<>]/.test(op) && typeof r[1] === 'number' ? [op, ['to-number', champ], r[1]] : [op, champ, r[1]];
  }
  async function preparer(app, url) {
    const map = app.map, D = await (await fetch(url)).json(); let montre = false, racine = null; const filtres = new Map();
    D.liste.forEach((x, i) => { x[4] = x[4].replace(/ \(\d+\)$/, ''); x.r = racinesDe(x[4]); x.i = i; });
    const [o, s, e, n] = D.zone;   // l'emprise relevée : au-delà, le fond garde ses noms français
    const zone = { type: 'Polygon', coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] };
    map.addSource('breton', { type: 'geojson', attribution: 'Noms bretons © OpenStreetMap', data: { type: 'FeatureCollection', features: D.liste.map(x => ({ type: 'Feature', id: x.i, properties: { s: x[0], b: x[4], r: ' ' + x.r.map(r => r[0]).join(' ') + ' ' }, geometry: { type: 'Point', coordinates: [x[1], x[2]] } })) } });
    const cache = { visibility: 'none' };
    map.addLayer({ id: 'breton-racine', type: 'circle', source: 'breton', layout: cache, filter: ['==', ['get', 's'], ''], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 12, 4.5, 15, 7], 'circle-color': '#e0a100', 'circle-opacity': 0.75, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 0.8 } });
    // Une couche par sorte, de la moins importante à la plus importante : chacune apparaît à son échelle.
    const style = { l: [12.4, 11.5, 'Source Sans Pro Italic'], e: [11.2, 11.5, 'Source Sans Pro Italic'], r: [9.8, 12.5, 'Source Sans Pro Italic'], v: [10.6, 12.5, 'Source Sans Pro Regular'], c: [7.5, 15, 'Source Sans Pro Bold'] }, SIENS = ['l', 'e', 'r', 'v', 'c'].map(k => 'breton-' + k);
    for (const k of ['l', 'e', 'r', 'v', 'c']) map.addLayer({ id: 'breton-' + k, type: 'symbol', source: 'breton', minzoom: style[k][0], filter: ['==', ['get', 's'], k],
      layout: { ...cache, 'text-field': ['get', 'b'], 'text-font': [style[k][2]], 'text-size': k === 'c' ? ['interpolate', ['linear'], ['zoom'], 8, 11.5, 12, 16] : style[k][1], 'text-max-width': 8, 'text-padding': k === 'c' ? 6 : 3, 'text-letter-spacing': k === 'e' ? 0.04 : 0 },
      paint: { 'text-color': SORTES[k][1], 'text-halo-color': 'rgba(255,255,255,0.92)', 'text-halo-width': 1.6 } });
    const allumer = r => { racine = r; map.setFilter('breton-racine', r ? ['in', ' ' + r + ' ', ['get', 'r']] : ['==', ['get', 's'], '']); };
    app.surToucher(ll => {
      if (!montre || (app.active && app.active.toucher)) return false;
      const p = map.project(ll), f = map.queryRenderedFeatures([[p.x - 18, p.y - 14], [p.x + 18, p.y + 14]], { layers: [...SIENS.slice().reverse(), 'breton-racine'] })[0]; if (!f) return false;
      const x = D.liste[f.id], meme = plat(x[3]) === plat(x[4]), ici = [x[1], x[2]];
      app.bulle({ lng: ici[0], lat: ici[1] }, `<span class="fort">${app.propre(x[4])}</span><small>${meme ? 'même nom en français' : 'en français : ' + app.propre(x[3] || '(sans nom)')} · ${SORTES[x[0]][0]}</small>${x.r.map(r => `<small><b>${r[1]}</b> : ${r[2]} <button class="lien br-racine" data-r="${r[0]}">${racine === r[0] ? 'ne plus les montrer' : 'où d\'autre ?'}</button></small>`).join('')}${x.r.length ? '' : '<small>aucune racine courante reconnue</small>'}`, { sansRepere: true });
      document.querySelectorAll('.br-racine').forEach(b => { b.onclick = ev => { ev.stopPropagation(); allumer(racine === b.dataset.r ? null : b.dataset.r); app.sansBulle(); if (racine) { const r = RACINES.find(q => q[0] === racine), nb = D.liste.filter(y => y.r.includes(r)).length; app.occupe(true, `${r[1]} (${r[2]}) : ${nb} lieux`); setTimeout(() => app.occupe(false), 3500); } }; });
      return true;
    });
    const francais = () => map.getStyle().layers.filter(l => l.type === 'symbol' && l.id.startsWith('toponyme') && !/numéro de route|cote de courbe|courbe/.test(l.id));
    return {
      montrer(oui) {
        if (oui === montre) return; montre = oui;
        for (const id of ['breton-racine', ...SIENS]) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none');
        if (oui) for (const l of francais()) { filtres.set(l.id, l.filter || null); map.setFilter(l.id, l.filter ? ['all', expression(l.filter), ['!', ['within', zone]]] : ['!', ['within', zone]]); }
        else { for (const [id, f] of filtres) if (map.getLayer(id)) map.setFilter(id, f); filtres.clear(); allumer(null); app.sansBulle(); }
      }
    };
  }
  S.breton = { preparer, racinesDe };
})();
