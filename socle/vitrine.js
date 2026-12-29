/* Les thèmes d'une carte, en images.

   Sans thème ouvert, la carte montre ses thèmes en vignettes au bas de l'écran (une image prise dans la carte, le nom, un mot du
   jour) et, sous le titre, ce qu'il faut savoir maintenant : un chiffre, et un dessin à l'échelle. Toucher une vignette ouvre le
   thème. Les rangées de puces du socle, qui disent la même chose sans image, s'effacent. Sur téléphone, un thème ouvert prend toute
   la place : les vignettes partent, et ses voisins gardent leur image en tête d'écran ; sur ordinateur elles restent.

     Socle.creer({ …, ouverture: 'complete' })      la carte s'ouvre avec son titre, pas en carte libre
     const v = Socle.vitrine(app, { themes: [{ q, image, mot: () => texte }], tete: () => ({ valeur, texte, dessin, dit }) | null, ouvre: q });
     v.maj()                                        relit le chiffre et les mots
     Socle.vitrine.vague(h)                         dessin : une vague de h mètres devant une personne de 1,75 m */
(function () {
  'use strict';
  const S = window.Socle, esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  S.vitrine = function (app, o) {
    const cree = (nom, classe) => { const e = document.createElement(nom); e.className = classe; return e; }, tete = cree('button', 'vt-tete'), rang = cree('nav', 'vt-rang');
    document.body.classList.add('vitrine'); tete.hidden = true; tete.onclick = () => { if (o.ouvre) app.choisir(o.ouvre); };
    const l = o.themes.map(t => { const b = cree('button', 'vt-b'), nom = t.q.theme || t.q.libelle; t.q.image = new URL(t.image, location.href).href; b.innerHTML = `<i style="background-image:url('${esc(t.q.image)}')"></i><b>${esc(nom)}</b><small></small>`; b.title = t.q.libelle; b.onclick = () => app.choisir(app.active === t.q ? null : t.q); rang.append(b); return { ...t, b }; });
    document.body.append(tete, rang);
    // Le chiffre se tient sous le titre, dont la hauteur dépend de la langue et de l'écran.
    const titre = document.querySelector('.titre'); if (titre) new ResizeObserver(() => { const r = titre.getBoundingClientRect(); if (r.height) tete.style.top = Math.round(r.bottom + 8) + 'px'; }).observe(titre);
    const poser = (e, html) => { if (e.innerHTML !== html) e.innerHTML = html; };
    function maj() {
      const h = o.tete && o.tete(); tete.hidden = !h; if (h) { poser(tete, `${h.dessin || ''}<span><b>${esc(h.valeur)}</b><small>${esc(h.texte)}</small></span>`); tete.setAttribute('aria-label', h.dit || h.valeur + ', ' + h.texte); }
      for (const t of l) { const m = t.mot ? t.mot() : ''; poser(t.b.querySelector('small'), esc(m)); t.b.setAttribute('aria-pressed', String(app.active === t.q)); }
    }
    app.auChoix(q => { document.body.classList.toggle('vt-theme', !!q); maj(); }); document.body.classList.toggle('vt-theme', !!app.active); maj();
    return { maj };
  };
  // Tout est à la même échelle : la vague remplit la hauteur, la personne rapetisse d'autant ; sous 2,2 m, c'est la vague qui baisse.
  S.vitrine.vague = h => {
    const e = 40 / Math.max(2.2, h), y = h * e, p = 1.75 * e, c = (a, b) => `${(3 + a * y).toFixed(1)} ${(43 - b * y).toFixed(1)}`, x = 3 + 1.95 * y + 4 + p * .16, r = p * .085;
    return `<svg viewBox="0 0 ${(x + p * .2 + 3).toFixed(0)} 46" height="46" aria-hidden="true"><path d="M${c(0, 0)}C${c(.55, .06)} ${c(.8, .78)} ${c(1.22, 1)}C${c(1.5, 1.04)} ${c(1.76, .9)} ${c(1.8, .62)}C${c(1.64, .8)} ${c(1.42, .72)} ${c(1.36, .5)}C${c(1.32, .24)} ${c(1.5, .05)} ${c(1.95, 0)}Z" fill="#4fb3c6"/><path d="M${c(1.02, .88)}C${c(1.3, 1.06)} ${c(1.76, .98)} ${c(1.8, .62)}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M0 43.6H200" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/>
      <g fill="none" stroke="#e3c477" stroke-linecap="round" stroke-width="${Math.max(1.1, p * .11).toFixed(1)}"><path d="M${x.toFixed(1)} ${(43 - p * .74).toFixed(1)}V${(43 - p * .42).toFixed(1)}M${x.toFixed(1)} ${(43 - p * .42).toFixed(1)}L${(x - p * .1).toFixed(1)} 42.6M${x.toFixed(1)} ${(43 - p * .42).toFixed(1)}L${(x + p * .1).toFixed(1)} 42.6"/></g><circle cx="${x.toFixed(1)}" cy="${(43 - p + r).toFixed(1)}" r="${Math.max(1, r).toFixed(1)}" fill="#e3c477"/></svg>`;
  };
})();
