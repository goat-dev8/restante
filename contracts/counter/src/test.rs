extern crate std;

use crate::{Counter, CounterClient, Error, Item, Record, FIRM, FRESH, GOOD};
use maker::{hint, NOW};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use pobox::{Error as BoxError, PoboxClient};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{storage::Persistent, Address as _, Events, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, Event, String,
};
use std::vec::Vec;

#[path = "../../clerk/src/maker.rs"]
#[allow(dead_code)]
mod maker;

const DAY: u64 = 86_400;
const WAIT: u64 = 7 * DAY;
const SHOP: &str = "shop.example";
/// The code of a website's account, as `stellar contract build` makes it. It lies here so that the tests run without
/// that tool. CI builds it again and compares.
const POBOX: &[u8] = include_bytes!("../../fixtures/pobox.wasm");

struct Office {
    env: Env,
    clerk: Address,
    desk: CounterClient<'static>,
    money: TokenClient<'static>,
    root: BytesN<32>,
    sender: Address,
    /// The mark of the next letter.
    mark: std::cell::Cell<u64>,
}

fn office() -> Office {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let xy = maker::point(&maker::key(1))[1..].to_vec();
    let key: BytesN<96> = Bytes::from_slice(&env, &xy).try_into().unwrap();
    let roots = vec![&env, clerk::Root { key, until: NOW + 3650 * DAY }];
    let clerk = env.register(clerk::Clerk, (roots,));
    let id = env.register(Counter, (clerk.clone(), env.deployer().upload_contract_wasm(POBOX), WAIT));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let sender = Address::generate(&env);
    StellarAssetClient::new(&env, &asset).mint(&sender, &1_000);
    Office {
        clerk,
        desk: CounterClient::new(&env, &id),
        money: TokenClient::new(&env, &asset),
        root: env.crypto().sha256(&Bytes::from_slice(&env, &xy)).into(),
        sender,
        mark: Default::default(),
        env,
    }
}

impl Office {
    fn s(&self, x: &str) -> String {
        String::from_str(&self.env, x)
    }
    fn someone(&self) -> Address {
        Address::generate(&self.env)
    }
    fn later(&self, seconds: u64) {
        self.env.ledger().with_mut(|l| l.timestamp += seconds);
    }
    fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }
    /// From here on nobody says yes to anything.
    fn nobody_signs(&self) {
        self.env.set_auths(&[]);
    }
    fn item(&self, name: &str, amount: i128) -> Item {
        Item {
            name: self.s(name),
            amount,
            note: self.s("Invoice 1042"),
            firm: 0,
            mark: self.mark.replace(self.mark.get() + 1),
        }
    }
    /// The number of the letter with this mark. The first item of a test has mark 0, the next one 1, and so on.
    fn n(&self, mark: u64) -> u64 {
        let mut text: Vec<u8> = self.sender.clone().to_xdr(&self.env).iter().collect();
        text.extend(mark.to_be_bytes());
        u64::from_be_bytes(Sha256::digest(&text)[..8].try_into().unwrap())
    }
    fn post(&self, name: &str, amount: i128) -> Option<u64> {
        self.desk.post(&self.sender, &self.money.address, &self.item(name, amount))
    }
    /// The account of a website.
    fn own(&self, name: &str) -> PoboxClient<'static> {
        PoboxClient::new(&self.env, &self.desk.address(&self.s(name)))
    }
    fn held(&self, name: &str) -> i128 {
        self.money.balance(&self.own(name).address)
    }

    fn paper(&self, names: &[&str], from: u64, life: u64) -> Vec<u8> {
        use maker::{basic, cert, key, server, site_key, usage};
        let ext = [usage(0x80), server(1), basic(false), maker::names(names)];
        cert(&key(1), &site_key(9), from, from + life, &ext)
    }
    fn fresh(&self, name: &str) -> Vec<u8> {
        self.paper(&[name], self.now() - 3600, 45 * DAY)
    }
    fn print(&self, cert: &[u8]) -> BytesN<32> {
        BytesN::from_array(&self.env, &Sha256::digest(cert).into())
    }
    fn sign(&self, key: u8, name: &str, keeper: &Address, cert: &[u8]) -> BytesN<64> {
        let text: Vec<u8> = self.desk.message(&self.s(name), keeper, &self.print(cert)).iter().collect();
        let k = SigningKey::from_slice(&[key; 32]).unwrap();
        let sig: Signature = k.sign_prehash(&Sha256::digest(&text)).unwrap();
        BytesN::from_array(&self.env, &sig.to_bytes().into())
    }
    fn show(&self, name: &str, cert: &[u8], keeper: &Address, sig: &BytesN<64>) -> Result<Record, Error> {
        let bytes = Bytes::from_slice(&self.env, cert);
        match self.desk.try_claim(&self.s(name), &bytes, &self.root, &hint(&self.env, cert), keeper, sig) {
            Ok(r) => Ok(r.unwrap()),
            Err(e) => Err(e.expect("the network refused the signature")),
        }
    }
    /// Shows this certificate, signed by its own key.
    fn with(&self, name: &str, cert: &[u8], keeper: &Address) -> Result<Record, Error> {
        self.show(name, cert, keeper, &self.sign(9, name, keeper, cert))
    }
    /// The one who runs the site proves it with a certificate made just now.
    fn claim(&self, name: &str, keeper: &Address) -> Record {
        self.later(1);
        self.with(name, &self.fresh(name), keeper).unwrap()
    }
}

