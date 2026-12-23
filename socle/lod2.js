/* Bâtiments en LoD2 : toits en pente reconstruits depuis le LiDAR HD (Roofer), toits texturés par la photo aérienne,
   murs teintés selon leur matériau. Fichiers préparés par relais/lod2.py dans <carte>/lod2/.

   Ils ne s'affichent que là où les bâtiments en volume s'affichent (vue 3D, de près ; d'office sur le fond gris, à la demande sur les autres) et remplacent,
   bâtiment par bâtiment, les blocs extrudés de la BD TOPO ; un bâtiment que Roofer n'a pas su reconstruire garde son
   bloc. Seules les dalles de 1 km proches du centre de la vue sont chargées (trois.js, maillage, photo), et les
   lointaines libérées. Le sol de chaque bâtiment suit l'exagération du relief de la carte, la hauteur propre du
   bâtiment non : une maison reste une maison sur un relief accentué. */
(function () {
  'use strict';
  const PAS = 0.025, MARGE = 300, PORTEE = 1500, MAX = 6, ZMIN = 16, OPACITE = 0.88;
  // Couleurs « par usage » (BD TOPO, usage_1), dans l'ordre des codes de relais/lod2.py ; 0 : indifférencié. Les mêmes que les blocs.
  const USAGES = [[214, 210, 200], [232, 220, 194], [122, 166, 194], [154, 143, 181], [201, 180, 88], [201, 123, 99], [127, 176, 105], [207, 207, 207]];
  // Toits « par usage » : dissociés des murs, teintés selon leur matériau (fichiers fonciers) : 1 tuiles, 2 ardoises, 3 zinc
  // ou aluminium, 4 béton. Un toit au matériau inconnu prend la teinte du pays (cfg.toitDefaut : 'ardoise' ou 'tuile').
  const TOITS = { 1: [176, 87, 60], 2: [79, 89, 101], 3: [154, 164, 171], 4: [168, 163, 154] }, TOIT_DEFAUT = { ardoise: 2, tuile: 1, zinc: 3 };
  const FORMAT = 4;   // version du format des dalles, écrite par relais/lod2.py
  let THREE = null;

  // Un fichier compressé par relais/lod2.py (gzip) ; servi déjà décompressé si le serveur s'en est chargé.
  async function lireBinaire(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' : ' + r.status);
    const b = new Uint8Array(await r.arrayBuffer());
    if (b[0] !== 0x1f || b[1] !== 0x8b) return b.buffer;
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }

  function decoder(buf, toitDefaut) {
    const dv = new DataView(buf), [ver, nvt, nit, nvm, nim] = [0, 4, 8, 12, 16].map(o => dv.getUint32(o, true));
    if (ver !== FORMAT) throw new Error('version de dalle inconnue : ' + ver + ' (rechargez la page)');
    let o = 20;
    // c : couleur réaliste (murs : matériau ; toits : aucune, la photo les habille) ; cu : couleur par usage.
    const lire = (nv, ni, taille, murs) => {
      const brut = new DataView(buf, o, nv * taille); o += nv * taille;
      const idx = new Uint32Array(buf.slice(o, o + ni * 4)); o += ni * 4;
      const u = new Float32Array(nv), v = new Float32Array(nv), z = new Float32Array(nv), s = new Float32Array(nv), c = murs ? new Uint8Array(nv * 3) : null, cu = new Uint8Array(nv * 3);
      for (let i = 0; i < nv; i++) {
        const p = i * taille;
        u[i] = brut.getUint16(p, true) * PAS - MARGE; v[i] = brut.getUint16(p + 2, true) * PAS - MARGE;
        z[i] = brut.getInt16(p + 4, true) / 100; s[i] = brut.getUint16(p + 6, true) / 10;
        if (c) { c[i * 3] = brut.getUint8(p + 8); c[i * 3 + 1] = brut.getUint8(p + 9); c[i * 3 + 2] = brut.getUint8(p + 10); }
        // Par usage : les murs selon l'usage, les toits selon leur matériau.
        const k = murs ? USAGES[brut.getUint8(p + 11)] || USAGES[0] : TOITS[brut.getUint8(p + 9)] || TOITS[toitDefaut];
        cu[i * 3] = k[0]; cu[i * 3 + 1] = k[1]; cu[i * 3 + 2] = k[2];
      }
      return { u, v, z, s, c, cu, idx };
    };
    const r = { toits: lire(nvt, nit, 10, false), murs: lire(nvm, nim, 12, true) };
    /* La vraie couleur de chaque toit, lue sur la photo aérienne (relais/teinte_toits.py) : une par bâtiment, en fin de fichier.
       Un peu ravivée et assombrie (l'éclairage de la scène la pâlit d'autant) ; à défaut, la teinte du matériau. */
    const vraie = buf.byteLength >= o + nvt * 3 ? new Uint8Array(buf, o, nvt * 3) : null, cv = new Uint8Array(nvt * 3), src = vraie || r.toits.cu;
    for (let i = 0; i < cv.length; i += 3) { const g = src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11; for (let k = 0; k < 3; k++) cv[i + k] = Math.max(0, Math.min(255, (g + (src[i + k] - g) * 1.7) * 0.58 + [8, 11, 19][k])); }
    r.toits.cv = cv; return r;
  }

  // Positions en mètres dans le repère de la dalle (x vers l'est, y vers le nord depuis son coin sud-ouest, z altitude).
  // Le bas des murs descend d'un mètre et demi sous le sol : le relief de la carte (plus grossier que le LiDAR) ne laisse
  // pas de jour sous les bâtiments.
  function positions(p, exag) {
    const n = p.u.length, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = p.u[i]; pos[i * 3 + 1] = p.v[i]; pos[i * 3 + 2] = p.s[i] * exag + (p.z[i] <= 0.05 ? p.z[i] - 1.5 : p.z[i]); }
    return pos;
  }

  /* Façade commune, pour le style réaliste : un enduit clair, légèrement grenu, avec un cordon discret tous les 3 m. La
     couleur du mur (son matériau) la teinte. Pas de fenêtres : on ne sait pas où elles sont, mieux vaut ne pas en inventer. */
  let facade = null;
  function texFacade() {
    if (facade) return facade;
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#f6f4ef'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 700; i++) { const g = 232 + Math.random() * 22 | 0; x.fillStyle = `rgb(${g},${g},${g - 3})`; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
    x.fillStyle = '#e6e2da'; x.fillRect(0, 124, 128, 4);                                   // cordon d'étage
    facade = new THREE.CanvasTexture(c); facade.wrapS = facade.wrapT = THREE.RepeatWrapping; facade.colorSpace = THREE.SRGBColorSpace; facade.anisotropy = 4;
    return facade;
  }
  // Coordonnées de façade d'un mur : le long du mur (selon sa normale) et sur la hauteur au-dessus du sol, en modules de 3 m.
  function uvMurs(g, p) {
    const n = g.attributes.normal.array, nv = p.u.length, uv = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) { const nx = n[i * 3], ny = n[i * 3 + 1], h = Math.hypot(nx, ny) || 1; uv[i * 2] = (p.u[i] * -ny + p.v[i] * nx) / h / 3; uv[i * 2 + 1] = p.z[i] / 3; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  function maillage(p, materiau, exag, avecUV) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions(p, exag), 3));
    if (avecUV) { const n = p.u.length, uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = p.u[i] / 1000; uv[i * 2 + 1] = p.v[i] / 1000; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(p.c || p.cu), 3, true));
    g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    g.computeVertexNormals();
    if (!avecUV) uvMurs(g, p);
    return new THREE.Mesh(g, materiau);
  }

  function creer(app, base, opts) {
    const { map } = app;
    let index = null, actif = false, couche = null, renderer = null, camera = null, mode = 'reel';   // mode : 'reel' (photo, matériaux), 'plan' et 'gris' (fonds dessinés : la vraie couleur des toits, des murs clairs) ou 'usage'
    const charges = new Map();
    if (/[?&]debug/.test(location.search)) window.__lod2 = { charges };   // nom → { scene, matrice, exag, parties, ids } ou { attente: true }
    const lumieres = () => { const a = new THREE.AmbientLight(0xffffff, 1.55), d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(-0.45, -0.6, 1); return [a, d]; };

    // Mètres de la dalle → Mercator de MapLibre (0..1), z compris : l'altitude en mètres, à l'échelle du lieu.
    function matrice(dl) {
      const A = dl.affine, k = 1 / PAS, m = maplibregl.MercatorCoordinate.fromLngLat(dl.centre).meterInMercatorCoordinateUnits();
      const tx = A[2] + (A[0] + A[1]) * MARGE * k, ty = A[5] + (A[3] + A[4]) * MARGE * k;
      return new THREE.Matrix4().set(A[0] * k, A[1] * k, 0, tx, A[3] * k, A[4] * k, 0, ty, 0, 0, m, 0, 0, 0, 0, 1);
    }

    // Pendant le téléchargement des dalles, un message dit d'attendre (les volumes simples restent affichés en attendant).
    let enCours = 0;
    const attendre = d => { enCours += d; app.occupe(enCours > 0, 'Chargement des bâtiments…'); };
    async function charger(nom) {
      const dl = index.dalles[nom]; charges.set(nom, { attente: true }); attendre(1);
      try {
        const buf = await lireBinaire(base + nom + '.bin' + suffixe());
        if (!charges.has(nom)) return;
        const parties = decoder(buf, TOIT_DEFAUT[app.cfg.toitDefaut] || 1), exag = exagActuelle(), scene = new THREE.Scene();
        // Un peu de transparence : la carte (rues, noms) se devine encore entre et derrière les bâtiments.
        const opt = { side: THREE.DoubleSide, transparent: true, opacity: OPACITE };
        const mt = new THREE.MeshLambertMaterial({ ...opt }), mtu = new THREE.MeshLambertMaterial({ ...opt, vertexColors: true });
        const mm = new THREE.MeshLambertMaterial({ ...opt, vertexColors: true, map: texFacade() }), mmu = new THREE.MeshLambertMaterial({ ...opt, vertexColors: true });
        // Fonds dessinés (Plan HD, gris) : chaque toit de sa vraie couleur, les murs crème et plus transparents sur le plan, ivoire sur le gris.
        const mtp = new THREE.MeshLambertMaterial({ ...opt, opacity: 0.94, vertexColors: true }), mmg = new THREE.MeshLambertMaterial({ ...opt, opacity: 0.9, color: 0xf3efe6 }), mmp = new THREE.MeshLambertMaterial({ ...opt, opacity: 0.55, color: 0xf1e6c8 });
        const meshes = [maillage(parties.toits, mt, exag, true), maillage(parties.murs, mm, exag, false)];
        scene.add(...meshes, ...lumieres());
        const c = { nom, scene, matrice: matrice(dl), exag, parties, meshes, mt, mtu, mm, mmu, mtp, mmp, mmg, mode: null, photo: null, ids: dl.batiments };
        charges.set(nom, c); teinter(c);
        masquer(); map.triggerRepaint();
      } catch (e) { console.warn('LoD2', nom, e); charges.delete(nom); }
      finally { attendre(-1); }
    }
    // Réaliste : toits photo, murs selon leur matériau sous une façade commune. Par usage : murs selon l'usage, toits selon leur matériau. Plan et gris : la vraie couleur des toits, des murs clairs.
    // La photo des toits ne se charge qu'en style réaliste ; en l'attendant, le toit garde la teinte de son matériau.
    function teinter(c) {
      if (mode === 'reel' && !c.photo) c.photo = new THREE.TextureLoader().loadAsync(base + c.nom + '.webp' + suffixe()).then(tex => {
        if (charges.get(c.nom) !== c) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; c.mt.map = tex; c.mt.needsUpdate = true; c.photoPrete = true; c.mode = null; teinter(c); map.triggerRepaint();
      }).catch(() => {});
      if (c.mode === mode) return; c.mode = mode;
      const ct = c.meshes[0].geometry.attributes.color, peu = mode === 'plan' || mode === 'gris'; ct.array.set(peu ? c.parties.toits.cv : c.parties.toits.cu); ct.needsUpdate = true;
      if (peu) { c.meshes[0].material = c.mtp; c.meshes[1].material = mode === 'gris' ? c.mmg : c.mmp; return; }
      c.meshes[0].material = mode === 'usage' || !c.photoPrete ? c.mtu : c.mt; c.meshes[1].material = mode === 'usage' ? c.mmu : c.mm;
      const col = c.meshes[1].geometry.attributes.color; col.array.set(mode === 'usage' ? c.parties.murs.cu : c.parties.murs.c); col.needsUpdate = true;
    }
    function liberer(nom) {
      const c = charges.get(nom); charges.delete(nom); if (!c || c.attente) return;
      c.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); if (c.mt.map) c.mt.map.dispose(); for (const m of [c.mt, c.mtu, c.mm, c.mmu, c.mtp, c.mmp, c.mmg]) m.dispose();
    }
    const suffixe = () => '?v=' + encodeURIComponent((index && index.fait) || FORMAT);
    const exagActuelle = () => (map.getTerrain() || {}).exaggeration || 1;

    // Les blocs de la BD TOPO s'effacent sous les bâtiments reconstruits des dalles chargées.
    let filtreMis = '';
    function masquer() {
      const vus = new Set(); for (const c of charges.values()) if (c.ids && actif) for (const i of c.ids) vus.add(i);
      const ids = [...vus];   // MapLibre refuse un filtre où une étiquette revient deux fois
      const cle = ids.length + ':' + [...charges.keys()].join(','); if (cle === filtreMis) return; filtreMis = cle;
      if (!map.getLayer('batiments3d')) return;
      map.setFilter('batiments3d', ids.length ? ['match', ['slice', ['to-string', ['get', 'cleabs']], 8], ids, false, true] : null);
    }

    function choisir() {
      if (!actif || !index) return;
      const c = map.getCenter(), voulues = Object.keys(index.dalles)
        .map(nom => [nom, app.distKm([c.lng, c.lat], index.dalles[nom].centre) * 1000]).filter(([, d]) => d < PORTEE).sort((a, b) => a[1] - b[1]).slice(0, MAX).map(([nom]) => nom);
      for (const nom of [...charges.keys()]) if (!voulues.includes(nom)) liberer(nom);
      for (const nom of voulues) if (!charges.has(nom)) charger(nom);
      masquer();
    }

    function poserCouche() {
      if (map.getLayer('lod2')) return;
      couche = {
        id: 'lod2', type: 'custom', renderingMode: '3d',
        onAdd(m, gl) { renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true }); renderer.autoClear = false; renderer.outputColorSpace = THREE.SRGBColorSpace; camera = new THREE.Camera(); },
        render(gl, args) {
          if (!actif || map.getZoom() < ZMIN) return;
          const M = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix), exag = exagActuelle();
          // MapLibre dessine les calques 3D dans une plage de profondeur réduite, que la remise à zéro de three.js efface : la reprendre.
          const plage = gl.getParameter(gl.DEPTH_RANGE);
          for (const c of charges.values()) {
            if (c.attente) continue;
            if (c.exag !== exag) { c.meshes[0].geometry.attributes.position.array.set(positions(c.parties.toits, exag)); c.meshes[1].geometry.attributes.position.array.set(positions(c.parties.murs, exag)); for (const m of c.meshes) m.geometry.attributes.position.needsUpdate = true; c.exag = exag; }
            camera.projectionMatrix = M.clone().multiply(c.matrice);
            renderer.resetState(); gl.depthRange(plage[0], plage[1]); renderer.render(c.scene, camera);
          }
        },
        onRemove() { renderer = null; }
      };
      // Sous les noms et les symboles : juste après les blocs de la BD TOPO.
      const apres = map.getStyle().layers.findIndex(l => l.id === 'batiments3d'), suivante = map.getStyle().layers[apres + 1];
      map.addLayer(couche, suivante && suivante.id);
    }

    const api = {
      couleurs(m) { mode = ['usage', 'plan', 'gris'].includes(m) ? m : 'reel'; for (const c of charges.values()) if (!c.attente) teinter(c); map.triggerRepaint(); },
      async maj(oui) {
        oui = !!oui && map.getZoom() >= ZMIN - 0.5;
        if (oui === actif && (!oui || index)) { if (oui) choisir(); return; }
        actif = oui;
        if (!actif) { for (const nom of [...charges.keys()]) liberer(nom); masquer(); map.triggerRepaint(); return; }
        if (!THREE) THREE = await import('https://unpkg.com/three@0.169.0/build/three.module.min.js');
        // L'index est toujours relu (pas de cache) ; les dalles sont demandées avec sa date de fabrication : après une mise à
        // jour, le navigateur ne mélange pas d'anciennes dalles avec un nouveau module, ni l'inverse.
        if (!index) index = await (await fetch(base + 'index.json', { cache: 'no-cache' })).json();
        if (!actif) return;
        poserCouche(); choisir();
      }
    };
    map.on('moveend', () => { if (actif) choisir(); });
    return api;
  }

  window.Socle = window.Socle || {};
  window.Socle.lod2 = { creer };
})();
