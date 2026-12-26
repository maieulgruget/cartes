/* Thème « Drone » : préparer un vol photo, sans avoir jamais préparé un vol.

   Deux questions d'abord : d'où décolles-tu, que veux-tu photographier. Un premier point se place alors tout seul, et l'image que
   prendra l'appareil paraît (socle/viseur.js). Le vol est une suite de points numérotés, toujours visibles, sur la carte et dans
   une rangée au-dessus de l'image : « + Point » en ajoute un, on le glisse pour le déplacer, « Supprimer » le retire, et la
   dernière action s'annule. Ce que l'on règle (hauteur, cadrage, ce que l'on vise) vaut pour le point choisi et se garde tout seul :
   il n'y a rien à enregistrer. Toucher la carte propose ce que l'on peut y faire ; rien ne change sans qu'on l'ait dit.

   Le sujet reste à sa place dans l'image quand le drone bouge ou monte. Glisser sur l'image le décale. Le drone garde son altitude
   quand on le déplace, comme le vrai, et ne sort jamais de ce que la règle permet : 120 m du point le plus proche du sol, moins là
   où la carte officielle le dit.

   Un vol gardé n'est pas rouvert d'office : on choisit de le reprendre ou d'en commencer un autre.

   opts : cle (nom du vol sur l'appareil), nom, cadre (ce que la carte montre d'abord), fuseau, photo (couche de la Géoplateforme),
   zones ({ url, aide }, voir relais/survol_drone.py), idees ([{ nom, note, toi, sujet }]). */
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
  const LEGAL = 120, MARGE = 7;   // hauteur permise partout ailleurs ; distance que le réglage garde avec tout ce qui entoure le drone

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

  const trait = (d, t) => `<svg viewBox="0 0 24 24" width="${t || 20}" height="${t || 20}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P = {
    toi: '<path d="M4 11.500 12 5l8 6.500"/><path d="M6.500 10v9h11v-9"/><path d="M10.500 19v-5h3v5"/>',
    drone: '<path d="M9 10.500h6l1.300 4H7.700z"/><path d="M9.500 10.500 6 8M14.500 10.500 18 8M2.500 7.300h7M14.500 7.300h7"/>',
    sujet: '<circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/><path d="M12 1.500v4M12 18.500v4M1.500 12h4M18.500 12h4"/>',
    soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M5.300 18.700 7 17M17 7l1.700-1.700"/>',
    cadre: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>',
    grand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>', petit: '<path d="M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6"/>', suite: '<path d="m9 6 6 6-6 6"/>', croix: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    chercher: '<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/>', ici: '<path d="m12 3 7.500 17L12 16.500 4.500 20z"/>', corbeille: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10.200 10.500v5.500M13.800 10.500v5.500"/>',
    vol: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h7.500a3.500 3.500 0 0 0 0-7h-5a3.500 3.500 0 0 1 0-7H17" transform="translate(0 1)"/>', idee: '<path d="M9 17.500h6M10 20.500h4M12 3.500a6 6 0 0 0-3.700 10.700c.6.500.9 1 .9 1.800h5.600c0-.8.3-1.300.9-1.800A6 6 0 0 0 12 3.500z"/>', refaire: '<path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400L4.500 9M4.500 4.500V9H9"/>'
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
    const pm = plan.map((p, i) => `<Placemark><name>Point ${i + 1}</name><description>${Math.round(p.z - toi.z)} m au-dessus du décollage, cap ${Math.round(p.cap)}°, nacelle ${Math.round(p.nac)}°</description><Point><altitudeMode>absolute</altitudeMode><coordinates>${c(p)}</coordinates></Point></Placemark>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(titre)}</name>\n<Placemark><name>Décollage</name><Point><coordinates>${toi.lon.toFixed(6)},${toi.lat.toFixed(6)}</coordinates></Point></Placemark>\n${pm}\n${plan.length > 1 ? `<Placemark><name>Trajet</name><LineString><altitudeMode>absolute</altitudeMode><coordinates>${plan.map(c).join(' ')}</coordinates></LineString></Placemark>\n` : ''}</Document></kml>`;
  }
  /* Format CSV des missions Litchi : une ligne par point, altitude comptée depuis le décollage (altitudemode 0), nacelle réglée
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
    const F = opts.fuseau || 'UTC', L = () => S.lumiere, temps = { jour: null, minutes: 0 }, T = () => temps, cle = 'cartes.drone.vols.' + (opts.cle || 'defaut'), Z = opts.zones ? zones(opts.zones) : null;
    /* toi : le départ { lon, lat, z }. plan : les points du vol { lon, lat, z, s (ce qu'il vise), ec (ce qu'on a décalé dans l'image),
       libre (où il regarde sans sujet), o (rang de l'objectif), deb (image verticale), h, cap, nac, diag, img }. d = plan[k], le point choisi.
       pose : ce que le prochain toucher sur la carte va placer ('toi', 'sujet', 'point'). choix : un vol gardé attend qu'on le reprenne. */
    let toi = null, plan = [], k = -1, d = null, pose = null, choix = false, passe = null;
    let app = null, v = null, vue = '', reduit = false, grand = false, ouvert = false, tour = 0, panne = false, lu = null, course = null, previs = null, previsDe = '', tri = 0, bilan = null, mot = null, motT = 0, veilleur = null, astuce = garde.lire('cartes.drone.astuce', 0), date = null, prochain = null;
    const marques = {};

    const LOIN = 1500, tropLoin = p => !!toi && metres(toi, p) > LOIN;   // au-delà, ce n'est plus le même vol : personne ne voit le drone
    let recherche = null, trouve = null, chercheur = null, refusPose = '';   // proposer un vol : le carré, ce qu'il a donné

    const lisible = g => g && g.toi && Array.isArray(g.plan) && g.plan.length ? g : null;
    { const g = lisible(garde.lire(cle, null)); if (g) { toi = g.toi; plan = g.plan; k = borne(g.k || 0, 0, plan.length - 1); d = plan[k]; date = g.date; choix = true; } }
    const etat = () => ({ toi, plan, k, date });
    function garder() { date = new Date().toISOString().slice(0, 10); if (!toi || !plan.length) return; if (!garde.ecrire(cle, etat())) garde.ecrire(cle, Object.assign(etat(), { plan: plan.map(p => Object.assign({}, p, { img: '' })) })); }
    const garderRegl = () => garde.ecrire('cartes.drone.reglages', regl);
    // Avant un geste qui défait quelque chose : de quoi revenir en arrière.
    const copie = () => JSON.parse(JSON.stringify(etat()));
    function choisirRang(i) { k = plan.length ? borne(i, 0, plan.length - 1) : -1; d = k < 0 ? null : plan[k]; bornesZ = null; }

    // ---------- Ce que l'on voit et ce qui est permis ----------
    const solEn = p => { const a = v && v.altitude(p.lon, p.lat); return a ? a.sol : null; };
    // Jusqu'où monter ici : 120 m du point du sol le plus proche (au bord d'un rempart, il est à côté et non dessous) ; dans une zone à hauteur limitée, on compte depuis le sol à l'aplomb.
    function plafond(p) {
      const z = Z && Z.en(p), sol = solEn(p); if (sol == null) return null; if (z && z.h && z.h < LEGAL) return sol + z.h;
      let m = sol + LEGAL; for (let r = 12; r < LEGAL; r += 12) for (let a = 0, n = Math.max(8, Math.round(r / 2.2)); a < n; a++) { const q = solEn(decaler(p, r, a * 360 / n)); if (q != null) { const h = q + Math.sqrt(LEGAL * LEGAL - r * r); if (h > m) m = h; } }
      return m;
    }
    // Et ne pas descendre plus bas : MARGE mètres de tout ce qui l'entoure, la pente d'à côté comprise (l'image passait sinon sous le relief).
    function plancher(p) { let m = -1e9; for (const r of [0, 3.5, MARGE]) for (let a = 0; a < 360; a += r ? 45 : 360) { const q = r ? decaler(p, r, a) : p, x = v.altitude(q.lon, q.lat); if (x) m = Math.max(m, Math.min(x.dessus, x.sol + 40) + Math.sqrt(MARGE * MARGE - r * r)); } return m; }
    let bornesZ = null;
    const bornesDe = p => { const a = v && v.altitude(p.lon, p.lat); if (!a) return null; const b = [plancher(p), plafond(p)]; if (b[1] < b[0]) b[1] = b[0]; return b; };
    function caler() { const b = d && bornesDe(d); if (!b) return; bornesZ = b; d.z = borne(d.z == null ? solEn(d) + 50 : d.z, b[0], b[1]); }
    const zSujet = p => { const a = p.s && v && v.altitude(p.s.lon, p.s.lat); return a ? a.dessus : 0; };
    // Où regarde l'appareil : vers le sujet, plus ce que l'on a décalé ; sans sujet, là où on l'a tourné.
    function regard(p) {
      p = p || d; if (!p.s) return { cap: tourne(p.libre.cap), nac: borne(p.libre.nac, -90, 30) };
      const D = metres(p, p.s), el = Math.atan2(zSujet(p) - p.z, Math.max(D, 0.5)) / RAD; return { cap: tourne((D < 3 ? p.libre.cap : azimut(p, p.s)) + p.ec.cap), nac: borne(el + p.ec.nac, -90, 30) };
    }
    const objectif = p => { const o = modele().obj; return o[borne((p || d || { o: 0 }).o || 0, 0, o.length - 1)]; }, diagonale = p => modele().id === 'autre' ? regl.diag : objectif(p)[1], debout = p => !!(p || d).deb && !!modele().debout, cadre = p => champ(diagonale(p), debout(p));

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
    const ventAu = m => ventLe(T().jour, m), ventLe = (jour, m) => { if (!previs) return null; const i = previs.time.indexOf(jour + 'T' + String(borne(Math.round(m / 60), 0, 23)).padStart(2, '0') + ':00'), sol = d && solEn(d); return i < 0 ? null : ventA(previs, i, sol != null && d ? d.z - sol : 50); };
    const noteVent = o => { const x = modele().vent; return !o ? '' : o.r > x || o.v > x * 0.85 ? 'non' : o.r > x * 0.8 || o.v > x * 0.65 || o.pluie >= 0.2 ? 'avis' : 'bon'; };


    /* Peut-on voler ? Six questions, dans l'ordre où elles arrêtent un vol. e : bon, avis, non, ou rien quand on ne sait pas. */
    function controles() {
      const l = [], zt = Z && Z.en(toi), zd = Z && Z.entre(toi, d), sol = solEn(d);
      const z = zt && !zt.h ? zt : zd;
      if (!Z) l.push({ q: 'Zone', e: '', t: 'Zones non connues sur cette carte' });
      else if (z === undefined) l.push({ q: 'Zone', e: '', t: 'Carte des zones non chargée', d: 'À vérifier sur Géoportail avant de voler.' });
      else if (z && !z.h) l.push({ q: 'Zone', e: 'non', t: `Interdit${zt && !zt.h ? ' au départ' : ''} : ${z.n}`, d: POURQUOI[z.g] || '' });
      else if (z && z.h < LEGAL) l.push({ q: 'Zone', e: 'avis', t: `${z.h} m de haut au plus ici`, d: 'La carte officielle abaisse la limite dans ce secteur : le réglage de la hauteur s\'y arrête.' });
      else l.push({ q: 'Zone', e: 'bon', t: z ? 'Permis, en cœur de Parc' : 'Vol permis ici', d: z ? 'De jour, et pas pendant une manifestation publique, où il faut une autorisation.' : 'Aucune restriction permanente sur la carte officielle.' });
      if (toi.z != null && toi.z < 0.3) l.push({ q: 'Départ', e: 'avis', t: 'Ton départ est dans l\'eau', d: 'Glisse le repère « Départ » vers la terre.' });
      if (sol != null) {
        const g = v.garde({ lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, d, 35), D = Math.hypot(metres(toi, d), d.z - toi.z);
        l.push(g.garde < 0 ? { q: 'Vue', e: 'non', t: 'Hors de vue : le relief te cache le drone', d: 'La règle demande de le garder en vue directe ; derrière une crête, la liaison coupe aussi.' }
          : D > 500 ? { q: 'Vue', e: 'avis', t: `En vue, mais à ${loin(D)}`, d: 'À cette distance, un petit drone se perd vite des yeux.' } : { q: 'Vue', e: 'bon', t: `En vue, à ${loin(D)}`, d: 'Sur la carte, le voile sombre montre où le relief ou les arbres te le cacheraient.' });
        if (d.s) { const c = v.garde(d, { lon: d.s.lon, lat: d.s.lat, z: zSujet(d) + 2 }, 10); if (c.garde < 0) l.push({ q: 'Sujet', e: 'avis', t: 'Le relief cache le sujet', d: 'Monte, ou déplace le drone.' }); }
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
        <div class="dr-astuce" hidden><span></span><button class="dr-ab" hidden></button><button class="dr-ax" data-a="astuce" aria-label="Fermer">${trait(P.croix, 15)}</button></div>
        <div class="dr-points"></div>
        <button class="dr-verdict" data-a="vue" data-v="voler"><i></i><span></span>${trait(P.suite, 16)}</button>
        <p class="dr-mot" hidden><span></span><button data-a="annuler">Annuler</button></p>
        <div class="dr-vue"><div class="dr-cadre"><canvas aria-label="Image prévue"></canvas><i class="dr-tiers"></i><i class="dr-cible" hidden></i><p class="dr-attend"></p><div class="dr-coin"><b></b><button class="dr-recentre" data-a="recentrer" hidden>Recentrer</button><button class="dr-agrandir" data-a="grand"></button></div><p class="dr-lu"></p></div>
          <div class="dr-haut" role="slider" tabindex="0" aria-label="Hauteur au-dessus du départ" aria-orientation="vertical"><small class="dr-max"></small><div class="dr-piste"><i class="dr-pouce"></i></div><small class="dr-min"></small></div></div>
        <div class="dr-feuille it-feuille" hidden></div>
        <div class="dr-cmd"><button class="dr-c" data-a="vue" data-v="heure">${trait(P.soleil)}<small></small></button><button class="dr-c" data-a="vue" data-v="cadre">${trait(P.cadre)}<small>Cadrage</small></button><button class="dr-plus" data-a="ajouter">${trait(P.plus, 19)} Point</button><button class="dr-c" data-a="supprimer">${trait(P.corbeille)}<small>Supprimer</small></button><button class="dr-c" data-a="vue" data-v="plan">${trait(P.vol)}<small>Mon vol</small></button></div>
      </div>`;
    const $ = q => ui.querySelector(q), $$ = q => [...ui.querySelectorAll(q)], toile = $('canvas'), propre = t => app.propre(t);
    // Un mot après une action, avec de quoi la défaire ; il laisse la place au verdict au bout de quelques secondes.
    function dire(t, avant) { mot = { t, avant }; clearTimeout(motT); motT = setTimeout(() => { mot = null; if (ouvert) { montrerMot(); if (demande() === 'sujet') rendre(); } }, avant ? 9000 : 3000); montrerMot(); }
    function montrerMot() { const m = $('.dr-mot'); m.hidden = !mot; $('.dr-verdict').hidden = !!mot; if (mot) { m.querySelector('span').textContent = mot.t; m.querySelector('button').hidden = !mot.avant; } }
    const demande = () => choix ? 'choix' : recherche && recherche.enCours ? 'cherche' : pose || (!toi ? 'toi' : !plan.length ? 'sujet' : null);

    const refus = () => { const z = toi && Z && Z.en(toi); return z && !z.h ? z : null; };
    function rendre() {
      if (!ouvert) return; const w = demande(), q = $('.dr-q'); ui.classList.toggle('demande', !!w); ui.classList.toggle('regle', !w && (vue === 'heure' || vue === 'cadre')); ui.classList.toggle('reduit', reduit && !w && !grand); ui.classList.toggle('grand', grand && !w); q.hidden = !w; $('.dr-tout').hidden = !!w; $('.it-poignee').hidden = !!w || grand;
      document.body.classList.toggle('dr-plein', grand && !w); app.sansBulle();
      if (w) { q.innerHTML = question(w); $('.dr-feuille').hidden = true; } else {
        q.innerHTML = ''; rangee(); $$('.dr-cmd [data-a="vue"]').forEach(b => b.setAttribute('aria-pressed', String(vue === b.dataset.v)));
        const seul = vue === 'plan' || vue === 'voler'; $('.dr-vue').hidden = seul && !grand; $('.dr-verdict').setAttribute('aria-expanded', String(vue === 'voler'));
        $('.dr-coin b').textContent = 'Point ' + (k + 1) + (d.titre ? ', ' + d.titre : ''); const g = $('.dr-agrandir'); g.innerHTML = trait(grand ? P.petit : P.grand, 18); g.setAttribute('aria-label', grand ? 'Réduire l\'image' : 'Agrandir l\'image');
        montrerMot(); conseiller(); feuille();
      }
      placerUi(); maj();
    }
    // Une question à la fois. La même place sert à commencer un vol, puis à y ajouter un point ou à changer le départ ou le sujet.
    function question(w) {
      const Q = (t, aide) => `<span class="it-q">${t}</span><p class="it-aide">${aide}</p>`, B = (a, t, p, fort) => `<button data-a="${a}"${fort ? ' class="fort"' : ''}>${p ? trait(p, 16) + ' ' : ''}${t}</button>`, z = refus(), ici = navigator.geolocation ? B('ici', 'Ma position', P.ici) : '', chercher = B('chercher', 'Chercher', P.chercher), annuler = B('renoncer', 'Annuler');
      const arret = panne ? '<p class="dr-refus"><i></i><span><b>Le relief ne répond pas pour l\'instant.</b> Sans lui, ni image ni hauteur permise.</span><button data-a="relire">Réessayer</button></p>' : z ? `<p class="dr-refus"><i></i><span><b>Vol interdit à cet endroit : ${propre(z.n)}.</b> ${POURQUOI[z.g] || ''}</span></p>` : '';
      if (w === 'cherche') return `<span class="it-q">Je cherche un vol…</span><p class="it-aide dr-suivi">Lecture du relief</p><div class="it-choix">${annuler}</div>`;
      if (w === 'carre') return (refusPose ? `<p class="dr-refus"><i></i><span>${refusPose}</span></p>` : '') + Q('Dans quel coin ?', 'Touche la carte : je cherche un vol dans un carré de 2 km autour, plus large s\'il n\'y a rien. Le rouge est interdit.') + `<div class="it-choix">${ici}${chercher}${annuler}</div>`;
      if (w === 'choix') return `<span class="it-q">Reprendre ton vol ?</span><p class="it-aide">${plan.length > 1 ? plan.length + ' points' : 'Un point'}${date ? `, préparé le ${new Date(date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : ''}. Il est dessiné sur la carte.</p>${plan.some(p => p.img) ? `<div class="dr-apercu">${plan.slice(0, 6).map(p => p.img ? `<img src="${p.img}" alt="">` : '').join('')}</div>` : ''}<div class="it-choix">${B('reprendre', 'Reprendre', '', true)}${B('nouveau', 'Nouveau vol', P.plus)}</div>`;
      if (w === 'toi' && !pose) {
        const l = permises();
        return `<small class="dr-pas">Nouveau vol · 1 sur 2</small>` + Q('D\'où décolles-tu ?', 'Touche la carte, là où tu seras avec ta télécommande.') + `<div class="it-choix">${B('proposer', 'Propose-moi un vol', P.idee, true)}${ici}${chercher}${passe ? B('avant', 'Vol précédent', P.refaire) : ''}</div>
          ${l.length ? `<div class="it-idees">${l.map(x => `<button data-a="idee" data-k="${opts.idees.indexOf(x)}"><span>${propre(x.nom)}<small>${propre(x.note || '')}</small></span></button>`).join('')}</div>` : ''}
          ${Z ? '<p class="dr-cle"><i class="i"></i>interdit <i class="l"></i>hauteur limitée <i class="c"></i>cœur du Parc</p>' : ''}<label class="dr-mod">Ton drone ${choixModele()}</label>`;
      }
      if (w === 'sujet' && !pose) return arret + `<small class="dr-pas">${mot && mot.avant ? propre(mot.t) : 'Nouveau vol · 2 sur 2'}</small>` + Q('Que veux-tu photographier ?', 'Touche-le sur la carte. Le drone se placera tout seul pour le voir.') + `<div class="it-choix">${mot && mot.avant ? B('annuler', 'Revenir en arrière', P.refaire, true) : ''}${z ? B('ailleurs', 'Changer le départ', '', true) : ''}${z ? '' : B('proposer', 'Je ne sais pas, propose', P.idee, !(mot && mot.avant))}${chercher}${B('sansujet', 'Regarder autour')}${z ? '' : B('ailleurs', 'Changer le départ')}</div>`;
      if (w === 'toi') return Q('Où veux-tu décoller ?', 'Touche la carte. Tes points restent en place, leurs hauteurs sont recomptées depuis là. Plus loin que 1,5 km, un nouveau vol commence.') + `<div class="it-choix">${ici}${chercher}${annuler}</div>`;
      if (w === 'sujet') return Q('Que veux-tu photographier ?', plan.filter(p => memeLieu(p.s, d.s)).length > 1 ? 'Touche la carte. Tous les points qui visent ce sujet se tourneront vers le nouveau.' : 'Touche la carte. Le drone se tournera vers lui.') + `<div class="it-choix">${chercher}${annuler}</div>`;
      return (refusPose ? `<p class="dr-refus"><i></i><span>${refusPose}</span></p>` : '') + Q(`Où va le point ${plan.length + 1} ?`, 'Touche la carte. Le drone y ira à la même hauteur, tourné vers le même sujet.') + `<div class="it-choix">${annuler}</div>`;
    }
    // La rangée du vol : le départ, le sujet, puis les points dans l'ordre où le drone les fera.
    function rangee() {
      const r = $('.dr-points'), x = r.scrollLeft; r.innerHTML = `<button class="dr-p dr-fixe" data-a="poser" data-v="toi" aria-label="Changer le départ">${trait(P.toi, 18)}<small>Départ</small></button><button class="dr-p dr-fixe" data-a="poser" data-v="sujet" aria-label="Changer le sujet">${trait(P.sujet, 18)}<small>Sujet</small></button>` +
        plan.map((p, i) => `<button class="dr-p${p.non ? ' non' : ''}" data-a="choisir" data-k="${i}" aria-pressed="${i === k}" aria-label="Point ${i + 1}">${p.img ? `<img src="${p.img}" alt="">` : trait(P.drone, 20)}<b>${i + 1}</b></button>`).join('');
      r.scrollLeft = x; const e = r.querySelector('[aria-pressed="true"]'); if (e && (e.offsetLeft < r.scrollLeft + 4 || e.offsetLeft + e.offsetWidth > r.scrollLeft + r.clientWidth - 4)) r.scrollLeft = e.offsetLeft - (r.clientWidth - e.offsetWidth) / 2;
    }
    // Au-dessus du bloc : le vol proposé et « Autre idée » ; sinon deux conseils, une seule fois chacun, après le premier et le deuxième point.
    function conseiller() {
      const n = plan.length, e = $('.dr-astuce'), b = e.querySelector('.dr-ab'), t = trouve ? [`<b>${propre(trouve.nom || 'Vol proposé')}</b><small>${trouve.quand}</small>`, !trouve.seul && 'autre', 'Autre idée']
        : astuce < 1 && n === 1 ? ['<b>Voilà ton premier point</b><small>Glisse-le sur la carte, règle sa hauteur à droite de l\'image.</small>', d.s && 'completer', 'Compléter le vol'] : astuce < 2 && n === 2 ? ['<b>Touche un numéro pour le choisir</b><small>Les réglages et « Supprimer » s\'appliquent à lui.</small>'] : null;
      e.hidden = !t || !!vue || grand; e.classList.toggle('une', !!trouve); if (!t) return; e.querySelector('span').innerHTML = t[0]; b.hidden = !t[1]; if (t[1]) { b.dataset.a = t[1]; b.textContent = t[2]; }
    }
    const permises = () => (opts.idees || []).filter(x => { const z = Z && Z.en({ lon: x.toi[0], lat: x.toi[1] }); return !z || z.h; });
    const choixModele = () => `<select class="dr-sel" aria-label="Modèle de drone">${MODELES.map(x => `<option value="${x.id}"${x.id === regl.modele ? ' selected' : ''}>${x.nom}</option>`).join('')}</select>`;


    // Une phrase, la plus grave ; et rien à lire quand tout va bien.
    function juger() {
      if (!ouvert || demande() || !d || !v || !v.pret) return; const l = controles(), b = $('.dr-verdict'), non = l.find(x => x.e === 'non'), avis = l.find(x => x.e === 'avis'), x = non || avis, o = ventAu(T().minutes);
      b.className = 'dr-verdict ' + (non ? 'non' : avis ? 'avis' : 'bon'); b.querySelector('span').textContent = x ? x.t : `Vol possible${o ? `, vent ${Math.round(o.v)} km/h` : ''}`; if (vue === 'voler') feuille(l);
      const z = !!(Z && (Z.en(d) || { h: 1 }).h === 0); if (z !== !!d.non) { d.non = z; const e = $$('.dr-points [data-a="choisir"]')[k]; if (e) e.classList.toggle('non', z); } const m = marques['p' + k]; if (m) m.getElement().classList.toggle('non', z);
    }

    // Les feuilles : peut-on voler, l'heure, le cadrage, le vol entier.
    function feuille(l) {
      const f = $('.dr-feuille'); if (!vue || demande()) { f.hidden = true; return; } f.hidden = false; f.className = 'dr-feuille it-feuille f-' + vue;
      const tete = t => `<div class="it-ft"><b>${t}</b><button class="it-ic" data-a="vue" data-v="${vue}" aria-label="Fermer">${trait(P.croix, 18)}</button></div>`, B = (a, t, fort) => `<button data-a="${a}"${fort ? ' class="fort"' : ''}>${t}</button>`;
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
        const m = modele(); f.innerHTML = `${d.s ? `<p class="dr-t">Placer le point ${k + 1} pour voir le sujet</p><div class="dr-puces">${[['large', 'De loin'], ['plongee', 'D\'en haut'], ['rasant', 'Au ras du sol'], ['zenith', 'À la verticale']].map(([x, n]) => `<button data-a="place" data-v="${x}">${n}</button>`).join('')}</div>` : ''}
          <p class="dr-t">Objectif</p><div class="dr-puces">${m.id === 'autre' ? `<label class="dr-diag">Angle de champ <input type="range" min="40" max="110" value="${regl.diag}"><b>${regl.diag}°</b></label>` : m.obj.map((o, i) => `<button data-a="objectif" data-v="${i}" aria-pressed="${o === objectif()}">${o[0]} mm${m.obj.length > 1 ? ['', ', zoom', ', gros zoom'][i] || '' : ''}</button>`).join('')}${m.debout ? `<button data-a="debout" aria-pressed="${debout()}">Image verticale</button>` : ''}</div><label class="dr-mod">Ton drone ${choixModele()}</label>`;
        const r = f.querySelector('.dr-diag input'); if (r) r.oninput = () => { regl.diag = +r.value; f.querySelector('.dr-diag b').textContent = r.value + '°'; garderRegl(); maj(); };
      } else if (vue === 'plan') {
        const c = controlerPlan(), haut = f.scrollTop;
        f.innerHTML = tete('Mon vol') + `<p class="dr-bref">${plan.length} point${plan.length > 1 ? 's' : ''}, ${loin(c.dist)} aller et retour, environ ${Math.max(1, Math.round(c.duree / 60))} min${c.duree > 900 ? ' : prévois deux batteries' : ''}</p>
          <div class="dr-liste">${c.l.length ? c.l.map(x => `<${x.i >= 0 ? `button data-a="choisir" data-k="${x.i}"` : 'div'} class="dr-l ${x.e}"><i></i><span><b>${propre(x.t)}</b></span></${x.i >= 0 ? 'button' : 'div'}>`).join('') : '<div class="dr-l bon"><i></i><span><b>Rien à corriger dans ce vol</b></span></div>'}</div>
          <p class="dr-t">Sur le terrain</p><div class="dr-puces">${B('fiche', 'Fiche à imprimer', true)}</div><p class="petit">Une image par point, avec la hauteur et la direction à reprendre sur ta télécommande.</p>
          <p class="dr-t">Dans une application</p><div class="dr-puces"><button data-a="litchi"${c.bloque ? ' disabled' : ''}>Litchi</button><button data-a="kml"${c.bloque ? ' disabled' : ''}>Google Earth</button></div><p class="petit">${c.bloque ? 'Possible quand plus rien n\'est interdit.' : 'Litchi fait voler le drone tout seul d\'un point à l\'autre : après l\'import, règle le cap sur « Custom » et relis chaque point.'}</p>
          <p class="dr-t">Et aussi</p><div class="dr-puces"><button data-a="bilan" aria-pressed="${!!bilan}">Sol photographié</button>${d.s && plan.length === 1 ? B('completer', 'Compléter tout seul') : ''}${plan.length > 2 ? B('ordre', 'Ordre le plus court') : ''}${B('nouveau', 'Nouveau vol')}</div>${bilan ? `<p class="petit">${bilan.txt}</p>` : ''}`; f.scrollTop = haut;
      }
    }

    // ---------- L'heure et la lumière ----------
    const lumiereDite = m => { const x = soleilA(m), a = Math.abs(ecart(x.az, regard().cap)); return x.h < -0.8 ? 'Nuit' : x.h > 65 ? 'Soleil presque au zénith, peu d\'ombres' : `${x.h < 7 ? 'Lumière dorée, ' : 'Soleil '}${a < 45 ? 'en contre-jour' : a < 125 ? 'de côté' : 'dans le dos'}`; };
    const eclaires = () => { const c = heureDuJour(), s = d && d.s, k = s ? s.lon.toFixed(5) + s.lat.toFixed(5) : ''; if (!s || !v || !v.pret) return null; if (c.sujet !== k || c.lieu !== lu) { c.sujet = k; c.lieu = lu; c.vu = c.l.map(x => x.h > 0 && v.ausoleil(s.lon, s.lat, x.az, x.h)); } return c.vu; };
    // L'heure conseillée : le sujet au soleil, une lumière basse et de côté, un vent que le drone supporte.
    function conseil() {
      const c = heureDuJour(), E = eclaires(), cap = regard().cap, t = L().maintenant(F); let mieux = null;
      for (let i = 0; i < c.l.length; i++) { const x = c.l[i]; if (x.h < 3 || (E && !E[i]) || (c.jour === t.jour && x.m < t.minutes)) continue; const n = noteVent(ventAu(x.m)), a = Math.abs(ecart(x.az, cap)), w = Math.exp(-Math.pow((x.h - 17) / 17, 2)) * (0.35 + 0.65 * Math.exp(-Math.pow((a - 95) / 48, 2))) * (n === 'non' ? 0.15 : n === 'avis' ? 0.6 : 1); if (!mieux || w > mieux.w) mieux = { m: x.m, w }; }
      return mieux ? Math.round(mieux.m / 5) * 5 : null;
    }
    function frise() {
      const f = $('.dr-feuille'), k = f.querySelector('.dr-frise'); if (!k) return; const c = heureDuJour(), g = k.getContext('2d'), a = c.a - 15, b = c.b + 15, X = m => (m - a) / (b - a) * k.width, E = eclaires();
      g.clearRect(0, 0, k.width, k.height);
      for (const [i, x] of c.l.entries()) { if (x.m < a || x.m > b) continue; g.fillStyle = x.h < -0.8 ? '#1c2743' : E && !E[i] ? '#56627b' : x.h < 7 ? '#e9a23b' : '#f3dca4'; g.fillRect(X(x.m), 0, X(x.m + 5) - X(x.m) + 1, 46); const n = noteVent(ventAu(x.m)); g.fillStyle = n === 'non' ? '#e0523f' : n === 'avis' ? '#e0a33b' : n === 'bon' ? '#3f9d7a' : '#33415f'; g.fillRect(X(x.m), 52, X(x.m + 5) - X(x.m) + 1, 28); }
      g.fillStyle = 'rgba(10,16,28,.8)'; g.font = '600 21px "Source Sans 3", Arial, sans-serif'; g.fillText('soleil sur le sujet', 14, 31); g.fillText('vent', 14, 73);
      const m = T().minutes, i = borne(Math.round(m / 5), 0, 288), so = soleilA(m); f.querySelector('.dr-jour input').value = m; f.querySelector('.dr-heure b').textContent = hm(m); f.querySelector('.dr-heure span').textContent = lumiereDite(m);
      const con = conseil(), o = ventAu(m); f.querySelector('.dr-dit').innerHTML = `${d.s && so.h > -0.8 ? (E && E[i] ? 'Le sujet est au soleil. ' : 'Le relief met le sujet à l\'ombre. ') : ''}`; const bc = f.querySelector('[data-v="conseil"]'); bc.hidden = con == null; if (con != null) bc.textContent = `Conseillée ${hm(con)}`;
    }
    function lumiere(vite) { const x = soleilA(T().minutes); if (vue === 'heure') Object.assign(L().etat, temps); if (v) v.soleil(x.az, x.h, vite); $('.dr-c[data-v="heure"] small').textContent = hm(T().minutes); juger(); if (vue === 'heure') frise(); if (!vite) apres(true); }

    // ---------- La carte : le départ, le sujet, les points ----------
    const memeLieu = (a, b) => a === b || !!(a && b && Math.abs(a.lon - b.lon) < 1e-7 && Math.abs(a.lat - b.lat) < 1e-7);
    /* Un repère par lieu, qui se glisse toujours, qu'il soit choisi ou non. Le point choisi devient le drone, au bout de son mât ;
       le mât ne prend pas le doigt : il recouvrirait le départ quand le drone est juste au-dessus. */
    function marque(c) {
      if (marques[c]) return marques[c]; const e = document.createElement('div'), n = c[0] === 'p' ? +c.slice(1) : -1; e.className = 'dr-m ' + (n >= 0 ? 'dr-m-point' : 'dr-m-' + c); e.innerHTML = n >= 0 ? `<i class="mat"></i><b>${trait(P.drone, 22)}<em></em><u>${n + 1}</u></b>` : `<b>${trait(P[c], c === 'toi' ? 19 : 22)}</b><small>${c === 'toi' ? 'Départ' : 'Sujet'}</small>`; e.setAttribute('aria-label', n >= 0 ? 'Point ' + (n + 1) : c === 'toi' ? 'Le départ' : 'Le sujet');
      const m = marques[c] = new maplibregl.Marker({ element: e, draggable: true, opacityWhenCovered: n >= 0 ? '1' : '0.8' });
      e.addEventListener('click', x => { x.stopPropagation(); if (choix) { A.reprendre(); return; } if (n >= 0) choisir(n); else { pose = null; A.poser({ dataset: { v: c } }); } });
      m.on('dragstart', () => { choix = false; pose = null; app.sansBulle(); m.avant = copie(); e.classList.add('tenu'); if (n >= 0 && n !== k) { choisirRang(n); rendre(); } });
      m.on('drag', () => { const p = m.getLngLat(); bouger(c, { lon: p.lng, lat: p.lat }, true); }); m.on('dragend', () => { e.classList.remove('tenu'); const g = m.getLngLat(), p = { lon: g.lng, lat: g.lat }, av = m.avant; if (n >= 0 && tropLoin(p)) { revenir(av); dire(`Trop loin du départ : ${loin(metres(av.toi, p))}`); return; } if (c === 'toi' && plan.some(x => metres(x, p) > LOIN)) { toi = av.toi; recommencer(p); return; } bouger(c, p).then(ok => { if (ok && metres(n >= 0 ? av.plan[n] : c === 'toi' ? av.toi : av.plan[av.k].s, p) > 3) dire(n >= 0 ? `Point ${n + 1} déplacé` : c === 'toi' ? 'Départ déplacé' : 'Sujet déplacé', av); }); });
      return m;
    }
    function poserMarque(c, p) { if (!p) { if (marques[c]) { marques[c].remove(); delete marques[c]; } return; } const neuf = !marques[c], m = marque(c), a = neuf ? null : m.getLngLat(); if (!a || Math.abs(a.lng - p.lon) > 1e-9 || Math.abs(a.lat - p.lat) > 1e-9) m.setLngLat([p.lon, p.lat]); if (neuf) m.addTo(app.map); }
    function poserMarques() {
      const l = Object.keys(marques).filter(c => c[0] === 'p' && +c.slice(1) >= plan.length); l.forEach(c => poserMarque(c, null)); poserMarque('toi', toi); poserMarque('sujet', d && d.s);
      plan.forEach((p, i) => { poserMarque('p' + i, p); const e = marques['p' + i].getElement(); e.classList.toggle('choisi', i === k && !choix); e.classList.toggle('non', !!p.non); });
    }
    // Quand le relief de la carte finit d'arriver, le sol remonte sans que la carte annonce un mouvement : on recale les repères.
    function recaler() { for (const c of Object.keys(marques)) { const m = marques[c], e = m.getElement(), ll = m.getLngLat(), p = app.map.project(ll); if (e.classList.contains('tenu')) continue; if (!m.la || Math.hypot(p.x - m.la.x, p.y - m.la.y) > 0.4) { m.la = p; m.setLngLat(ll); } } }
    // La hauteur du drone, vue sur la carte : un mât, dont la longueur suit l'inclinaison et l'éloignement.
    function mat() {
      const m = marques['p' + k], sol = d && solEn(d); if (!m || sol == null || d.z == null) return; const map = app.map, a = 20, b = map.getBearing(), x = az => map.project((q => [q.lon, q.lat])(decaler(d, a, az))).x, h = Math.min(260, Math.abs(x(b + 90) - x(b - 90)) / (2 * a) * (d.z - sol) * Math.sin(map.getPitch() * RAD)), e = m.getElement();
      e.style.setProperty('--h', h.toFixed(1) + 'px'); e.style.setProperty('--cap', (regard().cap - b).toFixed(1) + 'deg');
    }
    let enFiche = false; const VIDE = { type: 'FeatureCollection', features: [] };
    function traits() {
      const f = [], li = (r, c) => f.push({ type: 'Feature', properties: { r }, geometry: { type: 'LineString', coordinates: c } }), C = p => [p.lon, p.lat];
      if (toi && plan.length) {   // l'aller et les étapes en trait plein, le retour en pointillé
        li('plan', [toi, ...plan].map(C)); if (plan.length > 1) li('retour', [C(d === plan[plan.length - 1] ? d : plan[plan.length - 1]), C(toi)]);
        if (!demande() && d.z != null) { const r = regard(), a = Math.atan(cadre().th) / RAD, D = d.s ? borne(metres(d, d.s) * 1.25, 60, 2500) : 400; if (r.nac > -75) f.push({ type: 'Feature', properties: { r: 'champ' }, geometry: { type: 'Polygon', coordinates: [[C(d), ...Array.from({ length: 9 }, (_, i) => C(decaler(d, D, r.cap - a + a * i / 4))), C(d)]] } }); }
      }
      // Sur la fiche imprimée, les repères de la page n'existent pas : on les dessine dans la carte.
      if (enFiche) [toi, ...plan].forEach((p, i) => f.push({ type: 'Feature', properties: { r: 'numero', n: i ? String(i) : 'D' }, geometry: { type: 'Point', coordinates: C(p) } }));
      if (!toi) permises().forEach(i => f.push({ type: 'Feature', properties: { r: 'idee', nom: i.nom, k: opts.idees.indexOf(i), a: i.toi[0] > 55.7 ? 'right' : 'left' }, geometry: { type: 'Point', coordinates: i.toi } }));
      if (recherche && recherche.enCours && !recherche.fixe) { const a = recherche.rayon / 111320, b = a / Math.cos(recherche.centre.lat * RAD), { lon, lat } = recherche.centre; li('carre', [[lon - b, lat - a], [lon + b, lat - a], [lon + b, lat + a], [lon - b, lat + a], [lon - b, lat - a]]); }
      const x = app.map.getSource('drone'); if (x) x.setData({ type: 'FeatureCollection', features: f });
    }
    function couches() {
      const map = app.map; if (map.getSource('drone')) return; const F1 = r => ['==', ['get', 'r'], r];
      map.addSource('drone', { type: 'geojson', data: VIDE });
      map.addLayer({ id: 'drone-champ', type: 'fill', source: 'drone', filter: F1('champ'), paint: { 'fill-color': '#ffd98a', 'fill-opacity': 0.26 } });
      map.addLayer({ id: 'drone-retour', type: 'line', source: 'drone', filter: F1('retour'), paint: { 'line-color': '#ffffff', 'line-width': 1.6, 'line-dasharray': [1.5, 2], 'line-opacity': 0.75 } });
      map.addLayer({ id: 'drone-plan', type: 'line', source: 'drone', filter: F1('plan'), layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 2.6, 'line-opacity': 0.95 } });
      map.addLayer({ id: 'drone-rond', type: 'circle', source: 'drone', filter: F1('numero'), paint: { 'circle-radius': 11, 'circle-color': '#1a2e4a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.8 } });
      map.addLayer({ id: 'drone-num', type: 'symbol', source: 'drone', filter: F1('numero'), layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      map.addLayer({ id: 'drone-carre', type: 'line', source: 'drone', filter: F1('carre'), paint: { 'line-color': '#ffd98a', 'line-width': 2, 'line-dasharray': [3, 2] } });
      map.addLayer({ id: 'drone-idee', type: 'circle', source: 'drone', filter: F1('idee'), paint: { 'circle-radius': 6, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'drone-idee-nom', type: 'symbol', source: 'drone', filter: F1('idee'), layout: { 'text-field': ['get', 'nom'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 13, 'text-anchor': ['get', 'a'], 'text-offset': ['match', ['get', 'a'], 'right', ['literal', [-0.8, 0]], ['literal', [0.8, 0]]], 'text-optional': true }, paint: { 'text-color': '#1a2e4a', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
    }
    const COUCHES = ['drone-num', 'drone-rond', 'drone-idee-nom', 'drone-idee', 'drone-carre', 'drone-plan', 'drone-retour', 'drone-champ', 'drone-zones-coeur', 'drone-zones-bord', 'drone-zones'];
    function poserZones() {
      const map = app.map; if (!Z || !Z.donnees || map.getSource('drone-zones')) return; const non = ['==', ['get', 'h'], 0], lim = ['all', ['>', ['get', 'h'], 0], ['<', ['get', 'h'], LEGAL]], sous = map.getLayer('analyses') ? 'analyses' : undefined;
      map.addSource('drone-zones', { type: 'geojson', data: Z.donnees });
      map.addLayer({ id: 'drone-zones', type: 'fill', source: 'drone-zones', filter: ['<', ['get', 'h'], LEGAL], paint: { 'fill-color': ['case', non, '#d62839', '#f0a13a'], 'fill-opacity': ['case', non, 0.3, 0.16] } }, sous);
      map.addLayer({ id: 'drone-zones-bord', type: 'line', source: 'drone-zones', filter: ['any', non, lim], paint: { 'line-color': ['case', non, '#e23b4b', '#f0a13a'], 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 14, 2], 'line-opacity': 0.9 } }, sous);
      map.addLayer({ id: 'drone-zones-coeur', type: 'line', source: 'drone-zones', filter: ['==', ['get', 'g'], 'coeur'], paint: { 'line-color': '#9fd0ff', 'line-width': 1.4, 'line-dasharray': [3, 2] } }, sous);
    }
    // Là où le relief te cacherait le drone, à son altitude du moment : un voile sombre, recalculé quand on lâche.
    function voile() {
      if (!v || !v.pret || demande() || !d || bilan) return; const n = v.niveaux[0], P2 = 3, w = Math.floor(n.w / P2), h = Math.floor(n.h / P2), g = { w, h, x0: n.merc[0], y0: n.merc[1], x1: n.merc[2], y1: n.merc[3] }, oeil = { lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 };
      app.poser('drone-voile', g, app.peindre(g, k => {
        const i = k % w, j = (k - i) / w, bord = Math.min(i, j, w - 1 - i, h - 1 - j) / 12, [lon, lat] = S.versGeo(g.x0 + (i + 0.5) / w * (g.x1 - g.x0), g.y1 - (j + 0.5) / h * (g.y1 - g.y0)), sol = n.zs[j * P2 * n.w + i * P2], z = borne(d.z, sol + 10, Math.max(sol + 10, d.z));
        return z < sol + 200 + LEGAL * 4 && v.garde(oeil, { lon, lat, z }, 35).garde < 0 ? [14, 20, 40, Math.round(120 * Math.min(1, bord))] : null;
      }), 1);
    }

    // ---------- Régler ----------
    function maj() {
      if (!ouvert) return; poserMarques(); traits(); if (demande() || !d || !v || !v.pret || d.z == null) return;
      if (!bornesZ) caler(); if (!bornesZ) return; const r = regard(), c = cadre(), sol = solEn(d); mat();
      const vert = c.tv > c.th; $('.dr-cadre').classList.toggle('debout', vert); taille(); v.rendre({ lon: d.lon, lat: d.lat, z: d.z, cap: r.cap, nac: r.nac, th: c.th, tv: c.tv });
      const h = d.z - toi.z, H = $('.dr-haut'), f = (d.z - bornesZ[0]) / Math.max(1, bornesZ[1] - bornesZ[0]), sg = x => (x < 0 ? '−' : '+') + Math.abs(Math.round(x));
      H.style.setProperty('--f', f); H.setAttribute('aria-valuenow', Math.round(h)); H.setAttribute('aria-valuemin', Math.round(bornesZ[0] - toi.z)); H.setAttribute('aria-valuemax', Math.round(bornesZ[1] - toi.z)); H.setAttribute('aria-valuetext', `${Math.round(h)} mètres au-dessus du départ, ${Math.round(d.z - sol)} mètres du sol`);
      $('.dr-pouce').textContent = sg(h); $('.dr-max').textContent = sg(bornesZ[1] - toi.z); $('.dr-min').textContent = sg(bornesZ[0] - toi.z); H.classList.toggle('bout', f > 0.995);
      $('.dr-lu').innerHTML = `<b>${sg(h)} m</b> · à ${loin(metres(toi, d))} du départ · ${ROSE[quart(r.cap)]}, ${Math.round(r.cap)}°`;
      const p = d.s && v.projeter(d.s.lon, d.s.lat, zSujet(d)), ci = $('.dr-cible'); ci.hidden = !p || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1; if (p) { ci.style.left = p.x * 100 + '%'; ci.style.top = p.y * 100 + '%'; }
      $('.dr-recentre').hidden = !d.s || !d.ec.tenu; Object.assign(d, { h: +(d.z - sol).toFixed(1), cap: +r.cap.toFixed(1), nac: +r.nac.toFixed(1), diag: diagonale() }); juger();
    }
    function taille() { const w = toile.clientWidth, h = toile.clientHeight, k = Math.min(window.devicePixelRatio || 1, grand ? 2 : 2.5); if (!w) return; const W = Math.round(w * k), H = Math.round(h * k); if (toile.width !== W || toile.height !== H) { toile.width = W; toile.height = H; } }
    /* Quand on lâche : tout se garde, le voile et les vignettes se refont. tout = vrai : l'heure a changé, toutes les images avec. */
    let toutes = false; const apres = tout => { toutes = toutes || !!tout; clearTimeout(tri); tri = setTimeout(() => { if (!ouvert) return; if (d && !demande()) { d.img = ''; vignettes(toutes); toutes = false; } garder(); voile(); if (vue === 'heure') frise(); if (vue === 'plan') feuille(); }, 260); };
    function vignettes(tout) {
      if (!v || !v.photo || !lu) return; let n = 0; for (const p of plan.slice(0, 30)) if ((tout || !p.img) && p.z != null && solEn(p) != null) { const c = cadre(p), r = regard(p), q = c.tv > c.th; p.img = v.image(q ? 90 : 120, q ? 120 : 90, 0.7, { lon: p.lon, lat: p.lat, z: p.z, cap: r.cap, nac: r.nac, th: c.th, tv: c.tv }); Object.assign(p, { cap: r.cap, nac: r.nac, h: p.z - solEn(p), diag: diagonale(p) }); n++; }
      if (n && !demande()) rangee();
    }

    /* Le relief autour du vol. On ne relit que si un lieu approche du bord du premier carré, ou si le carré est devenu bien trop
       grand : bouger un point de quelques pas ne coûte rien. */
    async function lire() {
      if (!v || !toi) return false; const pres = [toi, ...plan, ...plan.map(p => p.s).filter(p => p && metres(toi, p) < 1200)], o = pres.reduce((a, p) => [Math.min(a[0], p.lon), Math.min(a[1], p.lat), Math.max(a[2], p.lon), Math.max(a[3], p.lat)], [999, 999, -999, -999]), c = { lon: (o[0] + o[2]) / 2, lat: (o[1] + o[3]) / 2 }, R = borne(Math.max(...pres.map(p => metres(c, p))) + 260, 520, 3200);
      if (lu && v.pret && pres.every(p => metres(lu.c, p) < lu.R - 130) && lu.R < R * 2.2) { panne = false; return true; }
      const moi = ++tour; attend('Lecture du relief…'); const ok = await v.lieu(app, { centre: [c.lon, c.lat], rayon: R, photo: opts.photo || 'ORTHOIMAGERY.ORTHOPHOTOS' }); if (moi !== tour) return false;
      panne = !ok; if (!ouvert) return false; attend(ok ? (v.muet ? 'Pas d\'image sur cet appareil : les réglages et les contrôles restent justes.' : v.photo ? '' : 'La photo arrive…') : 'Le relief ne répond pas. <button data-a="relire">Réessayer</button>'); if (!ok) return false;
      lu = { c, R }; bornesZ = null; toi.z = solEn(toi); const x = soleilA(T().minutes); v.soleil(x.az, x.h); return true;
    }
    const attend = t => { $('.dr-attend').innerHTML = t; $('.dr-attend').hidden = !t; };
    /* Un repère change de place : le départ, le sujet (tous les points qui le visaient le suivent) ou un point. En cours de geste
       (vite), on reste sur le relief déjà lu. */
    async function bouger(c, p, vite) {
      fermerBilan();
      if (c === 'toi') { toi = { lon: p.lon, lat: p.lat, z: toi ? toi.z : null }; if (v.pret) { const z = solEn(toi); if (z != null) toi.z = z; } }
      else if (c === 'sujet') { const a = d.s; for (const q of plan) if (memeLieu(q.s, a)) q.s = { lon: p.lon, lat: p.lat }; }
      else { d.lon = p.lon; d.lat = p.lat; d.titre = ''; if (v.pret) caler(); }
      if (vite) { maj(); return true; } maj(); const ok = await lire(); if (ok) { if (d) caler(); lireVent(); rendre(); apres(c !== 'p' + k); } else if (panne) rendre(); return ok;
    }

    // ---------- Construire le vol ----------
    // Le départ s'en va trop loin des points : c'est un autre vol. L'ancien se retrouve d'un toucher.
    function recommencer(p) { const av = copie(); passe = av; garde.ecrire(cle + '.avant', av); trouve = recherche = null; commencer(p).then(() => { dire('Nouveau vol ici, tes points étaient trop loin', av); rendre(); }); }
    const neuf = (p, autre) => Object.assign({ z: null, s: null, ec: { cap: 0, nac: 0 }, libre: { cap: tourne(app.map.getBearing()), nac: -12 }, o: regl.objectif, deb: regl.debout, img: '' }, autre || {}, { lon: p.lon, lat: p.lat });
    async function commencer(p) { pose = null; plan = []; choisirRang(-1); vue = ''; reduit = false; prochain = null; await bouger('toi', p); viserCarte(); }
    // Le sujet du premier point : le drone se place tout seul, pour qu'une image paraisse sans rien régler.
    async function premierPoint(p) {
      if (!v.pret && !(await lire())) { rendre(); return; } plan = [neuf(toi, p ? { s: { lon: p.lon, lat: p.lat } } : {})]; choisirRang(0); if (!(await lire())) { plan = []; choisirRang(-1); rendre(); return; }
      if (p) placer('large', true); else { caler(); } rendre(); lireVent(); apres(); viserCarte();
    }
    /* Un point de plus, à la fin du vol : même hauteur, même sujet, même cadrage que celui d'avant. */
    async function ajouter(p) {
      if (tropLoin(p)) { pose = 'point'; refusPose = `C'est à ${loin(metres(toi, p))} du départ : trop loin pour garder le drone en vue. Touche plus près, ou change d'abord le départ.`; rendre(); return; } refusPose = '';
      const av = copie(), m = d; pose = null; app.sansBulle(); plan.push(neuf(p, { z: m.z, s: m.s && { lon: m.s.lon, lat: m.s.lat }, ec: { cap: m.ec.cap, nac: m.ec.nac }, libre: Object.assign({}, m.libre), o: m.o, deb: m.deb })); if (astuce < 1) { astuce = 1; garde.ecrire('cartes.drone.astuce', astuce); }
      choisirRang(plan.length - 1); dire(`Point ${plan.length} ajouté`, av); if (await lire()) { caler(); rendre(); apres(); montrer(); } else rendre();
    }
    function choisir(i) { if (!plan[i]) return; const meme = i === k; pose = null; if (vue === 'plan') vue = ''; if (astuce === 1 && plan.length > 1 && !meme) { astuce = 2; garde.ecrire('cartes.drone.astuce', astuce); } fermerBilan(); choisirRang(i); lire().then(ok => { if (ok) { caler(); rendre(); apres(); } }); rendre(); if (meme) viserCarte(); else montrer(); }
    function supprimer() {
      if (!d) return; trouve = null; const av = copie(), n = k + 1; fermerBilan(); plan.splice(k, 1); choisirRang(Math.min(k, plan.length - 1)); vue = ''; if (!plan.length) { grand = false; app.retirer('drone-voile'); } mot = null; dire(`Point ${n} supprimé`, av); rendre(); if (plan.length) apres(); else garde.ecrire(cle, null);
    }
    function revenir(g) { toi = g.toi; plan = g.plan; choisirRang(g.k); pose = null; choix = false; mot = null; clearTimeout(motT); lire().then(ok => { if (ok && d) caler(); rendre(); if (d) { lireVent(); apres(); } }); rendre(); }
    /* Se placer d'un toucher : sur la ligne entre le départ et le sujet, à une distance et une hauteur qui font l'image. On s'en
       écarte tant que la place est interdite, cachée, ne voit pas le sujet, ou tombe sur la tête du pilote. */
    function placer(genre, muet) {
      const s = d.s, D0 = metres(toi, s), az = azimut(s, toi), zS = v.altitude(s.lon, s.lat); if (!zS) return; const G = { large: [260, 70], plongee: [75, 75], rasant: [85, 0], zenith: [0, 100] }[genre]; let mieux = null;
      for (const da of genre === 'zenith' ? [0] : [0, 25, -25, 50, -50]) for (let i = 0; i <= 8; i++) {
        const D = Math.min(G[0] * (1 + i * 0.35), Math.max(D0 * 1.02, genre === 'large' ? 90 : G[0])), q = decaler(s, D, az + da), a = v.altitude(q.lon, q.lat); if (!a) continue; const pl = plafond(q), dt = metres(toi, q);
        for (const dh of genre === 'rasant' ? [0] : [0, 25, 50]) {
          q.z = genre === 'rasant' ? Math.min(pl, a.dessus + 9) : borne(zS.dessus + G[1] + dh, a.sol + 12, pl); const zo = Z && Z.entre(toi, q), n = (zo && !zo.h ? 4 : 0) + (v.garde({ lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, q, 35).garde < 0 ? 3 : 0) + (v.garde(q, { lon: s.lon, lat: s.lat, z: zS.dessus + 2 }, 10).garde < 0 ? 2 : 0) + dt / 900 + (dt < 55 && genre !== 'zenith' ? (55 - dt) / 40 : 0) + i * 0.08 + Math.abs(da) / 160 + dh / 120; if (!mieux || n < mieux.n) mieux = { lon: q.lon, lat: q.lat, z: q.z, n };
        }
      }
      if (!mieux) return; const av = muet ? null : copie(); Object.assign(d, { titre: '', lon: mieux.lon, lat: mieux.lat, z: mieux.z, ec: { cap: 0, nac: genre === 'large' ? 4 : 0 } }); if (genre === 'zenith') d.libre.cap = azimut(toi, s); bornesZ = null; lire().then(ok => { if (ok) { caler(); rendre(); if (av) dire(`Point ${k + 1} déplacé`, av); apres(); if (!muet) montrer(); } });
    }

    // ---------- Proposer un vol ----------
    /* centre et rayon : le carré où chercher. toi, sujet : ce qui est déjà choisi, s'il y en a. Le résultat remplace le vol en cours,
       et s'annule. Demander « Autre idée » écarte les sujets déjà montrés. */
    async function proposer(o) {
      const av = plan.length ? copie() : null, moi = {}; recherche = Object.assign({ vus: [], fixe: !!o.toi }, o, { enCours: moi }); pose = null; refusPose = ''; trouve = null; vue = ''; mot = null; grand = false; fermerBilan(); rendre(); if (!recherche.fixe) { traits(); const a = recherche.rayon / 111320 * 1.15, b = a / Math.cos(o.centre.lat * RAD); app.map.fitBounds([[o.centre.lon - b, o.centre.lat - a], [o.centre.lon + b, o.centre.lat + a]], { padding: marges(), pitch: 0, bearing: 0, duration: 800 }); }
      const vit = () => ouvert && recherche && recherche.enCours === moi, suivi = t => { const e = $('.dr-suivi'); if (e) e.textContent = t; };
      const finir = t => { recherche.enCours = null; if (o.toi) { recherche = null; dire(t); rendre(); return; } if (av) { revenir(av); dire(t); return; } recherche = null; pose = 'carre'; refusPose = t; rendre(); };
      let R = null; try {
        if (!S.volIdees) await S.charger('drone-idees.js'); if (Z) await Z.charger(); if (!vit()) return;
        const c = o.centre, r = Math.max(520, o.rayon + 260); if (!(lu && v.pret && lu.R >= r * 0.98 && metres(lu.c, c) < 5 && lu.R < r * 1.5)) { ++tour; if (!(await v.lieu(app, { centre: [c.lon, c.lat], rayon: r, photo: opts.photo || 'ORTHOIMAGERY.ORTHOPHOTOS' }))) { if (vit()) finir('Le relief ne répond pas pour l\'instant. Réessaie dans un moment.'); return; } lu = { c, R: r }; } if (!vit()) return;
        if (!chercheur) chercheur = S.volIdees({ app, v, Z, plafond, plancher, fuseau: F, vent: (j, m) => noteVent(ventLe(j, m)) }); const t0 = toi; if (!toi) toi = { lon: c.lon, lat: c.lat, z: null }; lireVent(); if (!o.toi) toi = t0;
        if (o.toi) o.toi.z = solEn(o.toi); suivi('Je compare les sujets et les départs…'); R = await chercheur.chercher(Object.assign({}, o, { vus: recherche.vus, dire: n => suivi('J\'essaie ' + n + '…') }));
        if (vit() && R.refus && !o.toi && o.rayon < 1500 && !recherche.vus.length) { suivi('Rien ici, j\'élargis le carré…'); await new Promise(f => setTimeout(f, 300)); if (vit()) { recherche.enCours = null; return proposer(Object.assign({}, o, { rayon: 1900 })); } }
      } catch (e) { console.error(e); R = { refus: 'La recherche n\'a pas abouti. Réessaie dans un moment.' }; }
      if (!vit()) return; if (R.refus) { finir(R.refus); return; }
      recherche.enCours = null; recherche.vus.push(R.cle); toi = { lon: R.toi.lon, lat: R.toi.lat, z: solEn(R.toi) }; Object.assign(T(), { jour: R.jour, minutes: R.minutes }); course = null;
      plan = R.points.map(p => neuf(p, { z: p.z, s: { lon: R.sujet.lon, lat: R.sujet.lat }, ec: { cap: 0, nac: p.D > 200 ? 4 : 0 }, libre: { cap: azimut(toi, R.sujet), nac: -12 }, titre: p.titre, deb: false, o: 0 })); choisirRang(0);
      const ici = L().maintenant(F).jour === R.jour; trouve = { nom: R.nom || (o.sujet ? 'Vol complété' : ''), seul: !!o.sujet, quand: `${ici ? 'Aujourd\'hui' : 'Demain'} vers ${hm(R.minutes)}${R.sur ? `, départ sur ${R.sur}` : ''}` };
      if (astuce < 2) { astuce = 2; garde.ecrire('cartes.drone.astuce', astuce); } caler(); lumiere(true); rendre(); if (av) dire('Vol remplacé', av); lireVent(); apres(true); viserCarte();
      lire().then(ok => { if (ok && d && ouvert) { caler(); rendre(); apres(true); } });   // le carré était large : on relit plus fin autour du vol retenu
    }

    // La carte montre le vol, dans la place que le bloc lui laisse.
    function marges() {
      const dock = ui.classList.contains('dock'), cv = app.map.getCanvas().getBoundingClientRect(), t = document.querySelector('.pilote.plein .p-tete'); if (document.body.classList.contains('couche') && dock) return { top: 60, bottom: 40, left: 40, right: 80 };
      if (app.bureau && !dock) return app.marges({ top: 110, bottom: 60, left: 60, right: 90 }); const h = (t ? t.getBoundingClientRect().bottom - cv.top : 80) + 50, a = $('.dr-astuce'), b = cv.bottom - Math.min(ui.getBoundingClientRect().top, a.offsetParent && dock ? a.getBoundingClientRect().top : 9999) + 45; return { top: h, bottom: Math.min(b, cv.height - h - 40), left: 46, right: 60 };
    }
    function viserCarte() {
      if (!toi) return; if (!app.relief3d) app.mettre3d(true); const l = [toi, ...plan, ...plan.map(p => p.s)].filter(Boolean), a = 70 / 111320, o = l.reduce((r, p) => [Math.min(r[0], p.lon - a), Math.min(r[1], p.lat - a), Math.max(r[2], p.lon + a), Math.max(r[3], p.lat + a)], [999, 999, -999, -999]);
      // La carte s'incline autant que le relief le permet : une montagne entre l'œil et le vol le cacherait, ou l'on passerait dessous.
      const map = app.map, bearing = map.getBearing(), opt = { padding: marges(), maxZoom: 16.8, bearing }, b = [[o[0], o[1]], [o[2], o[3]]], c = map.cameraForBounds(b, opt); let pitch = 45;
      if (c && v && v.pret) { const ce = maplibregl.LngLat.convert(c.center), p0 = { lon: ce.lng, lat: ce.lat }, a0 = v.altitude(p0.lon, p0.lat), D = 0.5 / Math.tan(map.getVerticalFieldOfView() / 2 * RAD) * map.getCanvas().clientHeight * 40075016.7 * Math.cos(p0.lat * RAD) / (512 * Math.pow(2, c.zoom)); if (a0) for (; pitch > 0; pitch -= 15) { let ok = true; for (let t = 0.12; t <= 1.02; t += 0.06) { const q = decaler(p0, D * t * Math.sin(pitch * RAD), bearing + 180), x = v.altitude(q.lon, q.lat); if (x && x.dessus + 25 > a0.sol + D * t * Math.cos(pitch * RAD)) { ok = false; break; } } if (ok) break; } }
      map.fitBounds(b, Object.assign(opt, { pitch, duration: 900 }));
      // En montagne, le cadrage à plat tombe à côté : une fois arrivé, on recentre sur ce que l'on voit vraiment.
      const moi = ++viserCarte.n, finir = fois => {
        if (!ouvert || moi !== viserCarte.n || map.isMoving()) return; const m = marges(), cv = map.getCanvas(), xy = l.map(p => map.project([p.lon, p.lat])), x0 = Math.min(...xy.map(p => p.x)), x1 = Math.max(...xy.map(p => p.x)), y0 = Math.min(...xy.map(p => p.y)) - 40, y1 = Math.max(...xy.map(p => p.y)) + 25, W = cv.clientWidth - m.left - m.right, H = cv.clientHeight - m.top - m.bottom + 60;
        const dehors = x0 < m.left - 25 || x1 > cv.clientWidth - m.right + 25 || y0 < m.top - 35 || y1 > cv.clientHeight - m.bottom + 35; if (!dehors) return; const f = Math.min(1, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0)), c = map.unproject([(x0 + x1) / 2, (y0 + y1) / 2]);
        map.easeTo({ center: c, zoom: map.getZoom() + Math.log2(f) - (f < 1 ? 0.1 : 0), offset: [(m.left - m.right) / 2, (m.top - m.bottom) / 2], duration: 450 }); if (fois) setTimeout(() => finir(fois - 1), 900);
      }; setTimeout(() => finir(1), 1300); map.once('idle', () => finir(0));
    }
    viserCarte.n = 0; const lacher = () => { viserCarte.n++; };   // la main sur la carte : plus de recadrage
    // Si le point choisi est caché par le bloc ou sorti de l'écran, on recadre ; sinon la carte ne bouge pas.
    function montrer() { if (!d) return; const m = marges(), c = app.map.getCanvas(), p = app.map.project([d.lon, d.lat]); if (p.x < m.left - 20 || p.y < m.top - 20 || p.x > c.clientWidth - 40 || p.y > c.clientHeight - m.bottom + 35) viserCarte(); }

    // ---------- Le vol entier ----------
    /* Le plan tient-il ? Chaque point (zone, hauteur, vue directe) et chaque trajet entre deux points : le drone monte d'abord à la
       verticale, puis vole en ligne droite de l'un à l'autre. */
    function controlerPlan() {
      const l = [], non = (i, t) => l.push({ i, e: 'non', t }), avis = (i, t) => l.push({ i, e: 'avis', t }), zt = Z && Z.en(toi); if (zt && !zt.h) non(-1, `Départ interdit : ${zt.n}`);
      let dist = 0, duree = 0, av = { lon: toi.lon, lat: toi.lat, z: plan[0].z }; duree += Math.abs(plan[0].z - toi.z) / 4;
      plan.forEach((p, i) => {
        const z = Z && Z.en(p), n = i + 1; if (z && !z.h) non(i, `Point ${n}, interdit : ${z.n}`); else if (z && z.h < p.h - 1) non(i, `Point ${n}, trop haut : ${z.h} m au plus ici`);
        const t = Z && Z.entre(av, p), nom = i ? `De ${i} à ${n}` : 'Du départ à 1'; if (t && !t.h && !(z && !z.h) && !(i && Z.en(av) && !Z.en(av).h) && !(!i && zt && !zt.h)) non(-1, `${nom}, le trajet traverse une zone interdite : ${t.n}`);
        const g = metres(av, p) > 30 && v.pret ? v.garde(av, p, 12).garde : 99; if (g < 3) non(-1, `${nom}, le trajet touche le relief : ajoute un point plus haut entre les deux`); else if (g < 10) avis(-1, `${nom}, le trajet passe à ${Math.round(g)} m des obstacles`);
        if (v.pret && v.garde({ lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, p, 35).garde < 0) avis(i, `Point ${n}, drone hors de ta vue`);
        const D = Math.hypot(metres(av, p), p.z - av.z); dist += D; duree += D / 8 + 10; av = p;
      });
      const r = metres(av, toi); dist += r; duree += r / 8 + Math.abs(av.z - toi.z) / 3; return { l, dist, duree, bloque: l.some(x => x.e === 'non') };
    }
    function ordonner() {   // de proche en proche depuis le décollage, puis on démêle les croisements
      const reste = plan.slice(), o = []; let p = toi; while (reste.length) { let k = 0; reste.forEach((x, i) => { if (metres(p, x) < metres(p, reste[k])) k = i; }); p = reste.splice(k, 1)[0]; o.push(p); }
      const long = l => l.reduce((a, x, i) => a + metres(i ? l[i - 1] : toi, x), metres(l[l.length - 1], toi)); let m = true, l = o; while (m) { m = false; for (let i = 0; i < l.length - 1; i++) for (let j = i + 1; j < l.length; j++) { const e = l.slice(0, i).concat(l.slice(i, j + 1).reverse(), l.slice(j + 1)); if (long(e) < long(l) - 0.5) { l = e; m = true; } } } plan = l; k = Math.max(0, plan.indexOf(d));
    }

    /* Le sol photographié : chaque point est projeté sur une même grille de relief ; doré, vu d'un point ; vert, de plusieurs. */
    async function ouvrirBilan() {
      const o = plan.reduce((r, p) => [Math.min(r[0], p.lon), Math.min(r[1], p.lat), Math.max(r[2], p.lon), Math.max(r[3], p.lat)], [999, 999, -999, -999]), R = 1500 / 111320, Rx = R / Math.cos(o[1] * RAD), moi = ++ouvrirBilan.n; app.occupe(true, 'Lecture du relief…');
      let g; try { g = await app.grille([o[0] - Rx, o[1] - R, o[2] + Rx, o[3] + R], 360); } catch (e) { app.occupe(false); dire('Le relief ne répond pas'); return; }
      const n = g.w * g.h, nbv = new Uint8Array(n), z = g.z; for (let k = 0; k < n; k++) if (z[k] !== z[k]) z[k] = 0;
      const lireZ = (x, y) => { const i = x | 0, j = y | 0; return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1e9 : z[j * g.w + i]; };
      for (const [ip, p] of plan.entries()) {
        app.occupe(true, `Point ${ip + 1} sur ${plan.length}…`); await new Promise(r => setTimeout(r, 0)); if (moi !== ouvrirBilan.n || !ouvert) { app.occupe(false); return; }
        const [mx, my] = S.versMerc(p.lon, p.lat), ci = (mx - g.x0) / (g.x1 - g.x0) * g.w, cj = (g.y1 - my) / (g.y1 - g.y0) * g.h, c = cadre(p), sA = Math.sin(p.cap * RAD), cA = Math.cos(p.cap * RAD), sT = Math.sin(p.nac * RAD), cT = Math.cos(p.nac * RAD);
        for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
          const k = j * g.w + i, x = (i + 0.5 - ci) * g.pas, y = (cj - j - 0.5) * g.pas, dz = z[k] - p.z, av = (x * sA + y * cA) * cT + dz * sT; if (av < 2) continue; if (Math.abs((x * cA - y * sA) / av) > c.th || Math.abs((-(x * sA + y * cA) * sT + dz * cT) / av) > c.tv || x * x + y * y > 9e6) continue;
          const N = Math.hypot(i - ci, j - cj); let ok = true; for (let t = 1.5; t < N - 0.5; t += 1) { const f = t / N, h = z[k] + 0.5 + (p.z - z[k] - 0.5) * f; if (lireZ(i + 0.5 + (ci - i - 0.5) * f, j + 0.5 + (cj - j - 0.5) * f) > h + 0.5) { ok = false; break; } } if (ok) nbv[k]++;
        }
      }
      app.occupe(false); let un = 0, pl = 0; for (const x of nbv) { if (x) un++; if (x > 1) pl++; } const aire = m2 => m2 >= 1e6 ? nb((m2 / 1e6).toFixed(1)) + ' km²' : nb((m2 / 1e4).toFixed(m2 > 1e5 ? 0 : 1)) + ' ha', a = g.pas * g.pas;
      bilan = { txt: `En doré sur la carte, le sol que montrent tes images : <b>${aire(un * a)}</b>${pl ? `, dont ${aire(pl * a)} vus plusieurs fois, en vert` : ''}.` }; app.poser('drone-voile', g, app.peindre(g, k => nbv[k] > 1 ? [42, 157, 143, 150] : nbv[k] ? [232, 190, 92, 150] : null), 1); feuille();
    }
    ouvrirBilan.n = 0;
    function fermerBilan() { if (!bilan) return; bilan = null; ouvrirBilan.n++; app.retirer('drone-voile'); apres(); }

    async function fiche() {
      vignettes(true); enFiche = true; traits();
      const map = app.map, c0 = map.getCenter(), avant = { center: [c0.lng, c0.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }, c = controlerPlan(); app.occupe(true, 'Préparation de la fiche…');
      const o = [toi, ...plan].reduce((r, p) => [Math.min(r[0], p.lon), Math.min(r[1], p.lat), Math.max(r[2], p.lon), Math.max(r[3], p.lat)], [999, 999, -999, -999]); map.fitBounds([[o[0] - 0.0012, o[1] - 0.0012], [o[2] + 0.0012, o[3] + 0.0012]], { padding: 40, pitch: 0, bearing: 0, maxZoom: 17, duration: 0 });
      await Promise.race([new Promise(r => map.once('idle', r)), new Promise(r => setTimeout(r, 7000))]); const image = await new Promise(r => { map.once('render', () => { try { r(map.getCanvas().toDataURL('image/jpeg', 0.85)); } catch (e) { r(''); } }); map.triggerRepaint(); }); map.jumpTo(avant); app.occupe(false); enFiche = false; traits();
      let f = document.getElementById('fiche'); if (!f) { f = document.createElement('div'); f.id = 'fiche'; document.body.append(f); }
      f.innerHTML = `<h1>${propre(opts.nom || 'Plan de vol')}</h1><p class="sous">${propre(modele().nom)} · ${plan.length} point${plan.length > 1 ? 's' : ''} · ${loin(c.dist)} de vol, environ ${Math.max(1, Math.round(c.duree / 60))} min · préparé le ${new Date().toLocaleDateString('fr-FR')}</p>${image ? `<img src="${image}" alt="Carte du plan">` : ''}
        <p>Départ : <b>${toi.lat.toFixed(6)}, ${toi.lon.toFixed(6)}</b>, à ${Math.round(toi.z)} m d'altitude. Images calculées pour le ${T().jour.split('-').reverse().join('/')} à ${hm(T().minutes)}. Les hauteurs du tableau sont celles que la télécommande affichera, comptées depuis ce point.</p>
        <table><thead><tr><th>Point</th><th></th><th>Hauteur</th><th>Du sol</th><th>Du départ</th><th>Cap</th><th>Nacelle</th><th>Position</th></tr></thead><tbody>${plan.map((p, i) => `<tr><td>${i + 1}</td><td>${p.img ? `<img src="${p.img}" alt="" style="width:34mm;border:0">` : ''}</td><td><b>${nb(Math.round(p.z - toi.z))} m</b></td><td>${Math.round(p.h)} m</td><td>${loin(metres(toi, p))}</td><td>${Math.round(p.cap)}° ${COURT[quart(p.cap)]}</td><td>${nb(Math.round(p.nac))}°</td><td>${p.lat.toFixed(5)}<br>${p.lon.toFixed(5)}</td></tr>`).join('')}</tbody></table>
        ${c.l.length ? `<p><b>À régler avant de voler</b></p><ul>${c.l.map(x => `<li>${propre(x.t)}</li>`).join('')}</ul>` : ''}<p class="pied">Relief et photo : IGN. Images calculées, sans les nuages. ${Z && Z.donnees ? `Zones : carte officielle des restrictions, ${propre(Z.donnees.edition)}, sans les interdictions temporaires, à relire le jour même sur Géoportail.` : ''}</p>`;
      setTimeout(() => window.print(), 200);
    }

    // ---------- Gestes ----------
    const A = {
      plier() { reduit = !reduit; rendre(); }, vue(b) { const x = b.dataset.v; vue = vue === x ? '' : x; if (reduit && vue) reduit = false; if (grand && (vue === 'plan' || vue === 'voler')) grand = false; $('.dr-feuille').innerHTML = ''; rendre(); },
      astuce() { if (trouve) { trouve = null; conseiller(); return; } astuce = plan.length > 1 ? 2 : 1; garde.ecrire('cartes.drone.astuce', astuce); conseiller(); },
      ici() { app.occupe(true, 'Recherche de ta position…'); navigator.geolocation.getCurrentPosition(p => { app.occupe(false); if (app.active === q && ['toi', 'carre'].includes(demande())) repondre({ lon: p.coords.longitude, lat: p.coords.latitude }); }, () => { app.occupe(true, 'Position refusée ou introuvable'); setTimeout(() => app.occupe(false), 2200); }, { enableHighAccuracy: true, timeout: 12000 }); },
      chercher() { const w = demande(); app.chercherLieu({ invite: w === 'toi' ? 'D\'où décolles-tu ?' : w === 'carre' ? 'Dans quel coin chercher ?' : 'Que veux-tu photographier ?', choisir: r => { if (demande() === w) repondre({ lon: r.ll[0], lat: r.ll[1] }); } }); },
      idee(b) { partirDe(+b.dataset.k); }, sansujet() { premierPoint(null); }, ailleurs() { toi = null; app.retirer('drone-voile'); rendre(); },
      reprendre() { choix = false; pose = null; lireVent(); rendre(); lire().then(ok => { if (!ok) return; caler(); rendre(); apres(true); viserCarte(); }); },
      nouveau() { trouve = recherche = null; if (toi && plan.length) { passe = copie(); garde.ecrire(cle + '.avant', passe); } fermerBilan(); garde.ecrire(cle, null); choix = false; pose = null; toi = null; plan = []; choisirRang(-1); vue = ''; grand = false; mot = null; app.retirer('drone-voile'); rendre(); vueEntiere(); },
      avant() { const g = passe; passe = null; if (g) { revenir(g); setTimeout(viserCarte, 50); } }, annuler() { if (mot && mot.avant) revenir(mot.avant); },
      proposer() { if (toi && !plan.length) { proposer({ centre: { lon: toi.lon, lat: toi.lat }, rayon: 420, toi: Object.assign({}, toi) }); return; } pose = 'carre'; refusPose = ''; rendre(); }, autre() { const o = recherche; if (o) proposer({ centre: o.centre, rayon: o.rayon, toi: o.toi, vus: o.vus }); },
      completer() { const s = d.s; proposer({ centre: { lon: s.lon, lat: s.lat }, rayon: 420, toi: Object.assign({}, toi), sujet: Object.assign({}, s) }); },
      poser(b) { if (b.dataset.v === 'sujet' && !d) return; trouve = null; refusPose = ''; pose = b.dataset.v; vue = ''; rendre(); viserCarte(); }, ajouter() { trouve = null; refusPose = ''; pose = 'point'; vue = ''; grand = false; rendre(); viserCarte(); }, renoncer() { if (recherche && recherche.enCours) { recherche = null; tour++; } pose = null; refusPose = ''; rendre(); }, supprimer, choisir(b) { choisir(+b.dataset.k); },
      recentrer() { d.ec = { cap: 0, nac: 0 }; maj(); apres(); }, relire() { lu = null; app.occupe(true, 'Lecture du relief…'); lire().then(ok => { app.occupe(false); if (ok) { if (d) { caler(); apres(); } lireVent(); viserCarte(); } rendre(); }); },
      grand() { grand = !grand; if (grand) vue = vue === 'heure' ? 'heure' : ''; rendre(); }, objectif(b) { d.o = regl.objectif = +b.dataset.v; garderRegl(); rendre(); apres(); }, debout() { d.deb = regl.debout = !debout(); garderRegl(); rendre(); apres(); }, place(b) { placer(b.dataset.v); },
      heure(b) { if (b.dataset.v === 'maintenant') { Object.assign(T(), L().maintenant(F)); course = null; heureDuJour(); $('.dr-feuille').innerHTML = ''; feuille(); } else { const c = conseil(); if (c != null) T().minutes = c; } lumiere(); },
      ordre() { const av = copie(); ordonner(); vignettes(); garder(); rendre(); dire('Points remis dans l\'ordre le plus court', av); }, bilan() { if (bilan) { fermerBilan(); feuille(); } else ouvrirBilan(); }, fiche, kml() { exporter((opts.cle || 'drone') + '-vol.kml', 'application/vnd.google-earth.kml+xml', kml(toi, plan, opts.nom || 'Plan de vol')); }, litchi() { exporter((opts.cle || 'drone') + '-litchi.csv', 'text/csv', litchi(toi, plan)); }
    };
    // Ce que répond un toucher sur la carte, une recherche ou la position, selon la question posée.
    function repondre(p) {
      const w = demande(), av = pose ? copie() : null; if (w === 'toi' && !pose) { commencer(p); return; } if (w === 'sujet' && !pose) { mot = null; premierPoint(p); return; } if (w === 'point') { ajouter(p); return; } if (w === 'carre') { proposer({ centre: p, rayon: 1000 }); return; } if (w === 'cherche') return;
      if (w === 'toi' && plan.some(x => metres(x, p) > LOIN)) { pose = null; recommencer(p); return; }
      pose = null; if (w === 'sujet' && !d.s) d.s = { lon: p.lon, lat: p.lat }; bouger(w, p).then(ok => { if (ok) { dire(w === 'toi' ? 'Départ déplacé' : 'Sujet changé', av); montrer(); } });
    }
    async function partirDe(i) { const x = opts.idees[i]; await commencer({ lon: x.toi[0], lat: x.toi[1] }); if (toi && v.pret && !plan.length) premierPoint({ lon: x.sujet[0], lat: x.sujet[1] }); }
    function vueEntiere() { if (opts.cadre) app.map.fitBounds(opts.cadre, { padding: marges(), pitch: 0, bearing: 0, duration: 900 }); }
    ui.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !ui.contains(b) || !ouvert) return; e.stopPropagation(); A[b.dataset.a](b); });
    ui.addEventListener('change', e => { if (!e.target.matches('.dr-sel')) return; regl.modele = e.target.value; regl.objectif = 0; plan.forEach(p => { p.o = 0; }); garderRegl(); if (!demande()) { rendre(); apres(true); } });
    // La hauteur : on tire de n'importe où sur la réglette, sans que la valeur saute sous le doigt.
    (function () {
      const H = $('.dr-haut'); let g = null; const fin = () => { if (!g) return; g = null; H.classList.remove('tenu'); apres(); };
      H.addEventListener('pointerdown', e => { if (!bornesZ) return; e.preventDefault(); e.stopPropagation(); H.setPointerCapture(e.pointerId); g = { y: e.clientY, z: d.z, l: $('.dr-piste').clientHeight - 30 }; H.classList.add('tenu'); if (bilan) fermerBilan(); });
      H.addEventListener('pointermove', e => { if (!g) return; d.z = borne(g.z - (e.clientY - g.y) / g.l * (bornesZ[1] - bornesZ[0]), bornesZ[0], bornesZ[1]); maj(); }); H.addEventListener('pointerup', fin); H.addEventListener('pointercancel', fin);
      H.addEventListener('keydown', e => { const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (!k || !bornesZ) return; e.preventDefault(); d.z = borne(d.z + k, bornesZ[0], bornesZ[1]); maj(); apres(); });
      H.addEventListener('wheel', e => { if (!bornesZ) return; e.preventDefault(); d.z = borne(d.z - Math.sign(e.deltaY) * 2, bornesZ[0], bornesZ[1]); maj(); apres(); }, { passive: false });
    })();
    // L'image : glisser tourne l'appareil ; toucher y choisit ce que vise ce point, comme on fait la mise au point.
    (function () {
      let g = null; toile.addEventListener('pointerdown', e => { if (!v || !v.pret || !d) return; e.preventDefault(); toile.setPointerCapture(e.pointerId); const o = d.s ? d.ec : d.libre; g = { x: e.clientX, y: e.clientY, cap: o.cap, nac: o.nac, b: false }; });
      toile.addEventListener('pointermove', e => { if (!g) return; const x = e.clientX - g.x, y = e.clientY - g.y; if (!g.b && Math.hypot(x, y) < 7) return; g.b = true; const c = cadre(), a = 2 * Math.atan(c.th) / RAD / toile.clientWidth, o = d.s ? d.ec : d.libre; o.cap = g.cap - x * a; const n0 = o.nac; o.nac = g.nac + y * a; o.tenu = true; const r = regard(); if (r.nac <= -90 || r.nac >= 30) o.nac = n0; maj(); });
      const fin = e => { if (!g) return; const b = g.b; g = null; if (b) { apres(); return; } if (e.type !== 'pointerup') return; const r = toile.getBoundingClientRect(), p = v.viser((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (p) viserIci(p); }; toile.addEventListener('pointerup', fin); toile.addEventListener('pointercancel', fin);
    })();
    async function viserIci(p) { const av = copie(); d.s = { lon: p.lon, lat: p.lat }; d.ec = { cap: 0, nac: 0 }; maj(); if (await lire()) { caler(); rendre(); dire(`Le point ${k + 1} vise cet endroit`, av); apres(); } }

    // Le bloc vit dans le panneau du thème, ou, en plein écran, au bas de la carte.
    function placerUi(force) {
      if (!ouvert) return; const dock = force || document.body.classList.contains('pleintheme'), corps = q._c; ui.classList.toggle('dock', !!dock);
      if (dock) { if (ui.parentNode !== document.body) document.body.append(ui); } else if (corps && ui.parentNode !== corps) corps.prepend(ui);
    }
    const suivre = () => { if (!ouvert) return; recaler(); if (!demande()) mat(); }, retaille = () => { if (ouvert && !demande()) maj(); };

    const q = {
      theme: opts.theme || 'Drone', libelle: opts.libelle || 'Préparer un vol photo', auTrace: false,
      aide: 'Dis d\'où tu décolles et ce que tu veux photographier : un premier point se place tout seul. « + Point » en ajoute un ; un point se glisse sur la carte, se choisit en touchant son numéro, et « Supprimer » le retire. Tout se garde à mesure. ' +
        'L\'image est calculée sur le relief de l\'IGN habillé de la photo aérienne, dans le cadre exact de l\'appareil choisi, avec le soleil et les ombres de l\'heure. De près, les arbres et les bâtiments y sont en gros volumes. Les nuages n\'y sont pas. ' +
        'La hauteur affichée est celle que donnera la télécommande, comptée depuis le départ ; le réglage s\'arrête à 120 m du point du sol le plus proche, comme le veut la règle, ou plus bas dans les zones qui l\'imposent. Le voile sombre sur la carte montre où le relief te cacherait le drone à cette altitude. Le vent est une prévision Open-Meteo, lue à la hauteur du drone. ' + (opts.zones && opts.zones.aide || ''),
      async ouvrir(a) {
        app = a; ouvert = true; vue = ''; pose = null; mot = null; reduit = grand = false; passe = passe || lisible(garde.lire(cle + '.avant', null)); q._c = app.repondre(q.libelle, ''); if (!S.viseur) await S.charger('viseur.js'); if (app.active !== q) return;
        if (!v) { v = S.viseur.creer(toile); v.surPhoto = i => { if (!ouvert) return; if (!v.muet) attend(i < 0 ? 'La photo ne répond pas : relief seul.' : ''); if (i === 0) apres(true); }; } lu = null; heureUtile(); couches();
        if (!veilleur) veilleur = new MutationObserver(() => placerUi()); veilleur.observe(document.body, { attributes: true, attributeFilter: ['class'] }); app.map.on('render', suivre); app.map.on('dragstart', lacher); window.addEventListener('resize', retaille);
        rendre(); if (Z) Z.charger().then(ok => { if (!ouvert) return; poserZones(); bornesZ = null; rendre(); });
        lumiere(true); if (!toi) { if (app.map.getZoom() < 13) vueEntiere(); return; } if (choix) { viserCarte(); return; } lireVent(); if (await lire()) { if (d) caler(); rendre(); if (d) apres(); viserCarte(); }
      },
      /* Toucher la carte : la réponse à la question posée ; sinon, une bulle dit ce que l'on peut y faire. */
      toucher(a, ll) {
        const p = { lon: ll.lng, lat: ll.lat }, w = demande(); if (w === 'choix') return;
        if (w) { if (w === 'toi' && !pose) { const e = app.map.project(ll), i = app.map.getLayer('drone-idee') && app.map.queryRenderedFeatures([[e.x - 14, e.y - 14], [e.x + 14, e.y + 14]], { layers: ['drone-idee'] })[0]; if (i) { partirDe(+i.properties.k); return; } } repondre(p); return; }
        if (vue) { vue = ''; rendre(); }
        if (tropLoin(p)) { const e = app.bulle(ll, `<small style="margin:0 0 6px">À ${loin(metres(toi, p))} de ton départ, trop loin pour ce vol.</small><span class="puces bpts it-ou"><button class="b-n or">Commencer un vol ici</button><button class="b-v">Viser d'ici, au loin</button></span>`); e.querySelector('.b-n').onclick = x => { x.stopPropagation(); app.sansBulle(); recommencer(p); }; e.querySelector('.b-v').onclick = x => { x.stopPropagation(); app.sansBulle(); viserIci(p); }; return; }
        const n = plan.length + 1, el = app.bulle(ll, `<span class="puces bpts it-ou"><button class="b-a or">Ajouter le point ${n}</button><button class="b-d">Déplacer le point ${k + 1} ici</button><button class="b-v">Viser ici${plan.length > 1 ? `, point ${k + 1}` : ''}</button><button class="b-t">Décoller d'ici</button></span>`), on = (c, f) => { el.querySelector(c).onclick = e => { e.stopPropagation(); app.sansBulle(); f(); }; };
        on('.b-a', () => ajouter(p)); on('.b-d', () => { const av = copie(); bouger('p' + k, p).then(ok => { if (ok) dire(`Point ${k + 1} déplacé`, av); }); }); on('.b-v', () => viserIci(p)); on('.b-t', () => { if (plan.some(x => metres(x, p) > LOIN)) { recommencer(p); return; } const av = copie(); bouger('toi', p).then(ok => { if (ok) dire('Départ déplacé', av); }); });
      },
      plein() { placerUi(true); return { curseur: false, boutons: [] }; },
      fermer() {
        ouvert = false; tour++; recherche = null; trouve = null; ouvrirBilan.n++; bilan = null; clearTimeout(tri); clearTimeout(motT); if (veilleur) veilleur.disconnect(); app.map.off('render', suivre); app.map.off('dragstart', lacher); window.removeEventListener('resize', retaille); document.body.classList.remove('dr-plein');
        for (const c of Object.keys(marques)) { marques[c].remove(); delete marques[c]; } ui.remove(); app.sansBulle(); if (plan.length && !choix) garder(); app.retirer('drone-voile', ...COUCHES, 'drone'); lu = null;
      }
    };
    return q;
  }

  S.drone = { theme, MODELES, champ, zones, litchi, kml };
})();
