extern crate std;

use crate::{Card, CardClient, Error, Rule};
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    auth::{Context, ContractContext, ContractExecutable, CreateContractHostFnContext},
    contract, contractimpl, contracttype,
    testutils::{Address as _, BytesN as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, IntoVal, InvokeError, String, Symbol, Val, Vec,
};

/// Stands in for the counter.
#[contract]
struct Counter;
#[contracttype]
enum Key {
    Box(String),
    Proved(String),
}
#[contractimpl]
impl Counter {
    pub fn prove(env: Env, name: String, yes: bool) {
        env.storage().instance().set(&Key::Proved(name), &yes);
    }
    pub fn resolve(env: Env, name: String) -> Option<Address> {
        let yes: bool = env.storage().instance().get(&Key::Proved(name)).unwrap_or(false);
        yes.then(|| env.current_contract_address())
    }
    pub fn address(env: Env, name: String) -> Address {
        let key = Key::Box(name);
        env.storage().instance().get(&key).unwrap_or_else(|| {
            let new = env
                .deployer()
                .with_current_contract(env.crypto().sha256(&soroban_sdk::xdr::ToXdr::to_xdr(key.clone_name(), &env)))
                .deployed_address();
            env.storage().instance().set(&key, &new);
            new
        })
    }
}
impl Key {
    fn clone_name(&self) -> String {
        match self {
            Key::Box(n) | Key::Proved(n) => n.clone(),
        }
    }
}

const DAY: u64 = 86_400;

struct Desk {
    env: Env,
    counter: CounterClient<'static>,
    card: CardClient<'static>,
    money: TokenClient<'static>,
    owner: Address,
    key: SigningKey,
}

fn desk() -> Desk {
    let env = Env::default();
    env.ledger().set_timestamp(1_000_000);
    env.mock_all_auths();
    let counter = CounterClient::new(&env, &env.register(Counter, ()));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let owner = Address::generate(&env);
    let key = SigningKey::from_bytes(&[7; 32]);
    let rules = vec![&env, rule(&env, "api.example", 20, false), rule(&env, "shop.example", 5, true)];
    let holder = BytesN::from_array(&env, key.verifying_key().as_bytes());
    let card = env.register(Card, (counter.address.clone(), owner.clone(), asset.clone(), holder, rules));
    StellarAssetClient::new(&env, &asset).mint(&card, &1_000);
    Desk { card: CardClient::new(&env, &card), money: TokenClient::new(&env, &asset), counter, owner, key, env }
}

fn rule(env: &Env, site: &str, limit: i128, proved: bool) -> Rule {
    Rule { site: String::from_str(env, site), limit, every: DAY, proved }
}

impl Desk {
    fn at(&self, site: &str) -> Address {
        self.counter.address(&String::from_str(&self.env, site))
    }
    fn call(&self, contract: &Address, name: &str, args: Vec<Val>) -> Context {
        Context::Contract(ContractContext { contract: contract.clone(), fn_name: Symbol::new(&self.env, name), args })
    }
    fn transfer(&self, to: &Address, amount: i128) -> Context {
        self.call(&self.money.address, "transfer", (self.card.address.clone(), to.clone(), amount).into_val(&self.env))
    }
    /// Asks the card whether this key may do all of this.
    fn ask(&self, key: &SigningKey, what: &[Context]) -> Result<(), Result<Error, InvokeError>> {
        let payload = BytesN::random(&self.env);
        let sig = BytesN::from_array(&self.env, &key.sign(&payload.to_array()).to_bytes());
        let contexts = Vec::from_slice(&self.env, what);
        self.env.try_invoke_contract_check_auth::<Error>(
            &self.card.address,
            &payload,
            sig.into_val(&self.env),
            &contexts,
        )
    }
    fn pays(&self, site: &str, amount: i128) -> Result<(), Error> {
        self.ask(&self.key, &[self.transfer(&self.at(site), amount)]).map_err(|e| e.unwrap())
    }
    fn left(&self) -> std::vec::Vec<i128> {
        self.card.rules().iter().map(|(_, left)| left).collect()
    }
}

#[test]
fn it_pays_the_websites_on_the_card_up_to_their_limit() {
    let d = desk();
    assert_eq!(d.pays("api.example", 15), Ok(()));
    assert_eq!(d.pays("api.example", 6), Err(Error::OverLimit));
    assert_eq!(d.pays("api.example", 5), Ok(()));
    assert_eq!(d.pays("api.example", 1), Err(Error::OverLimit));
    assert_eq!(d.left(), [0, 5]);
    d.env.ledger().with_mut(|l| l.timestamp += DAY - 1);
    assert_eq!(d.pays("api.example", 1), Err(Error::OverLimit));
    d.env.ledger().with_mut(|l| l.timestamp += 1);
    assert_eq!(d.left(), [20, 5]);
    assert_eq!(d.pays("api.example", 20), Ok(()));
}

#[test]
fn it_pays_nobody_else() {
    let d = desk();
    assert_eq!(d.pays("other.example", 1), Err(Error::NotNamed));
    let thief = Address::generate(&d.env);
    assert_eq!(d.ask(&d.key, &[d.transfer(&thief, 1)]), Err(Ok(Error::NotNamed)));
    // One bad payment spoils the whole transaction.
    let both = [d.transfer(&d.at("api.example"), 1), d.transfer(&thief, 1)];
    assert_eq!(d.ask(&d.key, &both), Err(Ok(Error::NotNamed)));
}

#[test]
fn many_payments_at_once_count_together() {
    let d = desk();
    let one = d.transfer(&d.at("api.example"), 11);
    assert_eq!(d.ask(&d.key, &[one.clone(), one]), Err(Ok(Error::OverLimit)));
    assert_eq!(d.left(), [20, 5], "and a refusal costs nothing");
}

