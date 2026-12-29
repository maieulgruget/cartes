/* La mer en volume : les vagues arrivent sur le vrai fond, se lèvent, basculent, roulent et montent sur le sable.

   Le calcul (socle/vagues-calcul.js, dans un fil à part) dit, en chaque point, quand passe une crête, ce que devient sa
   hauteur, et où elle casse. Ce fichier en fait une mer que l'on regarde du front de mer :
   - une nappe : la surface de l'eau, maille par maille, avec chaque vague à sa place et à sa taille. Les vagues ne sont pas
     toutes pareilles : leurs hauteurs suivent la loi des vraies mers (Rayleigh), par séries, et varient le long de la crête ;
     c'est ce qui fait qu'une vague casse d'abord en un point, puis déroule ;
   - des rouleaux : le long de chaque crête qui approche du bord, un profil qui se redresse, projette sa lèvre vers l'avant,
     la laisse retomber, et finit en bourrelet d'écume. L'endroit et l'instant viennent du calcul ; la forme de la lèvre est
     un dessin (sa chute suit la pesanteur, ralentie d'un tiers pour qu'on la voie) ;
   - le jet de rive : l'eau qui monte sur la plage après chaque vague, puis se retire (Stockdon 2006) ;
   - les gerbes, là où la vague frappe un rocher ou un mur (dessin : la hauteur suit celle de la vague).
   Ce que l'on voit n'est donc pas la mer filmée à cet instant : c'est la mer que donnent la houle, la marée et le fond du
   moment, avec ses vraies tailles et sa vraie cadence.

   const mer = await Socle.vagues.installer(app, { donnees: './' });
     mer.etat({ H, T, dir, N })     houle au large (m, s, ° d'où elle vient) et niveau de la mer (m IGN 69)
     mer.niveau(N)                  le niveau seul, sans refaire le calcul (un curseur que l'on fait glisser)
     mer.montrer(oui)
     mer.grossir(k)                 dessine les vagues k fois plus hautes (1 à 5) ; ce que mer.lire() répond ne change pas
     mer.lire(lon, lat)             ce que le calcul sait du point
     mer.surCalcul.push(f)          appelé à chaque nouveau calcul
   opts.gain (T, dir) => table | null   ce que le fond fait à la hauteur de la houle, calculé d'avance (voir socle/vagues-calcul.js) */
