/* Proposer un vol : quand on ne sait pas quoi photographier, ni d'où décoller.

     const c = S.volIdees({ app, v, Z, plafond, plancher, vent, fuseau })     v : le viseur (relief lu autour de l'endroit) ; Z : les zones
     await c.chercher({ centre, rayon, toi, sujet, vus, dire })     → { toi, sujet, points, jour, minutes, pourquoi } ou { refus }

   Dans un carré autour de l'endroit touché, on prend les lieux que la BD TOPO nomme et qui font une photo (cascades, pitons, caps,
   cônes volcaniques), à défaut les hauteurs qui ressortent du relief ; les départs possibles sont sur une route ou un chemin public,
   hors zone interdite, à plat. Pour chaque paire, on essaie des places tout autour du sujet et l'on ne garde que celles où le drone a
   le droit d'être, reste en vue depuis le départ et voit le sujet ; on note la lumière à la meilleure heure du jour. La paire la
   mieux notée donne le vol. Ce n'est pas un jugement d'artiste : un point de départ qui tient debout, à reprendre à la main. */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180, LEGAL = 120, PORTEE = 420;
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), tourne = a => ((a % 360) + 360) % 360, ecart = (a, b) => ((a - b + 540) % 360) - 180;
  const metres = (a, b) => S.distKm([a.lon, a.lat], [b.lon, b.lat]) * 1000, azimut = (a, b) => tourne(Math.atan2((b.lon - a.lon) * Math.cos(a.lat * RAD), b.lat - a.lat) / RAD);
  const decaler = (p, d, az) => ({ lon: p.lon + d * Math.sin(az * RAD) / (111320 * Math.cos(p.lat * RAD)), lat: p.lat + d * Math.cos(az * RAD) / 111320 });
  const boite = (c, r) => [c.lon - r / (111320 * Math.cos(c.lat * RAD)), c.lat - r / 111320, c.lon + r / (111320 * Math.cos(c.lat * RAD)), c.lat + r / 111320];
  const majuscule = t => t.replace(/^./, x => x.toUpperCase());

  // Ce qui fait un sujet, et à quel point.
  const SUJETS = {
    detail_hydrographique: { Cascade: 1.15, Baie: 0.6 }, construction_ponctuelle: { Phare: 1 },
    detail_orographique: { Volcan: 1, Cap: 1, Ile: 0.95, Pic: 0.85, Sommet: 0.85, Rochers: 0.85, Gorge: 0.8, Plage: 0.75, Escarpement: 0.75, 'Crête': 0.6, 'Dépression': 0.4 }
  };
  const memo = new Map();
  async function wfs(couche, b, filtre, champs) {
    const k = couche + b.map(v => v.toFixed(4)).join(); if (memo.has(k)) return memo.get(k);
    const p = (async () => { for (let i = 0; ; i++) { const r = await fetch('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=1500&TYPENAMES=BDTOPO_V3:' + couche + '&PROPERTYNAME=' + champs + '&CQL_FILTER=' + encodeURIComponent(`BBOX(geometrie,${b.map(v => v.toFixed(5)).join()},'EPSG:4326')${filtre}`)).catch(() => null); if (r && r.ok) return (await r.json()).features || []; if (i) throw new Error('bdtopo'); await new Promise(f => setTimeout(f, 900)); } })();
    memo.set(k, p); p.catch(() => memo.delete(k)); if (memo.size > 24) memo.delete(memo.keys().next().value); return p;
  }
  const coordonnees = g => { const l = []; (function creuser(c) { if (typeof c[0] === 'number') l.push(c); else c.forEach(creuser); })(g.coordinates); return l; };

  async function sujetsDans(v, c, rayon) {
    const b = boite(c, rayon), l = await Promise.all(Object.entries(SUJETS).map(([couche, n]) => wfs(couche, b, ` AND nature IN (${Object.keys(n).map(x => `'${x}'`).join()})`, 'geometrie,nature,toponyme').then(f => f.map(x => { const q = coordonnees(x.geometry), m = q.reduce((t, p) => [t[0] + p[0] / q.length, t[1] + p[1] / q.length], [0, 0]); return { lon: m[0], lat: m[1], nom: x.properties.toponyme ? majuscule(x.properties.toponyme) : '', genre: x.properties.nature, poids: n[x.properties.nature] - (x.properties.toponyme ? 0 : 0.25) }; }))));
    const s = l.flat().filter(x => x.lon > b[0] && x.lon < b[2] && x.lat > b[1] && x.lat < b[3]);
    // Le relief lui-même : les hauteurs qui dépassent le plus ce qui les entoure, quand rien n'y porte de nom.
    const n = 24, h = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = { lon: b[0] + (i + 0.5) / n * (b[2] - b[0]), lat: b[1] + (j + 0.5) / n * (b[3] - b[1]) }, a = v.altitude(p.lon, p.lat); if (!a || a.sol < 1) continue; let t = 0, m = 0; for (let az = 0; az < 360; az += 45) for (const d of [120, 260]) { const q = decaler(p, d, az), z = v.altitude(q.lon, q.lat); if (z) { t += z.sol; m++; } } h.push(Object.assign(p, { d: a.sol - t / Math.max(1, m), z: a.sol })); }
    h.sort((x, y) => y.d - x.d); let k = 0; for (const p of h) { if (k > 2 || p.d < 18) break; if (s.every(x => metres(x, p) > 220)) { s.push({ lon: p.lon, lat: p.lat, nom: '', genre: 'relief', poids: 0.45 + Math.min(0.2, p.d / 400), z: p.z }); k++; } }
    return s;
  }
  async function departsDans(v, Z, c, rayon) {
    const f = await wfs('troncon_de_route', boite(c, rayon), ` AND nature IN ('Route à 1 chaussée','Route empierrée','Chemin','Sentier') AND position_par_rapport_au_sol='0'`, 'geometrie,nature,acces_vehicule_leger,prive'), l = []; let interdits = 0;
    for (const x of f) {
      const q = x.properties; if (q.prive === true || /ayants droit/.test(q.acces_vehicule_leger || '')) continue; let reste = 20;
      const g = coordonnees(x.geometry); for (let i = 1; i < g.length; i++) { const a = { lon: g[i - 1][0], lat: g[i - 1][1] }, b = { lon: g[i][0], lat: g[i][1] }, L = metres(a, b); while (reste < L) { const p = { lon: a.lon + (b.lon - a.lon) * reste / L, lat: a.lat + (b.lat - a.lat) * reste / L }; reste += 45; if (metres(p, c) > rayon * 1.3) continue; const z = Z && Z.en(p); if (z && !z.h) { interdits++; continue; }
        const h = v.altitude(p.lon, p.lat); if (!h) continue; let pente = 0; for (const az of [0, 90, 180, 270]) { const e = decaler(p, 7, az), y = v.altitude(e.lon, e.lat); if (y) pente = Math.max(pente, Math.abs(y.sol - h.sol) / 7); } if (pente > 0.45) continue;
        l.push(Object.assign(p, { z: h.sol, sur: q.nature === 'Sentier' ? 'un sentier' : q.nature === 'Chemin' ? 'un chemin' : 'une route', peine: q.nature === 'Sentier' ? 0.12 : 0 })); } reste -= L; }
    }
    l.interdits = interdits; return l;
  }

  function chercheur({ app, v, Z, plafond, plancher, vent, fuseau }) {
    // La meilleure heure pour ce sujet : au soleil, une lumière basse, un vent que le drone supporte. Aujourd'hui s'il en reste, sinon demain.
    function heure(s) {
      const L = S.lumiere, ici = L.maintenant(fuseau); let mieux = null;
      for (let j = 0; j < 2; j++) {
        const t = new Date(ici.jour + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + j); const jour = t.toISOString().slice(0, 10);
        for (let m = 300; m < 1200; m += 15) { if (!j && m < ici.minutes + 20) continue; const x = app.soleil(L.instant(fuseau, jour, m), s.lat, s.lon); if (x.hauteur < 3) continue; const n = vent(jour, m), w = (Math.exp(-Math.pow((x.hauteur - 18) / 17, 2)) + 0.12) * (n === 'non' ? 0.1 : n === 'avis' ? 0.65 : 1) * (v.ausoleil(s.lon, s.lat, x.azimut, x.hauteur) ? 1 : 0.25) * (j ? 0.85 : 1); if (!mieux || w > mieux.w) mieux = { jour, m, w, az: x.azimut, h: x.hauteur }; }
      }
      return mieux;
    }
    // Les places possibles autour du sujet, depuis ce départ : tout ce qui n'est pas permis, pas en vue ou ne voit rien est écarté.
    function places(toi, s, so, pasAz) {
      const zS = v.altitude(s.lon, s.lat), oeil = { lon: toi.lon, lat: toi.lat, z: toi.z + 1.7 }, but = { lon: s.lon, lat: s.lat, z: zS.dessus + 2 }, l = [];
      for (const D of [25, 85, 140, 210, 290]) for (let az = 0; az < 360; az += D < 50 ? 90 : pasAz) {
        const q = decaler(s, D, az), a = v.altitude(q.lon, q.lat), dt = metres(toi, q); if (!a || dt > PORTEE) continue; const z = Z && Z.en(q); if (z && !z.h) continue; const t = Z && Z.entre(toi, q); if (t && !t.h) continue;
        let pl = null, bas = 0; for (const H of D < 50 ? [95] : [16, 42, 78]) {
          if (pl == null) { pl = plafond(q); bas = plancher(q); } let alt = Math.max(zS.dessus + H, bas + 5); if (alt > pl) alt = pl; if (alt < bas || (D > 50 && alt < zS.dessus + 5)) continue;
          const p = { lon: q.lon, lat: q.lat, z: alt }; if (l.some(x => x.D === D && x.az === az && Math.abs(x.z - alt) < 6)) continue; if (v.garde(oeil, p, 35).garde < 2 || v.garde(p, but, 10).garde < 0) continue;
          // Pas de versant collé à l'objectif : devant et un peu sur les côtés, le regard porte.
          const cap = azimut(p, s), el = Math.atan2(but.z - alt, Math.max(D, 1)) / RAD; if (D > 50 && [-18, 0, 18].some(x => v.portee(p, cap + x, el - 9) < Math.min(60, D * 0.45))) continue;
          const c = Math.abs(ecart(so.az, cap)); l.push(Object.assign(p, { D, az, H, dt, lum: so.h > 60 ? 0.5 : Math.exp(-Math.pow((c - 95) / 55, 2)) }));
        }
      }
      return l;
    }
    // Quatre images qui ne se répètent pas : l'ensemble, un côté, l'autre, et d'en haut. Puis on vérifie les trajets.
    function composer(toi, s, so, pasAz) {
      const l = places(toi, s, so, pasAz), pts = [], pres = p => -p.dt / 1400 - (p.dt < 25 ? 0.3 : 0), prendre = (titre, garder, note) => { let m = null; for (const p of l) if (garder(p)) { const n = note(p) + pres(p); if (!m || n > m.n) m = { p, n }; } if (m) pts.push(Object.assign({ titre, note: m.n }, m.p)); return m && m.p; };
      const loinDe = (p, q, a) => !q || Math.abs(ecart(p.az, q.az)) >= a, A = prendre('vue d\'ensemble', p => p.D > 200, p => p.lum * 0.7 + (p.H === 42 ? 0.2 : 0)) || prendre('vue d\'ensemble', p => p.D > 130, p => p.lum * 0.7);
      const B = prendre('de près', p => p.D > 50 && p.D < 150 && p.H < 50 && loinDe(p, A, 45), p => p.lum + (p.H === 16 ? 0.15 : 0)); prendre('de côté', p => p.D > 50 && p.D < 220 && loinDe(p, B, 85) && loinDe(p, A, 45), p => p.lum * 0.8); prendre('d\'en haut', p => p.D < 50 || (p.D < 100 && p.H > 70), p => (p.D < 50 ? 0.4 : 0) + p.lum * 0.3);
      // L'ordre le plus court, puis chaque étape : ni zone interdite, ni relief trop près ; sinon on se passe du point.
      const court = r => { const reste = r.slice(), o = []; let p = toi; while (reste.length) { reste.sort((x, y) => metres(p, x) - metres(p, y)); p = reste.shift(); o.push(p); } return o; };
      let r = court(pts); for (let sur = 0; sur < 6; sur++) { let av = null, mal = -1; for (let i = 0; i <= r.length && mal < 0; i++) { const p = r[i] || Object.assign({}, toi, { z: av ? av.z : toi.z }), de = av || (r[0] && { lon: toi.lon, lat: toi.lat, z: r[0].z }); if (!de) break; const t = Z && Z.entre(de, p); if ((t && !t.h) || (metres(de, p) > 30 && v.garde(de, p, 14).garde < 8)) mal = Math.min(i, r.length - 1); av = p; } if (mal < 0) break; r = court(r.filter((_, i) => i !== mal)); }
      return r;
    }

    return {
      async chercher({ centre, rayon, toi, sujet, vus, dire }) {
        let S_, D_; try { [S_, D_] = await Promise.all([sujet ? [Object.assign({ poids: 1, nom: '' }, sujet)] : sujetsDans(v, centre, rayon), toi ? [Object.assign({ peine: 0 }, toi)] : departsDans(v, Z, centre, rayon)]); } catch (e) { return { refus: 'La carte de l\'IGN ne répond pas pour l\'instant. Réessaie dans un moment.' }; }
        if (!D_.length) return { refus: D_.interdits ? 'Toutes les routes et tous les chemins de ce carré sont en zone interdite. Essaie ailleurs : les zones rouges de la carte sont à éviter.' : 'Aucune route ni aucun chemin public ici, donc pas de départ facile. Essaie près d\'une route.' };
        if (S_.filter(s => s.nom).length > 2) S_ = S_.filter(s => s.nom);   // un lieu qui porte un nom vaut mieux qu'une bosse
        const cle = s => s.lon.toFixed(4) + s.lat.toFixed(4), l = S_.filter(s => sujet || !(vus || []).includes(cle(s))).sort((a, b) => b.poids - a.poids).slice(0, 14); let mieux = null, essais = 0;
        for (const s of l) {
          if (dire) dire(s.nom || 'le relief'); await new Promise(f => setTimeout(f, 0)); if (!v.altitude(s.lon, s.lat)) continue;
          // Quelques départs bien répartis, à la distance d'où l'on voit et d'où l'on est vu.
          const d = D_.map(x => ({ x, m: metres(x, s) })).filter(q => toi || (q.m > 45 && q.m < 400)).sort((p, q) => Math.abs(p.m - 150) + p.x.peine * 300 - Math.abs(q.m - 150) - q.x.peine * 300), c = []; for (const q of d) { if (c.length >= 6) break; if (c.every(y => metres(y.x, q.x) > 70)) c.push(q); } if (!c.length) continue; const so = heure(s); if (!so) continue;
          for (const { x } of c) { essais++; const r = composer(x, s, so, 45); if (!r.length) continue; const n = s.poids * 1.1 + r.length * 0.42 + r.reduce((a, p) => a + p.lum, 0) / r.length * 0.5 - r.reduce((a, p) => a + p.dt, 0) / r.length / 900 - x.peine + Math.min(1, so.w) * 0.3; if (!mieux || n > mieux.n) mieux = { n, toi: x, s, so, r }; }
        }
        if (!mieux) return { refus: vus && vus.length ? 'Plus d\'autre idée dans ce carré. Essaie un peu plus loin.' : essais ? 'Rien ne tient ici : le drone y serait en zone interdite, ou caché par le relief. Essaie ailleurs.' : 'Rien à photographier de remarquable près d\'un chemin permis ici. Essaie ailleurs.', fini: !!(vus && vus.length) };
        const fin = composer(mieux.toi, mieux.s, mieux.so, 15), pts = fin.length >= mieux.r.length ? fin : mieux.r, s = mieux.s;
        return { toi: mieux.toi, sujet: { lon: s.lon, lat: s.lat }, nom: s.nom || (sujet ? '' : `Hauteur à ${Math.round((s.z || v.altitude(s.lon, s.lat).sol) / 10) * 10} m`), cle: cle(s), points: pts, jour: mieux.so.jour, minutes: mieux.so.m, sur: mieux.toi.sur };
      }
    };
  }
  S.volIdees = chercheur;
})();
