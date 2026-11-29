"""Relais de la vigilance météorologique : lit la carte de vigilance de Météo-France (API « Données publiques
Vigilance ») et en garde, par département, la couleur et les phénomènes, pour aujourd'hui et demain. Écrit
socle/vigilance.json, que lisent les cartes qui déclarent leurs départements (cfg.vigilance).

  METEOFRANCE_CLE=… python3 relais/vigilance.py

La clé reste dans les secrets du dépôt (METEOFRANCE_CLE), jamais dans la page.

Le fichier ne garde que les départements en jaune, orange ou rouge : un département absent est en vert. La bande
littorale d'un département (identifiant « dd10 », vagues-submersion) est versée au département.
"""
import json, os, time, urllib.request, urllib.error

URL = 'https://public-api.meteofrance.fr/public/DPVigilance/v1/cartevigilance/encours'
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'socle', 'vigilance.json')


def lire(cle):
    req = urllib.request.Request(URL, headers={'apikey': cle, 'accept': 'application/json'})
    # Le service coupe parfois la connexion : jusqu'à quatre essais. Un refus de la clé n'est pas réessayé.
    for essai in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404) or essai == 3: raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if essai == 3: raise
        time.sleep(5 * (essai + 1))


def departement(ident):
    """« 22 » et « 2210 » (sa bande littorale) donnent « 22 » ; « FRA » et les zones de défense, rien."""
    ident = str(ident)
    if ident.startswith(('FRA', 'ZDF')): return None
    if len(ident) == 4 and ident.endswith('10'): return ident[:2]
    return ident if len(ident) in (2, 3) else None


def domaines(periode, produit):
    # Selon les versions, « timelaps » est porté par la période ou par le produit, en objet ou en liste.
    t = periode.get('timelaps')
    if t is None:
        t = next((x for x in (produit.get('timelaps') or []) if x.get('echeance') in (None, periode.get('echeance'))), None)
    if isinstance(t, list): t = t[0] if t else None
    return (t or {}).get('domain_ids') or []


def main():
    cle = os.environ.get('METEOFRANCE_CLE')
    if not cle: raise SystemExit('METEOFRANCE_CLE absente')
    d = lire(cle)
    p = d.get('product') or d
    periodes = []
    for per in p.get('periods') or []:
        deps = {}
        for dom in domaines(per, p):
            dep = departement(dom.get('domain_id'))
            if not dep: continue
            e = deps.setdefault(dep, {'max': 1, 'ph': {}})
            e['max'] = max(e['max'], int(dom.get('max_color_id') or 1))
            for ph in dom.get('phenomenon_items') or []:
                c = int(ph.get('phenomenon_max_color_id') or 1)
                if c >= 2:
                    k = str(ph.get('phenomenon_id'))
                    e['ph'][k] = max(e['ph'].get(k, 1), c)
        periodes.append({'echeance': per.get('echeance'), 'debut': per.get('begin_validity_time'), 'fin': per.get('end_validity_time'),
                         'deps': {k: v for k, v in sorted(deps.items()) if v['max'] >= 2}})
    if not periodes:
        raise SystemExit('carte de vigilance vide ou illisible, clés reçues : ' + ', '.join(p.keys()) + ' — fichier précédent gardé')
    print(p.get('update_time'), [(x['echeance'], len(x['deps'])) for x in periodes])
    with open(SORTIE, 'w', encoding='utf-8') as s:
        json.dump({'maj': p.get('update_time'), 'periodes': periodes}, s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
