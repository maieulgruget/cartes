/* Lecture du format miniSEED, celui des sismomètres : blocs de quelques centaines d'octets, échantillons compressés par différences (Steim 1 et 2).
   lireMseed(tampon) → [{ id: 'FR.CALF', voie, debut (ms), pas (ms), x: Int32Array }], un élément par bloc, dans l'ordre reçu. */
const mots = (v, o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(o + i)); return s.trim(); };

function steim(v, o, fin, n, type) {
  const x = new Int32Array(n); let k = 0, x0 = 0, i0 = true;
  const D = []; // différences
  for (let f = o; f + 64 <= fin && D.length < n; f += 64) {
    const c = v.getUint32(f);
    for (let w = 1; w < 16 && D.length < n; w++) {
      if (i0 && w === 1) { x0 = v.getInt32(f + 4); continue; } if (i0 && w === 2) { i0 = false; continue; } // premier et dernier échantillon
      const a = c >>> (30 - 2 * w) & 3, p = f + 4 * w; if (!a) continue;
      if (a === 1) { for (let i = 0; i < 4; i++) D.push(v.getInt8(p + i)); continue; }
      if (type === 10) { if (a === 2) D.push(v.getInt16(p), v.getInt16(p + 2)); else D.push(v.getInt32(p)); continue; }
      const m = v.getInt32(p), q = m >>> 30, [nb, bits] = a === 2 ? [[0, 0], [1, 30], [2, 15], [3, 10]][q] : [[5, 6], [6, 5], [7, 4], [0, 0]][q];
      for (let i = nb - 1; i >= 0; i--) D.push(m << (32 - bits * (i + 1)) >> (32 - bits));
    }
  }
  if (D.length < n) return null; x[0] = x0; for (k = 1; k < n; k++) x[k] = x[k - 1] + D[k]; return x;
}

export function lireMseed(tampon) {
  const v = new DataView(tampon), R = []; let o = 0;
  while (o + 64 <= v.byteLength) {
    const n = v.getUint16(o + 30), f = v.getInt16(o + 32), m = v.getInt16(o + 34), an = v.getUint16(o + 20); if (an < 1960 || an > 2100) break; // bloc illisible : on s'arrête là
    const hz = (f > 0 ? f : f < 0 ? -1 / f : 0) * (m > 0 ? m : m < 0 ? -1 / m : 0); let t = Date.UTC(an, 0, v.getUint16(o + 22), v.getUint8(o + 24), v.getUint8(o + 25), v.getUint8(o + 26)) + v.getUint16(o + 28) / 10;
    if (!(v.getUint8(o + 36) & 2)) t += v.getInt32(o + 40) / 10; let long = 0, type = 0;
    for (let b = v.getUint16(o + 46), i = 0; b && i < 12; i++) { const q = v.getUint16(o + b); if (q === 1000) { type = v.getUint8(o + b + 4); long = 2 ** v.getUint8(o + b + 6); } else if (q === 1001) t += v.getInt8(o + b + 5) / 1000; b = v.getUint16(o + b + 2); }
    if (!long) break; const d = o + v.getUint16(o + 44); let x = null;
    if (n && hz && o + long <= v.byteLength) { if (type === 10 || type === 11) x = steim(v, d, o + long, n, type); else if (type === 3) x = Int32Array.from({ length: n }, (_, i) => v.getInt32(d + 4 * i)); }
    if (x) R.push({ id: mots(v, o + 18, 2) + '.' + mots(v, o + 8, 5), voie: mots(v, o + 15, 3), debut: t, pas: 1000 / hz, x }); o += long;
  }
  return R;
}
