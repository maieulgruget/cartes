/* L'entrée d'une carte par ce qu'on va faire.

   Une carte qui sert à plusieurs choses (la plage, l'estran, les oiseaux, le vélo…) s'ouvre sur une page courte : une activité
   par bloc, et sous chacune la réponse du jour (« Mer basse à 15 h 07 »). Toucher un bloc mène à la même carte, réglée pour cette
   activité : quatre ou cinq thèmes, ceux qui y servent, et le premier déjà ouvert. « Toute la carte » garde l'ensemble.
   Il n'y a qu'une carte derrière, et qu'un exemplaire de chaque thème : une activité n'est qu'un réglage.

   La page paraît tout de suite, pendant que la carte se charge dessous ; les réponses arrivent quand elles sont prêtes, chacune
   de son côté. Une réponse qui ne vient pas (réseau, service en panne) laisse la phrase d'attente : on peut entrer quand même.

   Dans la carte :
     Socle.creer({ …, entree: { point: [lon, lat], fuseau, apercu, extras, activites: [{ id, nom, picto, attend }], tout: '…' } })
       point : là où l'on lit le temps qu'il fait et les heures du soleil ; extras : autres variables d'Open-Meteo ; tout : la phrase
       sous « Toute la carte ».
     app.entree.regler('plage', { themes: [thème ou nom], dire: async J => ({ texte, note, frise }), ouvrir: app => …, sans: ['vagues'] })
       themes : dans l'ordre ; le premier s'ouvre, sauf si ouvrir dit autre chose ; sans : boutons ronds inutiles ici (arbres, bati, vagues) ;
       J : la journée, commune à toutes les réponses (voir journee) ; frise : { bandes: [[t0, t1, force de 0 à 1]], courbe: [[t, hauteur de 0 à 1]] }.
     app.entree.prete()   une fois tous les thèmes posés.
   Adresses : ?activite=plage ouvre droit dans l'activité ; un lien vers un thème (?theme=…) ne passe pas par l'entrée. */
