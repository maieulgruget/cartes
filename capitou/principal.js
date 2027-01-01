import * as T from "./lib/three.module.js";
import {U, mur, toit, sol, simple, voile} from './matieres.js';
import {construit, NOMS, PAN} from './mobilier.js';
import {plante, vent} from './arbres.js';
import {Pelouse} from './herbe.js';
import {facades} from './volumes.js';
import {verifie, fusionne, repeint, objets} from './releve.js';
import {Survol} from './survol.js';

const $ = s => document.querySelector(s),
  tactile = matchMedia('(pointer:coarse)').matches,
  leger = tactile || innerWidth < 700,
  detaille = !leger || devicePixelRatio >= 3, // les téléphones récents supportent les grandes images
  D = 'donnees/',
  P = new URLSearchParams(location.search);
const etat = {mode: 'pied', hab: 0, heure: +(P.get('heure') || 10.5), prov: false, mob: true, arb: true, lampes: true, photo: false, volet: 0.5};
const R = new T.WebGLRenderer({canvas: $('#vue'), antialias: true, powerPreference: 'high-performance'});
R.outputColorSpace = T.SRGBColorSpace;
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(
  /vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/,
  `vec3 CustomToneMapping( vec3 color ) { color*=toneMappingExposure;float bas=min(color.r,min(color.g,color.b));color-=bas<.05?bas*(.36-3.6*bas):.009;float p=max(color.r,max(color.g,color.b));if(p<.74)return color;float d=.26,n=1.-d*d/(p+d-.74);color*=n/p;float g=1.-1./(.15*(p-n)+1.);return mix(color,vec3(n),g); }`,
);
R.toneMapping = T.CustomToneMapping;
R.shadowMap.enabled = true;
R.shadowMap.type = T.PCFShadowMap;
R.shadowMap.autoUpdate = false;
let pr = Math.min(devicePixelRatio, leger ? 1.7 : 2);
R.setPixelRatio(pr);
const S = new T.Scene(),
  cam = new T.PerspectiveCamera(68, 1, 0.08, 4200);
cam.up.set(0, 0, 1);
S.fog = new T.Fog('#cfdde8', 260, 2600);
const soleil = new T.DirectionalLight('#fff', 3),
  ciel = new T.HemisphereLight('#cfe2f5', '#b9a990', 1.2);
