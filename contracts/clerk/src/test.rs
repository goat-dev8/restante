//! Real certificates from the public web, and made-up ones that break one rule each.
extern crate std;

use crate::{
    maker::{self, hint, NOW},
    Clerk, ClerkClient, Error, Site,
};
use soroban_sdk::{testutils::Ledger, Bytes, BytesN, Env, String};
use std::{vec, vec::Vec};

macro_rules! file {
    ($n:literal) => {
        include_bytes!(concat!("../../fixtures/", $n)).as_slice()
    };
}

pub struct World<'a> {
    pub env: Env,
    pub lock: ClerkClient<'a>,
    pub root: BytesN<32>,
}

fn id(env: &Env, xy: &[u8]) -> BytesN<32> {
    env.crypto().sha256(&Bytes::from_slice(env, xy)).into()
}

fn world(xy: &[u8]) -> World<'static> {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    env.cost_estimate().budget().reset_unlimited();
    let key: BytesN<96> = Bytes::from_slice(&env, xy).try_into().unwrap();
    let lock = ClerkClient::new(&env, &env.register(Clerk, (key, NOW + 10 * 365 * 86_400)));
    let root = id(&env, xy);
    World { env, lock, root }
}

impl World<'_> {
    fn learn(&self, cert: &[u8], by: &BytesN<32>) -> Result<BytesN<32>, Error> {
        let r = self.lock.try_learn(
            &Bytes::from_slice(&self.env, cert),
            by,
            &hint(&self.env, cert),
        );
        r.map(|x| x.unwrap()).map_err(|e| e.unwrap())
    }
    fn read(&self, cert: &[u8], by: &BytesN<32>) -> Result<Site, Error> {
        let r = self.lock.try_read(
            &Bytes::from_slice(&self.env, cert),
            by,
            &hint(&self.env, cert),
        );
        r.map(|x| x.unwrap()).map_err(|e| e.unwrap())
    }
}

fn real() -> (World<'static>, BytesN<32>) {
    let c = webcert::Cert::read(file!("isrg-root-x2.der")).unwrap();
    let w = world(c.authority().unwrap());
    let ye = w.learn(file!("root-ye.der"), &w.root).unwrap();
    let ye1 = w.learn(file!("ye1.der"), &ye).unwrap();
    (w, ye1)
}

#[test]
fn reads_real_websites() {
    let (w, ye1) = real();
    let site = w.read(file!("eff.org.der"), &ye1).unwrap();
    assert_eq!(site.name, String::from_str(&w.env, "eff.org"));
    assert_eq!(site.from, 1_796_154_249); // 1 December 2026, 19:44:09
                                          // The older family of authorities comes from the same root.
    w.learn(file!("e7.der"), &w.root).unwrap();
}

#[test]
fn a_certificate_for_many_addresses_does_not_count() {
    let (w, ye1) = real();
    assert_eq!(
        w.read(file!("wikipedia.org.der"), &ye1),
        Err(Error::NotOneSite)
    );
}

#[test]
fn the_wrong_authority_is_refused() {
    let (w, ye1) = real();
    // sslip.io was signed by YE2, not by YE1.
    assert_eq!(
        w.read(file!("sslip.io.der"), &ye1),
        Err(Error::BadSignature)
    );
    assert_eq!(
        w.read(file!("sslip.io.der"), &id(&w.env, b"somebody")),
        Err(Error::UnknownAuthority)
    );
    // A website cannot make itself an authority.
    assert_eq!(
        w.learn(file!("eff.org.der"), &ye1),
        Err(Error::NotAnAuthority)
    );
    assert_eq!(w.read(file!("ye1.der"), &w.root), Err(Error::BadSignature));
}

#[test]
fn no_changed_byte_of_a_real_certificate_passes() {
    let (w, ye1) = real();
    let good = file!("eff.org.der");
    let h = hint(&w.env, good);
    for i in 0..good.len() {
        let mut b = good.to_vec();
        b[i] ^= 1 << (i % 8);
        assert!(
            w.lock
                .try_read(&Bytes::from_slice(&w.env, &b), &ye1, &h)
                .is_err(),
            "byte {i}"
        );
    }
}

#[test]
fn a_wrong_hint_is_refused() {
    let (w, ye1) = real();
    let mut h = hint(&w.env, file!("eff.org.der")).to_array();
    h[47] ^= 1;
    let r = w.lock.try_read(
        &Bytes::from_slice(&w.env, file!("eff.org.der")),
        &ye1,
        &BytesN::from_array(&w.env, &h),
    );
    assert_eq!(r, Err(Ok(Error::BadSignature)));
}