// --- the way of the money

#[test]
fn money_is_in_the_account_of_the_website_from_the_first_moment() {
    let t = office();
    assert_eq!(t.post(SHOP, 5), Some(t.n(0)));
    assert_eq!(t.post(SHOP, 7), Some(t.n(1)));
    assert_eq!((t.money.balance(&t.sender), t.held(SHOP)), (988, 12));
    assert_eq!(t.money.balance(&t.desk.address), 0);

    let owner = t.someone();
    let r = t.claim(SHOP, &owner);
    assert_eq!((r.keeper.clone(), r.since, r.proved, r.next), (owner.clone(), t.now(), t.now(), None));
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(owner.clone()));
    let s = t.own(SHOP).state();
    assert_eq!((s.keeper, s.letters, s.last, s.round), (Some(owner), 2, Some(t.n(1)), 1));

    // From now on there is nothing to wait for and nothing to recall.
    assert_eq!(t.post(SHOP, 30), None);
    assert_eq!(t.held(SHOP), 42);
    let shop = t.someone();
    t.own(SHOP).send(&t.money.address, &shop, &42);
    assert_eq!(t.money.balance(&shop), 42);
}

#[test]
fn a_website_can_be_paid_before_anybody_has_built_its_account() {
    let t = office();
    let at = t.desk.address(&t.s(SHOP));
    assert!(!at.exists());
    // An ordinary transfer from an ordinary wallet.
    t.money.transfer(&t.sender, &at, &25);
    let owner = t.someone();
    t.claim(SHOP, &owner);
    assert_eq!((at.exists(), t.held(SHOP)), (true, 25));
    assert_eq!(t.own(SHOP).state().name, t.s(SHOP));
}

#[test]
fn every_website_has_its_own_account_and_it_never_moves() {
    let t = office();
    let at = t.desk.address(&t.s(SHOP));
    assert_ne!(at, t.desk.address(&t.s("www.shop.example")));
    assert_ne!(at, t.desk.address(&t.s("shop.example.com")));
    let (owner, buyer) = (t.someone(), t.someone());
    t.claim(SHOP, &owner);
    t.desk.move_to(&t.s(SHOP), &buyer);
    assert_eq!(t.desk.address(&t.s(SHOP)), at);
    assert_eq!(t.own(SHOP).state().keeper, Some(buyer));
}

#[test]
fn the_sender_can_recall_a_letter_until_somebody_claims() {
    let t = office();
    t.post(SHOP, 5);
    t.post(SHOP, 7);
    t.own(SHOP).recall(&t.n(0));
    assert_eq!((t.money.balance(&t.sender), t.held(SHOP)), (993, 7));
    assert_eq!(t.own(SHOP).try_recall(&t.n(0)), Err(Ok(BoxError::NoLetter)));
    t.claim(SHOP, &t.someone());
    assert_eq!(t.own(SHOP).try_recall(&t.n(1)), Err(Ok(BoxError::TooLate)));
    assert_eq!(t.held(SHOP), 7);
}

#[test]
fn a_firm_letter_stays_until_the_day_the_sender_named() {
    let t = office();
    let firm = |days: u64| Item { firm: NOW + days * DAY, ..t.item(SHOP, 5) };
    let n = t.desk.post(&t.sender, &t.money.address, &firm(30)).unwrap();
    assert_eq!(t.own(SHOP).letters(&None, &9).get(0).unwrap().1.firm, NOW + 30 * DAY);
    t.later(30 * DAY - 1);
    assert_eq!(t.own(SHOP).try_recall(&n), Err(Ok(BoxError::TooEarly)));
    t.later(1);
    t.own(SHOP).recall(&n);
    assert_eq!(t.money.balance(&t.sender), 1_000);
}

#[test]
fn a_promise_is_a_year_at_most() {
    let t = office();
    let try_firm = |firm| t.desk.try_post(&t.sender, &t.money.address, &Item { firm, ..t.item(SHOP, 5) });
    assert_eq!(try_firm(NOW + FIRM + 1), Err(Ok(Error::TooLong)));
    assert_eq!(try_firm(u64::MAX), Err(Ok(Error::TooLong)));
    assert!(try_firm(NOW + FIRM).is_ok());
}