const contre = new T.DirectionalLight('#dfe6f0', 0.5);
soleil.castShadow = true;
soleil.shadow.mapSize.setScalar(leger ? 2048 : 3072);
soleil.shadow.bias = -0.00035;
soleil.shadow.normalBias = 0.035;
S.add(soleil, soleil.target, ciel, contre, contre.target);
// ---- ciel
const cU = {uZ: {value: new T.Color()}, uH: {value: new T.Color()}, uS: {value: new T.Vector3()}, uK: {value: 1}, uN: {value: 0}};
const dome = new T.Mesh(
  new T.SphereGeometry(3600, 24, 14),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: cU,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 uZ,uH,uS;uniform float uK,uN;float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.2,37.7)))*43758.5);}void main(){vec3 n=normalize(d);float e=max(n.z,0.);vec3 c=mix(uH,uZ,pow(e,.55));float s=max(dot(n,uS),0.);c+=vec3(1.,.82,.55)*(pow(s,350.)*1.6+pow(s,10.)*.14)*uK;vec3 q=floor(n*430.);float t=step(.9988,h(q))*smoothstep(.08,.4,n.z);c+=t*uN*vec3(.75,.8,.9)*(.4+.6*h(q+3.));gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`,
  }),
);
dome.renderOrder = -9;
S.add(dome);
// ---- chargement
const barre = $('#barre i');
let fait = 0,
  total = 5;
const pas = n => {
  fait += n;
  barre.style.width = Math.min(100, (100 * fait) / total) + '%';
};
// no-cache : le navigateur garde le fichier, mais demande au site s'il a changé (une page neuve ne tombe pas sur des données d'avant)
const lire = n => fetch(D + n, {cache: 'no-cache'});
const TL = new T.TextureLoader(),
  tex = async (n, srgb = true) => {
    const t = await TL.loadAsync(D + n);
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.anisotropy = leger ? 4 : 8;
    t.flipY = true;
    return t;
  };
async function binaire() {
  const r = await lire('scene.bin'),
    b = new Uint8Array(await r.arrayBuffer());
  if (b[0] != 31 || b[1] != 139) return b.buffer;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const TY = {'<i2': Int16Array, '<u2': Uint16Array, '<u1': Uint8Array, '<u4': Uint32Array};
let J, BUF, rues, FA, volumes, bandes, enseigne, relu, pelouse;
const lit = n => {
    const d = J.index[n];
    return new TY[d.t](BUF, d.o, d.n);
  },
  at = (n, norm) => new T.BufferAttribute(lit(n), J.index[n].c, !!norm);
const ind = n => new T.BufferAttribute(lit(n), 1);
const cent = o => {
  o.scale.setScalar(0.01);
  o.updateMatrixWorld();
  return o;
};
const pages = [];
let murs = [],
  toits,
  mobil,
  feuil,
  lampes = [],
  verre,
  ptl = [],
  halos;
function hSol(x, y) {
  const h = J.index.h,
    w = h.w,
    a = lit('h'),
    i = Math.max(0, Math.min(w - 1.001, x - h.x0)),
    j = Math.max(0, Math.min(w - 1.001, y - h.x0)),
    i0 = Math.floor(i),
    j0 = Math.floor(j),
    u = i - i0,
    v = j - j0;
  return ((a[j0 * w + i0] * (1 - u) + a[j0 * w + i0 + 1] * u) * (1 - v) + (a[(j0 + 1) * w + i0] * (1 - u) + a[(j0 + 1) * w + i0 + 1] * u) * v) / 100;
}
const bit = (n, x, y) => {
  const w = J.index[n].w,
    i = Math.floor((x + w / 8) * 4),
    j = Math.floor((y + w / 8) * 4);
  if (i < 0 || j < 0 || i >= w || j >= w) return n == 'ob';
  return (lit(n)[j * (w / 8) + (i >> 3)] >> (7 - (i & 7))) & 1;
};
/** copie d'une image lisible par le processeur, au pas de 50 cm */
const W = 880,
  pixels = image => {
    const c = document.createElement('canvas');
    c.width = c.height = W;
    const x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(image, 0, 0, W, W);
    return x.getImageData(0, 0, W, W).data;
  },
  lu = (d, k, x, y) => {
    const i = Math.max(0, Math.min(W - 1.001, (x + 220) * 2 - 0.5)),
      j = Math.max(0, Math.min(W - 1.001, (220 - y) * 2 - 0.5)),
      i0 = Math.floor(i),
      j0 = Math.floor(j),
      u = i - i0,
      v = j - j0,
      p = (a, b) => d[(b * W + a) * 4 + k];
    return (p(i0, j0) * (1 - u) + p(i0 + 1, j0) * u) * (1 - v) + (p(i0, j0 + 1) * (1 - u) + p(i0 + 1, j0 + 1) * u) * v;
  };
const grain = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  },
  bruit = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    return (grain(i, j) * (1 - u) + grain(i + 1, j) * u) * (1 - v) + (grain(i, j + 1) * (1 - u) + grain(i + 1, j + 1) * u) * v;
  };
const borde = (x, y) =>
  [
    [0, 0],
    [0.32, 0],
    [-0.32, 0],
    [0, 0.32],
    [0, -0.32],
  ].some(([a, b]) => bit('ch', x + a, y + b)) || bit('ob', x, y);
/** où l'herbe pousse, et de quelle teinte : les mêmes règles que pour le sol, dans matieres.js */
function semis(nature, couleurs) {
  const n = pixels(nature.image),
    c = pixels(couleurs.image);
  return {
    leger,
    haut: hPied,
    pousse: (x, y) => (borde(x, y) ? 0 : lu(n, 0, x, y) / 255 + (lu(n, 2, x, y) / 255) * 0.3 + 0.36 * (bruit(x * 2.3, y * 2.3) - 0.5)),
    teinte: (x, y) => {
      const d = [0, 1, 2].map(k => Math.pow(lu(c, k, x, y) / 255, 2.2)),
        gr = bruit(x * 0.35, y * 0.35) * 0.5 + bruit(x * 1.3, y * 1.3) * 0.3 + bruit(x * 4, y * 4) * 0.2,
        lum = v => v[0] * 0.3 + v[1] * 0.55 + v[2] * 0.15,
        g = lum(d),
        t = [0.1769, 0.2526, 0.0657].map(v => v * (0.64 + 0.72 * gr)),
        l = lum(t) / Math.max(g, 0.02),
        f = Math.max(0.75, Math.min(1.2, 0.75 + g * 1.6));
      return t.map((v, k) => 255 * Math.sqrt(Math.min(1, (v * 0.6 + d[k] * l * 0.4) * f)));
    },
  };
}
const hPied = (x, y) => hSol(x, y) + (bit('ch', x, y) ? 0 : 0.13);
// ---- façades en volume et mobilier : montés au chargement, remontés quand on ouvre un relevé
const jette = g => {
  S.remove(g);
  g.traverse(o => {
    if (!o.geometry || bandes.includes(o)) return;
    o.geometry.dispose();
    [o.material].flat().forEach(m => {
      m.map?.dispose();
      m.dispose();
    });
  });
};
function batit(F) {
  if (volumes) jette(volumes);
  volumes = facades(F);
  volumes.add(bandes[0]);
  volumes.userData.photo.add(bandes[1]);
  volumes.userData.photo.visible = !etat.hab;
  enseigne = null;
  volumes.traverse(o => {
    if (o.userData.enseignes) enseigne = o.userData.enseignes;
  });
  S.add(volumes);
}
const cote = g => g.traverse(o => [o.material].flat().forEach(m => m && !m.userData.voile && ((m.userData.voile = true), voile(m))));
let poses = [];
function meuble(plus) {
  if (mobil) jette(mobil);
  poses = [...J.mobilier, ...plus];
  const r = construit(
    poses.filter(o => o.t != 'arbre'),
    hPied,
  );
  mobil = r.groupe;
  mobil.visible = etat.mob;
  lampes = r.lampes;
  verre = r.verre;
  cote(mobil);
  S.add(mobil);
}
async function charge() {
  [J, BUF, rues, FA] = await Promise.all([
    lire('scene.json')
      .then(r => r.json())
      .then(j => (pas(1), j)),
    binaire().then(b => (pas(1), b)),
    lire('rues.json').then(r => r.json()),
    lire('facades.json').then(r => r.json()),
  ]);
  total = 4;
  const [od, na, tt, mq] = await Promise.all([
    tex('ortho_d.webp'),
    tex('nature.webp', false),
    tex(`toits_${detaille ? 4096 : 2048}.webp`),
    tex(`marques_${detaille ? 4096 : 2048}.webp`, false),
  ]);
  pas(1);
  U.nature.value = na;
  pelouse = new Pelouse(semis(na, od));
  S.add(pelouse.groupe);
  U.orthoD.value = od;
  U.toits.value = tt;
  U.marques.value = mq;
  const vide = new T.DataTexture(new Uint8Array([200, 190, 175, 255]), 1, 1);
  vide.needsUpdate = true;
  for (let i = 0; i < J.pages; i++) pages.push({uPP: {value: vide}});
  const murg = (k, pg) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', at(k + '_p'));
    g.setAttribute('aU', at(k + '_u'));
    g.setAttribute('aA', at(k + '_a'));
    g.setAttribute('aC', at(k + '_c', true));
    g.setAttribute('aH', at(k + '_h'));
    const t = J.index[k + '_t'] ? lit(k + '_t') : new Uint16Array(J.index[k + '_h'].n * 2),
      q = new Uint16Array(t.length);
    for (let i = 0; i < t.length; i += 2) {
      q[i] = t[i];
      q[i + 1] = 65535 - t[i + 1];
    }
    g.setAttribute('aT', new T.BufferAttribute(q, 2, true));
    g.setIndex(ind(k + '_i'));
    g.computeVertexNormals();
    const m = cent(new T.Mesh(g, mur(pg)));
    m.castShadow = m.receiveShadow = true;
    m.userData = {b: J.index[k + '_b'] && lit(k + '_b'), lu: !!pg, a: lit(k + '_a')};
    S.add(m);
    return m;
  };
  for (let i = 0; i < J.pages; i++) if (J.index['m' + i + '_p']) murs.push(murg('m' + i, pages[i]));
  murs.push(murg('mr', null));
  {
    // bandes peintes : celles des murs qui ont une photo sont à part, pour s'effacer devant elle
    const b = murg('b', null),
      g = b.geometry,
      c = g.attributes.aC,
      I = [[], []];
    for (let i = 0; i < g.index.count; i++) I[c.array[g.index.array[i] * c.itemSize + 3] ? 0 : 1].push(g.index.array[i]);
    bandes = I.map(x => {
      const q = new T.BufferGeometry();
      for (const k in g.attributes) q.setAttribute(k, g.attributes[k]);
      q.setIndex(x);
      const m = cent(new T.Mesh(q, b.material));
      m.castShadow = m.receiveShadow = true;
      m.userData = b.userData;
      return m;
    });
    S.remove(b);
  }
  batit(FA);
  {
    const g = new T.BufferGeometry();
    g.setAttribute('position', at('t_p'));
    g.setAttribute('aC', at('t_c', true));
    g.setAttribute('aT', at('t_t', true));
    g.setIndex(ind('t_i'));
    g.computeVertexNormals();
    toits = cent(new T.Mesh(g, toit()));
    toits.castShadow = toits.receiveShadow = true;
    toits.userData.b = lit('t_b');
    S.add(toits);
  }
  const plat = (k, dbl, ech = 0.01) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', at(k + '_p'));
    const c = lit(k + '_c'),
      q = new Float32Array(c.length),
      x = new T.Color();
    for (let i = 0; i < c.length; i += 3) {
      x.setRGB(c[i] / 255, c[i + 1] / 255, c[i + 2] / 255, T.SRGBColorSpace);
      q[i] = x.r;
      q[i + 1] = x.g;
      q[i + 2] = x.b;
    }
    g.setAttribute('color', new T.BufferAttribute(q, 3));
    g.setIndex(ind(k + '_i'));
    g.computeVertexNormals();
    const m = new T.Mesh(g, simple(dbl));
    m.scale.setScalar(ech);
    S.add(m);
    return m;
  };
  plat('r', true).castShadow = true;
  estompe(plat('v', false, 0.05).material, 0.62);
  ['pave', 'enrobe', 'trottoir', 'place', 'jardin', 'bordure', 'passages'].forEach((n, i) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', at(`s_${n}_p`));
    g.setIndex(ind(`s_${n}_i`));
    if (i == 6) g.setAttribute('aJ', new T.BufferAttribute(new Float32Array(lit('s_passages_c')), 1));
    g.computeVertexNormals();
    const m = cent(new T.Mesh(g, sol(i)));
    m.receiveShadow = true;
    if (i == 6) m.renderOrder = 2;
    S.add(m);
  });
  // relief lointain
  {
    const d = J.index.l,
      w = d.w,
      a = lit('l'),
      p = new Float32Array(w * w * 3),
      u = new Float32Array(w * w * 2),
      ix = [];
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          x = d.x0 + i * d.pas,
          y = d.y0 - j * d.pas,
          dd = Math.max(Math.abs(x), Math.abs(y));
        p.set([x, y, (a[k] / 100) * d.k - (dd < 216 ? 6 : dd < 236 ? 0.6 : 0)], k * 3);
        u.set([(x + 1500) / 3000, (y + 1500) / 3000], k * 2);
        if (i < w - 1 && j < w - 1) ix.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('uv', new T.BufferAttribute(u, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    const m = new T.Mesh(g, estompe(new T.MeshStandardMaterial({color: '#cfd0c8', roughness: 1}), 0.72));
    S.add(m);
    tex('loin.webp').then(t => {
      m.material.map = t;
      m.material.color.set('#fff');
      m.material.needsUpdate = true;
      reveille();
    });
  }
  meuble([]);
  feuil = plante(
    J.mobilier.filter(o => ['arbre', 'jeune_arbre', 'bac'].includes(o.t)),
    leger,
  );
  S.add(feuil);
  cote(feuil);
  voile(pelouse.m);
  eclairage();
  pas(1);
}
/** les alentours : un peu voilés à pied, presque effacés de haut, pour que le quartier se détache */
function estompe(m, part) {
  m.onBeforeCompile = s => {
    s.uniforms.uVue = U.vue;
    s.fragmentShader =
      'uniform float uVue;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{vec3 c=diffuseColor.rgb;float g=dot(c,vec3(.3,.55,.15));c=mix(c,vec3(g),.12)*(1.+.9*exp(-g*9.))+.012;diffuseColor.rgb=mix(c,mix(vec3(.80,.785,.74),c,.25),uVue*${part.toFixed(2)}/.72);}`,
      );
  };
  m.customProgramCacheKey = () => 'estompe' + part;
  return m;
}
// ---- éclairage public : halos au sol et lampes ponctuelles proches
function eclairage() {
  const n = leger ? 4 : 7;
  for (let i = 0; i < n; i++) {
    const l = new T.PointLight('#ffc47a', 0, 19, 1.55);
    S.add(l);
    ptl.push(l);
  }
  const p = [],
    a = [],
    ix = [];
  let k = 0;
  for (const [x, y] of lampes) {
    const N = 12,
      r = 8;
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const u = ((i / N) * 2 - 1) * r,
          v = ((j / N) * 2 - 1) * r;
        p.push(x + u, y + v, hPied(x + u, y + v) + 0.05);
        a.push(Math.pow(Math.max(0, 1 - Math.hypot(u, v) / r), 1.7));
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = k + j * (N + 1) + i;
        ix.push(q, q + 1, q + N + 2, q, q + N + 2, q + N + 1);
      }
    k += (N + 1) ** 2;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('aI', new T.BufferAttribute(new Float32Array(a), 1));
  g.setIndex(ix);
  halos = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: {uI: {value: 0}},
      vertexShader: 'attribute float aI;varying float v;void main(){v=aI;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying float v;uniform float uI;void main(){gl_FragColor=vec4(vec3(1.,.70,.36)*v*uI,1.);}',
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  halos.visible = false;
  S.add(halos);
}
// ---- heure
function astre(h, jour = 172) {
  const r = Math.PI / 180,
    la = 43.555 * r,
    de = 23.44 * r * Math.sin((2 * Math.PI * (284 + jour)) / 365),
    B = (2 * Math.PI * (jour - 81)) / 364,
    eq = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B),
    ts = h - 2 + 6.939 / 15 + eq / 60,
    H = (ts - 12) * 15 * r,
    sh = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H),
    e = Math.asin(sh),
    az = Math.atan2(-Math.sin(H), Math.tan(de) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return new T.Vector3(Math.sin(az) * Math.cos(e), Math.cos(az) * Math.cos(e), Math.sin(e));
}
const mel = (a, b, t) => new T.Color(a).lerp(new T.Color(b), Math.max(0, Math.min(1, t))),
  lis = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
