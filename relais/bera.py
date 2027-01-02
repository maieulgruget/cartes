"""Relais du bulletin d'avalanche : lit le bulletin XML de Météo-France pour les massifs de chaque carte et l'écrit en JSON
à côté d'elle (tarentaise/bera.json, annecy/bera.json). La clé reste dans les secrets du dépôt (variable d'environnement METEOFRANCE_BRA), jamais dans la page."""
import json, os, sys, time, urllib.request, urllib.error, datetime
import xml.etree.ElementTree as ET

BASE = "https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA?id-massif={id}&format=xml"
# Une carte, ses massifs (identifiants de Météo-France) : chacune reçoit son bera.json.
CARTES = {
    "tarentaise": {5: "Beaufortain", 6: "Haute-Tarentaise"},
    "annecy": {2: "Aravis", 4: "Bauges"},
}
MASSIFS = {idm: nom for massifs in CARTES.values() for idm, nom in massifs.items()}
ROSE = {"N": "N", "NE": "NE", "E": "E", "SE": "SE", "S": "S", "SW": "SO", "W": "O", "NW": "NO"}

def entier(v):
    try: return int(v)
    except (TypeError, ValueError): return None

def lire(idm, cle):
    req = urllib.request.Request(BASE.format(id=idm), headers={"apikey": cle, "accept": "*/*"})
    # Le service coupe parfois la connexion : jusqu'à quatre essais, espacés. Un refus de la clé (401, 403) n'est pas réessayé.
    for essai in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                racine = ET.fromstring(r.read())
            break
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404) or essai == 3: raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if essai == 3: raise
        time.sleep(5 * (essai + 1))
    b = racine if racine.tag == "BULLETINS_NEIGE_AVALANCHE" else racine.find(".//BULLETINS_NEIGE_AVALANCHE")
    risque, pente, enn = b.find(".//CARTOUCHERISQUE/RISQUE"), b.find(".//CARTOUCHERISQUE/PENTE"), b.find(".//ENNEIGEMENT")
    return {
        "nom": b.get("MASSIF") or MASSIFS[idm],
        "redige": b.get("DATEBULLETIN"), "valable": b.get("DATEVALIDITE"),
        "risque1": entier(risque.get("RISQUE1")) if risque is not None else None, "loc1": risque.get("LOC1") if risque is not None else None,
        "altitude": entier(risque.get("ALTITUDE")) if risque is not None else None,
        "risque2": entier(risque.get("RISQUE2")) if risque is not None else None, "loc2": risque.get("LOC2") if risque is not None else None,
        "risquemaxi": entier(risque.get("RISQUEMAXI")) if risque is not None else None,
        "commentaire": (risque.get("COMMENTAIRE") or "").strip() if risque is not None else "",
        "pentes": [fr for xml, fr in ROSE.items() if pente is not None and pente.get(xml) == "true"],
        "enneigement": None if enn is None else {
            "limiteNord": entier(enn.get("LimiteNord")), "limiteSud": entier(enn.get("LimiteSud")),
            "niveaux": [{"alti": entier(n.get("ALTI")), "n": entier(n.get("N")), "s": entier(n.get("S"))} for n in enn.findall("NIVEAU")],
        },
    }

def main():
    cle = os.environ.get("METEOFRANCE_BRA", "").strip()
    if not cle: sys.exit("Secret METEOFRANCE_BRA absent : rien n'est lu.")
    lus, erreurs = 0, 0
    for carte, massifs in CARTES.items():
        fichier = os.path.join(os.path.dirname(__file__), "..", carte, "bera.json")
        sortie, lus_ici = {"maj": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes"), "massifs": {}}, 0
        # Un massif illisible aujourd'hui garde son dernier bulletin connu (la page signale un bulletin périmé).
        try:
            with open(fichier, encoding="utf-8") as f: sortie["massifs"] = json.load(f).get("massifs", {})
        except (OSError, ValueError): pass
        avant = dict(sortie["massifs"])
        for idm in massifs:
            try:
                sortie["massifs"][str(idm)] = lire(idm, cle); lus_ici += 1
                print("lu :", carte, MASSIFS[idm], sortie["massifs"][str(idm)]["redige"])
                time.sleep(2)
            except urllib.error.HTTPError as e:
                erreurs += 1; print("ÉCHEC", MASSIFS[idm], e.code, e.read()[:300].decode("utf-8", "replace"))
            except Exception as e:
                erreurs += 1; print("ÉCHEC", MASSIFS[idm], repr(e))
        # Une carte dont aucun massif n'a été lu, ou dont rien n'a changé, garde son fichier précédent, tel quel.
        if lus_ici and sortie["massifs"] != avant:
            with open(fichier, "w", encoding="utf-8") as f: json.dump(sortie, f, ensure_ascii=False, indent=1)
        lus += lus_ici
    if not lus: sys.exit("Aucun bulletin lu : les fichiers précédents sont gardés.")
    if erreurs: print(f"Attention : {erreurs} massif(s) non lu(s), leur dernier bulletin est gardé.")

if __name__ == "__main__": main()
