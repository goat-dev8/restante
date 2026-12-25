//! The account of a website.
//!
//! Its address follows from the web address alone, so a website that has never heard of Stellar can be paid today. The
//! money stays here from the first moment. Whoever proves to the `counter` that they run the website becomes the keeper,
//! and from then on this is an ordinary account in every way: it can pay, sign and hold whatever any account can.
//!
//! It has no key of its own. It passes every question on to its keeper. When the website changes hands the account goes
//! with it, and its address stays.
//!
//! While nobody keeps it, a letter still belongs to its sender, who can recall it. Money that was sent here by a plain
//! transfer cannot be recalled, because a transfer does not say who may.
#![no_std]
use common::{stay, DAY, KEEP};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    token::TokenClient,
    vec, Address, Env, MuxedAddress, String, Vec,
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
    /// There is no such letter, or it was recalled before.
    NoLetter = 3,
    /// Somebody has proved the website since this letter was posted, so it is theirs.
    TooLate = 4,
    /// The sender promised to leave it until later.
    TooEarly = 5,
}

/// Who answers for this account, and until when.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Keeper {
    pub account: Address,
    pub until: u64,
}

/// Money that somebody posted while nobody kept the account.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Letter {
    pub from: Address,
    pub token: Address,
    pub amount: i128,
    pub note: String,
    pub at: u64,
    /// The sender promised not to recall it before this time. Zero is no promise.
    pub firm: u64,
}

/// Everything about this account in one answer.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    pub name: String,
    /// The one who answers for it now.
    pub keeper: Option<Address>,
    /// How many letters were ever posted here while it had no keeper.
    pub letters: u32,
    /// Letters with a lower number belong to the website.
    pub done: u32,
}

#[contracttype]
enum Key {
    Counter,
    Name,
    Keeper,
    Letters,
    Done,
    Letter(u32),
}

/// The account went to a keeper, with all that is in it.
#[contractevent]
pub struct Given {
    #[topic]
    pub keeper: Address,
    pub until: u64,
}

/// Nobody can use the account until the counter gives it to somebody.
#[contractevent]
pub struct Locked {}

/// A sender took a letter back.
#[contractevent]
pub struct Recalled {
    #[topic]
    pub to: Address,
    pub number: u32,
    pub token: Address,
    pub amount: i128,
}

#[contract]
pub struct Pobox;

#[contractimpl]
impl Pobox {
    pub fn __constructor(env: Env, counter: Address, name: String) {
        let store = env.storage().instance();
        store.set(&Key::Counter, &counter);
        store.set(&Key::Name, &name);
    }

    /// The counter gives the account to the one who proved the website. All letters so far are theirs now.
    pub fn give(env: Env, keeper: Address, until: u64) {
        only_counter(&env);
        let store = env.storage().instance();
        store.set(&Key::Keeper, &Keeper { account: keeper.clone(), until });
        store.set(&Key::Done, &number(&env, Key::Letters));
        Given { keeper, until }.publish(&env);
    }

    /// The counter locks the account while the owner of the website is in doubt.
    pub fn lock(env: Env) {
        only_counter(&env);
        env.storage().instance().remove(&Key::Keeper);
        Locked {}.publish(&env);
    }

    /// The counter says who sent the money that has just come in. While somebody keeps the account it belongs to them, and
    /// there is nothing to remember. Otherwise this returns the number of the letter.
    pub fn note(env: Env, from: Address, token: Address, amount: i128, note: String, firm: u64) -> Option<u32> {
        only_counter(&env);
        if keeper(&env).is_ok() {
            return None;
        }
        let n = number(&env, Key::Letters);
        let slot = Key::Letter(n);
        let at = env.ledger().timestamp();
        env.storage().persistent().set(&slot, &Letter { from, token, amount, note, at, firm });
        env.storage().persistent().extend_ttl(&slot, KEEP, KEEP);
        env.storage().instance().set(&Key::Letters, &(n + 1));
        Some(n)
    }

    /// Gives a letter back to its sender, as long as nobody has proved the website since it was posted.
    pub fn recall(env: Env, letter: u32) -> Result<(), Error> {
        let slot = Key::Letter(letter);
        let l: Letter = env.storage().persistent().get(&slot).ok_or(Error::NoLetter)?;
        l.from.require_auth();
        if letter < number(&env, Key::Done) {
            return Err(Error::TooLate);
        }
        if env.ledger().timestamp() < l.firm {
            return Err(Error::TooEarly);
        }
        // Forgotten first, so that nothing the token does can recall it twice.
        env.storage().persistent().remove(&slot);
        TokenClient::new(&env, &l.token).transfer(&env.current_contract_address(), &l.from, &l.amount);
        Recalled { to: l.from, number: letter, token: l.token, amount: l.amount }.publish(&env);
        Ok(())
    }

    /// Pays somebody from this account. The keeper could do the same with a transfer in the name of this account, but not
    /// every wallet can sign for another account yet. `to` may be an account at an exchange, with its number.
    pub fn send(env: Env, token: Address, to: MuxedAddress, amount: i128) -> Result<(), Error> {
        keeper(&env)?.require_auth();
        TokenClient::new(&env, &token).transfer(&env.current_contract_address(), &to, &amount);
        Ok(())
    }

    /// Letters from number `start` on, looking at no more than `most` numbers.
    pub fn letters(env: Env, start: u32, most: u32) -> Vec<(u32, Letter)> {
        let mut list = Vec::new(&env);
        for n in start..number(&env, Key::Letters).min(start.saturating_add(most)) {
            if let Some(l) = env.storage().persistent().get(&Key::Letter(n)) {
                list.push_back((n, l));
            }
        }
        list
    }

    pub fn state(env: Env) -> State {
        State {
            name: env.storage().instance().get(&Key::Name).unwrap(),
            keeper: keeper(&env).ok(),
            letters: number(&env, Key::Letters),
            done: number(&env, Key::Done),
        }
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
        env.storage().instance().extend_ttl_with_limits(KEEP, DAY, 30 * DAY);
        Ok(())
    }
}

fn keeper(env: &Env) -> Result<Address, Error> {
    let k: Keeper = env.storage().instance().get(&Key::Keeper).ok_or(Error::NoKeeper)?;
    if env.ledger().timestamp() > k.until {
        return Err(Error::NoKeeper);
    }
    Ok(k.account)
}

fn number(env: &Env, key: Key) -> u32 {
    env.storage().instance().get(&key).unwrap_or(0)
}

fn only_counter(env: &Env) {
    env.storage().instance().get::<_, Address>(&Key::Counter).unwrap().require_auth();
    stay(env);
}