let dir = new T.Vector3();
function heure() {
  const s = astre(etat.heure),
    e = Math.asin(s.z) * 57.3,
    j = lis(-5, 7, e),
    bas = 1 - lis(4, 24, e),
    nuit = 1 - lis(-7, 2, e);
  U.nuit.value = nuit;
  dir.copy(s);
  if (e < 1.5) dir.set(-0.45, -0.35, 0.82).normalize();
  soleil.color.copy(mel('#fff6e8', '#ffb271', bas));
  lum.soleil = e > -1 ? 2.75 * lis(-1, 9, e) + 0.02 : 0.0;
  if (e < 1.5) {
    soleil.color.set('#8fa8d6');
    lum.soleil = 0.3;
  }
  ciel.color.copy(mel('#2a3654', '#d5e6f7', j));
  ciel.groundColor.copy(mel('#1b1d29', '#cfc6b8', j));
  lum.ciel = 0.62 + 1.5 * j;
  contre.intensity = 0.75 * j;
  contre.position.set(-dir.x * 100, -dir.y * 100, 45);
  cU.uZ.value.copy(mel('#060a18', '#4f8fd0', j)).lerp(new T.Color('#5b6fa8'), bas * j * 0.45);
  cU.uH.value.copy(mel('#141a2e', '#d3e3ee', j)).lerp(new T.Color('#f3b78a'), bas * lis(-7, 3, e) * 0.75);
  cU.uS.value.copy(s);
  U.soleil.value.copy(dir);
  U.cielH.value.copy(cU.uH.value);
  U.cielZ.value.copy(cU.uZ.value);
  cU.uK.value = lis(-4, 2, e);
  cU.uN.value = nuit;
  S.fog.color.copy(cU.uH.value).lerp(cU.uZ.value, 0.12);
  const on = nuit * (etat.lampes ? 1 : 0);
  if (verre) verre.emissiveIntensity = on * 2.2 + 0.0;
  if (enseigne) enseigne.emissiveIntensity = nuit * 0.45;
  if (halos) {
    halos.visible = on > 0.02;
    halos.material.uniforms.uI.value = on * (etat.mode == 'vue' ? 0.62 : 0.34);
  }
  R.toneMappingExposure = 1.02 + 0.25 * nuit;
  $('#hTxt').textContent = String(Math.floor(etat.heure)).padStart(2, '0') + ' h ' + String(Math.round((etat.heure % 1) * 60)).padStart(2, '0');
  $('#bLampes').hidden = nuit < 0.5;
  aspect(true);
  ombre();
  reveille();
}
// ---- aspect : réaliste à pied, lisible de haut. Il suit la hauteur de l'œil, sans rupture pendant la descente
const lum = {soleil: 0, ciel: 0};
function aspect(force) {
  const p = cam.position,
    v = lis(12, 30, p.z - hSol(p.x, p.y));
  if (!force && (v == U.vue.value || (Math.abs(v - U.vue.value) < 0.002 && v > 0 && v < 1))) return;
  U.vue.value = v;
  const d = v * (1 - U.nuit.value);
  soleil.intensity = lum.soleil * (1 - 0.34 * d);
  ciel.intensity = lum.ciel * (1 + 0.44 * d);
  S.fog.near = 200;
  S.fog.far = 2300 - 1100 * d;
  if (feuil.userData.aspect(v)) R.shadowMap.needsUpdate = true;
}
let oc = new T.Vector3(1e9);
function ombre(force = true) {
  const pied = etat.mode == 'pied',
    c = pied ? cam.position : orb.target,
    r = pied ? 75 : Math.min(300, Math.max(70, cam.position.distanceTo(orb.target) * 0.75));
  if (!force && oc.distanceTo(c) < r * 0.22 && Math.abs(soleil.shadow.camera.right - r) < r * 0.25) return;
  oc.copy(c);
  const k = soleil.shadow.camera;
  k.left = k.bottom = -r;
  k.right = k.top = r;
  k.near = 1;
  k.far = 900;
  k.updateProjectionMatrix();
  soleil.target.position.copy(c);
  soleil.position.copy(c).addScaledVector(dir, 420);
  soleil.target.updateMatrixWorld();
  R.shadowMap.needsUpdate = true;
}
// ---- déplacements
let cap = 0,
  site = 0,
  vx = 0,
  vy = 0,
  tr = null;
