/* « Quels feux voit-on d'ici ? » : les phares, feux de port, balises et bouées lumineuses d'une côte, la nuit.

   Socle.phares({ url, theme, libelle, vue: { center, zoom }, eoliennes: 'nom du parc', note })
     url : fichier préparé par relais/phares.py (Shom, base Balisage).

   La carte passe à la nuit. Chaque feu clignote à son vrai rythme (la séquence du Shom, lumière et obscurité à la
   seconde ; à défaut, une séquence type pour son rythme) et montre ses secteurs colorés jusqu'à sa portée nominale.
   On touche la mer ou la côte : la carte cherche les feux visibles de ce point. Un feu est vu s'il porte jusque-là
   (portée nominale, par temps clair), si le point est dans un de ses secteurs, et si ni la rotondité de la Terre ni le
   relief ne le cachent (rayon tiré de l'œil au feu, réfraction comprise, sur le relief de l'IGN à 150 m environ).
   Une bande d'horizon montre alors ces feux à leur relèvement, clignotant comme en vrai. */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180, MILLE = 1852, TERRE = 6371000 / 0.87;   // rayon terrestre « réfracté »
  const COUL = { b: '#fff6cf', r: '#ff5a5f', v: '#46d37a', j: '#ffd23f' }, DIT = { b: 'blanc', r: 'rouge', v: 'vert', j: 'jaune' };
  const ROSE = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
  const mod = (a, n) => ((a % n) + n) % n, fr = (v, n) => v.toFixed(n == null ? 1 : n).replace('.', ',').replace(/,0$/, '');
  const milles = d => `${fr(d, d < 10 ? 1 : 0)} mille${d >= 2 ? 's' : ''}`;

  // Séquence d'un feu : [[durée en secondes, allumé], ...]. Celle du Shom si elle existe, sinon une séquence type.
  function sequence(f) {
    if (f.seq) return f.seq;
    const base = (f.r.match(/^[A-Za-z.+]+/) || [''])[0], n = +(f.r.match(/\((\d+)/) || [0, 0])[1], per = f.per, out = [];
    const serie = (k, on, off) => { for (let i = 0; i < k; i++) out.push([on, 1], [off, 0]); }, reste = defaut => { const t = out.reduce((a, x) => a + x[0], 0), p = per || defaut; if (p > t + 0.2) out.push([p - t, 0]); };
    if (base === 'F' || !base) return [[1, 1]];
    if (base === 'Iso') { const p = per || 4; return [[p / 2, 1], [p / 2, 0]]; }
    if (base === 'Oc') { const k = n || 1, p = per || 4 * k; out.push([Math.max(1, p - (2 * k - 1)), 1]); for (let i = 0; i < k; i++) { out.push([1, 0]); if (i < k - 1) out.push([1, 1]); } return out; }
    if (base === 'Q' || base === 'VQ' || base === 'UQ') { const on = base === 'Q' ? 0.3 : 0.15, off = base === 'Q' ? 0.7 : 0.35; if (!n) return [[on, 1], [off, 0]]; serie(n, on, off); reste(n + 5); return out; }
    if (base === 'Q+LFl' || base === 'VQ+LFl') { const q = base[0] === 'Q'; serie(n || 6, q ? 0.3 : 0.15, q ? 0.7 : 0.35); out.push([2, 1]); reste(q ? 15 : 10); return out; }
    if (base === 'LFl') { serie(n || 1, 2, 2); reste(10); return out; }
    const k = base === 'Mo' ? 2 : (f.r.match(/\((\d+)\+(\d+)/) ? +RegExp.$1 + +RegExp.$2 : n || 1); serie(k, 0.5, 1.5); out[out.length - 1][1] = 0; reste(k * 2 + 2); return out;
  }
  const allume = (f, t) => { const s = f._s, tot = f._t; if (s.length === 1) return true; let x = mod(t + f._d, tot); for (const e of s) { if (x < e[0]) return !!e[1]; x -= e[0]; } return false; };
  // Le rythme en clair : « 2 éclats blancs toutes les 10 s ».
  function dire(f, c) {
    const base = (f.r.match(/^[A-Za-z.+]+/) || [''])[0], n = +(f.r.match(/\((\d+)/) || [0, 0])[1], k = n || 1, col = DIT[c] || '', cols = col ? col + 's' : '', per = f.per ? ` toutes les ${fr(f.per)} s` : '';
    if (base === 'F' || !base) return `feu fixe ${col}`;
    if (base === 'Iso') return `feu ${col} isophase${f.per ? `, ${fr(f.per)} s` : ''} (autant de lumière que d'obscurité)`;
    if (base === 'Oc') return `feu ${col} à ${k} occultation${k > 1 ? 's' : ''}${per} (allumé, il s'éteint brièvement)`;
    if (base === 'Q' || base === 'VQ' || base === 'UQ') return n ? `${n} scintillements ${cols}${base === 'Q' ? '' : ' rapides'}${per}` : `feu ${col} scintillant${base === 'Q' ? '' : ' rapide'}, sans arrêt`;
    if (base.includes('+LFl')) return `${n || 6} scintillements ${cols} puis un éclat long${per}`;
    if (base === 'LFl') return k > 1 ? `${k} éclats longs ${cols}${per}` : `un éclat long ${col}${per}`;
    if (base === 'Mo') return `feu ${col} en morse${per}`;
    const m = f.r.match(/\((\d+)\+(\d+)/);
    if (m) return `${m[1]} éclats ${cols}, puis ${m[2] === '1' ? 'un' : m[2]}${per}`;
    return k > 1 ? `${k} éclats ${cols}${per}` : per ? `un éclat ${col}${per}` : `feu ${col} à éclats`;
  }
  const abrege = f => `${f.r || 'F'}${f.per ? ' ' + fr(f.per) + ' s' : ''}`;
  const GENRE = { phare: 'Phare', feu: 'Feu', balise: 'Balise', bouee: 'Bouée', eolienne: 'Éolienne' };

  function phares(opts) {
    let D = null, relief = null, minuteur = null, tour = 0, premier = true;
    const masques = new Set(), e = { point: null, vus: [], eol: true };
    const q = {
      vagues: { eclat: 0.3 },   // la carte est mise à la nuit : la mer aussi
      theme: opts.theme || 'Phares', libelle: opts.libelle || 'Quels feux voit-on d\'ici ?',
      schema: `<svg viewBox="0 0 320 120" role="img" aria-label="Un feu se voit s'il est assez haut pour passer l'horizon et s'il porte assez loin">
        <path d="M0 104 Q160 62 320 104 L320 120 L0 120Z" fill="currentColor" opacity="0.2"/>
        <path d="M262 86 l5 -40 h6 l5 40z" fill="currentColor" opacity="0.55"/><circle cx="270" cy="42" r="5" fill="#fff6cf"/>
        <path d="M270 42 L52 84" stroke="#fff6cf" stroke-width="1.6"/><path d="M270 42 L150 56 L20 96" stroke="#ff5a5f" stroke-width="1.4" stroke-dasharray="4 3" fill="none" opacity="0"/>
        <circle cx="52" cy="84" r="3.5" fill="#b8963e"/><text x="38" y="76">œil</text><text x="236" y="30">feu</text><text x="112" y="112">la mer est ronde : de trop loin, le feu passe sous l'horizon</text></svg>`,
      aide: 'Les feux viennent de la base « Balisage » du Shom : rythme, couleur, période, portée, élévation et secteurs de chaque feu. Sur la carte, chaque feu clignote à son vrai rythme et montre ses secteurs colorés jusqu\'à sa portée nominale, celle qu\'il atteint par bonne visibilité (10 milles) : dans la brume, il porte bien moins loin. Un mille marin fait 1 852 m. Quand on touche un point, la carte tire un rayon de l\'œil à chaque feu : le feu est compté visible s\'il porte jusque-là, si le point est dans un de ses secteurs, et si ni la rotondité de la Terre ni le relief ne le cachent. L\'œil est à 2 m au-dessus de la mer, ou à 1,7 m au-dessus du sol à terre ; la marée, les arbres et les bâtiments ne sont pas comptés, et le relief est lu avec une maille d\'environ 150 m. Le rythme est celui du Shom quand il donne la séquence à la seconde ; sinon c\'est une séquence type pour ce rythme, et le moment du premier éclat est arbitraire. Ce n\'est pas un document de navigation : seuls les ouvrages et cartes du Shom font foi.',
      async ouvrir(app) {
        if (!D) {
          app.occupe(true, 'Lecture des feux…'); try { D = await (await fetch(opts.url)).json(); } finally { app.occupe(false); } if (app.active !== q) return;
          D.liste.forEach((x, i) => { x.i = i; x.f.forEach((f, k) => { f._s = sequence(f); f._t = f._s.reduce((a, s) => a + s[0], 0); f._d = (i * 7.31 + k * 2.3) % f._t; }); x.c = x.f[0].aero && x.f[0].s.some(s => s[0] === 'r') ? 'r' : x.f[0].s.some(s => s[0] === 'b') ? 'b' : x.f[0].s[0][0];   /* un feu d'obstacle aérien est blanc de jour, rouge de nuit */ });
        }
        const L = D.liste, vrais = L.filter(x => x.g !== 'eolienne'), eol = L.length - vrais.length, fort = vrais[0];
        const c = q._c = app.repondre(q.libelle, `<p class="etat"></p><div class="horizon" hidden></div><div class="puces liste"></div>${eol ? `<div class="puces opts"><button class="eol" aria-pressed="${e.eol}">Parc éolien</button></div>` : ''}<div class="legende"></div>
          <p class="petit">${opts.note || ''} Touche la mer ou la côte : la carte cherche les feux visibles de là. Touche un feu pour lire son rythme.</p>`);
        q._intro = `<span class="fort">${vrais.length} feux</span>${eol ? `, et les ${eol} éoliennes ${opts.eoliennes || 'du parc en mer'}` : ''}. Le plus puissant, ${app.propre(fort.n)}, porte à ${milles(fort.p)}. Touche la mer ou la côte : quels feux voit-on de là ?`;
        app.legende(c, ['b', 'r', 'v', 'j'].map(k => ({ cle: k, couleur: COUL[k], texte: 'feu ' + DIT[k] })), () => filtrer(app), masques);
        if (eol) c.querySelector('.eol').onclick = ev => { e.eol = !e.eol; ev.target.setAttribute('aria-pressed', e.eol); filtrer(app); if (e.point) voir(app, e.point); };
        if (premier && opts.vue) { premier = false; app.map.easeTo(Object.assign({ pitch: 0, bearing: 0, duration: 700 }, opts.vue)); }
        dessiner(app); if (e.point) voir(app, e.point); else c.querySelector('.etat').innerHTML = q._intro;
        // Le battement : dix fois par seconde, chaque feu passe allumé ou éteint selon sa séquence ; arrêté si la page est cachée.
        const etat = new Map();
        minuteur = setInterval(() => {
          if (document.hidden || app.active !== q) return; const t = Date.now() / 1000, map = app.map; if (!map.getSource('phares-pts')) return;
          for (const x of L) { const on = allume(x.f[0], t); if (etat.get(x.i) !== on) { etat.set(x.i, on); map.setFeatureState({ source: 'phares-pts', id: x.i }, { on }); } }
          document.querySelectorAll('.horizon i[data-f]').forEach(el => { const v = e.vus[+el.dataset.f]; if (v) el.classList.toggle('off', !allume(v.f, t)); });
        }, 100);
      },
      toucher(app, ll) {
        const p = app.map.project(ll), f = app.map.getLayer('phares-pts') && app.map.queryRenderedFeatures([[p.x - 14, p.y - 14], [p.x + 14, p.y + 14]], { layers: ['phares-pts'] })[0];
        if (f) fiche(app, D.liste[f.id]); else voir(app, ll);
      },
      plein() { return { bloc: '.horizon', rangees: ['.liste', '.opts'], consigne: 'Touche la mer ou la côte : quels feux voit-on de là ?', fermerBloc: () => { if (!e.point) return false; e.point = null; e.vus = []; const app = q._app; lignes(app); q._c.querySelector('.horizon').hidden = true; q._c.querySelector('.liste').innerHTML = ''; q._c.querySelector('.etat').innerHTML = q._intro; return true; } }; },
      fermer(app) { tour++; clearInterval(minuteur); minuteur = null; app.map.removeFeatureState && app.map.getSource('phares-pts') && app.map.removeFeatureState({ source: 'phares-pts' }); app.retirer('phares-noms', 'phares-pts', 'phares-halo', 'phares-obs', 'phares-vues', 'phares-cercles', 'phares-sect-l', 'phares-sect', 'phares-nuit'); }
    };

    const aller = (ll, az, d) => [ll[0] + d * Math.sin(az * RAD) / 111200 / Math.cos(ll[1] * RAD), ll[1] + d * Math.cos(az * RAD) / 111200];
    const montre = x => (e.eol || x.g !== 'eolienne');
    function filtrer(app) {
      const map = app.map, coul = ['!', ['in', ['get', 'c'], ['literal', [...masques]]]], eo = e.eol ? true : ['!=', ['get', 'g'], 'eolienne'];
      const seuil = (...pas) => ['>=', ['get', 'p'], ['step', ['zoom'], ...pas]];
      for (const id of ['phares-sect', 'phares-sect-l', 'phares-cercles']) if (map.getLayer(id)) map.setFilter(id, ['all', seuil(12, 9.4, 8, 10.6, 4, 12.2, 0), coul, eo]);
      for (const id of ['phares-pts', 'phares-halo']) if (map.getLayer(id)) map.setFilter(id, ['all', seuil(8, 9.2, 4, 10.4, 0), coul, eo]);
      if (map.getLayer('phares-noms')) map.setFilter('phares-noms', ['all', seuil(10, 9.6, 8, 11, 4, 12.6, 0), coul, ['!=', ['get', 'g'], 'eolienne'], ['!=', ['get', 'n'], '']]);
    }
    function dessiner(app) {
      const map = app.map, sect = [], cercles = [], pts = [];
      for (const x of D.liste) {
        pts.push({ type: 'Feature', id: x.i, properties: { n: x.n, g: x.g, p: x.p, c: x.c }, geometry: { type: 'Point', coordinates: x.ll } });
        for (const f of x.f) for (const s of f.s) {
          // La portée dessinée s'arrête où le feu passe sous l'horizon d'un œil à 2 m.
          const r = Math.min(s[1], 2.08 * (Math.sqrt(f.h || 4) + Math.SQRT2)) * MILLE, pr = { c: s[0], p: s[1], g: x.g };
          if (s.length < 4) { if (s[1] >= 4 && !f.aero) { const l = []; for (let a = 0; a <= 360; a += 4) l.push(aller(x.ll, a, r)); cercles.push({ type: 'Feature', properties: pr, geometry: { type: 'LineString', coordinates: l } }); } continue; }
          // Les limites d'un secteur sont des relèvements pris du large : la zone éclairée est à l'opposé.
          const a1 = s[2] + 180, ouv = mod(s[3] - s[2], 360) || 360, poly = [x.ll];
          for (let a = 0; a <= ouv; a += Math.min(3, ouv / 2 || 3)) poly.push(aller(x.ll, a1 + a, r)); poly.push(aller(x.ll, a1 + ouv, r), x.ll);
          sect.push({ type: 'Feature', properties: pr, geometry: { type: 'Polygon', coordinates: [poly] } });
        }
      }
      const fc = f => ({ type: 'FeatureCollection', features: f }), couleur = ['match', ['get', 'c'], 'r', COUL.r, 'v', COUL.v, 'j', COUL.j, COUL.b], allumage = ['boolean', ['feature-state', 'on'], true];
      map.addSource('phares-nuit', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-12, 40], [8, 40], [8, 56], [-12, 56], [-12, 40]]] } } });
      map.addLayer({ id: 'phares-nuit', type: 'fill', source: 'phares-nuit', paint: { 'fill-color': '#050a18', 'fill-opacity': 0.62 } }, 'analyses');
      map.addSource('phares-sect', { type: 'geojson', data: fc(sect) }); map.addSource('phares-cercles', { type: 'geojson', data: fc(cercles) }); map.addSource('phares-pts', { type: 'geojson', data: fc(pts) });
      map.addLayer({ id: 'phares-sect', type: 'fill', source: 'phares-sect', paint: { 'fill-color': couleur, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, ['match', ['get', 'c'], 'b', 0.16, 0.22], 12.5, ['match', ['get', 'c'], 'b', 0.06, 0.09]] } }, 'analyses');
      map.addLayer({ id: 'phares-sect-l', type: 'line', source: 'phares-sect', paint: { 'line-color': couleur, 'line-opacity': 0.5, 'line-width': 1 } }, 'analyses');
      map.addLayer({ id: 'phares-cercles', type: 'line', source: 'phares-cercles', paint: { 'line-color': couleur, 'line-opacity': 0.4, 'line-width': 1.2, 'line-dasharray': [2, 3] } }, 'analyses');
      map.addSource('phares-vues', { type: 'geojson', data: fc([]) }); map.addSource('phares-obs', { type: 'geojson', data: fc([]) });
      map.addLayer({ id: 'phares-vues', type: 'line', source: 'phares-vues', paint: { 'line-color': ['get', 'coul'], 'line-width': ['get', 'l'], 'line-opacity': 0.85 } });
      const rayon = k => ['interpolate', ['linear'], ['get', 'p'], 2, 2.6 * k, 10, 4.6 * k, 29, 7.5 * k];
      map.addLayer({ id: 'phares-halo', type: 'circle', source: 'phares-pts', paint: { 'circle-radius': rayon(3.2), 'circle-color': couleur, 'circle-blur': 1, 'circle-opacity': ['case', allumage, 0.55, 0] } });
      map.addLayer({ id: 'phares-pts', type: 'circle', source: 'phares-pts', paint: { 'circle-radius': rayon(1), 'circle-color': couleur, 'circle-opacity': ['case', allumage, 1, 0.16], 'circle-stroke-color': '#0b1220', 'circle-stroke-width': 1 } });
      map.addLayer({ id: 'phares-obs', type: 'circle', source: 'phares-obs', paint: { 'circle-radius': 7, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'phares-noms', type: 'symbol', source: 'phares-pts', layout: { 'symbol-sort-key': ['-', 0, ['get', 'p']], 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': ['interpolate', ['linear'], ['get', 'p'], 4, 11.5, 20, 14], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.8, 'text-max-width': 8 }, paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(8,13,26,0.92)', 'text-halo-width': 1.8 } });
      q._app = app; filtrer(app); lignes(app);
    }
    function lignes(app) {
      const map = app.map; if (!map.getSource('phares-vues')) return;
      map.getSource('phares-obs').setData({ type: 'FeatureCollection', features: e.point ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [e.point.lng, e.point.lat] } }] : [] });
      map.getSource('phares-vues').setData({ type: 'FeatureCollection', features: e.point ? e.vus.filter(v => v.x.g !== 'eolienne').map(v => ({ type: 'Feature', properties: { coul: COUL[v.c], l: Math.max(0.8, Math.min(3, (v.p - v.d) / 4 + 0.8)) }, geometry: { type: 'LineString', coordinates: [[e.point.lng, e.point.lat], v.x.ll] } })) : [] });
    }
    // Altitude du relief à un point (0 en mer), puis rayon de l'œil au feu : passe-t-il au-dessus de la mer et du relief ?
    const sol = (lon, lat) => { if (!relief) return 0; const k = S.indice(relief, lon, lat), z = k < 0 ? 0 : relief.z[k]; return z > 0 ? z : 0; };
    function degage(o, zo, x, zf, dist) {
      const n = Math.max(8, Math.ceil(dist / 180));
      for (let i = 1; i < n; i++) { const t = i / n, s = t * dist; if (s < 200 || dist - s < 200) continue; const z = sol(o.lng + (x.ll[0] - o.lng) * t, o.lat + (x.ll[1] - o.lat) * t); if (z + s * (dist - s) / (2 * TERRE) > zo + (zf - zo) * t + 1) return false; }
      return true;
    }
    async function voir(app, ll) {
      const moi = ++tour, c = q._c; e.point = { lng: ll.lng, lat: ll.lat };
      if (!relief) { app.occupe(true, 'Lecture du relief de la côte…'); try { relief = await app.grille(D.bornes, 600); } catch (x) { relief = null; } app.occupe(false); if (moi !== tour || app.active !== q) return; }
      const zs = sol(ll.lng, ll.lat), oeil = zs > 0.5 ? zs + 1.7 : 2, vus = [];
      for (const x of D.liste) {
        if (!montre(x) || masques.has(x.c) && x.f.length === 1 && x.f[0].s.length === 1) continue;
        const dx = (x.ll[0] - ll.lng) * 111200 * Math.cos(ll.lat * RAD), dy = (x.ll[1] - ll.lat) * 111200, dist = Math.hypot(dx, dy), d = dist / MILLE, az = mod(Math.atan2(dx, dy) / RAD, 360);
        if (dist < 30) continue;
        for (const f of x.f) {
          // Le secteur où l'on se trouve : le relèvement du feu, vu d'ici, tombe entre ses deux limites.
          const s = f.s.find(s => s.length < 4 || mod(az - s[2], 360) <= (mod(s[3] - s[2], 360) || 360)); if (!s || d > s[1] || masques.has(s[0])) continue;
          const zf = f.h || (x.g === 'bouee' ? 3 : 5); if (!degage(e.point, oeil, x, zf, dist)) continue;
          vus.push({ x, f, c: s[0], p: s[1], d, az }); break;
        }
      }
      vus.sort((a, b) => (b.p - b.d) - (a.p - a.d)); e.vus = vus; lignes(app);
      const vrais = vus.filter(v => v.x.g !== 'eolienne'), eol = vus.length - vrais.length, loin = vrais.slice().sort((a, b) => b.d - a.d)[0];
      c.querySelector('.etat').innerHTML = (vrais.length ? `D'ici, ${zs > 0.5 ? `à ${Math.round(oeil)} m au-dessus de la mer` : 'au ras de l\'eau'}, <span class="fort">${vrais.length} feu${vrais.length > 1 ? 'x' : ''}</span> visible${vrais.length > 1 ? 's' : ''} par temps clair. Le plus lointain : ${app.propre(loin.x.n || GENRE[loin.x.g])}, à ${milles(loin.d)} vers ${ROSE[Math.round(loin.az / 45) % 8].replace(/^(est|ouest)$/, 'l\'$1').replace(/^(nord|sud)/, 'le $1')}.` : 'Aucun feu ne porte jusqu\'ici, ou le relief les cache.') + (eol ? ` ${eol} éolienne${eol > 1 ? 's' : ''} du parc ${eol > 1 ? 'clignotent' : 'clignote'} aussi en rouge.` : '');
      // La bande d'horizon : le nord au milieu ; chaque feu à son relèvement, d'autant plus gros qu'il porte loin au-delà du point.
      const h = c.querySelector('.horizon'); h.hidden = !vus.length;
      h.innerHTML = ['S', 'O', 'N', 'E', 'S'].map((n, i) => `<b style="left:${i * 25}%">${n}</b>`).join('') + vus.map((v, i) => { const t = Math.max(5, Math.min(15, 5 + (v.p - v.d) * 0.9)) * (v.x.g === 'eolienne' ? 0.55 : 1); return `<i data-f="${i}" title="${app.propre(v.x.n)}" style="left:${(mod(v.az + 180, 360) / 3.6).toFixed(2)}%;width:${t.toFixed(1)}px;height:${t.toFixed(1)}px;background:${COUL[v.c]};color:${COUL[v.c]}"></i>`; }).join('');
      const l = c.querySelector('.liste'); l.innerHTML = vrais.slice(0, 7).map(v => `<button data-i="${v.x.i}"><i style="background:${COUL[v.c]}"></i>${app.propre(v.x.n || GENRE[v.x.g])} · ${abrege(v.f)}</button>`).join('');
      l.querySelectorAll('button').forEach(b => { b.onclick = () => fiche(app, D.liste[+b.dataset.i]); });
    }
    // La fiche d'un feu, dans une bulle : son rythme en clair, son abréviation de carte marine, élévation, portée, secteurs.
    function fiche(app, x) {
      const v = e.vus.find(y => y.x === x), l = [];
      for (const f of x.f) {
        const cs = [...new Set(f.s.map(s => s[0]))], c0 = v && v.f === f ? v.c : cs.includes('b') ? 'b' : cs[0];
        l.push(`<small>${f.aero ? 'feu d\'obstacle aérien : ' : ''}${dire(f, cs.length > 1 ? null : c0).replace(/\s+/g, ' ').replace('feu  ', 'feu ')}</small><small>${abrege(f)}${f.h ? ` · à ${Math.round(f.h)} m au-dessus de la mer` : ''} · porte à ${milles(Math.max(...f.s.map(s => s[1])))}</small>`);
        if (cs.length > 1) l.push(`<small>secteurs ${cs.map(k => DIT[k] + 's').join(', ')} : la couleur dit où l'on est</small>`);
      }
      if (v) l.push(`<small>d'ici : à ${milles(v.d)}, au ${Math.round(v.az)}°${x.f.some(f => new Set(f.s.map(s => s[0])).size > 1) ? `, dans son secteur ${DIT[v.c]}` : ''}</small>`); else if (e.point) l.push('<small>d\'ici : pas visible</small>');
      app.bulle({ lng: x.ll[0], lat: x.ll[1] }, `<span class="fort">${app.propre(x.n || GENRE[x.g])}</span>${x.n && x.g !== 'phare' ? `<small>${GENRE[x.g].toLowerCase()}${x.g === 'bouee' || x.g === 'balise' || x.g === 'eolienne' ? ' lumineuse' : ''}</small>` : ''}${l.join('')}`, { sansRepere: true });
    }
    q._essai = { sequence, dire, allume, e };
    return q;
  }
  S.phares = phares;
})();
