/* Une carte en plusieurs langues. À charger avant socle.js.

     const { lang } = Langues.choisir(['fr', 'en', 'pt']);     la langue de la page : ?lang=…, sinon le dernier choix fait sur cet
                                                               appareil, sinon la première des langues du navigateur que la carte
                                                               connaît, sinon l'anglais
     Langues.ajouter({ 'texte du socle': 'à la place' });      pour la seule langue en cours, français compris
     Langues.bouton(app);                                      le bouton qui en change (« FR »), dans la rangée d'outils

   La page porte ses propres textes, dans ses langues. Ceux du socle (menus, boutons, bulles d'aide) sont écrits en français dans
   socle.js, à plus de cent endroits : plutôt que de les y changer un à un, ce fichier remplace, dès qu'il s'affiche, tout texte
   qu'il connaît. Un texte inconnu reste en français : essayer une nouvelle langue, c'est ouvrir chaque panneau et regarder ce qui
   n'a pas suivi. Une carte qui n'appelle pas choisir() reste comme avant, et rien n'est surveillé. */
(function () {
  'use strict';
  const NOMS = { fr: 'Français', en: 'English', pt: 'Português' }, CLE = 'cartes.langue';
  const COMMUN = {
    // français : [anglais, portugais du Portugal]
    'Thèmes': ['Themes', 'Temas'], 'Thème': ['Theme', 'Tema'], 'Légende': ['Legend', 'Legenda'], 'Calque': ['Layer', 'Camada'], '⤢ Plein écran': ['⤢ Full screen', '⤢ Ecrã inteiro'], 'Fermer': ['Close', 'Fechar'], 'Retour': ['Back', 'Voltar'], 'Rouvrir': ['Reopen', 'Reabrir'],
    'Calcul…': ['Computing…', 'A calcular…'], 'Calcul des vagues…': ['Computing the waves…', 'A calcular as ondas…'], 'Toute la carte': ['The whole map', 'O mapa todo'], 'Sur cette vue': ['On this view', 'Nesta vista'], '· menu ▾': ['· menu ▾', '· menu ▾'],
    'Carte libre : appui long, ou ☰, pour retrouver les boutons': ['Map only: long press, or ☰, to bring the buttons back', 'Só o mapa: toque longo, ou ☰, para voltar a ver os botões'], 'Carte seule : touche Échap, ou ☰, pour retrouver les boutons': ['Map only: Esc, or ☰, to bring the buttons back', 'Só o mapa: tecla Esc, ou ☰, para voltar a ver os botões'],
    'Thème suivant': ['Next theme', 'Tema seguinte'], 'Tourner': ['Rotate', 'Rodar'], 'Quitter': ['Exit', 'Sair'],
    'Revenir à toutes les cartes': ['Back to all maps', 'Voltar a todos os mapas'], 'Toutes les cartes': ['All maps', 'Todos os mapas'], 'Menu : recherche, vues gardées, réglages, sources': ['Menu: saved views, settings, sources', 'Menu: vistas guardadas, definições, fontes'],
    'Choisir le fond de carte': ['Choose the base map', 'Escolher o mapa de base'], 'Fond de carte': ['Base map', 'Mapa de base'], 'Photo': ['Photo', 'Fotografia'], 'Plan HD': ['Map', 'Mapa'], 'photographie aérienne, la plus fine disponible de près': ['aerial photograph', 'fotografia aérea'],
    'Relief en 3D': ['3D relief', 'Relevo em 3D'], 'Boussole : la pointe rouge montre le nord. Toucher pour remettre le nord en haut': ['Compass: the red tip points north. Touch to put north at the top', 'Bússola: a ponta vermelha indica o norte. Toque para pôr o norte em cima'], 'Nord en haut': ['North up', 'Norte em cima'],
    'Aller à ma position': ['Go to my location', 'Ir para a minha posição'], 'Ma position': ['My location', 'A minha posição'], 'Recherche de ta position…': ['Finding your location…', 'A procurar a sua posição…'], 'Position indisponible sur cet appareil': ['Location not available on this device', 'Posição indisponível neste aparelho'], 'Position refusée ou introuvable': ['Location denied or not found', 'Posição recusada ou não encontrada'],
    'Revenir à la vue précédente': ['Back to the previous view', 'Voltar à vista anterior'], 'Vue précédente': ['Previous view', 'Vista anterior'], 'Affichage grand écran : la carte, son titre et la réponse du thème, rien d\'autre': ['Large display: the map, its title and the answer, nothing else', 'Ecrã grande: o mapa, o título e a resposta, mais nada'], 'Grand écran (touche F)': ['Large display (F key)', 'Ecrã grande (tecla F)'],
    'Ouvrir les thèmes et les boutons de la carte': ['Open the themes and buttons of the map', 'Abrir os temas e os botões do mapa'], 'Réduire ou ouvrir le panneau': ['Collapse or open the panel', 'Reduzir ou abrir o painel'], 'Comprendre ce thème': ['Understand this theme', 'Compreender este tema'], 'Fermer le thème': ['Close the theme', 'Fechar o tema'], 'Ouvrir le panneau du thème': ['Open the theme panel', 'Abrir o painel do tema'],
    'Fermer ce bloc pour rendre la place à la carte': ['Close this block to give the map more room', 'Fechar este bloco para dar espaço ao mapa'], 'Rouvrir le bloc': ['Reopen the block', 'Reabrir o bloco'], 'Calque affiché : toucher pour le masquer': ['Layer shown: touch to hide it', 'Camada visível: toque para a esconder'], 'Calque masqué : toucher pour l\'afficher': ['Layer hidden: touch to show it', 'Camada escondida: toque para a mostrar'], 'Afficher ou masquer le calque du thème, pour voir le fond dessous': ['Show or hide the theme layer, to see the map underneath', 'Mostrar ou esconder a camada do tema, para ver o mapa por baixo'],
    'Mes vues': ['My views', 'As minhas vistas'], 'Nom de la vue affichée': ['Name of the current view', 'Nome da vista atual'], 'Garder': ['Save', 'Guardar'], 'Vues proposées par la carte': ['Views suggested by the map', 'Vistas propostas pelo mapa'], 'Aucune vue gardée. Cadre la carte comme tu veux la retrouver, donne-lui un nom, puis « Garder ».': ['No saved view yet. Frame the map the way you want to find it again, give it a name, then “Save”.', 'Ainda não há vistas guardadas. Enquadre o mapa como o quer reencontrar, dê-lhe um nome e depois «Guardar».'],
    'Affichage': ['Display', 'Visualização'], 'Carte seule': ['Map only', 'Só o mapa'], 'Grand écran': ['Large display', 'Ecrã grande'], 'Relief accentué × 1,8': ['Stronger relief × 1.8', 'Relevo acentuado × 1,8'], 'Sur un autre appareil': ['On another device', 'Noutro aparelho'], 'Partager cette vue': ['Share this view', 'Partilhar esta vista'], 'Envoyer cette vue au téléphone': ['Send this view to your phone', 'Enviar esta vista para o telemóvel'],
    'Comprendre la carte': ['Understand the map', 'Compreender o mapa'], 'Ce que calcule chaque thème, ses limites, les sources': ['What each theme computes, its limits, the sources', 'O que cada tema calcula, os seus limites, as fontes'], 'Sources et limites': ['Sources and limits', 'Fontes e limites'], 'Autres cartes': ['Other maps (in French)', 'Outros mapas (em francês)'],
    'Cette vue sur le téléphone': ['This view on your phone', 'Esta vista no telemóvel'], 'Copier': ['Copy', 'Copiar'], 'Copié': ['Copied', 'Copiado'], 'Le code ne se dessine pas pour l\'instant : copie le lien.': ['The code cannot be drawn right now: copy the link.', 'O código não se desenha de momento: copie a ligação.'],
    'À la souris et au clavier': ['With mouse and keyboard', 'Com o rato e o teclado'], 'Glisser déplace la carte, la molette zoome. Clic droit (ou Ctrl) en glissant : incliner et tourner. Flèches, + et − : déplacer et zoomer.': ['Drag to move the map, scroll to zoom. Right-click (or Ctrl) and drag: tilt and rotate. Arrows, + and −: move and zoom.', 'Arrastar move o mapa, a roda faz zoom. Botão direito (ou Ctrl) e arrastar: inclinar e rodar. Setas, + e −: mover e fazer zoom.'], 'chercher un lieu ·': ['search ·', 'procurar ·'], 'carte seule ·': ['map only ·', 'só o mapa ·'], 'grand écran (puis': ['large display (then', 'ecrã grande (depois'], 'thème suivant,': ['next theme,', 'tema seguinte,'], 'rotation lente) ·': ['slow rotation) ·', 'rotação lenta) ·'], 'Échap': ['Esc', 'Esc'], 'referme.': ['closes.', 'fecha.'],
    'Nouvelle version · recharger': ['New version · reload', 'Nova versão · recarregar'], 'Mise à jour…': ['Updating…', 'A atualizar…'], 'Lecture des noms…': ['Reading the names…', 'A ler os nomes…']
  };
  // Les phrases où un mot change. Chacune : [ce qu'on lit, anglais, portugais, français] ; $1 passe lui-même par le dictionnaire.
  const MOTIFS = [
    [/^Fond de carte : (.+)$/, 'Base map: $1', 'Mapa de base: $1', 'Fond de carte : $1'], [/^Fond : (.+)$/, 'Base map: $1', 'Mapa de base: $1', 'Fond : $1'], [/^fond (.+)$/, 'base map: $1', 'mapa de base: $1', 'fond $1'], [/^(Photo|Plan HD) : (.+?)\.$/, '$1: $2.', '$1: $2.', '$1 : $2.'], [/^Effacer la vue (.+)$/, 'Delete the view $1', 'Apagar a vista $1', '$&'],
    [/^Vise ce code avec l'appareil photo du téléphone : la carte s'y ouvre au même endroit, sur le même fond( et le même thème)?\.$/, 'Point your phone camera at this code: the map opens at the same place.', 'Aponte a câmara do telemóvel para este código: o mapa abre no mesmo sítio.', '$&']
  ];
  let lang = 'fr', rang = -1, connues = ['fr'], actif = false; const dico = new Map();
  const net = t => t.trim().replace(/\s+/g, ' ');
  function dire(t) {   // le texte dans la langue en cours, ou null s'il n'est pas connu
    const n = net(t); if (!n) return null; if (dico.has(n)) return dico.get(n); if (!dico.size) return null;
    for (const m of MOTIFS) { const r = m[0].exec(n); if (r) return (rang < 0 ? m[3] : m[rang + 1]).replace(/\$(\d|&)/g, (_, k) => { const x = r[k === '&' ? 0 : +k] || ''; return k === '&' ? x : dire(x) || x; }); } return null;
  }
  const ATTRIBUTS = ['aria-label', 'title', 'placeholder'];
  function noeud(n) { const v = n.nodeValue, d = dire(v); if (d != null && d !== net(v)) n.nodeValue = v.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a, b) => a + d + b); }
  function element(e) { for (const a of ATTRIBUTS) { const v = e.getAttribute(a); if (v) { const d = dire(v); if (d != null && d !== v) e.setAttribute(a, d); } } }
  function tout(r) {
    if (r.nodeType === 3) { noeud(r); return; } if (r.nodeType !== 1 || r.tagName === 'SCRIPT' || r.tagName === 'STYLE') return; element(r);
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n; while ((n = w.nextNode())) n.nodeType === 3 ? noeud(n) : element(n);
  }
  function surveiller() {
    if (actif || !dico.size) return; actif = true; tout(document.body);
    new MutationObserver(l => { for (const m of l) { if (m.type === 'childList') m.addedNodes.forEach(tout); else if (m.type === 'characterData') noeud(m.target); else element(m.target); } }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTS });
  }
  const garder = v => { try { localStorage.setItem(CLE, v); } catch (e) { /* sans mémoire */ } }, gardee = () => { try { return localStorage.getItem(CLE); } catch (e) { return null; } };

  window.Langues = {
    get lang() { return lang; },
    /* Dans l'ordre : ce que demande le lien (?lang=), ce que le visiteur a déjà choisi, puis la langue de la carte si elle en a une
       (defaut), sinon celle du navigateur, sinon l'anglais. */
    choisir(langues, defaut) {
      connues = langues; const demande = new URLSearchParams(location.search).get('lang'), du = [demande, gardee(), defaut, ...(navigator.languages || [navigator.language || ''])].map(x => String(x || '').slice(0, 2).toLowerCase());
      lang = du.find(x => langues.includes(x)) || (langues.includes('en') ? 'en' : langues[0]); rang = ['en', 'pt'].indexOf(lang); document.documentElement.lang = lang === 'pt' ? 'pt-PT' : lang;
      if (rang >= 0) for (const k in COMMUN) dico.set(k, COMMUN[k][rang]);
      surveiller(); return { lang };
    },
    ajouter(t) {   // (en français aussi : une carte hors de France n'a pas les fonds de l'IGN)
      for (const k in t) dico.set(net(k), t[k]); if (actif) tout(document.body); else surveiller(); },
    // Le bouton reste visible sur la carte libre : celui qui ouvre la carte dans une langue qu'il ne lit pas n'ira pas la chercher dans un menu.
    bouton() {
      const b = document.createElement('button'); b.className = 'rond moment langue'; b.textContent = lang.toUpperCase(); b.title = connues.map(l => NOMS[l]).join(' · '); b.setAttribute('aria-label', b.title); b.style.cssText = 'font:600 14px/1 "Source Sans 3",Arial,sans-serif;letter-spacing:.02em';
      const liste = document.createElement('div'); liste.className = 'listefonds'; liste.hidden = true;
      liste.innerHTML = `<div class="saisons">${connues.map(l => `<button lang="${l}" data-l="${l}" aria-pressed="${l === lang}">${NOMS[l]}</button>`).join('')}</div>`;
      b.onclick = e => { e.stopPropagation(); liste.hidden = !liste.hidden; }; document.addEventListener('pointerdown', e => { if (!liste.contains(e.target) && !b.contains(e.target)) liste.hidden = true; });
      liste.onclick = e => { const x = e.target.closest('[data-l]'); if (!x) return; garder(x.dataset.l); const u = new URL(location.href); u.searchParams.set('lang', x.dataset.l); if (u.href === location.href) { liste.hidden = true; return; } location.replace(u.href); };
      const ici = document.querySelector('.outils button.ici'); if (ici) ici.after(b); else document.body.append(b); document.body.append(liste); return b;
    }
  };
})();
