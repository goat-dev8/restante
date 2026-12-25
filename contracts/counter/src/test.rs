extern crate std;

use crate::{Counter, CounterClient, Error, Item, FRESH};
use maker::{hint, NOW};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Bytes, BytesN, Env, String,
};
use std::vec::Vec;

#[path = "../../clerk/src/maker.rs"]
#[allow(dead_code)]
mod maker;

const WAIT: u64 = 7 * 86_400;
const SHOP: &str = "shop.example";
/// Built by `stellar contract build` before the tests run.
const POBOX: &[u8] = include_bytes!("../../target/wasm32v1-none/release/pobox.wasm");

struct Office<'a> {
    env: Env,
    id: Address,
    desk: CounterClient<'a>,
    money: TokenClient<'a>,
    root: BytesN<32>,
    sender: Address,
}

fn office() -> Office<'static> {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let xy = maker::point(&maker::key(1))[1..].to_vec();
    let key: BytesN<96> = Bytes::from_slice(&env, &xy).try_into().unwrap();
    let lock = env.register(clerk::Clerk, (key, NOW + 10 * 365 * 86_400));
    let id = env.register(Counter, (lock, env.deployer().upload_contract_wasm(POBOX), WAIT));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let sender = Address::generate(&env);
    StellarAssetClient::new(&env, &asset).mint(&sender, &1_000);
    Office {
        desk: CounterClient::new(&env, &id),
        money: TokenClient::new(&env, &asset),
        root: env.crypto().sha256(&Bytes::from_slice(&env, &xy)).into(),
        sender,
        env,
        id,
    }
}

impl Office<'_> {
    fn s(&self, x: &str) -> String {
        String::from_str(&self.env, x)
    }
    fn item(&self, name: &str, amount: i128) -> Item {
        Item { name: self.s(name), amount, note: self.s("Invoice 1042"), firm: 0 }
    }
    fn post(&self, name: &str, amount: i128) -> Option<u32> {
        self.desk.post(&self.sender, &self.money.address, &self.item(name, amount))
    }
    fn sign(&self, key: u8, name: &str, to: &Address) -> BytesN<64> {
        let text: Vec<u8> = self.desk.message(&self.s(name), to).iter().collect();
        let k = SigningKey::from_slice(&[key; 32]).unwrap();
        let sig: Signature = k.sign_prehash(&Sha256::digest(&text)).unwrap();
        BytesN::from_array(&self.env, &sig.to_bytes().into())
    }
    fn claim_with(&self, name: &str, cert: &[u8], to: &Address, sig: &BytesN<64>) -> Result<(), Error> {
        let c = Bytes::from_slice(&self.env, cert);
        match self.desk.try_claim(&self.s(name), &c, &self.root, &hint(&self.env, cert), to, sig) {
            Ok(_) => Ok(()),
            Err(e) => Err(e.expect("the network refused the signature")),
        }
    }
    /// The owner of the site proves it with a certificate made just now.
    fn claim(&self, name: &str, to: &Address) -> Result<(), Error> {
        let now = self.env.ledger().timestamp();
        self.claim_with(name, &self.fresh(name, now), to, &self.sign(9, name, to))
    }
    fn fresh(&self, name: &str, now: u64) -> Vec<u8> {
        use maker::*;
        let ext = [usage(0x80), server(1), basic(false), names(&[name])];
        cert(&key(1), &site_key(9), now - 3600, now + 45 * 86_400, &ext)
    }
    fn someone(&self) -> Address {
        Address::generate(&self.env)
    }
}

#[test]
fn money_waits_then_the_owner_gets_it_and_the_next_payment_arrives_at_once() {
    let t = office();
    let owner = t.someone();
    assert_eq!(t.post(SHOP, 5), Some(0));
    assert_eq!(t.post(SHOP, 7), Some(1));
    assert_eq!((t.money.balance(&t.sender), t.money.balance(&t.id)), (988, 12));
    assert_eq!(t.desk.resolve(&t.s(SHOP)), None);

    t.claim(SHOP, &owner).unwrap();
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(owner.clone()));
    assert_eq!(t.desk.hand_over(&t.s(SHOP), &vec![&t.env, 0, 1, 1, 8]), 2);
    assert_eq!((t.money.balance(&owner), t.money.balance(&t.id)), (12, 0));

    assert_eq!(t.post(SHOP, 30), None);
    assert_eq!(t.money.balance(&owner), 42);
    assert_eq!(t.desk.held(&t.s(SHOP), &0, &10).len(), 0);
}

