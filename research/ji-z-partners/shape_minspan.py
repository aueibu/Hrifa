"""shape_minspan.py (2026-12-22): for each 2-D shape in a shapes catalogue, the smallest span of a 1-D image
(x, y) -> a*x + b*y, |a|, |b| <= 60, that is still a genuine Z-pair (distinct notes, not a translate or mirror),
and the number of repeated intervals in the 2-D generic pair. usage: python3 shape_minspan.py tables/shapes9/shapes_catalog.json"""
import json, sys
from collections import Counter
from math import gcd
S=json.load(open(sys.argv[1]))
def ints(P): # unsigned interval multiset
    return Counter(abs(P[j]-P[i]) for i in range(len(P)) for j in range(i+1,len(P)))
def trivial(P,Q):
    for s in (1,-1):
        A=sorted(s*x for x in P); B=sorted(Q)
        if len({b-a for a,b in zip(A,B)})==1: return True
    return False
def coll(P2):  # repeated vector intervals (up to sign) in the 2-D generic pair
    c=Counter()
    for i in range(len(P2)):
        for j in range(i+1,len(P2)):
            v=(P2[j][0]-P2[i][0],P2[j][1]-P2[i][1])
            if v<(0,0): v=(-v[0],-v[1])
            c[v]+=1
    return sum(n-1 for n in c.values())
R=60
for t in S:
    if t["dim"]!=2: 
        print(f'{t["k"]} {t["name"]:14} dim {t["dim"]} (skip)'); continue
    P2,Q2=t["P"],t["Q"]; best=None
    for a in range(0,R+1):
        for b in range(-R,R+1):
            if (a,b)<=(0,0) or gcd(a,abs(b))!=1: continue
            P=[a*x+b*y for x,y in P2]; Q=[a*x+b*y for x,y in Q2]
            if len(set(P))<len(P) or len(set(Q))<len(Q) or trivial(P,Q): continue
            assert ints(P)==ints(Q)
            sp=max(max(P)-min(P),max(Q)-min(Q))
            if best is None or sp<best[0]: best=(sp,a,b)
    print(f'{t["k"]} {t["name"]:14} dim 2  collisions P {coll(P2):2} Q {coll(Q2):2}  min 1-D span {best}')
