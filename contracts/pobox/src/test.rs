extern crate std;

use crate::{Error, Pobox, PoboxClient};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    xdr::{
        InvokeContractArgs, ScAddress, ScVal, SorobanAddressCredentials, SorobanAddressCredentialsWithDelegates,
        SorobanAuthorizationEntry, SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials,
        SorobanDelegateSignature, StringM, VecM,
    },
    Address, Env, String, TryFromVal, Val, Vec,
};

/// A wallet that says yes to everything it is asked.
#[contract]
struct Willing;
#[contractimpl]
impl CustomAccountInterface for Willing {
    type Signature = ();
    type Error = Error;
    fn __check_auth(_env: Env, _payload: Hash<32>, _signature: (), _contexts: Vec<Context>) -> Result<(), Error> {
        Ok(())
    }
}

/// A wallet that says no.
#[contract]
struct Unwilling;
#[contractimpl]
impl CustomAccountInterface for Unwilling {
    type Signature = ();
    type Error = Error;
    fn __check_auth(_env: Env, _payload: Hash<32>, _signature: (), _contexts: Vec<Context>) -> Result<(), Error> {
        Err(Error::NotTheKeeper)
    }
}

/// Stands in for the counter: a contract may always speak for itself.
#[contract]
struct Counter;
#[contractimpl]
impl Counter {
    pub fn give(env: Env, pobox: Address, account: Address, until: u64) {
        PoboxClient::new(&env, &pobox).give(&account, &until);
    }
    pub fn note(env: Env, pobox: Address, from: Address, token: Address, amount: i128) -> Option<u64> {
        // The amount is the mark, so that a test can say which letter it means.
        PoboxClient::new(&env, &pobox).note(
            &from,
            &token,
            &amount,
            &String::from_str(&env, "hello"),
            &0,
            &(amount as u64),
        )
    }
    pub fn firm(env: Env, pobox: Address, from: Address, token: Address, amount: i128, firm: u64) -> Option<u64> {
        PoboxClient::new(&env, &pobox).note(
            &from,
            &token,
            &amount,
            &String::from_str(&env, ""),
            &firm,
            &(amount as u64),
        )
    }
    pub fn lock(env: Env, pobox: Address) {
        PoboxClient::new(&env, &pobox).lock();
    }
}

struct World {
    env: Env,
    pobox: Address,
    counter: CounterClient<'static>,
    money: TokenClient<'static>,
    owner: Address,
    shop: Address,
}

fn world() -> World {
    let env = Env::default();
    env.ledger().set_timestamp(1_000);
    let counter = env.register(Counter, ());
    let pobox = env.register(Pobox, (counter.clone(), String::from_str(&env, "shop.example")));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    env.mock_all_auths();
    StellarAssetClient::new(&env, &asset).mint(&pobox, &100);
    env.set_auths(&[]);
    World {
        counter: CounterClient::new(&env, &counter),
        money: TokenClient::new(&env, &asset),
        owner: env.register(Willing, ()),
        shop: Address::generate(&env),
        pobox,
        env,
    }
}

impl World {
    /// The box pays the shop, and these accounts are asked to answer for it.
    fn pays(&self, amount: i128, by: &[&Address]) -> bool {
        let addr = |a: &Address| -> ScAddress { a.clone().try_into().unwrap() };
        let val = |v: Val| ScVal::try_from_val(&self.env, &v).unwrap();
        let mut by: std::vec::Vec<_> = by.iter().map(|a| addr(a)).collect();
        by.sort();
        let delegates: std::vec::Vec<_> = by
            .into_iter()
            .map(|address| SorobanDelegateSignature {
                address,
                signature: ScVal::Void,
                nested_delegates: VecM::default(),
            })
            .collect();
        use soroban_sdk::IntoVal;
        let args = std::vec![
            val(self.pobox.into_val(&self.env)),
            val(self.shop.into_val(&self.env)),
            val(amount.into_val(&self.env)),
        ];
        self.env.set_auths(&[SorobanAuthorizationEntry {
            credentials: SorobanCredentials::AddressWithDelegates(SorobanAddressCredentialsWithDelegates {
                address_credentials: SorobanAddressCredentials {
                    address: addr(&self.pobox),
                    nonce: self.money.balance(&self.pobox) as i64,
                    signature_expiration_ledger: 100,
                    signature: ScVal::Void,
                },
                delegates: delegates.try_into().unwrap(),
            }),
            root_invocation: SorobanAuthorizedInvocation {
                function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                    contract_address: addr(&self.money.address),
                    function_name: StringM::try_from("transfer").unwrap().into(),
                    args: args.try_into().unwrap(),
                }),
                sub_invocations: VecM::default(),
            },
        }]);
        self.money.try_transfer(&self.pobox, &self.shop, &amount).is_ok()
    }
}