const orb = new Survol(cam, R.domElement, hSol, {
  bouge: () => reveille(),
  descend: (x, y, c) => mode('pied', true, {x, y, c}),
  touche: (x, y) => (x == null ? ferme() : touche(x, y)),
});
const touches = new Set(),
  oeil = 1.66;
const LIEUX = {
  avenue: {n: 'Rue de Boéri', p: [-47, 118], c: 192, s: 4},
  place: {n: 'Le carrefour et la place', p: [-59.5, 66], c: 118, s: 3},
  monument: {n: 'Le monument', p: [-54, 33], c: 268, s: 6},
  ruelle: {n: 'Rue de l’Église', p: [-74.4, 60.3], c: 282, s: 4},
  cafe: {n: 'La Table et ses voisines', p: [-55.5, 61.5], c: 292, s: 5},
  eglise: {n: 'L’église', p: [-121.5, 62], c: 345, s: 9},
  pain: {n: 'La boulangerie', p: [-4, 47], c: 12, s: 5},
  sud: {n: 'Rue Saint-Pons', p: [-14.5, -31.2], c: 272, s: 4},
};
function va(k) {
  const l = LIEUX[k];
  mode('pied', false);
  cam.position.set(l.p[0], l.p[1], hPied(...l.p) + oeil);
  cap = l.c;
  site = l.s;
  vise();
  ombre();
  ferme();
  reveille();
}
const tourne = o => {
  const a = (cap * Math.PI) / 180,
    b = (site * Math.PI) / 180;
  o.lookAt(o.position.x + Math.sin(a) * Math.cos(b), o.position.y + Math.cos(a) * Math.cos(b), o.position.z + Math.sin(b));
};
const vise = () => tourne(cam),
  sonde = new T.PerspectiveCamera(), // une caméra pour essayer une position sans y aller
  calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