(function () {
  'use strict';
  const S = window.Socle, ICI = document.currentScript ? document.currentScript.src : location.href;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const trait = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const PICTOS = {
    plage: '<path d="M3.4 11.2C5 6.6 9.6 4 14.2 5.2s7.300 5.600 6.200 10.300z"/><path d="M14.200 5.200c-2.600 1.500-4.400 4.400-5 7.500M14.200 5.200c1.700 2.500 2 5.800 1.100 8.900"/><path d="M12 13.400 9.700 21"/><path d="M4 21h16"/>',
    estran: '<path d="M7.600 3.300c1.900 0 2.900 1.900 2.700 4.300-.1 1.700-.7 2.600-.6 4.200H6.200C6 9.900 5 8.900 5 6.700c0-2 1-3.400 2.600-3.400z"/><path d="M6.300 14h3.300c.1 1.700-.4 2.700-1.700 2.700S6.200 15.600 6.300 14z"/><path d="M16.400 7.300c-1.900 0-2.900 1.900-2.700 4.300.1 1.700.7 2.600.6 4.200h3.500c.2-1.900 1.200-2.900 1.200-5.100 0-2-1-3.400-2.600-3.400z"/><path d="M17.700 18h-3.300c-.1 1.700.4 2.700 1.700 2.700s1.700-1.100 1.600-2.700z"/>',
    oiseaux: '<path d="M4 6.500c1-1.800 3.900-2.100 5.200-.2.900 1.300.6 2.600 1.600 3.700 1.300 1.500 5.700 1.300 9.200 4.200-2.700.5-4.600 2.300-7.600 2.300-3.300 0-5.900-2.300-5.900-5.700 0-1.500.4-2.600-.2-3.300z"/><path d="M4 6.500 1.800 7.600l2.900.7"/><path d="M11 16.500V21M14 16.300V21"/><circle cx="6.900" cy="6.500" r=".5" fill="currentColor"/>',
    velo: '<circle cx="5.600" cy="15.800" r="3.700"/><circle cx="18.400" cy="15.800" r="3.700"/><path d="M5.600 15.800 9.200 9h6.300l2.900 6.800M9.200 9l3.300 6.800H5.600M12.500 15.800 15.500 9l-.9-2.600h2.600M7.700 7h3"/>',
    champignons: '<path d="M3.300 12.200C3.300 7.300 7.200 4 12 4s8.700 3.300 8.700 8.200z"/><path d="M9.600 12.200c.3 2.700 0 4.900-.8 6.900-.3.800.2 1.500 1 1.500h4.400c.8 0 1.300-.7 1-1.500-.8-2-1.100-4.200-.8-6.900"/><path d="M8 8.600h.1M12.300 7.200h.1M15.800 9.400h.1"/>',
    carte: '<path d="M3.500 6.200 9 4l6 2.400 5.500-2.200v13.600L15 20l-6-2.400-5.500 2.200z"/><path d="M9 4v13.600M15 6.400V20"/>',
    ski: '<path d="m4 20.500 13-13"/><path d="m8.500 21.500 12-12"/><path d="M17 7.500c1.300-1.300 1.700-2.500 1.600-3.700M20.500 9.500c1-1 1.500-2 1.500-3"/><path d="M5 4.500v9M3.200 12h3.600"/>',
    station: '<path d="m2.500 7.500 19-4"/><path d="M12 5.500V11"/><path d="M6 11h12l-1.300 8.200c-.1.700-.7 1.300-1.500 1.300H8.800c-.8 0-1.400-.6-1.500-1.300z"/><path d="M6.700 15.500h10.600"/>',
    montagne: '<path d="M2.500 19.500 9 7l3.700 7M10.500 19.500 16 10l5.500 9.500z"/><path d="M2.500 19.500h19"/><path d="m7 11 2 1.300 2-1.300"/>',
    neige: '<path d="M12 2.800v18.400M4 7.400l16 9.200M4 16.600l16-9.200"/><path d="M9.700 4.500 12 6.600l2.300-2.100M9.700 19.500l2.300-2.100 2.300 2.100M4.500 10.600l3-.9-.7-3M19.500 13.400l-3 .9.700 3M4.500 13.400l3 .9-.7 3M19.500 10.600l-3-.9.700-3"/>',
    soleil: '<circle cx="12" cy="12" r="4.200"/><path d="M12 2.500v2.600M12 18.900v2.600M2.500 12h2.600M18.900 12h2.600M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M18.700 5.300l-1.800 1.800M7.100 16.900l-1.800 1.800"/>',
    photo: '<path d="M4 7.500h3.500L9 5h6l1.500 2.500H20c.8 0 1.500.7 1.500 1.500v9c0 .8-.7 1.500-1.500 1.500H4c-.8 0-1.500-.7-1.500-1.500V9c0-.8.7-1.500 1.500-1.500z"/><circle cx="12" cy="13" r="3.600"/>',
    drone: '<path d="M9.500 10h5l1.500 4h-8z"/><path d="M9.500 10.500 5.500 8M14.500 10.500l4-2.500M2.500 7.300h6M15.500 7.300h6M8 14l-2 3.500M16 14l2 3.500"/><circle cx="12" cy="15.500" r="1.500"/>',
    etoiles: '<path d="M19.500 14.600A8 8 0 1 1 9.400 4.500a6.300 6.300 0 0 0 10.100 10.100z"/><path d="m17 3.500.7 1.800 1.800.7-1.800.7-.7 1.800-.7-1.800-1.800-.7 1.800-.7z"/>',
    baleine: '<path d="M2.500 12.500c0 4 3.300 6.500 8 6.500 5 0 8.200-2.800 8.700-7.200 1.300-.2 2.200-1.300 2.300-2.800-1.500-.3-2.600.2-3.300 1.300-.8-1-2-1.400-3.400-.9.300 1.500 1.200 2.400 2.500 2.500-.6 1.400-2 2-3.500 1.800-3-.4-3.800-3.700-7-3.700-2.500 0-4.300 1-4.300 2.500z"/><path d="M7 13h.1M7.500 6.500V4M7.500 6.500C7.500 5 6 4.700 5 5M7.500 6.500C7.500 5 9 4.700 10 5"/>',
    phare: '<path d="M9.700 9.500h4.600l1.500 11.500H8.200z"/><path d="M9.500 9.500v-3L12 4.500l2.500 2v3z"/><path d="M8.300 9.500h7.400M9 15h6"/><path d="M6.500 6.500 3 5.200M6.500 8.300 3 9.600M17.500 6.500 21 5.200M17.500 8.300 21 9.600"/>',
    marche: '<circle cx="13" cy="4.300" r="1.800"/><path d="m8 21 3-6.500-.5-4.500L8 11.500 7 15M10.500 10l2-1.500 2 3 3 1M11 14.500l3 2.500 1 4"/><path d="M18.500 9.500V21"/>',
    reserve: '<path d="M12 3c4.200 3.200 6.500 6.200 6.500 9.800 0 3.900-2.700 6.700-6.500 6.700s-6.500-2.800-6.500-6.700C5.500 9.200 7.800 6.200 12 3z"/><path d="M12 9.500V22M12 14.500l3-2.500M12 17l-3-2.500"/>',
    bus: '<path d="M4.500 6c0-1 .7-1.700 1.700-1.800a50 50 0 0 1 11.600 0c1 .1 1.700.8 1.700 1.800v10.500c0 .8-.7 1.500-1.500 1.500H6c-.8 0-1.500-.7-1.500-1.500z"/><path d="M4.500 12h15M7 18v2M17 18v2M8 15h.1M16 15h.1"/>'
  };

  // Le ciel en deux mots, d'après le code du modèle.
  const ciel = (code, nuages) => code >= 95 ? 'orage' : code >= 85 ? 'averses de neige' : code >= 80 ? 'averses' : code >= 71 && code <= 77 ? 'neige' : code >= 61 ? 'pluie' : code >= 51 ? 'bruine' : code >= 45 ? 'brouillard' : nuages > 85 ? 'couvert' : nuages > 45 ? 'éclaircies' : nuages > 15 ? 'peu nuageux' : 'ciel dégagé';
  const ROSE = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'], cap = d => ROSE[Math.round(d / 45) % 8], elide = (de, mot) => /^[aeiouéèêh]/i.test(mot) ? de.slice(0, -1) + '\'' + mot : de + ' ' + mot;
  const H = 36e5;

  S.entree = function (cfg) {
    const E = cfg.entree, F = E.fuseau || 'Europe/Paris', params = new URLSearchParams(location.search), racine = document.documentElement;
    const heure = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: F }).replace(':', ' h ').replace(/^0(\d)/, '$1');
    const TOUTE = { id: 'toute', nom: 'Toute la carte', picto: 'carte' }, activites = E.activites.map(a => Object.assign({}, a)), parId = id => id === 'toute' ? TOUTE : activites.find(a => a.id === id);
    let app = null, actif = null, dernier = null, faits = 0, tour = 0, vigi = null, pretes; const pret = new Promise(r => { pretes = r; });
    const passe = params.has('theme') || params.has('itin') || params.has('ecran') || (params.has('fond') && !params.has('activite'));   // un lien vers une vue : on y va droit

    // ---------- La page ----------
    const page = document.createElement('section'); page.className = 'entree'; page.setAttribute('aria-label', cfg.titre + ' : choisir une activité'); page.hidden = true;
    page.innerHTML = `<div class="en-haut"${E.apercu ? ` style="--vue:url('${esc(E.apercu)}')"` : ''}><button class="en-cartes" aria-label="Revenir à toutes les cartes">‹ Toutes les cartes</button><button class="en-x" hidden aria-label="Revenir à la carte">×</button><div><h1>${esc(cfg.titre)}</h1><p class="en-jour"></p><p class="en-vigi" hidden></p></div></div>
      <div class="en-liste"><div class="en-axe" aria-hidden="true"></div>${activites.map(a => `<button class="en-b" data-id="${a.id}"><i>${trait(PICTOS[a.picto] || PICTOS.carte)}</i><span><b>${esc(a.nom)}</b><span class="en-dit" aria-live="polite">${esc(a.attend)}</span><span class="en-frise" hidden></span></span></button>`).join('')}
      <button class="en-b en-tout" data-id="toute"><i>${trait(PICTOS.carte)}</i><span><b>Toute la carte</b><span class="en-dit">${esc(E.tout || 'Tous les thèmes')}</span></span></button></div>`;
    document.body.append(page);
    const $ = s => page.querySelector(s), bloc = id => $(`.en-b[data-id="${id}"]`);
    $('.en-jour').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: F });
    $('.en-cartes').onclick = () => { location.href = cfg.racine; };
    const etroit = () => !window.matchMedia('(min-width: 900px) and (min-height: 560px)').matches;
    // Page ouverte sur téléphone, elle couvre tout : ce qui est dessous sort aussi du clavier et de la lecture d'écran.
    function voir(oui) {
      page.hidden = !oui; document.body.classList.toggle('alentree', oui);
      for (const n of document.body.children) if (n !== page && n.tagName !== 'SCRIPT') n.inert = oui && etroit();
      if (oui) { $('.en-x').hidden = !dernier; activites.concat(TOUTE).forEach(a => { bloc(a.id).toggleAttribute('data-ici', !!dernier && a === dernier); }); if (app && faits && Date.now() - faits > 6e5) repondre(); }
    }
    page.addEventListener('click', e => { const b = e.target.closest('.en-b'); if (b) entrer(b.dataset.id); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !page.hidden && dernier) revenir(); });

    // ---------- Aller et venir ----------
    /* Chaque activité est une adresse : le geste « retour » du téléphone ramène à l'entrée, « avant » à l'activité. La marque
       depuis dit que l'entrée est juste derrière ; sans elle (lien direct), revenir en arrière quitterait la carte. */
    const adresse = id => { const u = new URL(location.href); u.search = ''; if (id) u.searchParams.set('activite', id); return u.href; };
    async function entrer(id) {
      const a = parId(id), b = bloc(id); if (!a) return;
      if (!app) { b.classList.add('attend'); await pret; b.classList.remove('attend'); if (page.hidden) return; }
      history.pushState({ activite: id, depuis: true }, '', adresse(id)); voir(false); await activer(a);
    }
    function ouvrir() { if (history.state && history.state.activite && history.state.depuis) history.back(); else { history.replaceState(null, '', adresse()); voir(true); } }
    function revenir() { const a = dernier; if (!a) return; history.pushState({ activite: a.id, depuis: true }, '', adresse(a.id)); voir(false); if (!app.active) app.choisir(null); }   // la carte est restée dessous telle qu'on l'a laissée ; ce qu'elle montre du moment reprend
    $('.en-x').onclick = revenir;
    window.addEventListener('popstate', e => { const a = e.state && parId(e.state.activite); if (!a) { if (!passe || dernier) voir(true); return; } const neuf = a !== actif; voir(false); if (neuf && app) activer(a); });

    // ---------- L'activité en cours ----------
    const puces = document.createElement('div'); puces.className = 'questions activite'; puces.hidden = true;
    function poser(a) {
      actif = a; dernier = a; const avec = a !== TOUTE; document.body.classList.toggle('enactivite', avec); document.body.dataset.sans = avec ? (a.sans || []).join(' ') : ''; puces.hidden = !avec;
      if (avec) { puces.innerHTML = ''; a.liste.forEach(q => { const b = document.createElement('button'); b.textContent = q.theme || q.libelle; b.title = q.libelle; b.setAttribute('aria-pressed', String(app.active === q)); b.onclick = () => app.choisir(app.active === q ? null : q); b._q = q; puces.append(b); }); }
      app.nommer(avec ? a.nom : null);
    }
    async function activer(a) {
      const moi = ++tour; poser(a);
      if (a === TOUTE) { await app.choisir(null); app.libre(!app.bureau); return; }
      app.libre(false);   // le thème prend de lui-même tout l'écran du téléphone ; refermé, il laisse voir les autres thèmes de l'activité
      try { await (a.ouvrir ? a.ouvrir(app) : app.choisir(a.liste[0])); } catch (x) { console.error(x); if (moi === tour && !app.active) app.choisir(a.liste[0]); }
    }

    // ---------- La journée, commune à toutes les réponses ----------
    /* t0, t1 : les bornes des frises (une heure avant le lever, une après le coucher) ; lever, coucher ; demain : le soleil est couché,
       on parle du lendemain ; de : l'instant à partir duquel une proposition a un sens (maintenant, ou le début du jour) ; h : la
       prévision heure par heure, ou null si elle n'a pas pu être lue ; a(t) : la prévision à l'heure t. */
    async function journee() {
      const [lon, lat] = E.point, n = Date.now(), minuit = t => { const d = new Date(t).toLocaleDateString('sv-SE', { timeZone: F }); return S.lumiere ? S.lumiere.instant(F, d, 0).getTime() : new Date(d + 'T00:00').getTime(); };
      const soleil = m => { let lever = null, coucher = null, av = -9; for (let t = m; t < m + 24 * H; t += 3e5) { const h = app.soleil(new Date(t), lat, lon).hauteur; if (av < -.8 && h >= -.8 && lever == null) lever = t; if (av >= -.8 && h < -.8) coucher = t; av = h; } return { lever: lever || m + 8 * H, coucher: coucher || m + 18 * H }; };
      let m = minuit(n), so = soleil(m), demain = false; if (n > so.coucher + 12e5) { demain = true; m = minuit(m + 30 * H); so = soleil(m); }
      const J = { demain, minuit: m, jour: new Date(m + 12 * H).toLocaleDateString('sv-SE', { timeZone: F }), lever: so.lever, coucher: so.coucher, t0: Math.floor((so.lever - H / 2) / H) * H, t1: Math.ceil((so.coucher + H / 2) / H) * H, now: n, de: Math.max(n, so.lever), heure, cap, elide, ciel, h: null };
      const j = await app.meteo(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}${E.altitude ? '&elevation=' + E.altitude : ''}&hourly=temperature_2m,weather_code,precipitation,precipitation_probability,cloud_cover,wind_speed_10m,wind_gusts_10m,wind_direction_10m${E.extras ? ',' + E.extras : ''}&timezone=GMT&forecast_days=3`);
      if (j && j.hourly && j.hourly.time) { const h = j.hourly; J.h = h.time.map((x, k) => { const o = { t: Date.parse(x + ':00Z') }; for (const c in h) if (c !== 'time') o[c] = h[c][k]; return Object.assign(o, { temp: h.temperature_2m[k], code: h.weather_code[k], pluie: h.precipitation[k] || 0, risque: h.precipitation_probability ? h.precipitation_probability[k] || 0 : 0, nuages: h.cloud_cover[k], vent: h.wind_speed_10m[k], rafales: h.wind_gusts_10m[k], dir: h.wind_direction_10m[k] }); }).filter(o => o.temp != null); if (!J.h.length) J.h = null; }
      // Vigilance de Météo-France pour ce jour-là : la couleur (2 jaune, 3 orange, 4 rouge) d'un phénomène (9 : vagues-submersion, 1 : vent, 8 : avalanches), ou 0.
      J.alerte = id => { const r = (vigi || []).find(x => x.quand === (demain ? 'demain' : 'aujourd\'hui')); return r && r.ph[id] || 0; };
      J.a = t => J.h ? J.h.reduce((p, q) => Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p) : null;
      /* Le meilleur créneau d'un jour pour une activité de plein air. noter(o) : de 0 (non) à 1 (parfait) pour chaque heure. On
         part de la meilleure heure, et on garde autour d'elle toutes celles qui la valent à peu près ; deux heures au moins. */
      J.creneau = noter => {
        if (!J.h) return null; const l = J.h.filter(o => o.t >= J.lever - H / 2 && o.t + H <= J.coucher + H / 2).map(o => ({ t: o.t, n: noter(o), o })), v = l.filter(x => x.t + H > J.de + 9e5);
        let mieux = null; for (const part of [.8, .55, 0]) {
          for (let i = 0, seuil = Math.max(.35, part * Math.max(0, ...v.map(x => x.n))); i < v.length; i++) { let k = 0; while (i + k < v.length && v[i + k].n >= seuil) k++; if (k >= 2) { const s = v.slice(i, i + k), n = Math.max(...s.map(x => x.n)) + k * .01; if (!mieux || n > mieux.n) mieux = { n, a: Math.max(s[0].t, J.de), b: s[k - 1].t + H, o: s.map(x => x.o) }; i += k; } }
          if (mieux) break;
        }
        return { mieux, bandes: l.map(x => [x.t, x.t + H, x.n < .35 ? 0 : x.n]), reste: v };
      };
      return J;
    }

    // ---------- Les frises : le même axe des heures pour toutes, du lever au coucher ----------
    function dessiner(id, J, f) {
      const n = bloc(id).querySelector('.en-frise'), L = J.t1 - J.t0, x = t => Math.max(0, Math.min(100, (t - J.t0) / L * 100)); if (!f) { n.hidden = true; return; }
      const nuit = [[J.t0, J.lever], [J.coucher, J.t1]].map(([a, b]) => `<u style="left:${x(a).toFixed(2)}%;width:${(x(b) - x(a)).toFixed(2)}%"></u>`).join('');
      // Les heures qui se suivent se fondent en une seule bande : l'or est plein quand c'est le bon moment, pâle quand c'est possible.
      const l = (f.bandes || []).filter(b => b[2] !== 0 && b[1] > J.t0 && b[0] < J.t1).sort((a, b) => a[0] - b[0]), suites = []; for (const b of l) { const s = suites[suites.length - 1], c = `rgba(194,160,74,${(b[2] == null ? 1 : .22 + .78 * b[2]).toFixed(2)})`; if (s && b[0] - s.b < 6e4 && b[1] - b[0] < 2 * H) { s.b = b[1]; s.pts.push([(b[0] + b[1]) / 2, c]); } else suites.push({ a: b[0], b: b[1], pts: [[(b[0] + b[1]) / 2, c]] }); }
      const bandes = suites.map(s => `<b style="left:${x(s.a).toFixed(2)}%;width:${(x(s.b) - x(s.a)).toFixed(2)}%;background:${s.pts.length > 1 ? `linear-gradient(90deg,${s.pts.map(([t, c]) => `${c} ${((t - s.a) / (s.b - s.a) * 100).toFixed(1)}%`).join(',')})` : s.pts[0][1]}"></b>`).join('');
      const pts = f.courbe ? f.courbe.filter(p => p[0] >= J.t0 && p[0] <= J.t1).map(p => `${x(p[0]).toFixed(2)} ${(20 - 18 * p[1]).toFixed(2)}`) : null;
      n.classList.toggle('mer', !!pts); n.hidden = false;
      n.innerHTML = nuit + (pts && pts.length ? `<svg viewBox="0 0 100 21" preserveAspectRatio="none"><path d="M${x(f.courbe[0][0] < J.t0 ? J.t0 : f.courbe[0][0]).toFixed(2)} 21L${pts.join('L')}L100 21Z" fill="#3f86bd" fill-opacity=".55"/><path d="M${pts.join('L')}" fill="none" stroke="#9fcdea" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>` : '') + bandes + (J.demain || J.now < J.t0 ? '' : `<em style="left:${x(J.now).toFixed(2)}%"></em>`);
    }
    function axe(J) {
      const l = []; for (let t = J.t0; t <= J.t1; t += H) { const h = +new Date(t).toLocaleString('sv-SE', { timeZone: F }).slice(11, 13); if (h % 3 === 0) l.push(`<span style="left:${((t - J.t0) / (J.t1 - J.t0) * 100).toFixed(2)}%">${h} h</span>`); }
      $('.en-axe').innerHTML = l.join('');
    }

    async function repondre() {
      faits = Date.now(); let J; try { J = await journee(); } catch (x) { console.warn('Entrée', x); return; }
      const o = J.a(J.demain ? J.minuit + 14 * H : J.now), quel = new Date(J.minuit + 12 * H).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: F });
      $('.en-jour').textContent = (J.demain ? 'Demain, ' : '') + quel + (o ? ` · ${E.altitude ? `à ${E.altitude.toLocaleString('fr-FR')} m : ` : ''}${Math.round(o.temp)}°, ${ciel(o.code, o.nuages)}, vent ${Math.round(o.vent)} km/h` : '');
      if (activites.some(a => a.frise !== false && a.dire)) axe(J);
      for (const a of activites) if (a.dire) Promise.resolve().then(() => a.dire(J)).then(r => {
        const d = bloc(a.id).querySelector('.en-dit'); if (!r || !r.texte) return;
        a.reponse = r; d.classList.add('la'); d.innerHTML = `${esc(r.texte)}${r.note ? `<small>${esc(r.note)}</small>` : ''}`; dessiner(a.id, J, r.frise);
      }).catch(x => console.warn('Entrée : ' + a.id, x));
    }

    if (!passe && !params.has('activite')) voir(true);
    return {
      page, passe,
      // La carte existe : l'entrée prend sa place dans son interface.
      brancher(a) {
        app = a; const rang = document.querySelector('.bas .questions'); rang.before(puces); if (!page.hidden) voir(true);   // l'interface vient d'être posée : elle passe à son tour sous la page
        app.auChoix(q => {
          [...puces.children].forEach(b => b.setAttribute('aria-pressed', String(b._q === q)));
          // Un thème venu d'ailleurs (la recherche) : on est de nouveau sur toute la carte.
          if (q && actif && actif !== TOUTE && !actif.liste.includes(q)) { poser(TOUTE); history.replaceState(Object.assign({}, history.state, { activite: 'toute' }), '', adresse('toute')); }
        });
      },
      get active() { return actif && actif !== TOUTE ? actif : null; }, get visible() { return !page.hidden; }, get couvre() { return !page.hidden && etroit(); },   // couvre : rien de la carte ne se voit, inutile de l'animer
      picto: () => trait(PICTOS[actif ? actif.picto : 'carte'] || PICTOS.carte),
      voisins: q => actif && actif !== TOUTE && actif.liste.includes(q) ? actif.liste : null,
      // La vigilance météo, que la page couvrirait : sa phrase sous la date, et le détail pour les réponses (J.alerte). Arrivée après elles, elle les fait refaire.
      alerter(html, v) { const neuf = JSON.stringify(v) !== JSON.stringify(vigi); vigi = v; $('.en-vigi').innerHTML = html; $('.en-vigi').hidden = !html; if (neuf && faits) repondre(); },
      ouvrir, regler(id, o) { const a = parId(id); if (a) Object.assign(a, o); },
      prete() {
        for (const a of activites) { a.liste = (a.themes || []).map(t => typeof t === 'string' ? app.questions.find(q => q.theme === t) : t).filter(Boolean); if (a.liste.length < (a.themes || []).length) console.warn('Entrée : thème absent dans ' + a.id, a.themes); }
        pretes(); repondre();
        const a = parId(params.get('activite')); if (a) { history.replaceState({ activite: a.id }, '', location.href); if (params.has('theme')) poser(a); else activer(a); }
        else if (passe) poser(TOUTE), dernier = TOUTE;
      }
    };
  };
  // Une activité s'ouvre sur une vue à elle : un des géosignets de la carte, par son nom.
  S.entree.vue = (app, nom, zoom) => { const v = (app.cfg.signets || []).find(x => x.nom === nom); if (v) app.map.jumpTo({ center: v.centre, zoom: zoom || v.zoom, pitch: v.pitch || 0, bearing: v.bearing || 0 }); };
  S.entree.ciel = ciel; S.entree.cap = cap;
})();
