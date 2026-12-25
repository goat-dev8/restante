//! The arithmetic of this crate against two others: the `p384` crate, and the test vectors of Project Wycheproof, which
//! collect the mistakes that real implementations have made.
use p384::{
    ecdsa::{signature::hazmat::PrehashVerifier, Signature, VerifyingKey},
    elliptic_curve::{ops::Reduce, sec1::ToEncodedPoint, PrimeField},
    AffinePoint, ProjectivePoint, Scalar, U384,
};
use sha2::{Digest, Sha384};
use webcert::{
    der,
    p384::{from_be, on_curve, table, to_be, verify, POINTS, TABLE},
};

const N: [u8; 48] = [
    0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    0xff, 0xff, 0xff, 0xff, 0xff, 0xc7, 0x63, 0x4d, 0x81, 0xf4, 0x37, 0x2d, 0xdf, 0x58, 0x1a, 0x0d, 0xb2, 0x48, 0xb0,
    0xa7, 0x7a, 0xec, 0xec, 0x19, 0x6a, 0xcc, 0xc5, 0x29, 0x73,
];

fn hex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}
/// Numbers that look random and are the same every time.
struct Roll(u64);
impl Roll {
    fn bytes(&mut self) -> [u8; 48] {
        core::array::from_fn(|_| {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 24) as u8
        })
    }
    fn scalar(&mut self) -> Scalar {
        <Scalar as Reduce<U384>>::reduce_bytes(&self.bytes().into())
    }
}
fn point(p: &ProjectivePoint) -> [u8; 96] {
    AffinePoint::from(*p).to_encoded_point(false).as_bytes()[1..].try_into().unwrap()
}
fn comb(xy: &[u8; 96]) -> Option<Box<[u8; TABLE]>> {
    let q = on_curve(&from_be(&xy[..48]), &from_be(&xy[48..]))?;
    let mut t = Box::new([0u8; TABLE]);
    table(&q, &mut t);
    Some(t)
}
fn one_over(s: &[u8; 48]) -> [u8; 48] {
    let s = Option::<Scalar>::from(Scalar::from_repr((*s).into()));
    s.and_then(|s| Option::<Scalar>::from(s.invert())).map_or([1; 48], |i| i.to_repr().into())
}
fn says(t: &[u8; TABLE], e: &[u8], r: &[u8; 48], s: &[u8; 48], w: &[u8; 48]) -> bool {
    verify(t, &from_be(e), &from_be(r), &from_be(s), &from_be(w))
}

#[test]
fn it_gives_the_answers_of_project_wycheproof() {
    let (mut last, mut comb_of) = (String::new(), None);
    let mut count = (0, 0);
    for line in include_str!("wycheproof.txt").lines().filter(|l| !l.starts_with('#')) {
        let [key, msg, sig, want] = line.split('|').collect::<Vec<_>>()[..] else { panic!("{line}") };
        if key != last {
            (last, comb_of) = (key.into(), comb(&hex(key).try_into().unwrap()));
        }
        let t = comb_of.as_ref().expect("a point of the curve");
        let e = Sha384::digest(hex(msg));
        let got = der::ecdsa(&hex(sig)).is_some_and(|(r, s)| says(t, &e, &r, &s, &one_over(&s)));
        assert_eq!(got, want == "v", "{line}");
        *(if got { &mut count.0 } else { &mut count.1 }) += 1;
    }
    assert_eq!(count, (194, 310));
}

#[test]
fn it_agrees_with_the_p384_crate_about_random_signatures() {
    let mut roll = Roll(20_261_225);
    for i in 0..400 {
        let (d, k, e) = (roll.scalar(), roll.scalar(), roll.bytes());
        let q = ProjectivePoint::GENERATOR * d;
        let r = <Scalar as Reduce<U384>>::reduce_bytes(
            &AffinePoint::from(ProjectivePoint::GENERATOR * k).to_encoded_point(false).x().unwrap().to_owned(),
        );
        let s = k.invert().unwrap() * (<Scalar as Reduce<U384>>::reduce_bytes(&e.into()) + r * d);
        let (mut r, s): ([u8; 48], [u8; 48]) = (r.to_repr().into(), s.to_repr().into());
        if i % 2 == 1 {
            r[i % 48] ^= 1 << (i % 8);
        }
        let xy = point(&q);
        let theirs = Signature::from_scalars(r, s).is_ok_and(|sig| {
            let key = VerifyingKey::from_affine(q.into()).unwrap();
            key.verify_prehash(&e, &sig).is_ok()
        });
        assert_eq!(theirs, i % 2 == 0);
        assert_eq!(says(&comb(&xy).unwrap(), &e, &r, &s, &one_over(&s)), theirs, "{i}");
    }
}

