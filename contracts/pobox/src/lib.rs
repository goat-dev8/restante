//! The account of a website.
//!
//! Its address follows from the web address alone, so a website that has never heard of Stellar can be paid today. The
//! money stays here from the first moment. Whoever proves to the `counter` that they run the website becomes the keeper,
//! and from then on this account can pay, sign and hold whatever any account can. There is one exception: it gives
//! nobody an allowance, because that would outlive the keeper who gave it.
//!
//! It has no key of its own. It passes every question on to its keeper. When the website changes hands the account goes
//! with it, and its address stays.
//!
//! While nobody keeps it, a letter still belongs to its sender, who can recall it. Money that was sent here by a plain
//! transfer cannot be recalled, because a transfer does not say who may.
//!
//! A proof runs out after a while. Then the last keeper cannot answer for the website any more, and new letters belong to
//! their senders again. But for one more quarter `send` still pays the last keeper everything except those letters. So an
//! owner gets their money out even if proofs cannot be had any more. This account cannot tell when a plain transfer came,
//! so one that comes in that quarter is the last keeper's too. After it, all plain transfers wait for the next proof.
#![no_std]
use common::{stay, KEEP};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    symbol_short,
    token::TokenClient,
    vec,
    xdr::ToXdr,
    Address, Env, MuxedAddress, String, Vec,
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
    /// This sender has used this mark here before. The number is none of the counter's, which passes it on.
    Taken = 20,
    /// An allowance would let somebody take money from here after the website has gone to another owner.
    NoAllowance = 7,
    /// The proof has run out, and this money belongs to letters that their senders can still recall.
    Held = 8,
}

/// How long the last keeper can take money out after the proof has run out.
const GRACE: u64 = 90 * 86_400;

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
    /// How often this account had been given to somebody when the letter came. If it was given since, the letter is theirs.
    pub round: u32,
    /// The letter that came before this one, so that all of them can be found without counting them.
    pub prev: Option<u64>,
    /// The sender has recalled it.
    pub back: bool,
}

/// Everything about this account in one answer.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    pub name: String,
    /// The one who answers for it now.
    pub keeper: Option<Address>,
    /// How many letters were ever posted here while it had no keeper, and the number of the last one.
    pub letters: u32,
    pub last: Option<u64>,
    /// How often it was given to somebody. Letters from an earlier round belong to the website.
    pub round: u32,
}

#[contracttype]
enum Key {
    Counter,
    Name,
    Keeper,
    Letters,
    Last,
    Round,
    Letter(u64),
    /// How much of a token lies here in letters of a round that can still be recalled.
    Open(u32, Address),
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
    pub number: u64,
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

