#!/usr/bin/env python3
"""Makes webcert/src/base.table from the definition of the curve alone, with nothing but Python.

    python tools/base_table.py            writes the file
    python tools/base_table.py --check    says whether the file is right

The table holds every sum of the six points 2^(64 i) * G, i from 0 to 5: entry m-1 is the sum over the bits of m. Each is
x then y, 48 bytes each, big-endian. SEC 2, version 2.0, section 2.5.1 gives the numbers below."""
import pathlib
import sys

P = 2**384 - 2**128 - 2**96 + 2**32 - 1
N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFC7634D81F4372DDF581A0DB248B0A77AECEC196ACCC52973
G = (
    0xAA87CA22BE8B05378EB1C71EF320AD746E1D3B628BA79B9859F741E082542A385502F25DBF55296C3A545E3872760AB7,
    0x3617DE4A96262C6F5D9E98BF9292DC29F8F41DBD289A147CE9DA3113B5F0B8C00A60B1CE1D7E819D7A431D7C90EA0E5F,
)


def add(p, q):
    if p is None:
        return q
    if q is None:
        return p
    if p[0] == q[0] and (p[1] + q[1]) % P == 0:
        return None
    if p == q:
        m = (3 * p[0] * p[0] - 3) * pow(2 * p[1], -1, P) % P
    else:
        m = (q[1] - p[1]) * pow(q[0] - p[0], -1, P) % P
    x = (m * m - p[0] - q[0]) % P
    return x, (m * (p[0] - x) - p[1]) % P


def times(k, p):
    r = None
    while k:
        if k & 1:
            r = add(r, p)
        p = add(p, p)
        k >>= 1
    return r


assert times(N, G) is None, "the order of the base point"
teeth = [times(1 << (64 * i), G) for i in range(6)]
table = b""
for m in range(1, 64):
    s = None
    for i in range(6):
        if m >> i & 1:
            s = add(s, teeth[i])
    table += s[0].to_bytes(48, "big") + s[1].to_bytes(48, "big")

file = pathlib.Path(__file__).parent.parent / "webcert" / "src" / "base.table"
if "--check" in sys.argv:
    same = file.read_bytes() == table
    print("the same" if same else "NOT the same")
    sys.exit(not same)
file.write_bytes(table)