#[test]
fn a_list_is_posted_whole_or_not_at_all() {
    let t = office();
    t.claim("claimed.example", &t.someone());
    let list = vec![&t.env, t.item("claimed.example", 10), t.item("other.example", 20), t.item("claimed.example", 1)];
    assert_eq!(t.desk.post_all(&t.sender, &t.money.address, &list), vec![&t.env, None, Some(t.n(1)), None]);
    assert_eq!((t.held("claimed.example"), t.held("other.example")), (11, 20));
    let bad = vec![&t.env, t.item("third.example", 10), t.item("Not An Address", 20)];
    assert_eq!(t.desk.try_post_all(&t.sender, &t.money.address, &bad), Err(Ok(Error::BadName)));
    assert_eq!((t.money.balance(&t.sender), t.held("third.example")), (969, 0));
}

#[test]
fn nonsense_is_refused() {
    let t = office();
    let try_post =
        |i: Item| t.desk.try_post(&t.sender, &t.money.address, &i).map(|r| r.unwrap()).map_err(|e| e.unwrap());
    assert_eq!(try_post(t.item(SHOP, 0)), Err(Error::BadAmount));
    assert_eq!(try_post(t.item(SHOP, -1)), Err(Error::BadAmount));
    assert_eq!(try_post(Item { note: t.s(&"a".repeat(81)), ..t.item(SHOP, 1) }), Err(Error::LongNote));
    assert_eq!(try_post(Item { note: t.s(&"a".repeat(80)), ..t.item(SHOP, 1) }), Ok(Some(t.n(3))));
    for name in ["", "shop", "Shop.example", "shop.example.", "*.example", "10.0.0.1", "shöp.example"] {
        assert_eq!(try_post(t.item(name, 1)), Err(Error::BadName), "{name}");
        assert_eq!(t.desk.try_address(&t.s(name)), Err(Ok(Error::BadName)));
        assert_eq!((t.desk.resolve(&t.s(name)), t.desk.record(&t.s(name))), (None, None));
    }
    assert_eq!(try_post(t.item(&std::format!("{}.example", "a".repeat(300)), 1)), Err(Error::BadName));
}

// --- who may do what

#[test]
fn nobody_spends_for_somebody_else() {
    let t = office();
    t.post(SHOP, 5);
    let (owner, name) = (t.someone(), t.s("mine.example"));
    t.claim("mine.example", &owner);
    t.nobody_signs();
    assert!(t.desk.try_post(&t.sender, &t.money.address, &t.item(SHOP, 5)).is_err());
    assert!(t.desk.try_post_all(&t.sender, &t.money.address, &vec![&t.env, t.item(SHOP, 5)]).is_err());
    assert!(t.desk.try_post_all(&t.sender, &t.money.address, &vec![&t.env]).is_err());
    assert!(t.own(SHOP).try_recall(&t.n(0)).is_err());
    assert!(t.desk.try_move_to(&name, &t.someone()).is_err());
    assert!(t.desk.try_release(&name).is_err());
    assert!(t.own("mine.example").try_send(&t.money.address, t.someone(), &0).is_err());
    assert_eq!((t.desk.resolve(&name), t.held(SHOP)), (Some(owner), 5));
}

#[test]
fn the_right_one_is_asked() {
    let t = office();
    let asked = || t.env.auths().iter().map(|(who, _)| who.clone()).collect::<Vec<_>>();
    t.post(SHOP, 5);
    assert_eq!(asked(), std::slice::from_ref(&t.sender));
    t.own(SHOP).recall(&t.n(0));
    assert_eq!(asked(), std::slice::from_ref(&t.sender));
    let (first, second) = (t.someone(), t.someone());
    t.claim(SHOP, &first);
    assert_eq!(asked(), [], "a claim is signed by the certificate and by nobody else");
    t.desk.move_to(&t.s(SHOP), &second);
    assert_eq!(asked(), [first]);
    t.desk.release(&t.s(SHOP));
    assert_eq!(asked(), [second]);
}

#[test]
fn only_the_counter_tells_an_account_who_keeps_it() {
    let t = office();
    t.claim(SHOP, &t.someone());
    t.nobody_signs();
    let own = t.own(SHOP);
    assert!(own.try_give(&t.someone(), &u64::MAX).is_err());
    assert!(own.try_lock().is_err());
    assert!(own.try_note(&t.sender, &t.money.address, &1_000_000, &t.s(""), &0, &0).is_err());
}

// --- certificates

#[test]
fn a_real_certificate_for_another_site_is_refused() {
    let t = office();
    let (thief, paper) = (t.someone(), t.fresh("thief.example"));
    assert_eq!(t.with(SHOP, &paper, &thief), Err(Error::OtherSite));
    assert_eq!(t.desk.record(&t.s(SHOP)), None);
}

#[test]
fn one_certificate_can_be_for_the_address_with_and_without_www() {
    let t = office();
    let owner = t.someone();
    let paper = t.paper(&["shop.example", "www.shop.example"], NOW - 3600, 45 * DAY);
    t.with(SHOP, &paper, &owner).unwrap();
    // The signature says which one, so the other one needs its own.
    let first = t.sign(9, SHOP, &owner, &paper);
    let r =
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| t.show("www.shop.example", &paper, &owner, &first)));
    assert!(r.is_err());
    t.with("www.shop.example", &paper, &owner).unwrap();
}

