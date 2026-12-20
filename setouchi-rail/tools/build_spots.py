import json,math,sys,time,subprocess,importlib.util,datetime,urllib.parse
spec=importlib.util.spec_from_file_location('s','/tmp/tools/spots_src.py');S=importlib.util.module_from_spec(spec);spec.loader.exec_module(S)
L=json.load(open('/tmp/osm/lines.json'))
R=6371008.8
def hav(a,b):
    la1,lo1=map(math.radians,a);la2,lo2=map(math.radians,b)
    x=math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2
    return 2*R*math.asin(math.sqrt(x))
def bearing(a,b):
    la1,lo1=map(math.radians,a);la2,lo2=map(math.radians,b)
    y=math.sin(lo2-lo1)*math.cos(la2);x=math.cos(la1)*math.sin(la2)-math.sin(la1)*math.cos(la2)*math.cos(lo2-lo1)
    return (math.degrees(math.atan2(y,x))+360)%360
def dest(p,brg,d):
    la,lo=map(math.radians,p);b=math.radians(brg);dr=d/R
    la2=math.asin(math.sin(la)*math.cos(dr)+math.cos(la)*math.sin(dr)*math.cos(b))
    lo2=lo+math.atan2(math.sin(b)*math.sin(dr)*math.cos(la),math.cos(dr)-math.sin(la)*math.sin(la2))
    return (math.degrees(la2),math.degrees(lo2))
def project(line,p):
    c=L[line]['coords'];km=L[line]['km'];best=None
    kx=math.cos(math.radians(p[0]))
    for i in range(len(c)-1):
        ax,ay=c[i][0]*kx,c[i][1];bx,by=c[i+1][0]*kx,c[i+1][1];px,py=p[1]*kx,p[0]
        dx,dy=bx-ax,by-ay;t=0 if dx==dy==0 else max(0,min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)))
        q=(ay+t*dy,(ax+t*dx)/kx);d=hav(p,q)
        if best is None or d<best[0]: best=(d,q,km[i]+t*(km[i+1]-km[i]),i)
    return best
def at_km(line,k):
    c=L[line]['coords'];km=L[line]['km']
    for i in range(len(km)-1):
        if km[i]<=k<=km[i+1]:
            t=(k-km[i])/(km[i+1]-km[i] or 1);lat=c[i][1]+t*(c[i+1][1]-c[i][1]);lon=c[i][0]+t*(c[i+1][0]-c[i][0])
            return (lat,lon),bearing((c[i][1],c[i][0]),(c[i+1][1],c[i+1][0]))
    raise ValueError
def tram_snap(p):
    best=None
    for seg in L['hiroden']['multi']:
        for lo,la in seg:
            d=hav(p,(la,lo))
            if best is None or d<best[0]: best=(d,(la,lo))
    return best
ecache={}
try: ecache=json.load(open('/tmp/osm/elev_cache.json'))
except Exception: pass
def elev(p):
    k=f'{p[0]:.5f},{p[1]:.5f}'
    if k in ecache: return ecache[k]
    u=f'https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon={p[1]:.6f}&lat={p[0]:.6f}&outtype=JSON'
    for a in range(3):
        try:
            r=subprocess.run(['curl','-s','-m','20',u],capture_output=True,text=True).stdout
            e=json.loads(r)['elevation']; e=None if e=='-----' else float(e); ecache[k]=e; time.sleep(0.15); return e
        except Exception: time.sleep(1)
    return None
stmap={l:{s['name']:s for s in L[l]['stations']} for l in L if 'stations' in L[l]}
out=[]
for sp in S.SPOTS:
    o={k:sp[k] for k in ('id','zh','ja','lines','th','f','note','rule','park')}
    if sp['kind']=='trk':
        line,a,b,fr=sp['at'];ka=stmap[line][a]['km'];kb=stmap[line][b]['km'];k=ka+fr*(kb-ka)
        tgt,brg=at_km(line,k)
        cands=[]
        for side in ('L','R'):
            ph=dest(tgt,(brg+(-90 if side=='L' else 90))%360,sp['off'])
            cands.append((side,ph,elev(ph)))
        pref=[c for c in cands if c[0]==sp['side']][0];other=[c for c in cands if c[0]!=sp['side']][0]
        chosen=pref
        if pref[2] is None or pref[2]<=0.5:
            if other[2] is not None and other[2]>0.5: chosen=other
        ph=chosen[1];o['conf']='C';o['coordNote']=f'候選：依來源區間（{a}〜{b}）於軌道旁 {sp["off"]}m 推定，已用國土地理院標高排除海面側；需以衛星圖與現場確認。'
        o['between']=[a,b]
    else:
        ph=sp['ph'];aim=sp['aim'];o['conf']='B' if sp.get('osm') else 'C'
        o['coordNote']=('攝影者位置取自 '+sp['osm']+'；實際腳架位置需現場確認。') if sp.get('osm') else '座標為推定，需現場確認。'
        if sp['lines']==['hiroden']: tgt=tram_snap(aim)[1]
        else: tgt=project(sp['lines'][0],aim)[1]
    o['ph']=[round(ph[0],6),round(ph[1],6)];o['tg']=[round(tgt[0],6),round(tgt[1],6)]
    o['brg']=round(bearing(ph,tgt),1);o['dist']=round(hav(ph,tgt))
    o['kms']={}
    for l in sp['lines']:
        if l in stmap:
            pr=project(l,tgt);o['kms'][l]=round(pr[2],3)
            # neighbouring stations
            sts=L[l]['stations'];prev=[s for s in sts if s['km']<=pr[2]];nxt=[s for s in sts if s['km']>pr[2]]
            o.setdefault('adj',{})[l]=[prev[-1]['name'] if prev else None,nxt[0]['name'] if nxt else None]
    eph=elev(ph);etg=elev(tgt)
    o['elev']=eph;o['elevTg']=etg;o['dh']=None if eph is None or etg is None else round(eph-etg,1)
    o['src']=[{'url':S.S[k][0],'title':S.S[k][1]} for k in sp['src']]
    q=urllib.parse.quote(sp['ja']+' 鉄道 撮影')
    o['search']=[{'title':'Flickr 搜尋作例','url':'https://www.flickr.com/search/?text='+urllib.parse.quote(sp['ja']+' train')},
                 {'title':'PhotoHito 搜尋作例','url':'https://photohito.com/search/?q='+urllib.parse.quote(sp['ja'])},
                 {'title':'Google 圖片搜尋','url':'https://www.google.com/search?tbm=isch&q='+q}]
    o['checked']='2026-12-20'
    out.append(o)
json.dump(ecache,open('/tmp/osm/elev_cache.json','w'))
json.dump({'meta':{'version':1,'checked':'2026-12-20','conf':{'B':'攝影者位置為公開地標（OSM 可查），列車入鏡依來源描述','C':'候選機位：來源僅提供區間，座標為推定'},
  'note':'未取得使用權限的作品僅提供原始連結。標高：國土地理院 標高API（出典：国土地理院）。線形：© OpenStreetMap contributors (ODbL)。'},'spots':out},
  open('/tmp/osm/spots.json','w'),ensure_ascii=False,indent=0)
import collections
print(len(out),collections.Counter(o['conf'] for o in out))
for o in out[:70]: print(o['id'],o['conf'],o['dist'],'m',o['brg'],o['elev'],o['dh'],o.get('adj'))