sonde.up.set(0, 0, 1);
const optique = (fov, near) => {
  cam.fov = fov;
  cam.near = near;
  cam.updateProjectionMatrix();
};
/** glisse d'une vue à l'autre : on monte avant de reculer, on arrive au-dessus de la rue avant de descendre */
function vole(fov, duree, fin) {
  tr = {
    a: cam.position.clone(),
    qa: cam.quaternion.clone(),
    fa: cam.fov,
    b: sonde.position.clone(),
    qb: sonde.quaternion.clone(),
    fb: fov,
    t: 0,
    duree: calme ? 0.01 : duree,
    fin,
  };
  tr.monte = tr.b.z > tr.a.z;
}
function volant(dt) {
  tr.t += dt / tr.duree;
  const k = Math.min(1, tr.t),
    s = v => {
      v = Math.max(0, Math.min(1, v));
      return v * v * (3 - 2 * v);
    },
    h = s(tr.monte ? (k - 0.12) / 0.88 : k / 0.78),
    z = s(tr.monte ? k / 0.85 : k),
    q = s(k),
    {a, b} = tr;
  cam.position.set(a.x + (b.x - a.x) * h, a.y + (b.y - a.y) * h, a.z + (b.z - a.z) * z);
  cam.quaternion.slerpQuaternions(tr.qa, tr.qb, q);
  optique(tr.fa + (tr.fb - tr.fa) * q, 0.3);
  if (k >= 1) {
    const f = tr.fin;
    tr = null;
    f();
  }
}
/** « lieu » : à pied, l'endroit {x, y} et le cap « c », ou ce qu'on regarde « vers » ; en vue d'ensemble, la distance « d » */
function mode(m, saut = true, lieu = {}) {
  const neuf = etat.mode != m;
  tr = null;
  etat.mode = m;
  document.body.dataset.mode = m;
  $('#mPied').ariaPressed = m == 'pied';
  $('#mVue').ariaPressed = m == 'vue';
  if (halos) halos.material.uniforms.uI.value = U.nuit.value * (etat.lampes ? 1 : 0) * (m == 'vue' ? 0.62 : 0.34);
  if (m == 'vue') {
    orb.va({x: cam.position.x, y: cam.position.y, d: lieu.d || 140, a: ((cap + 180) * Math.PI) / 180});
    orb.regard(sonde.position, sonde.quaternion);
    const fin = () => {
      optique(45, 1.5); // de haut, rien n'est tout près : les profondeurs y gagnent en finesse
      orb.ouvre();
      ombre();
    };
    if (saut) vole(45, 1.3, fin);
    else {
      cam.position.copy(sonde.position);
      cam.quaternion.copy(sonde.quaternion);
      fin();
    }
    if (neuf)
      aide(
        tactile
          ? 'Touchez une rue, ou zoomez dessus, pour y marcher'
          : 'Glissez pour tourner, clic droit pour déplacer. Cliquez une rue, ou zoomez dessus, pour y marcher',
      );
  } else {
    orb.enabled = false;
    orb.lache();
    if (saut) {
      const {x: x0 = orb.target.x, y: y0 = orb.target.y, c = (orb.b.a * 180) / Math.PI + 180, vers} = lieu;
      let x = x0,
        y = y0;
      for (let r = 0; r < 150 && !libre(x, y); r++) {
        x = x0 + Math.cos(r * 2.4) * r * 0.32;
        y = y0 + Math.sin(r * 2.4) * r * 0.32;
      }
      cap = vers ? Math.atan2(vers.x - x, vers.y - y) * 57.3 : c;
      site = 2;
      sonde.position.set(x, y, hPied(x, y) + oeil);
      tourne(sonde);
      vole(68, Math.min(1.7, 0.9 + cam.position.distanceTo(sonde.position) / 200), () => {
        optique(68, 0.08);
        vise();
        ombre();
      });
    } else optique(68, 0.08);
  }
  ombre();
  reveille();
}
const libre = (x, y) => {
  for (const [a, b] of [
    [0.3, 0],
    [-0.3, 0],
    [0, 0.3],
    [0, -0.3],
  ])
    if (bit('ob', x + a, y + b)) return false;
  return Math.abs(x) < 212 && Math.abs(y) < 212;
};
function avance(dt) {
  let a = vy,
    l = vx;
  if (touches.has('KeyW') || touches.has('ArrowUp')) a += 1;
  if (touches.has('KeyS') || touches.has('ArrowDown')) a -= 1;
  if (touches.has('KeyD')) l += 1;
  if (touches.has('KeyA')) l -= 1;
  if (touches.has('ArrowLeft')) cap -= 75 * dt;
  if (touches.has('ArrowRight')) cap += 75 * dt;
  const n = Math.hypot(a, l);
  if (n < 0.05) {
    if (touches.size) vise();
    return touches.size > 0;
  }
  const v = ((touches.has('ShiftLeft') || touches.has('ShiftRight') ? 7 : tactile ? 3.4 : 2.7) * dt * Math.min(1, n)) / n,
    t = (cap * Math.PI) / 180,
    dx = (Math.sin(t) * a + Math.cos(t) * l) * v,
    dy = (Math.cos(t) * a - Math.sin(t) * l) * v,
    p = cam.position,
    dans = !libre(p.x, p.y);
  if (dans || libre(p.x + dx, p.y)) p.x += dx;
  if (dans || libre(p.x, p.y + dy)) p.y += dy;
  const z = hPied(p.x, p.y) + oeil;
  p.z += (z - p.z) * Math.min(1, dt * 9);
  vise();
  ombre(false);
  return true;
}
// regard et manche ; à pied, pincer (ou reculer à la molette) fait remonter en vue d'ensemble
const v = R.domElement;
let pt = null,
  pt2 = null,
  bouge = 0,
  molette = 0;
const remonte = () => {
  pt = pt2 = null;
  molette = 0;
  mode('vue', true, {d: 48});
};
v.addEventListener('pointerdown', e => {
  if (etat.mode != 'pied' || tr) return;
  if (pt) {
    pt2 = {x: e.clientX, y: e.clientY, id: e.pointerId, l: Math.max(40, Math.hypot(e.clientX - pt.x, e.clientY - pt.y))};
    bouge = 99;
    return;
  }
  bouge = 0;
  pt = {x: e.clientX, y: e.clientY, id: e.pointerId};
  v.setPointerCapture(e.pointerId);
  reveille();
});
v.addEventListener('pointermove', e => {
  const p = pt && e.pointerId == pt.id ? pt : pt2 && e.pointerId == pt2.id ? pt2 : null;
  if (!p) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  bouge += Math.abs(dx) + Math.abs(dy);
  p.x = e.clientX;
  p.y = e.clientY;
  if (pt2) {
    if (Math.hypot(pt2.x - pt.x, pt2.y - pt.y) < pt2.l * 0.72) remonte();
    return;
  }
  const k = (cam.fov / innerHeight) * (tactile ? 1.35 : 1.1);
  cap -= dx * k;
  site = Math.max(-75, Math.min(80, site + dy * k));
  vise();
  reveille();
});
const fin = e => {
  if (pt2 && (e.pointerId == pt2.id || (pt && e.pointerId == pt.id))) {
    if (e.pointerId == pt.id) pt = {...pt2};
    pt2 = null;
    return;
  }
  if (!pt || e.pointerId != pt.id) return;
  pt = null;
  if (bouge < 7 && e.type == 'pointerup') touche(e.clientX, e.clientY);
};
v.addEventListener('pointerup', fin);
v.addEventListener('pointercancel', fin);
v.addEventListener('wheel', e => {
  if (etat.mode != 'pied' || tr) return;
  molette = e.deltaY > 0 ? molette + e.deltaY : 0;
  if (molette > 260) remonte();
});
const man = $('#manche'),
  bou = $('#manche i');
