// Mobilier urbain : formes simples dessinées d'après les photos de rue, posées aux positions de scene.json.
import * as T from "./lib/three.module.js";
import {U} from './matieres.js';
const C = h => {
  const c = new T.Color(h);
  return [c.r, c.g, c.b];
};
export class Tas {
  constructor() {
    this.p = [];
    this.c = [];
    this.m = [1, 0, 0, 0, 0];
  }
  pose(x, y, z, a = 0) {
    this.m = [Math.cos(a), Math.sin(a), x, y, z];
    return this;
  }
  v(x, y, z) {
    const m = this.m;
    this.p.push(m[0] * x - m[1] * y + m[2], m[1] * x + m[0] * y + m[3], z + m[4]);
  }
  tri(a, b, c, k) {
    this.v(...a);
    this.v(...b);
    this.v(...c);
    for (let i = 0; i < 3; i++) this.c.push(...k);
  }
  quad(a, b, c, d, k) {
    this.tri(a, b, c, k);
    this.tri(a, c, d, k);
  }
  boite(x, y, z, l, p, h, k) {
    const a = x - l / 2,
      b = x + l / 2,
      c = y - p / 2,
      d = y + p / 2,
      e = z + h;
    k = Array.isArray(k) ? k : C(k);
    this.quad([a, c, z], [b, c, z], [b, c, e], [a, c, e], k);
    this.quad([b, c, z], [b, d, z], [b, d, e], [b, c, e], k);
    this.quad([b, d, z], [a, d, z], [a, d, e], [b, d, e], k);
    this.quad([a, d, z], [a, c, z], [a, c, e], [a, d, e], k);
    this.quad([a, c, e], [b, c, e], [b, d, e], [a, d, e], k);
    this.quad([a, d, z], [b, d, z], [b, c, z], [a, c, z], k);
  }
  cone(x, y, z0, z1, r0, r1, n, k, dx = 0, dy = 0, ph = 0) {
    k = Array.isArray(k) ? k : C(k);
    for (let i = 0; i < n; i++) {
      const a = ph + (i / n) * 6.28319,
        b = ph + ((i + 1) / n) * 6.28319,
        A = [x + Math.cos(a) * r0, y + Math.sin(a) * r0, z0],
        B = [x + Math.cos(b) * r0, y + Math.sin(b) * r0, z0],
        D = [x + dx + Math.cos(a) * r1, y + dy + Math.sin(a) * r1, z1],
        E = [x + dx + Math.cos(b) * r1, y + dy + Math.sin(b) * r1, z1];
      if (r1 > 1e-3) this.quad(A, B, E, D, k);
      else this.tri(A, B, [x + dx, y + dy, z1], k);
      if (r1 > 0.02) this.tri(D, E, [x + dx, y + dy, z1], k);
    }
  }
  /** barre entre deux points */
  barre(a, b, r, k, n = 5) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d);
    d.forEach((_, i) => (d[i] /= l));
    let u = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [-d[1], d[0], 0];
    const s = Math.hypot(...u);
    u = u.map(v => v / s);
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    k = Array.isArray(k) ? k : C(k);
    const P = (q, t) => [0, 1, 2].map(i => q[i] + (u[i] * Math.cos(t) + w[i] * Math.sin(t)) * r);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 6.28319,
        v = ((i + 1) / n) * 6.28319;
      this.quad(P(a, t), P(a, v), P(b, v), P(b, t), k);
    }
  }
  geo() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(this.c), 3));
    g.computeVertexNormals();
    return g;
  }
}
const COR = '#86523a',
  FER = '#3c3431',
  PIE = '#d8c5a3',
  BLA = '#e9e6df';