#[test]
fn an_old_certificate_is_refused() {
    let t = office();
    let owner = t.someone();
    let old = t.paper(&[SHOP], NOW - FRESH - 1, 45 * DAY);
    assert_eq!(t.with(SHOP, &old, &owner), Err(Error::Stale));
    let just = t.paper(&[SHOP], NOW - FRESH, 45 * DAY);
    assert!(t.with(SHOP, &just, &owner).is_ok());
    let over = t.paper(&["b.example"], NOW - 3600, 1800);
    assert_eq!(t.with("b.example", &over, &owner), Err(Error::Stale));
    let ahead = t.paper(&["b.example"], NOW + 1, DAY);
    assert_eq!(t.with("b.example", &ahead, &owner), Err(Error::Stale));
}

#[test]
fn the_kind_that_an_earlier_owner_could_still_get_is_refused() {
    let t = office();
    let owner = t.someone();
    assert_eq!(t.with(SHOP, &t.paper(&[SHOP], NOW - 3600, 90 * DAY), &owner), Err(Error::Stale));
    assert_eq!(t.with(SHOP, &t.paper(&[SHOP], NOW - 3600, 46 * DAY + 1), &owner), Err(Error::Stale));
    assert!(t.with(SHOP, &t.paper(&[SHOP], NOW - 3600, 46 * DAY), &owner).is_ok());
}

#[test]
fn a_certificate_from_nobody_is_refused() {
    use maker::*;
    let t = office();
    let owner = t.someone();
    let ext = [usage(0x80), server(1), names(&[SHOP])];
    let own = cert(&key(2), &site_key(9), NOW - 3600, NOW + 45 * DAY, &ext);
    assert_eq!(t.with(SHOP, &own, &owner), Err(Error::BadCertificate));
    // Signed by an authority the clerk has not met: that can be helped, so it has its own number.
    let (c, sig) = (Bytes::from_slice(&t.env, &own), t.sign(9, SHOP, &owner, &own));
    let by = BytesN::from_array(&t.env, &[3; 32]);
    let r = t.desk.try_claim(&t.s(SHOP), &c, &by, &hint(&t.env, &own), &owner, &sig);
    assert_eq!(r, Err(Ok(Error::NewAuthority)));
}

#[test]
fn a_certificate_works_once_and_never_after_a_newer_one() {
    let t = office();
    let (owner, other) = (t.someone(), t.someone());
    let first = t.fresh(SHOP);
    t.later(60);
    let second = t.fresh(SHOP);
    t.with(SHOP, &second, &owner).unwrap();
    assert_eq!(t.with(SHOP, &second, &owner), Err(Error::Used));
    assert_eq!(t.with(SHOP, &second, &other), Err(Error::Used));
    assert_eq!(t.with(SHOP, &first, &other), Err(Error::Used));
    // Giving the site back does not make old papers good again.
    t.desk.release(&t.s(SHOP));
    assert_eq!(t.with(SHOP, &second, &owner), Err(Error::Used));
}

#[test]
#[should_panic(expected = "the network refused the signature")]
fn a_published_certificate_is_useless_without_its_key() {
    let t = office();
    let (thief, paper) = (t.someone(), t.fresh(SHOP));
    let _ = t.show(SHOP, &paper, &thief, &t.sign(5, SHOP, &thief, &paper));
}

#[test]
fn a_signature_is_good_for_one_claim_and_nothing_else() {
    let t = office();
    let (owner, thief, paper) = (t.someone(), t.someone(), t.fresh(SHOP));
    let good = t.desk.message(&t.s(SHOP), &owner, &t.print(&paper));
    let not = |other: Bytes, what: &str| assert_ne!(good, other, "{what}");
    not(t.desk.message(&t.s(SHOP), &thief, &t.print(&paper)), "another keeper");
    not(t.desk.message(&t.s("other.example"), &owner, &t.print(&paper)), "another website");
    not(t.desk.message(&t.s(SHOP), &owner, &t.print(&t.fresh("x.example"))), "another certificate");
    let code = t.env.deployer().upload_contract_wasm(POBOX);
    let twin = CounterClient::new(&t.env, &t.env.register(Counter, (t.clerk.clone(), code, WAIT)));
    not(twin.message(&t.s(SHOP), &owner, &t.print(&paper)), "another counter");
    t.env.ledger().set_network_id([8; 32]);
    not(t.desk.message(&t.s(SHOP), &owner, &t.print(&paper)), "another network");
    t.env.ledger().set_network_id([0; 32]);
    let sig = t.sign(9, SHOP, &owner, &paper);
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| t.show(SHOP, &paper, &thief, &sig)));
    assert!(r.is_err());
    assert_eq!(t.desk.record(&t.s(SHOP)), None);
}

