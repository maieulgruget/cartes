// D'où viennent les relevés : les fichiers du dépôt (sources.json), puis ceux que la personne ajoute, gardés dans son navigateur.
import { lireExport, reunir } from './calcul.js';
const BASE = 'nuits-froides', RAYON = 'series';
const ouvrir = () => new Promise((ok, non) => { const q = indexedDB.open(BASE, 1); q.onupgradeneeded = () => q.result.createObjectStore(RAYON); q.onsuccess = () => ok(q.result); q.onerror = () => non(q.error); });
async function rayon(mode, f) { const b = await ouvrir(); try { return await new Promise((ok, non) => { const t = b.transaction(RAYON, mode), q = f(t.objectStore(RAYON)); t.oncomplete = () => ok(q?.result); t.onerror = () => non(t.error); }); } finally { b.close(); } }
async function ajoutees() { try { const [k, v] = [await rayon('readonly', s => s.getAllKeys()), await rayon('readonly', s => s.getAll())]; return Object.fromEntries(k.map((q, i) => [q, v[i]])); } catch { return {}; } }
export async function charger() {
  const lire = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r; });
  const [stations, sources] = await Promise.all(['stations.json', 'sources.json'].map(u => lire(u).then(r => r.json()))), S = {}, noms = {};
  for (const t of await Promise.all(sources.map(u => lire(u).then(r => r.text())))) { const x = lireExport(t); Object.assign(noms, x.noms); for (const k in x.series) S[k] = reunir(S[k], x.series[k]); }
  const A = await ajoutees(); for (const k in A) { S[k] = reunir(S[k], A[k].s); if (A[k].nom) noms[k] = A[k].nom; } return { stations, series: S, noms, ajouts: Object.keys(A).length };
}
/** Lit des fichiers choisis par la personne et les garde. Rend un compte rendu par fichier. */
export async function ajouter(fichiers) {
  const A = await ajoutees(), bilan = []; let garde = true;
  for (const f of fichiers) try { const x = lireExport(await f.text()); if (!x.lues) throw new Error('vide'); for (const k in x.series) A[k] = { nom: x.noms[k] || A[k]?.nom, s: reunir(A[k]?.s, x.series[k]) }; bilan.push({ nom: f.name, lues: x.lues, stations: Object.keys(x.series).length }); } catch (e) { bilan.push({ nom: f.name, erreur: e.message === 'vide' ? 'aucun relevé dedans' : "ce n'est pas un export CSV d'Infoclimat" }); }
  try { await rayon('readwrite', s => { for (const k in A) s.put(A[k], k); }); } catch { garde = false; } return { bilan, garde, series: A };
}
export const oublier = () => rayon('readwrite', s => s.clear());
