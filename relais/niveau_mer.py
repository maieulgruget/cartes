#!/usr/bin/env python3
"""Contrôle du niveau de la mer des cartes : le modèle d'Open-Meteo contre un marégraphe du Shom.

    python3 relais/niveau_mer.py            Saint-Quay-Portrieux (la baie) et Saint-Jean-de-Luz (côte basque), un an
    python3 relais/niveau_mer.py --jours 60

Il donne, pour chaque marégraphe : l'avance du modèle (min) et ce qu'il faut lui ajouter pour compter depuis le zéro
IGN 69 (m), à reporter dans RETARD et decal (socle/maree.js, baie/, marees/, maison-baie/, plongee-baie/, vagues/).

Sources : hauteurs mesurées, réseau REFMAR/RONIM (Shom), au-dessus du zéro des cartes marines ; cote de ce zéro par rapport
à l'IGN 69, Références altimétriques maritimes (Shom, Licence Ouverte) ; modèle, Open-Meteo Marine. Heures en temps universel.
"""
import argparse, datetime as D, json, time, urllib.request
import numpy as np

SHOM = 'https://services.data.shom.fr'
# marégraphe, son numéro, le port des Références altimétriques, les points où les cartes lisent le modèle
LIEUX = [('Saint-Quay-Portrieux', 506, 'Saint-Quay-Portrieux', [(-2.75, 48.67), (-2.62, 48.62), (-2.45, 48.67)]),
         ('Saint-Jean-de-Luz (Socoa)', 95, 'Saint-Jean-de-Luz', [(-1.62, 43.52)])]


def lire(url):
    for essai in range(4):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'maieulgruget/cartes'}), timeout=90).read())
        except Exception as e:
            erreur = e; time.sleep(3)
    raise SystemExit(f'Pas de réponse : {url}\n{erreur}')


def heure(s): return D.datetime.fromisoformat(s.replace('/', '-').replace(' ', 'T')).replace(tzinfo=D.timezone.utc).timestamp() / 3600


def main():
    a = argparse.ArgumentParser(); a.add_argument('--jours', type=int, default=365); jours = a.parse_args().jours
    fin = D.datetime.now(D.timezone.utc).date(); debut = fin - D.timedelta(jours)
    ports = {f['properties']['site']: f['properties'] for f in lire(f'{SHOM}/INSPIRE/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&TYPENAMES=RAM_BDD_WLD_WGS84G_WFS:ram_3857')['features']}
    for nom, num, port, points in LIEUX:
        p = ports[port]; o = {}
        for d in range(0, jours + 1, 30):
            j = debut + D.timedelta(d)
            for q in lire(f'{SHOM}/maregraphie/observation/json/{num}?sources=1&dtStart={j}T00:00:00Z&dtEnd={j + D.timedelta(30)}T00:00:00Z&interval=60')['data']: o[heure(q['timestamp'])] = q['value']
        t = np.array(sorted(o)); h = np.array([o[k] for k in t]) + p['zh_ref']
        # valeurs aberrantes : plus de 4 m d'écart avec la médiane des cinq heures voisines
        v = np.lib.stride_tricks.sliding_window_view(np.pad(h, 2, mode='edge'), 5); bon = np.abs(h - np.median(v, 1)) < 4; t, h = t[bon], h[bon]
        print(f"\n{nom} : {len(t)} heures mesurées, mer moyenne à {h.mean():+.2f} m IGN 69 (Shom : {p['nm'] + p['zh_ref']:+.2f} m)")
        for x, y in points:
            m = lire(f'https://marine-api.open-meteo.com/v1/marine?latitude={y}&longitude={x}&hourly=sea_level_height_msl&timezone=GMT&start_date={debut}&end_date={fin + D.timedelta(2)}')['hourly']
            tm = np.array([heure(s) for s in m['time']]); hm = np.array([np.nan if k is None else k for k in m['sea_level_height_msl']], float)
            def ecart(r): e = h - np.interp(t - r / 60, tm, hm); return e[np.isfinite(e)]
            r = min(range(-60, 91), key=lambda k: ecart(k).std()); e = ecart(30)
            print(f'  {x}, {y} : avance du modèle {r} min ; à 30 min, ajouter {e.mean():.2f} m ; reste {np.abs(e - e.mean()).mean():.2f} m en moyenne, {np.percentile(np.abs(e - e.mean()), 95):.2f} m dans 95 % des cas')


if __name__ == '__main__': main()