#[test]
fn a_box_can_be_paid_before_it_exists_and_never_moves() {
    let t = office();
    let (owner, buyer) = (t.someone(), t.someone());
    let pobox = t.desk.address(&t.s(SHOP));
    // An ordinary transfer from an ordinary wallet. Nobody has claimed it and there is no contract at this address.
    t.money.transfer(&t.sender, &pobox, &25);
    assert_eq!(t.money.balance(&pobox), 25);

    t.claim(SHOP, &owner).unwrap();
    let its = pobox::PoboxClient::new(&t.env, &pobox);
    assert_eq!(its.name(), t.s(SHOP));
    assert_eq!(its.empty(&t.money.address), 25);
    assert_eq!(its.empty(&t.money.address), 0);
    assert_eq!(t.money.balance(&owner), 25);

    // The site is sold. The address on every old invoice still works, and pays the new owner.
    t.desk.move_to(&t.s(SHOP), &buyer);
    assert_eq!(t.desk.address(&t.s(SHOP)), pobox);
    t.money.transfer(&t.sender, &pobox, &4);
    its.empty(&t.money.address);
    assert_eq!(t.money.balance(&buyer), 4);
}

#[test]
fn a_box_waits_while_the_owner_changes() {
    let t = office();
    t.claim(SHOP, &t.someone()).unwrap();
    let pobox = t.desk.address(&t.s(SHOP));
    t.money.transfer(&t.sender, &pobox, &9);
    t.claim(SHOP, &t.someone()).unwrap();
    let its = pobox::PoboxClient::new(&t.env, &pobox);
    assert_eq!(its.try_empty(&t.money.address), Err(Ok(pobox::Error::NoKeeper)));
    assert_eq!(t.money.balance(&pobox), 9);
}

#[test]
fn every_web_address_has_its_own_box() {
    let t = office();
    let a = t.desk.address(&t.s("a.example"));
    assert_ne!(a, t.desk.address(&t.s("b.example")));
    assert_eq!(a, t.desk.address(&t.s("a.example")));
    assert_eq!(t.desk.try_address(&t.s("A.example")), Err(Ok(Error::BadName)));
}

#[test]
fn the_sender_can_take_it_back_until_somebody_claims() {
    let t = office();
    t.post(SHOP, 5);
    t.post(SHOP, 7);
    t.desk.recall(&t.s(SHOP), &0);
    assert_eq!(t.money.balance(&t.sender), 993);
    assert_eq!(t.desk.try_recall(&t.s(SHOP), &0), Err(Ok(Error::Nothing)));
    t.claim(SHOP, &t.someone()).unwrap();
    assert_eq!(t.desk.try_recall(&t.s(SHOP), &1), Err(Ok(Error::TooLate)));
}

#[test]
fn only_the_sender_can_take_it_back() {
    let t = office();
    t.post(SHOP, 5);
    t.desk.recall(&t.s(SHOP), &0);
    let asked = &t.env.auths()[0];
    assert_eq!(asked.0, t.sender);
}

#[test]
fn a_thief_with_a_real_certificate_for_another_site_is_refused() {
    let t = office();
    let thief = t.someone();
    t.post(SHOP, 5);
    let cert = t.fresh("thief.example", NOW);
    assert_eq!(t.claim_with(SHOP, &cert, &thief, &t.sign(9, SHOP, &thief)), Err(Error::OtherSite));
}

#[test]
fn an_old_certificate_is_refused() {
    let t = office();
    let to = t.someone();
    let cert = t.fresh(SHOP, NOW);
    t.env.ledger().set_timestamp(NOW - 3600 + FRESH + 1);
    assert_eq!(t.claim_with(SHOP, &cert, &to, &t.sign(9, SHOP, &to)), Err(Error::Stale));
    t.env.ledger().set_timestamp(NOW - 3600 + FRESH);
    assert_eq!(t.claim_with(SHOP, &cert, &to, &t.sign(9, SHOP, &to)), Ok(()));
}

#[test]
fn the_kind_that_an_earlier_owner_could_still_get_is_refused() {
    let t = office();
    let to = t.someone();
    use maker::*;
    let ext = [usage(0x80), server(1), basic(false), names(&[SHOP])];
    let long = cert(&key(1), &site_key(9), NOW - 3600, NOW + 89 * 86_400, &ext);
    assert_eq!(t.claim_with(SHOP, &long, &to, &t.sign(9, SHOP, &to)), Err(Error::Stale));
}

