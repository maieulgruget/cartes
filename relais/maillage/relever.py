"""Relève les façades et le mobilier dans un maillage photogrammétrique, et en tire un modèle 3D léger.

  python relever.py FICHIER                       SLPK, OBJ, PLY, GLB, LAS ou LAZ ; tout est écrit dans un dossier « releve_… » à côté du fichier
  python relever.py FICHIER --sortie DOSSIER
  python relever.py --depuis releve_corrige.json  réécrit le modèle 3D, le texte et le tableau après correction dans controle.html

Réglages utiles : --epsg 2154 (coordonnées du fichier, si elles ne sont pas lues), --decalage X Y Z (à ajouter aux coordonnées d'un OBJ local),
--murs 3.3,4.2 (quelques murs seulement), --sans-mobilier.

Tout se passe sur cet ordinateur : aucun fichier n'est envoyé, aucune connexion n'est ouverte. Méthode et limites : LISEZMOI.md."""
import argparse, base64, datetime, json, os, sys, time

ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI)
try: import numpy as np, cv2, scipy  # noqa: F401
except ImportError as e: sys.exit(f"Il manque le module {e.name}. À lancer une fois :\n  python -m pip install numpy scipy opencv-python-headless onnxruntime pyproj")
import sorties


def dit(*a, **k): print(*a, **{'flush': True, **k})


def reference():
    Z = np.load(os.path.join(ICI, 'capitou.npz'), allow_pickle=False); m = json.loads(str(Z['meta'])); d = {k: Z[k] for k in Z.files if k != 'meta'}
    for n in ('mnt', 'mns'): d[n] = (np.cumsum(d[n].astype('i4'), 1) / 50. - 10).astype('f4')
    for w in m['murs']: a, c = np.array(w['a']), np.array(w['c']); L = float(np.hypot(*(c - a))); w['L'] = L; w['u'] = (c - a) / L
    return m, d


def relief(Z, m):
    x0, y1 = m['coin']; p = m['pas']
    return lambda x, y: cv2.remap(Z, np.asarray((np.asarray(x) - x0) / p - .5, 'f4'), np.asarray((y1 - np.asarray(y)) / p - .5, 'f4'), 1, borderMode=1)


def mur(w): return dict(nom=w['n'], a=np.array(w['a']), u=w['u'], n=np.array([w['u'][1], -w['u'][0]]), L=w['L'], zsol=w['s'], haut=np.array(w['h']), bas=np.array(w['b']), t=np.array(w['t']))


def place(M, m, d):
    """met le maillage à sa place : relief d'abord, plans des façades ensuite"""
    import calage, murs
    x0, y1 = m['coin']; e = np.concatenate([np.array(p) for p in m['emprises']]); lo, hi = np.maximum(M.lo.min(0)[:2] - 6, e.min(0)), np.minimum(M.hi.max(0)[:2] + 6, e.max(0))
    if (hi - lo < 15).any(): sys.exit(f"Ce maillage n'est pas sur {m['nom']} : son emprise ne touche pas le modèle.\nUn OBJ écrit en coordonnées locales demande --decalage X Y Z ; un fichier sans système de coordonnées, --epsg.")
    c, i = calage.cale(M, d['mns'], x0, y1, m['pas'], (*lo, *hi))
    if c is None: sys.exit("Trop peu de surface commune entre le maillage et le modèle.")
    M.cale(c); M.sens = -1 if i['inverse'] else 1; A, B = [], []
    for w in m['murs']:
        q = w['a'][0] + w['u'][0] * w['L'] / 2, w['a'][1] + w['u'][1] * w['L'] / 2
        if w['L'] < 3 or len(A) > 160 or not len(M.dans([q[0] - .5, q[1] - .5, w['s'] + 1], [q[0] + .5, q[1] + .5, w['s'] + 3])): continue
        v = mur(w); o = murs.nu(M, v)
        if o and o[2] > .5 and abs(o[0]) < 1.: A.append(v['n']); B.append(o[0])
    if len(A) > 12:                                    # le décalage commun à toutes les façades ; ce qui reste est propre à chaque bâtiment
        A, B = np.array(A), np.array(B); x = np.zeros(2)
        for _ in range(12): p = 1 / (1 + ((B - A @ x) / .12) ** 2); x = np.linalg.solve((A * p[:, None]).T @ A + np.eye(2) * .5, (A * p[:, None]).T @ B)
        if np.hypot(*x) < .6: c = c - np.array([*x, 0.]); M.cale(c)
    return c, i, len(A)


