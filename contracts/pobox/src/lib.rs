//! The account of a website.
//!
//! Its address follows from the web address alone, so any wallet can pay a website that has never heard of Stellar. Once
//! the website has a keeper, this is an ordinary account in every other way: it can pay, sign and hold whatever any
//! account can. It has no key of its own. It passes every question on to its keeper, who is whoever the `counter`
//! contract says runs the website. When the website changes hands the account goes with it, and its address stays.
#![no_std]
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    token::TokenClient,
    vec, Address, Env, String, Vec,
};

#[cfg(test)]
mod test;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Nobody keeps this account now: the website is unclaimed, its owner is changing, or the last proof is too old.
    NoKeeper = 1,
    /// Somebody other than the keeper tried to answer for this account.
    NotTheKeeper = 2,
}

/// Who answers for this account, and until when.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Keeper {
    pub account: Address,
    pub until: u64,
}

#[contracttype]
enum Key {
    Counter,
    Name,
    Keeper,
}

/// The account went to a keeper.
#[contractevent]
pub struct Given {
    pub account: Address,
    pub until: u64,
}

/// Nobody can use the account until the counter gives it to somebody.
#[contractevent]
pub struct Locked {}

#[contract]
pub struct Pobox;

#[contractimpl]
impl Pobox {
    pub fn __constructor(env: Env, counter: Address, name: String) {
        env.storage().instance().set(&Key::Counter, &counter);
        env.storage().instance().set(&Key::Name, &name);
    }

    /// The counter gives the account to the one who proved the website.
    pub fn give(env: Env, account: Address, until: u64) {
        only_counter(&env);
        env.storage().instance().set(&Key::Keeper, &Keeper { account: account.clone(), until });
        Given { account, until }.publish(&env);
    }

    /// The counter locks the account while the owner of the website is in doubt.
    pub fn lock(env: Env) {
        only_counter(&env);
        env.storage().instance().remove(&Key::Keeper);
        Locked {}.publish(&env);
    }

    /// Sends all of one token to the keeper. A short way for something the keeper could also do with a transfer.
    pub fn empty(env: Env, token: Address) -> Result<i128, Error> {
        let to = keeper(&env)?;
        to.require_auth();
        let (me, money) = (env.current_contract_address(), TokenClient::new(&env, &token));
        let amount = money.balance(&me);
        if amount > 0 {
            money.transfer(&me, &to, &amount);
        }
        Ok(amount)
    }

    /// The web address this account belongs to.
    pub fn name(env: Env) -> String {
        env.storage().instance().get(&Key::Name).unwrap()
    }

    /// The account that answers for this one now, if there is one.
    pub fn keeper(env: Env) -> Option<Address> {
        keeper(&env).ok()
    }
}

#[contractimpl]
impl CustomAccountInterface for Pobox {
    /// There is no signature here, because there is no key here. The keeper signs.
    type Signature = ();
    type Error = Error;

    fn __check_auth(env: Env, _payload: Hash<32>, _signature: (), _contexts: Vec<Context>) -> Result<(), Error> {
        let to = keeper(&env)?;
        if env.custom_account().get_delegated_signers() != vec![&env, to.clone()] {
            return Err(Error::NotTheKeeper);
        }
        env.custom_account().delegate_auth(&to);
        Ok(())
    }
}

fn keeper(env: &Env) -> Result<Address, Error> {
    let store = env.storage().instance();
    store.extend_ttl(30 * 17_280, 120 * 17_280);
    let k: Keeper = store.get(&Key::Keeper).ok_or(Error::NoKeeper)?;
    if env.ledger().timestamp() > k.until {
        return Err(Error::NoKeeper);
    }
    Ok(k.account)
}

fn only_counter(env: &Env) {
    env.storage().instance().get::<_, Address>(&Key::Counter).unwrap().require_auth();
}
