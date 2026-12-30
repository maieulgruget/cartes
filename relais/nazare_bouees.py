#!/usr/bin/env python3
"""Relais des deux bouées du canyon de Nazaré : lit leurs mesures de vagues à l'API de l'Instituto Hidrográfico portugais
et les dépose à côté de la carte « Vagues – Nazaré ».

  IH_API_KEY=… python3 relais/nazare_bouees.py                              # les deux derniers jours : nazare/bouees.json
  IH_API_KEY=… python3 relais/nazare_bouees.py 2026-12-16 2026-12-31 nom    # une période à garder : nazare/nom.json

La clé reste dans les secrets du dépôt (IH_API_KEY) : elle part dans un en-tête, jamais dans une adresse ni dans la page.
L'API ne garde que quinze jours : une tempête à conserver se demande avant. Elle doit passer aux OGC API EDR au premier
trimestre 2027 (courriel de l'Institut, 30/12/2026) : seule la fonction « lire » sera à refaire.

Chaque mesure porte un code de qualité (SeaDataNet L20 : 1 bonne, 2 probablement bonne, 3 et 4 mauvaises, 9 absente…).
Une valeur qui n'est ni 1 ni 2 est écartée, et comptée dans le journal. Une bouée muette n'efface pas l'autre.
Une mesure : [heure en secondes UTC, hauteur significative, vague la plus haute, période moyenne, période du pic, direction].
"""
import collections, datetime as D, json, os, sys, time, urllib.error, urllib.parse, urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get('IH_BASE', 'https://supportserver1.hidrografico.pt/geodata/buoys/')
# Positions et fonds : inventaire public de l'Institut (CSA88/1 et CSA88/2).
BOUEES = {'large': {'id': 1, 'nom': 'Boia Oceânica da Nazaré', 'lon': -9.63333, 'lat': 39.5, 'fond': 1897},
          'cotiere': {'id': 2, 'nom': 'Boia Costeira da Nazaré', 'lon': -9.2, 'lat': 39.55, 'fond': 85}}
CHAMPS = ['hm0', 'hmax', 't02', 'tp', 'thtp']
BORNES = {'hm0': (0, 25), 'hmax': (0, 45), 't02': (1, 30), 'tp': (1, 35), 'thtp': (0, 360)}
UTC = D.timezone.utc


def lire(cle, station, debut, fin):
    f = lambda t: t.astimezone(UTC).strftime('%Y-%m-%dT%H:%M:%S.000Z')
    url = BASE + 'getLastWaterDataByDateWithStationId?' + urllib.parse.urlencode({'startDate': f(debut), 'endDate': f(fin), 'stationId': station, 'qc': 1})
    req = urllib.request.Request(url, headers={'X-API-KEY': cle, 'Accept': 'application/json', 'User-Agent': 'cartes-nazare (github.com/maieulgruget/cartes)'})
    for essai in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return json.loads(r.read() or b'[]')
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404) or essai == 3: raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if essai == 3: raise
        time.sleep(5 * (essai + 1))


def heure(s):
    s = str(s).replace('Z', '+0000')
    if s[-3:-2] == ':' and s[-6] in '+-': s = s[:-3] + s[-2:]
    for f in ('%Y-%m-%dT%H:%M:%S.%f%z', '%Y-%m-%dT%H:%M:%S%z'):
        try: return int(D.datetime.strptime(s, f).timestamp())
        except ValueError: pass
    raise ValueError('heure illisible : ' + s)


def trier(brut):
    """Les mesures utiles, dans l'ordre des heures, une par heure ; et ce qui a été écarté."""
    if isinstance(brut, dict): brut = next((v for v in brut.values() if isinstance(v, list)), [])
    sortie, codes, hors = {}, collections.Counter(), 0
    for m in brut or []:
        l = []
        for c in CHAMPS:
            v, q = m.get(c), str(m.get(c + '_q')).split('.')[0]; codes[q] += 1
            bon = v is not None and q in ('1', '2')
            if bon and not BORNES[c][0] <= float(v) <= BORNES[c][1]: bon = False; hors += 1
            l.append(round(float(v), 0 if c == 'thtp' else 2) if bon else None)
        if l[0] is not None: sortie[heure(m['date'])] = [heure(m['date'])] + l
    return [sortie[t] for t in sorted(sortie)], dict(codes), hors


def main():
    cle = (os.environ.get('IH_API_KEY') or '').strip()
    if not cle: raise SystemExit('IH_API_KEY absente')
    jour = lambda s: D.datetime.strptime(s, '%Y-%m-%d').replace(tzinfo=UTC); maintenant = D.datetime.now(UTC)
    if len(sys.argv) == 4: debut, fin, nom = jour(sys.argv[1]), min(jour(sys.argv[2]), maintenant), sys.argv[3]
    else: debut, fin, nom = maintenant - D.timedelta(days=2), maintenant, 'bouees'
    chemin = os.path.join(ICI, '..', 'nazare', nom + '.json'); bouees, pannes = {}, 0
    try: avant = json.load(open(chemin, encoding='utf-8'))['bouees']
    except (OSError, ValueError, KeyError): avant = {}
    for k, b in BOUEES.items():
        try: brut = lire(cle, b['id'], debut, fin)
        except Exception as e:
            pannes += 1; corps = e.read(200).decode('utf-8', 'replace') if isinstance(e, urllib.error.HTTPError) else ''
            print(f"{b['nom']} : pas de réponse, mesures précédentes gardées ({type(e).__name__} {e}) {corps}".replace(cle, '…'))
            if k in avant: bouees[k] = avant[k]
            continue
        l, codes, hors = trier(brut); bouees[k] = {**{c: b[c] for c in ('nom', 'lon', 'lat', 'fond')}, 'mesures': l}
        if l:
            h = lambda t: D.datetime.fromtimestamp(t, UTC).strftime('%d/%m %H:%M'); gros = max(l, key=lambda m: m[1])
            print(f"{b['nom']} : {len(brut)} reçues, {len(l)} gardées, du {h(l[0][0])} au {h(l[-1][0])} UTC ; codes {codes}, hors bornes {hors} ; au plus fort {gros[1]} m le {h(gros[0])}, vague la plus haute {max((m[2] or 0) for m in l)} m")
        else: print(f"{b['nom']} : aucune mesure ({len(brut)} reçues, codes {codes})")
    if pannes == len(BOUEES): raise SystemExit('aucune bouée lue — fichier précédent gardé')
    d = {'source': 'Instituto Hidrográfico (Portugal)', 'champs': ['t', 'hm0', 'hmax', 't02', 'tp', 'dir'], 'bouees': bouees}
    with open(chemin, 'w', encoding='utf-8') as s: json.dump(d, s, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__': main()
