"""Lecture d'un maillage photogrammétrique : SLPK (I3S), OBJ, PLY, GLB, ou nuage de points LAS/LAZ.

Tout est rendu en mètres, dans le repère du modèle : Lambert-93 moins une origine, altitudes telles que dans le fichier.
Le maillage est vu comme une liste de blocs ; chaque bloc connaît son emprise et ne se charge que si on en a besoin.
Rien n'est envoyé nulle part."""
import gzip, io, json, os, re, struct, sys, zipfile
from collections import OrderedDict
import numpy as np, cv2


class Bloc:
    """triangles : P (n,3,3) mètres ; uv (n,3,2) et image, ou couleurs c (n,3,3). Points seuls : P (n,1,3).
    L'image est lue à part : le calage n'en a pas besoin, et c'est elle qui pèse."""
    def __init__(s, lo, hi, charge, texture=None): s.lo, s.hi, s.charge, s.texture = np.asarray(lo, float), np.asarray(hi, float), charge, texture


def projection(epsg, origine):
    """fonction qui passe des coordonnées du fichier au repère du modèle"""
    ox, oy = origine
    if epsg in (2154, None): return lambda x, y: (x - ox, y - oy)
    try: from pyproj import Transformer, network
    except ImportError: sys.exit('Ce fichier n\'est pas en Lambert-93. Pour le convertir : python -m pip install pyproj')
    network.set_network_enabled(False); t = Transformer.from_crs(epsg, 2154, always_xy=True)
    def f(x, y):
        X, Y = t.transform(x, y)
        return X - ox, Y - oy
    return f


# ---------------------------------------------------------------- SLPK
class Archive:
    """un .slpk, ou le même contenu déjà décompressé dans un dossier"""
    def __init__(s, chemin):
        s.zip = None if os.path.isdir(chemin) else zipfile.ZipFile(chemin); s.racine = chemin
        s.noms = {n.replace('\\', '/'): n for n in (s.zip.namelist() if s.zip else (os.path.relpath(os.path.join(d, f), chemin) for d, _, fs in os.walk(chemin) for f in fs))}
    def lit(s, nom):
        for n in (nom, nom + '.gz'):
            if n in s.noms:
                b = s.zip.read(s.noms[n]) if s.zip else open(os.path.join(s.racine, s.noms[n]), 'rb').read()
                return gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b
        return None
    def json(s, nom):
        b = s.lit(nom)
        return json.loads(b.decode('utf-8-sig')) if b else None


TAILLES = dict(Float32='<f4', Float64='<f8', UInt8='u1', UInt16='<u2', UInt32='<u4', UInt64='<u8', Int16='<i2', Int32='<i4')


def image(b):
    """texture en RVB ; None si le format n'est pas lisible"""
    if b is None: return None
    if b[:4] == b'DDS ':
        try:
            from PIL import Image
            return np.asarray(Image.open(io.BytesIO(b)).convert('RGB'))
        except Exception: return None
    a = cv2.imdecode(np.frombuffer(b, 'u1'), 1)
    return None if a is None else a[:, :, ::-1]


def tampon(b, d, entete):
    """tableaux d'une géométrie I3S non compressée"""
    n = struct.unpack_from('<I', b, 0)[0]; o = d.get('offset', entete) if d else entete; r = {}
    ordre = [k for k in ('position', 'normal', 'uv0', 'color', 'uvRegion') if (d is None and k in ('position', 'normal', 'uv0', 'color')) or (d and k in d)]
    for k in ordre:
        q = d[k] if d else dict(position=dict(type='Float32', component=3), normal=dict(type='Float32', component=3), uv0=dict(type='Float32', component=2), color=dict(type='UInt8', component=4))[k]
        t = np.dtype(TAILLES[q['type']]); c = q['component']; l = n * c * t.itemsize
        if o + l > len(b): break
        r[k] = np.frombuffer(b, t, n * c, o).reshape(n, c); o += l
    return r


