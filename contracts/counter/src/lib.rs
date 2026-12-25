//! Money for a website, held under its own web address until the owner calls for it.
//!
//! Anyone can post money to an address. The one who runs the site claims it with a certificate for that address, which
//! the `clerk` contract has checked, and with a signature by the key inside it. From then on money for the address goes
//! straight to the owner's account. Until the first claim, the money is still the sender's.
//!
//! Every web address also has an account of its own, the `pobox`. `address` works out where it is from the name alone, so
//! any wallet can pay it before anybody has claimed the site. This contract decides who keeps it, and nothing else.
//!
//! No account has special powers here. The rules cannot be changed after the contract is deployed.
#![no_std]
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, token::TokenClient, xdr::ToXdr,
    Address, Bytes, BytesN, ContractExecutable, Env, String, Vec,
};

#[cfg(test)]
mod test;

const DAY: u32 = 17_280; // ledgers

/// How old a certificate may be when it makes a claim. Let's Encrypt dates its certificates one hour back.
const FRESH: u64 = 2 * 3600;

/// Longest life of a certificate that counts, in seconds. The kinds that live up to 45 days are given only to someone
/// who showed control of the address in the last hours. For the older 90-day kind that may have been a month ago, by
/// somebody who has sold the address since.
const SHORT: u64 = 46 * 86_400;

/// How long a proof lasts. Web addresses are rented by the year, so an owner proves it again once a year.
const YEAR: u64 = 365 * 86_400;

/// Longest web address there is.
const LONGEST: usize = 253;
const NOTE: u32 = 80;

/// How long a sender can promise not to recall a letter.
const FIRM: u64 = YEAR;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Not a web address in small letters, such as `example.com`.
    BadName = 1,
    /// The amount must be more than zero.
    BadAmount = 2,
    /// The note is too long.
    LongNote = 3,
    /// The certificate was refused by the checker.
    BadCertificate = 4,
    /// The certificate is for another web address.
    OtherSite = 5,
    /// The certificate is too old, or of the kind that lives too long. It takes one made just now.
    Stale = 6,
    /// Nobody has claimed this address yet, or the last proof is more than a year old.
    Unclaimed = 7,
    /// The owner is changing. Everything waits until that is settled.
    Moving = 8,
    /// There is no such money here.
    Nothing = 9,
    /// The address is claimed, so this money belongs to the owner now.
    TooLate = 10,
    /// The waiting time is not over, or the sender promised to leave the money until later.
    TooEarly = 11,
    /// A sender can promise at most a year.
    TooLong = 12,
}

/// What is known about one web address, once somebody has claimed it.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Record {
    pub name: String,
    /// Where money for this address goes.
    pub account: Address,
    /// When it was first claimed, in seconds since 1970.
    pub since: u64,
    /// When the owner last proved the address. A proof lasts one year.
    pub proved: u64,
    /// Goes up with every proof, so that a signature works once.
    pub turn: u32,
    /// Somebody else has proved the address, and takes over at `at` unless the owner proves it again.
    pub next: Option<Address>,
    pub at: u64,
}

impl Record {
    /// Whether money may go straight to the owner: nobody contests the address, and the proof is not too old.
    fn settled(&self, now: u64) -> bool {
        self.next.is_none() && now <= self.proved.saturating_add(YEAR)
    }
}

/// Money that is held for an address nobody has claimed.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Held {
    pub from: Address,
    pub token: Address,
    pub amount: i128,
    pub at: u64,
    pub note: String,
    /// The sender promised not to recall it before this time. Zero is no promise.
    pub firm: u64,
}

/// One line of a list of payments.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    pub name: String,
    pub amount: i128,
    pub note: String,
    /// Until when the sender promises not to recall it, in seconds since 1970. Zero is no promise.
    pub firm: u64,
}

/// What the `clerk` contract says about a certificate.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Site {
    pub name: String,
    pub key: BytesN<65>,
    pub from: u64,
    pub until: u64,
}

#[contractclient(name = "ClerkClient")]
pub trait Clerk {
    fn read(env: Env, cert: Bytes, by: BytesN<32>, w: BytesN<48>) -> Site;
}

