/* Le sol, dessiné par la carte graphique : relief, argile qui change de couleur avec l'eau, et craquelures qui s'ouvrent quand elle sèche.
   Les craquelures sont un dessin : leur largeur suit la sécheresse et le niveau d'exposition, leur tracé n'est pas mesuré. */
const PLEIN = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
// Un carreau de boue séchée qui se répète : distance au bord de plaque, direction du bord, numéro de plaque
const CARREAU = `#version 300 es
precision highp float; uniform float T; out vec4 o; const float N = 24.;
vec2 h(vec2 q){ q = mod(q, N); vec3 a = fract(vec3(q.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
void main(){ vec2 p = gl_FragCoord.xy / T * N; p += .07 * vec2(sin(6.28318 * p.y * .5 + 1.), sin(6.28318 * p.x * .5)) + .035 * vec2(sin(6.28318 * p.y * 1.5), sin(6.28318 * p.x * 2. + 2.)) + .014 * vec2(sin(6.28318 * p.y * 4.), sin(6.28318 * p.x * 5.));
  vec2 n = floor(p), f = fract(p), mg = vec2(0.), mr = vec2(0.); float d = 9.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), r = g + h(n + g) * .92 + .04 - f; float q = dot(r, r); if (q < d) { d = q; mr = r; mg = g; } }
  float e = 9.; vec2 dir = vec2(0.); for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = mg + vec2(i, j), r = g + h(n + g) * .92 + .04 - f; if (dot(mr - r, mr - r) > 1e-5) { vec2 u = normalize(r - mr); float q = dot(.5 * (mr + r), u); if (q < e) { e = q; dir = u; } } }
  o = vec4(clamp(e / .6, 0., 1.), dir * .5 + .5, h(n + mg).x); }`;
const SOL = `#version 300 es
precision highp float; precision highp sampler2D; out vec4 o;
uniform sampler2D M, F, B, K; uniform vec2 C, V, S; uniform float E, D, vers, mel, mode; uniform vec4 G; uniform vec3 ax, ay; uniform vec2 m0, m1;
float swi(vec2 g, vec2 m){ g = clamp(g, vec2(0.), G.xy - 1.) + .5; return texture(B, (m * G.xy + g) / G.zw).r * 255. / 200.; }
vec4 plaque(vec2 q, float c){ return texture(K, q / (c * 24.)); }
void main(){
  vec2 q = C + (gl_FragCoord.xy / D - V * .5) * E, u = vec2(q.x / S.x, 1. - q.y / S.y); vec3 page = vec3(.898, .902, .886); if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) { o = vec4(page, 1.); return; }
  vec2 r = texture(F, u).rg; vec4 m = texture(M, u); float aa = clamp(E / 58. * .55, .08, .5) ; vec4 z = smoothstep(.5 - aa, .5 + aa, m); float moyen = mix(z.x, z.z, vers), fort = min(mix(z.y, z.w, vers), moyen), dep = smoothstep(.4, .6, r.g), om = (r.r * 255. / 180. - .7071);
  vec3 calc = vec3(.862, .868, .852) * (1. + om * 1.05); vec3 x = mix(page, calc, dep);
  vec2 g = vec2(dot(ax, vec3(1., q / 1e5)), dot(ay, vec3(1., q / 1e5))); float eau = mix(swi(g, m0), swi(g, m1), mel), sec = 1. - clamp(eau / .85, 0., 1.); if (mode > .5) sec = .42;
  if (moyen * dep > .003) {
    float l = log2(E * 21. / 40.), k = floor(l), t = l - k, c0 = 40. * exp2(k); vec4 a = plaque(q, c0), b = plaque(q + 7000., c0 * 2.), e = plaque(q + 3000., c0 * 4.);
    float px0 = c0 / E, ouv = pow(clamp((sec - .2) / .68, 0., 1.), 1.25), force = mix(.5, 1., fort), f1 = smoothstep(0., 1., t);
    // deux générations de fentes : les grandes, puis les petites entre elles ; elles se relaient quand on zoome
    float w1 = ouv * force * px0 * .15 * (1. - f1), w2 = ouv * force * px0 * mix(.33, .19, f1), w3 = ouv * force * px0 * .40 * f1; float d1 = a.r * .6 * px0, d2 = b.r * 1.2 * px0, d3 = e.r * 2.4 * px0, s = .7 / D;
    float f = max(max((1. - smoothstep(w1 * .5 - s, w1 * .5 + s, d1)) * step(.12, w1), (1. - smoothstep(w2 * .5 - s, w2 * .5 + s, d2)) * step(.12, w2)), (1. - smoothstep(w3 * .5 - s, w3 * .5 + s, d3)) * step(.12, w3)); f *= smoothstep(.12, .9, max(w2, w1));
    vec3 mouille = mix(vec3(.545, .600, .612), vec3(.262, .345, .384), fort), seche = mix(vec3(.858, .776, .640), vec3(.792, .622, .420), fort); vec3 arg = mix(mouille, seche, smoothstep(.05, .85, sec)); if (mode > .5) arg = mix(vec3(.800, .772, .706), vec3(.735, .640, .522), fort);
    vec2 n1 = b.gb * 2. - 1.; float leve = exp(-max(0., d2 - w2 * .5) / (px0 * .16)) * ouv * force; arg *= 1. + om * .85 + (b.a - .5) * .07 * (.4 + ouv) + dot(n1, vec2(.7, -.7)) * leve * .24;
    arg = mix(arg, vec3(.155, .118, .092), f * .93); x = mix(x, arg, moyen * dep);
  }
  float bord = 1. - smoothstep(0., .5, abs(r.g - .5)); x = mix(x, vec3(.36, .40, .39), bord * .5 * step(.02, dep) * step(dep, .98)); o = vec4(x, 1.);
}`;
const PTV = `#version 300 es
in vec2 p; in float n; uniform vec2 C, V; uniform float E, D, vers, T; flat out float k; out float ch; void main(){ float a = mod(n, 4.), b = floor(n / 4.); k = vers < .5 ? a : b; ch = (b > a && vers > .5) ? 1. : 0.; vec2 q = (p - C) / E / V * 2.; gl_Position = vec4(q, 0., 1.); gl_PointSize = T * D; }`;
const PTF = `#version 300 es
precision highp float; flat in float k; in float ch; uniform float T, D; out vec4 o; void main(){ vec2 q = gl_PointCoord - .5; if (T * D > 3. && dot(q, q) > .25) discard; o = k > 2.5 ? vec4(.690, .227, .110, .85) : k > 1.5 ? vec4(.27, .25, .22, .62) : vec4(.42, .46, .45, .5); }`;