#[test]
fn it_can_ask_that_somebody_has_proved_the_website() {
    let d = desk();
    let shop = String::from_str(&d.env, "shop.example");
    assert_eq!(d.pays("shop.example", 1), Err(Error::NotProved));
    d.counter.prove(&shop, &true);
    assert_eq!(d.pays("shop.example", 1), Ok(()));
    d.counter.prove(&shop, &false);
    assert_eq!(d.pays("shop.example", 1), Err(Error::NotProved));
}

#[test]
fn it_does_nothing_but_pay() {
    let d = desk();
    let (me, api) = (d.card.address.clone(), d.at("api.example"));
    let e = &d.env;
    let other = Address::generate(e);
    for what in [
        d.call(&d.money.address, "approve", (me.clone(), api.clone(), 5i128, 9u32).into_val(e)),
        d.call(&d.money.address, "burn", (me.clone(), 5i128).into_val(e)),
        d.call(&d.money.address, "donate", (me.clone(), api.clone(), 5i128).into_val(e)),
        d.call(&other, "transfer", (me.clone(), api.clone(), 5i128).into_val(e)),
        d.call(&d.money.address, "transfer", (me.clone(), api.clone()).into_val(e)),
        d.call(&d.money.address, "transfer", (me.clone(), 7u32, 5i128).into_val(e)),
        d.call(&d.money.address, "transfer", (me.clone(), api.clone(), 5u32).into_val(e)),
        d.transfer(&api, 0),
        d.transfer(&api, -5),
        Context::CreateContractHostFn(CreateContractHostFnContext {
            executable: ContractExecutable::Wasm(BytesN::from_array(e, &[0; 32])),
            salt: BytesN::from_array(e, &[0; 32]),
        }),
    ] {
        assert_eq!(d.ask(&d.key, &[what]), Err(Ok(Error::OnlyPays)));
    }
}

#[test]
fn only_the_key_of_the_holder_works() {
    let d = desk();
    let other = SigningKey::from_bytes(&[8; 32]);
    let pay = [d.transfer(&d.at("api.example"), 1)];
    assert!(d.ask(&other, &pay).is_err());
    d.card.hand_to(&BytesN::from_array(&d.env, other.verifying_key().as_bytes()));
    assert_eq!(d.ask(&other, &pay), Ok(()));
    assert!(d.ask(&d.key, &pay).is_err());
}

#[test]
fn only_the_owner_changes_the_card() {
    let d = desk();
    let api = String::from_str(&d.env, "api.example");
    d.card.allow(&rule(&d.env, "new.example", 9, false));
    assert_eq!(d.env.auths()[0].0, d.owner);
    d.card.forbid(&api);
    assert_eq!(d.env.auths()[0].0, d.owner);
    assert_eq!((d.pays("api.example", 1), d.pays("new.example", 9)), (Err(Error::NotNamed), Ok(())));
    assert_eq!(d.card.try_forbid(&api), Err(Ok(Error::NotNamed)));
    d.card.take(&400);
    assert_eq!((d.money.balance(&d.owner), d.money.balance(&d.card.address)), (400, 600));
    d.env.set_auths(&[]);
    assert!(d.card.try_allow(&rule(&d.env, "x.example", 9, false)).is_err());
    assert!(d.card.try_forbid(&String::from_str(&d.env, "new.example")).is_err());
    assert!(d.card.try_hand_to(&BytesN::from_array(&d.env, &[1; 32])).is_err());
    assert!(d.card.try_take(&1).is_err());
}

#[test]
fn a_new_limit_does_not_forget_what_was_spent() {
    let d = desk();
    d.pays("api.example", 15).unwrap();
    d.card.allow(&rule(&d.env, "api.example", 18, false));
    assert_eq!(d.left(), [3, 5]);
    d.card.allow(&rule(&d.env, "api.example", 10, false));
    assert_eq!(d.left(), [0, 5]);
    assert_eq!(d.pays("api.example", 1), Err(Error::OverLimit));
}

#[test]
fn nonsense_is_refused() {
    let d = desk();
    let bad = |r: Rule| d.card.try_allow(&r).map(|_| ()).map_err(|e| e.unwrap());
    assert_eq!(bad(rule(&d.env, "a.example", 0, false)), Err(Error::BadRule));
    assert_eq!(bad(rule(&d.env, "a.example", -1, false)), Err(Error::BadRule));
    assert_eq!(bad(Rule { every: 0, ..rule(&d.env, "a.example", 1, false) }), Err(Error::BadRule));
    for i in 2..50 {
        bad(rule(&d.env, &std::format!("s{i}.example"), 1, false)).unwrap();
    }
    assert_eq!(bad(rule(&d.env, "one-more.example", 1, false)), Err(Error::Full));
    assert_eq!(bad(rule(&d.env, "api.example", 1, false)), Ok(()), "a change needs no room");
}

/// A facilitator of x402 sends the payment for the holder. It refuses one with any event other than the transfer.
#[test]
fn a_payment_says_nothing_but_the_transfer() {
    use soroban_sdk::testutils::Events;
    let d = desk();
    assert_eq!(d.pays("api.example", 5), Ok(()));
    assert_eq!(d.env.events().all().filter_by_contract(&d.card.address).events().len(), 0);
}

#[test]
fn a_website_that_comes_back_has_not_forgotten() {
    let d = desk();
    let api = rule(&d.env, "api.example", 20, false);
    d.pays("api.example", 15).unwrap();
    d.card.forbid(&api.site);
    d.card.allow(&api);
    assert_eq!(d.left(), [5, 5]);
}
