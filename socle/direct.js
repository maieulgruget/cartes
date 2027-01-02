/* Le fond en direct : trois choses du moment, discrètes, posées sur la carte quand aucun thème n'est ouvert.
   - La pluie au radar : la dernière image de RainViewer (radars de Météo-France assemblés, toutes les 10 minutes),
     en bleu léger. Service gratuit pour un usage personnel ; images jusqu'au zoom 7, agrandies au-delà : on voit
     les averses arriver sur la baie, pas la rue où il pleut.
     L'image s'estompe en zoomant et disparaît à l'échelle d'une baie (zoom 11,5) : étirée au-delà, elle n'était plus
     qu'un voile bleu uniforme sur toute la carte.
   - Le vent sur la mer : de fines traînées qui filent dans son sens, d'autant plus longues qu'il est fort (modèle
     Open-Meteo, l'heure en cours, sur une grille de 6 × 6 points autour de la vue). Rien sur la terre. Éteint au départ :
     « Vent », dans la liste des fonds. Sa force au centre de la vue va au sous-titre.
   - La lumière du moment : l'ombrage du relief est éclairé depuis la position réelle du soleil (azimut et hauteur),
     et non plus depuis le nord-ouest conventionnel ; sur le Plan HD, qui n'a pas d'ombrage, un ombrage léger est
     ajouté de jour. La nuit, l'ombrage reprend sa lumière habituelle.
   En option, pour les cartes qui en ont l'usage :
   - gel : l'isotherme 0 °C de l'heure (modèle Open-Meteo au centre de la vue), tracé en tireté bleu clair sur le relief
     de la vue ; le sous-titre donne son altitude et la limite pluie-neige qui en découle (en général 200 à 300 m plus
     bas, quand il précipite). Pour la montagne.
   - ombres : les ombres portées par le relief à l'heure présente, légères, sur la grille de la vue. Pour la montagne.
   - neige : le manteau neigeux du jour, peint sur le relief de la vue comme on le verrait d'en face. La carte fournit
     l'épaisseur probable (neige: async () => ({ en(z, expo, pente, X, Y) → cm }), X et Y en Mercator ; sur la
     Tarentaise, le bulletin d'avalanche recalé sur les stations, ou le modèle météo) ; ici on en fait un couvert : blanc au soleil, bleuté sur les versants qui tournent le dos à
     la lumière, clairsemé près de la limite d'enneigement, absent des parois raides, à demi caché sous la forêt
     (couvert de plus de 3 m, différence entre surface et sol du LiDAR HD). Une estimation, pas une image satellite.
     Seulement sur le Plan IGN HD : le fond gris, la photo et les autres fonds restent tels quels.
   - ombres : un nombre entre 0 et 1 au lieu de true les rend plus légères (0,7 à La Réunion).
   La neige et la lumière (ombres portées, voile de nuit) s'éteignent chacune d'un toucher en tête de la liste des
   fonds (app.enDirect) ; allumées au départ, le choix est gardé.
   - vent : 'discret' pose les mêmes traînées partout, terre comprise. unite: 'noeuds' pour la carte de voile.
   La pluie (radar et signe) ne se montre que sur le fond gris, allumée d'office, et s'éteint d'un toucher.
   - pluie : de près, là où le radar n'a plus la finesse, un signe discret au lieu d'un dessin : « Il pleut ici »,
     « Il neige ici » ou « Pluie vers 14 h 30 » (prévision d'Open-Meteo au centre de la vue, par quarts d'heure, deux
     heures devant), dans le sous-titre et, en carte seule, dans une petite pastille en haut à gauche. Rien par temps
     sec. Le radar et le signe s'éteignent ensemble (« Pluie » dans la liste des fonds).
   - nuit : un voile bleu nuit, léger, qui monte au crépuscule (soleil entre +4° et −8°) et reste la nuit.
   - houle : 'fleches' pose sur la mer de petits chevrons bleus dans le sens où va la houle, avec sa hauteur ; 'titre'
     met dans le sous-titre la houle et la température de l'eau au centre de la vue (Open-Meteo Marine).
   Tout se rafraîchit seul (radar, vent et houle toutes les 10 minutes, soleil toutes les 20 secondes, ombres et
   isotherme toutes les 10 minutes et à chaque déplacement) et s'efface pendant les thèmes, qui ont leurs propres couches.

   Socle.direct.installer(app, { radar: true, vent: true, soleil: true, gel: false, ombres: false, houle: false }) */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180;

  function installer(app, opts) {
    opts = Object.assign({ radar: true, vent: true, soleil: true, gel: false, ombres: false, houle: false, neige: null, nuit: false, pluie: false }, opts || {});
    // Ce que le direct a à dire (altitude du 0 °C, houle et eau) va au sous-titre ; en « carte seule », il se tait.
    let dit = false;   // ne rend le sous-titre que s'il l'avait pris : la carte peut y écrire autre chose (la marée)
    const titres = {}, titrer = () => { const t = ['pluie', 'gel', 'vent', 'houle'].map(k => titres[k]).filter(Boolean).join(' · '); if (libre && t) app.sousTitre(t); else if (dit) app.sousTitre(null); dit = !!(libre && t); };
    const map = app.map, avant = map.getLayer('analyses') ? 'analyses' : undefined;
    let libre = !app.active;
    // Les réglages « En ce moment » de la liste des fonds : la neige du jour, la lumière de l'heure.
    const oui = () => true, cacher = (...ids) => { for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); };
    /* La pluie (radar et signe) ne se pose que sur le fond gris : sur le Plan IGN HD et les autres fonds, elle brouillait la
       carte. Sur le gris, elle est allumée d'office et s'éteint d'un toucher (« Pluie » dans la liste des fonds). */
    const pluieChoix = (opts.pluie || opts.radar) && app.enDirect ? app.enDirect('pluie', 'Pluie', 'sur le fond gris : radar de loin, signe de près', a => majPluie(a)) : oui;
    const pluieOn = () => pluieChoix() && app.surGris;
    function majPluie() {
      if (pluieOn()) { radar(); pluie(true); if (map.getLayer('direct-radar')) map.setLayoutProperty('direct-radar', 'visibility', libre ? 'visible' : 'none'); }
      else { cacher('direct-radar'); direPluie(null); }
    }
    if (app.surFond) app.surFond.push(() => majPluie());
    // Le vent s'éteint au départ : des traînées qui bougent sans cesse se demandent (« Vent », dans la liste des fonds).
    const ventOn = opts.vent && app.enDirect ? app.enDirect('trainees', 'Vent', opts.vent === 'discret' ? 'traînées, plus longues quand il forcit' : 'traînées sur la mer, plus longues quand il forcit', a => { if (a) vent(true); else { calmer(); titres.vent = null; titrer(); } }, false) : oui;
    const houleOn = opts.houle && opts.houle !== 'titre' && app.enDirect ? app.enDirect('houle', 'Houle', 'sens et hauteur des vagues', a => { if (a) houle(true); else cacher('direct-houle'); if (a && map.getLayer('direct-houle')) map.setLayoutProperty('direct-houle', 'visibility', libre ? 'visible' : 'none'); }) : oui;
    const neigeOn = opts.neige && app.enDirect ? app.enDirect('neige', 'Neige du jour', 'sur le Plan HD, manteau estimé', a => { if (a) relief(true); else cacher('direct-neige'); }) : oui;
    const lumiereOn = (opts.ombres || opts.nuit) && app.enDirect ? app.enDirect('lumiere', 'Lumière du moment', opts.nuit ? 'ombres de l\'heure, voile de nuit' : 'ombres de l\'heure', a => { if (a) { relief(true); soleil(); } else cacher('direct-ombres', 'direct-nuit'); }) : oui;

    // ---------- Pluie au radar ----------
    let radarHeure = null;
    async function radar() {
      if (!opts.radar || !pluieOn()) return;
      try {
        const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-cache' })).json();
        const f = j.radar && j.radar.past && j.radar.past[j.radar.past.length - 1]; if (!f) return;
        const url = `${j.host}${f.path}/256/{z}/{x}/{y}/2/1_0.png`;   // palette « Universal Blue », lissée, sans neige à part
        radarHeure = f.time * 1000;
        if (map.getSource('direct-radar')) map.getSource('direct-radar').setTiles([url]);
        else {
          map.addSource('direct-radar', { type: 'raster', tiles: [url], tileSize: 256, maxzoom: 7, attribution: 'Pluie : RainViewer' });
          map.addLayer({ id: 'direct-radar', type: 'raster', source: 'direct-radar', layout: { visibility: libre && pluieOn() ? 'visible' : 'none' }, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.55, 10, 0.3, 11.5, 0], 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, avant);
        }
      } catch (e) { /* le radar ne répond pas : la carte reste sans */ }
    }

    // ---------- Le signe de pluie, de près ----------
    /* Une goutte et quelques mots, seulement s'il pleut (0,1 mm ou plus sur le quart d'heure) ou si la pluie arrive dans
       les deux heures. Le code du temps dit si c'est de la neige. Relu toutes les 10 minutes et quand la vue s'est
       déplacée de plus de 5 km. */
    let pastillePluie = null, pluieLue = null;
    const GOUTTE = '<svg viewBox="0 0 12 16" width="10" height="13" aria-hidden="true"><path d="M6 1C6 1 1.2 7 1.2 10.4a4.8 4.8 0 0 0 9.6 0C10.8 7 6 1 6 1z" fill="#7cc8f2"/></svg>';
    function direPluie(t) {
      titres.pluie = t; titrer();
      if (!pastillePluie) { pastillePluie = document.createElement('div'); pastillePluie.className = 'pluiepastille'; document.body.append(pastillePluie); }
      pastillePluie.hidden = !(t && libre); if (t) pastillePluie.innerHTML = GOUTTE + '<span>' + app.propre(t) + '</span>';
    }
    async function pluie(force) {
      if (!opts.pluie) return;
      if (!pluieOn()) { direPluie(null); return; }
      const c = map.getCenter();
      if (!force && pluieLue && Date.now() - pluieLue.t < 9 * 60000 && app.distKm([c.lng, c.lat], pluieLue.ll) < 5) { direPluie(pluieLue.texte); return; }
      const r = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(3)}&longitude=${c.lng.toFixed(3)}&current=precipitation,weather_code&minutely_15=precipitation,weather_code&forecast_minutely_15=9&timezone=auto`);
      if (!r || !r.current) return;
      const neige = code => (code >= 71 && code <= 77) || code === 85 || code === 86;
      let texte = null;
      if (r.current.precipitation >= 0.1) texte = neige(r.current.weather_code) ? 'Il neige ici' : 'Il pleut ici';
      else if (r.minutely_15 && r.minutely_15.time) {
        const q = r.minutely_15, i = q.time.findIndex((h, k) => h > r.current.time && q.precipitation[k] >= 0.1);
        if (i >= 0) texte = `${neige(q.weather_code && q.weather_code[i]) ? 'Neige' : 'Pluie'} vers ${+q.time[i].slice(11, 13)} h ${q.time[i].slice(14, 16)}`.replace(' h 00', ' h');
      }
      pluieLue = { t: Date.now(), ll: [c.lng, c.lat], texte }; direPluie(texte);
    }

    // ---------- Vent ----------
    /* Des traînées qui filent dans le sens du vent, sans teinte de fond ni chiffres : la longueur de chacune est proportionnelle
       à la force (20 km/h : une trentaine de points d'écran), et elle avance d'autant plus vite. Une toile posée sur la carte,
       redessinée en entier trente fois par seconde au plus : rien ne bave quand la carte bouge. Encre sombre sur un fond clair,
       blanche sur la photo. Vent d'Open-Meteo, l'heure en cours, lu en quelques points autour de la vue et interpolé.
       Sur la mer seulement (vent: true), ou partout (vent: 'discret'). */
    const partout = opts.vent === 'discret', fixe = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let grilleVent = null, tVent = null, champ = null, toile = null, imageVent = 0, avantVent = 0; const brins = [];
    const dedans = (g, b) => g && b[0] >= g.b[0] && b[1] >= g.b[1] && b[2] <= g.b[2] && b[3] <= g.b[3] && (b[2] - b[0]) > (g.b[2] - g.b[0]) * 0.3;
    async function vent(force) {
      if (!opts.vent || !ventOn()) return;
      const vue = app.emprise(0); if (!force && dedans(grilleVent, vue)) { souffler(); return; }
      const b = app.emprise(0.3), la = [], lo = [], n = partout ? 4 : 6;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { lo.push((b[0] + (b[2] - b[0]) * i / (n - 1)).toFixed(3)); la.push((b[3] - (b[3] - b[1]) * j / (n - 1)).toFixed(3)); }
      const r = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${la.join(',')}&longitude=${lo.join(',')}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=Europe%2FParis`);
      const l = Array.isArray(r) ? r : r ? [r] : []; if (l.length !== la.length || l.some(p => !p || !p.current) || !ventOn()) return;
      const f = (p, g) => -p.current.wind_speed_10m * g(p.current.wind_direction_10m * RAD);
      // La mer se reconnaît à l'altitude du point du modèle, zéro (son relief de 90 m ne connaît pas l'estran).
      champ = { b, n, u: l.map(p => f(p, Math.sin)), v: l.map(p => f(p, Math.cos)), mer: l.map(p => partout || p.elevation == null || p.elevation <= 0.5 ? 1 : 0) }; grilleVent = { b };
      const c = map.getCenter(), w = au(c.lng, c.lat);
      titres.vent = w ? `vent ${Math.round(Math.hypot(w[0], w[1]) / (opts.unite === 'noeuds' ? 1.852 : 1))} ${opts.unite === 'noeuds' ? 'nœuds' : 'km/h'} de ${ROSE[Math.round((Math.atan2(-w[0], -w[1]) / RAD + 360) % 360 / 45) % 8]}` : null; titrer();
      souffler();
    }
    // Vent en un point : [vers l'est, vers le nord] en km/h ; rien hors du champ, ni sur la terre quand il ne va que sur la mer.
    function au(lon, lat) {
      const { b, n, u, v, mer } = champ, x = (lon - b[0]) / (b[2] - b[0]) * (n - 1), y = (b[3] - lat) / (b[3] - b[1]) * (n - 1); if (!(x >= 0 && y >= 0 && x <= n - 1 && y <= n - 1)) return null;
      const i = Math.min(n - 2, x | 0), j = Math.min(n - 2, y | 0), p = x - i, q = y - j, k = j * n + i, lire = T => (T[k] * (1 - p) + T[k + 1] * p) * (1 - q) + (T[k + n] * (1 - p) + T[k + n + 1] * p) * q;
      return lire(mer) < 0.5 ? null : [lire(u), lire(v)];
    }
    function souffler() {
      if (toile || !champ || !libre || !ventOn()) return;
      toile = document.createElement('canvas'); toile.className = 'direct-vent'; toile.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; map.getCanvasContainer().append(toile); brins.length = 0;
      imageVent = requestAnimationFrame(passer);
    }
    function calmer() { cancelAnimationFrame(imageVent); if (toile) toile.remove(); toile = null; }
    function passer(t) {
      if (!toile) return; if (!fixe) imageVent = requestAnimationFrame(passer);
      if (t - avantVent < 31) return; const dt = Math.min(0.1, (t - avantVent) / 1000); avantVent = t;
      const cv = map.getCanvas(), W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1); if (toile.width !== Math.round(W * dpr) || toile.height !== Math.round(H * dpr)) { toile.width = Math.round(W * dpr); toile.height = Math.round(H * dpr); }
      const x = toile.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); x.lineCap = 'round';
      const voulu = Math.min(150, Math.round(W * H / 5200)); while (brins.length < voulu) brins.push({ t: 1, d: 0 }); brins.length = voulu;
      const clair = !['ortho', 'recent', 'infrarouge', 'photo1950'].includes(app.fond), encre = clair ? '26,46,74' : '255,255,255', fort = clair ? 0.55 : 0.8;
      const pas = 360 / (512 * Math.pow(2, map.getZoom()));   // degrés de longitude par point d'écran
      // Semis : au hasard dans l'écran, sous l'horizon quand la carte est très inclinée.
      const semer = p => { const e = map.unproject([Math.random() * W, H * (map.getPitch() > 60 ? 0.3 + 0.7 * Math.random() : Math.random())]); p.lon = e.lng; p.lat = e.lat; p.t = 0; p.d = 2.2 + Math.random() * 2.6; };
      for (const p of brins) {
        if (p.t >= p.d) { const neuf = !p.d; semer(p); if (neuf || fixe) p.t = fixe ? p.d / 2 : Math.random() * p.d; }
        p.t += dt; const w = au(p.lon, p.lat); if (!w) { p.t = p.d; continue; }
        const cs = Math.cos(p.lat * RAD), av = 1.5 * dt; p.lon += w[0] * av * pas; p.lat += w[1] * av * pas * cs;   // 20 km/h : 30 points par seconde
        const a = map.project([p.lon, p.lat]); if (a.x < -60 || a.y < -60 || a.x > W + 60 || a.y > H + 60) { p.t = p.d; continue; }
        // La traînée : ce que le vent parcourt en une seconde, qui s'efface vers l'arrière ; elle naît et meurt en fondu.
        const vie = Math.min(1, p.t / 0.6, (p.d - p.t) / 0.6), L = 1.5 * Math.min(1, p.t / 0.8 + 0.25), q = map.project([p.lon - w[0] * L * pas, p.lat - w[1] * L * pas * cs]), dx = a.x - q.x, dy = a.y - q.y; if (!(vie > 0) || Math.hypot(dx, dy) > 160) continue;
        const g = x.createLinearGradient(q.x, q.y, a.x, a.y); g.addColorStop(0, `rgba(${encre},0)`); g.addColorStop(1, `rgba(${encre},${(fort * vie).toFixed(3)})`);
        x.strokeStyle = g; x.lineWidth = 1.7; x.beginPath(); x.moveTo(q.x, q.y); x.lineTo(a.x, a.y); x.stroke();
      }
    }

    // ---------- Relief de la vue : isotherme 0 °C et ombres du moment ----------
    let grilleRelief = null, cleRelief = null, tRelief = null, pentesRelief = null, couvertRelief = null, manteau = null, manteauHeure = 0;
    /* Le relief de la vue est lu un peu plus large qu'elle (20 % de marge) et gardé tant qu'elle reste dedans sans trop
       zoomer : glisser la carte ne relit ni ne repeint rien. force = true repeint sur la grille gardée (l'heure a tourné,
       le fond a changé, un réglage a été rallumé). */
    const neigeIci = () => opts.neige && neigeOn() && app.fond === 'plan';
    async function relief(force) {
      if (!(opts.gel || opts.ombres || opts.neige) || !libre) return;
      if (map.getZoom() < 10) { app.retirer('direct-neige', 'direct-ombres', 'direct-gel-nom', 'direct-gel-halo', 'direct-gel'); grilleRelief = cleRelief = null; titres.gel = null; titrer(); return; }
      if (!neigeIci()) cacher('direct-neige');
      if (!(opts.gel || (opts.ombres && lumiereOn()) || neigeIci())) return;
      const dedansGrille = grilleRelief && dedans({ b: grilleRelief.bornes }, app.emprise(0)), avecCouvert = !!neigeIci();
      if (dedansGrille && !force && (couvertRelief || !avecCouvert)) return;
      if (!dedansGrille || (avecCouvert && !couvertRelief)) {
        const b = app.emprise(0.2), cle = b.map(v => v.toFixed(3)).join() + avecCouvert; cleRelief = cle;
        // Le sol, et pour la neige la surface (arbres compris) sur la même grille : leur écart dit où est la forêt.
        const [sol, surface] = await Promise.all([app.grille(b, 340).catch(() => null), avecCouvert ? app.grille(b, 340, { surface: true }).catch(() => null) : null]);
        if (cle !== cleRelief) return;   // la vue a encore bougé pendant la lecture
        grilleRelief = sol; pentesRelief = sol ? app.pentes(sol) : null; couvertRelief = sol && surface && surface.z.length === sol.z.length ? surface.z : null;
      }
      const g = grilleRelief; if (!g || !libre) return;
      if (neigeIci()) await neigeDuMoment(g);
      if (!libre || g !== grilleRelief) return;
      if (opts.ombres && lumiereOn()) ombresDuMoment(g);
      if (opts.gel) await isotherme(g);
    }
    /* Le manteau neigeux, en couvert. Opacité : nulle sans neige, croissante jusqu'à une quinzaine de centimètres puis
       avec l'épaisseur, sans jamais cacher le plan (0,58 au plus). Teinte : la pente éclairée par le soleil du moment
       (la nuit, par la lumière conventionnelle du nord-ouest) est blanche, celle qui lui tourne le dos bleutée. */
    const lisse = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    async function neigeDuMoment(g) {
      if (!manteau || Date.now() - manteauHeure > 36e5) { try { manteau = await opts.neige(); } catch (e) { manteau = null; } manteauHeure = Date.now(); }
      if (!manteau || !libre || g !== grilleRelief) { if (!manteau) app.retirer('direct-neige'); return; }
      const { z, w, h, pas } = g, a = pentesRelief, couvert = couvertRelief, n = w * h;
      const c = map.getCenter(), s = S.soleil(new Date(), c.lat, c.lng), jour = s.hauteur > 4, az = (jour ? s.azimut : 315) * RAD, ha = (jour ? Math.max(12, s.hauteur) : 45) * RAD;
      const lx = Math.sin(az) * Math.cos(ha), ly = Math.cos(az) * Math.cos(ha), lz = Math.sin(ha);
      const alpha = new Float32Array(n), teinte = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const zk = z[k], p = a.pente[k], e = a.expo[k]; if (!(zk === zk)) continue;
        let cm = manteau.en(zk, e, p, g.x0 + (k % w + 0.5) * (g.x1 - g.x0) / w, g.y1 - (((k / w) | 0) + 0.5) * (g.y1 - g.y0) / h); if (!(cm > 0)) continue;
        // Près de la limite, la neige tient par plaques : un grain fixe (il ne dépend que du lieu) décale l'épaisseur de quelques centimètres.
        const gr = Math.sin((g.x0 + (k % w + 0.5) * (g.x1 - g.x0) / w) * 0.0091 + Math.sin((g.y1 - (((k / w) | 0) + 0.5) * (g.y1 - g.y0) / h) * 0.0121) * 2.1) * 0.5 + 0.5;
        cm += (gr - 0.5) * 7;
        let o = lisse(0, 14, cm) * (0.34 + 0.24 * lisse(15, 90, cm));
        if (p === p) o *= 1 - 0.85 * lisse(40, 56, p);                       // la neige ne tient pas sur les parois
        if (couvert && couvert[k] - zk > 3) o *= 0.45;                        // sous les arbres, on voit surtout la forêt
        if (!(o > 0.01)) continue;
        // Normale du versant : (−dz/dx, −dz/dy, 1). expo est l'azimut vers lequel la pente descend.
        let lum = lz;
        if (p === p && e === e) { const t = Math.tan(p * RAD), nx = Math.sin(e * RAD) * t, ny = Math.cos(e * RAD) * t, nn = Math.hypot(nx, ny, 1); lum = Math.max(0, (nx * lx + ny * ly + lz) / nn); }
        alpha[k] = o; teinte[k] = Math.min(1, lum / Math.max(0.35, lz) * 0.8);
      }
      // Le bord fondu : une moyenne sur les voisins adoucit l'escalier de la maille.
      const doux = new Float32Array(n);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        let t = 0, m = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= w || y >= h) continue; const q = di && dj ? 1 : di || dj ? 2 : 4; t += alpha[y * w + x] * q; m += q; }
        doux[j * w + i] = t / m;
      }
      const OMBRE = [188, 206, 234], SOLEIL = [255, 255, 255];
      app.poser('direct-neige', g, app.peindre(g, k => { const o = doux[k]; if (o < 0.02) return null; const t = teinte[k]; return [OMBRE[0] + (SOLEIL[0] - OMBRE[0]) * t, OMBRE[1] + (SOLEIL[1] - OMBRE[1]) * t, OMBRE[2] + (SOLEIL[2] - OMBRE[2]) * t, Math.round(o * 255)]; }));
      if (map.getLayer('direct-neige')) {
        map.setLayoutProperty('direct-neige', 'visibility', libre && neigeIci() ? 'visible' : 'none');
        if (map.getLayer('direct-ombres')) map.moveLayer('direct-neige', 'direct-ombres');   // la neige sous les ombres portées
      }
    }
    // Épaisseur probable (cm) au point touché, lue sur la grille de la vue ; rien hors de la grille ou sans manteau.
    async function neigeAu(ll) {
      const g = grilleRelief, k = g && pentesRelief ? app.indice(g, ll.lng, ll.lat) : -1;
      if (k < 0 || !manteau || !(g.z[k] === g.z[k])) return null;
      return Math.max(0, manteau.en(g.z[k], pentesRelief.expo[k], pentesRelief.pente[k], ...app.versMerc(ll.lng, ll.lat)));
    }
    function ombresDuMoment(g) {
      const c = map.getCenter(), s = S.soleil(new Date(), c.lat, c.lng);
      if (s.hauteur <= 1) { app.retirer('direct-ombres'); return; }   // la nuit, l'ombre est partout : rien à dessiner
      const o = app.ombres(g, s.azimut, s.hauteur);
      const fo = Math.round(105 * (opts.ombres === true ? 1 : Math.min(1, Math.max(0.2, +opts.ombres || 1))));
      app.poser('direct-ombres', g, app.peindre(g, k => o[k] ? [28, 40, 72, fo] : null));
      if (map.getLayer('direct-ombres')) map.setLayoutProperty('direct-ombres', 'visibility', libre && lumiereOn() ? 'visible' : 'none');
    }
    let modeleGel = null;
    async function isotherme(g) {
      const c = map.getCenter(), heure = Math.floor(Date.now() / 36e5);
      if (!modeleGel || modeleGel.heure !== heure || app.distKm([c.lng, c.lat], modeleGel.ll) > 15) {
        const r = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(3)}&longitude=${c.lng.toFixed(3)}&current=freezing_level_height&timezone=Europe%2FParis`);
        const v = r && r.current && r.current.freezing_level_height; if (v == null) return;
        modeleGel = { heure, ll: [c.lng, c.lat], iso: v };
      }
      const iso = modeleGel.iso, arrondi = Math.round(iso / 50) * 50;
      titres.gel = `0 °C vers ${arrondi.toLocaleString('fr-FR')} m · pluie-neige vers ${(Math.round((iso - 250) / 50) * 50).toLocaleString('fr-FR')} m`;
      titrer();
      // La courbe de l'altitude du 0 °C sur le relief de la vue (carrés qui marchent, segments à plat).
      const W = g.w, H = g.h, z = g.z, segs = [];
      const geo = (X, Y) => app.versGeo(g.x0 + (g.x1 - g.x0) * (X + 0.5) / W, g.y1 - (g.y1 - g.y0) * (Y + 0.5) / H);
      const mil = (X1, Y1, v1, X2, Y2, v2) => { const t = (iso - v1) / (v2 - v1); return geo(X1 + t * (X2 - X1), Y1 + t * (Y2 - Y1)); };
      for (let Y = 0; Y < H - 1; Y++) for (let X = 0; X < W - 1; X++) {
        const a = z[Y * W + X], b = z[Y * W + X + 1], cc = z[(Y + 1) * W + X + 1], d = z[(Y + 1) * W + X];
        if (!(a === a && b === b && cc === cc && d === d)) continue;
        const pts = [(a - iso) * (b - iso) < 0 && mil(X, Y, a, X + 1, Y, b), (b - iso) * (cc - iso) < 0 && mil(X + 1, Y, b, X + 1, Y + 1, cc),
          (d - iso) * (cc - iso) < 0 && mil(X, Y + 1, d, X + 1, Y + 1, cc), (a - iso) * (d - iso) < 0 && mil(X, Y, a, X, Y + 1, d)].filter(Boolean);
        if (pts.length === 2) segs.push(pts); else if (pts.length === 4) segs.push([pts[0], pts[1]], [pts[2], pts[3]]);
      }
      // Les segments mis bout à bout, pour que l'étiquette puisse courir le long de la courbe.
      const cle = q => q[0].toFixed(7) + ',' + q[1].toFixed(7), bouts = new Map(), pris = new Uint8Array(segs.length), lignes = [];
      segs.forEach((sg, i) => { for (const q of sg) { const k = cle(q); if (!bouts.has(k)) bouts.set(k, []); bouts.get(k).push(i); } });
      const suivant = (q, sauf) => (bouts.get(cle(q)) || []).find(i => i !== sauf && !pris[i]);
      for (let i = 0; i < segs.length; i++) {
        if (pris[i]) continue; pris[i] = 1; const l = [segs[i][0], segs[i][1]];
        for (const sens of [1, 0]) { let bout = sens ? l[l.length - 1] : l[0], j; while ((j = suivant(bout)) != null) { pris[j] = 1; const sg = segs[j], autre = cle(sg[0]) === cle(bout) ? sg[1] : sg[0]; if (sens) l.push(autre); else l.unshift(autre); bout = autre; } }
        lignes.push(l);
      }
      const data = { type: 'FeatureCollection', features: lignes.map(l => ({ type: 'Feature', properties: { t: `0 °C · ${arrondi.toLocaleString('fr-FR')} m` }, geometry: { type: 'LineString', coordinates: l } })) };
      if (map.getSource('direct-gel')) map.getSource('direct-gel').setData(data);
      else {
        map.addSource('direct-gel', { type: 'geojson', data });
        map.addLayer({ id: 'direct-gel-halo', type: 'line', source: 'direct-gel', layout: { 'line-cap': 'round' }, paint: { 'line-color': 'rgba(16,25,42,0.35)', 'line-width': 3.6 } }, avant);
        map.addLayer({ id: 'direct-gel', type: 'line', source: 'direct-gel', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#9fdcff', 'line-width': 1.8, 'line-dasharray': [2.5, 1.6] } }, avant);
        map.addLayer({ id: 'direct-gel-nom', type: 'symbol', source: 'direct-gel', layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 't'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 11, 'text-keep-upright': true }, paint: { 'text-color': '#dff4ff', 'text-halo-color': 'rgba(16,25,42,0.75)', 'text-halo-width': 1.4 } });
      }
      for (const id of ['direct-gel-halo', 'direct-gel', 'direct-gel-nom']) map.setLayoutProperty(id, 'visibility', libre ? 'visible' : 'none');
    }

    // ---------- Houle et eau ----------
    let grilleHoule = null;
    function imageChevron() {
      if (map.hasImage('direct-chevron')) return;
      const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
      x.translate(24, 24); x.lineCap = 'round'; x.lineJoin = 'round';
      const trait = (l, coul) => { x.strokeStyle = coul; x.lineWidth = l; x.beginPath(); x.moveTo(-10, 2); x.lineTo(0, -8); x.lineTo(10, 2); x.moveTo(-10, 11); x.lineTo(0, 1); x.lineTo(10, 11); x.stroke(); };
      trait(7, 'rgba(16,25,42,0.5)'); trait(3.4, '#7cc8f2');
      map.addImage('direct-chevron', x.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
    }
    const fr = (v, n) => v.toFixed(n).replace('.', ',');
    async function houle(force) {
      if (!opts.houle) return;
      if (opts.houle === 'titre') {
        const c = map.getCenter();
        const r = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${c.lat.toFixed(3)}&longitude=${c.lng.toFixed(3)}&current=wave_height,wave_direction,wave_period,sea_surface_temperature&timezone=Europe%2FParis`);
        const k = r && r.current; if (!k || k.wave_height == null) { titres.houle = null; titrer(); return; }
        titres.houle = `houle ${fr(k.wave_height, 1)} m de ${ROSE[Math.round(k.wave_direction / 45) % 8]}, ${Math.round(k.wave_period)} s` + (k.sea_surface_temperature != null ? ` · eau à ${Math.round(k.sea_surface_temperature)} °C` : '');
        titrer(); return;
      }
      if (!houleOn()) return;
      const vue = app.emprise(0); if (!force && dedans(grilleHoule, vue)) return;
      const b = app.emprise(0.25), n = 5, la = [], lo = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { lo.push((b[0] + (b[2] - b[0]) * (i + 0.5) / n).toFixed(3)); la.push((b[3] - (b[3] - b[1]) * (j + 0.5) / n).toFixed(3)); }
      const r = await app.meteo(`https://marine-api.open-meteo.com/v1/marine?latitude=${la.join(',')}&longitude=${lo.join(',')}&current=wave_height,wave_direction,wave_period&timezone=Europe%2FParis`);
      const l = Array.isArray(r) ? r : r ? [r] : []; if (l.length !== la.length) return;
      const feats = l.map((p, k) => p && p.current && p.current.wave_height != null ? { type: 'Feature', properties: { h: fr(p.current.wave_height, 1) + ' m', d: (p.current.wave_direction + 180) % 360 }, geometry: { type: 'Point', coordinates: [+lo[k], +la[k]] } } : null).filter(Boolean);
      grilleHoule = { b };
      const data = { type: 'FeatureCollection', features: feats };
      imageChevron();
      if (map.getSource('direct-houle')) map.getSource('direct-houle').setData(data);
      else {
        map.addSource('direct-houle', { type: 'geojson', data });
        map.addLayer({ id: 'direct-houle', type: 'symbol', source: 'direct-houle', layout: { visibility: libre && houleOn() ? 'visible' : 'none', 'icon-image': 'direct-chevron', 'icon-rotate': ['get', 'd'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.8,
          'text-field': ['get', 'h'], 'text-size': 10, 'text-offset': [0, 1.6], 'text-font': ['Source Sans Pro Regular'], 'text-optional': true },
          paint: { 'text-color': '#cfeeff', 'text-halo-color': 'rgba(16,25,42,0.7)', 'text-halo-width': 1.2, 'icon-opacity': 0.9 } });
      }
    }
    const ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

    // ---------- Lumière du moment ----------
    let force = false;
    function soleil() {
      if (!opts.soleil || !map.getLayer('estompe')) return;
      const c = map.getCenter(), s = S.soleil(new Date(), c.lat, c.lng), jour = s.hauteur > 2;
      try {
        map.setPaintProperty('estompe', 'hillshade-illumination-anchor', jour ? 'map' : 'viewport');
        map.setPaintProperty('estompe', 'hillshade-illumination-direction', jour ? Math.round(s.azimut) : 335);
        try { map.setPaintProperty('estompe', 'hillshade-illumination-altitude', jour ? Math.max(5, Math.round(s.hauteur)) : 45); } catch (e) { /* propriété absente : la direction suffit */ }
        // Un fond sans ombrage (le Plan HD) en reçoit un léger, de jour ; il le perd la nuit.
        const vis = map.getLayoutProperty('estompe', 'visibility') !== 'none';
        if (jour && !vis) { map.setLayoutProperty('estompe', 'visibility', 'visible'); map.setPaintProperty('estompe', 'hillshade-exaggeration', 0.18); force = true; }
        else if (!jour && force) { if (map.getPaintProperty('estompe', 'hillshade-exaggeration') === 0.18) map.setLayoutProperty('estompe', 'visibility', 'none'); force = false; }   // seulement l'ombrage ajouté, pas celui d'un fond
      } catch (e) { /* le style n'est pas prêt : au prochain tour */ }
      nuit(s.hauteur);
    }
    // Le voile de la nuit : rien de jour, il monte quand le soleil passe de +4° à −8°, sans assombrir la carte au point de la cacher.
    function nuit(hauteur) {
      if (!opts.nuit) return;
      if (!lumiereOn()) { if (map.getLayer('direct-nuit')) map.setLayoutProperty('direct-nuit', 'visibility', 'none'); return; }
      const o = 0.3 * lisse(-4, 8, -hauteur);
      try {
        if (!map.getLayer('direct-nuit')) map.addLayer({ id: 'direct-nuit', type: 'background', layout: { visibility: libre ? 'visible' : 'none' }, paint: { 'background-color': '#0d1836', 'background-opacity': o } }, avant);
        else { map.setPaintProperty('direct-nuit', 'background-opacity', o); map.setLayoutProperty('direct-nuit', 'visibility', libre ? 'visible' : 'none'); }
      } catch (e) { /* le style n'est pas prêt */ }
    }

    // ---------- Montrer, cacher, rafraîchir ----------
    const montrer = oui => { libre = oui; if (!oui) calmer(); for (const id of ['direct-radar', 'direct-houle', 'direct-neige', 'direct-ombres', 'direct-nuit', 'direct-gel', 'direct-gel-halo', 'direct-gel-nom']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui && !(id === 'direct-radar' && !pluieOn()) && !(id === 'direct-houle' && !houleOn()) && !(id === 'direct-neige' && !neigeIci()) && !((id === 'direct-ombres' || id === 'direct-nuit') && !lumiereOn()) ? 'visible' : 'none'); titrer(); if (pastillePluie) pastillePluie.hidden = !(oui && titres.pluie); if (oui) { vent(); houle(); relief(true); pluie(); } };
    app.auChoix(q => montrer(!q));
    if (opts.neige && app.surFond) app.surFond.push(() => { if (libre) relief(true); });   // la neige ne va qu'avec le Plan IGN HD
    map.on('moveend', () => { clearTimeout(tVent); tVent = setTimeout(() => { if (libre) { vent(); houle(); pluie(); } }, 600); clearTimeout(tRelief); tRelief = setTimeout(() => { if (libre) relief(); }, 800); });
    // Changer de fond rend son ombrage d'origine au fond : on repasse vite pour rallumer la lumière du moment.
    setInterval(() => { if (!document.hidden) soleil(); }, 20000);
    setInterval(() => { if (!document.hidden) { radar(); if (libre) { vent(true); houle(true); relief(true); pluie(true); } } }, 10 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { radar(); soleil(); if (libre) { vent(true); houle(true); relief(true); pluie(true); } } });
    radar(); vent(true); soleil(); houle(true); relief(); pluie(true);
    return { get radarHeure() { return radarHeure; }, neigeAu };
  }

  window.Socle.direct = { installer };
})();