const image = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
export async function sol(canvas, base, F, eau) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false }); if (!gl) throw new Error('WebGL2');
  const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const texture = (fi, mip, rep) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : fi); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fi); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, rep ? gl.REPEAT : gl.CLAMP_TO_EDGE); return t; };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const plein = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(plein); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  // niveaux.png : 2020 + 4 × 2026 + 16 × dans le département, fois 8. On en tire la part de chaque zone dans des cases deux fois plus grandes.
  const [bn, br] = await Promise.all([image(base + 'niveaux.png'), image(base + 'relief.webp')]), L = bn.width, H = bn.height, l2 = L >> 1, h2 = H >> 1, NIV = new Uint8Array(L * H), pixels = (b, w, h, y, n) => { const c = document.createElement('canvas'); c.width = w; c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, -y); return x.getImageData(0, 0, w, n).data; };
  for (let y = 0; y < H; y += 600) { const n = Math.min(600, H - y), d = pixels(bn, L, H, y, n); for (let i = 0; i < L * n; i++) NIV[y * L + i] = (d[i * 4] + 4) >> 3; } const mas = new Uint8Array(l2 * h2 * 4);
  for (let y = 0; y < h2; y++) for (let x = 0; x < l2; x++) { let a = 0, b = 0, c = 0, d = 0; for (const o of [0, 1, L, L + 1]) { const v = NIV[(2 * y) * L + 2 * x + o], p = v & 3, q = v >> 2 & 3; a += p > 1; b += p > 2; c += q > 1; d += q > 2; } const o = (y * l2 + x) * 4; mas[o] = a * 63.75; mas[o + 1] = b * 63.75; mas[o + 2] = c * 63.75; mas[o + 3] = d * 63.75; }
  const tM = texture(gl.LINEAR, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, l2, h2, 0, gl.RGBA, gl.UNSIGNED_BYTE, mas); gl.generateMipmap(gl.TEXTURE_2D);
  const lr = br.width, hr = br.height, rel = new Uint8Array(lr * hr * 2); for (let y = 0; y < hr; y += 600) { const n = Math.min(600, hr - y), d = pixels(br, lr, hr, y, n); for (let j = 0; j < n; j++) for (let i = 0; i < lr; i++) { const o = ((y + j) * lr + i) * 2; rel[o] = d[(j * lr + i) * 4]; rel[o + 1] = NIV[Math.min(H - 1, Math.floor((y + j + .5) / hr * H)) * L + Math.min(L - 1, Math.floor((i + .5) / lr * L))] > 15 ? 255 : 0; } }
  const tF = texture(gl.LINEAR, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, lr, hr, 0, gl.RG, gl.UNSIGNED_BYTE, rel); gl.generateMipmap(gl.TEXTURE_2D); bn.close(); br.close();
  const [nx, ny] = F.eau, col = 32, lig = Math.ceil(F.mois / col), at = new Uint8Array(col * nx * lig * ny); for (let m = 0; m < F.mois; m++) for (let j = 0; j < ny; j++) at.set(eau.subarray((m * ny + j) * nx, (m * ny + j + 1) * nx), ((Math.floor(m / col) * ny + j) * col + m % col) * nx); const tB = texture(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, col * nx, lig * ny, 0, gl.RED, gl.UNSIGNED_BYTE, at);
  const T = 1024, tK = texture(gl.LINEAR, true, true), fb = gl.createFramebuffer(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, T, T, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tK, 0); const pK = prog(PLEIN, CARREAU); gl.useProgram(pK.p); gl.uniform1f(pK.u.T, T); gl.viewport(0, 0, T, T); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pK.p, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(pK.p, 'p'), 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, tK); gl.generateMipmap(gl.TEXTURE_2D);
  const pS = prog(PLEIN, SOL), S = [F.cadre[2] - F.cadre[0], F.cadre[3] - F.cadre[1]]; gl.vertexAttribPointer(gl.getAttribLocation(pS.p, 'p'), 2, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(gl.getAttribLocation(pS.p, 'p')); let pts = null, pP = null, nP = 0;
  const niveau = (x, y) => { const i = Math.floor(x / S[0] * L), j = Math.floor((1 - y / S[1]) * H); return i < 0 || j < 0 || i >= L || j >= H ? 0 : NIV[j * L + i]; };
  return {
    S, niveau,
    /** xy : positions en unités de la carte, origine au sud-ouest */
    maisons(xy) { nP = xy.length / 2; const b = new Float32Array(nP * 3); for (let i = 0; i < nP; i++) { b[3 * i] = xy[2 * i]; b[3 * i + 1] = xy[2 * i + 1]; b[3 * i + 2] = niveau(xy[2 * i], xy[2 * i + 1]) & 15; } pP = prog(PTV, PTF); pts = gl.createVertexArray(); gl.bindVertexArray(pts); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW); for (const [n, k, o] of [['p', 2, 0], ['n', 1, 8]]) { const a = gl.getAttribLocation(pP.p, n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, k, gl.FLOAT, false, 12, o); } return b; },
    /** v : { c : centre, e : unités par pixel, w, h, d : densité d'écran, t : mois (décimal), vers : 0 pour 2020, 1 pour 2026, maisons } */
    dessiner(v) {
      const W = Math.round(v.w * v.d), HH = Math.round(v.h * v.d); if (canvas.width !== W || canvas.height !== HH) { canvas.width = W; canvas.height = HH; } gl.viewport(0, 0, W, HH); gl.disable(gl.BLEND); gl.useProgram(pS.p); gl.bindVertexArray(plein); [tM, tF, tB, tK].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); const u = pS.u; gl.uniform1i(u.M, 0); gl.uniform1i(u.F, 1); gl.uniform1i(u.B, 2); gl.uniform1i(u.K, 3);
      const a = Math.min(F.mois - 1, Math.floor(v.t)), b = Math.min(F.mois - 1, a + 1), P = F.passage; gl.uniform2f(u.C, ...v.c); gl.uniform2f(u.V, v.w, v.h); gl.uniform2f(u.S, ...S); gl.uniform1f(u.E, v.e); gl.uniform1f(u.D, v.d); gl.uniform1f(u.vers, v.vers); gl.uniform1f(u.mel, v.t - a); gl.uniform1f(u.mode, v.maisons ? 1 : 0); gl.uniform4f(u.G, nx, ny, col * nx, lig * ny); gl.uniform3f(u.ax, ...P[0]); gl.uniform3f(u.ay, ...P[1]); gl.uniform2f(u.m0, a % col, Math.floor(a / col)); gl.uniform2f(u.m1, b % col, Math.floor(b / col)); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (v.maisons && pts) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pP.p); gl.bindVertexArray(pts); const q = pP.u; gl.uniform2f(q.C, ...v.c); gl.uniform2f(q.V, v.w, v.h); gl.uniform1f(q.E, v.e); gl.uniform1f(q.D, v.d); gl.uniform1f(q.vers, v.vers); gl.uniform1f(q.T, Math.max(1.1, Math.min(6.5, 58 / v.e))); gl.drawArrays(gl.POINTS, 0, nP); }
    }
  };
}
