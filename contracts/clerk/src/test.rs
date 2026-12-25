//! Real certificates from the public web, and made-up ones that break one rule each.
extern crate std;

use crate::{
    maker::{self, hint, NOW},
    Clerk, ClerkClient, Root,
};
use common::{Refusal, Site};
use soroban_sdk::{testutils::Ledger, Bytes, BytesN, Env, String};
use std::{vec, vec::Vec};

macro_rules! file {
    ($n:literal) => {
        include_bytes!(concat!("../../fixtures/", $n)).as_slice()
    };
}

pub struct World<'a> {
    pub env: Env,
    pub clerk: ClerkClient<'a>,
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
    let roots = soroban_sdk::vec![&env, Root { key, until: NOW + 10 * 365 * 86_400 }];
    let clerk = ClerkClient::new(&env, &env.register(Clerk, (roots,)));
    let root = id(&env, xy);
    World { env, clerk, root }
}

impl World<'_> {
    fn learn(&self, cert: &[u8], by: &BytesN<32>) -> Result<BytesN<32>, Refusal> {
        let r = self.clerk.try_learn(&Bytes::from_slice(&self.env, cert), by, &hint(&self.env, cert));
        r.map(|x| x.unwrap()).map_err(|e| e.unwrap())
    }
    fn check(&self, name: &str, cert: &[u8], by: &BytesN<32>) -> Result<Site, Refusal> {
        let (name, bytes) = (String::from_str(&self.env, name), Bytes::from_slice(&self.env, cert));
        let r = self.clerk.try_check(&name, &bytes, by, &hint(&self.env, cert));
        r.map(|x| x.unwrap()).map_err(|e| e.unwrap())
    }
}

fn real() -> (World<'static>, BytesN<32>) {
    let c = webcert::Cert::read(file!("isrg-root-x2.der")).unwrap();
    let w = world(c.authority().unwrap().0);
    let ye = w.learn(file!("root-ye.der"), &w.root).unwrap();
    let ye1 = w.learn(file!("ye1.der"), &ye).unwrap();
    (w, ye1)
}

#[test]
fn reads_real_websites() {
    let (w, ye1) = real();
    let site = w.check("eff.org", file!("eff.org.der"), &ye1).unwrap();
    assert_eq!((site.from, site.until), (1_796_154_249, 1_803_930_248)); // 1 December 2026 to 1 March 2027
    let c = webcert::Cert::read(file!("eff.org.der")).unwrap();
    assert_eq!(site.key.to_array()[1..], c.site(b"eff.org").unwrap()[..]);
    assert_eq!(site.key.to_array()[0], 4);
    // The older family of authorities comes from the same root.
    w.learn(file!("e7.der"), &w.root).unwrap();
}

#[test]
fn a_certificate_counts_for_every_address_that_stands_in_it() {
    let (w, ye1) = real();
    let many = file!("wikipedia.org.der");
    assert!(w.check("wikipedia.org", many, &ye1).is_ok());
    assert!(w.check("wikimedia.org", many, &ye1).is_ok());
    // It covers *.wikipedia.org too, but nobody claims an address with somebody else's wildcard.
    assert_eq!(w.check("en.wikipedia.org", many, &ye1), Err(Refusal::OtherSite));
    assert_eq!(w.check("*.wikipedia.org", many, &ye1), Err(Refusal::OtherSite));
    assert_eq!(w.check("eff.org", many, &ye1), Err(Refusal::OtherSite));
}

#[test]
fn the_wrong_authority_is_refused() {
    let (w, ye1) = real();
    // sslip.io was signed by YE2, not by YE1.
    assert_eq!(w.check("sslip.io", file!("sslip.io.der"), &ye1), Err(Refusal::BadSignature));
    assert_eq!(w.check("sslip.io", file!("sslip.io.der"), &id(&w.env, b"somebody")), Err(Refusal::UnknownAuthority));
    // A website cannot make itself an authority.
    assert_eq!(w.learn(file!("eff.org.der"), &ye1), Err(Refusal::NotAnAuthority));
    assert_eq!(w.check("eff.org", file!("ye1.der"), &w.root), Err(Refusal::BadSignature));
}

#[test]
fn no_changed_byte_of_a_real_certificate_passes() {
    let (w, ye1) = real();
    let good = file!("eff.org.der");
    let (h, eff) = (hint(&w.env, good), String::from_str(&w.env, "eff.org"));
    for i in 0..good.len() {
        let mut b = good.to_vec();
        b[i] ^= 1 << (i % 8);
        assert!(w.clerk.try_check(&eff, &Bytes::from_slice(&w.env, &b), &ye1, &h).is_err(), "byte {i}");
    }
}

