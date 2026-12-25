extern crate std;

use crate::{Error, Invoices, InvoicesClient, State};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, IntoVal, String,
};

/// Stands in for the counter. The real one is tested on its own.
#[contract]
struct Counter;
#[contracttype]
enum Key {
    Owner(String),
    Box(String),
}
#[contractimpl]
impl Counter {
    pub fn set(env: Env, name: String, owner: Option<Address>) {
        env.storage().instance().set(&Key::Owner(name), &owner);
    }
    pub fn set_box(env: Env, name: String, at: Address) {
        env.storage().instance().set(&Key::Box(name), &at);
    }
    pub fn resolve(env: Env, name: String) -> Option<Address> {
        env.storage().instance().get::<_, Option<Address>>(&Key::Owner(name)).flatten()
    }
    pub fn address(env: Env, name: String) -> Address {
        env.storage().instance().get(&Key::Box(name)).unwrap()
    }
}

struct Desk {
    env: Env,
    counter: CounterClient<'static>,
    bills: InvoicesClient<'static>,
    money: TokenClient<'static>,
    shop: Address,
    /// The account of shop.example.
    account: Address,
    payer: Address,
    file: BytesN<32>,
}

fn desk() -> Desk {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let counter = CounterClient::new(&env, &env.register(Counter, ()));
    let bills = InvoicesClient::new(&env, &env.register(Invoices, (counter.address.clone(),)));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let (shop, account, payer) = (Address::generate(&env), Address::generate(&env), Address::generate(&env));
    StellarAssetClient::new(&env, &asset).mint(&payer, &1_000);
    counter.set(&String::from_str(&env, "shop.example"), &Some(shop.clone()));
    counter.set_box(&String::from_str(&env, "shop.example"), &account);
    Desk {
        money: TokenClient::new(&env, &asset),
        file: BytesN::from_array(&env, &[7; 32]),
        counter,
        bills,
        shop,
        account,
        payer,
        env,
    }
}

impl Desk {
    fn s(&self, x: &str) -> String {
        String::from_str(&self.env, x)
    }
    fn issue(&self, site: &str, amount: i128) -> Result<(), Error> {
        let note = self.s("Invoice 1042");
        match self.bills.try_issue(&self.s(site), &self.file, &self.money.address, &amount, &9_000, &note) {
            Ok(_) => Ok(()),
            Err(e) => Err(e.unwrap()),
        }
    }
    fn pay(&self, site: &str) -> Result<(), Error> {
        match self.bills.try_pay(&self.payer, &self.s(site), &self.file) {
            Ok(_) => Ok(()),
            Err(e) => Err(e.unwrap()),
        }
    }
}

#[test]
fn a_real_invoice_is_known_and_its_money_goes_to_the_website() {
    let d = desk();
    d.issue("shop.example", 240).unwrap();
    let seen = d.bills.look(&d.file).get(0).unwrap();
    assert_eq!((seen.site, seen.amount, seen.due, seen.state), (d.s("shop.example"), 240, 9_000, State::Open));
    d.env.ledger().set_timestamp(2_000);
    d.pay("shop.example").unwrap();
    assert_eq!((d.money.balance(&d.account), d.money.balance(&d.payer)), (240, 760));
    assert_eq!(d.bills.look(&d.file).get(0).unwrap().state, State::Paid(d.payer.clone(), 2_000));
}

#[test]
fn a_changed_file_is_unknown() {
    let d = desk();
    d.issue("shop.example", 240).unwrap();
    let mut other = d.file.to_array();
    other[31] ^= 1;
    assert_eq!(d.bills.look(&BytesN::from_array(&d.env, &other)).len(), 0);
}

#[test]
fn it_is_paid_once() {
    let d = desk();
    d.issue("shop.example", 240).unwrap();
    d.pay("shop.example").unwrap();
    assert_eq!(d.pay("shop.example"), Err(Error::Paid));
    assert_eq!(d.money.balance(&d.account), 240);
}

#[test]
fn only_the_one_who_runs_the_website_can_register_and_withdraw() {
    let d = desk();
    let thief = Address::generate(&d.env);
    let args = (d.s("shop.example"), d.file.clone(), d.money.address.clone(), 240i128, 9_000u64, d.s("x"));
    d.env.mock_auths(&[MockAuth {
        address: &thief,
        invoke: &MockAuthInvoke {
            contract: &d.bills.address,
            fn_name: "issue",
            args: args.into_val(&d.env),
            sub_invokes: &[],
        },
    }]);
    let bad = d.bills.try_issue(&d.s("shop.example"), &d.file, &d.money.address, &240, &9_000, &d.s("x"));
    assert!(bad.is_err());
    assert_eq!(d.bills.look(&d.file).len(), 0);
    d.env.mock_all_auths();
    assert_eq!(d.issue("nobody.example", 240), Err(Error::Unclaimed));
}

