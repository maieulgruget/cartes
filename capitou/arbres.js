// Arbres : position, hauteur et largeur du houppier viennent du LiDAR HD, la teinte de la photo aérienne ; la forme du feuillage est dessinée.
// De haut, un houppier est une masse simple. À pied, la même masse s'assombrit, se resserre, et des milliers de feuilles la couvrent.
import * as T from "./lib/three.module.js";
import {U, BRUIT} from './matieres.js';
let g0 = 1;
const al = () => {
  g0 = (g0 * 16807) % 2147483647;
  return g0 / 2147483647;
};
export const vent = {value: 0};
const part = {value: 1}; // part des feuilles dessinées : réduite si l'appareil peine

// ---- un rameau feuillu, vu de face ; tous les niveaux de réduction gardent la même part de plein, sinon l'arbre se dégarnit au loin
function rameau(aig) {
  const N = 512,
    c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d'),
    L = [];
  for (let i = 0; i < (aig ? 1500 : 620); i++) {
    const r = Math.pow(al(), 0.62) * 236 * (0.8 + 0.2 * Math.sin(i * 2.4)),
      t = al() * 6.283;
    L.push([r, t, t + (al() - 0.5) * 2.2, i]);
  }
  x.lineCap = 'round';
  for (const [r, t, a, i] of L) {
    const l = (aig ? 13 + al() * 10 : 12 + al() * 9) * (1 - r * 0.0009),
      w = aig ? 1.6 + al() : l * (0.36 + al() * 0.14),
      v = 128 + 92 * Math.min(1, i / L.length + 0.1) * (0.72 + 0.4 * al());
    x.save();
    x.translate(N / 2 + Math.cos(t) * r, N / 2 + Math.sin(t) * r);
    x.rotate(a);
    for (const [s, k] of [
      [1, 1],
      [-1, 0.86],
    ]) {
      x.fillStyle = `rgb(${v * k},${v * k},${v * k * 0.97})`;
      x.beginPath();
      x.moveTo(-l, 0);
      x.quadraticCurveTo(-l * 0.1, s * w * 1.9, l, 0);
      x.closePath();
      x.fill();
    }
    x.restore();
  }
  const M = [];
  let t = N,
    part = 0;
  for (let k = 0, src = c; t >= 1; k++, t >>= 1) {
    const q = document.createElement('canvas');
    q.width = q.height = t;
    const y = q.getContext('2d', {willReadFrequently: true});
    y.drawImage(src, 0, 0, t, t);
    const d = y.getImageData(0, 0, t, t),
      a = d.data,
      plein = s => {
        let n = 0;
        for (let i = 3; i < a.length; i += 4) n += a[i] * s > 90;
        return n / (t * t);
      };
    if (!k) part = plein(1);
    let s = 1;
    while (k && t > 2 && s < 5 && plein(s) < part) s *= 1.08;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] < 8) a[i] = a[i + 1] = a[i + 2] = 150;
      a[i + 3] = Math.min(255, a[i + 3] * s);
    }
    M.push(d);
    src = q;
  }
  const f = new T.CanvasTexture(c);
  f.colorSpace = T.SRGBColorSpace;
  f.mipmaps = M;
  f.generateMipmaps = false;
  f.premultiplyAlpha = false;
  f.anisotropy = 4;
  return f;
}

