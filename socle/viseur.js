/* Viseur : l'image que verra une caméra posée en l'air, dessinée à part de la carte, dans le cadre exact de l'appareil.

   Le relief de l'IGN est lu en trois carrés emboîtés (le voisinage de la prise, les alentours, l'horizon), chacun habillé de la
   photo aérienne ; le soleil de l'heure choisie l'éclaire, avec les ombres portées par le relief et par ce que le modèle de
   surface connaît (arbres, bâtiments) dans le premier carré. Rien ne tourne en continu : une image n'est dessinée que si
   quelque chose change.

     const v = S.viseur.creer(canvas)            v.muet : pas d'image sur cet appareil (sans WebGL 2) ; les altitudes et les visées restent justes
     await v.lieu(app, { centre, rayon, photo })  lit le relief et la photo ; l'image s'affine à mesure (v.surPhoto(rang), négatif si elle manque)
     v.soleil(azimut, hauteur)                    degrés, azimut depuis le nord
     v.rendre({ lon, lat, z, cap, nac, th, tv })  z en mètres au-dessus de la mer ; th, tv : tangentes des demi-angles du cadre
     v.projeter(lon, lat, z)                      { x, y } entre 0 et 1 dans la dernière image, ou null derrière la caméra
     v.altitude(lon, lat)                         { sol, dessus } dans le relief lu ; v.libre(a, b) : rien entre deux points ?

   Les nuages, les reflets de l'eau et ce qui a changé depuis la photo n'y sont pas. */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180;
  const WMS = 'https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&FORMAT=image/jpeg&CRS=EPSG:3857';

  const SOL_V = `#version 300 es
  precision highp float;
  layout(location=0) in float aZ; layout(location=1) in vec3 aN;
  uniform ivec2 uDim; uniform vec4 uCadre; uniform vec3 uCam; uniform mat3 uRep; uniform vec2 uTan;
  out vec2 vUv; out vec3 vPos; out vec3 vN;
  void main() {
    ivec2 ij = ivec2(gl_VertexID % uDim.x, gl_VertexID / uDim.x);
    vUv = (vec2(ij) + 0.5) / vec2(uDim);
    vec3 p = vec3(mix(uCadre.x, uCadre.z, vUv.x), mix(uCadre.w, uCadre.y, vUv.y), aZ);
    vPos = p; vN = aN; vec3 d = uRep * (p - uCam);          // droite, haut, devant
    float n = 3.0, f = 60000.0;
    gl_Position = vec4(d.x / uTan.x, d.y / uTan.y, (d.z * (f + n) - 2.0 * f * n) / (f - n), d.z);
  }`;
  // Couleur du ciel dans une direction : la même sert au ciel et à la brume, l'horizon se fond donc dans l'air.
  const CIEL = `
  uniform vec3 uSoleil; uniform float uJour, uDore;
  vec3 ciel(vec3 d, float astre) {
    float h = max(d.z, 0.0), az = dot(normalize(d.xy + 1e-5), normalize(uSoleil.xy + 1e-5)) * 0.5 + 0.5;
    vec3 haut = mix(vec3(0.03, 0.05, 0.11), vec3(0.10, 0.24, 0.55), uJour), bas = mix(vec3(0.07, 0.09, 0.16), vec3(0.50, 0.65, 0.80), uJour);
    bas = mix(bas, mix(vec3(0.42, 0.36, 0.42), vec3(0.98, 0.52, 0.22), az * az), uDore * 0.85);
    vec3 c = mix(bas, haut, 1.0 - exp(-h * 4.5));
    float s = max(dot(d, uSoleil), 0.0); vec3 feu = mix(vec3(1.0, 0.93, 0.80), vec3(1.0, 0.60, 0.25), uDore);
    return c + feu * (0.22 * pow(s, 12.0) + astre * (0.5 * pow(s, 180.0) + 9.0 * smoothstep(0.99988, 0.99996, s))) * smoothstep(-0.03, 0.03, uSoleil.z);
  }
  vec3 tirage(vec3 c) { c = c / (c * 0.32 + 0.82); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }`;
  const SOL_F = `#version 300 es
  precision highp float;
  in vec2 vUv; in vec3 vPos; in vec3 vN; out vec4 sortie;
  uniform sampler2D uPhoto, uJourMap; uniform vec4 uTrou; uniform vec3 uCam, uFeu; uniform float uAPhoto, uExpo, uAmb, uBlanc;
  ${CIEL}
  void main() {
    if (vPos.x > uTrou.x && vPos.x < uTrou.z && vPos.y > uTrou.y && vPos.y < uTrou.w) discard;   // un carré plus fin passe ici
    vec3 n = normalize(vN), a = texture(uPhoto, vUv).rgb;
    vec3 terre = mix(vec3(0.10, 0.13, 0.06), vec3(0.16, 0.13, 0.10), smoothstep(0.75, 0.5, n.z));
    float y = dot(a, vec3(0.25, 0.65, 0.10));
    if (vPos.z < 0.4 || (vPos.z < 3.0 && ((a.b > a.g * 0.97 && y < 0.2) || y > 0.97))) {   // la mer, vagues comprises : la photo tire au violet, et au large elle s'arrête (blanc uni) ; la mer, elle, continue
      vec3 g = textureLod(uPhoto, vUv, 4.0).rgb; a = mix(a, vec3(0.30, 0.95, 1.30) * y + vec3(0.003, 0.012, 0.020), 0.75 * smoothstep(0.30, 0.08, y));
      a = mix(a, vec3(0.013, 0.048, 0.074), uAPhoto < 0.5 ? 1.0 : smoothstep(uBlanc, uBlanc + 0.2, min(g.r, min(g.g, g.b))));
    } else a = mix(terre, mix(terre * 0.26, a * (1.0 + 1.1 * exp(-20.0 * y)), smoothstep(0.0, 0.035, y)), uAPhoto);   // la photo a déjà ses ombres : on les relève, pour ne pas les compter deux fois
    float jour = texture(uJourMap, vUv).r, l = max(dot(n, uSoleil), 0.0) * jour;
    vec3 amb = mix(vec3(0.62, 0.78, 1.0), vec3(0.80, 0.78, 0.92), uDore) * uAmb * (0.72 + 0.28 * n.z);
    vec3 c = a * (amb + uFeu * l) * uExpo;
    vec3 v = vPos - uCam; float d = length(v), b = 1.0 - exp(-d * 0.000042 - pow(d / 30000.0, 2.0));
    vec3 dir = v / d; c = mix(c, ciel(normalize(vec3(dir.xy, max(dir.z, 0.02))), 0.0), b);
    sortie = vec4(tirage(c), 1.0);
  }`;
  const CIEL_V = `#version 300 es
  precision highp float; uniform vec2 uTan; uniform mat3 uRep; out vec3 vD;
  void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vD = transpose(uRep) * vec3(p * uTan, 1.0); gl_Position = vec4(p, 0.99999, 1.0); }`;
  const CIEL_F = `#version 300 es
  precision highp float; in vec3 vD; out vec4 sortie; uniform vec3 uCam, uFeu; uniform float uExpo, uAmb; ${CIEL}
  void main() {
    vec3 d = normalize(vD), c = ciel(d, 1.0);
    if (d.z < 0.0 && uCam.z > 1.0) {   // sous l'horizon, au-delà du dernier carré de relief : la mer, sinon une bande blanche restait entre elle et le ciel
      float l = uCam.z / -d.z, b = 1.0 - exp(-l * 0.000042 - pow(l / 30000.0, 2.0));
      vec3 m = vec3(0.013, 0.048, 0.074) * (mix(vec3(0.62, 0.78, 1.0), vec3(0.80, 0.78, 0.92), uDore) * uAmb + uFeu * max(uSoleil.z, 0.0)) * uExpo;
      c = mix(m, ciel(normalize(vec3(d.xy, 0.02)), 0.0), b);
    }
    sortie = vec4(tirage(c), 1.0);
  }`;

  function creer(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    let niveaux = [], tour = 0, origine = null, vu = null, sol = { az: 60, h: 45 }, prog, progC, muet = !gl, perdu = !gl, aniso = null, demande = 0, pose = 1;
    const idx = new Map();

    function monter(vs, fs) {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('viseur : ' + gl.getProgramInfoLog(p));
      const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    }
    function preparer() { prog = monter(SOL_V, SOL_F); progC = monter(CIEL_V, CIEL_F); aniso = gl.getExtension('EXT_texture_filter_anisotropic'); idx.clear(); for (const n of niveaux) { n.gl = null; } }
    if (gl) try { preparer(); } catch (e) { console.error(e); muet = perdu = true; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); perdu = true; });
    canvas.addEventListener('webglcontextrestored', () => { perdu = false; preparer(); redire(); });

    // Les carrés, du plus fin au plus large, en mètres autour de l'origine : l'est vers x, le nord vers y.
    const local = (x, y) => [(x - origine.x) * origine.c, (y - origine.y) * origine.c];
    const localDe = (lon, lat) => { const [x, y] = S.versMerc(lon, lat); return local(x, y); };
    function lire(n, tab, x, y) {
      const fi = (x - n.cadre[0]) / (n.cadre[2] - n.cadre[0]) * n.w - 0.5, fj = (n.cadre[3] - y) / (n.cadre[3] - n.cadre[1]) * n.h - 0.5;
      const i = Math.max(0, Math.min(n.w - 2, Math.floor(fi))), j = Math.max(0, Math.min(n.h - 2, Math.floor(fj))), u = Math.max(0, Math.min(1, fi - i)), v = Math.max(0, Math.min(1, fj - j)), a = j * n.w + i;
      return (tab[a] * (1 - u) + tab[a + 1] * u) * (1 - v) + (tab[a + n.w] * (1 - u) + tab[a + n.w + 1] * u) * v;
    }
    const dans = (n, x, y, m) => x > n.cadre[0] + m && x < n.cadre[2] - m && y > n.cadre[1] + m && y < n.cadre[3] - m;
    const hauteur = (x, y, sol) => { for (const n of niveaux) if (dans(n, x, y, n.pas)) return lire(n, sol ? n.zs : n.z, x, y); return 0; };

    function niveau(g, gs) {
      const [x0, y0] = local(g.x0, g.y0), [x1, y1] = local(g.x1, g.y1), w = g.w, h = g.h, z = new Float32Array(w * h), zs = new Float32Array(w * h);
      for (let k = 0; k < z.length; k++) { zs[k] = g.z[k] === g.z[k] ? g.z[k] : 0; const e = gs && gs.z[k] - zs[k]; z[k] = e > 0.5 && e < 60 && zs[k] > 0.6 ? e : 0; }
      // Arbres et bâtiments : leur hauteur au-dessus du sol, adoucie. Brute, la forêt d'un versant raide se hérissait de piquants.
      if (gs) for (let f = 0; f < 2; f++) { const q = z.slice(); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; z[k] = (q[k] * 4 + (q[k - 1] + q[k + 1] + q[k - w] + q[k + w]) * 2 + q[k - w - 1] + q[k - w + 1] + q[k + w - 1] + q[k + w + 1]) / 16; } }
      let zmax = 0; for (let k = 0; k < z.length; k++) { z[k] += zs[k]; if (z[k] > zmax) zmax = z[k]; }
      const pas = (x1 - x0) / w, N = new Int8Array(w * h * 4);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const k = j * w + i, a = i ? k - 1 : k, b = i < w - 1 ? k + 1 : k, c = j ? k - w : k, d = j < h - 1 ? k + w : k;
        const nx = -(z[b] - z[a]) / (((b - a) || 1) * pas), ny = -(z[c] - z[d]) / (((d - c) / w || 1) * pas), l = 127 / Math.hypot(nx, ny, 1);
        N[4 * k] = nx * l; N[4 * k + 1] = ny * l; N[4 * k + 2] = l;
      }
      return { w, h, z, zs, N, zmax, pas, cadre: [x0, y0, x1, y1], merc: [g.x0, g.y0, g.x1, g.y1], jour: new Uint8Array(w * h).fill(255), photo: null, gl: null, ombreDe: null };
    }

    /* Ombres : depuis chaque maille, on remonte vers le soleil à travers le carré le plus fin qui contient le rayon. finesse = 2
       n'en calcule qu'une sur quatre, le temps qu'un doigt promène l'heure. */
    function ombrer(n, finesse) {
      const { w, h, z, jour } = n, cle = sol.az.toFixed(1) + ',' + sol.h.toFixed(1); if (n.ombreDe === cle + '/1' || n.ombreDe === cle + '/' + finesse) return false; n.ombreDe = cle + '/' + finesse;
      if (sol.h <= 0) { jour.fill(0); return true; }
      const dx = Math.sin(sol.az * RAD), dy = Math.cos(sol.az * RAD), tan = Math.tan(sol.h * RAD), rang = niveaux.indexOf(n), zmax = Math.max(...niveaux.map(q => q.zmax));
      const tmp = new Uint8Array(w * h);
      for (let j = 0; j < h; j += finesse) for (let i = 0; i < w; i += finesse) {
        const k = j * w + i, x0 = n.cadre[0] + (i + 0.5) * n.pas, y0 = n.cadre[3] - (j + 0.5) * n.pas, z0 = z[k] + 0.4 + n.pas * 0.05; let r = rang, q = n, l = 255;
        for (let t = n.pas * 1.1; ;) {
          const x = x0 + dx * t, y = y0 + dy * t, zr = z0 + tan * t; if (zr > zmax) break;
          while (q && !dans(q, x, y, q.pas)) q = niveaux[++r]; if (!q) break;
          const e = lire(q, q.z, x, y) - zr; if (e > 0) { l = 0; break; }
          t += Math.max(q.pas * 0.9, t * 0.045);
        }
        if (finesse === 1) tmp[k] = l; else for (let b = 0; b < finesse && j + b < h; b++) for (let a = 0; a < finesse && i + a < w; a++) tmp[k + b * w + a] = l;
      }
      // Un léger flou : le soleil n'est pas un point, et la maille ne se voit plus.
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, a = i ? 1 : 0, b = i < w - 1 ? 1 : 0, c = j ? w : 0, d = j < h - 1 ? w : 0; jour[k] = (tmp[k] * 2 + tmp[k - a] + tmp[k + b] + tmp[k - c] + tmp[k + d]) / 6; }
      return true;
    }

    function indices(w, h) {
      const cle = w + 'x' + h; if (idx.has(cle)) return idx.get(cle);
      const t = new Uint32Array((w - 1) * (h - 1) * 6); let o = 0;
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; t[o++] = a; t[o++] = a + w; t[o++] = a + 1; t[o++] = a + 1; t[o++] = a + w; t[o++] = a + w + 1; }
      const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, t, gl.STATIC_DRAW); const r = { b, n: t.length }; idx.set(cle, r); return r;
    }
    function texture(lisse) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, lisse ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
    function charger(n) {
      if (n.gl) return n.gl;
      const vao = gl.createVertexArray(), i = indices(n.w, n.h); gl.bindVertexArray(vao);
      const bz = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bz); gl.bufferData(gl.ARRAY_BUFFER, n.z, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
      const bn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferData(gl.ARRAY_BUFFER, n.N, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i.b); gl.bindVertexArray(null);
      return (n.gl = { vao, bz, bn, nb: i.n, tj: texture(false), tp: null, jour: null });
    }
    function liberer(n) { if (!n.gl) return; gl.deleteVertexArray(n.gl.vao); gl.deleteBuffer(n.gl.bz); gl.deleteBuffer(n.gl.bn); gl.deleteTexture(n.gl.tj); if (n.gl.tp) gl.deleteTexture(n.gl.tp); n.gl = null; if (n.photo && n.photo.close) n.photo.close(); }

    // Repère de la caméra : droite, haut, devant (en lignes ; WebGL le lit en colonnes, d'où l'ordre).
    function repere(cap, nac) {
      const sA = Math.sin(cap * RAD), cA = Math.cos(cap * RAD), sT = Math.sin(nac * RAD), cT = Math.cos(nac * RAD);
      return { d: [cA, -sA, 0], h: [-sA * sT, -cA * sT, cT], f: [sA * cT, cA * cT, sT] };
    }
    function dessiner(finesse) {
      if (perdu || !vu || !niveaux.length) return false;
      const w = canvas.width, h = canvas.height, [cx, cy] = localDe(vu.lon, vu.lat), r = repere(vu.cap, vu.nac), rep = [r.d[0], r.h[0], r.f[0], r.d[1], r.h[1], r.f[1], r.d[2], r.h[2], r.f[2]];
      const sA = sol.az * RAD, sH = sol.h * RAD, vS = [Math.sin(sA) * Math.cos(sH), Math.cos(sA) * Math.cos(sH), Math.sin(sH)];
      const jour = Math.max(0, Math.min(1, (sol.h + 5) / 13)), dore = Math.max(0, Math.min(1, 1 - Math.abs(sol.h - 1.5) / 11)), force = Math.max(0, Math.min(1, (sol.h + 0.6) / 8));
      const feu = [1, 0.96 - 0.30 * dore, 0.90 - 0.58 * dore].map(c => c * 2.15 * force), amb = 0.10 + 0.34 * jour;
      // L'appareil s'expose sur la scène : le soir, il ouvre.
      const expo = 1.34 / (amb * 0.8 + 2.15 * force * (0.22 + 0.62 * Math.max(0, vS[2]))) * pose;
      gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(null);
      const commun = u => { gl.uniform3f(u.uCam, cx, cy, vu.z); gl.uniform3fv(u.uFeu, feu); gl.uniform1f(u.uAmb, amb); gl.uniform1f(u.uExpo, expo); gl.uniformMatrix3fv(u.uRep, false, rep); gl.uniform2f(u.uTan, vu.th, vu.tv); gl.uniform3fv(u.uSoleil, vS); gl.uniform1f(u.uJour, jour); gl.uniform1f(u.uDore, dore * (sol.h > -4 ? 1 : 0)); };
      gl.useProgram(progC.p); commun(progC.u); gl.depthMask(false); gl.depthFunc(gl.ALWAYS); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      gl.useProgram(prog.p); commun(prog.u); gl.uniform1i(prog.u.uPhoto, 0); gl.uniform1i(prog.u.uJourMap, 1);
      niveaux.forEach((n, i) => {
        const g = charger(n);
        if (ombrer(n, finesse || 1) || !g.jour) { g.jour = true; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, g.tj); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n.w, n.h, 0, gl.RED, gl.UNSIGNED_BYTE, n.jour); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
        gl.activeTexture(gl.TEXTURE0);
        if (n.photo && !g.tp) { g.tp = texture(true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, n.photo); gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
        gl.bindTexture(gl.TEXTURE_2D, g.tp || g.tj); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, g.tj);
        gl.uniform1f(prog.u.uAPhoto, g.tp ? 1 : 0); gl.uniform1f(prog.u.uBlanc, i ? 0.16 : 0.7); gl.uniform2i(prog.u.uDim, n.w, n.h); gl.uniform4f(prog.u.uCadre, ...n.cadre);
        const p = niveaux[i - 1], m = p ? n.pas * 1.6 : 0; if (p) gl.uniform4f(prog.u.uTrou, p.cadre[0] + m, p.cadre[1] + m, p.cadre[2] - m, p.cadre[3] - m); else gl.uniform4f(prog.u.uTrou, 0, 0, 0, 0);
        gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.nb, gl.UNSIGNED_INT, 0);
      });
      gl.bindVertexArray(null);
      return true;
    }
    /* L'exposition automatique : dans une ravine à l'ombre, l'appareil ouvre, sinon l'image serait noire. On lit sept lignes de l'image
       qui vient d'être dessinée. Vrai si la pose a changé et qu'il faut redessiner. */
    let lignes = null;
    function mesurer() {
      const w = canvas.width, h = canvas.height; if (!lignes || lignes.length !== w * 4) lignes = new Uint8Array(w * 4); let t = 0, n = 0;
      for (let i = 1; i < 8; i++) { gl.readPixels(0, Math.floor(h * i / 8), w, 1, gl.RGBA, gl.UNSIGNED_BYTE, lignes); for (let k = 0; k < lignes.length; k += 16) { t += lignes[k] * 0.3 + lignes[k + 1] * 0.59 + lignes[k + 2] * 0.11; n++; } }
      const veut = Math.max(1, Math.min(3.2, pose * Math.pow(92 / Math.max(6, t / n), 1.5))), change = Math.abs(Math.log(veut / pose)) > 0.07; if (change) pose = veut; return change;
    }
    let affine = 0, reste = 0;
    function redire(finesse, suite) {
      if (!suite) reste = 3;
      if (!demande) demande = requestAnimationFrame(() => { demande = 0; if (!dessiner(redire.f)) return; if (redire.f === 1 && reste-- > 0 && mesurer()) redire(1, true); if (api.surImage) api.surImage(); });
      redire.f = finesse || 1; clearTimeout(affine); if (finesse > 1) affine = setTimeout(() => redire(1), 160);
    }

    const api = {
      surImage: null, surPhoto: null, get muet() { return muet; }, get pret() { return niveaux.length > 0; }, get photo() { return niveaux.length > 0 && !!niveaux[0].photo; }, get niveaux() { return niveaux; },
      /* Le voisinage : centre [lon, lat], rayon en mètres du premier carré. Le relief d'abord (l'image paraît dès qu'il est là),
         puis la photo, du plus près au plus loin. Renvoie faux si le relief n'a pas répondu ou si l'on a changé de lieu entre-temps. */
      async lieu(app, { centre, rayon, photo }) {
        const moi = ++tour, [lon, lat] = centre, c = Math.cos(lat * RAD), R = [rayon, Math.max(4500, rayon * 3), 20000];
        const boite = r => [lon - r / (111320 * c), lat - r / 111320, lon + r / (111320 * c), lat + r / 111320];
        let g; try { g = await Promise.all([app.grille(boite(R[0]), 380), app.grille(boite(R[1]), 260), app.grille(boite(R[2]), 260), app.grille(boite(R[0]), 380, { surface: true }).catch(() => null)]); } catch (e) { return false; }
        if (moi !== tour) return false;
        const [ox, oy] = S.versMerc(lon, lat); niveaux.forEach(liberer); origine = { x: ox, y: oy, c };
        niveaux = [niveau(g[0], g[3] && g[3].w === g[0].w && g[3].h === g[0].h ? g[3] : null), niveau(g[1]), niveau(g[2])]; redire();
        const ici = niveaux, T = [1536, 1024, 1024];
        (async () => { for (let i = 0; i < 3; i++) {
          let im = null; for (let essai = 0; essai < 2 && !im; essai++) try { if (essai) await new Promise(f => setTimeout(f, 1500)); const r = await fetch(`${WMS}&LAYERS=${photo}&BBOX=${ici[i].merc.map(v => v.toFixed(2)).join()}&WIDTH=${T[i]}&HEIGHT=${T[i]}`); if (r.ok) im = await createImageBitmap(await r.blob()); } catch (e) { }
          if (moi !== tour) { if (im) im.close(); return; } if (im) { ici[i].photo = im; redire(); } if (api.surPhoto) api.surPhoto(im ? i : -1 - i);
        } })();
        return true;
      },
      soleil(az, h, vite) { sol = { az, h }; if (vu) redire(vite ? 2 : 1); },
      rendre(v) { vu = v; redire(redire.f > 1 ? redire.f : 1); },
      // L'image, tout de suite, à la taille demandée : pour la vignette d'une prise ou la fiche. ailleurs : une autre vue que celle du moment.
      image(w, h, q, ailleurs) {
        const garde = vu; if (ailleurs) vu = ailleurs; if (!vu || !niveaux.length || perdu) { vu = garde; return ''; } const a = [canvas.width, canvas.height]; let u = '';
        canvas.width = w; canvas.height = h; const pose0 = pose; try { if (dessiner(1)) { if (ailleurs) for (let i = 0; i < 3 && mesurer(); i++) dessiner(1); u = canvas.toDataURL('image/jpeg', q || 0.72); } } catch (e) { } pose = pose0;
        canvas.width = a[0]; canvas.height = a[1]; vu = garde; dessiner(1); return u;
      },
      projeter(lon, lat, z) {
        if (!vu || !origine) return null; const [x, y] = localDe(lon, lat), [cx, cy] = localDe(vu.lon, vu.lat), r = repere(vu.cap, vu.nac), d = [x - cx, y - cy, z - vu.z], p = v => v[0] * d[0] + v[1] * d[1] + v[2] * d[2], f = p(r.f);
        return f <= 0.5 ? null : { x: 0.5 + p(r.d) / f / vu.th / 2, y: 0.5 - p(r.h) / f / vu.tv / 2, d: f };
      },
      altitude(lon, lat) { if (!niveaux.length) return null; const [x, y] = localDe(lon, lat); for (const n of niveaux) if (dans(n, x, y, n.pas)) return { sol: lire(n, n.zs, x, y), dessus: lire(n, n.z, x, y) }; return null; },
      /* Le segment de a à b (lon, lat, altitude) passe-t-il au-dessus de tout ? Renvoie la plus petite garde, en mètres. À moins de
         « saute » mètres des deux bouts, seul le sol compte : le pilote se met à découvert, il n'est pas dans l'arbre d'à côté. */
      garde(a, b, saute) {
        const [ax, ay] = localDe(a.lon, a.lat), [bx, by] = localDe(b.lon, b.lat), L = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.ceil(L / 4)); let g = Infinity, ou = 0;
        for (let i = 0; i <= n; i++) { const t = i / n, m = t * L; const pres = saute && Math.min(m, L - m); if (pres === 0 || (saute && pres < 3)) continue; const v = a.z + (b.z - a.z) * t - hauteur(ax + (bx - ax) * t, ay + (by - ay) * t, saute && pres < saute); if (v < g) { g = v; ou = t; } }
        return { garde: g, ou };
      },
      // Le point reçoit-il le soleil (azimut, hauteur en degrés) ? Pour dire à quelle heure le sujet sort de l'ombre.
      ausoleil(lon, lat, az, h) {
        if (h <= 0) return false; const [x0, y0] = localDe(lon, lat), z0 = hauteur(x0, y0) + 1.5, tan = Math.tan(h * RAD), dx = Math.sin(az * RAD), dy = Math.cos(az * RAD), zmax = Math.max(...niveaux.map(q => q.zmax));
        for (let t = 12; ; t += Math.max(4, t * 0.03)) { const zr = z0 + tan * t; if (zr > zmax || t > 30000) return true; if (hauteur(x0 + dx * t, y0 + dy * t) > zr) return false; }
      },
      // Jusqu'où porte un regard avant de toucher quelque chose (mètres, 25 km au plus).
      portee(p, cap, nac) { const [cx, cy] = localDe(p.lon, p.lat), c = Math.cos(nac * RAD), d = [Math.sin(cap * RAD) * c, Math.cos(cap * RAD) * c, Math.sin(nac * RAD)]; for (let t = 4; t < 25000; t += Math.max(3, t * 0.02)) if (hauteur(cx + d[0] * t, cy + d[1] * t) >= p.z + d[2] * t) return t; return 25000; },
      // Le point du sol vu à une place de l'image (x, y entre 0 et 1), ou null dans le ciel.
      viser(px, py) {
        if (!vu || !niveaux.length) return null; const r = repere(vu.cap, vu.nac), a = (px * 2 - 1) * vu.th, b = (1 - py * 2) * vu.tv, d = [0, 1, 2].map(i => r.f[i] + r.d[i] * a + r.h[i] * b), [cx, cy] = localDe(vu.lon, vu.lat);
        for (let t = 4, p = 0; t < 25000; p = t, t += Math.max(3, t * 0.012)) if (hauteur(cx + d[0] * t, cy + d[1] * t) >= vu.z + d[2] * t) { t = (t + p) / 2; const [lon, lat] = S.versGeo(origine.x + (cx + d[0] * t) / origine.c, origine.y + (cy + d[1] * t) / origine.c); return { lon, lat, d: t }; }
        return null;
      },
      fermer() { tour++; cancelAnimationFrame(demande); demande = 0; clearTimeout(affine); niveaux.forEach(liberer); niveaux = []; vu = null; const x = gl && gl.getExtension('WEBGL_lose_context'); perdu = true; if (x) x.loseContext(); }
    };
    return api;
  }
  S.viseur = { creer };
})();
