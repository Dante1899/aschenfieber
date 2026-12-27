#!/usr/bin/env python3
# Baut aus dem amtlichen 3D-Gebäudemodell (LoD2, CityGML) der Bayerischen Vermessungsverwaltung die Bebauung um das
# Schloss Johannisburg für Kapitel 1: Grundrisse, Wandflächen, Dachflächen und das Raster des Spielfelds.
# Quelle: https://geodaten.bayern.de/opengeodata/ (Lizenz CC BY 4.0), Kacheln 510_5536, 510_5534, 508_5536, 508_5534.
# Aufruf:  python3 tools/geodaten.py <kachel.gml|zwischenstand.json> ...   -> schreibt web/js/citygeo.js und gibt das Raster aus
import sys, json, math, os
import xml.etree.ElementTree as ET
LAT, LON, RAD = 49.9760, 9.1415, 330.0
W, H, CELL = 82, 72, 3.0
X0, Z0 = 143.65, 32.0            # Spielkoordinate = gedrehte Lage + Versatz: Schlossportal in Spalte 46, Schlossfront an der Unterkante von Zeile 28
def utm32(lat, lon):
    a=6378137.0; f=1/298.257222101; k0=0.9996; e2=f*(2-f); ep2=e2/(1-e2); lon0=math.radians(9)
    la=math.radians(lat); lo=math.radians(lon); N=a/math.sqrt(1-e2*math.sin(la)**2); T=math.tan(la)**2; C=ep2*math.cos(la)**2; A=(lo-lon0)*math.cos(la)
    M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*la-(3*e2/8+3*e2**2/32+45*e2**3/1024)*math.sin(2*la)+(15*e2**2/256+45*e2**3/1024)*math.sin(4*la)-(35*e2**3/3072)*math.sin(6*la))
    return (k0*N*(A+(1-T+C)*A**3/6+(5-18*T+T*T+72*C-58*ep2)*A**5/120)+500000, k0*(M+N*math.tan(la)*(A*A/2+(5-T+9*C+4*C*C)*A**4/24+(61-58*T+T*T+600*C-330*ep2)*A**6/720)))
CX, CY = utm32(LAT, LON)
def extract(src):
    B='{http://www.opengis.net/citygml/building/1.0}'; G='{http://www.opengis.net/gml}'; res=[]
    for ev, el in ET.iterparse(src, events=('end',)):
        if el.tag != B+'Building': continue
        o={'ground':[], 'wall':[], 'roof':[]}
        for kind, tag in (('ground','GroundSurface'),('wall','WallSurface'),('roof','RoofSurface')):
            for s in el.iter(B+tag):
                for pl in s.iter(G+'posList'):
                    v=[float(t) for t in pl.text.split()]; o[kind].append([[round(v[i]-CX,2),round(v[i+1]-CY,2),round(v[i+2],2)] for i in range(0,len(v),3)])
        pts=[p for poly in o['ground'] for p in poly]
        if pts and math.hypot(sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts)) < RAD:
            h=el.find(B+'measuredHeight'); fn=el.find(B+'function'); nm=el.find(G+'name')
            res.append({'id': el.get(G+'id'), 'h': float(h.text) if h is not None else 0, 'fn': fn.text if fn is not None else '', 'name': nm.text if nm is not None else '', **o})
        el.clear()
    return res
B=[]
for f in sys.argv[1:]:
    if f.endswith('.json'): d=json.load(open(f)); B += d['b'] if isinstance(d, dict) else d
    else: B += extract(f)
TH = math.radians(-124.15); c_, s_ = math.cos(TH), math.sin(TH)   # das Schloss steht danach gerade im Raster, seine Stadtseite zeigt im Plan nach unten
def G2(p): return (p[0]*c_-p[1]*s_ + X0, -(p[0]*s_+p[1]*c_) + Z0)
def GV(nx, ny): return (nx*c_-ny*s_, -(nx*s_+ny*c_))
def inpoly(x, z, ring):
    ins=False; n=len(ring); j=n-1
    for i in range(n):
        xi,zi=ring[i]; xj,zj=ring[j]
        if (zi>z)!=(zj>z) and x < (xj-xi)*(z-zi)/(zj-zi)+xi: ins=not ins
        j=i
    return ins