#[test]
fn the_edges_of_every_number_are_refused_or_right() {
    let xy = point(&(ProjectivePoint::GENERATOR * Scalar::from(7u64)));
    let (t, key) = (comb(&xy).unwrap(), VerifyingKey::from_sec1_bytes(&[&[4], &xy[..]].concat()).unwrap());
    let mut one = [0u8; 48];
    one[47] = 1;
    let mut less = N;
    less[47] -= 1;
    let edges = [[0u8; 48], one, less, N, [0xff; 48]];
    for e in edges {
        for r in edges {
            for s in edges {
                let theirs = Signature::from_scalars(r, s).is_ok_and(|sig| key.verify_prehash(&e, &sig).is_ok());
                assert_eq!(says(&t, &e, &r, &s, &one_over(&s)), theirs);
                // The hint is only a help. A wrong one never turns no into yes.
                for w in edges {
                    assert!(!says(&t, &e, &r, &s, &w) || theirs);
                }
            }
        }
    }
}

#[test]
fn a_signature_has_one_form_of_s() {
    // s and s + n mean the same to the arithmetic, so a number above the order has to be refused by looking at it.
    let (d, k, one) = (Scalar::from(7u64), Scalar::from(11u64), Scalar::ONE);
    let nonce = AffinePoint::from(ProjectivePoint::GENERATOR * k).to_encoded_point(false);
    let r = <Scalar as Reduce<U384>>::reduce_bytes(nonce.x().unwrap());
    let e: [u8; 48] = (k * one - r * d).to_repr().into();
    let t = comb(&point(&(ProjectivePoint::GENERATOR * d))).unwrap();
    let (r, s): ([u8; 48], [u8; 48]) = (r.to_repr().into(), one.to_repr().into());
    assert!(says(&t, &e, &r, &s, &s));
    let mut above = N;
    above[47] += 1;
    assert!(!says(&t, &e, &r, &above, &s));
}

#[test]
fn a_table_holds_the_sums_it_should() {
    // For the base point too: these bytes decide who gets paid.
    let mut g = [0u8; TABLE];
    let xy = point(&ProjectivePoint::GENERATOR);
    table(&on_curve(&from_be(&xy[..48]), &from_be(&xy[48..])).unwrap(), &mut g);
    assert_eq!(&g[..], include_bytes!("../src/base.table"));
    let step = |i: usize| (0..64 * i).fold(ProjectivePoint::GENERATOR, |p, _| p + p);
    let teeth: Vec<_> = (0..6).map(step).collect();
    for m in 1..=POINTS {
        let sum = (0..6).filter(|i| m >> i & 1 == 1).fold(ProjectivePoint::IDENTITY, |a, i| a + teeth[i]);
        assert_eq!(g[(m - 1) * 96..m * 96], point(&sum), "{m}");
    }
}

#[test]
fn only_points_of_the_curve_are_keys() {
    let mut xy = point(&(ProjectivePoint::GENERATOR * Scalar::from(5u64)));
    assert!(comb(&xy).is_some());
    xy[95] ^= 1;
    assert!(comb(&xy).is_none());
    assert!(comb(&[0; 96]).is_none());
    assert!(comb(&[0xff; 96]).is_none(), "numbers above the prime");
}

#[test]
fn numbers_survive_a_round_trip() {
    let mut roll = Roll(7);
    for _ in 0..50 {
        let (b, mut out) = (roll.bytes(), [0u8; 48]);
        to_be(&from_be(&b), &mut out);
        assert_eq!(b, out);
    }
}

#[test]
fn dates_are_real_dates() {
    let at = |s: &str| der::time(0x17, s.as_bytes());
    assert_eq!(at("261225000000Z"), Some(1_798_156_800));
    assert_eq!(der::time(0x18, b"20261225000000Z"), Some(1_798_156_800));
    assert_eq!((at("280229000000Z").is_some(), at("270229000000Z")), (true, None), "leap years");
    for bad in [
        "270231000000Z",
        "270431000000Z",
        "271301000000Z",
        "270001000000Z",
        "270100000000Z",
        "270101240000Z",
        "270101006000Z",
        "270101000060Z",
        "270101000000 ",
        "2701010000Z",
        "27010100000xZ",
        "990101000000Z",
    ] {
        assert_eq!(at(bad), None, "{bad}");
    }
    assert_eq!(der::time(0x18, b"21000229000000Z"), None, "1900, 2100 and 2200 are no leap years");
}

#[test]
fn numbers_in_der_have_one_spelling() {
    let sig = |r: &str| der::ecdsa(&hex(r)).is_some();
    assert!(sig("3006020105020107"));
    assert!(sig("300702020080020107"));
    assert!(!sig("300702020005020107"), "a zero that is not needed");
    assert!(!sig("3006020185020107"), "negative");
    assert!(!sig("30050200020107"), "empty");
    assert!(!sig("300602010502010700"), "something behind it");
}