/// The account of one web address. Only this contract can call these two.
#[contractclient(name = "PoboxClient")]
pub trait Pobox {
    fn give(env: Env, account: Address, until: u64);
    fn lock(env: Env);
}

#[contracttype]
enum Key {
    Clerk,
    /// How long a change of owner waits, in seconds.
    Wait,
    /// The code of a box.
    Box,
    Record(BytesN<32>),
    /// How many times money was held for an address.
    Count(BytesN<32>),
    Held(BytesN<32>, u32),
}

/// Money went straight to the owner.
#[contractevent]
pub struct Delivered {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub from: Address,
    pub to: Address,
    pub token: Address,
    pub amount: i128,
    pub note: String,
}

/// Money is held, because nobody has claimed the address.
#[contractevent]
pub struct Posted {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub number: u32,
    pub from: Address,
    pub token: Address,
    pub amount: i128,
    pub note: String,
    pub firm: u64,
}

/// The owner got money that was waiting.
#[contractevent]
pub struct HandedOver {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub number: u32,
    pub to: Address,
    pub token: Address,
    pub amount: i128,
}

/// The sender took the money back.
#[contractevent]
pub struct Recalled {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub number: u32,
}

/// A certificate claimed an address, or confirmed its owner.
#[contractevent]
pub struct Claimed {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub account: Address,
}

/// Somebody else proved the address. The owner has until `at` to prove it again.
#[contractevent]
pub struct Contested {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub to: Address,
    pub at: u64,
}

/// Money for the address goes to a new account.
#[contractevent]
pub struct Moved {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
    pub account: Address,
}

/// The owner gave the web address back.
#[contractevent]
pub struct Released {
    #[topic]
    pub site: BytesN<32>,
    pub name: String,
}

#[contract]
pub struct Counter;

#[contractimpl]
impl Counter {
    pub fn __constructor(env: Env, clerk: Address, pobox: BytesN<32>, wait: u64) {
        let s = env.storage().instance();
        s.set(&Key::Clerk, &clerk);
        s.set(&Key::Box, &pobox);
        s.set(&Key::Wait, &wait);
    }

    /// The box of a web address. It can be paid by any wallet, whether the address is claimed or not.
    ///
    /// Money sent there has no note and no way back: it waits for the owner. What `post` sends can be recalled.
    pub fn address(env: Env, name: String) -> Result<Address, Error> {
        let id = id(&env, &name)?;
        Ok(pobox(&env, &id))
    }

    /// Sends money to a web address. Returns its number if it has to wait, and nothing if it has arrived.
    pub fn post(env: Env, from: Address, token: Address, item: Item) -> Result<Option<u32>, Error> {
        from.require_auth();
        put(&env, &from, &token, item)
    }

    /// The same for a list, with one signature.
    pub fn post_all(env: Env, from: Address, token: Address, list: Vec<Item>) -> Result<Vec<Option<u32>>, Error> {
        from.require_auth();
        let mut done = Vec::new(&env);
        for item in list {
            done.push_back(put(&env, &from, &token, item)?);
        }
        Ok(done)
    }

    /// Returns money to its sender. Only while nobody has claimed the address.
    pub fn recall(env: Env, name: String, number: u32) -> Result<(), Error> {
        let id = id(&env, &name)?;
        let now = env.ledger().timestamp();
        if record(&env, &id).is_some_and(|d| d.settled(now)) {
            return Err(Error::TooLate);
        }
        let slot = Key::Held(id.clone(), number);
        let held: Held = env.storage().persistent().get(&slot).ok_or(Error::Nothing)?;
        held.from.require_auth();
        if now < held.firm {
            return Err(Error::TooEarly);
        }
        env.storage().persistent().remove(&slot);
        TokenClient::new(&env, &held.token).transfer(&env.current_contract_address(), &held.from, &held.amount);
        Recalled { site: id, name, number }.publish(&env);
        Ok(())
    }