#[test]
fn dates_count() {
    let (w, ye1) = real();
    w.env.ledger().set_timestamp(NOW + 90 * 86_400);
    assert_eq!(w.read(file!("eff.org.der"), &ye1), Err(Error::OutOfDate));
    w.env.ledger().set_timestamp(1_796_154_248);
    assert_eq!(w.read(file!("eff.org.der"), &ye1), Err(Error::OutOfDate));
}

#[test]
fn an_authority_never_outlives_its_parent() {
    let (root, middle, last) = (maker::key(1), maker::key(2), maker::key(3));
    let w = world(&maker::point(&root)[1..]);
    let m = w
        .learn(&maker::authority(&root, &middle, NOW + 100), &w.root)
        .unwrap();
    let l = w
        .learn(&maker::authority(&middle, &last, NOW + 5000), &m)
        .unwrap();
    assert_eq!(w.lock.authority(&l), Some(NOW + 100));
    assert!(w.read(&maker::site(&last, "a.example"), &l).is_ok());
    w.env.ledger().set_timestamp(NOW + 101);
    assert_eq!(
        w.read(&maker::site(&last, "a.example"), &l),
        Err(Error::OutOfDate)
    );
}

#[test]
fn every_rule_has_a_certificate_that_breaks_it() {
    use maker::*;
    let root = key(1);
    let w = world(&point(&root)[1..]);
    let (f, u, k) = (NOW - 60, NOW + 60, site_key(9));
    let ok = [usage(0x80), server(1), basic(false), names(&["a.example"])];
    let site = |ext: &[Vec<u8>]| w.read(&cert(&root, &k, f, u, ext), &w.root).map(|_| ());
    assert_eq!(site(&ok), Ok(()));
    let but = |i: usize, e: Vec<u8>| {
        let mut x = ok.to_vec();
        x[i] = e;
        x
    };
    assert_eq!(
        site(&but(0, usage(0x08))),
        Err(Error::NotOneSite),
        "may not sign"
    );
    assert_eq!(
        site(&but(1, server(2))),
        Err(Error::NotOneSite),
        "for clients, not for a server"
    );
    assert_eq!(
        site(&but(2, basic(true))),
        Err(Error::NotOneSite),
        "an authority"
    );
    assert_eq!(
        site(&but(3, names(&["*.a.example"]))),
        Err(Error::NotOneSite),
        "a wildcard"
    );
    assert_eq!(
        site(&but(3, names(&["a.example", "b.example"]))),
        Err(Error::NotOneSite),
        "two names"
    );
    assert_eq!(site(&but(3, names(&[]))), Err(Error::NotOneSite), "no name");
    assert_eq!(site(&ok[..3]), Err(Error::NotOneSite), "names missing");
    let with = |e: Vec<u8>| [ok.to_vec(), vec![e]].concat();
    let poison = [0x2b, 6, 1, 4, 1, 0xd6, 0x79, 2, 4, 3];
    assert_eq!(
        site(&with(ext(&poison, true, &[5, 0]))),
        Err(Error::Unreadable),
        "a published draft"
    );
    assert_eq!(
        site(&with(names(&["b.example"]))),
        Err(Error::Unreadable),
        "the names twice"
    );
    let big = cert(&root, &point(&key(5)), f, u, &ok);
    assert_eq!(
        w.read(&big, &w.root),
        Err(Error::NotOneSite),
        "a key of another kind"
    );
    let mut tail = cert(&root, &k, f, u, &ok);
    tail.push(0);
    assert_eq!(
        w.lock.try_read(
            &Bytes::from_slice(&w.env, &tail),
            &w.root,
            &BytesN::from_array(&w.env, &[1; 48])
        ),
        Err(Ok(Error::Unreadable))
    );

    let next = key(2);
    let boss = |ext: &[Vec<u8>]| {
        w.learn(&cert(&root, &point(&next), f, u, ext), &w.root)
            .map(|_| ())
    };
    assert_eq!(boss(&[usage(0x86), basic(true)]), Ok(()));
    assert_eq!(
        boss(&[usage(0x80), basic(true)]),
        Err(Error::NotAnAuthority),
        "may not sign certificates"
    );
    assert_eq!(
        boss(&[usage(0x86), basic(false)]),
        Err(Error::NotAnAuthority),
        "not an authority"
    );
    assert_eq!(
        boss(&[usage(0x86)]),
        Err(Error::NotAnAuthority),
        "does not say"
    );
}