def draco(b):
    try: import DracoPy
    except ImportError: sys.exit("Ce SLPK ne contient que des géométries compressées. Installer le module qui les lit : pip install DracoPy")
    def echelle(n):                                 # en degrés, les positions compressées portent leur échelle dans les métadonnées
        k = b.find(n); return struct.unpack_from('<d', b, k + len(n) + 1)[0] if k >= 0 and b[k + len(n)] == 8 else 1.
    m = DracoPy.decode(b); f = np.asarray(m.faces).reshape(-1); r = dict(position=np.asarray(m.points, 'f8')[f] * np.array([echelle(b'i3s-scale_x'), echelle(b'i3s-scale_y'), 1.]))
    if getattr(m, 'tex_coord', None) is not None and len(m.tex_coord): r['uv0'] = np.asarray(m.tex_coord)[f]
    if getattr(m, 'colors', None) is not None and len(m.colors): r['color'] = np.asarray(m.colors)[f]
    return r


def slpk(chemin, origine, epsg=None, dit=print):
    A = Archive(chemin); L = A.json('3dSceneLayer.json')
    if L is None:                                   # service exporté tel quel, ou scène à plusieurs couches
        c = [n for n in A.noms if n.endswith('3dSceneLayer.json.gz') or n.endswith('3dSceneLayer.json')]
        if not c: sys.exit("Pas de description de couche dans ce SLPK.")
        L = A.json(re.sub(r'\.gz$', '', c[0]))
    sr = L.get('spatialReference') or {}; st = L.get('store') or {}; code = sr.get('latestWkid') or sr.get('wkid')
    if not code:
        m = re.search(r'(\d{4,6})\D*$', str(st.get('vertexCRS') or st.get('indexCRS') or '')); code = int(m.group(1)) if m else None
    code = {102110: 2154, 102100: 3857, 104199: 4326}.get(code, code); code = epsg or code
    geo = code in (4326, 4979, 4258, 4171, 4964, 4965); f = projection(code, origine)
    dit(f"  {L.get('layerType', '?')} « {L.get('name', '')} », coordonnées EPSG:{code}, altitudes : {(L.get('heightModelInfo') or {}).get('vertCRS') or sr.get('latestVcsWkid') or 'non précisées'}")
    sch = st.get('defaultGeometrySchema') or {}; ent = sum(np.dtype(TAILLES[h['type']]).itemsize for h in sch.get('header', [])) or 8
    defs = L.get('geometryDefinitions') or []; F = []                                   # feuilles : (centre, rayon, identifiant, définition)
    if L.get('nodePages') and (A.lit('nodepages/0.json') or A.lit('nodepages/0/index.json')):
        N = {}; k = 0; par = L['nodePages'].get('nodesPerPage', 64)
        while True:
            p = A.json(f'nodepages/{k}.json') or A.json(f'nodepages/{k}/index.json')
            if not p: break
            for i, n in enumerate(p['nodes']): N[n.get('index', k * par + i)] = n
            k += 1
        pile = [L['nodePages'].get('rootIndex', 0)]
        while pile:
            n = N.get(pile.pop())
            if not n: continue
            if n.get('children'): pile += n['children']
            elif (n.get('mesh') or {}).get('geometry'):
                g = n['mesh']['geometry']; F.append((n['obb']['center'], float(np.linalg.norm(n['obb']['halfSize'])), str(g['resource']), g.get('definition', 0)))
    else:
        pile = ['root']; vus = set()
        while pile:
            i = pile.pop()
            if i in vus: continue
            vus.add(i); n = A.json(f'nodes/{i}/3dNodeIndexDocument.json')
            if not n: continue
            if n.get('children'): pile += [str(c['id']) for c in n['children']]
            elif n.get('geometryData'):
                c, r = (n['obb']['center'], float(np.linalg.norm(n['obb']['halfSize']))) if n.get('obb') else (n['mbs'][:3], n['mbs'][3]); F.append((c, r, i, 0))
    dit(f'  {len(F)} morceaux au niveau le plus fin')
    B, tex = [], {}
    for m in A.noms:
        q = re.match(r'nodes/([^/]+)/textures/', m)
        if q: tex.setdefault(q.group(1), []).append(m)
    for c, r, i, d in F:
        def charge(c=c, i=i, d=d):
            bufs = defs[d]['geometryBuffers'] if d < len(defs) else [None]; T = None
            for j, q in enumerate(bufs):
                if q is not None and 'compressedAttributes' in q: continue
                b = A.lit(f'nodes/{i}/geometries/{j}.bin') or A.lit(f'nodes/{i}/geometries/{j}/index.bin')
                if b: T = tampon(b, q, ent); break
            if T is None:
                for j, q in enumerate(bufs):
                    b = A.lit(f'nodes/{i}/geometries/{j}.bin') or A.lit(f'nodes/{i}/geometries/{j}/index.bin')
                    if b: T = draco(b[b.find(b'DRACO'):]); break
            if T is None or len(T['position']) < 3: return None
            p = T['position'].astype('f8') + np.asarray(c, 'f8'); x, y = f(p[:, 0], p[:, 1]); P = np.stack([x, y, p[:, 2]], 1); n = len(P) // 3 * 3; uv = None
            if 'uv0' in T:
                uv = T['uv0'].astype('f8')
                if 'uvRegion' in T: R = T['uvRegion'] / 65535.; uv = R[:, :2] + (uv % 1.) * (R[:, 2:] - R[:, :2])
            col = T['color'][:, :3] if 'color' in T else None
            return P[:n].reshape(-1, 3, 3), None if uv is None else uv[:n].reshape(-1, 3, 2), None if col is None else col[:n].reshape(-1, 3, 3)
        def texture(i=i):
            E = sorted(((len(b), b) for b in (A.lit(re.sub(r'\.gz$', '', m)) for m in tex.get(i, ())) if b and b[:4] != b'\xabKTX'), key=lambda e: (e[1][:4] != b'DDS ', e[0]), reverse=True)
            for _, b in E:
                im = image(b)
                if im is not None: return im
            return None
        x, y = f(np.array([c[0]]), np.array([c[1]])); B.append(Bloc([x[0] - r, y[0] - r, c[2] - r], [x[0] + r, y[0] + r, c[2] + r], charge, texture))
    return B


