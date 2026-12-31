import json,urllib.request,collections,time,sys
# commune de Mandelieu-la-Napoule, par carreaux
W,S,E,N=6.900,43.500,6.985,43.575
items={}
def get(u,d=None):
    for k in range(3):
        try:
            r=urllib.request.Request(u,headers={'User-Agent':'maquette-capitou/1.0'});return json.load(urllib.request.urlopen(r,timeout=60))
        except Exception as e: err=e;time.sleep(1.5)
    print('echec',u[:120],err);return {'features':[],'links':[]}
nx,ny=17,15
for i in range(nx):
    for j in range(ny):
        b=(W+(E-W)*i/nx,S+(N-S)*j/ny,W+(E-W)*(i+1)/nx,S+(N-S)*(j+1)/ny)
        u='https://api.panoramax.xyz/api/search?limit=1000&bbox=%.6f,%.6f,%.6f,%.6f'%b
        n=0
        while u and n<12:
            d=get(u);n+=1
            for f in d['features']: items[f['id']]=f
            nxt=[l for l in d.get('links',[]) if l.get('rel')=='next'];u=nxt[0]['href'] if nxt and d['features'] else None
    print(i,len(items),flush=True)
json.dump(list(items.values()),open('data/panoramax_commune.json','w'))
