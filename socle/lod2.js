/* Bâtiments en LoD2 : toits en pente reconstruits depuis le LiDAR HD (Roofer), toits texturés par la photo aérienne,
   murs teintés selon leur matériau. Fichiers préparés par relais/lod2.py dans <carte>/lod2/.

   Ils ne s'affichent que là où les bâtiments en volume s'affichent (vue 3D, de près ; d'office sur le fond gris, à la demande sur les autres) et remplacent,
   bâtiment par bâtiment, les blocs extrudés de la BD TOPO ; un bâtiment que Roofer n'a pas su reconstruire garde son
   bloc. Seules les dalles de 1 km proches du centre de la vue sont chargées (trois.js, maillage, photo), et les
   lointaines libérées. Le sol de chaque bâtiment suit l'exagération du relief de la carte, la hauteur propre du
   bâtiment non : une maison reste une maison sur un relief accentué. */
(function () {
  'use strict';
  const PAS = 0.025, MARGE = 300, PORTEE = 1300, MAX = 6, ZMIN = 16, OPACITE = 0.88;
  // Couleurs « par usage » (BD TOPO, usage_1), dans l'ordre des codes de relais/lod2.py ; 0 : indifférencié. Les mêmes que les blocs.
  const USAGES = [[214, 210, 200], [232, 220, 194], [122, 166, 194], [154, 143, 181], [201, 180, 88], [201, 123, 99], [127, 176, 105], [207, 207, 207]];
  let THREE = null;

  // Un fichier compressé par relais/lod2.py (gzip) ; servi déjà décompressé si le serveur s'en est chargé.
  async function lireBinaire(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' : ' + r.status);
    const b = new Uint8Array(await r.arrayBuffer());
    if (b[0] !== 0x1f || b[1] !== 0x8b) return b.buffer;
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }

  function decoder(buf) {
    const dv = new DataView(buf), [ver, nvt, nit, nvm, nim] = [0, 4, 8, 12, 16].map(o => dv.getUint32(o, true));
    if (ver !== 3) throw new Error('version de dalle inconnue : ' + ver);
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
        // Par usage, les toits un peu plus sombres que les murs : les volumes se lisent encore.
        const k = USAGES[brut.getUint8(p + (murs ? 11 : 8))] || USAGES[0], f = murs ? 1 : 0.8;
        cu[i * 3] = k[0] * f; cu[i * 3 + 1] = k[1] * f; cu[i * 3 + 2] = k[2] * f;
      }
      return { u, v, z, s, c, cu, idx };
    };
    return { toits: lire(nvt, nit, 10, false), murs: lire(nvm, nim, 12, true) };
  }

  // Positions en mètres dans le repère de la dalle (x vers l'est, y vers le nord depuis son coin sud-ouest, z altitude).
  // Le bas des murs descend d'un mètre et demi sous le sol : le relief de la carte (plus grossier que le LiDAR) ne laisse
  // pas de jour sous les bâtiments.
  function positions(p, exag) {
    const n = p.u.length, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = p.u[i]; pos[i * 3 + 1] = p.v[i]; pos[i * 3 + 2] = p.s[i] * exag + (p.z[i] <= 0.05 ? p.z[i] - 1.5 : p.z[i]); }
    return pos;
  }

  function maillage(p, materiau, exag, avecUV) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions(p, exag), 3));
    if (avecUV) { const n = p.u.length, uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = p.u[i] / 1000; uv[i * 2 + 1] = p.v[i] / 1000; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    g.setAttribute('color', new THREE.BufferAttribute(p.c || p.cu, 3, true));
    g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    g.computeVertexNormals();
    return new THREE.Mesh(g, materiau);
  }

  function creer(app, base, opts) {
    const { map } = app;
    let index = null, actif = false, couche = null, renderer = null, camera = null, mode = 'reel';   // mode : 'reel' (photo, matériaux) ou 'usage'
    const charges = new Map();   // nom → { scene, matrice, exag, parties, ids } ou { attente: true }
    const lumieres = () => { const a = new THREE.AmbientLight(0xffffff, 1.55), d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(-0.45, -0.6, 1); return [a, d]; };

    // Mètres de la dalle → Mercator de MapLibre (0..1), z compris : l'altitude en mètres, à l'échelle du lieu.
    function matrice(dl) {
      const A = dl.affine, k = 1 / PAS, m = maplibregl.MercatorCoordinate.fromLngLat(dl.centre).meterInMercatorCoordinateUnits();
      const tx = A[2] + (A[0] + A[1]) * MARGE * k, ty = A[5] + (A[3] + A[4]) * MARGE * k;
      return new THREE.Matrix4().set(A[0] * k, A[1] * k, 0, tx, A[3] * k, A[4] * k, 0, ty, 0, 0, m, 0, 0, 0, 0, 1);
    }

    async function charger(nom) {
      const dl = index.dalles[nom]; charges.set(nom, { attente: true });
      try {
        const [buf, tex] = await Promise.all([lireBinaire(base + nom + '.bin'), new THREE.TextureLoader().loadAsync(base + nom + '.webp')]);
        if (!charges.has(nom)) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const parties = decoder(buf), exag = exagActuelle(), scene = new THREE.Scene();
        // Un peu de transparence : la carte (rues, noms) se devine encore entre et derrière les bâtiments.
        const opt = { side: THREE.DoubleSide, transparent: true, opacity: OPACITE };
        const mt = new THREE.MeshLambertMaterial({ ...opt, map: tex }), mtu = new THREE.MeshLambertMaterial({ ...opt, vertexColors: true }), mm = new THREE.MeshLambertMaterial({ ...opt, vertexColors: true });
        const meshes = [maillage(parties.toits, mt, exag, true), maillage(parties.murs, mm, exag, false)];
        scene.add(...meshes, ...lumieres());
        const c = { scene, matrice: matrice(dl), exag, parties, meshes, mt, mtu, mode: 'reel', ids: dl.batiments };
        teinter(c); charges.set(nom, c);
        masquer(); map.triggerRepaint();
      } catch (e) { console.warn('LoD2', nom, e); charges.delete(nom); }
    }
    // Réaliste : toits photo, murs selon le matériau. Par usage : aplats par catégorie, toits compris.
    function teinter(c) {
      if (c.mode === mode) return; c.mode = mode;
      c.meshes[0].material = mode === 'usage' ? c.mtu : c.mt;
      const col = c.meshes[1].geometry.attributes.color; col.array.set(mode === 'usage' ? c.parties.murs.cu : c.parties.murs.c); col.needsUpdate = true;
    }
    function liberer(nom) {
      const c = charges.get(nom); charges.delete(nom); if (!c || c.attente) return;
      c.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); c.mt.map.dispose(); for (const m of [c.mt, c.mtu, c.meshes[1].material]) m.dispose();
    }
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
      couleurs(m) { mode = m === 'usage' ? 'usage' : 'reel'; for (const c of charges.values()) if (!c.attente) teinter(c); map.triggerRepaint(); },
      async maj(oui) {
        oui = !!oui && map.getZoom() >= ZMIN - 0.5;
        if (oui === actif && (!oui || index)) { if (oui) choisir(); return; }
        actif = oui;
        if (!actif) { for (const nom of [...charges.keys()]) liberer(nom); masquer(); map.triggerRepaint(); return; }
        if (!THREE) THREE = await import('https://unpkg.com/three@0.169.0/build/three.module.min.js');
        if (!index) index = await (await fetch(base + 'index.json')).json();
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