# ---------------------------------------------------------------- OBJ, PLY, GLB, LAS
def decoupe(P, uv, im, col, pas=25.):
    """range les triangles par carrés, pour ne relire que le voisinage d'un mur"""
    c = P.mean(1)[:, :2]; k = np.floor(c / pas).astype('i8'); u, inv = np.unique(k, axis=0, return_inverse=True); inv = np.asarray(inv).reshape(-1); o = np.argsort(inv, kind='stable'); b = np.searchsorted(inv[o], np.arange(len(u) + 1)); B = []
    for i in range(len(u)):
        s = o[b[i]:b[i + 1]]; q = P[s]; B.append(Bloc(q.reshape(-1, 3).min(0), q.reshape(-1, 3).max(0), lambda s=s: (P[s], None if uv is None else uv[s], None if col is None else col[s]), None if im is None else im if callable(im) else lambda: im))
    return B


def objet(chemin, origine, epsg=None, decalage=None, dit=print):
    """OBJ + MTL + images. Les logiciels de photogrammétrie écrivent des coordonnées locales et, à côté, un fichier « offset »."""
    d = os.path.dirname(os.path.abspath(chemin)); V, T, F, G, mats, cour = [], [], [], [], [], -1; libs = []; pan = 0
    if decalage is None:
        for n in sorted(os.listdir(d)):
            if re.search(r'(offset|metadata).*\.(xyz|txt|xml)$', n, re.I):
                s = open(os.path.join(d, n), encoding='utf-8', errors='ignore').read(); m = re.search(r'<SRSOrigin>(.*?)</SRSOrigin>', s); v = [float(x) for x in re.findall(r'-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?', m.group(1) if m else s)[:3]]
                if len(v) == 3: decalage = v; dit(f'  décalage lu dans {n} : {v}'); break
    with open(chemin, encoding='utf-8', errors='ignore') as f:
        for l in f:
            c = l[:2]
            if c == 'v ': V.append(l[2:].split()[:6])
            elif c == 'vt': T.append(l[3:].split()[:2])
            elif c == 'f ':
                s = [q.split('/') for q in l[2:].split()]
                for k in range(1, len(s) - 1):
                    for q in (s[0], s[k], s[k + 1]): F.append(int(q[0])); G.append(int(q[1]) if len(q) > 1 and q[1] else 0)
                    mats.append(cour)
            elif l.startswith('usemtl'):
                m = l.split(None, 1)[1].strip()
                if m not in libs: libs.append(m)
                cour = libs.index(m)
    n6 = min((len(v) for v in V[:50]), default=3); V6 = np.array([v[:n6] for v in V], 'f8'); V = V6[:, :3] + np.asarray(decalage or [0, 0, 0], 'f8'); F = np.array(F, 'i8').reshape(-1, 3); G = np.array(G, 'i8').reshape(-1, 3); F = np.where(F < 0, F + len(V), F - 1); mats = np.array(mats)
    f = projection(epsg, origine); x, y = f(V[:, 0], V[:, 1]); V = np.stack([x, y, V[:, 2]], 1); T = np.array(T, 'f8') if T else None; kd = {}
    for n in os.listdir(d):
        if n.lower().endswith('.mtl'):
            m = None
            for l in open(os.path.join(d, n), encoding='utf-8', errors='ignore'):
                if l.startswith('newmtl'): m = l.split(None, 1)[1].strip()
                elif l.strip().lower().startswith('map_kd') and m: kd[m] = l.split()[-1].strip()
    dit(f'  {len(F)} triangles, {len(V)} sommets, {len(libs)} matière(s)'); B = []
    for i in (range(len(libs)) if libs else [-1]):
        s = mats == i
        if not s.any(): continue
        img = kd.get(libs[i]) if libs else None; memo = {}
        def im(img=img, memo=memo):
            if img and 'a' not in memo:
                q = os.path.join(d, os.path.basename(img.replace('\\', '/'))); memo['a'] = image(open(q, 'rb').read()) if os.path.exists(q) else None
            return memo.get('a')
        uv = None
        if T is not None: uv = T[np.where(G[s] < 0, G[s] + len(T), G[s] - 1).clip(0, len(T) - 1)].copy(); uv[..., 1] = 1 - uv[..., 1]
        B += decoupe(V[F[s]], uv, im, (V6[F[s]][..., 3:6] * (255 if V6[:, 3:6].max() <= 1.001 else 1)).astype('u1') if n6 >= 6 else None)
    return B