#[test]
fn both_forms_of_a_signature_are_fine() {
    let t = office();
    let owner = t.someone();
    let other_form = |sig: &BytesN<64>| {
        let s = Signature::from_slice(&sig.to_array()).unwrap();
        let (r, s) = s.split_scalars();
        BytesN::from_array(&t.env, &Signature::from_scalars(r, -s).unwrap().to_bytes().into())
    };
    let paper = t.fresh(SHOP);
    let one = t.sign(9, SHOP, &owner, &paper);
    let two = other_form(&one);
    assert_ne!(one, two);
    t.show(SHOP, &paper, &owner, &one).unwrap();
    let paper = t.fresh("b.example");
    let two = other_form(&t.sign(9, "b.example", &owner, &paper));
    t.show("b.example", &paper, &owner, &two).unwrap();
}

#[test]
fn a_website_cannot_be_kept_by_itself_or_by_the_counter() {
    let t = office();
    let (own, desk) = (t.desk.address(&t.s(SHOP)), t.desk.address.clone());
    assert_eq!(t.with(SHOP, &t.fresh(SHOP), &own), Err(Error::BadKeeper));
    assert_eq!(t.with(SHOP, &t.fresh(SHOP), &desk), Err(Error::BadKeeper));
    t.claim(SHOP, &t.someone());
    assert_eq!(t.desk.try_move_to(&t.s(SHOP), &own), Err(Ok(Error::BadKeeper)));
    assert_eq!(t.desk.try_move_to(&t.s(SHOP), &desk), Err(Ok(Error::BadKeeper)));
}

// --- when a website changes hands

#[test]
fn a_new_owner_waits_and_the_account_is_locked_until_then() {
    let t = office();
    let (old, new) = (t.someone(), t.someone());
    t.post(SHOP, 5);
    let since = t.claim(SHOP, &old).since;
    let r = t.claim(SHOP, &new);
    let asked = t.now();
    assert_eq!((r.keeper, r.next, r.at), (old.clone(), Some(new.clone()), asked + WAIT));
    assert_eq!((t.desk.resolve(&t.s(SHOP)), t.own(SHOP).state().keeper), (None, None));
    assert_eq!(t.desk.try_move_to(&t.s(SHOP), &t.someone()), Err(Ok(Error::Moving)));

    // What came before is the website's. What comes now can be recalled.
    assert_eq!(t.own(SHOP).try_recall(&t.n(0)), Err(Ok(BoxError::TooLate)));
    assert_eq!((t.post(SHOP, 3), t.post(SHOP, 4)), (Some(t.n(1)), Some(t.n(2))));
    t.own(SHOP).recall(&t.n(1));

    t.later(WAIT - 1);
    assert_eq!(t.desk.try_settle(&t.s(SHOP)), Err(Ok(Error::TooEarly)));
    t.later(1);
    t.nobody_signs();
    t.desk.settle(&t.s(SHOP));
    let r = t.desk.record(&t.s(SHOP)).unwrap();
    assert_eq!((r.keeper.clone(), r.since, r.proved, r.next, r.at), (new.clone(), since, asked, None, 0));
    assert_eq!((t.own(SHOP).state().keeper, t.held(SHOP)), (Some(new), 9));
    t.env.mock_all_auths();
    assert_eq!(t.own(SHOP).try_recall(&t.n(2)), Err(Ok(BoxError::TooLate)));
    assert_eq!(t.desk.try_settle(&t.s(SHOP)), Err(Ok(Error::Nothing)));
    assert_eq!(t.desk.try_settle(&t.s("nobody.example")), Err(Ok(Error::Unclaimed)));
}

#[test]
fn the_keeper_ends_a_change_by_proving_it_again() {
    let t = office();
    let (owner, thief) = (t.someone(), t.someone());
    let since = t.claim(SHOP, &owner).since;
    t.claim(SHOP, &thief);
    let r = t.claim(SHOP, &owner);
    assert_eq!((r.since, r.proved, r.next, r.asked), (since, t.now(), None, 0));
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(owner.clone()));
    assert_eq!(t.own(SHOP).state().keeper, Some(owner));
    t.later(WAIT);
    assert_eq!(t.desk.try_settle(&t.s(SHOP)), Err(Ok(Error::Nothing)));
}

#[test]
fn proving_it_twice_does_not_make_the_new_owner_wait_longer() {
    let t = office();
    let new = t.someone();
    t.claim(SHOP, &t.someone());
    let at = t.claim(SHOP, &new).at;
    t.later(3 * DAY);
    assert_eq!(t.claim(SHOP, &new).at, at);
    t.later(4 * DAY);
    t.desk.settle(&t.s(SHOP));
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(new));
}

