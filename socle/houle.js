/* La houle sur le vrai fond : ses crêtes tournent autour des caps et des îles, se resserrent et blanchissent sur les petits
   fonds, et laissent voir où l'on est à l'abri. Reprend, en plus léger, le moteur de la maquette « Houle et submersion » de
   Mandelieu (sans le rivage ni la submersion), sur le relief sous-marin du Shom lu pour la vue (socle/fonds.js, maille de 100 m).

   C'est un calcul d'optique des vagues, linéaire, pas un modèle de bureau d'études (SWAN) : ni vent local, ni courant, ni
   réflexion sur les quais.
   1. Réfraction : la phase est la solution de l'équation eikonale |∇S| = k(profondeur), résolue par balayages depuis le large.
   2. Hauteur : le flux d'énergie se conserve le long des rayons, avec un étalement en cinq directions (un peu de houle entre
      derrière les caps). Elle ne dépasse pas 0,6 fois la profondeur : au-delà, la vague déferle.
   3. Dessin : à chaque image, la carte graphique tire les crêtes de la phase calculée, à la cadence de la vraie période.
   Généralisation : une vague de 80 m ne se voit pas à l'échelle d'une rade. Les crêtes sont donc espacées pour rester lisibles
   (une vingtaine de points d'écran) ; leur courbure, elle, est la vraie.

   const h = Socle.houle.creer(app);
     await h.calculer({ H, T, dir })   hauteur (m), période (s), direction d'où vient la mer (°), au large de la vue ; rend faux sans relief
     h.montrer({ hauteurs })           hauteurs : la mer teintée par la hauteur des vagues ;   h.cacher()
     h.lire(lon, lat)                  { H, profondeur, cap, deferle } ou null */