def retient(m, M, choix, N, t0):
    import murs as U, lecture
    R, I = [], {}; L = [w for w in m['murs'] if (not choix or w['n'] in choix) and w['L'] > .8]
    proche = lambda w: len(M.dans([min(w['a'][0], w['c'][0]) - .5, min(w['a'][1], w['c'][1]) - .5, w['s']], [max(w['a'][0], w['c'][0]) + .5, max(w['a'][1], w['c'][1]) + .5, w['s'] + 4])) > 0
    L = [w for w in L if proche(w)]; dit(f'Façades : {len(L)} murs à regarder'); t = time.time()
    for k, w in enumerate(L):
        r = U.releve(M, mur(w))
        if r is not None and r['couverture'] >= .45:
            q = lecture.elements(r, N); f = .025 if w['L'] < 14 else .04; V = r['dans'] & (r['vu'] | r['devant']); im = np.where(V[..., None], np.where(r['devant'][..., None], r['avant'], r['couleur']), 236).clip(0, 255).astype('u1'); H, W = V.shape; e = U.PAS / f; im = cv2.resize(im, (max(8, round(W * e)), max(8, round(H * e))), interpolation=cv2.INTER_AREA); I[w['n']] = base64.b64encode(cv2.imencode('.jpg', im[:, :, ::-1], [1, 76])[1].tobytes()).decode()
            R.append(dict(n=w['n'], a=[round(float(v), 3) for v in w['a']], u=[round(float(v), 5) for v in w['u']], s=w['s'], L=round(W * U.PAS, 3), top=round(float(r['top']), 3), bas=round(H * U.PAS - float(r['top']), 3), couv=round(r['couverture'], 2), lu=q)); q.update(az=float(np.degrees(np.arctan2(w['u'][1], -w['u'][0]))), aire=float((V.sum() * U.PAS ** 2)))
        if k % 10 == 9 or k == len(L) - 1: f = (time.time() - t) / (k + 1) * (len(L) - k - 1); dit(f"\r  {k + 1} sur {len(L)}, {len(R)} façades lues, encore {f / 60:.0f} min   ", end='')
    if M.gris > 3 * M.teint: dit('\n  Attention : textures absentes ou illisibles (KTX2 par exemple). Sans couleurs, seuls les balcons, les stores et le mobilier peuvent être relevés.')
    lecture.balance([w['lu'] for w in R], m['enduit'])
    for w in R: q = w.pop('lu'); w['q'] = q['enduit']; w['e'] = [dict(t=e['t'], x=e['x'], z=e['z'], l=e['l'], h=e['h'], c=e['coul'], n=e['note'], r=e['creux'], ok=e['sur']) for e in q['elements']]
    dit(''); return R, I, len(L)