def autre(chemin, origine, epsg=None, decalage=None, dit=print):
    """PLY et GLB, par trimesh"""
    try: import trimesh
    except ImportError: sys.exit('Pour lire ce format : pip install trimesh')
    s = trimesh.load(chemin, process=False); M = s.dump() if isinstance(s, trimesh.Scene) else [s]; f = projection(epsg, origine); B = []; d = np.asarray(decalage or [0, 0, 0], 'f8')
    if chemin.lower().endswith(('.glb', '.gltf')): dit('  GLB : axe vertical y, remis à la verticale')
    for m in M:
        v = np.asarray(m.vertices, 'f8')
        if chemin.lower().endswith(('.glb', '.gltf')): v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
        v = v + d; x, y = f(v[:, 0], v[:, 1]); v = np.stack([x, y, v[:, 2]], 1); vis = getattr(m, 'visual', None); uv = im = col = None
        if vis is not None and getattr(vis, 'uv', None) is not None:
            mt = vis.material; i = getattr(mt, 'baseColorTexture', None) or getattr(mt, 'image', None)
            if i is not None: im = np.asarray(i.convert('RGB')); uv = np.asarray(vis.uv, 'f8').copy(); uv[:, 1] = 1 - uv[:, 1]
        if im is None and vis is not None:
            try: col = np.asarray(vis.to_color().vertex_colors if hasattr(vis, 'to_color') else vis.vertex_colors)[:, :3]
            except Exception: col = None
        if hasattr(m, 'faces') and len(m.faces): F = np.asarray(m.faces); B += decoupe(v[F], None if uv is None else uv[F], im, None if col is None or len(col) != len(v) else col[F])
        else:
            c = np.asarray(m.colors)[:, :3] if getattr(m, 'colors', None) is not None and len(m.colors) == len(v) else None; B += decoupe(v[:, None], None, None, None if c is None else c[:, None])
    return B


