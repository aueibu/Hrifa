"""Compare a k 8 min-dim 2 result with the reference classes (2026-12-22).
usage: python3 cmp8_f2rat.py NEW_types8.json [REF=tables/types/typeflats_k8d2.json]
Pass = same number of maximal classes and a one-to-one match, each pair a linear image both ways (type_image)."""
import json, os, sys
from fractions import Fraction as F
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(here, "..", ".."))
from type_image import image

def load(p):
    return [([tuple(F(x) for x in a) for a in t["P"]], [tuple(F(x) for x in b) for b in t["Q"]])
            for t in json.load(open(p))["types"]]

def img(B, A):
    try:
        return image(B, A) is not None
    except ValueError:
        return image((B[1], B[0]), A) is not None

new = load(sys.argv[1])
ref = load(sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, "..", "types", "typeflats_k8d2.json"))
ok = len(new) == len(ref)
used = set()
for i, A in enumerate(new):
    m = [j for j, B in enumerate(ref) if img(B, A) and img(A, B)]
    print(f"new#{i} = ref {m}")
    ok &= len(m) == 1 and m[0] not in used
    used.update(m)
print("PASS" if ok and len(used) == len(ref) else "FAIL", f"({len(new)} new, {len(ref)} ref)")