let mi = null;
man.addEventListener('pointerdown', e => {
  mi = e.pointerId;
  man.setPointerCapture(mi);
  mm(e);
});
const mm = e => {
  if (e.pointerId != mi) return;
  const r = man.getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / (r.width / 2),
    y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const l = Math.hypot(x, y);
  if (l > 1) {
    x /= l;
    y /= l;
  }
  vx = x;
  vy = -y;
  bou.style.transform = `translate(${x * 34}px,${y * 34}px)`;
  reveille();
};
man.addEventListener('pointermove', mm);
const mf = e => {
  if (e.pointerId != mi) return;
  mi = null;
  vx = vy = 0;
  bou.style.transform = '';
};
man.addEventListener('pointerup', mf);
man.addEventListener('pointercancel', mf);
addEventListener('keydown', e => {
  if (e.target.matches('input')) return;
  if (e.code == 'KeyV') {
    mode(etat.mode == 'pied' ? 'vue' : 'pied');
    return;
  }
  if (e.code == 'Escape') {
    ferme();
    return;
  }
  if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) {
    touches.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
    reveille();
  }
});
addEventListener('keyup', e => touches.delete(e.code));
addEventListener('blur', () => touches.clear());
// ---- fiche au toucher
const ray = new T.Raycaster(),
  HT = {
    potelet: 1.1,
    lampadaire: 5.8,
    applique: 5,
    mat: 8.5,
    panneau: 3.6,
    corbeille: 1,
    monument: 4.7,
    kiosque: 5.5,
    presse: 4,
    fontaine: 2.1,
    bac: 4,
    miroir: 3.3,
    abribus: 2.6,
    banc: 1,
    totem: 4.7,
    jeune_arbre: 4,
    arbre: 1,
  },
  RY = {kiosque: 2.6, presse: 2, fontaine: 0.9, bac: 1.2, monument: 1.1, abribus: 2, applique: 0.8, lampadaire: 0.45, banc: 0.9};
