//! Brings many letters back to their sender with one signature.
//!
//! A sender can post twenty letters at once, but every letter lies in the account of another website, and each of those
//! accounts gives back only its own. The porter goes from one to the next. It holds no money and decides nothing: every
//! account still asks for the approval of the one who sent the letter, and pays only that one.
//!
//! It takes web addresses and not Stellar addresses. So a list cannot send it to a contract that only pretends to be the
//! account of a website and would use the approval of the sender for something else.
#![no_std]
use common::{stay, CounterClient};
use soroban_sdk::{contract, contractclient, contractimpl, symbol_short, Address, Env, String, Symbol, Vec};

#[cfg(test)]
mod test;

const COUNTER: Symbol = symbol_short!("counter");

/// The part of a website's account that the porter needs.
#[contractclient(name = "BoxClient")]
pub trait Recall {
    fn recall(env: Env, letter: u64);
}

#[contract]
pub struct Porter;

#[contractimpl]
impl Porter {
    pub fn __constructor(env: Env, counter: Address) {
        env.storage().instance().set(&COUNTER, &counter);
    }

    /// Brings back these letters of `from`: the website of each, and its number there. The answer says for each of them
    /// whether it is back. One that cannot come back, because its website was claimed or it was promised for longer, stays
    /// where it is and does not hold up the others.
    pub fn fetch(env: Env, from: Address, letters: Vec<(String, u64)>) -> Vec<bool> {
        from.require_auth();
        stay(&env);
        let counter = CounterClient::new(&env, &env.storage().instance().get(&COUNTER).unwrap());
        let mut back = Vec::new(&env);
        for (site, number) in letters {
            let it = BoxClient::new(&env, &counter.address(&site)).try_recall(&number);
            back.push_back(matches!(it, Ok(Ok(()))));
        }
        back
    }
}