def points(chemin, origine, epsg=None, decalage=None, dit=print):
    try: import laspy
    except ImportError: sys.exit('Pour lire un nuage de points : pip install "laspy[lazrs]"')
    l = laspy.read(chemin); x, y = projection(epsg, origine)(np.asarray(l.x), np.asarray(l.y)); P = np.stack([x, y, np.asarray(l.z)], 1); c = None
    if 'red' in l.point_format.dimension_names: c = np.stack([np.asarray(l.red), np.asarray(l.green), np.asarray(l.blue)], 1); c = (c / 257 if c.max() > 255 else c).astype('u1')
    dit(f'  {len(P)} points'); return decoupe(P[:, None], None, None, None if c is None else c[:, None])


def ouvre(chemin, origine, epsg=None, decalage=None, dit=print):
    e = os.path.splitext(chemin)[1].lower(); dit(f'Maillage : {os.path.basename(chemin)}')
    if e == '.slpk' or os.path.isdir(chemin): B = slpk(chemin, origine, epsg, dit)
    elif e == '.obj': B = objet(chemin, origine, epsg, decalage, dit)
    elif e in ('.las', '.laz'): B = points(chemin, origine, epsg, decalage, dit)
    elif e in ('.ply', '.glb', '.gltf'): B = autre(chemin, origine, epsg, decalage, dit)
    else: sys.exit(f'Format {e} non pris en charge : SLPK, OBJ, PLY, GLB, LAS ou LAZ.')
    if not B: sys.exit('Aucun triangle lisible dans ce fichier.')
    lo, hi = np.min([b.lo for b in B], 0), np.max([b.hi for b in B], 0); dit(f'  emprise dans le repère du modèle : x {lo[0]:.0f} à {hi[0]:.0f} m, y {lo[1]:.0f} à {hi[1]:.0f} m, altitudes {lo[2]:.0f} à {hi[2]:.0f} m'); return Maillage(B)


def taille(q): return 0 if q is None else sum(a.nbytes for a in q if a is not None)


