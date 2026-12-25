//! ECDSA over P-384 for keys that stay the same, made for the contract's budget.
//!
//! A certificate authority signs millions of certificates with one key, so the expensive part, the multiples of that
//! key, is computed once (`table`) and kept. A check then needs 64 doublings and at most 128 additions.
//! Everything here works on public data, so no step tries to hide its timing.

pub type Fe = [u32; 12];

/// Points a table holds: every sum of the six multiples 2^(64 i) * Q, without the empty one.
pub const POINTS: usize = 63;
/// Bytes of a table: x then y of each point, big-endian.
pub const TABLE: usize = POINTS * 96;

/// The table of the curve's own base point. `scripts/base_table.py` makes the same bytes in another language.
static BASE: &[u8; TABLE] = include_bytes!("base.table");

const P: Fe = [
    0xffffffff, 0, 0, 0xffffffff, 0xfffffffe, !0, !0, !0, !0, !0, !0, !0,
];
const N: Fe = [
    0xccc52973, 0xecec196a, 0x48b0a77a, 0x581a0db2, 0xf4372ddf, 0xc7634d81, !0, !0, !0, !0, !0, !0,
];
const B: Fe = [
    0xd3ec2aef, 0x2a85c8ed, 0x8a2ed19d, 0xc656398d, 0x5013875a, 0x0314088f, 0xfe814112, 0x181d9c6e,
    0xe3f82d19, 0x988e056b, 0xe23ee7e4, 0xb3312fa7,
];
const ZERO: Fe = [0; 12];
const ONE: Fe = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

pub fn from_be(b: &[u8]) -> Fe {
    let mut r = ZERO;
    for (i, w) in r.iter_mut().enumerate() {
        let o = 44 - 4 * i;
        *w = u32::from_be_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]]);
    }
    r
}

pub fn to_be(a: &Fe, out: &mut [u8]) {
    for (i, w) in a.iter().enumerate() {
        let o = 44 - 4 * i;
        out[o..o + 4].copy_from_slice(&w.to_be_bytes());
    }
}

fn is_zero(a: &Fe) -> bool {
    a.iter().all(|w| *w == 0)
}

fn less(a: &Fe, b: &Fe) -> bool {
    for i in (0..12).rev() {
        if a[i] != b[i] {
            return a[i] < b[i];
        }
    }
    false
}

/// a - b, and whether it went below zero.
fn sub_raw(a: &Fe, b: &Fe) -> (Fe, bool) {
    let mut r = ZERO;
    let mut borrow = 0i64;
    for i in 0..12 {
        let t = (a[i] as i64).wrapping_sub(b[i] as i64).wrapping_add(borrow);
        r[i] = t as u32;
        borrow = t >> 32;
    }
    (r, borrow != 0)
}

/// a + b, and the carry.
fn add_raw(a: &Fe, b: &Fe) -> (Fe, bool) {
    let mut r = ZERO;
    let mut c = 0u64;
    for i in 0..12 {
        let t = (a[i] as u64).wrapping_add(b[i] as u64).wrapping_add(c);
        r[i] = t as u32;
        c = t >> 32;
    }
    (r, c != 0)
}

fn add(a: &Fe, b: &Fe) -> Fe {
    let (r, carry) = add_raw(a, b);
    if carry || !less(&r, &P) {
        sub_raw(&r, &P).0
    } else {
        r
    }
}

fn sub(a: &Fe, b: &Fe) -> Fe {
    let (r, below) = sub_raw(a, b);
    if below {
        add_raw(&r, &P).0
    } else {
        r
    }
}

#[inline(always)]
fn wide(a: &Fe, b: &Fe) -> [u32; 24] {
    let mut r = [0u32; 24];
    for i in 0..12 {
        let x = a[i] as u64;
        let mut c = 0u64;
        for j in 0..12 {
            // At most (2^32-1)^2 + 2(2^32-1) = 2^64-1, so this never overflows.
            let t = x
                .wrapping_mul(b[j] as u64)
                .wrapping_add(r[i + j] as u64)
                .wrapping_add(c);
            r[i + j] = t as u32;
            c = t >> 32;
        }
        r[i + 12] = c as u32;
    }
    r
}

