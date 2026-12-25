//! A spending card that works only at the websites its owner has named.
//!
//! The card is an account with some dollars in it. Its holder, a colleague or a program, signs with a key that can do one
//! thing: pay the account of a website on the list, up to so much in so much time. The rule is a web address that a
//! person can read, not a Stellar address of 56 letters.
//!
//! This is checked inside the account, at the moment of signing. No app, no server and no bank has to remember it, and a
//! stolen key can only pay websites that the owner chose, and no more than the limit in each period until the owner takes
//! the card back. A rule can also ask that somebody has proved the website, which the `counter` contract knows.
//!
//! It signs the way x402 wants it, which is how programs pay for web pages on Stellar. So an agent can be given one.
#![no_std]
use common::{stay, CounterClient, DAY, KEEP};
use soroban_sdk::{
    auth::{Context, ContractContext, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    symbol_short,
    token::TokenClient,
    Address, BytesN, Env, String, TryFromVal, Vec,
};

#[cfg(test)]
mod test;

/// How many websites one card can name.
const MOST: u32 = 50;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The card pays dollars to websites and does nothing else.
    OnlyPays = 1,
    /// This website is not on the card.
    NotNamed = 2,
    /// That is more than is left for this website now.
    OverLimit = 3,
    /// Nobody has proved this website, and the card asks for that.
    NotProved = 4,
    /// A limit has to be more than nothing, in more than no time.
    BadRule = 5,
    /// There is no room for another website.
    Full = 6,
}

/// What the holder may do at one website.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rule {
    pub site: String,
    /// At most this much in every period.
    pub limit: i128,
    /// How long a period is, in seconds. It begins with the first payment after the last one is over, so around the end of
    /// one up to twice the limit can go in a short time.
    pub every: u64,
    /// Pay only while it is certain who runs the website.
    pub proved: bool,
}

/// What has been spent at one website in the period that began at `since`.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Spent {
    pub amount: i128,
    pub since: u64,
}

#[contracttype]
enum Key {
    Counter,
    Owner,
    Token,
    Holder,
    /// The accounts of all websites on the card.
    Named,
    Rule(Address),
    Spent(Address),
}

#[contract]
pub struct Card;

#[contractimpl]
impl Card {
    /// `holder` is the Ed25519 key that may use the card. `token` is the only money it moves.
    pub fn __constructor(
        env: Env,
        counter: Address,
        owner: Address,
        token: Address,
        holder: BytesN<32>,
        rules: Vec<Rule>,
    ) {
        let store = env.storage().instance();
        store.set(&Key::Counter, &counter);
        store.set(&Key::Owner, &owner);
        store.set(&Key::Token, &token);
        store.set(&Key::Holder, &holder);
        for rule in rules {
            name(&env, rule).unwrap();
        }
    }

    /// The owner puts a website on the card, or changes its rule. What has been spent there stays counted.
    pub fn allow(env: Env, rule: Rule) -> Result<(), Error> {
        owner(&env).require_auth();
        name(&env, rule)
    }

    /// The owner takes a website off the card.
    pub fn forbid(env: Env, site: String) -> Result<(), Error> {
        owner(&env).require_auth();
        let to = account(&env, &site);
        let store = env.storage().instance();
        let mut named = named(&env);
        let at = named.first_index_of(&to).ok_or(Error::NotNamed)?;
        named.remove(at);
        store.set(&Key::Named, &named);
        store.remove(&Key::Rule(to));
        Ok(())
    }

    /// The owner gives the card to another key. The old one is worth nothing from now on.
    pub fn hand_to(env: Env, holder: BytesN<32>) {
        owner(&env).require_auth();
        env.storage().instance().set(&Key::Holder, &holder);
    }

    /// The owner takes money back.
    pub fn take(env: Env, amount: i128) {
        let owner = owner(&env);
        owner.require_auth();
        token(&env).transfer(&env.current_contract_address(), &owner, &amount);
    }

    /// Every website on the card, its rule, and what is left there now.
    pub fn rules(env: Env) -> Vec<(Rule, i128)> {
        let mut list = Vec::new(&env);
        for to in named(&env) {
            let rule: Rule = env.storage().instance().get(&Key::Rule(to.clone())).unwrap();
            let left = rule.limit - spent(&env, &to, &rule).amount;
            list.push_back((rule, left.max(0)));
        }
        list
    }
}