#[test]
fn a_keeper_whose_website_was_stolen_can_object_once() {
    let t = office();
    let (owner, thief, name) = (t.someone(), t.someone(), t.s(SHOP));
    t.claim(SHOP, &owner);
    assert_eq!(t.desk.try_object(&name), Err(Ok(Error::Nothing)));
    let asked = t.claim(SHOP, &thief).asked;
    t.nobody_signs();
    assert!(t.desk.try_object(&name).is_err());
    t.env.mock_all_auths();
    assert_eq!(t.desk.object(&name), asked + 4 * WAIT);
    assert_eq!(t.env.auths()[0].0, owner);
    assert_eq!(t.desk.try_object(&name), Err(Ok(Error::Objected)));
    // The thief shows papers again and again, and gains nothing by it. Neither does the owner's objection last for ever.
    t.later(2 * WAIT);
    assert_eq!(t.claim(SHOP, &thief).at, asked + 4 * WAIT);
    assert_eq!(t.desk.try_settle(&name), Err(Ok(Error::TooEarly)));
    t.later(2 * WAIT);
    t.desk.settle(&name);
    let r = t.desk.record(&name).unwrap();
    assert_eq!((r.keeper, r.proved, r.asked, r.at), (thief, asked, 0, 0));
    // A new change can be objected to again.
    t.claim(SHOP, &owner);
    t.desk.object(&name);
}

#[test]
fn an_objection_holds_whoever_else_the_thief_claims_for() {
    let t = office();
    let (owner, one, two, name) = (t.someone(), t.someone(), t.someone(), t.s(SHOP));
    t.claim(SHOP, &owner);
    t.claim(SHOP, &one);
    let promised = t.desk.object(&name);
    assert_eq!((t.claim(SHOP, &two).at, t.desk.try_object(&name)), (promised, Err(Ok(Error::Objected))));
    t.later(WAIT);
    assert_eq!(t.desk.try_settle(&name), Err(Ok(Error::TooEarly)));
}

#[test]
fn the_time_to_object_ends_with_the_waiting_time() {
    let t = office();
    let name = t.s(SHOP);
    t.claim(SHOP, &t.someone());
    t.claim(SHOP, &t.someone());
    t.later(WAIT - 1);
    t.desk.object(&name);
    t.later(3 * WAIT + 1);
    assert_eq!(t.desk.try_object(&name), Err(Ok(Error::Late)));
}

/// Neither a keeper of long ago nor a stranger ends the right to recall. Only a proof does.
#[test]
fn without_a_good_proof_no_letter_becomes_final() {
    let t = office();
    let (old, new, name) = (t.someone(), t.someone(), t.s(SHOP));
    t.claim(SHOP, &old);
    t.later(GOOD + 1);
    let n = t.post(SHOP, 5).unwrap();
    t.desk.move_to(&name, &new);
    t.own(SHOP).recall(&n);
    t.claim(SHOP, &old);
    t.later(GOOD + 1);
    let n = t.post(SHOP, 6).unwrap();
    t.desk.settle(&name);
    assert_eq!((t.desk.resolve(&name), t.own(SHOP).state().keeper), (None, None));
    t.own(SHOP).recall(&n);
    assert_eq!(t.money.balance(&t.sender), 1_000);
}

#[test]
fn a_former_owner_cannot_spoil_the_claim_of_the_new_one() {
    let t = office();
    let (old, new) = (t.someone(), t.someone());
    t.claim(SHOP, &old);
    t.later(1);
    let paper = t.fresh(SHOP);
    let sig = t.sign(9, SHOP, &new, &paper);
    // Whatever the old one does before it lands, the signed claim stays good.
    t.desk.move_to(&t.s(SHOP), &old);
    t.desk.move_to(&t.s(SHOP), &t.someone());
    assert_eq!(t.show(SHOP, &paper, &new, &sig).unwrap().next, Some(new));
}

#[test]
fn a_proof_lasts_a_quarter() {
    let t = office();
    let owner = t.someone();
    t.claim(SHOP, &owner);
    t.later(GOOD);
    assert_eq!((t.post(SHOP, 1), t.desk.resolve(&t.s(SHOP))), (None, Some(owner.clone())));
    t.later(1);
    assert_eq!((t.desk.resolve(&t.s(SHOP)), t.own(SHOP).state().keeper), (None, None));
    let own = t.own(SHOP);
    // New money can be recalled, and nobody can spend it in the meantime. What came before is still the owner's.
    assert_eq!((t.post(SHOP, 6), t.post(SHOP, 7)), (Some(t.n(1)), Some(t.n(2))));
    assert_eq!(own.try_send(&t.money.address, t.someone(), &2), Err(Ok(BoxError::Held)));
    own.send(&t.money.address, t.someone(), &1);
    own.recall(&t.n(1));
    t.claim(SHOP, &owner);
    assert_eq!((own.try_recall(&t.n(2)), t.held(SHOP)), (Err(Ok(BoxError::TooLate)), 7));
}