const jour = d => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '');
/** où le regard touche le sol */
function auSol(o, d) {
  for (let t = 1, p = 1; t < 1500; t += p) {
    const x = o.x + d.x * t,
      y = o.y + d.y * t;
    if (o.z + d.z * t < hSol(x, y)) return {t, x, y};
    p = Math.max(0.4, t * 0.008);
  }
  return null;
}
const lien = i => `https://api.panoramax.xyz/?focus=pic&pic=${i}`;
function touche(x, y) {
  const cotePhoto = etat.photo && x / innerWidth > etat.volet;
  const m = new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
  ray.setFromCamera(m, cam);
  const o = ray.ray.origin,
    d = ray.ray.direction,
    h = ray.intersectObjects([...murs, toits], false)[0];
  let bd = h ? h.distance + 0.4 : 400,
    b = null;
  // en vue d'ensemble, l'endroit touché, pour y descendre : le sol, ou la rue devant le mur
  const sol = etat.mode == 'vue' ? auSol(o, d) : null;
  let ici = sol && {x: sol.x, y: sol.y};
  if (h && sol && h.distance < sol.t) {
    const n = h.face.normal,
      l = Math.hypot(n.x, n.y);
    ici = l > 0.5 ? {x: h.point.x + (n.x / l) * 6, y: h.point.y + (n.y / l) * 6, vers: h.point} : {x: h.point.x, y: h.point.y, vers: h.point};
  }
  if (etat.mob && (!cotePhoto || U.objets.value)) {
    const q = d.x * d.x + d.y * d.y;
    for (const a of poses) {
      if (a.t == 'arbre' && !etat.arb) continue;
      const dx = a.x - o.x,
        dy = a.y - o.y,
        t = (dx * d.x + dy * d.y) / q;
      if (t < 0.3 || t > bd) continue;
      const e = Math.hypot(o.x + d.x * t - a.x, o.y + d.y * t - a.y),
        z = o.z + d.z * t - a.z,
        r = a.t == 'arbre' ? a.r * 0.85 : Math.max(a.l / 2 || RY[a.t] || 0.28, t * 0.012),
        H = a.t == 'arbre' || a.t == 'volume' ? a.h : HT[a.t];
      if (e < r && z > -0.2 && z < H + 0.2 && (a.t != 'arbre' || z > a.h * 0.25)) {
        b = a;
        bd = t;
      }
    }
  }
  if (b) {
    ficheObjet(b);
    if (ici) {
      // devant l'objet, côté regard, et hors du feuillage
      const l = Math.hypot(o.x - b.x, o.y - b.y) || 1,
        k = ((b.r || 1) + 4) / l;
      ici = {x: b.x + (o.x - b.x) * k, y: b.y + (o.y - b.y) * k, vers: b};
    }
  } else if (cotePhoto)
    montre(
      'Photo aérienne',
      '<p>Ortho THR des Alpes-Maritimes, 5 cm par pixel, prises de vue de 2024. Les murs restent ceux de la maquette. La place a été refaite depuis : c’est là que les deux côtés diffèrent.</p><p class="s">Source : Région Sud, Datasud</p>',
    );
  else if (h) {
    const u = h.object.userData,
      ph = !!etat.hab && u.lu;
    if (u.maille?.[h.face.a] && !ph)
      montre(
        'Façade lue dans le relevé',
        '<p>Place, taille et couleur viennent du relevé ouvert sur cet appareil. Le type (volets, porte, fenêtre) est proposé par le script : il peut être faux.</p>',
      );
    else ficheBat(u.b[h.face.a], ph || (u.a ? u.a[h.face.a * 4 + 3] >= 40 : false), h.object == toits, ph);
  } else if (etat.mode == 'vue' && ici) montre(rueA(ici.x, ici.y) || 'Le Capitou', '');
  else return ferme();
  if (etat.mode == 'vue' && ici) {
    const p = document.createElement('p'),
      q = document.createElement('button');
    q.type = 'button';
    q.className = 'fort';
    q.textContent = 'Marcher ici';
    q.onclick = () => {
      ferme();
      mode('pied', true, ici);
    };
    p.append(q);
    $('#fiche div').append(p);
  }
}
function montre(t, c) {
  $('#fiche h2').textContent = t;
  $('#fiche div').innerHTML = c;
  $('#fiche').hidden = false;
}
function ferme() {
  $('#fiche').hidden = true;
  $('#infos').hidden = true;
}
// ---- aide passagère ; la manche se tient toujours au-dessus de ce qui s'ouvre en bas de l'écran
let finAide = 0;
function aide(t, puis) {
  const a = $('#aide');
  a.textContent = t;
  a.classList.remove('part');
  clearTimeout(finAide);
  finAide = setTimeout(() => {
    a.classList.add('part');
    if (puis) finAide = setTimeout(() => aide(puis), 900);
  }, 7000);
}
const cale = () => {
  let h = $('footer').getBoundingClientRect().top;
  const f = $('#fiche').getBoundingClientRect();
  if (f.height && f.left < 130 && f.bottom > innerHeight * 0.6) h = Math.min(h, f.top);
  document.documentElement.style.setProperty('--bas', Math.round(innerHeight - h) + 'px');
};
{
  const o = new ResizeObserver(cale);
  o.observe($('footer'));
  o.observe($('#fiche'));
}
const E = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
function ficheObjet(o) {
  let c = '';
  if (o.t == 'panneau') {
    c =
      '<ul>' +
      o.pan.map(p => `<li>${E(PAN[p.c.split('[')[0]] || 'panneau')} <small>${E(p.c)}, à ${String(p.h.toFixed(1)).replace('.', ',')} m du sol</small></li>`).join('') +
      `</ul><p><a target="_blank" rel="noopener" href="${lien(encodeURIComponent(o.pan[0].ph))}">Voir la photo sur Panoramax</a></p>`;
  }
  if (o.t == 'arbre')
    c = `<p>Environ ${String(o.h).replace('.', ',')} m de haut, ${String((o.r * 2).toFixed(0))} m de large.</p><p class="n">${o.nu ? 'Sans feuilles sur la photo aérienne d’hiver : arbre à feuillage caduc. ' : ''}L’espèce n’est pas connue : le feuillage est dessiné.</p>`;
  if (['kiosque', 'monument', 'presse', 'fontaine', 'bac', 'abribus', 'lampadaire', 'banc', 'totem'].includes(o.t))
    c = '<p class="n">Forme simplifiée d’après les photos.</p>';
  if (o.t == 'volume') c = `<p>${[o.l, o.w, o.h].map(v => v.toFixed(1).replace('.', ',')).join(' × ')} m</p><p class="n">Nom proposé d’après la taille.</p>`;
  montre(NOMS[o.g] || NOMS[o.t] || o.t, c + `<p class="s">Position : ${E(o.src)}</p>`);
}
function ficheBat(i, lu, t, ph) {
  const b = J.bati[i],
    n = b.rel || 0,
    vol = !ph;
  const quoi = t ? 'Toit' : lu ? (vol ? 'Façade construite d’après photo' : 'Façade lue sur photo') : 'Façade inventée par règles';
  const dit = t
    ? ''
    : lu
      ? vol
        ? `Sur ce bâtiment, ${n} élément${n > 1 ? 's' : ''} relevé${n > 1 ? 's' : ''} sur les photos de rue : place, taille et couleur. Les profondeurs sont des valeurs courantes.`
        : `Ce bâtiment est lu à ${Math.round(b.lu * 100)} % sur ${b.n} photo${b.n > 1 ? 's' : ''}, la plus récente du ${jour(b.d)}.`
      : 'Aucune photo exploitable de ce mur : fenêtres et volets sont inventés, sans teinte pour ne pas tromper.';
  montre(
    quoi,
    `${dit ? `<p>${dit}</p>` : ''}<p>Hauteur : ${String(b.h).replace('.', ',')} m${b.an ? ` · apparu vers ${E(b.an)}` : ''}</p>${b.ph.length ? `<p><a target="_blank" rel="noopener" href="${lien(encodeURIComponent(b.ph[0]))}">Voir une photo sur Panoramax</a></p>` : ''}<p class="s">Volume : BD TOPO et LiDAR HD, IGN${b.rnb ? ` · RNB ${E(b.rnb)}` : ''}</p>`,
  );
}
// ---- interface
let planches = false;
async function habille(k) {
  etat.hab = k = k ? 1 : 0;
  document.querySelectorAll('#hab button').forEach((b, i) => (b.ariaPressed = i == k));
  if (k && !planches) {
    $('#hab').classList.add('att');
    const t = leger ? 1024 : 2048,
      q = await Promise.all(pages.map((_, i) => tex(`fp${i}_${t}.webp`)));
    q.forEach((x, i) => (pages[i].uPP.value = x));
    planches = true;
    $('#hab').classList.remove('att');
    if (etat.hab != k) return;
  }
  U.mode.value = k;
  volumes.userData.photo.visible = !k; // là où il n'y a pas de photo, la façade reste en volume
  R.shadowMap.needsUpdate = true;
  reveille();
}
document.querySelectorAll('#hab button').forEach((b, i) => (b.onclick = () => habille(i)));
$('#mPied').onclick = () => etat.mode != 'pied' && mode('pied');
$('#mVue').onclick = () => etat.mode != 'vue' && mode('vue');
$('#heure').oninput = e => {
  etat.heure = +e.target.value;
  heure();
};
const bascule = (id, f) => {
  const b = $(id);
  b.onclick = () => {
    const v = b.ariaPressed != 'true';
    b.ariaPressed = v;
    f(v);
    reveille();
  };
};
bascule('#bProv', v => {
  U.prov.value = v ? 1 : 0;
  $('#legende').hidden = !v;
});
bascule('#bMob', v => {
  etat.mob = v;
  mobil.visible = v;
  R.shadowMap.needsUpdate = true;
});
bascule('#bArb', v => {
  etat.arb = v;
  feuil.visible = v;
  R.shadowMap.needsUpdate = true;
});
// ---- relevé tiré d'un maillage : lu sur l'appareil, rien n'est envoyé
$('#bReleve').onclick = () => {
  if (!relu) return $('#fReleve').click();
  relu();
  relu = null;
  batit(FA);
  meuble([]);
  $('#bReleve').textContent = 'Ouvrir un relevé…';
  heure();
  R.shadowMap.needsUpdate = true;
  ferme();
};
$('#fReleve').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const r = verifie(JSON.parse(await f.text()), J.modele),
      q = fusionne(FA, r),
      o = objets(r);
    if (relu) relu();
    relu = repeint([...murs, bandes[0]], q.pris);
    batit(q.F);
    meuble(o);
    $('#bReleve').textContent = 'Retirer le relevé';
    habille(0);
    heure();
    R.shadowMap.needsUpdate = true;
    montre(
      'Relevé ouvert',
      `<p>${E(r.fichier)}, relevé le ${jour(r.fait_le)}. ${q.pris.length} façades inventées remplacées par celles du relevé (${q.elements} éléments), ${o.length} objets ajoutés.</p><p class="n">${r.murs.length - q.pris.length} façades déjà relevées à la main restent telles quelles. Le fichier reste sur cet appareil.</p>`,
    );
  } catch (x) {
    montre('Relevé illisible', `<p>${E(x instanceof SyntaxError ? 'Ce fichier n’est pas un relevé.' : x.message)}</p>`);
  }
};
bascule('#bLampes', v => {
  etat.lampes = v;
  heure();
});
$('#bInfos').onclick = () => {
  const c = $('#infos').hidden;
  ferme();
  $('#infos').hidden = !c;
};
document.querySelectorAll('.x').forEach(b => (b.onclick = ferme));
$('#bLieux').onclick = () => {
  const l = $('#lieux');
  l.hidden = !l.hidden;
};
for (const k in LIEUX) {
  const b = document.createElement('button');
  b.textContent = LIEUX[k].n;
  b.onclick = () => {
    va(k);
    $('#lieux').hidden = true;
  };
  $('#lieux').append(b);
}
$('#bReg').onclick = () => {
  const r = $('#reglages');
  r.hidden = !r.hidden;
  $('#bReg').ariaExpanded = !r.hidden;
};
// ---- volet : la photo aérienne d'un côté, la maquette de l'autre
const V = $('#volet');
function volet(v) {
  etat.volet = Math.max(0.02, Math.min(0.98, v));
  V.style.left = etat.volet * 100 + '%';
  V.setAttribute('aria-valuenow', Math.round(etat.volet * 100));
  reveille();
}
async function photo(v) {
  etat.photo = v;
  V.hidden = !v;
  $('#bPhoto').ariaPressed = v;
  $('#bObj').hidden = !v;
  if (v && !U.photo.value) {
    $('#bPhoto').classList.add('att');
    U.photo.value = await tex(`photo_${detaille ? 4096 : 2560}.webp`);
    $('#bPhoto').classList.remove('att');
  }
  volet(etat.volet);
}
$('#bPhoto').onclick = () => photo(!etat.photo);
$('#bObj').onclick = () => {
  U.objets.value = 1 - U.objets.value;
  $('#bObj').ariaPressed = !!U.objets.value;
  reveille();
};
V.onpointerdown = e => {
  V.setPointerCapture(e.pointerId);
  e.preventDefault();
};
V.onpointermove = e => V.hasPointerCapture(e.pointerId) && volet(e.clientX / innerWidth);
V.onkeydown = e => {
  const d = {ArrowLeft: -0.03, ArrowRight: 0.03}[e.key];
  if (d) {
    volet(etat.volet + d);
    e.preventDefault();
    e.stopPropagation();
  }
};
let derRue = 0;
/** nom de la rue la plus proche, à moins de 14 m */
function rueA(x, y) {
  let b = 14,
    n = '';
  for (const r of rues)
    for (const l of r.l)
      for (let i = 0; i < l.length - 1; i++) {
        const [a, c] = l[i],
          [e, f] = l[i + 1],
          dx = e - a,
          dy = f - c,
          q = Math.max(0, Math.min(1, ((x - a) * dx + (y - c) * dy) / (dx * dx + dy * dy || 1))),
          d = Math.hypot(x - a - dx * q, y - c - dy * q);
        if (d < b) {
          b = d;
          n = r.n;
        }
      }
  return n;
}
function nomRue(t) {
  if (t - derRue < 400) return;
  derRue = t;
  const p = etat.mode == 'pied' ? cam.position : orb.target;
  $('#rue').textContent = rueA(p.x, p.y) || 'Le Capitou';
}
// ---- boucle
let eveil = 0,
  der = 0,
  moy = 16,
  nI = 0,
  allege = false;
