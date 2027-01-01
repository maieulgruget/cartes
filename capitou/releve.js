// Relevé tiré d'un maillage (relais/maillage) : un fichier choisi sur l'appareil, lu ici, jamais envoyé.
// Ses façades remplacent celles que la maquette invente ; celles déjà relevées à la main restent. Ses objets s'ajoutent au mobilier.
const cm = v => Math.round(v * 100);
const MENUISERIE = {n: 'e9e8e3', q: 'e9e8e3', W: '4a4a48'}; // le vitrage n'a pas de couleur propre : on garde un cadre courant
const CACHES = ['voiture', 'deux_roues']; // ce qui bouge ne fait pas partie du lieu

export function verifie(R, modele) {
  if (!R || !String(R.format).startsWith('releve-maillage') || !Array.isArray(R.murs)) throw new Error('Ce fichier n’est pas un relevé.');
  if (R.lieu != 'capitou') throw new Error('Ce relevé est celui d’un autre lieu.');
  // les façades du relevé se rangent sur les murs qui ont servi à le faire : si les murs ont bougé, il faut le refaire
  if (R.modele != modele)
    throw new Error(
      'Ce relevé a été fait avec une autre version de la maquette, dont les murs ont bougé depuis. Relancer le script avec le dossier relais/maillage à jour.',
    );
  return R;
}
/** facades.json de la maquette, où les murs du relevé prennent la place des façades inventées */
export function fusionne(F, R) {
  const pal = [...F.pal],
    ip = new Map(pal.map((h, i) => [h, i])),
    p = h => {
      if (!ip.has(h)) ip.set(h, pal.push(h) - 1);
      return ip.get(h);
    };
  const murs = [...F.murs],
    pris = [];
  let n = 0;
  for (const w of R.murs) {
    const ib = +w.n.split('.')[0],
      i = murs.findIndex(q => q[0] == ib && Math.hypot(q[2] - w.a[0], q[3] - w.a[1]) < 0.06),
      E = [];
    if (i >= 0 && murs[i][1]) continue; // relevée à la main sur les photos de rue : plus sûre
    pris.push(w);
    for (const e of w.e) {
      if (!e.ok) continue;
      n++;
      E.push([e.t, cm(e.x), cm(e.z), cm(e.l), cm(e.h), p(MENUISERIE[e.t] || e.c), 'of'.includes(e.t) ? 'p' : '', -1, -1]);
    }
    const m = [ib, 1, w.a[0], w.a[1], w.u[0], w.u[1], w.s, w.L, p(w.q), E];
    if (i < 0) murs.push(m);
    else murs[i] = murs[i][10] ? [...m, 1] : m; // le mur garde sa photo de rue
  }
  return {F: {pal, murs}, pris, elements: n};
}
/** sur les murs pris au relevé : teinte de l'enduit, et marque « lu » ; renvoie de quoi revenir en arrière */
export function repeint(mailles, pris) {
  const par = new Map(),
    avant = [];
  for (const w of pris) {
    const ib = +w.n.split('.')[0];
    if (!par.has(ib)) par.set(ib, []);
    par.get(ib).push(w);
  }
  for (const m of mailles) {
    const b = m.userData.b,
      P = m.geometry.attributes.position.array,
      c = m.geometry.attributes.aC,
      l = m.geometry.attributes.aU.array, // place le long du mur, en cm
      A = m.geometry.attributes.aA; // longueur du mur, en décimètres
    if (!b) continue;
    avant.push([m, c, c.array.slice(), A, A.array.slice()]);
    m.userData.maille = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) {
      const L = par.get(b[i]);
      if (!L) continue;
      const x = P[i * 3] / 100,
        y = P[i * 3 + 1] / 100;
      for (const w of L) {
        const dx = x - w.a[0],
          dy = y - w.a[1],
          t = dx * w.u[0] + dy * w.u[1];
        // à un angle, deux murs partagent le même point : la place le long du mur dit auquel il appartient
        if (Math.abs(l[i * 2] / 100 - t) > 0.08 || Math.abs(A.array[i * A.itemSize] / 10 - w.L) > 0.12 || Math.abs(dx * w.u[1] - dy * w.u[0]) > 0.06) continue;
        for (let k = 0; k < 3; k++) c.array[i * c.itemSize + k] = parseInt(w.q.slice(k * 2, k * 2 + 2), 16);
        if (A.array[i * A.itemSize + 3] < 40) A.array[i * A.itemSize + 3] += 40;
        m.userData.maille[i] = 1;
        break;
      }
    }
    c.needsUpdate = A.needsUpdate = true;
  }
  return () => {
    for (const [m, c, a, A, b] of avant) {
      c.array.set(a);
      A.array.set(b);
      c.needsUpdate = A.needsUpdate = true;
      delete m.userData.maille;
    }
  };
}
/** volumes retenus, prêts pour mobilier.js */
export const objets = R =>
  (R.objets || [])
    .filter(o => o.ok && !o.deja && !CACHES.includes(o.g))
    .map(o => ({t: 'volume', g: o.g, x: o.x, y: o.y, z: o.z, a: 90 - o.a, l: o.l, w: o.w, h: o.h, c: '#' + o.c, src: 'maillage, relevé ouvert sur cet appareil'}));