class Maillage:
    """accès par emprise ; les derniers blocs et les dernières images lus restent en mémoire (au plus « garde » mégaoctets)"""
    def __init__(s, blocs, garde=1200): s.b = blocs; s.lo = np.array([b.lo for b in blocs]); s.hi = np.array([b.hi for b in blocs]); s.m = OrderedDict(); s.garde = garde * 1e6; s.poids = 0; s.d = np.zeros(3); s.sens = 1; s.teint = s.gris = 0
    def cale(s, d): s.d = np.asarray(d, float)
    def retient(s, cle, f):
        if cle in s.m: s.m.move_to_end(cle); return s.m[cle]
        q = f(); s.m[cle] = q; s.poids += taille(q)
        while s.poids > s.garde and len(s.m) > 1: s.poids -= taille(s.m.popitem(last=False)[1])
        return q
    def lit(s, i):
        """géométrie d'un bloc : triangles, place dans l'image, couleurs"""
        def f():
            q = s.b[i].charge(); return None if q is None else (q[0].astype('f4'), None if q[1] is None else q[1].astype('f4'), q[2])
        return s.retient(('g', i), f)
    def image(s, i): return s.retient(('i', i), lambda: (s.b[i].texture() if s.b[i].texture else None,))[0]
    def dans(s, lo, hi):
        """blocs qui touchent une boîte (repère du modèle, décalage compris)"""
        lo, hi = np.asarray(lo) - s.d, np.asarray(hi) - s.d; return np.where((s.lo <= hi).all(1) & (s.hi >= lo).all(1))[0]
    def morceaux(s, lo, hi, pas, tri=None, couleur=True):
        """points colorés espacés de « pas » sur toute surface qui touche la boîte, par paquets : X (n,3), couleurs (n,3), normales (n,3).
        tri : filtre sur les triangles, avant de les remplir de points ; couleur=False : ne pas lire les images"""
        a, b = np.asarray(lo) - s.d, np.asarray(hi) - s.d; d = s.d.astype('f4')
        for i in s.dans(lo, hi):
            q = s.lit(i)
            if q is None: continue
            P, uv, col = q; g = ((P.max(1) >= a) & (P.min(1) <= b)).all(1)
            if tri is not None and g.any(): g[g] = tri(P[g] + d)
            if not g.any(): continue
            P = P[g]; im = s.image(i) if couleur and uv is not None else None
            if couleur: s.teint += im is not None or col is not None; s.gris += im is None and col is None
            if P.shape[1] == 1:
                x = P[:, 0]; yield x + d, col[g][:, 0] if col is not None else np.full((len(x), 3), 128, 'u1'), np.zeros_like(x); continue
            e = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1); m = np.ceil(e / pas).clip(1, 400).astype(int); nr = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); nr /= np.maximum(np.linalg.norm(nr, axis=1), 1e-12)[:, None]; U = uv[g] if uv is not None and im is not None else None; K = col[g].astype('f4') if col is not None else None
            for v in np.unique(m):
                w = np.where(m == v)[0]; ii, jj = np.meshgrid(np.arange(v), np.arange(v), indexing='ij'); h = ii + jj < v; h2 = ii + jj < v - 1
                u1 = np.concatenate([(ii[h] + 1 / 3) / v, (ii[h2] + 2 / 3) / v]); u2 = np.concatenate([(jj[h] + 1 / 3) / v, (jj[h2] + 2 / 3) / v]); W = np.stack([1 - u1 - u2, u1, u2], 1).astype('f4'); pq = max(1, 300000 // len(W))
                for k in range(0, len(w), pq):
                    t = w[k:k + pq]; x = np.einsum('sk,tkd->tsd', W, P[t]).reshape(-1, 3); o = np.where(((x >= a) & (x <= b)).all(1))[0]
                    if not len(o): continue
                    it, js = o // len(W), o % len(W)
                    if U is not None:
                        c = np.einsum('nk,nkd->nd', W[js], U[t][it]) % 1.; H_, W_ = im.shape[:2]; c = im[(c[:, 1] * H_).astype(int).clip(0, H_ - 1), (c[:, 0] * W_).astype(int).clip(0, W_ - 1)]
                    elif K is not None: c = np.einsum('nk,nkd->nd', W[js], K[t][it]).clip(0, 255).astype('u1')
                    else: c = np.full((len(o), 3), 128, 'u1')
                    yield x[o] + d, c, nr[t][it]
    def seme(s, lo, hi, pas, tri=None):
        """les mêmes points, d'un seul tenant"""
        L = list(s.morceaux(lo, hi, pas, tri))
        if not L: return np.zeros((0, 3), 'f4'), np.zeros((0, 3), 'u1'), np.zeros((0, 3), 'f4')
        return tuple(np.concatenate(v) for v in zip(*L))
