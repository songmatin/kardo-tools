import sys,json,re,glob,os
sys.path.insert(0,'/tmp/tools')
from parse_lt import parse
LINES={'2239':('sanyo','down'),'2240':('sanyo','up'),'2459':('kure','down'),'2460':('kure','up'),
 '2411':('hakubi','down'),'2415':('hakubi','up'),'2467':('seto','down'),'2468':('seto','up'),
 '1796':('shinkansen','down'),'2229':('shinkansen','up')}
SHIN={'岡山','新倉敷','福山','新尾道','三原','東広島','広島','相生','新岩国'}
tm=re.compile(r'^(\d{1,2}):(\d{2})$')
trains={}
for f in sorted(glob.glob('/tmp/jr/raw/*.html')):
    lid,date=os.path.basename(f)[:-5].split('_')
    line,dr=LINES[lid]
    rows=parse(f)
    head={}
    for cls,c in rows[:8]:
        head[c[0][0] or 'no']=c
    ncol=len(rows[0][1])
    # station rows
    srows=[];last=None
    for cls,c in rows:
        lab=c[0][0]; kind=c[1][0] if len(c)>1 else ''
        if kind in ('着','発') :
            st=lab or last; last=st
            srows.append((st,kind,c))
        elif lab and lab not in ('列車番号','列車種別','列車名','運転日注意','列車詳細','前の時刻表','始発','終着','次の時刻表') and not lab.endswith('のりば'):
            pass
    for j in range(2,ncol):
        no=rows[0][1][j][0]
        typ=head['列車種別'][j][0]; name=head['列車名'][j][0]; gou=head['no'][j][0] if 'no' in head else ''
        note=head.get('運転日注意',[None]*0)
        nt=note[j][0] if note else ''
        tid=head['列車詳細'][j][1] if '列車詳細' in head else None
        orig=next((c[j][0] for cls,c in rows if c[0][0]=='始発'),'')
        dest=next((c[j][0] for cls,c in rows if c[0][0]=='終着'),'')
        stops={};order=[]
        for st,kind,c in srows:
            v=c[j][0]
            if line=='shinkansen' and st not in SHIN: continue
            m=tm.match(v)
            if st not in stops:
                stops[st]={'s':st}; order.append(st)
            if m:
                stops[st]['a' if kind=='着' else 'd']=f"{int(m.group(1)):02d}:{m.group(2)}"
            elif v=='レ':
                stops[st]['p']=1
            else:
                stops[st].setdefault('x',v)
        seq=[]
        for st in order:
            s=stops[st]
            if 'a' in s or 'd' in s or 'p' in s:
                seq.append({k:v for k,v in s.items() if k!='x'})
        # trim: need >=2 timed
        timed=[s for s in seq if 'a' in s or 'd' in s]
        if len(timed)<2: continue
        # drop pass entries at ends
        while seq and 'p' in seq[0] and 'd' not in seq[0]: seq.pop(0)
        while seq and 'p' in seq[-1] and 'a' not in seq[-1]: seq.pop()
        key=(line,dr,no,json.dumps(seq,ensure_ascii=False))
        t=trains.setdefault(key,{'no':no,'line':line,'dir':dr,'type':typ,'name':(name+(f' {gou}號' if gou and name else '')).strip(),
             'orig':orig,'dest':dest,'note':nt,'tid':tid,'stops':seq,'days':[]})
        if date not in t['days']: t['days'].append(date)
out=list(trains.values())
out.sort(key=lambda t:(t['line'],t['dir'],(t['stops'][0].get('d') or t['stops'][0].get('a') or '')))
print(len(out))
import collections
print(collections.Counter((t['line'],t['dir']) for t in out))
print(collections.Counter(len(t['days']) for t in out))
json.dump(out,open('/tmp/jr/trains.json','w'),ensure_ascii=False,separators=(',',':'))
print(os.path.getsize('/tmp/jr/trains.json'))
