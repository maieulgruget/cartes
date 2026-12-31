// Arbres : position, hauteur et largeur du houppier viennent du LiDAR HD ; la forme du feuillage est dessinée.
import * as T from "./lib/three.module.js";
import {Tas} from './mobilier.js';
let g0 = 1;
const al = () => {
  g0 = (g0 * 16807) % 2147483647;
  return g0 / 2147483647;
};
function feuilles(aig) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < (aig ? 420 : 300); i++) {
    const r = Math.sqrt(al()) * 112,
      t = al() * 6.283,
      l = aig ? 10 + al() * 9 : 8.5 + al() * 7;
    x.save();
    x.translate(128 + Math.cos(t) * r, 128 + Math.sin(t) * r);
    x.rotate(al() * 6.283);
    const v = 150 + al() * 95;
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.beginPath();
    x.ellipse(0, 0, l, aig ? 2.6 : l * 0.5, 0, 0, 7);
    x.fill();
    if (!aig) {
      x.strokeStyle = `rgba(90,90,90,.45)`;
      x.lineWidth = 0.8;
      x.beginPath();
      x.moveTo(-l, 0);
      x.lineTo(l, 0);
      x.stroke();
    }
    x.restore();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** houppier unité (rayon 1, de z=0 à 1) en cartes de feuilles */
function houppier(n, forme, taille) {
  const p = [],
    nm = [],
    u = [],
    c = [];
  for (let i = 0; i < n; i++) {
    let d, q;
    if (forme == 'cone') {
      const z = Math.pow(al(), 1.25) * 0.98,
        t = al() * 6.283,
        r = (1 - z) * 0.98 + 0.04,
        k = 0.72 + 0.28 * Math.sqrt(al());
      q = [Math.cos(t) * r * k, Math.sin(t) * r * k, z];
      d = [Math.cos(t), Math.sin(t), 0.45];
    } else {
      const v = al() * 2 - 1,
        t = al() * 6.283,
        s = Math.sqrt(1 - v * v),
        k = 0.55 + 0.45 * Math.sqrt(al());
      d = [s * Math.cos(t), s * Math.sin(t), v];
      const bo = 1 + 0.16 * Math.sin(t * 3 + v * 4);
      q = [
        d[0] * k * bo * (forme == 'parasol' ? 1 : 0.93),
        d[1] * k * bo * (forme == 'parasol' ? 1 : 0.93),
        0.5 + d[2] * k * 0.5 * (forme == 'parasol' && v < 0 ? 0.55 : 1),
      ];
    }
    const l = Math.hypot(...d);
    d = d.map(v => v / l);
    const N = new T.Vector3(d[0] + (al() - 0.5) * 1.1, d[1] + (al() - 0.5) * 1.1, d[2] + (al() - 0.5) * 1.1).normalize(),
      a = new T.Vector3(0, 0, 1).cross(N);
    if (a.length() < 0.1) a.set(1, 0, 0);
    a.normalize();
    const b = N.clone().cross(a);
    const ro = al() * 6.283,
      ca = Math.cos(ro),
      sa = Math.sin(ro),
      A = a.clone().multiplyScalar(ca).addScaledVector(b, sa),
      B = b.clone().multiplyScalar(ca).addScaledVector(a, -sa),
      s = taille * (0.8 + al() * 0.5),
      om = (0.58 + 0.42 * Math.min(1, Math.hypot(q[0], q[1], (q[2] - 0.5) * 2))) * (0.8 + 0.2 * q[2]);
    const P = (i, j) => [q[0] + (A.x * i + B.x * j) * s, q[1] + (A.y * i + B.y * j) * s, q[2] + (A.z * i + B.z * j) * s * (forme == 'cone' ? 0.34 : 0.62)];
    for (const [i1, j1] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      p.push(...P(i1, j1));
      nm.push(d[0], d[1], d[2] + 0.35);
      u.push((i1 + 1) / 2, (j1 + 1) / 2);
      c.push(om, om, om);
    }
  }
  const g = new T.BufferGeometry();
  for (const [k, v, m] of [
    ['position', p, 3],
    ['normal', nm, 3],
    ['uv', u, 2],
    ['color', c, 3],
  ])
    g.setAttribute(k, new T.BufferAttribute(new Float32Array(v), m));
  g.normalizeNormals();
  return g;
}
export const vent = {value: 0};
export const feuille = {value: 1};
export function plante(L, leger) {
  const G = new T.Group(),
    tf = feuilles(false),
    ta = feuilles(true),
    k = leger ? 0.62 : 1;
  const E = {
    feuillu: {g: houppier(Math.round(76 * k), 'boule', 0.4), t: tf, c: ['#7f9a58', '#728f50', '#8ba263', '#97a86c'], tr: 0.3, ec: '#6d5a49'},
    platane: {g: houppier(Math.round(110 * k), 'boule', 0.34), t: tf, c: ['#97aa66', '#a1b070', '#8da35e'], tr: 0.36, ec: '#b9b09d'},
    sombre: {g: houppier(Math.round(84 * k), 'boule', 0.38), t: tf, c: ['#64804c', '#5b7747', '#6d8953'], tr: 0.24, ec: '#5d4c3e'},
    buisson: {g: houppier(Math.round(30 * k), 'boule', 0.5), t: tf, c: ['#6b8a48', '#7d9654', '#5d7c42'], tr: 0, ec: '#5d4c3e'},
    if: {g: houppier(Math.round(230 * k), 'cone', 0.3), t: ta, c: ['#5f7f47', '#688a4c', '#577540'], tr: 0.05, ec: '#5d4c3e'},
    jeune: {g: houppier(Math.round(34 * k), 'boule', 0.42), t: tf, c: ['#a3a653', '#97a052'], tr: 0.42, ec: '#8d7b66'},
  };
  const o = new T.Object3D(),
    col = new T.Color(),
    q = new Tas(),
    tr = [];
  const par = {};
  for (const a of L) {
    const e = a.t == 'jeune_arbre' ? 'jeune' : a.e;
    (par[e] = par[e] || []).push(a.t == 'jeune_arbre' ? {...a, h: 4.6, r: 1.15} : a);
  }
  for (const e in par) {
    const d = E[e] || E.feuillu,
      A = par[e],
      m = new T.MeshStandardMaterial({map: d.t, alphaTest: 0.42, side: T.DoubleSide, vertexColors: true, roughness: 0.9});
    m.onBeforeCompile = s => {
      s.uniforms.uV = vent;
      s.uniforms.uFeuille = feuille;
      s.vertexShader =
        'uniform float uV;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nfloat ph=instanceMatrix[3].x*.7+instanceMatrix[3].y*.9;transformed.x+=sin(uV*1.3+ph+position.z*3.)*.022;transformed.y+=cos(uV*1.1+ph+position.x*4.)*.018;',
        );
      s.fragmentShader = s.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;float faceDirection=1.;',
      );
      // le feuillage se signale aux filtres par sa transparence (feuille, réglée par filtres.js) : ses milliers d'arêtes y sont adoucies
      s.fragmentShader =
        'uniform float uFeuille;\n' + s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=uFeuille;');
    };
    const I = new T.InstancedMesh(d.g, m, A.length);
    A.forEach((a, i) => {
      const b = a.h * d.tr,
        r = Math.max(0.6, a.r * 1.06);
      o.position.set(a.x, a.y, a.z + b);
      o.scale.set(r, r, a.h - b);
      o.rotation.z = (a.x * 7.3 + a.y * 3.1) % 6.28;
      o.updateMatrix();
      I.setMatrixAt(i, o.matrix);
      I.setColorAt(i, col.set(d.c[Math.floor(Math.abs(a.x * 13.7 + a.y * 5.3)) % d.c.length]).multiplyScalar(0.74 + 0.22 * (Math.abs(a.x * 3.3 + a.y * 9.1) % 1)));
      if (d.tr > 0) {
        q.pose(a.x, a.y, a.z);
        const R = e == 'platane' ? 0.05 * a.h * 0.55 : Math.min(0.2, 0.03 * a.h) * 0.8,
          h = a.h * (e == 'platane' ? 0.42 : 0.55);
        q.cone(0, 0, -0.1, h, R * 1.25, R * 0.8, 6, d.ec);
        if (a.h > 4.5)
          for (let j = 0; j < 4; j++) {
            const t = j * 1.57 + a.x,
              l = a.r * 0.62;
            q.barre([0, 0, h * 0.86], [Math.cos(t) * l, Math.sin(t) * l, a.h * 0.68], R * 0.42, d.ec, 4);
          }
      }
    });
    I.castShadow = true;
    I.receiveShadow = true;
    I.computeBoundingSphere();
    G.add(I);
  }
  const mt = new T.Mesh(q.geo(), new T.MeshStandardMaterial({vertexColors: true, roughness: 1, flatShading: true}));
  mt.castShadow = mt.receiveShadow = true;
  G.add(mt);
  return G;
}