#[contractimpl]
impl CustomAccountInterface for Card {
    type Signature = BytesN<64>;
    type Error = Error;

    fn __check_auth(env: Env, payload: Hash<32>, sig: BytesN<64>, contexts: Vec<Context>) -> Result<(), Error> {
        let holder: BytesN<32> = env.storage().instance().get(&Key::Holder).unwrap();
        env.crypto().ed25519_verify(&holder, &payload.into(), &sig);
        for context in contexts {
            let Context::Contract(c) = context else { return Err(Error::OnlyPays) };
            pay(&env, &c)?;
        }
        // Only for this card and not for the code of all cards. Those who send payments for others (x402) accept no more than
        // a small fee, and no event other than the transfer itself. So there is none here.
        let (me, rent) = (env.current_contract_address(), env.deployer());
        rent.extend_ttl_for_contract_instance_with_limits(me, KEEP, DAY, KEEP);
        Ok(())
    }
}

/// Whether the holder may make this call, and if so, counts it.
fn pay(env: &Env, c: &ContractContext) -> Result<(), Error> {
    if c.contract != token(env).address || c.fn_name != symbol_short!("transfer") || c.args.len() != 3 {
        return Err(Error::OnlyPays);
    }
    let to = c.args.get(1).and_then(|v| Address::try_from_val(env, &v).ok()).ok_or(Error::OnlyPays)?;
    // Less than nothing would give back a part of the limit.
    let amount = c.args.get(2).and_then(|v| i128::try_from_val(env, &v).ok()).filter(|n| *n > 0);
    let amount = amount.ok_or(Error::OnlyPays)?;
    let store = env.storage().instance();
    let rule: Rule = store.get(&Key::Rule(to.clone())).ok_or(Error::NotNamed)?;
    let mut now = spent(env, &to, &rule);
    let left = rule.limit - now.amount;
    if amount > left {
        return Err(Error::OverLimit);
    }
    if rule.proved && counter(env).resolve(&rule.site).is_none() {
        return Err(Error::NotProved);
    }
    now.amount += amount;
    store.set(&Key::Spent(to.clone()), &now);
    Ok(())
}

/// What has been spent in the period that runs now. When the last one is over, a new one begins.
fn spent(env: &Env, to: &Address, rule: &Rule) -> Spent {
    let now = env.ledger().timestamp();
    let fresh = Spent { amount: 0, since: now };
    let last: Spent = env.storage().instance().get(&Key::Spent(to.clone())).unwrap_or(fresh.clone());
    // Nothing was ever spent if it began at zero.
    if last.since == 0 || now >= last.since.saturating_add(rule.every) {
        fresh
    } else {
        last
    }
}

fn name(env: &Env, rule: Rule) -> Result<(), Error> {
    if rule.limit <= 0 || rule.every == 0 {
        return Err(Error::BadRule);
    }
    let to = account(env, &rule.site);
    let mut all = named(env);
    if !all.contains(&to) {
        if all.len() >= MOST {
            return Err(Error::Full);
        }
        all.push_back(to.clone());
        env.storage().instance().set(&Key::Named, &all);
    }
    let store = env.storage().instance();
    // The place for what is spent is paid for now, by the owner, so that the first payment is as cheap as the others.
    if !store.has(&Key::Spent(to.clone())) {
        store.set(&Key::Spent(to.clone()), &Spent { amount: 0, since: 0 });
    }
    store.set(&Key::Rule(to), &rule);
    stay(env);
    Ok(())
}

/// The account of a website. The counter refuses what is no web address.
fn account(env: &Env, site: &String) -> Address {
    counter(env).address(site)
}

fn named(env: &Env) -> Vec<Address> {
    env.storage().instance().get(&Key::Named).unwrap_or(Vec::new(env))
}

fn owner(env: &Env) -> Address {
    env.storage().instance().get(&Key::Owner).unwrap()
}

fn token(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &env.storage().instance().get(&Key::Token).unwrap())
}

fn counter(env: &Env) -> CounterClient<'_> {
    CounterClient::new(env, &env.storage().instance().get(&Key::Counter).unwrap())
}
