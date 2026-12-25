//! Invoices that a website has really sent.
//!
//! The owner of a website registers the SHA-256 of an invoice under its web address, together with the amount. Whoever
//! gets the file can then ask: did this website send exactly this file? One changed digit gives another hash, and that
//! one was never registered. Paying goes to the account of the website, never to an account number that stands in the file.
//!
//! The file itself stays with the two sides. Only its hash is public, and a hash says nothing about what is inside.
//!
//! This contract trusts the `counter` contract for one thing: who runs a website. Nobody has special powers here.
#![no_std]
use common::{stay, CounterClient, DAY, KEEP};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient, Address, BytesN, Env,
    String, Vec,
};

#[cfg(test)]
mod test;

const NOTE: u32 = 80;

/// How many websites may register the same file. It belongs to one of them, and the others are somebody who has copied it.
/// Register a file before you send it: whoever knows it first could use up these places.
const SAME: u32 = 8;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Nobody runs this website according to the counter.
    Unclaimed = 1,
    /// The amount must be more than zero.
    BadAmount = 2,
    /// The note is too long.
    LongNote = 3,
    /// This website has already registered this file.
    Twice = 4,
    /// This website has not registered this file.
    Unknown = 5,
    /// It has been paid.
    Paid = 6,
    /// The website has withdrawn it.
    Withdrawn = 7,
    /// Too many websites claim the same file.
    Crowded = 8,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum State {
    Open,
    /// By whom, and when.
    Paid(Address, u64),
    Withdrawn(u64),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Invoice {
    /// The web address of the one who wants the money.
    pub site: String,
    pub token: Address,
    pub amount: i128,
    /// When it should be paid, in seconds since 1970.
    pub due: u64,
    /// A few words that both sides know, such as `Invoice 1042`. Public.
    pub note: String,
    pub at: u64,
    pub state: State,
}

#[contracttype]
enum Key {
    Counter,
    /// By file and website. The name can be too long for a key, so its SHA-256 stands here.
    Invoice(BytesN<32>, BytesN<32>),
    /// The websites that registered a file.
    Sites(BytesN<32>),
}

/// A website registered an invoice.
#[contractevent]
pub struct Issued {
    #[topic]
    pub file: BytesN<32>,
    pub site: String,
    pub token: Address,
    pub amount: i128,
    pub due: u64,
    pub note: String,
}

/// An invoice was paid.
#[contractevent]
pub struct Settled {
    #[topic]
    pub file: BytesN<32>,
    #[topic]
    pub by: Address,
    pub site: String,
    pub to: Address,
    pub token: Address,
    pub amount: i128,
}

/// The website does not want this money any more.
#[contractevent]
pub struct Cancelled {
    #[topic]
    pub file: BytesN<32>,
    pub site: String,
}

#[contract]
pub struct Invoices;

#[contractimpl]
impl Invoices {
    pub fn __constructor(env: Env, counter: Address) {
        env.storage().instance().set(&Key::Counter, &counter);
    }

    /// Registers an invoice. Only the one who runs the website can do this.
    pub fn issue(
        env: Env,
        site: String,
        file: BytesN<32>,
        token: Address,
        amount: i128,
        due: u64,
        note: String,
    ) -> Result<(), Error> {
        owner(&env, &site)?.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if note.len() > NOTE {
            return Err(Error::LongNote);
        }
        let store = env.storage().persistent();
        let (key, list) = (invoice(&env, &file, &site), Key::Sites(file.clone()));
        if store.has(&key) {
            return Err(Error::Twice);
        }
        let mut sites: Vec<String> = store.get(&list).unwrap_or(Vec::new(&env));
        if sites.len() >= SAME {
            return Err(Error::Crowded);
        }
        sites.push_back(site.clone());
        let at = env.ledger().timestamp();
        let new = Invoice {
            site: site.clone(),
            token: token.clone(),
            amount,
            due,
            note: note.clone(),
            at,
            state: State::Open,
        };
        put(&env, &key, &new);
        store.set(&list, &sites);
        store.extend_ttl_with_limits(&list, KEEP, DAY, KEEP);
        Issued { file, site, token, amount, due, note }.publish(&env);
        Ok(())
    }

    /// Pays an invoice. The money goes to the account of the website, and it is the owner's at once. While it is not certain
    /// who runs the website nobody can pay, because nobody could get the money back.
    pub fn pay(env: Env, from: Address, site: String, file: BytesN<32>) -> Result<(), Error> {
        from.require_auth();
        owner(&env, &site)?;
        let key = invoice(&env, &file, &site);
        let mut it = open(&env, &key)?;
        let to = counter(&env).address(&site);
        it.state = State::Paid(from.clone(), env.ledger().timestamp());
        // Written down first, so that nothing the token does can pay it twice.
        put(&env, &key, &it);
        TokenClient::new(&env, &it.token).transfer(&from, &to, &it.amount);
        Settled { file, site, by: from, to, token: it.token, amount: it.amount }.publish(&env);
        Ok(())
    }

    /// The website takes an unpaid invoice back.
    pub fn withdraw(env: Env, site: String, file: BytesN<32>) -> Result<(), Error> {
        owner(&env, &site)?.require_auth();
        let key = invoice(&env, &file, &site);
        let mut it = open(&env, &key)?;
        it.state = State::Withdrawn(env.ledger().timestamp());
        put(&env, &key, &it);
        Cancelled { file, site }.publish(&env);
        Ok(())
    }

    /// Every website that registered this file, with what it asks for. Empty means: nobody ever sent this file.
    pub fn look(env: Env, file: BytesN<32>) -> Vec<Invoice> {
        let store = env.storage().persistent();
        let sites: Vec<String> = store.get(&Key::Sites(file.clone())).unwrap_or(Vec::new(&env));
        let mut found = Vec::new(&env);
        for site in sites {
            if let Some(it) = store.get::<_, Invoice>(&invoice(&env, &file, &site)) {
                found.push_back(it);
            }
        }
        found
    }
}

fn counter(env: &Env) -> CounterClient<'_> {
    CounterClient::new(env, &env.storage().instance().get(&Key::Counter).unwrap())
}

fn invoice(env: &Env, file: &BytesN<32>, site: &String) -> Key {
    Key::Invoice(file.clone(), env.crypto().sha256(&site.to_bytes()).into())
}

fn owner(env: &Env, site: &String) -> Result<Address, Error> {
    counter(env).resolve(site).ok_or(Error::Unclaimed)
}

fn open(env: &Env, key: &Key) -> Result<Invoice, Error> {
    let it: Invoice = env.storage().persistent().get(key).ok_or(Error::Unknown)?;
    match it.state {
        State::Open => Ok(it),
        State::Paid(..) => Err(Error::Paid),
        State::Withdrawn(_) => Err(Error::Withdrawn),
    }
}

fn put(env: &Env, key: &Key, it: &Invoice) {
    env.storage().persistent().set(key, it);
    env.storage().persistent().extend_ttl_with_limits(key, KEEP, DAY, KEEP);
    stay(env);
}