#[test]
fn a_proof_lasts_a_year() {
    let t = office();
    let owner = t.someone();
    t.claim(SHOP, &owner).unwrap();
    t.env.ledger().set_timestamp(NOW + 365 * 86_400);
    assert_eq!(t.post(SHOP, 1), None);
    t.env.ledger().set_timestamp(NOW + 365 * 86_400 + 1);
    assert_eq!(t.desk.resolve(&t.s(SHOP)), None);
    assert_eq!(t.post(SHOP, 2), Some(0));
    assert_eq!(t.desk.try_hand_over(&t.s(SHOP), &vec![&t.env, 0]), Err(Ok(Error::Unclaimed)));
    t.claim(SHOP, &owner).unwrap();
    assert_eq!(t.desk.hand_over(&t.s(SHOP), &vec![&t.env, 0]), 1);
    assert_eq!(t.money.balance(&owner), 3);
}

#[test]
fn a_certificate_from_nobody_is_refused() {
    let t = office();
    let to = t.someone();
    use maker::*;
    let ext = [usage(0x80), server(1), basic(false), names(&[SHOP])];
    let own = cert(&key(77), &site_key(9), NOW - 60, NOW + 60, &ext);
    assert_eq!(t.claim_with(SHOP, &own, &to, &t.sign(9, SHOP, &to)), Err(Error::BadCertificate));
}

#[test]
#[should_panic(expected = "the network refused the signature")]
fn a_published_certificate_is_useless_without_its_key() {
    let t = office();
    let thief = t.someone();
    let _ = t.claim_with(SHOP, &t.fresh(SHOP, NOW), &thief, &t.sign(5, SHOP, &thief));
}

#[test]
#[should_panic(expected = "the network refused the signature")]
fn a_signature_cannot_be_sent_to_another_account() {
    let t = office();
    let sig = t.sign(9, SHOP, &t.someone());
    let _ = t.claim_with(SHOP, &t.fresh(SHOP, NOW), &t.someone(), &sig);
}

#[test]
#[should_panic(expected = "the network refused the signature")]
fn a_signature_works_once() {
    let t = office();
    let (first, second) = (t.someone(), t.someone());
    let sig = t.sign(9, SHOP, &first);
    t.claim_with(SHOP, &t.fresh(SHOP, NOW), &first, &sig).unwrap();
    t.desk.move_to(&t.s(SHOP), &second);
    // Without the turn in the message, this old proof would start a change back to the first account.
    let _ = t.claim_with(SHOP, &t.fresh(SHOP, NOW), &first, &sig);
}

#[test]
fn both_forms_of_a_signature_are_fine() {
    let t = office();
    let to = t.someone();
    let s = Signature::from_slice(&t.sign(9, SHOP, &to).to_array()).unwrap();
    let other = Signature::from_scalars(s.r().to_bytes(), (-*s.s()).to_bytes()).unwrap();
    let sig = BytesN::from_array(&t.env, &other.to_bytes().into());
    assert_eq!(t.claim_with(SHOP, &t.fresh(SHOP, NOW), &to, &sig), Ok(()));
}

#[test]
fn a_new_owner_waits_and_money_waits_too() {
    let t = office();
    let (old, new) = (t.someone(), t.someone());
    t.claim(SHOP, &old).unwrap();
    t.claim(SHOP, &new).unwrap();
    assert_eq!(t.desk.resolve(&t.s(SHOP)), None);
    assert_eq!(t.post(SHOP, 5), Some(0));
    assert_eq!(t.desk.try_hand_over(&t.s(SHOP), &vec![&t.env, 0]), Err(Ok(Error::Moving)));
    assert_eq!(t.desk.try_settle(&t.s(SHOP)), Err(Ok(Error::TooEarly)));
    assert_eq!(t.desk.try_move_to(&t.s(SHOP), &old), Err(Ok(Error::Moving)));

    t.env.ledger().set_timestamp(NOW + WAIT);
    t.desk.settle(&t.s(SHOP));
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(new.clone()));
    assert_eq!(t.desk.hand_over(&t.s(SHOP), &vec![&t.env, 0]), 1);
    assert_eq!((t.money.balance(&old), t.money.balance(&new)), (0, 5));
}

