"""Marque la version du code dans les pages, au moment de les publier (appelé par .github/workflows/pages.yml).

  python3 relais/publier.py            (modifie les pages sur place : à ne lancer que dans la copie à publier)

La marque est l'empreinte du code (pages, scripts, feuilles de style), pas des données : elle ne change pas quand un
relais dépose un bulletin. Elle s'ajoute à l'adresse de chaque script et feuille de style du site (?v=…), y compris les
modules qu'un script importe, si bien qu'une
page neuve ne peut pas tourner avec un vieux script gardé en mémoire, et elle est écrite dans socle/version.json, que les
cartes ouvertes relisent pour proposer de recharger (socle.js, « Mise à jour »).
"""
import glob, hashlib, json, re

PAGES = ['index.html'] + sorted(glob.glob('*/index.html'))
CODE = PAGES + sorted(glob.glob('socle/*.js') + glob.glob('socle/*.css') + glob.glob('socle/arbres3d.*[!s]') + glob.glob('*/*.js') + glob.glob('*/*.css'))
# <script src="…"> et <link … href="…"> du site, avec ou sans ancienne marque ; jamais une adresse extérieure.
LIEN = re.compile(r'((?:src|href)=")((?!https?:|//|data:)[^"?]+\.(?:js|css))(?:\?[^"]*)?(")')
# import … from './…js' en tête de ligne, dans les modules des cartes
MODULE = re.compile(r"^((?:import|export)\b[^'\n]*?from\s*')(\./[^'?]+\.js)(?:\?[^']*)?(')", re.M)


def main():
    h = hashlib.sha1()
    for f in sorted(set(CODE)): h.update(f.encode()); h.update(open(f, 'rb').read())
    v = h.hexdigest()[:10]
    for p in PAGES:
        s = open(p, encoding='utf-8').read(); t = LIEN.sub(lambda m: f'{m[1]}{m[2]}?v={v}{m[3]}', s)
        if t != s: open(p, 'w', encoding='utf-8').write(t)
    for p in sorted(glob.glob('*/*.js')):
        s = open(p, encoding='utf-8').read(); t = MODULE.sub(lambda m: f'{m[1]}{m[2]}?v={v}{m[3]}', s)
        if t != s: open(p, 'w', encoding='utf-8').write(t); print('modules marqués dans', p)
    json.dump({'v': v}, open('socle/version.json', 'w'))
    print('version', v, ':', len(PAGES), 'pages')


if __name__ == '__main__': main()
