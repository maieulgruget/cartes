// Herbe en relief, autour du promeneur seulement. La photo aérienne dit où elle pousse et de quelle teinte ; les brins sont dessinés.
// Le quartier est découpé en carreaux : on sème ceux dont on s'approche, on reprend ceux dont on s'éloigne.
import * as T from "./lib/three.module.js";
import {U, BRUIT} from './matieres.js';
import {vent} from './arbres.js';

const CARREAU = 5;
const hasard = (x, y) => {
  let s = (Math.imul(x + 4001, 374761393) ^ Math.imul(y + 9001, 668265263)) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
};
/** une touffe : n brins qui partent du même pied, chacun fait d'une ou deux facettes et d'une pointe */
function touffe(n, fin) {
  const al = hasard(n, 7),
    p = [],
    t = [],
    ix = [];
  for (let i = 0; i < n; i++) {
    const a = al() * 6.283,
      r = al() * (fin ? 0.085 : 0.12),
      x = Math.cos(a) * r,
      y = Math.sin(a) * r,
      b = al() * 6.283,
      l = fin ? 0.0042 + al() * 0.0032 : 0.014 + al() * 0.008,
      H = 0.55 + al() * 0.45,
      k = 0.012 + al() * 0.05, // penché vers l'extérieur
      cx = Math.cos(b) * l,
      cy = Math.sin(b) * l,
      px = -Math.sin(b) * k,
      py = Math.cos(b) * k,
      j = p.length / 3;
    p.push(x - cx, y - cy, 0, x + cx, y + cy, 0);
    t.push(0, 0);
    if (fin) {
      p.push(x + px * 0.35 - cx * 0.8, y + py * 0.35 - cy * 0.8, H * 0.55, x + px * 0.35 + cx * 0.8, y + py * 0.35 + cy * 0.8, H * 0.55, x + px, y + py, H);
      t.push(0.55, 0.55, 1);
      ix.push(j, j + 1, j + 3, j, j + 3, j + 2, j + 2, j + 3, j + 4);
    } else {
      p.push(x + px, y + py, H);
      t.push(1);
      ix.push(j, j + 1, j + 2);
    }
  }
  return {p: new T.Float32BufferAttribute(p, 3), t: new T.Float32BufferAttribute(t, 1), ix};
}
function matiere(R) {
  const m = new T.MeshLambertMaterial({side: T.DoubleSide});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {uV: vent, uSol: U.soleil, uNuit: U.nuit, uR: {value: R}});
    s.vertexShader =
      'attribute float aT;attribute vec4 iP,iC;uniform float uV,uR,uNuit;uniform vec3 uSol;varying vec3 vK,vE;\n' +
      s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,0.,1.);').replace(
        '#include <begin_vertex>',
        `vec3 transformed;{
   vec3 w=iP.xyz-cameraPosition;float d=length(w),H=iP.w*(1.-smoothstep(uR*.66,uR*.97,d)),a=iC.w*6.2832,ca=cos(a),sa=sin(a),gros=1.+d*.075;
   vec2 l=vec2(ca*position.x-sa*position.y,sa*position.x+ca*position.y)*gros;
   float ve=sin(uV*1.6+iP.x*.6+iP.y*.8)*.5+sin(uV*3.1+iP.x*2.1)*.25;l+=vec2(ve,ve*.4)*H*.22*aT*aT;
   transformed=H<.012?vec3(0.,0.,-90.):iP.xyz+vec3(l,position.z*H);
   vK=iC.rgb*iC.rgb*mix(.42,1.32,aT);vK=mix(vK,vK*vec3(1.30,1.10,.70),step(.84,fract(iC.w*17.))*aT);
   vE=vK*vec3(1.1,1.1,.6)*pow(max(dot(w/max(d,.01),uSol),0.),3.)*aT*(1.-uNuit)*.6;}`,
      );
    s.fragmentShader =
      'varying vec3 vK,vE;\n' +
      s.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb=vK;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(0.,0.,1.,0.)).xyz);vec3 nonPerturbedNormal=normal;float faceDirection=1.;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vE;');
  };
  m.customProgramCacheKey = () => 'herbe';
  return m;
}
/** pousse(x, y) : part d'herbe, de 0 à 1 ; teinte(x, y) : couleur sRVB ; haut(x, y) : altitude du sol */
export class Pelouse {
  constructor({pousse, teinte, haut, leger}) {
    Object.assign(this, {pousse, teinte, haut});
    this.R = leger ? 17 : 27;
    this.densite = leger ? 30 : 46; // touffes par m², sous les pas
    this.pres = leger ? 6 : 9; // au-delà, des touffes plus simples et moins nombreuses
    this.groupe = new T.Group();
    this.fine = touffe(leger ? 7 : 9, true);
    this.simple = touffe(4, false);
    this.m = matiere(this.R);
    this.vus = new Map();
    this.libres = [];
    this.part = 1;
  }
  /** moins de touffes, si l'appareil peine */
  allege(v) {
    this.part = v;
    for (const c of this.vus.values()) this.compte(c);
  }
  compte(c) {
    c.g[0].instanceCount = Math.ceil(c.k * this.part);
    c.g[1].instanceCount = Math.ceil(c.k * this.part * 0.55);
  }
  carreau() {
    if (this.libres.length) return this.libres.pop();
    const n = Math.ceil(CARREAU * CARREAU * this.densite),
      P = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4),
      C = new T.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true),
      g = [this.fine, this.simple].map(f => {
        const q = new T.InstancedBufferGeometry();
        q.setAttribute('position', f.p);
        q.setAttribute('aT', f.t);
        q.setAttribute('iP', P);
        q.setAttribute('iC', C);
        q.setIndex(f.ix);
        q.boundingSphere = new T.Sphere();
        return q;
      }),
      o = new T.Mesh(g[0], this.m);
    o.receiveShadow = true;
    o.matrixAutoUpdate = false;
    this.groupe.add(o);
    return {o, g, P, C, n};
  }
  seme(i, j) {
    const c = this.carreau(),
      al = hasard(i, j),
      {P, C} = c;
    let k = 0,
      z0 = 1e9,
      z1 = -1e9;
    for (let e = 0; e < c.n; e++) {
      const x = (i + al()) * CARREAU,
        y = (j + al()) * CARREAU,
        s = al(),
        q = al(),
        a = this.pousse(x, y) * (0.72 + 0.56 * s);
      if (a < 0.4) continue;
      const z = this.haut(x, y),
        [r, v, b] = this.teinte(x, y),
        f = Math.min(1, (a - 0.4) * 2.4),
        u = 0.84 + 0.32 * q;
      P.array.set([x, y, z, (0.05 + 0.075 * s * s + 0.05 * q) * f], k * 4);
      C.array.set([Math.min(255, r * u), Math.min(255, v * u), Math.min(255, b * u), s * 255], k * 4);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
      k++;
    }
    c.k = k;
    c.o.visible = k > 0;
    if (k) {
      P.needsUpdate = C.needsUpdate = true;
      this.compte(c);
      for (const g of c.g) {
        g.boundingSphere.set(new T.Vector3((i + 0.5) * CARREAU, (j + 0.5) * CARREAU, (z0 + z1) / 2), CARREAU * 0.75 + (z1 - z0) / 2);
      }
    }
    return c;
  }
  /** autour de (x, y) ; quelques carreaux par image, pour ne pas ralentir la marche */
  suit(x, y, visible, tout = false) {
    this.groupe.visible = visible;
    if (!visible) return false;
    const r = Math.ceil(this.R / CARREAU),
      ci = Math.floor(x / CARREAU),
      cj = Math.floor(y / CARREAU),
      dist = (i, j) => Math.hypot(Math.max(0, Math.abs((i + 0.5) * CARREAU - x) - CARREAU / 2), Math.max(0, Math.abs((j + 0.5) * CARREAU - y) - CARREAU / 2)),
      manque = [];
    for (const [k, c] of this.vus)
      if (dist(c.i, c.j) > this.R + CARREAU) {
        c.o.visible = false;
        this.libres.push(c);
        this.vus.delete(k);
      }
    for (let j = cj - r; j <= cj + r; j++)
      for (let i = ci - r; i <= ci + r; i++) {
        const d = dist(i, j);
        if (d > this.R) continue;
        const c = this.vus.get(i + ',' + j);
        if (!c) manque.push([d, i, j]);
        else c.o.geometry = c.g[d < this.pres ? 0 : 1];
      }
    manque.sort((a, b) => a[0] - b[0]);
    for (const [d, i, j] of tout ? manque : manque.slice(0, 3)) {
      const c = this.seme(i, j);
      Object.assign(c, {i, j});
      c.o.geometry = c.g[d < this.pres ? 0 : 1];
      this.vus.set(i + ',' + j, c);
    }
    return !tout && manque.length > 3;
  }
}