(function () {
  'use strict';
  const S = window.Socle, RAD = Math.PI / 180, R = 20037508.342789244, DEUXPI = 2 * Math.PI, TERRE = 40075016.68557849;
  const COTE = Math.min(innerWidth, innerHeight) < 700 ? 768 : 896, LOIN = 512, ZF = 14, ZL = 11, ZMIN = 13.6;   // mailles du calcul fin et du large, zooms des tuiles qui les nourrissent, zoom où la mer prend du volume
  const ZPLAT = 8.8, COTEV = 512, ZW = 9;                                                                           // de plus loin, une vague n'a plus de sens à l'écran ; mailles du calcul de la vue entière ; zoom des tuiles du champ
  const J = 27, MAXR = 9000;                                                                                       // points du profil d'un rouleau, brins de rouleau dessinés au plus

  // ---------- Programmes de la carte graphique ----------
  const COMMUN = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2D;
    const float PI = 3.14159265, PI2 = 6.28318531;
    uniform mat4 u_m; uniform vec3 u_oeil; uniform float u_H, u_T, u_om, u_t, u_N, u_lc, u_pl, u_voile, u_leve, u_ex;
    // Sur une carte dont le relief 3D porte la mer à plat (0 m) au lieu de ses fonds, l'eau basse passerait dessous : elle est relevée au-delà du bord.
    // Hauteur des vagues grossie à la demande (mer.grossir) : seul le dessin change. Rien n'est grossi au ras du sable, où l'eau resterait en l'air.
    float gros(float d) { return mix(1., u_ex, smoothstep(0., 1.5, d)); }
    float leve(float d) { return u_leve * max(0., .35 - u_N) * smoothstep(.1, 1.2, d); }`;   // u_voile : la carte a déjà peint l'eau et son fond, la nappe n'y ajoute que les vagues
  /* La taille d'une vague (en part de la hauteur significative) : le module d'un bruit gaussien qui change lentement d'une
     vague à l'autre et le long de la crête. Sa loi est celle de Rayleigh, et les grosses vagues viennent par séries. */
  const VAGUE = `
    uvec2 mele(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
    vec2 gauss(ivec2 p) { vec2 u = (vec2(mele(uvec2(p + 100000)) >> 8u) + .5) / 16777216.; return sqrt(-2. * log(u.x)) * vec2(cos(PI2 * u.y), sin(PI2 * u.y)); }
    vec2 tirage(float n, float L) { vec2 q = vec2(n / 1.8, L / u_lc + n * .37), t = fract(q); ivec2 i = ivec2(floor(q)); t = t * t * (3. - 2. * t); vec4 w = vec4((1. - t.x) * (1. - t.y), t.x * (1. - t.y), (1. - t.x) * t.y, t.x * t.y);
      return (w.x * gauss(i) + w.y * gauss(i + ivec2(1, 0)) + w.z * gauss(i + ivec2(0, 1)) + w.w * gauss(i + ivec2(1, 1))) / length(w); }
    /* Le rang L suit la vague jusqu'au bord, mais il saute là où deux trains se rejoignent (J : voir socle/vagues-calcul.js). Le
       tirage y passe en fondu à un autre, pris sur une simple droite en travers de la houle (plan) : continu partout. */
    uniform vec3 u_pq; float plan(vec2 m) { return dot(m, u_pq.xy) + u_pq.z; }
    float taille(float n, float L, float Lp, float J) { vec2 a = J < .996 ? tirage(n, L) * cos(J * 1.5708) : vec2(0.); if (J > .004) a += tirage(n + 7000., Lp) * sin(J * 1.5708); return min(1.9, length(a) * .5); }
    // La teinte d'une crête suit sa hauteur, comparée à celle de la mer du moment (ou à ce que porte le fond) : une petite vague se fond dans l'eau, une grosse s'éclaire.
    float teinte(float H, float K, float d) { return smoothstep(.2, max(1.4, min(.95 * u_H * K, .55 * d)), H); }
    float nombreOnde(float d) { float L0 = 1.5613 * u_T * u_T; return PI2 / (L0 * pow(tanh(pow(PI2 * max(d, .15) / L0, .75)), .66667)); }
    // Hauteur de la vague (m) après déferlement ; r = taille × B : au-dessus de 1, elle a cassé.
    float hauteur(float f, float K, float r) { return f * u_H * K * min(1., 1. / max(r, .001)) * mix(1., .74, smoothstep(1., 1.5, r)); }
    // Plus l'eau est mince, plus la crête est étroite et le creux plat (vague solitaire) : exposant du cosinus.
    float finesse(float H, float d, float k) { float e = max(d, .3); return clamp(1. + 1.7 * H / (e * e * e * k * k), 1., 60.); }
    /* Le trait clair d'une crête, le même à plat et en volume : c'est lui que l'œil suit d'un zoom à l'autre. a : écart à la crête
       (radians) ; pp : radians par point d'écran. Fin de loin, il s'élargit avec la vague quand on s'approche. y : le dos, en traîne. */
    vec2 trait(float a, float pp) { float px = a / pp, l = PI2 / pp, s = max(.87, .011 * l); return vec2(exp(-px * px / (2. * s * s)), smoothstep(0., 1.7 * s, px) * exp(-px / max(6., .05 * l))); }
    // Les niveaux emboîtés : une vague sur deux, quatre, huit… tant que l'écran n'a pas la place de les montrer toutes. l : écart entre deux vagues, en points.
    float place(float l) { return smoothstep(15., 32., l); }
    vec2 cretes(float psi, float pp) { float E = 1.; vec2 o = vec2(0.); for (int k = 0; k < 8; k++) { float g = place(PI2 / pp * E); if (g > .001) { o = max(o, g * trait(psi - PI2 * E * floor(psi / (PI2 * E) + .5), pp)); if (g > .999) break; } E *= 2.; } return o; }
    // Sa force, selon la hauteur significative du lieu : une mer calme reste lisible, l'eau abritée se devine.
    float forceDe(float H) { return mix(.28, 1., smoothstep(.05, .3, H)) * mix(.34, .85, smoothstep(.25, 2.2, H)); }
    // Ce qui monte sur la plage, t secondes après l'arrivée de la vague : vite, puis plus lentement au retour.
    float montee(float t) { float a = min(.32 * u_T, 5.5), b = 1.7 * a; return t < 0. ? 0. : t < a ? 1. - (1. - t / a) * (1. - t / a) : max(0., 1. - (t - a) * (t - a) / (b * b)); }`;
  const LIRE = `
    uniform sampler2D u_A, u_B, u_C; uniform vec4 u_g;   // champs du calcul ; u_g : mailles en largeur, en hauteur, taille d'une maille (m), 1 pour le calcul fin
    uniform vec2 u_dec;                                   // décalage du centre de la grille (m)
    vec4 doux(sampler2D s, vec2 c) { c = clamp(c, vec2(0.), u_g.xy - 1.001); ivec2 i = ivec2(c); vec2 f = c - vec2(i); return mix(mix(texelFetch(s, i, 0), texelFetch(s, i + ivec2(1, 0), 0), f.x), mix(texelFetch(s, i + ivec2(0, 1), 0), texelFetch(s, i + ivec2(1, 1), 0), f.x), f.y); }
    vec2 enMetres(vec2 c) { return vec2((c.x + .5 - u_g.x * .5) * u_g.z, (u_g.y * .5 - c.y - .5) * u_g.z) + u_dec; }`;
  // La surface est tirée vers l'œil, pour la profondeur seulement : le relief de la carte, plus grossier, ne la perce pas.
  const POSER = `
    vec4 poser(vec3 p, float b) { vec4 g = u_m * vec4(p, 1.); vec3 v = u_oeil - p; float D = length(v); vec4 q = u_m * vec4(p + v / D * min(D * .4, b + .004 * D), 1.); g.z = q.z / q.w * g.w; return g; }`;
  const COULEUR = `
    uniform sampler2D u_bruit; uniform vec3 u_soleil; uniform float u_brume;
    vec3 ciel(vec3 d) { return mix(vec3(.80, .87, .92), vec3(.42, .62, .82), pow(clamp(d.z, 0., 1.), .6)); }
    vec3 eau(float d) { vec3 a = vec3(.44, .76, .75), b = vec3(.25, .62, .67), c = vec3(.13, .45, .58), e = vec3(.075, .31, .47), f = vec3(.05, .20, .35);
      return d < 2. ? mix(a, b, d / 2.) : d < 7. ? mix(b, c, (d - 2.) / 5.) : d < 18. ? mix(c, e, (d - 7.) / 11.) : mix(e, f, clamp((d - 18.) / 30., 0., 1.)); }
    vec3 rides(vec2 p, float D) { float t = u_t; vec2 a = texture(u_bruit, p / 23. + t * vec2(.012, .017)).ba - .5, b = texture(u_bruit, p / 61. - t * vec2(.009, .006)).ba - .5, c = texture(u_bruit, p / 7.3 + t * vec2(-.03, .04)).ba - .5;
      return vec3((a * .55 + b * .6) * smoothstep(1600., 200., D) + c * .4 * smoothstep(220., 40., D), 0.); }
    vec4 mer(vec3 p, vec3 n, float d, float haut, float mousse, float dentelle) {
      vec3 v = u_oeil - p; float D = length(v); v /= D; n = normalize(n - rides(p.xy, D) * .55); if (dot(n, v) < .02) n = normalize(n + v * (.02 - dot(n, v)) * 1.2);
      float nv = clamp(dot(n, v), 0., 1.), fr = .02 + .75 * pow(1. - nv, 4.), dif = clamp(dot(n, u_soleil), 0., 1.); vec3 rf = reflect(-v, n);
      vec3 c = eau(d) * (.72 + .42 * dif); c = mix(c, vec3(.33, .74, .70), .62 * smoothstep(.30, 1., haut) * (1. - .55 * mousse));   // la crête laisse passer la lumière
      c = mix(c, ciel(rf), fr); c += vec3(1., .96, .86) * pow(max(dot(rf, u_soleil), 0.), 160.) * .45 * smoothstep(3000., 300., D) * (1. - .9 * u_voile);
      float m = clamp(mousse, 0., 1.), e = smoothstep(1.02 - m, 1.22 - m * .82, dentelle) * smoothstep(0., .12, m); c = mix(c, mix(vec3(.74, .85, .91), vec3(1.), .35 + .65 * dif), e);
      return vec4(mix(c, vec3(.80, .87, .92), u_brume * smoothstep(1500., 9000., D) * .75), e); }`;

  const VS_NAPPE = COMMUN + VAGUE + LIRE + POSER + `
    layout(location=0) in vec2 a_p; layout(location=1) in vec4 a_b;   // point du carreau (0 à 32, -1 et 33 : la jupe), carreau : coin et pas en mailles
    out vec3 v_p, v_n; out vec4 v_e;   // v_e : fond, épaisseur d'eau, hauteur relative, écume
    out vec4 v_r, v_m;   // mer en volume : (rang, sa droite, J, B) et (décalage de la crête sous un rouleau, pente la plus forte, rouleau, force de l'écume), de quoi peindre crêtes et écume point par point
    out vec4 v_s;   // phase, finesse de la crête, forces du fil et de la teinte : en voile, la crête est tracée point par point
    void main() {
      vec2 q = clamp(a_p, 0., 32.), c = min(a_b.xy + q * a_b.z, u_g.xy - 1.001); vec2 m = enMetres(c); vec4 A = doux(u_A, c), B = doux(u_B, c); float z = A.w, d = u_N - z, t = u_t, psi = u_om * t - A.x, n, a, h = 0., haut = 0., ec = 0.; vec4 trace = vec4(psi, 1., 0., 0.); v_m = vec4(0.); vec3 nor = vec3(0., 0., 1.); vec2 u = B.yz; float lu = length(u), J = clamp(2. - 2. * lu, 0., 1.), Lp = plan(m); u = lu > .01 ? u / lu : vec2(1., 0.);
      bool sable = A.z < -.5; float Zf = -99.;
      if (A.z > -.5 && d > 0.) {
        float k = nombreOnde(d), couvert = u_g.w > .5 ? texelFetch(u_C, ivec2(c), 0).r : 0.; n = floor(psi / PI2 + .5); a = psi - PI2 * n;
        float f = taille(n, B.x, Lp, J), r = f * A.z, tenu = couvert * smoothstep(.55, .8, r) * smoothstep(.25, .8, d);
        float Hb = hauteur(f, A.y, r); float dec = tenu * k * (.35 * Hb + 1.2); a = mod(a - dec + PI, PI2) - PI; { float gr = smoothstep(3., 8., Hb); Hb *= 1. - tenu * mix(.16 + .26 * gr, .55 + .12 * gr, smoothstep(1.02, 1.3, r)); }   // sous un rouleau, la nappe s'efface un peu ; davantage sous une très grosse vague, dont elle percerait l'écume en dents
        float p = finesse(Hb, d, k), s = smoothstep(.5, 1., r), pf = p * (a < 0. ? 1. + 3. * s : 1. - .3 * s), C = pow(max(1e-4, .5 + .5 * cos(a)), pf);
        float moy = hauteur(.63, A.y, .63 * A.z), pm = finesse(moy, d, k); h = Hb * C - moy / sqrt(PI * pm); haut = (u_voile > .5 ? C : 1.) * teinte(Hb, A.y, d); trace = vec4(psi, pf, max(u_voile * .42 * smoothstep(.05, 1.4, Hb), .95 * forceDe(u_H * A.y) * smoothstep(.18, .75, f)), .62 * smoothstep(.02, .5, Hb) + .25 * smoothstep(.6, 2., Hb));
        float pente = clamp(k * Hb * pf * tan(clamp(a, -3., 3.) * .5) * C, -1.6, 1.6); nor = u_voile > .5 ? normalize(vec3(-pente * u, 1.)) : vec3(-u, 1.); v_m = vec4(dec, k * Hb * pf * gros(d), couvert, smoothstep(.12, .5, Hb + .3 * moy));
        // Écume : ce que laissent derrière elles les deux dernières vagues cassées.
        if (u_voile > .5) { for (float w = 0.; w < 2.; w++) { float nn = floor(psi / PI2) - w, age = (psi - PI2 * nn) / u_om, rr = taille(nn, B.x, Lp, J) * A.z; ec += smoothstep(1., 1.25, rr) * exp(-age / 7.) * smoothstep(-.1, .5, age); }
        ec = min(1., ec) * smoothstep(.12, .5, Hb + .3 * moy); if (couvert < .5) ec = max(ec, smoothstep(1., 1.3, r) * smoothstep(-.35, 0., a) * smoothstep(1.2, .1, a)); }
      }
      if (B.w > .02 && d < 2.2) {   // le jet de rive, sur le sable et dans l'eau très mince
        n = floor(psi / PI2); float t0 = (psi - PI2 * n) / u_om; Zf = max(taille(n, B.x, Lp, J) * montee(t0), taille(n - 1., B.x, Lp, J) * montee(t0 + u_T)) * B.w / 1.4 + .02;
        float monte = u_N + Zf - z; if (d <= 0.) { h = z - u_N + clamp(monte * .30, -.6, .45); ec = max(ec, smoothstep(.55, .05, monte) * .95 + .35 * exp(-t0 / 4.)); haut = 0.; }
        else h = max(h, Zf * .30 * exp(-d / .5));
      } else if (d <= 0.) h = min(-d, 0.) - 1.;
      v_p = vec3(m, u_N + (d > 0. ? h * gros(d) : h) + leve(d)); v_n = nor; v_e = vec4(max(d, 0.), u_N + h - z, haut, ec); v_s = trace; v_r = vec4(B.x, Lp, J, A.z); if (a_p != q) v_p.z -= 2.5 * u_ex * smoothstep(.6, 3., d) * (1. - u_voile);   // pas de jupe là où l'eau est mince ou en voile : on la verrait au travers
      gl_Position = poser(v_p, 1.6);
    }`;
  const FS_NAPPE = COMMUN + VAGUE + COULEUR + `
    uniform float u_dpr; uniform vec4 u_trou, u_g; in vec3 v_p, v_n; in vec4 v_e; in vec4 v_s; in vec4 v_r, v_m; out vec4 o; uniform float u_vu;
    void main() {
      if (u_voile > .5 && u_g.w > .5 ? any(greaterThan(abs(v_p.xy), u_trou.xy)) : all(lessThan(abs(v_p.xy - u_trou.xy), u_trou.zw))) discard;   // la nappe du large laisse la place à la nappe fine ; en voile, l'une finit exactement où l'autre commence
      vec2 gp = vec2(dFdx(v_s.x), dFdy(v_s.x)); if (v_e.y < .015) discard;
      vec2 q = v_p.xy; float dent = .62 * texture(u_bruit, q / 17. + u_t * vec2(.004, -.003)).g + .38 * texture(u_bruit, q / 5.1 - u_t * vec2(.006, .004)).g;
      float crete = u_voile > .5 && v_s.w > 0. ? pow(max(1e-4, .5 + .5 * cos(mod(v_s.x + PI, PI2) - PI)), max(1., v_s.y)) : 0.;
      float haut = mix(v_e.z, crete * v_s.w, u_voile), ec = v_e.w; vec3 nor = v_n;
      /* En volume, la crête, son versant et l'écume se peignent point par point : aux nœuds du maillage, plus lâche que la crête n'est
         large vue de haut, elles se découpaient en pastilles et en dents de scie. */
      if (u_voile < .5) {
        float psi = v_s.x, a = mod(psi - v_m.x + PI, PI2) - PI, C = pow(max(1e-4, .5 + .5 * cos(a)), max(1., v_s.y)), net = smoothstep(.8, .3, length(gp) * u_dpr); haut *= C * net;
        nor = vec3(v_n.xy * clamp(v_m.y * tan(clamp(a, -3., 3.) * .5) * C, -1.6, 1.6) * net, 1.);
        if (v_r.w > .52 && v_m.w > 0.) {   // une vague sur cent dépasse 1,9 fois la moyenne : plus au large que cela, rien ne casse
          float nn = floor(psi / PI2), age = (psi - PI2 * nn) / u_om, r0 = taille(nn, v_r.x, v_r.y, v_r.z) * v_r.w, r1 = taille(nn - 1., v_r.x, v_r.y, v_r.z) * v_r.w, e = smoothstep(1., 1.25, r0) * exp(-age / 7.) * smoothstep(0., .12, age) + smoothstep(1., 1.25, r1) * exp(-(age + u_T) / 7.);   // ce que laissent derrière elles les deux dernières vagues cassées
          e = min(1., e) * v_m.w; if (v_m.z < .5) { float aa = psi - PI2 * floor(psi / PI2 + .5), rr = aa < 0. ? aa > -.35 ? taille(nn + 1., v_r.x, v_r.y, v_r.z) * v_r.w : 0. : r0; e = max(e, smoothstep(1., 1.3, rr) * smoothstep(-.35, 0., aa) * smoothstep(1.2, .1, aa)); }
          ec = max(ec, e * net);
        }
      }
      vec4 c = mer(v_p, normalize(nor), v_e.x, haut, ec, dent);
      if (u_voile > .5) {   // l'écart entre l'eau modelée et la même eau plate : clair sur les crêtes, sombre dans les creux, et l'écume. Le fond peint par la carte reste visible.
        vec4 plat = mer(v_p, vec3(0., 0., 1.), v_e.x, 0., 0., 0.); float e = c.a * smoothstep(0., .06, v_e.y), ecart = dot((c.rgb - plat.rgb) * (1. - c.a), vec3(.3, .55, .15)), a = clamp(abs(ecart) * 2.7, 0., .5) * smoothstep(0., .5, v_e.y);
        vec3 t = ecart > 0. ? vec3(.80, .95, .94) : vec3(.03, .20, .31); float pp = max(length(gp), 1e-5) * u_dpr; vec2 tr = cretes(v_s.x, pp); a *= mix(.25, 1., smoothstep(8., 26., PI2 / pp)); float fil = clamp(tr.x + .30 * tr.y * (1. - tr.x), 0., 1.) * v_s.z * (1. - e) * smoothstep(.1, .8, v_e.y); if (v_s.w <= 0.) fil = 0.; vec4 r = vec4(mix(t * a, vec3(.955, .98, .985), e), a * (1. - e) + e);
        o = (r * (1. - fil) + vec4(.945, .98, .985, 1.) * fil) * u_vu; return; }   // le fil clair de la crête prolonge les crêtes à plat vues de plus loin
     
      if (v_s.w > 0.) { float pp = max(length(gp), 1e-5) * u_dpr; vec2 tr = cretes(v_s.x, pp); c.rgb = mix(c.rgb, vec3(.80, .93, .94), clamp(tr.x + .30 * tr.y * (1. - tr.x), 0., 1.) * v_s.z * (1. - c.a) * smoothstep(.1, .8, v_e.y) * mix(.95, .45, smoothstep(60., 420., PI2 / pp))); }   // le même fil de crête, qui s'efface devant le volume quand on s'approche
      float al = smoothstep(.0, .22, v_e.y) * mix(.45, .97, smoothstep(.1, 2.2, v_e.y)); al = max(al, c.a * smoothstep(.0, .06, v_e.y) * .95) * u_vu;
      o = vec4(c.rgb * al, al); }`;

  /* Les crêtes à plat, à l'échelle de la baie. Une vague de 60 m n'y est plus lisible une à une : on n'en garde qu'une sur deux,
     sur quatre, sur huit… selon l'échelle. Les niveaux sont emboîtés : la crête que l'on suit de loin reste à sa place quand on
     s'approche, les autres viennent en fondu s'intercaler entre elles. Leur tracé (réfraction, abri) est le vrai. */
  const VS_CRETE = COMMUN + LIRE + POSER + `
    layout(location=0) in vec2 a_p; layout(location=1) in vec4 a_b; out vec2 v_c;
    void main() { v_c = min(clamp(a_p, 0., 32.) * a_b.z, u_g.xy - 1.001); gl_Position = poser(vec3(enMetres(v_c), u_N + .3 + leve(9.)), 1.); }`;
  const FS_CRETE = COMMUN + VAGUE + LIRE + `
    uniform float u_vu, u_lref, u_dpr, u_dN, u_f1, u_f2; uniform vec4 u_c1, u_c2; uniform vec2 u_d1, u_d2; in vec2 v_c; out vec4 o;
    // Une fenêtre plus fine (ou la mer en volume) dessine déjà cet endroit : u_c, passage d'une grille à l'autre ; u_d, sa taille ; u_f, ce qu'elle prend.
    float cede(vec4 k, vec2 t, float f) { if (f <= 0.) return 1.; vec2 c = v_c * k.xy + k.zw, b = min(c, t - c) / t; return 1. - f * smoothstep(0., .1, min(b.x, b.y)); }
    vec2 enfle(vec2 t) { float r = fract(t.y); ivec2 j = ivec2(floor(t)); r = r * r * (3. - 2. * r); return mix(gauss(j), gauss(j + ivec2(0, 1)), r); }
    void main() {
      float reste = u_vu * cede(u_c1, u_d1, u_f1) * cede(u_c2, u_d2, u_f2);
      vec2 c = clamp(v_c, vec2(0.), u_g.xy - 1.001); ivec2 i = ivec2(c); vec2 f = c - vec2(i); vec4 w = vec4((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y);
      vec4 a0 = texelFetch(u_A, i, 0), a1 = texelFetch(u_A, i + ivec2(1, 0), 0), a2 = texelFetch(u_A, i + ivec2(0, 1), 0), a3 = texelFetch(u_A, i + ivec2(1, 1), 0);
      float d = dot(w, vec4(a0.w, a1.w, a2.w, a3.w)) + u_dN; w *= vec4(a0.z, a1.z, a2.z, a3.z); float sw = dot(w, vec4(1.)); vec4 q = w / max(sw, 1e-4);   // seules les mailles que la houle atteint comptent
      float S = dot(q, vec4(a0.x, a1.x, a2.x, a3.x)), K = dot(q, vec4(a0.y, a1.y, a2.y, a3.y)), L, J, Lp = plan(enMetres(v_c)); { vec4 b0 = texelFetch(u_B, i, 0), b1 = texelFetch(u_B, i + ivec2(1, 0), 0), b2 = texelFetch(u_B, i + ivec2(0, 1), 0), b3 = texelFetch(u_B, i + ivec2(1, 1), 0); L = dot(q, vec4(b0.x, b1.x, b2.x, b3.x)); J = dot(q, vec4(b0.z, b1.z, b2.z, b3.z)); }
      vec2 g = vec2(dFdx(S), dFdy(S)); float parPoint = max(length(g), 1e-5) * u_dpr;   // radians par point d'écran, perspective comprise
      if (reste < .004 || sw < .4 || d < .1) discard;
      float k = nombreOnde(d), lpx = PI2 / parPoint * k * u_lref / PI2, psi = u_om * u_t - S, fil = 0., dos = 0., E = 1., avant = 0.;
      for (int l = 0; l < 8; l++) {
        float gros = place(lpx * E); if (gros > .001) {
          float n = floor(psi / (PI2 * E) + .5), a = psi - PI2 * E * n, lc = u_lref * E * 5.;
          vec2 b = vec2(0.); if (J < .996) b += enfle(vec2(n * 1.7 + float(l) * 31., L / lc + n * .37)) * cos(J * 1.5708); if (J > .004) b += enfle(vec2(n * 1.7 + float(l) * 31. + 7000., Lp / lc + n * .37)) * sin(J * 1.5708); float al = length(b) * .8;   // la crête s'enfle et s'efface sur sa longueur
          float fort = gros * smoothstep(.2, 1.05, al) * (1. - smoothstep(.6, .999, avant)); vec2 tr = trait(a, parPoint);
          fil = max(fil, fort * tr.x); dos = max(dos, fort * tr.y); if (gros > .999) break; avant = gros;   // un niveau s'efface à mesure que le plus serré prend sa place : coupé net, il laissait des pointillés
        } E *= 2.;
      }
      float H = u_H * K, force = forceDe(H) * smoothstep(.1, 1.6, d); vec2 b = min(c, u_g.xy - c) / u_g.xy; force *= smoothstep(0., .1, min(b.x, b.y)) * smoothstep(.4, .9, sw) * reste;
      float ab = fil * force, bb = dos * force * .30 * (1. - ab); o = vec4(vec3(.945, .98, .985) * ab + vec3(.62, .84, .87) * bb, ab + bb); }`;

  /* Un rouleau : pour chaque vague et chaque rayon remonté depuis le rivage, le profil de la crête, tendu jusqu'au rayon voisin. */
  const RAYON = `
    uniform sampler2D u_RA, u_RD; uniform float u_sr;   // rayons : (x, y, K, B) et (profondeur, rang, phase au départ, phase au bord puis J), u_sr points
    layout(location=0) in vec2 a_r;                      // rayon, numéro de la vague
    vec4 rA, rD; vec2 rp, ru; float rs, rb, rbord;               // rb : phase où cette vague casse
    bool rayon(float i, float n, out float f) {
      int y = int(i), m = int(u_sr) - 1; vec4 D0 = texelFetch(u_RD, ivec2(0, y), 0); float s0 = D0.z, s1 = D0.w; rbord = texelFetch(u_RD, ivec2(1, y), 0).z; rs = u_om * u_t - PI2 * n; float e = clamp((rs - s0) / (s1 - s0), 0., 1.) * float(m); int j = min(int(e), m - 1); float t = e - float(j);
      vec4 a = texelFetch(u_RA, ivec2(j, y), 0), b = texelFetch(u_RA, ivec2(j + 1, y), 0); rA = mix(a, b, t); rD = mix(texelFetch(u_RD, ivec2(j, y), 0), texelFetch(u_RD, ivec2(j + 1, y), 0), t);
      rp = enMetres(rA.xy); int j2 = min(j + 3, m), j1 = max(j - 3, 0); ru = enMetres(texelFetch(u_RA, ivec2(j2, y), 0).xy) - enMetres(texelFetch(u_RA, ivec2(j1, y), 0).xy); ru /= max(length(ru), .01);
      f = taille(n, rD.y, plan(rp), mix(texelFetch(u_RD, ivec2(max(j, 1), y), 0).w, texelFetch(u_RD, ivec2(j + 1, y), 0).w, t)); int lo = 0, hi = m; for (int k = 0; k < 7; k++) { int mi = (lo + hi) / 2; if (texelFetch(u_RA, ivec2(mi, y), 0).w * f >= 1.) hi = mi; else lo = mi; } float b0 = texelFetch(u_RA, ivec2(lo, y), 0).w * f, b1 = texelFetch(u_RA, ivec2(hi, y), 0).w * f; rb = s0 + (s1 - s0) * (float(lo) + clamp((1. - b0) / max(b1 - b0, 1e-4), 0., 1.)) / float(m);
      return rs >= s0 && rs <= s1; }`;
  const VS_ROULEAU = COMMUN + VAGUE + LIRE + POSER + RAYON + `
    out vec3 v_p, v_n; out vec4 v_q;   // v_q : part du profil, écume, hauteur relative, profondeur
    out vec2 v_l; out float v_tenu, v_h;
    float bruit1(float x) { float i = floor(x), t = fract(x); t = t * t * (3. - 2. * t); return mix(gauss(ivec2(int(i), 7)).x, gauss(ivec2(int(i) + 1, 7)).x, t); }
    float Hn, U, Bo, St, Pb; // hauteur, avancée de la lèvre (0 à 1), bourrelet (0 à 1), redressement, finesse du dos (1/m²)
    vec2 profil(float j) {
      vec2 p, b;
      if (j <= 8.) { float t = j / 8., x = -(1. - t) * sqrt(1. - t * .35) * 1.7 / sqrt(Pb); p = vec2(x / Hn, exp(-Pb * x * x)); b = vec2(-2.4 * (1. - t), .62 * (.30 + .70 * t * t * (3. - 2. * t))); return mix(p, b, Bo); }
      float V = 1.02 + .42 * u_pl, tz = (j - 8.) / 18.; b = vec2(1.45 * pow(tz, .85) + .16 * sin(tz * PI), .62 * pow(max(0., 1. - tz), .62) - .04 * tz);
      float raide = mix(2.6 / sqrt(max(Pb, .002)) / Hn * .8, .42, St);
      if (j <= 14.) { float s = (j - 8.) / 6. * U; p = vec2(V * s, 1. + .16 * s * (1. - s) - .97 * s * s); }
      else if (j <= 19.) { float e = (j - 14.) / 5., s = (1. - e) * U; p = vec2(V * s - .02 * e, 1. + .16 * s * (1. - s) - .97 * s * s - (.035 + .20 * pow(e, .7)) * smoothstep(0., .12, U)); }
      else { float t = (j - 19.) / 7., z0 = 1. - .235 * smoothstep(0., .12, U); vec2 lisse = vec2(raide * t * (1. + .3 * t), z0 * pow(1. - t, 1.25)), creuse = vec2(-.02 - .33 * sin(PI * min(1., t * 1.12)) + 1.5 * t * t * t, z0 * pow(1. - t, 1.05)); p = mix(lisse, creuse, U); }
      return mix(p, b, Bo); }
    void main() {
      float cote = float(gl_VertexID & 1), j = float(gl_VertexID >> 1), f; bool la = rayon(a_r.x + cote, a_r.y, f); float d = max(rD.x, .05), r = f * rA.w, k = nombreOnde(d);
      Hn = max(.05, hauteur(f, rA.z, r)); float tau = (rs - rb) / u_om, casse = step(1., r), Tp = 1.5 * sqrt(2. * Hn / 9.81) * mix(.55, 1., u_pl);
      St = smoothstep(.55, 1., r); U = casse * clamp(tau / Tp, 0., 1.); U = U * mix(.5, 1., u_pl); Bo = casse * smoothstep(Tp * .95, Tp * 1.9, tau); Pb = finesse(Hn, d, k) * k * k * .25 * (1. - .3 * St);
      vec2 p = profil(j), a = profil(max(0., j - .5)), b = profil(min(26., j + .5)); vec2 tg = (b - a) * vec2(1., 1.); vec2 nn = normalize(vec2(-tg.y, tg.x) + vec2(0., 1e-4));
      float g = Bo * smoothstep(0., 3., j) * (1. - smoothstep(24., 26., j)), br = bruit1(rD.y / 6.5 + a_r.y * 13.7 + u_t * .35) * .75 + bruit1(rD.y / 2.6 + j * .23 + a_r.y * 3.1 - u_t * 1.1) * .55 + bruit1(rD.y / 1.3 - j * .55 + u_t * 2.3) * .4; p += g * vec2(.20, .15 * smoothstep(-.05, .25, p.y)) * br;
      float frise = U * (1. - Bo) * smoothstep(11., 14., j) * (1. - smoothstep(14., 16., j)); p += frise * vec2(.10, .06) * bruit1(rD.y / 1.1 + a_r.y * 5.3);   // la lèvre n'est pas droite
      float tenu = smoothstep(.6, .82, r) * smoothstep(.12, .45, d) * smoothstep(0., 1., rbord) * (la ? 1. : 0.), moy = hauteur(.63, rA.z, .63 * rA.w), bas = -moy / sqrt(PI * finesse(moy, d, k));
      float bout = smoothstep(0., mix(2., 4., Bo), j) * (1. - smoothstep(23., 26., j)); float E = gros(d); v_p = vec3(rp + ru * p.x * Hn * (p.x > 0. ? mix(1., E, .7) : 1.), u_N + (bas + p.y * Hn) * E - (1. - bout) * .22 - (1. - tenu) * (Hn * E * .25 + .4) + leve(rD.x));   // grossie, la lèvre avance aussi ; le dos garde sa largeur, celle de la nappe
     
      v_n = normalize(vec3(ru * nn.x, nn.y)); float lev = U * (1. - Bo);
      float ec = max(Bo * mix(.95, 1.25, smoothstep(0., 6., j)), lev * smoothstep(10., 14., j) * (1. - smoothstep(15., 18., j)) * .95); ec = max(ec, casse * smoothstep(.75 * Tp, Tp * 1.15, tau) * smoothstep(8., 11., j)); ec = max(ec, .5 * smoothstep(.9, 1., r) * smoothstep(6.5, 8., j) * (1. - smoothstep(9., 11., j)));
      v_q = vec4(j / 26., ec, p.y * teinte(Hn, rA.z, d), d); v_l = vec2(rD.y, j < 19.5 ? p.x * Hn : p.x * Hn + p.y * Hn * 1.4); v_tenu = tenu * smoothstep(.70, .96, r); v_h = Hn * St * St;
      v_tenu *= smoothstep(.12, .55, Hn); gl_Position = poser(v_p, 1.75); }`;   // un sommet sans rouleau reste à sa place, transparent : envoyé hors de l'écran, il étirait le brin en lame
  const FS_ROULEAU = COMMUN + COULEUR + `
    in vec3 v_p, v_n; in vec4 v_q; in vec2 v_l; in float v_tenu, v_h; out vec4 o; uniform float u_vu;
    void main() {
      vec3 n = normalize(v_n), v = normalize(u_oeil - v_p); if (dot(n, v) < 0.) n = -n;
      float fil = texture(u_bruit, vec2(v_l.x / 9., v_l.y / 26. + u_t * .11)).g, dent = .55 * texture(u_bruit, vec2(v_l.x / 13., v_l.y / 11.)).g + .45 * texture(u_bruit, vec2(v_l.x / 4.3, v_l.y / 4.7 - u_t * .07)).g;
      float face = smoothstep(.70, .80, v_q.x) * (1. - smoothstep(.96, 1., v_q.x)); float ec = max(v_q.y, face * .42 * smoothstep(.35, .8, fil));   // l'écume du creux est aspirée le long de la face
      float grain = texture(u_bruit, v_l / 2.6 + u_t * vec2(.05, .13)).r; n = normalize(n + (vec3(texture(u_bruit, v_l / 3.7 - u_t * .06).ba - .5, 0.)) * (.25 + 1.1 * v_q.y));
      vec4 c = mer(v_p, n, max(1.2, v_q.w * .8), v_q.z, ec, dent); c.rgb *= mix(1., .90 + .16 * grain, clamp(v_q.y, 0., 1.)); c.rgb *= 1. - .26 * face * (1. - v_q.z) * smoothstep(.9, 2.8, v_h);
      if (u_voile > .5) c.rgb = mix(vec3(.47, .66, .65), vec3(.955, .98, .985) * (.88 + .12 * grain), c.a);
      float al = mix(.97, 1., c.a) * smoothstep(0., .5, v_tenu) * mix(smoothstep(0., .24, v_q.x), 1., .6 * clamp(v_q.y, 0., 1.)) * u_vu; al *= mix(1., clamp(c.a * 1.1 - .06 + .6 * smoothstep(2., 3.6, v_h), 0., 1.), u_voile); if (al < .01) discard;   // le dos se fond dans la nappe
      o = vec4(c.rgb * al, al); }`;

  // Embruns : là où la lèvre retombe. Chaque goutte est un point qui suit une trajectoire de chute.
  const GOUTTE = `
    uniform float u_px; out float v_a; out float v_g;
    vec4 goutte(vec3 p, float rayon, float alpha) { vec4 g = poser(p, 2.); gl_PointSize = clamp(rayon * u_px / g.w, 0., 90.); v_a = alpha * smoothstep(.7, 2.2, gl_PointSize); if (alpha < .01) return vec4(2., 2., 2., 1.); return g; }`;
  const VS_EMBRUN = COMMUN + VAGUE + LIRE + POSER + RAYON + GOUTTE + `
    void main() {
      float id = float(gl_VertexID), f; vec2 g1 = gauss(ivec2(int(a_r.x) * 31 + gl_VertexID, int(a_r.y))), g2 = gauss(ivec2(int(a_r.x) * 31 + gl_VertexID, int(a_r.y) + 5000)); bool la = rayon(a_r.x, a_r.y, f); v_g = fract(g1.x * 7.3);
      float r = f * rA.w, H = hauteur(f, rA.z, r), tau = (rs - rb) / u_om, Tp = 1.5 * sqrt(2. * H / 9.81) * mix(.55, 1., u_pl), fin = step(id, 2.5), t = tau - (fin > .5 ? Tp * .25 : Tp * .8) - abs(g2.x) * .35;
      float He = H * gros(rD.x), vie = fin > .5 ? 1.5 : 1.3, x = (fin > .5 ? .1 : 1.15) * mix(H, He, .7), vz = fin > .5 ? .7 : sqrt(2. * 9.81 * He * (.28 + .3 * abs(g2.y))); vec2 lat = vec2(-ru.y, ru.x);
      vec3 p = vec3(rp + ru * (x + (fin > .5 ? -2.2 : 1.6 * g1.y) * t) + lat * g1.x * 2.2, u_N + (fin > .5 ? .95 : .25) * He + vz * t - 4.4 * t * t); p.z = max(p.z, u_N - .2) + leve(rD.x);
      bool ok = la && r >= 1. && t > 0. && t < vie && H > .7; gl_Position = goutte(p, (fin > .5 ? .35 : .45) + .10 * H * abs(g1.x) + t * .6, ok ? (fin > .5 ? .30 : .55) * (1. - t / vie) * smoothstep(.7, 1.6, H) : 0.); }`;
  // Gerbes : la vague frappe un rocher, l'eau jaillit et retombe.
  const VS_GERBE = COMMUN + VAGUE + LIRE + POSER + GOUTTE + `
    layout(location=0) in vec4 a_c; layout(location=1) in vec4 a_d; layout(location=2) in vec2 a_e;   // (i, j, phase, rang), (hauteur, fond, mur, nx), (ny, B)
    void main() {
      ivec2 g = ivec2(int(a_c.x) * 57 + gl_VertexID, int(a_c.y)); float psi = u_om * u_t - a_c.z, n = floor(psi / PI2), tau = (psi - PI2 * n) / u_om; vec2 g1 = gauss(g + ivec2(0, int(n) * 911)), g2 = gauss(g + ivec2(3, int(n) * 911 + 77)); v_g = fract(g1.y * 5.1);
      float f = taille(n, a_c.w, 0., 0.), H = min(f * a_d.x, .85 * a_d.y), haut = min(H * (1.1 + 1.5 * f * f), a_d.z + 5.) * (.35 + .5 * abs(g1.x)) * u_ex, v0 = sqrt(2. * 9.81 * max(haut, .01)), t = tau - abs(g2.y) * .28, vie = 1.9 * v0 / 9.81 + .35; vec2 no = vec2(a_d.w, -a_e.x);
      vec3 p = vec3(enMetres(a_c.xy) + no * (1.2 + (.8 + .9 * abs(g2.x)) * t) + vec2(-no.y, no.x) * (g1.y * 2.6 + g2.x * .9 * t), u_N + v0 * t - 4.9 * t * t); p.z = max(p.z, u_N - .3) + leve(a_d.y);
      bool ok = t > 0. && t < vie && H > .45; gl_Position = goutte(p, .55 + .16 * haut + t * .8, ok ? .8 * (1. - t / vie) * smoothstep(.45, 1.1, H) : 0.); }`;
  const FS_GOUTTE = `#version 300 es
    precision highp float; uniform sampler2D u_bruit; uniform float u_vu; in float v_a, v_g; out vec4 o;
    void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = length(q); if (d > 1.) discard; float b = texture(u_bruit, gl_PointCoord * .16 + v_g).r, a = v_a * u_vu * smoothstep(1., .15, d + (b - .5) * .9); o = vec4(vec3(.95, .975, .99) * a, a); }`;

  // ---------- Petits outils ----------
  function programme(gl, vs, fs) {
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  }
  function inverse(m) {   // inverse d'une matrice 4 × 4 rangée par colonnes
    const a = Array.from({ length: 4 }, (_, i) => [m[i], m[4 + i], m[8 + i], m[12 + i], +(i === 0), +(i === 1), +(i === 2), +(i === 3)]);
    for (let c = 0; c < 4; c++) { let p = c; for (let i = c + 1; i < 4; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c]; if (!d) return null; for (let j = 0; j < 8; j++) a[c][j] /= d; for (let i = 0; i < 4; i++) if (i !== c) { const f = a[i][c]; for (let j = 0; j < 8; j++) a[i][j] -= f * a[c][j]; } }
    return a.map(l => l.slice(4));
  }
  // Bruits qui se répètent sans couture, 256 × 256. R : nuages ; V : dentelle d'écume ; B, A : pente des rides.
  // L'œil : le point que la matrice envoie à l'infini.
  function oeilDe(m) { const I = inverse(m); if (!I) return null; const h = [I[0][2], I[1][2], I[2][2], I[3][2]]; return [h[0] / h[3], h[1] / h[3], h[2] / h[3]]; }
  function bruits() {
    const n = 256, alea = (() => { let s = 12345; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); })();
    const champ = c => { const g = Float32Array.from({ length: c * c }, alea), o = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * c / n, y = j * c / n, a = x | 0, b = y | 0; let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = (p, r) => g[(r % c) * c + p % c]; o[j * n + i] = (q(a, b) * (1 - u) + q(a + 1, b) * u) * (1 - v) + (q(a, b + 1) * (1 - u) + q(a + 1, b + 1) * u) * v; } return o; };
    const somme = (l) => { const o = new Float32Array(n * n); let t = 0; for (const [c, p] of l) { const f = champ(c); t += p; for (let k = 0; k < o.length; k++) o[k] += f[k] * p; } let a = 1e9, b = -1e9; for (const v of o) { a = Math.min(a, v); b = Math.max(b, v); } return o.map(v => (v - a) / (b - a)); };
    const nu = somme([[8, 1], [16, .6], [32, .35], [64, .2]]), h = somme([[9, 1], [19, .8], [41, .55], [83, .3]]);
    // Dentelle : distance au bord des cellules d'un semis de points, comme l'écume qui s'étire en mailles.
    const cel = (c, d) => { const P = Array.from({ length: c * c }, () => [alea(), alea()]), o = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const w = d ? (nu[j * n + i] - .5) * d : 0, x = i * c / n + w, y = j * c / n + (d ? (h[j * n + i] - .5) * d : 0); let f1 = 9, f2 = 9; const a = Math.floor(x), b = Math.floor(y); for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const p = P[((b + r + c * 4) % c) * c + (a + q + c * 4) % c], e = Math.hypot(a + q + p[0] - x, b + r + p[1] - y); if (e < f1) { f2 = f1; f1 = e; } else if (e < f2) f2 = e; } o[j * n + i] = 1 - Math.min(1, (f2 - f1) * 1.9); } return o; };
    const c1 = cel(10, 1.1), c2 = cel(23, .9), d = new Uint8Array(4 * n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, e = (a, b) => h[((b + n) % n) * n + (a + n) % n]; d[4 * k] = nu[k] * 255; d[4 * k + 1] = Math.min(255, Math.max(0, (.50 * c1[k] + .27 * c2[k] + .30 * nu[k]) * 255)); d[4 * k + 2] = Math.min(255, Math.max(0, 128 + (e(i + 1, j) - e(i - 1, j)) * 900)); d[4 * k + 3] = Math.min(255, Math.max(0, 128 + (e(i, j + 1) - e(i, j - 1)) * 900)); }
    return d;
  }

  async function installer(app, opts) {
    opts = opts || {}; const map = app.map, racine = new URL(opts.donnees || './', location.href).href, index = opts.genre ? { emprise: opts.emprise } : await (await fetch(racine + 'relief/index.json')).json(), surCalcul = [];
    const tuiles = opts.genre ? null : await S.module('vagues', 'vagues-tuiles.js', { racine, index });
    // Le relief de la carte devient celui-ci : la terre et les fonds, d'un seul tenant. Une carte qui prête ses altitudes garde le sien.
    if (tuiles) { const t = map.getTerrain(); if (t) map.setTerrain(null); map.getSource('relief').setTiles(['vagues://{z}/{x}/{y}']); if (t) map.once('idle', () => { if (!map.getTerrain()) map.setTerrain(t); }); }

    // ---------- Le calcul, dans un fil à part ----------
    const ici0 = document.querySelector('script[src*="socle/vagues.js"]').src, adresse = new URL('vagues-calcul.js', ici0); adresse.search = new URL(ici0).search;
    const fil = new Worker(adresse.href), attente = new Map(); let num = 0, dehors = false;
    const durees = []; fil.onmessage = e => { durees.push([e.data.r ? 'fin' : e.data.v && e.data.v.G.w > 512 ? 'champ' : 'vue', Math.round(e.data.ms)]); if (durees.length > 40) durees.shift(); const f = attente.get(e.data.id); attente.delete(e.data.id); if (f) f(e.data); };
    const demander = m => new Promise(res => { const id = ++num; attente.set(id, res); fil.postMessage({ ...m, id }); });
    // Une grille d'altitudes, prise telle quelle dans les tuiles du zoom z (ou dans leurs parentes).
    async function altitudes(z, x, y) {   // hors de l'emprise, ou de loin : la tuile de relief de la carte, relue
      const im = await createImageBitmap(new Blob([await S.tuile(opts.genre || 'vagues', [z, x, y])]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas'); c.width = c.height = 512; const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(im, 0, 0);
      const d = ctx.getImageData(0, 0, 512, 512).data, a = new Float32Array(262144); for (let k = 0, q = 0; k < 262144; k++, q += 4) a[k] = d[q] * 256 + d[q + 1] + d[q + 2] / 256 - 32768; return a;
    }
    async function grille(z, lon, lat, cote, haut = cote) {
      const pasM = 2 * R / ((1 << z) * 512), [x, y] = S.versMerc(lon, lat), i0 = Math.round((x + R) / pasM) - cote / 2, j0 = Math.round((R - y) / pasM) - haut / 2, o = new Float32Array(cote * haut).fill(50), L = [];
      for (let ty = Math.floor(j0 / 512); ty <= Math.floor((j0 + haut - 1) / 512); ty++) for (let tx = Math.floor(i0 / 512); tx <= Math.floor((i0 + cote - 1) / 512); tx++) L.push((async () => {
        let lire; if (tuiles && z >= ZL) { const p = tuiles.parente(z, tx, ty), a = p && await tuiles.altis(...p); if (!a) return; lire = p[0] === z ? (i, j) => a[j * 512 + i] : tuiles.lecteur(a, 512, p[0], z, tx, ty); }
        else { const a = await altitudes(z, tx, ty).catch(() => null); if (!a) return; lire = (i, j) => a[j * 512 + i]; }
        for (let j = Math.max(j0, ty * 512); j < Math.min(j0 + haut, ty * 512 + 512); j++) for (let i = Math.max(i0, tx * 512); i < Math.min(i0 + cote, tx * 512 + 512); i++) o[(j - j0) * cote + i - i0] = lire(i - tx * 512, j - ty * 512);
      })()); await Promise.all(L);
      return { w: cote, h: haut, pasM, pas: pasM * Math.cos(lat * RAD), x0: i0 * pasM - R, y1: R - j0 * pasM, z: o, lon, lat };
    }

    // La droite en travers de la houle, dans le repère local d'une grille centrée en (x, y) de Mercator ; k : mètres par unité de Mercator. Même origine pour toutes.
    const origine = (e => S.versMerc((e[0] + e[2]) / 2, (e[1] + e[3]) / 2))(index.emprise), droite = (x, y, k, dir) => { const a = (dir + 180) * RAD, c = Math.cos(a), q = -Math.sin(a); return [c, q, ((x - origine[0]) * c + (y - origine[1]) * q) * k]; };
    let grossi = 1, seuil = null, eclat = 1;   // zoom autour duquel les vagues apparaissent (null : à toutes les échelles) ; leur éclat, moindre sur une carte de nuit
    let voulu = null, fait = null, ici = null, enCours = false, res = null, allumee = true, refaire = 0;
    const cleDe = s => [s.H.toFixed(2), s.T.toFixed(1), Math.round(s.dir / 2), s.N.toFixed(1)].join('/');
    // La fenêtre du calcul suit la vue, un peu décalée vers le large.
    function lieu() { const c = map.getCenter(), a = (voulu ? voulu.dir : 300) * RAD, k = 1 / (TERRE * Math.cos(c.lat * RAD) / 360); return [c.lng + 420 * Math.sin(a) * k, c.lat + 420 * Math.cos(a) / 111320]; }
    /* Le champ : la houle sur toute la côte de la carte, à grosse maille. Il est calculé d'abord, une fois par état de mer ; les
       autres calculs en héritent (mêmes crêtes, mêmes abris), et il se voit partout où rien de plus fin n'est encore prêt. */
    const large = opts.large || index.emprise; let base = null, champ = null, reliefChamp = null, champEnCours = false, ratesChamp = 0;
    const ecartDir = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
    function basculer() {   // l'état de mer a-t-il assez changé ? Sur une carte qui suit la prévision, on ne refait pas tout pour un dixième de seconde.
      if (!base) return true; const l = opts.discret ? [.45, 9, .8, .35] : [.05, 1, .4, 9];
      return Math.abs(voulu.T - base.T) > l[0] || ecartDir(voulu.dir, base.dir) > l[1] || Math.abs(voulu.N - base.N) > l[2] || (voulu.points || []).some((p, i) => !base.points[i] || Math.abs(Math.log(p.H / voulu.H * base.H / base.points[i].H)) > l[3]);
    }
    async function suivreChamp() {
      if (champEnCours || !voulu || !allumee || map.getZoom() < ZPLAT - .2 || ratesChamp > 2 || !basculer()) return;
      champEnCours = true; const v = { H: voulu.H, T: voulu.T, dir: voulu.dir, N: voulu.N, points: (voulu.points || []).map(p => ({ ...p })) };
      try {
        const m = { champ: true, sc: { H: v.H, T: v.T, dir: v.dir, N: v.N }, gain: opts.gain ? opts.gain(v.T, v.dir) : null, points: v.points.map(p => { const [x, y] = S.versMerc(p.p[0], p.p[1]); return { x, y, H: p.H }; }) };
        if (!reliefChamp) { const n = (a, b) => Math.min(1024, Math.ceil((a / 360 * 512 * (1 << ZW) + 2 * b) / 128) * 128), lat = (large[1] + large[3]) / 2; reliefChamp = await grille(ZW, (large[0] + large[2]) / 2, lat, n(large[2] - large[0], 60), n((large[3] - large[1]) / Math.cos(lat * RAD), 60)); m.W = reliefChamp; }
        const r = await demander(m); if (r.erreur) throw new Error(r.erreur);
        base = v; ratesChamp = 0; champ = r.v; calque.nouveauChamp = !!champ; cleVue = fait = null; map.triggerRepaint();
      } catch (x) { console.warn('Vagues, champ :', x); reliefChamp = null; if (++ratesChamp > 2) base = v; } finally { champEnCours = false; }
      setTimeout(toutSuivre, 30);
    }
    async function suivre() {
      if (enCours || !base || !allumee || map.getZoom() < ZMIN - .3) return;
      const p = lieu(), e = index.emprise; if (p[0] < e[0] || p[0] > e[2] || p[1] < e[1] || p[1] > e[3]) { if (!dehors) { dehors = true; suivreVue(); map.triggerRepaint(); } return; } dehors = false;
      const loin = !ici || app.distKm(p, ici) > .75, etat = { H: voulu.H, T: base.T, dir: base.dir, N: voulu.N }, cle = cleDe(etat); if (!loin && cle === fait) return;
      enCours = true; const sc = etat, premier = !res && !opts.discret; if (premier && app.occupe) app.occupe(true, 'Calcul des vagues…');
      try {
        let m = { sc }; if (loin) { const [F, C] = await Promise.all([grille(ZF, p[0], p[1], COTE), grille(ZL, p[0] + .035 * Math.sin(sc.dir * RAD), p[1] + .025 * Math.cos(sc.dir * RAD), LOIN)]); m = { sc, F, C }; }
        const r = await demander(m); if (r.erreur) throw new Error(r.erreur);
        if (loin) ici = p; fait = cle; if (r.r) { res = r; calque.nouveau = true; map.triggerRepaint(); surCalcul.forEach(f => { try { f(r); } catch (x) { console.error(x); } }); }
      } catch (x) { console.warn('Vagues :', x); refaire++; } finally { enCours = false; if (premier && app.occupe) app.occupe(false); }
      if (refaire < 4) setTimeout(suivre, 60);   // la vue ou la houle ont pu changer pendant ce temps
    }
    /* À l'échelle de la baie : la vue entière, à grosse maille (2 à 4 points d'écran), pour les crêtes à plat. Un calcul d'une
       seconde, refait seulement quand la vue sort du précédent ou que la mer change. */
    let vue = null, cleVue = null, vueEnCours = false;
    async function suivreVue() {
      const z = map.getZoom(); if (vueEnCours || !base || !allumee || (!dehors && z > ZMIN + .5 && calque.pret)) return;
      const c = map.getCenter(), zl = Math.min(dehors ? ZF : ZL, Math.floor(z - Math.log2(1.35 * Math.max(innerWidth, innerHeight) / COTEV))), sc = { H: voulu.H, T: base.T, dir: base.dir, N: Math.round(voulu.N * 2) / 2 }; if (zl <= ZW) return;   // de si loin, le champ suffit
      const cle = [zl, sc.T.toFixed(1), Math.round(sc.dir / 3), sc.N].join('/'), cote = COTEV * TERRE * Math.cos(c.lat * RAD) / 1000 / ((1 << zl) * 512);   // côté de la fenêtre, en km
      if (cle === cleVue && vue && app.distKm([c.lng, c.lat], vue.centre) < cote * .14) return;
      vueEnCours = true; const centre = [c.lng, c.lat];
      try { const r = await demander({ V: await grille(zl, c.lng, c.lat, COTEV), sc }); if (r.erreur) throw new Error(r.erreur); cleVue = cle; if (r.v) { vue = r.v; vue.centre = centre; calque.nouvelleVue = true; map.triggerRepaint(); } }
      catch (x) { console.warn('Vagues, vue entière :', x); cleVue = cle; } finally { vueEnCours = false; }
      setTimeout(suivreVue, 80);
    }
    const toutSuivre = () => { refaire = 0; suivreChamp(); suivre(); suivreVue(); };
    map.on('moveend', toutSuivre);
    /* La carte pose le centre de la vue sur le relief : en mer, c'était le fond, et la caméra passait sous l'eau. On lui dit que
       le sol, là, est la surface. Réglage interne à MapLibre 5.24 (lecture d'altitude du terrain) : à relire en changeant de version. */
    function plancher() {
      const T = map.terrain; if (!T || T._surface) return; T._surface = true;
      for (const f of ['getElevationForLngLatZoom', 'getElevationForLngLat']) if (T[f]) { const g = T[f].bind(T); T[f] = (...a) => { const v = g(...a); return allumee && voulu && map.getZoom() >= ZMIN ? Math.max(v, (voulu.N + .4) * (T.exaggeration || 1)) : v; }; }
      // La caméra visant la surface, le plan de coupe lointain, calé sur la tuile du centre, coupait les fonds plus creux qu'elle : la carte y disparaissait.
      if (T.getMinTileElevationForLngLatZoom) { const g = T.getMinTileElevationForLngLatZoom.bind(T); T.getMinTileElevationForLngLatZoom = (...a) => { const v = g(...a); return allumee && voulu ? Math.min(v, 0) - 80 * (T.exaggeration || 1) : v; }; }
    }
    map.on('terrain', plancher); plancher();
    /* En 3D, MapLibre garde l'image drapée de chaque morceau de terrain et ne la refait que si ses tuiles changent. En 5.24, un
       calque éteint dont la source sert encore ailleurs (les aplats du Plan sous la photo, quand ses noms restent) la fait
       refaire à chaque image : sans gravité sur une carte immobile, ruineux pour une mer animée (seize fois plus lent à
       l'essai). On ne lui montre donc que les calques allumés. Réglage interne : à relire en changeant de version. */
    function drape() {
      const D = map.painter.renderToTexture, C = D && Object.getPrototypeOf(D); if (!C || C._allumes || !C.prepareForRender) return; C._allumes = true;
      const preparer = C.prepareForRender; C.prepareForRender = function (style, zoom) { return preparer.call(this, Object.create(style, { _order: { value: style._order.filter(id => !style._layers[id].isHidden(zoom)) } }), zoom); };
    }
    map.on('render', drape);

    // ---------- Le dessin ----------
    let t0 = performance.now() / 1000 - 400, touche = performance.now(), dort = 0;
    /* Repos : sans un geste pendant opts.repos secondes, la mer se fige et la carte ne redessine plus rien (batterie d'un
       téléphone laissé ouvert) ; elle repart où elle en était au premier toucher. */
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;   // « réduire les animations » sur l'appareil : les vagues sont dessinées, immobiles
    if (opts.repos && !calme) for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(e, () => { touche = performance.now(); if (dort) { t0 += (touche - dort) / 1000; dort = 0; map.triggerRepaint(); } }, { passive: true, capture: true });
    let horloge = null;   // horloge : pour figer l'instant (essais, captures)
    const calque = {
      id: 'vagues', type: 'custom', renderingMode: '3d', nouveau: false,
      onAdd(m, gl) {
        this.gl = gl; this.nappe = programme(gl, VS_NAPPE, FS_NAPPE); this.rouleau = programme(gl, VS_ROULEAU, FS_ROULEAU); this.embrun = programme(gl, VS_EMBRUN, FS_GOUTTE); this.gerbe = programme(gl, VS_GERBE, FS_GOUTTE); this.crete = programme(gl, VS_CRETE, FS_CRETE);
        // Le carreau : 32 × 32 mailles et sa jupe, qui cache les joints entre carreaux de finesses différentes.
        const v = [], ix = []; for (let j = -1; j <= 33; j++) for (let i = -1; i <= 33; i++) v.push(i, j); for (let j = 0; j < 34; j++) for (let i = 0; i < 34; i++) { const a = j * 35 + i; ix.push(a, a + 1, a + 35, a + 1, a + 36, a + 35); }
        const tampon = (c, d, u) => { const b = gl.createBuffer(); gl.bindBuffer(c, b); gl.bufferData(c, d, u || gl.STATIC_DRAW); return b; };
        gl.bindVertexArray(null); this.vaoN = gl.createVertexArray(); this.vaoR = gl.createVertexArray(); this.vaoE = gl.createVertexArray(); this.vaoG = gl.createVertexArray();
        const vb = tampon(gl.ARRAY_BUFFER, new Float32Array(v)), ib = tampon(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix)); this.nI = ix.length; this.bB = gl.createBuffer(); this.bR = gl.createBuffer(); this.bC = gl.createBuffer();
        gl.bindVertexArray(this.vaoN); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, this.bB); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
        for (const va of [this.vaoR, this.vaoE]) { gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, this.bR); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1); }
        gl.bindVertexArray(this.vaoG); gl.bindBuffer(gl.ARRAY_BUFFER, this.bC); for (const [k, n, o] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(k, 1); } gl.bindVertexArray(null);
        const tex = (min, mag, wrap) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, u] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, u); return x; };
        gl.activeTexture(gl.TEXTURE0); this.tb = tex(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, bruits()); gl.generateMipmap(gl.TEXTURE_2D);
        this.t = {}; for (const k of ['fA', 'fB', 'fC', 'lA', 'lB', 'RA', 'RD', 'vA', 'vB', 'wA', 'wB']) this.t[k] = tex(gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
        if (res) this.nouveau = true; if (vue) this.nouvelleVue = true; if (champ) this.nouveauChamp = true; this.vueDepuis = this.champDepuis = 0;
      },
      onRemove(m, gl) { for (const k of ['nappe', 'rouleau', 'embrun', 'gerbe', 'crete']) if (this[k]) gl.deleteProgram(this[k].p); for (const k in this.t || {}) gl.deleteTexture(this.t[k]); gl.deleteTexture(this.tb); this.pret = false; },
      envoyer(gl) {
        const { r, l } = res, f32 = (k, w, h, d) => { gl.bindTexture(gl.TEXTURE_2D, this.t[k]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, d); };
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        for (const [q, a, b, gr] of [[r, 'fA', 'fB', r], [l, 'lA', 'lB', l.G]]) {
          const n = gr.w * gr.h, A = new Float32Array(4 * n), B = new Float32Array(4 * n), N = r.sc.N;
          for (let c = 0, o = 0; c < n; c++, o += 4) { A[o] = q.S[c]; A[o + 1] = q.K[c]; A[o + 2] = q.bon[c] ? q.B[c] : q === r ? q.B[c] : -2; A[o + 3] = N - q.d[c]; B[o] = q.L[c]; const e = 1 - .5 * q.J[c]; B[o + 1] = q.ux[c] * e; B[o + 2] = -q.uy[c] * e; B[o + 3] = q === r ? q.R[c] : 0; }
          f32(a, gr.w, gr.h, A); f32(b, gr.w, gr.h, B);
        }
        gl.bindTexture(gl.TEXTURE_2D, this.t.fC); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, r.w, r.h, 0, gl.RED, gl.UNSIGNED_BYTE, r.couvert.map(v => v ? 255 : 0));
        if (r.rayons.n) { f32('RA', r.rayons.m, r.rayons.n, r.rayons.A); f32('RD', r.rayons.m, r.rayons.n, r.rayons.D); }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bC); gl.bufferData(gl.ARRAY_BUFFER, r.chocs, gl.STATIC_DRAW); this.nC = r.chocs.length / 10;
        for (const G of [r, l.G]) {   // les carreaux sans une goutte d'eau ne sont pas dessinés
          const q = G === r ? r : l, bw = Math.ceil(G.w / 32), bh = Math.ceil(G.h / 32), m = G.mouille = new Uint8Array(bw * bh); G.bw = bw; for (let j = 0, c = 0; j < G.h; j++) for (let i = 0; i < G.w; i++, c++) if (q.d[c] > -1.5) m[(j >> 5) * bw + (i >> 5)] = 1;
        }
        // Repère local : l'origine au centre de la grille fine, x vers l'est, y vers le nord, z vers le haut, en mètres.
        const demi = r.w / 2 * r.pasM; this.ox = (r.x0 + demi + R) / (2 * R); this.oy = (R - r.y1 + demi) / (2 * R); this.ech = r.pasM / r.pas / (2 * R);
        const dl = l.G.w / 2 * l.G.pasM, k = r.pas / r.pasM; this.pq = droite(r.x0 + demi, r.y1 - demi, k, r.sc.dir); this.dec = [(l.G.x0 + dl - r.x0 - demi) * k, (l.G.y1 - dl - r.y1 + demi) * k]; this.fond = r; this.large = l;  this.nouveau = false; this.pret = true;
      },
      render(gl, args) {
        if (!allumee) return; const z = map.getZoom(), M = args.defaultProjectionData.mainMatrix, rel = map.getTerrain();
        // Repère local d'un calcul. En 3D, la mer suit l'exagération du relief ; à plat, sa surface est posée sur la carte, sinon les vagues se décaleraient du rivage peint.
        const repere = (ox, oy, e, N) => { const m = new Array(16), ez = e * (rel ? rel.exaggeration || 1 : 1), z0 = rel ? 0 : N; for (let r = 0; r < 4; r++) { m[r] = M[r] * e; m[4 + r] = -M[4 + r] * e; m[8 + r] = M[8 + r] * ez; m[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r] - M[8 + r] * ez * z0; } return m; };
        const prochaine = ms => { if (horloge == null && !dort && opts.repos && (calme || performance.now() - touche > opts.repos * 1000)) dort = performance.now(); if (horloge == null && !dort && !document.hidden) { clearTimeout(this.minuterie); this.minuterie = setTimeout(() => map.triggerRepaint(), ms); } };
        const temps = horloge == null ? (dort || performance.now()) / 1000 - t0 : horloge, mpp = TERRE * Math.cos(map.getCenter().lat * RAD) / (512 * Math.pow(2, z));
        if (this.nouveau) this.envoyer(gl);
        /* Le volume prend la place des crêtes à plat en fondu, et seulement quand il est prêt ; hors de son secteur, il la rend de
           même. Il y a donc toujours des vagues à l'écran, d'un côté ou de l'autre. */
        const cible = this.pret && !dehors && z > ZMIN && !(opts.discret && voulu && Math.abs(voulu.N - this.fond.sc.N) > .4) ? Math.min(1, (z - ZMIN) / .5) : 0, dt = Math.min(200, performance.now() - (this.vuA || 0)); this.vuA = performance.now();
        this.part = horloge != null ? cible : this.part + Math.max(-dt / 700, Math.min(dt / 700, cible - this.part)); if (this.part !== cible) prochaine(30);
        if (this.ex !== grossi) { const e = grossi - this.ex, pas = .003 * dt; this.ex = horloge != null || dort || calme || Math.abs(e) <= pas ? grossi : this.ex + Math.sign(e) * pas; if (this.ex !== grossi) prochaine(30); }   // les vagues montent en moins d'une seconde
        const voir = this.voir = eclat * (seuil == null ? 1 : Math.max(0, Math.min(1, (z - seuil + .4) / .8))); if (!voir) return;   // une carte peut ne montrer les vagues que de près : elles viennent et repartent en fondu
        const montant = this.part, pres = this.pret && montant > 0; if (z > ZPLAT) this.plats(gl, z, mpp, temps, repere, montant, prochaine);
        if (!pres) return;
        plancher(); const m = repere(this.ox, this.oy, this.ech, this.fond.sc.N);
        const oeil = oeilDe(m); if (!oeil) return;
        const { fond: F, large: L } = this, sc = F.sc, t = temps, om = DEUXPI / sc.T, vu = montant * voir;
        const L0 = 1.5613 * sc.T * sc.T, pl = Math.max(0, Math.min(1, (.045 / Math.sqrt(sc.H / L0) - .25) / .35));   // tendance au plongeon : houle longue et basse sur pente donnée (nombre d'Iribarren)
        const dedans = (x, y, r) => { for (const [a, b] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const n = [m[3] + b * m[a], m[7] + b * m[4 + a], m[11] + b * m[8 + a], m[15] + b * m[12 + a]]; if (n[0] * x + n[1] * y + n[3] < -r * Math.hypot(n[0], n[1], n[2])) return false; } return true; };
        const comm = p => { gl.useProgram(p.p); const u = p.u, s = (k, ...v) => { if (u[k]) gl['uniform' + v.length + 'f'](u[k], ...v); }; gl.uniformMatrix4fv(u.u_m, false, m); s('u_oeil', ...oeil); s('u_H', sc.H); s('u_T', sc.T); s('u_om', om); s('u_t', t); s('u_N', sc.N); s('u_lc', Math.max(opts.voile ? 150 : 70, Math.min(420, L0 * .55))); s('u_pl', pl); s('u_pq', ...this.pq); s('u_vu', vu); s('u_voile', opts.voile ? 1 : 0); s('u_leve', rel && opts.releve ? 1 : 0); s('u_dpr', gl.drawingBufferWidth / map.transform.width); s('u_soleil', -.46, .30, .835); s('u_brume', 1); s('u_ex', this.ex); s('u_px', 2 * 512 * Math.pow(2, z) / (TERRE * Math.cos(map.getCenter().lat * RAD)) * map.transform.cameraToCenterDistance * gl.drawingBufferHeight / map.transform.height); return s; };
        const lier = (p, l) => l.forEach(([n, x], k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x); if (p.u[n]) gl.uniform1i(p.u[n], k); });
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.colorMask(true, true, true, true);

        // Nappes : la fine, en carreaux d'autant plus fins qu'ils sont près de l'œil ; puis celle du large.
        const dist = (x, y) => Math.hypot(x - oeil[0], y - oeil[1], oeil[2]); let s = comm(this.nappe);
        const carreaux = (G, dx, dy, fin) => {
          const o = [], cote = G.w * G.pas / 2, faire = (i, j, pas) => {
            const T = 32 * pas; if (i >= G.w - 1 || j >= G.h - 1) return; { let eau = 0; for (let b = j >> 5; !eau && b <= (Math.min(G.h, j + T) - 1) >> 5; b++) for (let a = i >> 5; a <= (Math.min(G.w, i + T) - 1) >> 5; a++) if (G.mouille[b * G.bw + a]) { eau = 1; break; } if (!eau) return; } const x = (i + T / 2 - G.w / 2) * G.pas + dx, y = (G.h / 2 - j - T / 2) * G.pas + dy, r = T * G.pas * .72; if (!dedans(x, y, r + 30 * this.ex)) return;
            if (!fin && Math.abs(x) + r * .7 < F.w * F.pas / 2 - 40 && Math.abs(y) + r * .7 < F.h * F.pas / 2 - 40) return;
            const D = Math.max(1, dist(x, y) - r), cible = fin ? Math.max(.5, D / 170) : Math.max(1, D / 2600); if (pas > cible * 1.4 && pas > (fin ? .5 : 1)) { const q = pas / 2; faire(i, j, q); faire(i + 16 * pas, j, q); faire(i, j + 16 * pas, q); faire(i + 16 * pas, j + 16 * pas, q); } else o.push(i, j, pas, 0); }; const P = 8; for (let j = 0; j < G.h; j += 32 * P) for (let i = 0; i < G.w; i += 32 * P) faire(i, j, P); return o; };
        gl.bindVertexArray(this.vaoN); let vues = 0;
        for (const fin of [true, false]) {
          const G = fin ? F : L.G, dx = fin ? 0 : this.dec[0], dy = fin ? 0 : this.dec[1], b = carreaux(G, dx, dy, fin); if (!b.length) continue; vues++;
          lier(this.nappe, [['u_A', this.t[fin ? 'fA' : 'lA']], ['u_B', this.t[fin ? 'fB' : 'lB']], ['u_C', this.t.fC], ['u_bruit', this.tb]]); s('u_g', G.w, G.h, G.pas, fin ? 1 : 0); s('u_dec', dx, dy); if (fin) { if (opts.voile) s('u_trou', F.w * F.pas / 2 - 12, F.h * F.pas / 2 - 12, 0, 0); else s('u_trou', 0, 0, -1, -1); } else s('u_trou', 0, 0, F.w * F.pas / 2 - 12, F.h * F.pas / 2 - 12);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.bB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b), gl.DYNAMIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, this.nI, gl.UNSIGNED_SHORT, 0, b.length / 4);
        }

        // Rouleaux : les vagues présentes, à cet instant, sur chaque rayon.
        const Y = F.rayons; if (Y.n) {
          const o = this.brins || (this.brins = new Float32Array(2 * MAXR)), k4 = 4 * Y.m; let nb = 0;
          for (let i = 0; i < Y.n - 1 && nb < MAXR; i++) {
            if (!Y.suite[i]) continue; const a = i * k4, s0 = Math.max(Y.D[a + 2], Y.D[a + k4 + 2]), s1 = Math.min(Y.D[a + 3], Y.D[a + k4 + 3]); if (s1 - s0 < .02) continue;   // la vague doit être sur les deux rayons : sur un seul, le brin s'étirerait en lame
            const f = a + k4 - 4, x = (Y.A[f] + .5 - F.w / 2) * F.pas, y = (F.h / 2 - Y.A[f + 1] - .5) * F.pas; if (dist(x, y) > 2600) continue;
            for (let n = Math.ceil((om * t - s1) / DEUXPI); n <= (om * t - s0) / DEUXPI && nb < MAXR; n++) {
              const q = Math.max(0, Math.min(Y.m - 1, Math.round((om * t - DEUXPI * n - s0) / (s1 - s0) * (Y.m - 1)))), g = a + 4 * q; if (Y.A[g + 3] * 1.9 < .55) continue; if (!dedans((Y.A[g] + .5 - F.w / 2) * F.pas, (F.h / 2 - Y.A[g + 1] - .5) * F.pas, 25)) continue; o[2 * nb] = i; o[2 * nb++ + 1] = n; } }
          this.nb = nb; if (nb) {
            gl.bindBuffer(gl.ARRAY_BUFFER, this.bR); gl.bufferData(gl.ARRAY_BUFFER, o.subarray(0, 2 * nb), gl.DYNAMIC_DRAW);
            s = comm(this.rouleau); lier(this.rouleau, [['u_RA', this.t.RA], ['u_RD', this.t.RD], ['u_bruit', this.tb]]); s('u_g', F.w, F.h, F.pas, 1); s('u_dec', 0, 0); s('u_sr', Y.m); gl.bindVertexArray(this.vaoR); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * J, nb);
            gl.depthMask(false); if (z > 15) { s = comm(this.embrun); lier(this.embrun, [['u_RA', this.t.RA], ['u_RD', this.t.RD], ['u_bruit', this.tb]]); s('u_g', F.w, F.h, F.pas, 1); s('u_dec', 0, 0); s('u_sr', Y.m); gl.bindVertexArray(this.vaoE); gl.drawArraysInstanced(gl.POINTS, 0, 10, nb); }
          }
        }
        if (this.nC && z > 14.6) { gl.depthMask(false); s = comm(this.gerbe); lier(this.gerbe, [['u_bruit', this.tb]]); s('u_g', F.w, F.h, F.pas, 1); s('u_dec', 0, 0); gl.bindVertexArray(this.vaoG); gl.drawArraysInstanced(gl.POINTS, 0, 34, this.nC); }
        gl.depthMask(true); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
        if (vues) prochaine(z < 14.6 ? 60 : 30);   // de plus loin, la mer avance moins vite à l'écran : moins d'images suffisent
      }
    };
    /* Les crêtes à plat : un seul carreau posé sur la mer, tout est dans la couleur. Deux fenêtres, l'une dans l'autre : le champ,
       jusqu'à l'horizon, et la vue, plus fine. Le champ s'efface là où la vue (ou la mer en volume) dessine déjà. */
    calque.part = 0; calque.ex = 1;
    calque.charger = function (gl, v, kA, kB) {
      const G = v.G, n = G.w * G.h, A = new Float32Array(4 * n), B = new Float32Array(4 * n); for (let c = 0, o = 0; c < n; c++, o += 4) { A[o] = v.S[c]; A[o + 1] = v.K[c]; A[o + 2] = v.bon[c] ? 1 : 0; A[o + 3] = v.d[c]; B[o] = v.L[c]; B[o + 1] = v.B[c]; B[o + 2] = v.J[c]; }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      for (const [k, d] of [[kA, A], [kB, B]]) { gl.bindTexture(gl.TEXTURE_2D, this.t[k]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, G.w, G.h, 0, gl.RGBA, gl.FLOAT, d); }
    };
    calque.plats = function (gl, z, mpp, t, repere, montant, prochaine) {
      const ici1 = performance.now(), monte = d => horloge == null ? Math.min(1, (ici1 - d) / 700) : 1;
      if (this.nouveauChamp) { this.nouveauChamp = false; this.charger(gl, champ, 'wA', 'wB'); this.champDepuis = this.champDepuis || ici1; this.champ = champ; }
      if (this.nouvelleVue) { this.nouvelleVue = false; this.charger(gl, vue, 'vA', 'vB'); this.vueDepuis = this.vueDepuis || ici1; this.vue = vue; }   // une vue qui en remplace une autre ne s'éteint pas : les crêtes sont les mêmes
      const V = this.vue, W = this.champ, L = montant > 0 && this.large ? this.large.G : null, zr = Math.min(1, (z - ZPLAT) / .8) * this.voir;
      // Sous la mer en volume, les fenêtres à plat ne servent plus qu'au-delà de son bord : rien à dessiner si l'écran n'y va pas.
      const hors = G => {   // calculé d'après le centre : map.unproject, en 3D, relance un dessin du relief au milieu de celui-ci
        if (!G || map.getPitch() > 40) return true; const T = map.transform, c = map.getCenter(), [x, y] = S.versMerc(c.lng, c.lat), r = 1.8 * Math.hypot(T.width, T.height) / 2 * TERRE / (512 * Math.pow(2, z)), m = .1 * G.w * G.pasM;
        return x - r < G.x0 + m || x + r > G.x0 + G.w * G.pasM - m || y + r > G.y1 - m || y - r < G.y1 - G.h * G.pasM + m;
      };
      if (montant >= 1 && !hors(L)) return;
      const aV = V && V.sc.T === (W ? W.sc.T : V.sc.T) && V.sc.dir === (W ? W.sc.dir : V.sc.dir) && z > ZW + 1 ? monte(this.vueDepuis) : 0;
      if (W) this.plat(gl, W, 'wA', 'wB', z, t, repere, zr * monte(this.champDepuis), [aV > 0 ? [V.G, aV] : null, L && [L, montant]]);
      if (aV > 0) this.plat(gl, V, 'vA', 'vB', z, t, repere, zr * aV, [null, L && [L, montant]]);
      const v = V || W; if (v) prochaine(monte(this.champDepuis) < 1 || (V && monte(this.vueDepuis) < 1) ? 40 : Math.max(90, Math.min(500, 330 * mpp * v.sc.T / this.lref)));   // l'image suivante attend que les crêtes aient bougé d'un tiers de point : deux à dix par seconde selon l'échelle
    };
    calque.plat = function (gl, v, kA, kB, z, t, repere, force, cedent) {
      const G = v.G, sc = v.sc, N = voulu ? voulu.N : sc.N, dx = G.w / 2 * G.pasM, dy = G.h / 2 * G.pasM, m = repere((G.x0 + dx + R) / (2 * R), (R - G.y1 + dy) / (2 * R), G.pasM / G.pas / (2 * R), N), p = this.crete, u = p.u, s = (k, ...v) => { if (u[k]) gl['uniform' + v.length + 'f'](u[k], ...v); };
      const L0 = 1.5613 * sc.T * sc.T, d0 = 12, lref = this.lref = L0 * Math.pow(Math.tanh(Math.pow(DEUXPI * d0 / L0, .75)), 2 / 3);
      const oeil = oeilDe(m); if (!oeil) return;
      gl.useProgram(p.p); gl.uniformMatrix4fv(u.u_m, false, m); s('u_oeil', ...oeil); s('u_H', voulu ? voulu.H : sc.H); s('u_T', sc.T); s('u_om', DEUXPI / sc.T); s('u_t', t); s('u_N', N); s('u_leve', map.getTerrain() && opts.releve ? 1 : 0); s('u_lc', lref); s('u_pl', 0); s('u_pq', ...droite(G.x0 + dx, G.y1 - dy, G.pas / G.pasM, sc.dir)); s('u_vu', force); s('u_lref', lref); s('u_ex', 1); s('u_dN', N - sc.N); s('u_g', G.w, G.h, G.pas, 0); s('u_dec', 0, 0); s('u_dpr', gl.drawingBufferWidth / map.transform.width);
      cedent.forEach((c, i) => { s('u_f' + (i + 1), c ? c[1] : 0); if (!c) return; const q = c[0], r = G.pasM / q.pasM; s('u_c' + (i + 1), r, r, (G.x0 - q.x0) / q.pasM + .5 * r - .5, (q.y1 - G.y1) / q.pasM + .5 * r - .5); s('u_d' + (i + 1), q.w - 1, q.h - 1); });
      [['u_A', this.t[kA]], ['u_B', this.t[kB]]].forEach(([k, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); if (u[k]) gl.uniform1i(u[k], i); });
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.colorMask(true, true, true, true);
      gl.bindVertexArray(this.vaoN); gl.bindBuffer(gl.ARRAY_BUFFER, this.bB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, Math.max(G.w, G.h) / 32, 0]), gl.DYNAMIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, this.nI, gl.UNSIGNED_SHORT, 0, 1);
      gl.depthMask(true); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) map.triggerRepaint(); });
    { const t = map.getStyle().layers.find(l => l.id === 'batiments3d' || l.type === 'symbol'); map.addLayer(calque, t && t.id);
      /* En 3D, un calque qui ne se drape pas (les cercles des puits et des pylônes du fond gris) placé entre deux calques drapés
         coupe l'image du sol en deux, et MapLibre 5.24, qui range les deux au même endroit, les refait alors toutes à chaque
         image. Montés juste sous les vagues, ils la laissent d'un seul tenant : dix fois moins de travail par image. */
      const DRAPES = new Set(['background', 'fill', 'line', 'raster', 'hillshade', 'color-relief']);
      const monter = () => { for (const id of map.getLayersOrder()) { if (id === 'vagues') break; const l = map.getLayer(id); if (l.type !== 'custom' && !DRAPES.has(l.type)) map.moveLayer(id, 'vagues'); } };
      monter();
      /* Un thème qui s'ouvre pose les siens où il veut : un trait au-dessus des vagues, un cercle au milieu du sol. En 3D, on
         les range de même ; ce qui est peint au sol garde son ordre et passe sous les vagues, points et noms restent au-dessus. */
      let vuOrdre = '';
      const ranger = () => {
        if (!allumee || !map.getTerrain() || !map.getLayer('vagues')) return; let o = map.getLayersOrder(); const cle = o.join(); if (cle === vuOrdre) return;
        const vu = id => { const l = map.getLayer(id); return l.type !== 'custom' && !l.isHidden(map.getZoom()); }, sol = id => DRAPES.has(map.getLayer(id).type), k = o.indexOf('vagues');
        const dernier = o.slice(0, k).findLastIndex(id => vu(id) && sol(id)); for (const id of o.slice(0, Math.max(0, dernier))) if (vu(id) && !sol(id)) map.moveLayer(id, 'vagues');
        o = map.getLayersOrder(); const j = o.indexOf('vagues'), ancre = o[o.slice(0, j).findLastIndex(sol) + 1]; for (const id of o.slice(j + 1)) if (vu(id) && sol(id)) map.moveLayer(id, ancre);
        vuOrdre = map.getLayersOrder().join();
      };
      map.on('styledata', ranger); map.on('terrain', ranger); calque.ranger = ranger;
    }

    function lire(lon, lat) {
      const r = res && res.r; if (!r) return null; const [x, y] = S.versMerc(lon, lat), i = Math.floor((x - r.x0) / r.pasM), j = Math.floor((r.y1 - y) / r.pasM); if (i < 0 || j < 0 || i >= r.w || j >= r.h) return null; const c = j * r.w + i, N = r.sc.N;
      if (r.d[c] <= 0) return { terre: true, z: N - r.d[c], R: r.R[c] };
      return { mer: true, d: r.d[c], K: r.K[c], B: r.B[c], H: Math.min(r.sc.H * r.K[c], .78 * r.d[c]), Hmax: Math.min(1.7 * r.sc.H * r.K[c], .78 * r.d[c]), atteint: !!r.bon[c] };
    }
    return {
      tuiles, index, surCalcul, lire, calque, get res() { return res; }, get dehors() { return dehors; }, get voulu() { return voulu; }, get base() { return base; }, durees, get champ() { return champ; }, get vue() { return vue; }, zoomMin: ZMIN,
      etat(s) { voulu = { H: Math.max(.15, s.H), T: Math.max(4, s.T), dir: s.dir, N: s.N, points: (s.points || []).map(p => ({ p: p.p, H: Math.max(.1, p.H) })) }; toutSuivre(); },
      niveau(N) { if (voulu && voulu.N !== N) { voulu.N = N; map.triggerRepaint(); } },   // la mer a bougé : les crêtes à plat suivent, et le volume, calculé pour un autre niveau, s'efface jusqu'au prochain calcul
      montrer(oui) { if (oui && !allumee) calque.champDepuis = performance.now(); allumee = oui; if (oui) toutSuivre(); map.triggerRepaint(); }, get montree() { return allumee; }, grossir(k) { grossi = Math.max(1, Math.min(5, k)); map.triggerRepaint(); }, get grossi() { return grossi; }, set eclat(v) { if (v !== eclat) { eclat = v; map.triggerRepaint(); } }, get seuil() { return seuil; }, set seuil(v) { if (v !== seuil) { seuil = v; map.triggerRepaint(); } }, figer(t) { horloge = t; map.triggerRepaint(); }, pret: () => !!(calque.pret && !enCours && !champEnCours && fait)
    };
  }
  S.vagues = { installer };
})();