def mobilier(m, d, M):
    import objets
    lo, hi = M.lo.min(0)[:2] + M.d[:2], M.hi.max(0)[:2] + M.d[:2]; e = np.concatenate([np.array(p) for p in m['emprises']]); z = (*np.floor(np.maximum(lo, np.maximum(e.min(0), -160))), *np.ceil(np.minimum(hi, np.minimum(e.max(0), 160)))); dit(f'Mobilier : zone de {z[2] - z[0]:.0f} m sur {z[3] - z[1]:.0f} m')
    K = objets.carte(M, relief(d['mnt'], m), m['emprises'], z, dit); O = objets.trouve(K, m['mobilier']); S = []
    for o in O:
        if o['genre'] == 'poteau' and any(np.hypot(o['x'] - a['x'], o['y'] - a['y']) < 1.2 for a in m['arbres']): continue            # tronc d'un arbre déjà connu
        S.append(dict(g=o['genre'], x=round(o['x'], 2), y=round(o['y'], 2), z=round(o['z'], 2), l=round(o['l'], 2), w=round(o['w'], 2), h=round(o['h'], 2), a=round(o['angle']), c=o['coul'], n=o['note'], deja=o['maquette'], ok=bool(o['note'] >= .5 and not o['maquette'])))
    v = K['vue']; v[~np.isfinite(K['haut'])] = (231, 226, 214); f = max(1, int(np.ceil(max(v.shape[:2]) / 3600))); q = cv2.resize(v, (v.shape[1] // f, v.shape[0] // f), interpolation=cv2.INTER_AREA); return sorted(S, key=lambda o: (bool(o['deja']), o['ok'], -o['l'])), dict(x0=float(z[0]), y1=float(z[3]), l=float(z[2] - z[0]), h=float(z[3] - z[1]), image=base64.b64encode(cv2.imencode('.jpg', q[:, :, ::-1], [1, 78])[1].tobytes()).decode())


def ecrit(D, R, m, d):
    o = lambda n, b: open(os.path.join(D, n), 'wb').write(b if isinstance(b, bytes) else b.encode('utf-8'))
    o('releve.json' if not R.get('corrige') else 'releve_corrige.json', json.dumps(R, ensure_ascii=False, separators=(',', ':'))); o('facades.txt', sorties.texte(R)); o('modele.glb', sorties.glb(R, d, m, relief(d['mnt'], m)))
    if R['objets']: o('mobilier.csv', sorties.tableau(R, m['origine']))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, usage=argparse.SUPPRESS); p.add_argument('fichier', nargs='?'); p.add_argument('--sortie'); p.add_argument('--epsg', type=int); p.add_argument('--decalage', type=float, nargs=3); p.add_argument('--murs'); p.add_argument('--sans-mobilier', action='store_true'); p.add_argument('--depuis'); a = p.parse_args(); m, d = reference()
    if a.depuis:
        R = json.load(open(a.depuis, encoding='utf-8')); R['corrige'] = True; D = a.sortie or os.path.dirname(os.path.abspath(a.depuis)); os.makedirs(D, exist_ok=True); ecrit(D, R, m, d); dit(f'Modèle, texte et tableau réécrits dans {D}'); return
    f = a.fichier or input('Fichier du maillage (le glisser dans cette fenêtre, puis Entrée) : '); f = f.strip().strip('"\'')
    if not os.path.exists(f): sys.exit(f'Fichier introuvable : {f}')
    import maillage, lecture
    t0 = time.time(); N = lecture.Reseau(); M = maillage.ouvre(f, m['origine'], a.epsg, a.decalage, dit); c, i, np_ = place(M, m, d); dit(f"Calage sur le LiDAR : {c[0]:+.2f} m vers l'est, {c[1]:+.2f} m vers le nord, {c[2]:+.2f} m en altitude ; écart médian {100 * i['median']:.0f} cm")
    if i['bon'] < .35: dit('  Attention : le maillage ressemble peu au relief de référence. Vérifier son système de coordonnées avant de se fier à la suite.')
    F, I, vus = retient(m, M, set(a.murs.split(',')) if a.murs else None, N, t0); O, plan = ([], None) if a.sans_mobilier or a.murs else mobilier(m, d, M)
    if not F and not O: sys.exit('Aucune façade lisible dans ce maillage.')
    nb = sum(len(w['e']) for w in F); ns = sum(e['ok'] for w in F for e in w['e']); R = dict(format='releve-maillage 1', lieu='capitou', modele=m['modele'], fichier=os.path.basename(f), fait_le=datetime.date.today().isoformat(), decalage=[round(float(v), 3) for v in c], murs=F, objets=O, bilan=[
        f"Maillage décalé de {c[0]:+.2f} m vers l'est, {c[1]:+.2f} m vers le nord et {c[2]:+.2f} m en altitude pour coïncider avec le LiDAR HD. Écart médian de hauteur ensuite : {100 * i['median']:.0f} cm.",
        f"{len(F)} façades lues sur {vus} regardées ; les autres sont cachées, ou trop peu couvertes par le maillage.",
        f"{nb} éléments proposés, dont {ns} jugés sûrs. Essayé sur des photos de rue de murs jamais vus, le lecteur trouvait environ deux ouvertures sur trois, et une sur cinq était fausse.",
        "Le type (volets, fenêtre, porte…) se trompe plus souvent que la position : environ trois fois sur dix dans le même essai.",
        f"{len(O)} volumes trouvés au sol. Leur nom vient de leur taille seulement.", "Rien de tout cela n'a été mesuré sur place.",
        "Ensuite : corriger, enregistrer, puis ouvrir releve_corrige.json dans la maquette (maieulgruget.github.io/cartes/capitou, « Afficher », « Ouvrir un relevé »). Le fichier reste sur l'appareil.",
        "Pour refaire le modèle 3D, le texte et le tableau après correction : python relever.py --depuis releve_corrige.json"])
    D = a.sortie or os.path.join(os.path.dirname(os.path.abspath(f)), 'releve_' + os.path.splitext(os.path.basename(f))[0]); os.makedirs(D, exist_ok=True); ecrit(D, R, m, d); open(os.path.join(D, 'controle.html'), 'w', encoding='utf-8').write(sorties.controle(R, I, plan, m))
    dit(f'\nTerminé en {(time.time() - t0) / 60:.0f} min : {len(F)} façades, {ns} éléments sûrs, {nb - ns} à vérifier, {len(O)} volumes au sol.\nOuvrir pour contrôler : {os.path.join(D, "controle.html")}')


if __name__ == '__main__': main()
