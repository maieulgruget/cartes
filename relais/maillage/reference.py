"""Prépare capitou.npz, ce que le relevé doit savoir du modèle : murs, toits, relief, emprises et mobilier déjà posé.

  python3 relais/maillage/reference.py DOSSIER     DOSSIER : celui de relais/capitou/faire.py (données déjà calculées)

À refaire seulement si les bâtiments du modèle changent."""
import gzip, json, os, pickle, sys, numpy as np

ICI = os.path.dirname(os.path.abspath(__file__))


def scene(d):
    J = json.load(open(os.path.join(d, 'scene.json'), encoding='utf-8')); B = open(os.path.join(d, 'scene.bin'), 'rb').read(); B = gzip.decompress(B) if B[:2] == b'\x1f\x8b' else B
    def lit(n): q = J['index'][n]; a = np.frombuffer(B, q['t'], q['n'], q['o']); return a.reshape(-1, q['c']) if q.get('c', 1) > 1 else a
    return J, lit


if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    D = os.path.join(sys.argv[1], 'data'); S = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ICI, '..', '..', 'capitou', 'donnees'); BAT = pickle.load(open(os.path.join(D, 'bati_3d.pkl'), 'rb')); r = lambda v, n=2: [round(float(x), n) for x in v]; W = []
    for ib, b in enumerate(BAT):
        for im, w in enumerate(b['murs']):
            if w['libre'] and w['L'] > .6: W.append(dict(n=f'{ib}.{im}', a=r(w['a'], 3), c=r(w['c'], 3), t=r(w['t'], 3), h=r(w['haut']), b=r(w['bas']), s=round(float(w['zsol']), 2)))
    E = [[r(p) for p in np.array(b['pol'].exterior.coords)[:-1]] for b in BAT]; J, lit = scene(S); q = lambda n: np.diff(np.round((np.load(os.path.join(D, n + '.npy')).clip(-10, 640) + 10) * 50).astype('i4'), axis=1, prepend=0)
    p, i, b, c = lit('t_p'), lit('t_i').astype('i8'), lit('t_b'), lit('t_c')[:, :3]; u, inv = np.unique(np.concatenate([p, b[:, None].astype('i4')], 1), axis=0, return_inverse=True); inv = np.asarray(inv).reshape(-1); tr = inv[i].astype('i4'); tr = tr[(tr[:, 0] != tr[:, 1]) & (tr[:, 1] != tr[:, 2]) & (tr[:, 0] != tr[:, 2])]; tr = tr[np.lexsort(tr.T[::-1])]
    co = np.array([c[b == k].mean(0) if (b == k).any() else (180, 110, 80) for k in range(len(BAT))]).round().astype('u1'); M = [dict(t=o['t'], x=o['x'], y=o['y']) for o in J['mobilier'] if o['t'] != 'arbre']; A = [dict(x=o['x'], y=o['y'], h=o.get('h', 5), r=o.get('r', 2)) for o in J['mobilier'] if o['t'] == 'arbre']
    FA = json.load(open(os.path.join(S, 'facades.json'), encoding='utf-8')); hx = lambda h: [int(h[k:k + 2], 16) for k in (0, 2, 4)]; enduit = r(np.median([hx(FA['pal'][q[8]]) for q in FA['murs'] if q[1]], 0))     # enduit courant du quartier, d'après les façades déjà lues
    f = os.path.join(ICI, 'capitou.npz'); np.savez_compressed(f, meta=json.dumps(dict(nom='Le Capitou, Mandelieu-la-Napoule', modele=J['modele'], origine=[1018259.75, 6280820.25], coin=[-240., 240.], pas=.5, murs=W, emprises=E, mobilier=M, arbres=A, enduit=enduit), separators=(',', ':')), mnt=q('mnt'), mns=q('mns'), toit_p=u[:, :3].astype('i2'), toit_b=u[:, 3].astype('u2'), toit_i=np.diff(tr, axis=0, prepend=0), toit_c=co)
    print(len(W), 'murs,', len(u), 'sommets et', len(tr), 'triangles de toit,', len(M), 'objets,', round(os.path.getsize(f) / 1e6, 2), 'Mo')
