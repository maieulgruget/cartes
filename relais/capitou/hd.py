import json,facades as F,concurrent.futures as cf
R=json.load(open('data/cand.json'));k=sorted({c[0] for r in R for c in r['cand'][:4]});print(len(k),flush=True)
with cf.ThreadPoolExecutor(6) as ex:list(ex.map(F.hd,k))
print('fini',flush=True)
