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
    assert_eq!(PoboxClient::new(&w.env, &w.pobox).keeper(), None);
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
}

#[test]
fn emptying_it_needs_the_keeper_and_pays_nobody_else() {
    let w = world();
    let pobox = PoboxClient::new(&w.env, &w.pobox);
    assert_eq!(pobox.try_empty(&w.money.address), Err(Ok(Error::NoKeeper)));
    w.counter.give(&w.pobox, &w.owner, &2_000);
    assert!(pobox.try_empty(&w.money.address).is_err());
    w.env.mock_all_auths();
    assert_eq!(pobox.empty(&w.money.address), 100);
    assert_eq!(w.money.balance(&w.owner), 100);
}