#[test]
fn a_wrong_hint_is_refused() {
    let (w, ye1) = real();
    let mut h = hint(&w.env, file!("eff.org.der")).to_array();
    h[47] ^= 1;
    let r = w.clerk.try_check(
        &String::from_str(&w.env, "eff.org"),
        &Bytes::from_slice(&w.env, file!("eff.org.der")),
        &ye1,
        &BytesN::from_array(&w.env, &h),
    );
    assert_eq!(r, Err(Ok(Refusal::BadSignature)));
}

#[test]
fn dates_count() {
    let (w, ye1) = real();
    w.env.ledger().set_timestamp(NOW + 90 * 86_400);
    assert_eq!(w.check("eff.org", file!("eff.org.der"), &ye1), Err(Refusal::OutOfDate));
    w.env.ledger().set_timestamp(1_796_154_248);
    assert_eq!(w.check("eff.org", file!("eff.org.der"), &ye1), Err(Refusal::OutOfDate));
}

#[test]
fn an_authority_never_outlives_its_parent() {
    let (root, middle, last) = (maker::key(1), maker::key(2), maker::key(3));
    let w = world(&maker::point(&root)[1..]);
    let m = w.learn(&maker::authority(&root, &middle, NOW + 100), &w.root).unwrap();
    let l = w.learn(&maker::authority(&middle, &last, NOW + 5000), &m).unwrap();
    assert_eq!(w.clerk.authority(&l), Some(NOW + 100));
    assert!(w.check("a.example", &maker::site(&last, "a.example"), &l).is_ok());
    w.env.ledger().set_timestamp(NOW + 101);
    assert_eq!(w.check("a.example", &maker::site(&last, "a.example"), &l), Err(Refusal::OutOfDate));
}

#[test]
fn every_rule_has_a_certificate_that_breaks_it() {
    use maker::*;
    let root = key(1);
    let w = world(&point(&root)[1..]);
    let (f, u, k) = (NOW - 60, NOW + 60, site_key(9));
    let ok = [usage(0x80), server(1), basic(false), names(&["a.example"])];
    let site = |ext: &[Vec<u8>]| w.check("a.example", &cert(&root, &k, f, u, ext), &w.root).map(|_| ());
    assert_eq!(site(&ok), Ok(()));
    let but = |i: usize, e: Vec<u8>| {
        let mut x = ok.to_vec();
        x[i] = e;
        x
    };
    assert_eq!(site(&but(0, usage(0x08))), Err(Refusal::OtherSite), "may not sign");
    assert_eq!(site(&but(1, server(2))), Err(Refusal::OtherSite), "for clients, not for a server");
    assert_eq!(site(&but(2, basic(true))), Err(Refusal::OtherSite), "an authority");
    assert_eq!(site(&but(3, names(&["*.a.example"]))), Err(Refusal::OtherSite), "a wildcard");
    assert_eq!(site(&but(3, names(&["b.example", "a.example"]))), Ok(()), "two names");
    assert_eq!(site(&but(3, names(&["A.example"]))), Err(Refusal::OtherSite), "large letters");
    assert_eq!(site(&but(3, names(&["a.example."]))), Err(Refusal::OtherSite), "a dot at the end");
    assert_eq!(site(&but(3, names(&["a.example\0.b.example"]))), Err(Refusal::OtherSite), "a name cut by a zero");
    let other = |tag| ext(&[0x55, 0x1d, 0x11], false, &tlv(0x30, &[&tlv(tag, &[b"a.example"])]));
    for tag in [0x81, 0x86, 0x87] {
        assert_eq!(site(&but(3, other(tag))), Err(Refusal::OtherSite), "an e-mail, a link or a number");
    }
    assert_eq!(site(&but(3, names(&[]))), Err(Refusal::OtherSite), "no name");
    assert_eq!(site(&ok[..3]), Err(Refusal::OtherSite), "names missing");
    let with = |e: Vec<u8>| [ok.to_vec(), vec![e]].concat();
    let poison = [0x2b, 6, 1, 4, 1, 0xd6, 0x79, 2, 4, 3];
    assert_eq!(site(&with(ext(&poison, true, &[5, 0]))), Err(Refusal::Unreadable), "a published draft");
    assert_eq!(site(&with(names(&["b.example"]))), Err(Refusal::Unreadable), "the names twice");
    let big = cert(&root, &point(&key(5)), f, u, &ok);
    assert_eq!(w.check("a.example", &big, &w.root), Err(Refusal::OtherSite), "a key of another kind");
    let mut tail = cert(&root, &k, f, u, &ok);
    tail.push(0);
    assert_eq!(
        w.clerk.try_check(
            &String::from_str(&w.env, "a.example"),
            &Bytes::from_slice(&w.env, &tail),
            &w.root,
            &BytesN::from_array(&w.env, &[1; 48])
        ),
        Err(Ok(Refusal::Unreadable))
    );

    let next = key(2);
    let boss = |ext: &[Vec<u8>]| w.learn(&cert(&root, &point(&next), f, u, ext), &w.root).map(|_| ());
    assert_eq!(boss(&[usage(0x86), basic(true)]), Ok(()));
    assert_eq!(boss(&[usage(0x80), basic(true)]), Err(Refusal::NotAnAuthority), "may not sign certificates");
    assert_eq!(boss(&[usage(0x86), basic(false)]), Err(Refusal::NotAnAuthority), "not an authority");
    assert_eq!(boss(&[usage(0x86)]), Err(Refusal::NotAnAuthority), "does not say");
    assert_eq!(boss(&[usage(0x86), basic(true), server(1)]), Ok(()), "for websites");
    assert_eq!(boss(&[usage(0x86), basic(true), server(4)]), Err(Refusal::NotAnAuthority), "for e-mail only");
}

