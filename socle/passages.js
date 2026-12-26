/* Les îlots que l'on rejoint à pied à marée basse, et de quelle heure à quelle heure.

   Le point le plus bas du meilleur chemin décide de tout : tant que la mer est dessous, on passe ; dès qu'elle l'atteint, l'îlot est
   coupé de la côte. Ce seuil est relevé une fois pour toutes (relais/passages.py, passages.json) ; ici, on le compare à la marée.

   const P = Socle.passages(app, { donnees: 'passages.json', maree: { lire, niveau } })
     P.lire()                    les lieux : [{ nom, commune, note, seuil, long, bas, trace }]
     P.fenetres(s, seuil, t0, duree)   les créneaux à pied sec, avec MARGE sous le seuil : [[t0, t1], …]
     P.liste(s, t0)              la liste en boutons (data-p), pour le panneau d'un thème
     P.poser(lieu) / P.oter()    le chemin sur la carte
     P.marquer() / P.effacer()   les îlots eux-mêmes ; P.touche(ll) : celui que l'on touche, ou -1 */
(function () {
  'use strict';
  const MARGE = 0.5, H = 36e5, F = 'Europe/Paris';
  const heure = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: F }).replace(':', ' h ').replace(/^0(\d)/, '$1');
  const jourDe = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: F });
  window.Socle.passages = function (app, opts) {
    const map = app.map; let L = null;
    const lire = () => L || (L = fetch(opts.donnees).then(r => { if (!r.ok) throw new Error('passages ' + r.status); return r.json(); }).catch(e => { L = null; throw e; }));
    function fenetres(s, seuil, t0, duree = 48 * H) {
      const out = []; let deb = null; const z = seuil - MARGE;
      for (let t = Math.ceil(t0 / 3e5) * 3e5; t <= t0 + duree; t += 3e5) { const sec = opts.maree.niveau(s, t) < z; if (sec && deb == null) deb = t; if (!sec && deb != null) { out.push([deb, t - 3e5]); deb = null; } }   // la fin est la dernière heure encore sûre, pas la première qui ne l'est plus
      if (deb != null) out.push([deb, t0 + duree]); return out;
    }
    // En clair : « aujourd'hui de 12 h 40 à 17 h 30 ». Un créneau commencé se dit par sa fin ; de nuit, on le dit aussi.
    function dire(f, t0) {
      if (!f) return 'la mer ne descend pas assez avant deux jours'; const n = Date.now(), ici = Math.abs(t0 - n) < 6e4, d = jourDe(f[0]);
      if (ici && f[0] <= t0 + 6e4) return `jusqu'à ${heure(f[1])}`;
      return `${d === jourDe(n) ? '' : d === jourDe(n + 24 * H) ? 'demain ' : new Date(f[0]).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: F }) + ' '}de ${heure(f[0])} à ${heure(f[1])}`;
    }
    const enJour = (p, f) => { const m = (f[0] + f[1]) / 2; return app.soleil(new Date(m), p.bas[1], p.bas[0]).hauteur > -1; };
    // Le prochain créneau de jour (à défaut, le prochain tout court), assez long pour l'aller et le retour à 3 km/h.
    function prochain(s, p, t0) { const l = fenetres(s, p.seuil, t0).filter(f => f[1] - f[0] > 2 * p.long / 3000 * H + 6e5); return l.find(f => enJour(p, f)) || l[0] || null; }
    async function liste(s, t0) {
      const l = await lire();
      return l.map((p, i) => { const f = prochain(s, p, t0); return `<button class="ps-l pa-l" data-p="${i}"><span>${app.propre(p.nom)}<small>${app.propre(p.commune)} · ${p.long} m</small></span><b>${f ? dire(f, t0) + (enJour(p, f) ? '' : ', de nuit') : 'pas avant deux jours'}</b></button>`; }).join('');
    }
    function poser(p) {
      const d = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { k: 'ligne' }, geometry: { type: 'LineString', coordinates: p.trace } }, { type: 'Feature', properties: { k: 'bas' }, geometry: { type: 'Point', coordinates: p.bas } }] };
      if (map.getSource('passage')) map.getSource('passage').setData(d);
      else {
        map.addSource('passage', { type: 'geojson', data: d });
        map.addLayer({ id: 'passage-bord', type: 'line', source: 'passage', filter: ['==', ['get', 'k'], 'ligne'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0e1622', 'line-width': 7, 'line-opacity': .5 } });
        map.addLayer({ id: 'passage-ligne', type: 'line', source: 'passage', filter: ['==', ['get', 'k'], 'ligne'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f0c65a', 'line-width': 3.4, 'line-dasharray': [1.2, 1.6] } });
        map.addLayer({ id: 'passage-bas', type: 'circle', source: 'passage', filter: ['==', ['get', 'k'], 'bas'], paint: { 'circle-radius': 7, 'circle-color': '#c0563f', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      }
      // Le bloc du bas prend d'abord sa place : le chemin se cadre dans ce qui reste.
      setTimeout(() => cadrer(p), 260);
    }
    function cadrer(p) {
      if (!map.getSource('passage')) return;
      const x = p.trace.map(q => q[0]), y = p.trace.map(q => q[1]), pil = document.querySelector('.pilote.plein'), t = pil && pil.querySelector('.p-tete'), b = pil && pil.querySelector('.p-bas');
      map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: app.marges({ top: (t ? t.getBoundingClientRect().bottom : 90) + 30, bottom: b ? Math.min(innerHeight * .6, innerHeight - b.getBoundingClientRect().top) + 30 : Math.round(innerHeight * .45), left: 40, right: 70 }), maxZoom: 16, pitch: 0, bearing: 0, duration: 1100 });
    }
    // Les îlots sur la carte, à toucher : un point et son nom, tant que le thème est ouvert.
    async function marquer() {
      const l = await lire(); if (map.getSource('ilots')) return;
      map.addSource('ilots', { type: 'geojson', data: { type: 'FeatureCollection', features: l.map((p, i) => ({ type: 'Feature', properties: { i, nom: p.nom }, geometry: { type: 'Point', coordinates: p.trace[p.trace.length - 1] } })) } });
      map.addLayer({ id: 'ilots-points', type: 'circle', source: 'ilots', maxzoom: 14.5, paint: { 'circle-radius': 7.5, 'circle-color': '#f0c65a', 'circle-stroke-color': '#101c2e', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'ilots-noms', type: 'symbol', source: 'ilots', maxzoom: 14.5, layout: { 'text-field': ['get', 'nom'], 'text-size': 13, 'text-font': ['Source Sans Pro Bold'], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9, 'text-justify': 'auto', 'text-allow-overlap': true, 'text-max-width': 8 }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#101c2e', 'text-halo-width': 1.8 } });
    }
    const touche = ll => { if (!map.getLayer('ilots-points')) return -1; const q = map.project(ll), f = map.queryRenderedFeatures([[q.x - 14, q.y - 14], [q.x + 14, q.y + 14]], { layers: ['ilots-points', 'ilots-noms'] })[0]; return f ? f.properties.i : -1; };
    return { lire, fenetres, prochain, dire, liste, poser, marquer, touche, effacer: () => app.retirer('ilots-noms', 'ilots-points', 'ilots'), oter: () => app.retirer('passage-bas', 'passage-ligne', 'passage-bord', 'passage'), MARGE };
  };
})();