let pret = false; // un téléphone peut changer la taille de la fenêtre pendant le chargement : rien ne se dessine avant la fin
function reveille(ms = 2500) {
  if (!pret) return;
  const t = performance.now() + ms;
  if (t > eveil) eveil = t;
  if (!der) {
    der = performance.now();
    requestAnimationFrame(boucle);
  }
}
function boucle(t) {
  const vrai = Math.max(0.001, (t - der) / 1000),
    dt = Math.min(0.1, vrai);
  der = t;
  if (tr) {
    volant(Math.min(0.2, vrai));
    reveille();
  } else if (etat.mode == 'pied') {
    if (avance(dt)) reveille();
  } else {
    const c = touches.size > 0 && orb.clavier(touches, dt);
    if (orb.update(dt) || c) reveille();
    ombre(false);
  }
  aspect();
  {
    const p = cam.position;
    if (pelouse.suit(p.x, p.y, U.vue.value < 0.6)) reveille();
  }
  vent.value = t / 1000;
  dome.position.copy(cam.position);
  if (U.nuit.value > 0.3 && lampes.length) {
    const c = etat.mode == 'pied' ? cam.position : orb.target,
      L = lampes.map(l => [l, (l[0] - c.x) ** 2 + (l[1] - c.y) ** 2]).sort((a, b) => a[1] - b[1]);
    ptl.forEach((p, i) => {
      const l = L[i];
      if (l) {
        p.position.set(...l[0]);
        p.intensity = etat.lampes ? 26 * U.nuit.value * Math.max(0, 1 - Math.sqrt(l[1]) / 90) : 0;
      }
    });
  } else ptl.forEach(p => (p.intensity = 0));
  nomRue(t);
  U.volet.value = etat.photo && U.photo.value ? etat.volet * R.domElement.width : 1e6;
  R.render(S, cam);
  moy += (dt * 1000 - moy) * 0.05;
  if (++nI > 90 && moy > 38 && pr > 0.8) {
    // l'appareil peine : d'abord moins de feuilles et de brins, puis une image moins fine
    if (!allege) {
      allege = true;
      feuil.userData.allege(0.55);
      pelouse.allege(0.5);
    } else {
      pr = Math.max(0.8, pr * 0.85);
      R.setPixelRatio(pr);
      taille();
    }
    nI = 0;
  }
  if (t < eveil) requestAnimationFrame(boucle);
  else der = 0;
}
function taille() {
  R.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  cale();
  reveille();
}
addEventListener('resize', taille);
charge()
  .then(() => {
    pret = true;
    taille();
    optique(68, 0.08);
    $('#heure').value = etat.heure;
    heure();
    va(P.get('lieu') && LIEUX[P.get('lieu')] ? P.get('lieu') : 'avenue');
    if (P.get('vue') == '1') mode('vue', false);
    if (P.has('hab')) habille(+P.get('hab'));
    if (P.get('prov') == '1') $('#bProv').click();
    if (P.has('photo')) {
      etat.volet = +P.get('photo') / 100 || 0.5;
      photo(true);
    }
    heure();
    document.body.classList.add('pret');
    $('#nF').textContent = J.stats.releves;
    $('#nE').textContent = J.stats.elements.toLocaleString('fr-FR');
    $('#nP').textContent = J.stats.photos;
    $('#nM').textContent = J.mobilier.filter(o => o.t != 'arbre').length;
    if (etat.mode == 'pied')
      aide(
        tactile
          ? 'Pouce gauche pour marcher, glissez pour regarder, pincez pour prendre de la hauteur'
          : 'Glissez pour regarder, ZQSD ou flèches pour marcher, molette vers vous pour prendre de la hauteur',
        'Les façades couleur plâtre sont inventées : aucune photo ne les montre',
      );
    window.__ = {
      cam,
      S,
      R,
      volumes,
      etat,
      J,
      U,
      va,
      mode,
      heure,
      habille,
      photo,
      volet,
      orb,
      pose(x, y, c, s, h) {
        etat.mode == 'pied' || mode('pied', false);
        cam.position.set(x, y, h ?? hPied(x, y) + oeil);
        cap = c;
        site = s || 0;
        vise();
        ombre();
        reveille();
      },
      vue(x, y, d, h, a) {
        etat.mode == 'vue' || mode('vue', false);
        orb.va({x, y, d: Math.hypot(d, h), a: (a * Math.PI) / 180, e: Math.atan2(h, d)});
        orb.update(0);
        ombre();
        reveille();
      },
    };
  })
  .catch(e => {
    console.error(e);
    $('#attente p').textContent = 'La maquette n’a pas pu se charger : ' + e.message;
  });