#[test]
fn a_certificate_names_its_algorithm_twice_and_the_same() {
    use maker::*;
    let root = key(1);
    let w = world(&point(&root)[1..]);
    let ext = [usage(0x80), server(1), names(&["a.example"])];
    let sha256 = [0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02];
    let odd = cert_that_says(&sha256, &root, &site_key(9), NOW - 60, NOW + 60, &ext);
    assert_eq!(w.check("a.example", &odd, &w.root), Err(Refusal::Unreadable));
}

#[test]
fn yes_is_written_in_one_way() {
    use maker::*;
    let root = key(1);
    let w = world(&point(&root)[1..]);
    let odd = |yes: u8| {
        let rule = tlv(0x30, &[&tlv(6, &[&[0x2a, 3]]), &tlv(1, &[&[yes]]), &tlv(4, &[&[5, 0]])]);
        let c = cert(&root, &site_key(9), NOW - 60, NOW + 60, &[usage(0x80), server(1), names(&["a.example"]), rule]);
        w.check("a.example", &c, &w.root)
    };
    for yes in [0xff, 0x01, 0x00] {
        assert_eq!(odd(yes), Err(Refusal::Unreadable), "{yes}");
    }
}

#[test]
fn nothing_may_stand_behind_what_is_read() {
    use maker::*;
    let root = key(1);
    let w = world(&point(&root)[1..]);
    let site = |ext: &[Vec<u8>]| w.check("a.example", &cert(&root, &site_key(9), NOW - 60, NOW + 60, ext), &w.root);
    let mut long = tlv(0x30, &[&tlv(0x82, &[b"a.example"])]);
    long.extend([5, 0]);
    let bad = [usage(0x80), server(1), ext(&[0x55, 0x1d, 0x11], false, &long)];
    assert_eq!(site(&bad), Err(Refusal::Unreadable));
    let more = tlv(0x30, &[&tlv(1, &[&[0xff]]), &tlv(2, &[&[0]]), &[5, 0]]);
    let boss = cert(&root, &point(&key(2)), NOW - 60, NOW + 60, &[usage(0x86), ext(&[0x55, 0x1d, 0x13], true, &more)]);
    assert_eq!(w.learn(&boss, &w.root), Err(Refusal::Unreadable));
}

#[test]
fn an_authority_that_is_renewed_lives_longer() {
    let (root, middle) = (maker::key(1), maker::key(2));
    let w = world(&maker::point(&root)[1..]);
    let m = w.learn(&maker::authority(&root, &middle, NOW + 100), &w.root).unwrap();
    assert_eq!(w.clerk.authority(&m), Some(NOW + 100));
    w.learn(&maker::authority(&root, &middle, NOW + 5000), &w.root).unwrap();
    assert_eq!(w.clerk.authority(&m), Some(NOW + 5000));
    // Showing the old one again takes nothing away.
    w.learn(&maker::authority(&root, &middle, NOW + 100), &w.root).unwrap();
    assert_eq!(w.clerk.authority(&m), Some(NOW + 5000));
    w.env.ledger().set_timestamp(NOW + 4000);
    assert!(w.check("a.example", &maker::site(&middle, "a.example"), &m).is_ok());
}

/// Two certificates do not add up to more than one of them allows.
#[test]
fn the_certificate_that_lasts_longest_says_what_an_authority_may() {
    use maker::*;
    let may = |n: u8, until: u64| {
        let v = tlv(0x30, &[&tlv(1, &[&[0xff]]), &tlv(2, &[&[n]])]);
        cert(&key(1), &point(&key(2)), NOW - 60, until, &[usage(0x86), ext(&[0x55, 0x1d, 0x13], true, &v)])
    };
    let below = authority(&key(2), &key(3), NOW + 9000);
    let w = world(&point(&key(1))[1..]);
    let m = w.learn(&may(1, NOW + 100), &w.root).unwrap();
    assert!(w.learn(&below, &m).is_ok());
    w.learn(&may(0, NOW + 5000), &w.root).unwrap();
    assert_eq!(w.learn(&below, &m), Err(Refusal::NotAnAuthority));
    w.learn(&may(1, NOW + 100), &w.root).unwrap();
    assert_eq!(w.learn(&below, &m), Err(Refusal::NotAnAuthority));
}