def dseg(x,z,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]; l=dx*dx+dz*dz; t=0 if l==0 else max(0,min(1,((x-a[0])*dx+(z-a[1])*dz)/l)); return math.hypot(x-a[0]-t*dx, z-a[1]-t*dz)
CHURCH=('St. Agatha','St. Elisabeth','Christuskirche','Unsere Liebe Frau','Kunsthalle Jesuitenkirche','Kapuzienerkloster')
out=[]
for b in B:
    nm=b.get('name') or ''
    if 'Schlosskapelle' in nm: continue                       # das Schloss baut das Spiel selbst
    g0=min(p[2] for poly in b['ground'] for p in poly)
    rings=[[G2(p) for p in poly[:-1]] for poly in b['ground']]
    xs=[p[0] for r in rings for p in r]; zs=[p[1] for r in rings for p in r]
    if b['fn'].startswith('5100') and min(xs) > 60 and max(xs) < 215 and min(zs) > 0 and max(zs) < 110: continue   # Grabenmauern am Schloss: eigener Graben
    area=sum(abs(sum(r[i][0]*r[(i+1)%len(r)][1]-r[(i+1)%len(r)][0]*r[i][1] for i in range(len(r))))/2 for r in rings)
    top=max([p[2] for poly in b['roof'] for p in poly] or [g0+b['h']])-g0
    kind='hall' if 'Stadthalle' in nm else 'church' if nm in CHURCH or b['fn'] in ('31001_3041','31001_3040') else 'wall' if b['fn'].startswith('5100') else 'shed' if top < 4.6 or (b['fn']=='31001_9998' and area < 70) else 'public' if nm or b['fn'].startswith('31001_3') or area > 900 else 'house'
    out.append({'n': nm, 'k': kind, 'g0': g0, 't': top, 'rings': rings, 'bb': (min(xs),min(zs),max(xs),max(zs)), 'src': b, 'area': area})
def inside_any(x, z, skip=None, minh=0):
    for o in out:
        if o is skip or o['t'] < minh: continue
        bb=o['bb']
        if x<bb[0] or x>bb[2] or z<bb[1] or z>bb[3]: continue
        if any(inpoly(x,z,r) for r in o['rings']): return o
    return None
def near_any(x, z, d):
    for o in out:
        bb=o['bb']
        if x<bb[0]-d or x>bb[2]+d or z<bb[1]-d or z>bb[3]+d: continue
        for r in o['rings']:
            if inpoly(x,z,r) or any(dseg(x,z,r[i],r[(i+1)%len(r)])<d for i in range(len(r))): return True
    return False
# ---------- Raster des Spielfelds ----------
g=[['#']*W for _ in range(H)]
def put(c,r,ch): g[r][c]=ch
for r in range(1,29):
    for c in range(31,62): put(c,r,'%')
for r in range(24,28):
    for c in range(40,52): put(c,r,'.')
put(46,28,'R')
for r in (29,30):
    for c in list(range(31,34))+list(range(59,62)): put(c,r,'%')
for c,r in ((32,29),(60,29),(32,2),(60,2)): put(c,r,'J')
for r in range(1,33):
    for c in list(range(27,31))+list(range(62,65)): put(c,r,'~')
for r in range(29,33):
    for c in range(31,62):
        if g[r][c]=='#': put(c,r,'~')
    put(46,r,'.')
PLAY=(6,29,71,68)   # Spalten und Zeilen, in denen der Platz begehbar sein darf
free=[[False]*W for _ in range(H)]; solidc=[[False]*W for _ in range(H)]
for r in range(H):
    for c in range(W):
        x,z=(c+0.5)*CELL,(r+0.5)*CELL
        solidc[r][c]=near_any(x,z,0.45)
        if g[r][c]=='#' and PLAY[0]<=c<=PLAY[2] and PLAY[1]<=r<=PLAY[3] and (r<=53 or c<=36) and not solidc[r][c]: free[r][c]=True
seen=set(); st=[(46,33)]
while st:
    c,r=st.pop()
    if (c,r) in seen or not (0<=c<W and 0<=r<H) or not free[r][c]: continue
    seen.add((c,r)); st += [(c+1,r),(c-1,r),(c,r+1),(c,r-1)]
for (c,r) in seen: put(c,r,'.')
# Felder, durch die eine Hauskante läuft, bleiben Boden: dort gilt die echte Kante, nicht das Rasterfeld
edge=[]
for r in range(PLAY[1], PLAY[3]+1):
    for c in range(PLAY[0], PLAY[2]+1):
        if g[r][c]=='#' and solidc[r][c] and any((c+dc,r+dr) in seen for dc in (-1,0,1) for dr in (-1,0,1)):
            if not all(inside_any((c+a)*CELL, (r+b_)*CELL) for a in (0.02,0.98) for b_ in (0.02,0.98)): edge.append((c,r))
for (c,r) in edge: put(c,r,'.')
ITEMS=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'geodaten-felder.json'))) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'geodaten-felder.json')) else {}
for ch, cells in ITEMS.items():
    for c,r in cells:
        if g[r][c] not in '.': print('WARNUNG: Feld', ch, c, r, 'liegt auf', g[r][c])
        put(c,r,ch)
walk=[((c+0.5)*CELL,(r+0.5)*CELL) for (c,r) in seen]
# ---------- Wände, Giebel, Dächer ----------
def clip_above(poly, y):   # Teil eines Wandvielecks oberhalb der Höhe y
    res=[]; n=len(poly)
    for i in range(n):
        a=poly[i]; b=poly[(i+1)%n]; ia=a[1]>=y; ib=b[1]>=y
        if ia: res.append(a)
        if ia!=ib: t=(y-a[1])/(b[1]-a[1]); res.append((a[0]+(b[0]-a[0])*t, y, a[2]+(b[2]-a[2])*t))
    return res