    /// Claims a web address, and says where its money should go.
    ///
    /// `sig` is a signature over `message` by the key in the certificate. The first claim counts at
    /// once. If the address already belongs to another account, that owner gets time to prove it again.
    pub fn claim(
        env: Env,
        name: String,
        cert: Bytes,
        by: BytesN<32>,
        w: BytesN<48>,
        to: Address,
        sig: BytesN<64>,
    ) -> Result<Record, Error> {
        let id = id(&env, &name)?;
        let lock: Address = env.storage().instance().get(&Key::Clerk).unwrap();
        let site = match ClerkClient::new(&env, &lock).try_read(&cert, &by, &w) {
            Ok(Ok(site)) => site,
            _ => return Err(Error::BadCertificate),
        };
        if site.name != name {
            return Err(Error::OtherSite);
        }
        let now = env.ledger().timestamp();
        if now > site.from.saturating_add(FRESH) || site.until - site.from > SHORT {
            return Err(Error::Stale);
        }
        let text = Self::message(env.clone(), name.clone(), to.clone());
        env.crypto().secp256r1_verify(&site.key, &env.crypto().sha256(&text), &low(&env, &sig));

        let known = record(&env, &id);
        if known.is_none() {
            let code: BytesN<32> = env.storage().instance().get(&Key::Box).unwrap();
            let args = (env.current_contract_address(), name.clone());
            env.deployer().with_current_contract(id.clone()).deploy_contract(ContractExecutable::Wasm(code), args);
        }
        let next = match known {
            None => {
                Record { name: name.clone(), account: to.clone(), since: now, proved: now, turn: 1, next: None, at: 0 }
            }
            Some(d) if d.account == to => Record { proved: now, turn: d.turn + 1, next: None, at: 0, ..d },
            // Given back by its owner, so nobody is left to ask.
            Some(d) if d.proved == 0 => {
                Record { account: to.clone(), proved: now, turn: d.turn + 1, next: None, at: 0, ..d }
            }
            Some(d) => {
                let wait: u64 = env.storage().instance().get(&Key::Wait).unwrap();
                Record { turn: d.turn + 1, next: Some(to.clone()), at: now + wait, ..d }
            }
        };
        keep(&env, &id, &next);
        match next.next {
            None => Claimed { site: id, name, account: to }.publish(&env),
            Some(_) => Contested { site: id, name, to, at: next.at }.publish(&env),
        }
        Ok(next)
    }

    /// The text that the certificate's key must sign to send the money of `name` to `to`.
    pub fn message(env: Env, name: String, to: Address) -> Bytes {
        let turn = id(&env, &name).ok().and_then(|i| record(&env, &i)).map_or(0, |d| d.turn);
        let mut b = Bytes::from_slice(&env, b"restante claim v1\n");
        b.append(&env.ledger().network_id().into());
        b.append(&env.current_contract_address().to_xdr(&env));
        b.append(&name.to_xdr(&env));
        b.append(&to.to_xdr(&env));
        b.extend_from_array(&turn.to_be_bytes());
        b
    }

    /// Finishes a change of owner after its waiting time. Anyone may call this.
    pub fn settle(env: Env, name: String) -> Result<(), Error> {
        let id = id(&env, &name)?;
        let mut d = record(&env, &id).ok_or(Error::Unclaimed)?;
        let to = d.next.take().ok_or(Error::Nothing)?;
        if env.ledger().timestamp() < d.at {
            return Err(Error::TooEarly);
        }
        // The new owner proved the address when the change began.
        let wait: u64 = env.storage().instance().get(&Key::Wait).unwrap();
        d.proved = d.at - wait;
        d.account = to.clone();
        keep(&env, &id, &d);
        Moved { site: id, name, account: to }.publish(&env);
        Ok(())
    }

    /// The owner sends the address's money to another account from now on.
    pub fn move_to(env: Env, name: String, to: Address) -> Result<(), Error> {
        let id = id(&env, &name)?;
        let mut d = record(&env, &id).ok_or(Error::Unclaimed)?;
        d.account.require_auth();
        if d.next.is_some() {
            return Err(Error::Moving);
        }
        d.account = to.clone();
        d.turn += 1;
        keep(&env, &id, &d);
        Moved { site: id, name, account: to }.publish(&env);
        Ok(())
    }