/// Nobody can add a root later. So whoever wants to know what a clerk trusts only has to look at its first day.
#[test]
fn the_roots_are_announced_when_the_clerk_is_made() {
    use soroban_sdk::{testutils::Events, Event};
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    env.cost_estimate().budget().reset_unlimited();
    let point = maker::point(&maker::key(1));
    let root = Root { key: BytesN::from_array(&env, point[1..].try_into().unwrap()), until: NOW + 9 };
    let clerk = env.register(Clerk, (soroban_sdk::vec![&env, root],));
    let own = id(&env, &point[1..]);
    let said = crate::Learned { id: own.clone(), by: own, until: NOW + 9 };
    assert_eq!(env.events().all(), std::vec![said.to_xdr(&env, &clerk)]);
}

#[test]
fn an_authority_makes_no_more_authorities_than_it_may() {
    use maker::*;
    let limited = |by: &p384::ecdsa::SigningKey, k: u8, n: u8| {
        let v = tlv(0x30, &[&tlv(1, &[&[0xff]]), &tlv(2, &[&[n]])]);
        let rule = ext(&[0x55, 0x1d, 0x13], true, &v);
        cert(by, &point(&key(k)), NOW - 60, NOW + 5000, &[usage(0x86), rule])
    };
    let root = key(1);
    let w = world(&point(&root)[1..]);
    let none = w.learn(&limited(&root, 2, 0), &w.root).unwrap();
    assert!(w.check("a.example", &site(&key(2), "a.example"), &none).is_ok());
    assert_eq!(w.learn(&authority(&key(2), &key(3), NOW + 5000), &none), Err(Refusal::NotAnAuthority));
    // One more below it, and no matter what that one says about itself, none below that.
    let one = w.learn(&limited(&root, 4, 1), &w.root).unwrap();
    let last = w.learn(&limited(&key(4), 5, 9), &one).unwrap();
    assert_eq!(w.learn(&authority(&key(5), &key(6), NOW + 5000), &last), Err(Refusal::NotAnAuthority));
    // The real ones say the same: YE1 vouches for websites only.
    let (r, ye1) = real();
    assert_eq!(r.learn(file!("ye1.der"), &ye1), Err(Refusal::BadSignature));
}

#[test]
fn there_can_be_several_roots() {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    env.cost_estimate().budget().reset_unlimited();
    let root = |n: u8| Root {
        key: BytesN::from_array(&env, maker::point(&maker::key(n))[1..].try_into().unwrap()),
        until: NOW + n as u64,
    };
    let clerk = ClerkClient::new(&env, &env.register(Clerk, (soroban_sdk::vec![&env, root(1), root(2)],)));
    let at = |n: u8| clerk.authority(&id(&env, &maker::point(&maker::key(n))[1..]));
    assert_eq!((at(1), at(2), at(3)), (Some(NOW + 1), Some(NOW + 2), None));
}

#[test]
#[should_panic]
fn a_root_has_to_be_a_point_of_the_curve() {
    world(&[7; 96]);
}

#[test]
fn a_check_pays_for_a_day_of_storage_and_not_for_months() {
    use soroban_sdk::testutils::Deployer;
    let (w, ye1) = real();
    let at = &w.clerk.address;
    let left = || w.env.deployer().get_contract_code_ttl(at);
    w.env.ledger().with_mut(|l| {
        l.sequence_number += l.min_persistent_entry_ttl - 1000;
    });
    let before = left();
    w.check("eff.org", file!("eff.org.der"), &ye1).unwrap();
    assert!(left() > before && left() <= before + common::STEP, "{before} {}", left());
    assert!(w.env.deployer().get_contract_instance_ttl(at) >= common::KEEP);
}

#[test]
fn learning_is_announced_as_it_was_written_down() {
    use soroban_sdk::{testutils::Events, Event};
    let (root, middle) = (maker::key(1), maker::key(2));
    let w = world(&maker::point(&root)[1..]);
    let m = w.learn(&maker::authority(&root, &middle, NOW + 5000), &w.root).unwrap();
    w.learn(&maker::authority(&root, &middle, NOW + 100), &w.root).unwrap();
    let said = crate::Learned { id: m, by: w.root.clone(), until: NOW + 5000 };
    assert_eq!(w.env.events().all(), std::vec![said.to_xdr(&w.env, &w.clerk.address)]);
}