R2=lambda v: round(v,2)
flat=lambda poly: [R2(v) for p in poly for v in p]
nw=[0,0,0]; res=[]
for o in out:
    b=o['src']; g0=o['g0']; walls=[]; plain=[]; roofs=[]
    for poly in b['roof']:
        roofs.append(flat([(G2(p)[0], p[2]-g0, G2(p)[1]) for p in poly[:-1]]))
    for poly in b['wall']:
        P=poly[:-1]; n=len(P)
        if n<3: continue
        nx=ny=nz=0
        for i in range(n):
            a=P[i]; c=P[(i+1)%n]; nx+=(a[1]-c[1])*(a[2]+c[2]); ny+=(a[2]-c[2])*(a[0]+c[0]); nz+=(a[0]-c[0])*(a[1]+c[1])
        l=math.sqrt(nx*nx+ny*ny+nz*nz)
        if l<1e-6: continue
        gp=[(G2(p)[0], p[2]-g0, G2(p)[1]) for p in P]
        if abs(nz)/l > 0.25: plain.append(flat(gp)); continue
        hx,hz=GV(nx,ny); hl=math.hypot(hx,hz); hx/=hl; hz/=hl; tx,tz=-hz,hx
        ss=[p[0]*tx+p[2]*tz for p in gp]; ys=[p[1] for p in gp]; s0,s1=min(ss),max(ss); L=s1-s0; y0=min(ys)
        up=[p[1] for p in gp if p[1]>y0+0.4]; bot=[p[0]*tx+p[2]*tz for p in gp if p[1]<=y0+0.4]
        if not up or L<0.3: continue
        he=min(up); mid=((s0+s1)/2); off=gp[0][0]*hx+gp[0][2]*hz; mx=tx*mid+hx*off; mz=tz*mid+hz*off
        nb=inside_any(mx+hx*0.5, mz+hz*0.5, skip=o)
        if nb and nb['t'] >= max(ys)-0.6: plain.append(flat(gp)); continue   # Brandwand am Nachbarhaus: schlichte Fläche
        rect = y0 < 0.7 and he-y0 >= 2.3 and L >= 1.0 and (max(bot)-min(bot)) > L-0.35 and not nb and o['k'] not in ('wall',)
        if not rect: plain.append(flat(gp)); continue
        d=min(math.hypot(mx+hx*1.5-w[0], mz+hz*1.5-w[1]) for w in walk); d2=min(math.hypot(mx-hx*1.5-w[0], mz-hz*1.5-w[1]) for w in walk)
        near=False; ns=max(1, round(L/3))
        for k in range(ns):          # lange Wände: jede Fensterachse einzeln gegen den Platz prüfen
            sp=s0+(k+0.5)*L/ns; px=tx*sp+hx*off; pz=tz*sp+hz*off; cc=int((px+hx*1.5)/CELL); cr=int((pz+hz*1.5)/CELL); bf=bb_=1e9
            for r in range(cr-6, cr+7):
                for c in range(cc-6, cc+7):
                    if (c,r) in seen: bf=min(bf, math.hypot(px+hx*1.5-(c+0.5)*CELL, pz+hz*1.5-(r+0.5)*CELL)); bb_=min(bb_, math.hypot(px-hx*1.5-(c+0.5)*CELL, pz-hz*1.5-(r+0.5)*CELL))
            if bf < 16 and bf < bb_: near=True; break
        fl = 2 if near else 1 if d < 130 and d < d2 + 1.5 else 0
        if o['k']=='shed' and fl==1: fl=0
        nw[fl]+=1; walls.append([R2(mx), R2(mz), round(math.atan2(hx,hz),4), R2(L), R2(max(0,y0)), R2(he), fl])
        if max(ys)-he > 0.35:
            cp=clip_above(gp, he)
            if len(cp)>=3: plain.append(flat(cp))
    res.append({'n': o['n'], 'k': o['k'], 't': R2(o['t']), 'f': [flat(r) for r in o['rings']], 'w': walls, 'p': plain, 'r': roofs})
rows=[''.join(r) for r in g]
js='// Erzeugt von tools/geodaten.py aus dem LoD2-Gebäudemodell der Bayerischen Vermessungsverwaltung (www.geodaten.bayern.de, CC BY 4.0). Nicht von Hand ändern.\n'
js+='export const CITY_MAP = [\n'+''.join("  '"+r+"',\n" for r in rows)+'];\n'
js+='export const CITY_GEO = '+json.dumps({'b': res}, separators=(',',':'), ensure_ascii=False)+';\n'
dst=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'js', 'citygeo.js'); open(dst,'w').write(js)
for i,r in enumerate(rows): print('%2d %s' % (i, r))
print(len(res), 'Gebäude; Wände schlicht/fern/nah', nw, '; begehbare Felder', len(seen), '; Datei', round(len(js)/1024), 'kB')
