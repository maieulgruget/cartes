// Vue d'ensemble : un doigt tourne autour du quartier, deux doigts zooment et déplacent. Deux touches rapprochent, d'un seul pouce.
// Le point du sol pincé, ou sous la souris, reste en place. En zoomant jusqu'en bas, on descend dans la rue.
import * as T from "./lib/three.module.js";

const BAS = 17, // à cette distance du sol, on descend à pied
  HAUT = 620,
  BORD = 205,
  RAD = Math.PI / 180;
const entre = (v, a, b) => Math.max(a, Math.min(b, v));
/** plus on est bas, plus on regarde vers le sol : l'œil reste à 13 m de haut, au-dessus des maisons */
const penteMin = d => Math.max(10 * RAD, Math.asin(Math.min(0.96, 13 / d)));

export class Survol {
  constructor(cam, el, sol, {bouge, descend, touche}) {
    Object.assign(this, {cam, el, sol, bouge, descend, touche, enabled: false, pente: 41 * RAD, dernier: null});
    this.target = new T.Vector3();
    this.b = {x: 0, y: 0, d: 140, a: 0, e: this.pente}; // où l'on va : point visé, distance, orientation, hauteur du regard (radians)
    this.s = {...this.b, z: 0}; // ce qu'on voit : suit le but en douceur
    this.doigts = new Map();
    const on = (t, f) => el.addEventListener(t, f.bind(this), {passive: false});
    on('pointerdown', this.pose);
    on('pointermove', this.glisse);
    on('pointerup', this.leve);
    on('pointercancel', this.leve);
    on('wheel', this.roue);
    on('contextmenu', e => e.preventDefault());
    on('gesturestart', e => e.preventDefault());
  }
  // ---- géométrie
  axes(q) {
    const sa = Math.sin(q.a),
      ca = Math.cos(q.a),
      se = Math.sin(q.e),
      ce = Math.cos(q.e);
    return {f: [-sa * ce, -ca * ce, -se], r: [-ca, sa, 0], h: [-sa * se, -ca * se, ce]}; // devant, droite, haut
  }
  /** point du sol vu en (x, y) de l'écran, compté depuis le point visé */
  sous(q, x, y) {
    const {f, r, h} = this.axes(q),
      t = Math.tan((this.cam.fov * RAD) / 2),
      u = ((x / innerWidth) * 2 - 1) * t * this.cam.aspect,
      v = (1 - (y / innerHeight) * 2) * t,
      d = [0, 1, 2].map(k => f[k] + r[k] * u + h[k] * v),
      l = d[2] < -0.02 ? Math.min((-f[2] * q.d) / -d[2], q.d * 5) : q.d * 5;
    return [-f[0] * q.d + d[0] * l, -f[1] * q.d + d[1] * l];
  }
  /** le point G du sol revient sous (x, y) */
  tient(G, x, y) {
    const p = this.sous(this.b, x, y);
    this.b.x = entre(G[0] - p[0], -BORD, BORD);
    this.b.y = entre(G[1] - p[1], -BORD, BORD);
  }
  vise(x, y) {
    const p = this.sous(this.b, x, y);
    return [this.b.x + p[0], this.b.y + p[1]];
  }
  /** nouvelle distance, en gardant G sous (x, y) ; tout en bas, on descend à cet endroit */
  zoome(d, G, x, y) {
    if (d < BAS) {
      this.lache();
      this.descend(entre(G[0], -BORD, BORD), entre(G[1], -BORD, BORD), this.b.a / RAD + 180);
      return;
    }
    this.b.d = entre(d, BAS, HAUT);
    this.b.e = Math.max(this.pente, penteMin(this.b.d));
    this.tient(G, x, y);
    this.bouge();
  }
  incline(e) {
    this.pente = entre(e, 10 * RAD, 86 * RAD);
    this.b.e = Math.max(this.pente, penteMin(this.b.d));
  }
  // ---- gestes
  lache() {
    this.prise = null;
  }
  saisit() {
    const D = [...this.doigts.values()],
      b = this.b;
    this.prise = null;
    if (D.length == 1) this.prise = {n: 1, x: D[0].x, y: D[0].y, a: b.a, e: b.e, G: D[0].glisse && this.vise(D[0].x, D[0].y)};
    if (D.length > 1) {
      const [p, q] = D,
        x = (p.x + q.x) / 2,
        y = (p.y + q.y) / 2;
      this.prise = {n: 2, G: this.vise(x, y), l: Math.max(30, Math.hypot(q.x - p.x, q.y - p.y)), d: b.d};
    }
  }
  pose(e) {
    this.doigts.set(e.pointerId, {x: e.clientX, y: e.clientY, glisse: e.pointerType == 'mouse' && (e.button > 0 || e.ctrlKey || e.metaKey)}); // clic droit : déplacer
    if (this.doigts.size == 1) this.tape = {x: e.clientX, y: e.clientY, t: e.timeStamp, ok: e.button == 0};
    else if (this.tape) this.tape.ok = false;
    if (!this.enabled) return;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {}
    this.saisit();
    this.bouge();
  }
  glisse(e) {
    const m = this.doigts.get(e.pointerId);
    if (!m) return;
    m.x = e.clientX;
    m.y = e.clientY;
    if (this.tape?.ok && Math.hypot(m.x - this.tape.x, m.y - this.tape.y) > 9) this.tape.ok = false;
    const g = this.prise;
    if (!this.enabled || !g) return;
    if (g.n == 1) {
      if (this.tape?.ok) return;
      if (g.G) this.tient(g.G, m.x, m.y);
      else {
        const k = (2 * Math.PI) / innerHeight;
        this.b.a = g.a + (m.x - g.x) * k;
        this.incline(g.e + (m.y - g.y) * k);
      }
    } else {
      const [p, q] = [...this.doigts.values()];
      this.zoome((g.d * g.l) / Math.max(30, Math.hypot(q.x - p.x, q.y - p.y)), g.G, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    this.bouge();
  }
  leve(e) {
    if (!this.doigts.delete(e.pointerId) || !this.enabled) return;
    const a = this.tape;
    // l'heure du geste, pas celle du calcul : un téléphone lent ne doit pas rater deux touches
    if (!this.doigts.size && a?.ok && e.type == 'pointerup' && e.timeStamp - a.t < 450) {
      const v = this.dernier;
      if (v && a.t - v.t < 330 && Math.hypot(v.x - a.x, v.y - a.y) < 40) {
        this.dernier = null;
        this.touche(null);
        this.zoome(this.b.d > 45 ? Math.max(this.b.d * 0.42, BAS + 6) : 0, this.vise(a.x, a.y), a.x, a.y);
      } else {
        this.dernier = {x: a.x, y: a.y, t: e.timeStamp};
        this.touche(a.x, a.y);
      }
    }
    if (this.enabled) this.saisit();
    this.bouge();
  }
  roue(e) {
    e.preventDefault();
    if (!this.enabled) return;
    const p = e.deltaMode == 1 ? 18 : 1;
    this.zoome(this.b.d * Math.exp(entre(e.deltaY * p, -160, 160) * (e.ctrlKey ? 0.011 : 0.0021)), this.vise(e.clientX, e.clientY), e.clientX, e.clientY);
  }
  /** au clavier : flèches, plus et moins */
  clavier(k, dt) {
    const v = this.b.d * 0.75 * dt,
      sa = Math.sin(this.b.a),
      ca = Math.cos(this.b.a),
      y = (k.has('ArrowUp') || k.has('KeyW')) - (k.has('ArrowDown') || k.has('KeyS')),
      x = (k.has('ArrowRight') || k.has('KeyD')) - (k.has('ArrowLeft') || k.has('KeyA'));
    if (!x && !y) return false;
    this.b.x = entre(this.b.x + (-sa * y - ca * x) * v, -BORD, BORD);
    this.b.y = entre(this.b.y + (-ca * y + sa * x) * v, -BORD, BORD);
    return true;
  }
  // ---- état
  /** place le but, et la vue si « net » */
  va(q, net = true) {
    Object.assign(this.b, q);
    this.b.x = entre(this.b.x, -BORD, BORD);
    this.b.y = entre(this.b.y, -BORD, BORD);
    if (q.e != null) this.pente = q.e;
    this.b.e = Math.max(this.pente, penteMin(this.b.d));
    if (net) {
      Object.assign(this.s, this.b, {z: this.sol(this.b.x, this.b.y)});
      this.target.set(this.s.x, this.s.y, this.s.z);
    }
  }
  /** position et orientation de la caméra pour la vue du moment */
  regard(P, Q) {
    const {f, r, h} = this.axes(this.s),
      d = this.s.d;
    P.set(this.s.x - f[0] * d, this.s.y - f[1] * d, this.s.z - f[2] * d);
    Q.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(...r), new T.Vector3(...h), new T.Vector3(-f[0], -f[1], -f[2])));
  }
  ouvre() {
    this.enabled = true;
    if (this.doigts.size) this.saisit(); // un geste commencé à pied continue
  }
  /** avance d'un pas de temps ; vrai tant que la vue bouge */
  update(dt) {
    const {s, b} = this,
      k = 1 - Math.exp(-dt * 13);
    let e = 0;
    for (const n of ['x', 'y', 'd', 'a', 'e']) {
      const v = b[n] - s[n];
      s[n] += v * k;
      e = Math.max(e, Math.abs(v) / (n == 'a' || n == 'e' ? 1 : b.d));
    }
    s.z += (this.sol(s.x, s.y) - s.z) * (1 - Math.exp(-dt * 7));
    this.target.set(s.x, s.y, s.z);
    this.regard(this.cam.position, this.cam.quaternion);
    return e > 4e-4;
  }
}
