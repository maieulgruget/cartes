/* Vérifie que le site tient debout, sans l'ouvrir : node relais/verifier.mjs (aussi lancé à chaque demande de fusion).
   - chaque script se lit, y compris ceux écrits dans les pages et les modules, dont les fichiers importés existent ;
   - chaque fichier appelé par une page (scripts, styles, icônes, aperçus) existe ;
   - chaque JSON et GeoJSON se lit ;
   - chaque carte du dépôt est sur la page d'accueil, avec son aperçu, et chaque lien de l'accueil mène à une carte. */
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { Script } from 'node:vm';

const erreurs = [], dire = (f, m) => erreurs.push(`${f} : ${m}`);
const fichiers = []; (function lister(d) { for (const n of readdirSync(d)) { if (n === '.git' || n === 'node_modules') continue; const p = join(d, n); if (statSync(p).isDirectory()) lister(p); else fichiers.push(p); } })('.');
const lire = f => readFileSync(f, 'utf8');
const script = (f, code, ligne) => { try { new Script(code, { filename: f, lineOffset: ligne }); } catch (e) { dire(f, `${e.message} (${(e.stack || '').split('\n')[0]})`); } };

// Un module (import, export) ne se lit pas comme un script : node le contrôle depuis une copie en .mjs, sans l'exécuter.
const estModule = code => /^(?:import|export)\b/m.test(code), tampon = mkdtempSync(join(tmpdir(), 'verifier-')); process.on('exit', () => rmSync(tampon, { recursive: true, force: true }));
function module(f, code) {
  const c = join(tampon, 'm.mjs'); writeFileSync(c, code); const r = spawnSync(process.execPath, ['--check', c], { encoding: 'utf8' });
  if (r.status) dire(f, `${(r.stderr.match(/^\w*Error: .*$/m) || ['module illisible'])[0]} (ligne ${(r.stderr.match(/m\.mjs:(\d+)/) || [, '?'])[1]})`);
  for (const m of code.matchAll(/^(?:import|export)\b[^'"\n]*?from\s*['"](\.[^'"]+)['"]/gm)) if (!existsSync(join(dirname(f), m[1]))) dire(f, `fichier absent : ${m[1]}`);
}

for (const f of fichiers) {
  const ext = extname(f);
  if (ext === '.js' && !f.includes('/lib/')) { const code = lire(f); estModule(code) ? module(f, code) : script(f, code, 0); }
  if (['.json', '.geojson', '.webmanifest'].includes(ext)) { try { JSON.parse(lire(f)); } catch (e) { dire(f, e.message); } }
  if (ext !== '.html') continue;
  const h = lire(f);
  for (const m of h.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) script(f, m[1], h.slice(0, m.index).split('\n').length - 1);
  const balises = h.replace(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g, '');
  for (const m of balises.matchAll(/<(?:script|link|img|a)\b[^>]*?\b(?:src|href)="([^"#?]+)/g)) {
    if (/^(https?:|\/\/|data:|mailto:|tel:)/.test(m[1])) continue;
    const c = join(dirname(f), decodeURIComponent(m[1])); if (!existsSync(c)) dire(f, `fichier absent : ${m[1]}`);
  }
}
// Une carte en plusieurs langues (…/textes.js, window.TEXTES) a les mêmes clés dans chacune.
for (const f of fichiers.filter(f => f.endsWith('/textes.js'))) {
  const boite = { window: {} }; try { new Script(lire(f)).runInNewContext(boite); } catch (e) { dire(f, e.message); continue; }
  const cles = (o, p = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? cles(v, p + k + '.') : [p + k + (Array.isArray(v) ? `[${v.length}]` : '')]), T = boite.window.TEXTES || {}, ref = cles(T.fr || {});
  for (const l of Object.keys(T)) { const c = cles(T[l]); for (const k of ref) if (!c.includes(k)) dire(f, `« ${k} » manque en ${l}`); for (const k of c) if (!ref.includes(k)) dire(f, `« ${k} » n'existe qu'en ${l}`); }
}
const accueil = lire('index.html'), liens = [...accueil.matchAll(/<a class="carte" href="([^"\/]+)\/"><img src="([^"]+)"/g)].map(m => m[1]);
// Une page qui ne fait que renvoyer vers une autre carte (montgirod/ vers tarentaise/) n'a pas à figurer sur l'accueil.
const cartes = readdirSync('.').filter(d => existsSync(join(d, 'index.html')) && statSync(d).isDirectory() && !lire(join(d, 'index.html')).includes('<script>location.replace('));
for (const c of cartes) if (!liens.includes(c)) dire('index.html', `la carte ${c}/ n'y figure pas`);
for (const l of liens) if (!cartes.includes(l)) dire('index.html', `${l}/ n'est pas une carte`);

if (erreurs.length) { console.error(erreurs.join('\n')); process.exit(1); }
console.log(`${cartes.length} cartes, ${fichiers.length} fichiers : rien à signaler.`);