/// The reduction of FIPS 186, column by column.
fn reduce(a: &[u32; 24]) -> Fe {
    let w = |i: usize| a[i] as i64;
    let (a12, a13, a14, a15, a16, a17) = (w(12), w(13), w(14), w(15), w(16), w(17));
    let (a18, a19, a20, a21, a22, a23) = (w(18), w(19), w(20), w(21), w(22), w(23));
    let col = [
        w(0) + a12 + a21 + a20 - a23,
        w(1) + a13 + a22 + a23 - a12 - a20,
        w(2) + a14 + a23 - a13 - a21,
        w(3) + a15 + a12 + a20 + a21 - a14 - a22 - a23,
        w(4) + 2 * a21 + a16 + a13 + a12 + a20 + a22 - a15 - 2 * a23,
        w(5) + 2 * a22 + a17 + a14 + a13 + a21 + a23 - a16,
        w(6) + 2 * a23 + a18 + a15 + a14 + a22 - a17,
        w(7) + a19 + a16 + a15 + a23 - a18,
        w(8) + a20 + a17 + a16 - a19,
        w(9) + a21 + a18 + a17 - a20,
        w(10) + a22 + a19 + a18 - a21,
        w(11) + a23 + a20 + a19 - a22,
    ];
    let mut r = ZERO;
    let mut c = 0i64;
    for i in 0..12 {
        c = c.wrapping_add(col[i]);
        r[i] = c as u32;
        c >>= 32;
    }
    // What is left above 2^384 is a small number, and 2^384 = 2^128 + 2^96 - 2^32 + 1 here.
    while c != 0 {
        let k = c;
        c = 0;
        for (i, x) in r.iter_mut().enumerate() {
            c = c.wrapping_add(*x as i64);
            match i {
                0 | 3 | 4 => c = c.wrapping_add(k),
                1 => c = c.wrapping_sub(k),
                _ => {}
            }
            *x = c as u32;
            c >>= 32;
        }
    }
    if less(&r, &P) {
        r
    } else {
        sub_raw(&r, &P).0
    }
}

fn mul(a: &Fe, b: &Fe) -> Fe {
    reduce(&wide(a, b))
}
fn sqr(a: &Fe) -> Fe {
    reduce(&wide(a, a))
}

