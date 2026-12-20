import json,math,heapq,sys,collections
def hav(a,b):
    R=6371008.8;la1,lo1=map(math.radians,a);la2,lo2=map(math.radians,b)
    d=math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2
    return 2*R*math.asin(math.sqrt(d))
ST=json.load(open('/tmp/osm/stations.json'))['elements']
def stcoords(name,hint=None):
    c=[(e['lat'],e['lon'],e['tags']) for e in ST if e.get('tags',{}).get('name')==name and 'lat' in e]
    return c
LINES={
'sanyo':(['sanyo_ways'],'岡山 北長瀬 庭瀬 中庄 倉敷 西阿知 新倉敷 金光 鴨方 里庄 笠岡 大門 東福山 福山 備後赤坂 松永 東尾道 尾道 糸崎 三原 本郷 河内 入野 白市 西高屋 西条 寺家 八本松 瀬野 中野東 安芸中野 海田市 向洋 天神川 広島 新白島 横川 西広島 新井口 五日市 廿日市 宮内串戸 阿品 宮島口 前空 大野浦 玖波'),
'kure':(['r_kure'],'三原 須波 安芸幸崎 忠海 安芸長浜 大乗 竹原 吉名 安芸津 風早 安浦 安登 安芸川尻 仁方 広 新広 安芸阿賀 呉 川原石 吉浦 かるが浜 天応 呉ポートピア 小屋浦 水尻 坂 矢野 海田市'),
'hakubi':(['r_hakubi2'],'倉敷 清音 総社 豪渓 日羽 美袋 備中広瀬 備中高梁 木野山 備中川面 方谷 井倉 石蟹 新見'),
'seto':(['r_uno','r_honshi','r_seto'],'岡山 大元 備前西市 妹尾 備中箕島 早島 久々原 茶屋町 植松 木見 上の町 児島 宇多津'),
'shinkansen':(['r_shinkansen'],'岡山 新倉敷 福山 新尾道 三原 東広島 広島'),
'kibi':(['r_kibi'],'岡山 備前三門 大安寺 備前一宮 吉備津 備中高松 足守 服部 東総社 総社'),
'mizushima':(['r_mizushima'],'倉敷市 球場前 西富井 福井 浦田 弥生 栄 常盤 水島'),
'ibara':(['r_ibara'],'清音 川辺宿 吉備真備 備中呉妹 三谷 矢掛 小田 早雲の里荏原 井原 いずえ 子守唄の里高屋 御領 湯野 神辺'),
}
def rdp(pts,eps):
    # pts list of (lat,lon); eps meters; iterative
    if len(pts)<3: return pts
    keep=[False]*len(pts);keep[0]=keep[-1]=True
    stack=[(0,len(pts)-1)]
    def pd(p,a,b):
        # planar approx meters
        k=111320;kx=k*math.cos(math.radians(a[0]))
        ax,ay=a[1]*kx,a[0]*k;bx,by=b[1]*kx,b[0]*k;px,py=p[1]*kx,p[0]*k
        dx,dy=bx-ax,by-ay
        if dx==dy==0: return math.hypot(px-ax,py-ay)
        t=max(0,min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)))
        return math.hypot(px-ax-t*dx,py-ay-t*dy)
    while stack:
        i,j=stack.pop();dm=0;idx=None
        for k in range(i+1,j):
            d=pd(pts[k],pts[i],pts[j])
            if d>dm: dm=d;idx=k
        if dm>eps: keep[idx]=True;stack+=[(i,idx),(idx,j)]
    return [p for p,k in zip(pts,keep) if k]
