/* La neige mesurée, et l'estimation recalée dessus.

   Le bulletin d'avalanche donne une épaisseur par altitude et par versant, à l'échelle d'un massif, une fois par jour. Les
   stations donnent une hauteur exacte, mais en quelques points. On garde la forme du premier et on la décale vers les
   secondes : à chaque station, l'écart entre la mesure et ce que dit le bulletin à son altitude (sur un replat, où les
   stations sont posées) ; en un point quelconque, la moyenne de ces écarts, pesée par la distance (portee, en km) et par
   la différence d'altitude (hauteur, en m). doute est le poids du bulletin lui-même : loin de toute station, l'écart
   s'éteint et le bulletin reste seul.

   Réglages et gain vérifiés en rejouant 39 jours (25/11/2026 - 02/01/2027), en cachant à tour de rôle huit stations
   automatiques (et leurs voisines à moins de 3 km) : erreur moyenne de 32 cm avec le bulletin du Beaufortain partout (ce que
   faisait la carte), 18 cm avec le bulletin du bon massif, 11 cm une fois recalé. Peu de chutes dans la période : pendant celle du
   30/12 au 01/01, l'erreur passe de 34 à 17 cm, et le gain vient du bon massif plus que du recalage.

   Socle.neige.lire(url)                     → { stations, fraiche } ou null ; stations : { nom, alti, ll, cm, veille, date }
   Socle.neige.recaler(stations, estimer)    → ecart(X, Y, z), en cm ; estimer(station) → ce que le bulletin y donne
   Socle.neige.quand(date), deQuand(date)    → « aujourd'hui à 5 h », « hier à 13 h », « le 31 déc. à 7 h » ; « d'hier à 13 h », « du 31 déc. à 7 h » */
(function () {
  const H = 36e5, PORTEE = 10, HAUTEUR = 400, DOUTE = 0.1, OUBLI = 0.97;   // OUBLI : ce qu'une mesure garde de poids par heure de retard sur la plus récente
  const AGE_RECALAGE = 24, AGE_LECTURE = 36;   // heures : retard toléré d'une station sur les autres, puis âge au-delà duquel on ne recale plus rien

  async function lire(url) {
    try {
      const r = await fetch(url + '?' + Math.floor(Date.now() / 6e5)); if (!r.ok) return null;
      const j = await r.json(), stations = (j.stations || []).map(s => Object.assign({}, s, { date: new Date(s.t) })).filter(s => s.cm >= 0 && isFinite(s.date));
      return stations.length ? { stations, fraiche: new Date(Math.max(...stations.map(s => +s.date))) } : null;
    } catch (e) { return null; }
  }

  function recaler(stations, estimer, maintenant) {
    const S = window.Socle, neuve = Math.max(...stations.map(s => +s.date));
    if (!stations.length || (maintenant || Date.now()) - neuve > AGE_LECTURE * H) return null;
    const P = stations.filter(s => neuve - s.date <= AGE_RECALAGE * H).map(s => {
      const e = estimer(s); if (e == null) return null;
      const [x, y] = S.versMerc(s.ll[0], s.ll[1]), k = Math.cos(s.ll[1] * Math.PI / 180) / 1000;   // mètres de Mercator → km au sol
      return { x, y, k, z: s.alti, d: s.cm - e, p: Math.pow(OUBLI, (neuve - s.date) / H) };
    }).filter(Boolean);
    if (!P.length) return null;
    const ecart = (X, Y, z) => {
      let sp = DOUTE, sd = 0;
      for (const s of P) {
        const dz = (z - s.z) / HAUTEUR, v = dz * dz; if (v > 9) continue;
        const dx = (X - s.x) * s.k / PORTEE, dy = (Y - s.y) * s.k / PORTEE, q = v + dx * dx + dy * dy; if (q > 9) continue;
        const p = s.p * Math.exp(-q); sp += p; sd += p * s.d;
      }
      return sd / sp;
    };
    return ecart;
  }

  const jour = d => d.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
  function quand(d) {
    const h = +d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', hour12: false }).slice(0, 2), j = jour(d);
    const nom = j === jour(new Date()) ? 'aujourd\'hui' : j === jour(new Date(Date.now() - 24 * H)) ? 'hier' : 'le ' + d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });
    return `${nom} à ${h} h`;
  }
  // « d'aujourd'hui à 5 h », « d'hier à 13 h », « du 31 déc. à 7 h »
  const deQuand = d => { const q = quand(d); return q.startsWith('le ') ? 'du ' + q.slice(3) : 'd\'' + q; };

  Object.assign(window.Socle = window.Socle || {}, { neige: { lire, recaler, quand, deQuand } });
})();