    /// The owner gives the web address back. Money for it is held again, and its account is locked until the next claim.
    pub fn release(env: Env, name: String) -> Result<(), Error> {
        let id = id(&env, &name)?;
        let mut d = record(&env, &id).ok_or(Error::Unclaimed)?;
        d.account.require_auth();
        // The record stays, so that its turn never goes back and an old signature never works again.
        (d.proved, d.turn, d.next, d.at) = (0, d.turn + 1, None, 0);
        save(&env, &id, &d);
        PoboxClient::new(&env, &pobox(&env, &id)).lock();
        Released { site: id, name }.publish(&env);
        Ok(())
    }

    /// Pays waiting money to the owner. Anyone may call this. Returns how many payments were made.
    pub fn hand_over(env: Env, name: String, numbers: Vec<u32>) -> Result<u32, Error> {
        let id = id(&env, &name)?;
        let d = record(&env, &id).ok_or(Error::Unclaimed)?;
        if !d.settled(env.ledger().timestamp()) {
            return Err(if d.next.is_some() { Error::Moving } else { Error::Unclaimed });
        }
        let store = env.storage().persistent();
        let mut done = 0;
        for number in numbers {
            let slot = Key::Held(id.clone(), number);
            let Some(held) = store.get::<_, Held>(&slot) else {
                continue;
            };
            let token = TokenClient::new(&env, &held.token);
            // An account that cannot hold this money yet must not block the rest.
            if token.try_transfer(&env.current_contract_address(), &d.account, &held.amount) != Ok(Ok(())) {
                continue;
            }
            store.remove(&slot);
            done += 1;
            HandedOver {
                site: id.clone(),
                name: name.clone(),
                number,
                to: d.account.clone(),
                token: held.token,
                amount: held.amount,
            }
            .publish(&env);
        }
        Ok(done)
    }

    /// The account of a web address, if its owner proved it in the last year and nobody contests it.
    pub fn resolve(env: Env, name: String) -> Option<Address> {
        record(&env, &id(&env, &name).ok()?).filter(|d| d.settled(env.ledger().timestamp())).map(|d| d.account)
    }

    /// Everything known about a web address.
    pub fn record(env: Env, name: String) -> Option<Record> {
        record(&env, &id(&env, &name).ok()?)
    }

    /// Money that is held for an address, from number `start` on, looking at no more than `most` numbers.
    pub fn held(env: Env, name: String, start: u32, most: u32) -> Result<Vec<(u32, Held)>, Error> {
        let id = id(&env, &name)?;
        let mut list = Vec::new(&env);
        let end = count(&env, &id).min(start.saturating_add(most));
        for n in start..end {
            if let Some(l) = env.storage().persistent().get(&Key::Held(id.clone(), n)) {
                list.push_back((n, l));
            }
        }
        Ok(list)
    }

    /// How many times money was held for an address.
    pub fn count(env: Env, name: String) -> Result<u32, Error> {
        Ok(count(&env, &id(&env, &name)?))
    }
}

fn put(env: &Env, from: &Address, token: &Address, item: Item) -> Result<Option<u32>, Error> {
    let Item { name, amount, note, firm } = item;
    let id = id(env, &name)?;
    if amount <= 0 {
        return Err(Error::BadAmount);
    }
    if note.len() > NOTE {
        return Err(Error::LongNote);
    }
    if firm > env.ledger().timestamp().saturating_add(FIRM) {
        return Err(Error::TooLong);
    }
    let money = TokenClient::new(env, token);
    if let Some(d) = record(env, &id).filter(|d| d.settled(env.ledger().timestamp())) {
        // If the owner's account cannot hold this money yet, it is held, as if nobody had claimed the address.
        if money.try_transfer(from, &d.account, &amount) == Ok(Ok(())) {
            save(env, &id, &d);
            Delivered { site: id, name, from: from.clone(), to: d.account, token: token.clone(), amount, note }
                .publish(env);
            return Ok(None);
        }
    }
    money.transfer(from, env.current_contract_address(), &amount);
    let store = env.storage().persistent();
    let number = count(env, &id);
    let (slot, tally) = (Key::Held(id.clone(), number), Key::Count(id.clone()));
    let held = Held { from: from.clone(), token: token.clone(), amount, at: env.ledger().timestamp(), note, firm };
    store.set(&slot, &held);
    store.set(&tally, &(number + 1));
    for k in [&slot, &tally] {
        store.extend_ttl(k, 30 * DAY, 120 * DAY);
    }
    let Held { from, token, note, .. } = held;
    Posted { site: id, name, number, from, token, amount, note, firm }.publish(env);
    Ok(Some(number))
}

