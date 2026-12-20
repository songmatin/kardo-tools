import re,sys,json,html as H
def parse(path):
    h=open(path,encoding='utf-8').read()
    title=re.search(r'<h1[^>]*>(.*?)</h1>',h,re.S)
    body=h[h.find('<tbody id="data-table">'):]
    body=body[:body.find('</tbody>')]
    rows=[]
    for tr in re.findall(r'<tr([^>]*)>(.*?)</tr>',body,re.S):
        cls=re.search(r'class="([^"]*)"',tr[0]); cls=cls.group(1).strip() if cls else ''
        tds=re.findall(r'<td([^>]*)>(.*?)</td>',tr[1],re.S)
        cells=[]
        for a,c in tds:
            t=re.sub(r'<[^>]+>',' ',c); t=H.unescape(re.sub(r'\s+',' ',t)).strip()
            links=re.findall(r'train-timetable/(\d+)',c)
            cells.append((t,links[0] if links else None,a))
        rows.append((cls,cells))
    return rows
if __name__=='__main__':
    rows=parse(sys.argv[1])
    for cls,cells in rows:
        print(cls,'|',[c[0] for c in cells[:6]], len(cells))