// ---- un houppier unité (rayon 1, de z = 0 à 1), fait de boules : des masses de branches
function boules(forme) {
  const B = [];
  if (forme == 'cone') {
    for (let k = 0; k < 7; k++) {
      const z = -0.86 + k * 0.29,
        r = 0.74 * Math.pow(1 - (z + 0.86) / 2.05, 0.75);
      for (let i = 0; i < (k < 5 ? 3 : 1); i++) {
        const t = i * 2.1 + k * 1.3 + al();
        B.push([Math.cos(t) * r * 0.42, Math.sin(t) * r * 0.42, z, Math.max(0.2, r * 0.74)]);
      }
    }
    return B;
  }
  const n = {platane: 12, buisson: 7}[forme] || 10;
  B.push([0, 0, 0.05, 0.66]);
  for (let i = 0; i < n; i++) {
    const v = 1 - (2 * (i + 0.5)) / n,
      t = i * 2.39996 + al() * 0.7,
      s = Math.sqrt(1 - v * v),
      d = 0.5 + al() * 0.12;
    B.push([Math.cos(t) * s * d, Math.sin(t) * s * d, v * d * (v < 0 ? 0.72 : 1), (v < -0.4 ? 0.36 : 0.4) + al() * 0.09]);
  }
  return B;
}
const dans = (B, q, k, sauf) => B.some((b, j) => j != sauf && Math.hypot(q[0] - b[0], q[1] - b[1], q[2] - b[2]) < b[3] * k);
const z01 = v => 0.5 + v * 0.5;
/** la masse : les boules, sans leurs faces cachées. aC est le centre de la boule : la masse se resserre autour de lui */
function masse(B, detail) {
  const p = [],
    n = [],
    c = [],
    o = [],
    ix = [],
    ico = new T.IcosahedronGeometry(1, detail).attributes.position;
  B.forEach((b, j) => {
    const vus = new Map();
    for (let i = 0; i < ico.count; i += 3) {
      const F = [0, 1, 2].map(k => [ico.getX(i + k), ico.getY(i + k), ico.getZ(i + k)]);
      if (F.every(v => dans(B, [b[0] + v[0] * b[3], b[1] + v[1] * b[3], b[2] + v[2] * b[3]], 0.97, j))) continue;
      for (const f of F) {
        const cle = f.map(v => v.toFixed(3)).join();
        if (!vus.has(cle)) {
          const q = [b[0] + f[0] * b[3], b[1] + f[1] * b[3], b[2] + f[2] * b[3]];
          vus.set(cle, p.length / 3);
          p.push(q[0], q[1], z01(q[2]));
          n.push(f[0] * 0.7 + q[0] * 0.5, f[1] * 0.7 + q[1] * 0.5, f[2] * 0.7 + q[2] * 0.5 + 0.12);
          c.push(b[0], b[1], z01(b[2]));
          o.push(0.72 + 0.28 * Math.min(1, Math.max(0, z01(q[2]) * 0.8 + f[2] * 0.25)));
        }
        ix.push(vus.get(cle));
      }
    }
  });
  const g = new T.BufferGeometry();
  for (const [k, v, s] of [
    ['position', p, 3],
    ['normal', n, 3],
    ['aC', c, 3],
    ['aO', o, 1],
  ])
    g.setAttribute(k, new T.Float32BufferAttribute(v, s));
  g.setIndex(ix);
  g.normalizeNormals();
  return g;
}
/** les feuilles : des cartes posées sur les boules. aC est le centre de la carte, aN son rang : au loin, il n'en reste qu'une partie, plus grande */
function feuillage(B, n, taille) {
  const p = [],
    nm = [],
    u = [],
    o = [],
    ce = [],
    rang = [],
    ix = [],
    poids = B.map(b => b[3] * b[3]),
    tot = poids.reduce((a, b) => a + b);
  for (let i = 0; i < n; i++) {
    let q, d;
    for (let e = 0; e < 30; e++) {
      let s = al() * tot,
        j = 0;
      while ((s -= poids[j]) > 0 && j < B.length - 1) j++;
      const b = B[j],
        v = al() * 2 - 1,
        t = al() * 6.283,
        h = Math.sqrt(1 - v * v),
        k = b[3] * (0.84 + 0.2 * al());
      d = [h * Math.cos(t), h * Math.sin(t), v];
      q = [b[0] + d[0] * k, b[1] + d[1] * k, b[2] + d[2] * k];
      if (!dans(B, q, 0.86, j)) break;
    }
    const N = new T.Vector3(d[0] + (al() - 0.5) * 1.5, d[1] + (al() - 0.5) * 1.5, d[2] + (al() - 0.5) * 1.5).normalize(),
      a = new T.Vector3(0, 0, 1).cross(N);
    if (a.length() < 0.1) a.set(1, 0, 0);
    a.normalize();
    const b = N.clone().cross(a),
      ro = al() * 6.283,
      A = a.clone().multiplyScalar(Math.cos(ro)).addScaledVector(b, Math.sin(ro)),
      C = b.clone().multiplyScalar(Math.cos(ro)).addScaledVector(a, -Math.sin(ro)),
      s = taille * (0.75 + al() * 0.5),
      loin = Math.min(1, Math.hypot(...q)),
      ao = (0.5 + 0.5 * loin * loin) * (0.7 + 0.3 * z01(q[2])) * (0.82 + 0.18 * z01(d[2])),
      k = p.length / 3;
    for (const [i1, j1] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      p.push((A.x * i1 + C.x * j1) * s, (A.y * i1 + C.y * j1) * s, (A.z * i1 + C.z * j1) * s);
      ce.push(q[0], q[1], z01(q[2]));
      nm.push(d[0] * 0.6 + q[0] * 0.7, d[1] * 0.6 + q[1] * 0.7, d[2] * 0.6 + q[2] * 0.7 + 0.25);
      u.push((i1 + 1) / 2, (j1 + 1) / 2);
      o.push(ao);
      rang.push(i / n);
    }
    ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new T.BufferGeometry();
  for (const [k, v, s] of [
    ['position', p, 3],
    ['normal', nm, 3],
    ['uv', u, 2],
    ['aC', ce, 3],
    ['aO', o, 1],
    ['aN', rang, 1],
  ])
    g.setAttribute(k, new T.Float32BufferAttribute(v, s));
  g.setIndex(ix);
  g.normalizeNormals();
  return g;
}

// ---- troncs et branches : des tubes lisses, évasés au pied
class Bois {
  constructor(n) {
    Object.assign(this, {n, p: [], m: [], c: [], ix: []});
  }
  /** tube le long des points P = [x, y, z, rayon] */
  tube(P, coul, n = this.n) {
    const k0 = this.p.length / 3,
      k = new T.Color(coul);
    P.forEach(([x, y, z, r], i) => {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(P.length - 1, i + 1)],
        d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(),
        u = new T.Vector3(Math.abs(d.z) > 0.8 ? 1 : 0, 0, Math.abs(d.z) > 0.8 ? 0 : 1).cross(d).normalize(),
        v = d.clone().cross(u);
      for (let j = 0; j < n; j++) {
        const t = (j / n) * 6.28319,
          c = Math.cos(t),
          s = Math.sin(t),
          q = [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s];
        this.p.push(x + q[0] * r, y + q[1] * r, z + q[2] * r);
        this.m.push(...q);
        this.c.push(k.r, k.g, k.b);
        if (i) {
          const e = k0 + i * n + j,
            f = k0 + i * n + ((j + 1) % n);
          this.ix.push(e - n, f - n, f, e - n, f, e);
        }
      }
    });
  }
  arbre(a, h, R, ec, platane) {
    const al = (i, k) => (Math.abs(Math.sin(a.x * 12.9 + a.y * 78.2 + i * 37.7 + k * 11.3)) * 4373.1) % 1,
      dx = (al(0, 1) - 0.5) * 0.07 * h,
      dy = (al(0, 2) - 0.5) * 0.07 * h,
      z = a.z - 0.12,
      haut = [a.x + dx, a.y + dy, z + h];
    this.tube(
      [
        [a.x, a.y, z, R * 1.75],
        [a.x, a.y, z + Math.min(0.45, h * 0.16), R * 1.18],
        [a.x + dx * 0.45, a.y + dy * 0.45, z + h * 0.5, R * 0.98],
        [...haut, R * 0.82],
      ],
      ec,
    );
    if (a.h < 4) return;
    const nb = platane ? 5 : 4;
    for (let j = 0; j < nb; j++) {
      const t = (j + al(j, 3) * 0.5) * (6.283 / nb) + a.x,
        l = a.r * (0.5 + 0.25 * al(j, 4)),
        z1 = a.z + a.h * (0.62 + 0.14 * al(j, 5)),
        c = Math.cos(t) * l,
        s = Math.sin(t) * l;
      this.tube(
        [
          [haut[0], haut[1], haut[2] - R * 0.7, R * 0.62],
          [haut[0] + c * 0.5, haut[1] + s * 0.5, haut[2] + (z1 - haut[2]) * 0.4, R * 0.42],
          [haut[0] + c, haut[1] + s, z1, R * 0.16],
        ],
        ec,
        Math.max(4, this.n - 3),
      );
    }
  }
  maillage() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.m, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.ix);
    const m = new T.MeshStandardMaterial({vertexColors: true, roughness: 1});
    m.onBeforeCompile = s => {
      s.uniforms.uVue = U.vue;
      s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;');
      s.fragmentShader =
        'uniform float uVue;varying vec3 vP;\n' +
        BRUIT +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{float pr=1.-smoothstep(.004,.03,fwidth(vP.z)),s=vn(vec2((vP.x-vP.y)*38.,vP.z*3.2))*.6+vn(vec2((vP.x+vP.y)*61.,vP.z*7.))*.4,e=vn(vec2((vP.x-vP.y)*9.,vP.z*4.5)+vP.x*3.);
 float clair=step(.38,vColor.b);   // platane : plaques claires ; les autres : écorce crevassée
 diffuseColor.rgb*=mix(1.,mix(.62+.70*s,mix(.74,1.18,smoothstep(.42,.56,e)),clair),pr*(1.-uVue));}`,
        );
    };
    m.customProgramCacheKey = () => 'bois';
    const o = new T.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    return o;
  }
}

// ---- matières
// teinte d'un houppier vu de haut : la même pour tous les verts ; un érable pourpre reste pourpre
const CLAIR = `
vec3 clair(vec3 i){return mix(lin(vec3(.665,.74,.49)),lin(vec3(.70,.43,.39)),smoothstep(1.05,1.4,i.r/max(i.g,.004)));}
`;
const DROITE = ['#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;float faceDirection=1.;'];
function matMasse() {
  const m = new T.MeshStandardMaterial({roughness: 1});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {uVue: U.vue});
    s.vertexShader =
      'attribute vec3 aC;attribute float aO;uniform float uVue;varying float vO;varying vec3 vP;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        'vec3 transformed=aC+(position-aC)*mix(.64*smoothstep(5.,14.,distance(instanceMatrix[3].xyz,cameraPosition)),1.,smoothstep(.22,.72,uVue));vO=aO;vP=(instanceMatrix*vec4(transformed,1.)).xyz;', // de près, on voit à travers
      );
    s.fragmentShader =
      'uniform float uVue;varying float vO;varying vec3 vP;\n' +
      BRUIT +
      CLAIR +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
   {vec3 i=diffuseColor.rgb;float n=vn(vP.xy*7.+vP.z*5.)*.6+vn(vP.yz*13.+vP.x*9.)*.4;if(n<.47-uVue*1.5)discard;diffuseColor.rgb=mix(i*(.10+.60*n*n)*vO,mix(i,clair(i),.6)*vO,uVue);}`,
        )
        .replace(...DROITE);
  };
  m.customProgramCacheKey = () => 'masse';
  return m;
}
const CARTE = 'vec3(1.,1.,e.x/e.z*mix(1.,e.z/(2.*e.x),.35))'; // les cartes restent carrées, même dans un arbre élancé
function matFeuilles(t) {
  const m = new T.MeshStandardMaterial({map: t, alphaTest: 0.35, alphaToCoverage: true, side: T.DoubleSide, roughness: 0.85});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {uV: vent, uVue: U.vue, uSol: U.soleil, uNuit: U.nuit, uPart: part});
    s.vertexShader =
      'attribute vec3 aC;attribute float aO,aN;uniform float uV,uVue,uNuit,uPart;uniform vec3 uSol;varying float vO,vTr;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed;{vec3 o=(instanceMatrix*vec4(aC,1.)).xyz,w=o-cameraPosition;float l=length(w),reste=min(uPart,mix(1.,.34,smoothstep(22.,95.,l))),
   k=step(aN,reste)/sqrt(reste)*(1.-smoothstep(.30+aN*.35,.55+aN*.35,uVue));
   vec3 e=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
   transformed=aC+position*k*${CARTE};
   float ph=o.x*.7+o.y*.9;transformed.x+=(sin(uV*1.3+ph+aC.z*3.)*.012+sin(uV*4.1+aN*70.+ph)*.006);transformed.y+=(cos(uV*1.1+ph+aC.x*4.)*.010+cos(uV*3.7+aN*50.)*.006);
   vO=aO*(.90+.20*fract(aN*37.7));vTr=pow(max(dot(w/l,uSol),0.),4.)*(1.-uNuit);}`,
      );
    s.fragmentShader =
      'uniform float uVue;varying float vO,vTr;\n' +
      BRUIT +
      CLAIR +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nvec3 feuille=diffuseColor.rgb;diffuseColor.rgb=mix(feuille*vO,mix(feuille*1.5,clair(feuille),.6)*.92,smoothstep(.10,.55,uVue));',
        )
        .replace(...DROITE)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=feuille*vec3(1.15,1.1,.5)*vTr*vO*vO*.55;'); // à contre-jour, la lumière traverse les feuilles
  };
  m.customProgramCacheKey = () => 'feuilles';
  return m;
}

/** pour l'ombre portée : les mêmes cartes, à la même place */
function matOmbre() {
  const m = new T.MeshDepthMaterial();
  m.onBeforeCompile = s => {
    s.vertexShader =
      'attribute vec3 aC;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed;{vec3 e=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));transformed=aC+position*${CARTE};}`,
      );
  };
  m.customProgramCacheKey = () => 'ombre';
  return m;
}
export function plante(L, leger) {
  const G = new T.Group(),
    tf = rameau(false),
    ta = rameau(true),
    k = leger ? 0.6 : 1,
    det = leger ? 1 : 2,
    esp = (forme, n, taille, t, c, tr, ec, variantes = 1) => ({
      formes: Array.from({length: variantes}, () => ({forme, n: Math.round(n * k), taille: taille / Math.sqrt(leger ? 0.72 : 1)})),
      t,
      c,
      tr,
      ec,
    });
  const E = {
    feuillu: esp('boule', 150, 0.3, tf, ['#7f9a58', '#728f50', '#8ba263', '#97a86c'], 0.3, '#6d5a49', 3),
    platane: esp('platane', 210, 0.25, tf, ['#97aa66', '#a1b070', '#8da35e'], 0.36, '#b9b09d', 2),
    sombre: esp('boule', 160, 0.29, tf, ['#64804c', '#5b7747', '#6d8953'], 0.24, '#5d4c3e', 2),
    buisson: esp('buisson', 130, 0.36, tf, ['#6b8a48', '#7d9654', '#5d7c42'], 0, '#5d4c3e'),
    if: esp('cone', 260, 0.26, ta, ['#5f7f47', '#688a4c', '#577540'], 0.05, '#5d4c3e'),
    jeune: esp('buisson', 130, 0.34, tf, ['#a3a653', '#97a052'], 0.42, '#8d7b66'),
  };
  const o = new T.Object3D(),
    col = new T.Color(),
    bois = new Bois(leger ? 6 : 9),
    lots = new Map(),
    cartes = [],
    masses = [];
  for (const a0 of L) {
    const e = a0.t == 'jeune_arbre' || a0.t == 'bac' ? 'jeune' : E[a0.e] ? a0.e : 'feuillu',
      a = a0.t == 'jeune_arbre' ? {...a0, h: 4.6, r: 1.15} : a0.t == 'bac' ? {...a0, h: 4.2, r: 1.2, z: a0.z + a0.h - 0.1} : a0,
      v = Math.floor(Math.abs(a.x * 5.1 + a.y * 2.7)) % E[e].formes.length;
    lots.has(e + v) || lots.set(e + v, {d: E[e], e, f: E[e].formes[v], A: []});
    lots.get(e + v).A.push(a);
  }
  const mm = matMasse(),
    mf = new Map([tf, ta].map(t => [t, [matFeuilles(t), matOmbre()]]));
  for (const {d, e, f, A} of lots.values()) {
    const B = boules(f.forme),
      I = new T.InstancedMesh(feuillage(B, f.n, f.taille), mf.get(d.t)[0], A.length),
      proche = masse(B, 0), // à pied, la masse est cachée par les feuilles
      haute = masse(B, det),
      M = new T.InstancedMesh(proche, mm, A.length);
    M.userData = {proche, haute};
    I.customDepthMaterial = mf.get(d.t)[1];
    A.forEach((a, i) => {
      const b = a.h * d.tr,
        r = Math.max(0.6, a.r * 1.04);
      o.position.set(a.x, a.y, a.z + b);
      o.scale.set(r, r, a.h - b);
      o.rotation.z = (a.x * 7.3 + a.y * 3.1) % 6.28;
      o.updateMatrix();
      I.setMatrixAt(i, o.matrix);
      M.setMatrixAt(i, o.matrix);
      col.set(a.c || d.c[Math.floor(Math.abs(a.x * 13.7 + a.y * 5.3)) % d.c.length]).multiplyScalar(0.96 + 0.2 * (Math.abs(a.x * 3.3 + a.y * 9.1) % 1));
      I.setColorAt(i, col);
      M.setColorAt(i, col);
      if (d.tr) bois.arbre(a, a.h * (e == 'platane' ? 0.42 : 0.55), e == 'platane' ? 0.05 * a.h * 0.55 : Math.min(0.2, 0.03 * a.h) * 0.8, d.ec, e == 'platane');
    });
    for (const x of [I, M]) {
      x.receiveShadow = true;
      x.computeBoundingSphere();
      G.add(x);
    }
    cartes.push(I);
    masses.push(M);
  }
  G.add(bois.maillage());
  /** suit la hauteur de vue ; vrai si les ombres portées changent de forme */
  let avant = null;
  G.userData.aspect = v => {
    const haut = v > 0.6;
    for (const x of cartes) {
      x.visible = v < 0.95;
      x.castShadow = !haut;
    }
    for (const x of masses) {
      x.castShadow = haut;
      x.geometry = v > 0.03 ? x.userData.haute : x.userData.proche;
    }
    const c = avant !== haut;
    avant = haut;
    return c;
  };
  /** moins de feuilles, un peu plus grandes */
  G.userData.allege = v => {
    part.value = v;
    for (const x of cartes) x.geometry.setDrawRange(0, Math.ceil((x.geometry.index.count / 6) * v) * 6);
  };
  return G;
}
