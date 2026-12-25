//! The box of one web address.
//!
//! Its own address can be worked out from the web address alone, long before this contract is put there. So any wallet
//! can pay a website that has never heard of Stellar, and the address stays the same when the owner changes accounts.
//! The box can do one thing: hand everything it holds to the owner that the `counter` contract names.
#![no_std]
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    token::TokenClient, Address, Env, String,
};

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Nobody has claimed this web address, or its owner is changing right now.
    Unclaimed = 1,
}

#[contractclient(name = "CounterClient")]
pub trait Counter {
    fn resolve(env: Env, name: String) -> Option<Address>;
}

#[contracttype]
enum Key {
    Counter,
    Name,
}

/// The box was emptied into the owner's account.
#[contractevent]
pub struct Emptied {
    pub to: Address,
    pub token: Address,
    pub amount: i128,
}

#[contract]
pub struct Pobox;

#[contractimpl]
impl Pobox {
    pub fn __constructor(env: Env, counter: Address, name: String) {
        env.storage().instance().set(&Key::Counter, &counter);
        env.storage().instance().set(&Key::Name, &name);
    }

    /// Sends all of one token to the owner. Anyone may call this. Returns the amount.
    pub fn empty(env: Env, token: Address) -> Result<i128, Error> {
        let store = env.storage().instance();
        store.extend_ttl(30 * 17_280, 120 * 17_280);
        let counter: Address = store.get(&Key::Counter).unwrap();
        let to = CounterClient::new(&env, &counter)
            .resolve(&Self::name(env.clone()))
            .ok_or(Error::Unclaimed)?;
        let (me, money) = (
            env.current_contract_address(),
            TokenClient::new(&env, &token),
        );
        let amount = money.balance(&me);
        if amount > 0 {
            money.transfer(&me, &to, &amount);
            Emptied { to, token, amount }.publish(&env);
        }
        Ok(amount)
    }

    /// The web address this box belongs to.
    pub fn name(env: Env) -> String {
        env.storage().instance().get(&Key::Name).unwrap()
    }
}