// ---- panneaux : dessins réglementaires simplifiés
const G = 128;
function dessinPanneau(x, c) {
  const g = x,
    m = G / 2;
  g.save();
  g.lineJoin = 'round';
  const disque = (f, b, e = 12) => {
      g.beginPath();
      g.arc(m, m, 60, 0, 7);
      g.fillStyle = b;
      g.fill();
      g.beginPath();
      g.arc(m, m, 60 - e, 0, 7);
      g.fillStyle = f;
      g.fill();
    },
    carre = f => {
      g.fillStyle = '#fff';
      g.beginPath();
      g.roundRect(4, 4, 120, 120, 12);
      g.fill();
      g.fillStyle = f;
      g.beginPath();
      g.roundRect(9, 9, 110, 110, 9);
      g.fill();
    },
    bleu = '#1557a8',
    rouge = '#cf2127',
    texte = (t, s, f = '#111') => {
      g.fillStyle = f;
      g.font = `700 ${s}px Arial,sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, m, m + 3);
    },
    barre = a => {
      g.save();
      g.translate(m, m);
      g.rotate(a);
      g.fillStyle = rouge;
      g.fillRect(-52, -6, 104, 12);
      g.restore();
    };
  if (c == 'B1') {
    disque(rouge, '#fff', 4);
    g.fillStyle = '#fff';
    g.fillRect(24, 52, 80, 24);
  } else if (c.startsWith('B6a') || c.startsWith('B6b')) {
    disque(bleu, rouge);
    barre(Math.PI / 4);
  } else if (c == 'B6d') {
    disque(bleu, rouge);
    barre(Math.PI / 4);
    barre(-Math.PI / 4);
  } else if (c == 'AB4') {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      g.lineTo(m + 62 * Math.cos(a), m + 62 * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      g.lineTo(m + 56 * Math.cos(a), m + 56 * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = rouge;
    g.fill();
    texte('STOP', 38, '#fff');
  } else if (c == 'C12') {
    carre(bleu);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(64, 20);
    g.lineTo(96, 58);
    g.lineTo(76, 58);
    g.lineTo(76, 108);
    g.lineTo(52, 108);
    g.lineTo(52, 58);
    g.lineTo(32, 58);
    g.fill();
  } else if (c == 'C20a') {
    carre(bleu);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(64, 20);
    g.lineTo(108, 104);
    g.lineTo(20, 104);
    g.fill();
    g.strokeStyle = '#111';
    g.fillStyle = '#111';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(66, 48, 6, 0, 7);
    g.fill();
    g.beginPath();
    g.moveTo(65, 58);
    g.lineTo(62, 76);
    g.lineTo(52, 96);
    g.moveTo(62, 76);
    g.lineTo(74, 95);
    g.moveTo(64, 62);
    g.lineTo(52, 72);
    g.moveTo(64, 62);
    g.lineTo(77, 72);
    g.stroke();
  } else if (c == 'C13a') {
    carre(bleu);
    g.fillStyle = '#fff';
    g.fillRect(55, 44, 18, 64);
    g.fillStyle = rouge;
    g.fillRect(34, 24, 60, 20);
  } else if (c == 'B52') {
    carre(bleu);
    texte('20', 52, '#fff');
  } else if (c[0] == 'A') {
    g.beginPath();
    g.moveTo(64, 8);
    g.lineTo(122, 112);
    g.lineTo(6, 112);
    g.closePath();
    g.fillStyle = rouge;
    g.fill();
    g.beginPath();
    g.moveTo(64, 32);
    g.lineTo(101, 99);
    g.lineTo(27, 99);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    if (c == 'AB1') {
      g.strokeStyle = '#111';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(50, 58);
      g.lineTo(78, 94);
      g.moveTo(78, 58);
      g.lineTo(50, 94);
      g.stroke();
    } else {
      g.fillStyle = '#111';
      g.beginPath();
      g.ellipse(64, 88, 20, 11, 0, Math.PI, 0);
      g.fill();
    }
  } else if (c[0] == 'B') {
    disque('#fff', rouge);
    const t = (c.match(/\[(\d+)\]/) || [])[1];
    if (t) texte(t, 50);
    else if (c == 'B13') texte('3,5t', 34);
  } else {
    carre(c == 'C50' ? '#fff' : bleu);
    if (c == 'C50') {
      g.fillStyle = '#333';
      for (let i = 0; i < 4; i++) g.fillRect(24, 34 + i * 18, 80 - (i % 2) * 18, 7);
    } else texte('P', 70, '#fff');
  }
  g.restore();
}
export const NOMS = {
  potelet: 'Potelet',
  lampadaire: 'Lampadaire',
  applique: 'Lanterne en applique',
  mat: 'Mât avec projecteurs',
  panneau: 'Panneau',
  corbeille: 'Corbeille',
  monument: 'Monument',
  kiosque: 'Kiosque en fer forgé',
  presse: 'Kiosque à journaux',
  fontaine: 'Fontaine',
  bac: 'Jardinière',
  miroir: 'Miroir de sécurité',
  abribus: 'Abribus',
  banc: 'Banc',
  totem: 'Enseigne de la pharmacie',
  jeune_arbre: 'Jeune arbre tuteuré',
  arbre: 'Arbre',
  // volumes d'un relevé : le nom vient de leur taille
  volume: 'Objet',
  jardiniere: 'Jardinière ou bac',
  muret: 'Muret',
  conteneur: 'Conteneur',
  poteau: 'Poteau ou mât',
  haie: 'Haie ou massif',
  table: 'Table ou terrasse',
  autre: 'Objet à préciser',
};
export const PAN = {
  B1: 'sens interdit',
  B6a1: 'stationnement interdit',
  B6b3: 'zone de stationnement',
  B6b4: 'fin de zone',
  B6d: 'arrêt et stationnement interdits',
  AB4: 'stop',
  C12: 'sens unique',
  C20a: 'passage piétons',
  C13a: 'impasse',
  B52: 'zone de rencontre',
  B13: 'limitation de tonnage',
  AB1: 'priorité à droite',
  A2a: 'dos d’âne',
  C50: 'indications',
  B9f: 'interdit aux bus',
  B19: 'interdiction',
  B14: 'limitation de vitesse',
};
/** construit tout le mobilier ; renvoie les objets 3D et la liste des lampes */
export function construit(L, sol) {
  const D = new Tas(),
    K = new Tas(),
    V = new Tas(),
    W = new Tas(),
    S = {p: [], u: []},
    lampes = [];
  const lanterne = (x, y, z) => {
    D.cone(x, y, z + 0.4, z + 0.56, 0.2, 0.05, 8, FER);
    D.cone(x, y, z - 0.05, z, 0.09, 0.17, 8, FER);
    V.cone(x, y, z, z + 0.4, 0.15, 0.17, 8, '#f4ead2');
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5708 + 0.4;
      D.barre([x + Math.cos(a) * 0.17, y + Math.sin(a) * 0.17, z], [x + Math.cos(a) * 0.19, y + Math.sin(a) * 0.19, z + 0.42], 0.012, FER, 3);
    }
  };
  const monde = (q, x, y) => {
    const m = q.m;
    return [m[0] * x - m[1] * y + m[2], m[1] * x + m[0] * y + m[3]];
  };
  const codes = [...new Set(L.filter(o => o.t == 'panneau').flatMap(o => o.pan.map(p => p.c)))],
    toile = document.createElement('canvas');
  toile.width = G * 8;
  toile.height = G * 4;
  const x2 = toile.getContext('2d');
  codes.forEach((c, i) => {
    x2.save();
    x2.translate((i % 8) * G, Math.floor(i / 8) * G);
    dessinPanneau(x2, c);
    x2.restore();
  });
  for (const o of L) {
    const {x, y, z} = o,
      a = ((90 - (o.a || 0)) * Math.PI) / 180;
    for (const q of [D, K, V, W]) q.pose(x, y, z, a);
    switch (o.t) {
      case 'potelet': {
        if (o.m == 'boule') {
          D.cone(0, 0, 0, 1.02, 0.045, 0.045, 8, '#6b3f33');
          D.cone(0, 0, 1.02, 1.09, 0.045, 0.07, 8, BLA);
          D.cone(0, 0, 1.09, 1.18, 0.07, 0.03, 8, BLA);
          break;
        }
        const r = (Math.abs(Math.sin(x * 12.9 + y * 78.2)) * 43758) % 1;
        for (const q of [D, K]) q.pose(x, y, z, r * 0.5 - 0.45);
        K.boite(0, 0, 0, 0.13, 0.11, r < 0.55 ? 0.9 : 1.0, COR);
        if (r < 0.55) D.boite(0, 0, 0.9, 0.13, 0.11, 0.11, BLA);
        break;
      }
      case 'lampadaire': {
        if (o.m == 'solaire') {
          D.cone(0, 0, 0, 5, 0.06, 0.045, 8, '#2f3133');
          D.boite(0, 0, 5, 1.0, 0.55, 0.05, '#22262c');
          V.boite(0.35, 0, 4.93, 0.4, 0.2, 0.05, '#f7f3e4');
          lampes.push([x, y, z + 4.9]);
          break;
        }
        if (o.m == 'disque') {
          D.cone(0, 0, 0, 4.7, 0.07, 0.05, 8, '#6b4a3c');
          D.barre([0, 0, 4.1], [0.42, 0, 4.4], 0.022, '#6b4a3c');
          V.cone(0.42, 0, 4.18, 4.4, 0.1, 0.13, 8, '#f7f0dc');
          D.cone(0.42, 0, 4.4, 4.5, 0.42, 0.12, 14, '#5a4036');
          lampes.push([...monde(D, 0.42, 0), z + 4.25]);
          break;
        }
        if (o.m == 'ancien') {
          D.cone(0, 0, 0, 0.9, 0.13, 0.07, 8, '#2f3a33');
          D.cone(0, 0, 0.9, 5, 0.06, 0.045, 8, '#2f3a33');
          for (const s of [1, -1]) {
            D.barre([0, 0, 4.3], [s * 0.55, 0, 4.62], 0.022, '#2f3a33');
            D.barre([0, 0, 5.05], [s * 0.55, 0, 4.62], 0.016, '#2f3a33', 4);
            lanterne(s * 0.55, 0, 3.98);
            lampes.push([...monde(D, s * 0.55, 0), z + 4.2]);
          }
          break;
        }
        if (o.m == 'moderne') {
          D.cone(0, 0, 0, 6.6, 0.08, 0.05, 8, '#6d6661');
          D.cone(0.25, 0, 6.55, 6.75, 0.34, 0.1, 10, '#a8632f');
          V.cone(0.25, 0, 6.5, 6.56, 0.28, 0.3, 10, '#f7f0dc');
          lampes.push([x, y, z + 6.4]);
          break;
        }
        const h = 5.3;
        K.cone(0, 0, 0, 1.0, 0.095, 0.085, 8, COR);
        D.cone(0, 0, 1.0, h, 0.07, 0.05, 8, '#5a4036');
        D.cone(0, 0, h, h + 0.14, 0.075, 0.02, 8, FER);
        const cotes = o.m == 'double' ? [1, -1] : [1];
        for (const s of cotes) {
          D.barre([0, 0, h - 0.12], [s * 0.45, 0, h + 0.06], 0.026, FER);
          D.barre([s * 0.45, 0, h + 0.06], [s * 0.92, 0, h - 0.02], 0.026, FER);
          D.barre([s * 0.92, 0, h - 0.02], [s * 0.92, 0, h - 0.14], 0.02, FER);
          D.barre([0, 0, h - 0.55], [s * 0.5, 0, h + 0.03], 0.014, FER, 4);
          lanterne(s * 0.92, 0, h - 0.72);
          const p = monde(D, s * 0.92, 0);
          lampes.push([p[0], p[1], z + h - 0.5]);
        }
        break;
      }
      case 'applique': {
        const t = Math.atan2(o.ny, o.nx);
        for (const q of [D, V]) q.pose(x, y, z, t);
        const l = o.l || 0.7,
          h = o.h || 4.35;
        D.barre([-0.05, 0, h], [l, 0, h + 0.1], 0.022, FER);
        D.barre([-0.05, 0, h - 0.4], [l * 0.72, 0, h + 0.07], 0.014, FER, 4);
        lanterne(l, 0, h - 0.49);
        const p = monde(D, l, 0);
        lampes.push([p[0], p[1], z + h - 0.3]);
        break;
      }
      case 'mat':
        if (o.m == 'camera') {
          D.cone(0, 0, 0, o.h, 0.09, 0.075, 10, '#8f9496');
          D.boite(0.2, 0, o.h - 1.5, 0.3, 0.42, 0.62, '#a9adae');
          D.boite(0.28, 0, o.h - 0.35, 0.42, 0.1, 0.1, '#e6e6e2');
          break;
        }
        D.cone(0, 0, 0, o.h, 0.16, 0.1, 8, '#4a4440');
        for (const s of [-1, 1]) {
          D.boite(s * 0.3, 0, o.h - 0.7, 0.34, 0.26, 0.3, '#33302e');
        }
        D.barre([-0.3, 0, o.h - 0.6], [0.3, 0, o.h - 0.6], 0.03, FER);
        break;
      case 'corbeille':
        if (o.m == 'metal') {
          D.cone(0, 0, 0.05, 0.95, 0.25, 0.25, 14, '#9aa0a2');
          D.cone(0, 0, 0.93, 0.96, 0.2, 0.2, 14, '#26282a');
          break;
        }
        K.cone(0, 0, 0.02, 0.86, 0.2, 0.27, 12, COR);
        D.cone(0, 0, 0.8, 0.86, 0.245, 0.25, 12, '#1f1c1a');
        break;
      case 'monument': {
        const b = (w, z0, z1, k) => D.boite(0, 0, z0, w, w * 0.82, z1 - z0, k);
        b(1.75, 0, 0.28, '#bfa67d');
        b(1.5, 0.28, 2.5, PIE);
        for (let i = 0; i < 4; i++) b(1.56, 0.45 + i * 0.5, 0.8 + i * 0.5, '#d9c199');
        b(1.78, 2.5, 2.68, '#a98f68');
        b(1.95, 2.68, 2.8, '#8f7857');
        b(1.42, 2.8, 3.9, PIE);
        b(1.6, 3.9, 4.05, '#a98f68');
        const k = C(PIE),
          w = 0.8,
          p = 0.62;
        D.quad([-w, -p, 4.05], [w, -p, 4.05], [0, -p, 4.62], [0, -p, 4.62], k);
        D.quad([w, p, 4.05], [-w, p, 4.05], [0, p, 4.62], [0, p, 4.62], k);
        D.quad([w, -p, 4.05], [w, p, 4.05], [0, p, 4.62], [0, -p, 4.62], k);
        D.quad([-w, p, 4.05], [-w, -p, 4.05], [0, -p, 4.62], [0, p, 4.62], k);
        break;
      }
      case 'kiosque': {
        const R = 2.5,
          n = 8,
          P = (i, r) => [Math.cos((i / n) * 6.28319) * r, Math.sin((i / n) * 6.28319) * r];
        D.cone(0, 0, 0, 0.12, R + 0.35, R + 0.35, 16, '#c9b48f');
        for (let i = 0; i < n; i++) {
          const [a, b] = P(i, R),
            [c, d] = P(i + 1, R);
          D.barre([a, b, 0.1], [a, b, 3.1], 0.05, '#2f2826');
          D.barre([a, b, 3.1], [c, d, 3.1], 0.035, '#2f2826', 4);
          D.barre([a, b, 2.7], [c, d, 2.7], 0.02, '#2f2826', 4);
          for (let k = 1; k < 6; k++) {
            const t = k / 6,
              u = a + (c - a) * t,
              v = b + (d - b) * t;
            D.barre([u, v, 2.7], [u, v, 3.1], 0.012, '#2f2826', 3);
          }
          const Q = [
            [R, 3.1],
            [R * 0.72, 3.75],
            [R * 0.36, 4.45],
            [0.07, 5.2],
          ];
          for (let k = 0; k < 3; k++) {
            const p = P(i, Q[k][0]),
              q = P(i, Q[k + 1][0]);
            D.barre([...p, Q[k][1]], [...q, Q[k + 1][1]], 0.03, '#2f2826', 4);
            const q2 = P(i + 1, Q[k + 1][0]);
            if (k < 2) D.barre([...q, Q[k + 1][1]], [...q2, Q[k + 1][1]], 0.018, '#2f2826', 3);
          }
          if (i != 5) {
            D.barre([a, b, 0.95], [c, d, 0.95], 0.025, '#2f2826', 4);
            for (let k = 0; k < 9; k++) {
              const t = k / 9;
              D.barre([a + (c - a) * t, b + (d - b) * t, 0.12], [a + (c - a) * t, b + (d - b) * t, 0.95], 0.011, '#2f2826', 3);
            }
          }
        }
        D.barre([0, 0, 5.1], [0, 0, 6.1], 0.025, '#2f2826');
        D.boite(0.0, 0, 5.95, 0.42, 0.02, 0.05, '#2f2826');
        D.cone(0.12, 0, 6.0, 6.35, 0.1, 0.02, 6, '#4b3a30');
        break;
      }
      case 'presse': {
        // kiosque à journaux : octogone allongé, affiches sur les pans, dôme
        const l = 2.4,
          p = 1.25,
          c = 0.8,
          P = [
            [l - c, -p],
            [l, -p + c],
            [l, p - c],
            [l - c, p],
            [c - l, p],
            [-l, p - c],
            [-l, c - p],
            [c - l, -p],
          ],
          tour = (q, z0, z1, s0, s1, k) => {
            const t = C(k);
            for (let i = 0; i < 8; i++) {
              const [a, b] = P[i],
                [e, f] = P[(i + 1) % 8];
              q.quad([a * s0, b * s0, z0], [e * s0, f * s0, z0], [e * s1, f * s1, z1], [a * s1, b * s1, z1], t);
            }
          },
          dessus = (z1, s1, k) => {
            const t = C(k);
            for (let i = 0; i < 8; i++) D.tri([P[i][0] * s1, P[i][1] * s1, z1], [P[(i + 1) % 8][0] * s1, P[(i + 1) % 8][1] * s1, z1], [0, 0, z1], t);
          };
        tour(D, 0, 0.7, 1, 1, '#3d4a35');
        tour(D, 0.7, 2.65, 0.985, 0.985, '#2b322b');
        tour(D, 2.65, 2.8, 0.99, 1.09, '#242a24');
        tour(D, 2.8, 3.05, 1.09, 1.09, '#2b322b');
        dessus(3.05, 1.09, '#4a4f48');
        D.cone(0, 0, 3.05, 3.4, 0.95, 0.82, 10, '#2b322b');
        D.cone(0, 0, 3.4, 3.72, 0.82, 0.45, 10, '#30382f');
        D.cone(0, 0, 3.72, 3.86, 0.45, 0.06, 10, '#30382f');
        D.barre([0, 0, 3.85], [0, 0, 4.35], 0.02, '#30382f', 4);
        const T_ = ['#7d4a46', '#b9b4a6', '#51646f', '#94805a', '#c4c0b4', '#6b7562'];
        for (let i = 0; i < 8; i++) {
          const [a, b] = P[i],
            [e, f] = P[(i + 1) % 8],
            L_ = Math.hypot(e - a, f - b),
            n = L_ > 2 ? 3 : 1,
            u = [(e - a) / L_, (f - b) / L_],
            v = [u[1], -u[0]];
          for (let k = 0; k < n; k++) {
            const t = ((k + 0.5) / n) * L_,
              w = (L_ / n) * 0.41,
              q = (s, h) => [a + u[0] * (t + s * w) + v[0] * 0.025, b + u[1] * (t + s * w) + v[1] * 0.025, h],
              K_ = C(T_[(i * 3 + k * 2) % 6]);
            W.quad(q(-1, 0.85), q(1, 0.85), q(1, 2.5), q(-1, 2.5), K_);
          }
        }
        break;
      }
      case 'fontaine':
        D.cone(0, 0, 0, 0.1, 0.95, 0.95, 8, '#bdb39c');
        D.cone(0, 0, 0.1, 0.52, 0.78, 0.84, 8, PIE);
        W.cone(0, 0, 0.42, 0.53, 0.7, 0.7, 8, '#7fa3ad');
        D.boite(0, 0, 0.1, 0.42, 0.42, 1.5, '#dccba9');
        D.boite(0, 0, 1.6, 0.56, 0.56, 0.1, '#cdb98f');
        D.cone(0, 0, 1.7, 1.86, 0.16, 0.1, 8, '#dccba9');
        D.cone(0, 0, 1.86, 2.0, 0.1, 0.17, 8, '#dccba9');
        D.cone(0, 0, 2.0, 2.14, 0.17, 0.05, 8, '#dccba9');
        for (const s of [-1, 1]) D.barre([s * 0.2, 0, 1.0], [s * 0.42, 0, 0.94], 0.025, '#5b5750', 5);
        break;
      case 'bac': {
        // jardinière de pierre brune et son arbre
        const e = 0.16,
          k = '#8a4a33';
        for (const s of [-1, 1]) {
          D.boite(s * (o.l / 2 - e / 2), 0, 0, e, o.p, o.h, k);
          D.boite(0, s * (o.p / 2 - e / 2), 0, o.l, e, o.h, k);
          D.boite(s * (o.l / 2 - e / 2), 0, o.h, e + 0.06, o.p + 0.06, 0.05, '#cfc6b2');
          D.boite(0, s * (o.p / 2 - e / 2), o.h, o.l + 0.06, e + 0.06, 0.05, '#cfc6b2');
        }
        D.boite(0, 0, 0, o.l - e, o.p - e, o.h - 0.06, '#4d4338');
        for (let i = 0; i < 16; i++) {
          const u = ((i * 0.618) % 1) - 0.5,
            v = ((i * 0.382 + 0.17) % 1) - 0.5,
            r = 0.16 + 0.1 * ((i * 0.77) % 1);
          D.cone(u * (o.l - 0.7), v * (o.p - 0.7), o.h - 0.08, o.h + 0.2 + r, r, r * 0.35, 6, ['#6d8350', '#7f9162', '#8b9a7a'][i % 3]);
        }
        break;
      }
      case 'miroir':
        D.cone(0, 0, 0, 3.3, 0.035, 0.035, 6, '#8c8f90');
        D.boite(0, 0, 2.55, 0.06, 0.86, 0.7, '#e8e4da');
        W.boite(0.04, 0, 2.63, 0.02, 0.7, 0.54, '#9fb7c4');
        break;
      case 'abribus':
        D.boite(0, 0, 2.42, 1.5, 4.4, 0.12, '#5c3a2b');
        for (const s of [-1, 1]) {
          D.boite(-0.55, s * 2, 0, 0.1, 0.1, 2.42, '#5c3a2b');
          D.boite(0.5, s * 2, 0, 0.08, 0.08, 2.42, '#5c3a2b');
        }
        W.boite(-0.6, 0, 0.25, 0.03, 3.9, 1.95, '#b9cdd3');
        D.boite(-0.3, 0, 0.46, 0.36, 2.6, 0.05, '#8b6a4b');
        for (const s of [-1, 0, 1]) D.boite(-0.3, s * 1.1, 0, 0.06, 0.06, 0.46, FER);
        break;
      case 'banc':
        for (let i = 0; i < 4; i++) D.boite(-0.05 + i * 0.13, 0, 0.43, 0.1, 1.8, 0.035, '#8a5f3c');
        for (let i = 0; i < 3; i++) D.boite(-0.16 - i * 0.03, 0, 0.58 + i * 0.13, 0.035, 1.8, 0.09, '#8a5f3c');
        for (const s of [-1, 1]) {
          D.boite(0.1, s * 0.75, 0, 0.5, 0.06, 0.43, '#2f3a33');
          D.boite(-0.18, s * 0.75, 0.4, 0.05, 0.06, 0.5, '#2f3a33');
        }
        break;
      case 'volume': {
        // relevé d'un maillage : la taille et la couleur mesurées, dans une forme simple
        const {l, w, h, c, g} = o;
        if (g == 'potelet' || g == 'corbeille' || g == 'poteau') D.cone(0, 0, 0, h, Math.max(l, w) / 2, Math.max(l, w) / 2.2, 10, c);
        else if (g == 'banc') {
          D.boite(0, 0, 0.4, l, h > 0.62 ? 0.42 : w, 0.07, c);
          for (const s of [-1, 1]) D.boite(s * (l / 2 - 0.2), 0, 0, 0.08, Math.min(w, 0.42) * 0.8, 0.4, '#4b4b4a');
          if (h > 0.62) D.boite(0, w / 2 - 0.05, 0.47, l, 0.05, h - 0.47, c);
        } else if (g == 'haie') D.boite(0, 0, 0, l, w, h, '#4c6b3a');
        else if (g == 'jardiniere') {
          D.boite(0, 0, 0, l, w, h * 0.7, c);
          D.boite(0, 0, h * 0.7, l * 0.88, w * 0.8, h * 0.3, '#56743f');
        } else D.boite(0, 0, 0, l, w, h, c);
        break;
      }
      case 'totem': {
        // enseigne de pharmacie : panneau d'orientation et croix
        const f = '#26463c';
        D.boite(0, 0, 0, 0.14, 0.14, 1.3, '#6f7674');
        D.boite(0, 0, 1.3, 0.16, 0.5, 2.3, f);
        W.boite(0.085, 0, 1.4, 0.01, 0.42, 2.05, '#2f6152');
        D.boite(0.09, 0, 3.1, 0.012, 0.36, 0.24, BLA);
        D.boite(0, 0, 3.65, 0.16, 0.34, 1.0, '#1f3a31');
        D.boite(0, 0, 3.98, 0.16, 1.0, 0.34, '#1f3a31');
        V.boite(0, 0, 3.75, 0.17, 0.14, 0.8, '#5cc27a');
        V.boite(0, 0, 4.08, 0.17, 0.8, 0.14, '#5cc27a');
        break;
      }
      case 'jeune_arbre':
        for (const s of [-1, 1]) {
          D.cone(s * 0.32, 0, 0, 1.55, 0.035, 0.035, 6, '#8b6b45');
        }
        D.barre([-0.32, 0, 1.4], [0.32, 0, 1.4], 0.03, '#8b6b45');
        D.boite(0, 0, -0.0, 1.3, 1.3, 0.03, '#4b4a45');
        break;
      case 'panneau': {
        if (!o.mur) D.cone(0, 0, 0, Math.max(...o.pan.map(p => p.h)) + 0.3, 0.035, 0.035, 7, '#6b4b3c');
        for (const p of o.pan) {
          const t = ((90 - p.a) * Math.PI) / 180,
            i = codes.indexOf(p.c),
            u0 = (i % 8) / 8,
            v0 = 1 - Math.floor(i / 8) / 4,
            d = [Math.cos(t), Math.sin(t)],
            r = [-d[1], d[0]],
            s = 0.325,
            e = 0.05,
            q = (k, h) => [x + d[0] * e + r[0] * k * s, y + d[1] * e + r[1] * k * s, z + p.h + h * s],
            A = q(-1, -1),
            B = q(1, -1),
            E = q(1, 1),
            F = q(-1, 1);
          S.p.push(...A, ...B, ...E, ...A, ...E, ...F);
          const U1 = u0 + 0.125,
            V1 = v0 - 0.25;
          S.u.push(u0, V1, U1, V1, U1, v0, u0, V1, U1, v0, u0, v0);
        }
        break;
      }
    }
  }
  // garde-corps le long de la place (tracé approché) et mur de pierre du parking
  const suite = (P, h, f) => {
    for (let i = 0; i < P.length - 1; i++) {
      const [a, b] = P[i],
        [c, d] = P[i + 1],
        l = Math.hypot(c - a, d - b),
        n = Math.max(1, Math.round(l / 1.5));
      for (let k = 0; k < n; k++) {
        const A = [a + ((c - a) * k) / n, b + ((d - b) * k) / n],
          B = [a + ((c - a) * (k + 1)) / n, b + ((d - b) * (k + 1)) / n];
        f(A, B, sol(...A), sol(...B));
      }
    }
  };
  D.pose(0, 0, 0);
  K.pose(0, 0, 0);
  suite(
    [
      [-60.6, 35.6],
      [-58.6, 41],
      [-55, 46.2],
      [-49.6, 50.6],
      [-42.5, 53.8],
      [-37, 54.9],
    ],
    1,
    (A, B, za, zb) => {
      const q = '#4a3a33';
      D.barre([...A, za], [...A, za + 1.05], 0.028, q, 4);
      D.barre([...A, za + 1], [...B, zb + 1], 0.024, q, 4);
      D.barre([...A, za + 0.15], [...B, zb + 0.15], 0.018, q, 4);
      for (let k = 1; k < 11; k++) {
        const t = k / 11,
          X = A[0] + (B[0] - A[0]) * t,
          Y = A[1] + (B[1] - A[1]) * t,
          Z = za + (zb - za) * t;
        D.barre([X, Y, Z + 0.15], [X, Y, Z + 1], 0.009, q, 3);
      }
    },
  );
  suite(
    [
      [-4.4, 8.5],
      [-1.9, 17],
      [0.2, 25],
      [2.2, 33],
    ],
    1,
    (A, B, za, zb) => {
      const dx = B[0] - A[0],
        dy = B[1] - A[1],
        t = Math.atan2(dy, dx),
        l = Math.hypot(dx, dy);
      D.pose((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.min(za, zb) - 0.1, t);
      D.boite(
        0,
        0,
        0,
        l + 0.02,
        0.4,
        0.95,
        [
          [0.52, 0.44, 0.36],
          [0.46, 0.4, 0.34],
          [0.56, 0.47, 0.38],
        ][Math.floor(Math.abs(A[1] * 7)) % 3],
      );
      D.boite(0, 0, 0.95, l + 0.02, 0.46, 0.07, '#a89a86');
      K.pose((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.min(za, zb) - 0.1, t);
      K.boite(0, 0.05, 1.02, l - 0.04, 0.03, 0.62, COR);
    },
  );
  const mk = (q, m) => {
    const o = new T.Mesh(q.geo(), m);
    o.castShadow = o.receiveShadow = true;
    return o;
  };
  const std = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.7, metalness: 0.1, flatShading: true, side: T.DoubleSide}),
    cor = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.85, metalness: 0.15, flatShading: true});
  cor.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;');
    s.fragmentShader =
      'varying vec3 vL;float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float vv(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nvec2 q=vec2((vL.x+vL.y)*26.,vL.z*24.);float t=smoothstep(.30,.36,vv(q));float f=1.-smoothstep(.2,.9,fwidth(q.y));diffuseColor.rgb*=(.82+.36*vv(q*.31))*mix(1.,mix(.40,1.,t),f);',
      );
  };
  const ver = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.35, emissive: '#ffcf8a', emissiveIntensity: 0}),
    vit = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.15, metalness: 0.2, flatShading: true});
  const tex = new T.CanvasTexture(toile);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  const pm = new T.MeshStandardMaterial({map: tex, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.5});
  pm.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif(!gl_FrontFacing)diffuseColor.rgb=vec3(.28);');
  };
  const gp = new T.BufferGeometry();
  gp.setAttribute('position', new T.BufferAttribute(new Float32Array(S.p), 3));
  gp.setAttribute('uv', new T.BufferAttribute(new Float32Array(S.u), 2));
  gp.computeVertexNormals();
  const pan = new T.Mesh(gp, pm);
  pan.castShadow = true;
  const g = new T.Group();
  g.add(mk(D, std), mk(K, cor), mk(V, ver), mk(W, vit), pan);
  return {groupe: g, lampes, verre: ver};
}
