/* Dessin des arbres en volume, sur la carte graphique. Ce module ne sait rien des cartes ni du LiDAR : on lui donne des
   arbres (position en mètres, hauteur, rayon du houppier, type, teinte) et une matrice, il les dessine.
   Les modèles viennent de relais/arbres3d.py (socle/arbres3d.bin et .webp, faits maison).

   Ce qui le rend léger :
   - un arbre n'est pas envoyé triangle par triangle : le modèle est chargé une fois, et chaque arbre n'est qu'une ligne
     dans un tableau (huit nombres) que la carte graphique relit ;
   - trois niveaux de détail, choisis à chaque image d'après la taille de l'arbre à l'écran : le modèle complet (300 à
     1 000 triangles) de tout près, un modèle réduit (60 à 200) à mi-distance, une simple image (2 triangles) au loin ;
   - les images du loin sont fabriquées sur l'appareil, une fois, à partir des modèles, sous quatre angles de vue ;
   - les arbres hors de la vue ne sont pas envoyés au dessin. */
(function () {
  'use strict';
  const PRES = 96, MOYEN = 30, MINI = 1.6;                 // hauteur à l'écran, en points réels : modèle complet, modèle réduit, image, rien
  const MAX_PRES = 260, MAX_MOYEN = 2200;                  // au-delà, les seuils se resserrent : la carte reste fluide en pleine forêt
  const VUES = [6, 32, 58, 84].map(d => d * Math.PI / 180), COL = 8, CASE = 128, CADRE = 1.34;
  const SOLEIL = (() => { const v = [-.52, .46, .72], n = Math.hypot(...v); return v.map(a => a / n); })();   // lumière du nord-ouest, celle des cartes : le relief ombré prend la même

  // Les rameaux nus de l'hiver : la case du feuillage est remplacée par celle de la ramure (dressée pour le peuplier, écailles et palmes ne perdent rien).
  const NU = `vec2 nu(vec2 t) { vec2 c = t * vec2(4., 3.5) - vec2(0., .0004), e = floor(c); return (c - e + vec2(u_dresse, 2.)) / vec2(4., 3.5); }
    bool tombe() { return fract(sin(float(gl_VertexID / 4) * 12.9898) * 43758.5453) < u_dresse * -.2 + .42; }`;   // une partie des plans tombe avec les feuilles : on voit au travers
  const LUMIERE = `
    const vec3 S = vec3(${SOLEIL.map(v => v.toFixed(4)).join(',')});
    vec3 eclairer(vec3 c, vec3 n, float l) { float d = dot(n, S) * .5 + .5; return c * (l * (.50 + .16 * n.z) + (.25 + .75 * l) * .78 * d * d * vec3(1.05, 1., .88)); }
    vec3 fondre(vec3 c, vec2 ton) { return min(mix(vec3(dot(c, vec3(.3, .59, .11))), c, ton.y) * ton.x, 1.); }`;
  const LIRE = `
    uniform highp sampler2D u_arbres; uniform mat4 u_m; uniform float u_couleurs, u_nb, u_dresse;
    layout(location=4) in uint a_n; ${NU}
    vec4 A, B; vec3 teinte;
    void lire() { int k = int(a_n) * 2; ivec2 p = ivec2(k % 1024, k / 1024); A = texelFetch(u_arbres, p, 0); B = texelFetch(u_arbres, p + ivec2(1, 0), 0);
      float t = u_couleurs > .5 ? B.w : B.z; teinte = vec3(floor(t / 65536.), floor(mod(t, 65536.) / 256.), mod(t, 256.)) / 255.; }`;
  const VS = `#version 300 es
    precision highp float; ${LIRE}
    layout(location=0) in vec3 a_p; layout(location=1) in float a_f; layout(location=2) in vec4 a_l; layout(location=3) in vec2 a_t;
    out vec2 v_t; out vec3 v_n; out float v_l; out vec3 v_c; invariant gl_Position;
    void main() { lire(); float c = cos(B.y), s = sin(B.y); mat2 r = mat2(c, s, -s, c); vec3 p = a_p * 2.; 
      vec3 q = vec3(r * p.xy * B.x, p.z * A.w); v_n = normalize(vec3(r * a_l.xyz.xy / B.x, a_l.z / A.w)); v_t = a_f > .5 && floor(B.y / 8.) >= u_nb ? nu(a_t) : a_t; v_l = a_l.w * .5 + .5; if (floor(B.y / 8.) >= u_nb) { v_l = mix(v_l, .72, .6); v_n = normalize(v_n + vec3(0., 0., 1.4)); } v_c = a_f > .5 ? teinte : vec3(-1.);
      gl_Position = u_m * vec4(A.xyz + q, 1.); if (a_f > .5 && floor(B.y / 8.) >= u_nb && tombe()) gl_Position = vec4(2., 2., 2., 1.); }`;
  const FS = `#version 300 es
    precision mediump float; uniform sampler2D u_img; uniform float u_op; uniform vec2 u_ton; in vec2 v_t; in vec3 v_n; in float v_l; in vec3 v_c; out vec4 o; ${LUMIERE}
    void main() { vec4 t = texture(u_img, v_t, -.4); vec2 g = fwidth(v_t) * vec2(1024., 896.); float a = t.a * (1. + .28 * max(0., log2(max(g.x, g.y)))); if (a < .42) discard;
      vec3 c = t.rgb / max(t.a, .05); if (v_c.x >= 0.) c = v_c * mix(vec3(dot(c, vec3(.3, .59, .11))), c, .30) * 2.35; o = vec4(fondre(eclairer(c, normalize(v_n), v_l), u_ton) * u_op, u_op); }`;
  // Fabrication des images du loin : le modèle vu de face sous un angle donné ; on garde la couleur et la lumière reçue, le soleil viendra au dessin.
  const VS_CUIRE = `#version 300 es
    precision highp float; uniform vec4 u_dim; uniform vec2 u_vue; uniform float u_nu, u_dresse; ${NU} layout(location=0) in vec3 a_p; layout(location=1) in float a_f; layout(location=2) in vec4 a_l; layout(location=3) in vec2 a_t; out vec2 v_t; out float v_l; out float v_f;
    void main() { vec3 p = a_p * 2. * vec3(u_dim.x, u_dim.x, u_dim.y); float haut = p.z * u_vue.x + p.y * u_vue.y, prof = p.z * u_vue.y - p.y * u_vue.x; v_t = a_f > .5 && u_nu > .5 ? nu(a_t) : a_t; v_l = a_l.w * .5 + .5; if (u_nu > .5) v_l = mix(v_l, 1., .75); v_f = a_f;
      gl_Position = vec4(p.x / (u_dim.x * ${CADRE}), (haut - u_dim.z) / u_dim.w * 2. - 1., -prof / (2. * (u_dim.x + u_dim.y)), 1.); if (a_f > .5 && u_nu > .5 && tombe()) gl_Position = vec4(2., 2., 2., 1.); }`;
  const FS_CUIRE = `#version 300 es
    precision mediump float; uniform sampler2D u_img; in vec2 v_t; in float v_l; in float v_f; out vec4 o;
    void main() { vec4 t = texture(u_img, v_t); vec2 g = fwidth(v_t) * vec2(1024., 896.); float a = t.a * (1. + .28 * max(0., log2(max(g.x, g.y)))); if (a < .42) discard; vec3 c = t.rgb / max(t.a, .05); o = vec4(c * (.42 + .58 * v_l) * (v_f > .5 ? 1. : .62), 1.); }`;
  // L'image du loin, tournée vers l'œil. Elle est tirée vers l'œil pour la profondeur seulement : vue d'en haut, sa moitié basse passerait sinon sous le sol.
  const VS_LOIN = `#version 300 es
    precision highp float; ${LIRE}
    uniform vec3 u_oeil; uniform vec2 u_types; out vec2 v_t; out vec3 v_c; out vec2 v_q; out vec3 v_d, v_h, v_v; out float v_nu;
    const float ANG[4] = float[4](${VUES.map(v => v.toFixed(4)).join(',')});
    void main() { lire(); vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); float type = floor(B.y / 8.); v_nu = type >= u_nb ? 1. : 0.; vec3 v = u_oeil - (A.xyz + vec3(0., 0., A.w * .5)); float el = atan(v.z, length(v.xy)); v = normalize(v);
      vec3 d = normalize(vec3(-v.y, v.x, 0.)), h = cross(v, d); int e = el < ${((VUES[0] + VUES[1]) / 2).toFixed(4)} ? 0 : el < ${((VUES[1] + VUES[2]) / 2).toFixed(4)} ? 1 : el < ${((VUES[2] + VUES[3]) / 2).toFixed(4)} ? 2 : 3;
      float c = cos(ANG[e]), s = sin(ANG[e]), bas = -B.x * s * ${CADRE}, total = A.w * c + 2. * B.x * s * ${CADRE}; float mir = fract(B.y) < .5 ? -1. : 1.;
      vec3 p = A.xyz + d * (q.x * 2. - 1.) * B.x * ${CADRE} * mir + h * (bas + q.y * total);
      v_q = vec2((q.x * 2. - 1.) * mir, q.y * 2. - 1.); v_d = d; v_h = h; v_v = v; v_c = teinte; float k = type * 4. + float(e); vec2 cel = vec2(mod(k, ${COL}.), floor(k / ${COL}.));
      v_t = (cel + mix(vec2(.012), vec2(.988), q)) / vec2(${COL}., u_types.y);
      vec4 g = u_m * vec4(p, 1.), f = u_m * vec4(p + v * (B.x + A.w * .35 * s), 1.); g.z = f.z / f.w * g.w; gl_Position = g; }`;
  const FS_LOIN = `#version 300 es
    precision mediump float; uniform sampler2D u_img; uniform float u_op; uniform vec2 u_ton; in vec2 v_t; in vec3 v_c; in vec2 v_q; in vec3 v_d, v_h, v_v; in float v_nu; out vec4 o; ${LUMIERE}
    void main() { vec4 t = texture(u_img, v_t, -.5); if (t.a < .24) discard; vec3 c = t.rgb / t.a; vec2 q = v_q * .85; vec3 n = normalize(v_d * q.x + v_h * q.y + v_v * sqrt(max(.05, 1. - dot(q, q))) + vec3(0., 0., .35 + 1.3 * v_nu));
      o = vec4(fondre(eclairer(v_c * mix(vec3(dot(c, vec3(.3, .59, .11))), c, .30) * (2.08 - .16 * v_v.z), n, .80 + .12 * v_nu), u_ton) * u_op, u_op); }`;

  let donnees = null;
  // Modèles et planche : un seul téléchargement par page, partagé.
  function charger(base, suffixe) {
    if (!donnees) donnees = (async () => {
      const [b, im] = await Promise.all([
        fetch(base + 'arbres3d.bin' + (suffixe || '')).then(r => { if (!r.ok) throw new Error('modèles ' + r.status); return r.arrayBuffer(); }),
        fetch(base + 'arbres3d.webp' + (suffixe || '')).then(r => { if (!r.ok) throw new Error('feuillages ' + r.status); return r.blob(); }).then(x => createImageBitmap(x, { premultiplyAlpha: 'premultiply' }))]);
      const n = new DataView(b).getUint32(4, true), t = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), o = 8 + n;
      t.rang = {}; t.types.forEach((x, k) => { t.rang[x.cle] = k; x.rvb = parseInt(x.teinte.slice(1), 16); });
      return Object.assign(t, { v: new Uint8Array(b, o, t.sommets * 16), i: new Uint8Array(b, o + t.sommets * 16, t.indices * 2), image: im });
    })().catch(e => { donnees = null; throw e; });
    return donnees;
  }

  function programme(gl, vs, fs) {
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  }
  // Inverse d'une matrice 4 × 4 (colonnes), pour retrouver l'œil.
  function inverse(m) {
    const a = Array.from({ length: 4 }, (_, i) => [m[i], m[4 + i], m[8 + i], m[12 + i], +(i === 0), +(i === 1), +(i === 2), +(i === 3)]);
    for (let c = 0; c < 4; c++) { let p = c; for (let i = c + 1; i < 4; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c]; if (!d) return null; for (let j = 0; j < 8; j++) a[c][j] /= d; for (let i = 0; i < 4; i++) if (i !== c) { const f = a[i][c]; for (let j = 0; j < 8; j++) a[i][j] -= f * a[c][j]; } }
    return a.map(l => l.slice(4));   // lignes
  }

  function creer(gl, t) {
    const T = t.types.length, CADUCS = t.types.map((x, k) => x.caduc ? k : -1).filter(k => k >= 0), RANGS = Math.ceil((T + CADUCS.length) * 4 / COL), DRESSE = k => t.types[k].caduc === 2 ? 1 : 0;   // rangs T et suivants : les mêmes arbres sans leurs feuilles
    const pro = programme(gl, VS, FS), loin = programme(gl, VS_LOIN, FS_LOIN);
    const tampon = (cible, d) => { const b = gl.createBuffer(); gl.bindBuffer(cible, b); gl.bufferData(cible, d, gl.STATIC_DRAW); return b; };
    gl.bindVertexArray(null);
    const vbo = tampon(gl.ARRAY_BUFFER, t.v), ibo = tampon(gl.ELEMENT_ARRAY_BUFFER, t.i), nbo = gl.createBuffer(), vao = gl.createVertexArray(), vaoLoin = gl.createVertexArray();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    for (const [k, n, ty, norme, o] of [[0, 3, gl.SHORT, true, 0], [1, 1, gl.SHORT, false, 6], [2, 4, gl.BYTE, true, 8], [3, 2, gl.UNSIGNED_SHORT, true, 12]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, ty, norme, 16, o); }
    gl.bindBuffer(gl.ARRAY_BUFFER, nbo); gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(vaoLoin); gl.bindBuffer(gl.ARRAY_BUFFER, nbo); gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(4, 1); gl.bindVertexArray(null);
    const texture = (min, mag) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const img = texture(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.image); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5); gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const tab = texture(gl.NEAREST, gl.NEAREST); let vues = null;

    function cuire() {
      const p = programme(gl, VS_CUIRE, FS_CUIRE), W = COL * CASE, H = RANGS * CASE, fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), fb0 = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp0 = gl.getParameter(gl.VIEWPORT), dr = gl.getParameter(gl.DEPTH_RANGE);
      vues = texture(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, vues, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.depthRange(0, 1);
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(p.p); gl.bindVertexArray(vao); gl.disableVertexAttribArray(4); gl.bindTexture(gl.TEXTURE_2D, img); gl.uniform1i(p.u.u_img, 0);
      [...t.types.keys(), ...CADUCS].forEach((type, k) => VUES.forEach((a, e) => { const x = t.types[type], n = k * 4 + e, c = Math.cos(a), s = Math.sin(a); gl.viewport(n % COL * CASE, Math.floor(n / COL) * CASE, CASE, CASE); gl.uniform4f(p.u.u_dim, x.r, x.h, -x.r * s * CADRE, x.h * c + 2 * x.r * s * CADRE); gl.uniform2f(p.u.u_vue, c, s); gl.uniform1f(p.u.u_nu, k >= T ? 1 : 0); gl.uniform1f(p.u.u_dresse, DRESSE(type)); const l = x.lod[0]; pointer(l[0]); gl.drawElements(gl.TRIANGLES, l[3], gl.UNSIGNED_SHORT, l[2] * 2); }));
      gl.enableVertexAttribArray(4); gl.bindFramebuffer(gl.FRAMEBUFFER, fb0); gl.viewport(...vp0); gl.depthRange(dr[0], dr[1]); gl.bindTexture(gl.TEXTURE_2D, vues); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4); gl.generateMipmap(gl.TEXTURE_2D);
      gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteProgram(p.p);
    }
    // Les indices d'un modèle comptent depuis son premier sommet : on y fait pointer les attributs.
    const pointer = s => { gl.bindBuffer(gl.ARRAY_BUFFER, vbo); const o = s * 16; gl.vertexAttribPointer(0, 3, gl.SHORT, true, 16, o); gl.vertexAttribPointer(1, 1, gl.SHORT, false, 16, o + 6); gl.vertexAttribPointer(2, 4, gl.BYTE, true, 16, o + 8); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, 16, o + 12); };

    let n = 0, D = new Float32Array(0), types = new Uint8Array(0), groupe = new Uint8Array(0), sale = false, liste = new Uint32Array(0), rang = new Uint8Array(0), serre = 1;
    const compte = new Uint32Array(T * 2 + 2), debut = new Uint32Array(T * 2 + 2), stats = { arbres: 0, vus: 0, pres: 0, moyen: 0, loin: 0, triangles: 0 };
    return {
      stats, nombre: () => n,
      /* arbres : [{ x, y, z, h, r, type (rang), cap (radians), nu (sans feuilles), rvb, rvb2, groupe }] ; x, y, z en mètres depuis l'origine de la matrice.
         rvb2 : une seconde couleur, au choix du dessin (par classe de hauteur, par exemple). groupe : ce que l'on peut masquer. */
      poser(arbres) {
        n = arbres.length; const lignes = Math.max(1, Math.ceil(n * 2 / 1024)); D = new Float32Array(lignes * 1024 * 4); types = new Uint8Array(n); groupe = new Uint8Array(n); liste = new Uint32Array(n); rang = new Uint8Array(n);
        arbres.forEach((a, k) => { const o = k * 8, x = t.types[a.type]; types[k] = a.type; groupe[k] = a.groupe || 0; D[o] = a.x; D[o + 1] = a.y; D[o + 2] = a.z; D[o + 3] = a.h; D[o + 4] = a.r; D[o + 5] = (a.nu && x.caduc ? T + CADUCS.indexOf(a.type) : a.type) * 8 + ((a.cap || 0) % 6.2831853); D[o + 6] = a.rvb == null ? x.rvb : a.rvb; D[o + 7] = a.rvb2 == null ? 0 : a.rvb2; });
        sale = true;
      },
      hauteurs(z) { for (let k = 0; k < n; k++) D[k * 8 + 2] = z[k]; sale = true; },
      // m : matrice (16 nombres, colonnes) des mètres locaux vers l'écran. o.ton : [clarté, saturation], pour accorder les arbres au fond.
      dessiner(m, o) {
        o = o || {}; if (!n) return stats;
        if (!vues) cuire();
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tab);
        if (sale) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, D.length / 4096, 0, gl.RGBA, gl.FLOAT, D); sale = false; }
        // Tri : hors de la vue, trop petit, au loin, à mi-distance, tout près.
        const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, ex = Math.hypot(m[0], m[4], m[8]) * W / 2, mx = Math.hypot(m[0], m[4], m[8]), my = Math.hypot(m[1], m[5], m[9]), masques = o.masques, LOIN = T * 2; compte.fill(0); let vus = 0, np = 0, nm = 0;
        const sp = PRES * serre, sm = MOYEN * serre;
        for (let k = 0, i = 0; k < n; k++, i += 8) {
          rang[k] = 255; if (masques && masques.has(groupe[k])) continue;
          const x = D[i], y = D[i + 1], h = D[i + 3], r = D[i + 4], z = D[i + 2] + h / 2, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= 0) continue;
          const g = h > r ? h : r, cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13]; if (cx > w + mx * g || cx < -w - mx * g || cy > w + my * g || cy < -w - my * g) continue;
          const px = (h > 1.6 * r ? h : 1.6 * r) * ex / w * (.92 + .16 * ((k * 7919 % 97) / 97)); if (px < MINI) continue;   // un peu de désordre dans le seuil : pas de front visible où les arbres changent tous ensemble
          const c = px > sp ? (np++, types[k] * 2) : px > sm ? (nm++, types[k] * 2 + 1) : LOIN; rang[k] = c; compte[c]++; vus++;
        }
        if (np > MAX_PRES || nm > MAX_MOYEN) serre = Math.min(4, serre * 1.12); else if (serre > 1 && np < MAX_PRES * .7 && nm < MAX_MOYEN * .7) serre = Math.max(1, serre / 1.06);
        Object.assign(stats, { arbres: n, vus, pres: np, moyen: nm, loin: compte[LOIN], triangles: compte[LOIN] * 2 }); if (!vus) return stats;
        debut[0] = 0; for (let c = 1; c <= LOIN; c++) debut[c] = debut[c - 1] + compte[c - 1]; const f = debut.slice(); for (let k = 0; k < n; k++) if (rang[k] !== 255) liste[f[rang[k]]++] = k;
        gl.bindBuffer(gl.ARRAY_BUFFER, nbo); gl.bufferData(gl.ARRAY_BUFFER, liste.subarray(0, vus), gl.STREAM_DRAW);
        const mat = new Float32Array(m), op = o.opacite == null ? 1 : o.opacite, ton = o.ton || [1, 1], inv = inverse(m), oeil = inv && inv.map(l => l[2]); const q = oeil ? oeil.slice(0, 3).map(v => v / oeil[3]) : [0, 0, 1e6];
        gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        const passe = (couleur) => {
          gl.colorMask(couleur, couleur, couleur, couleur); if (couleur && op < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, img); gl.useProgram(pro.p); gl.bindVertexArray(vao);
          gl.uniformMatrix4fv(pro.u.u_m, false, mat); gl.uniform1i(pro.u.u_img, 0); gl.uniform1i(pro.u.u_arbres, 1); gl.uniform1f(pro.u.u_op, op); gl.uniform1f(pro.u.u_nb, T); gl.uniform2f(pro.u.u_ton, ton[0], ton[1]); gl.uniform1f(pro.u.u_couleurs, o.couleurs ? 1 : 0);
          for (let c = 0; c < LOIN; c++) { if (!compte[c]) continue; const l = t.types[c >> 1].lod[c & 1]; gl.uniform1f(pro.u.u_dresse, DRESSE(c >> 1)); pointer(l[0]); gl.bindBuffer(gl.ARRAY_BUFFER, nbo); gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_INT, 4, debut[c] * 4); gl.drawElementsInstanced(gl.TRIANGLES, l[3], gl.UNSIGNED_SHORT, l[2] * 2, compte[c]); if (couleur) stats.triangles += compte[c] * l[3] / 3; }
          if (compte[LOIN]) { gl.bindTexture(gl.TEXTURE_2D, vues); gl.useProgram(loin.p); gl.bindVertexArray(vaoLoin); gl.uniformMatrix4fv(loin.u.u_m, false, mat); gl.uniform1i(loin.u.u_img, 0); gl.uniform1i(loin.u.u_arbres, 1); gl.uniform1f(loin.u.u_op, op); gl.uniform1f(loin.u.u_nb, T); gl.uniform2f(loin.u.u_ton, ton[0], ton[1]); gl.uniform1f(loin.u.u_couleurs, o.couleurs ? 1 : 0); gl.uniform3f(loin.u.u_oeil, ...q); gl.uniform2f(loin.u.u_types, T, RANGS);
            gl.bindBuffer(gl.ARRAY_BUFFER, nbo); gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_INT, 4, debut[LOIN] * 4); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, compte[LOIN]); }
        };
        if (op < 1) passe(false);   // la profondeur d'abord : un arbre un peu transparent laisse voir la carte, pas l'intérieur de son feuillage ni l'arbre de derrière
        passe(true); gl.bindVertexArray(null); gl.colorMask(true, true, true, true); gl.activeTexture(gl.TEXTURE0); return stats;
      },
      liberer() { for (const b of [vbo, ibo, nbo]) gl.deleteBuffer(b); for (const v of [vao, vaoLoin]) gl.deleteVertexArray(v); for (const x of [img, tab, vues]) if (x) gl.deleteTexture(x); gl.deleteProgram(pro.p); gl.deleteProgram(loin.p); }
    };
  }
  window.Arbres3D = { charger, creer };
})();
