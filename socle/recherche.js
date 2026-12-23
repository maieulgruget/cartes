/* La recherche : une seule barre pour les lieux nommés de l'IGN, les adresses de la Base adresse nationale (toutes deux par le
   géocodage de la Géoplateforme), les endroits propres à la carte (ses vues, ses stations, ses ports, ses sorties…) et ses
   thèmes. Chargée au premier usage par le socle, qui garde le champ de saisie.

     const r = Socle.recherche(app, { centre, rayonKm, deps, profil }) → { chercher(texte) → Promise<[résultat]>, debut(), retenir(r) }

   Ce qui passe devant dépend de l'usage :
   - la carte (« profil ») : les sommets, cols et refuges en montagne ; les plages, pointes et îles sur la côte ; les ports et
     les caps en mer ; les bois pour les champignons ;
   - le thème ouvert : un refuge pendant « Refuges », un arrêt pendant « Bus », un port pendant « Ports » ;
   - ce que l'on tape : un numéro ou « rue » fait passer les adresses devant ;
   - la distance au milieu de la vue, et non plus au centre de la carte.
   Le service ne filtre que sur une catégorie à la fois : les catégories prioritaires ont chacune leur demande, et un sommet
   sort même quand dix hameaux portent un nom voisin. */
(function () {
  'use strict';
  const S = window.Socle, G = S.GEOPF + '/geocodage/';
  // Catégories de l'IGN, regroupées comme on en parle : clé → [nom affiché, pictogramme, zoom d'arrivée, catégories].
  const GENRES = {
    station: ['station de ski', 'sommet', 13.2, []], sommet: ['sommet', 'sommet', 14, ['sommet', 'pic', 'montagne', 'volcan', 'crête']], col: ['col', 'col', 14.2, ['col']], refuge: ['refuge', 'maison', 15.5, ['refuge']], lac: ['lac', 'eau', 14, ['lac', 'plan d\'eau', 'retenue', 'retenue-barrage']], glacier: ['glacier', 'sommet', 13.5, ['glacier, névé']],
    cirque: ['cirque', 'sommet', 12.8, ['cirque', 'vallée', 'gorge']], ravine: ['ravine', 'eau', 13.8, ['ravine', 'cours d\'eau', 'écoulement naturel', 'ecoulement naturel']], bois: ['bois, forêt', 'arbre', 13.8, ['bois']], arbre: ['arbre remarquable', 'arbre', 17, ['arbre']],
    plage: ['plage', 'eau', 15, ['plage', 'baignade surveillée', 'dune']], cap: ['pointe, cap', 'cap', 14.6, ['cap', 'isthme']], ile: ['île', 'cap', 14.2, ['ile']], recif: ['rocher, récif', 'cap', 15.2, ['récif', 'rochers', 'banc']], baie: ['baie, anse', 'eau', 13.8, ['baie', 'estuaire', 'lagune']], port: ['port', 'port', 15, ['port', 'gare maritime', 'retenue-bassin portuaire', 'cale']], phare: ['phare', 'phare', 15.5, ['phare', 'feu']],
    gare: ['gare', 'transport', 16, ['gare voyageurs et fret', 'gare voyageurs uniquement', 'gare routière']], arret: ['arrêt', 'transport', 16.5, ['arrêt voyageurs', 'station de tramway']], parking: ['parking', 'transport', 16.5, ['parking']],
    ville: ['commune', 'ville', 13, ['administratif', 'commune']], hameau: ['hameau, lieu-dit', 'ville', 15, ['lieu-dit habité', 'lieu-dit non habité', 'quartier', 'ruines']], camping: ['camping', 'maison', 16, ['camping', 'hébergement de loisirs']]
  };
  const DE = new Map(); for (const k in GENRES) for (const c of GENRES[k][3]) if (!DE.has(c)) DE.set(c, k);
  // Ce qui passe devant, carte par carte (cfg.recherche.profil), du plus attendu au moins attendu.
  const PROFILS = {
    montagne: ['sommet', 'col', 'refuge', 'station', 'lac', 'glacier', 'hameau'], cote: ['plage', 'cap', 'ile', 'recif', 'port', 'baie'], mer: ['port', 'cap', 'ile', 'site', 'baie', 'phare', 'recif'],
    foret: ['bois', 'sommet', 'hameau', 'col', 'parking'], ile: ['sommet', 'cirque', 'col', 'refuge', 'ravine', 'cap'], balade: ['sommet', 'col', 'refuge', 'lac', 'hameau', 'plage'], ciel: ['sommet', 'cap', 'col', 'cirque']
  };
  // Le thème ouvert passe devant la carte.
  const PAR_THEME = {
    Refuges: ['refuge'], 'Stations et cols': ['station', 'col'], 'Épaisseur': ['sommet', 'col'], Gel: ['col', 'sommet'], Avalanche: ['sommet', 'col'], 'Itinéraire': ['parking', 'refuge', 'col', 'sommet'], 'Voir d\'ici': ['sommet', 'cap', 'col'], 'Étoiles': ['cap', 'sommet', 'col'], Champignons: ['bois'], Pluie: ['bois'], 'Forêt': ['bois'], Arbres: ['bois', 'arbre'],
    Bus: ['arret', 'gare'], 'Vélo': ['gare', 'parking'], Passage: ['plage', 'recif', 'ile', 'cap'], Estran: ['plage', 'recif', 'cap'], 'Marée': ['plage', 'cap', 'port'], 'Traversée': ['ile', 'recif', 'plage'], Coquillages: ['plage', 'baie'], 'Algues vertes': ['plage'], 'Sorties oiseaux': ['sortie', 'cap', 'lac'], 'Oiseaux vus': ['cap', 'plage'], Phares: ['phare', 'cap'], Ports: ['port'], Balises: ['phare', 'port'], Route: ['port', 'cap', 'ile'],
    Sites: ['site', 'recif', 'cap'], 'Prévisions': ['ville', 'hameau'], Vent: ['ville', 'cap', 'sommet']
  };
  const VOIE = /\b(rue|avenue|av|bd|boulevard|place|impasse|chemin|allee|route|quai|square|cours|sentier|residence|lotissement|ruelle|venelle|rond point|passage|esplanade|montee|traverse|faubourg|villa|voie|hent|straed)\b/;
  const nu = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
  const VIDES = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'et', 'en', 'a', 'au', 'aux', 'sur', 'sous']);
  const mots = t => { const l = nu(t).split(' ').filter(Boolean), s = l.filter(m => !VIDES.has(m)); return s.length ? s : l; };

  const COMMUNS = new Set('mont pointe pic aiguille dent tete roc col pas cormet lac refuge chalet cabane plage greve anse baie port cap ile ilot rocher phare foret bois piton cirque grand grande petit petite haut haute'.split(' '));
  /* À quel point un nom répond à ce qui est tapé : 4 le nom exact, 3 son début (2,7 après un mot courant : « roselend » pour
     « lac de Roselend »), 2 tous les mots (le dernier peut être
     entamé), moins si des mots manquent ; 0 : rien à voir. */
  function accord(nom, q) {
    const n = nu(nom), t = nu(q); if (!n || !t) return 0; const mn = mots(nom), mt = mots(q); if (mn.join(' ') === mt.join(' ')) return 4; if (n.startsWith(t) || mn.join(' ').startsWith(mt.join(' '))) return 3;
    const propre = mn.slice(mn.findIndex(m => !COMMUNS.has(m))); if (propre.length < mn.length && propre.length && propre.join(' ').startsWith(mt.join(' '))) return 2.7;
    let k = 0; for (const m of mt) if (mn.some(x => x.startsWith(m) || (m.length > 4 && x.length > 4 && x.slice(0, m.length - 1) === m.slice(0, -1)))) k++;
    return k === mt.length ? 2 : k / mt.length >= 0.6 ? 0.8 * k / mt.length : 0;
  }

  S.recherche = function (app, o) {
    const map = app.map, cle = 'cartes.cherches.' + (app.cfg.id || ''), lire = () => { try { return JSON.parse(localStorage.getItem(cle)) || []; } catch (e) { return []; } };
    let tour = 0, coupe = null; const depDe = new Map();
    const json = async (u, signal) => { try { const r = await fetch(u, { signal }); return r.ok ? (await r.json()).features || [] : null; } catch (e) { if (e.name === 'AbortError') throw e; return null; } };
    // Le département regardé : le service rapproche mal les rues sans lui. Donné par la carte, ou lu au milieu de la vue.
    async function departement(c, signal) {
      if (o.deps) return o.deps; if (map.getZoom() < 7) return []; const k = Math.round(c.lng * 5) + '/' + Math.round(c.lat * 5); if (depDe.has(k)) return depDe.get(k);
      const l = await json(`${G}reverse?index=address&limit=1&lon=${c.lng.toFixed(4)}&lat=${c.lat.toFixed(4)}`, signal), d = l && l[0] && (l[0].properties.depcode || String(l[0].properties.citycode || '').slice(0, 2)); if (l) depDe.set(k, d ? [d] : []); return d ? [d] : [];
    }
    const priorites = () => { const t = app.active && PAR_THEME[app.active.theme], p = PROFILS[o.profil] || PROFILS.balade; return { theme: t || [], carte: p }; };
    const zoomDe = g => (GENRES[g] || [0, 0, 14.5])[2];

    async function chercher(texte) {
      const q = String(texte || '').trim().slice(0, 120), moi = ++tour; if (coupe) coupe.abort(); if (nu(q).length < 2) return [];
      coupe = window.AbortController ? new AbortController() : null; const signal = coupe ? coupe.signal : undefined;
      const c = map.getCenter(), t = nu(q), adresse = /^\d+ /.test(t) || VOIE.test(t), pr = priorites(), Q = `&q=${encodeURIComponent(q)}&lon=${c.lng.toFixed(4)}&lat=${c.lat.toFixed(4)}`;
      // Les genres prioritaires demandés à part : ceux du thème, puis ceux de la carte ; quatre au plus, et aucun pour une adresse.
      const apart = adresse ? [] : [...new Set([...pr.theme, ...pr.carte])].map(g => GENRES[g] && GENRES[g][3][0]).filter(Boolean).slice(0, 4).concat(!adresse && (o.profil === 'ile' || o.profil === 'ciel') ? ['pic'] : []);
      const [deps, propres] = await Promise.all([departement(c, signal), locaux()]), dep = deps.length ? '&depcode=' + deps[0] : '';
      const lots = await Promise.all([
        json(`${G}search?index=address&limit=8${Q}`, signal), dep ? json(`${G}search?index=address&limit=8${dep}${Q}`, signal) : [],
        adresse ? [] : json(`${G}search?index=poi&limit=15${Q}`, signal), ...apart.map(k => json(`${G}search?index=poi&limit=6&category=${encodeURIComponent(k)}${Q}`, signal))]);
      if (moi !== tour) return null; if (lots.every(l => l === null) && !propres.length) throw new Error('recherche indisponible');
      const res = [], loin = [];
      const noter = (r, brut) => {
        const a = r.accord != null ? r.accord : accord(r.nom, q); if (!(a > 0)) return;
        r.km = r.ll ? app.distKm(r.ll, [c.lng, c.lat]) : null; const rt = pr.theme.indexOf(r.genre), rc = pr.carte.indexOf(r.genre);
        r.note = a * 1.15 + (rt >= 0 ? 2.4 - 0.3 * rt : 0) + (rc >= 0 ? 1.7 - 0.22 * rc : 0) + (r.genre === 'ville' ? 1.5 : 0) + (r.propre || 0) + (brut || 0) - (r.km == null ? 0 : 0.42 * Math.log2(1 + r.km / 4));
        (r.ll && app.distKm(r.ll, o.centre) > o.rayonKm ? loin : res).push(r);
      };
      for (const f of [].concat(lots[0] || [], lots[1] || [])) {
        const p = f.properties, xy = f.geometry.coordinates, com = p.type === 'municipality';
        if (com) noter({ nom: p.city || p.name, genre: 'ville', ou: p.context ? (p.context.split(',')[1] || '').trim() : '', ll: xy });
        else { const a = accord(adresse ? p.label : p.name, q); if (adresse ? a < 0.8 && p.score < 0.6 : a < 1) continue; noter({ nom: p.name, genre: 'adresse', ou: `${p.postcode || ''} ${p.city || ''}`.trim(), ll: xy, zoom: p.type === 'housenumber' ? 17.4 : 16.3, accord: Math.max(a, 0.5) }, adresse ? 2.6 + 2 * p.score + (p.type === 'housenumber' && /^\d/.test(t) ? 1 : 0) : -1.4); }
      }
      for (const l of lots.slice(2)) for (const f of l || []) {
        const p = f.properties, cat = [].concat(p.category || []), g = cat.map(x => DE.get(x)).find(Boolean) || 'autre'; if (cat.includes('administratif') && !cat.includes('commune') && !cat.includes('arrondissement municipal')) continue;
        noter({ nom: p.toponym || [].concat(p.name)[0], genre: g, dit: g === 'autre' ? cat[0] || 'lieu' : null, ou: g === 'ville' ? '' : [].concat(p.city || '')[0], ll: f.geometry.coordinates }, g === 'autre' ? -0.5 : 0);
      }
      for (const x of propres) noter({ propre: 2, ...x });
      for (const th of app.questions) { const a = Math.max(accord(th.theme || '', q), 0.75 * accord(th.libelle || '', q)); if (a >= 1.4) noter({ nom: th.theme || th.libelle, genre: 'theme', ou: th.theme ? th.libelle : '', accord: a, ouvrir: () => { if (app.active !== th) app.choisir(th); } }, 0.4); }
      // Les doublons (le même lieu sous deux index) : on garde le mieux noté.
      const trier = l => { l.sort((a, b) => b.note - a.note); const out = []; for (const r of l) { const n = nu(r.nom); if (!out.some(v => nu(v.nom) === n && (!r.ll || !v.ll || (r.genre === v.genre && nu(r.ou) === nu(v.ou)) || app.distKm(r.ll, v.ll) < (r.genre === 'ville' || v.genre === 'ville' ? 6 : 0.6)))) out.push(r); } return out; };
      const parGenre = new Map(), pres = trier(res).filter(r => { const n = (parGenre.get(r.genre) || 0) + 1; parGenre.set(r.genre, n); return r.genre !== 'site' || n <= 4; }).slice(0, 10), b = map.getMaxBounds && map.getMaxBounds();
      // Au-delà du rayon de la carte : seulement s'il y a peu à proposer, et ce qui répond vraiment.
      return pres.length >= 4 ? pres : pres.concat(trier(loin).filter(r => (r.accord != null ? r.accord : accord(r.nom, q)) >= 2 && (!b || b.contains(r.ll))).slice(0, 4).map(r => Object.assign(r, { loin: true })));
    }
    // Les endroits de la carte : ses vues, sa maison, et ce qu'elle déclare (app.lieuxPropres.push(() => [{ nom, genre, dit, ou, ll, zoom, ouvrir }])).
    let gardes = null;
    async function locaux() {
      if (!gardes) gardes = Promise.all((app.lieuxPropres || []).map(async f => { try { return await f() || []; } catch (e) { console.warn('Recherche', e); return []; } })).then(l => l.flat());
      const vues = (app.cfg.signets || []).map(s => ({ nom: s.nom, genre: 'vue', ou: s.note || '', ll: s.centre, vue: s })), m = app.cfg.maison ? [{ nom: app.cfg.maison.nom, genre: 'maison', ll: app.cfg.maison.centre, zoom: app.cfg.maison.zoom }] : [];
      return (await gardes).concat(vues, m);
    }
    return {
      chercher, zoomDe, dire: r => r.dit || ({ adresse: 'adresse', theme: 'thème', vue: 'vue de la carte', maison: 'maison' })[r.genre] || (GENRES[r.genre] || ['lieu'])[0], picto: r => r.genre === 'autre' ? 'lieu' : (GENRES[r.genre] || [0, r.genre])[1],
      // Avant de taper : les dernières recherches faites ici, puis les vues de la carte.
      debut: () => ({ recents: lire(), vues: (app.cfg.signets || []).slice(0, 6).map(s => ({ nom: s.nom, genre: 'vue', ou: s.note || '', ll: s.centre, vue: s })) }),
      retenir(r) { if (!r.ll || r.vue) return; const l = [{ nom: r.nom, genre: r.genre, dit: r.dit, ou: r.ou, ll: r.ll, zoom: r.zoom }].concat(lire().filter(x => x.nom !== r.nom || x.ou !== r.ou)).slice(0, 5); try { localStorage.setItem(cle, JSON.stringify(l)); } catch (e) { /* sans mémoire */ } },
      oublier() { try { localStorage.removeItem(cle); } catch (e) { /* sans mémoire */ } }
    };
  };
})();