    /// The counter gives the account to the one who proved the website, until their proof runs out. All letters so far are
    /// theirs now. If the proof has run out already, the letters stay with their senders.
    pub fn give(env: Env, keeper: Address, until: u64) {
        only_counter(&env);
        let store = env.storage().instance();
        store.set(&Key::Keeper, &Keeper { account: keeper.clone(), until });
        if env.ledger().timestamp() <= until {
            store.set(&Key::Round, &(count(&env, Key::Round) + 1));
        }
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
    ///
    /// The number follows from the sender and from `mark`, and not from how many letters there are. A transaction has to
    /// say in advance what it will write. If letters were counted, of all the people who pay a busy website in the same
    /// few seconds only the first would get through.
    pub fn note(
        env: Env,
        from: Address,
        token: Address,
        amount: i128,
        note: String,
        firm: u64,
        mark: u64,
    ) -> Result<Option<u64>, Error> {
        only_counter(&env);
        if keeper(&env).is_ok() {
            return Ok(None);
        }
        let n = Self::number(env.clone(), from.clone(), mark);
        let slot = Key::Letter(n);
        let (own, shared) = (env.storage().persistent(), env.storage().instance());
        if own.has(&slot) {
            return Err(Error::Taken);
        }
        let prev = shared.get(&Key::Last);
        let (at, round) = (env.ledger().timestamp(), count(&env, Key::Round));
        let open = Key::Open(round, token.clone());
        own.set(&open, &(held(&env, &open) + amount));
        own.extend_ttl(&open, KEEP, KEEP);
        own.set(&slot, &Letter { from, token, amount, note, at, firm, round, prev, back: false });
        own.extend_ttl(&slot, KEEP, KEEP);
        shared.set(&Key::Last, &n);
        shared.set(&Key::Letters, &(count(&env, Key::Letters) + 1));
        Ok(Some(n))
    }

    /// The number that a letter of this sender with this mark has. It is known before the letter is posted.
    pub fn number(env: Env, from: Address, mark: u64) -> u64 {
        let mut text = from.to_xdr(&env);
        text.extend_from_array(&mark.to_be_bytes());
        let [a, b, c, d, e, f, g, h, ..] = env.crypto().sha256(&text).to_array();
        u64::from_be_bytes([a, b, c, d, e, f, g, h])
    }

    /// Gives a letter back to its sender, as long as nobody has proved the website since it was posted.
    pub fn recall(env: Env, letter: u64) -> Result<(), Error> {
        let slot = Key::Letter(letter);
        let l: Letter = env.storage().persistent().get(&slot).filter(|l: &Letter| !l.back).ok_or(Error::NoLetter)?;
        l.from.require_auth();
        if l.round < count(&env, Key::Round) {
            return Err(Error::TooLate);
        }
        if env.ledger().timestamp() < l.firm {
            return Err(Error::TooEarly);
        }
        // Written down first, so that nothing the token does can recall it twice.
        env.storage().persistent().set(&slot, &Letter { back: true, ..l.clone() });
        let open = Key::Open(l.round, l.token.clone());
        env.storage().persistent().set(&open, &(held(&env, &open) - l.amount));
        TokenClient::new(&env, &l.token).transfer(&env.current_contract_address(), &l.from, &l.amount);
        Recalled { to: l.from, number: letter, token: l.token, amount: l.amount }.publish(&env);
        Ok(())
    }

    /// Pays somebody from this account. The keeper could do the same with a transfer in the name of this account, but not
    /// every wallet can sign for another account yet. `to` may be an account at an exchange, with its number.
    ///
    /// The last keeper can use this for 90 days after the proof has run out, for what does not belong to open letters.
    pub fn send(env: Env, token: Address, to: MuxedAddress, amount: i128) -> Result<(), Error> {
        let last: Keeper = env.storage().instance().get(&Key::Keeper).ok_or(Error::NoKeeper)?;
        last.account.require_auth();
        let (me, money) = (env.current_contract_address(), TokenClient::new(&env, &token));
        let now = env.ledger().timestamp();
        if now > last.until.saturating_add(GRACE) {
            return Err(Error::NoKeeper);
        }
        let open = if now > last.until { held(&env, &Key::Open(count(&env, Key::Round), token)) } else { 0 };
        if open > 0 && money.balance(&me) - amount < open {
            return Err(Error::Held);
        }
        money.transfer(&me, &to, &amount);
        // Asked again, because a token may take a fee on top.
        if open > 0 && money.balance(&me) < open {
            return Err(Error::Held);
        }
        Ok(())
    }

    /// No more than `most` letters, the newest first, also those that were recalled. It begins with number `start`, or
    /// with the last one. To go on, ask again with the `prev` of the oldest.
    pub fn letters(env: Env, start: Option<u64>, most: u32) -> Vec<(u64, Letter)> {
        let mut list = Vec::new(&env);
        let mut next = start.or_else(|| env.storage().instance().get(&Key::Last));
        while let Some(n) = next.filter(|_| list.len() < most) {
            let Some(l) = env.storage().persistent().get::<_, Letter>(&Key::Letter(n)) else { break };
            next = l.prev;
            list.push_back((n, l));
        }
        list
    }

    pub fn state(env: Env) -> State {
        State {
            name: env.storage().instance().get(&Key::Name).unwrap(),
            keeper: keeper(&env).ok(),
            letters: count(&env, Key::Letters),
            last: env.storage().instance().get(&Key::Last),
            round: count(&env, Key::Round),
        }
    }
}

#[contractimpl]
impl CustomAccountInterface for Pobox {
    /// There is no signature here, because there is no key here. The keeper signs.
    type Signature = ();
    type Error = Error;

    fn __check_auth(env: Env, _payload: Hash<32>, _signature: (), contexts: Vec<Context>) -> Result<(), Error> {
        let to = keeper(&env)?;
        // These are all calls that are approved here, also those inside of others.
        if contexts.iter().any(|c| matches!(c, Context::Contract(c) if c.fn_name == symbol_short!("approve"))) {
            return Err(Error::NoAllowance);
        }
        if env.custom_account().get_delegated_signers() != vec![&env, to.clone()] {
            return Err(Error::NotTheKeeper);
        }
        env.custom_account().delegate_auth(&to);
        stay(&env);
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

fn held(env: &Env, key: &Key) -> i128 {
    env.storage().persistent().get(key).unwrap_or(0)
}

fn count(env: &Env, key: Key) -> u32 {
    env.storage().instance().get(&key).unwrap_or(0)
}

fn only_counter(env: &Env) {
    env.storage().instance().get::<_, Address>(&Key::Counter).unwrap().require_auth();
    stay(env);
}