/// a^(p-2)
fn invert(a: &Fe) -> Fe {
    let e = sub_raw(&P, &[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).0;
    let mut r = ONE;
    for i in (0..384).rev() {
        r = sqr(&r);
        if e[i / 32] >> (i % 32) & 1 == 1 {
            r = mul(&r, a);
        }
    }
    r
}

/// a * b mod n, one bit at a time over the high half. Used three times in a check, so it may be plain.
fn mul_n(a: &Fe, b: &Fe) -> Fe {
    let t = wide(a, b);
    let mut r = ZERO;
    for i in (0..768).rev() {
        let mut c = t[i / 32] >> (i % 32) & 1;
        for x in r.iter_mut() {
            let n = *x >> 31;
            *x = (*x << 1) | c;
            c = n;
        }
        if c == 1 || !less(&r, &N) {
            r = sub_raw(&r, &N).0;
        }
    }
    r
}

#[derive(Clone, Copy)]
pub struct Affine {
    x: Fe,
    y: Fe,
}

#[derive(Clone, Copy)]
struct Point {
    x: Fe,
    y: Fe,
    z: Fe,
}
const NOWHERE: Point = Point {
    x: ONE,
    y: ONE,
    z: ZERO,
};

impl Point {
    fn double(&self) -> Point {
        if is_zero(&self.z) {
            return *self;
        }
        let delta = sqr(&self.z);
        let gamma = sqr(&self.y);
        let beta = mul(&self.x, &gamma);
        let t = mul(&sub(&self.x, &delta), &add(&self.x, &delta));
        let alpha = add(&add(&t, &t), &t);
        let beta2 = add(&beta, &beta);
        let beta4 = add(&beta2, &beta2);
        let x = sub(&sqr(&alpha), &add(&beta4, &beta4));
        let z = sub(&sub(&sqr(&add(&self.y, &self.z)), &gamma), &delta);
        let gg = sqr(&gamma);
        let gg2 = add(&gg, &gg);
        let gg4 = add(&gg2, &gg2);
        let y = sub(&mul(&alpha, &sub(&beta4, &x)), &add(&gg4, &gg4));
        Point { x, y, z }
    }

    fn plus(&self, q: &Affine) -> Point {
        if is_zero(&self.z) {
            return Point {
                x: q.x,
                y: q.y,
                z: ONE,
            };
        }
        let zz = sqr(&self.z);
        let u = mul(&q.x, &zz);
        let s = mul(&mul(&q.y, &self.z), &zz);
        let h = sub(&u, &self.x);
        let r = sub(&s, &self.y);
        if is_zero(&h) {
            return if is_zero(&r) { self.double() } else { NOWHERE };
        }
        let hh = sqr(&h);
        let hhh = mul(&hh, &h);
        let v = mul(&self.x, &hh);
        let x = sub(&sub(&sqr(&r), &hhh), &add(&v, &v));
        let y = sub(&mul(&r, &sub(&v, &x)), &mul(&self.y, &hhh));
        Point {
            x,
            y,
            z: mul(&self.z, &h),
        }
    }
}

/// Reads a point and refuses one that is not on the curve.
pub fn on_curve(x: &Fe, y: &Fe) -> Option<Affine> {
    if !less(x, &P) || !less(y, &P) {
        return None;
    }
    let x3 = mul(&sqr(x), x);
    let three = add(&add(x, x), x);
    let right = add(&sub(&x3, &three), &B);
    (sqr(y) == right).then_some(Affine { x: *x, y: *y })
}

/// Computes the table of a key. Costs about as much as one ordinary check, once in the life of the key.
pub fn table(q: &Affine, out: &mut [u8; TABLE]) {
    let mut p = [NOWHERE; POINTS];
    let mut t = Point {
        x: q.x,
        y: q.y,
        z: ONE,
    };
    let mut base = [*q; 6];
    let mut lone = [t; 6];
    for (i, l) in lone.iter_mut().enumerate() {
        if i > 0 {
            for _ in 0..64 {
                t = t.double();
            }
        }
        *l = t;
    }
    // The six multiples first, with one inversion for all of them.
    flatten(&lone, |i, a| base[i] = a);
    for m in 1..=POINTS {
        let top = (usize::BITS - 1 - m.leading_zeros()) as usize;
        let rest = m & !(1 << top);
        p[m - 1] = if rest == 0 {
            Point {
                x: base[top].x,
                y: base[top].y,
                z: ONE,
            }
        } else {
            p[rest - 1].plus(&base[top])
        };
    }
    flatten(&p, |i, a| {
        to_be(&a.x, &mut out[i * 96..i * 96 + 48]);
        to_be(&a.y, &mut out[i * 96 + 48..i * 96 + 96]);
    });
}

/// Brings many points to z = 1 with one inversion.
fn flatten<const K: usize>(p: &[Point; K], mut give: impl FnMut(usize, Affine)) {
    let mut run = [ONE; K];
    let mut acc = ONE;
    for i in 0..K {
        run[i] = acc;
        acc = mul(&acc, &p[i].z);
    }
    let mut inv = invert(&acc);
    for i in (0..K).rev() {
        let zi = mul(&inv, &run[i]);
        inv = mul(&inv, &p[i].z);
        let zz = sqr(&zi);
        give(
            i,
            Affine {
                x: mul(&p[i].x, &zz),
                y: mul(&p[i].y, &mul(&zz, &zi)),
            },
        );
    }
}

fn pick(t: &[u8], m: usize) -> Affine {
    let o = (m - 1) * 96;
    Affine {
        x: from_be(&t[o..o + 48]),
        y: from_be(&t[o + 48..o + 96]),
    }
}

fn teeth(k: &Fe, j: usize) -> usize {
    let mut m = 0;
    for i in 0..6 {
        let b = i * 64 + j;
        m |= ((k[b / 32] >> (b % 32) & 1) as usize) << i;
    }
    m
}

/// Checks a signature (r, s) on the digest `e`. `w` is 1/s mod n, found by the caller and proved here with one product.
pub fn verify(key: &[u8; TABLE], e: &Fe, r: &Fe, s: &Fe, w: &Fe) -> bool {
    if is_zero(r)
        || is_zero(s)
        || !less(r, &N)
        || !less(s, &N)
        || !less(w, &N)
        || mul_n(s, w) != ONE
    {
        return false;
    }
    let u1 = mul_n(e, w);
    let u2 = mul_n(r, w);
    let mut p = NOWHERE;
    for j in (0..64).rev() {
        p = p.double();
        let (a, b) = (teeth(&u1, j), teeth(&u2, j));
        if a > 0 {
            p = p.plus(&pick(BASE, a));
        }
        if b > 0 {
            p = p.plus(&pick(key, b));
        }
    }
    if is_zero(&p.z) {
        return false;
    }
    // x/z^2 = r, or r + n when that is still below p.
    let zz = sqr(&p.z);
    if mul(r, &zz) == p.x {
        return true;
    }
    let (rn, carry) = add_raw(r, &N);
    !carry && less(&rn, &P) && mul(&rn, &zz) == p.x
}