#[test]
fn the_keeper_spends_from_the_account_of_the_website() {
    let w = world();
    w.counter.give(&w.pobox, &w.owner, &2_000);
    assert!(w.pays(30, &[&w.owner]));
    assert_eq!((w.money.balance(&w.pobox), w.money.balance(&w.shop)), (70, 30));
}

#[test]
fn nobody_spends_before_there_is_a_keeper() {
    let w = world();
    assert!(!w.pays(30, &[&w.owner]));
    assert_eq!(PoboxClient::new(&w.env, &w.pobox).state().keeper, None);
}

#[test]
fn nobody_else_answers_for_it_alone_or_together_with_the_keeper() {
    let w = world();
    let other = w.env.register(Willing, ());
    w.counter.give(&w.pobox, &w.owner, &2_000);
    assert!(!w.pays(30, &[&other]));
    assert!(!w.pays(30, &[&w.owner, &other]));
    assert!(!w.pays(30, &[]));
    assert_eq!(w.money.balance(&w.pobox), 100);
}

#[test]
fn the_keeper_can_say_no() {
    let w = world();
    let no = w.env.register(Unwilling, ());
    w.counter.give(&w.pobox, &no, &2_000);
    assert!(!w.pays(30, &[&no]));
}

#[test]
fn a_lock_and_an_old_proof_stop_the_keeper() {
    let w = world();
    w.counter.give(&w.pobox, &w.owner, &2_000);
    w.counter.lock(&w.pobox);
    assert!(!w.pays(30, &[&w.owner]));
    w.counter.give(&w.pobox, &w.owner, &2_000);
    w.env.ledger().set_timestamp(2_001);
    assert!(!w.pays(30, &[&w.owner]));
    w.env.ledger().set_timestamp(2_000);
    assert!(w.pays(30, &[&w.owner]));
}

#[test]
fn the_account_follows_the_website_to_its_new_owner() {
    let w = world();
    let buyer = w.env.register(Willing, ());
    w.counter.give(&w.pobox, &w.owner, &2_000);
    w.counter.give(&w.pobox, &buyer, &2_000);
    assert!(!w.pays(30, &[&w.owner]));
    assert!(w.pays(30, &[&buyer]));
}

#[test]
fn only_the_counter_gives_and_locks() {
    let w = world();
    let pobox = PoboxClient::new(&w.env, &w.pobox);
    assert!(pobox.try_give(&w.owner, &2_000).is_err());
    assert!(pobox.try_lock().is_err());
    assert!(pobox.try_note(&w.owner, &w.money.address, &5, &String::from_str(&w.env, ""), &0, &0).is_err());
}

#[test]
fn the_keeper_can_pay_without_signing_for_another_account() {
    let w = world();
    let pobox = PoboxClient::new(&w.env, &w.pobox);
    assert_eq!(pobox.try_send(&w.money.address, &w.shop, &1), Err(Ok(Error::NoKeeper)));
    w.counter.give(&w.pobox, &w.owner, &2_000);
    assert!(pobox.try_send(&w.money.address, &w.shop, &1).is_err());
    w.env.mock_all_auths();
    pobox.send(&w.money.address, &w.shop, &100);
    assert_eq!((w.money.balance(&w.shop), w.money.balance(&w.pobox)), (100, 0));
    assert!(pobox.try_send(&w.money.address, &w.shop, &1).is_err());
}

#[test]
fn letters_are_remembered_only_while_nobody_keeps_the_account() {
    let w = world();
    let (pobox, from) = (PoboxClient::new(&w.env, &w.pobox), Address::generate(&w.env));
    let note = |n: i128| w.counter.note(&w.pobox, &from, &w.money.address, &n);
    let n = |mark: u64| pobox.number(&from, &mark);
    assert_eq!((note(10), note(20)), (Some(n(10)), Some(n(20))));
    w.counter.give(&w.pobox, &w.owner, &2_000);
    assert_eq!(note(30), None);
    w.env.ledger().set_timestamp(2_001);
    assert_eq!(note(40), Some(n(40)));
    let s = pobox.state();
    assert_eq!((s.letters, s.last, s.round, s.keeper), (3, Some(n(40)), 1, None));
    let list = |start: Option<u64>, most: u32| {
        pobox.letters(&start, &most).iter().map(|(n, l)| (n, l.amount, l.round)).collect::<std::vec::Vec<_>>()
    };
    assert_eq!(list(None, u32::MAX), [(n(40), 40, 1), (n(20), 20, 0), (n(10), 10, 0)]);
    assert_eq!((list(None, 1), list(Some(n(20)), 1)), (std::vec![(n(40), 40, 1)], std::vec![(n(20), 20, 0)]));
    assert_eq!((list(None, 0), list(Some(7), 9)), (std::vec![], std::vec![]));

    w.env.mock_all_auths();
    assert_eq!(pobox.try_recall(&n(20)), Err(Ok(Error::TooLate)));
    pobox.recall(&n(40));
    assert_eq!((w.money.balance(&from), w.money.balance(&w.pobox)), (40, 60));
    assert_eq!(pobox.try_recall(&n(40)), Err(Ok(Error::NoLetter)));
    // It is not forgotten: the letters before it are still found, and nobody can write another one in its place.
    assert!(pobox.letters(&None, &1).get(0).unwrap().1.back);
    assert_eq!(list(None, 9).len(), 3);
    assert!(w.counter.try_note(&w.pobox, &from, &w.money.address, &40).is_err());
}