fn record(env: &Env, id: &BytesN<32>) -> Option<Record> {
    env.storage().persistent().get(&Key::Record(id.clone()))
}

fn count(env: &Env, id: &BytesN<32>) -> u32 {
    env.storage().persistent().get(&Key::Count(id.clone())).unwrap_or(0)
}

fn save(env: &Env, id: &BytesN<32>, d: &Record) {
    let slot = Key::Record(id.clone());
    env.storage().persistent().set(&slot, d);
    env.storage().persistent().extend_ttl(&slot, 30 * DAY, 120 * DAY);
    env.storage().instance().extend_ttl(30 * DAY, 120 * DAY);
}

/// Saves who owns a web address, and gives the account of the site to them. While the owner is in doubt it is locked.
fn keep(env: &Env, id: &BytesN<32>, d: &Record) {
    save(env, id, d);
    let it = PoboxClient::new(env, &pobox(env, id));
    match d.next {
        None => it.give(&d.account, &d.proved.saturating_add(YEAR)),
        Some(_) => it.lock(),
    }
}

fn pobox(env: &Env, id: &BytesN<32>) -> Address {
    env.deployer().with_current_contract(id.clone()).deployed_address()
}

/// Checks a web address and gives it a fixed-size id. One address has one spelling, so it is one site.
fn id(env: &Env, name: &String) -> Result<BytesN<32>, Error> {
    let n = name.len() as usize;
    if n > LONGEST {
        return Err(Error::BadName);
    }
    let mut room = [0u8; LONGEST];
    let b = &mut room[..n];
    name.copy_into_slice(b);
    if !is_web_address(b) {
        return Err(Error::BadName);
    }
    Ok(env.crypto().sha256(&Bytes::from_slice(env, b)).into())
}

fn is_web_address(b: &[u8]) -> bool {
    let mut labels = 0;
    let mut last: &[u8] = &[];
    for l in b.split(|c| *c == b'.') {
        let edge = |c: Option<&u8>| c.is_some_and(|c| *c != b'-');
        if l.len() > 63 || !edge(l.first()) || !edge(l.last()) {
            return false;
        }
        if !l.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-') {
            return false;
        }
        labels += 1;
        last = l;
    }
    // The last part of a name is never a number, so 10.0.0.1 is not one.
    labels > 1 && !last.iter().all(|c| c.is_ascii_digit())
}

/// The network takes only the smaller of the two valid forms of a P-256 signature. Browsers give either.
fn low(env: &Env, sig: &BytesN<64>) -> BytesN<64> {
    const N: [u8; 32] = [
        0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xbc, 0xe6, 0xfa, 0xad,
        0xa7, 0x17, 0x9e, 0x84, 0xf3, 0xb9, 0xca, 0xc2, 0xfc, 0x63, 0x25, 0x51,
    ];
    let mut g = sig.to_array();
    let mut t = [0u8; 32];
    let mut borrow = 0i32;
    for i in (0..32).rev() {
        let d = N[i] as i32 - g[32 + i] as i32 - borrow;
        borrow = (d < 0) as i32;
        t[i] = d as u8;
    }
    if borrow == 0 && t[..] < g[32..] {
        g[32..].copy_from_slice(&t);
    }
    BytesN::from_array(env, &g)
}