#[test]
fn a_withdrawn_invoice_takes_no_money() {
    let d = desk();
    d.issue("shop.example", 240).unwrap();
    d.bills.withdraw(&d.s("shop.example"), &d.file);
    assert_eq!(d.pay("shop.example"), Err(Error::Withdrawn));
    assert_eq!(d.bills.try_withdraw(&d.s("shop.example"), &d.file), Err(Ok(Error::Withdrawn)));
    assert_eq!(d.issue("shop.example", 240), Err(Error::Twice));
}

#[test]
fn being_first_does_not_block_the_real_sender() {
    let d = desk();
    d.counter.set(&d.s("sh0p.example"), &Some(Address::generate(&d.env)));
    d.issue("sh0p.example", 999).unwrap();
    d.issue("shop.example", 240).unwrap();
    let seen = d.bills.look(&d.file);
    assert_eq!((seen.len(), seen.get(1).unwrap().site), (2, d.s("shop.example")));
    d.pay("shop.example").unwrap();
    assert_eq!(d.money.balance(&d.account), 240);
}

#[test]
fn a_ninth_website_cannot_make_the_list_longer() {
    let d = desk();
    for i in 0..9 {
        let site = std::format!("s{i}.example");
        d.counter.set(&d.s(&site), &Some(d.shop.clone()));
        assert_eq!(d.issue(&site, 1), if i < 8 { Ok(()) } else { Err(Error::Crowded) });
    }
}

#[test]
fn it_is_paid_to_the_website_whoever_runs_it_then() {
    let d = desk();
    d.issue("shop.example", 240).unwrap();
    // While nobody is certain to run it, the payer could neither recall the money nor know who gets it.
    d.counter.set(&d.s("shop.example"), &None);
    assert_eq!(d.pay("shop.example"), Err(Error::Unclaimed));
    d.counter.set(&d.s("shop.example"), &Some(Address::generate(&d.env)));
    d.pay("shop.example").unwrap();
    assert_eq!(d.money.balance(&d.account), 240);
}

#[test]
fn a_website_with_a_very_long_name_sends_invoices_too() {
    let d = desk();
    let long = std::format!("{0}.{0}.{0}.example", "a".repeat(60));
    d.counter.set(&d.s(&long), &Some(Address::generate(&d.env)));
    d.issue(&long, 240).unwrap();
    assert_eq!(d.bills.look(&d.file).get(0).unwrap().site, d.s(&long));
}

#[test]
fn nobody_pays_for_somebody_else() {
    let d = desk();
    d.issue("shop.example", 240).unwrap();
    d.env.set_auths(&[]);
    assert!(d.bills.try_pay(&d.payer, &d.s("shop.example"), &d.file).is_err());
    assert!(d.bills.try_withdraw(&d.s("shop.example"), &d.file).is_err());
    assert_eq!(d.bills.look(&d.file).get(0).unwrap().state, State::Open);
}

#[test]
fn it_tells_what_happens_to_an_invoice() {
    use soroban_sdk::{testutils::Events, Event};
    let d = desk();
    let heard = || d.env.events().all().filter_by_contract(&d.bills.address).events().to_vec();
    let (file, site, token) = (d.file.clone(), d.s("shop.example"), d.money.address.clone());
    d.issue("shop.example", 240).unwrap();
    let one = crate::Issued {
        file: file.clone(),
        site: site.clone(),
        token: token.clone(),
        amount: 240,
        due: 9_000,
        note: d.s("Invoice 1042"),
    };
    assert_eq!(heard(), std::vec![one.to_xdr(&d.env, &d.bills.address)]);
    d.pay("shop.example").unwrap();
    let two =
        crate::Settled { file, site: site.clone(), by: d.payer.clone(), to: d.account.clone(), token, amount: 240 };
    assert_eq!(heard(), std::vec![two.to_xdr(&d.env, &d.bills.address)]);
    let next = BytesN::from_array(&d.env, &[8; 32]);
    d.bills.issue(&site, &next, &d.money.address, &60, &0, &d.s(""));
    d.bills.withdraw(&site, &next);
    let three = crate::Cancelled { file: next, site };
    assert_eq!(heard(), std::vec![three.to_xdr(&d.env, &d.bills.address)]);
}

#[test]
fn nonsense_is_refused() {
    let d = desk();
    assert_eq!(d.issue("shop.example", 0), Err(Error::BadAmount));
    assert_eq!(d.issue("shop.example", -5), Err(Error::BadAmount));
    let long = d.s(&"a".repeat(81));
    let bad = d.bills.try_issue(&d.s("shop.example"), &d.file, &d.money.address, &1, &0, &long);
    assert_eq!(bad, Err(Ok(Error::LongNote)));
    assert_eq!(d.pay("shop.example"), Err(Error::Unknown));
}

#[test]
fn a_payer_without_the_money_leaves_it_open() {
    let d = desk();
    d.issue("shop.example", 5_000).unwrap();
    assert!(d.bills.try_pay(&d.payer, &d.s("shop.example"), &d.file).is_err());
    assert_eq!(d.bills.look(&d.file).get(0).unwrap().state, State::Open);
}
