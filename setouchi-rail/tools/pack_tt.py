"""Pack trains.json into compact form, gzip, AES-GCM encrypt (PBKDF2-SHA256)."""
import json,gzip,os,sys,base64,datetime
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes
src,out,pw=sys.argv[1],sys.argv[2],sys.argv[3]
T=json.load(open(src))
stn=[];sidx={}
def si(n):
    if n not in sidx: sidx[n]=len(stn);stn.append(n)
    return sidx[n]
def m(t):
    if not t: return None
    h,mi=t.split(':');return int(h)*60+int(mi)
DATES=['20261222','20261223','20261224','20261225','20261226','20261227']
trains=[]
for t in T:
    seq=[];last=None
    for s in t['stops']:
        a=m(s.get('a'));d=m(s.get('d'))
        for k in ('a','d'):
            pass
        # wrap after midnight
        vals=[]
        for v in (a,d):
            if v is not None and last is not None and v<last-600: v+=1440
            if v is not None: last=v
            vals.append(v)
        seq.append([si(s['s']),vals[0],vals[1],1 if s.get('p') else 0])
    mask=sum(1<<DATES.index(d) for d in t['days'] if d in DATES)
    trains.append([t['no'],t['line'],t['dir'],t['type'],t['name'],t.get('dest',''),t.get('orig',''),mask,t.get('tid'),seq])
pack={'meta':{'source':'JR西日本 JRおでかけネット 区間時刻表 https://timetable.jr-odekake.net/','fetched':datetime.date.today().isoformat(),
 'dates':DATES,'note':'私人使用。依官方頁面聲明，未經許可不得轉載。','lines':{'sanyo':'2239/2240','kure':'2459/2460','hakubi':'2411/2415','seto':'2467/2468','shinkansen':'1796/2229'}},
 'stations':stn,'trains':trains}
raw=gzip.compress(json.dumps(pack,ensure_ascii=False,separators=(',',':')).encode())
salt=os.urandom(16);iv=os.urandom(12)
key=PBKDF2HMAC(algorithm=hashes.SHA256(),length=32,salt=salt,iterations=200000).derive(pw.encode())
ct=AESGCM(key).encrypt(iv,raw,None)
json.dump({'v':1,'kdf':'PBKDF2-SHA256','iter':200000,'salt':base64.b64encode(salt).decode(),'iv':base64.b64encode(iv).decode(),'data':base64.b64encode(ct).decode()},open(out,'w'))
print('packed',len(trains),'trains; gz',len(raw),'bytes; out',os.path.getsize(out))