#[test]
fn the_owner_stops_a_thief_by_proving_it_again() {
    let t = office();
    let (owner, thief) = (t.someone(), t.someone());
    t.claim(SHOP, &owner).unwrap();
    t.claim(SHOP, &thief).unwrap();
    t.env.ledger().set_timestamp(NOW + 86_400);
    t.claim(SHOP, &owner).unwrap();
    assert_eq!(t.desk.resolve(&t.s(SHOP)), Some(owner.clone()));
    assert_eq!(t.desk.try_settle(&t.s(SHOP)), Err(Ok(Error::Nothing)));
    assert_eq!(t.post(SHOP, 5), None);
    assert_eq!(t.money.balance(&owner), 5);
}

#[test]
fn a_list_is_paid_with_one_signature() {
    let t = office();
    let owner = t.someone();
    t.claim("claimed.example", &owner).unwrap();
    let list =
        vec![&t.env, t.item("claimed.example", 10), t.item("unclaimed.example", 20), t.item("claimed.example", 1)];
    let done = t.desk.post_all(&t.sender, &t.money.address, &list);
    assert_eq!(done, vec![&t.env, None, Some(0), None]);
    assert_eq!((t.money.balance(&owner), t.money.balance(&t.id)), (11, 20));
}

#[test]
fn one_address_has_one_spelling() {
    let t = office();
    let long = std::format!("{}.example", "a".repeat(64));
    let bad = [
        "",
        "example",
        "Example.com",
        "example.com.",
        ".example.com",
        "a..b",
        "-a.com",
        "a-.com",
        "a_b.com",
        "a b.com",
        "10.0.0.1",
        "exämple.com",
        "http://a.com",
        &long,
    ];
    for name in bad {
        let r = t.desk.try_post(&t.sender, &t.money.address, &t.item(name, 1));
        assert_eq!(r, Err(Ok(Error::BadName)), "{name}");
    }
    for name in ["a.co", "xn--exmple-cua.com", "a-b.c-d.example", "1.example", "3com.com"] {
        assert_eq!(t.post(name, 1), Some(0), "{name}");
    }
    let longest = std::format!("{}.{}.{}.{}", "a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(61));
    assert_eq!(t.post(&longest, 1), Some(0));
    assert_eq!(t.desk.try_count(&t.s(&(longest + "d"))), Err(Ok(Error::BadName)));
}

#[test]
fn nothing_and_less_than_nothing_are_refused() {
    let t = office();
    for amount in [0, -5] {
        let r = t.desk.try_post(&t.sender, &t.money.address, &t.item(SHOP, amount));
        assert_eq!(r, Err(Ok(Error::BadAmount)));
    }
    let note = t.s(&"n".repeat(81));
    let r = t.desk.try_post(&t.sender, &t.money.address, &Item { note, ..t.item(SHOP, 1) });
    assert_eq!(r, Err(Ok(Error::LongNote)));
}

/// Any order of calls: the contract always holds exactly what is written down as waiting, and nothing is lost.
#[test]
fn no_order_of_calls_creates_or_loses_money() {
    for seed in 1..=12u64 {
        let t = office();
        let people: Vec<Address> = (0..3).map(|_| t.someone()).collect();
        let sites = ["a.example", "b.example"];
        let mut x = seed.wrapping_mul(0x9e37_79b9_7f4a_7c15);
        let mut dice = |n: u64| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x % n
        };
        for _ in 0..60 {
            let name = sites[dice(2) as usize];
            let who = &people[dice(3) as usize];
            match dice(8) {
                0..=2 => {
                    let _ = t.desk.try_post(&t.sender, &t.money.address, &t.item(name, 1 + dice(40) as i128));
                }
                3 => {
                    let _ = t.desk.try_recall(&t.s(name), &(dice(12) as u32));
                }
                4 => {
                    let _ = t.claim(name, who);
                }
                5 => {
                    let n = dice(12) as u32;
                    let _ = t.desk.try_hand_over(&t.s(name), &vec![&t.env, n, n + 1, n]);
                }
                6 => {
                    let _ = t.desk.try_settle(&t.s(name));
                    let _ = t.desk.try_move_to(&t.s(name), who);
                }
                _ => t.env.ledger().set_timestamp(t.env.ledger().timestamp() + dice(4) * 86_400),
            }
            let noted: i128 = sites
                .iter()
                .flat_map(|n| t.desk.held(&t.s(n), &0, &200).iter().map(|(_, l)| l.amount).collect::<Vec<_>>())
                .sum();
            assert_eq!(t.money.balance(&t.id), noted, "seed {seed}");
            let all: i128 = people.iter().chain([&t.sender, &t.id]).map(|a| t.money.balance(a)).sum();
            assert_eq!(all, 1_000, "seed {seed}");
        }
    }
}

