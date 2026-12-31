import json,urllib.request,urllib.parse,time
def wfs(couche,cql=None,srs='EPSG:2154',base='https://data.geopf.fr/wfs/ows'):
    out=[];i=0
    while True:
        q=dict(SERVICE='WFS',VERSION='2.0.0',REQUEST='GetFeature',TYPENAMES=couche,COUNT=1000,STARTINDEX=i,OUTPUTFORMAT='application/json',SRSNAME=srs)
        if cql:q['CQL_FILTER']=cql
        for k in range(4):
            try:
                d=json.load(urllib.request.urlopen(urllib.request.Request(base+'?'+urllib.parse.urlencode(q),headers={'User-Agent':'maquette-capitou/1.0'}),timeout=90));break
            except Exception as e:
                err=e;time.sleep(2)
        else: raise err
        out+=d['features'];i+=1000
        if len(d['features'])<1000:return out