#[test]
fn somebody_new_waits_even_after_the_proof_is_old() {
    let t = office();
    let (owner, new) = (t.someone(), t.someone());
    t.claim(SHOP, &owner);
    t.later(2 * GOOD);
    assert_eq!(t.claim(SHOP, &new).next, Some(new));
}

#[test]
fn an_owner_can_give_a_site_back() {
    let t = office();
    let (owner, next) = (t.someone(), t.someone());
    t.claim(SHOP, &owner);
    t.desk.release(&t.s(SHOP));
    assert_eq!((t.desk.resolve(&t.s(SHOP)), t.own(SHOP).state().keeper), (None, None));
    assert_eq!(t.desk.try_release(&t.s(SHOP)), Err(Ok(Error::Unclaimed)));
    assert_eq!(t.desk.try_move_to(&t.s(SHOP), &owner), Err(Ok(Error::Unclaimed)));
    assert_eq!(t.post(SHOP, 5), Some(t.n(0)));
    t.own(SHOP).recall(&t.n(0));
    // The next one does not wait for somebody who has left.
    assert_eq!(t.claim(SHOP, &next).next, None);
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(next));
    assert_eq!(t.desk.try_release(&t.s("nobody.example")), Err(Ok(Error::Unclaimed)));
}

#[test]
#[should_panic]
fn a_wait_without_an_end_is_refused() {
    let t = office();
    t.env.register(Counter, (t.clerk.clone(), BytesN::from_array(&t.env, &[0; 32]), u64::MAX));
}

// --- tokens that lie, and tokens that freeze

