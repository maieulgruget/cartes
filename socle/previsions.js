/* Prévisions au point touché : trois jours en cases, le jour choisi heure par heure, et le temps qu'il fait maintenant
   dans une bulle. Modèle Open-Meteo, ramené à l'altitude réelle du point (lue sur le relevé de l'IGN).
   Repris du thème « Prévisions » de la carte Tarentaise, pour servir aussi aux cartes de la côte.

   app.question(Socle.previsions.theme({ fuseau, point: [lon, lat] | null, gel: true|false, aide, note }))
   point : où s'ouvre le thème (rien : le centre de la carte) ; gel : l'altitude du 0 °C dans la bande horaire (montagne) ;
   creneaux : chaque jour en cinq créneaux de trois heures plutôt qu'en une case (temps changeant de la côte). */
(function () {
  'use strict';
  const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const PICTO = c => c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌦️' : c <= 86 ? '🌨️' : '⛈️';
  const TEMPS = c => c === 0 ? 'ciel clair' : c <= 2 ? 'peu nuageux' : c === 3 ? 'couvert' : c <= 48 ? 'brouillard' : c <= 57 ? 'bruine' : c <= 67 ? 'pluie' : c <= 77 ? 'neige' : c <= 82 ? 'averses' : c <= 86 ? 'averses de neige' : 'orage';
  const AIDE = 'La bulle sur la carte donne le temps qu\'il fait maintenant au point touché. Le panneau donne trois jours, et le jour choisi heure par heure. Prévisions du modèle Open-Meteo au point touché, ramenées à son altitude réelle : la température est corrigée de l\'écart entre l\'altitude du modèle et celle du terrain. Le vent est celui du modèle à 10 m du sol, à prendre comme un ordre de grandeur.';

  function theme(opts) {
    opts = opts || {};
    const fuseau = opts.fuseau || 'Europe/Paris', gel = !!opts.gel;
    // Prévisions en un point quelconque, à son altitude réelle, avec le nom du lieu le plus proche.
    async function previsA(app, lon, lat) {
      let alt = null, nom = null;
      try { const g = await app.grille([lon - 0.0006, lat - 0.0004, lon + 0.0006, lat + 0.0004], 16); alt = g.z[app.indice(g, lon, lat)]; if (!(alt === alt)) alt = g.zmin; } catch (e) { alt = null; }
      try { const r = await fetch(`${Socle.GEOPF}/geocodage/reverse?index=poi&lon=${lon}&lat=${lat}&limit=5`); const f = (await r.json()).features.find(f => f.properties.distance < 1500 && !/epci|département|région/.test((f.properties.category || []).join())); if (f) nom = f.properties.toponym; } catch (e) { nom = null; }
      const j = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}${alt != null && isFinite(alt) && alt > -50 ? '&elevation=' + Math.max(0, Math.round(alt)) : ''}&timezone=${encodeURIComponent(fuseau)}&forecast_days=3&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,sunshine_duration&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&hourly=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,snowfall${gel ? ',freezing_level_height' : ''}`);
      return j && j.daily ? { d: j.daily, h: j.hourly || null, c: j.current || null, alt, nom } : null;
    }
    const q = {
      plein: () => ({ bloc: ['.jours', '.creneaux', '.detail'] }),
      theme: opts.theme || 'Prévisions', libelle: opts.libelle || 'Quel temps ici ?',
      aide: opts.aide || AIDE + (gel ? ' La bande horaire donne aussi l\'altitude du 0 °C. La neige annoncée est un cumul, sur la journée ou sur l\'heure.' : ''),
      async montrer(app, lon, lat) {
        const map = app.map;
        app.occupe(true, 'Prévisions…'); const p = await previsA(app, lon, lat); app.occupe(false); if (app.active !== q) return;
        const d0 = { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] } };
        if (map.getSource('pointmeteo')) map.getSource('pointmeteo').setData(d0);
        else { map.addSource('pointmeteo', { type: 'geojson', data: d0 }); map.addLayer({ id: 'pointmeteo', type: 'circle', source: 'pointmeteo', paint: { 'circle-radius': 7, 'circle-color': '#b8963e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }); }
        if (!p) { app.repondre(q.libelle, '<p>Les prévisions ne répondent pas pour l\'instant. Réessaie dans un moment.</p>'); return; }
        // Trois jours, en trois cases courtes ; le jour choisi se lit heure par heure dans une bande qui défile.
        const d = p.d, N = Math.min(3, d.time.length), nomJour = i => i === 0 ? 'auj.' : JOURS[new Date(d.time[i] + 'T12:00').getDay()] + ' ' + d.time[i].slice(8);
        const eau = (neige, pluie) => neige > 0.1 ? '<span class="fort">' + (neige < 1 ? neige.toFixed(1).replace('.', ',') : Math.round(neige)) + ' cm</span>' : pluie > 0.1 ? (pluie < 1 ? pluie.toFixed(1).replace('.', ',') : Math.round(pluie)) + ' mm' : '–';
        const jour = i => `<div><b>${nomJour(i)}</b><span class="picto">${PICTO(d.weather_code[i])}</span>${Math.round(d.temperature_2m_min[i])}° / ${Math.round(d.temperature_2m_max[i])}°<br>${eau(d.snowfall_sum[i], d.precipitation_sum[i])}<br>${ROSE[Math.round(d.wind_direction_10m_dominant[i] / 45) % 8]} ${Math.round(d.wind_gusts_10m_max[i])} km/h</div>`;
        /* Créneaux (opts.creneaux) : là où le temps change dans la journée (la Bretagne), un cumul du jour ne dit pas grand-chose.
           Chaque jour devient une ligne de cinq créneaux de trois heures, de 6 h à 21 h : le temps le plus marqué du créneau,
           la température moyenne, la pluie cumulée, les rafales. Les créneaux passés d'aujourd'hui restent vides. */
        const hh0 = p.h, maint = new Date().toLocaleString('sv-SE', { timeZone: fuseau }).slice(0, 13).replace(' ', 'T');
        const CRENEAUX = [6, 9, 12, 15, 18];
        const creneau = (i, h0) => {
          const ks = hh0 ? hh0.time.map((t, k) => t.startsWith(d.time[i]) && +t.slice(11, 13) >= h0 && +t.slice(11, 13) < h0 + 3 ? k : -1).filter(k => k >= 0) : [];
          if (!ks.length || (i === 0 && hh0.time[ks[ks.length - 1]].slice(0, 13) < maint)) return '<div style="opacity:0.3">·</div>';
          const pl = ks.reduce((a, k) => a + (hh0.precipitation[k] || 0), 0), ne = ks.reduce((a, k) => a + (hh0.snowfall[k] || 0), 0), code = Math.max(...ks.map(k => hh0.weather_code[k]));
          const tm = ks.reduce((a, k) => a + hh0.temperature_2m[k], 0) / ks.length, raf = Math.max(...ks.map(k => hh0.wind_gusts_10m[k]));
          return `<div><span style="font-size:16px;line-height:1.2">${PICTO(code)}</span><br>${Math.round(tm)}°<br><span style="${pl >= 0.5 || ne > 0.1 ? 'color:#8fd0ff;font-weight:600' : 'opacity:0.6'}">${eau(ne, pl)}</span><br><small style="opacity:0.75">${Math.round(raf)}</small></div>`;
        };
        const lignes = opts.creneaux ? `<div class="creneaux" style="display:grid;grid-template-columns:44px repeat(5,1fr);gap:3px;font-size:11.5px;text-align:center;margin:6px 0">
            <span></span>${CRENEAUX.map(h => `<span style="color:var(--muted);font-size:10.5px">${h}–${h + 3} h</span>`).join('')}
            ${d.time.slice(0, N).map((t, i) => `<div class="jr" style="align-self:center;text-align:left;font-size:12px"><b style="color:var(--gold)">${nomJour(i)}</b><br><small style="opacity:0.75">${Math.round(d.temperature_2m_min[i])}/${Math.round(d.temperature_2m_max[i])}°</small></div>${CRENEAUX.map(h => creneau(i, h)).join('')}`).join('')}</div>` : '';
        const c = app.repondre(q.libelle, `<p class="etat"><span class="fort">${app.propre(p.nom || 'Point touché')}</span>${p.alt != null && isFinite(p.alt) && p.alt > 1 ? ', ' + Math.round(p.alt) + ' m' : ''}</p>
          ${opts.creneaux ? lignes : `<div class="jours" style="grid-template-columns:repeat(${N},1fr)">${d.time.slice(0, N).map((t, i) => jour(i)).join('')}</div>`}<div class="heures"></div>
          <p class="petit">${opts.creneaux ? 'Par créneau de trois heures : le temps, la température, la pluie (mm) et les rafales (km/h). Touche un jour pour ses heures une à une, ou un autre endroit de la carte.' : `Dans chaque case : température, pluie (mm)${gel ? ' ou neige (cm)' : ''}, direction du vent et rafales (km/h)${gel ? ' ; dans la bande horaire, l\'altitude du 0 °C en plus' : ''}. Touche un jour pour ses heures, ou un autre endroit de la carte.`}${opts.note ? ' ' + opts.note : ''}</p>`);
        // Bulle au point touché : le temps qu'il fait maintenant, en trois valeurs.
        if (p.c) app.bulle({ lng: lon, lat }, `<span style="font-size:17px">${PICTO(p.c.weather_code)}</span> <span class="fort">${Math.round(p.c.temperature_2m)} °C</span> · vent ${ROSE[Math.round(p.c.wind_direction_10m / 45) % 8]} ${Math.round(p.c.wind_speed_10m)} km/h<small>maintenant, ${TEMPS(p.c.weather_code)} · rafales ${Math.round(p.c.wind_gusts_10m)} km/h</small>`);
        const hh = p.h, cases = [...c.querySelectorAll(opts.creneaux ? '.creneaux .jr' : '.jours > div')], bande = c.querySelector('.heures'), maintenant = new Date().toLocaleString('sv-SE', { timeZone: fuseau }).slice(0, 13).replace(' ', 'T');
        const deplier = i => {
          cases.forEach((x, n) => x.setAttribute('aria-pressed', String(n === i)));
          if (!hh) { bande.innerHTML = ''; return; }
          // Aujourd'hui : à partir de l'heure qu'il est. Les autres jours : de 6 h à 21 h d'abord visibles, la nuit reste en défilant.
          const idx = hh.time.map((t, k) => t.startsWith(d.time[i]) && (i > 0 || t.slice(0, 13) >= maintenant) ? k : -1).filter(k => k >= 0);
          bande.innerHTML = idx.map(k => { const h = +hh.time[k].slice(11, 13), iso = gel && hh.freezing_level_height ? hh.freezing_level_height[k] : null;
            return `<div class="${h < 7 || h > 20 ? 'nuit' : ''}" data-h="${h}"><b>${h} h</b><span style="font-size:16px">${PICTO(hh.weather_code[k])}</span><br>${Math.round(hh.temperature_2m[k])}°<br>${eau(hh.snowfall[k], hh.precipitation[k])}<br>${ROSE[Math.round(hh.wind_direction_10m[k] / 45) % 8]} ${Math.round(hh.wind_gusts_10m[k])}${iso != null ? '<br><small>0° ' + Math.round(iso / 50) * 50 + '</small>' : ''}</div>`; }).join('');
          const six = i > 0 ? bande.querySelector('[data-h="6"]') : null; bande.scrollLeft = six ? six.offsetLeft - bande.offsetLeft : 0;
        };
        cases.forEach((x, i) => { x.setAttribute('role', 'button'); x.onclick = () => deplier(i); });
        deplier(0);
      },
      async ouvrir(app) { const c = app.map.getCenter(), pt = opts.point || [c.lng, c.lat]; await q.montrer(app, pt[0], pt[1]); },
      toucher(app, ll) { q.montrer(app, ll.lng, ll.lat); },
      fermer(app) { app.retirer('pointmeteo'); }
    };
    return q;
  }
  window.Socle.previsions = { theme, PICTO, TEMPS };
})();
