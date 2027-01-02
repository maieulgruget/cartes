"""Neige mesurée : lit les hauteurs relevées par les stations de Météo-France autour de Montgirod et les écrit dans
tarentaise/neige.json.   python3 relais/neige.py [--forcer]

Source : « Données climatologiques de base - horaires », fichier du département en cours (data.gouv.fr, Licence Ouverte,
sans clé). Il paraît une fois par jour, vers 7 h 45 heure de Paris, avec les mesures jusqu'à 5 h : c'est la neige du matin,
pas celle de l'heure. Rien n'est relu tant que le fichier n'a pas changé (--forcer pour passer outre).

Deux sortes de postes : les automatiques (toutes les heures : Bourg-Saint-Maurice, nivoses) et les observateurs des
stations de ski (une ou deux fois par jour). Les postes « -S- » sont écartés : ils recopient la hauteur du poste principal à
l'altitude du sondage de neige. Les valeurs jugées douteuses par Météo-France (code qualité 2) aussi."""
import csv, datetime as dt, gzip, io, json, math, os, re, sys, time, urllib.error, urllib.request

JEU = "https://www.data.gouv.fr/api/1/datasets/donnees-climatologiques-de-base-horaires/"
DEP, CENTRE, RAYON_KM = "73", (6.7368, 45.5923), 30
SORTIE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tarentaise", "neige.json")
AGE_MAX_H = 48            # une mesure plus vieille que cela, comptée depuis la plus récente du fichier, ne dit plus rien
# Le nom d'usage des postes ; un poste absent d'ici garde celui du fichier.
NOMS = {
    "73054001": "Bourg-Saint-Maurice", "73054401": "Les Arcs", "73093001": "Grande Parei", "73176400": "La Rosière",
    "73150400": "La Plagne", "73150004": "La Plagne", "73071403": "Bellecôte", "73232400": "Sainte-Foy", "73034400": "Arêches",
    "73034002": "Beaufort", "73296005": "Tignes", "73296400": "Tignes", "73296406": "Le Chevril", "73227400": "Courchevel",
    "73206400": "Pralognan", "73132003": "Col des Saisies", "73132400": "Les Saisies", "73304005": "Val d'Isère",
    "73304404": "Val d'Isère", "73024400": "Valmorel", "73015400": "Méribel-Mottaret",
}


def ouvrir(url, methode="GET"):
    for essai in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, method=methode, headers={"User-Agent": "cartes-perso"}), timeout=120)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if essai == 3 or getattr(e, "code", 0) in (403, 404): raise
            time.sleep(5 * (essai + 1))


def km(lon, lat):
    return math.hypot((lat - CENTRE[1]) * 111.2, (lon - CENTRE[0]) * 111.2 * math.cos(math.radians(CENTRE[1])))


def stations(contenu):
    """Le fichier du département (csv compressé) → les postes autour du centre, leur dernière hauteur et celle de la veille."""
    postes, iso = {}, lambda t: t.strftime("%Y-%m-%dT%H:%MZ")
    debut = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=5)).strftime("%Y%m%d%H")
    for r in csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(contenu)), encoding="utf-8", errors="replace"), delimiter=";"):
        if r["AAAAMMJJHH"] < debut or not r.get("NEIGETOT") or r.get("QNEIGETOT") == "2" or r["NOM_USUEL"].rstrip().endswith("-S-"): continue
        lon, lat = float(r["LON"]), float(r["LAT"])
        if km(lon, lat) > RAYON_KM: continue
        p = postes.setdefault(r["NUM_POSTE"].strip(), {"nom": r["NOM_USUEL"].strip(), "alti": int(float(r["ALTI"])), "ll": [round(lon, 5), round(lat, 5)], "h": {}})
        p["h"][dt.datetime.strptime(r["AAAAMMJJHH"], "%Y%m%d%H").replace(tzinfo=dt.timezone.utc)] = float(r["NEIGETOT"])
    if not postes: return []
    derniere, sortie = max(max(p["h"]) for p in postes.values()), []
    for num, p in postes.items():
        t = max(p["h"])
        if derniere - t > dt.timedelta(hours=AGE_MAX_H): continue
        s = {"id": num, "nom": NOMS.get(num, p["nom"].title()), "alti": p["alti"], "ll": p["ll"], "cm": round(p["h"][t]), "t": iso(t)}
        veille = p["h"].get(t - dt.timedelta(hours=24))
        if veille is not None: s["veille"] = round(veille)
        sortie.append(s)
    # Un même lieu a parfois deux postes, l'un automatique, l'autre tenu par un observateur : la mesure la plus récente suffit.
    sortie.sort(key=lambda s: s["t"], reverse=True); gardes = []
    for s in sortie:
        proche = lambda g: math.hypot((g["ll"][0] - s["ll"][0]) * 77.8, (g["ll"][1] - s["ll"][1]) * 111.2) < 1.5 and abs(g["alti"] - s["alti"]) < 200
        if not any(proche(g) for g in gardes): gardes.append(s)
    return sorted(gardes, key=lambda s: km(*s["ll"]))


def main():
    try:
        with open(SORTIE, encoding="utf-8") as f: avant = json.load(f)
    except (OSError, ValueError): avant = {}
    with ouvrir(JEU) as r: ressources = json.load(r)["resources"]
    url = next((x["url"] for x in ressources if re.search(rf"/H_{DEP}_latest-[\d-]+\.csv\.gz$", x["url"])), None)
    if not url: sys.exit(f"Le fichier horaire en cours du département {DEP} n'est plus dans le jeu de données.")
    with ouvrir(url, "HEAD") as r: paru = r.headers.get("Last-Modified")
    if paru and paru == avant.get("paru") and "--forcer" not in sys.argv: print("Mesures inchangées, parues le", paru); return
    with ouvrir(url) as r: L = stations(r.read())
    # L'été, les postes ne publient plus de hauteur : le fichier se vide, et la carte se passe des mesures.
    with open(SORTIE, "w", encoding="utf-8") as f: json.dump({"paru": paru, "source": "Météo-France, données climatologiques de base horaires", "stations": L}, f, ensure_ascii=False, indent=1)
    for s in L: print(f"{s['nom']:22} {s['alti']:5} m {s['cm']:4} cm  {s['t']}  veille {s.get('veille', '?')}")


if __name__ == "__main__": main()