/// What a transaction writes has to be known before it is sent. So nothing that others post may change it.
#[test]
fn the_number_of_a_letter_does_not_depend_on_other_people() {
    let w = world();
    let pobox = PoboxClient::new(&w.env, &w.pobox);
    let (a, b) = (Address::generate(&w.env), Address::generate(&w.env));
    let known = pobox.number(&b, &7);
    (1..5).for_each(|n| {
        w.counter.note(&w.pobox, &a, &w.money.address, &n);
    });
    assert_eq!(w.counter.note(&w.pobox, &b, &w.money.address, &7), Some(known));
    assert_ne!(w.counter.note(&w.pobox, &a, &w.money.address, &7), Some(known), "the same mark of somebody else");
}

/// A token that asks for the same letter again while it is being paid back.
#[contract]
struct Again;
#[contractimpl]
impl Again {
    pub fn balance(_env: Env, _id: Address) -> i128 {
        0
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        let pobox = PoboxClient::new(&env, &from);
        pobox.recall(&pobox.number(&to, &(amount as u64)));
    }
}

#[test]
fn a_token_cannot_recall_a_letter_twice() {
    let w = world();
    let (pobox, token) = (PoboxClient::new(&w.env, &w.pobox), w.env.register(Again, ()));
    let from = Address::generate(&w.env);
    let n = w.counter.note(&w.pobox, &from, &token, &5).unwrap();
    w.env.mock_all_auths();
    assert!(pobox.try_recall(&n).is_err());
}

#[test]
fn it_tells_what_happens_to_it() {
    use soroban_sdk::{testutils::Events, Event};
    let w = world();
    let from = Address::generate(&w.env);
    let heard = || w.env.events().all().filter_by_contract(&w.pobox).events().to_vec();
    let number = w.counter.note(&w.pobox, &from, &w.money.address, &5).unwrap();
    w.env.mock_all_auths();
    PoboxClient::new(&w.env, &w.pobox).recall(&number);
    let back = crate::Recalled { to: from, number, token: w.money.address.clone(), amount: 5 };
    assert_eq!(heard(), std::vec![back.to_xdr(&w.env, &w.pobox)]);
    w.counter.give(&w.pobox, &w.owner, &2_000);
    assert_eq!(heard(), std::vec![crate::Given { keeper: w.owner.clone(), until: 2_000 }.to_xdr(&w.env, &w.pobox)]);
    w.counter.lock(&w.pobox);
    assert_eq!(heard(), std::vec![crate::Locked {}.to_xdr(&w.env, &w.pobox)]);
}

#[test]
fn only_the_sender_recalls_a_letter_and_only_when_they_said_they_might() {
    let w = world();
    let (pobox, from) = (PoboxClient::new(&w.env, &w.pobox), Address::generate(&w.env));
    let five = w.counter.note(&w.pobox, &from, &w.money.address, &5).unwrap();
    let six = w.counter.firm(&w.pobox, &from, &w.money.address, &6, &1_500).unwrap();
    assert!(pobox.try_recall(&five).is_err(), "nobody signed");
    w.env.mock_all_auths();
    pobox.recall(&five);
    assert_eq!(w.env.auths()[0].0, from);
    assert_eq!(pobox.try_recall(&six), Err(Ok(Error::TooEarly)));
    w.env.ledger().set_timestamp(1_499);
    assert_eq!(pobox.try_recall(&six), Err(Ok(Error::TooEarly)));
    w.env.ledger().set_timestamp(1_500);
    pobox.recall(&six);
    assert_eq!(w.money.balance(&from), 11);
}
