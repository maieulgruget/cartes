/* « Comment ça se dit en breton ? » : la carte passe en breton.

   Socle.breton({ url, theme, libelle, note })
     url : fichier préparé par relais/noms_bretons.py (OpenStreetMap, attribut name:br).

   À l'ouverture, le fond passe au gris et les noms français du fond sont éteints : les noms bretons les remplacent
   (communes, villages et hameaux, lieux-dits, côte et relief, eau), chacun à son échelle. On touche un nom : son nom
   français, et le sens des racines qu'on y reconnaît (kêr : village ; penn : bout, pointe ; traezh : plage…).
   Une racine choisie dans le panneau allume tous les lieux qui la portent, à toutes les échelles : on voit où le
   breton a nommé le pays. À la fermeture, le fond et ses noms reviennent comme ils étaient.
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

  function breton(opts) {
    let D = null, eteints = [], fondAvant = null, surFond = null;
    const masques = new Set(), e = { racine: null };
    const q = {
      theme: opts.theme || 'Breton', libelle: opts.libelle || 'Comment ça se dit en breton ?',
      aide: 'Les noms bretons viennent d\'OpenStreetMap (attribut « name:br »), où des contributeurs les saisissent, souvent d\'après la base KerOfis de l\'Office public de la langue bretonne. La carte n\'est donc pas complète, et un nom peut y être discuté : la référence reste l\'Office. Les rues et les bâtiments publics traduits ne sont pas repris. Le breton s\'est parlé surtout à l\'ouest d\'une ligne qui passe près de Plouha : à l\'est, en pays gallo, bien des noms bretons sont anciens (Plou-, Tre-, Lan-) ou sont des formes bretonnes de noms français. Les racines sont reconnues automatiquement dans chaque mot, mutations comprises (kêr devient « ar gêr », penn « ar benn ») : la reconnaissance peut se tromper, surtout sur les noms courts. Le sens donné est le sens courant de la racine dans les noms de lieux, pas l\'étymologie établie de ce lieu précis.',
      async ouvrir(app) {
        if (!D) {
          app.occupe(true, 'Lecture des noms…'); try { D = await (await fetch(opts.url)).json(); } finally { app.occupe(false); } if (app.active !== q) return;
          D.liste.forEach((x, i) => { x[4] = x[4].replace(/ \(\d+\)$/, ''); x.r = racinesDe(x[4]); x.i = i; });
        }
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p><div class="puces racines"></div><div class="legende"></div>
          <p class="petit">${opts.note || ''} Touche un nom pour lire son nom français et le sens de ses racines. Choisis une racine : tous les lieux qui la portent s'allument.</p>`);
        app.legende(c, Object.keys(SORTES).map(k => ({ cle: k, couleur: SORTES[k][1], texte: SORTES[k][0] })), () => { filtrer(app); compter(app); }, masques);
        // La carte en breton : fond gris, noms français du fond éteints ; tout est rendu à la fermeture.
        const map = app.map; fondAvant = app.fond; if (app.fond !== 'gris') app.mettreFond('gris');
        const eteindre = () => { for (const l of map.getStyle().layers) if (l.type === 'symbol' && l.id.startsWith('toponyme') && !/numéro de route|cote de courbe|courbe/.test(l.id) && map.getLayoutProperty(l.id, 'visibility') !== 'none') { eteints.push(l.id); map.setLayoutProperty(l.id, 'visibility', 'none'); } };
        eteindre(); surFond = () => { if (app.active === q) setTimeout(eteindre, 0); }; if (Array.isArray(app.surFond)) app.surFond.push(surFond);
        dessiner(app); app.suivre(q, () => compter(app)); compter(app);
      },
      toucher(app, ll) {
        const map = app.map, p = map.project(ll), ids = ['c', 'v', 'r', 'e', 'l'].map(k => 'breton-' + k).concat('breton-racine').filter(i => map.getLayer(i));
        const f = map.queryRenderedFeatures([[p.x - 18, p.y - 14], [p.x + 18, p.y + 14]], { layers: ids })[0]; if (!f) { app.sansBulle(); return; }
        const x = D.liste[f.id], meme = plat(x[3]) === plat(x[4]);
        app.bulle({ lng: x[1], lat: x[2] }, `<span class="fort">${app.propre(x[4])}</span><small>${meme ? 'même nom en français' : 'en français : ' + app.propre(x[3] || '(sans nom)')} · ${SORTES[x[0]][0]}</small>${x.r.map(r => `<small><b>${r[1]}</b> : ${r[2]}</small>`).join('')}${x.r.length ? '' : '<small>aucune racine courante reconnue</small>'}`, { sansRepere: true });
      },
      plein() { return { rangees: ['.racines'], consigne: 'Touche un nom : son nom français et le sens de ses racines.' }; },
      fermer(app) {
        const map = app.map; app.retirer('breton-racine', ...Object.keys(SORTES).map(k => 'breton-' + k), 'breton');
        if (Array.isArray(app.surFond) && surFond) { const i = app.surFond.indexOf(surFond); if (i >= 0) app.surFond.splice(i, 1); } surFond = null;
        if (fondAvant && app.fond !== fondAvant) app.mettreFond(fondAvant);
        for (const id of eteints) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible'); eteints = []; fondAvant = null;
      }
    };
    function dessiner(app) {
      const map = app.map;
      map.addSource('breton', { type: 'geojson', data: { type: 'FeatureCollection', features: D.liste.map(x => ({ type: 'Feature', id: x.i, properties: { s: x[0], b: x[4], r: ' ' + x.r.map(r => r[0]).join(' ') + ' ' }, geometry: { type: 'Point', coordinates: [x[1], x[2]] } })) } });
      map.addLayer({ id: 'breton-racine', type: 'circle', source: 'breton', filter: ['==', ['get', 's'], ''], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 12, 4.5, 15, 7], 'circle-color': '#e0a100', 'circle-opacity': 0.75, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 0.8 } });
      // Une couche par sorte, de la moins importante à la plus importante : chacune apparaît à son échelle.
      const style = { l: [12.4, 11.5, 'Source Sans Pro Italic'], e: [11.2, 11.5, 'Source Sans Pro Italic'], r: [9.8, 12.5, 'Source Sans Pro Italic'], v: [10.6, 12.5, 'Source Sans Pro Regular'], c: [7.5, 15, 'Source Sans Pro Bold'] };
      for (const k of ['l', 'e', 'r', 'v', 'c']) map.addLayer({ id: 'breton-' + k, type: 'symbol', source: 'breton', minzoom: style[k][0], filter: ['==', ['get', 's'], k],
        layout: { 'text-field': ['get', 'b'], 'text-font': [style[k][2]], 'text-size': k === 'c' ? ['interpolate', ['linear'], ['zoom'], 8, 11.5, 12, 16] : style[k][1], 'text-max-width': 8, 'text-padding': k === 'c' ? 6 : 3, 'text-letter-spacing': k === 'e' ? 0.04 : 0 },
        paint: { 'text-color': SORTES[k][1], 'text-halo-color': 'rgba(255,255,255,0.92)', 'text-halo-width': 1.6 } });
      filtrer(app);
    }
    function filtrer(app) {
      const map = app.map, cache = ['!', ['in', ['get', 's'], ['literal', [...masques]]]];
      for (const k of Object.keys(SORTES)) if (map.getLayer('breton-' + k)) map.setFilter('breton-' + k, masques.has(k) ? ['==', ['get', 's'], ''] : e.racine ? ['all', ['==', ['get', 's'], k], ['in', ' ' + e.racine + ' ', ['get', 'r']]] : ['==', ['get', 's'], k]);
      if (map.getLayer('breton-racine')) map.setFilter('breton-racine', e.racine ? ['all', cache, ['in', ' ' + e.racine + ' ', ['get', 'r']]] : ['==', ['get', 's'], '']);
    }
    // Ce que la vue contient : nombre de noms, et les racines les plus portées, en boutons.
    function compter(app) {
      const c = q._c, b = app.map.getBounds(), o = b.getWest(), s = b.getSouth(), est = b.getEast(), n = b.getNorth(), cpt = new Map(); let nb = 0, tous = 0;
      for (const x of D.liste) { if (masques.has(x[0])) continue; const dedans = x[1] >= o && x[1] <= est && x[2] >= s && x[2] <= n; if (dedans) nb++; for (const r of x.r) { const v = cpt.get(r) || [0, 0]; v[1]++; if (dedans) v[0]++; cpt.set(r, v); } tous++; }
      const tri = [...cpt.entries()].sort((a, b2) => b2[1][0] - a[1][0]), sel = e.racine && RACINES.find(r => r[0] === e.racine), haut = tri.filter(t => t[1][0] > 0).slice(0, 9);
      if (sel && !haut.some(t => t[0] === sel)) haut.unshift([sel, cpt.get(sel) || [0, 0]]);
      const fr = v => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      c.querySelector('.etat').innerHTML = sel ? `<span class="fort">${sel[1]}</span> : ${sel[2]}. ${fr((cpt.get(sel) || [0])[0])} lieux dans la vue, ${fr((cpt.get(sel) || [0, 0])[1])} de Bréhat au cap Fréhel et dans l'arrière-pays.` : nb ? `<span class="fort">${fr(nb)} noms bretons</span> dans la vue${app.map.getZoom() < 12.4 ? ' ; les lieux-dits s\'écrivent en zoomant' : ''}. Touche un nom, ou choisis une racine.` : 'Aucun nom breton relevé dans cette vue.';
      const l = c.querySelector('.racines'); l.innerHTML = haut.map(t => `<button data-r="${t[0][0]}" aria-pressed="${e.racine === t[0][0]}" title="${app.propre(t[0][2])}">${t[0][1]} · ${fr(t[1][0])}</button>`).join('');
      l.querySelectorAll('button').forEach(bt => { bt.onclick = () => { e.racine = e.racine === bt.dataset.r ? null : bt.dataset.r; app.sansBulle(); filtrer(app); compter(app); }; });
    }
    q._essai = { racinesDe };
    return q;
  }
  S.breton = breton;
})();