#[test]
fn a_firm_letter_stays_until_the_day_the_sender_named() {
    let t = office();
    let firm = Item { firm: NOW + 30 * 86_400, ..t.item(SHOP, 5) };
    let number = t.desk.post(&t.sender, &t.money.address, &firm).unwrap();
    assert_eq!(t.desk.held(&t.s(SHOP), &0, &9).get(0).unwrap().1.firm, NOW + 30 * 86_400);
    assert_eq!(t.desk.try_recall(&t.s(SHOP), &number), Err(Ok(Error::TooEarly)));
    t.env.ledger().set_timestamp(NOW + 30 * 86_400);
    t.desk.recall(&t.s(SHOP), &number);
    assert_eq!(t.money.balance(&t.sender), 1_000);
}

#[test]
fn a_firm_letter_still_goes_to_the_owner_at_once() {
    let t = office();
    let owner = t.someone();
    let number = t.desk.post(&t.sender, &t.money.address, &Item { firm: NOW + 86_400, ..t.item(SHOP, 5) }).unwrap();
    t.claim(SHOP, &owner).unwrap();
    assert_eq!(t.desk.hand_over(&t.s(SHOP), &vec![&t.env, number]), 1);
    assert_eq!(t.money.balance(&owner), 5);
}

#[test]
fn a_promise_is_a_year_at_most() {
    let t = office();
    let long = |firm| t.desk.try_post(&t.sender, &t.money.address, &Item { firm, ..t.item(SHOP, 5) });
    assert_eq!(long(NOW + 365 * 86_400 + 1), Err(Ok(Error::TooLong)));
    assert_eq!(long(u64::MAX), Err(Ok(Error::TooLong)));
    assert!(long(NOW + 365 * 86_400).is_ok());
}

#[test]
fn the_account_of_a_site_goes_with_its_owner() {
    let t = office();
    let (first, buyer) = (t.someone(), t.someone());
    let its = pobox::PoboxClient::new(&t.env, &t.desk.address(&t.s(SHOP)));
    t.claim(SHOP, &first).unwrap();
    assert_eq!(its.keeper(), Some(first.clone()));
    // Somebody else proves the site: nobody uses its account until that is settled.
    t.claim(SHOP, &buyer).unwrap();
    assert_eq!(its.keeper(), None);
    // The first owner proves it again and has it back.
    t.claim(SHOP, &first).unwrap();
    assert_eq!(its.keeper(), Some(first.clone()));
    t.claim(SHOP, &buyer).unwrap();
    t.env.ledger().set_timestamp(NOW + WAIT);
    t.desk.settle(&t.s(SHOP));
    assert_eq!(its.keeper(), Some(buyer.clone()));
    t.desk.move_to(&t.s(SHOP), &first);
    assert_eq!(its.keeper(), Some(first));
}

#[test]
fn an_old_proof_locks_the_account_of_the_site() {
    let t = office();
    let owner = t.someone();
    t.claim(SHOP, &owner).unwrap();
    let its = pobox::PoboxClient::new(&t.env, &t.desk.address(&t.s(SHOP)));
    t.env.ledger().set_timestamp(NOW + 365 * 86_400);
    assert_eq!(its.keeper(), Some(owner));
    t.env.ledger().set_timestamp(NOW + 365 * 86_400 + 1);
    assert_eq!(its.keeper(), None);
}

#[test]
fn an_owner_can_give_a_site_back() {
    let t = office();
    let (owner, next) = (t.someone(), t.someone());
    t.claim(SHOP, &owner).unwrap();
    let old = t.sign(9, SHOP, &owner);
    t.desk.release(&t.s(SHOP));
    let its = pobox::PoboxClient::new(&t.env, &t.desk.address(&t.s(SHOP)));
    assert_eq!((t.desk.resolve(&t.s(SHOP)), its.keeper()), (None, None));
    // Money is held again, and its sender can recall it again.
    assert_eq!(t.post(SHOP, 5), Some(0));
    t.desk.recall(&t.s(SHOP), &0);
    // The next one does not wait for somebody who has left, and an old signature is worth nothing.
    assert_ne!(old, t.sign(9, SHOP, &owner));
    t.claim(SHOP, &next).unwrap();
    assert_eq!((t.desk.resolve(&t.s(SHOP)), its.keeper()), (Some(next.clone()), Some(next)));
}
