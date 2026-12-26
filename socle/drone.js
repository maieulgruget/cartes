/* Thème « Drone » : préparer une photo aérienne comme on la fera.

   Trois repères sur la carte, dans l'ordre du terrain : toi (tu décolles de là, tu dois garder le drone en vue), le sujet, et le
   drone, qui se déplace librement entre les deux. Au bas de l'écran, le viseur montre l'image que prendra l'appareil à cette
   place, à cette heure (socle/viseur.js) ; la hauteur se règle juste à côté, sous le pouce, et une seule ligne dit si l'on peut
   voler. Le déclencheur garde la prise, avec sa vignette ; les prises font un plan, contrôlé puis exporté.

   Ce que l'on règle : le sujet reste à sa place dans l'image quand le drone bouge ou monte. Glisser sur l'image le décale,
   toucher l'image choisit un autre sujet. Le drone garde son altitude quand on le déplace, comme le vrai, et ne sort jamais de ce
   que la règle permet : 120 m du point le plus proche du sol, moins là où la carte officielle le dit.

   opts : cle (nom du plan sur l'appareil), cadre (ce que la carte montre d'abord), fuseau, photo (couche de la Géoplateforme), zones ({ url, aide }, voir
   relais/survol_drone.py), idees ([{ nom, note, toi, sujet }]). */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180, ROSE = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'], COURT = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const quart = az => Math.round(((az % 360) + 360) % 360 / 45) % 8, tourne = a => ((a % 360) + 360) % 360, ecart = (a, b) => ((a - b + 540) % 360) - 180;
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), nb = v => String(v).replace('.', ',').replace('-', '−');
  const loin = v => v >= 950 ? nb((v / 1000).toFixed(1)) + ' km' : Math.round(v / 5) * 5 + ' m';
  const hm = m => Math.floor(m / 60) + ' h ' + String(Math.round(m) % 60).padStart(2, '0');
  const metres = (a, b) => S.distKm([a.lon, a.lat], [b.lon, b.lat]) * 1000;
  const azimut = (a, b) => tourne(Math.atan2((b.lon - a.lon) * Math.cos(a.lat * RAD), b.lat - a.lat) / RAD);
  const decaler = (p, d, az) => ({ lon: p.lon + d * Math.sin(az * RAD) / (111320 * Math.cos(p.lat * RAD)), lat: p.lat + d * Math.cos(az * RAD) / 111320 });
  const LEGAL = 120, MARGE = 5;   // hauteur permise partout ailleurs ; garde au sol que le réglage respecte

  /* Les appareils : angle de champ diagonal de chaque objectif (fiches des constructeurs), vent supporté en km/h, cadrage à la
     verticale possible. Images au format 4:3. « Autre » se règle à la main. */
  const MODELES = [
    { id: 'mini', nom: 'DJI Mini 3 ou Mini 4 Pro', obj: [[24, 82.1]], vent: 38, debout: true },
    { id: 'mini5', nom: 'DJI Mini 5 Pro', obj: [[24, 84]], vent: 43, debout: true },
    { id: 'mini2', nom: 'DJI Mini 2 ou Mini SE', obj: [[24, 83]], vent: 38 },
    { id: 'air3', nom: 'DJI Air 3 ou Air 3S', obj: [[24, 84], [70, 35]], vent: 43 },
    { id: 'mavic3', nom: 'DJI Mavic 3', obj: [[24, 84]], vent: 43 },
    { id: 'mavic4', nom: 'DJI Mavic 4 Pro', obj: [[28, 72], [70, 35], [168, 15]], vent: 43, debout: true },
    { id: 'autre', nom: 'Un autre drone', obj: [[0, 80]], vent: 35 }
  ];
  // Tangentes des demi-angles du cadre, à partir de l'angle diagonal d'une image 4:3 ; debout : l'appareil tourné.
  function champ(diag, debout) { const t = Math.tan(diag / 2 * RAD), l = t * 0.8, c = t * 0.6; return debout ? { th: c, tv: l } : { th: l, tv: c }; }

  const garde = { lire(c, d) { try { return JSON.parse(localStorage.getItem(c)) || d; } catch (e) { return d; } }, ecrire(c, v) { try { localStorage.setItem(c, JSON.stringify(v)); return true; } catch (e) { return false; } } };
  const regl = Object.assign({ modele: 'mini', objectif: 0, debout: false, diag: 80 }, garde.lire('cartes.drone.reglages', {}));
  const modele = () => MODELES.find(x => x.id === regl.modele) || MODELES[0];
  const objectif = () => { const o = modele().obj; return o[borne(regl.objectif, 0, o.length - 1)]; };
  const diagonale = () => modele().id === 'autre' ? regl.diag : objectif()[1];

  const trait = (d, t) => `<svg viewBox="0 0 24 24" width="${t || 20}" height="${t || 20}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P = {
    toi: '<circle cx="12" cy="6.500" r="3"/><path d="M6.500 20v-3.500A4.500 4.500 0 0 1 11 12h2a4.500 4.500 0 0 1 4.500 4.500V20"/>',
    drone: '<path d="M9 10.500h6l1.300 4H7.700z"/><path d="M9.500 10.500 6 8M14.500 10.500 18 8M2.500 7.300h7M14.500 7.300h7"/>',
    sujet: '<circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/><path d="M12 1.500v4M12 18.500v4M1.500 12h4M18.500 12h4"/>',
    soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M5.300 18.700 7 17M17 7l1.700-1.700"/>',
    cadre: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>',
    grand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>', suite: '<path d="m9 6 6 6-6 6"/>', croix: '<path d="M6 6l12 12M18 6 6 18"/>',
    chercher: '<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/>', ici: '<path d="m12 3 7.500 17L12 16.500 4.500 20z"/>', plan: '<rect x="3.500" y="5" width="17" height="14" rx="2"/><path d="m4 16 4.500-4.500 4 4 2.500-2.500 5 5"/>'
  };

  // ---------- Zones : où vole-t-on, et jusqu'à quelle hauteur ? ----------
  function zones(o) {
    let morceaux = null, donnees = null, attente = null;
    const dansAnneau = (x, y, a) => { let r = false; for (let i = 0, j = a.length - 1; i < a.length; j = i++) { const [xi, yi] = a[i], [xj, yj] = a[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r; } return r; };
    const api = {
      get donnees() { return donnees; },
      charger() {
        return attente || (attente = fetch(o.url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => {
          donnees = j; morceaux = [];
          for (const f of j.features) for (const p of f.geometry.coordinates) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of p[0]) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } morceaux.push({ a, b, c, d, p, r: f.properties }); }
          morceaux.sort((x, y) => x.r.h - y.r.h); return true;
        }).catch(() => { attente = null; return false; }));
      },
      // La règle en un point : { h, g, n } (h : hauteur permise), rien si aucune, undefined si la carte des zones n'est pas là.
      en(p) { if (!morceaux) return undefined; for (const z of morceaux) if (p.lon >= z.a && p.lon <= z.c && p.lat >= z.b && p.lat <= z.d && dansAnneau(p.lon, p.lat, z.p[0]) && !z.p.slice(1).some(t => dansAnneau(p.lon, p.lat, t))) return z.r; return null; },
      // La plus sévère le long d'un trajet droit.
      entre(a, b) { if (!morceaux) return undefined; let pire = null; const n = Math.max(1, Math.ceil(metres(a, b) / 25)); for (let i = 0; i <= n; i++) { const t = i / n, z = api.en({ lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t }); if (z && (!pire || z.h < pire.h)) pire = z; if (pire && !pire.h) break; } return pire; }
    };
    return api;
  }
  const POURQUOI = {
    parc: 'Interdit par le Parc national, sauf dérogation demandée au Parc.', marine: 'Réserve naturelle marine : survol interdit sous 300 m, sauf autorisation.',
    aerodrome: 'Trop près d\'un aérodrome ou d\'une hélistation.', zone: 'Zone interdite sur la carte officielle des restrictions pour drones.', agglo: 'Pas de vol de loisir au-dessus de l\'espace public.'
  };

  // ---------- Exports ----------
  function exporter(nom, type, texte) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texte], { type })); a.download = nom; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  const xml = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  function kml(toi, plan, titre) {
    const c = p => `${p.lon.toFixed(6)},${p.lat.toFixed(6)},${p.z.toFixed(1)}`;
    const pm = plan.map((p, i) => `<Placemark><name>Prise ${i + 1}</name><description>${Math.round(p.z - toi.z)} m au-dessus du décollage, cap ${Math.round(p.cap)}°, nacelle ${Math.round(p.nac)}°</description><Point><altitudeMode>absolute</altitudeMode><coordinates>${c(p)}</coordinates></Point></Placemark>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(titre)}</name>\n<Placemark><name>Décollage</name><Point><coordinates>${toi.lon.toFixed(6)},${toi.lat.toFixed(6)}</coordinates></Point></Placemark>\n${pm}\n${plan.length > 1 ? `<Placemark><name>Trajet</name><LineString><altitudeMode>absolute</altitudeMode><coordinates>${plan.map(c).join(' ')}</coordinates></LineString></Placemark>\n` : ''}</Document></kml>`;
  }
  /* Format CSV des missions Litchi : une ligne par prise, altitude comptée depuis le décollage (altitudemode 0), nacelle réglée
     point par point (gimbalmode 2), une photo (actiontype 1). Les réglages d'ensemble, dont le mode de cap, n'y figurent pas. */
  function litchi(toi, plan) {
    const tete = ['latitude', 'longitude', 'altitude(m)', 'heading(deg)', 'curvesize(m)', 'rotationdir', 'gimbalmode', 'gimbalpitchangle'];
    for (let k = 1; k <= 15; k++) tete.push('actiontype' + k, 'actionparam' + k);
    tete.push('altitudemode', 'speed(m/s)', 'poi_latitude', 'poi_longitude', 'poi_altitude(m)', 'poi_altitudemode', 'photo_timeinterval', 'photo_distinterval');
    return [tete.join(',')].concat(plan.map(p => { const l = [p.lat.toFixed(7), p.lon.toFixed(7), (p.z - toi.z).toFixed(1), Math.round(p.cap) % 360, 0, 0, 2, Math.round(p.nac), 1, 0]; for (let k = 2; k <= 15; k++) l.push(-1, 0); l.push(0, 0, 0, 0, 0, 0, -1, -1); return l.join(','); })).join('\n') + '\n';
  }

  /* Vent à la hauteur du vol : le modèle le donne à 10, 80, 120 et 180 m du sol, on lit entre les deux niveaux qui encadrent. */
  const NIV = [10, 80, 120, 180];
  function ventA(h, i, haut) {
    haut = borne(haut, NIV[0], NIV[3]); let n = 0; while (n < 2 && haut > NIV[n + 1]) n++;
    const f = (haut - NIV[n]) / (NIV[n + 1] - NIV[n]), v = nom => { const a = h[`${nom}_${NIV[n]}m`], b = h[`${nom}_${NIV[n + 1]}m`]; return [a && a[i], b && b[i]]; };
    const [a, b] = v('wind_speed'), [c, d] = v('wind_direction'); if (a == null && b == null) return null;
    return { v: a == null ? b : b == null ? a : a + (b - a) * f, d: c == null ? d : d == null ? c : tourne(c + ecart(d, c) * f), r: h.wind_gusts_10m ? h.wind_gusts_10m[i] || 0 : 0, pluie: h.precipitation ? h.precipitation[i] || 0 : 0, risque: h.precipitation_probability ? h.precipitation_probability[i] || 0 : 0, bas: h.cloud_cover_low ? h.cloud_cover_low[i] : null };
  }

  function theme(opts) {
    opts = opts || {};
    const F = opts.fuseau || 'UTC', L = () => S.lumiere, temps = { jour: null, minutes: 0 }, T = () => temps, cle = 'cartes.drone.vol.' + (opts.cle || 'defaut'), Z = opts.zones ? zones(opts.zones) : null;
    // toi : le décollage { lon, lat, z } ; d : le drone { lon, lat, z } ; s : le sujet { lon, lat } ; ec : ce que l'on a décalé dans l'image.
    let toi = null, d = null, s = null, ec = { cap: 0, nac: 0 }, libre = { cap: 0, nac: -15 }, plan = [], reprise = -1, main = 'drone';
    let app = null, v = null, vue = '', reduit = false, grand = false, ouvert = false, tour = 0, panne = false, lu = null, course = null, previs = null, previsDe = '', tri = 0, bilan = null, dit = '', ditT = 0, veilleur = null;
    const marques = {};

    (function relire() {
      const g = garde.lire(cle, null); if (g) { toi = g.toi || null; d = g.d || null; s = g.s || null; ec = g.ec || ec; libre = g.libre || libre; plan = g.plan || []; return; }
      // Un plan d'avant : ses hauteurs étaient comptées depuis le sol sous chaque prise, son décollage était sa première prise.
      const vieux = garde.lire('cartes.drone.plan.' + (opts.cle || 'defaut'), []); if (!Array.isArray(vieux) || !vieux.length) return;
      plan = vieux.map(p => ({ lon: p.lon, lat: p.lat, z: p.zSol + p.h, h: p.h, cap: p.cap, nac: p.nacelle, diag: 82.1, img: '' })); toi = { lon: vieux[0].lon, lat: vieux[0].lat, z: vieux[0].zSol }; d = { lon: plan[0].lon, lat: plan[0].lat, z: plan[0].z, vu: true }; libre = { cap: plan[0].cap, nac: plan[0].nac };
    })();
    function garder() { if (!garde.ecrire(cle, { toi, d, s, ec, libre, plan })) garde.ecrire(cle, { toi, d, s, ec, libre, plan: plan.map(p => Object.assign({}, p, { img: '' })) }); }
    const garderRegl = () => garde.ecrire('cartes.drone.reglages', regl);

    // ---------- Ce que l'on voit et ce qui est permis ----------
    const solEn = p => { const a = v && v.altitude(p.lon, p.lat); return a ? a.sol : null; };
    // Jusqu'où monter ici : 120 m du point du sol le plus proche (au bord d'un rempart, il est à côté et non dessous) ; dans une zone à hauteur limitée, on compte depuis le sol à l'aplomb.
    function plafond(p) {
      const z = Z && Z.en(p), sol = solEn(p); if (sol == null) return null; if (z && z.h && z.h < LEGAL) return sol + z.h;
      let m = sol + LEGAL; for (let r = 12; r < LEGAL; r += 12) for (let a = 0, n = Math.max(8, Math.round(r / 2.2)); a < n; a++) { const q = solEn(decaler(p, r, a * 360 / n)); if (q != null) { const h = q + Math.sqrt(LEGAL * LEGAL - r * r); if (h > m) m = h; } }
      return m;
    }
    let bornesZ = null;
    function caler() { const a = v && v.altitude(d.lon, d.lat); if (!a) return; bornesZ = [Math.max(a.sol + MARGE, Math.min(a.dessus + 2, a.sol + 40)), plafond(d)]; if (bornesZ[1] < bornesZ[0]) bornesZ[1] = bornesZ[0]; d.z = borne(d.z == null ? a.sol + 50 : d.z, bornesZ[0], bornesZ[1]); }
    const zSujet = () => { const a = s && v && v.altitude(s.lon, s.lat); return a ? a.dessus : 0; };
    // Où regarde l'appareil : vers le sujet, plus ce que l'on a décalé ; sans sujet, là où on l'a tourné.
    function regard() {
      if (!s) return { cap: tourne(libre.cap), nac: borne(libre.nac, -90, 30) };
      const D = metres(d, s), el = Math.atan2(zSujet() - d.z, Math.max(D, 0.5)) / RAD; return { cap: tourne((D < 3 ? libre.cap : azimut(d, s)) + ec.cap), nac: borne(el + ec.nac, -90, 30) };
    }
    const cadre = () => champ(diagonale(), regl.debout && modele().debout);

    function heureDuJour() {
      const t = T(); if (!t.jour) Object.assign(t, L().maintenant(F)); if (course && course.jour === t.jour && toi && course.de === toi.lon.toFixed(2)) return course;
      const p = toi || { lon: 55.5, lat: -21.1 }, l = []; for (let m = 0; m <= 1440; m += 5) { const x = app.soleil(L().instant(F, t.jour, m), p.lat, p.lon); l.push({ m, az: x.azimut, h: x.hauteur }); }
      const leve = l.find(x => x.h > -0.8), couche = l.slice().reverse().find(x => x.h > -0.8); return (course = { jour: t.jour, de: p.lon.toFixed(2), l, a: leve ? leve.m : 0, b: couche ? couche.m : 1440 });
    }
    const soleilA = m => { const l = heureDuJour().l, i = borne(Math.floor(m / 5), 0, l.length - 2), f = borne(m / 5 - i, 0, 1); return { az: tourne(l[i].az + ecart(l[i + 1].az, l[i].az) * f), h: l[i].h + (l[i + 1].h - l[i].h) * f }; };
    // La nuit, on prépare le prochain matin : la carte ne s'ouvre pas sur une image noire.
    function heureUtile() {
      const t = T(); heureDuJour(); if (t.minutes >= course.a - 10 && t.minutes <= course.b) return;
      if (t.minutes > course.b) { const j = new Date(t.jour + 'T12:00:00Z'); j.setUTCDate(j.getUTCDate() + 1); t.jour = j.toISOString().slice(0, 10); heureDuJour(); } t.minutes = Math.ceil((course.a + 35) / 10) * 10;
    }
    function lireVent() {
      if (!toi) return; const c = toi.lat.toFixed(2) + ',' + toi.lon.toFixed(2); if (previsDe === c) return; previsDe = c; previs = null;
      app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${toi.lat.toFixed(3)}&longitude=${toi.lon.toFixed(3)}&hourly=${NIV.map(n => `wind_speed_${n}m,wind_direction_${n}m`).join(',')},wind_gusts_10m,precipitation,precipitation_probability,cloud_cover_low&forecast_days=4&timezone=${encodeURIComponent(F)}`).then(j => { if (previsDe !== c) return; if (j && j.hourly) previs = j.hourly; else previsDe = ''; if (ouvert) { juger(); if (vue) feuille(); } });
    }
    const ventAu = m => { if (!previs) return null; const i = previs.time.indexOf(T().jour + 'T' + String(borne(Math.round(m / 60), 0, 23)).padStart(2, '0') + ':00'); return i < 0 ? null : ventA(previs, i, d && solEn(d) != null ? d.z - solEn(d) : 50); };
    const noteVent = o => { const x = modele().vent; return !o ? '' : o.r > x || o.v > x * 0.85 ? 'non' : o.r > x * 0.8 || o.v > x * 0.65 || o.pluie >= 0.2 ? 'avis' : 'bon'; };

    /* Peut-on voler ? Six questions, dans l'ordre où elles arrêtent un vol. e : bon, avis, non, ou rien quand on ne sait pas. */
    function controles() {
      const l = [], zt = Z && Z.en(toi), zd = Z && Z.entre(toi, d), sol = solEn(d);
      const z = zt && !zt.h ? zt : zd;
      if (!Z) l.push({ q: 'Zone', e: '', t: 'Zones non connues sur cette carte' });
      else if (z === undefined) l.push({ q: 'Zone', e: '', t: 'Carte des zones non chargée', d: 'À vérifier sur Géoportail avant de voler.' });
      else if (z && !z.h) l.push({ q: 'Zone', e: 'non', t: `Interdit${zt && !zt.h ? ' là où tu es' : ''} : ${z.n}`, d: POURQUOI[z.g] || '' });
      else if (z && z.h < LEGAL) l.push({ q: 'Zone', e: 'avis', t: `${z.h} m de haut au plus ici`, d: 'La carte officielle abaisse la limite dans ce secteur : le réglage de la hauteur s\'y arrête.' });
      else l.push({ q: 'Zone', e: 'bon', t: z ? 'Permis, en cœur de Parc' : 'Vol permis ici', d: z ? 'De jour, et pas pendant une manifestation publique, où il faut une autorisation.' : 'Aucune restriction permanente sur la carte officielle.' });
      if (sol != null) {
        const g = v.garde({ lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, d, 35), D = Math.hypot(metres(toi, d), d.z - toi.z);
        l.push(g.garde < 0 ? { q: 'Vue', e: 'non', t: 'Hors de vue : le relief te cache le drone', d: 'La règle demande de le garder en vue directe ; derrière une crête, la liaison coupe aussi.' }
          : D > 500 ? { q: 'Vue', e: 'avis', t: `En vue, mais à ${loin(D)}`, d: 'À cette distance, un petit drone se perd vite des yeux.' } : { q: 'Vue', e: 'bon', t: `En vue, à ${loin(D)}`, d: 'Sur la carte, le voile sombre montre où le relief ou les arbres te le cacheraient.' });
        if (s) { const c = v.garde(d, { lon: s.lon, lat: s.lat, z: zSujet() + 2 }, 10); if (c.garde < 0) l.push({ q: 'Sujet', e: 'avis', t: 'Le relief cache le sujet', d: 'Monte, ou déplace le drone.' }); }
        l.push({ q: 'Hauteur', e: 'bon', t: `À ${Math.round(d.z - sol)} m du sol`, d: 'Le réglage s\'arrête à 120 m du point du sol le plus proche, ou plus bas si la zone le demande.' });
      }
      const m = T().minutes, o = ventAu(m), so = soleilA(m);
      if (!o) l.push({ q: 'Vent', e: '', t: 'Vent pas encore prévu pour cette heure', d: 'La prévision couvre quatre jours.' });
      else { const n = noteVent(o); l.push({ q: 'Vent', e: n, t: `${n === 'non' ? 'Trop de vent : ' : n === 'avis' && o.pluie < 0.2 ? 'Vent sensible : ' : 'Vent '}${Math.round(o.v)} km/h, rafales ${Math.round(o.r)}${o.pluie >= 0.2 ? ', pluie' : ''}`, d: `De ${ROSE[quart(o.d)]}, à la hauteur du drone. ${modele().id === 'autre' ? 'Compté pour un drone qui tient' : 'Ton appareil est donné pour'} ${modele().vent} km/h.${o.bas != null && o.bas > 60 ? ' Beaucoup de nuages bas prévus : dans les hauts, ils peuvent t\'envelopper.' : ''}` }); }
      if (m < course.a || m > course.b) l.push({ q: 'Jour', e: 'non', t: 'Il fait nuit : pas de vol de loisir', d: `Lever à ${hm(course.a)}, coucher à ${hm(course.b)}.` });
      else l.push({ q: 'Jour', e: 'bon', t: `Jour jusqu'à ${hm(course.b)}`, d: `Soleil à ${Math.round(so.h)}° au-dessus de l'horizon.` });
      return l;
    }

    // ---------- Le bloc ----------
    const ui = document.createElement('div'); ui.className = 'itin drone';
    ui.innerHTML = `<button class="it-poignee" data-a="plier" aria-label="Réduire, pour voir la carte"></button>
      <div class="dr-q"></div>
      <div class="dr-tout" hidden>
        <div class="dr-qui" role="radiogroup" aria-label="Ce que déplace un toucher sur la carte">${[['toi', 'Toi'], ['drone', 'Drone'], ['sujet', 'Sujet']].map(([k, n]) => `<button data-a="main" data-v="${k}" role="radio">${trait(P[k], 18)} ${n}</button>`).join('')}</div>
        <button class="dr-verdict" data-a="vue" data-v="voler"><i></i><span></span>${trait(P.suite, 16)}</button>
        <div class="dr-vue"><div class="dr-cadre"><canvas aria-label="Image prévue"></canvas><i class="dr-tiers"></i><i class="dr-cible" hidden></i><p class="dr-attend"></p><button class="dr-prise" data-a="detacher" hidden></button><button class="dr-recentre" data-a="recentrer" hidden>Recentrer</button><p class="dr-lu"></p></div>
          <div class="dr-haut" role="slider" tabindex="0" aria-label="Hauteur au-dessus du décollage" aria-orientation="vertical"><small class="dr-max"></small><div class="dr-piste"><i class="dr-pouce"></i></div><small class="dr-min"></small></div></div>
        <div class="dr-feuille it-feuille" hidden></div>
        <div class="dr-cmd"><button class="dr-c" data-a="vue" data-v="plan"><span class="dr-mini"></span><small></small></button><button class="dr-c" data-a="vue" data-v="heure">${trait(P.soleil)}<small></small></button><button class="dr-declic" data-a="declic" aria-label="Garder cette prise"><i></i></button><button class="dr-c" data-a="vue" data-v="cadre">${trait(P.cadre)}<small></small></button><button class="dr-c" data-a="grand">${trait(P.grand)}<small>Agrandir</small></button></div>
      </div>`;
    const $ = q => ui.querySelector(q), $$ = q => [...ui.querySelectorAll(q)], toile = $('canvas'), propre = t => app.propre(t);
    const dire = t => { dit = t; clearTimeout(ditT); ditT = setTimeout(() => { dit = ''; if (ouvert) juger(); }, 2600); juger(); };
    const demande = () => !toi ? 'toi' : !s && !d.vu ? 'sujet' : null;

    function rendre() {
      if (!ouvert) return; const w = demande(), q = $('.dr-q'); ui.classList.toggle('demande', !!w); ui.classList.toggle('regle', !w && (vue === 'heure' || vue === 'cadre')); ui.classList.toggle('reduit', reduit && !w && !grand); ui.classList.toggle('grand', grand && !w); q.hidden = !w; $('.dr-tout').hidden = !!w; $('.it-poignee').hidden = !!w || grand;
      document.body.classList.toggle('dr-plein', grand && !w);
      if (w === 'toi') {
        const idees = permises();
        q.innerHTML = `<span class="it-q">D'où décolles-tu ?</span><p class="it-aide">Touche la carte, là où tu te tiendras.</p>
          <div class="it-choix">${navigator.geolocation ? `<button data-a="ici">${trait(P.ici, 16)} Ma position</button>` : ''}<button data-a="chercher">${trait(P.chercher, 16)} Chercher</button>${plan.length ? `<button data-a="revenir">${trait(P.plan, 16)} Mon plan</button>` : ''}</div>
          ${idees.length ? `<div class="it-idees">${idees.map(x => `<button data-a="idee" data-k="${opts.idees.indexOf(x)}"><span>${propre(x.nom)}<small>${propre(x.note || '')}</small></span></button>`).join('')}</div>` : ''}
          ${Z ? '<p class="dr-cle"><i class="i"></i>interdit <i class="l"></i>hauteur limitée <i class="c"></i>cœur du Parc</p>' : ''}
          <label class="dr-mod">Ton drone ${choixModele()}</label>`;
      } else if (w === 'sujet') {
        const z = Z && Z.en(toi);
        q.innerHTML = `${panne ? '<p class="dr-refus"><i></i><span><b>Le relief ne répond pas pour l\'instant.</b> Sans lui, ni image ni hauteur permise.</span><button data-a="relire">Réessayer</button></p>' : ''}${z && !z.h ? `<p class="dr-refus"><i></i><span><b>Ici, le vol est interdit : ${propre(z.n)}.</b> ${POURQUOI[z.g] || ''}</span></p>` : ''}<span class="it-q">Que veux-tu photographier ?</span><p class="it-aide">Touche le sujet sur la carte : le drone se tournera vers lui.</p>
          <div class="it-choix">${z && !z.h ? '<button data-a="ailleurs" aria-pressed="true">Décoller d\'ailleurs</button>' : ''}<button data-a="chercher">${trait(P.chercher, 16)} Chercher</button><button data-a="sansujet">Regarder autour</button>${z && !z.h ? '' : '<button data-a="ailleurs">Décoller d\'ailleurs</button>'}</div>`;
      } else {
        $$('.dr-qui button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === main)));
        $$('.dr-cmd [data-a="vue"]').forEach(b => b.setAttribute('aria-pressed', String(vue === b.dataset.v)));
        const seul = vue === 'plan' || vue === 'voler'; $('.dr-vue').hidden = seul && !grand; $('.dr-verdict').setAttribute('aria-expanded', String(vue === 'voler')); $('.dr-feuille').hidden = !vue;
        const der = plan[reprise >= 0 ? reprise : plan.length - 1], mi = $('.dr-mini'); mi.innerHTML = der && der.img ? `<img src="${der.img}" alt="">` : trait(P.plan); $('.dr-c[data-v="plan"] small').textContent = plan.length ? `Plan · ${plan.length}` : 'Plan';
        const ob = objectif()[0]; $('.dr-c[data-v="cadre"] small').textContent = ob ? ob + ' mm' : 'Cadre';
        $('.dr-c[data-a="grand"] small').textContent = grand ? 'Réduire' : 'Agrandir'; const pr = $('.dr-prise'); pr.hidden = reprise < 0; pr.innerHTML = `Prise ${reprise + 1} ${trait(P.croix, 13)}`; $('.dr-declic').setAttribute('aria-label', reprise >= 0 ? `Remplacer la prise ${reprise + 1}` : 'Garder cette prise');
        feuille();
      }
      placerUi(); maj();
    }
    const permises = () => (opts.idees || []).filter(x => { const z = Z && Z.en({ lon: x.toi[0], lat: x.toi[1] }); return !z || z.h; });
    const choixModele = () => `<select class="dr-sel" aria-label="Modèle de drone">${MODELES.map(x => `<option value="${x.id}"${x.id === regl.modele ? ' selected' : ''}>${x.nom}</option>`).join('')}</select>`;

    // Une phrase, la plus grave ; et rien à lire quand tout va bien.
    function juger() {
      if (!ouvert || demande() || !v || !v.pret) return; const l = controles(), b = $('.dr-verdict'), non = l.find(x => x.e === 'non'), avis = l.find(x => x.e === 'avis'), x = non || avis, o = ventAu(T().minutes);
      b.className = 'dr-verdict ' + (dit ? 'bon' : non ? 'non' : avis ? 'avis' : 'bon'); b.querySelector('span').textContent = dit || (x ? x.t : `Vol possible${o ? `, vent ${Math.round(o.v)} km/h` : ''}`); if (vue === 'voler') feuille(l);
      if (marques.drone) marques.drone.getElement().classList.toggle('non', !!non && non.q === 'Zone');
    }

    // Les feuilles : peut-on voler, l'heure, le cadre, le plan.
    function feuille(l) {
      const f = $('.dr-feuille'); if (!vue || demande()) { f.hidden = true; return; } f.hidden = false; f.className = 'dr-feuille it-feuille f-' + vue;
      const tete = t => `<div class="it-ft"><b>${t}</b><button class="it-ic" data-a="vue" data-v="${vue}" aria-label="Fermer">${trait(P.croix, 18)}</button></div>`;
      if (vue === 'voler') {
        const haut = f.scrollTop; f.innerHTML = tete('Peut-on voler ?') + `<div class="dr-liste">${(l || controles()).map(x => `<div class="dr-l ${x.e || 'rien'}"><i></i><span><b>${propre(x.t)}</b>${x.d ? `<small>${x.d}</small>` : ''}</span></div>`).join('')}</div>
          <p class="petit">${Z && Z.donnees ? `Zones : carte officielle, édition de ${propre(Z.donnees.edition)}, Parc national et réserve marine. ` : ''}Les interdictions temporaires n'y sont pas : à relire le jour même sur <a href="https://www.geoportail.gouv.fr/donnees/restrictions-uas-categorie-ouverte-et-aeromodelisme" target="_blank" rel="noopener">Géoportail</a> et <a href="https://sofia-briefing.aviation-civile.gouv.fr" target="_blank" rel="noopener">SOFIA-Briefing</a>. Ne survole personne.</p>`; f.scrollTop = haut;
      } else if (vue === 'heure') {
        if (!f.querySelector('.dr-jour') || f.dataset.jour !== T().jour) {
          const c = heureDuJour(); f.dataset.jour = c.jour;
          f.innerHTML = `<div class="dr-heure"><b></b><span></span></div><div class="dr-jour"><canvas class="dr-frise" width="720" height="80"></canvas><input type="range" min="${c.a - 15}" max="${c.b + 15}" step="5" aria-label="Heure"></div><div class="dr-dit"></div>
            <div class="dr-puces"><button data-a="heure" data-v="conseil">Conseillée</button><button data-a="heure" data-v="maintenant">Maintenant</button><input type="date" value="${c.jour}" aria-label="Jour"></div>`;
          f.querySelector('input[type=range]').oninput = e => { T().minutes = +e.target.value; lumiere(true); }; f.querySelector('input[type=range]').onchange = () => lumiere(false);
          f.querySelector('input[type=date]').onchange = e => { if (!e.target.value) return; T().jour = e.target.value; course = null; heureDuJour(); T().minutes = borne(T().minutes, course.a, course.b); lumiere(false); feuille(); };
        }
        frise();
      } else if (vue === 'cadre') {
        const m = modele(); f.innerHTML = `${s ? `<p class="dr-t">Se placer</p><div class="dr-puces">${[['large', 'Large'], ['plongee', 'En plongée'], ['rasant', 'Au ras du sol'], ['zenith', 'À la verticale']].map(([k, n]) => `<button data-a="place" data-v="${k}">${n}</button>`).join('')}</div>` : ''}
          <p class="dr-t">Objectif</p><div class="dr-puces">${m.id === 'autre' ? `<label class="dr-diag">Angle de champ <input type="range" min="40" max="110" value="${regl.diag}"><b>${regl.diag}°</b></label>` : m.obj.map((o, i) => `<button data-a="objectif" data-v="${i}" aria-pressed="${o === objectif()}">${o[0]} mm</button>`).join('')}${m.debout ? `<button data-a="debout" aria-pressed="${!!regl.debout}">Image verticale</button>` : ''}</div><label class="dr-mod">Ton drone ${choixModele()}</label>`;
        const r = f.querySelector('.dr-diag input'); if (r) r.oninput = () => { regl.diag = +r.value; f.querySelector('.dr-diag b').textContent = r.value + '°'; garderRegl(); maj(); };
      } else if (vue === 'plan') {
        vignettes(); const c = plan.length ? controlerPlan() : null;
        f.innerHTML = tete(plan.length ? `Plan de vol, ${plan.length} prise${plan.length > 1 ? 's' : ''}` : 'Plan de vol') + (!plan.length ? '<p class="it-aide">Rien pour l\'instant. Quand l\'image te plaît, le bouton rond la garde ici, avec la place, la hauteur et l\'orientation du drone.</p>' : `
          <div class="dr-film">${plan.map((p, i) => `<div class="dr-p${c.l.some(x => x.i === i && x.e === 'non') ? ' non' : ''}"><button data-a="reprendre" data-k="${i}" aria-pressed="${i === reprise}" aria-label="Reprendre la prise ${i + 1}">${p.img ? `<img src="${p.img}" alt="">` : trait(P.cadre)}<b>${i + 1}</b></button><small>+${Math.round(p.z - toi.z)} m · ${COURT[quart(p.cap)]}</small><button class="x" data-a="retirer" data-k="${i}" aria-label="Retirer la prise ${i + 1}">${trait(P.croix, 14)}</button></div>`).join('')}</div>
          <p class="dr-bref">${loin(c.dist)} de vol, environ ${Math.max(1, Math.round(c.duree / 60))} min${c.duree > 900 ? ' : prévois deux batteries' : ''}</p>
          ${c.l.length ? `<div class="dr-liste">${c.l.map(x => `<div class="dr-l ${x.e}"><i></i><span><b>${propre(x.t)}</b></span></div>`).join('')}</div>` : ''}
          <div class="dr-puces"><button data-a="fiche">Fiche à imprimer</button><button data-a="litchi"${c.bloque ? ' disabled' : ''}>Litchi (CSV)</button><button data-a="kml"${c.bloque ? ' disabled' : ''}>KML</button><button data-a="bilan" aria-pressed="${!!bilan}">Sol photographié</button>${plan.length > 2 ? '<button data-a="ordre">Ordre le plus court</button>' : ''}<button data-a="vider">Tout effacer</button></div>
          ${bilan ? `<p class="petit2">${bilan.txt}</p>` : ''}<p class="petit">${c.bloque ? 'Les exports de mission reviennent quand plus rien n\'est interdit. ' : ''}Dans Litchi, après l'import, règle le cap sur « Custom » et relis chaque point avant de voler.</p>`);
      }
    }

    // ---------- L'heure et la lumière ----------
    const lumiereDite = m => { const x = soleilA(m), a = Math.abs(ecart(x.az, regard().cap)); return x.h < -0.8 ? 'Nuit' : x.h > 65 ? 'Soleil presque au zénith, peu d\'ombres' : `${x.h < 7 ? 'Lumière dorée, ' : 'Soleil '}${a < 45 ? 'en contre-jour' : a < 125 ? 'de côté' : 'dans le dos'}`; };
    const eclaires = () => { const c = heureDuJour(), k = s ? s.lon.toFixed(5) + s.lat.toFixed(5) : ''; if (!s || !v || !v.pret) return null; if (c.sujet !== k || c.lieu !== lu) { c.sujet = k; c.lieu = lu; c.vu = c.l.map(x => x.h > 0 && v.ausoleil(s.lon, s.lat, x.az, x.h)); } return c.vu; };
    // L'heure conseillée : le sujet au soleil, une lumière basse et de côté, un vent que le drone supporte.
    function conseil() {
      const c = heureDuJour(), E = eclaires(), cap = s ? azimut(d, s) + ec.cap : regard().cap, t = L().maintenant(F); let mieux = null;
      for (let i = 0; i < c.l.length; i++) { const x = c.l[i]; if (x.h < 3 || (E && !E[i]) || (c.jour === t.jour && x.m < t.minutes)) continue; const n = noteVent(ventAu(x.m)), a = Math.abs(ecart(x.az, cap)), w = Math.exp(-Math.pow((x.h - 17) / 17, 2)) * (0.35 + 0.65 * Math.exp(-Math.pow((a - 95) / 48, 2))) * (n === 'non' ? 0.15 : n === 'avis' ? 0.6 : 1); if (!mieux || w > mieux.w) mieux = { m: x.m, w }; }
      return mieux ? Math.round(mieux.m / 5) * 5 : null;
    }
    function frise() {
      const f = $('.dr-feuille'), k = f.querySelector('.dr-frise'); if (!k) return; const c = heureDuJour(), g = k.getContext('2d'), a = c.a - 15, b = c.b + 15, X = m => (m - a) / (b - a) * k.width, E = eclaires();
      g.clearRect(0, 0, k.width, k.height);
      for (const [i, x] of c.l.entries()) { if (x.m < a || x.m > b) continue; g.fillStyle = x.h < -0.8 ? '#1c2743' : E && !E[i] ? '#56627b' : x.h < 7 ? '#e9a23b' : '#f3dca4'; g.fillRect(X(x.m), 0, X(x.m + 5) - X(x.m) + 1, 46); const n = noteVent(ventAu(x.m)); g.fillStyle = n === 'non' ? '#e0523f' : n === 'avis' ? '#e0a33b' : n === 'bon' ? '#3f9d7a' : '#33415f'; g.fillRect(X(x.m), 52, X(x.m + 5) - X(x.m) + 1, 28); }
      g.fillStyle = 'rgba(10,16,28,.8)'; g.font = '600 21px "Source Sans 3", Arial, sans-serif'; g.fillText('soleil sur le sujet', 14, 31); g.fillText('vent', 14, 73);
      const m = T().minutes, i = borne(Math.round(m / 5), 0, 288), so = soleilA(m); f.querySelector('.dr-jour input').value = m; f.querySelector('.dr-heure b').textContent = hm(m); f.querySelector('.dr-heure span').textContent = lumiereDite(m);
      const con = conseil(), o = ventAu(m); f.querySelector('.dr-dit').innerHTML = `${s && so.h > -0.8 ? (E && E[i] ? 'Le sujet est au soleil. ' : 'Le relief met le sujet à l\'ombre. ') : ''}`; const bc = f.querySelector('[data-v="conseil"]'); bc.hidden = con == null; if (con != null) bc.textContent = `Conseillée ${hm(con)}`;
    }
    function lumiere(vite) { const x = soleilA(T().minutes); if (vue === 'heure') Object.assign(L().etat, temps); if (v) v.soleil(x.az, x.h, vite); $('.dr-c[data-v="heure"] small').textContent = hm(T().minutes); juger(); if (vue === 'heure') frise(); }

    // ---------- La carte : trois repères, le trajet, le champ de l'appareil ----------
    function marque(k) {
      if (marques[k]) return marques[k]; const e = document.createElement('div'); e.className = 'dr-m dr-m-' + k; e.innerHTML = k === 'drone' ? `<i class="mat"></i><b>${trait(P.drone, 22)}<em></em></b>` : `<b>${trait(P[k], k === 'toi' ? 18 : 22)}</b>`; e.setAttribute('aria-label', { toi: 'Ta place', drone: 'Le drone', sujet: 'Le sujet' }[k]);
      const m = marques[k] = new maplibregl.Marker({ element: e, draggable: true, opacityWhenCovered: k === 'drone' ? '1' : '0.75' });
      e.addEventListener('click', x => { x.stopPropagation(); main = k; rendre(); });
      m.on('dragstart', () => { main = k; e.classList.add('tenu'); $$('.dr-qui button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === main))); });
      m.on('drag', () => { const p = m.getLngLat(); bouger(k, { lon: p.lng, lat: p.lat }, true); }); m.on('dragend', () => { e.classList.remove('tenu'); const p = m.getLngLat(); bouger(k, { lon: p.lng, lat: p.lat }); });
      return m;
    }
    function poserMarque(k, p) { if (!p) { if (marques[k]) { marques[k].remove(); delete marques[k]; } return; } const neuf = !marques[k], m = marque(k), a = neuf ? null : m.getLngLat(); if (!a || Math.abs(a.lng - p.lon) > 1e-9 || Math.abs(a.lat - p.lat) > 1e-9) m.setLngLat([p.lon, p.lat]); if (neuf) m.addTo(app.map); }
    // Quand le relief de la carte finit d'arriver, le sol remonte sans que la carte annonce un mouvement : on recale les repères.
    function recaler() { for (const k of Object.keys(marques)) { const m = marques[k], e = m.getElement(), ll = m.getLngLat(), p = app.map.project(ll); if (e.classList.contains('tenu')) continue; if (!m.la || Math.hypot(p.x - m.la.x, p.y - m.la.y) > 0.4) { m.la = p; m.setLngLat(ll); } } }
    // La hauteur du drone, vue sur la carte : un mât, dont la longueur suit l'inclinaison et l'éloignement.
    function mat() {
      const m = marques.drone, sol = d && solEn(d); if (!m || sol == null) return; const map = app.map, a = 20, b = map.getBearing(), x = az => map.project((q => [q.lon, q.lat])(decaler(d, a, az))).x, h = Math.min(260, Math.abs(x(b + 90) - x(b - 90)) / (2 * a) * (d.z - sol) * Math.sin(map.getPitch() * RAD)), e = m.getElement();
      e.style.setProperty('--h', h.toFixed(1) + 'px'); e.style.setProperty('--cap', (regard().cap - b).toFixed(1) + 'deg');
    }
    const VIDE = { type: 'FeatureCollection', features: [] };
    function traits() {
      const f = [], li = (r, c) => f.push({ type: 'Feature', properties: { r }, geometry: { type: 'LineString', coordinates: c } }), C = p => [p.lon, p.lat];
      if (toi && d && !demande()) {
        li('trajet', [C(toi), C(d)]); const r = regard(), a = Math.atan(cadre().th) / RAD, D = s ? borne(metres(d, s) * 1.25, 60, 2500) : 400;
        if (r.nac > -75) f.push({ type: 'Feature', properties: { r: 'champ' }, geometry: { type: 'Polygon', coordinates: [[C(d), ...Array.from({ length: 9 }, (_, i) => C(decaler(d, D, r.cap - a + a * i / 4))), C(d)]] } });
      }
      if (plan.length > 1) li('plan', plan.map(C)); plan.forEach((p, i) => { if (i !== reprise) f.push({ type: 'Feature', properties: { r: 'prise', n: String(i + 1), i }, geometry: { type: 'Point', coordinates: C(p) } }); });
      if (!toi) permises().forEach(i => f.push({ type: 'Feature', properties: { r: 'idee', nom: i.nom, k: opts.idees.indexOf(i), a: i.toi[0] > 55.7 ? 'right' : 'left' }, geometry: { type: 'Point', coordinates: i.toi } }));
      const x = app.map.getSource('drone'); if (x) x.setData({ type: 'FeatureCollection', features: f });
    }
    function couches() {
      const map = app.map; if (map.getSource('drone')) return; const F1 = r => ['==', ['get', 'r'], r];
      map.addSource('drone', { type: 'geojson', data: VIDE });
      map.addLayer({ id: 'drone-champ', type: 'fill', source: 'drone', filter: F1('champ'), paint: { 'fill-color': '#ffd98a', 'fill-opacity': 0.26 } });
      map.addLayer({ id: 'drone-plan', type: 'line', source: 'drone', filter: F1('plan'), paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.8 } });
      map.addLayer({ id: 'drone-trajet', type: 'line', source: 'drone', filter: F1('trajet'), paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [1.5, 1.8] } });
      map.addLayer({ id: 'drone-prise', type: 'circle', source: 'drone', filter: F1('prise'), paint: { 'circle-radius': 10, 'circle-color': '#1a2e4a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
      map.addLayer({ id: 'drone-num', type: 'symbol', source: 'drone', filter: F1('prise'), layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      map.addLayer({ id: 'drone-idee', type: 'circle', source: 'drone', filter: F1('idee'), paint: { 'circle-radius': 6, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'drone-idee-nom', type: 'symbol', source: 'drone', filter: F1('idee'), layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 13, 'text-anchor': ['get', 'a'], 'text-offset': ['match', ['get', 'a'], 'right', ['literal', [-0.8, 0]], ['literal', [0.8, 0]]], 'text-optional': true }, paint: { 'text-color': '#1a2e4a', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
    }
    const COUCHES = ['drone-idee-nom', 'drone-idee', 'drone-num', 'drone-prise', 'drone-trajet', 'drone-plan', 'drone-champ', 'drone-zones-coeur', 'drone-zones-bord', 'drone-zones'];
    function poserZones() {
      const map = app.map; if (!Z || !Z.donnees || map.getSource('drone-zones')) return; const non = ['==', ['get', 'h'], 0], lim = ['all', ['>', ['get', 'h'], 0], ['<', ['get', 'h'], LEGAL]], sous = map.getLayer('analyses') ? 'analyses' : undefined;
      map.addSource('drone-zones', { type: 'geojson', data: Z.donnees });
      map.addLayer({ id: 'drone-zones', type: 'fill', source: 'drone-zones', filter: ['<', ['get', 'h'], LEGAL], paint: { 'fill-color': ['case', non, '#d62839', '#f0a13a'], 'fill-opacity': ['case', non, 0.3, 0.16] } }, sous);
      map.addLayer({ id: 'drone-zones-bord', type: 'line', source: 'drone-zones', filter: ['any', non, lim], paint: { 'line-color': ['case', non, '#e23b4b', '#f0a13a'], 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 14, 2], 'line-opacity': 0.9 } }, sous);
      map.addLayer({ id: 'drone-zones-coeur', type: 'line', source: 'drone-zones', filter: ['==', ['get', 'g'], 'coeur'], paint: { 'line-color': '#9fd0ff', 'line-width': 1.4, 'line-dasharray': [3, 2] } }, sous);
    }
    // Là où le relief te cacherait le drone, à son altitude du moment : un voile sombre, recalculé quand on lâche.
    function voile() {
      if (!v || !v.pret || demande() || bilan) return; const n = v.niveaux[0], P2 = 3, w = Math.floor(n.w / P2), h = Math.floor(n.h / P2), g = { w, h, x0: n.merc[0], y0: n.merc[1], x1: n.merc[2], y1: n.merc[3] }, oeil = { lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 };
      app.poser('drone-voile', g, app.peindre(g, k => {
        const i = k % w, j = (k - i) / w, bord = Math.min(i, j, w - 1 - i, h - 1 - j) / 12, [lon, lat] = S.versGeo(g.x0 + (i + 0.5) / w * (g.x1 - g.x0), g.y1 - (j + 0.5) / h * (g.y1 - g.y0)), sol = n.zs[j * P2 * n.w + i * P2], z = borne(d.z, sol + 10, Math.max(sol + 10, d.z));
        return z < sol + 200 + LEGAL * 4 && v.garde(oeil, { lon, lat, z }, 35).garde < 0 ? [14, 20, 40, Math.round(120 * Math.min(1, bord))] : null;
      }), 1);
    }

    // ---------- Régler ----------
    function maj() {
      if (!ouvert) return; poserMarque('toi', toi); const w = demande(); poserMarque('sujet', s); poserMarque('drone', w ? null : d); traits(); if (w || !v || !v.pret || d.z == null) return;
      if (!bornesZ) caler(); const r = regard(), c = cadre(), sol = solEn(d); mat();
      const vert = c.tv > c.th; $('.dr-cadre').classList.toggle('debout', vert); taille(); v.rendre({ lon: d.lon, lat: d.lat, z: d.z, cap: r.cap, nac: r.nac, th: c.th, tv: c.tv });
      const h = d.z - toi.z, H = $('.dr-haut'), f = (d.z - bornesZ[0]) / Math.max(1, bornesZ[1] - bornesZ[0]), sg = x => (x < 0 ? '−' : '+') + Math.abs(Math.round(x));
      H.style.setProperty('--f', f); H.setAttribute('aria-valuenow', Math.round(h)); H.setAttribute('aria-valuemin', Math.round(bornesZ[0] - toi.z)); H.setAttribute('aria-valuemax', Math.round(bornesZ[1] - toi.z)); H.setAttribute('aria-valuetext', `${Math.round(h)} mètres au-dessus de toi, ${Math.round(d.z - sol)} mètres du sol`);
      $('.dr-pouce').textContent = sg(h); $('.dr-max').textContent = sg(bornesZ[1] - toi.z); $('.dr-min').textContent = sg(bornesZ[0] - toi.z); H.classList.toggle('bout', f > 0.995);
      $('.dr-lu').innerHTML = `<b>${sg(h)} m</b> · à ${loin(metres(toi, d))} de toi · cap ${Math.round(r.cap)}° ${COURT[quart(r.cap)]} · ${nb(Math.round(r.nac))}°`;
      const p = s && v.projeter(s.lon, s.lat, zSujet()), ci = $('.dr-cible'); ci.hidden = !p || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1; if (p) { ci.style.left = p.x * 100 + '%'; ci.style.top = p.y * 100 + '%'; }
      $('.dr-recentre').hidden = !s || !ec.tenu; juger();
    }
    function taille() { const w = toile.clientWidth, h = toile.clientHeight, k = Math.min(window.devicePixelRatio || 1, grand ? 2 : 2.5); if (!w) return; const W = Math.round(w * k), H = Math.round(h * k); if (toile.width !== W || toile.height !== H) { toile.width = W; toile.height = H; } }
    const apres = () => { clearTimeout(tri); tri = setTimeout(() => { if (!ouvert) return; garder(); voile(); if (vue === 'heure') frise(); if (vue === 'plan') feuille(); }, 260); };

    /* Le relief autour des trois repères. On ne relit que si l'un d'eux approche du bord du premier carré, ou si le carré est
       devenu bien trop grand : bouger le drone de quelques pas ne coûte rien. */
    async function lire() {
      if (!v || !toi) return false; const l = [toi, d, s].filter(Boolean), loinDe = l.filter(p => metres(toi, p) < 6000), o = loinDe.reduce((a, p) => [Math.min(a[0], p.lon), Math.min(a[1], p.lat), Math.max(a[2], p.lon), Math.max(a[3], p.lat)], [999, 999, -999, -999]), c = { lon: (o[0] + o[2]) / 2, lat: (o[1] + o[3]) / 2 }, R = borne(Math.max(...loinDe.map(p => metres(c, p))) + 260, 520, 3200);
      if (lu && v.pret && loinDe.every(p => metres(lu.c, p) < lu.R - 130) && lu.R < R * 2.2) return true;
      const moi = ++tour; attend('Lecture du relief…'); const ok = await v.lieu(app, { centre: [c.lon, c.lat], rayon: R, photo: opts.photo || 'ORTHOIMAGERY.ORTHOPHOTOS' }); if (moi !== tour) return false;
      panne = !ok; if (!ouvert) return false; attend(ok ? (v.muet ? 'Pas d\'image sur cet appareil : les réglages et les contrôles restent justes.' : '') : 'Le relief ne répond pas. <button data-a="relire">Réessayer</button>'); if (!ok) return false;
      lu = { c, R }; bornesZ = null; toi.z = solEn(toi); const x = soleilA(T().minutes); v.soleil(x.az, x.h); return true;
    }
    const attend = t => { $('.dr-attend').innerHTML = t; $('.dr-attend').hidden = !t; };
    // Un repère change de place. En cours de geste (vite), on reste sur le relief déjà lu.
    async function bouger(k, p, vite) {
      if (bilan) fermerBilan();
      if (k === 'toi') { toi = { lon: p.lon, lat: p.lat, z: toi ? toi.z : null }; if (v.pret) { const z = solEn(toi); if (z != null) toi.z = z; } if (!d || metres(toi, d) > 3000) { d = { lon: p.lon, lat: p.lat, z: null }; s = s && metres(toi, s) < 5000 ? s : null; } }
      else if (k === 'sujet') { s = { lon: p.lon, lat: p.lat }; ec = { cap: 0, nac: 0 }; }
      else { d.lon = p.lon; d.lat = p.lat; if (v.pret) caler(); }
      if (vite) { maj(); return; } maj(); if (await lire()) { if (k !== 'sujet') caler(); lireVent(); rendre(); apres(); } else if (panne) rendre();
    }

    // Poser le premier repère, puis le second : le drone se place alors tout seul, pour qu'une image paraisse sans rien régler.
    async function commencer(p) { main = 'drone'; s = null; d = null; reprise = -1; vue = ''; reduit = false; await bouger('toi', p); viserCarte(); }
    async function choisirSujet(p) {
      const premier = !s && !d.vu; await bouger('sujet', p); if (!v.pret) return;
      if (premier) placer('large', true);
      main = 'drone'; rendre(); apres(); viserCarte();
    }
    async function partirDe(k) { const x = opts.idees[k]; await commencer({ lon: x.toi[0], lat: x.toi[1] }); if (toi && v.pret) choisirSujet({ lon: x.sujet[0], lat: x.sujet[1] }); }
    /* Se placer d'un toucher : sur la ligne entre toi et le sujet, à une distance et une hauteur qui font l'image ; on se
       rapproche de toi tant que la place est interdite, cachée, ou ne voit pas le sujet. */
    function placer(genre, muet) {
      const D0 = metres(toi, s), az = azimut(s, toi), zS = v.altitude(s.lon, s.lat); if (!zS) return; const G = { large: [260, 70], plongee: [75, 75], rasant: [85, 0], zenith: [0, 100] }[genre]; let mieux = null;
      for (const da of genre === 'zenith' ? [0] : [0, 25, -25, 50, -50]) for (let i = 0; i <= 8; i++) {
        const D = Math.min(G[0] * (1 + i * 0.35), Math.max(D0 * 1.02, genre === 'large' ? 90 : G[0])), q = decaler(s, D, az + da), a = v.altitude(q.lon, q.lat); if (!a) continue; const pl = plafond(q); 
        for (const dh of genre === 'rasant' ? [0] : [0, 25, 50]) {
        q.z = genre === 'rasant' ? Math.min(pl, a.dessus + 9) : borne(zS.dessus + G[1] + dh, a.sol + 12, pl); const zo = Z && Z.entre(toi, q), n = (zo && !zo.h ? 4 : 0) + (v.garde({ lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, q, 35).garde < 0 ? 3 : 0) + (v.garde(q, { lon: s.lon, lat: s.lat, z: zS.dessus + 2 }, 10).garde < 0 ? 2 : 0) + metres(toi, q) / 900 + i * 0.08 + Math.abs(da) / 160 + dh / 120; if (!mieux || n < mieux.n) mieux = { lon: q.lon, lat: q.lat, z: q.z, n };
        }
      }
      if (!mieux) return; d = { lon: mieux.lon, lat: mieux.lat, z: mieux.z }; ec = { cap: 0, nac: genre === 'large' ? 4 : 0 }; if (genre === 'zenith') libre.cap = azimut(toi, s); bornesZ = null; lire().then(ok => { if (ok) { caler(); rendre(); apres(); if (!muet) viserCarte(); } });
    }

    // La carte montre les trois repères, dans la place que le bloc lui laisse.
    function marges() {
      const dock = ui.classList.contains('dock'), cv = app.map.getCanvas().getBoundingClientRect(), t = document.querySelector('.pilote.plein .p-tete'); if (document.body.classList.contains('couche') && dock) return { top: 60, bottom: 40, left: 40, right: 80 };
      if (app.bureau && !dock) return app.marges({ top: 110, bottom: 60, left: 60, right: 90 }); const h = (t ? t.getBoundingClientRect().bottom - cv.top : 80) + 50, b = cv.bottom - ui.getBoundingClientRect().top + 55; return { top: h, bottom: Math.min(b, cv.height - h - 40), left: 46, right: 60 };
    }
    function viserCarte() {
      if (!toi) return; if (!app.relief3d) app.mettre3d(true); const l = [toi, d, s].filter(Boolean), a = 70 / 111320, o = l.reduce((r, p) => [Math.min(r[0], p.lon - a), Math.min(r[1], p.lat - a), Math.max(r[2], p.lon + a), Math.max(r[3], p.lat + a)], [999, 999, -999, -999]);
      app.map.fitBounds([[o[0], o[1]], [o[2], o[3]]], { padding: marges(), maxZoom: 16.8, pitch: 45, bearing: app.map.getBearing(), duration: 900 });
    }

    // ---------- Le plan ----------
    function declencher() {
      if (!d || d.z == null || !v.pret) return; const r = regard(), deb = regl.debout && modele().debout, img = v.image(deb ? 132 : 176, deb ? 176 : 132, 0.7), p = { lon: +d.lon.toFixed(7), lat: +d.lat.toFixed(7), z: +d.z.toFixed(1), h: +(d.z - solEn(d)).toFixed(1), cap: +r.cap.toFixed(1), nac: +r.nac.toFixed(1), diag: diagonale(), mm: objectif()[0], deb, s: s ? { lon: s.lon, lat: s.lat } : null, ec: Object.assign({}, ec), jour: T().jour, min: T().minutes, img };
      const f = $('.dr-cadre'); f.classList.remove('clic'); void f.offsetWidth; f.classList.add('clic'); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { }
      if (reprise >= 0) { plan[reprise] = p; dit = `Prise ${reprise + 1} remplacée`; reprise = -1; } else { plan.push(p); dit = `Prise ${plan.length} gardée`; } garder(); rendre(); dire(dit);
    }
    // Un plan venu d'ailleurs n'a pas d'images : on les fait ici, quand la photo du lieu est là.
    function vignettes() { if (!v || !v.photo) return; let n = 0; for (const p of plan) if (!p.img && metres(toi, p) < 3000) { const c = champ(p.diag || 82, p.deb); p.img = v.image(p.deb ? 132 : 176, p.deb ? 176 : 132, 0.7, { lon: p.lon, lat: p.lat, z: p.z, cap: p.cap, nac: p.nac, th: c.th, tv: c.tv }); n++; } if (n) garder(); }
    async function reprendre(i) {
      const p = plan[i]; if (!p) return; if (bilan) fermerBilan(); reprise = i; vue = ''; d = { lon: p.lon, lat: p.lat, z: p.z, vu: true }; s = p.s ? { lon: p.s.lon, lat: p.s.lat } : null; ec = p.ec || { cap: 0, nac: 0 }; if (!s) libre = { cap: p.cap, nac: p.nac }; if (p.jour) { T().jour = p.jour; T().minutes = p.min; course = null; }
      if (p.deb != null) regl.debout = p.deb; if (p.mm) { const k = modele().obj.findIndex(o => o[0] === p.mm); if (k >= 0) regl.objectif = k; } if (await lire()) { bornesZ = null; caler(); lumiere(); rendre(); apres(); viserCarte(); } else rendre();
    }
    /* Le plan tient-il ? Chaque prise (zone, hauteur, vue directe) et chaque trajet entre deux prises : le drone monte d'abord à la
       verticale, puis vole en ligne droite de l'une à l'autre. */
    function controlerPlan() {
      const l = [], non = (i, t) => l.push({ i, e: 'non', t }), avis = (i, t) => l.push({ i, e: 'avis', t }), zt = Z && Z.en(toi); if (zt && !zt.h) non(-1, `Décollage interdit : ${zt.n}`);
      let dist = 0, duree = 0, av = { lon: toi.lon, lat: toi.lat, z: plan[0].z }; duree += Math.abs(plan[0].z - toi.z) / 4;
      plan.forEach((p, i) => {
        const z = Z && Z.en(p), n = i + 1; if (z && !z.h) non(i, `Prise ${n}, interdit : ${z.n}`); else if (z && z.h < p.h - 1) non(i, `Prise ${n}, trop haut : ${z.h} m au plus ici`);
        const t = Z && Z.entre(av, p), nom = i ? `De ${i} à ${n}` : 'Du décollage à 1'; if (t && !t.h && !(z && !z.h) && !(i && Z.en(av) && !Z.en(av).h) && !(!i && zt && !zt.h)) non(-1, `${nom}, le trajet traverse une zone interdite : ${t.n}`);
        const g = metres(av, p) > 30 && v.pret ? v.garde(av, p, 12).garde : 99; if (g < 3) non(-1, `${nom}, le trajet touche le relief : ajoute une prise plus haute entre les deux`); else if (g < 10) avis(-1, `${nom}, le trajet passe à ${Math.round(g)} m des obstacles`);
        if (v.pret && v.garde({ lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, p, 35).garde < 0) avis(i, `Prise ${n}, drone hors de ta vue`);
        const D = Math.hypot(metres(av, p), p.z - av.z); dist += D; duree += D / 8 + 10; av = p;
      });
      const r = metres(av, toi); dist += r; duree += r / 8 + Math.abs(av.z - toi.z) / 3; return { l, dist, duree, bloque: l.some(x => x.e === 'non') };
    }
    function ordonner() {   // de proche en proche depuis le décollage, puis on démêle les croisements
      const reste = plan.slice(), o = []; let p = toi; while (reste.length) { let k = 0; reste.forEach((x, i) => { if (metres(p, x) < metres(p, reste[k])) k = i; }); p = reste.splice(k, 1)[0]; o.push(p); }
      const long = l => l.reduce((a, x, i) => a + metres(i ? l[i - 1] : toi, x), metres(l[l.length - 1], toi)); let m = true, l = o; while (m) { m = false; for (let i = 0; i < l.length - 1; i++) for (let j = i + 1; j < l.length; j++) { const e = l.slice(0, i).concat(l.slice(i, j + 1).reverse(), l.slice(j + 1)); if (long(e) < long(l) - 0.5) { l = e; m = true; } } } plan = l; reprise = -1;
    }

    /* Le sol photographié : chaque prise est projetée sur une même grille de relief ; doré, vu par une prise ; vert, par plusieurs. */
    async function ouvrirBilan() {
      const o = plan.reduce((r, p) => [Math.min(r[0], p.lon), Math.min(r[1], p.lat), Math.max(r[2], p.lon), Math.max(r[3], p.lat)], [999, 999, -999, -999]), R = 1500 / 111320, Rx = R / Math.cos(o[1] * RAD), moi = ++ouvrirBilan.n; app.occupe(true, 'Lecture du relief…');
      let g; try { g = await app.grille([o[0] - Rx, o[1] - R, o[2] + Rx, o[3] + R], 360); } catch (e) { app.occupe(false); dire('Le relief ne répond pas'); return; }
      const n = g.w * g.h, nbv = new Uint8Array(n), z = g.z; for (let k = 0; k < n; k++) if (z[k] !== z[k]) z[k] = 0;
      const lireZ = (x, y) => { const i = x | 0, j = y | 0; return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1e9 : z[j * g.w + i]; };
      for (const [ip, p] of plan.entries()) {
        app.occupe(true, `Prise ${ip + 1} sur ${plan.length}…`); await new Promise(r => setTimeout(r, 0)); if (moi !== ouvrirBilan.n || !ouvert) { app.occupe(false); return; }
        const [mx, my] = S.versMerc(p.lon, p.lat), ci = (mx - g.x0) / (g.x1 - g.x0) * g.w, cj = (g.y1 - my) / (g.y1 - g.y0) * g.h, c = champ(p.diag || 82, p.deb), sA = Math.sin(p.cap * RAD), cA = Math.cos(p.cap * RAD), sT = Math.sin(p.nac * RAD), cT = Math.cos(p.nac * RAD);
        for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
          const k = j * g.w + i, x = (i + 0.5 - ci) * g.pas, y = (cj - j - 0.5) * g.pas, dz = z[k] - p.z, av = (x * sA + y * cA) * cT + dz * sT; if (av < 2) continue; if (Math.abs((x * cA - y * sA) / av) > c.th || Math.abs((-(x * sA + y * cA) * sT + dz * cT) / av) > c.tv || x * x + y * y > 9e6) continue;
          const N = Math.hypot(i - ci, j - cj); let ok = true; for (let t = 1.5; t < N - 0.5; t += 1) { const f = t / N, h = z[k] + 0.5 + (p.z - z[k] - 0.5) * f; if (lireZ(i + 0.5 + (ci - i - 0.5) * f, j + 0.5 + (cj - j - 0.5) * f) > h + 0.5) { ok = false; break; } } if (ok) nbv[k]++;
        }
      }
      app.occupe(false); let un = 0, pl = 0; for (const x of nbv) { if (x) un++; if (x > 1) pl++; } const aire = m2 => m2 >= 1e6 ? nb((m2 / 1e6).toFixed(1)) + ' km²' : nb((m2 / 1e4).toFixed(m2 > 1e5 ? 0 : 1)) + ' ha', a = g.pas * g.pas;
      bilan = { txt: `En doré sur la carte, le sol que montrent tes prises : <b>${aire(un * a)}</b>${pl ? `, dont ${aire(pl * a)} vus plusieurs fois, en vert` : ''}.` }; app.poser('drone-voile', g, app.peindre(g, k => nbv[k] > 1 ? [42, 157, 143, 150] : nbv[k] ? [232, 190, 92, 150] : null), 1); feuille();
    }
    ouvrirBilan.n = 0;
    function fermerBilan() { bilan = null; ouvrirBilan.n++; app.retirer('drone-voile'); apres(); }

    async function fiche() {
      const map = app.map, c0 = map.getCenter(), avant = { center: [c0.lng, c0.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }, c = controlerPlan(); app.occupe(true, 'Préparation de la fiche…');
      const o = [toi, ...plan].reduce((r, p) => [Math.min(r[0], p.lon), Math.min(r[1], p.lat), Math.max(r[2], p.lon), Math.max(r[3], p.lat)], [999, 999, -999, -999]); map.fitBounds([[o[0] - 0.0012, o[1] - 0.0012], [o[2] + 0.0012, o[3] + 0.0012]], { padding: 40, pitch: 0, bearing: 0, maxZoom: 17, duration: 0 });
      await Promise.race([new Promise(r => map.once('idle', r)), new Promise(r => setTimeout(r, 7000))]); const image = await new Promise(r => { map.once('render', () => { try { r(map.getCanvas().toDataURL('image/jpeg', 0.85)); } catch (e) { r(''); } }); map.triggerRepaint(); }); map.jumpTo(avant); app.occupe(false);
      let f = document.getElementById('fiche'); if (!f) { f = document.createElement('div'); f.id = 'fiche'; document.body.append(f); }
      f.innerHTML = `<h1>${propre(opts.nom || 'Plan de vol')}</h1><p class="sous">${propre(modele().nom)} · ${plan.length} prise${plan.length > 1 ? 's' : ''} · ${loin(c.dist)} de vol, environ ${Math.max(1, Math.round(c.duree / 60))} min · préparé le ${new Date().toLocaleDateString('fr-FR')}</p>${image ? `<img src="${image}" alt="Carte du plan">` : ''}
        <p>Décollage : <b>${toi.lat.toFixed(6)}, ${toi.lon.toFixed(6)}</b>, à ${Math.round(toi.z)} m d'altitude. Les hauteurs du tableau sont celles que la télécommande affichera, comptées depuis ce point.</p>
        <table><thead><tr><th>Prise</th><th></th><th>Hauteur</th><th>Du sol</th><th>De toi</th><th>Cap</th><th>Nacelle</th><th>Heure</th><th>Position</th></tr></thead><tbody>${plan.map((p, i) => `<tr><td>${i + 1}</td><td>${p.img ? `<img src="${p.img}" alt="" style="width:34mm;border:0">` : ''}</td><td><b>${nb(Math.round(p.z - toi.z))} m</b></td><td>${Math.round(p.h)} m</td><td>${loin(metres(toi, p))}</td><td>${Math.round(p.cap)}° ${COURT[quart(p.cap)]}</td><td>${nb(Math.round(p.nac))}°</td><td>${p.min != null ? hm(p.min) : ''}</td><td>${p.lat.toFixed(5)}<br>${p.lon.toFixed(5)}</td></tr>`).join('')}</tbody></table>
        ${c.l.length ? `<p><b>À régler avant de voler</b></p><ul>${c.l.map(x => `<li>${propre(x.t)}</li>`).join('')}</ul>` : ''}<p class="pied">Relief et photo : IGN. Images calculées, sans les nuages. ${Z && Z.donnees ? `Zones : carte officielle des restrictions, ${propre(Z.donnees.edition)}, sans les interdictions temporaires, à relire le jour même sur Géoportail.` : ''}</p>`;
      setTimeout(() => window.print(), 200);
    }

    // ---------- Gestes ----------
    const A = {
      plier() { reduit = !reduit; rendre(); }, main(b) { const deja = main === b.dataset.v; main = b.dataset.v; rendre(); if (deja) viserCarte(); }, vue(b) { const x = b.dataset.v; vue = vue === x ? '' : x; if (reduit && vue) reduit = false; if (grand && (vue === 'plan' || vue === 'voler')) grand = false; $('.dr-feuille').innerHTML = ''; rendre(); },
      ici() { app.occupe(true, 'Recherche de ta position…'); navigator.geolocation.getCurrentPosition(p => { app.occupe(false); if (app.active === q && !toi) commencer({ lon: p.coords.longitude, lat: p.coords.latitude }); }, () => { app.occupe(true, 'Position refusée ou introuvable'); setTimeout(() => app.occupe(false), 2200); }, { enableHighAccuracy: true, timeout: 12000 }); },
      chercher() { app.chercherLieu({ invite: toi ? 'Que veux-tu photographier ?' : 'D\'où décolles-tu ?', choisir: r => { const p = { lon: r.ll[0], lat: r.ll[1] }; if (!toi) commencer(p); else choisirSujet(p); } }); },
      idee(b) { partirDe(+b.dataset.k); },
      revenir() { const p = plan[plan.length - 1]; const g = garde.lire(cle + '.toi', null); toi = g || { lon: plan[0].lon, lat: plan[0].lat, z: plan[0].z - plan[0].h }; d = { lon: p.lon, lat: p.lat, z: p.z, vu: true }; lire().then(() => { vue = 'plan'; rendre(); viserCarte(); }); },
      sansujet() { d.vu = true; libre = { cap: tourne(app.map.getBearing()), nac: -12 }; rendre(); apres(); }, ailleurs() { if (plan.length && toi) garde.ecrire(cle + '.toi', toi); toi = d = s = null; vue = ''; reprise = -1; garder(); app.retirer('drone-voile'); rendre(); },
      declic: declencher, detacher() { reprise = -1; rendre(); traits(); }, recentrer() { ec = { cap: 0, nac: 0 }; maj(); apres(); }, relire() { lu = null; app.occupe(true, 'Lecture du relief…'); lire().then(ok => { app.occupe(false); if (ok) { caler(); lireVent(); apres(); viserCarte(); } rendre(); }); },
      grand() { grand = !grand; if (grand) vue = vue === 'heure' ? 'heure' : ''; rendre(); }, objectif(b) { regl.objectif = +b.dataset.v; garderRegl(); rendre(); }, debout() { regl.debout = !regl.debout; garderRegl(); rendre(); }, place(b) { placer(b.dataset.v); },
      heure(b) { if (b.dataset.v === 'maintenant') { Object.assign(T(), L().maintenant(F)); course = null; heureDuJour(); $('.dr-feuille').innerHTML = ''; feuille(); } else { const c = conseil(); if (c != null) T().minutes = c; } lumiere(); },
      reprendre(b) { reprendre(+b.dataset.k); }, retirer(b) { const i = +b.dataset.k; plan.splice(i, 1); reprise = reprise === i ? -1 : reprise > i ? reprise - 1 : reprise; if (bilan) fermerBilan(); garder(); rendre(); traits(); }, vider() { if (!confirm(`Effacer ${plan.length > 1 ? `les ${plan.length} prises` : 'la prise'} du plan ?`)) return; plan = []; reprise = -1; if (bilan) fermerBilan(); garder(); rendre(); },
      ordre() { ordonner(); garder(); rendre(); }, bilan() { if (bilan) { fermerBilan(); feuille(); } else ouvrirBilan(); }, fiche, kml() { exporter((opts.cle || 'drone') + '-plan.kml', 'application/vnd.google-earth.kml+xml', kml(toi, plan, opts.nom || 'Plan de vol')); }, litchi() { exporter((opts.cle || 'drone') + '-litchi.csv', 'text/csv', litchi(toi, plan)); }
    };
    ui.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !ui.contains(b) || !ouvert) return; e.stopPropagation(); A[b.dataset.a](b); });
    ui.addEventListener('change', e => { if (!e.target.matches('.dr-sel')) return; regl.modele = e.target.value; regl.objectif = 0; garderRegl(); if (!demande()) rendre(); });
    // La hauteur : on tire de n'importe où sur la réglette, sans que la valeur saute sous le doigt.
    (function () {
      const H = $('.dr-haut'); let g = null; const fin = () => { if (!g) return; g = null; H.classList.remove('tenu'); apres(); };
      H.addEventListener('pointerdown', e => { if (!bornesZ) return; e.preventDefault(); e.stopPropagation(); H.setPointerCapture(e.pointerId); g = { y: e.clientY, z: d.z, l: $('.dr-piste').clientHeight - 30 }; H.classList.add('tenu'); if (bilan) fermerBilan(); });
      H.addEventListener('pointermove', e => { if (!g) return; d.z = borne(g.z - (e.clientY - g.y) / g.l * (bornesZ[1] - bornesZ[0]), bornesZ[0], bornesZ[1]); maj(); }); H.addEventListener('pointerup', fin); H.addEventListener('pointercancel', fin);
      H.addEventListener('keydown', e => { const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (!k || !bornesZ) return; e.preventDefault(); d.z = borne(d.z + k, bornesZ[0], bornesZ[1]); maj(); apres(); });
      H.addEventListener('wheel', e => { if (!bornesZ) return; e.preventDefault(); d.z = borne(d.z - Math.sign(e.deltaY) * 2, bornesZ[0], bornesZ[1]); maj(); apres(); }, { passive: false });
    })();
    // L'image : glisser tourne l'appareil, toucher choisit ce point pour sujet (comme on fait la mise au point).
    (function () {
      let g = null; toile.addEventListener('pointerdown', e => { if (!v || !v.pret) return; e.preventDefault(); toile.setPointerCapture(e.pointerId); g = { x: e.clientX, y: e.clientY, cap: s ? ec.cap : libre.cap, nac: s ? ec.nac : libre.nac, b: false }; });
      toile.addEventListener('pointermove', e => { if (!g) return; const x = e.clientX - g.x, y = e.clientY - g.y; if (!g.b && Math.hypot(x, y) < 7) return; g.b = true; const c = cadre(), a = 2 * Math.atan(c.th) / RAD / toile.clientWidth, o = s ? ec : libre; o.cap = g.cap - x * a; const n0 = o.nac; o.nac = g.nac + y * a; o.tenu = true; const r = regard(); if (r.nac <= -90 || r.nac >= 30) o.nac = n0; maj(); });
      const fin = e => { if (!g) return; const b = g.b; g = null; if (b) { apres(); return; } if (e.type !== 'pointerup') return; const r = toile.getBoundingClientRect(), p = v.viser((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (p) { d.vu = true; choisirSujetVu(p); } }; toile.addEventListener('pointerup', fin); toile.addEventListener('pointercancel', fin);
    })();
    const choisirSujetVu = async p => { await bouger('sujet', p); };

    // Le bloc vit dans le panneau du thème, ou, en plein écran, au bas de la carte.
    function placerUi(force) {
      if (!ouvert) return; const dock = force || document.body.classList.contains('pleintheme'), corps = q._c; ui.classList.toggle('dock', !!dock);
      if (dock) { if (ui.parentNode !== document.body) document.body.append(ui); } else if (corps && ui.parentNode !== corps) corps.prepend(ui);
    }
    const suivre = () => { if (!ouvert) return; recaler(); if (!demande()) mat(); }, retaille = () => { if (ouvert && !demande()) maj(); };

    const q = {
      theme: opts.theme || 'Drone', libelle: opts.libelle || 'Quelle photo, et a-t-on le droit ?', auTrace: false,
      aide: 'Le viseur est calculé sur le relief de l\'IGN habillé de la photo aérienne, dans le cadre exact de l\'appareil choisi, avec le soleil et les ombres de l\'heure. De près, il voit les arbres et les bâtiments en gros volumes. Les nuages n\'y sont pas. ' +
        'La hauteur affichée est celle que donnera la télécommande, comptée depuis toi ; le réglage s\'arrête à 120 m du point du sol le plus proche, comme le veut la règle, ou plus bas dans les zones qui l\'imposent. Le voile sombre sur la carte montre où le relief te cacherait le drone à cette altitude. Le vent est une prévision Open-Meteo, lue à la hauteur du drone. ' + (opts.zones && opts.zones.aide || ''),
      async ouvrir(a) {
        app = a; ouvert = true; vue = ''; reduit = grand = false; q._c = app.repondre(q.libelle, ''); if (!S.viseur) await S.charger('viseur.js'); if (app.active !== q) return;
        if (!v) v = S.viseur.creer(toile); lu = null; heureUtile(); couches();
        if (!veilleur) veilleur = new MutationObserver(() => placerUi()); veilleur.observe(document.body, { attributes: true, attributeFilter: ['class'] }); app.map.on('render', suivre); window.addEventListener('resize', retaille);
        rendre(); if (Z) Z.charger().then(ok => { if (!ouvert) return; poserZones(); if (toi) { bornesZ = null; } rendre(); });
        lumiere(); if (!toi && opts.cadre && app.map.getZoom() < 13) app.map.fitBounds(opts.cadre, { padding: marges(), pitch: 0, bearing: 0, duration: 900 });
        if (toi) { lireVent(); if (await lire()) { bornesZ = null; caler(); rendre(); apres(); viserCarte(); } }
      },
      toucher(a, ll) {
        const p = { lon: ll.lng, lat: ll.lat }, w = demande(), e = app.map.project(ll), sous = c => app.map.getLayer(c) && app.map.queryRenderedFeatures([[e.x - 14, e.y - 14], [e.x + 14, e.y + 14]], { layers: [c] })[0];
        if (w === 'toi') { const i = sous('drone-idee'); if (i) partirDe(+i.properties.k); else commencer(p); return; }
        const f = sous('drone-prise'); if (f) { reprendre(+f.properties.i); return; }
        if (w === 'sujet') { choisirSujet(p); return; } bouger(main, p);
      },
      plein() { placerUi(true); return { curseur: false, boutons: [] }; },
      fermer() {
        ouvert = false; tour++; ouvrirBilan.n++; bilan = null; clearTimeout(tri); clearTimeout(ditT); if (veilleur) veilleur.disconnect(); app.map.off('render', suivre); window.removeEventListener('resize', retaille); document.body.classList.remove('dr-plein');
        for (const k of Object.keys(marques)) { marques[k].remove(); delete marques[k]; } ui.remove(); garder(); app.retirer('drone-voile', ...COUCHES, 'drone'); lu = null;
      }
    };
    return q;
  }

  S.drone = { theme, MODELES, champ, zones, litchi, kml };
})();