(function () {
  'use strict';
  const S = window.Socle, g = 9.81, RAD = Math.PI / 180, DEUXPI = 2 * Math.PI, ETALEMENT = [[-30, 0.08], [-15, 0.24], [0, 0.36], [15, 0.24], [30, 0.08]];
  const R = 20037508.342789244, attente = () => new Promise(r => setTimeout(r, 0));
  // Nombre d'onde pour la période T et la profondeur d (Fenton et McKee 1990), et vitesse de groupe.
  const onde = (T, d) => { const L0 = g * T * T / DEUXPI; return DEUXPI / (L0 * Math.pow(Math.tanh(Math.pow(DEUXPI * d / L0, 0.75)), 2 / 3)); };
  const groupe = (T, k, d) => { const c = DEUXPI / T / k, kh = Math.min(k * d, 20); return 0.5 * c * (1 + 2 * kh / Math.sinh(2 * kh)); };

  async function propager(G, sc, ecart, encore) {
    const { w, h, pas, d } = G, n = w * h, T = Math.max(2.5, sc.T), cg0 = g * T / (2 * DEUXPI), k0 = DEUXPI * DEUXPI / (g * T * T), pk = new Float32Array(n), cg = new Float32Array(n);
    const NT = 4001, tk = new Float32Array(NT), tc = new Float32Array(NT); for (let i = 0; i < NT; i++) { const p = Math.max(0.2, i / 50); tk[i] = onde(T, p); tc[i] = groupe(T, tk[i], p); }
    for (let c = 0; c < n; c++) if (d[c] > 0) { const i = Math.min(NT - 1, Math.round(d[c] * 50)); pk[c] = tk[i] * pas * ecart; cg[c] = tc[i]; }
    const E = new Float32Array(n), Ux = new Float32Array(n), Uy = new Float32Array(n), Sd = new Float32Array(n), Eprin = new Float32Array(n), Emax = new Float32Array(n);
    for (const [dd, poids] of ETALEMENT) {
      const a = (sc.dir + dd + 180) * RAD, px = Math.sin(a), py = -Math.cos(a), P = new Float32Array(n).fill(1e9), graine = new Uint8Array(n);
      // La houle entre par les bords de la vue tournés vers elle, en onde plane.
      const semer = (i, j, nx, ny) => { const c = j * w + i; if (!(d[c] > 0) || px * nx + py * ny < 0.05) return; graine[c] = 1; P[c] = k0 * (px * i + py * j) * pas * ecart; };
      for (let i = 0; i < w; i++) { semer(i, 0, 0, 1); semer(i, h - 1, 0, -1); } for (let j = 0; j < h; j++) { semer(0, j, 1, 0); semer(w - 1, j, -1, 0); }
      let mn = 1e9; for (let c = 0; c < n; c++) if (graine[c] && P[c] < mn) mn = P[c]; if (mn === 1e9) continue; for (let c = 0; c < n; c++) if (graine[c]) P[c] -= mn;
      const maj = (c, i) => {
        if (!(d[c] > 0) || graine[c]) return; const f = pk[c], ax = Math.min(i > 0 ? P[c - 1] : 1e9, i < w - 1 ? P[c + 1] : 1e9), ay = Math.min(c >= w ? P[c - w] : 1e9, c < n - w ? P[c + w] : 1e9); if (ax === 1e9 && ay === 1e9) return;
        const df = ax - ay, u = df >= f || -df >= f ? Math.min(ax, ay) + f : (ax + ay + Math.sqrt(2 * f * f - df * df)) / 2; if (u < P[c]) P[c] = u;
      };
      for (let t = 0; t < 2; t++) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) maj(j * w + i, i); for (let j = 0; j < h; j++) for (let i = w - 1; i >= 0; i--) maj(j * w + i, i);
        for (let j = h - 1; j >= 0; j--) for (let i = 0; i < w; i++) maj(j * w + i, i); for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) maj(j * w + i, i);
      }
      const ux = new Float32Array(n), uy = new Float32Array(n), ok = c => P[c] < 1e9; let smax = 0;
      for (let c = 0; c < n; c++) {
        if (!ok(c)) continue; if (P[c] > smax) smax = P[c]; const i = c % w, l = i > 0 && ok(c - 1), r = i < w - 1 && ok(c + 1), t = c >= w && ok(c - w), b = c < n - w && ok(c + w);
        const gx = l && r ? (P[c + 1] - P[c - 1]) / 2 : r ? P[c + 1] - P[c] : l ? P[c] - P[c - 1] : 0, gy = t && b ? (P[c + w] - P[c - w]) / 2 : b ? P[c + w] - P[c] : t ? P[c] - P[c - w] : 0, m = Math.hypot(gx, gy);
        ux[c] = m > 0 ? gx / m : px; uy[c] = m > 0 ? gy / m : py;
      }
      // De l'amont vers l'aval : tri par phase croissante, chaque maille reçoit son énergie de mailles déjà traitées.
      const NB = 1 << 15, cpt = new Uint32Array(NB + 1), ordre = new Int32Array(n), e2 = (NB - 1) / (smax || 1); let m = 0;
      for (let c = 0; c < n; c++) if (ok(c)) cpt[((P[c] * e2) | 0) + 1]++; for (let b = 0; b < NB; b++) cpt[b + 1] += cpt[b]; for (let c = 0; c < n; c++) if (ok(c)) { ordre[cpt[(P[c] * e2) | 0]++] = c; m++; }
      const q = new Float32Array(n), fait = new Uint8Array(n), qd = sc.H * sc.H * cg0;
      for (let o = 0; o < m; o++) {
        const c = ordre[o], i = c % w;
        if (graine[c]) q[c] = qd;
        else {
          const cx = ux[c] > 0 ? c - 1 : c + 1, cy = uy[c] > 0 ? c - w : c + w, okx = (ux[c] > 0 ? i > 0 : i < w - 1) && fait[cx], oky = cy >= 0 && cy < n && fait[cy], wx = okx ? Math.abs(ux[c]) : 0, wy = oky ? Math.abs(uy[c]) : 0;
          const div = (i > 0 && i < w - 1 && ok(c - 1) && ok(c + 1) ? (ux[c + 1] - ux[c - 1]) / 2 : 0) + (c >= w && c < n - w && ok(c - w) && ok(c + w) ? (uy[c + w] - uy[c - w]) / 2 : 0);
          if (wx + wy > 0.02) q[c] = ((okx ? wx * q[cx] : 0) + (oky ? wy * q[cy] : 0)) / Math.max(0.8 * (wx + wy), wx + wy + div);
        }
        const lim = 0.6 * d[c]; q[c] = Math.min(q[c], lim * lim * cg[c], 9 * qd); fait[c] = 1;
        const e = poids * q[c] / cg[c]; E[c] += e; Ux[c] += e * ux[c]; Uy[c] += e * uy[c];
        // La phase dessinée : celle de la direction moyenne tant qu'elle porte une part honnête de l'énergie, sinon la plus forte.
        if (!dd) Eprin[c] = e; if (e > Emax[c] || (!dd && e >= 0.3 * Emax[c])) { if (dd && Eprin[c] >= 0.3 * e) { Emax[c] = Math.max(Emax[c], e); continue; } Emax[c] = Math.max(Emax[c], e); Sd[c] = P[c]; }
      }
      await attente(); if (encore && !encore()) return null;
    }
    // Hauteur adoucie (la diffraction étale l'énergie au bord des ombres), bornée par le déferlement.
    const H = new Float32Array(n), ecume = new Float32Array(n);
    for (let t = 0; t < 4; t++) { const E0 = E.slice(); for (let c = 0; c < n; c++) { if (!(d[c] > 0)) continue; const i = c % w; let s = E0[c] * 2, nb = 2; if (i > 0 && d[c - 1] > 0) { s += E0[c - 1]; nb++; } if (i < w - 1 && d[c + 1] > 0) { s += E0[c + 1]; nb++; } if (c >= w && d[c - w] > 0) { s += E0[c - w]; nb++; } if (c < n - w && d[c + w] > 0) { s += E0[c + w]; nb++; } E[c] = s / nb; } }
    for (let c = 0; c < n; c++) {
      if (!(d[c] > 0)) continue;
      const lim = 0.6 * d[c], hh = Math.sqrt(E[c]); H[c] = Math.min(hh, lim); ecume[c] = Math.max(0, Math.min(1, (hh / Math.max(0.05, lim) - 0.7) / 0.3));
    }
    return { G, sc: { ...sc, T }, S: Sd, H, ecume, Ux, Uy };
  }

  // ---------- Dessin ----------
  const VS = `#version 300 es
    in vec2 a_pos; uniform mat4 u_m; uniform vec4 u_b; uniform float u_z; out vec2 v;
    void main() { v = a_pos; gl_Position = u_m * vec4(mix(u_b.x, u_b.z, a_pos.x), mix(u_b.y, u_b.w, a_pos.y), u_z, 1.); }`;
  const FS = `#version 300 es
    precision highp float; uniform sampler2D u_a; uniform vec2 u_t; uniform vec3 u_o; uniform vec2 u_px; uniform float u_vu; in vec2 v; out vec4 c;
    float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float bruit(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
    vec3 rampe(float h) { vec3 a = vec3(.42, .72, .86), b = vec3(.33, .66, .56), d = vec3(.93, .78, .36), e = vec3(.89, .48, .25), f = vec3(.68, .18, .24);
      return h < .5 ? mix(a, b, h * 2.) : h < 1. ? mix(b, d, h * 2. - 1.) : h < 2. ? mix(d, e, h - 1.) : mix(e, f, clamp((h - 2.) / 2., 0., 1.)); }
    void main() {
      vec4 A = texture(u_a, v); float bord = clamp(min(min(v.x, 1. - v.x), min(v.y, 1. - v.y)) * 14., 0., 1.) * u_vu;
      vec2 cs = A.rg * 2. - 1.; float mer = smoothstep(.35, .75, length(cs)); if (mer * bord < .01) discard;
      float ph = atan(cs.y, cs.x), vit = fwidth(ph); vit = vit > 3.14159 ? 6.28318 - vit : vit; float net = 1. - smoothstep(.7, 1.5, vit);
      float H = A.b * u_o.x, ec = A.a, x = ph - u_t.y * u_t.x, 
        cassee = .25 + .9 * smoothstep(.25, .75, .6 * bruit(v * u_px * .085 + u_t.x * .05) + .4 * bruit(v * u_px * .24 - u_t.x * .08));   // des trains de vagues inégaux, qui passent, comme la mer
      float amp = clamp(H / 1.8, .1, 1.) * net * cassee, cr = pow(.5 + .5 * cos(x), 9.), creux = pow(.5 - .5 * cos(x - .7), 3.);
      float al = u_o.y > .5 ? .62 : 0.; vec3 col = rampe(H) * al;
      float b = amp * .34 * creux; col = col * (1. - b) + vec3(.03, .13, .25) * b; al = al + b * (1. - al);
      float w = clamp(amp * .72 * cr, 0., 1.); col = col * (1. - w) + vec3(1.) * w; al = al + w * (1. - al);
      float mousse = clamp(ec * (pow(.5 + .5 * cos(x), 2.) * 1.2 + .5 * bruit(v * u_px * .5) - .2), 0., .9) * smoothstep(.12, .4, H); col = col * (1. - mousse) + vec3(.98, .99, 1.) * mousse; al = al + mousse * (1. - al);
      c = vec4(col, al) * mer * bord;
    }`;

  function creer(app) {
    const map = app.map; let res = null, tour = 0, visible = false, hauteurs = false, prog = null, tex = null, buf = null, gl0 = null, aEnvoyer = false, loc = {}, hs = 1, depuis = 0, minuterie = 0;
    const calque = {
      id: 'houle', type: 'custom', renderingMode: '3d',
      onAdd(m, gl) {
        gl0 = gl; if (!gl.texStorage2D) return;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); loc = {}; for (const u of ['u_m', 'u_b', 'u_z', 'u_a', 'u_t', 'u_o', 'u_px', 'u_vu']) loc[u] = gl.getUniformLocation(prog, u); loc.a = gl.getAttribLocation(prog, 'a_pos');
        buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); aEnvoyer = !!res;
      },
      onRemove(m, gl) { if (prog) gl.deleteProgram(prog); if (tex) gl.deleteTexture(tex); if (buf) gl.deleteBuffer(buf); prog = tex = buf = null; },
      render(gl, args) {
        if (!visible || !res || !prog) return; const { G, sc } = res;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        if (aEnvoyer) {
          const n = G.w * G.h, A = new Uint8Array(4 * n); hs = Math.max(1, Math.ceil(sc.H * 1.6));
          for (let c = 0; c < n; c++) { const o = 4 * c; if (!(G.d[c] > 0)) { A[o] = A[o + 1] = 128; continue; } A[o] = Math.round((Math.cos(res.S[c]) * .5 + .5) * 255); A[o + 1] = Math.round((Math.sin(res.S[c]) * .5 + .5) * 255); A[o + 2] = Math.min(255, res.H[c] / hs * 255); A[o + 3] = res.ecume[c] * 255; }
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, G.w, G.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, A); aEnvoyer = false; depuis = performance.now();
        }
        gl.useProgram(prog); gl.bindVertexArray(null); gl.uniformMatrix4fv(loc.u_m, false, args.defaultProjectionData.mainMatrix); gl.uniform4f(loc.u_b, G.m[0], G.m[1], G.m[2], G.m[3]);
        gl.uniform1f(loc.u_z, G.unite * 78271 * Math.cos(map.getCenter().lat * RAD) / Math.pow(2, map.getZoom()) * 1.5);   // un rien au-dessus de l'eau, pour ne pas se mêler au relief
        gl.uniform1i(loc.u_a, 0); gl.uniform2f(loc.u_t, performance.now() / 1000 % (sc.T * 1000), DEUXPI / sc.T); gl.uniform3f(loc.u_o, hs, hauteurs ? 1 : 0, 0); gl.uniform2f(loc.u_px, G.w, G.h); gl.uniform1f(loc.u_vu, Math.min(1, (performance.now() - depuis) / 700));
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc.a); gl.vertexAttribPointer(loc.a, 2, gl.FLOAT, false, 0, 0);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(loc.a); gl.depthMask(true);
        if (!document.hidden) { clearTimeout(minuterie); minuterie = setTimeout(() => map.triggerRepaint(), 33); }   // une trentaine d'images par seconde
      }
    };
    document.addEventListener('visibilitychange', () => { if (visible) map.triggerRepaint(); });
    let grille = null;
    return {
      get sc() { return res && res.sc; },
      async calculer(sc) {
        const moi = ++tour, vue = app.emprise(0), dedans = G => G && vue[0] >= G.bornes[0] && vue[1] >= G.bornes[1] && vue[2] <= G.bornes[2] && vue[3] <= G.bornes[3] && (G.bornes[2] - G.bornes[0]) < 2.6 * (vue[2] - vue[0]);
        if (!dedans(grille)) {
          const b = app.emprise(0.28); let q; try { q = await S.fonds.grille(b, Math.min(innerWidth, innerHeight) < 700 ? 400 : 560); } catch (e) { return false; } if (moi !== tour) return false;
          let nb = 0; for (const p of q.z) if (p === p) nb++; if (nb < 0.01 * q.z.length) return false;
          grille = { w: q.w, h: q.h, d: q.z.map(p => p === p ? Math.max(0.3, p) : -1), bornes: b, pas: (q.x1 - q.x0) / q.w * Math.cos((b[1] + b[3]) / 2 * RAD), m: [(q.x0 + R) / (2 * R), (R - q.y1) / (2 * R), (q.x1 + R) / (2 * R), (R - q.y0) / (2 * R)], unite: maplibregl.MercatorCoordinate.fromLngLat([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]).meterInMercatorCoordinateUnits() };
        }
        // Espacement des crêtes : la vraie longueur d'onde quand elle se voit, sinon une vingtaine de points d'écran.
        const L0 = g * sc.T * sc.T / DEUXPI, point = 78271.5 * Math.cos(map.getCenter().lat * RAD) / Math.pow(2, map.getZoom()), r = await propager(grille, sc, L0 / Math.max(L0, 22 * point, 9 * grille.pas), () => moi === tour);
        if (!r || moi !== tour) return false; res = r; aEnvoyer = true; map.triggerRepaint(); return true;
      },
      montrer(o) { hauteurs = !!(o && o.hauteurs); visible = true; if (!map.getLayer('houle')) { const t = map.getStyle().layers.find(l => l.id === 'batiments3d' || l.type === 'symbol'); map.addLayer(calque, t && t.id); } map.triggerRepaint(); },
      cacher() { tour++; visible = false; clearTimeout(minuterie); app.retirer('houle'); res = null; grille = null; },
      lire(lon, lat) {
        if (!res) return null; const { G } = res, i = Math.floor((lon - G.bornes[0]) / (G.bornes[2] - G.bornes[0]) * G.w), y = S.versMerc(lon, lat)[1], j = Math.floor(((R - y) / (2 * R) - G.m[1]) / (G.m[3] - G.m[1]) * G.h); if (i < 0 || j < 0 || i >= G.w || j >= G.h) return null;
        const c = j * G.w + i; return G.d[c] > 0 ? { H: res.H[c], profondeur: G.d[c], cap: (Math.atan2(res.Ux[c], -res.Uy[c]) / RAD + 360) % 360, deferle: res.ecume[c] > 0.95 } : null;
      }
    };
  }
  S.houle = { creer };
})();