/// Keeps a tenth of everything.
#[contract]
struct Greedy;
#[contractimpl]
impl Greedy {
    pub fn balance(env: Env, id: Address) -> i128 {
        env.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn transfer(env: Env, _from: Address, to: Address, amount: i128) {
        env.storage().persistent().set(&to, &(Self::balance(env.clone(), to.clone()) + amount * 9 / 10));
    }
}
/// Says that it moved and moves nothing.
#[contract]
struct Liar;
#[contractimpl]
impl Liar {
    pub fn balance(_env: Env, _id: Address) -> i128 {
        7
    }
    pub fn transfer(_env: Env, _from: Address, _to: Address, _amount: i128) {}
}

#[test]
fn what_is_written_down_is_what_came_in() {
    let t = office();
    for token in [t.env.register(Greedy, ()), t.env.register(Liar, ())] {
        assert_eq!(t.desk.try_post(&t.sender, &token, &t.item(SHOP, 100)), Err(Ok(Error::BadToken)));
    }
    // Something that is no token at all.
    assert!(t.desk.try_post(&t.sender, &t.clerk, &t.item(SHOP, 100)).is_err());
}

#[test]
fn a_frozen_website_freezes_nobody_else() {
    let t = office();
    let issuer = Address::generate(&t.env);
    let asset = t.env.register_stellar_asset_contract_v2(issuer);
    asset.issuer().set_flag(soroban_sdk::testutils::IssuerFlags::RevocableFlag);
    let admin = StellarAssetClient::new(&t.env, &asset.address());
    admin.mint(&t.sender, &100);
    for name in ["bad.example", "good.example"] {
        t.desk.post(&t.sender, &asset.address(), &t.item(name, 10));
    }
    admin.set_authorized(&t.own("bad.example").address, &false);
    assert!(t.own("bad.example").try_recall(&t.n(0)).is_err());
    t.own("good.example").recall(&t.n(1));
}

// --- what others can see, and what storage costs

#[test]
fn everything_is_announced() {
    let t = office();
    let (a, b) = (t.someone(), t.someone());
    let site: BytesN<32> = t.env.crypto().sha256(&Bytes::from_slice(&t.env, SHOP.as_bytes())).into();
    let name = t.s(SHOP);
    let desk = t.desk.address.clone();
    let said = || t.env.events().all().filter_by_contract(&desk).events().to_vec();
    macro_rules! says {
        ($e:expr) => {{
            let heard = said();
            assert_eq!(heard, std::vec![$e.to_xdr(&t.env, &desk)]);
        }};
    }
    let posted = |number, amount| crate::Posted {
        site: site.clone(),
        from: t.sender.clone(),
        name: name.clone(),
        number,
        token: t.money.address.clone(),
        amount,
        note: t.s("Invoice 1042"),
        firm: 0,
    };
    t.post(SHOP, 5);
    says!(posted(Some(t.n(0)), 5));
    let paper = t.fresh(SHOP);
    let sig = t.sign(9, SHOP, &a, &paper);
    t.show(SHOP, &paper, &a, &sig).unwrap();
    says!(crate::Claimed { site: site.clone(), keeper: a.clone(), name: name.clone() });
    t.post(SHOP, 6);
    says!(posted(None, 6));
    t.later(1);
    let paper = t.fresh(SHOP);
    let sig = t.sign(9, SHOP, &b, &paper);
    let at = t.show(SHOP, &paper, &b, &sig).unwrap().at;
    says!(crate::Contested { site: site.clone(), keeper: a, name: name.clone(), next: b.clone(), at });
    t.later(WAIT);
    t.desk.settle(&name);
    says!(crate::Moved { site: site.clone(), keeper: b.clone(), name: name.clone() });
    let own = t.own(SHOP).address;
    t.desk.release(&name);
    let heard = t.env.events().all();
    says!(crate::Released { site, keeper: b, name });
    let last = heard.filter_by_contract(&own);
    assert_eq!(last.events(), [pobox::Locked {}.to_xdr(&t.env, &own)], "giving a website back locks its account");
}

#[test]
fn sending_five_dollars_never_pays_for_months_of_storage() {
    use soroban_sdk::testutils::Deployer;
    let t = office();
    let code = || t.env.deployer().get_contract_code_ttl(&t.desk.address);
    t.env.ledger().with_mut(|l| l.sequence_number += l.min_persistent_entry_ttl - 1000);
    let before = code();
    t.post(SHOP, 5);
    assert!(code() > before && code() <= before + common::STEP, "{before} {}", code());
    // Seventy of them do not pay for more than two months together.
    for _ in 0..70 {
        t.post(SHOP, 1);
    }
    assert!((common::AHEAD - common::STEP..=common::AHEAD).contains(&code()), "{}", code());
    // What belongs to one website is small, so it is paid for months ahead.
    let shop = t.desk.address(&t.s(SHOP));
    assert!(t.env.deployer().get_contract_instance_ttl(&shop) >= common::KEEP);
    let record = |t: &Office| {
        let site: BytesN<32> = t.env.crypto().sha256(&Bytes::from_slice(&t.env, SHOP.as_bytes())).into();
        t.env.as_contract(&t.desk.address, || t.env.storage().persistent().get_ttl(&crate::Key::Record(site)))
    };
    t.claim(SHOP, &t.someone());
    assert!(record(&t) >= common::KEEP - common::DAY);
}

// --- any order of anything

/// Three websites, three people, and 1,500 random calls. After each one the books are compared with a simple
/// model: no money appears or disappears, and whatever can be recalled can be paid.
#[test]
fn no_order_of_calls_creates_or_loses_money() {
    let t = office();
    let sites = ["a.example", "b.example", "c.example"];
    let people: Vec<Address> = (0..3).map(|_| t.someone()).collect();
    let mint = StellarAssetClient::new(&t.env, &t.money.address);
    people.iter().for_each(|p| mint.mint(p, &10_000));
    let total = || {
        let all = people.iter().chain([&t.sender]).map(|p| t.money.balance(p)).sum::<i128>();
        all + sites.iter().map(|s| t.held(s)).sum::<i128>()
    };
    let sum = total();
    let mut seed = 20_261_225u64;
    let mut roll = |n: u64| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed % n
    };
    let mut seen = [0u32; 7];
    for _ in 0..1_500 {
        let (site, who) = (sites[roll(3) as usize], people[roll(3) as usize].clone());
        let name = t.s(site);
        let what = roll(7) as usize;
        let ok = match what {
            0 | 1 => t.desk.try_post(&who, &t.money.address, &t.item(site, 1 + roll(50) as i128)).is_ok(),
            2 => match t.desk.address(&name).exists() {
                true => {
                    let all = t.own(site).letters(&None, &3);
                    let one = all.get(roll(3) as u32);
                    one.is_some_and(|(n, _)| t.own(site).try_recall(&n).is_ok())
                }
                false => false,
            },
            3 => {
                t.later(1);
                t.with(site, &t.fresh(site), &who).is_ok()
            }
            4 => {
                t.later([DAY, WAIT, GOOD / 2][roll(3) as usize]);
                t.desk.try_settle(&name).is_ok()
            }
            5 => match t.desk.resolve(&name) {
                Some(_) => {
                    let has = t.held(site);
                    let some = roll(has as u64 + 2) as i128;
                    t.own(site).try_send(&t.money.address, &who, &some).is_ok_and(|_| some <= has)
                }
                None => {
                    assert!(!t.desk.address(&name).exists() || t.own(site).state().keeper.is_none());
                    false
                }
            },
            _ => roll(2) == 0 && t.desk.try_release(&name).is_ok(),
        };
        seen[what] += ok as u32;
        assert_eq!(total(), sum);
        for s in sites {
            if t.desk.address(&t.s(s)).exists() {
                let (own, st) = (t.own(s), t.own(s).state());
                let open: i128 = own
                    .letters(&None, &9999)
                    .iter()
                    .filter(|(_, l)| l.round == st.round && !l.back)
                    .map(|(_, l)| l.amount)
                    .sum();
                assert!(open <= t.held(s), "{s} owes {open} and has {}", t.held(s));
                assert_eq!(st.keeper, t.desk.resolve(&t.s(s)), "the account and the counter agree on who keeps {s}");
            }
        }
    }
    assert!(seen.iter().all(|n| *n > 5), "every kind of call was tried: {seen:?}");
}