out={}
report=[]
ALL=json.load(open('/tmp/osm/allrail.json'))['elements']
for lid,(files,order) in LINES.items():
    adj=collections.defaultdict(dict)
    pref=set();prefnodes=set()
    for f in files:
        for w in json.load(open(f'/tmp/osm/{f}.json'))['elements']: pref.add(w['id'])
    for w in ALL:
        t=w.get('tags',{})
        if t.get('railway') not in ('rail','narrow_gauge'): continue
        fac=1.0 if w['id'] in pref else 2.5
        if w['id'] in pref and not t.get('service'):
            for p in w.get('geometry',[]): prefnodes.add((round(p['lat'],7),round(p['lon'],7)))
        if t.get('service'): fac*=3
        g=[(round(p['lat'],7),round(p['lon'],7)) for p in w.get('geometry',[])]
        for a,b in zip(g,g[1:]):
            d=hav(a,b)*fac
            if d<adj[a].get(b,1e18): adj[a][b]=d;adj[b][a]=d
    nodes=[n for n in adj if n in prefnodes] or list(adj)
    def nearest(lat,lon):
        return min(nodes,key=lambda n:(n[0]-lat)**2+((n[1]-lon)*0.83)**2)
    names=order.split()
    snodes=[]
    for n in names:
        c=stcoords(n)
        if not c: report.append(f'{lid}: station {n} missing');snodes.append(None);continue
        # choose candidate closest to graph
        best=None
        for la,lo,t in c:
            nn=nearest(la,lo);d=hav((la,lo),nn)
            if best is None or d<best[0]: best=(d,nn,(la,lo))
        if best[0]>400: report.append(f'{lid}: station {n} far {best[0]:.0f}m')
        snodes.append((n,best[1],best[2]))
    snodes=[s for s in snodes if s]
    path=[];skm={snodes[0][0]:0.0}
    total=0.0
    def near_set(c,r=150):
        return [n for n in nodes if abs(n[0]-c[0])<0.003 and abs(n[1]-c[1])<0.004 and hav(n,c)<r]
    prevend=None
    for (n1,a0,c1),(n2,b0,c2) in zip(snodes,snodes[1:]):
        A=[prevend] if prevend else (near_set(c1) or [a0]); B=set(near_set(c2) or [b0])
        dist={x:0 for x in A};prev={};pq=[(0,x) for x in A];hit=None
        while pq:
            d,u=heapq.heappop(pq)
            if u in B: hit=u;break
            if d>dist[u]: continue
            for v,w in adj[u].items():
                nd=d+w
                if nd<dist.get(v,1e18): dist[v]=nd;prev[v]=u;heapq.heappush(pq,(nd,v))
        if not hit: report.append(f'{lid}: no path {n1}-{n2}');continue
        seg=[hit]
        while seg[-1] in prev: seg.append(prev[seg[-1]])
        seg.reverse()
        L=sum(hav(p,q) for p,q in zip(seg,seg[1:]))
        if L>1.6*hav(c1,c2)+1000:
            report.append(f'{lid}: {n1}-{n2} detour {L/1000:.1f}km -> straight fallback')
            seg=[path[-1] if path else c1,c2];hit=None
        if not path: path=[seg[0]]
        path+=seg[1:];total+=sum(hav(p,q) for p,q in zip(seg,seg[1:]));skm[n2]=round(total/1000,3);prevend=hit
    simp=rdp(path,4)
    # chainage for simplified
    km=[0.0]
    for p,q in zip(simp,simp[1:]): km.append(km[-1]+hav(p,q)/1000)
    out[lid]={'coords':[[round(p[1],6),round(p[0],6)] for p in simp],'km':[round(k,4) for k in km],
              'stations':[{'name':n,'km':skm.get(n),'lat':round(c[0],6),'lon':round(c[1],6)} for n,_,c in snodes if n in skm]}
    report.append(f'{lid}: {len(path)} pts -> {len(simp)}, {km[-1]:.1f} km, stations {len(skm)}/{len(names)}')
# trams: export raw
trams=[]
for w in ALL:
    t=w.get('tags',{})
    if t.get('railway') in ('tram','light_rail') and not t.get('service'):
        g=[(p['lat'],p['lon']) for p in w.get('geometry',[])]
        if len(g)>1 and g[0][1]<132.6: trams.append([[round(p[1],6),round(p[0],6)] for p in rdp(g,3)])
out['hiroden']={'multi':trams}
json.dump(out,open('/tmp/osm/lines.json','w'),ensure_ascii=False,separators=(',',':'))
print('\n'.join(report))
